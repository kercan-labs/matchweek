import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MIGRATIONS: string[] = [
	`CREATE TABLE users (
		id INTEGER PRIMARY KEY,
		hevy_user_id TEXT NOT NULL UNIQUE,
		username TEXT NOT NULL,
		tokens BLOB NOT NULL,
		access_expires_at INTEGER NOT NULL,
		unit TEXT NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg','lbs')),
		created_at INTEGER NOT NULL,
		last_seen_at INTEGER NOT NULL
	) STRICT;
	CREATE TABLE sessions (
		id_hash TEXT PRIMARY KEY,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		created_at INTEGER NOT NULL,
		expires_at INTEGER NOT NULL
	) STRICT;
	CREATE INDEX sessions_user ON sessions(user_id);
	CREATE TABLE schedules (
		user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
		body TEXT NOT NULL,
		updated_at INTEGER NOT NULL
	) STRICT;
	CREATE TABLE cache (
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		kind TEXT NOT NULL,
		body BLOB NOT NULL,
		fetched_at INTEGER NOT NULL,
		PRIMARY KEY (user_id, kind)
	) STRICT;
	CREATE TABLE shared_cache (
		kind TEXT PRIMARY KEY,
		body TEXT NOT NULL,
		fetched_at INTEGER NOT NULL
	) STRICT;`,
	// What this app created in Hevy: its folder and the routines in it. Only these are ever written to.
	`CREATE TABLE outputs (
		user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
		folder_id INTEGER NOT NULL
	) STRICT;
	CREATE TABLE copies (
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		routine_id TEXT NOT NULL,
		source_id TEXT NOT NULL,
		PRIMARY KEY (user_id, routine_id)
	) STRICT;`,
	// Set when Hevy refused a new routine because the account is at its routine limit (free plan).
	`ALTER TABLE users ADD COLUMN routine_limited INTEGER NOT NULL DEFAULT 0;`,
	// A team's fixtures behind a link. The link's secret is looked up by keyed hash; the sealed copy
	// is only for showing the link to its owner again. Gone with the owner's account.
	`CREATE TABLE team_links (
		user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
		token_hash TEXT NOT NULL UNIQUE,
		token BLOB NOT NULL,
		body TEXT NOT NULL,
		created_at INTEGER NOT NULL
	) STRICT;`,
	// A Hevy connection in progress. The return from Hevy may arrive in another browser than the one
	// that started it (on a phone the Hevy app hands back to the default browser), so what is needed
	// to finish lives here, under the hash of the unguessable state, for ten minutes and one use.
	`CREATE TABLE oauth_pending (
		state_hash TEXT PRIMARY KEY,
		verifier BLOB NOT NULL,
		poll_hash TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','used','done')),
		user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
		done_ip TEXT,
		claim_hash TEXT,
		confirmed INTEGER NOT NULL DEFAULT 0,
		team BLOB,
		expires_at INTEGER NOT NULL
	) STRICT;
	CREATE INDEX oauth_pending_expiry ON oauth_pending(expires_at);`,
	// A fingerprint of the week last written to Hevy, so the page can tell "up to date" from "changed".
	`ALTER TABLE users ADD COLUMN sent_digest TEXT;`
];

export type Db = DatabaseSync;

export function openDb(path: string): Db {
	process.umask(0o077);
	if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
	const db = new DatabaseSync(path);
	db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON; PRAGMA busy_timeout = 5000;');
	migrate(db);
	return db;
}

function migrate(db: Db): void {
	const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
	for (let v = row.user_version; v < MIGRATIONS.length; v++) {
		db.exec('BEGIN');
		try {
			db.exec(MIGRATIONS[v]);
			db.exec(`PRAGMA user_version = ${v + 1}`);
			db.exec('COMMIT');
		} catch (error) {
			db.exec('ROLLBACK');
			throw error;
		}
	}
}
