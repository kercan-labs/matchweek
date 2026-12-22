import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openDb } from '../db';
import { Store } from '../store';
import { GLOBAL_BUDGET, Hevy, USER_BUDGET, HevyRefused, HevyUnavailable, ReconnectRequired, TOKEN_URL, WriteOutsideFolder } from './client';

type Reply = { status?: number; body?: unknown };
type Call = { url: string; method: string; auth: string | null; body: string | null };

function setup(handler: (call: Call, n: number) => Reply) {
	const store = new Store(openDb(':memory:'), randomBytes(32), randomBytes(32));
	const calls: Call[] = [];
	let clock = 1_000_000;
	const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const call: Call = {
			url: String(input),
			method: init?.method ?? 'GET',
			auth: new Headers(init?.headers).get('authorization'),
			body: init?.body ? String(init.body) : null
		};
		calls.push(call);
		const reply = handler(call, calls.length);
		return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status ?? 200 });
	}) as typeof fetch;
	const hevy = new Hevy({
		config: { clientId: 'cid', clientSecret: 'shh', redirectUri: 'https://app.test/auth/callback', pkce: true },
		store,
		fetch: fakeFetch,
		now: () => clock,
		sleep: async () => {}
	});
	return { store, hevy, calls, advance: (ms: number) => (clock += ms), now: () => clock };
}

const tokenBody = (n: string) => ({ access_token: `a${n}`, refresh_token: `r${n}`, expires_in: 3600 });
const workout = (id: string, start: string) => ({ id, title: 'W', start_time: start, end_time: start, exercises: [] });

describe('OAuth', () => {
	it('builds an authorize URL with state and an S256 challenge, and no secret', () => {
		const { hevy } = setup(() => ({}));
		const url = new URL(hevy.authorizeUrl('st', 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'));
		expect(url.origin + url.pathname).toBe('https://hevy.com/oauth/authorize');
		expect(url.searchParams.get('state')).toBe('st');
		expect(url.searchParams.get('redirect_uri')).toBe('https://app.test/auth/callback');
		expect(url.searchParams.get('code_challenge')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
		expect(url.searchParams.get('code_challenge_method')).toBe('S256');
		expect(url.toString()).not.toContain('shh');
	});

	it('exchanges a code and returns the identity from the token response', async () => {
		const { hevy, calls, now } = setup(() => ({ body: { ...tokenBody('1'), user_id: 42, username: 'kay' } }));
		const grant = await hevy.exchangeCode('the-code', 'ver');
		expect(grant).toEqual({
			tokens: { access: 'a1', refresh: 'r1' },
			accessExpiresAt: now() + 3600_000,
			hevyUserId: '42',
			username: 'kay'
		});
		expect(calls[0].url).toBe(TOKEN_URL);
		const sent = new URLSearchParams(calls[0].body ?? '');
		expect(sent.get('grant_type')).toBe('authorization_code');
		expect(sent.get('code_verifier')).toBe('ver');
		expect(sent.get('client_secret')).toBe('shh');
	});

	it('treats a rejected code as a failed connection and a 5xx as an outage', async () => {
		await expect(setup(() => ({ status: 400, body: { error: 'invalid_grant' } })).hevy.exchangeCode('x', 'v')).rejects.toBeInstanceOf(ReconnectRequired);
		await expect(setup(() => ({ status: 503 })).hevy.exchangeCode('x', 'v')).rejects.toBeInstanceOf(HevyUnavailable);
	});

	it('says why a connection failed, in a short code with nothing secret in it', async () => {
		const why = async (reply: Reply) => (await setup(() => reply).hevy.exchangeCode('the-secret-code', 'the-verifier').catch((e: { reason?: string }) => e)) as { reason?: string };
		expect((await why({ status: 400, body: { error: 'invalid_grant' } })).reason).toBe('token-status:400:invalid_grant');
		expect((await why({ status: 401, body: { error: 'invalid_client', error_description: 'secret shh is wrong' } })).reason).toBe('token-status:401:invalid_client');
		// Text that is not an OAuth error code is not repeated.
		expect((await why({ status: 400, body: { error: 'Bearer abc.def <script>' } })).reason).toBe('token-status:400:other');
		expect((await why({ status: 503 })).reason).toBe('token-status:503');
		// A reply that lacks a field: the field's name, never a value.
		const shape = (await why({ status: 200, body: { access_token: 'a-real-token', expires_in: 3600 } })).reason;
		expect(shape).toBe('token-shape:refresh_token');
		for (const r of [shape, (await why({ status: 401, body: { error: 'invalid_client' } })).reason]) {
			expect(r).not.toMatch(/the-secret-code|the-verifier|shh|a-real-token/);
		}
		// The network itself failing: the kind of failure only.
		const store = new Store(openDb(':memory:'), randomBytes(32), randomBytes(32));
		const down = new Hevy({
			config: { clientId: 'cid', clientSecret: 'shh', redirectUri: 'https://app.test/auth/callback', pkce: true },
			store,
			fetch: (async () => {
				throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'EAI_AGAIN', hostname: 'secret.internal' } });
			}) as typeof fetch,
			now: () => 0,
			sleep: async () => {}
		});
		const failure = (await down.exchangeCode('x', 'v').catch((e: { reason?: string }) => e)) as { reason?: string };
		expect(failure).toBeInstanceOf(HevyUnavailable);
		expect(failure.reason).toBe('token-unreachable:EAI_AGAIN');
	});
});

