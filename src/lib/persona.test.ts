import { describe, expect, it } from 'vitest';
import { fitsPlace, needsOf, profileRoutine } from './engine/classify';
import { evaluateSession } from './engine/evaluate';
import type { Place, Weekday } from './engine/types';
import type { Schedule } from './schedule';
import { buildWeek, toRoutineInput, type Week } from './week';
import * as f from './week.fixtures';

/**
 * A test persona: 5-a-side on Tuesday 21:30 (60 min), volleyball on Thursday 21:30 (120 min),
 * gym at 07:00 on Tuesday, Wednesday and Thursday, home on the other days.
 * Six routines, each named after its day. Synthetic data.
 */
const events: Schedule['events'] = [
	{ id: 'fives', sport: 'fiveaside', kind: 'match', weekday: 1, startMinute: 21 * 60 + 30, durationMinutes: 60 },
	{ id: 'volley', sport: 'volleyball', kind: 'match', weekday: 3, startMinute: 21 * 60 + 30, durationMinutes: 120 }
];
const place = (weekday: number): Place => ([1, 2, 3].includes(weekday) ? 'gym' : 'home');
const schedule: Schedule = {
	...f.schedule(events),
	slots: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ id: `d${d}`, weekday: d as Weekday, startMinute: 7 * 60, place: place(d) })),
	ready: true
};
const routines = [
	f.armsCore('mon', 'Pzt · Home Core + Arms'),
	f.chestBack('tue', 'Sal · Upper A'),
	f.lower('wed', 'Çar · Lower'),
	f.backShoulders('thu', 'Per · Upper B'),
	f.fullBody('fri', 'Cum · Home Full Body'),
	f.upperCore('sat', 'Cmt · Home Upper + Core')
];
const build = (s: Schedule = schedule, list = routines) => buildWeek({ routines: list, muscles: f.MUSCLES, schedule: s, sessions: [] });
const lifts = (week: Week) => Object.fromEntries(week.days.filter((d) => d.lift).map((d) => [d.name.slice(0, 3), d.lift!.title]));
const card = (week: Week, title: string) => week.days.find((d) => d.lift?.title === title)!.lift!;

describe('equipment and place', () => {
	it('reads what an exercise needs from Hevy\'s equipment field and from its name', () => {
		expect(needsOf('Leg Press', 'machine')).toBe('gym');
		expect(needsOf('Squat', 'barbell')).toBe('gym');
		expect(needsOf('Cable External Rotation', 'other')).toBe('gym');
		expect(needsOf('Lat Pulldown - Close Grip (Cable)')).toBe('gym');
		expect(needsOf('Goblet Squat', 'dumbbell')).toBe('home');
		expect(needsOf('Hammer Curl (Dumbbell)')).toBe('home');
		expect(needsOf('Push Up', 'none')).toBe('body');
		expect(needsOf('Bird Dog')).toBe('body');
	});

	it('reads the routine from its exercises, whatever it is called', () => {
		const needs = (r: (typeof routines)[number]) => profileRoutine(toRoutineInput(r, f.MUSCLES)).needs;
		expect(routines.map(needs)).toEqual(['home', 'gym', 'gym', 'gym', 'home', 'home']);
		expect(needs(f.lower('x', 'Home stretch'))).toBe('gym');
	});

	it('never puts a gym routine on a home day or a home routine on a gym day', () => {
		expect(fitsPlace('gym', 'home', true)).toBe(false);
		expect(fitsPlace('gym', 'outdoor', true)).toBe(false);
		expect(fitsPlace('home', 'gym', true)).toBe(false);
		expect(fitsPlace('home', 'outdoor', true)).toBe(false);
		expect(fitsPlace('body', 'outdoor', true)).toBe(true);
		expect(fitsPlace('body', 'home', true)).toBe(true);
		// Someone who only ever trains in a gym does their dumbbell routines there.
		expect(fitsPlace('home', 'gym', false)).toBe(true);
	});

	it('lets the user correct what a routine needs', () => {
		const week = build({ ...schedule, places: { wed: 'home' } });
		expect(['Monday', 'Friday', 'Saturday', 'Sunday']).toContain(week.days.find((d) => d.lift?.title === 'Lower')!.name);
	});
});

