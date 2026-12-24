import { afterEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { setEnvForTests, type Env } from './env';
import { clientKey, viaTunnel, visitorAddress } from './ratelimit';
import { handle } from '../../hooks.server';

const TUNNEL = '172.30.0.3';
const HOST_PROXY = '172.30.0.1';
const base: Env = {
	HEVY_CLIENT_ID: 'id',
	HEVY_CLIENT_SECRET: 'secret',
	APP_ORIGIN: 'https://first.example:8443',
	HEVY_REDIRECT_URI: 'https://first.example:8443/auth/callback',
	TOKEN_ENC_KEY: randomBytes(32),
	SESSION_SECRET: randomBytes(32),
	DATABASE_PATH: ':memory:',
	HEVY_PKCE: '1',
	HEVY_TEST_BASE: undefined,
	PUBLIC_ORIGIN: 'https://second.example',
	TUNNEL_PEER: TUNNEL,
	FORWARDED_BY_PROXY: '1'
};
const arriving = (peer: string, headers: Record<string, string> = {}) => ({ getClientAddress: () => peer, request: { headers: new Headers(headers) } });

afterEach(() => setEnvForTests(undefined));

describe('who is asking', () => {
	it('reads Cloudflare\'s header only on a connection from the tunnel', () => {
		setEnvForTests(base);
		expect(visitorAddress(arriving(TUNNEL, { 'cf-connecting-ip': '203.0.113.7' }))).toBe('203.0.113.7');
		expect(visitorAddress(arriving(`::ffff:${TUNNEL}`, { 'cf-connecting-ip': '203.0.113.7' }))).toBe('203.0.113.7');
		// The same header typed by a visitor on the other way in counts for nothing.
		expect(visitorAddress(arriving(HOST_PROXY, { 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.9' }))).toBe('198.51.100.9');
	});

	it('on the tunnel, ignores X-Forwarded-For, which the visitor can write', () => {
		setEnvForTests(base);
		expect(visitorAddress(arriving(TUNNEL, { 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '10.0.0.1' }))).toBe('203.0.113.7');
		// No usable Cloudflare header: nobody in particular, not whatever else was sent.
		expect(clientKey(arriving(TUNNEL, { 'x-forwarded-for': '10.0.0.1' }))).toBe('unknown');
		expect(clientKey(arriving(TUNNEL, { 'cf-connecting-ip': 'not an address' }))).toBe('unknown');
	});

	it('behind the host\'s proxy, takes the last X-Forwarded-For entry: the one the proxy added', () => {
		setEnvForTests(base);
		expect(visitorAddress(arriving(HOST_PROXY, { 'x-forwarded-for': '1.2.3.4, 198.51.100.9' }))).toBe('198.51.100.9');
		expect(clientKey(arriving(HOST_PROXY, { 'x-forwarded-for': '2001:db8:1:2:3:4:5:6' }))).toBe('2001:db8:1:2');
	});

	it('with no proxy in front, trusts no header at all', () => {
		setEnvForTests({ ...base, FORWARDED_BY_PROXY: '0', PUBLIC_ORIGIN: undefined, TUNNEL_PEER: undefined });
		const event = arriving('192.0.2.5', { 'x-forwarded-for': '198.51.100.9', 'cf-connecting-ip': '203.0.113.7' });
		expect(visitorAddress(event)).toBe('192.0.2.5');
		expect(viaTunnel(event)).toBe(false);
	});

	it('a header cannot make a request look like it came through the tunnel', () => {
		setEnvForTests(base);
		expect(viaTunnel(arriving(HOST_PROXY, { host: 'second.example', 'x-forwarded-host': 'second.example', 'cf-connecting-ip': '203.0.113.7' }))).toBe(false);
		expect(viaTunnel(arriving(TUNNEL))).toBe(true);
	});
});

describe('the second address', () => {
	type Input = Parameters<typeof handle>[0];
	const run = async (peer: string, path: string, init: RequestInit & { headers?: Record<string, string> } = {}) => {
		let resolved = false;
		const url = new URL(`https://first.example:8443${path}`);
		const event = {
			url,
			// The router matches on the decoded path, as SvelteKit does.
			route: { id: decodeURIComponent(url.pathname).replace(/^\/team\/.+/, '/team/[token]') },
			request: new Request(url, init),
			getClientAddress: () => peer,
			cookies: { get: () => undefined, serialize: () => '' },
			locals: {}
		} as unknown as Input['event'];
		const response = await handle({
			event,
			resolve: (async () => {
				resolved = true;
				return new Response('<html lang="en">', { headers: { 'content-type': 'text/html' } });
			}) as Input['resolve']
		});
		return { response, resolved, locals: event.locals };
	};
	const cf = { 'cf-connecting-ip': '203.0.113.7' };

	it('serves the public pages, never from a shared cache', async () => {
		setEnvForTests(base);
		const { response, resolved } = await run(TUNNEL, '/demo', { headers: cf });
		expect(resolved).toBe(true);
		// no-transform: Cloudflare adds no script of its own to the page.
		expect(response.headers.get('cache-control')).toBe('private, no-cache, no-transform');
		expect(response.headers.get('cdn-cache-control')).toBe('no-store');
		const first = await run(HOST_PROXY, '/demo', { headers: { 'x-forwarded-for': '198.51.100.9' } });
		expect(first.response.headers.get('cache-control')).toBe('private, no-cache');
	});

	it('changing the language never leads to another site', async () => {
		setEnvForTests(base);
		for (const [peer, headers] of [[TUNNEL, cf], [HOST_PROXY, { 'x-forwarded-for': '198.51.100.9' }]] as const) {
			for (const path of ['//evil.example?lang=es', '///evil.example/x?lang=es&a=1', '/\\evil.example?lang=es']) {
				const { response } = await run(peer, path, { headers });
				const target = new URL(response.headers.get('location') ?? '', 'https://here.example/');
				expect(response.status, path).toBe(303);
				expect(target.host, path).toBe('here.example');
			}
			expect((await run(peer, '/demo?athlete=padel&lang=es', { headers })).response.headers.get('location')).toBe('/demo?athlete=padel');
		}
	});

	it('leads plain http to https, on the tunnel only', async () => {
		setEnvForTests(base);
		const plain = await run(TUNNEL, '/demo?athlete=padel', { headers: { ...cf, 'x-forwarded-proto': 'http' } });
		expect(plain.response.status).toBe(308);
		expect(plain.response.headers.get('location')).toBe('https://second.example/demo?athlete=padel');
		expect((await run(TUNNEL, '/demo', { headers: { ...cf, 'x-forwarded-proto': 'https' } })).resolved).toBe(true);
		expect((await run(HOST_PROXY, '/demo', { headers: { 'x-forwarded-for': '198.51.100.9', 'x-forwarded-proto': 'http' } })).resolved).toBe(true);
	});

	it('sends everything that needs a sign-in to the address registered with Hevy', async () => {
		setEnvForTests(base);
		for (const path of ['/auth/login', '/app', '/app?week=next', '/team/abc', '/connect/status', '/account/delete', '/auth/callback?code=x&state=y']) {
			const { response, resolved } = await run(TUNNEL, path, { headers: cf });
			expect(resolved, path).toBe(false);
			expect(response.status, path).toBe(307);
			expect(response.headers.get('location'), path).toBe(`https://first.example:8443${path}`);
			expect(response.headers.get('cache-control'), path).toBe('no-store');
		}
	});

	it('knows a page by its route, however its address is spelled', async () => {
		setEnvForTests(base);
		for (const path of ['/%61uth/login', '/%61pp', '/%74eam/abc', '/connec%74/status', '/%61ccount/delete']) {
			const there = await run(TUNNEL, path, { headers: cf });
			expect(there.resolved, path).toBe(false);
			expect(there.response.headers.get('location'), path).toBe(`https://first.example:8443${path}`);
		}
		const team = await run(HOST_PROXY, '/%74eam/abc', { headers: { 'x-forwarded-for': '198.51.100.9' } });
		expect(team.response.headers.get('cache-control')).toBe('no-store');
		expect(team.response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
	});

	it('counts an encoded sign-in address as a sign-in', async () => {
		setEnvForTests(base);
		const statuses = [];
		for (let i = 0; i < 61; i++) statuses.push((await run(HOST_PROXY, '/%61uth/login', { headers: { 'x-forwarded-for': '198.51.100.61' } })).response);
		expect(statuses.slice(0, 60).every((r) => r.status === 200)).toBe(true);
		expect(statuses[60].status).toBe(429);
		expect(statuses[60].headers.get('cdn-cache-control')).toBe('no-store');
	});

	it('signs nobody in there, whatever cookie is sent, and takes no writes', async () => {
		setEnvForTests(base);
		const page = await run(TUNNEL, '/', { headers: { ...cf, cookie: '__Host-mw_session=anything' } });
		expect((page.locals as { user?: unknown }).user).toBeUndefined();
		for (const origin of ['https://second.example', 'https://first.example:8443']) {
			const post = await run(TUNNEL, '/app?/send', { method: 'POST', headers: { ...cf, origin } });
			expect(post.resolved).toBe(false);
			expect(post.response.status).toBe(403);
		}
	});

	it('leaves the first address exactly as it was', async () => {
		setEnvForTests(base);
		const page = await run(HOST_PROXY, '/app', { headers: { 'x-forwarded-for': '198.51.100.9' } });
		expect(page.resolved).toBe(true);
		expect(page.response.headers.get('cache-control')).toBe('no-store');
		const cross = await run(HOST_PROXY, '/app?/send', { method: 'POST', headers: { origin: 'https://second.example', 'x-forwarded-for': '198.51.100.9' } });
		expect(cross.response.status).toBe(403);
		const own = await run(HOST_PROXY, '/app?/send', { method: 'POST', headers: { origin: 'https://first.example:8443', 'x-forwarded-for': '198.51.100.9' } });
		expect(own.resolved).toBe(true);
	});
});
