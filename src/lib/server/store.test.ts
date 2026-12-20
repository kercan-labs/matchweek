import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { open, pkceChallenge, seal } from './crypto';
import { openDb } from './db';
import { RateLimiter } from './ratelimit';
import { CACHE_TTL_MS, INACTIVE_PURGE_MS, SESSION_TTL_MS, Store } from './store';

const make = () => {
	const db = openDb(':memory:');
	return { db, store: new Store(db, randomBytes(32), randomBytes(32)) };
};
const tokens = (n: string) => ({ access: `access-${n}`, refresh: `refresh-${n}` });

describe('crypto', () => {
	const key = randomBytes(32);

	it('round-trips and uses a fresh nonce each time', () => {
		const a = seal(key, 'secret', 'ctx');
		const b = seal(key, 'secret', 'ctx');
		expect(a.equals(b)).toBe(false);
		expect(open(key, a, 'ctx')).toBe('secret');
	});

	it('rejects a different context, a different key and tampering', () => {
		const sealed = seal(key, 'secret', 'tokens:alice');
		expect(() => open(key, sealed, 'tokens:bob')).toThrow();
		expect(() => open(randomBytes(32), sealed, 'tokens:alice')).toThrow();
		const tampered = Buffer.from(sealed);
		tampered[tampered.length - 1] ^= 1;
		expect(() => open(key, tampered, 'tokens:alice')).toThrow();
	});

	it('computes the RFC 7636 example challenge', () => {
		expect(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
			'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
		);
	});
});

describe('store', () => {
	it('never gives a deleted account\'s id to the next account', () => {
		const { store } = make();
		const seen = new Set<number>();
		for (let i = 0; i < 50; i++) {
			const user = store.upsertUser(`h${i}`, 'u', tokens('x'), 0);
			expect(seen.has(user.id)).toBe(false);
			seen.add(user.id);
			store.setCache(user.id, 'routines', 'private', 0);
			store.deleteUser(user.id);
			// A request still running for the deleted account finds nothing and can write nothing.
			expect(store.getUser(user.id)).toBeUndefined();
			expect(store.getTokens(user.id)).toBeUndefined();
			expect(() => store.setCache(user.id, 'routines', 'late write', 0)).toThrow();
		}
	});

	it('never stores tokens or session ids in the clear', () => {
		const { db, store } = make();
		const user = store.upsertUser('h1', 'alice', tokens('a'), 1);
		const session = store.createSession(user.id);
		store.setCache(user.id, 'workouts', '{"title":"Leg day"}');
		const dump = JSON.stringify([
			db.prepare('SELECT * FROM users').all(),
			db.prepare('SELECT * FROM sessions').all(),
			db.prepare('SELECT * FROM cache').all()
		].map((rows) => rows.map((r) => Object.values(r).map((v) => (v instanceof Uint8Array ? Buffer.from(v).toString('latin1') : v)))));
		expect(dump).not.toContain('access-a');
		expect(dump).not.toContain('refresh-a');
		expect(dump).not.toContain(session);
		expect(dump).not.toContain('Leg day');
		expect(store.getTokens(user.id)).toEqual(tokens('a'));
	});

	it('keeps users apart', () => {
		const { store } = make();
		const alice = store.upsertUser('h1', 'alice', tokens('a'), 1);
		const bob = store.upsertUser('h2', 'bob', tokens('b'), 1);
		store.setSchedule(alice.id, '{"who":"alice"}');
		store.setCache(alice.id, 'workouts', 'alice-data');

		expect(store.getSchedule(bob.id)).toBeUndefined();
		expect(store.getCache(bob.id, 'workouts')).toBeUndefined();
		expect(store.getTokens(bob.id)).toEqual(tokens('b'));

		const aliceSession = store.createSession(alice.id);
		expect(store.userForSession(aliceSession)?.id).toBe(alice.id);
		expect(store.userForSession('not-a-session')).toBeUndefined();
	});

	it('cannot decrypt one user\'s cache row when it is moved to another user', () => {
		const { db, store } = make();
		const alice = store.upsertUser('h1', 'alice', tokens('a'), 1);
		const bob = store.upsertUser('h2', 'bob', tokens('b'), 1);
		store.setCache(alice.id, 'workouts', 'alice-data');
		db.prepare('UPDATE cache SET user_id = ? WHERE user_id = ?').run(bob.id, alice.id);
		expect(() => store.getCache(bob.id, 'workouts')).toThrow();
	});

	it('deleting a user removes tokens, sessions, schedule and cache', () => {
		const { db, store } = make();
		const alice = store.upsertUser('h1', 'alice', tokens('a'), 1);
		const bob = store.upsertUser('h2', 'bob', tokens('b'), 1);
		const session = store.createSession(alice.id);
		store.setSchedule(alice.id, '{}');
		store.setCache(alice.id, 'workouts', 'x');
		store.setSchedule(bob.id, '{"keep":true}');

		store.deleteUser(alice.id);

		expect(store.getUser(alice.id)).toBeUndefined();
		expect(store.getTokens(alice.id)).toBeUndefined();
		expect(store.userForSession(session)).toBeUndefined();
		for (const table of ['sessions', 'schedules', 'cache']) {
			const left = db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(alice.id) as { n: number };
			expect(left.n).toBe(0);
		}
		expect(store.getSchedule(bob.id)).toBe('{"keep":true}');
	});

	it('reconnecting the same Hevy account updates rather than duplicates', () => {
		const { store } = make();
		const first = store.upsertUser('h1', 'alice', tokens('a'), 1);
		const again = store.upsertUser('h1', 'alice2', tokens('c'), 2);
		expect(again.id).toBe(first.id);
		expect(again.username).toBe('alice2');
		expect(store.getTokens(first.id)).toEqual(tokens('c'));
		expect(store.countUsers()).toBe(1);
	});

	it('expires sessions and cache, and purges inactive users', () => {
		const { store } = make();
		const t0 = 1_000_000;
		const user = store.upsertUser('h1', 'alice', tokens('a'), 1, t0);
		const session = store.createSession(user.id, t0);
		store.setCache(user.id, 'workouts', 'x', t0);

		expect(store.getCache(user.id, 'workouts', t0 + CACHE_TTL_MS - 1)).toBe('x');
		expect(store.getCache(user.id, 'workouts', t0 + CACHE_TTL_MS)).toBeUndefined();
		expect(store.userForSession(session, t0 + SESSION_TTL_MS - 1)?.id).toBe(user.id);
		expect(store.userForSession(session, t0 + SESSION_TTL_MS)).toBeUndefined();

		expect(store.purge(t0 + INACTIVE_PURGE_MS - 1).users).toBe(0);
		expect(store.purge(t0 + INACTIVE_PURGE_MS).users).toBe(1);
		expect(store.countUsers()).toBe(0);
	});
});

describe('rate limiter', () => {
	it('allows up to the limit per key per window', () => {
		const rl = new RateLimiter(2, 1000);
		expect([rl.take('a', 0), rl.take('a', 1), rl.take('a', 2)]).toEqual([true, true, false]);
		expect(rl.take('b', 2)).toBe(true);
		expect(rl.take('a', 1000)).toBe(true);
	});
});
