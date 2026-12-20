import { describe, expect, it } from 'vitest';
import type { SportEvent } from './engine/types';
import { lookBack, suggestSlots, zonedInstant, type PastSession } from './lookback';
import { isOwnCopy, trimExercises } from './trim';

const TZ = 'Europe/Istanbul'; // UTC+3, no daylight saving
const utc = (iso: string) => Date.parse(iso);
const session = (startIso: string, legSets: number, legFailureSets = 0): PastSession => ({
	start: utc(startIso),
	end: utc(startIso) + 60 * 60 * 1000,
	legSets,
	legFailureSets
});

describe('time zones', () => {
	it('finds the instant of a local wall-clock time', () => {
		expect(zonedInstant(TZ, 2026, 12, 17, 20 * 60 + 30)).toBe(utc('2026-12-17T17:30:00Z'));
		expect(zonedInstant('UTC', 2026, 12, 17, 0)).toBe(utc('2026-12-17T00:00:00Z'));
	});

	it('handles a daylight-saving zone on both sides of the change', () => {
		expect(zonedInstant('Europe/Madrid', 2026, 7, 1, 12 * 60)).toBe(utc('2026-07-01T10:00:00Z'));
		expect(zonedInstant('Europe/Madrid', 2026, 12, 1, 12 * 60)).toBe(utc('2026-12-01T11:00:00Z'));
	});
});

describe('look-back', () => {
	const volley: SportEvent = { id: 'volley', sport: 'volleyball', kind: 'match', weekday: 3, startMinute: 20 * 60 + 30 };
	const now = utc('2026-12-19T12:00:00Z'); // a Saturday
	// Thursday 17 Dec 2026, 20:30 Istanbul = 17:30 UTC
	const sessions = [
		session('2026-12-17T04:00:00Z', 3), // Thu 07:00 local, ends 12.5 h before
		session('2026-12-16T04:00:00Z', 10, 1), // Wed 07:00 local, ends 36.5 h before
		session('2026-12-14T15:00:00Z', 6), // Mon 18:00 local, ends 73.5 h before: outside
		session('2026-12-01T04:00:00Z', 0)
	];

	it('buckets leg sets by hours before the match, in the user\'s time zone', () => {
		const rows = lookBack(sessions, [volley], TZ, now);
		expect(rows[0]).toEqual({ eventId: 'volley', at: utc('2026-12-17T17:30:00Z'), legSets: [3, 10, 0], insideWindow: true });
	});

	it('lists one row per past match the history covers, newest first, and none in the future', () => {
		const rows = lookBack(sessions, [volley], TZ, now);
		expect(rows.map((r) => new Date(r.at).toISOString().slice(0, 10))).toEqual(['2026-12-17', '2026-12-10']);
		expect(rows[1].legSets).toEqual([0, 0, 0]);
		expect(rows[1].insideWindow).toBe(false);
	});

	it('does not flag a light session, and ignores practices', () => {
		const light = lookBack([session('2026-12-16T04:00:00Z', 4), session('2026-12-01T04:00:00Z', 0)], [volley], TZ, now);
		expect(light[0]).toMatchObject({ legSets: [0, 4, 0], insideWindow: false });
		expect(lookBack(sessions, [{ ...volley, kind: 'practice' }], TZ, now)).toEqual([]);
	});

	it('falls back to UTC for an unknown time zone instead of failing', () => {
		expect(() => lookBack(sessions, [volley], 'Not/AZone', now)).not.toThrow();
	});
});

describe('slot suggestions', () => {
	it('suggests the weekday and hour trained at least twice, in local time', () => {
		const s = [
			session('2026-12-15T04:02:00Z', 0), // Tue 07:02
			session('2026-12-08T03:55:00Z', 0), // Tue 06:55
			session('2026-12-16T04:00:00Z', 0), // Wed 07:00
			session('2026-12-09T04:10:00Z', 0), // Wed 07:10
			session('2026-12-12T09:00:00Z', 0) // a one-off Saturday
		];
		expect(suggestSlots(s, TZ)).toEqual([
			{ id: 'auto-1', weekday: 1, startMinute: 420, durationMinutes: 60 },
			{ id: 'auto-2', weekday: 2, startMinute: 420, durationMinutes: 60 }
		]);
	});
});

