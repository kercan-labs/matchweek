import { parseDayPrefix } from './dayprefix';
import { dayShort, t } from './i18n';
import { badgeWord, untitled } from './words';

/** The one folder this app writes to. */
export const FOLDER_TITLE = 'Matchweek';

/** The mark on a copy from an earlier week, in either language: a copy is recognised whichever one made it. */
const RETIRED = ['Old · ', 'Antigua · '];

export type Badge = 'unchanged' | 'moved' | 'lighter' | 'moved, lighter';

const clean = (title: string) => parseDayPrefix(title)?.rest || title.trim() || untitled();

/** "Wed · MD-1 · Lower body (lighter)" */
export function copyTitle(weekday: number, label: string | undefined, original: string, badge: Badge): string {
	const shown = label ? label.charAt(0).toUpperCase() + label.slice(1) : '';
	return `${dayShort(weekday)} · ${shown ? `${shown} · ` : ''}${clean(original).slice(0, 70)}${badge === 'unchanged' ? '' : ` (${badgeWord(badge)})`}`;
}

export const isRetired = (title: string): boolean => RETIRED.some((mark) => title.startsWith(mark));
export const retiredTitle = (title: string): string => (isRetired(title) ? title : `${t`Old`} · ${title}`.slice(0, 100));

/** Copies made by the first version carried this suffix; they are never planned as routines. */
export const isLegacyCopy = (title: string): boolean => title.endsWith(' · match week');

/** A routine this app created, as recorded on the server when Hevy returned its id. */
export interface LedgerEntry {
	routineId: string;
	/** The user's routine it was last written from. */
	sourceId: string;
}

interface Listed {
	id: string;
	title: string;
	folder_id?: number | null;
}

/**
 * Sorts the account's routines into the user's own (inputs) and this app's copies (outputs).
 *
 * A routine counts as a copy, and may be written to, only when BOTH hold: its id is in the ledger
 * of routines this app created, and it sits in the folder this app created. Names are never used
 * to decide what may be written. Inputs leave out the copies and, to be safe, anything in a
 * folder titled "Matchweek" (for example copies left from before a disconnect).
 */
export function splitRoutines<R extends Listed>(
	all: readonly R[],
	folders: readonly { id: number; title: string }[],
	ledger: readonly LedgerEntry[],
	ownFolder: number | null
): { inputs: R[]; copies: (R & { sourceId: string })[]; folderId: number | null; total: number } {
	const folderId = ownFolder !== null && folders.some((f) => f.id === ownFolder && f.title === FOLDER_TITLE) ? ownFolder : null;
	const named = new Set(folders.filter((f) => f.title === FOLDER_TITLE).map((f) => f.id));
	const source = new Map(ledger.map((l) => [l.routineId, l.sourceId]));
	return {
		inputs: all.filter((r) => !source.has(r.id) && !(typeof r.folder_id === 'number' && named.has(r.folder_id)) && !isLegacyCopy(r.title)),
		copies: all.filter((r) => mayOverwrite(r, ledger, folderId)).map((r) => ({ ...r, sourceId: source.get(r.id) as string })),
		folderId,
		total: all.length
	};
}

/** The single rule for what may be overwritten: created by this app, and still in its folder. */
export function mayOverwrite(routine: { id: string; folder_id?: number | null }, ledger: readonly LedgerEntry[], folderId: number | null): boolean {
	return folderId !== null && routine.folder_id === folderId && ledger.some((l) => l.routineId === routine.id);
}

/** Hevy's free plan holds this many routines in total. */
export const FREE_ROUTINE_LIMIT = 4;

export interface WritePlan<T> {
	/**
	 * Each routine of the week, in the order given: `update` replaces the copy `target`, `create`
	 * adds one, `keep` writes nothing (no room in the account; the athlete uses their own routine).
	 */
	writes: { item: T; action: 'create' | 'update' | 'keep'; target?: string }[];
	/** Copies this week does not use. Hevy's API cannot delete them. */
	leftover: string[];
}

/**
 * Pairs this week's routines with the copies already in the folder, so a later send reuses them
 * instead of adding more: first the copy made from the same routine, then any copy left over
 * (last week's, or one marked "Old"). Only what still has no copy is created.
 *
 * `room` is how many routines the account can still take (undefined: no known limit). With a
 * limit, changed sessions come first for copies and only they get a new routine, because an
 * unchanged session can be done from the athlete's own routine; it keeps a copy only if one is left.
 */
export function planWrites<T extends { routineId: string; changed: boolean }>(
	items: readonly T[],
	copies: readonly { id: string; sourceId: string }[],
	room?: number
): WritePlan<T> {
	const free = [...copies];
	const take = (match: (c: { id: string; sourceId: string }) => boolean) => {
		const i = free.findIndex(match);
		return i < 0 ? undefined : free.splice(i, 1)[0].id;
	};
	const target = new Map<T, string>();
	const limited = room !== undefined;
	const first = limited ? items.filter((i) => i.changed) : items;
	const rest = limited ? items.filter((i) => !i.changed) : [];
	for (const group of [first, rest]) {
		for (const item of group) {
			const own = take((c) => c.sourceId === item.routineId);
			if (own) target.set(item, own);
		}
		for (const item of group) {
			if (target.has(item)) continue;
			const any = take(() => true);
			if (any) target.set(item, any);
		}
	}
	let left = room ?? Number.POSITIVE_INFINITY;
	const create = new Set<T>();
	for (const item of first) {
		if (target.has(item) || left <= 0) continue;
		create.add(item);
		left -= 1;
	}
	return {
		writes: items.map((item) => {
			const id = target.get(item);
			return id ? { item, action: 'update' as const, target: id } : { item, action: create.has(item) ? ('create' as const) : ('keep' as const) };
		}),
		leftover: free.map((c) => c.id)
	};
}
