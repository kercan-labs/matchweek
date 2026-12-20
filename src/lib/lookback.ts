import { HIGH_MIN_LEG_SETS, lowerLoadOf } from './engine/classify';
import type { LiftSlot, SportEvent, Weekday } from './engine/types';
import { DEFAULT_LIFT_MINUTES } from './engine/time';

/** A past workout reduced to what the look-back needs. Derived on the server; no titles or weights. */
export interface PastSession {
	/** Start and end, epoch milliseconds (Hevy reports UTC). */
	start: number;
	end: number;
	legSets: number;
	legFailureSets: number;
	upperSets?: number;
	/** Best estimated one-rep maximum per exercise in this workout. Stays on the server. */
	best?: Record<string, number>;
	/** The routine this workout was started from, when there was one. */
	routineId?: string | null;
}

export interface MatchLookback {
	eventId: string;
	/** Start of that match, epoch milliseconds. */
	at: number;
	/** Working leg sets finished 0–24 h, 24–48 h and 48–72 h before the match. */
	legSets: [number, number, number];
	/** A hard or high-volume leg session ended inside its R1 window before this match. */
	insideWindow: boolean;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

interface LocalParts {
	year: number;
	month: number;
	day: number;
	weekday: Weekday;
	minuteOfDay: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * The calendar week that contains `now` in a time zone: the dates of Monday to Sunday as
 * YYYY-MM-DD, and the instant of Monday 00:00.
 */
export function weekOf(timeZone: string, now: number): { dates: string[]; start: number } {
	const p = partsIn(timeZone, now);
	const monday = Date.UTC(p.year, p.month - 1, p.day) - p.weekday * 86_400_000;
	const dates = Array.from({ length: 7 }, (_, d) => new Date(monday + d * 86_400_000).toISOString().slice(0, 10));
	const [y, m, d] = dates[0].split('-').map(Number);
	return { dates, start: zonedInstant(timeZone, y, m, d, 0) };
}

function partsIn(timeZone: string, instant: number): LocalParts {
	let f = formatters.get(timeZone);
	if (!f) {
		f = new Intl.DateTimeFormat('en-US', {
			timeZone,
			hourCycle: 'h23',
			year: 'numeric',
			month: 'numeric',
			day: 'numeric',
			hour: 'numeric',
			minute: 'numeric',
			weekday: 'short'
		});
		formatters.set(timeZone, f);
	}
	const p = Object.fromEntries(f.formatToParts(instant).map((x) => [x.type, x.value]));
	const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) as Weekday;
	return {
		year: Number(p.year),
		month: Number(p.month),
		day: Number(p.day),
		weekday,
		minuteOfDay: Number(p.hour) * 60 + Number(p.minute)
	};
}

/** The instant at which a wall-clock time occurs in a time zone. */
export function zonedInstant(timeZone: string, year: number, month: number, day: number, minuteOfDay: number): number {
	const wall = Date.UTC(year, month - 1, day, 0, minuteOfDay);
	let guess = wall;
	for (let i = 0; i < 2; i++) {
		const p = partsIn(timeZone, guess);
		const shown = Date.UTC(p.year, p.month - 1, p.day, 0, p.minuteOfDay);
		guess += wall - shown;
	}
	return guess;
}

export function safeTimeZone(timeZone: string): string {
	try {
		new Intl.DateTimeFormat('en-US', { timeZone });
		return timeZone;
	} catch {
		return 'UTC';
	}
}

/**
 * For each match of the entered weekly schedule that would have fallen in the last `weeks`
 * weeks, how much leg work was done in the three days before it.
 *
 * Match dates are inferred from the recurring schedule: the app does not know whether a
 * given match was actually played.
 */
export function lookBack(
	sessions: readonly PastSession[],
	events: readonly SportEvent[],
	timeZone: string,
	now: number,
	weeks = 8
): MatchLookback[] {
	const tz = safeTimeZone(timeZone);
	const out: MatchLookback[] = [];
	const earliest = sessions.reduce((min, s) => Math.min(min, s.start), now);

	for (let back = 0; back < weeks * 7; back++) {
		const day = partsIn(tz, now - back * DAY);
		for (const event of events) {
			if (event.kind !== 'match' || event.weekday !== day.weekday) continue;
			const at = zonedInstant(tz, day.year, day.month, day.day, event.startMinute);
			// Only matches that have been played, and only where the history reaches back three days before them.
			if (at > now || at - 3 * DAY < earliest) continue;

			const legSets: [number, number, number] = [0, 0, 0];
			let insideWindow = false;
			for (const s of sessions) {
				const hoursBefore = (at - s.end) / HOUR;
				if (hoursBefore < 0 || hoursBefore >= 72 || s.legSets === 0) continue;
				legSets[Math.floor(hoursBefore / 24)] += s.legSets;
				const load = lowerLoadOf(s.legSets, s.legFailureSets);
				if ((load === 'high' && hoursBefore < 72) || (load === 'hard' && hoursBefore < 48)) insideWindow = true;
			}
			out.push({ eventId: event.id, at, legSets, insideWindow });
		}
	}
	return out.sort((a, b) => b.at - a.at);
}

/** Largest single value across the look-back, for scaling bars; never below the high-volume mark. */
export function lookbackScale(rows: readonly MatchLookback[]): number {
	return Math.max(HIGH_MIN_LEG_SETS, ...rows.flatMap((r) => r.legSets));
}

export interface Habit {
	weekday: Weekday;
	startMinute: number;
	n: number;
}

const halfHour = (minuteOfDay: number) => Math.min(23 * 60 + 30, Math.round(minuteOfDay / 30) * 30);

function mostCommon<K>(keys: readonly K[]): { key: K; n: number } | undefined {
	const counts = new Map<K, number>();
	for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
	let best: { key: K; n: number } | undefined;
	for (const [key, n] of counts) if (!best || n > best.n) best = { key, n };
	return best;
}

/**
 * When the user actually trains, read from their history: per routine, the weekday and
 * hour they usually do it; per weekday, the hour they usually lift; and their usual hour overall.
 * A habit needs at least two workouts.
 */
export function habits(
	sessions: readonly PastSession[],
	timeZone: string
): { byRoutine: Map<string, Habit>; byWeekday: Map<Weekday, number>; usualMinute: number | undefined } {
	const tz = safeTimeZone(timeZone);
	const local = sessions.map((s) => ({ ...partsIn(tz, s.start), routineId: s.routineId ?? null }));

	const byRoutine = new Map<string, Habit>();
	for (const id of new Set(local.map((l) => l.routineId))) {
		if (!id) continue;
		const mine = local.filter((l) => l.routineId === id);
		const day = mostCommon(mine.map((l) => l.weekday));
		if (!day || day.n < 2) continue;
		const hour = mostCommon(mine.filter((l) => l.weekday === day.key).map((l) => halfHour(l.minuteOfDay)));
		byRoutine.set(id, { weekday: day.key, startMinute: hour?.key ?? 18 * 60, n: day.n });
	}

	const byWeekday = new Map<Weekday, number>();
	for (let d = 0; d < 7; d++) {
		const hour = mostCommon(local.filter((l) => l.weekday === d).map((l) => halfHour(l.minuteOfDay)));
		if (hour && hour.n >= 2) byWeekday.set(d as Weekday, hour.key);
	}

	return { byRoutine, byWeekday, usualMinute: mostCommon(local.map((l) => halfHour(l.minuteOfDay)))?.key };
}

/**
 * Lifting slots suggested from when the user actually trained: weekday and start time
 * (rounded to the half hour) that occurred at least twice.
 */
export function suggestSlots(sessions: readonly PastSession[], timeZone: string, max = 6): LiftSlot[] {
	const tz = safeTimeZone(timeZone);
	const counts = new Map<string, { weekday: Weekday; startMinute: number; n: number; minutes: number }>();
	for (const s of sessions) {
		const p = partsIn(tz, s.start);
		const startMinute = Math.min(23 * 60 + 30, Math.round(p.minuteOfDay / 30) * 30);
		const key = `${p.weekday}-${startMinute}`;
		const entry = counts.get(key) ?? { weekday: p.weekday, startMinute, n: 0, minutes: 0 };
		entry.n += 1;
		entry.minutes += Math.max(15, Math.min(300, Math.round((s.end - s.start) / 60000))) || DEFAULT_LIFT_MINUTES;
		counts.set(key, entry);
	}
	const best = new Map<Weekday, { weekday: Weekday; startMinute: number; n: number; minutes: number }>();
	for (const entry of counts.values()) {
		if (entry.n < 2) continue;
		const current = best.get(entry.weekday);
		if (!current || entry.n > current.n) best.set(entry.weekday, entry);
	}
	return [...best.values()]
		.sort((a, b) => b.n - a.n)
		.slice(0, max)
		.sort((a, b) => a.weekday - b.weekday)
		.map((e) => ({
			id: `auto-${e.weekday}`,
			weekday: e.weekday,
			startMinute: e.startMinute,
			durationMinutes: Math.round(e.minutes / e.n / 5) * 5
		}));
}
