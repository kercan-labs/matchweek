import { HIGH_UPPER_SETS, LIGHT_MAX_LEG_SETS, LIGHT_MAX_UPPER_SETS, lowerLoadOf, upperLoadOf } from './classify';
import {
	daysUntilEvent,
	eventEnd,
	eventStart,
	minutesUntil,
	slotEnd,
	slotStart,
	wholeHours
} from './time';
import { hoursAfter as hoursAfterEvent, JUMPS_BEFORE_RACE_HOURS, legHoursBefore, LEGS_AFTER_RIDE_HOURS, loadsLegs, noLegHoursAfter, profileOf, upperHoursAfter } from './sports';
import type { Finding, LiftSlot, RoutineProfile, SportEvent, TrimAction } from './types';

/** Hours before a match in which a leg session of this size is not placed (R1). */
export const PRE_MATCH_WINDOW_HOURS = { hard: 48, high: 72 } as const;
/** Before a competition in a sport that barely uses the legs: the day before and the day itself (R9, R10). */
export const PRE_MATCH_LOW_LEG_HOURS = 24;
/** A moderate leg session: under the high-volume line, nothing to failure. */
export const MODERATE_MAX_LEG_SETS = 7;

/** A light same-day session must end at least this long before the match (R10). */
export const SAME_DAY_MIN_GAP_HOURS = 6;

/** Hours before a practice in which a hard leg session draws a caution (R3). */
export const PRE_PRACTICE_WINDOW_HOURS = 24;

export { HIGH_UPPER_SETS };
/**
 * Upper-body sets taken to failure are kept this many hours away from a competition in a sport
 * that loads the shoulder heavily (R25): the bench-press studies show a day, two after a big session to failure.
 */
export const PRE_MATCH_UPPER_HOURS = { failure: 24, highFailure: 48 } as const;
/** A short upper-body session on the day itself ends at least this long before the start (R25): the shortest gap tested. */
export const SAME_DAY_UPPER_GAP_HOURS = 3;
/** A full one (no failure sets, under the high-volume line) ends at least this long before: a morning session six hours before a race was tested. */
export const SAME_DAY_FULL_UPPER_GAP_HOURS = 6;
/** Heavy trunk work, for sports that load the trunk heavily (R24). App default. */
export const HEAVY_TRUNK_SETS = 6;

