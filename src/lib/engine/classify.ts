import type { LowerLoad, Needs, Place, RoutineInput, RoutineProfile, RoutineSet } from './types';

/**
 * Muscle groups whose working sets count as leg load for match-day freshness.
 * Calves and abductors are left out: the recovery studies behind the rules use
 * squat-type work, and isolation work for those groups is not comparable.
 */
const LEG_MUSCLES = new Set(['quadriceps', 'hamstrings', 'glutes', 'adductors']);

const NON_UPPER = new Set([...LEG_MUSCLES, 'calves', 'abductors', 'cardio', 'full_body', 'other']);

const JUMP_PATTERN = /\b(jump|jumps|plyo|plyometric|bound|bounds|bounding|hop|hops|depth drop)\b/i;
const OVERHEAD_PATTERN = /\b(overhead|press|push press|jerk|snatch|handstand)\b/i;

/**
 * Floor-based activation, core and mobility drills. Hevy files several of them under
 * glutes or hamstrings, but they are not the squat-type work the recovery studies used.
 */
const ACTIVATION_PATTERN =
	/\b(bird dog|dead bug|clamshell|clam shell|fire hydrant|donkey kick|stretch|mobility|plank|pallof|foam roll|hip circle|monster walk|band walk)/i;

export const isLegMuscle = (muscle: string): boolean => LEG_MUSCLES.has(muscle);

/** Muscle groups of the shoulder girdle and arms: what hitting, throwing, pulling and gripping sports load. */
const SHOULDER_MUSCLES = new Set(['chest', 'lats', 'upper_back', 'traps', 'shoulders', 'biceps', 'triceps', 'forearms']);

/**
 * Rotator-cuff and scapular prehab. Light by design and the one thing shoulder-prevention trials
 * ask for (R15), so it is never counted as upper-body load and never cut.
 */
const CUFF_PATTERN = /external rotation|internal rotation|face pull|y[- ]?t[- ]?w|pull[- ]?apart|scap|cuff|band dislocat/i;
export const isCuffWork = (title: string): boolean => CUFF_PATTERN.test(title);

/** Whether an exercise counts toward shoulder and arm load before a competition in a sport that loads them. */
export function isShoulderLoad(title: string, muscle: string): boolean {
	return SHOULDER_MUSCLES.has(muscle) && !CUFF_PATTERN.test(title) && !ACTIVATION_PATTERN.test(title);
}

/** Calf work. Left out of leg load in general (see LEG_MUSCLES), counted around running. */
export const isCalfWork = (title: string, muscle: string): boolean => muscle === 'calves' && !JUMP_PATTERN.test(title) && !ACTIVATION_PATTERN.test(title);

/** App defaults, like the leg thresholds: an upper-body session is light up to this many working sets with none to failure. */
export const LIGHT_MAX_UPPER_SETS = 6;
/** ... and high-volume from this many. */
export const HIGH_UPPER_SETS = 12;

export function upperLoadOf(sets: number, failureSets: number): LowerLoad {
	if (sets === 0) return 'none';
	if (sets >= HIGH_UPPER_SETS) return 'high';
	if (failureSets > 0) return sets > LIGHT_MAX_UPPER_SETS ? 'high' : 'hard';
	return sets <= LIGHT_MAX_UPPER_SETS ? 'light' : 'hard';
}

/**
 * Whether an exercise counts toward leg load for match-day freshness.
 * Not counted: jumps (tracked separately), activation and core drills, and glute work done
 * with bodyweight only, such as a floor glute bridge. Bodyweight squats, lunges and
 * hamstring curls still count.
 */
export function isLegLoad(title: string, muscle: string, sets: readonly RoutineSet[]): boolean {
	if (!LEG_MUSCLES.has(muscle) || JUMP_PATTERN.test(title) || ACTIVATION_PATTERN.test(title)) return false;
	if (muscle === 'glutes') {
		const working = sets.filter((s) => s.type !== 'warmup');
		if (working.length > 0 && working.every((s) => s.weightKg === null || s.weightKg === 0)) return false;
	}
	return true;
}
export const isJumpExercise = (title: string): boolean => JUMP_PATTERN.test(title);
export const isOverheadExercise = (muscle: string, title: string): boolean =>
	muscle === 'shoulders' && OVERHEAD_PATTERN.test(title);

/** App defaults, not values taken from a paper. See docs/evidence.md, R1 and R10. */
export const LIGHT_MAX_LEG_SETS = 4;
export const HIGH_MIN_LEG_SETS = 8;

export function lowerLoadOf(legSets: number, legFailureSets: number): LowerLoad {
	if (legSets === 0) return 'none';
	if (legSets >= HIGH_MIN_LEG_SETS) return 'high';
	if (legFailureSets > 0) return legSets > LIGHT_MAX_LEG_SETS ? 'high' : 'hard';
	return legSets <= LIGHT_MAX_LEG_SETS ? 'light' : 'hard';
}

const AREA: Record<string, string> = {
	chest: 'chest',
	lats: 'back',
	upper_back: 'back',
	lower_back: 'back',
	traps: 'back',
	shoulders: 'shoulders',
	biceps: 'arms',
	triceps: 'arms',
	forearms: 'arms'
};

