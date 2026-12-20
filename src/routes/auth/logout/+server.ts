import { redirect } from '@sveltejs/kit';
import { getStore } from '#lib/server/context.ts';
import { clearSessionCookie } from '#lib/server/cookies.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ cookies, locals }) => {
	if (locals.sessionId) getStore().destroySession(locals.sessionId);
	clearSessionCookie(cookies);
	redirect(303, '/');
};