/** Findings for one routine placed in one lifting slot, given the week's sport sessions. */
export function evaluateSession(
	slot: LiftSlot,
	profile: RoutineProfile,
	events: readonly SportEvent[]
): Finding[] {
	const findings: Finding[] = [];
	const shoulderSets = profile.shoulderSets ?? 0;
	const shoulderFailure = profile.shoulderFailureSets ?? 0;
	const upperLoad = profile.upperLoad ?? upperLoadOf(shoulderSets, shoulderFailure);
	const upperHard = upperLoad === 'hard' || upperLoad === 'high';

	let jumpsNearCourtMatch = false;
	for (const event of events) {
		const sport = profileOf(event);
		// A competition the athlete trains through is planned for like a hard practice beforehand.
		const competition = event.kind === 'match' && !event.through;
		const legs = loadsLegs(event);
		// Around running the calf carries the load, so calf work counts with the legs.
		const calves = sport.calves ? (profile.calfSets ?? 0) : 0;
		const load = calves ? lowerLoadOf(profile.legSets + calves, profile.legFailureSets) : profile.lowerLoad;
		const isHard = load === 'hard' || load === 'high';
		// Heavy: high volume, or any set to failure. A hard session that is neither is a moderate one.
		const isHeavy = load === 'high' || (isHard && profile.legFailureSets > 0);
		const first = findings.length;
		// A weekly event comes round again, so every lift is both before one and after one. A one-off
		// event happens once: a lift earlier in the week is only before it, a later one only after it.
		const once = event.date !== undefined;
		const linear = eventStart(event) - slotEnd(slot);
		const upcoming = !once || linear > 0;
		const minutesBefore = once ? linear : minutesUntil(slotEnd(slot), eventStart(event));
		const hoursBefore = upcoming ? wholeHours(minutesBefore) : Number.POSITIVE_INFINITY;
		const days = once ? event.weekday + 7 * (event.week ?? 0) - slot.weekday : daysUntilEvent(slot, event);
		const sameDay = upcoming && days === 0 && minutesBefore < 24 * 60;
		const dayBefore = upcoming && days === 1;
		const minutesAfter = once ? slotStart(slot) - eventEnd(event) : minutesUntil(eventEnd(event), slotStart(slot));

		// Before any competition, also in a sport that barely uses the legs (swimming): no hard leg
		// session the day before or on the day. The longer windows are for sports that load the legs.
		if (competition && isCourt(event) && hoursBefore < JUMPS_BEFORE_COURT_MATCH_HOURS) jumpsNearCourtMatch = true;
		if (competition) {
			if (isHard) {
				// Before a half marathon or longer the last hard leg session is three days out (R23).
				// The third day is for sports that load the legs or the jump heavily; elsewhere two days are the window.
				const heavySport = sport.legs === 3 || sport.jump >= 2;
				// The longer window is for a high-volume session or one with a set taken to failure (R1).
				const big = load === 'high' || profile.legFailureSets > 0;
				const window = legs ? Math.max(heavySport && big ? PRE_MATCH_WINDOW_HOURS.high : PRE_MATCH_WINDOW_HOURS.hard, legHoursBefore(event)) : PRE_MATCH_LOW_LEG_HOURS;
				if (sameDay) {
					findings.push({
						rule: 'R10',
						severity: 'conflict',
						code: 'hard-legs-same-day',
						eventId: event.id,
						hours: hoursBefore,
						windowHours: SAME_DAY_MIN_GAP_HOURS
					});
				} else if (legs ? hoursBefore < window : dayBefore) {
					// A sport that barely uses the legs: the day before, whatever the hour.
					findings.push({
						rule: legs ? 'R1' : 'R9',
						severity: 'conflict',
						code: 'hard-legs-before-match',
						eventId: event.id,
						hours: hoursBefore,
						windowHours: window
					});
				}
			} else if (load === 'light') {
				if (sameDay) {
					const enoughGap = hoursBefore >= SAME_DAY_MIN_GAP_HOURS;
					findings.push({
						rule: 'R10',
						severity: enoughGap ? 'caution' : 'conflict',
						code: enoughGap ? 'light-legs-same-day-ok' : 'light-legs-too-close',
						eventId: event.id,
						hours: hoursBefore,
						windowHours: SAME_DAY_MIN_GAP_HOURS
					});
				} else if (dayBefore) {
					findings.push({
						rule: 'R9',
						severity: 'note',
						code: 'day-before-light-only',
						eventId: event.id,
						hours: hoursBefore
					});
				}
			}

		}
		if (event.kind === 'match') {
			const quiet = noLegHoursAfter(event);
			if (legs && load !== 'none' && minutesAfter >= 0 && wholeHours(minutesAfter) < quiet) {
				// Right after a marathon or an ultra even a short leg session waits. Nothing trims this: it moves or it is said.
				findings.push({ rule: sport.rule, severity: 'conflict', code: 'legs-right-after-race', eventId: event.id, hours: wholeHours(minutesAfter), windowHours: quiet });
			} else if (legs && isHard && minutesAfter >= 0) {
				const hoursAfter = wholeHours(minutesAfter);
				const post = hoursAfterEvent(event);
				// Inside the first gap any hard session counts; in the longer one only a heavy one.
				if (hoursAfter < post.conflict || (hoursAfter < post.caution && isHeavy)) {
					const conflict = hoursAfter < post.conflict;
					findings.push({
						rule: sport.rule,
						severity: conflict ? 'conflict' : 'caution',
						code: 'hard-legs-after-match',
						eventId: event.id,
						hours: hoursAfter,
						windowHours: conflict ? post.conflict : post.caution
					});
				}
			}
		}
		if (!competition && !event.easy && legs && isHeavy && hoursBefore < PRE_PRACTICE_WINDOW_HOURS) {
			// A practice forgives more than a competition: a moderate session with no failure sets may come before it (R3).
			findings.push({
				rule: 'R3',
				severity: 'caution',
				code: 'hard-legs-before-practice',
				eventId: event.id,
				hours: hoursBefore,
				windowHours: PRE_PRACTICE_WINDOW_HOURS
			});
		}

		// Cycling (R27): jumps before a race, and a hard leg session in the hours after a hard ride.
		if (event.sport === 'cycling' && !event.easy) {
			if (competition && profile.jumpSets > 0 && hoursBefore < JUMPS_BEFORE_RACE_HOURS) {
				findings.push({ rule: 'R27', severity: 'caution', code: 'jumps-before-race', eventId: event.id, hours: hoursBefore, windowHours: JUMPS_BEFORE_RACE_HOURS });
			}
			const flagged = findings.slice(first).some((f) => f.code === 'hard-legs-after-match');
			if (isHard && !flagged && minutesAfter >= 0 && wholeHours(minutesAfter) < LEGS_AFTER_RIDE_HOURS) {
				findings.push({ rule: 'R27', severity: 'note', code: 'legs-soon-after-ride', eventId: event.id, hours: wholeHours(minutesAfter), windowHours: LEGS_AFTER_RIDE_HOURS });
			}
		}

		// A labelled preference, not a rule: it is not applied before a session the athlete called easy or low-key.
		if (profile.overheadSets > 0 && sameDay && sport.upper >= 2 && !event.easy && !event.through) {
			findings.push({
				rule: 'P1',
				severity: 'note',
				code: 'overhead-before-overhead-sport',
				eventId: event.id,
				hours: hoursBefore
			});
		}

		// Shoulders and arms around a competition in a sport that loads them heavily (R25, R26).
		if (competition && sport.upper === 3) {
			// Sets to failure: a day away, two after a big session or where grip carries the sport.
			const window = upperLoad === 'high' || sport.grip ? PRE_MATCH_UPPER_HOURS.highFailure : PRE_MATCH_UPPER_HOURS.failure;
			if (shoulderFailure > 0 && hoursBefore < window) {
				findings.push({ rule: 'R25', severity: 'conflict', code: 'hard-upper-before-match', eventId: event.id, hours: hoursBefore, windowHours: window });
			}
			// The day itself: a full session early in the day, a short one nearer the start, nothing right before it.
			if (sameDay && (shoulderSets >= HIGH_UPPER_SETS || (shoulderSets > LIGHT_MAX_UPPER_SETS && hoursBefore < SAME_DAY_FULL_UPPER_GAP_HOURS))) {
				findings.push({ rule: 'R25', severity: 'conflict', code: 'hard-upper-same-day', eventId: event.id, hours: hoursBefore, windowHours: SAME_DAY_FULL_UPPER_GAP_HOURS, ...(sport.grip ? { pullFirst: true } : {}) });
			} else if (sameDay && shoulderSets > 0 && hoursBefore < SAME_DAY_UPPER_GAP_HOURS) {
				findings.push({ rule: 'R25', severity: 'conflict', code: 'light-upper-too-close', eventId: event.id, hours: hoursBefore, windowHours: SAME_DAY_UPPER_GAP_HOURS, ...(sport.grip ? { pullFirst: true } : {}) });
			}
			const wait = upperHoursAfter(event);
			if (upperHard && minutesAfter >= 0 && wholeHours(minutesAfter) < wait) {
				findings.push({ rule: 'R26', severity: 'caution', code: 'hard-upper-after-match', eventId: event.id, hours: wholeHours(minutesAfter), windowHours: wait });
			}
		}

		// A hard practice the same day draws a note for a big upper-body session; an easy one nothing.
		const hardPractice = !competition && !event.easy;
		const weight = competition ? 'caution' : 'note';
		if (hardPractice && sameDay && sport.upper === 3 && shoulderSets >= HIGH_UPPER_SETS) {
			findings.push({ rule: 'R24', severity: 'note', code: 'high-upper-on-event-day', eventId: event.id, hours: hoursBefore });
		}
		if ((competition ? sameDay || dayBefore : hardPractice && sameDay) && sport.trunk === 3 && (profile.trunkSets ?? 0) >= HEAVY_TRUNK_SETS) {
			findings.push({ rule: 'R24', severity: weight, code: 'heavy-trunk-before-event', eventId: event.id, hours: hoursBefore });
		}
		if (calves) for (const f of findings.slice(first)) if (LEG_CODES.has(f.code)) f.calves = true;
	}

	// R14: the evidence is jumper's knee in volleyball and basketball, so only those weeks count.
	// Gym jumps are taken out in the two days before a match, or in a week with three or more court
	// sessions; in a lighter court week they stay, with a note.
	const court = events.filter((e) => isCourt(e) && !e.easy).length;
	if (profile.jumpSets > 0 && court > 0) {
		findings.push({ rule: 'R14', severity: jumpsNearCourtMatch || court >= BUSY_COURT_WEEK ? 'caution' : 'note', code: 'gym-jumps-in-court-week' });
	}

	return findings;
}

