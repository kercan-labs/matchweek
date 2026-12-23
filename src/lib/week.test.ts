import { describe, expect, it } from 'vitest';
import { parseDayPrefix, withDay } from './dayprefix';
import { profileRoutine } from './engine/classify';
import { habits } from './lookback';
import { buildWeek, toRoutineInput, type Week } from './week';
import * as f from './week.fixtures';

const lifts = (week: Week) =>
	Object.fromEntries(week.days.filter((d) => d.lift).map((d) => [d.name.slice(0, 3), d.lift!.title]));
const card = (week: Week, title: string) => week.days.find((d) => d.lift?.title === title)!.lift!;
const dayOf = (week: Week, title: string) => week.days.find((d) => d.lift?.title === title)?.name;
const build = (routines: Parameters<typeof buildWeek>[0]['routines'], schedule = f.schedule(f.twoMatches), sessions = [] as ReturnType<typeof f.history>) =>
	buildWeek({ routines, muscles: f.MUSCLES, schedule, sessions });

describe('reading the day from a routine name', () => {
	it('reads Turkish and English day names, short and long, in any case', () => {
		expect(parseDayPrefix('Sal · Upper A')).toMatchObject({ weekday: 1, lang: 'tr', rest: 'Upper A' });
		expect(parseDayPrefix('ÇARŞAMBA - Alt')).toMatchObject({ weekday: 2, rest: 'Alt' });
		expect(parseDayPrefix('Cmt: Core')).toMatchObject({ weekday: 5 });
		expect(parseDayPrefix('Cumartesi Core')).toMatchObject({ weekday: 5 });
		expect(parseDayPrefix('Pazartesi | Kol')).toMatchObject({ weekday: 0 });
		expect(parseDayPrefix('Paz · Yürüyüş')).toMatchObject({ weekday: 6 });
		expect(parseDayPrefix('wed - Legs')).toMatchObject({ weekday: 2, lang: 'en', rest: 'Legs' });
		expect(parseDayPrefix('FRIDAY: Full body')).toMatchObject({ weekday: 4 });
		expect(parseDayPrefix('Thurs. Pull')).toMatchObject({ weekday: 3 });
	});

	it('does not see a day inside an ordinary word', () => {
		for (const title of ['Monster Legs', 'Saturation Arms', 'Performance A', 'Sunrise Flow', 'Push', 'Workout 1', 'Day A', 'Salsa', '']) {
			expect(parseDayPrefix(title)).toBeUndefined();
		}
	});

	it('renames a moved copy in the owner\'s own style', () => {
		expect(withDay('Çar · Lower', 5)).toBe('Cmt · Lower');
		expect(withDay('Wed - Legs', 5)).toBe('Sat - Legs');
		expect(withDay('Legs', 5)).toBe('Sat · Legs');
	});
});

describe('reading load from content, never from the name', () => {
	const load = (r: ReturnType<typeof f.lower>) => profileRoutine(toRoutineInput(r, f.MUSCLES));

	it('does not count bodyweight glute bridges, bird dogs or core work as leg load', () => {
		const p = load(f.upperCore('x', 'Cmt · Home Upper + Core'));
		expect(p.legSets).toBe(0);
		expect(p.lowerLoad).toBe('none');
	});

	it('counts loaded glute work, bodyweight squats and hamstring curls', () => {
		expect(load(f.lower('x', 'Whatever')).legSets).toBe(14);
		const bodyweightSquats = f.routine('y', 'Arms', [{ title: 'Squat (Bodyweight)', exercise_template_id: 'SQ', rest_seconds: 60, sets: [{ type: 'normal', weight_kg: null, reps: 20 }, { type: 'normal', weight_kg: null, reps: 20 }] }]);
		expect(load(bodyweightSquats).legSets).toBe(2);
	});

	it('gives the same reading whatever the routine is called', () => {
		const names = ['Legs', 'Core', 'Arms', 'Day A', 'Workout 3', 'Çar · Alt', '下半身'];
		const readings = names.map((name) => load(f.lower('x', name)));
		for (const r of readings) expect({ ...r, title: '' }).toEqual({ ...readings[0], title: '' });
		// A routine called "Legs" that is all upper body is treated as upper body.
		expect(load(f.push('x', 'Legs')).lowerLoad).toBe('none');
	});

	it('names the body areas a routine trains', () => {
		expect(load(f.lower('x', 'A')).groups).toEqual(['legs']);
		expect(load(f.chestBack('x', 'A')).groups).toEqual(['chest', 'back']);
	});
});

