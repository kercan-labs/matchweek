import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { splitRoutines } from '../copies';
import { openDb } from './db';
import { Store } from './store';
import { backShoulders, chestBack, lower, MUSCLES, schedule, twoMatches } from '../week.fixtures';
import type { Schedule } from '../schedule';
import { HevyRefused, WriteOutsideFolder, type Hevy } from './hevy/client';
import type { Routine } from './hevy/schemas';
import { PreviewStale, Sender } from './send';
import type { Sync } from './sync';

type Write = { method: 'POST' | 'PUT'; id?: string; folder?: number; title: string };

/** A pretend Hevy account: routines, folders and a record of every write. */
function account(week: Schedule = { ...schedule(twoMatches, [1, 2, 3]), ready: true }, limit = Number.POSITIVE_INFINITY) {
	const setLimit = (to: number) => (limit = to);
	const OWN = 3;
	let routines: Routine[] = [
		{ ...chestBack('a', 'Sal · Upper A'), folder_id: OWN },
		{ ...lower('b', 'Çar · Lower'), folder_id: OWN },
		{ ...backShoulders('c', 'Per · Upper B'), folder_id: OWN }
	] as Routine[];
	const folders: { id: number; title: string }[] = [{ id: OWN, title: 'My programme' }];
	const writes: Write[] = [];
	let saved = week;
	let n = 0;

	const real = new Store(openDb(':memory:'), randomBytes(32), randomBytes(32));
	const user = real.upsertUser('h', 'u', { access: 'a', refresh: 'r' }, Date.now() + 3600_000).id;
	const sync = {
		split: async () => splitRoutines(routines, folders, real.listCopies(user), real.getOutputFolder(user)),
		muscles: async () => MUSCLES,
		pastSessions: async () => [],
		refresh: () => {}
	} as unknown as Sync;

	let nextFolder = 7;
	const hevy = {
		folders: async () => folders,
		async createFolder(_user: number, title: string) {
			const folder = { id: nextFolder++, title };
			folders.push(folder);
			return folder;
		},
		async createRoutine(_user: number, folderId: number, body: { title: string; exercises: Routine['exercises'] }) {
			if (routines.length >= limit) throw new HevyRefused(403, 'routine-limit-exceeded');
			const routine = { id: `copy${++n}`, title: body.title, folder_id: folderId, exercises: body.exercises } as Routine;
			routines.push(routine);
			writes.push({ method: 'POST', folder: folderId, title: body.title });
			return routine;
		},
		async updateRoutine(_user: number, id: string, allowed: (r: Routine) => boolean, body: { title: string; exercises: Routine['exercises'] }) {
			const current = routines.find((r) => r.id === id);
			if (!current || !allowed(current)) throw new WriteOutsideFolder();
			writes.push({ method: 'PUT', id, title: body.title });
			routines = routines.map((r) => (r.id === id ? { ...r, title: body.title, exercises: body.exercises } : r));
		}
	} as unknown as Hevy;

	real.setSchedule(user, JSON.stringify(saved));
	const sender = new Sender(real, sync, hevy);
	const sendAll = async () => {
		const view = await sender.preview(user);
		return sender.send(user, view.sends.map((s) => ({ routineId: s.routineId, digest: s.digest })));
	};
	return {
		setLimit,
		sender,
		sendAll,
		writes,
		OWN,
		originals: () => JSON.stringify(routines.filter((r) => r.folder_id === OWN)),
		copies: () => routines.filter((r) => r.folder_id === 7),
		all: () => routines,
		user,
		folders,
		setWeek: (w: Schedule) => real.setSchedule(user, JSON.stringify((saved = w))),
		add: (r: Routine) => routines.push(r),
		remove: (id: string) => (routines = routines.filter((r) => r.id !== id)),
		move: (id: string, folder_id: number | null) => (routines = routines.map((r) => (r.id === id ? { ...r, folder_id } : r)))
	};
}

