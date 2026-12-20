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

export function isSecureOrigin(): boolean {
	return env().APP_ORIGIN.startsWith('https://');
}
