import { describe, expect, it } from 'vitest';
import { profileRoutine } from './classify';
import { evaluateSession } from './evaluate';
import { eventLabel, hoursAfter, legHoursBefore, loadsLegs, minutesOf, profileOf, sessionWord, SPORT_PROFILES, upperHoursAfter } from './sports';
import { applyTrims, trimsFor } from './evaluate';
import { ScheduleSchema } from '../schedule';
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
			['basketball', 'cycling', 'fiveaside', 'football', 'grappling', 'handball', 'padel', 'running', 'swimming', 'tennis', 'volleyball'].sort()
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
		expect(sessionWord({ sport: 'grappling' }, 'match')).toBe('competition');
		expect(eventLabel({ sport: 'running' }, 'practice')).toBe('Run');
		expect(eventLabel({ sport: 'running' }, 'match')).toBe('Running race');
		expect(eventLabel({ sport: 'grappling' }, 'match')).toBe('Grappling competition');
		expect(profileOf({ sport: 'swimming' }).dayWord).toBe('race day');
		expect(profileOf({ sport: 'grappling' }).dayWord).toBe('comp day');
		expect(eventLabel({ sport: 'running', distance: 'half' }, 'match')).toBe('Half marathon');
		expect(eventLabel({ sport: 'running', distance: '10k' }, 'match')).toBe('10K race');
		expect(profileOf({ sport: 'handball' }).dayWord).toBe('MD');
	});

	it('sets recovery hours by sport and, for endurance, by how long the race was', () => {
		expect(hoursAfter(event('football', 5))).toEqual({ conflict: 48, caution: 72 });
		expect(hoursAfter(event('fiveaside', 5)).conflict).toBe(48);
		expect(hoursAfter(event('basketball', 5))).toEqual({ conflict: 24, caution: 48 });
		expect(hoursAfter(event('volleyball', 5)).conflict).toBe(24);
		expect(hoursAfter(event('handball', 5)).conflict).toBe(48);
		expect(hoursAfter(event('tennis', 5)).conflict).toBe(24);
		expect(hoursAfter(event('tennis', 5, { durationMinutes: 180 })).conflict).toBe(48);
		expect(hoursAfter(event('tennis', 5, { durationMinutes: 180, doubles: true })).conflict).toBe(24);
		expect(hoursAfter(event('padel', 5)).conflict).toBe(24);
		expect(hoursAfter(event('swimming', 5)).conflict).toBe(24);
		expect(hoursAfter(event('grappling', 5)).conflict).toBe(48);
		expect(hoursAfter(event('running', 6, { durationMinutes: 50 })).conflict).toBe(24);
		expect(hoursAfter(event('running', 6, { durationMinutes: 110 })).conflict).toBe(72);
		expect(hoursAfter(event('running', 6, { durationMinutes: 240 }))).toEqual({ conflict: 168, caution: 336 });
		// A named distance decides, whatever the finish time.
		expect(hoursAfter(event('running', 6, { distance: '5k' })).conflict).toBe(24);
		expect(hoursAfter(event('running', 6, { distance: '10k' })).conflict).toBe(48);
		expect(hoursAfter(event('running', 6, { distance: 'half', durationMinutes: 85 })).conflict).toBe(72);
		expect(hoursAfter(event('running', 6, { distance: 'ultra' })).conflict).toBe(336);
		expect(minutesOf(event('running', 6, { distance: 'marathon' }))).toBe(265);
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

	it('around a sport that barely uses the legs, keeps hard legs off the day before and the day itself, and nothing more', () => {
		expect(loadsLegs({ sport: 'swimming' })).toBe(false);
		// Two days before, and the morning after: free.
		expect(rules(legs, slot(3, 19 * 60), event('swimming', 5))).toEqual([]);
		expect(rules(legs, slot(6, 9 * 60), event('swimming', 5))).toEqual([]);
		// The evening before and the race morning: not a hard leg session.
		expect(rules(legs, slot(4, 20 * 60), event('swimming', 5))).toEqual(['R9:conflict']);
		expect(rules(legs, slot(5), event('swimming', 5))).toEqual(['R10:conflict']);
		// A swim practice changes nothing for the legs.
		expect(rules(legs, slot(5), event('swimming', 5, { kind: 'practice' }))).toEqual([]);
	});

	it('plans no leg work at all in the three days after a marathon or an ultra', () => {
		const light: RoutineInput = { id: 'l', title: 'x', exercises: [{ title: 'Squat (Barbell)', primaryMuscle: 'quadriceps', sets: sets(3) }] };
		const marathon = event('running', 6, { startMinute: 9 * 60, distance: 'marathon', date: '2027-01-03', week: -1 });
		// Tuesday 07:00 is 42 h after the finish; Thursday is past the three days, where a short session is fine.
		expect(evaluateSession(slot(1), profileRoutine(light), [marathon]).map((f) => f.code)).toEqual(['legs-right-after-race']);
		expect(evaluateSession(slot(3), profileRoutine(light), [marathon])).toEqual([]);
		const half = { ...marathon, distance: 'half' as const };
		expect(evaluateSession(slot(1), profileRoutine(light), [half])).toEqual([]);
	});

	it('does not let an easy practice change the lifting', () => {
		const press: RoutineInput = { id: 'p', title: 'x', exercises: [{ title: 'Overhead Press (Barbell)', primaryMuscle: 'shoulders', sets: sets(4) }] };
		expect(rules(press, slot(5), event('swimming', 5, { kind: 'practice' }))).toEqual(['P1:note']);
		expect(rules(press, slot(5), event('swimming', 5, { kind: 'practice', easy: true }))).toEqual([]);
		expect(rules(press, slot(5), event('padel', 5, { kind: 'practice', easy: true }))).toEqual([]);
	});

	it('holds legs back for a week after a marathon and a day after a 10 km race', () => {
		const marathon = event('running', 6, { startMinute: 9 * 60, durationMinutes: 240 });
		expect(rules(legs, slot(3), marathon)).toContain('R23:conflict');
		const fiveK = event('running', 6, { startMinute: 9 * 60, durationMinutes: 30 });
		expect(rules(legs, slot(1), fiveK)).toEqual([]);
		expect(rules(legs, slot(0), fiveK)).toContain('R23:conflict');
	});

	it('allows only a short upper-body session on the day of a competition in a shoulder-heavy sport (R25)', () => {
		for (const sport of ['volleyball', 'handball', 'tennis', 'swimming', 'grappling'] as const) {
			expect(rules(upper, slot(5), event(sport, 5)), sport).toContain('R25:conflict');
		}
		expect(rules(upper, slot(5), event('football', 5))).toEqual([]);
		expect(rules(upper, slot(5), event('running', 5))).toEqual([]);
		// In the morning, 11 h before the start, it only has to come under the high-volume line: 13 sets to 11.
		const profile = profileRoutine(upper);
		const trims = trimsFor(profile, evaluateSession(slot(5), profile, [event('handball', 5)]));
		expect(trims).toContainEqual({ kind: 'cap-upper-sets', to: 11 });
		const after = evaluateSession(slot(5), applyTrims(profile, trims), [event('handball', 5)]);
		expect(after.filter((f) => f.rule === 'R25')).toEqual([]);
		// Nearer than six hours it is cut to a short one, which still has to end three hours before the start.
		const noon = trimsFor(profile, evaluateSession(slot(5, 13 * 60), profile, [event('handball', 5)]));
		expect(noon).toContainEqual({ kind: 'cap-upper-sets', to: 6 });
		expect(evaluateSession(slot(5, 13 * 60), applyTrims(profile, noon), [event('handball', 5)]).filter((f) => f.rule === 'R25')).toEqual([]);
		expect(evaluateSession(slot(5, 16 * 60), applyTrims(profile, noon), [event('handball', 5)]).map((f) => f.code)).toContain('light-upper-too-close');
	});

	it('leaves a moderate session with no failure sets alone when it ends six hours or more before the start', () => {
		const nine: RoutineInput = {
			id: 'n',
			title: 'x',
			exercises: [
				{ title: 'Bench Press (Barbell)', primaryMuscle: 'chest', sets: sets(5) },
				{ title: 'Lat Pulldown (Cable)', primaryMuscle: 'lats', sets: sets(4) }
			]
		};
		// 07:00 start, 19:00 match: clear. 13:00 start ends about five hours before: cut to a short one.
		expect(rules(nine, slot(5), event('volleyball', 5))).toEqual([]);
		expect(rules(nine, slot(5, 13 * 60), event('volleyball', 5))).toEqual(['R25:conflict']);
		// One set to failure that morning is inside the day the upper body needs after failure.
		const withFailure: RoutineInput = { ...nine, exercises: [...nine.exercises, { title: 'Pull Up', primaryMuscle: 'lats', sets: sets(1, 'failure') }] };
		const profile = profileRoutine(withFailure);
		const found = evaluateSession(slot(5), profile, [event('volleyball', 5)]);
		expect(found.map((f) => f.code)).toEqual(['hard-upper-before-match']);
		expect(trimsFor(profile, found)).toEqual([{ kind: 'no-upper-failure' }]);
	});

	it('leaves a non-failure upper-body session alone the day before: the upper body recovers faster than the legs', () => {
		for (const sport of ['volleyball', 'handball', 'tennis', 'swimming'] as const) {
			expect(rules(upper, slot(4), event(sport, 5)), sport).toEqual([]);
		}
	});

	it('keeps upper-body sets to failure a day away, two after a big session or before grappling', () => {
		const toFailure = (n: number): RoutineInput => ({
			id: 'f',
			title: 'x',
			exercises: [
				{ title: 'Bench Press (Barbell)', primaryMuscle: 'chest', sets: sets(n) },
				{ title: 'Pull Up', primaryMuscle: 'lats', sets: sets(2, 'failure') }
			]
		});
		// Friday 07:00 ends 35 h before a Saturday 19:00 match; Friday 20:00 ends 22 h before.
		// A short session with failure sets counts as hard (one day); more than six sets with failure as high (two).
		expect(rules(toFailure(3), slot(4), event('tennis', 5))).toEqual([]);
		expect(rules(toFailure(3), slot(4, 20 * 60), event('tennis', 5))).toEqual(['R25:conflict']);
		expect(rules(toFailure(12), slot(4), event('tennis', 5))).toEqual(['R25:conflict']);
		expect(rules(toFailure(3), slot(4), event('grappling', 5))).toEqual(['R25:conflict']);
		// The fix takes no set out: the sets stop short of failure.
		const profile = profileRoutine(toFailure(12));
		const trims = trimsFor(profile, evaluateSession(slot(4), profile, [event('tennis', 5)]));
		expect(trims).toEqual([{ kind: 'no-upper-failure' }]);
		expect(applyTrims(profile, trims).totalSets).toBe(profile.totalSets);
		expect(evaluateSession(slot(4), applyTrims(profile, trims), [event('tennis', 5)])).toEqual([]);
	});

	it('does not count cuff and shoulder-blade prehab as upper-body load', () => {
		const prehab: RoutineInput = {
			id: 'c',
			title: 'x',
			exercises: [
				{ title: 'Face Pull', primaryMuscle: 'shoulders', sets: sets(4) },
				{ title: 'External Rotation (Band)', primaryMuscle: 'shoulders', sets: sets(4) },
				{ title: 'Band Pull Apart', primaryMuscle: 'upper_back', sets: sets(4) }
			]
		};
		expect(profileRoutine(prehab)).toMatchObject({ shoulderSets: 0, upperLoad: 'none', upperSets: 12 });
		expect(rules(prehab, slot(5), event('volleyball', 5))).toEqual([]);
	});

	it('waits with a full upper-body session after singles tennis, a swim meet and grappling, where the shoulder was measured (R26)', () => {
		const sunday = slot(6, 9 * 60);
		expect(rules(upper, sunday, event('tennis', 5))).toContain('R26:caution');
		expect(rules(upper, sunday, event('swimming', 5))).toContain('R26:caution');
		expect(rules(upper, sunday, event('grappling', 5))).toContain('R26:caution');
		expect(rules(upper, sunday, event('tennis', 5, { doubles: true }))).toEqual([]);
		expect(rules(upper, sunday, event('volleyball', 5))).toEqual([]);
		expect(upperHoursAfter(event('tennis', 5, { durationMinutes: 180 }))).toBe(48);
	});

	it('keeps a hard leg session three days from a half marathon or longer, two from a shorter race', () => {
		const six: RoutineInput = { id: 's', title: 'x', exercises: [{ title: 'Squat (Barbell)', primaryMuscle: 'quadriceps', sets: sets(6) }] };
		const sunday = (extra: Partial<SportEvent>) => event('running', 6, { startMinute: 9 * 60, ...extra });
		// Thursday 19:00 ends about 60 h before a Sunday 09:00 start.
		expect(rules(six, slot(3, 19 * 60), sunday({ distance: '10k' }))).toEqual([]);
		expect(rules(six, slot(3, 19 * 60), sunday({ distance: 'half' }))).toEqual(['R1:conflict']);
		// With no distance named, a four-hour finish is read as a marathon. (Entered as a weekly event, last Sunday's also counts.)
		expect(rules(six, slot(3, 19 * 60), sunday({ durationMinutes: 240 }))).toContain('R1:conflict');
		expect(rules(six, slot(2, 19 * 60), sunday({ distance: 'half' }))).toEqual([]);
		expect(legHoursBefore(sunday({ distance: 'ultra' }))).toBe(72);
		expect(legHoursBefore(event('football', 5))).toBe(0);
	});

	it('counts calf work as leg load around running, and nowhere else', () => {
		const calves: RoutineInput = {
			id: 'k',
			title: 'x',
			exercises: [
				{ title: 'Squat (Barbell)', primaryMuscle: 'quadriceps', sets: sets(3) },
				{ title: 'Standing Calf Raise (Machine)', primaryMuscle: 'calves', sets: sets(4) }
			]
		};
		expect(profileRoutine(calves)).toMatchObject({ legSets: 3, calfSets: 4, lowerLoad: 'light' });
		// Three squat sets are light; with four calf sets the session is a hard one for a runner.
		expect(rules(calves, slot(4), event('running', 5))).toEqual(['R1:conflict']);
		expect(rules(calves, slot(4), event('football', 5))).toEqual(['R9:note']);
		const profile = profileRoutine(calves);
		const trims = trimsFor(profile, evaluateSession(slot(4), profile, [event('running', 5)]));
		expect(trims).toEqual([{ kind: 'cap-leg-sets', to: 4, calves: true }]);
		expect(applyTrims(profile, trims)).toMatchObject({ legSets: 3, calfSets: 1 });
	});

	it('reads a week saved with boxing or kickboxing as "Other sport" with the same levels', () => {
		const saved = { events: [{ id: 'a', sport: 'striking', kind: 'match', weekday: 5, startMinute: 600 }], slots: [], routineIds: [] };
		expect(ScheduleSchema.parse(saved).events[0]).toMatchObject({ sport: 'other', levels: { legs: 2, upper: 3, trunk: 2, jump: 1 } });
	});

	it('keeps loaded trunk work away from a grappling competition, and nowhere else', () => {
		expect(rules(trunk, slot(4), event('grappling', 5))).toContain('R24:caution');
		expect(rules(trunk, slot(4), event('volleyball', 5))).toEqual([]);
	});

	it('counts gym jumps only in volleyball and basketball weeks, where the evidence is', () => {
		const jumps: RoutineInput = { id: 'j', title: 'x', exercises: [{ title: 'Box Jump', primaryMuscle: 'quadriceps', sets: sets(3) }] };
		// Friday morning, the day before the match: the jumps come out.
		expect(rules(jumps, slot(4), event('volleyball', 5))).toContain('R14:caution');
		expect(rules(jumps, slot(4), event('basketball', 5))).toContain('R14:caution');
		expect(rules(jumps, slot(4), event('football', 5))).not.toContain('R14:caution');
		// Monday, five days before the only court session of the week: they stay, with a note.
		expect(rules(jumps, slot(0), event('volleyball', 5))).toEqual(['R14:note']);
		expect(trimsFor(profileRoutine(jumps), evaluateSession(slot(0), profileRoutine(jumps), [event('volleyball', 5)]))).toEqual([]);
		// Three court sessions in the week: a week that already has a lot of jumping.
		const busy = [event('volleyball', 5), event('volleyball', 1, { id: 'p1', kind: 'practice' }), event('volleyball', 3, { id: 'p2', kind: 'practice' })];
		expect(evaluateSession(slot(0), profileRoutine(jumps), busy).map((f) => `${f.rule}:${f.severity}`)).toContain('R14:caution');
		// Easy sessions do not count towards the three.
		const easy = busy.map((e) => (e.kind === 'practice' ? { ...e, easy: true } : e));
		expect(evaluateSession(slot(0), profileRoutine(jumps), easy).map((f) => `${f.rule}:${f.severity}`)).toEqual(['R14:note']);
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
		// Legs rated low: only the day before and the day itself are kept free of hard leg work.
		expect(rules(legs, slot(3), climbing)).toEqual([]);
		expect(rules(legs, slot(4), climbing)).toEqual(['R9:conflict']);
		expect(rules(upper, slot(5), climbing)).toContain('R25:conflict');
		expect(hoursAfter(climbing).conflict).toBe(24);
	});

	it('falls back to moderate when no levels were given, and never trusts odd values', () => {
		expect(profileOf({ sport: 'other' })).toMatchObject({ legs: 2, upper: 2, trunk: 2, jump: 2 });
		expect(profileOf({ sport: 'other', levels: { legs: 9, upper: -1, trunk: 1.5, jump: 3 } })).toMatchObject({ legs: 2, upper: 2, trunk: 2, jump: 3 });
	});
});

