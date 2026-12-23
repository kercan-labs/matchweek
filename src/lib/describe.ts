import type { Finding, LiftSlot, RuleId, SportEvent, TrimAction } from './engine/types';
import { eventLabel, profileOf } from './engine/sports';
import { dayGap } from './engine/time';
import { dayLong, t } from './i18n';
import { dayCode, sportWord } from './words';

/** The sport's name as it reads in a sentence. "Other sport" has no name to use. */
const sportName = (event: SportEvent) => (event.sport === 'other' ? '' : sportWord(event.sport));

/** Turns engine findings into the words a player would use. Pure; no markup. */

/**
 * Where a lifting day sits relative to a competition, in the words of the sport:
 * "MD-1" and "MD+1" for match sports, "race day -2" or "comp day +1" elsewhere.
 */
/** Hours as people say them: "19 h", and from three days on "5 days". */
const span = (hours: number): string => (hours >= 72 ? t`${Math.round(hours / 24)} days` : t`${hours} h`);

export function matchDayLabel(slot: Pick<LiftSlot, 'weekday'>, event: SportEvent, direction: 'before' | 'after'): string {
	const days = dayGap(slot, event, direction) ?? 0;
	const word = profileOf(event).dayWord;
	if (days === 0) return word;
	const sign = direction === 'before' ? '-' : '+';
	return word === 'MD' ? `MD${sign}${days}` : `${word} ${sign}${days}`;
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export interface Described {
	rule: RuleId;
	severity: Finding['severity'];
	headline: string;
	detail: string;
}


/** The cause of a change in plain words: "it's the day before your volleyball match". */
export function shortCause(finding: Finding, slot: LiftSlot, events: readonly SportEvent[]): string {
	const event = events.find((e) => e.id === finding.eventId);
	const what = event ? eventLabel(event, event.kind).toLowerCase() : t`sport`;
	const h = finding.hours ?? 0;
	const daysBefore = event ? (dayGap(slot, event, 'before') ?? 0) : 0;
	const before = daysBefore === 0 ? t`your ${what} is ${h} h later the same day` : daysBefore === 1 ? t`it's the day before your ${what}` : t`your ${what} is ${daysBefore} days away`;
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
		case 'hard-upper-same-day':
		case 'light-upper-too-close':
		case 'hard-upper-before-match':
		case 'jumps-before-race':
			return before;
		case 'legs-right-after-race':
		case 'hard-legs-after-match':
		case 'hard-upper-after-match':
		case 'legs-soon-after-ride':
			// Named by its day: the match on screen is often the next one, and this is about the last.
			return event ? t`it is ${span(h)} after ${dayLong(event.weekday)}'s ${what}` : t`your ${what} ended ${span(h)} earlier`;
		case 'gym-jumps-in-court-week':
			return t`your sport already has a lot of jumping this week`;
		case 'no-leg-session-in-week':
			return t`no leg session this week`;
	}
}

const AFTER_CODES: ReadonlySet<string> = new Set(['legs-right-after-race', 'hard-legs-after-match', 'hard-upper-after-match', 'legs-soon-after-ride']);
const WEEK_CODES: ReadonlySet<string> = new Set(['gym-jumps-in-court-week', 'no-leg-session-in-week']);

/**
 * Why a session left its usual day, said about that day and not about the day it is read on:
 * "Friday is 2 days before your football match", on Wednesday's card.
 */
export function movedCause(finding: Finding, from: LiftSlot, events: readonly SportEvent[]): string {
	if (WEEK_CODES.has(finding.code)) return shortCause(finding, from, events);
	const event = events.find((e) => e.id === finding.eventId);
	const what = event ? eventLabel(event, event.kind).toLowerCase() : t`sport`;
	const h = finding.hours ?? 0;
	const day = dayLong(from.weekday);
	if (AFTER_CODES.has(finding.code)) return t`on ${day} it came ${span(h)} after your ${what}`;
	const daysBefore = event ? (dayGap(from, event, 'before') ?? 0) : 0;
	if (daysBefore === 0) return t`on ${day} it was ${h} h before your ${what}`;
	return daysBefore === 1 ? t`${day} is the day before your ${what}` : t`${day} is ${daysBefore} days before your ${what}`;
}

