import { redirect } from '@sveltejs/kit';
import { getStore } from '#lib/server/context.ts';
import { clearSessionCookie } from '#lib/server/cookies.ts';
import type { RequestHandler } from './$types';

/**
 * "Disconnect & delete my data": removes the tokens, schedule, cached Hevy data and every
 * session for this user in one statement. Nothing about the user is kept afterwards.
 */
export const POST: RequestHandler = ({ cookies, locals }) => {
	if (locals.user) getStore().deleteUser(locals.user.id);
	clearSessionCookie(cookies);
	redirect(303, '/?deleted=1');
};
