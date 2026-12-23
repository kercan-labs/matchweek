import { t } from '../i18n';
import { distanceRace, eventName, sportShort } from '../words';
import type { Distance, EventKind, RuleId, Sport, SportEvent } from './types';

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
	/** "MD-1" for match sports; endurance sports count days to race day, grapplers to comp day. */
	dayWord: 'MD' | 'race day' | 'comp day';
	/** The rule that carries the after-competition hours for this sport. */
	rule: RuleId;
	/** Grip and pulling carry the sport (grappling): pulling to failure is kept two days away, not one. */
	grip?: boolean;
	/** Calf work counts as leg load around this sport: in running the calf and Achilles carry the load. */
	calves?: boolean;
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
	running: { label: 'Running', legs: 3, upper: 0, trunk: 1, jump: 2, minutes: 60, competition: 'race', training: 'run', dayWord: 'race day', rule: 'R23', calves: true },
	cycling: { label: 'Cycling', legs: 2, upper: 0, trunk: 1, jump: 0, minutes: 120, competition: 'race', training: 'ride', dayWord: 'race day', rule: 'R23' },
	swimming: { label: 'Swimming', legs: 1, upper: 3, trunk: 2, jump: 1, minutes: 60, competition: 'race', training: 'swim', dayWord: 'race day', rule: 'R23' },
	grappling: { label: 'Grappling (judo, BJJ, wrestling)', legs: 2, upper: 3, trunk: 3, jump: 1, minutes: 60, competition: 'competition', training: 'sparring', dayWord: 'comp day', rule: 'R23', grip: true }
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
export function profileOf(event: Pick<SportEvent, 'sport' | 'levels' | 'name' | 'role'>): SportProfile {
	// A setter hits far less than a hitter, and a libero neither hits nor jumps at the net. Judgement: no study gives levels by position.
	if (event.sport === 'volleyball' && event.role === 'setter') return { ...SPORT_PROFILES.volleyball, upper: 2 };
	if (event.sport === 'volleyball' && event.role === 'libero') return { ...SPORT_PROFILES.volleyball, upper: 1, jump: 1 };
	if (event.sport !== 'other') return SPORT_PROFILES[event.sport];
	const l = event.levels;
	return { ...OTHER, label: event.name?.trim() || OTHER.label, legs: clampLevel(l?.legs), upper: clampLevel(l?.upper), trunk: clampLevel(l?.trunk), jump: clampLevel(l?.jump) };
}

/**
 * Race distances for runners: what the race is called, how long a recreational runner is out
 * there (used when no length is given), and how many hours the legs get before hard gym work.
 * The hours are app defaults; see "Running" in docs/evidence.md for what they are rounded from.
 */
export const DISTANCES: Record<Distance, { label: string; race: string; minutes: number; after: number }> = {
	'5k': { label: '5K', race: '5K race', minutes: 30, after: 24 },
	'10k': { label: '10K', race: '10K race', minutes: 60, after: 48 },
	half: { label: 'Half marathon', race: 'Half marathon', minutes: 125, after: 72 },
	marathon: { label: 'Marathon', race: 'Marathon', minutes: 265, after: 168 },
	ultra: { label: 'Ultra or long trail race', race: 'Ultra', minutes: 480, after: 336 }
};

/** The distance of a running race, when the runner gave one. */
export const distanceOf = (event: Pick<SportEvent, 'sport' | 'kind' | 'distance'>): Distance | undefined =>
	event.sport === 'running' && event.kind === 'match' ? event.distance : undefined;

export function minutesOf(event: SportEvent): number {
	const distance = distanceOf(event);
	return event.durationMinutes ?? (distance ? DISTANCES[distance].minutes : profileOf(event).minutes);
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
	const base = baseHoursAfter(event);
	// A second competition within a day and a half of the first: one more day (app default, on judgement).
	const extra = base.conflict > 0 ? (event.extraAfter ?? 0) : 0;
	return { conflict: base.conflict + extra, caution: base.caution + extra };
}

function baseHoursAfter(event: SportEvent): { conflict: number; caution: number } {
	// Several matches of the sport in one day count as one long one.
	const minutes = event.dayMinutes ?? minutesOf(event);
	const same = (h: number) => ({ conflict: h, caution: h });
	switch (event.sport) {
		case 'football':
			// Two days for any hard leg session; the third day only a moderate one (R5).
			return { conflict: 48, caution: 72 };
		case 'tennis':
			// Legs were back a day after a single match; singles over two and a half hours get two (R23).
			return same(!event.doubles && minutes > LONG_TENNIS_MINUTES ? 48 : 24);
		case 'fiveaside':
		case 'handball':
		case 'grappling':
			return same(48);
		case 'basketball':
			return { conflict: 24, caution: 48 };
		case 'padel':
			// A match costs the legs little; a long day of play (a long match, two matches, a tournament) gets two days (R8).
			return same(minutes > LONG_PADEL_MINUTES ? 48 : 24);
		case 'volleyball':
		case 'swimming':
			return same(24);
		case 'cycling':
			// A steady race: a day. A sprint-heavy one, or more than four hours at race effort: two (R23).
			return same(event.sprint || minutes > LONG_RIDE_MINUTES ? 48 : 24);
		case 'running': {
			// By the distance when the runner named it; otherwise by the length: up to about 10 km, a half marathon, a marathon.
			const distance = distanceOf(event) ?? (minutes <= 90 ? undefined : minutes <= 180 ? 'half' : minutes <= 360 ? 'marathon' : 'ultra');
			if (!distance) return same(24);
			// After a marathon the second week is for reduced leg work, not none (R23).
			return distance === 'marathon' ? { conflict: 168, caution: 336 } : same(DISTANCES[distance].after);
		}
		case 'other': {
			const p = profileOf(event);
			const top = Math.max(p.legs, p.jump);
			if (top === 3) return same(minutes >= 90 ? 72 : 48);
			return same(Math.max(p.legs, p.upper, p.trunk, p.jump) >= 2 ? 24 : 0);
		}
	}
}