const isCourt = (e: SportEvent) => e.sport === 'volleyball' || e.sport === 'basketball';
/** Gym jumps are left out this close to a volleyball or basketball match (R14). App default. */
export const JUMPS_BEFORE_COURT_MATCH_HOURS = 48;
/** This many court sessions in a week count as a week that already has a lot of jumping (R14). App default. */
export const BUSY_COURT_WEEK = 3;

const LEG_CODES = new Set<string>([
	'legs-right-after-race',
	'hard-legs-before-match',
	'hard-legs-same-day',
	'hard-legs-before-practice',
	'hard-legs-after-match'
]);

/** The changes that would bring a session inside the rules, given its findings. */
export function trimsFor(profile: RoutineProfile, findings: readonly Finding[], check?: (after: RoutineProfile) => readonly Finding[]): TrimAction[] {
	const trims: TrimAction[] = [];
	const rightAfter = findings.find((f) => f.code === 'legs-right-after-race');
	if (rightAfter) {
		// In the first days after a marathon or an ultra no leg work is sent at all: every leg
		// exercise, calf work and jump leaves the session. What is left of it stays.
		trims.push({ kind: 'cap-leg-sets', to: 0, ...(rightAfter.calves ? { calves: true } : {}) });
		if (profile.legFailureSets > 0) trims.push({ kind: 'no-failure-sets' });
		if (profile.jumpSets > 0) trims.push({ kind: 'drop-jump-sets' });
	} else if (findings.some((f) => LEG_CODES.has(f.code))) {
		// Calf work counts when the finding is about a sport where it does (running).
		const calves = findings.some((f) => LEG_CODES.has(f.code) && f.calves);
		const counted = profile.legSets + (calves ? (profile.calfSets ?? 0) : 0);
		const cap = (to: number): TrimAction[] => [
			...(counted > to ? [{ kind: 'cap-leg-sets' as const, to, ...(calves ? { calves } : {}) }] : []),
			...(profile.legFailureSets > 0 ? [{ kind: 'no-failure-sets' as const }] : [])
		];
		// The smallest cut that fits: first down to a moderate session, and only if the rules still
		// object, down to a short one.
		const moderate = cap(MODERATE_MAX_LEG_SETS);
		const enough = check !== undefined && moderate.length > 0 && !check(applyTrims(profile, moderate)).some((f) => LEG_CODES.has(f.code));
		trims.push(...(enough ? moderate : cap(LIGHT_MAX_LEG_SETS)));
		// Jumps are leg work too: a session cut down to a short one does not keep its plyometrics.
		if (!enough && profile.jumpSets > 0) trims.push({ kind: 'drop-jump-sets' });
	}
	const sameDayUpper = findings.filter((f) => f.code === 'hard-upper-same-day' || f.code === 'light-upper-too-close');
	if (sameDayUpper.length && (profile.shoulderSets ?? 0) > LIGHT_MAX_UPPER_SETS) {
		// Where grip carries the sport, pulling and arm-flexor work is what goes first.
		// Six hours or more before the start the session only has to come under the high-volume line; nearer, it is a short one.
		const early = sameDayUpper.every((f) => f.code === 'hard-upper-same-day' && (f.hours ?? 0) >= SAME_DAY_FULL_UPPER_GAP_HOURS);
		trims.push({ kind: 'cap-upper-sets', to: early ? HIGH_UPPER_SETS - 1 : LIGHT_MAX_UPPER_SETS, ...(sameDayUpper.some((f) => f.pullFirst) ? { pullFirst: true } : {}) });
	} else if ((profile.shoulderFailureSets ?? 0) > 0 && findings.some((f) => f.code === 'hard-upper-before-match' || f.code === 'hard-upper-after-match')) {
		trims.push({ kind: 'no-upper-failure' });
	}
	if (findings.some((f) => (f.code === 'gym-jumps-in-court-week' && f.severity === 'caution') || f.code === 'jumps-before-race') && !trims.some((t) => t.kind === 'drop-jump-sets')) {
		trims.push({ kind: 'drop-jump-sets' });
	}
	if (findings.some((f) => f.code === 'overhead-before-overhead-sport')) {
		trims.push({ kind: 'halve-overhead-sets' });
	}
	return trims;
}

