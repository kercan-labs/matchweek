import { randomBytes } from 'node:crypto';
import { defineConfig } from '@playwright/test';

const APP = 'http://localhost:4173';
const MOCK = 'http://127.0.0.1:4174';
const key = () => randomBytes(32).toString('base64');

export default defineConfig({
	testDir: 'e2e',
	fullyParallel: false,
	workers: 1,
	retries: 0,
	reporter: [['list']],
	use: { baseURL: APP, timezoneId: 'Europe/Istanbul', locale: 'en-GB' },
	webServer: [
		{ command: 'node e2e/mock-hevy.mjs', url: `${MOCK}/__control/writes`, reuseExistingServer: false },
		{
			command: 'npm run build && node build',
			url: `${APP}/healthz`,
			reuseExistingServer: false,
			timeout: 120_000,
			env: {
				PORT: '4173',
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