describe('the persona week: move before cutting', () => {
	const week = build();

	it('moves the one session that has a clear day to go to, and keeps the rest on their own days', () => {
		expect(lifts(week)).toEqual({
			Mon: 'Home Core + Arms',
			Tue: 'Upper A',
			Wed: 'Lower',
			Thu: 'Upper B',
			Sat: 'Home Upper + Core',
			Sun: 'Home Full Body'
		});
		// Friday morning is 7 h after the volleyball match; Sunday is free and at home, so nothing is cut from it.
		expect(card(week, 'Home Full Body').moved!.text).toBe('Moved from Friday: on Friday it came 7 h after your volleyball match.');
		expect(card(week, 'Home Full Body').trimmed).toBeUndefined();
		expect(week.days.filter((d) => d.lift?.moved)).toHaveLength(1);
		expect(week.problems).toEqual([]);
	});

	it('makes the leg day lighter where it is, because no gym day is clear of both matches', () => {
		const legs = card(week, 'Lower');
		expect(legs.badge).toBe('lighter');
		expect(legs.place).toBe('gym');
		expect(legs.short).toHaveLength(1);
		expect(legs.short[0]).toBe("Lighter: it's the day before your volleyball match.");
	});

	it('takes accessory work out whole and keeps the main lifts at two or three sets', () => {
		const changes = card(week, 'Lower').trimmed!.changes;
		const by = Object.fromEntries(changes.map((c) => [c.title, c.after]));
		expect(by['Seated Leg Curl (Machine)']).toBe(0);
		expect(by['Goblet Squat']).toBeGreaterThanOrEqual(2);
		expect(changes.every((c) => c.after === 0 || c.after >= 2)).toBe(true);
	});

	it('changes only the sessions a rule objects to', () => {
		for (const day of week.days) {
			if (!day.lift || day.lift.badge === 'unchanged') continue;
			const routine = routines.find((r) => r.id === day.lift!.routineId)!;
			// A changed session is one a rule objected to on its own day.
			const slot = schedule.slots.find((s) => s.weekday === routines.indexOf(routine))!;
			const findings = evaluateSession(slot, profileRoutine(toRoutineInput(routine, f.MUSCLES)), events);
			expect(findings.some((x) => x.severity !== 'note'), day.lift.title).toBe(true);
		}
		expect(card(week, 'Upper A').badge).toBe('unchanged');
		expect(card(week, 'Home Core + Arms').badge).toBe('unchanged');
	});

	it('sends the whole week, each session under its own day, and marks what changed', () => {
		expect(week.sends).toHaveLength(week.lifts);
		expect(week.sends.find((s) => s.routineId === 'wed')).toMatchObject({ changed: true, newTitle: 'Wed · MD+1 / MD-1 · Lower (lighter)' });
		expect(week.sends.find((s) => s.routineId === 'tue')).toMatchObject({ changed: false, newTitle: 'Tue · MD · Upper A' });
	});
});

