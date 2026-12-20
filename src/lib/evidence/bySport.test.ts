import { describe, expect, it } from 'vitest';
import { ruleFor, SPLIT_RULES } from './bySport';
import { RULES } from './data';

describe('the rule shown on a plan card', () => {
	it('names only sources that the evidence document lists for that rule', () => {
		for (const [rule, split] of Object.entries(SPLIT_RULES)) {
			const listed = new Set<string>(RULES[rule as keyof typeof RULES].sources);
			for (const key of [...split.general, ...Object.values(split.sports).flatMap((p) => p.sources)]) expect(listed.has(key), `${rule} ${key}`).toBe(true);
		}
	});

	it('shows a marathoner the running part of the recovery rule, and nobody else\'s studies', () => {
		const view = ruleFor('R23', ['running'])!;
		expect(view.narrowed).toBe(true);
		expect(view.text).toContain('marathon 7 days');
		expect(view.text).not.toMatch(/handball|tennis|grappling|cycling/);
		expect(view.sources).toContain('Kwiecien2021');
		for (const other of ['Ronglan2006', 'Ojala2013', 'Gomes2014', 'BTC2025', 'Detanico2017', 'Millet2004', 'GonzalezRave2026']) expect(view.sources).not.toContain(other);
		expect(view.strength).not.toContain('handball');
	});

	it('joins the parts for an athlete with two sports', () => {
		const view = ruleFor('R23', ['tennis', 'running', 'football'])!;
		expect(view.text).toMatch(/singles match/);
		expect(view.text).toMatch(/half marathon/);
		expect(view.sources).toEqual(expect.arrayContaining(['Gomes2014', 'Zhou2026']));
		expect(view.sources).not.toContain('Ronglan2006');
	});

	it('keeps the general studies of the upper-body rule and adds the sport\'s own', () => {
		const tennis = ruleFor('R25', ['tennis'])!;
		expect(tennis.sources).toEqual(expect.arrayContaining(['Refalo2023', 'TerrazaRebollo2021']));
		expect(tennis.sources).not.toContain('Fagundes2025');
		expect(tennis.sources).not.toContain('Arsoniadis2024');
		expect(ruleFor('R26', ['swimming'])!.sources).toEqual(['Wu2023', 'McKinlay2020', 'Yoma2021']);
	});

	it('shows the whole rule where there is nothing to narrow by', () => {
		expect(ruleFor('R23', ['other'])!.narrowed).toBe(false);
		expect(ruleFor('R23')!.sources).toEqual(RULES.R23.sources);
		expect(ruleFor('R1', ['running'])!.narrowed).toBe(false);
		expect(ruleFor('P1')).toBeUndefined();
	});
});
