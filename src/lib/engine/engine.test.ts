import { describe, expect, it } from 'vitest';
import { lowerLoadOf, profileRoutine } from './classify';
import { applyTrims, evaluateSession, trimsFor } from './evaluate';
import { openLegDays, planWeek } from './plan';
import { minutesUntil, WEEK_MINUTES } from './time';
import type { LiftSlot, RoutineInput, SetType, SportEvent } from './types';

const sets = (n: number, type: SetType = 'normal') => Array.from({ length: n }, () => ({ type }));
const at = (h: number, m = 0) => h * 60 + m;

const legs: RoutineInput = {
	id: 'legs',
	title: 'Legs',
	exercises: [
		{ title: 'Squat (Barbell)', primaryMuscle: 'quadriceps', sets: [...sets(2, 'warmup'), ...sets(4)] },
		{ title: 'Romanian Deadlift (Barbell)', primaryMuscle: 'hamstrings', sets: sets(3) },
		{ title: 'Leg Press (Machine)', primaryMuscle: 'quadriceps', sets: [...sets(2), ...sets(1, 'failure')] },
		{ title: 'Standing Calf Raise', primaryMuscle: 'calves', sets: sets(3) }
	]
};
const push: RoutineInput = {
	id: 'push',
	title: 'Push',
	exercises: [
		{ title: 'Bench Press (Barbell)', primaryMuscle: 'chest', sets: sets(4) },
		{ title: 'Overhead Press (Dumbbell)', primaryMuscle: 'shoulders', sets: sets(4) },
		{ title: 'Lateral Raise (Dumbbell)', primaryMuscle: 'shoulders', sets: sets(3) },
		{ title: 'Triceps Pushdown', primaryMuscle: 'triceps', sets: sets(3) }
	]
};
const pull: RoutineInput = {
	id: 'pull',
	title: 'Pull',
	exercises: [
		{ title: 'Pull Up', primaryMuscle: 'lats', sets: sets(4) },
		{ title: 'Seated Row (Cable)', primaryMuscle: 'upper_back', sets: sets(4) },
		{ title: 'Bicep Curl (Dumbbell)', primaryMuscle: 'biceps', sets: sets(3) }
	]
};

// The first persona: 5-a-side Tuesday evening, volleyball Thursday evening, gym 07:00 Tue–Thu.
const personaEvents: SportEvent[] = [
	{ id: 'fives', sport: 'fiveaside', kind: 'match', weekday: 1, startMinute: at(21) },
	{ id: 'volley', sport: 'volleyball', kind: 'match', weekday: 3, startMinute: at(20, 30) }
];
const personaSlots: LiftSlot[] = [
	{ id: 'tue', weekday: 1, startMinute: at(7) },
	{ id: 'wed', weekday: 2, startMinute: at(7) },
	{ id: 'thu', weekday: 3, startMinute: at(7) }
];

describe('classification', () => {
	it('counts working leg sets and ignores warm-ups, calves and upper body', () => {
		const p = profileRoutine(legs);
		expect(p.legSets).toBe(10);
		expect(p.legFailureSets).toBe(1);
		expect(p.totalSets).toBe(13);
		expect(p.lowerLoad).toBe('high');
	});

	it('separates overhead pressing from other shoulder work', () => {
		const p = profileRoutine(push);
		expect(p.overheadSets).toBe(4);
		expect(p.upperSets).toBe(14);
		expect(p.lowerLoad).toBe('none');
	});

	it('treats jump exercises as jump load, not leg strength sets', () => {
		const p = profileRoutine({
			id: 'j',
			title: 'Power',
			exercises: [
				{ title: 'Box Jump', primaryMuscle: 'quadriceps', sets: sets(4) },
				{ title: 'Goblet Squat', primaryMuscle: 'quadriceps', sets: sets(3) }
			]
		});
		expect(p.jumpSets).toBe(4);
		expect(p.legSets).toBe(3);
		expect(p.lowerLoad).toBe('light');
	});

	it.each([
		[0, 0, 'none'],
		[4, 0, 'light'],
		[4, 1, 'hard'],
		[5, 0, 'hard'],
		[5, 1, 'high'],
		[8, 0, 'high']
	] as const)('%i leg sets with %i to failure is %s', (n, f, expected) => {
		expect(lowerLoadOf(n, f)).toBe(expected);
	});
});

