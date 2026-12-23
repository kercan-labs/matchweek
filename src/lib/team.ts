import { dayEvery, dayLong, t } from './i18n';

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
import { z } from 'zod';
import { eventLabel } from './engine/sports';
import type { SportEvent } from './engine/types';
import { clock, DAY_LONG, ScheduleSchema, type Schedule } from './schedule';

/**
 * A team's fixtures behind a shareable link: when the team plays and practises, and nothing else.
 * No name of who made it, no routines, no lifting days, nothing from Hevy. Shared by browser and server.
 */

export const TEAM_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const MAX_EVENTS = 14;

/** What a link carries about one session. Ids, "the big one" and anything not listed here stay with their owner. */
const FIELDS = ['sport', 'kind', 'weekday', 'startMinute', 'durationMinutes', 'easy', 'date', 'levels', 'doubles', 'sprint', 'name', 'distance'] as const;
export type Fixture = Pick<SportEvent, (typeof FIELDS)[number]>;

const EventsSchema = ScheduleSchema.shape.events;

export const FixturesSchema = z.object({
	name: z.string().max(40),
	events: EventsSchema.min(1)
});

export interface Fixtures {
	/** What the team is called; may be empty. */
	name: string;
	events: Fixture[];
}

/**
 * Free text that strangers will read: letters, digits, spaces and a little punctuation only. No
 * control or direction-changing characters, nothing that reads as a link or an address.
 */
function plain(raw: unknown, max: number): string {
	if (typeof raw !== 'string') return '';
	const kept = raw.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}'&+().-]+/gu, ' ').replace(/\s+/g, ' ').trim();
	return Array.from(kept).slice(0, max).join('').trim();
}

export const teamName = (raw: unknown): string => plain(raw, 40);

/** The shareable part of the chosen sessions. */
export function fixturesOf(events: readonly SportEvent[], ids: readonly string[], name: string): Fixtures {
	const chosen = new Set(ids);
	return {
		name: teamName(name),
		events: events
			.filter((e) => chosen.has(e.id))
			.map((e) => {
				const out: Record<string, unknown> = {};
				for (const field of FIELDS) if (e[field] !== undefined) out[field] = e[field];
				// Only what the form itself would keep for this sport, so nothing travels unseen.
				if (e.sport !== 'other') delete out.levels;
				if (e.sport !== 'other' || !plain(e.name, 30)) delete out.name;
				else out.name = plain(e.name, 30);
				if (e.sport !== 'running' || e.kind !== 'match') delete out.distance;
				if (e.sport !== 'tennis' || e.kind !== 'match') delete out.doubles;
				if (e.sport !== 'cycling' || e.kind !== 'match') delete out.sprint;
				if (e.kind !== 'practice') delete out.easy;
				return out as unknown as Fixture;
			})
	};
}

/** Reads what the server stored for a link. Throws when it is not a list of fixtures. */
export function readFixtures(body: string): Fixtures {
	const parsed = FixturesSchema.parse(JSON.parse(body));
	return fixturesOf(parsed.events as SportEvent[], parsed.events.map((e) => e.id), parsed.name);
}

/** What is stored for a link: the fixtures, with throwaway ids so that the week's schema reads them. */
export function storeFixtures(fixtures: Fixtures): string {
	return JSON.stringify({ name: fixtures.name, events: fixtures.events.map((e, i) => ({ ...e, id: `f${i}` })) });
}

const same = (a: Fixture, b: Fixture): boolean =>
	a.sport === b.sport && a.kind === b.kind && a.weekday === b.weekday && a.startMinute === b.startMinute && (a.date ?? '') === (b.date ?? '') && (a.name ?? '') === (b.name ?? '');

export type Merged = { ok: true; schedule: Schedule; added: number } | { ok: false; room: number };

/**
 * Adds a team's fixtures to a week. Sessions taken from the same link before are replaced, so opening
 * an updated link refreshes them; a session the athlete already entered by hand is not added twice.
 * Everything else in the week (their other sports, lifting days, routines) is left as it is.
 */
export function mergeFixtures(schedule: Schedule, fixtures: Fixtures, tag: string): Merged {
	const prefix = `team-${tag}-`;
	const own = schedule.events.filter((e) => !e.id.startsWith(prefix));
	const fresh = fixtures.events.filter((f) => !own.some((e) => same(e, f)));
	if (own.length + fresh.length > MAX_EVENTS) return { ok: false, room: MAX_EVENTS - own.length };
	const added = fresh.map((f, i): SportEvent => ({ ...f, id: `${prefix}${i}` }));
	return { ok: true, schedule: { ...schedule, events: [...own, ...added] }, added: added.length };
}

/** "Tuesday 20:30 · Football match", or with its date for a one-off. */
export function fixtureLine(f: Fixture): string {
	const when = f.date ? `${f.date} (${dayLong(f.weekday)})` : cap(dayEvery(f.weekday));
	const extra = f.kind === 'practice' && f.easy ? t`, easy` : f.sport === 'tennis' && f.kind === 'match' ? (f.doubles ? t`, doubles` : t`, singles`) : f.sprint ? t`, sprint-heavy` : '';
	const length = f.durationMinutes ? `, ${f.durationMinutes} min` : '';
	const levels = f.sport === 'other' && f.levels ? t` (load 0 to 3: legs ${f.levels.legs}, upper body ${f.levels.upper}, trunk ${f.levels.trunk}, jumping ${f.levels.jump})` : '';
	return `${when} ${clock(f.startMinute)} · ${eventLabel(f, f.kind)}${extra}${length}${levels}`;
}
