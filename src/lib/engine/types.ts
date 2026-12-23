/** Pure domain types for the planner. No I/O, no framework imports. */

export type Sport =
	| 'football'
	| 'fiveaside'
	| 'basketball'
	| 'volleyball'
	| 'handball'
	| 'tennis'
	| 'padel'
	| 'running'
	| 'cycling'
	| 'swimming'
	| 'grappling'
	| 'other';
export type EventKind = 'match' | 'practice';

/** Weekday index, Monday = 0 … Sunday = 6. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A recurring weekly sport session, in the user's local time. */
export interface SportEvent {
	id: string;
	sport: Sport;
	kind: EventKind;
	weekday: Weekday;
	/** Minutes after local midnight. */
	startMinute: number;
	/** Optional; a per-sport default is used when absent. */
	durationMinutes?: number;
	/** For `other`: the user's own rating of each region, 0–3. */
	levels?: { legs: number; upper: number; trunk: number; jump: number };
	/** A practice the athlete calls easy: it places no limit on lifting. Practices count as hard unless said. */
	easy?: boolean;
	/** A weekly competition marked as the important one; holds until this occurrence starts (epoch ms). */
	keyUntil?: number;
	/** A one-off competition or session: its local date, YYYY-MM-DD. Absent for one that repeats every week. */
	date?: string;
	/** A one-off competition marked as the important one: lifting before it is tapered (R12). */
	key?: boolean;
	/** Tennis: doubles, which loads less than singles. */
	doubles?: boolean;
	/** A cycling race with repeated all-out efforts (criterium, track, mountain bike): the legs get two days, not one. */
	sprint?: boolean;
	/**
	 * A competition the athlete trains through (a league night, a training race). Lifting before it
	 * is planned as before a hard practice; what it costs afterwards counts in full.
	 */
	through?: boolean;
	/** Volleyball only: a setter or a libero loads the shoulder less than a hitter. Absent means hitter. */
	role?: 'setter' | 'libero';
	/** Set by the planner, never stored: minutes of the same sport's competitions on this day, when there is more than one. */
	dayMinutes?: number;
	/** Set by the planner, never stored: extra hours after this competition, because another one ended shortly before it. */
	extraAfter?: number;
	/** "Other sport" only: what the athlete calls it, used in the plan's wording. */
	name?: string;
	/** A running race: its distance. Sets the usual length and how long the legs get afterwards. */
	distance?: Distance;
	/**
	 * A one-off session outside the week being planned: whole weeks away from it (-1 last week,
	 * 1 next week). Set by the planner for the week it is working on; never stored.
	 */
	week?: number;
}

/** Race distances a runner would name. */
export type Distance = '5k' | '10k' | 'half' | 'marathon' | 'ultra';

/** A recurring weekly time the user can lift. */
export interface LiftSlot {
	id: string;
	weekday: Weekday;
	startMinute: number;
	durationMinutes?: number;
	/** Where the user trains that day. Absent means anywhere. */
	place?: Place;
}

/** Where a lifting day happens. */
export type Place = 'gym' | 'home' | 'outdoor';
/** What a routine needs: gym equipment, home equipment (dumbbells, bands) or nothing but bodyweight. */
export type Needs = 'gym' | 'home' | 'body';

export type SetType = 'warmup' | 'normal' | 'failure' | 'dropset';

export interface RoutineSet {
	type: SetType;
	/** External load. `null` or 0 means bodyweight; absent means unknown and is treated as loaded. */
	weightKg?: number | null;
}

export interface RoutineExercise {
	title: string;
	/** Hevy `primary_muscle_group`; `other` when unknown. */
	primaryMuscle: string;
	/** Hevy `equipment` of the exercise, when known. */
	equipment?: string;
	sets: RoutineSet[];
}

export interface RoutineInput {
	id: string;
	title: string;
	exercises: RoutineExercise[];
}

/**
 * How demanding a routine is for the legs.
 * - none: no working leg sets
 * - light: a few working sets, none to failure
 * - hard: a normal leg session
 * - high: high volume, or a hard session with sets to failure
 */
export type LowerLoad = 'none' | 'light' | 'hard' | 'high';

