import type { Distance, Sport } from './engine/types';
import { getLocale, t } from './i18n';

/**
 * The words shared by every screen: sport names, the words for a competition and a training
 * session, day labels, badges, places. Each is a function, because the language is chosen per request.
 */

const SPORT_NAMES: Record<Sport, () => string> = {
	football: () => t`Football (11-a-side)`,
	fiveaside: () => t`5-a-side / futsal`,
	basketball: () => t`Basketball`,
	volleyball: () => t`Volleyball`,
	handball: () => t`Handball`,
	tennis: () => t`Tennis`,
	padel: () => t`Padel`,
	running: () => t`Running`,
	cycling: () => t`Cycling`,
	swimming: () => t`Swimming`,
	grappling: () => t`Grappling (judo, BJJ, wrestling)`,
	other: () => t`Other sport`
};

/** The full name, as on the sport picker: "Football (11-a-side)". */
export const sportLabel = (sport: Sport): string => SPORT_NAMES[sport]();
/** The short name: "Football", "5-a-side / futsal". */
export const sportShort = (sport: Sport): string => sportLabel(sport).split(' (')[0];
/** The name inside a sentence: "football", "5-a-side". */
export const sportWord = (sport: Sport): string => sportShort(sport).split(' /')[0].toLowerCase();

const COMPETITION: Record<string, () => string> = {
	match: () => t`match`,
	race: () => t`race`,
	competition: () => t`competition`
};
/** "match", "race" or "competition", from the profile's word. */
export const competitionWord = (word: string): string => (COMPETITION[word] ?? COMPETITION.competition)();

const DISTANCE_LABEL: Record<Distance, () => string> = {
	'5k': () => t`5K`,
	'10k': () => t`10K`,
	half: () => t`Half marathon`,
	marathon: () => t`Marathon`,
	ultra: () => t`Ultra or long trail race`
};
export const distanceLabel = (distance: Distance): string => DISTANCE_LABEL[distance]();
const DISTANCE_RACE: Record<Distance, () => string> = {
	'5k': () => t`5K race`,
	'10k': () => t`10K race`,
	half: () => t`Half marathon`,
	marathon: () => t`Marathon`,
	ultra: () => t`Ultra`
};
export const distanceRace = (distance: Distance): string => DISTANCE_RACE[distance]();

/** A competition or training session by name: "Football match", "Handball practice", "Run". */
export function eventName(name: string, word: string, own: boolean): string {
	// In Spanish the sport follows the noun and takes no capital: "Partido de fútbol".
	const sport = getLocale() === 'es' && !own ? name.split(' /')[0].toLowerCase() : name;
	switch (word) {
		case 'match':
			return t`${sport} match`;
		case 'race':
			return t`${sport} race`;
		case 'competition':
			return t`${sport} competition`;
		case 'practice':
			return t`${sport} practice`;
		case 'sparring':
			return t`${sport} sparring`;
		case 'session':
			return t`${sport} session`;
		case 'run':
			return t`Run`;
		case 'ride':
			return t`Ride`;
		case 'swim':
			return t`Swim`;
		default:
			return `${name} ${word}`;
	}
}

/**
 * A day label as it is written in a routine title sent to Hevy, where space is tight:
 * "MD-1", "race day -2". The planner's own codes are English; this is the reader's version.
 */
export function dayCode(label: string): string {
	const m = /^(MD|race day|comp day) ?([+-]\d)?(?: (.+))?$/.exec(label);
	if (!m) return label;
	const [, word, offset = '', sport] = m;
	const code = word === 'MD' ? `MD${offset}` : `${word === 'race day' ? t`race day` : t`comp day`}${offset ? ` ${offset}` : ''}`;
	return sport ? `${code} ${sport}` : code;
}

/**
 * A day's place next to a competition, in plain words: "MD-1 volleyball" is "day before volleyball",
 * "race day -2" is "2 days before race".
 */
export function plainDay(label: string): string {
	const m = /^(MD|race day|comp day) ?([+-])?(\d)?(?: (.+))?$/.exec(label);
	if (!m) return label;
	const [, word, sign, n, sport] = m;
	const kind = word === 'MD' ? 'match' : word === 'race day' ? 'race' : 'comp';
	if (!sign) {
		if (sport) return kind === 'match' ? t`${sport} match day` : kind === 'race' ? t`${sport} race day` : t`${sport} comp day`;
		return kind === 'match' ? t`match day` : kind === 'race' ? t`race day` : t`comp day`;
	}
	const before = sign === '-';
	if (sport) {
		if (n === '1') return before ? t`day before ${sport}` : t`day after ${sport}`;
		return before ? t`${n} days before ${sport}` : t`${n} days after ${sport}`;
	}
	if (kind === 'match') return n === '1' ? (before ? t`day before match` : t`day after match`) : before ? t`${n} days before match` : t`${n} days after match`;
	if (kind === 'race') return n === '1' ? (before ? t`day before race` : t`day after race`) : before ? t`${n} days before race` : t`${n} days after race`;
	return n === '1' ? (before ? t`day before comp` : t`day after comp`) : before ? t`${n} days before comp` : t`${n} days after comp`;
}

export type BadgeCode = 'unchanged' | 'moved' | 'lighter' | 'moved, lighter';
const BADGE: Record<BadgeCode, () => string> = {
	unchanged: () => t`unchanged`,
	moved: () => t`moved`,
	lighter: () => t`lighter`,
	'moved, lighter': () => t`moved, lighter`
};
/** What happened to a session this week, as the badge on its card and the suffix of its copy in Hevy. */
export const badgeWord = (badge: BadgeCode): string => BADGE[badge]();

const PLACE: Record<'gym' | 'home' | 'outdoor', () => string> = { gym: () => t`Gym`, home: () => t`Home`, outdoor: () => t`Outdoor` };
export const placeWord = (place: 'gym' | 'home' | 'outdoor'): string => PLACE[place]();

/** "Untitled routine", for a routine saved without a name. */
export const untitled = (): string => t`Untitled routine`;

const GRADE_WORD: Record<string, () => string> = {
	Strong: () => t`Strong`,
	Moderate: () => t`Moderate`,
	Limited: () => t`Limited`,
	'Limited to Moderate': () => t`Limited to Moderate`,
	'Expert consensus': () => t`Expert consensus`
};
/** An evidence grade from the evidence document, in the reader's language. The document itself stays in English. */
export const gradeWord = (grade: string): string => GRADE_WORD[grade]?.() ?? grade;

const TRAINING: Record<string, () => string> = {
	practice: () => t`practice`,
	run: () => t`run`,
	ride: () => t`ride`,
	swim: () => t`swim`,
	sparring: () => t`sparring`
};
/** "practice", "run", "ride", "swim" or "sparring", from the profile's word. */
export const trainingWord = (word: string): string => (TRAINING[word] ?? TRAINING.practice)();

const A_COMPETITION: Record<string, () => string> = {
	match: () => t`a match`,
	race: () => t`a race`,
	competition: () => t`a competition`
};
/** "a match", "a race" or "a competition": with its article, which Spanish needs to agree. */
export const aCompetition = (word: string): string => (A_COMPETITION[word] ?? A_COMPETITION.competition)();