describe('a session is only ever moved to a day no rule objects to', () => {
	const cases: [string, Schedule][] = [
		['persona', schedule],
		['all gym', { ...schedule, slots: schedule.slots.map((s) => ({ ...s, place: 'gym' as const })) }],
		['no places', { ...schedule, slots: schedule.slots.map(({ place: _p, ...s }) => s) }],
		['three days', { ...schedule, slots: schedule.slots.filter((s) => [0, 2, 5].includes(s.weekday)) }],
		['evening', { ...schedule, slots: schedule.slots.map((s) => ({ ...s, startMinute: 18 * 60 })) }],
		['saturday match', { ...schedule, events: [{ id: 'm', sport: 'football', kind: 'match', weekday: 5, startMinute: 15 * 60 }] }],
		['race', { ...schedule, events: [{ id: 'r', sport: 'running', kind: 'match', weekday: 6, startMinute: 9 * 60, durationMinutes: 110 }] }]
	];

	it.each(cases)('%s', (_name, s) => {
		const week = build(s);
		expect(week.problems).toEqual([]);
		for (const day of week.days) {
			const lift = day.lift;
			if (!lift?.moved) continue;
			const routine = routines.find((r) => r.id === lift.routineId)!;
			const profile = profileRoutine(toRoutineInput(routine, f.MUSCLES));
			const slot = s.slots.find((x) => x.weekday === day.weekday)!;
			const hadOwnDay = s.slots.some((x) => x.weekday === routines.indexOf(routine) && fitsPlace(profile.needs, x.place, true));
			if (hadOwnDay) expect(evaluateSession(slot, profile, s.events).filter((x) => x.severity !== 'note'), lift.title).toEqual([]);
			expect(fitsPlace(profile.needs, slot.place, s.slots.some((x) => x.place === 'home')), lift.title).toBe(true);
		}
	});

	it('moves the leg day when a clear gym day exists, with the swaps that needs', () => {
		const allGym = { ...schedule, slots: schedule.slots.map((s) => ({ ...s, place: 'gym' as const })) };
		const week = build(allGym);
		// Saturday is the only day far enough from both matches for a full leg session.
		expect(week.days.find((d) => d.lift?.title === 'Lower')!.name).toBe('Saturday');
		expect(card(week, 'Lower').badge).toBe('moved');
		const moved = week.days.filter((d) => d.lift?.moved).map((d) => d.lift!.title);
		expect(moved.sort()).toEqual(['Home Full Body', 'Home Upper + Core', 'Lower', 'Upper B']);
		// With every day a gym day, nothing has to be cut: the shoulder session leaves the volleyball morning too.
		expect(week.days.find((d) => d.lift?.title === 'Upper B')!.name).toBe('Wednesday');
		expect(week.days.every((d) => !d.lift?.trimmed)).toBe(true);
		expect(card(week, 'Home Upper + Core').moved!.text).toContain('to make room for Lower');
	});
});

describe('the big one (R12), one-off dated events and easy practices', () => {
	// Monday 4 January 2027, 06:00 UTC.
	const NOW = Date.UTC(2027, 0, 4, 6, 0);
	const at = (s: Schedule, now = NOW) => buildWeek({ routines, muscles: f.MUSCLES, schedule: s, sessions: [], now });
	const sets = (week: Week, id: string) =>
		(week.sends.find((s) => s.routineId === id)!.body as { exercises: { sets: unknown[] }[] }).exercises.reduce((n, e) => n + e.sets.length, 0);
	const original = (id: string) => routines.find((r) => r.id === id)!.exercises.reduce((n, e) => n + e.sets.length, 0);
	const race = (date: string, key = true): Schedule => ({
		...schedule,
		events: [{ id: 'race', sport: 'running', kind: 'match', weekday: 0, startMinute: 9 * 60, durationMinutes: 110, date, ...(key ? { key } : {}) }]
	});

	it('tapers every session before a dated race to about half the sets', () => {
		const week = at(race('2027-01-09'));
		expect(week.days[5].events.map((e) => e.label)).toEqual(['Running race · 9 Jan']);
		expect(week.range).toBe('Mon 4 – Sun 10 Jan');
		expect(at(race('2027-01-16')).outside).toEqual(['Your running race on 16 Jan is after this week, and its taper has started: lifting is already lighter.']);
		for (const id of ['mon', 'tue', 'thu']) {
			const cut = 1 - sets(week, id) / original(id);
			expect(cut, id).toBeGreaterThanOrEqual(0.3);
			expect(cut, id).toBeLessThanOrEqual(0.6);
		}
		const tuesday = card(week, 'Upper A');
		expect(tuesday.badge).toBe('lighter');
		expect(tuesday.short[0]).toBe("Lighter: taper for Saturday's running race.");
		expect(tuesday.trimmed!.rule).toBe('R12');
		expect(tuesday.trimmed!.changes.every((c) => c.after === 0 || c.after >= 2 || c.before === 1)).toBe(true);
		expect(week.problems).toEqual([]);
	});

	it('starts the taper the week before: a race next week lightens this week and is not on this week', () => {
		const week = at(race('2027-01-16'));
		expect(week.days.every((d) => d.events.length === 0)).toBe(true);
		expect(card(week, 'Upper A').short[0]).toBe("Lighter: taper for next Saturday's running race.");
		expect(at(race('2027-01-23')).changes).toBe(0);
	});

	it('forgets a dated race once its week has passed', () => {
		const week = at(race('2027-01-02'));
		expect(week.changes).toBe(0);
		expect(week.days.every((d) => d.events.length === 0)).toBe(true);
	});

	it('does not treat a one-off race as if it also happened last week', () => {
		// A half marathon on Sunday: Wednesday's leg day is four days before it and after nothing.
		const once = at(race('2027-01-10', false));
		expect(card(once, 'Lower').badge).toBe('unchanged');
		// The same race every week: Wednesday is also 68 hours after the last one.
		const weekly = at({ ...schedule, events: [{ id: 'race', sport: 'running', kind: 'match', weekday: 6, startMinute: 9 * 60, durationMinutes: 110 }] });
		expect(card(weekly, 'Lower').short.join(' ')).toContain('after your');
		// And the day after a one-off race is still protected.
		const saturday = at(race('2027-01-05', false));
		expect(card(saturday, 'Lower').short.join(' ')).toContain("after Tuesday's running race");
	});

	it('calls it a peak week for a weekly match, until that match starts', () => {
		const starts = Date.UTC(2027, 0, 7, 21, 30);
		const cup: Schedule = { ...schedule, events: [events[0], { ...events[1], keyUntil: starts }] };
		expect(card(at(cup), 'Upper A').short.join(' ')).toContain("peak week for Thursday's volleyball match");
		expect(card(at(cup), 'Home Full Body').short.join(' ')).not.toContain('peak week');
		expect(card(at(cup, starts + 1), 'Upper A').badge).toBe('unchanged');
	});

	it('flags hard legs the morning of a hard practice, and nothing for an easy one', () => {
		const slot = { id: 's', weekday: 2 as Weekday, startMinute: 7 * 60 };
		const legs = profileRoutine(toRoutineInput(f.lower('l', 'Legs'), f.MUSCLES));
		const practice = { id: 'p', sport: 'football' as const, kind: 'practice' as const, weekday: 2 as Weekday, startMinute: 19 * 60 };
		expect(evaluateSession(slot, legs, [practice]).map((x) => x.code)).toContain('hard-legs-before-practice');
		expect(evaluateSession(slot, legs, [{ ...practice, easy: true }])).toEqual([]);
	});
});

