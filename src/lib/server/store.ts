import { randomInt } from 'node:crypto';
import { keyedHash, open, randomToken, seal } from './crypto';
import type { Db } from './db';

/**
 * The only module that touches user tables. Every function that reads or writes
 * user-owned rows takes the owner's id and filters on it, so tenant isolation
 * does not depend on route handlers getting it right.
 */

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const INACTIVE_PURGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface Tokens {
	access: string;
	refresh: string;
}

export interface User {
	id: number;
	hevyUserId: string;
	username: string;
	unit: 'kg' | 'lbs';
	accessExpiresAt: number;
}

interface UserRow {
	id: number;
	hevy_user_id: string;
	username: string;
	unit: 'kg' | 'lbs';
	access_expires_at: number;
}

const toUser = (r: UserRow): User => ({
	id: r.id,
	hevyUserId: r.hevy_user_id,
	username: r.username,
	unit: r.unit,
	accessExpiresAt: r.access_expires_at
});

export class Store {
	constructor(
		private readonly db: Db,
		private readonly encKey: Buffer,
		private readonly sessionKey: Buffer
	) {}

	// ---- users & tokens -------------------------------------------------

	upsertUser(hevyUserId: string, username: string, tokens: Tokens, accessExpiresAt: number, now = Date.now()): User {
		const sealed = seal(this.encKey, JSON.stringify(tokens), `tokens:${hevyUserId}`);
		this.db
			.prepare(
				`INSERT INTO users (id, hevy_user_id, username, tokens, access_expires_at, created_at, last_seen_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(hevy_user_id) DO UPDATE SET
				   username = excluded.username, tokens = excluded.tokens,
				   access_expires_at = excluded.access_expires_at, last_seen_at = excluded.last_seen_at`
			)
			// A random id, so the id of a deleted account is never handed to the next one: a request
			// still running for a deleted user must find nothing, not somebody else's row.
			.run(randomInt(1, 2 ** 47), hevyUserId, username, sealed, accessExpiresAt, now, now);
		const row = this.db
			.prepare('SELECT id, hevy_user_id, username, unit, access_expires_at FROM users WHERE hevy_user_id = ?')
			.get(hevyUserId) as unknown as UserRow;
		return toUser(row);
	}

	getUser(userId: number): User | undefined {
		const row = this.db
			.prepare('SELECT id, hevy_user_id, username, unit, access_expires_at FROM users WHERE id = ?')
			.get(userId) as unknown as UserRow | undefined;
		return row ? toUser(row) : undefined;
	}

	getTokens(userId: number): Tokens | undefined {
		const row = this.db.prepare('SELECT hevy_user_id, tokens FROM users WHERE id = ?').get(userId) as
			| { hevy_user_id: string; tokens: Uint8Array }
			| undefined;
		if (!row) return undefined;
		return JSON.parse(open(this.encKey, row.tokens, `tokens:${row.hevy_user_id}`)) as Tokens;
	}

	setTokens(userId: number, tokens: Tokens, accessExpiresAt: number): void {
		const user = this.getUser(userId);
		if (!user) return;
		const sealed = seal(this.encKey, JSON.stringify(tokens), `tokens:${user.hevyUserId}`);
		this.db
			.prepare('UPDATE users SET tokens = ?, access_expires_at = ? WHERE id = ?')
			.run(sealed, accessExpiresAt, userId);
	}

	setUnit(userId: number, unit: 'kg' | 'lbs'): void {
		this.db.prepare('UPDATE users SET unit = ? WHERE id = ?').run(unit, userId);
	}

