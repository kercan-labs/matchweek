import { redirect } from '@sveltejs/kit';
import { getHevy } from '#lib/server/context.ts';
import { setOauthCookie } from '#lib/server/cookies.ts';
import { randomToken, seal } from '#lib/server/crypto.ts';
import { env } from '#lib/server/env.ts';
import type { RequestHandler } from './$types';

/** Starts the Hevy connection. A GET with no side effect beyond a short-lived, single-use cookie. */
export const GET: RequestHandler = ({ cookies }) => {
	const state = randomToken(32);
	const verifier = randomToken(48);
	const payload = JSON.stringify({ state, verifier, expiresAt: Date.now() + 10 * 60 * 1000 });
	setOauthCookie(cookies, seal(env().TOKEN_ENC_KEY, payload, 'oauth').toString('base64url'));
	const target = getHevy().authorizeUrl(state, verifier);
	redirect(302, target, { external: [new URL(target).origin] });
};
