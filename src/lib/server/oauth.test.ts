import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openDb } from './db';
import { MAX_PENDING_OAUTH, OAUTH_TTL_MS, Store } from './store';

const begin = (store: Store, verifier: string, team: string | null, now: number) => store.beginOauth(verifier, team, now)!;

const make = () => {
	const db = openDb(':memory:');
	const store = new Store(db, randomBytes(32), randomBytes(32));
	const user = (n: string) => store.upsertUser(n, n, { access: 'a', refresh: 'r' }, 0);
	return { db, store, user };
};

describe('a Hevy connection in progress', () => {
	it('gives the verifier back for its state once, and never again', () => {
		const { store } = make();
		const { state } = begin(store, 'verifier-1', null, 1000);
		expect(store.takeOauth('some-other-state', 2000)).toBeUndefined();
		expect(store.takeOauth(state, 2000)).toEqual({ verifier: 'verifier-1' });
		expect(store.takeOauth(state, 2001)).toBeUndefined();
	});

	it('stops working after ten minutes', () => {
		const { store } = make();
		const { state } = begin(store, 'v', null, 1000);
		expect(store.takeOauth(state, 1000 + OAUTH_TTL_MS)).toBeUndefined();
		const again = begin(store, 'v', null, 1000);
		expect(store.takeOauth(again.state, 1000 + OAUTH_TTL_MS - 1)).toBeDefined();
	});

	it('keeps the state, the browser secret and the verifier out of the database in the clear', () => {
		const { db, store } = make();
		const { state, poll } = begin(store, 'the-pkce-verifier', null, 1000);
		const dump = JSON.stringify(db.prepare('SELECT state_hash, hex(verifier) AS v, poll_hash FROM oauth_pending').all());
		for (const secret of [state, poll, 'the-pkce-verifier', Buffer.from('the-pkce-verifier').toString('hex').toUpperCase()]) expect(dump).not.toContain(secret);
	});

	it('knows the browser that started from any other', () => {
		const { store } = make();
		const a = begin(store, 'v', null, 1000);
		const b = begin(store, 'v', null, 1000);
		expect(store.oauthStartedHere(a.state, a.poll)).toBe(true);
		expect(store.oauthStartedHere(a.state, b.poll)).toBe(false);
		expect(store.oauthStartedHere(a.state, '')).toBe(false);
	});

	it('lets the other browser continue with its claim, once', () => {
		const { db, store, user } = make();
		const u = user('alice');
		const { state } = begin(store, 'v', 'team-token', 1000);
		store.takeOauth(state, 2000);
		const claim = store.finishOauthElsewhere(state, u.id, '203.0.113.7')!;
		expect(store.peekClaim(claim, 3000)).toMatchObject({ userId: u.id });
		expect(store.peekClaim(claim, 3000)?.tag).toBe(store.peekClaim(claim, 3000)?.tag);
		expect(store.peekClaim(claim, 3000)?.tag).not.toContain(claim.slice(0, 8));
		expect(store.peekClaim('guess', 3000)).toBeUndefined();
		// The team link it started from is kept sealed, not in the clear.
		expect(JSON.stringify(db.prepare('SELECT hex(team) AS t FROM oauth_pending').all())).not.toContain(Buffer.from('team-token').toString('hex').toUpperCase());
		expect(store.useClaim(claim, true, 3000)).toEqual({ userId: u.id, team: 'team-token' });
		expect(store.useClaim(claim, true, 3001)).toBeUndefined();
		expect(store.peekClaim(claim, 3001)).toBeUndefined();
	});

	it('does not accept a claim after ten minutes', () => {
		const { store, user } = make();
		const { state } = begin(store, 'v', null, 1000);
		store.takeOauth(state, 2000);
		const claim = store.finishOauthElsewhere(state, user('a').id, '203.0.113.7')!;
		expect(store.useClaim(claim, true, 1000 + OAUTH_TTL_MS)).toBeUndefined();
	});

	const finished = (address = '203.0.113.7') => {
		const { db, store, user } = make();
		const u = user('alice');
		const { state, poll } = begin(store, 'v', null, 1000);
		store.takeOauth(state, 2000);
		const claim = store.finishOauthElsewhere(state, u.id, address)!;
		return { db, store, u, state, poll, claim };
	};

	it('does not sign the starting browser in until a button was pressed where the return arrived', () => {
		const { store, u, state, poll, claim } = finished();
		// Somebody started a connection and had another person approve it: that person has pressed nothing.
		for (let i = 0; i < 5; i++) expect(store.pollOauth(state, poll, '203.0.113.7', 3000 + i)).toEqual({ state: 'pending' });
		// "Continue where I started": confirms without signing that browser in, and the claim still works there.
		expect(store.useClaim(claim, false, 4000)).toMatchObject({ userId: u.id });
		expect(store.pollOauth(state, poll, '203.0.113.7', 4001)).toEqual({ state: 'done', userId: u.id });
		expect(store.pollOauth(state, poll, '203.0.113.7', 4002)).toEqual({ state: 'none' });
		expect(store.useClaim(claim, true, 4003)).toMatchObject({ userId: u.id });
	});

	it('answers only the starting browser, and says nothing before Hevy has answered', () => {
		const { store, user } = make();
		const { state, poll } = begin(store, 'v', null, 1000);
		expect(store.pollOauth(state, poll, '203.0.113.7', 1500)).toEqual({ state: 'pending' });
		store.takeOauth(state, 2000);
		expect(store.pollOauth(state, poll, '203.0.113.7', 2100)).toEqual({ state: 'pending' });
		const claim = store.finishOauthElsewhere(state, user('a').id, '203.0.113.7')!;
		store.useClaim(claim, false, 2500);
		expect(store.pollOauth(state, 'guess', '203.0.113.7', 3000)).toEqual({ state: 'none' });
		expect(store.pollOauth('guess', poll, '203.0.113.7', 3000)).toEqual({ state: 'none' });
	});

	it('ends the asking at the first wrong address: no second try from another one', () => {
		const { store, state, poll, claim } = finished();
		store.useClaim(claim, false, 2500);
		expect(store.pollOauth(state, poll, '198.51.100.9', 3000)).toEqual({ state: 'elsewhere' });
		// Even from the right address afterwards, and even though it was confirmed.
		expect(store.pollOauth(state, poll, '203.0.113.7', 3001)).toEqual({ state: 'none' });
		// The browser the return arrived in is not affected.
		expect(store.useClaim(claim, true, 3002)).toBeDefined();
	});

	it('never treats an address it could not determine as a match', () => {
		for (const [arrived, asking] of [['unknown', 'unknown'], ['203.0.113.7', 'unknown'], ['unknown', '203.0.113.7'], ['', '']]) {
			const { store, state, poll, claim } = finished(arrived);
			store.useClaim(claim, false, 2500);
			expect(store.pollOauth(state, poll, asking, 3000)).toEqual({ state: 'elsewhere' });
			expect(store.pollOauth(state, poll, asking, 3001)).toEqual({ state: 'none' });
		}
	});

	it('does not sign the starting browser in after ten minutes', () => {
		const { store, state, poll, claim } = finished();
		store.useClaim(claim, false, 2500);
		expect(store.pollOauth(state, poll, '203.0.113.7', 1000 + OAUTH_TTL_MS)).toEqual({ state: 'none' });
	});

	it('lets both browsers sign in, each once, in either order, and then keeps nothing', () => {
		for (const order of ['here-first', 'there-first']) {
			const { db, store, u, state, poll, claim } = finished();
			if (order === 'here-first') {
				expect(store.useClaim(claim, true, 3000)).toMatchObject({ userId: u.id });
				expect(store.pollOauth(state, poll, '203.0.113.7', 3001)).toMatchObject({ userId: u.id });
			} else {
				store.useClaim(claim, false, 3000);
				expect(store.pollOauth(state, poll, '203.0.113.7', 3001)).toMatchObject({ userId: u.id });
				expect(store.useClaim(claim, true, 3002)).toMatchObject({ userId: u.id });
			}
			expect((db.prepare('SELECT COUNT(*) AS n FROM oauth_pending').get() as { n: number }).n).toBe(0);
		}
	});

	it('refuses new connections when too many are in progress, and accepts again when they expire', () => {
		const { db, store } = make();
		db.exec('BEGIN');
		const insert = db.prepare("INSERT INTO oauth_pending (state_hash, verifier, poll_hash, expires_at) VALUES (?, x'00', 'p', ?)");
		for (let i = 0; i < MAX_PENDING_OAUTH; i++) insert.run(`h${i}`, 5000);
		db.exec('COMMIT');
		expect(store.beginOauth('v', null, 1000)).toBeUndefined();
		expect(store.beginOauth('v', null, 5000)).toBeDefined();
	});

	it('cannot be finished for a state that was never taken, and goes with the account', () => {
		const { db, store, user } = make();
		const u = user('alice');
		const fresh = begin(store, 'v', null, 1000);
		// Not taken (no return from Hevy seen): nothing to finish, nothing to claim.
		expect(store.finishOauthElsewhere(fresh.state, u.id, '203.0.113.7')).toBeUndefined();
		expect(store.pollOauth(fresh.state, fresh.poll, '203.0.113.7', 2000)).toEqual({ state: 'pending' });
		const other = begin(store, 'v', null, 1000);
		store.takeOauth(other.state, 2000);
		const real = store.finishOauthElsewhere(other.state, u.id, '203.0.113.7')!;
		store.deleteUser(u.id);
		expect(store.peekClaim(real, 3000)).toBeUndefined();
		expect(store.pollOauth(other.state, other.poll, '203.0.113.7', 3000)).toEqual({ state: 'none' });
		store.purge(1000 + OAUTH_TTL_MS);
		expect((db.prepare('SELECT COUNT(*) AS n FROM oauth_pending').get() as { n: number }).n).toBe(0);
	});
});
