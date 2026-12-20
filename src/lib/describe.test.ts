import { describe, expect, it } from 'vitest';
import { describeFinding, describeTrim, matchDayLabel } from './describe';
import { RULES, SOURCES } from './evidence/data';
import { DEMO_MUSCLES, DEMO_ROUTINES, DEMO_SCHEDULE } from './demo';
import { buildWeek } from './week';
import { ScheduleSchema, clock, parseClock } from './schedule';

describe('wording', () => {
	const slot = (weekday: 0 | 1 | 2 | 3) => ({ id: 's', weekday, startMinute: 420 });
	const { events } = DEMO_SCHEDULE;

	it('uses match-day notation', () => {
		expect(matchDayLabel(slot(2), events[1], 'before')).toBe('MD-1');
		expect(matchDayLabel(slot(2), events[0], 'after')).toBe('MD+1');
		expect(matchDayLabel(slot(1), events[0], 'before')).toBe('MD');
	});

	it('describes every change of the demo week in full sentences', () => {
		const week = buildWeek({ routines: DEMO_ROUTINES, muscles: DEMO_MUSCLES, schedule: DEMO_SCHEDULE, sessions: [] });
		const texts = week.days.flatMap((d) =>
			d.lift ? [d.lift.load, d.lift.moved?.text, d.lift.trimmed?.text, ...(d.lift.trimmed?.steps ?? []), ...d.lift.notes.map((n) => n.headline)] : []
		).filter((t): t is string => typeof t === 'string');
		expect(week.changes).toBeGreaterThan(0);
		for (const t of texts) expect(t).not.toMatch(/undefined|NaN|\bnull\b/);
		expect(describeTrim({ kind: 'drop-jump-sets' })).toMatch(/jump/);
		expect(describeFinding({ rule: 'R11', severity: 'note', code: 'no-leg-session-in-week' }, slot(0), events).headline).toBe('No leg strength work this week');
	});
});

describe('evidence data', () => {
	it('every rule the engine can raise has an entry with verified sources', () => {
		for (const id of ['R1', 'R3', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10', 'R11', 'R13', 'R14', 'R15'] as const) {
			const rule = RULES[id];
			expect(rule.sources.length).toBeGreaterThan(0);
			for (const key of rule.sources) expect(SOURCES[key]?.url).toMatch(/^https:\/\/(doi\.org|pubmed\.ncbi\.nlm\.nih\.gov)\//);
		}
	});
});

describe('schedule', () => {
	it('accepts the demo schedule and rejects out-of-range input', () => {
		expect(ScheduleSchema.safeParse(DEMO_SCHEDULE).success).toBe(true);
		const bad = { ...DEMO_SCHEDULE, events: [{ ...DEMO_SCHEDULE.events[0], weekday: 9 }] };
		expect(ScheduleSchema.safeParse(bad).success).toBe(false);
		const script = { ...DEMO_SCHEDULE, events: [{ ...DEMO_SCHEDULE.events[0], id: '<script>' }] };
		expect(ScheduleSchema.safeParse(script).success).toBe(false);
		const sport = { ...DEMO_SCHEDULE, events: [{ ...DEMO_SCHEDULE.events[0], sport: 'chess' }] };
		expect(ScheduleSchema.safeParse(sport).success).toBe(false);
	});

	it('formats and parses clock times', () => {
		expect(clock(7 * 60)).toBe('07:00');
		expect(parseClock('20:30')).toBe(1230);
		expect(parseClock('24:00')).toBeUndefined();
		expect(parseClock('x')).toBeUndefined();
	});
});
