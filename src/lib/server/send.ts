import { setLocale, t, type Locale } from '../i18n';
import { createHash } from 'node:crypto';
import { FOLDER_TITLE, FREE_ROUTINE_LIMIT, isRetired, mayOverwrite, planWrites, retiredTitle } from '../copies';
import { HevyRefused, HevyUnavailable } from './hevy/client';
import { EMPTY_SCHEDULE, ScheduleSchema, type Schedule } from '../schedule';
import { buildWeek, toRoutineBody, type SendItem, type Week } from '../week';
import type { Hevy } from './hevy/client';
import type { Routine } from './hevy/schemas';
import type { Store } from './store';
import type { Sync } from './sync';

export { FOLDER_TITLE };

/** What the page shows for one routine of the week. Carries no routine content. */
export interface SendPreview {
	routineId: string;
	originalTitle: string;
	newTitle: string;
	day: string;
	changed: boolean;
	/**
	 * `update` replaces a copy already in the Matchweek folder, `create` adds one, `keep` writes
	 * nothing: the account has no room, so the athlete uses their own routine for this session.
	 */
	action: 'create' | 'update' | 'keep';
	/** Fingerprint of exactly what would be written; sent back with the confirmation. */
	digest: string;
}

export type WeekView = Omit<Week, 'sends'> & {
	sends: SendPreview[];
	leftover: number;
	/** Hevy has refused this account a new routine before: only what fits is written. */
	limited: boolean;
	/** Not known to be limited, but the week would not fit under the free plan's limit. */
	mayNotFit: boolean;
	/**
	 * How the plan stands next to what was last written to Hevy: `current` when the copies there
	 * hold exactly this, `changed` when the plan has moved on since, `never` when nothing was sent
	 * (or the copies are gone, so sending is the first send again).
	 */
	sent: 'never' | 'current' | 'changed';
};

/** One fingerprint for a set of written sessions, whatever their order. */
const signature = (items: readonly { routineId: string; digest: string }[]): string =>
	createHash('sha256')
		.update(items.map((i) => `${i.routineId}|${i.digest}`).sort().join('\n'))
		.digest('base64url');

interface Prepared extends SendPreview {
	body: object;
	target?: string;
}

export class PreviewStale extends Error {
	override name = 'PreviewStale';
}
export class SendInProgress extends Error {
	override name = 'SendInProgress';
}

export interface SendResult {
	created: string[];
	updated: string[];
	/** Copies from an earlier week that were marked "Old"; Hevy's API cannot delete routines. */
	retired: number;
	/** Sessions not written because the account is at its routine limit. */
	kept: number;
	/** Those sessions, as "Tuesday: Push": the athlete uses their own routine for them. */
	own: string[];
}

export class Sender {
	private readonly sending = new Set<number>();

	constructor(
		private readonly store: Store,
		private readonly sync: Sync,
		private readonly hevy: Hevy
	) {}

	schedule(userId: number): Schedule {
		const saved = ScheduleSchema.safeParse(JSON.parse(this.store.getSchedule(userId) ?? 'null'));
		return saved.success ? saved.data : EMPTY_SCHEDULE;
	}

	/**
	 * The week and everything a send would write, computed on the server from the user's saved
	 * week and their routines as Hevy returns them. The browser never supplies routine content.
	 * Routines in the Matchweek folder are outputs: they are never read as part of the user's programme.
	 */
	private async prepare(userId: number, which?: 'this' | 'next', locale?: Locale) {
		const { inputs: routines, copies, folderId, total } = await this.sync.split(userId);
		// More routines than the free plan holds means the account is not on it.
		if (total > FREE_ROUTINE_LIMIT && this.store.isRoutineLimited(userId)) this.store.setRoutineLimited(userId, false);
		const limited = this.store.isRoutineLimited(userId);
		const room = Math.max(0, FREE_ROUTINE_LIMIT - total);
		const muscles = await this.sync.muscles(
			userId,
			routines.flatMap((r) => r.exercises.map((e) => e.exercise_template_id))
		);
		const sessions = await this.sync.pastSessions(userId);
		const week = buildWeek({ routines, muscles, schedule: this.schedule(userId), sessions, now: Date.now(), ...(which ? { which } : {}), ...(locale ? { locale } : {}) });

		const plan = planWrites<SendItem>(week.sends, copies, limited ? room : undefined);
		const items = plan.writes.map(
			({ item, action, target }): Prepared => ({
				routineId: item.routineId,
				originalTitle: item.originalTitle,
				newTitle: item.newTitle,
				day: item.day,
				changed: item.changed,
				action,
				digest: createHash('sha256').update(JSON.stringify(item.body)).digest('base64url'),
				body: item.body as object,
				...(target ? { target } : {})
			})
		);
		// A copy that did not read back whole is left alone rather than rewritten from what was read.
		const whole = (c: Routine) => c.exercises.length > 0 && c.exercises.every((e) => e.sets.length > 0);
		const leftover = copies.filter((c) => plan.leftover.includes(c.id) && !isRetired(c.title) && whole(c));
		const mayNotFit = !limited && total <= FREE_ROUTINE_LIMIT && items.filter((i) => i.action === 'create').length > room;
		return { week, items, folderId, leftover, limited, mayNotFit };
	}

