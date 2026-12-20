import { minutesOf, profileOf, type Level, type Regions } from './engine/sports';
import type { SportEvent } from './engine/types';
import { lookBack, type PastSession } from './lookback';

/**
 * Load over several weeks, from Hevy history. Rules R17–R21 in docs/evidence.md.
 *
 * Every threshold here is an app default: a cautious number chosen for the app, not a
 * limit a study validated. The ratio in R17 rests on contested research and is used only
 * as a cap on a sudden jump. Nothing in this file estimates anybody's chance of injury.
 */

const DAY = 86_400_000;
const WEEK = 7 * DAY;

/** How many completed weeks are shown and counted. */
export const HISTORY_WEEKS = 6;
/** R17: the usual week is the mean of this many weeks before the current one. */
export const BASELINE_WEEKS = 4;
/** R17: a baseline needs training in at least this many of those weeks. */
export const BASELINE_MIN_ACTIVE = 3;
/** R17: a week counts as a jump above this multiple of the usual week ... */
export const SPIKE_RATIO = 1.3;
/** ... and only when it is also at least this many sets above it. */
export const SPIKE_MIN_SETS = 4;
/** R18: this many days without leg work count as a break. */
export const LAYOFF_DAYS = 14;
/** R20: a lighter week is suggested after this many weeks in a row at the usual load or above. */
export const BLOCK_WEEKS = 5;
/** R20: or when this many exercises stay this far below their recent best for two weeks. */
export const DROP_EXERCISES = 2;
export const DROP_FRACTION = 0.05;
/** R19: hard legs inside the pre-match window in this many of the last three match weeks. */
export const REPEAT_WEEKS = 2;

/** Share of the pre-break weekly leg sets allowed in each week back, by length of the break (R18). */
export function returnSteps(daysOff: number): number[] {
	if (daysOff >= 56) return [0.4, 0.55, 0.7, 0.85];
	if (daysOff >= 28) return [0.5, 0.7, 0.85];
	return [0.6, 0.8];
}

export interface WeekLoad {
	/** Start of the 7-day window, epoch milliseconds. */
	from: number;
	legs: number;
	upper: number;
	sessions: number;
}

export interface Spike {
	planned: number;
	usual: number;
	cap: number;
}

export interface Layoff {
	daysOff: number;
	/** 1 for the first week back. */
	week: number;
	weeks: number;
	fraction: number;
	/** Weekly leg sets before the break, or the programme as written when history does not reach that far. */
	reference: number;
	fromHistory: boolean;
	cap: number;
}

export interface LoadReport {
	/** Completed 7-day windows, oldest first, ending at `now`. */
	weeks: WeekLoad[];
	/** Mean weekly leg sets over the baseline weeks, when there is enough history. */
	usualLegs?: number;
	usualUpper?: number;
	spike?: Spike;
	/** Upper-body sets well above the usual week. Reported, never trimmed: the evidence is about legs. */
	upperJump?: { planned: number; usual: number };
	layoff?: Layoff;
	/** Hard leg sessions inside the pre-match window in recent match weeks. */
	repeated?: { weeks: number; of: number };
	lighter?: { reason: 'block'; weeks: number } | { reason: 'performance'; exercises: number };
}

function windows(sessions: readonly PastSession[], now: number): WeekLoad[] {
	const out: WeekLoad[] = [];
	for (let back = HISTORY_WEEKS; back >= 1; back--) {
		const from = now - back * WEEK;
		const inside = sessions.filter((s) => s.start >= from && s.start < from + WEEK);
		out.push({
			from,
			legs: inside.reduce((n, s) => n + s.legSets, 0),
			upper: inside.reduce((n, s) => n + (s.upperSets ?? 0), 0),
			sessions: inside.length
		});
	}
	return out;
}

const mean = (values: readonly number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);

function findLayoff(sessions: readonly PastSession[], now: number, plannedLegs: number): Layoff | undefined {
	const legDays = sessions
		.filter((s) => s.legSets > 0)
		.map((s) => s.start)
		.sort((a, b) => a - b);
	// With no leg work on record there is nothing to come back to, and nothing to compare with.
	if (legDays.length === 0) return undefined;

	// The most recent break: either still running, or ended a few weeks ago.
	let breakStart: number | undefined;
	let backAt = now;
	const last = legDays[legDays.length - 1];
	if (now - last >= LAYOFF_DAYS * DAY) {
		breakStart = last;
	} else {
		for (let i = legDays.length - 1; i > 0; i--) {
			if (legDays[i] - legDays[i - 1] >= LAYOFF_DAYS * DAY) {
				breakStart = legDays[i - 1];
				backAt = legDays[i];
				break;
			}
		}
	}
	if (breakStart === undefined) return undefined;

	const daysOff = Math.floor((backAt - breakStart) / DAY);
	const steps = returnSteps(daysOff);
	const week = Math.floor((now - backAt) / WEEK) + 1;
	if (week > steps.length) return undefined;

	const before = sessions.filter((s) => s.start > breakStart - BASELINE_WEEKS * WEEK && s.start <= breakStart);
	const earliest = sessions.reduce((min, s) => Math.min(min, s.start), now);
	// Only trust the weeks before the break when the history covers all of them.
	const fromHistory = earliest <= breakStart - (BASELINE_WEEKS - 1) * WEEK;
	const reference = fromHistory ? before.reduce((n, s) => n + s.legSets, 0) / BASELINE_WEEKS : plannedLegs;
	const fraction = steps[week - 1];
	return { daysOff, week, weeks: steps.length, fraction, reference, fromHistory, cap: Math.max(1, Math.round(reference * fraction)) };
}

