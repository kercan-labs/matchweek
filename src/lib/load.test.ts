import { describe, expect, it } from 'vitest';
import { profileRoutine } from './engine/classify';
import { estimatedMax, loadReport, returnSteps, sportWeek } from './load';
import type { PastSession } from './lookback';
import { buildWeek, toRoutineInput, type Week } from './week';
import * as f from './week.fixtures';

const DAY = 86_400_000;
/** Monday 21 December 2026, 06:00 UTC. */
const NOW = Date.UTC(2026, 11, 21, 6, 0);

/** One workout `weeksAgo` weeks back, on a weekday (0 = Monday) at 07:00. */
const session = (weeksAgo: number, weekday: number, legSets: number, upperSets = 0, extra: Partial<PastSession> = {}): PastSession => {
	const start = NOW - weeksAgo * 7 * DAY + weekday * DAY + 3_600_000;
	return { start, end: start + 3_600_000, legSets, legFailureSets: 0, upperSets, routineId: null, ...extra };
};
/** The same week repeated: legs on Saturday, upper on Monday and Friday. */
const steady = (weeks: number[], legSets: number, upperSets = 12) =>
	weeks.flatMap((w) => [session(w, 0, 0, upperSets), session(w, 5, legSets), session(w, 4, 0, upperSets)]);

const noEvents = f.schedule([], [0, 2, 4]);
const routines = [f.lower('l', 'Workout 1'), f.push('p', 'Workout 2'), f.pull('q', 'Workout 3')];
const legSetsOf = (id: string, title: string) => profileRoutine(toRoutineInput(f.lower(id, title), f.MUSCLES)).legSets;
const LOWER = legSetsOf('l', 'x');
const build = (sessions: PastSession[], schedule = noEvents, list = routines) =>
	buildWeek({ routines: list, muscles: f.MUSCLES, schedule, sessions, now: NOW });
const card = (week: Week, title: string) => week.days.find((d) => d.lift?.title === title)!.lift!;
const text = (week: Week) => JSON.stringify(week);

describe('a sudden jump in weekly leg sets (R17)', () => {
	it('leaves a week alone that matches the last four', () => {
		const week = build(steady([1, 2, 3, 4], LOWER));
		expect(week.changes).toBe(0);
		expect(week.load.notes).toEqual([]);
		expect(week.load.planned.legs).toBe(LOWER);
	});

	it('holds the week near the usual load when the programme jumps, and says what and why', () => {
		const week = build(steady([1, 2, 3, 4], 6));
		const legs = card(week, 'Workout 1');
		expect(legs.trimmed).toMatchObject({ rule: 'R17' });
		expect(legs.trimmed!.text).toBe(`Lighter: ${LOWER} leg sets planned, your last 4 weeks averaged 6.`);
		expect(week.load.planned.legs).toBeLessThanOrEqual(10);
		expect(week.load.planned.legs).toBeGreaterThanOrEqual(8);
		expect(week.load.notes[0]).toMatchObject({ rule: 'R17' });
		expect(week.load.notes[0].text).toContain('not an injury threshold');
		// Accessory work goes first; nothing is left with a single set.
		expect(legs.trimmed!.changes.every((c) => c.after === 0 || c.after >= 2)).toBe(true);
		expect(legs.trimmed!.changes.find((c) => c.title === 'Goblet Squat')?.after ?? 3).toBeGreaterThanOrEqual(2);
		expect(week.sends.filter((s) => s.changed)).toHaveLength(1);
	});

	it('needs both conditions: 30% above the usual week and at least four sets more', () => {
		const report = (usual: number, planned: number) => loadReport(steady([1, 2, 3, 4], usual), [], 'UTC', NOW, { legs: planned, upper: 0 });
		expect(report(20, 26).spike).toBeUndefined();
		expect(report(20, 27).spike).toMatchObject({ cap: 26 });
		expect(report(4, 8).spike).toBeUndefined();
		expect(report(4, 9).spike).toMatchObject({ cap: 8 });
	});

	it('does not judge a week without enough history', () => {
		expect(build(steady([1, 2], 4)).load.notes).toEqual([]);
		expect(build([]).changes).toBe(0);
		expect(build([]).load.hasHistory).toBe(false);
	});

	it('reports an upper-body jump without cutting it', () => {
		const week = build(steady([1, 2, 3, 4], LOWER, 3));
		expect(week.load.notes.map((n) => n.text).join(' ')).toContain('Upper-body sets are up');
		expect(card(week, 'Workout 2').trimmed).toBeUndefined();
	});
});