	/** `which` asks for the current week or the one after; left out, the planner chooses (see buildWeek). */
	async preview(userId: number, which?: 'this' | 'next', locale?: Locale): Promise<WeekView> {
		const { week, items, leftover, limited, mayNotFit } = await this.prepare(userId, which, locale);
		const writes = items.filter((i) => i.action !== 'keep');
		const last = this.store.getSent(userId);
		// Copies that are no longer in Hevy make it a first send again, whatever was sent before.
		const there = writes.length > 0 && writes.every((i) => i.action === 'update');
		const sent = !last || !there ? 'never' : last === signature(writes) ? 'current' : 'changed';
		return { ...week, sends: items.map(({ body: _body, target: _target, ...item }) => item), leftover: leftover.length, limited, mayNotFit, sent };
	}

	/**
	 * Writes the confirmed week into the Matchweek folder: new copies are created there, copies
	 * already there are updated in place. Nothing outside that folder is ever written to.
	 */
	async send(userId: number, confirmed: readonly { routineId: string; digest: string }[], which?: 'this' | 'next', locale?: Locale): Promise<SendResult> {
		// One send at a time per user, so a double click cannot write everything twice.
		if (this.sending.has(userId)) throw new SendInProgress();
		this.sending.add(userId);
		try {
			return await this.sendLocked(userId, confirmed, which, locale);
		} finally {
			this.sending.delete(userId);
		}
	}

	private async sendLocked(userId: number, confirmed: readonly { routineId: string; digest: string }[], which?: 'this' | 'next', locale?: Locale): Promise<SendResult> {
		const { week, items, folderId, leftover } = await this.prepare(userId, which, locale);
		// Write only what the user saw: the whole week, exactly as shown. Otherwise stop.
		if (week.problems.length > 0 || items.length !== confirmed.length) throw new PreviewStale();
		for (const item of items) {
			if (!confirmed.some((c) => c.routineId === item.routineId && c.digest === item.digest)) throw new PreviewStale();
		}

		// A changed session that found no place is still the athlete's to do: say that its changes are on the page.
		// Other requests run between the awaits below: the language is set again each time a line is written.
		const own = (i: Prepared) => {
			if (locale) setLocale(locale);
			return i.changed ? t`${i.day}: ${i.originalTitle} (with the changes shown in the plan)` : `${i.day}: ${i.originalTitle}`;
		};
		const result: SendResult = { created: [], updated: [], retired: 0, kept: 0, own: items.filter((i) => i.action === 'keep').map(own) };
		result.kept = result.own.length;
		const written: Prepared[] = [];
		// Nothing fits and nothing is there to update: no folder is made for nothing.
		if (!items.some((i) => i.action !== 'keep')) return result;
		try {
			// The folder is checked against Hevy as it is now, not against the cache: it must be the
			// one this app created and still be called "Matchweek". Otherwise a new one is started
			// and nothing that exists is written to.
			const live = await this.hevy.folders(userId);
			let folder = folderId !== null && live.some((f) => f.id === folderId && f.title === FOLDER_TITLE) ? folderId : null;
			const fresh = folder === null;
			if (folder === null) {
				folder = (await this.hevy.createFolder(userId, FOLDER_TITLE)).id;
				this.store.setOutputFolder(userId, folder);
			}
			const inFolder = folder;
			const ours = (current: Routine) => mayOverwrite(current, this.store.listCopies(userId), inFolder);

			// Updates first; then new routines, changed sessions before unchanged ones, so that if
			// Hevy says the account is full it is the unchanged ones that are left to the originals.
			const updates = fresh ? [] : items.filter((i) => i.action === 'update' && i.target);
			const creates = items.filter((i) => i.action === 'create' || (fresh && i.action === 'update')).sort((a, b) => Number(b.changed) - Number(a.changed));
			for (const item of updates) {
				await this.hevy.updateRoutine(userId, item.target as string, ours, item.body);
				this.store.putCopy(userId, item.target as string, item.routineId);
				result.updated.push(item.newTitle);
				written.push(item);
			}
			for (const [n, item] of creates.entries()) {
				let made: Routine;
				try {
					made = await this.hevy.createRoutine(userId, inFolder, item.body);
				} catch (error) {
					if (!(error instanceof HevyRefused) || error.code !== 'routine-limit-exceeded') throw error;
					// Not a failure: the account is full (Hevy's free plan). Remember it and stop adding.
					// From here only changed sessions matter: one that found no place takes the copy of an
					// unchanged session, which the athlete can do from their own routine.
					this.store.setRoutineLimited(userId, true);
					const spare = updates.filter((u) => !u.changed);
					for (const waiting of creates.slice(n)) {
						const from = waiting.changed ? spare.pop() : undefined;
						if (!from) {
							result.own.push(own(waiting));
							continue;
						}
						await this.hevy.updateRoutine(userId, from.target as string, ours, waiting.body);
						this.store.putCopy(userId, from.target as string, waiting.routineId);
						result.updated.splice(result.updated.indexOf(from.newTitle), 1, waiting.newTitle);
						written.splice(written.indexOf(from), 1, waiting);
						result.own.push(own(from));
					}
					result.kept = result.own.length;
					break;
				}
				// Recorded even if it landed elsewhere, so it is never read as one of the user's routines.
				this.store.putCopy(userId, made.id, item.routineId);
				if (made.folder_id !== inFolder) throw new HevyUnavailable('A copy was not created in the Matchweek folder');
				result.created.push(item.newTitle);
				written.push(item);
			}
			for (const old of fresh ? [] : leftover) {
				await this.hevy.updateRoutine(userId, old.id, ours, toRoutineBody(old.exercises, (locale && setLocale(locale), retiredTitle(old.title)), t`Made by Matchweek. Not part of the current week.`));
				result.retired += 1;
			}
			// Only a send that ran to its end is remembered as what Hevy holds.
			this.store.setSent(userId, signature(written));
		} finally {
			// Whatever was written must show up on the next read.
			this.sync.refresh(userId);
		}
		return result;
	}
}
