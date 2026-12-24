import { randomBytes } from 'node:crypto';
import { defineConfig } from '@playwright/test';

// Two halves can run at once, each with its own app and stand-in: scripts/e2e-halves.sh
const PORT = Number(process.env.E2E_PORT ?? 4173);
const APP = `http://localhost:${PORT}`;
const MOCK = `http://127.0.0.1:${PORT + 1}`;
const key = () => randomBytes(32).toString('base64');

export default defineConfig({
	testDir: 'e2e',
	fullyParallel: Boolean(process.env.E2E_PORT),
	workers: 1,
	retries: 0,
	reporter: [['list']],
	use: { baseURL: APP, timezoneId: 'Europe/Istanbul', locale: 'en-GB' },
	webServer: [
		{ command: 'node e2e/mock-hevy.mjs', env: { MOCK_PORT: String(PORT + 1) }, url: `${MOCK}/__control/writes`, reuseExistingServer: false },
		{
			command: process.env.E2E_BUILT ? 'node build' : 'npm run build && node build',
			url: `${APP}/healthz`,
			reuseExistingServer: false,
			timeout: 120_000,
			env: {
				PORT: String(PORT),
				HOST: '127.0.0.1',
				ORIGIN: APP,
				APP_ORIGIN: APP,
				HEVY_REDIRECT_URI: `${APP}/auth/callback`,
				HEVY_CLIENT_ID: 'test-client',
				HEVY_CLIENT_SECRET: 'test-secret',
				HEVY_TEST_BASE: MOCK,
				TOKEN_ENC_KEY: key(),
				SESSION_SECRET: key(),
				DATABASE_PATH: ':memory:'
			}
		}
	]
});