const GYM_EQUIPMENT = new Set(['barbell', 'machine', 'plate']);
const HOME_EQUIPMENT = new Set(['dumbbell', 'kettlebell', 'resistance_band', 'suspension']);
/** Names that give gym equipment away when Hevy's own field does not (custom exercises). */
const GYM_TITLE = /\b(machine|barbell|cable|smith|pulldown|pec deck|t[- ]bar|leg press|hack squat|rope|ez bar|trap bar|landmine|sled|plate loaded|assisted)\b/i;
const HOME_TITLE = /\b(dumbbell|kettlebell|band|trx|suspension)\b/i;

/** What one exercise needs: a gym, equipment people keep at home, or nothing. */
export function needsOf(title: string, equipment?: string): Needs {
	const kind = (equipment ?? '').toLowerCase();
	if (GYM_EQUIPMENT.has(kind) || GYM_TITLE.test(title)) return 'gym';
	if (HOME_EQUIPMENT.has(kind) || HOME_TITLE.test(title)) return 'home';
	return 'body';
}

/** Whether a routine can be done where a lifting day takes place. */
export function fitsPlace(needs: Needs | undefined, place: Place | undefined, hasHomeDays: boolean): boolean {
	if (!needs || !place) return true;
	if (place === 'gym') return needs === 'gym' || !hasHomeDays;
	if (place === 'home') return needs !== 'gym';
	return needs === 'body';
}

/** Single-joint leg accessories: the first to go when a leg session is cut down. */
const LEG_ACCESSORY = /\b(extension|curl|calf|raise|adduct|abduct|kickback|clamshell)/i;
export const isLegAccessory = (title: string): boolean => LEG_ACCESSORY.test(title) && !/nordic/i.test(title);

/** Single-joint upper-body work: the first to go when an upper-body session is cut down. Presses, rows and pulls stay longest. */
const UPPER_ACCESSORY = /\b(curl|pushdown|push down|extension|raise|fly|flye|kickback|skull|shrug|pullover|pec deck|butterfly|crossover)/i;
export const isUpperAccessory = (title: string, muscle: string): boolean =>
	UPPER_ACCESSORY.test(title) || muscle === 'biceps' || muscle === 'triceps' || muscle === 'forearms';

/** A body area counts as trained by a routine from this many working sets. */
export const AREA_MIN_SETS = 6;

export function profileRoutine(routine: RoutineInput): RoutineProfile {
	const areaSets = new Map<string, number>();
	const addArea = (area: string | undefined, n: number) => area && areaSets.set(area, (areaSets.get(area) ?? 0) + n);
	let legSets = 0;
	let legFailureSets = 0;
	let jumpSets = 0;
	let overheadSets = 0;
	let upperSets = 0;
	let totalSets = 0;
	let trunkSets = 0;
	let shoulderSets = 0;
	let shoulderFailureSets = 0;
	let calfSets = 0;
	let needs: Needs = 'body';

	for (const exercise of routine.exercises) {
		const own = needsOf(exercise.title, exercise.equipment);
		if (own === 'gym' || (own === 'home' && needs === 'body')) needs = own;
		const working = exercise.sets.filter((s) => s.type !== 'warmup');
		const count = working.length;
		if (count === 0) continue;
		totalSets += count;

		const muscle = exercise.primaryMuscle;
		const isJump = JUMP_PATTERN.test(exercise.title);

		if (isJump) {
			jumpSets += count;
			continue;
		}
		if (isLegLoad(exercise.title, muscle, exercise.sets)) {
			legSets += count;
			addArea('legs', count);
			legFailureSets += working.filter((s) => s.type === 'failure' || s.type === 'dropset').length;
			continue;
		}
		if ((muscle === 'lower_back' || muscle === 'abdominals') && !ACTIVATION_PATTERN.test(exercise.title)) {
			trunkSets += working.filter((s) => s.weightKg === undefined || (s.weightKg !== null && s.weightKg > 0)).length;
		}
		if (isCalfWork(exercise.title, muscle)) calfSets += count;
		if (isShoulderLoad(exercise.title, muscle)) {
			shoulderSets += count;
			shoulderFailureSets += working.filter((s) => s.type === 'failure' || s.type === 'dropset').length;
		}
		if (!NON_UPPER.has(muscle)) {
			upperSets += count;
			addArea(AREA[muscle], count);
			if (muscle === 'shoulders' && OVERHEAD_PATTERN.test(exercise.title)) overheadSets += count;
		}
	}

	return {
		id: routine.id,
		title: routine.title,
		needs,
		lowerLoad: lowerLoadOf(legSets, legFailureSets),
		legSets,
		legFailureSets,
		jumpSets,
		overheadSets,
		upperSets,
		totalSets,
		trunkSets,
		shoulderSets,
		shoulderFailureSets,
		upperLoad: upperLoadOf(shoulderSets, shoulderFailureSets),
		calfSets,
		groups: [...areaSets].filter(([, n]) => n >= AREA_MIN_SETS).map(([area]) => area)
	};
}