describe('cycling and padel: rules of their own', () => {
	const jumpsAndSquats: RoutineInput = {
		id: 'j',
		title: 'Workout 9',
		exercises: [
			{ title: 'Box Jump', primaryMuscle: 'quadriceps', sets: sets(3) },
			{ title: 'Squat (Barbell)', primaryMuscle: 'quadriceps', sets: sets(3) }
		]
	};
	const found = (routine: RoutineInput, s: LiftSlot, e: SportEvent) => evaluateSession(s, profileRoutine(routine), [e]);

	it('gives a sprint-heavy race two days and a steady one a day', () => {
		expect(hoursAfter(event('cycling', 6)).conflict).toBe(24);
		expect(hoursAfter(event('cycling', 6, { sprint: true })).conflict).toBe(48);
		expect(hoursAfter(event('cycling', 6, { durationMinutes: 240 })).conflict).toBe(24);
		expect(hoursAfter(event('cycling', 6, { durationMinutes: 241 })).conflict).toBe(48);
	});

	it('gives a long day of padel two days, a match one', () => {
		expect(hoursAfter(event('padel', 5, { durationMinutes: 120 })).conflict).toBe(24);
		expect(hoursAfter(event('padel', 5, { durationMinutes: 180 })).conflict).toBe(48);
		expect(upperHoursAfter(event('padel', 5, { durationMinutes: 180 }))).toBe(0);
	});

	it('takes the jump sets out within three days before a cycling race, and keeps the squats', () => {
		// Thursday morning, race on Saturday afternoon: outside R1's two days for a light session, inside the three for jumps.
		const race = event('cycling', 5, { startMinute: 15 * 60 });
		const profile = profileRoutine(jumpsAndSquats);
		const findings = evaluateSession(slot(3), profile, [race]);
		expect(findings.map((f) => f.code)).toContain('jumps-before-race');
		const trims = trimsFor(profile, findings);
		expect(trims).toEqual([{ kind: 'drop-jump-sets' }]);
		expect(evaluateSession(slot(3), applyTrims(profile, trims), [race]).map((f) => f.code)).not.toContain('jumps-before-race');
		// Four days out, and before a ride that is not a race, the jumps stay.
		expect(found(jumpsAndSquats, slot(0), race).map((f) => f.code)).not.toContain('jumps-before-race');
		expect(found(jumpsAndSquats, slot(3), event('cycling', 5, { kind: 'practice' })).map((f) => f.code)).not.toContain('jumps-before-race');
		// Only cycling has this rule.
		expect(found(jumpsAndSquats, slot(3), event('swimming', 5)).map((f) => f.code)).not.toContain('jumps-before-race');
	});

	it('notes, and does not cut, a hard leg session in the hours after a hard ride', () => {
		// A ride from 08:00 to 10:00 and legs at 13:00 the same day.
		const ride = event('cycling', 2, { kind: 'practice', startMinute: 8 * 60, durationMinutes: 120 });
		const afternoon: LiftSlot = { ...slot(2), startMinute: 13 * 60 };
		const profile = profileRoutine(legs);
		const notes = evaluateSession(afternoon, profile, [ride]).filter((f) => f.code === 'legs-soon-after-ride');
		expect(notes).toHaveLength(1);
		expect(notes[0]).toMatchObject({ rule: 'R27', severity: 'note', hours: 3, windowHours: 8 });
		expect(trimsFor(profile, notes)).toEqual([]);
		// Not after an easy ride, and not once eight hours have passed.
		expect(found(legs, afternoon, { ...ride, easy: true }).map((f) => f.code)).not.toContain('legs-soon-after-ride');
		expect(found(legs, { ...slot(2), startMinute: 19 * 60 }, ride).map((f) => f.code)).not.toContain('legs-soon-after-ride');
	});

	it('keeps the race type through saving, and only for a cycling race', () => {
		const saved = ScheduleSchema.parse({ events: [{ id: 'a', sport: 'cycling', kind: 'match', weekday: 6, startMinute: 600, sprint: true }], slots: [], routineIds: [] });
		expect(saved.events[0].sprint).toBe(true);
	});
});