export function describeFinding(finding: Finding, slot: LiftSlot, events: readonly SportEvent[]): Described {
	const event = events.find((e) => e.id === finding.eventId);
	const sport = event ? sportName(event) : '';
	const what = event ? eventLabel(event, event.kind).toLowerCase() : '';
	const h = finding.hours ?? 0;
	const w = finding.windowHours ?? 0;
	const before = event ? dayCode(matchDayLabel(slot, event, 'before')) : '';
	const after = event ? dayCode(matchDayLabel(slot, event, 'after')) : '';
	const base = { rule: finding.rule, severity: finding.severity };
	const hs = span(h);
	const ws = span(w);

	switch (finding.code) {
		case 'hard-legs-before-match':
			return {
				...base,
				headline: t`Hard legs ${h} h before your ${what} (${before})`,
				detail: t`A leg session this size is kept at least ${w} h away from the start. Legs are usually not back to normal for jumping and sprinting before that.`
			};
		case 'hard-legs-same-day':
			return {
				...base,
				headline: t`Hard legs ${h} h before your ${what}, on ${before}`,
				detail: t`On the day itself only a short, non-fatiguing leg session fits, finished at least ${w} h before you start.`
			};
		case 'light-legs-same-day-ok':
			return {
				...base,
				headline: t`Light legs ${h} h before your ${what}, on ${before}`,
				detail: t`Short and well short of failure, finished ${w} h or more before you play: unlikely to hurt. Do not expect a boost from it.`
			};
		case 'light-legs-too-close':
			return {
				...base,
				headline: t`Legs only ${h} h before your ${what}`,
				detail: t`Even a light leg session should end at least ${w} h before you play. Train upper body here or move the session earlier.`
			};
		case 'day-before-light-only':
			return {
				...base,
				headline: t`${before}: the day before your ${what}`,
				detail: t`Light only: a few fast, submaximal sets, nothing to failure, no new exercises.`
			};
		case 'hard-legs-before-practice':
			return {
				...base,
				headline: t`Hard legs ${h} h before ${what}`,
				detail: t`A training session is more forgiving than a competition: a moderate leg session (fewer than 8 sets, none to failure) may come before it. A bigger one inside ${w} h is cut to that.`
			};
		case 'hard-legs-after-match':
			return {
				...base,
				headline: t`Hard legs ${hs} after your ${what} (${after})`,
				detail:
					finding.severity === 'conflict'
						? sport
							? t`After ${sport} the legs get ${ws} before hard lower-body work.`
							: t`After it the legs get ${ws} before hard lower-body work.`
						: sport
							? t`Until ${ws} after ${sport} only a moderate leg session fits: fewer than 8 sets, none to failure.`
							: t`Until ${ws} after it only a moderate leg session fits: fewer than 8 sets, none to failure.`
			};
		case 'legs-right-after-race':
			return {
				...base,
				headline: t`Leg work ${hs} after your ${what} (${after})`,
				detail: t`For the first ${ws} after a race this long, strength and jump are still clearly down. No leg work is planned in that time, not even a short session: the leg exercises are left out.`
			};
		case 'jumps-before-race':
			return {
				...base,
				headline: t`Jumps ${hs} before your ${what} (${before})`,
				detail: t`Jump and plyometric sets leave the muscles sore in a way riding does not, and they lowered time-trial power two days later. They stay at least ${ws} away from a race; the strength exercises stay.`
			};
		case 'legs-soon-after-ride':
			return {
				...base,
				headline: t`Hard legs ${h} h after your ${what}`,
				detail: t`In the first ${w} h after a hard ride, expect fewer repetitions at your usual weight. Where you can, leave six hours or more between the two, or lift first.`
			};
		case 'gym-jumps-in-court-week':
			return {
				...base,
				headline: t`Gym jumps in a week that already has a lot of jumping`,
				detail: t`Your sport already loads the knees with jumps and landings. Keep gym leg work to controlled strength exercises.`
			};
		case 'overhead-before-overhead-sport':
			return {
				...base,
				headline: t`Overhead pressing on the day of your ${what}`,
				detail: t`A preference, not an evidence-based rule: no study tests it. It keeps the shoulder fresher for later in the day.`
			};
		case 'high-upper-on-event-day':
			return {
				...base,
				headline: t`A big upper-body session ${h} h before ${what}`,
				detail: t`This sport loads the shoulders and upper body heavily, and a hard session of it will find them tired. Not tested directly for a training session; said so you know.`
			};
		case 'hard-upper-same-day':
			return {
				...base,
				headline: (h ?? 0) < (w ?? 0) ? t`A full upper-body session ${h} h before your ${what}` : t`A big upper-body session on the day of your ${what}`,
				detail: `${sport ? t`${cap(sport)} loads the shoulders and arms heavily.` : t`This sport loads the shoulders and arms heavily.`} ${t`On the day itself a full upper-body session fits only when it ends at least ${w} h before you start and stays under 12 pressing and pulling sets. Otherwise it is cut to a short one: a few sets, none to failure. In the studies a session like that changed nothing measurable.`}`
			};
		case 'light-upper-too-close':
			return {
				...base,
				headline: t`Upper body only ${h} h before your ${what}`,
				detail: t`Even a short upper-body session should end at least ${w} h before you start.`
			};
		case 'hard-upper-before-match':
			return {
				...base,
				headline: t`Upper-body sets to failure ${h} h before your ${what} (${before})`,
				detail: t`Pressing and pulling taken to failure are kept ${w} h away. Stopped two or three reps short, the same session is fine: the upper body recovers faster than the legs.`
			};
		case 'hard-upper-after-match':
			return {
				...base,
				headline: t`A full upper-body session ${h} h after your ${what} (${after})`,
				detail: sport
					? t`Shoulder strength is still down after ${sport} for about ${w} h in the studies. Allowed, with nothing taken to failure; a later day is the more comfortable choice.`
					: t`Shoulder strength is still down after it for about ${w} h in the studies. Allowed, with nothing taken to failure; a later day is the more comfortable choice.`
			};
		case 'heavy-trunk-before-event':
			return {
				...base,
				headline: t`Heavy trunk work ${h} h before your ${what}`,
				detail: t`This sport loads the trunk and lower back heavily. Not tested directly; keep loaded trunk work away from the day before and the day itself.`
			};
		case 'no-leg-session-in-week':
			return {
				...base,
				headline: t`No leg strength work this week`,
				detail: t`In season, one short leg session a week at your usual weight is enough to hold strength. Zero for weeks is not.`
			};
	}
}

