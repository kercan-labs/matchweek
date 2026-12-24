import { describe, expect, it } from 'vitest';
import { DEMO_ATHLETES, DEMO_MUSCLES, DEMO_NOW, DEMO_ROUTINES, DEMO_SESSIONS, demoRoutines, demoSessions } from './demo';
import type { Schedule } from './schedule';
import { buildWeek, type Week } from './week';

/**
 * Whole weeks for realistic athletes, with the sample routines: the cases an independent review
 * found wrong. Synthetic data.
 */
const build = (schedule: Schedule) => buildWeek({ routines: DEMO_ROUTINES, muscles: DEMO_MUSCLES, schedule, sessions: DEMO_SESSIONS, now: DEMO_NOW });
const base = DEMO_ATHLETES.find((a) => a.id === 'two-matches')!.schedule;
const withEvents = (events: Schedule['events']): Schedule => ({ ...base, events });
const card = (w: Week, title: string) => w.days.find((d) => d.lift?.title === title)!.lift!;
const day = (w: Week, title: string) => w.days.find((d) => d.lift?.title === title)!.name;
const demo = (id: string) => buildWeek({ routines: demoRoutines(id), muscles: DEMO_MUSCLES, schedule: DEMO_ATHLETES.find((a) => a.id === id)!.schedule, sessions: demoSessions(id), now: DEMO_NOW });

describe('a swimmer with a meet on Saturday morning', () => {
	const w = build(withEvents([{ id: 'meet', sport: 'swimming', kind: 'match', weekday: 5, startMinute: 10 * 60 }]));

	it('has no hard leg work the day before, whatever the routine is called', () => {
		// Friday's full-body session has six leg sets: hard by the app's own measure, so it is cut or moved.
		const friday = w.days[4].lift;
		if (friday) expect(friday.load).toMatch(/^(4 leg sets|\d+ upper|No leg)/);
	});

	it('never gets the leg day on the race morning or the day before', () => {
		expect(w.problems).toEqual([]);
		expect(['Friday', 'Saturday']).not.toContain(day(w, 'Legs'));
		expect(card(w, 'Legs').trimmed).toBeUndefined();
	});

	it('cuts the arm session that ends two hours before the race to a short one, and says it is still too close', () => {
		const saturday = w.days[5].lift!;
		expect(saturday.title).toBe('Arms + Core');
		expect(saturday.badge).toBe('lighter');
		expect(saturday.stillTooClose).toBe(true);
		expect(saturday.notes.map((n) => n.headline)).toEqual(['Upper body only 2 h before your swimming race']);
	});

	it('leaves the same session alone when the race is in the evening', () => {
		const evening = build(withEvents([{ id: 'meet', sport: 'swimming', kind: 'match', weekday: 5, startMinute: 18 * 60 }]));
		expect(evening.days[5].lift!.badge).toBe('unchanged');
		expect(['Friday', 'Saturday']).not.toContain(day(evening, 'Legs'));
	});
});

describe('a grappler on competition morning', () => {
	// The demo's grappler does not lift on competition day; this one does, on the Tuesday-to-Saturday week.
	const w = build(withEvents(DEMO_ATHLETES.find((a) => a.id === 'grappler')!.schedule.events));

	it('gives up the pulling and curling first, not the pressing', () => {
		const changed = card(w, 'Arms + Core').trimmed!.changes.map((c) => c.title);
		expect(changed).toContain('Bicep Curl (Dumbbell)');
		expect(changed).not.toContain('Triceps Pushdown');
	});

	it('swaps the leg day off the sparring morning instead of cutting it', () => {
		expect(day(w, 'Legs')).toBe('Thursday');
		expect(day(w, 'Pull')).toBe('Wednesday');
		expect(card(w, 'Legs').trimmed).toBeUndefined();
		expect(card(w, 'Legs').load).toBe('10 leg sets, 1 to failure · 3 jump sets');
		expect(w.problems).toEqual([]);
	});
});

describe('the numbers on a card', () => {
	it('are the numbers of the routine that is sent', () => {
		for (const athlete of DEMO_ATHLETES) {
			const w = build(athlete.schedule);
			for (const d of w.days) {
				if (!d.lift?.trimmed) continue;
				const legs = d.lift.load.match(/^(\d+) leg sets/);
				if (!legs) continue;
				// Every leg exercise left in the card's own list of changes keeps at least two sets.
				const kept = d.lift.trimmed.changes.filter((c) => c.after > 0);
				for (const c of kept) expect(c.after, `${athlete.id} ${d.name} ${c.title}`).toBeGreaterThanOrEqual(2);
			}
		}
		// The taper week that used to show "5 leg sets" for a routine holding six.
		expect(card(demo('runner'), 'Legs').load).toBe('6 leg sets · 2 jump sets');
	});
});

describe('a footballer who plays on Sunday', () => {
	const w = build(withEvents([{ id: 'm', sport: 'football', kind: 'match', weekday: 6, startMinute: 15 * 60 }]));

	it('swaps the leg day one day later, clear of last Sunday and three days before the next, and keeps it whole', () => {
		expect(day(w, 'Legs')).toBe('Thursday');
		expect(day(w, 'Pull')).toBe('Wednesday');
		expect(card(w, 'Legs').badge).toBe('moved');
		expect(card(w, 'Legs').load).toBe('10 leg sets, 1 to failure · 3 jump sets');
	});
});

