import { describe, expect, it } from 'vitest';
import { copyTitle, mayOverwrite, planWrites, retiredTitle, splitRoutines } from './copies';

describe('names of the copies in the Matchweek folder', () => {
	it('carries the day, the match-day label and what changed', () => {
		expect(copyTitle(2, 'MD-1', 'Çar · Lower', 'lighter')).toBe('Wed · MD-1 · Lower (lighter)');
		expect(copyTitle(1, 'MD', 'Push', 'unchanged')).toBe('Tue · MD · Push');
		expect(copyTitle(5, undefined, 'Legs', 'moved, lighter')).toBe('Sat · Legs (moved, lighter)');
		expect(copyTitle(3, 'race day -2', 'Legs', 'moved')).toBe('Thu · Race day -2 · Legs (moved)');
	});

});

describe('what counts as a copy, and what may be overwritten', () => {
	const folders = [
		{ id: 3, title: 'My programme' },
		{ id: 7, title: 'Matchweek' }
	];
	const ledger = [{ routineId: 'c1', sourceId: 'a' }];

	it('is only a routine this app created that is still in the folder this app created', () => {
		expect(mayOverwrite({ id: 'c1', folder_id: 7 }, ledger, 7)).toBe(true);
		expect(mayOverwrite({ id: 'c1', folder_id: 3 }, ledger, 7)).toBe(false);
		expect(mayOverwrite({ id: 'c1', folder_id: null }, ledger, 7)).toBe(false);
		expect(mayOverwrite({ id: 'c1' }, ledger, 7)).toBe(false);
		expect(mayOverwrite({ id: 'c1', folder_id: 7 }, ledger, null)).toBe(false);
		expect(mayOverwrite({ id: 'mine', folder_id: 7 }, ledger, 7)).toBe(false);
		expect(mayOverwrite({ id: 'c1', folder_id: 7 }, [], 7)).toBe(false);
	});

	it("never takes a name for proof: the user's own routine named like a copy, inside a Matchweek folder, is not a copy", () => {
		const all = [
			{ id: 'a', title: 'Wed · Legs', folder_id: 3 },
			{ id: 'c1', title: 'Wed · MD-1 · Legs (lighter)', folder_id: 7 },
			{ id: 'mine', title: 'Wed · MD-1 · Legs (lighter)', folder_id: 7 },
			{ id: 'old', title: 'Old · Legs', folder_id: 7 }
		];
		const split = splitRoutines(all, folders, ledger, 7);
		expect(split.copies.map((c) => c.id)).toEqual(['c1']);
		expect(split.inputs.map((r) => r.id)).toEqual(['a']);
	});

	it('does not adopt a folder it did not create, or one that was renamed', () => {
		const all = [{ id: 'c1', title: 'x', folder_id: 7 }];
		expect(splitRoutines(all, folders, ledger, null)).toMatchObject({ copies: [], folderId: null });
		expect(splitRoutines(all, [{ id: 7, title: 'Renamed' }], ledger, 7)).toMatchObject({ copies: [], folderId: null });
		expect(splitRoutines(all, [], ledger, 7)).toMatchObject({ copies: [], folderId: null });
	});

	it('never plans a copy as one of the user routines, wherever it was moved', () => {
		const all = [
			{ id: 'c1', title: 'Wed · MD-1 · Legs (lighter)', folder_id: 3 },
			{ id: 'legacy', title: 'Çar · Legs · match week', folder_id: null }
		];
		expect(splitRoutines(all, folders, ledger, 7)).toMatchObject({ inputs: [], copies: [] });
	});
});

describe('pairing this week with the copies already there', () => {
	const item = (routineId: string, changed = false) => ({ routineId, changed });
	const actions = (plan: { writes: { action: string; target?: string }[] }) => plan.writes.map((w) => (w.target ? `${w.action}:${w.target}` : w.action));

	it('creates everything the first time', () => {
		expect(actions(planWrites([item('a'), item('b')], []))).toEqual(['create', 'create']);
	});

	it('updates the copy made from the same routine', () => {
		const plan = planWrites([item('a'), item('b')], [{ id: 'c1', sourceId: 'b' }, { id: 'c2', sourceId: 'a' }]);
		expect(actions(plan)).toEqual(['update:c2', 'update:c1']);
		expect(plan.leftover).toEqual([]);
	});

	it('reuses a copy from an earlier week for a new routine; only what is still over is left', () => {
		const plan = planWrites([item('b'), item('new')], [{ id: 'c1', sourceId: 'b' }, { id: 'c2', sourceId: 'gone' }, { id: 'c3', sourceId: 'gone2' }]);
		expect(actions(plan)).toEqual(['update:c1', 'update:c2']);
		expect(plan.leftover).toEqual(['c3']);
		expect(retiredTitle('Sat · Core')).toBe('Old · Sat · Core');
		expect(retiredTitle('Old · Sat · Core')).toBe('Old · Sat · Core');
	});

	it('with room for one routine, writes the changed session and leaves the unchanged to the originals', () => {
		expect(actions(planWrites([item('a'), item('b', true), item('c')], [], 1))).toEqual(['keep', 'create', 'keep']);
		expect(actions(planWrites([item('a'), item('b', true), item('c')], [], 0))).toEqual(['keep', 'keep', 'keep']);
		// Even with room to spare, a known limit means only changed sessions get a new routine.
		expect(actions(planWrites([item('a'), item('b', true), item('c')], [], 5))).toEqual(['keep', 'create', 'keep']);
	});

	it('with a full account, gives the one existing copy to the changed session, whatever it was made from', () => {
		const plan = planWrites([item('a'), item('b', true)], [{ id: 'c1', sourceId: 'a' }], 0);
		expect(actions(plan)).toEqual(['keep', 'update:c1']);
	});
});
