import { error, json } from '@sveltejs/kit';
import { getStore } from '#lib/server/context.ts';
import { ScheduleSchema } from '#lib/schedule.ts';
import type { RequestHandler } from './$types';

/** Saves the signed-in user's week. The owner is always the session's user, never a value from the request. */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) error(401, 'Not connected.');
	const raw = await request.text();
	if (raw.length > 20_000) error(413, 'Schedule too large.');
	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		error(400, 'Invalid schedule.');
	}
	const parsed = ScheduleSchema.safeParse(body);
	if (!parsed.success) error(400, 'Invalid schedule.');
	getStore().setSchedule(locals.user.id, JSON.stringify(parsed.data));
	return json({ ok: true });
};
