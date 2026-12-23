import { existsSync } from 'node:fs';
import { z } from 'zod';

const key32 = z
	.string()
	.transform((v) => Buffer.from(v, 'base64'))
	.refine((b) => b.length === 32, 'must be 32 bytes, base64-encoded');

const schema = z.object({
	HEVY_CLIENT_ID: z.string().min(1),
	HEVY_CLIENT_SECRET: z.string().min(1),
	APP_ORIGIN: z.url().transform((u) => u.replace(/\/$/, '')),
	HEVY_REDIRECT_URI: z.url(),
	TOKEN_ENC_KEY: key32,
	SESSION_SECRET: key32,
	DATABASE_PATH: z.string().min(1).default('./data/matchweek.db'),
	/**
	 * A second public address for the same site, reached through a tunnel (optional). Signing in
	 * stays on APP_ORIGIN, the address registered with Hevy; this one serves the public pages.
	 */
	PUBLIC_ORIGIN: z.preprocess((v) => (v === '' ? undefined : v), z.url().transform((u) => u.replace(/\/$/, '')).optional()),
	/** The address the tunnel's connector reaches this server from. Only requests from it belong to PUBLIC_ORIGIN. */
	TUNNEL_PEER: z.preprocess((v) => (v === '' ? undefined : v), z.ipv4().optional()),
	/** "1" when a reverse proxy on this host sits in front and appends the visitor to X-Forwarded-For. */
	FORWARDED_BY_PROXY: z.enum(['0', '1']).default('0'),
	/** Set to "0" only if Hevy's authorization server rejects PKCE parameters. */
	HEVY_PKCE: z.enum(['0', '1']).default('1'),
	/** Test-only: point the app at a local stand-in for Hevy. Refused on an https origin. */
	HEVY_TEST_BASE: z.preprocess((v) => (v === '' ? undefined : v), z.url().optional())
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated configuration. Error messages name the variable, never its value. */
export function env(): Env {
	if (cached) return cached;
	if (existsSync('.env')) process.loadEnvFile('.env');
	const parsed = schema.safeParse(process.env);
	if (!parsed.success) {
		const names = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
		throw new Error(`Invalid or missing configuration: ${names}`);
	}
	if (Boolean(parsed.data.PUBLIC_ORIGIN) !== Boolean(parsed.data.TUNNEL_PEER)) {
		throw new Error('PUBLIC_ORIGIN and TUNNEL_PEER must be set together');
	}
	if (parsed.data.HEVY_TEST_BASE && parsed.data.APP_ORIGIN.startsWith('https://')) {
		throw new Error('HEVY_TEST_BASE must not be set on a public origin');
	}
	cached = parsed.data;
	return cached;
}

/** For tests only. */
export function setEnvForTests(value: Env | undefined): void {
	cached = value;
}

/** The address the site is known by: in links people share and in what search engines are told. */
export function primaryOrigin(): string {
	return env().PUBLIC_ORIGIN ?? env().APP_ORIGIN;
}

export function isSecureOrigin(): boolean {
	return env().APP_ORIGIN.startsWith('https://');
}
