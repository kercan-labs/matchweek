import { openDb } from './db';
import { env } from './env';
import { Hevy } from './hevy/client';
import { RateLimiter } from './ratelimit';
import { Sender } from './send';
import { Store } from './store';
import { Sync } from './sync';

let store: Store | undefined;

/** Process-wide store, created on first use. */
export function getStore(): Store {
	if (!store) {
		const e = env();
		store = new Store(openDb(e.DATABASE_PATH), e.TOKEN_ENC_KEY, e.SESSION_SECRET);
	}
	return store;
}

let hevy: Hevy | undefined;

/** Process-wide Hevy client. One instance, so token refreshes and the request budget are shared. */
export function getHevy(): Hevy {
	if (!hevy) {
		const e = env();
		hevy = new Hevy({
			config: {
				clientId: e.HEVY_CLIENT_ID,
				clientSecret: e.HEVY_CLIENT_SECRET,
				redirectUri: e.HEVY_REDIRECT_URI,
				pkce: e.HEVY_PKCE === '1',
				...(e.HEVY_TEST_BASE
					? {
							authorizeUrl: `${e.HEVY_TEST_BASE}/oauth/authorize`,
							tokenUrl: `${e.HEVY_TEST_BASE}/api/token`,
							apiBase: e.HEVY_TEST_BASE
						}
					: {})
			},
			store: getStore(),
			fetch: globalThis.fetch,
			now: Date.now,
			sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
		});
	}
	return hevy;
}

let sync: Sync | undefined;

export function getSync(): Sync {
	if (!sync) sync = new Sync(getStore(), getHevy());
	return sync;
}

let sender: Sender | undefined;

export function getSender(): Sender {
	if (!sender) sender = new Sender(getStore(), getSync(), getHevy());
	return sender;
}

export const limits = {
	/**
	 * Starting or finishing the Hevy connection. One attempt is up to four requests (start, return,
	 * the confirm page, continue), and teammates behind one address may connect in the same minutes.
	 */
	auth: new RateLimiter(60, 10 * 60 * 1000),
	/** Anything that changes state. */
	write: new RateLimiter(60, 10 * 60 * 1000),
	/** Everything else. */
	read: new RateLimiter(600, 10 * 60 * 1000)
};