describe('time', () => {
	it('wraps around the week', () => {
		expect(minutesUntil(6 * 1440 + 60, 60)).toBe(1440);
		expect(minutesUntil(100, 100)).toBe(WEEK_MINUTES);
	});
});

describe('single session', () => {
	const legProfile = profileRoutine(legs);

	it('flags a full leg session on the morning of a match (R10)', () => {
		const f = evaluateSession(personaSlots[0], legProfile, personaEvents);
		expect(f).toContainEqual(
			expect.objectContaining({ rule: 'R10', severity: 'conflict', eventId: 'fives', hours: 13 })
		);
	});

	it('flags Wednesday legs twice: after 5-a-side (R5) and before volleyball (R1)', () => {
		const f = evaluateSession(personaSlots[1], legProfile, personaEvents);
		expect(f).toContainEqual(
			expect.objectContaining({ rule: 'R5', code: 'hard-legs-after-match', hours: 9, windowHours: 48 })
		);
		expect(f).toContainEqual(
			expect.objectContaining({ rule: 'R1', code: 'hard-legs-before-match', hours: 36, windowHours: 72 })
		);
	});

	it('allows the trimmed session on a match morning, as a caution', () => {
		const before = evaluateSession(personaSlots[0], legProfile, personaEvents);
		const trims = trimsFor(legProfile, before);
		expect(trims).toEqual([{ kind: 'cap-leg-sets', to: 4 }, { kind: 'no-failure-sets' }]);
		const trimmed = applyTrims(legProfile, trims);
		expect(trimmed.lowerLoad).toBe('light');
		const after = evaluateSession(personaSlots[0], trimmed, personaEvents);
		expect(after).toEqual([
			expect.objectContaining({ rule: 'R10', severity: 'caution', code: 'light-legs-same-day-ok' })
		]);
	});

	it('does not allow even a light leg session finishing under six hours before a match', () => {
		const light = applyTrims(legProfile, [{ kind: 'cap-leg-sets', to: 4 }, { kind: 'no-failure-sets' }]);
		const lunchtime: LiftSlot = { id: 'x', weekday: 1, startMinute: at(15) };
		const f = evaluateSession(lunchtime, light, personaEvents);
		expect(f).toContainEqual(
			expect.objectContaining({ rule: 'R10', severity: 'conflict', code: 'light-legs-too-close', hours: 5 })
		);
	});

	it('uses the 48 h window for a normal leg session and 72 h for a high-volume one', () => {
		const match: SportEvent[] = [{ id: 'm', sport: 'football', kind: 'match', weekday: 5, startMinute: at(18) }];
		const wed: LiftSlot = { id: 'w', weekday: 2, startMinute: at(18) }; // ends 71 h before
		const hard = { ...legProfile, legSets: 6, legFailureSets: 0, lowerLoad: 'hard' as const };
		expect(evaluateSession(wed, hard, match).filter((f) => f.rule === 'R1')).toEqual([]);
		expect(evaluateSession(wed, legProfile, match)).toContainEqual(
			expect.objectContaining({ rule: 'R1', hours: 71, windowHours: 72 })
		);
	});

	it('gives a short leg session with a set to failure the 72 h window too, as R1 is written', () => {
		const match: SportEvent[] = [{ id: 'm', sport: 'football', kind: 'match', weekday: 5, startMinute: at(18) }];
		const wed: LiftSlot = { id: 'w', weekday: 2, startMinute: at(18) };
		const short = { ...legProfile, legSets: 4, legFailureSets: 1, lowerLoad: 'hard' as const };
		expect(evaluateSession(wed, short, match)).toContainEqual(expect.objectContaining({ rule: 'R1', windowHours: 72 }));
		expect(evaluateSession(wed, { ...short, legFailureSets: 0, lowerLoad: 'light' as const }, match).filter((f) => f.rule === 'R1')).toEqual([]);
	});

	it('keeps the third day for sports that load the legs or the jump heavily: padel, cycling and grappling get two', () => {
		const wed: LiftSlot = { id: 'w', weekday: 2, startMinute: at(18) }; // ends 71 h before
		const thu: LiftSlot = { id: 't', weekday: 3, startMinute: at(18) }; // ends 47 h before
		for (const sport of ['padel', 'cycling', 'grappling'] as const) {
			const match: SportEvent[] = [{ id: 'm', sport, kind: 'match', weekday: 5, startMinute: at(18) }];
			expect(evaluateSession(wed, legProfile, match).filter((f) => f.rule === 'R1')).toEqual([]);
			expect(evaluateSession(thu, legProfile, match)).toContainEqual(expect.objectContaining({ rule: 'R1', hours: 47, windowHours: 48 }));
		}
		for (const sport of ['football', 'basketball', 'volleyball', 'handball', 'tennis', 'running'] as const) {
			const match: SportEvent[] = [{ id: 'm', sport, kind: 'match', weekday: 5, startMinute: at(18) }];
			expect(evaluateSession(wed, legProfile, match)).toContainEqual(expect.objectContaining({ rule: 'R1', windowHours: 72 }));
		}
	});

	it('applies sport-specific windows after a match', () => {
		const nextMorning: LiftSlot = { id: 's', weekday: 3, startMinute: at(18) };
		const hard = { ...legProfile, legSets: 6, legFailureSets: 0, lowerLoad: 'hard' as const };
		const after = (sport: SportEvent['sport']) =>
			evaluateSession(nextMorning, hard, [
				{ id: 'm', sport, kind: 'match', weekday: 2, startMinute: at(10), durationMinutes: 60 }
			]).filter((f) => f.code === 'hard-legs-after-match');
		// 31 h after the final whistle
		expect(after('football')).toEqual([expect.objectContaining({ rule: 'R5', severity: 'conflict', windowHours: 48 })]);
		expect(after('fiveaside')).toEqual([expect.objectContaining({ rule: 'R5', severity: 'conflict', windowHours: 48 })]);
		// Past the first gap a moderate session (six sets, none to failure) is left alone; a heavy one is not.
		expect(after('basketball')).toEqual([]);
		const heavy = { ...legProfile, legSets: 9, legFailureSets: 0, lowerLoad: 'high' as const };
		const later = (sport: SportEvent['sport'], weekday: LiftSlot['weekday']) =>
			evaluateSession({ id: 's', weekday, startMinute: at(18) }, heavy, [{ id: 'm', sport, kind: 'match', weekday: 2, startMinute: at(10), durationMinutes: 60 }]).filter((f) => f.code === 'hard-legs-after-match');
		expect(later('basketball', 3)).toEqual([expect.objectContaining({ rule: 'R6', severity: 'caution', windowHours: 48 })]);
		// Football: 55 h after, the third day. A heavy session is cut to a moderate one, a moderate one stays.
		expect(later('football', 4)).toEqual([expect.objectContaining({ rule: 'R5', severity: 'caution', windowHours: 72 })]);
		expect(evaluateSession({ id: 's', weekday: 4, startMinute: at(18) }, hard, [{ id: 'm', sport: 'football', kind: 'match', weekday: 2, startMinute: at(10), durationMinutes: 60 }]).filter((f) => f.code === 'hard-legs-after-match')).toEqual([]);
		expect(after('volleyball')).toEqual([]);
		expect(after('padel')).toEqual([]);
	});

	it('treats a practice more leniently than a match (R3)', () => {
		const practice: SportEvent[] = [
			{ id: 'p', sport: 'basketball', kind: 'practice', weekday: 2, startMinute: at(19) }
		];
		const tue: LiftSlot = { id: 't', weekday: 1, startMinute: at(7) }; // 35 h before
		const wed: LiftSlot = { id: 'w', weekday: 2, startMinute: at(7) }; // 11 h before
		const hard = { ...legProfile, legSets: 6, legFailureSets: 0, lowerLoad: 'hard' as const };
		// A moderate session with no failure sets may come before a practice, even the same morning.
		expect(evaluateSession(tue, hard, practice)).toEqual([]);
		expect(evaluateSession(wed, hard, practice)).toEqual([]);
		// A heavy one (high volume, or sets to failure) inside 24 h is flagged, and cut only as far as moderate.
		const heavy = { ...legProfile, legSets: 10, legFailureSets: 1, lowerLoad: 'high' as const };
		expect(evaluateSession(tue, heavy, practice)).toEqual([]);
		const found = evaluateSession(wed, heavy, practice);
		expect(found).toEqual([expect.objectContaining({ rule: 'R3', severity: 'caution', hours: 11 })]);
		expect(trimsFor(heavy, found, (after) => evaluateSession(wed, after, practice))).toEqual([{ kind: 'cap-leg-sets', to: 7 }, { kind: 'no-failure-sets' }]);
		// Before a match the same morning the rules still object to a moderate session: down to a short one.
		const match: SportEvent[] = [{ ...practice[0], kind: 'match' }];
		const before = evaluateSession(wed, heavy, match);
		expect(trimsFor(heavy, before, (after) => evaluateSession(wed, after, match))[0]).toEqual({ kind: 'cap-leg-sets', to: 4 });
	});

	it('never restricts upper-body work around matches', () => {
		const f = evaluateSession(personaSlots[1], profileRoutine(pull), personaEvents);
		expect(f).toEqual([]);
	});

	it('labels overhead work before volleyball as a preference, and allows only a short upper session that morning', () => {
		const f = evaluateSession(personaSlots[2], profileRoutine(push), personaEvents);
		expect(f).toEqual([
			expect.objectContaining({ rule: 'P1', severity: 'note', eventId: 'volley' }),
			expect.objectContaining({ rule: 'R25', severity: 'conflict', code: 'hard-upper-same-day' })
		]);
	});
});

