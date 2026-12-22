import { redirect } from '@sveltejs/kit';
import { getHevy, getStore } from '#lib/server/context.ts';
import { clearClaimCookie, clearTeamCookie, setOauthCookie, setTeamCookie } from '#lib/server/cookies.ts';
import { randomToken, seal } from '#lib/server/crypto.ts';
import { env } from '#lib/server/env.ts';
import { OAUTH_TTL_MS } from '#lib/server/store.ts';
import { TEAM_TOKEN } from '#lib/team.ts';
import type { RequestHandler } from './$types';

/**
 * Starts the Hevy connection. What is needed to finish it is kept on the server under the state,
 * because the return may arrive in another browser. This browser keeps a cookie that proves it
 * started, so that it can be signed in too.
 */
export const GET: RequestHandler = ({ cookies, url, request }) => {
	// Coming from a team link: remember it for the way back, but only when the visitor pressed
	// "Connect" on that link's own page. A link on another site cannot plant it.
	const team = url.searchParams.get('team') ?? '';
	const fromTeamPage = request.headers.get('sec-fetch-site') === 'same-origin' && request.headers.get('referer') === `${env().APP_ORIGIN}/team/${team}`;
	const invited = fromTeamPage && TEAM_TOKEN.test(team) && Boolean(getStore().teamFixtures(team));
	if (invited) setTeamCookie(cookies, team);
	else clearTeamCookie(cookies);
	clearClaimCookie(cookies);

	const verifier = randomToken(48);
	const begun = getStore().beginOauth(verifier, invited ? team : null);
	if (!begun) {
		console.error(JSON.stringify({ event: 'oauth_failed', step: 'start', reason: 'too-many-in-progress' }));
		redirect(303, '/?connect=unavailable');
	}
	const { state, poll } = begun;
	const payload = JSON.stringify({ state, poll, expiresAt: Date.now() + OAUTH_TTL_MS });
	setOauthCookie(cookies, seal(env().TOKEN_ENC_KEY, payload, 'oauth').toString('base64url'));
	const target = getHevy().authorizeUrl(state, verifier);
	redirect(302, target, { external: [new URL(target).origin] });
};