function performanceDrop(sessions: readonly PastSession[], now: number): number {
	const best = (from: number, to: number) => {
		const out = new Map<string, number>();
		for (const s of sessions) {
			if (s.start < from || s.start >= to || !s.best) continue;
			for (const [id, value] of Object.entries(s.best)) out.set(id, Math.max(out.get(id) ?? 0, value));
		}
		return out;
	};
	const lastWeek = best(now - WEEK, now);
	const weekBefore = best(now - 2 * WEEK, now - WEEK);
	const earlier = best(now - (2 + BASELINE_WEEKS) * WEEK, now - 2 * WEEK);
	let dropped = 0;
	for (const [id, reference] of earlier) {
		const a = lastWeek.get(id);
		const b = weekBefore.get(id);
		if (a === undefined || b === undefined) continue;
		const limit = reference * (1 - DROP_FRACTION);
		if (a <= limit && b <= limit) dropped += 1;
	}
	return dropped;
}

export function loadReport(
	sessions: readonly PastSession[],
	events: readonly SportEvent[],
	timeZone: string,
	now: number,
	planned: { legs: number; upper: number }
): LoadReport {
	const weeks = windows(sessions, now);
	const recent = weeks.slice(-BASELINE_WEEKS);
	const enough = recent.filter((w) => w.sessions > 0).length >= BASELINE_MIN_ACTIVE;
	const report: LoadReport = { weeks };

	const layoff = findLayoff(sessions, now, planned.legs);
	if (layoff) report.layoff = layoff;

	if (enough) {
		const usualLegs = mean(recent.map((w) => w.legs));
		const usualUpper = mean(recent.map((w) => w.upper));
		report.usualLegs = usualLegs;
		report.usualUpper = usualUpper;
		// A return from a break has its own steps; its weeks are not also treated as jumps.
		if (!layoff) {
			const cap = Math.max(Math.floor(usualLegs * SPIKE_RATIO), Math.ceil(usualLegs) + SPIKE_MIN_SETS);
			if (planned.legs > cap) report.spike = { planned: planned.legs, usual: usualLegs, cap };
			if (usualUpper > 0 && planned.upper > Math.max(usualUpper * SPIKE_RATIO, usualUpper + 2 * SPIKE_MIN_SETS)) {
				report.upperJump = { planned: planned.upper, usual: usualUpper };
			}
		}
	}

	// R19: the single-week rule, looked at over the last three weeks that had a match.
	const byWeek = new Map<number, boolean>();
	for (const row of lookBack(sessions, events, timeZone, now, HISTORY_WEEKS)) {
		const week = Math.floor((now - row.at) / WEEK);
		byWeek.set(week, (byWeek.get(week) ?? false) || row.insideWindow);
	}
	const lastThree = [...byWeek.entries()].sort((a, b) => a[0] - b[0]).slice(0, 3);
	const inside = lastThree.filter(([, hit]) => hit).length;
	if (lastThree.length >= REPEAT_WEEKS && inside >= REPEAT_WEEKS) report.repeated = { weeks: inside, of: lastThree.length };

	// R20: a long block with no lighter week, or lifts that keep slipping.
	if (!layoff) {
		const all = mean(weeks.map((w) => w.legs + w.upper));
		const block = weeks.slice(-BLOCK_WEEKS);
		if (all > 0 && weeks.every((w) => w.sessions > 0) && block.every((w) => w.legs + w.upper >= 0.9 * all)) {
			report.lighter = { reason: 'block', weeks: BLOCK_WEEKS };
		} else {
			const exercises = performanceDrop(sessions, now);
			if (exercises >= DROP_EXERCISES) report.lighter = { reason: 'performance', exercises };
		}
	}
	return report;
}

/**
 * The sport side of the week: sessions, minutes, and how hard the week's sport is on each region.
 * A rough estimate from the sport and its length (R21). It is shown next to the gym load and is
 * never added to it: no study supports one combined number.
 */
export function sportWeek(events: readonly SportEvent[]): { sessions: number; minutes: number; regions: Regions } {
	const regions: Regions = { legs: 0, upper: 0, trunk: 0, jump: 0 };
	let minutes = 0;
	for (const event of events) {
		const p = profileOf(event);
		minutes += minutesOf(event);
		for (const key of ['legs', 'upper', 'trunk', 'jump'] as const) regions[key] = Math.max(regions[key], p[key]) as Level;
	}
	return { sessions: events.length, minutes, regions };
}

/** Estimated one-rep maximum (Epley). Only for sets of 1–12 reps with weight on the bar. */
export function estimatedMax(weightKg: number | null | undefined, reps: number | null | undefined): number | undefined {
	if (!weightKg || !reps || weightKg <= 0 || reps < 1 || reps > 12) return undefined;
	return weightKg * (1 + reps / 30);
}