describe('token refresh', () => {
	it('reuses a valid access token without calling Hevy', async () => {
		const { hevy, store, calls, now } = setup(() => ({}));
		const user = store.upsertUser('h', 'u', { access: 'a0', refresh: 'r0' }, now() + 3600_000);
		expect(await hevy.accessToken(user.id)).toBe('a0');
		expect(calls).toHaveLength(0);
	});

	it('refreshes once for concurrent callers and stores the rotated pair', async () => {
		const { hevy, store, calls, now } = setup(() => ({ body: tokenBody('1') }));
		const user = store.upsertUser('h', 'u', { access: 'a0', refresh: 'r0' }, now() - 1);
		const results = await Promise.all([hevy.accessToken(user.id), hevy.accessToken(user.id), hevy.accessToken(user.id)]);
		expect(results).toEqual(['a1', 'a1', 'a1']);
		expect(calls).toHaveLength(1);
		expect(new URLSearchParams(calls[0].body ?? '').get('refresh_token')).toBe('r0');
		expect(store.getTokens(user.id)).toEqual({ access: 'a1', refresh: 'r1' });
	});

	it('deletes the user when Hevy says the grant is gone', async () => {
		const { hevy, store, now } = setup(() => ({ status: 400, body: { error: 'invalid_grant' } }));
		const user = store.upsertUser('h', 'u', { access: 'a0', refresh: 'r0' }, now() - 1);
		store.setSchedule(user.id, '{}');
		await expect(hevy.accessToken(user.id)).rejects.toBeInstanceOf(ReconnectRequired);
		expect(store.getUser(user.id)).toBeUndefined();
		expect(store.getSchedule(user.id)).toBeUndefined();
	});

	it('keeps the user when the token endpoint refuses for any reason other than a dead grant', async () => {
		for (const reply of [{ status: 401, body: { error: 'invalid_client' } }, { status: 403 }, { status: 404, body: 'nope' }]) {
			const { hevy, store, now } = setup(() => reply);
			const user = store.upsertUser('h', 'u', { access: 'a0', refresh: 'r0' }, now() - 1);
			await expect(hevy.accessToken(user.id)).rejects.toBeInstanceOf(HevyUnavailable);
			expect(store.getTokens(user.id)).toEqual({ access: 'a0', refresh: 'r0' });
		}
	});

	it('leaves a fresh connection alone when an older refresh comes back late', async () => {
		const { hevy, store, now } = setup(() => ({ status: 400, body: { error: 'invalid_grant' } }));
		const user = store.upsertUser('h', 'u', { access: 'a0', refresh: 'r0' }, now() - 1);
		const late = hevy.accessToken(user.id);
		// The user reconnects before the old refresh is answered.
		store.upsertUser('h', 'u', { access: 'a9', refresh: 'r9' }, now() + 3600_000);
		await expect(late).rejects.toBeInstanceOf(ReconnectRequired);
		expect(store.getTokens(user.id)).toEqual({ access: 'a9', refresh: 'r9' });
	});

	it('keeps the user when the refresh fails because Hevy is down', async () => {
		const { hevy, store, now } = setup(() => ({ status: 502 }));
		const user = store.upsertUser('h', 'u', { access: 'a0', refresh: 'r0' }, now() - 1);
		await expect(hevy.accessToken(user.id)).rejects.toBeInstanceOf(HevyUnavailable);
		expect(store.getTokens(user.id)).toEqual({ access: 'a0', refresh: 'r0' });
	});
});