describe('prevention work the sport asks for (R13, R15): suggested, never added', () => {
	it('tells a footballer the week has no Nordic or Copenhagen and names the day furthest from the next match', () => {
		const week = build({ ...schedule, events: [{ id: 'm', sport: 'football', kind: 'match', weekday: 6, startMinute: 15 * 60 }] });
		const tip = week.prevention.find((p) => p.rule === 'R13')!;
		expect(tip.short).toBe('Once a week: Nordic hamstring curl and Copenhagen plank.');
		// Monday morning is 14 h after Sunday's match: the first day after a match is not offered.
		expect(tip.text).toContain('Best day: Tuesday, 5 days before your next match.');
		// A day the plan already cut down for a match is not offered either.
		const cut = build({ ...schedule, slots: schedule.slots.filter((s) => [2, 4].includes(s.weekday)), events: [{ id: 'm', sport: 'football', kind: 'match', weekday: 6, startMinute: 15 * 60 }] });
		expect(cut.prevention.find((p) => p.rule === 'R13')!.text).not.toContain('Best day: Friday');
		// With matches on Tuesday and Thursday no lifting day is three days clear: it never names a match day.
		const tight = build({ ...schedule, slots: schedule.slots.filter((s) => [1, 2, 3].includes(s.weekday)), events: [{ id: 'a', sport: 'fiveaside', kind: 'match', weekday: 1, startMinute: 21 * 60 }, { id: 'b', sport: 'football', kind: 'match', weekday: 3, startMinute: 21 * 60 }] });
		expect(tight.prevention.find((p) => p.rule === 'R13')!.text).toContain('No good day this week');
	});

	it('counts shoulder-care sessions for an overhead sport and stays quiet for others', () => {
		expect(build().prevention.map((p) => p.rule)).toContain('R15');
		const runner = build({ ...schedule, events: [{ id: 'r', sport: 'running', kind: 'match', weekday: 6, startMinute: 9 * 60 }] });
		expect(runner.prevention).toEqual([]);
	});

	it('never changes what is sent', () => {
		const week = build();
		const titles = (id: string) => (week.sends.find((s) => s.routineId === id)!.body as { exercises: { exercise_template_id: string }[] }).exercises.map((e) => e.exercise_template_id);
		expect(titles('tue')).toEqual(routines.find((r) => r.id === 'tue')!.exercises.map((e) => e.exercise_template_id));
	});
});
