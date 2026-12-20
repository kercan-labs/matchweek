import { redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { getHevy, getStore } from '#lib/server/context.ts';
import { clearOauthCookie, OAUTH_COOKIE, setSessionCookie } from '#lib/server/cookies.ts';
import { open, safeEqual } from '#lib/server/crypto.ts';
import { env } from '#lib/server/env.ts';
import { HevyUnavailable } from '#lib/server/hevy/client.ts';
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

/** Finishes the Hevy connection. Outcomes are reported with a fixed code, never with text from the request. */
export const GET: RequestHandler = async ({ url, cookies, locals }) => {
	const pending = readPending(cookies.get(OAUTH_COOKIE()));
	clearOauthCookie(cookies); // single use, whatever happens next

	const state = url.searchParams.get('state');
	const code = url.searchParams.get('code');

	if (url.searchParams.get('error') === 'access_denied') redirect(303, '/?connect=declined');
	if (!pending || !state || !code || code.length > 2000 || !safeEqual(state, pending.state)) {
		redirect(303, '/?connect=failed');
	}

	let grant;
	try {
		grant = await getHevy().exchangeCode(code, pending.verifier);
	} catch (error) {
		redirect(303, error instanceof HevyUnavailable ? '/?connect=unavailable' : '/?connect=failed');
	}
	if (!grant.hevyUserId) redirect(303, '/?connect=failed');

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