/**
 * The longest a hard leg session must stay before a competition because of the event itself:
 * three days before a half marathon or longer (R23). 0 elsewhere, where R1's own hours decide.
 */
export function legHoursBefore(event: SportEvent): number {
	if (event.sport !== 'running' || event.kind !== 'match') return 0;
	const distance = distanceOf(event);
	const long = distance ? distance !== '5k' && distance !== '10k' : minutesOf(event) > 90;
	return long ? 72 : 0;
}

/**
 * Hours after a marathon or an ultra in which no loaded leg work is planned at all, not even a
 * short session: strength and jump are still clearly down at two days (R23). 0 elsewhere.
 */
export function noLegHoursAfter(event: SportEvent): number {
	if (event.sport !== 'running' || event.kind !== 'match') return 0;
	const distance = distanceOf(event) ?? (minutesOf(event) > 180 ? 'marathon' : undefined);
	return distance === 'marathon' || distance === 'ultra' ? 72 : 0;
}

/**
 * Hours after a competition before hard upper-body work, for sports where a study shows the
 * shoulder is still down afterwards (R26). 0 where nothing supports a wait.
 */
export function upperHoursAfter(event: SportEvent): number {
	switch (event.sport) {
		case 'tennis':
			// Singles only: the shoulder findings are from singles; doubles loads less.
			return event.doubles ? 0 : (event.dayMinutes ?? minutesOf(event)) > LONG_TENNIS_MINUTES ? 48 : 24;
		case 'swimming':
			return 24;
		case 'grappling':
			return 48;
		default:
			return 0;
	}
}

/** A second competition that starts within this many hours of the end of another adds a day afterwards. */
export const BACK_TO_BACK_HOURS = 36;
export const BACK_TO_BACK_EXTRA_HOURS = 24;

/**
 * Reads the days as they are played: two matches of a sport on one day are one long day of it
 * (a tournament), and a competition that follows another within a day and a half gets one more
 * day afterwards. Returns the same sessions with those two facts written on them.
 */
export function withDayLoad(events: readonly SportEvent[]): SportEvent[] {
	const WEEK = 7 * 1440;
	const at = (e: SportEvent) => ((e.week ?? 0) * 7 + e.weekday) * 1440 + e.startMinute;
	const matches = events.filter((e) => e.kind === 'match');
	return events.map((e) => {
		if (e.kind !== 'match') return e;
		const sameDay = matches.filter((o) => o.sport === e.sport && o.weekday === e.weekday && (o.week ?? 0) === (e.week ?? 0));
		const dayMinutes = sameDay.length > 1 ? sameDay.reduce((n, o) => n + minutesOf(o), 0) : undefined;
		const follows = matches.some((o) => {
			if (o === e || sameDay.includes(o) || !loadsLegs(o)) return false;
			let gap = at(e) - (at(o) + minutesOf(o));
			// Two weekly sessions come round every week: Sunday's is also the day before Monday's.
			if (!e.date && !o.date) gap = ((gap % WEEK) + WEEK) % WEEK;
			return gap >= 0 && gap < BACK_TO_BACK_HOURS * 60;
		});
		return { ...e, ...(dayMinutes ? { dayMinutes } : {}), ...(follows && loadsLegs(e) ? { extraAfter: BACK_TO_BACK_EXTRA_HOURS } : {}) };
	});
}

/** More padel than this in a day counts as a long day. App default: force loss grew across 45, 90 and 135 minutes of play. */
export const LONG_PADEL_MINUTES = 120;
/** A cycling race longer than this gets two days. App default, on judgement. */
export const LONG_RIDE_MINUTES = 240;
/** Before a cycling race, jump and plyometric sets stay this far out: they lowered time-trial power two days later (R27). */
export const JUMPS_BEFORE_RACE_HOURS = 72;
/** A hard leg session this soon after a hard ride is flagged: leg-press repetitions were down at 4 and 8 h (R27). */
export const LEGS_AFTER_RIDE_HOURS = 8;

/** A tennis match longer than this counts as a long one. App default, from the 3-hour matches in the studies. */
export const LONG_TENNIS_MINUTES = 150;

/** A session's name on the week: "Volleyball match", "Running race", "Ride". */
export function eventLabel(event: Pick<SportEvent, 'sport' | 'levels' | 'distance' | 'name'>, kind: EventKind): string {
	// A runner's race is "a race", not a race of running: said so in Spanish.
	if (event.sport === 'running' && kind === 'match') return event.distance ? distanceRace(event.distance) : t`Running race`;
	const p = profileOf(event);
	const word = kind === 'match' ? p.competition : p.training;
	const own = event.sport === 'other' && Boolean(event.name?.trim());
	return eventName(own ? (event.name as string).trim() : sportShort(event.sport), word, own);
}

/** Whether the leg rules apply around this session at all. */
export const loadsLegs = (event: Pick<SportEvent, 'sport' | 'levels' | 'role'>): boolean => {
	const p = profileOf(event);
	return p.legs >= 2 || p.jump >= 2;
};
