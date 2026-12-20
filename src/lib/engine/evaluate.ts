import { LIGHT_MAX_LEG_SETS, lowerLoadOf } from './classify';
import {
	daysUntilEvent,
	eventEnd,
	eventStart,
	minutesUntil,
	slotEnd,
	slotStart,
	wholeHours
} from './time';
import { hoursAfter as hoursAfterEvent, loadsLegs, profileOf } from './sports';
import type { Finding, LiftSlot, RoutineProfile, SportEvent, TrimAction } from './types';

/** Hours before a match in which a leg session of this size is not placed (R1). */
export const PRE_MATCH_WINDOW_HOURS = { hard: 48, high: 72 } as const;

/** A light same-day session must end at least this long before the match (R10). */
export const SAME_DAY_MIN_GAP_HOURS = 6;

/** Hours before a practice in which a hard leg session draws a caution (R3). */
export const PRE_PRACTICE_WINDOW_HOURS = 24;

/** A high-volume upper-body session, for sports that load the shoulder heavily (R24). App default. */
export const HIGH_UPPER_SETS = 12;
/** Heavy trunk work, for sports that load the trunk heavily (R24). App default. */
export const HEAVY_TRUNK_SETS = 6;

/** Findings for one routine placed in one lifting slot, given the week's sport sessions. */
export function evaluateSession(
	slot: LiftSlot,
	profile: RoutineProfile,
	events: readonly SportEvent[]
): Finding[] {
	const findings: Finding[] = [];
	const load = profile.lowerLoad;
	const isHard = load === 'hard' || load === 'high';

	for (const event of events) {
		const sport = profileOf(event);
		const legs = loadsLegs(event);
		// A weekly event comes round again, so every lift is both before one and after one. A one-off
		// event happens once: a lift earlier in the week is only before it, a later one only after it.
		const once = event.date !== undefined;
		const linear = eventStart(event) - slotEnd(slot);
		const upcoming = !once || linear > 0;
		const minutesBefore = once ? linear : minutesUntil(slotEnd(slot), eventStart(event));
		const hoursBefore = upcoming ? wholeHours(minutesBefore) : Number.POSITIVE_INFINITY;
		const days = once ? event.weekday - slot.weekday : daysUntilEvent(slot, event);
		const sameDay = upcoming && days === 0 && minutesBefore < 24 * 60;
		const dayBefore = upcoming && days === 1;
		const minutesAfter = once ? slotStart(slot) - eventEnd(event) : minutesUntil(eventEnd(event), slotStart(slot));

		if (event.kind === 'match' && legs) {
			if (isHard) {
				const window = PRE_MATCH_WINDOW_HOURS[load];
				if (sameDay) {
					findings.push({
						rule: 'R10',
						severity: 'conflict',
						code: 'hard-legs-same-day',
						eventId: event.id,
						hours: hoursBefore,
						windowHours: SAME_DAY_MIN_GAP_HOURS
					});
				} else if (hoursBefore < window) {
					findings.push({
						rule: 'R1',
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

			if (isHard && minutesAfter >= 0) {
				const hoursAfter = wholeHours(minutesAfter);
				const post = hoursAfterEvent(event);
				if (hoursAfter < post.caution) {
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
		} else if (event.kind !== 'match' && !event.easy && legs && isHard && hoursBefore < PRE_PRACTICE_WINDOW_HOURS) {
			findings.push({
				rule: 'R3',
				severity: 'caution',
				code: 'hard-legs-before-practice',
				eventId: event.id,
				hours: hoursBefore,
				windowHours: PRE_PRACTICE_WINDOW_HOURS
			});
		}

		if (profile.overheadSets > 0 && sameDay && sport.upper >= 2) {
			findings.push({
				rule: 'P1',
				severity: 'note',
				code: 'overhead-before-overhead-sport',
				eventId: event.id,
				hours: hoursBefore
			});
		}

		// Upper body and trunk: a competition draws a caution, a hard practice a note, an easy practice nothing.
		const hardPractice = event.kind !== 'match' && !event.easy;
		const weight = event.kind === 'match' ? 'caution' : 'note';
		if ((event.kind === 'match' || hardPractice) && sameDay && sport.upper === 3 && profile.upperSets >= HIGH_UPPER_SETS) {
			findings.push({ rule: 'R24', severity: weight, code: 'high-upper-on-event-day', eventId: event.id, hours: hoursBefore });
		}
		if ((event.kind === 'match' ? sameDay || dayBefore : hardPractice && sameDay) && sport.trunk === 3 && (profile.trunkSets ?? 0) >= HEAVY_TRUNK_SETS) {
			findings.push({ rule: 'R24', severity: weight, code: 'heavy-trunk-before-event', eventId: event.id, hours: hoursBefore });
		}
	}

	// R14: the evidence is jumper's knee in volleyball and basketball, so only those weeks count.
	if (profile.jumpSets > 0 && events.some((e) => e.sport === 'volleyball' || e.sport === 'basketball')) {
		findings.push({ rule: 'R14', severity: 'caution', code: 'gym-jumps-in-court-week' });
	}

	return findings;
}

const LEG_CODES = new Set([
	'hard-legs-before-match',
	'hard-legs-same-day',
	'hard-legs-before-practice',
	'hard-legs-after-match'
]);

/** The changes that would bring a session inside the rules, given its findings. */
export function trimsFor(profile: RoutineProfile, findings: readonly Finding[]): TrimAction[] {
	const trims: TrimAction[] = [];
	if (findings.some((f) => LEG_CODES.has(f.code))) {
		if (profile.legSets > LIGHT_MAX_LEG_SETS) {
			trims.push({ kind: 'cap-leg-sets', to: LIGHT_MAX_LEG_SETS });
		}
		if (profile.legFailureSets > 0) trims.push({ kind: 'no-failure-sets' });
	}
	if (findings.some((f) => f.code === 'gym-jumps-in-court-week')) {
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
	for (const trim of trims) {
		if (trim.kind === 'cap-leg-sets') {
			legSets = Math.min(legSets, trim.to);
			legFailureSets = Math.min(legFailureSets, legSets);
		} else if (trim.kind === 'no-failure-sets') {
			legFailureSets = 0;
		} else if (trim.kind === 'drop-jump-sets') {
			jumpSets = 0;
		} else if (trim.kind === 'lighter-week') {
			legSets = Math.ceil(legSets / 2);
			legFailureSets = 0;
			jumpSets = Math.ceil(jumpSets / 2);
			overheadSets = Math.ceil(overheadSets / 2);
			upperSets = Math.ceil(upperSets / 2);
		} else {
			const removed = Math.floor(overheadSets / 2);
			overheadSets -= removed;
			upperSets -= removed;
		}
	}
	return {
		...profile,
		legSets,
		legFailureSets,
		jumpSets,
		overheadSets,
		upperSets,
		totalSets: legSets + jumpSets + upperSets + (profile.totalSets - profile.legSets - profile.jumpSets - profile.upperSets),
		lowerLoad: lowerLoadOf(legSets, legFailureSets)
	};
}
