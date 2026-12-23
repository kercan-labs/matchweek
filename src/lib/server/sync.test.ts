import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openDb } from './db';
import type { Hevy } from './hevy/client';
import type { Workout } from './hevy/schemas';
import { Store } from './store';
import { Sync } from './sync';
import { buildWeek } from '../week';
import { backShoulders, chestBack, lower, MUSCLES, schedule, twoMatches } from '../week.fixtures';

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

describe('sessions already done this week', () => {
	// Week of Monday 21 December 2026; lifting on Tuesday, Wednesday and Thursday.
	const at = (day: number, hour: number) => new Date(Date.UTC(2026, 11, day, hour)).toISOString();
	const done = (id: string, routine: string, day: number, hour = 18): Workout => ({ ...workout(id, routine), start_time: at(day, hour), end_time: at(day, hour + 1) });
	const routines = [chestBack('a', 'Tue · Upper A'), lower('b', 'Wed · Lower'), backShoulders('c', 'Thu · Upper B')];

	function setup(workouts: Workout[]) {
		const store = new Store(openDb(':memory:'), randomBytes(32), randomBytes(32));
		const user = store.upsertUser('h', 'u', { access: 'a', refresh: 'r' }, Date.now() + 3600_000).id;
		store.putCopy(user, 'copy-a', 'a');
		const templates = [{ id: 'SQ', title: 'Squat (Barbell)', type: 'weight_reps', primary_muscle_group: 'quadriceps', secondary_muscle_groups: [], is_custom: false }];
		const hevy = { workoutsSince: async () => workouts, templates: async () => templates, template: async () => templates[0] } as unknown as Hevy;
		const sync = new Sync(store, hevy);
		const week = async () =>
			buildWeek({ routines, muscles: MUSCLES, schedule: { ...schedule(twoMatches, [1, 2, 3]), timeZone: 'UTC' }, sessions: await sync.pastSessions(user), now: Date.UTC(2026, 11, 25, 12), which: 'this' });
		return { sync, user, week };
	}
	const card = (week: Awaited<ReturnType<ReturnType<typeof setup>['week']>>, id: string) => week.days.find((d) => d.lift?.routineId === id)!;

	it('marks a session done whether it was started from the copy or from the routine itself', async () => {
		const { week } = setup([done('w1', 'copy-a', 22), done('w2', 'b', 23)]);
		const w = await week();
		expect(w.done).toBe(2);
		expect(w.lifts).toBe(3);
		expect(card(w, 'a').lift!.done).toEqual({ weekday: card(w, 'a').weekday, otherDay: false });
		expect(card(w, 'b').lift!.done?.otherDay).toBe(false);
		expect(card(w, 'c').lift!.done).toBeUndefined();
	});

	it('goes by the routine, not the day: a session done on another day says which day it was', async () => {
		// Thursday's routine, done on Friday.
		const { week } = setup([done('w1', 'c', 25, 8)]);
		const w = await week();
		expect(card(w, 'c').weekday).not.toBe(4);
		expect(card(w, 'c').lift!.done).toEqual({ weekday: 4, otherDay: true });
		expect(w.done).toBe(1);
	});

	it('counts one workout once, and nothing from other weeks or without a routine', async () => {
		const { week } = setup([done('w0', 'a', 15), { ...done('w1', 'a', 22), routine_id: null }, done('w2', 'a', 22), done('w3', 'a', 23)]);
		expect((await week()).done).toBe(1);
	});

	it('drops a workout deleted in Hevy after a refresh, from the done marks and from the history', async () => {
		const workouts = [done('w1', 'copy-a', 22), done('w2', 'b', 23)];
		const { sync, user, week } = setup(workouts);
		expect((await week()).done).toBe(2);
		expect((await week()).load.weeks.at(-1)!.legs).toBeGreaterThan(0);

		workouts.pop();
		// Until the refresh the cached copy still counts it.
		expect((await week()).done).toBe(2);
		sync.refresh(user);
		const after = await week();
		expect(after.done).toBe(1);
		expect(card(after, 'b').lift!.done).toBeUndefined();
		expect(await sync.pastSessions(user)).toHaveLength(1);
	});
});
