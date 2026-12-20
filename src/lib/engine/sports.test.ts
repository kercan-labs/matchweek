import { describe, expect, it } from 'vitest';
import { profileRoutine } from './classify';
import { evaluateSession } from './evaluate';
import { eventLabel, hoursAfter, loadsLegs, profileOf, sessionWord, SPORT_PROFILES } from './sports';
import type { LiftSlot, RoutineInput, Sport, SportEvent } from './types';

const sets = (n: number, type: 'normal' | 'failure' = 'normal') => Array.from({ length: n }, () => ({ type, weightKg: 60 }));
const legs: RoutineInput = {
	id: 'legs',
	title: 'Workout 1',
	exercises: [
		{ title: 'Squat (Barbell)', primaryMuscle: 'quadriceps', sets: sets(4) },
		{ title: 'Romanian Deadlift (Barbell)', primaryMuscle: 'hamstrings', sets: sets(4) }
	]
};
const upper: RoutineInput = {
	id: 'upper',
	title: 'Workout 2',
	exercises: [
		{ title: 'Bench Press (Barbell)', primaryMuscle: 'chest', sets: sets(5) },
		{ title: 'Overhead Press (Barbell)', primaryMuscle: 'shoulders', sets: sets(4) },
		{ title: 'Lat Pulldown (Cable)', primaryMuscle: 'lats', sets: sets(4) }
	]
};
const trunk: RoutineInput = {
	id: 'trunk',
	title: 'Workout 3',
	exercises: [
		{ title: 'Back Extension (Weighted)', primaryMuscle: 'lower_back', sets: sets(4) },
		{ title: 'Cable Crunch', primaryMuscle: 'abdominals', sets: sets(4) }
	]
};

const event = (sport: Sport, weekday: SportEvent['weekday'], extra: Partial<SportEvent> = {}): SportEvent => ({
	id: 'e',
	sport,
	kind: 'match',
	weekday,
	startMinute: 19 * 60,
	...extra
});
const slot = (weekday: LiftSlot['weekday'], startMinute = 7 * 60): LiftSlot => ({ id: 's', weekday, startMinute });
const rules = (routine: RoutineInput, s: LiftSlot, e: SportEvent) => evaluateSession(s, profileRoutine(routine), [e]).map((f) => `${f.rule}:${f.severity}`);

describe('sport profiles', () => {
	it('covers the first-version sports with levels from 0 to 3 on four regions', () => {
		expect(Object.keys(SPORT_PROFILES).sort()).toEqual(
			['basketball', 'cycling', 'fiveaside', 'football', 'grappling', 'handball', 'padel', 'running', 'striking', 'swimming', 'tennis', 'volleyball'].sort()
		);
		for (const p of Object.values(SPORT_PROFILES)) {
			for (const key of ['legs', 'upper', 'trunk', 'jump'] as const) expect([0, 1, 2, 3]).toContain(p[key]);
			expect(p.minutes).toBeGreaterThanOrEqual(45);
		}
	});

	it('speaks each sport\'s own language', () => {
		expect(sessionWord({ sport: 'volleyball' }, 'match')).toBe('match');
		expect(sessionWord({ sport: 'running' }, 'match')).toBe('race');
		expect(sessionWord({ sport: 'cycling' }, 'practice')).toBe('ride');
		expect(sessionWord({ sport: 'striking' }, 'match')).toBe('fight');
		expect(sessionWord({ sport: 'grappling' }, 'match')).toBe('competition');
		expect(eventLabel({ sport: 'running' }, 'practice')).toBe('Run');
		expect(eventLabel({ sport: 'running' }, 'match')).toBe('Running race');
		expect(eventLabel({ sport: 'grappling' }, 'match')).toBe('Grappling competition');
		expect(profileOf({ sport: 'swimming' }).dayWord).toBe('race day');
		expect(profileOf({ sport: 'striking' }).dayWord).toBe('fight day');
		expect(profileOf({ sport: 'handball' }).dayWord).toBe('MD');
	});

	it('sets recovery hours by sport and, for endurance, by how long the race was', () => {
		expect(hoursAfter(event('football', 5)).conflict).toBe(72);
		expect(hoursAfter(event('fiveaside', 5)).conflict).toBe(48);
		expect(hoursAfter(event('basketball', 5))).toEqual({ conflict: 24, caution: 48 });
		expect(hoursAfter(event('volleyball', 5)).conflict).toBe(24);
		expect(hoursAfter(event('handball', 5)).conflict).toBe(48);
		expect(hoursAfter(event('tennis', 5)).conflict).toBe(48);
		expect(hoursAfter(event('padel', 5)).conflict).toBe(24);
		expect(hoursAfter(event('swimming', 5)).conflict).toBe(24);
		expect(hoursAfter(event('grappling', 5)).conflict).toBe(48);
		expect(hoursAfter(event('running', 6, { durationMinutes: 50 })).conflict).toBe(24);
		expect(hoursAfter(event('running', 6, { durationMinutes: 110 })).conflict).toBe(72);
		expect(hoursAfter(event('running', 6, { durationMinutes: 240 })).conflict).toBe(168);
		expect(hoursAfter(event('cycling', 6)).conflict).toBe(24);
		expect(hoursAfter(event('cycling', 6, { durationMinutes: 300 })).conflict).toBe(48);
	});
});

