import { z } from 'zod';
import { pkceChallenge } from '../crypto';
import type { Store, Tokens } from '../store';
import {
	CreatedRoutine,
	ExerciseTemplate,
	FoldersPage,
	RoutineFolder,
	RoutinesPage,
	TemplatesPage,
	TokenResponse,
	WorkoutsPage,
	type Routine,
	type Workout,
	CreatedFolder
} from './schemas';

export const AUTHORIZE_URL = 'https://hevy.com/oauth/authorize';
export const TOKEN_URL = 'https://hevy.com/api/token';
export const API_BASE = 'https://api.hevyapp.com';

/** Hevy allows 1,000 requests per 5 minutes per server IP, shared by every user. Stay below it. */
export const GLOBAL_BUDGET = 800;
/** Per connected account in the same window. A first visit needs about 60 requests. */
export const USER_BUDGET = 150;
export const GLOBAL_WINDOW_MS = 5 * 60 * 1000;

const REFRESH_SKEW_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

/** The Hevy connection is gone (revoked, expired or disconnected in Hevy). */
export class ReconnectRequired extends Error {
	override name = 'ReconnectRequired';
	/** A short machine-readable cause for the operator's log. Never a token, a code or text from the user. */
	reason?: string;
}
/** Hevy is rate-limiting or failing; nothing is wrong with the user's connection. */
export class HevyUnavailable extends Error {
	override name = 'HevyUnavailable';
	/** A short machine-readable cause for the operator's log. Never a token, a code or text from the user. */
	reason?: string;
}

/** An OAuth error code as the specification spells them ("invalid_grant"); anything else is not repeated. */
export const oauthCode = (value: unknown): string => (typeof value === 'string' && /^[a-z_]{1,40}$/.test(value) ? value : 'other');
const because = <E extends { reason?: string }>(error: E, reason: string): E => Object.assign(error, { reason });
/** Hevy refused the request for a documented reason (for example a routine limit). */
export class HevyRefused extends Error {
	override name = 'HevyRefused';
	constructor(
		readonly status: number,
		readonly code: string
	) {
		super(`Hevy refused the request (${status} ${code})`);
	}
}

export interface HevyConfig {
	clientId: string;
	clientSecret: string;
	redirectUri: string;
	pkce: boolean;
	/** Overrides for tests; production uses Hevy's real endpoints. */
	authorizeUrl?: string;
	tokenUrl?: string;
	apiBase?: string;
}

export interface HevyDeps {
	config: HevyConfig;
	store: Store;
	fetch: typeof fetch;
	now: () => number;
	sleep: (ms: number) => Promise<void>;
}

export interface Grant {
	tokens: Tokens;
	accessExpiresAt: number;
	hevyUserId?: string;
	username?: string;
}

/** A write was about to touch a routine that is not one of this app's copies. Nothing was sent. */
export class WriteOutsideFolder extends Error {
	override name = 'WriteOutsideFolder';
}

export class Hevy {
	private readonly refreshing = new Map<number, Promise<string>>();
	private windowStart = 0;
	private windowCount = 0;

	constructor(private readonly deps: HevyDeps) {}

	// ---- OAuth ------------------------------------------------------------

	authorizeUrl(state: string, verifier: string): string {
		const url = new URL(this.deps.config.authorizeUrl ?? AUTHORIZE_URL);
		url.searchParams.set('client_id', this.deps.config.clientId);
		url.searchParams.set('redirect_uri', this.deps.config.redirectUri);
		url.searchParams.set('response_type', 'code');
		url.searchParams.set('state', state);
		if (this.deps.config.pkce) {
			url.searchParams.set('code_challenge', pkceChallenge(verifier));
			url.searchParams.set('code_challenge_method', 'S256');
		}
		return url.toString();
	}

	async exchangeCode(code: string, verifier: string): Promise<Grant> {
		const form: Record<string, string> = {
			grant_type: 'authorization_code',
			code,
			redirect_uri: this.deps.config.redirectUri
		};
		if (this.deps.config.pkce) form.code_verifier = verifier;
		return this.tokenRequest(form);
	}