describe('trimming a routine', () => {
	const set = (type: 'warmup' | 'normal' | 'failure' | 'dropset', weight_kg = 100) => ({ type, weight_kg, reps: 5 });
	const routine = [
		{ title: 'Squat (Barbell)', exercise_template_id: 'SQ', rest_seconds: 180, sets: [set('warmup', 60), set('normal'), set('normal'), set('normal'), set('normal')] },
		{ title: 'Romanian Deadlift (Barbell)', exercise_template_id: 'RDL', sets: [set('normal'), set('normal'), set('normal')] },
		{ title: 'Leg Press (Machine)', exercise_template_id: 'LP', sets: [set('normal'), set('normal'), set('failure')] },
		{ title: 'Box Jump', exercise_template_id: 'BJ', sets: [set('normal'), set('normal')] },
		{ title: 'Standing Calf Raise', exercise_template_id: 'CR', sets: [set('normal'), set('normal'), set('failure')] }
	];
	const muscles = { SQ: 'quadriceps', RDL: 'hamstrings', LP: 'quadriceps', BJ: 'quadriceps', CR: 'calves' };
	const frozen = JSON.stringify(routine);

	const result = trimExercises(routine, muscles, [
		{ kind: 'cap-leg-sets', to: 4 },
		{ kind: 'no-failure-sets' },
		{ kind: 'drop-jump-sets' }
	]);

	it('keeps two working sets on the first two leg lifts, the weight and the warm-up', () => {
		expect(result.exercises.map((e) => e.title)).toEqual(['Squat (Barbell)', 'Romanian Deadlift (Barbell)', 'Standing Calf Raise']);
		expect(result.exercises[0].sets).toEqual([set('warmup', 60), set('normal'), set('normal')]);
		expect(result.exercises[0].rest_seconds).toBe(180);
		expect(result.exercises[1].sets).toHaveLength(2);
	});

	it('leaves non-leg work alone, including its failure sets', () => {
		expect(result.exercises[2].sets).toEqual(routine[4].sets);
	});

	it('reports every change for the preview', () => {
		expect(result.changes).toEqual([
			{ title: 'Squat (Barbell)', change: 'fewer-sets', before: 4, after: 2, softened: 0 },
			{ title: 'Romanian Deadlift (Barbell)', change: 'fewer-sets', before: 3, after: 2, softened: 0 },
			{ title: 'Leg Press (Machine)', change: 'removed', before: 3, after: 0, softened: 0 },
			{ title: 'Box Jump', change: 'removed', before: 2, after: 0, softened: 0 },
			{ title: 'Standing Calf Raise', change: 'unchanged', before: 3, after: 3, softened: 0 }
		]);
	});

	it('turns failure sets on leg lifts into normal sets when they survive the cap', () => {
		const r = trimExercises([routine[2]], muscles, [{ kind: 'no-failure-sets' }]);
		expect(r.exercises[0].sets.map((s) => s.type)).toEqual(['normal', 'normal', 'normal']);
		expect(r.changes[0]).toMatchObject({ change: 'no-failure', softened: 1 });
	});

	it('halves overhead pressing and rounds in the lifter\'s favour', () => {
		const press = [{ title: 'Overhead Press (Barbell)', exercise_template_id: 'OHP', sets: [set('normal'), set('normal'), set('normal')] }];
		const r = trimExercises(press, { OHP: 'shoulders' }, [{ kind: 'halve-overhead-sets' }]);
		expect(r.exercises[0].sets).toHaveLength(2);
	});

	it('never modifies its input', () => {
		expect(JSON.stringify(routine)).toBe(frozen);
	});

	it('recognises the copies this app makes, so they are never planned again', () => {
		expect(isOwnCopy('Sat · Legs · match week')).toBe(true);
		expect(isOwnCopy('Legs')).toBe(false);
	});
});
