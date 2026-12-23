import { describe, expect, it } from 'vitest';
import { evaluateSession } from './evaluate';
import { planWeek } from './plan';
import { hoursAfter, profileOf, upperHoursAfter, withDayLoad } from './sports';
import type { LiftSlot, PlannedRoutine, SportEvent } from './types';

const at = (h: number, m = 0) => h * 60 + m;
const heavyLegs: PlannedRoutine = {
	id: 'legs', title: 'Legs', lowerLoad: 'high', legSets: 12, legFailureSets: 2, jumpSets: 0, overheadSets: 0, upperSets: 0, totalSets: 12, groups: ['legs']
};
const match = (sport: SportEvent['sport'], weekday: SportEvent['weekday'], hour: number, extra: Partial<SportEvent> = {}): SportEvent => ({ id: `${sport}-${weekday}-${hour}`, sport, kind: 'match', weekday, startMinute: at(hour), ...extra });

describe('a session moves to the day that costs it least', () => {
	// Football on Saturday 15:00, over at 16:45. Sunday is the day after; Monday evening is two days after.
	const events = [match('football', 5, 15)];
	const sunday: LiftSlot = { id: 'sun', weekday: 6, startMinute: at(10) };
	const monday: LiftSlot = { id: 'mon', weekday: 0, startMinute: at(18) };

	it('leaves the day after the match for a day where a smaller cut settles everything', () => {
		const plan = planWeek([sunday, monday], [{ ...heavyLegs, plannedDay: 6 }], events);
		const a = plan.assignments[0];
		expect(a.slotId).toBe('mon');
		expect(a.movedFrom).toBe(6);
		// On Monday it is cut to a moderate session (7 sets), not to a short one (4), and nothing objects afterwards.
		expect(a.removedSets).toBe(5);
		expect(a.remaining.filter((f) => f.severity !== 'note')).toEqual([]);
	});

	it('stays on its own day when the other day would cut as much or break a rule', () => {
		// Thursday evening is inside the two days before the match: a rule is broken there as written.
		const thursday: LiftSlot = { id: 'thu', weekday: 3, startMinute: at(18) };
		expect(planWeek([sunday, thursday], [{ ...heavyLegs, plannedDay: 6 }], events).assignments[0].slotId).toBe('sun');
		// Another day after-the-match day that needs the same cut is not worth a move.
		const sundayLate: LiftSlot = { id: 'sun2', weekday: 6, startMinute: at(20) };
		const saturdayPlan = planWeek([sunday, { ...sundayLate, weekday: 0, startMinute: at(8) }], [{ ...heavyLegs, plannedDay: 6 }], events);
		expect(saturdayPlan.assignments[0].slotId).toBe('sun');
	});
});

describe('a competition the athlete trains through', () => {
	const friday: LiftSlot = { id: 'fri', weekday: 4, startMinute: at(18) };
	const moderate = { ...heavyLegs, lowerLoad: 'hard' as const, legSets: 6, legFailureSets: 0, totalSets: 6 };

	it('is planned for like a hard practice beforehand', () => {
		const league = match('fiveaside', 5, 20);
		expect(evaluateSession(friday, moderate, [league]).map((f) => f.code)).toContain('hard-legs-before-match');
		const through = evaluateSession(friday, moderate, [{ ...league, through: true }]);
		expect(through.filter((f) => f.severity !== 'note')).toEqual([]);
		// A heavy session within a day of it still draws the caution a hard practice does.
		const saturdayMorning: LiftSlot = { id: 'sat', weekday: 5, startMinute: at(9) };
		expect(evaluateSession(saturdayMorning, heavyLegs, [{ ...league, through: true }]).map((f) => `${f.rule}:${f.severity}`)).toEqual(['R3:caution']);
	});

	it('still costs the legs the same afterwards', () => {
		const sundayMorning: LiftSlot = { id: 'sun', weekday: 6, startMinute: at(9) };
		const after = evaluateSession(sundayMorning, moderate, [{ ...match('fiveaside', 5, 20), through: true }]);
		expect(after).toContainEqual(expect.objectContaining({ code: 'hard-legs-after-match', severity: 'conflict', windowHours: 48 }));
	});
});

describe('the day as it is played', () => {
	it('counts two matches of a sport on one day as one long day', () => {
		const [first, second] = withDayLoad([match('padel', 5, 10), match('padel', 5, 14)]);
		expect(hoursAfter(match('padel', 5, 10)).conflict).toBe(24);
		expect(first.dayMinutes).toBe(180);
		expect(hoursAfter(first).conflict).toBe(48);
		expect(hoursAfter(second).conflict).toBe(48);
		// Tennis singles: two 90-minute matches pass the long-match line for legs and shoulder alike.
		const [tennis] = withDayLoad([match('tennis', 5, 10), match('tennis', 5, 15)]);
		expect(hoursAfter(tennis).conflict).toBe(48);
		expect(upperHoursAfter(tennis)).toBe(48);
	});

	it('leaves single matches, practices and other sports on the day alone', () => {
		const events = [match('padel', 5, 10), { ...match('padel', 5, 14), kind: 'practice' as const }, match('swimming', 5, 18)];
		expect(withDayLoad(events)).toEqual(events);
	});

	it('gives the second of two competitions on following days one more day', () => {
		const [sat, sun] = withDayLoad([match('football', 5, 15), match('football', 6, 15)]);
		expect(sun.extraAfter).toBe(24);
		expect(hoursAfter(sun)).toEqual({ conflict: 72, caution: 96 });
		// The first follows last Sunday's by six days: nothing added.
		expect(sat.extraAfter).toBeUndefined();
		// Sunday and Monday every week: Monday's follows Sunday's across the week's edge.
		const [, mon] = withDayLoad([match('volleyball', 6, 20), match('volleyball', 0, 20)]);
		expect(mon.extraAfter).toBe(24);
		// Two days apart is not back to back.
		expect(withDayLoad([match('football', 3, 20), match('football', 5, 20)]).some((e) => e.extraAfter)).toBe(false);
	});
});

describe('volleyball by position', () => {
	it('lowers the shoulder for a setter and a libero, and nothing else about the legs', () => {
		const base = { sport: 'volleyball' as const };
		expect(profileOf(base).upper).toBe(3);
		expect(profileOf({ ...base, role: 'setter' }).upper).toBe(2);
		expect(profileOf({ ...base, role: 'libero' })).toMatchObject({ upper: 1, jump: 1, legs: 2 });
		expect(hoursAfter({ ...match('volleyball', 5, 20), role: 'libero' })).toEqual(hoursAfter(match('volleyball', 5, 20)));
	});

	it('applies the shoulder rules before a match to hitters only', () => {
		const upper: PlannedRoutine = { id: 'u', title: 'Upper', lowerLoad: 'none', legSets: 0, legFailureSets: 0, jumpSets: 0, overheadSets: 3, upperSets: 12, totalSets: 12, shoulderSets: 12, shoulderFailureSets: 2, upperLoad: 'high' };
		const friday: LiftSlot = { id: 'fri', weekday: 4, startMinute: at(18) };
		const codes = (role?: SportEvent['role']) => evaluateSession(friday, upper, [{ ...match('volleyball', 5, 20), ...(role ? { role } : {}) }]).map((f) => f.code);
		expect(codes()).toContain('hard-upper-before-match');
		expect(codes('setter')).not.toContain('hard-upper-before-match');
		expect(codes('libero')).toEqual([]);
	});
});