describe('routines named with Turkish day prefixes, six days a week', () => {
	const routines = [
		f.armsCore('1', 'Pzt · Home Core + Arms'),
		f.chestBack('2', 'Sal · Upper A'),
		f.lower('3', 'Çar · Lower'),
		f.backShoulders('4', 'Per · Upper B'),
		f.fullBody('5', 'Cum · Home Full Body'),
		f.upperCore('6', 'Cmt · Home Upper + Core')
	];
	const week = build(routines);

	it('moves the big leg day off the day between two matches to the one day it fits in full', () => {
		expect(dayOf(week, 'Lower')).toBe('Saturday');
		const lower = card(week, 'Lower');
		expect(lower.trimmed).toBeUndefined();
		expect(lower.moved?.text).toBe('Moved from Wednesday: Wednesday is the day before your volleyball match.');
		expect(lower.moved?.rule).toBe('R1');
	});

	it('swaps the session that was there into the freed day and says why', () => {
		expect(dayOf(week, 'Home Upper + Core')).toBe('Wednesday');
		expect(card(week, 'Home Upper + Core').moved?.text).toBe('Moved from Saturday to make room for Lower. Nothing limits this session on its new day.');
	});

	it('cuts down the session that has no clean day, and offers the free day where it fits', () => {
		const full = card(week, 'Home Full Body');
		expect(dayOf(week, 'Home Full Body')).toBe('Friday');
		expect(full.trimmed?.text).toBe("Lighter: it is 19 h after Thursday's volleyball match.");
		expect(full.trimmed?.changes.map((c) => `${c.title} ${c.before}>${c.after}`)).toEqual([
			'Bulgarian Split Squat (Dumbbell) 3>2',
			'Single Leg Romanian Deadlift (Dumbbell) 3>2'
		]);
		expect(full.fitsInFullOn?.weekday).toBe(6);
	});

	it('leaves the sessions that already fit on their own days', () => {
		expect(lifts(week)).toMatchObject({ Mon: 'Home Core + Arms', Tue: 'Upper A', Thu: 'Upper B' });
		// Upper B stays on the volleyball morning, cut to a short session (R25).
		expect(week.changes).toBe(4);
		expect(card(week, 'Upper B').trimmed?.rule).toBe('R25');
		expect(card(week, 'Upper A').badge).toBe('unchanged');
		expect(week.unplaced).toEqual([]);
	});

	it('prepares a copy of every session, named for its day and match day, marking what changed', () => {
		expect(week.sends).toHaveLength(week.lifts);
		expect(week.sends.filter((s) => s.changed).map((s) => s.newTitle)).toEqual([
			'Wed · MD+1 / MD-1 · Home Upper + Core (moved)',
			'Thu · MD · Upper B (lighter)',
			'Fri · MD+1 · Home Full Body (lighter)',
			'Sat · MD+2 · Lower (moved)'
		]);
		expect(week.sends.find((s) => s.routineId === 'tue' || s.originalTitle.includes('Upper A'))?.newTitle).toBe('Tue · MD · Upper A');
	});

	it('never adds volume: every copy has at most the sets of its original', () => {
		const count = (exercises: readonly { sets: readonly unknown[] }[]) => exercises.reduce((n, e) => n + e.sets.length, 0);
		for (const send of week.sends) {
			const original = routines.find((r) => r.id === send.routineId)!;
			const body = send.body as { exercises: { sets: { weight_kg: number | null }[] }[] };
			expect(count(body.exercises)).toBeLessThanOrEqual(count(original.exercises));
			const heaviest = (ex: readonly { sets: readonly object[] }[]) =>
				Math.max(0, ...ex.flatMap((e) => e.sets.map((s) => Number((s as { weight_kg?: number | null }).weight_kg ?? 0))));
			expect(heaviest(body.exercises)).toBeLessThanOrEqual(heaviest(original.exercises));
		}
	});
});

