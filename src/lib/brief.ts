import { loadsLegs, profileOf } from './engine/sports';
import type { Sport } from './engine/types';

/** Hours before hard leg work after a competition, per sport, as one phrase. The numbers are the planner's own (engine/sports.ts). */
export const HOURS_AFTER: Record<Exclude<Sport, 'other'>, string> = {
	football: '48 h, and only a moderate session until 72 h',
	fiveaside: '48 h',
	basketball: '24 h, and only a moderate session until 48 h',
	volleyball: '24 h',
	handball: '48 h',
	tennis: '24 h (48 h after a singles match over 2.5 h); upper body 24 h after singles',
	padel: '24 h (48 h after more than 2 h of play in a day)',
	running: '24 h after a 5K, 48 h after a 10K, 72 h after a half marathon, 7 days after a marathon',
	cycling: '24 h (48 h after a sprint-heavy race or one over 4 h)',
	swimming: 'no wait for legs; upper body 24 h',
	grappling: '48 h, upper body too'
};

/** What the numbers for each sport rest on, in one sentence. Mirrors the caveats in docs/evidence.md. */
const HOW_SURE: Record<Sport, string> = {
	football: 'Studied in elite and semi-pro men; for recreational players the hours are an extrapolation.',
	fiveaside: 'The one recreational study measured intensity, not recovery: the 48 h is carried over from 11-a-side.',
	basketball: 'Studied in elite and competitive men, and one study in women.',
	volleyball: 'The 24 h is judgement: only blood-marker data in elite men exists, no study of jump or strength recovery.',
	handball: 'No study measures one to three days after a single match: the 48 h is judgement.',
	tennis: 'Studied in professional, collegiate and junior players, in matches of 1.5 to 3 h.',
	padel: 'The hours are estimates: nothing has been measured after players leave the court.',
	running: 'Recreational runners for the half marathon and marathon; the 10K and ultra hours are judgement.',
	cycling: 'From laboratory rides, not races: no study follows riders in the days after a real race.',
	swimming: 'Studied in competitive swimmers aged 16 to 19.',
	grappling: 'Studied in young competitive men, mostly judo; an open mat is not studied.',
	other: 'You described this sport yourself: no study has measured recovery for it.'
};

/**
 * How strong the evidence behind each sport's after-competition hours is. Written out per sport,
 * because sports that share a rule do not share its evidence: 5-a-side borrows football's hours.
 * Mirrors the strength column and the per-sport notes in docs/evidence.md.
 */
const GRADE: Record<Sport, string> = {
	football: 'Strong',
	fiveaside: 'Limited',
	basketball: 'Moderate',
	volleyball: 'Limited',
	handball: 'Limited',
	tennis: 'Limited',
	padel: 'Limited',
	running: 'Limited to Moderate',
	cycling: 'Limited',
	swimming: 'Limited',
	grappling: 'Limited',
	other: 'Expert consensus'
};

export interface SportBrief {
	sport: Sport;
	name: string;
	after: string;
	before: string;
	sure: string;
	/** The evidence grade of the sport's after-competition rule, in a word or two. */
	grade: string;
}

/** The first words of a rule's strength: "Moderate", "Limited", "Expert consensus". */
export const gradeOf = (strength: string): string => strength.split(/[;:(]| for | that /)[0].trim();

/** What Matchweek applies for one sport, in three short lines, with how sure it is. */
export function briefFor(sport: Sport): SportBrief {
	const p = profileOf({ sport });
	const word = p.competition;
	const heavy = p.legs === 3 || p.jump >= 2;
	return {
		sport,
		name: p.label.split(' (')[0],
		after: sport === 'other' ? `After a ${word}: 24 to 72 h, from the levels you set.` : `After a ${word}, hard leg work waits ${HOURS_AFTER[sport]}.`,
		before:
			sport === 'other'
				? `Before a ${word}: the same windows as the sports with those levels.`
				: !loadsLegs({ sport })
					? `Before a ${word}: no hard leg session the day before or on the day.`
					: heavy
						? `Before a ${word}: no hard leg session within 48 h, or 72 h for a high-volume one.`
						: `Before a ${word}: no hard leg session within 48 h.`,
		sure: HOW_SURE[sport],
		grade: GRADE[sport]
	};
}