export function describeTrim(trim: TrimAction): string {
	switch (trim.kind) {
		case 'cap-leg-sets':
			if (trim.to <= 0) return trim.calves ? t`Leave every leg exercise, calf work included, out of this session.` : t`Leave every leg exercise out of this session.`;
			return trim.calves ? t`Cut leg work, calves included, to ${trim.to} working sets in total. Keep the weight on the bar.` : t`Cut leg work to ${trim.to} working sets in total. Keep the weight on the bar.`;
		case 'cap-upper-sets':
			return `${t`Cut pressing, pulling and arm work to ${trim.to} working sets in total, none to failure. Keep the weight. Cuff and shoulder-blade work stays.`}${trim.pullFirst ? ` ${t`Pulling and curling go first: your grip is needed later today.`}` : ''}`;
		case 'no-upper-failure':
			return t`Stop every upper-body set 2–3 reps short of failure. No set is taken out.`;
		case 'no-failure-sets':
			return t`Stop every leg set 2–3 reps short of failure.`;
		case 'drop-jump-sets':
			return t`Leave the jump and plyometric sets out of this session.`;
		case 'halve-overhead-sets':
			return t`Halve the overhead pressing sets (preference).`;
		case 'lighter-week':
			return t`About half the sets: fewer sets per exercise, the last exercises left out. Same weight, nothing to failure.`;
	}
}