describe('an easy practice', () => {
	it('changes nothing', () => {
		const w = build(withEvents([{ id: 'p', sport: 'swimming', kind: 'practice', weekday: 1, startMinute: 19 * 60, easy: true }]));
		expect(w.changes).toBe(0);
	});
});

describe('the demo athletes, each on their own week', () => {
	it('puts nobody in the gym on the morning of their competition, except where the week is the point', () => {
		for (const id of ['footballer', 'padel', 'handball', 'grappler']) {
			const w = demo(id);
			for (const d of w.days) if (d.events.some((e) => e.match) && id !== 'padel') expect(d.lift, `${id} ${d.name}`).toBeUndefined();
			expect(w.problems).toEqual([]);
			expect(w.unplaced).toEqual([]);
		}
	});

	it('shows football, padel and basketball first, each by the name of its sport', () => {
		expect(DEMO_ATHLETES.slice(0, 4).map((a) => a.id)).toEqual(['footballer', 'padel', 'basketball', 'two-matches']);
		expect(DEMO_ATHLETES.filter((a) => a.sport).map((a) => a.sport)).toEqual(['football', 'padel', 'basketball']);
	});

	it('opens on a Sunday-league footballer whose Friday leg day swaps with Wednesday, nothing cut', () => {
		const w = demo('footballer');
		expect(DEMO_ATHLETES[0].schedule.events.map((e) => e.kind).sort()).toEqual(['match', 'practice', 'practice']);
		expect(day(w, 'Legs')).toBe('Wednesday');
		expect(card(w, 'Legs').moved!.text).toBe('Moved from Friday: Friday is 2 days before your football match.');
		expect(card(w, 'Pull').moved!.text).toBe('Moved from Wednesday to make room for Legs. Nothing limits this session on its new day.');
		expect(w.days.every((d) => !d.lift?.trimmed)).toBe(true);
		expect(w.changes).toBe(2);
	});

	it('swaps the padel player\'s leg day with the next day instead of cutting it the morning after a match', () => {
		const w = demo('padel');
		expect(day(w, 'Legs')).toBe('Thursday');
		expect(card(w, 'Legs').trimmed).toBeUndefined();
		// The Tuesday league night was marked low-key: the overhead preference does not touch that morning's session.
		expect(card(w, 'Push').badge).toBe('unchanged');
	});

	it('gives a reason once, also when two matches on the same day both ask for it', () => {
		for (const { id } of DEMO_ATHLETES) {
			for (const d of demo(id).days) {
				const said = (d.lift?.notes ?? []).map((n) => `${n.rule} ${n.headline} ${n.detail}`);
				expect(new Set(said).size, `${id} ${d.name}`).toBe(said.length);
			}
		}
	});

	it('plans the padel tournament day as one long day: the legs get two days, not one', () => {
		const w = demo('padel');
		// The low-key league night is planned for like a practice, and still costs the legs the next morning.
		expect(card(w, 'Legs').short.join(' ')).toMatch(/on Wednesday it came 9 h after your padel match/);
		expect(w.days[5].events).toHaveLength(2);
		expect(w.legRoom).toMatch(/A full leg session fits this week on Thursday/);
	});

	it('says where a full leg session fits, and on a cut-down card where it would fit in full', () => {
		expect(demo('two-matches').legRoom).toBe('A full leg session fits this week on Saturday, at 07:00.');
		expect(demo('after-marathon').legRoom).toBeUndefined();
		// A taper follows the session to any day, so no other day is offered for it.
		for (const d of demo('runner').days) if (d.lift?.short.some((s) => s.includes('taper'))) expect(d.lift.fitsInFullOn).toBeUndefined();
	});
});

describe('what the simpler plan promises', () => {
	it('says why a session moved about the day it left, not the day it is read on', () => {
		// On Wednesday's card: the match is four days from Wednesday, and two from Friday.
		const legs = card(demo('footballer'), 'Legs');
		expect(legs.moved!.text).toBe('Moved from Friday: Friday is 2 days before your football match.');
		expect(legs.moved!.text).not.toMatch(/away/);
	});

	it('gives every copy in Hevy its place next to the match, near or far', () => {
		for (const id of ['footballer', 'padel', 'basketball', 'handball', 'two-matches', 'tennis']) {
			for (const send of demo(id).sends) expect(send.newTitle, `${id}: ${send.newTitle}`).toMatch(/ · MD([+-]\d)?( \/ MD[+-]\d)? · /);
		}
		expect(demo('footballer').sends.map((s) => s.newTitle)).toEqual(['Mon · MD+1 · Push', 'Wed · MD-4 · Legs (moved)', 'Fri · MD-2 · Pull (moved)']);
	});

	it('plans a basketball week: a league game on Saturday, legs kept clear of it', () => {
		const w = demo('basketball');
		expect(w.problems).toEqual([]);
		expect(w.days[5].events.map((e) => e.label)).toEqual(['Basketball match']);
		expect(w.days[4].lift?.badge).toBe('lighter');
	});

	it('names only lifting days when it says where a full leg session fits', () => {
		for (const { id, schedule } of DEMO_ATHLETES) {
			const room = demo(id).legRoom;
			if (!room || !room.startsWith('A full leg session fits this week on ')) continue;
			const lifting = new Set(schedule.slots.map((s) => s.weekday));
			const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
			DAYS.forEach((name, d) => {
				if (room.includes(name)) expect(lifting.has(d as 0), `${id}: ${room}`).toBe(true);
			});
		}
	});
});