export interface RoutineProfile {
	id: string;
	title: string;
	/** What the routine needs, read from its exercises. Absent means unknown: it can go anywhere. */
	needs?: Needs;
	lowerLoad: LowerLoad;
	/** Working (non-warm-up) sets on quads, hamstrings, glutes, adductors. */
	legSets: number;
	legFailureSets: number;
	/** Working sets of jump / plyometric exercises. */
	jumpSets: number;
	/** Working sets of overhead pressing-type shoulder work. */
	overheadSets: number;
	upperSets: number;
	totalSets: number;
	/** Working sets with external load on the lower back or abdominals. */
	trunkSets?: number;
	/**
	 * Working sets on the shoulder girdle and arms: chest, back, shoulders, biceps, triceps, forearms.
	 * Rotator-cuff and scapular prehab (face pulls, external rotations) is left out: it is not load.
	 */
	shoulderSets?: number;
	shoulderFailureSets?: number;
	/** How demanding the routine is for the shoulders and arms, on the same scale as the legs. */
	upperLoad?: LowerLoad;
	/** Working sets of calf work. Counted with the legs only around running, where the calf carries the load. */
	calfSets?: number;
	/** Body areas this routine trains with six or more working sets: legs, chest, back, shoulders, arms. */
	groups?: readonly string[];
}

export type RuleId =
	| 'R1'
	| 'R2'
	| 'R3'
	| 'R5'
	| 'R6'
	| 'R7'
	| 'R12'
	| 'R8'
	| 'R9'
	| 'R10'
	| 'R11'
	| 'R13'
	| 'R14'
	| 'R15'
	| 'R17'
	| 'R18'
	| 'R19'
	| 'R20'
	| 'R23'
	| 'R24'
	| 'R25'
	| 'R26'
	| 'R27'
	| 'P1';

/**
 * conflict: the session breaks a rule as written.
 * caution: allowed, but only in the trimmed form the rule describes.
 * note: information or a labelled preference.
 */
export type Severity = 'conflict' | 'caution' | 'note';

export type FindingCode =
	| 'hard-legs-before-match'
	| 'hard-legs-same-day'
	| 'light-legs-same-day-ok'
	| 'light-legs-too-close'
	| 'day-before-light-only'
	| 'hard-legs-before-practice'
	| 'hard-legs-after-match'
	| 'gym-jumps-in-court-week'
	| 'overhead-before-overhead-sport'
	| 'high-upper-on-event-day'
	| 'legs-right-after-race'
	| 'hard-upper-same-day'
	| 'hard-upper-before-match'
	| 'light-upper-too-close'
	| 'hard-upper-after-match'
	| 'jumps-before-race'
	| 'legs-soon-after-ride'
	| 'heavy-trunk-before-event'
	| 'no-leg-session-in-week';

export interface Finding {
	rule: RuleId;
	severity: Severity;
	code: FindingCode;
	/** The sport session this finding is about, when there is one. */
	eventId?: string;
	/** Whole hours between the lift and that session (before or after). */
	hours?: number;
	/** The threshold the rule uses, in hours. */
	windowHours?: number;
	/** The leg load behind this finding includes calf work (running). */
	calves?: boolean;
	/** Set on same-day upper-body findings in a sport where grip and pulling carry the match. */
	pullFirst?: boolean;
}

export type TrimAction =
	/** Accessory leg exercises go first; the main lifts keep two or three sets each. Around running, calf work counts too. */
	| { kind: 'cap-leg-sets'; to: number; calves?: boolean }
	/** The same for the shoulders and arms: isolation work goes first, nothing is taken to failure. Prehab stays. */
	| { kind: 'cap-upper-sets'; to: number; pullFirst?: boolean }
	/** Upper-body sets stop short of failure; no set is taken out. */
	| { kind: 'no-upper-failure' }
	/** About half the working sets of every exercise, same weight, nothing to failure (R20). */
	| { kind: 'lighter-week' }
	| { kind: 'no-failure-sets' }
	| { kind: 'drop-jump-sets' }
	| { kind: 'halve-overhead-sets' };

/** A routine with the day its owner planned it for, when that is known. */
export interface PlannedRoutine extends RoutineProfile {
	/**
	 * The owner's preference, read from the routine's name or from when they usually do it.
	 * A weak hint: the routine's content and the rules always come first.
	 */
	plannedDay?: Weekday;
	/** Days since the routine was last done; used to choose what waits when days are short. */
	daysSinceDone?: number;
}

export interface Assignment {
	slotId: string;
	routineId: string;
	/** Set when the routine was planned for another weekday than the slot it got. */
	movedFrom?: Weekday;
	/** Working sets the trims take out. */
	removedSets: number;
	/** Findings for the routine as written. */
	findings: Finding[];
	/** Changes that bring the session inside the rules; empty when none are needed. */
	trims: TrimAction[];
	/** Findings that remain after the trims. */
	remaining: Finding[];
}

export interface WeekPlan {
	assignments: Assignment[];
	/** Body areas trained on two days running: [earlier slot id, later slot id, area]. */
	backToBack: [string, string, string][];
	/** Routines that did not get a slot. */
	unassigned: string[];
	/** Findings about the week as a whole. */
	weekFindings: Finding[];
	/** Weekdays where a full leg session at the user's usual hour breaks no rule. */
	openLegDays: Weekday[];
}
