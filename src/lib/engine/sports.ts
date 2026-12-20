import type { EventKind, RuleId, Sport, SportEvent } from './types';

/**
 * How much a sport loads each body region: 0 none, 1 low, 2 moderate, 3 high.
 * The rules read these levels, never the sport's name. Levels and hours are the app's
 * synthesis of match-demand, fatigue and injury-site studies; see "Sport load profiles"
 * in docs/evidence.md for the sources and for which values rest on judgement.
 */
export type Level = 0 | 1 | 2 | 3;

export interface Regions {
	legs: Level;
	/** Shoulder and upper body: hitting, throwing, pulling, grappling. */
	upper: Level;
	/** Trunk and lower back: rotation, bracing, contact. */
	trunk: Level;
	/** Jumps, landings and sprinting. */
	jump: Level;
}

export interface SportProfile extends Regions {
	label: string;
	/** Default length of a session, minutes. */
	minutes: number;
	/** What people who do this sport call a competition and a training session. */
	competition: string;
	training: string;
	/** "MD-1" for match sports; endurance and combat sports count days to race day or fight day. */
	dayWord: 'MD' | 'race day' | 'fight day' | 'competition day';
	/** The rule that carries the after-competition hours for this sport. */
	rule: RuleId;
}

type Known = Exclude<Sport, 'other'>;

export const SPORT_PROFILES: Record<Known, SportProfile> = {
	football: { label: 'Football (11-a-side)', legs: 3, upper: 0, trunk: 1, jump: 3, minutes: 105, competition: 'match', training: 'practice', dayWord: 'MD', rule: 'R5' },
	fiveaside: { label: '5-a-side / futsal', legs: 3, upper: 0, trunk: 1, jump: 2, minutes: 60, competition: 'match', training: 'practice', dayWord: 'MD', rule: 'R5' },
	basketball: { label: 'Basketball', legs: 3, upper: 1, trunk: 1, jump: 3, minutes: 90, competition: 'match', training: 'practice', dayWord: 'MD', rule: 'R6' },
	volleyball: { label: 'Volleyball', legs: 2, upper: 3, trunk: 2, jump: 3, minutes: 90, competition: 'match', training: 'practice', dayWord: 'MD', rule: 'R7' },
	handball: { label: 'Handball', legs: 3, upper: 3, trunk: 2, jump: 3, minutes: 70, competition: 'match', training: 'practice', dayWord: 'MD', rule: 'R23' },
	tennis: { label: 'Tennis', legs: 2, upper: 3, trunk: 2, jump: 2, minutes: 90, competition: 'match', training: 'practice', dayWord: 'MD', rule: 'R23' },
	padel: { label: 'Padel', legs: 2, upper: 2, trunk: 1, jump: 1, minutes: 90, competition: 'match', training: 'practice', dayWord: 'MD', rule: 'R8' },
	running: { label: 'Running', legs: 3, upper: 0, trunk: 1, jump: 2, minutes: 60, competition: 'race', training: 'run', dayWord: 'race day', rule: 'R23' },
	cycling: { label: 'Cycling', legs: 2, upper: 0, trunk: 1, jump: 0, minutes: 120, competition: 'race', training: 'ride', dayWord: 'race day', rule: 'R23' },
	swimming: { label: 'Swimming', legs: 1, upper: 3, trunk: 2, jump: 1, minutes: 60, competition: 'race', training: 'swim', dayWord: 'race day', rule: 'R23' },
	striking: { label: 'Boxing / kickboxing', legs: 2, upper: 3, trunk: 2, jump: 1, minutes: 60, competition: 'fight', training: 'sparring', dayWord: 'fight day', rule: 'R23' },
	grappling: { label: 'Grappling (judo, BJJ, wrestling, MMA)', legs: 2, upper: 3, trunk: 3, jump: 1, minutes: 60, competition: 'competition', training: 'sparring', dayWord: 'competition day', rule: 'R23' }
};

const OTHER: Omit<SportProfile, keyof Regions> = {
	label: 'Other sport',
	minutes: 60,
	competition: 'competition',
	training: 'practice',
	dayWord: 'MD',
	rule: 'R23'
};

const clampLevel = (v: number | undefined): Level => (v === 0 || v === 1 || v === 2 || v === 3 ? v : 2);

/** The load profile of one session. For "Other sport" the user's own levels are used. */
export function profileOf(event: Pick<SportEvent, 'sport' | 'levels'>): SportProfile {
	if (event.sport !== 'other') return SPORT_PROFILES[event.sport];
	const l = event.levels;
	return { ...OTHER, legs: clampLevel(l?.legs), upper: clampLevel(l?.upper), trunk: clampLevel(l?.trunk), jump: clampLevel(l?.jump) };
}

export function minutesOf(event: SportEvent): number {
	return event.durationMinutes ?? profileOf(event).minutes;
}

/** What to call this session: "volleyball match", "running race", "cycling ride". */
export function sessionWord(event: Pick<SportEvent, 'sport' | 'levels'>, kind: EventKind): string {
	const p = profileOf(event);
	return kind === 'match' ? p.competition : p.training;
}

/**
 * Hours after a competition before hard gym work for the regions the sport loads
 * (rules R5–R8 and R23). `conflict` is the firm gap, `caution` the more comfortable one.
 * App defaults, rounded up from the recovery studies; several rest on expert judgement only.
 */
export function hoursAfter(event: SportEvent): { conflict: number; caution: number } {
	const minutes = minutesOf(event);
	const same = (h: number) => ({ conflict: h, caution: h });
	switch (event.sport) {
		case 'football':
			return same(72);
		case 'fiveaside':
		case 'handball':
		case 'tennis':
		case 'striking':
		case 'grappling':
			return same(48);
		case 'basketball':
			return { conflict: 24, caution: 48 };
		case 'volleyball':
		case 'padel':
		case 'swimming':
			return same(24);
		case 'cycling':
			return same(minutes > 240 ? 48 : 24);
		case 'running':
			// Up to about 10 km, a half marathon, a marathon.
			return same(minutes <= 90 ? 24 : minutes <= 180 ? 72 : 168);
		case 'other': {
			const p = profileOf(event);
			const top = Math.max(p.legs, p.jump);
			if (top === 3) return same(minutes >= 90 ? 72 : 48);
			return same(Math.max(p.legs, p.upper, p.trunk, p.jump) >= 2 ? 24 : 0);
		}
	}
}

/** A session's name on the week: "Volleyball match", "Running race", "Ride". */
export function eventLabel(event: Pick<SportEvent, 'sport' | 'levels'>, kind: EventKind): string {
	const p = profileOf(event);
	const word = kind === 'match' ? p.competition : p.training;
	const name = p.label.split(' (')[0];
	if (kind !== 'match' && ['run', 'ride', 'swim'].includes(word)) return word.charAt(0).toUpperCase() + word.slice(1);
	return `${name} ${word}`;
}

/** Whether the leg rules apply around this session at all. */
export const loadsLegs = (event: Pick<SportEvent, 'sport' | 'levels'>): boolean => {
	const p = profileOf(event);
	return p.legs >= 2 || p.jump >= 2;
};
