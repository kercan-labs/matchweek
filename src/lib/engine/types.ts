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
	| 'striking'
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
}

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
}

export type TrimAction =
	/** Accessory leg exercises go first; the main lifts keep two or three sets each. */
	| { kind: 'cap-leg-sets'; to: number }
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