/** The profile a routine would have after the given trims. */
export function applyTrims(profile: RoutineProfile, trims: readonly TrimAction[]): RoutineProfile {
	let { legSets, legFailureSets, jumpSets, overheadSets, upperSets } = profile;
	let shoulderSets = profile.shoulderSets ?? 0;
	let shoulderFailureSets = profile.shoulderFailureSets ?? 0;
	let calfSets = profile.calfSets ?? 0;
	for (const trim of trims) {
		if (trim.kind === 'cap-leg-sets') {
			legSets = Math.min(legSets, trim.to);
			legFailureSets = Math.min(legFailureSets, legSets);
			// Calf work is accessory work: it goes first.
			if (trim.calves) calfSets = Math.min(calfSets, Math.max(0, trim.to - legSets));
		} else if (trim.kind === 'cap-upper-sets') {
			const removed = Math.max(0, shoulderSets - trim.to);
			shoulderSets -= removed;
			upperSets -= removed;
			overheadSets = Math.min(overheadSets, shoulderSets);
			shoulderFailureSets = 0;
		} else if (trim.kind === 'no-upper-failure') {
			shoulderFailureSets = 0;
		} else if (trim.kind === 'no-failure-sets') {
			legFailureSets = 0;
		} else if (trim.kind === 'drop-jump-sets') {
			jumpSets = 0;
		} else if (trim.kind === 'lighter-week') {
			legSets = Math.ceil(legSets / 2);
			legFailureSets = 0;
			jumpSets = Math.ceil(jumpSets / 2);
			overheadSets = Math.ceil(overheadSets / 2);
			shoulderSets = Math.ceil(shoulderSets / 2);
			shoulderFailureSets = 0;
			calfSets = Math.ceil(calfSets / 2);
			upperSets = Math.ceil(upperSets / 2);
		} else {
			const removed = Math.floor(overheadSets / 2);
			overheadSets -= removed;
			upperSets -= removed;
			shoulderSets = Math.max(0, shoulderSets - removed);
		}
	}
	return {
		...profile,
		legSets,
		legFailureSets,
		jumpSets,
		overheadSets,
		upperSets,
		totalSets:
			legSets + jumpSets + upperSets + calfSets + (profile.totalSets - profile.legSets - profile.jumpSets - profile.upperSets - (profile.calfSets ?? 0)),
		lowerLoad: lowerLoadOf(legSets, legFailureSets),
		...(profile.shoulderSets === undefined ? {} : { shoulderSets, shoulderFailureSets, upperLoad: upperLoadOf(shoulderSets, shoulderFailureSets) }),
		...(profile.calfSets === undefined ? {} : { calfSets })
	};
}
