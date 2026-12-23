import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openDb } from './db';
import type { Hevy } from './hevy/client';
import type { Workout } from './hevy/schemas';
import { Store } from './store';
import { Sync } from './sync';

const workout = (id: string, routine: string | null): Workout => ({
	id,
	title: '',
	routine_id: routine,
	start_time: '2026-12-21T18:00:00+00:00',
	end_time: '2026-12-21T19:00:00+00:00',
	exercises: [{ title: 'Squat (Barbell)', exercise_template_id: 'SQ', sets: [{ type: 'normal', weight_kg: 100, reps: 5 }] }]
});

describe('past sessions', () => {
	it('counts a workout done from a Matchweek copy as the routine it was copied from', async () => {
		const store = new Store(openDb(':memory:'), randomBytes(32), randomBytes(32));
		const user = store.upsertUser('h', 'u', { access: 'a', refresh: 'r' }, Date.now() + 3600_000).id;
		store.putCopy(user, 'copy-of-legs', 'legs');
		const hevy = {
			workoutsSince: async () => [workout('w1', 'copy-of-legs'), workout('w2', 'legs'), workout('w3', 'push'), workout('w4', null)],
			templates: async () => [],
			customTemplates: async () => []
		} as unknown as Hevy;
		const sessions = await new Sync(store, hevy).pastSessions(user);
		// Training from the folder, as the app asks, must not hide the athlete's habits from the next plan.
		expect(sessions.map((s) => s.routineId)).toEqual(['legs', 'legs', 'push', null]);
	});
});