	touch(userId: number, now = Date.now()): void {
		this.db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now, userId);
	}

	/** Removes the user and, through foreign keys, their sessions, schedule and cache. */
	deleteUser(userId: number): void {
		this.db.prepare('DELETE FROM users WHERE id = ?').run(userId);
		this.checkpoint();
	}

	/** Deleted means gone from the write-ahead log too, not only from the main file. */
	private checkpoint(): void {
		try {
			this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
		} catch {
			// Another statement is mid-read; the next checkpoint clears it.
		}
	}

	// ---- sessions -------------------------------------------------------

	/** Returns the raw session id for the cookie; only its keyed hash is stored. */
	createSession(userId: number, now = Date.now()): string {
		const id = randomToken(32);
		this.db
			.prepare('INSERT INTO sessions (id_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
			.run(keyedHash(this.sessionKey, id), userId, now, now + SESSION_TTL_MS);
		return id;
	}

	userForSession(sessionId: string, now = Date.now()): User | undefined {
		const row = this.db
			.prepare('SELECT user_id, expires_at FROM sessions WHERE id_hash = ?')
			.get(keyedHash(this.sessionKey, sessionId)) as { user_id: number; expires_at: number } | undefined;
		if (!row) return undefined;
		if (row.expires_at <= now) {
			this.destroySession(sessionId);
			return undefined;
		}
		return this.getUser(row.user_id);
	}

	destroySession(sessionId: string): void {
		this.db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(keyedHash(this.sessionKey, sessionId));
	}

	// ---- schedule -------------------------------------------------------

	getSchedule(userId: number): string | undefined {
		const row = this.db.prepare('SELECT body FROM schedules WHERE user_id = ?').get(userId) as
			| { body: string }
			| undefined;
		return row?.body;
	}

	setSchedule(userId: number, body: string, now = Date.now()): void {
		this.db
			.prepare(
				`INSERT INTO schedules (user_id, body, updated_at) VALUES (?, ?, ?)
				 ON CONFLICT(user_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`
			)
			.run(userId, body, now);
	}

	// ---- team fixtures behind a link -----------------------------------

	/**
	 * Puts these fixtures behind the user's team link and returns the link's secret. A user has one
	 * link: saving again keeps its address and replaces what it shows.
	 */
	setTeamLink(userId: number, body: string, now = Date.now()): string {
		const existing = this.getTeamLink(userId);
		if (existing) {
			this.db.prepare('UPDATE team_links SET body = ? WHERE user_id = ?').run(body, userId);
			return existing.token;
		}
		const token = randomToken(32);
		this.db
			.prepare('INSERT INTO team_links (user_id, token_hash, token, body, created_at) VALUES (?, ?, ?, ?, ?)')
			.run(userId, keyedHash(this.sessionKey, `team:${token}`), seal(this.encKey, token, `team:${userId}`), body, now);
		return token;
	}

	/** The user's own link, for showing it to them again. */
	getTeamLink(userId: number): { token: string; body: string; createdAt: number } | undefined {
		const row = this.db.prepare('SELECT token, body, created_at FROM team_links WHERE user_id = ?').get(userId) as
			| { token: Uint8Array; body: string; created_at: number }
			| undefined;
		return row ? { token: open(this.encKey, row.token, `team:${userId}`), body: row.body, createdAt: row.created_at } : undefined;
	}

	/** Switches the link off. The old address stops working at once and is never issued again. */
	revokeTeamLink(userId: number): void {
		this.db.prepare('DELETE FROM team_links WHERE user_id = ?').run(userId);
		this.checkpoint();
	}

	/**
	 * What a link shows, for whoever holds it: the fixtures and a short tag that tells links apart.
	 * Deliberately nothing about whose link it is.
	 */
	teamFixtures(token: string): { body: string; tag: string } | undefined {
		const hash = keyedHash(this.sessionKey, `team:${token}`);
		const row = this.db.prepare('SELECT body FROM team_links WHERE token_hash = ?').get(hash) as { body: string } | undefined;
		// The tag ends up in teammates' saved weeks, so it must not lead back to this row.
		return row ? { body: row.body, tag: keyedHash(this.sessionKey, `team-tag:${token}`).slice(0, 10) } : undefined;
	}

	// ---- what this app created in Hevy -----------------------------------

	getOutputFolder(userId: number): number | null {
		const row = this.db.prepare('SELECT folder_id FROM outputs WHERE user_id = ?').get(userId) as { folder_id: number } | undefined;
		return row?.folder_id ?? null;
	}

	/** A new folder starts a new ledger: copies in an earlier folder are no longer written to. */
	setOutputFolder(userId: number, folderId: number): void {
		this.db
			.prepare('INSERT INTO outputs (user_id, folder_id) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET folder_id = excluded.folder_id')
			.run(userId, folderId);
	}

	/** Whether Hevy has refused this account a new routine for being at its routine limit. */
	isRoutineLimited(userId: number): boolean {
		const row = this.db.prepare('SELECT routine_limited FROM users WHERE id = ?').get(userId) as { routine_limited: number } | undefined;
		return row?.routine_limited === 1;
	}

	setRoutineLimited(userId: number, limited: boolean): void {
		this.db.prepare('UPDATE users SET routine_limited = ? WHERE id = ?').run(limited ? 1 : 0, userId);
	}

	listCopies(userId: number): { routineId: string; sourceId: string }[] {
		const rows = this.db.prepare('SELECT routine_id, source_id FROM copies WHERE user_id = ?').all(userId) as { routine_id: string; source_id: string }[];
		return rows.map((r) => ({ routineId: r.routine_id, sourceId: r.source_id }));
	}

	/** Records a routine this app created, or which routine a copy now holds. */
	putCopy(userId: number, routineId: string, sourceId: string): void {
		this.db
			.prepare('INSERT INTO copies (user_id, routine_id, source_id) VALUES (?, ?, ?) ON CONFLICT(user_id, routine_id) DO UPDATE SET source_id = excluded.source_id')
			.run(userId, routineId, sourceId);
	}

	// ---- per-user cache of Hevy data (encrypted, short-lived) ------------

	getCache(userId: number, kind: string, now = Date.now()): string | undefined {
		const row = this.db
			.prepare('SELECT body, fetched_at FROM cache WHERE user_id = ? AND kind = ?')
			.get(userId, kind) as { body: Uint8Array; fetched_at: number } | undefined;
		if (!row || row.fetched_at + CACHE_TTL_MS <= now) return undefined;
		return open(this.encKey, row.body, `cache:${userId}:${kind}`);
	}

	setCache(userId: number, kind: string, body: string, now = Date.now()): void {
		this.db
			.prepare(
				`INSERT INTO cache (user_id, kind, body, fetched_at) VALUES (?, ?, ?, ?)
				 ON CONFLICT(user_id, kind) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at`
			)
			.run(userId, kind, seal(this.encKey, body, `cache:${userId}:${kind}`), now);
	}

	clearCache(userId: number): void {
		this.db.prepare('DELETE FROM cache WHERE user_id = ?').run(userId);
	}

	// ---- cache of non-personal Hevy data (built-in exercise templates) ---

	getShared(kind: string, maxAgeMs: number, now = Date.now()): string | undefined {
		const row = this.db.prepare('SELECT body, fetched_at FROM shared_cache WHERE kind = ?').get(kind) as
			| { body: string; fetched_at: number }
			| undefined;
		return row && row.fetched_at + maxAgeMs > now ? row.body : undefined;
	}

	setShared(kind: string, body: string, now = Date.now()): void {
		this.db
			.prepare(
				`INSERT INTO shared_cache (kind, body, fetched_at) VALUES (?, ?, ?)
				 ON CONFLICT(kind) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at`
			)
			.run(kind, body, now);
	}

	// ---- housekeeping ---------------------------------------------------

	/** Deletes expired sessions, stale cache rows and users inactive past the retention period. */
	purge(now = Date.now()): { users: number } {
		this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
		this.db.prepare('DELETE FROM cache WHERE fetched_at <= ?').run(now - CACHE_TTL_MS);
		const result = this.db.prepare('DELETE FROM users WHERE last_seen_at <= ?').run(now - INACTIVE_PURGE_MS);
		if (Number(result.changes) > 0) this.checkpoint();
		return { users: Number(result.changes) };
	}

	/** Number of connected accounts. A count only; used for the health page. */
	countUsers(): number {
		return (this.db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
	}
}
