import { json } from '@sveltejs/kit';
import { getStore } from '#lib/server/context.ts';
import { clearOauthCookie, OAUTH_COOKIE, setSessionCookie } from '#lib/server/cookies.ts';
import { readStarted } from '#lib/server/oauth.ts';
import { clientKey } from '#lib/server/ratelimit.ts';
import type { RequestHandler } from './$types';

/**
 * Asked by the tab that started a connection while it waits: was it finished in another browser?
 * Only the browser holding the cookie from the start can ask, it is answered from that cookie
 * alone, and it is signed in once, when it asks from the address the return came from.
 */
export const POST: RequestHandler = (event) => {
	const { cookies, locals } = event;
	const started = readStarted(cookies.get(OAUTH_COOKIE()));
	if (!started) return json({ state: 'none' });
	const store = getStore();
	const result = store.pollOauth(started.state, started.poll, clientKey(event));
	if (result.state === 'none') clearOauthCookie(cookies);
	if (result.state !== 'done') return json({ state: result.state });
	clearOauthCookie(cookies);
	if (locals.sessionId) store.destroySession(locals.sessionId);
	setSessionCookie(cookies, store.createSession(result.userId));
	console.info(JSON.stringify({ event: 'oauth_picked_up' }));
	return json({ state: 'done' });
};