	private async tokenRequest(form: Record<string, string>): Promise<Grant> {
		const body = new URLSearchParams({
			...form,
			client_id: this.deps.config.clientId,
			client_secret: this.deps.config.clientSecret
		});
		let response: Response;
		try {
			response = await this.deps.fetch(this.deps.config.tokenUrl ?? TOKEN_URL, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
				body,
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
			});
		} catch (error) {
			// The kind of network failure (a DNS error, a refused connection, a timeout), not its text.
			const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined)?.code : undefined;
			const kind = typeof cause === 'string' && /^[A-Z_]{1,30}$/.test(cause) ? cause : error instanceof Error ? error.name : 'unknown';
			throw because(new HevyUnavailable('Token endpoint unreachable'), `token-unreachable:${kind.slice(0, 30)}`);
		}
		if (response.status === 429 || response.status >= 500) {
			throw because(new HevyUnavailable(`Token endpoint returned ${response.status}`), `token-status:${response.status}`);
		}
		if (!response.ok) {
			// Only an explicit "this grant is no longer valid" ends the connection. Anything else
			// (a wrong client secret, a proxy error page) must not make us delete users' data.
			const problem = (await response.json().catch(() => null)) as { error?: unknown } | null;
			const reason = `token-status:${response.status}:${oauthCode(problem?.error)}`;
			if (problem?.error === 'invalid_grant') throw because(new ReconnectRequired('The grant is no longer valid'), reason);
			throw because(new HevyUnavailable(`Token endpoint returned ${response.status}`), reason);
		}
		const parsed = TokenResponse.safeParse(await response.json().catch(() => null));
		// Which fields were wrong, by name only: never their values.
		if (!parsed.success) {
			const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? 'body')))].filter((f) => /^[a-z_]{1,30}$/.test(f)).slice(0, 6);
			throw because(new HevyUnavailable('Token response had an unexpected shape'), `token-shape:${fields.join(',') || 'body'}`);
		}
		const t = parsed.data;
		return {
			tokens: { access: t.access_token, refresh: t.refresh_token },
			accessExpiresAt: this.deps.now() + t.expires_in * 1000,
			hevyUserId: t.user_id,
			username: t.username
		};
	}

	/**
	 * A valid access token for the user. Refresh tokens are single-use, so concurrent callers
	 * for the same user share one refresh.
	 */
	accessToken(userId: number, force = false): Promise<string> {
		const pending = this.refreshing.get(userId);
		if (pending) return pending;

		const { store, now } = this.deps;
		const user = store.getUser(userId);
		const tokens = store.getTokens(userId);
		if (!user || !tokens) return Promise.reject(new ReconnectRequired('No stored connection'));
		if (!force && user.accessExpiresAt - REFRESH_SKEW_MS > now()) return Promise.resolve(tokens.access);

		const refresh = (async () => {
			try {
				const grant = await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh });
				// If the user reconnected while this refresh was in flight, their new tokens win.
				const current = store.getTokens(userId);
				if (!current) throw new ReconnectRequired('No stored connection');
				if (current.refresh !== tokens.refresh) return current.access;
				store.setTokens(userId, grant.tokens, grant.accessExpiresAt);
				return grant.tokens.access;
			} catch (error) {
				// The grant is gone: the user disconnected in Hevy or the token was revoked.
				// Delete what we hold, as the Developer Terms require when a connection ends.
				if (error instanceof ReconnectRequired && store.getTokens(userId)?.refresh === tokens.refresh) {
					store.deleteUser(userId);
				}
				throw error;
			} finally {
				this.refreshing.delete(userId);
			}
		})();
		this.refreshing.set(userId, refresh);
		return refresh;
	}

	// ---- API --------------------------------------------------------------

	private readonly perUser = new Map<number, { start: number; count: number }>();

	private spendBudget(userId: number): void {
		const now = this.deps.now();
		// One account must not be able to use up the allowance all users share.
		let mine = this.perUser.get(userId);
		if (!mine || now - mine.start >= GLOBAL_WINDOW_MS) {
			if (this.perUser.size > 5000) this.perUser.clear();
			mine = { start: now, count: 0 };
			this.perUser.set(userId, mine);
		}
		if (mine.count >= USER_BUDGET) throw new HevyUnavailable('Per-user request budget reached');
		mine.count += 1;
		if (now - this.windowStart >= GLOBAL_WINDOW_MS) {
			this.windowStart = now;
			this.windowCount = 0;
		}
		if (this.windowCount >= GLOBAL_BUDGET) throw new HevyUnavailable('Local request budget reached');
		this.windowCount += 1;
	}

	private async request<S extends z.ZodType>(
		userId: number,
		method: 'GET' | 'POST' | 'PUT',
		path: string,
		schema: S,
		options: { query?: Record<string, string | number>; body?: unknown } = {}
	): Promise<z.output<S>> {
		const url = new URL(path, this.deps.config.apiBase ?? API_BASE);
		for (const [k, v] of Object.entries(options.query ?? {})) url.searchParams.set(k, String(v));

		let refreshed = false;
		// Reads are retried; a write is sent once, so a routine is never created twice.
		const waits = method === 'GET' ? [1500, 4000] : [];
		for (let attempt = 0; ; attempt++) {
			const token = await this.accessToken(userId, refreshed && attempt === 1);
			this.spendBudget(userId);
			let response: Response;
			try {
				response = await this.deps.fetch(url, {
					method,
					headers: {
						authorization: `Bearer ${token}`,
						accept: 'application/json',
						...(options.body === undefined ? {} : { 'content-type': 'application/json' })
					},
					body: options.body === undefined ? undefined : JSON.stringify(options.body),
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
				});
			} catch {
				if (attempt < waits.length) {
					await this.deps.sleep(waits[attempt]);
					continue;
				}
				throw new HevyUnavailable('Hevy API unreachable');
			}

			if (response.status === 401 && !refreshed) {
				refreshed = true;
				attempt = 0;
				continue;
			}
			if (response.status === 401) throw new ReconnectRequired('Hevy rejected the access token');
			if (response.status === 429 || response.status >= 500) {
				if (attempt < waits.length) {
					await this.deps.sleep(waits[attempt]);
					continue;
				}
				throw new HevyUnavailable(`Hevy API returned ${response.status}`);
			}
			if (!response.ok) {
				const payload = (await response.json().catch(() => null)) as { error?: unknown } | null;
				const code = typeof payload?.error === 'string' ? payload.error.slice(0, 80) : 'unknown';
				throw new HevyRefused(response.status, code);
			}
			const parsed = schema.safeParse(await response.json().catch(() => null));
			if (!parsed.success) throw new HevyUnavailable('Unexpected response shape');
			return parsed.data;
		}
	}

	private async allPages<T>(
		fetchPage: (page: number) => Promise<{ page_count: number; items: T[] }>,
		maxPages: number,
		keepGoing: (items: T[]) => boolean = () => true
	): Promise<T[]> {
		const out: T[] = [];
		for (let page = 1; page <= maxPages; page++) {
			const result = await fetchPage(page);
			out.push(...result.items);
			if (page >= result.page_count || result.items.length === 0 || !keepGoing(result.items)) break;
		}
		return out;
	}

	/** Workouts that started at or after `since`, newest first, at most `maxPages` × 10. */
	workoutsSince(userId: number, since: number, maxPages = 12): Promise<Workout[]> {
		return this.allPages(
			async (page) => {
				const r = await this.request(userId, 'GET', '/v1/workouts', WorkoutsPage, { query: { page, pageSize: 10 } });
				return { page_count: r.page_count, items: r.workouts };
			},
			maxPages,
			(items) => items.some((w) => Date.parse(w.start_time) >= since)
		).then((all) => all.filter((w) => Date.parse(w.start_time) >= since));
	}

	routines(userId: number, maxPages = 20): Promise<Routine[]> {
		return this.allPages(async (page) => {
			const r = await this.request(userId, 'GET', '/v1/routines', RoutinesPage, { query: { page, pageSize: 10 } });
			return { page_count: r.page_count, items: r.routines };
		}, maxPages);
	}

	folders(userId: number, maxPages = 10): Promise<RoutineFolder[]> {
		return this.allPages(async (page) => {
			const r = await this.request(userId, 'GET', '/v1/routine_folders', FoldersPage, { query: { page, pageSize: 10 } });
			return { page_count: r.page_count, items: r.routine_folders };
		}, maxPages);
	}

	/** Every exercise template the user can see: Hevy's library plus their own custom exercises. */
	templates(userId: number, maxPages = 30): Promise<ExerciseTemplate[]> {
		return this.allPages(async (page) => {
			const r = await this.request(userId, 'GET', '/v1/exercise_templates', TemplatesPage, {
				query: { page, pageSize: 100 }
			});
			return { page_count: r.page_count, items: r.exercise_templates };
		}, maxPages);
	}

	template(userId: number, templateId: string): Promise<ExerciseTemplate> {
		return this.request(userId, 'GET', `/v1/exercise_templates/${encodeURIComponent(templateId)}`, ExerciseTemplate);
	}

	createFolder(userId: number, title: string): Promise<RoutineFolder> {
		return this.request(userId, 'POST', '/v1/routine_folders', CreatedFolder, { body: { routine_folder: { title } } });
	}

	/** Creates a routine, always inside the given folder. */
	async createRoutine(userId: number, folderId: number, routine: object): Promise<Routine> {
		const created = await this.request(userId, 'POST', '/v1/routines', CreatedRoutine, {
			body: { routine: { ...routine, folder_id: folderId } }
		});
		return created.routine;
	}

	async routine(userId: number, routineId: string): Promise<Routine> {
		const got = await this.request(userId, 'GET', `/v1/routines/${encodeURIComponent(routineId)}`, CreatedRoutine);
		return got.routine;
	}

	/**
	 * The only call that changes an existing routine. Before it writes, it reads the routine from
	 * Hevy again and refuses unless `allowed` accepts it as it is right now; the caller passes the
	 * check for "created by this app and still in its folder". The folder is never changed.
	 */
	async updateRoutine(userId: number, routineId: string, allowed: (current: Routine) => boolean, routine: object): Promise<void> {
		const current = await this.routine(userId, routineId);
		if (current.id !== routineId || !allowed(current)) throw new WriteOutsideFolder();
		const { folder_id: _folder, ...body } = routine as { folder_id?: unknown };
		await this.request(userId, 'PUT', `/v1/routines/${encodeURIComponent(routineId)}`, z.unknown(), { body: { routine: body } });
	}
}
