import { error, redirect } from '@sveltejs/kit';
import { getStore } from '#lib/server/context.ts';
import { clearSessionCookie } from '#lib/server/cookies.ts';
import type { RequestHandler } from './$types';

/**
 * "Disconnect & delete my data": removes the tokens, schedule, cached Hevy data and every
 * session for this user in one statement. Nothing about the user is kept afterwards.
 * Nothing in the user's Hevy account is changed.
 */
export const POST: RequestHandler = async ({ cookies, locals, request }) => {
	// Not on one click: the word has to be typed, and it is checked here too, not only in the page.
	const form = await request.formData().catch(() => undefined);
	if (form?.get('confirm')?.toString().trim() !== 'DELETE') error(400, 'Type DELETE to confirm.');
	if (locals.user) getStore().deleteUser(locals.user.id);
	clearSessionCookie(cookies);
	redirect(303, '/?deleted=1');
};
