import { redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { getHevy, getStore } from '#lib/server/context.ts';
import { clearOauthCookie, OAUTH_COOKIE, setSessionCookie } from '#lib/server/cookies.ts';
import { open, safeEqual } from '#lib/server/crypto.ts';
import { env } from '#lib/server/env.ts';
import { HevyUnavailable, oauthCode } from '#lib/server/hevy/client.ts';
import type { RequestHandler } from './$types';

const Pending = z.object({ state: z.string(), verifier: z.string(), expiresAt: z.number() });

function readPending(raw: string | undefined) {
	if (!raw) return undefined;
	try {
		const parsed = Pending.parse(JSON.parse(open(env().TOKEN_ENC_KEY, Buffer.from(raw, 'base64url'), 'oauth')));
		return parsed.expiresAt > Date.now() ? parsed : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Why a connection did not complete, for the operator. A fixed step name and a short cause only:
 * never the code, the state, a token, a cookie or anything else from the request.
 */
function refuse(step: string, reason: string, to: string): never {
	console.error(JSON.stringify({ event: 'oauth_failed', step, reason }));
	redirect(303, to);
}

/** Finishes the Hevy connection. Outcomes are reported with a fixed code, never with text from the request. */
export const GET: RequestHandler = async ({ url, cookies, locals }) => {
	const hadCookie = Boolean(cookies.get(OAUTH_COOKIE()));
	const pending = readPending(cookies.get(OAUTH_COOKIE()));
	clearOauthCookie(cookies); // single use, whatever happens next

	const state = url.searchParams.get('state');
	const code = url.searchParams.get('code');

	const refused = url.searchParams.get('error');
	if (refused === 'access_denied') refuse('authorize', 'access_denied', '/?connect=declined');
	if (refused) refuse('authorize', oauthCode(refused), '/?connect=failed');
	if (!pending) refuse('return', hadCookie ? 'pending-cookie-expired-or-unreadable' : 'pending-cookie-missing', '/?connect=failed');
	if (!state || !code) refuse('return', !code ? 'code-missing' : 'state-missing', '/?connect=failed');
	if (code.length > 2000) refuse('return', 'code-too-long', '/?connect=failed');
	if (!safeEqual(state, pending.state)) refuse('return', 'state-mismatch', '/?connect=failed');

	let grant;
	try {
		grant = await getHevy().exchangeCode(code, pending.verifier);
	} catch (error) {
		const reason = (error as { reason?: unknown }).reason;
		refuse('token', typeof reason === 'string' ? reason : error instanceof Error ? error.name : 'unknown', error instanceof HevyUnavailable ? '/?connect=unavailable' : '/?connect=failed');
	}
	if (!grant.hevyUserId) refuse('token', 'user-id-missing', '/?connect=failed');

	const store = getStore();
	const user = store.upsertUser(
		grant.hevyUserId,
		grant.username ?? 'Hevy user',
		grant.tokens,
		grant.accessExpiresAt
	);

	// Never reuse a pre-login session id.
	if (locals.sessionId) store.destroySession(locals.sessionId);
	setSessionCookie(cookies, store.createSession(user.id));
	redirect(303, '/app');
};