describe('API requests', () => {
	const connected = (handler: (call: Call, n: number) => Reply) => {
		const ctx = setup(handler);
		const user = ctx.store.upsertUser('h', 'u', { access: 'a0', refresh: 'r0' }, ctx.now() + 3600_000);
		return { ...ctx, user };
	};

	it('pages through workouts and stops once a page is entirely older than the cut-off', async () => {
		const since = Date.parse('2026-11-01T00:00:00Z');
		const { hevy, user, calls } = connected((call) => {
			const page = Number(new URL(call.url).searchParams.get('page'));
			const pages: Record<number, unknown[]> = {
				1: [workout('1', '2026-12-10T06:00:00Z'), workout('2', '2026-12-08T06:00:00Z')],
				2: [workout('3', '2026-11-02T06:00:00Z'), workout('4', '2026-10-20T06:00:00Z')],
				3: [workout('5', '2026-09-01T06:00:00Z')]
			};
			return { body: { page, page_count: 9, workouts: pages[page] ?? [] } };
		});
		const list = await hevy.workoutsSince(user.id, since);
		expect(list.map((w) => w.id)).toEqual(['1', '2', '3']);
		expect(calls).toHaveLength(3);
		expect(calls[0].auth).toBe('Bearer a0');
	});

	it('refreshes and retries once on a 401', async () => {
		const { hevy, user, calls } = connected((call, n) => {
			if (call.url === TOKEN_URL) return { body: tokenBody('1') };
			return n === 1 ? { status: 401 } : { body: { page: 1, page_count: 1, routines: [] } };
		});
		expect(await hevy.routines(user.id)).toEqual([]);
		expect(calls.map((c) => c.auth)).toEqual(['Bearer a0', null, 'Bearer a1']);
	});

	it('backs off on 429 for reads, then gives up as an outage', async () => {
		const ok = connected((_c, n) => (n < 3 ? { status: 429 } : { body: { page: 1, page_count: 1, routine_folders: [] } }));
		expect(await ok.hevy.folders(ok.user.id)).toEqual([]);
		const down = connected(() => ({ status: 429 }));
		await expect(down.hevy.folders(down.user.id)).rejects.toBeInstanceOf(HevyUnavailable);
		expect(down.calls).toHaveLength(3);
	});

	it('never retries a write', async () => {
		const { hevy, user, calls } = connected(() => ({ status: 503 }));
		await expect(hevy.createFolder(user.id, 'Matchweek')).rejects.toBeInstanceOf(HevyUnavailable);
		expect(calls).toHaveLength(1);
	});

	it('surfaces documented refusals such as the routine limit', async () => {
		const { hevy, user } = connected(() => ({ status: 403, body: { error: 'routine-limit-exceeded' } }));
		await expect(hevy.createRoutine(user.id, 7, {})).rejects.toMatchObject({ status: 403, code: 'routine-limit-exceeded' });
		await expect(hevy.createRoutine(user.id, 7, {})).rejects.toBeInstanceOf(HevyRefused);
	});

	it('rejects responses that do not match the expected shape and drops unknown fields', async () => {
		const bad = connected(() => ({ body: { nope: true } }));
		await expect(bad.hevy.routines(bad.user.id)).rejects.toBeInstanceOf(HevyUnavailable);
		const extra = connected(() => ({
			body: { page: 1, page_count: 1, exercise_templates: [{ id: 'A1', title: 'Squat', primary_muscle_group: 'quadriceps', is_custom: false, secret: 'x' }] }
		}));
		expect(await extra.hevy.templates(extra.user.id)).toEqual([
			{ id: 'A1', title: 'Squat', primary_muscle_group: 'quadriceps', is_custom: false }
		]);
	});

	it('gives each account its own allowance, inside the one all users share', async () => {
		const { hevy, user, store, calls, now } = connected(() => ({ body: { id: 'A1', title: 'Squat' } }));
		for (let i = 0; i < USER_BUDGET; i++) await hevy.template(user.id, 'A1');
		await expect(hevy.template(user.id, 'A1')).rejects.toBeInstanceOf(HevyUnavailable);
		expect(calls).toHaveLength(USER_BUDGET);

		// A greedy account does not stop the others...
		const others = Array.from({ length: 6 }, (_, i) =>
			store.upsertUser(`h${i}`, 'u', { access: 'b', refresh: 'b' }, now() + 3600_000)
		);
		await hevy.template(others[0].id, 'A1');
		// ...until the shared allowance is spent.
		let refused = 0;
		for (const other of others) {
			for (let i = 0; i < USER_BUDGET; i++) await hevy.template(other.id, 'A1').catch(() => (refused += 1));
		}
		expect(calls).toHaveLength(GLOBAL_BUDGET);
		expect(refused).toBeGreaterThan(0);
	});
});

