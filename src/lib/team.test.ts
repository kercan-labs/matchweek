import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { SportEvent } from './engine/types';
import { EMPTY_SCHEDULE, ScheduleSchema, type Schedule } from './schedule';
import { openDb } from './server/db';
import { Store } from './server/store';
import { fixtureLine, fixturesOf, mergeFixtures, readFixtures, storeFixtures, TEAM_TOKEN, teamName } from './team';

const match: SportEvent = { id: 'm1', sport: 'football', kind: 'match', weekday: 5, startMinute: 15 * 60, durationMinutes: 90, key: true, keyUntil: 99 };
const practice: SportEvent = { id: 'p1', sport: 'football', kind: 'practice', weekday: 1, startMinute: 20 * 60, easy: true };
const ownRun: SportEvent = { id: 'r1', sport: 'running', kind: 'match', weekday: 6, startMinute: 9 * 60, distance: '10k', date: '2027-01-10' };
const week: Schedule = { ...EMPTY_SCHEDULE, events: [match, practice, ownRun], slots: [{ id: 's1', weekday: 2, startMinute: 420 }], routineIds: ['secret-routine'], overrides: { 'secret-routine': 'hard' }, ready: true };

describe('what a team link carries', () => {
	it('carries only the chosen sessions, and of them only when and what', () => {
		const f = fixturesOf(week.events, ['m1', 'p1'], '  Sunday\u0000 League\n\u202E FC https://evil.example/x?<b> ');
		expect(f.name).toBe('Sunday League FC https evil.example x b');
		expect(f.events).toEqual([
			{ sport: 'football', kind: 'match', weekday: 5, startMinute: 900, durationMinutes: 90 },
			{ sport: 'football', kind: 'practice', weekday: 1, startMinute: 1200, easy: true }
		]);
		const stored = storeFixtures(f);
		for (const leak of ['secret-routine', 'slots', 'routineIds', 'overrides', 'timeZone', 'keyUntil', '"key"', 'm1', 'p1', 'r1', 'running']) expect(stored).not.toContain(leak);
		expect(readFixtures(stored)).toEqual(f);
	});

	it('ignores ids that are not in the saved week, and cuts a long name', () => {
		expect(fixturesOf(week.events, ['nope', "m1' OR 1=1"], 'x').events).toEqual([]);
		expect(teamName('a'.repeat(200))).toHaveLength(40);
		expect(teamName(42)).toBe('');
	});

	it('carries nothing a teammate cannot see on the link page', () => {
		const crafted: SportEvent[] = [
			{ id: 'a', sport: 'football', kind: 'match', weekday: 1, startMinute: 60, name: 'Call 555 now', levels: { legs: 3, upper: 3, trunk: 3, jump: 3 }, distance: 'ultra', doubles: true, easy: true },
			{ id: 'b', sport: 'other', kind: 'practice', weekday: 2, startMinute: 60, durationMinutes: 600, name: 'Row\u202Eing <script> @home', levels: { legs: 1, upper: 3, trunk: 2, jump: 0 } }
		];
		const f = fixturesOf(crafted, ['a', 'b'], '');
		expect(f.events[0]).toEqual({ sport: 'football', kind: 'match', weekday: 1, startMinute: 60 });
		expect(f.events[1].name).toBe('Row ing script home');
		const line = fixtureLine(f.events[1]);
		expect(line).toContain('600 min');
		expect(line).toContain('legs 1, upper body 3, trunk 2, jumping 0');
		expect(JSON.stringify(f)).not.toMatch(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>@/]/);
	});

	it('refuses stored text that is not a list of fixtures', () => {
		expect(() => readFixtures('{"name":"x","events":[]}')).toThrow();
		expect(() => readFixtures('{"name":"x","events":[{"id":"a","sport":"chess","kind":"match","weekday":1,"startMinute":1}]}')).toThrow();
		expect(() => readFixtures('not json')).toThrow();
	});

	it('writes a line a teammate can read', () => {
		expect(fixtureLine(match)).toBe('Saturdays 15:00 · Football match, 90 min');
		expect(fixtureLine(practice)).toBe('Tuesdays 20:00 · Football practice, easy');
		expect(fixtureLine(ownRun)).toBe('2027-01-10 (Sunday) 09:00 · 10K race');
	});
});

