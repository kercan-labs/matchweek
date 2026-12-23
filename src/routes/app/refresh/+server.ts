import { redirect } from '@sveltejs/kit';
import { getStore, getSync } from '#lib/server/context.ts';
import { clearSessionCookie } from '#lib/server/cookies.ts';
import { ReconnectRequired } from '#lib/server/hevy/client.ts';
import type { RequestHandler } from './$types';

/**
 * Drops the signed-in user's cached Hevy data and reads the workouts again, so the page can say
 * what the refresh found: workouts that are new, and workouts that are no longer in Hevy.
 */
export const POST: RequestHandler = async ({ locals, request, cookies }) => {
	if (!locals.user) redirect(303, '/');
	const userId = locals.user.id;
	const before = getStore().getCache(userId, 'workouts');
	getSync().refresh(userId);
	let found = '';
	let expired = false;
	if (before) {
		try {
			const had = new Set((JSON.parse(before) as { id: string }[]).map((w) => w.id));
			const now = new Set((await getSync().recentWorkouts(userId)).map((w) => w.id));
			const added = [...now].filter((id) => !had.has(id)).length;
			const gone = [...had].filter((id) => !now.has(id)).length;
			found = `&new=${added}&gone=${gone}`;
		} catch (error) {
			// The connection was revoked in Hevy: signed out, as on any other page. Otherwise Hevy
			// did not answer, and the page load that follows says so.
			expired = error instanceof ReconnectRequired;
		}
	}
	if (expired) {
		clearSessionCookie(cookies);
		redirect(303, '/?connect=expired');
	}
	// Stay on the week the visitor was looking at.
	const week = (await request.formData().catch(() => undefined))?.get('week');
	redirect(303, `/app?fresh=1${found}${week === 'this' || week === 'next' ? `&week=${week}` : ''}`);
};
