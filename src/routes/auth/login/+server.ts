import { redirect } from '@sveltejs/kit';
import { getHevy, getStore } from '#lib/server/context.ts';
import { clearTeamCookie, setOauthCookie, setTeamCookie } from '#lib/server/cookies.ts';
import { TEAM_TOKEN } from '#lib/team.ts';
import { randomToken, seal } from '#lib/server/crypto.ts';
import { env } from '#lib/server/env.ts';
import type { RequestHandler } from './$types';

/** Starts the Hevy connection. A GET with no side effect beyond a short-lived, single-use cookie. */
export const GET: RequestHandler = ({ cookies, url, request }) => {
	// Coming from a team link: remember it for the way back, but only when the visitor pressed
	// "Connect" on that link's own page. A link on another site cannot plant it.
	const team = url.searchParams.get('team') ?? '';
	const fromTeamPage = request.headers.get('sec-fetch-site') === 'same-origin' && request.headers.get('referer') === `${env().APP_ORIGIN}/team/${team}`;
	if (fromTeamPage && TEAM_TOKEN.test(team) && getStore().teamFixtures(team)) setTeamCookie(cookies, team);
	else clearTeamCookie(cookies);
	const state = randomToken(32);
	const verifier = randomToken(48);
	const payload = JSON.stringify({ state, verifier, expiresAt: Date.now() + 10 * 60 * 1000 });
	setOauthCookie(cookies, seal(env().TOKEN_ENC_KEY, payload, 'oauth').toString('base64url'));
	const target = getHevy().authorizeUrl(state, verifier);
	redirect(302, target, { external: [new URL(target).origin] });
};