describe('routines called Push, Pull and Legs, with no day in the name', () => {
	const routines = [f.push('p', 'Push'), f.pull('q', 'Pull'), f.lower('l', 'Legs')];
	const usual = [...f.history('p', 1, 4, 0, 13), ...f.history('l', 2, 4, 14), ...f.history('q', 3, 4, 0, 14)];

	it('learns from history which routine is usually done on which day', () => {
		const h = habits(usual, 'UTC');
		expect(h.byRoutine.get('l')).toMatchObject({ weekday: 2, startMinute: 420 });
		expect([...h.byWeekday.keys()]).toEqual([1, 2, 3]);
		expect(lifts(build(routines, f.schedule(f.twoMatches), usual))).toEqual({ Tue: 'Push', Wed: 'Legs', Thu: 'Pull' });
	});

	it('cuts the leg day down when the usual days leave it nowhere to go', () => {
		const week = build(routines, f.schedule(f.twoMatches), usual);
		expect(card(week, 'Legs').trimmed?.rule).toBe('R1');
		expect(card(week, 'Legs').load).toBe('4 leg sets');
		expect(week.sends.filter((s) => s.changed).map((s) => s.newTitle)).toEqual(['Wed · MD+1 / MD-1 · Legs (lighter)']);
		// Eleven pulling sets, none to failure, 13 h before the volleyball match: left alone (R25).
		expect(card(week, 'Pull').badge).toBe('unchanged');
	});

	it('moves it instead once a day is free where it fits in full', () => {
		const week = build(routines, f.schedule(f.twoMatches, [1, 2, 3, 5]), usual);
		expect(dayOf(week, 'Legs')).toBe('Saturday');
		expect(card(week, 'Legs').trimmed).toBeUndefined();
		expect(week.sends.filter((s) => s.changed).map((s) => s.newTitle)).toEqual(['Sat · MD+2 · Legs (moved)']);
	});

	it('with nothing to go on, chooses the days itself and says so', () => {
		const week = build(routines);
		expect(week.guessedDays).toBe(true);
		expect(week.lifts).toBe(3);
		expect(card(week, 'Legs').trimmed).toBeUndefined();
		expect(week.changes).toBe(0);
	});
});

describe('routines with meaningless names', () => {
	it('places them by what is in them', () => {
		const week = build([f.lower('a', 'Workout 1'), f.push('b', 'Workout 2'), f.pull('c', 'Day A')], f.schedule(f.twoMatches, [0, 2, 5]));
		// The leg session, whatever it is called, gets the only day clear of both matches.
		expect(dayOf(week, 'Workout 1')).toBe('Saturday');
		expect(week.changes).toBe(0);
	});

	it('is not fooled by a misleading name', () => {
		const week = build([f.lower('a', 'Arms'), f.push('b', 'Legs')], f.schedule(f.twoMatches, [2, 5]));
		expect(dayOf(week, 'Arms')).toBe('Saturday');
		expect(dayOf(week, 'Legs')).toBe('Wednesday');
	});
});