describe('week plan for the first persona', () => {
	const routines = [push, pull, legs].map(profileRoutine);
	const plan = planWeek(personaSlots, routines, personaEvents);
	const bySlot = Object.fromEntries(plan.assignments.map((a) => [a.slotId, a]));

	it('puts a trimmed leg session on Wednesday and upper body on both match mornings', () => {
		// Wednesday is the day after 5-a-side and the day before volleyball. A full leg session
		// breaks a rule in every slot; trimmed to a light one, Wednesday is the only slot where
		// it is neither a same-day session nor inside a post-match window for hard work.
		expect(bySlot.wed.routineId).toBe('legs');
		expect(bySlot.wed.trims).toEqual([{ kind: 'cap-leg-sets', to: 4 }, { kind: 'no-failure-sets' }]);
		expect(bySlot.tue.routineId).toBe('push');
		expect(bySlot.thu.routineId).toBe('pull');
	});

	it('keeps overhead pressing off the volleyball morning', () => {
		// The pulling day there has fewer than 12 sets, none to failure, and ends 13 h before the match: nothing to change (R25).
		expect(bySlot.thu.findings).toEqual([]);
		expect(bySlot.tue.findings).toEqual([]);
	});

	it('leaves no conflict or caution after trimming, only the day-before note', () => {
		const left = plan.assignments.flatMap((a) => a.remaining);
		expect(left).toEqual([
			expect.objectContaining({ rule: 'R9', severity: 'note', code: 'day-before-light-only', eventId: 'volley' })
		]);
	});

	it('keeps leg work in the week (R11)', () => {
		expect(plan.weekFindings).toEqual([]);
	});

	it('finds Saturday as the only open day for a full leg session', () => {
		expect(plan.openLegDays).toEqual([5]);
	});

	it('is deterministic', () => {
		expect(planWeek(personaSlots, routines, personaEvents)).toEqual(plan);
	});
});

