import { isJumpExercise, isLegAccessory, isLegLoad, isOverheadExercise } from './engine/classify';
import type { RoutineSet, TrimAction } from './engine/types';

/**
 * Applies the planner's trims to a real routine. Pure: the same routine and trims
 * always give the same result, and the input is never modified.
 */

export interface TrimSet {
	type: 'warmup' | 'normal' | 'failure' | 'dropset';
	[field: string]: unknown;
}

export interface TrimExercise {
	title: string;
	exercise_template_id: string;
	sets: TrimSet[];
	[field: string]: unknown;
}

export interface ExerciseChange {
	title: string;
	change: 'removed' | 'fewer-sets' | 'no-failure' | 'unchanged';
	/** Working sets before and after. */
	before: number;
	after: number;
	/** Sets changed from failure or drop set to a normal set. */
	softened: number;
}

/** No exercise is left with a single set: it is kept at two or more, or taken out. */
const MIN_SETS = 2;
/** Main lifts are brought down to this many sets before anything else is taken from them. */
const MAIN_SETS = 3;

/** A Hevy set in the shape the classifier reads. An absent weight is unknown; null or 0 is bodyweight. */
export function engineSets(sets: readonly TrimSet[]): RoutineSet[] {
	return sets.map((s) => ({
		type: s.type,
		...(typeof s.weight_kg === 'number' || s.weight_kg === null ? { weightKg: s.weight_kg as number | null } : {})
	}));
}

const working = (sets: readonly TrimSet[]) => sets.filter((s) => s.type !== 'warmup').length;

export function trimExercises<E extends TrimExercise>(
	exercises: readonly E[],
	muscles: Readonly<Record<string, string>>,
	trims: readonly TrimAction[]
): { exercises: E[]; changes: ExerciseChange[] } {
	const cap = trims.find((t) => t.kind === 'cap-leg-sets');
	const noFailure = trims.some((t) => t.kind === 'no-failure-sets');
	const dropJumps = trims.some((t) => t.kind === 'drop-jump-sets');
	const halveOverhead = trims.some((t) => t.kind === 'halve-overhead-sets');

	const lighter = trims.some((t) => t.kind === 'lighter-week');
	// Half the sets, never fewer than two (an exercise that had one set keeps it).
	const half = (n: number) => (lighter ? Math.max(Math.min(n, MIN_SETS), Math.ceil(n / 2)) : n);

	// Cutting leg work down: accessory exercises go first and go completely, then the main
	// lifts come down to three sets, then to two, then the last main lifts go. One stays.
	const keepLegs = new Map<number, number>();
	if (cap?.kind === 'cap-leg-sets') {
		const to = Math.max(MIN_SETS, cap.to);
		const legs = exercises
			.map((e, i) => ({ i, e, muscle: muscles[e.exercise_template_id] ?? 'other' }))
			.filter(({ e, muscle }) => !isJumpExercise(e.title) && isLegLoad(e.title, muscle, engineSets(e.sets)))
			.map(({ i, e }) => ({ i, accessory: isLegAccessory(e.title), keep: half(working(e.sets)) }));
		let total = legs.reduce((n, l) => n + l.keep, 0);
		const kept = () => legs.filter((l) => l.keep > 0);
		const drop = (l: (typeof legs)[number]) => {
			total -= l.keep;
			l.keep = 0;
		};
		const lower = (floor: number) => {
			for (const l of [...kept()].reverse()) {
				while (total > to && l.keep > floor) {
					l.keep -= 1;
					total -= 1;
				}
			}
		};
		for (const l of [...legs].reverse()) if (total > to && l.accessory && kept().length > 1) drop(l);
		lower(MAIN_SETS);
		lower(MIN_SETS);
		for (const l of [...legs].reverse()) if (total > to && l.keep > 0 && kept().length > 1) drop(l);
		for (const l of legs) keepLegs.set(l.i, l.keep);
	}

	// A lighter week or a taper means about half the work (R12, R20: 40–60% fewer sets). Halving
	// with a floor of two sets cannot reach that when exercises have two or three sets, so the
	// last exercises of the session go completely until at most 60% is left. Two always stay.
	const dropWhole = new Set<number>();
	if (lighter) {
		const counts = exercises.map((e) => ({ before: working(e.sets), keep: half(working(e.sets)) }));
		const target = Math.ceil(0.6 * counts.reduce((n, c) => n + c.before, 0));
		let total = counts.reduce((n, c) => n + c.keep, 0);
		let left = counts.filter((c) => c.keep > 0).length;
		for (let i = counts.length - 1; i >= 0 && total > target && left > 2; i--) {
			if (counts[i].keep === 0) continue;
			dropWhole.add(i);
			total -= counts[i].keep;
			left -= 1;
		}
	}

	const out: E[] = [];
	const changes: ExerciseChange[] = [];

	for (const [index, exercise] of exercises.entries()) {
		const muscle = muscles[exercise.exercise_template_id] ?? 'other';
		const before = working(exercise.sets);
		const jump = isJumpExercise(exercise.title);
		const leg = isLegLoad(exercise.title, muscle, engineSets(exercise.sets));

		let keep = half(before);
		if (dropWhole.has(index)) keep = 0;
		else if (jump && dropJumps) keep = 0;
		else if (leg && keepLegs.has(index)) keep = keepLegs.get(index) as number;
		else if (halveOverhead && !lighter && isOverheadExercise(muscle, exercise.title)) {
			keep = Math.max(Math.min(before, MIN_SETS), before - Math.floor(before / 2));
		}

		if (keep === 0 && before > 0) {
			changes.push({ title: exercise.title, change: 'removed', before, after: 0, softened: 0 });
			continue;
		}

		let kept = 0;
		let softened = 0;
		const sets: TrimSet[] = [];
		for (const set of exercise.sets) {
			if (set.type === 'warmup') {
				sets.push({ ...set });
				continue;
			}
			if (kept >= keep) continue;
			kept += 1;
			if (((leg && noFailure) || lighter) && (set.type === 'failure' || set.type === 'dropset')) {
				softened += 1;
				sets.push({ ...set, type: 'normal' });
			} else {
				sets.push({ ...set });
			}
		}

		out.push({ ...exercise, sets });
		changes.push({
			title: exercise.title,
			change: keep < before ? 'fewer-sets' : softened ? 'no-failure' : 'unchanged',
			before,
			after: keep,
			softened
		});
	}
	return { exercises: out, changes };
}

export { isLegacyCopy as isOwnCopy } from './copies';
