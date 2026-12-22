import { redirect } from '@sveltejs/kit';
import { getHevy, getStore } from '#lib/server/context.ts';
import { clearOauthCookie, OAUTH_COOKIE, setClaimCookie, setSessionCookie } from '#lib/server/cookies.ts';
import { safeEqual } from '#lib/server/crypto.ts';
import { HevyUnavailable, oauthCode } from '#lib/server/hevy/client.ts';
import { readStarted } from '#lib/server/oauth.ts';
import { clientKey } from '#lib/server/ratelimit.ts';
import type { RequestHandler } from './$types';

/**
 * Why a connection did not complete, for the operator. A fixed step name and a short cause only:
 * never the code, the state, a token, a cookie or anything else from the request.
 */
function refuse(step: string, reason: string, to: string): never {
	console.error(JSON.stringify({ event: 'oauth_failed', step, reason }));
	redirect(303, to);
}

/**
 * Finishes the Hevy connection. The state decides: it must be one this server issued in the last
 * ten minutes and has not seen come back. Outcomes are reported with a fixed code, never with text
 * from the request.
 */
export const GET: RequestHandler = async (event) => {
	const { url, cookies, locals } = event;
	const started = readStarted(cookies.get(OAUTH_COOKIE()));

	const state = url.searchParams.get('state');
	const code = url.searchParams.get('code');
	const refused = url.searchParams.get('error');
	const store = getStore();

	if (refused) {
		// The person said no, or Hevy did. The attempt ends only for the browser that started it:
		// an address with ?error= opened anywhere else cancels nothing.
		if (started && state && state.length <= 200 && safeEqual(started.state, state)) {
			store.dropOauth(state);
			clearOauthCookie(cookies);
		}
		refuse('authorize', oauthCode(refused), refused === 'access_denied' ? '/?connect=declined' : '/?connect=failed');
	}
	if (!state || !code) refuse('return', !code ? 'code-missing' : 'state-missing', '/?connect=failed');
	if (code.length > 2000 || state.length > 200) refuse('return', 'value-too-long', '/?connect=failed');

	// Whether the return came back to the browser that started: its cookie names this very state.
	const here = Boolean(started && safeEqual(started.state, state) && store.oauthStartedHere(state, started.poll));

	const pending = store.takeOauth(state);
	if (!pending) refuse('return', 'state-unknown-used-or-expired', '/?connect=failed');

	let grant;
	try {
		grant = await getHevy().exchangeCode(code, pending.verifier);
	} catch (error) {
		store.dropOauth(state);
		if (here) clearOauthCookie(cookies);
		const reason = (error as { reason?: unknown }).reason;
		refuse('token', typeof reason === 'string' ? reason : error instanceof Error ? error.name : 'unknown', error instanceof HevyUnavailable ? '/?connect=unavailable' : '/?connect=failed');
	}
	if (!grant.hevyUserId) {
		store.dropOauth(state);
		refuse('token', 'user-id-missing', '/?connect=failed');
	}

	const user = store.upsertUser(grant.hevyUserId, grant.username ?? 'Hevy user', grant.tokens, grant.accessExpiresAt);

	if (here) {
		store.dropOauth(state);
		clearOauthCookie(cookies);
		// Never reuse a pre-login session id.
		if (locals.sessionId) store.destroySession(locals.sessionId);
		setSessionCookie(cookies, store.createSession(user.id));
		redirect(303, '/app');
	}

	// Another browser than the one that started (on a phone, the Hevy app hands back to the default
	// browser). Nobody is signed in by arriving here: this browser is asked to confirm, and the one
	// that started can pick the connection up itself.
	const address = clientKey(event);
	const claim = store.finishOauthElsewhere(state, user.id, address);
	if (!claim) refuse('return', 'attempt-gone-during-exchange', '/?connect=failed');
	console.info(JSON.stringify({ event: 'oauth_other_browser', address_known: address !== 'unknown' }));
	setClaimCookie(cookies, claim);
	redirect(303, '/auth/done');
};