describe('writes stay inside the Matchweek folder', () => {
	const connected = (handler: (call: Call, n: number) => Reply) => {
		const ctx = setup(handler);
		const user = ctx.store.upsertUser('h', 'u', { access: 'a0', refresh: 'r0' }, ctx.now() + 3600_000);
		return { ...ctx, user };
	};
	const inFolder = (folder: number) => (r: { folder_id?: number | null }) => r.folder_id === folder;
	const stored = (folder_id: number | null) => ({ routine: { id: 'r1', title: 'Wed · Legs', folder_id, exercises: [] } });

	it('can only issue GET, POST to the two create endpoints, and PUT to one routine', async () => {
		const { hevy, user, calls } = connected((call) => (call.method === 'GET' ? { body: stored(7) } : { body: stored(7) }));
		await hevy.createRoutine(user.id, 7, { title: 'x', folder_id: 99 });
		await hevy.updateRoutine(user.id, 'r1', inFolder(7), { title: 'y', folder_id: 99 });
		const writes = calls.filter((c) => c.method !== 'GET');
		expect(writes.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual(['POST /v1/routines', 'PUT /v1/routines/r1']);
		// A new routine always lands in the folder it was asked for; an update never carries a folder.
		expect(JSON.parse(writes[0].body ?? '').routine.folder_id).toBe(7);
		expect(JSON.parse(writes[1].body ?? '').routine).toEqual({ title: 'y' });
	});

	it('reads the routine again and sends nothing when it is not in the folder', async () => {
		for (const folder of [3, null]) {
			const { hevy, user, calls } = connected(() => ({ body: stored(folder) }));
			await expect(hevy.updateRoutine(user.id, 'r1', inFolder(7), { title: 'y' })).rejects.toBeInstanceOf(WriteOutsideFolder);
			expect(calls.map((c) => c.method)).toEqual(['GET']);
		}
	});

	it('sends nothing when Hevy answers with a different routine than the one asked for', async () => {
		const { hevy, user, calls } = connected(() => ({ body: { routine: { id: 'other', title: 'Wed · Legs', folder_id: 7, exercises: [] } } }));
		await expect(hevy.updateRoutine(user.id, 'r1', inFolder(7), { title: 'y' })).rejects.toBeInstanceOf(WriteOutsideFolder);
		expect(calls.every((c) => c.method === 'GET')).toBe(true);
	});
});
