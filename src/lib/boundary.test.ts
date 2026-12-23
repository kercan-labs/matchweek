import { describe, expect, it } from 'vitest';
import type { Weekday } from './engine/types';
import type { Schedule } from './schedule';
import { buildWeek, dayLabels, type Week } from './week';
import * as f from './week.fixtures';

/**
 * The edges of the week: a race on the Monday after it, a marathon on the Sunday before it,
 * and the moment the plan turns over to the week ahead. Synthetic data.
 */

// Monday 4 January 2027, 06:00 UTC.
const MONDAY = Date.UTC(2027, 0, 4, 6, 0);
const DAY = 86_400_000;
const routines = [f.chestBack('upper', 'Upper'), f.lower('legs', 'Legs'), f.pull('pull', 'Pull')];
const week = (events: Schedule['events'], days: Weekday[], now = MONDAY, which?: 'this' | 'next') =>
	buildWeek({ routines, muscles: f.MUSCLES, schedule: { ...f.schedule(events, days), ready: true }, sessions: [], now, ...(which ? { which } : {}) });
const card = (w: Week, title: string) => w.days.find((d) => d.lift?.title === title)!.lift!;
const dayOf = (w: Week, title: string) => w.days.find((d) => d.lift?.title === title)?.name;
const race = (date: string, extra: Partial<Schedule['events'][number]> = {}): Schedule['events'][number] => ({
	id: 'race',
	sport: 'running',
	kind: 'match',
	weekday: 0,
	startMinute: 9 * 60,
	date,
	...extra
});

describe('a race on the Monday after the week', () => {
	const w = week([race('2027-01-11', { distance: '10k' })], [4, 5, 6]);

	it('is not shown on this week, and says that it already counts', () => {
		expect(w.days.every((d) => d.events.length === 0)).toBe(true);
		expect(w.outside).toEqual(["Next Monday's 10k race (11 Jan) already counts: the last days of this week are planned as the days before it."]);
	});

	it('labels the weekend as the days before it', () => {
		expect(w.days[5].labels).toEqual(['race day -2']);
		expect(w.days[6].labels).toEqual(['race day -1']);
		expect(w.days[0].labels).toEqual([]);
	});

	it('keeps the full leg session clear of it: Friday, the one day outside the 72 hours', () => {
		expect(dayOf(w, 'Legs')).toBe('Friday');
		expect(card(w, 'Legs').badge).not.toContain('lighter');
		expect(w.problems).toEqual([]);
	});

	it('cuts the leg session down when the weekend is the only time to lift', () => {
		const only = week([race('2027-01-11', { distance: '10k' })], [6]);
		const legs = buildWeek({ routines: [routines[1]], muscles: f.MUSCLES, schedule: { ...f.schedule([race('2027-01-11', { distance: '10k' })], [6]), ready: true }, sessions: [], now: MONDAY });
		expect(card(legs, 'Legs').badge).toBe('lighter');
		expect(card(legs, 'Legs').short[0]).toBe("Lighter: it's the day before your 10k race.");
		expect(legs.sends[0].newTitle).toBe('Sun · Race day -1 · Legs (lighter)');
		expect(only.problems).toEqual([]);
	});

	it('leaves a race two weeks out for later', () => {
		const far = week([race('2027-01-18')], [4, 5, 6]);
		expect(far.outside).toEqual(['Your running race on 18 Jan is not in this week yet.']);
		expect(far.changes).toBe(0);
		expect(far.days[6].labels).toEqual([]);
	});
});