describe('coming back after a break (R18)', () => {
	const before = (gapWeeks: number) => steady([gapWeeks + 1, gapWeeks + 2, gapWeeks + 3, gapWeeks + 4], LOWER);

	it('steps by the length of the break', () => {
		expect(returnSteps(14)).toEqual([0.6, 0.8]);
		expect(returnSteps(30)).toEqual([0.5, 0.7, 0.85]);
		expect(returnSteps(60)).toEqual([0.4, 0.55, 0.7, 0.85]);
	});

	it('holds the first week back to 60% after a two-to-four-week break, with nothing to failure', () => {
		// Last leg session 16 days ago.
		const week = build(before(2));
		const legs = card(week, 'Workout 1');
		expect(legs.trimmed).toMatchObject({ rule: 'R18' });
		expect(legs.trimmed!.text).toContain('first week back after');
		expect(week.load.planned.legs).toBeLessThanOrEqual(Math.round(LOWER * 0.6));
		expect(week.load.planned.legs).toBeGreaterThanOrEqual(4);
		expect(week.load.notes[0].text).toContain('follow your clinician first');
	});

	it('goes lower after a longer break', () => {
		const week = build(before(5));
		expect(week.load.planned.legs).toBeLessThanOrEqual(Math.round(LOWER * 0.5));
		expect(card(week, 'Workout 1').trimmed).toMatchObject({ rule: 'R18' });
	});

	it('keeps stepping up in the second week back, then lets go', () => {
		// Fifteen days off, back eight days ago.
		const second = build([...before(3), session(2, 6, 7)]);
		expect(card(second, 'Workout 1').trimmed!.text).toContain('week 2 of 2 back');
		expect(second.load.planned.legs).toBeLessThanOrEqual(Math.round(LOWER * 0.8));
		expect(second.load.planned.legs).toBeGreaterThanOrEqual(Math.round(LOWER * 0.6));
		// Two weeks back and counting: the steps are over, and the low weeks do not count as a "jump".
		const done = build([...steady([5, 6, 7, 8], LOWER), ...steady([1, 2, 3], LOWER)]);
		expect(card(done, 'Workout 1').trimmed).toBeUndefined();
	});

	it('is not treated as a jump as well', () => {
		const report = loadReport(before(3), [], 'UTC', NOW, { legs: LOWER, upper: 0 });
		expect(report.layoff).toBeDefined();
		expect(report.spike).toBeUndefined();
	});

	it('does nothing when there is no leg work on record at all', () => {
		const upperOnly = [1, 2, 3, 4].flatMap((w) => [session(w, 0, 0, 12), session(w, 3, 0, 12)]);
		expect(loadReport(upperOnly, [], 'UTC', NOW, { legs: 0, upper: 24 }).layoff).toBeUndefined();
	});

	it('uses the programme as written when history does not reach before the break', () => {
		const report = loadReport([session(3, 0, 10)], [], 'UTC', NOW, { legs: 12, upper: 0 });
		expect(report.layoff).toMatchObject({ fromHistory: false, reference: 12, cap: 7 });
	});
});

describe('hard legs before competition, week after week (R19)', () => {
	const saturdayMatch = f.schedule([{ id: 'm', sport: 'football', kind: 'match', weekday: 5, startMinute: 15 * 60 }], [0, 2, 4]);

	it('notices the pattern in two of the last three match weeks', () => {
		// Hard legs on Friday morning, the day before the match, in two of three weeks.
		const sessions = [session(1, 4, 12), session(2, 0, 12), session(3, 4, 12), session(4, 0, 12)];
		const week = build(sessions, saturdayMatch);
		const note = week.load.notes.find((n) => n.rule === 'R19');
		expect(note?.text).toContain('2 of your last 3 weeks with a competition');
		// And this week's plan does not repeat it.
		expect(week.days[4].lift?.title).not.toBe('Workout 1');
		expect(week.days[3].lift?.title).not.toBe('Workout 1');
	});

	it('stays quiet when leg day has been kept early in the week', () => {
		const week = build([1, 2, 3, 4].map((w) => session(w, 0, 12)), saturdayMatch);
		expect(week.load.notes.find((n) => n.rule === 'R19')).toBeUndefined();
	});
});