describe('rules follow the profile, not the sport\'s name', () => {
	it('keeps hard legs away from any competition that loads the legs', () => {
		for (const sport of ['football', 'handball', 'tennis', 'running', 'cycling', 'grappling'] as const) {
			expect(rules(legs, slot(4), event(sport, 5)), sport).toContain('R1:conflict');
		}
	});

	it('does not restrict legs around a sport that barely uses them', () => {
		expect(loadsLegs({ sport: 'swimming' })).toBe(false);
		expect(rules(legs, slot(4), event('swimming', 5))).toEqual([]);
		expect(rules(legs, slot(6, 9 * 60), event('swimming', 5))).toEqual([]);
	});

	it('holds legs back for a week after a marathon and a day after a 10 km race', () => {
		const marathon = event('running', 6, { startMinute: 9 * 60, durationMinutes: 240 });
		expect(rules(legs, slot(3), marathon)).toContain('R23:conflict');
		const tenK = event('running', 6, { startMinute: 9 * 60, durationMinutes: 50 });
		expect(rules(legs, slot(1), tenK)).toEqual([]);
		expect(rules(legs, slot(0), tenK)).toContain('R23:conflict');
	});

	it('flags a big upper-body session on the day of a shoulder-heavy sport, as an untested caution', () => {
		for (const sport of ['volleyball', 'handball', 'tennis', 'swimming', 'striking'] as const) {
			expect(rules(upper, slot(5), event(sport, 5)), sport).toContain('R24:caution');
		}
		expect(rules(upper, slot(5), event('football', 5))).toEqual([]);
		expect(rules(upper, slot(5), event('running', 5))).toEqual([]);
		// The day before is left alone: nothing supports a longer window for the upper body.
		expect(rules(upper, slot(4), event('handball', 5))).not.toContain('R24:caution');
	});

	it('keeps loaded trunk work away from a grappling competition, and nowhere else', () => {
		expect(rules(trunk, slot(4), event('grappling', 5))).toContain('R24:caution');
		expect(rules(trunk, slot(4), event('volleyball', 5))).toEqual([]);
	});

	it('counts gym jumps only in volleyball and basketball weeks, where the evidence is', () => {
		const jumps: RoutineInput = { id: 'j', title: 'x', exercises: [{ title: 'Box Jump', primaryMuscle: 'quadriceps', sets: sets(3) }] };
		expect(rules(jumps, slot(0), event('volleyball', 5))).toContain('R14:caution');
		expect(rules(jumps, slot(0), event('basketball', 5))).toContain('R14:caution');
		expect(rules(jumps, slot(0), event('football', 5))).not.toContain('R14:caution');
		expect(rules(jumps, slot(0), event('cycling', 5))).toEqual([]);
	});
});

describe('"Other sport": the user\'s own region levels', () => {
	const other = (levels: SportEvent['levels'], extra: Partial<SportEvent> = {}) => event('other', 5, { levels, ...extra });

	it('treats a leg-heavy sport like the leg-heavy sports it knows', () => {
		const rugby = other({ legs: 3, upper: 2, trunk: 2, jump: 3 });
		expect(hoursAfter(rugby).conflict).toBe(48);
		expect(hoursAfter({ ...rugby, durationMinutes: 90 }).conflict).toBe(72);
		expect(rules(legs, slot(4), rugby)).toContain('R1:conflict');
	});

	it('leaves legs alone for a sport described as upper-body only', () => {
		const climbing = other({ legs: 1, upper: 3, trunk: 2, jump: 0 });
		expect(rules(legs, slot(4), climbing)).toEqual([]);
		expect(rules(upper, slot(5), climbing)).toContain('R24:caution');
		expect(hoursAfter(climbing).conflict).toBe(24);
	});

	it('falls back to moderate when no levels were given, and never trusts odd values', () => {
		expect(profileOf({ sport: 'other' })).toMatchObject({ legs: 2, upper: 2, trunk: 2, jump: 2 });
		expect(profileOf({ sport: 'other', levels: { legs: 9, upper: -1, trunk: 1.5, jump: 3 } })).toMatchObject({ legs: 2, upper: 2, trunk: 2, jump: 3 });
	});
});