describe('six routines, three lifting days', () => {
	const routines = [
		f.armsCore('1', 'Workout 1'),
		f.chestBack('2', 'Workout 2'),
		f.lower('3', 'Workout 3'),
		f.backShoulders('4', 'Workout 4'),
		f.fullBody('5', 'Workout 5'),
		f.upperCore('6', 'Workout 6')
	];
	const week = build(routines, f.schedule(f.twoMatches, [0, 2, 5]));

	it('fills exactly the three days and leaves three routines for next week, each with a reason', () => {
		expect(week.lifts).toBe(3);
		expect(week.liftDays).toBe(3);
		expect(week.unplaced).toHaveLength(3);
		for (const u of week.unplaced) expect(u.reason).toMatch(/^Left for next week: 6 routines, 3 lifting days\./);
	});

	it('keeps a leg session in the week, on the day it fits in full', () => {
		expect(dayOf(week, 'Workout 3')).toBe('Saturday');
	});

	it('lets the routine done most recently wait', () => {
		const sessions = [1, 2, 4, 5, 6].flatMap((n, i) => f.history(String(n), 0, 1).map((s) => ({ ...s, start: s.start - (20 + i) * 86_400_000 })));
		const recent = build(routines, f.schedule(f.twoMatches, [0, 2, 5]), [...sessions, ...f.history('2', 0, 1)]);
		expect(recent.unplaced.map((u) => u.title)).toContain('Workout 2');
		expect(recent.unplaced.find((u) => u.title === 'Workout 2')?.reason).toMatch(/most recently/);
	});
});

describe('two routines, five lifting days', () => {
	const week = build([f.lower('l', 'Legs'), f.push('p', 'Upper')], f.schedule(f.twoMatches, [0, 1, 2, 3, 5]));

	it('places both, leaves the other days as rest and invents nothing', () => {
		expect(week.lifts).toBe(2);
		expect(week.days.filter((d) => !d.lift && d.events.length === 0).length).toBeGreaterThan(0);
		expect(week.unplaced).toEqual([]);
		expect(week.sends.map((s) => s.changed)).toEqual([false, false]);
		expect(dayOf(week, 'Legs')).toBe('Saturday');
	});
});

describe('the same body area on two days running', () => {
	it('is avoided when the week allows it', () => {
		const week = build([f.push('a', 'A'), f.push('b', 'B'), f.pull('c', 'C')], f.schedule([], [0, 1, 2]));
		// The two chest sessions are kept apart by the pulling session.
		expect(dayOf(week, 'C')).toBe('Tuesday');
		expect(week.heads).toEqual([]);
	});

	it('never moves a session off its own day for it', () => {
		const week = build([f.push('a', 'Mon · Push A'), f.push('b', 'Tue · Push B')], f.schedule([], [0, 1, 3]));
		expect(lifts(week)).toEqual({ Mon: 'Push A', Tue: 'Push B' });
		expect(week.heads).toHaveLength(1);
	});

	it('keeps routines with no day of their own apart', () => {
		const week = build([f.push('a', 'Push A'), f.push('b', 'Push B')], f.schedule([], [0, 1, 3]));
		expect(week.heads).toEqual([]);
	});

	it('does not reshuffle a whole week of preferred days for it', () => {
		const week = build([f.push('a', 'Mon · Push A'), f.push('b', 'Tue · Push B'), f.pull('c', 'Wed · Pull')], f.schedule([]));
		expect(lifts(week)).toEqual({ Mon: 'Push A', Tue: 'Push B', Wed: 'Pull' });
		expect(week.heads).toHaveLength(1);
	});

	it('is reported when it cannot be avoided', () => {
		const week = build([f.push('a', 'A'), f.push('b', 'B')], f.schedule([], [0, 1]));
		expect(week.heads).toHaveLength(1);
		expect(week.heads[0]).toMatch(/^Chest is trained on Monday and again on Tuesday/);
	});
});

describe('a week with nothing to plan around', () => {
	it('keeps every routine on its own day when there are no matches', () => {
		const week = build([f.lower('3', 'Çar · Alt'), f.chestBack('2', 'Sal · Üst')], f.schedule([]));
		expect(lifts(week)).toEqual({ Tue: 'Üst', Wed: 'Alt' });
		expect(week.changes).toBe(0);
	});

	it('is deterministic', () => {
		const routines = [f.lower('3', 'Çar · Alt'), f.chestBack('2', 'Sal · Üst'), f.fullBody('5', 'Cum · Full')];
		expect(build(routines)).toEqual(build(routines));
	});
});