describe('the week after a marathon', () => {
	// The marathon was on Sunday 3 January; the week planned starts the next morning.
	const marathon = race('2027-01-03', { distance: 'marathon' });
	const w = week([marathon], [1, 3, 5]);

	it('still counts the race although it is not in the week', () => {
		expect(w.days.every((d) => d.events.length === 0)).toBe(true);
		expect(w.outside).toEqual(["Last Sunday's marathon (3 Jan) still counts: until Sunday leg sessions are kept short (up to 4 sets, none to failure), and the first three days after the race have no leg work at all."]);
	});

	it('gives the legs the whole week: the leg session is cut down wherever it lands', () => {
		const legs = card(w, 'Legs');
		expect(legs.badge).toContain('lighter');
		expect(legs.short.join(' ')).toMatch(/it is \d days after Sunday's marathon/);
		expect(legs.trimmed!.rule).toBe('R23');
	});

	it('leaves upper-body sessions alone', () => {
		expect(card(w, 'Upper').badge).toBe('unchanged');
		expect(card(w, 'Pull').badge).toBe('unchanged');
	});

	it('labels the days after it', () => {
		expect(w.days[0].labels).toEqual(['race day +1']);
		expect(w.days[1].labels).toEqual(['race day +2']);
		expect(w.days[2].labels).toEqual([]);
	});

	it('sends no leg set in the first three days: a leg day there is skipped, and the note says the same', () => {
		const early = week([marathon], [0, 1, 2]);
		expect(early.problems).toEqual([]);
		expect(early.outside[0]).toContain('the first three days after the race have no leg work at all');
		const legs = card(early, 'Legs');
		expect(legs.load).toBe('Skipped this week');
		expect(legs.short.join(' ')).toMatch(/^Skip this session: it is \d+ h after Sunday's marathon\. It is all leg work, and none is planned yet\.$/);
		expect(legs.stillTooClose).toBe(false);
		expect(legs.trimmed!.changes.every((c) => c.after === 0)).toBe(true);
		// Nothing with a leg exercise goes to Hevy; the two upper-body sessions do, untouched.
		expect(early.sends.map((s) => s.originalTitle).sort()).toEqual(['Pull', 'Upper']);
		expect(early.sends.every((s) => !s.changed)).toBe(true);
		// From the fourth day a short leg session is sent again.
		expect(card(w, 'Legs').load).toBe('4 leg sets');
		expect(w.sends.map((s) => s.originalTitle)).toContain('Legs');
	});

	it('takes only the leg exercises out of a mixed session in those days', () => {
		const mixed = buildWeek({
			routines: [f.fullBody('fb', 'Full Body'), f.chestBack('upper', 'Upper')],
			muscles: f.MUSCLES,
			schedule: { ...f.schedule([marathon], [1, 4]), ready: true },
			sessions: [],
			now: MONDAY
		});
		const tuesday = mixed.days[1].lift!;
		const sent = mixed.sends.find((s) => s.day === 'Tuesday')!;
		const body = sent.body as { exercises: { sets: unknown[] }[] };
		expect(body.exercises.length).toBeGreaterThan(0);
		expect(tuesday.load).not.toMatch(/leg sets/);
		expect(tuesday.stillTooClose).toBe(false);
	});

	it('keeps leg sessions short in the second week, and lets go in the third', () => {
		const second = week([race('2026-12-27', { distance: 'marathon' })], [1, 3, 5]);
		expect(second.outside).toEqual(['Your marathon on 27 Dec still counts: this is the second week after it, so a leg session is at most a moderate one (up to 7 sets, none to failure).']);
		expect(card(second, 'Legs').badge).toContain('lighter');
		expect(card(second, 'Legs').load).toMatch(/^7 leg sets/);
		expect(card(second, 'Upper').badge).toBe('unchanged');
		const third = week([race('2026-12-20', { distance: 'marathon' })], [1, 3, 5]);
		expect(third.outside).toEqual([]);
		expect(third.changes).toBe(0);
	});

	it('gives an ultra two full weeks', () => {
		const ultra = week([race('2026-12-27', { distance: 'ultra' })], [1, 3, 5]);
		expect(ultra.outside).toEqual(['Your ultra on 27 Dec still counts: until Sunday leg sessions are kept short (up to 4 sets, none to failure).']);
		expect(card(ultra, 'Legs').trimmed!.rule).toBe('R23');
	});

	it('lets a half marathon go after three days and a 10K after two', () => {
		const half = week([race('2027-01-03', { distance: 'half' })], [1, 3, 5]);
		expect(half.outside).toEqual(["Last Sunday's half marathon (3 Jan) still counts: until Wednesday leg sessions are kept short (up to 4 sets, none to failure)."]);
		expect(dayOf(half, 'Legs')).not.toBe('Tuesday');
		expect(card(half, 'Legs').badge).not.toContain('lighter');
		const ten = week([race('2027-01-03', { distance: '10k' })], [1, 3, 5]);
		expect(ten.outside).toEqual(["Last Sunday's 10k race (3 Jan) still counts: until Tuesday leg sessions are kept short (up to 4 sets, none to failure)."]);
		expect(ten.changes).toBe(0);
	});

	it('has let go of a marathon two weeks back', () => {
		const old = week([race('2026-12-20', { distance: 'marathon' })], [1, 3, 5]);
		expect(old.outside).toEqual([]);
		expect(old.changes).toBe(0);
	});
});

describe('the plan turns to the week ahead once this week is lifted', () => {
	const events = f.twoMatches;

	it('shows this week while a lifting day is still to come', () => {
		const w = week(events, [1, 2, 3], MONDAY + 3 * DAY);
		expect(w.next).toBe(false);
		expect(w.range).toBe('Mon 4 – Sun 10 Jan');
	});

	it('shows next week from the moment the last lifting day is over: Sunday evening is planning time', () => {
		const sunday = MONDAY + 6 * DAY + 13 * 3_600_000;
		const w = week(events, [1, 2, 3], sunday);
		expect(w.next).toBe(true);
		expect(w.range).toBe('Mon 11 – Sun 17 Jan');
		expect(w.until).toBe(Date.UTC(2027, 0, 18));
	});

	it('still shows either week when asked', () => {
		const sunday = MONDAY + 6 * DAY + 13 * 3_600_000;
		expect(week(events, [1, 2, 3], sunday, 'this').range).toBe('Mon 4 – Sun 10 Jan');
		expect(week(events, [1, 2, 3], MONDAY, 'next').range).toBe('Mon 11 – Sun 17 Jan');
	});

	it('plans the week ahead around a race in it', () => {
		const sunday = MONDAY + 6 * DAY + 13 * 3_600_000;
		const w = week([race('2027-01-16', { distance: 'half' })], [1, 3, 5], sunday);
		expect(w.next).toBe(true);
		expect(w.days[5].events.map((e) => e.label)).toEqual(['Half marathon · 16 Jan']);
		expect(w.outside).toEqual([]);
	});

	it('a lighter week switched on for this week does not run into the next', () => {
		const s: Schedule = { ...f.schedule(events, [1, 2, 3]), ready: true };
		const now = buildWeek({ routines, muscles: f.MUSCLES, schedule: s, sessions: [], now: MONDAY });
		const on = { ...s, lightUntil: now.until };
		expect(buildWeek({ routines, muscles: f.MUSCLES, schedule: on, sessions: [], now: MONDAY + DAY }).load.lighterOn).toBe(true);
		expect(buildWeek({ routines, muscles: f.MUSCLES, schedule: on, sessions: [], now: MONDAY + DAY, which: 'next' }).load.lighterOn).toBe(false);
	});
});

describe('a day between two competitions carries both labels', () => {
	const w = week(f.twoMatches, [1, 2, 3]);

	it('says MD+1 and MD-1 on the Wednesday between a Tuesday and a Thursday match, naming each sport', () => {
		expect(w.days[2].labels).toEqual(['MD+1 5-a-side', 'MD-1 volleyball']);
		expect(w.days[1].labels).toEqual(['MD 5-a-side']);
		expect(w.days[0].labels).toEqual(['MD-1 5-a-side']);
		expect(w.days[4].labels).toEqual(['MD+1 volleyball']);
		expect(w.days[5].labels).toEqual(['MD+2 volleyball']);
	});

	it('puts both in the name of the copy sent to Hevy', () => {
		expect(w.sends.find((s) => s.day === 'Wednesday')!.newTitle).toMatch(/^Wed · MD\+1 \/ MD-1 · /);
	});

	it('leaves the sport out when there is only one', () => {
		const one = [{ id: 'm', sport: 'football' as const, kind: 'match' as const, weekday: 5 as Weekday, startMinute: 15 * 60 }];
		expect(dayLabels(4, one)).toEqual(['MD-1']);
		expect(dayLabels(6, one)).toEqual(['MD+1']);
		expect(dayLabels(5, one)).toEqual(['MD']);
		expect(dayLabels(3, one)).toEqual(['MD-2']);
		expect(dayLabels(2, one)).toEqual([]);
	});

	it('says both on back-to-back match days', () => {
		const two = [
			{ id: 'a', sport: 'basketball' as const, kind: 'match' as const, weekday: 5 as Weekday, startMinute: 15 * 60 },
			{ id: 'b', sport: 'basketball' as const, kind: 'match' as const, weekday: 6 as Weekday, startMinute: 15 * 60 }
		];
		expect(dayLabels(6, two)).toEqual(['MD+1', 'MD']);
		expect(dayLabels(5, two)).toEqual(['MD', 'MD-1']);
	});
});