describe('sending the week to Hevy', () => {
	it('copies the whole week into the Matchweek folder, named by day and match day', async () => {
		const acc = account();
		const before = acc.originals();
		const result = await acc.sendAll();

		// The changed session is written first, so it is the one that is there if the account fills up.
		expect(result.created).toEqual(['Wed · MD+1 / MD-1 · Lower (lighter)', 'Thu · MD · Upper B (lighter)', 'Tue · MD · Upper A']);
		expect(acc.writes.every((w) => w.method === 'POST' && w.folder === 7)).toBe(true);
		expect(acc.originals()).toBe(before);
	});

	it('updates the same copies on a second send and never makes a duplicate', async () => {
		const acc = account();
		const before = acc.originals();
		await acc.sendAll();
		const ids = acc.copies().map((c) => c.id);
		acc.writes.length = 0;

		const again = await acc.sendAll();
		expect(again.created).toEqual([]);
		expect(again.updated).toHaveLength(3);
		expect(acc.writes.map((w) => w.method)).toEqual(['PUT', 'PUT', 'PUT']);
		expect(acc.writes.map((w) => w.id).sort()).toEqual([...ids].sort());
		expect(acc.copies()).toHaveLength(3);
		expect(acc.originals()).toBe(before);
	});

	it('knows whether Hevy holds this plan: never sent, up to date, changed, and copies gone', async () => {
		const acc = account();
		const state = async () => (await acc.sender.preview(acc.user)).sent;
		expect(await state()).toBe('never');
		await acc.sendAll();
		expect(await state()).toBe('current');

		// The week changes: the copies in Hevy no longer hold the plan.
		acc.setWeek({ ...schedule(twoMatches.slice(0, 1), [1, 2, 3]), ready: true });
		expect(await state()).toBe('changed');
		await acc.sendAll();
		expect(await state()).toBe('current');

		// A copy deleted in Hevy: sending is a first send again, not "up to date".
		acc.remove(acc.copies()[0].id);
		expect(await state()).toBe('never');
	});

	it('replaces last week with this week: copies follow their routine, the one no longer used is marked old', async () => {
		const acc = account();
		await acc.sendAll();
		// Next week: no matches, and only two lifting days.
		acc.setWeek({ ...schedule([], [1, 2]), ready: true });
		acc.writes.length = 0;

		const result = await acc.sendAll();
		expect(result.created).toEqual([]);
		expect(result.updated).toHaveLength(2);
		expect(result.retired).toBe(1);
		expect(acc.copies().map((c) => c.title).filter((t) => t.startsWith('Old · '))).toHaveLength(1);
		expect(acc.copies()).toHaveLength(3);
		// A third send leaves the retired copy alone.
		acc.writes.length = 0;
		expect((await acc.sendAll()).retired).toBe(0);
		expect(acc.writes).toHaveLength(2);
	});

	it('never writes to a routine outside the Matchweek folder, across weeks and resends', async () => {
		const acc = account();
		const before = acc.originals();
		const weeks: Schedule[] = [
			{ ...schedule(twoMatches, [1, 2, 3]), ready: true },
			{ ...schedule(twoMatches, [0, 2, 4, 5]), ready: true },
			{ ...schedule([], [1, 2, 3]), ready: true },
			{ ...schedule(twoMatches.slice(0, 1), [2, 3, 5]), ready: true }
		];
		for (const week of weeks) {
			acc.setWeek(week);
			await acc.sendAll();
			await acc.sendAll();
		}
		const ownIds = new Set(['a', 'b', 'c']);
		for (const w of acc.writes) {
			if (w.method === 'POST') expect(w.folder).toBe(7);
			else expect(ownIds.has(w.id as string)).toBe(false);
		}
		expect(acc.originals()).toBe(before);
	});

	it("leaves the user's own routine alone in the Matchweek folder, even when it is named exactly like a copy", async () => {
		const acc = account();
		await acc.sendAll();
		for (const [id, title] of [['mine', 'My own leg day'], ['mine2', 'Wed · MD+1 / MD-1 · Lower (lighter)'], ['mine3', 'Old · Legs'], ['mine4', 'Fri · Legs']]) {
			acc.add({ ...lower(id, title), folder_id: 7 } as Routine);
		}
		const mine = () => JSON.stringify(acc.all().filter((r) => r.id.startsWith('mine')));
		const before = mine();
		acc.writes.length = 0;
		await acc.sendAll();
		acc.setWeek({ ...schedule([], [1]), ready: true });
		await acc.sendAll();
		expect(acc.writes.some((w) => w.id?.startsWith('mine'))).toBe(false);
		expect(mine()).toBe(before);
	});

	it("does not adopt the user's own folder called Matchweek: it starts its own and writes only there", async () => {
		const acc = account();
		acc.folders.push({ id: 5, title: 'Matchweek' });
		acc.add({ ...lower('theirs', 'Wed · Legs'), folder_id: 5 } as Routine);
		const theirs = () => JSON.stringify(acc.all().find((r) => r.id === 'theirs'));
		const before = theirs();
		await acc.sendAll();
		await acc.sendAll();
		expect(acc.writes.filter((w) => w.method === 'POST').every((w) => w.folder === 7)).toBe(true);
		expect(acc.writes.some((w) => w.id === 'theirs')).toBe(false);
		expect(theirs()).toBe(before);
	});

	it('starts a new folder when its own was renamed or removed in Hevy, and leaves the old copies alone', async () => {
		const acc = account();
		await acc.sendAll();
		const old = JSON.stringify(acc.copies());
		acc.folders.find((f) => f.id === 7)!.title = 'Archive';
		acc.writes.length = 0;
		const result = await acc.sendAll();
		expect(result.created).toHaveLength(3);
		expect(acc.writes.every((w) => w.method === 'POST' && w.folder === 8)).toBe(true);
		expect(JSON.stringify(acc.copies())).toBe(old);
	});

	it('does not write to a copy the user moved out of the folder', async () => {
		const acc = account();
		await acc.sendAll();
		const view = await acc.sender.preview(acc.user);
		const moved = acc.copies()[0].id;
		acc.move(moved, acc.OWN);
		acc.writes.length = 0;
		const snapshot = JSON.stringify(acc.all().find((r) => r.id === moved));
		// It is the user's routine now: whether the send goes through or stops, it is not written to.
		await acc.sender.send(acc.user, view.sends.map((s) => ({ routineId: s.routineId, digest: s.digest }))).catch((e) => expect(e).toBeInstanceOf(PreviewStale));
		expect(acc.writes.some((w) => w.id === moved)).toBe(false);
		expect(JSON.stringify(acc.all().find((r) => r.id === moved))).toBe(snapshot);
	});

	it('refuses a confirmation that does not match the week as it is now', async () => {
		const acc = account();
		const view = await acc.sender.preview(acc.user);
		await expect(acc.sender.send(acc.user, [{ routineId: view.sends[0].routineId, digest: view.sends[0].digest }])).rejects.toBeInstanceOf(PreviewStale);
		await expect(acc.sender.send(acc.user, view.sends.map((s) => ({ routineId: s.routineId, digest: 'x' })))).rejects.toBeInstanceOf(PreviewStale);
		expect(acc.writes).toEqual([]);
	});

	describe("a free Hevy account: four routines in all", () => {
		it('writes the changed session into the one free place and leaves the rest to the originals, without an error', async () => {
			const acc = account(undefined, 4);
			const before = acc.originals();
			const first = await acc.sendAll();
			expect(first.created).toEqual(['Wed · MD+1 / MD-1 · Lower (lighter)']);
			expect(first.kept).toBe(2);
			// The summary names what was sent and what is left to the athlete's own routines.
			// Two sessions changed and one place is free: the second keeps its changes on the page, and the summary says so.
			expect(first.own).toEqual(['Thursday: Per · Upper B (with the changes shown in the plan)', 'Tuesday: Sal · Upper A']);
			expect(acc.originals()).toBe(before);

			// From then on the limit is known ahead: the plan says what will be written and what will not.
			const view = await acc.sender.preview(acc.user);
			expect(view.limited).toBe(true);
			expect(view.sends.map((s) => s.action)).toEqual(['keep', 'update', 'keep']);
			acc.writes.length = 0;
			const again = await acc.sendAll();
			expect(again).toMatchObject({ created: [], kept: 2 });
			expect(again.updated).toHaveLength(1);
			expect(acc.writes.map((w) => w.method)).toEqual(['PUT']);
			expect(acc.all()).toHaveLength(4);
		});

		it('says before the first send that the week may not fit', async () => {
			const acc = account(undefined, 4);
			expect((await acc.sender.preview(acc.user)).mayNotFit).toBe(true);
			expect((await account().sender.preview(1)).limited).toBe(false);
		});

		it('with no free place at all writes nothing, makes no folder and fails nothing', async () => {
			const acc = account(undefined, 4);
			acc.add({ ...lower('d', 'Fourth routine'), folder_id: acc.OWN } as Routine);
			acc.setWeek({ ...schedule(twoMatches, [1, 2, 3]), routineIds: ['a', 'b', 'c'], ready: true });
			const first = await acc.sendAll();
			expect(first).toMatchObject({ created: [], updated: [], kept: 3 });
			const view = await acc.sender.preview(acc.user);
			expect(view.sends.every((s) => s.action === 'keep')).toBe(true);
			expect(await acc.sendAll()).toMatchObject({ created: [], kept: 3 });
			expect(acc.folders.map((f) => f.title)).toEqual(['My programme', 'Matchweek']);
			expect(acc.writes).toEqual([]);
		});

		it('asks nothing and reads no plan: with more than four routines the whole week is written', async () => {
			const acc = account();
			for (const id of ['x', 'y']) acc.add({ ...lower(id, `Extra ${id}`), folder_id: acc.OWN } as Routine);
			acc.setWeek({ ...schedule(twoMatches, [1, 2, 3]), routineIds: ['a', 'b', 'c'], ready: true });
			const view = await acc.sender.preview(acc.user);
			expect(view).toMatchObject({ limited: false, mayNotFit: false });
			expect(await acc.sendAll()).toMatchObject({ kept: 0, own: [] });
			expect(acc.copies()).toHaveLength(3);
		});

		it('once the limit is known, an unchanged session never takes a new place, even a free one', async () => {
			const acc = account(undefined, 4);
			await acc.sendAll();
			acc.setLimit(6);
			const view = await acc.sender.preview(acc.user);
			expect(view.sends.map((s) => s.action)).toEqual(['keep', 'update', 'keep']);
			await acc.sendAll();
			expect(acc.copies().map((c) => c.title)).toEqual(['Wed · MD+1 / MD-1 · Lower (lighter)']);
		});

		it('when the limit hits a changed session, it takes the copy of an unchanged one in the same send', async () => {
			const acc = account({ ...schedule(twoMatches, [1]), routineIds: ['a'], ready: true });
			await acc.sendAll();
			expect(acc.copies().map((c) => c.title)).toEqual(['Tue · MD · Upper A']);
			acc.setLimit(4);
			acc.setWeek({ ...schedule(twoMatches, [1, 2, 3]), routineIds: ['a', 'b', 'c'], ready: true });
			const before = acc.originals();
			const result = await acc.sendAll();
			expect(result).toMatchObject({ created: [], updated: ['Wed · MD+1 / MD-1 · Lower (lighter)'], kept: 2 });
			expect(result.own).toEqual(['Tuesday: Sal · Upper A', 'Thursday: Per · Upper B (with the changes shown in the plan)']);
			expect(acc.copies().map((c) => c.title)).toEqual(['Wed · MD+1 / MD-1 · Lower (lighter)']);
			expect(acc.originals()).toBe(before);
			expect((await acc.sender.preview(acc.user)).sends.map((s) => s.action)).toEqual(['keep', 'update', 'keep']);
		});

		it('forgets the limit once the account holds more than four routines', async () => {
			const acc = account(undefined, 4);
			await acc.sendAll();
			for (const id of ['x', 'y']) acc.add({ ...lower(id, `Extra ${id}`), folder_id: acc.OWN } as Routine);
			acc.setWeek({ ...schedule(twoMatches, [1, 2, 3]), routineIds: ['a', 'b', 'c'], ready: true });
			expect((await acc.sender.preview(acc.user)).limited).toBe(false);
		});
	});

	it('reuses a copy marked Old when a later week needs it again', async () => {
		const acc = account();
		await acc.sendAll();
		acc.setWeek({ ...schedule([], [1, 2]), ready: true });
		await acc.sendAll();
		expect(acc.copies().filter((c) => c.title.startsWith('Old · '))).toHaveLength(1);
		acc.setWeek({ ...schedule(twoMatches, [1, 2, 3]), ready: true });
		acc.writes.length = 0;
		const back = await acc.sendAll();
		expect(back.created).toEqual([]);
		expect(back.updated).toHaveLength(3);
		expect(acc.copies()).toHaveLength(3);
		expect(acc.copies().some((c) => c.title.startsWith('Old · '))).toBe(false);
	});
});