describe('adding a team link to a week', () => {
	const shared = fixturesOf(week.events, ['m1', 'p1'], 'FC');
	const mine: Schedule = { ...EMPTY_SCHEDULE, events: [{ id: 'x1', sport: 'tennis', kind: 'match', weekday: 3, startMinute: 600 }], slots: [{ id: 's9', weekday: 0, startMinute: 400 }], routineIds: ['mine'], ready: true };

	it('adds the fixtures and leaves everything else of the week alone', () => {
		const merged = mergeFixtures(mine, shared, 'abc');
		if (!merged.ok) throw new Error('should fit');
		expect(merged.added).toBe(2);
		expect(merged.schedule.events.map((e) => e.id)).toEqual(['x1', 'team-abc-0', 'team-abc-1']);
		expect(merged.schedule.slots).toEqual(mine.slots);
		expect(merged.schedule.routineIds).toEqual(['mine']);
		expect(merged.schedule.ready).toBe(true);
		// What is saved must be a week the app reads.
		expect(ScheduleSchema.safeParse(merged.schedule).success).toBe(true);
	});

	it('replaces what came from the same link before, and keeps another team\'s', () => {
		const once = mergeFixtures(mine, shared, 'abc');
		if (!once.ok) throw new Error();
		const other = mergeFixtures(once.schedule, fixturesOf([{ ...match, id: 'v', sport: 'volleyball', weekday: 3 }], ['v'], ''), 'zzz');
		if (!other.ok) throw new Error();
		const updated = mergeFixtures(other.schedule, fixturesOf([{ ...match, weekday: 6 }], ['m1'], 'FC'), 'abc');
		if (!updated.ok) throw new Error();
		expect(updated.schedule.events.map((e) => `${e.id}:${e.sport}:${e.weekday}`)).toEqual(['x1:tennis:3', 'team-zzz-0:volleyball:3', 'team-abc-0:football:6']);
	});

	it('does not add a session the athlete already entered', () => {
		const merged = mergeFixtures({ ...mine, events: [...mine.events, { ...match, id: 'hand' }] }, shared, 'abc');
		if (!merged.ok) throw new Error();
		expect(merged.added).toBe(1);
		expect(merged.schedule.events.filter((e) => e.kind === 'match' && e.sport === 'football')).toHaveLength(1);
	});

	it('refuses rather than overfill the week', () => {
		const full: Schedule = { ...mine, events: Array.from({ length: 13 }, (_, i) => ({ id: `e${i}`, sport: 'cycling' as const, kind: 'practice' as const, weekday: 0 as const, startMinute: i * 60 })) };
		expect(mergeFixtures(full, shared, 'abc')).toEqual({ ok: false, room: 1 });
	});
});

describe('the link in the database', () => {
	const make = () => {
		const db = openDb(':memory:');
		const store = new Store(db, randomBytes(32), randomBytes(32));
		const user = (n: string) => store.upsertUser(n, n, { access: 'a', refresh: 'r' }, 0);
		return { db, store, user };
	};

	it('is long, and stored only hashed and sealed', () => {
		const { db, store, user } = make();
		const token = store.setTeamLink(user('alice').id, 'body');
		expect(token).toMatch(TEAM_TOKEN);
		const dump = JSON.stringify(db.prepare('SELECT token_hash, hex(token) AS t, body FROM team_links').all());
		expect(dump).not.toContain(token);
		expect(dump).not.toContain(Buffer.from(token).toString('hex').toUpperCase());
		expect(store.teamFixtures(token)?.body).toBe('body');
		expect(store.teamFixtures(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A'))).toBeUndefined();
	});

	it('keeps its address on update, and each user has their own', () => {
		const { db, store, user } = make();
		const a = user('a').id;
		const b = user('b').id;
		const first = store.setTeamLink(a, 'one');
		expect(store.setTeamLink(a, 'two')).toBe(first);
		expect(store.teamFixtures(first)?.body).toBe('two');
		const second = store.setTeamLink(b, 'bee');
		expect(second).not.toBe(first);
		expect(store.getTeamLink(a)?.token).toBe(first);
		expect(store.getTeamLink(b)?.body).toBe('bee');
		expect(store.teamFixtures(first)?.tag).not.toBe(store.teamFixtures(second)?.tag);
		// The tag lands in teammates' saved weeks: it must not point back at the link's row.
		const hashes = JSON.stringify(db.prepare('SELECT token_hash FROM team_links').all());
		expect(hashes).not.toContain(store.teamFixtures(first)!.tag);
	});

	it('stops working when switched off, and a new link has a new address', () => {
		const { store, user } = make();
		const a = user('a').id;
		const first = store.setTeamLink(a, 'one');
		store.revokeTeamLink(a);
		expect(store.teamFixtures(first)).toBeUndefined();
		expect(store.getTeamLink(a)).toBeUndefined();
		const again = store.setTeamLink(a, 'one');
		expect(again).not.toBe(first);
		expect(store.teamFixtures(first)).toBeUndefined();
	});

	it('goes with its owner\'s account, and switching off touches nobody else\'s', () => {
		const { store, user } = make();
		const a = user('a').id;
		const b = user('b').id;
		const ta = store.setTeamLink(a, 'one');
		const tb = store.setTeamLink(b, 'two');
		store.revokeTeamLink(a);
		expect(store.teamFixtures(tb)?.body).toBe('two');
		store.touch(b, 0);
		store.purge(40 * 24 * 60 * 60 * 1000);
		expect(store.teamFixtures(tb)).toBeUndefined();
		expect(store.getUser(b)).toBeUndefined();
		expect(store.teamFixtures(ta)).toBeUndefined();
	});
});