describe('planner edge cases', () => {
	it('leaves a slot empty when there are fewer routines than slots, choosing the best slot', () => {
		const plan = planWeek(personaSlots, [profileRoutine(legs)], personaEvents);
		expect(plan.assignments).toHaveLength(1);
		expect(plan.assignments[0].slotId).toBe('wed');
	});

	it('reports routines that did not fit', () => {
		const plan = planWeek([personaSlots[0]], [push, pull, legs].map(profileRoutine), personaEvents);
		expect(plan.assignments).toHaveLength(1);
		expect(plan.unassigned).toHaveLength(2);
	});

	it('notes a week with no leg work', () => {
		const plan = planWeek(personaSlots, [push, pull].map(profileRoutine), personaEvents);
		expect(plan.weekFindings).toEqual([expect.objectContaining({ rule: 'R11' })]);
	});

	it('handles a week with no sport at all', () => {
		const plan = planWeek(personaSlots, [legs, push, pull].map(profileRoutine), []);
		expect(plan.assignments.flatMap((a) => a.findings)).toEqual([]);
		expect(plan.openLegDays).toEqual([0, 1, 2, 3, 4, 5, 6]);
	});

	it('handles no slots and no routines', () => {
		expect(planWeek([], [], personaEvents).assignments).toEqual([]);
		expect(openLegDays([], personaEvents)).toEqual([]);
	});
});
