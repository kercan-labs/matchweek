import { describe, expect, it } from 'vitest';
import { plainDay } from './icons';

describe('day labels in plain words', () => {
	it('says where a day sits without the MD code', () => {
		expect(plainDay('MD')).toBe('match day');
		expect(plainDay('MD-1')).toBe('day before match');
		expect(plainDay('MD+1')).toBe('day after match');
		expect(plainDay('MD-2')).toBe('2 days before match');
		expect(plainDay('MD+1 5-a-side')).toBe('day after 5-a-side');
		expect(plainDay('MD volleyball')).toBe('volleyball match day');
		expect(plainDay('race day')).toBe('race day');
		expect(plainDay('race day -2')).toBe('2 days before race');
		expect(plainDay('comp day +1')).toBe('day after comp');
		expect(plainDay('something else')).toBe('something else');
	});
});
