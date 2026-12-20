import { redirect } from '@sveltejs/kit';
import { getSync } from '#lib/server/context.ts';
import type { RequestHandler } from './$types';

/** Drops the signed-in user's cached Hevy data so the next page load reads it again. */
export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) redirect(303, '/');
	getSync().refresh(locals.user.id);
	// Stay on the week the visitor was looking at.
	const week = (await request.formData().catch(() => undefined))?.get('week');
	redirect(303, `/app?fresh=1${week === 'this' || week === 'next' ? `&week=${week}` : ''}`);
};
