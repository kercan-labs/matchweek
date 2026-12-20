import { redirect } from '@sveltejs/kit';
import { getSync } from '#lib/server/context.ts';
import type { RequestHandler } from './$types';

/** Drops the signed-in user's cached Hevy data so the next page load reads it again. */
export const POST: RequestHandler = ({ locals }) => {
	if (!locals.user) redirect(303, '/');
	getSync().refresh(locals.user.id);
	redirect(303, '/app?fresh=1');
};