describe('a lighter week (R20)', () => {
	it('is suggested after five weeks in a row at the usual load, never applied on its own', () => {
		const week = build(steady([1, 2, 3, 4, 5, 6], LOWER));
		expect(week.load.suggestLighter).toMatchObject({ rule: 'R20' });
		expect(week.load.suggestLighter!.text).toContain('not a proven need');
		expect(week.changes).toBe(0);
	});

	it('is not suggested when one of those weeks was already light', () => {
		const sessions = [...steady([1, 2, 4, 5, 6], LOWER), session(3, 0, 0, 6)];
		expect(build(sessions).load.suggestLighter).toBeUndefined();
	});

	it('is suggested when two lifts stay 5% under their recent best for two weeks', () => {
		const lift = (w: number, a: number, b: number) => session(w, 0, 6, 6, { best: { SQ: a, BENCH: b } });
		const dropping = [lift(6, 100, 80), lift(5, 100, 80), lift(3, 101, 81), lift(2, 94, 75), lift(1, 93, 76)];
		expect(loadReport(dropping, [], 'UTC', NOW, { legs: 6, upper: 6 }).lighter).toEqual({ reason: 'performance', exercises: 2 });
		const holding = [lift(6, 100, 80), lift(5, 100, 80), lift(3, 101, 81), lift(2, 99, 75), lift(1, 93, 80)];
		expect(loadReport(holding, [], 'UTC', NOW, { legs: 6, upper: 6 }).lighter).toBeUndefined();
	});

	it('leaves about half the sets, keeps the weight and at least two exercises, and never one set', () => {
		const week = build(steady([1, 2, 3, 4, 5, 6], LOWER), { ...noEvents, lightUntil: NOW + 7 * DAY });
		expect(week.load.lighterOn).toBe(true);
		expect(week.load.suggestLighter).toBeUndefined();
		for (const send of week.sends) {
			const body = send.body as { exercises: { sets: { weight_kg: number | null }[] }[] };
			const original = routines.find((r) => r.id === send.routineId)!;
			const count = (list: { sets: unknown[] }[]) => list.reduce((n, e) => n + e.sets.length, 0);
			const left = count(body.exercises) / count(original.exercises);
			expect(left).toBeGreaterThanOrEqual(0.4);
			expect(left).toBeLessThanOrEqual(0.7);
			expect(body.exercises.length).toBeGreaterThanOrEqual(2);
			body.exercises.forEach((e, i) => {
				const n = original.exercises[i].sets.length;
				expect(e.sets.length).toBe(Math.max(Math.min(n, 2), Math.ceil(n / 2)));
				expect(e.sets[0].weight_kg).toBe(original.exercises[i].sets[0].weight_kg);
			});
		}
		expect(week.sends).toHaveLength(3);
	});

	it('switches itself off after its week', () => {
		expect(build([], { ...noEvents, lightUntil: NOW - 1 }).load.lighterOn).toBe(false);
	});
});

describe('what the app never does', () => {
	const weeks = [
		build(steady([1, 2, 3, 4], 6)),
		build(steady([5, 6, 7, 8], LOWER)),
		build(steady([1, 2, 3, 4, 5, 6], LOWER), f.schedule(f.twoMatches, [1, 2, 3])),
		build(steady([1, 2, 3, 4, 5, 6], LOWER), { ...noEvents, lightUntil: NOW + DAY })
	];

	it('never adds a set to any exercise', () => {
		for (const week of weeks) {
			for (const send of week.sends) {
				const body = send.body as { exercises: { exercise_template_id: string; sets: unknown[] }[] };
				const original = routines.find((r) => r.id === send.routineId)!;
				for (const e of body.exercises) {
					const source = original.exercises.find((o) => o.exercise_template_id === e.exercise_template_id)!;
					expect(e.sets.length).toBeLessThanOrEqual(source.sets.length);
				}
			}
			expect(week.load.planned.legs).toBeLessThanOrEqual(LOWER);
		}
	});

	it('never states a personal injury risk, a percentage chance or a load ratio', () => {
		for (const week of weeks) {
			const all = text(week).toLowerCase();
			expect(all).not.toMatch(/risk of injury|injury risk|% (chance|risk|more likely)|acwr|acute.chronic/);
		}
	});
});

describe('the sport side of the week (R21)', () => {
	it('sums sessions and minutes and names the regions the week is hardest on', () => {
		const sport = sportWeek(f.twoMatches);
		expect(sport).toMatchObject({ sessions: 2, minutes: 150, regions: { legs: 3, upper: 3, trunk: 2, jump: 3 } });
		const week = build([], f.schedule(f.twoMatches, [1, 2, 3]));
		expect(week.load.sport).toContain('2 sessions, about 150 min');
		expect(week.load.sport).toContain('never added to your gym load');
	});

	it('estimates a one-rep maximum only from sets it can trust', () => {
		expect(estimatedMax(100, 5)).toBeCloseTo(116.67, 1);
		expect(estimatedMax(100, 20)).toBeUndefined();
		expect(estimatedMax(0, 10)).toBeUndefined();
		expect(estimatedMax(null, 10)).toBeUndefined();
	});
});
