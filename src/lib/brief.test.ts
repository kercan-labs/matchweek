import { describe, expect, it } from 'vitest';
import { briefFor, gradeOf, HOURS_AFTER } from './brief';
import { hoursAfter, SPORT_PROFILES } from './engine/sports';
import type { Sport } from './engine/types';
import { SPORTS } from './schedule';

describe('the three lines per sport above the plan', () => {
	it('has a brief for every sport, each saying what its numbers rest on', () => {
		for (const sport of SPORTS) {
			const b = briefFor(sport);
			expect(b.after.length).toBeGreaterThan(20);
			expect(b.before).toMatch(/^Before a /);
			expect(b.sure.length).toBeGreaterThan(20);
			expect(b.grade).toMatch(/^(Strong|Moderate|Limited|Expert consensus)( to (Strong|Moderate))?$/);
		}
	});

	it('says the same hours the planner applies', () => {
		for (const sport of Object.keys(SPORT_PROFILES) as Exclude<Sport, 'other'>[]) {
			const h = hoursAfter({ id: 'e', sport, kind: 'match', weekday: 5, startMinute: 600, ...(sport === 'running' ? { distance: '5k' as const } : {}) });
			if (h.conflict === 0) expect(HOURS_AFTER[sport]()).toMatch(/no wait/);
			else expect(HOURS_AFTER[sport]()).toContain(`${h.conflict} h`);
			if (h.caution !== h.conflict) expect(HOURS_AFTER[sport]()).toContain(`until ${h.caution} h`);
		}
	});

	it('keeps the third day before a match for the sports the planner keeps it for', () => {
		expect(briefFor('football').before).toContain('72 h');
		expect(briefFor('padel').before).not.toContain('72 h');
		expect(briefFor('cycling').before).not.toContain('72 h');
		expect(briefFor('swimming').before).toContain('the day before');
	});

	it('does not lend 5-a-side the strength of the 11-a-side evidence', () => {
		expect(briefFor('football').grade).toBe('Strong');
		expect(briefFor('fiveaside').grade).toBe('Limited');
	});

	it('tells a padel player that the hours are estimates', () => {
		expect(briefFor('padel').sure).toMatch(/estimates/);
	});

	it('reads a grade from a longer strength sentence', () => {
		expect(gradeOf('Limited: no study measures one to three days')).toBe('Limited');
		expect(gradeOf('Moderate for a half marathon; Limited for a 5K')).toBe('Moderate');
		expect(gradeOf('Expert consensus')).toBe('Expert consensus');
	});
});
