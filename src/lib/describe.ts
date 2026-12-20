import type { Finding, LiftSlot, RuleId, SportEvent, TrimAction } from './engine/types';
import { eventLabel, profileOf } from './engine/sports';
import { SPORT_LABEL } from './schedule';

/** The sport's name as it reads in a sentence. "Other sport" has no name to use. */
const sportName = (event: SportEvent) =>
	event.sport === 'other' ? '' : SPORT_LABEL[event.sport].split(' /')[0].split(' (')[0].toLowerCase();

/** Turns engine findings into the words a player would use. Pure; no markup. */

/**
 * Where a lifting day sits relative to a competition, in the words of the sport:
 * "MD-1" and "MD+1" for match sports, "race day -2" or "fight day +1" elsewhere.
 */
export function matchDayLabel(slot: LiftSlot, event: SportEvent, direction: 'before' | 'after'): string {
	const days =
		direction === 'before'
			? (((event.weekday - slot.weekday) % 7) + 7) % 7
			: (((slot.weekday - event.weekday) % 7) + 7) % 7;
	const word = profileOf(event).dayWord;
	if (days === 0) return word;
	const sign = direction === 'before' ? '-' : '+';
	return word === 'MD' ? `MD${sign}${days}` : `${word} ${sign}${days}`;
}

export interface Described {
	rule: RuleId;
	severity: Finding['severity'];
	headline: string;
	detail: string;
}


/** The cause of a change in plain words: "it's the day before your volleyball match". */
export function shortCause(finding: Finding, slot: LiftSlot, events: readonly SportEvent[]): string {
	const event = events.find((e) => e.id === finding.eventId);
	const what = event ? eventLabel(event, event.kind).toLowerCase() : 'sport';
	const h = finding.hours ?? 0;
	const daysBefore = event ? (((event.weekday - slot.weekday) % 7) + 7) % 7 : 0;
	const before = daysBefore === 0 ? `your ${what} is ${h} h later the same day` : daysBefore === 1 ? `it's the day before your ${what}` : `your ${what} is ${daysBefore} days away`;
	switch (finding.code) {
		case 'hard-legs-before-match':
		case 'light-legs-too-close':
		case 'day-before-light-only':
		case 'hard-legs-same-day':
		case 'light-legs-same-day-ok':
		case 'overhead-before-overhead-sport':
		case 'high-upper-on-event-day':
		case 'hard-legs-before-practice':
		case 'heavy-trunk-before-event':
			return before;
		case 'hard-legs-after-match':
			return `your ${what} ended ${h} h earlier`;
		case 'gym-jumps-in-court-week':
			return 'your sport already has a lot of jumping this week';
		case 'no-leg-session-in-week':
			return 'no leg session this week';
	}
}

export function describeFinding(finding: Finding, slot: LiftSlot, events: readonly SportEvent[]): Described {
	const event = events.find((e) => e.id === finding.eventId);
	const sport = event ? sportName(event) : '';
	const what = event ? eventLabel(event, event.kind).toLowerCase() : '';
	const h = finding.hours ?? 0;
	const w = finding.windowHours ?? 0;
	const before = event ? matchDayLabel(slot, event, 'before') : '';
	const after = event ? matchDayLabel(slot, event, 'after') : '';
	const base = { rule: finding.rule, severity: finding.severity };

	switch (finding.code) {
		case 'hard-legs-before-match':
			return {
				...base,
				headline: `Hard legs ${h} h before your ${what} (${before})`,
				detail: `A leg session this size is kept at least ${w} h away from the start. Legs are usually not back to normal for jumping and sprinting before that.`
			};
		case 'hard-legs-same-day':
			return {
				...base,
				headline: `Hard legs ${h} h before your ${what}, on ${before}`,
				detail: `On the day itself only a short, non-fatiguing leg session fits, finished at least ${w} h before you start.`
			};
		case 'light-legs-same-day-ok':
			return {
				...base,
				headline: `Light legs ${h} h before your ${what}, on ${before}`,
				detail: `Short and well short of failure, finished ${w} h or more before you play: unlikely to hurt. Do not expect a boost from it.`
			};
		case 'light-legs-too-close':
			return {
				...base,
				headline: `Legs only ${h} h before your ${what}`,
				detail: `Even a light leg session should end at least ${w} h before you play. Train upper body here or move the session earlier.`
			};
		case 'day-before-light-only':
			return {
				...base,
				headline: `${before}: the day before your ${what}`,
				detail: 'Light only: a few fast, submaximal sets, nothing to failure, no new exercises.'
			};
		case 'hard-legs-before-practice':
			return {
				...base,
				headline: `Hard legs ${h} h before ${what}`,
				detail: `A training session is more forgiving than a competition, but the legs can still feel heavy inside ${w} h.`
			};
		case 'hard-legs-after-match':
			return {
				...base,
				headline: `Hard legs ${h} h after your ${what} (${after})`,
				detail:
					finding.severity === 'conflict'
						? `After ${sport || 'it'} the legs get ${w} h before hard lower-body work.`
						: `Allowed, but ${w} h is the more comfortable gap after ${sport || 'it'}.`
			};
		case 'gym-jumps-in-court-week':
			return {
				...base,
				headline: 'Gym jumps in a week that already has a lot of jumping',
				detail: 'Your sport already loads the knees with jumps and landings. Keep gym leg work to controlled strength exercises.'
			};
		case 'overhead-before-overhead-sport':
			return {
				...base,
				headline: `Overhead pressing on the day of your ${what}`,
				detail: 'A preference, not an evidence-based rule: no study tests it. It keeps the shoulder fresher for later in the day.'
			};
		case 'high-upper-on-event-day':
			return {
				...base,
				headline: `A big upper-body session ${h} h before your ${what}`,
				detail: 'This sport loads the shoulders and upper body heavily. The rule applies the leg findings to the upper body and has not been tested directly; another day is the safer choice.'
			};
		case 'heavy-trunk-before-event':
			return {
				...base,
				headline: `Heavy trunk work ${h} h before your ${what}`,
				detail: 'This sport loads the trunk and lower back heavily. Not tested directly; keep loaded trunk work away from the day before and the day itself.'
			};
		case 'no-leg-session-in-week':
			return {
				...base,
				headline: 'No leg strength work this week',
				detail: 'In season, one short leg session a week at your usual weight is enough to hold strength. Zero for weeks is not.'
			};
	}
}

export function describeTrim(trim: TrimAction): string {
	switch (trim.kind) {
		case 'cap-leg-sets':
			return `Cut leg work to ${trim.to} working sets in total. Keep the weight on the bar.`;
		case 'no-failure-sets':
			return 'Stop every leg set 2–3 reps short of failure.';
		case 'drop-jump-sets':
			return 'Leave the jump and plyometric sets out this week.';
		case 'halve-overhead-sets':
			return 'Halve the overhead pressing sets (preference).';
		case 'lighter-week':
			return 'About half the sets: fewer sets per exercise, the last exercises left out. Same weight, nothing to failure.';
	}
}
