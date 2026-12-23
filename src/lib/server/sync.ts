import { estimatedMax } from '../load';
import { profileRoutine } from '../engine/classify';
import type { RoutineInput } from '../engine/types';
import type { PastSession } from '../lookback';
import { splitRoutines } from '../copies';
import { toRoutineInput } from '../week';
import type { Hevy } from './hevy/client';
import type { ExerciseTemplate, Routine, RoutineFolder, Workout } from './hevy/schemas';
import type { Store } from './store';

/** Reads a user's Hevy data through a short-lived cache, so one visit costs Hevy a handful of requests. */

const BUILTIN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOOKBACK_MS = 8 * 7 * 24 * 60 * 60 * 1000;
const MAX_SINGLE_TEMPLATE_LOOKUPS = 30;

type MuscleMap = Record<string, string>;

const parse = <T>(raw: string | undefined): T | undefined => (raw ? (JSON.parse(raw) as T) : undefined);

export class Sync {
	constructor(
		private readonly store: Store,
		private readonly hevy: Hevy,
		private readonly now: () => number = Date.now
	) {}

	async routines(userId: number): Promise<Routine[]> {
		const cached = parse<Routine[]>(this.store.getCache(userId, 'routines', this.now()));
		if (cached) return cached;
		const routines = await this.hevy.routines(userId);
		this.store.setCache(userId, 'routines', JSON.stringify(routines), this.now());
		return routines;
	}

	/** The user's own routines (inputs) apart from the copies this app created (outputs). */
	async split(userId: number) {
		return splitRoutines(await this.routines(userId), await this.folders(userId), this.store.listCopies(userId), this.store.getOutputFolder(userId));
	}

	async folders(userId: number): Promise<RoutineFolder[]> {
		const cached = parse<RoutineFolder[]>(this.store.getCache(userId, 'folders', this.now()));
		if (cached) return cached;
		const folders = await this.hevy.folders(userId);
		this.store.setCache(userId, 'folders', JSON.stringify(folders), this.now());
		return folders;
	}

	/** Workouts from the last eight weeks, newest first. */
	async recentWorkouts(userId: number): Promise<Workout[]> {
		const cached = parse<Workout[]>(this.store.getCache(userId, 'workouts', this.now()));
		if (cached) return cached;
		const workouts = await this.hevy.workoutsSince(userId, this.now() - LOOKBACK_MS);
		this.store.setCache(userId, 'workouts', JSON.stringify(workouts), this.now());
		return workouts;
	}

	/**
	 * Primary muscle group for each exercise template id.
	 * Hevy's own library is the same for everyone and is cached once for the server.
	 * A user's custom exercises are personal and stay in that user's encrypted cache.
	 */
	async muscles(userId: number, templateIds: Iterable<string>): Promise<MuscleMap> {
		let builtin = parse<MuscleMap>(this.store.getShared('templates_v2', BUILTIN_TTL_MS, this.now()));
		let custom = parse<MuscleMap>(this.store.getCache(userId, 'custom_templates_v2', this.now())) ?? {};

		if (!builtin) {
			const all = await this.hevy.templates(userId);
			builtin = {};
			custom = {};
			for (const t of all) {
				const map = t.is_custom ? custom : builtin;
				map[t.id] = t.primary_muscle_group;
				if (t.equipment) map[`eq:${t.id}`] = t.equipment;
			}
			this.store.setShared('templates_v2', JSON.stringify(builtin), this.now());
			this.store.setCache(userId, 'custom_templates_v2', JSON.stringify(custom), this.now());
		} else {
			const missing = [...new Set(templateIds)].filter((id) => !id.startsWith('eq:') && !(id in builtin!) && !(id in custom));
			let changed = false;
			for (const id of missing.slice(0, MAX_SINGLE_TEMPLATE_LOOKUPS)) {
				const t = await this.hevy.template(userId, id).catch((): ExerciseTemplate | undefined => undefined);
				custom[id] = t?.primary_muscle_group ?? 'other';
				if (t?.equipment) custom[`eq:${id}`] = t.equipment;
				changed = true;
			}
			if (changed) this.store.setCache(userId, 'custom_templates_v2', JSON.stringify(custom), this.now());
		}
		return { ...builtin, ...custom };
	}

	/** The user's routines in the shape the planner reads. */
	async routineInputs(userId: number): Promise<{ routines: Routine[]; inputs: RoutineInput[] }> {
		const routines = (await this.split(userId)).inputs;
		const ids = routines.flatMap((r) => r.exercises.map((e) => e.exercise_template_id));
		const muscles = await this.muscles(userId, ids);
		return { routines, inputs: routines.map((r) => toRoutineInput(r, muscles)) };
	}

	/** Past workouts reduced to times and leg-set counts: all the look-back needs, and all the browser gets. */
	async pastSessions(userId: number): Promise<PastSession[]> {
		const workouts = await this.recentWorkouts(userId);
		const muscles = await this.muscles(
			userId,
			workouts.flatMap((w) => w.exercises.map((e) => e.exercise_template_id))
		);
		// A workout done from a Matchweek copy counts as its owner's own routine: otherwise training
		// from the folder, as the app asks, would hide the athlete's habits from the next plan.
		const sourceOf = new Map(this.store.listCopies(userId).map((c) => [c.routineId, c.sourceId]));
		return workouts.map((w) => {
			const profile = profileRoutine({
				id: w.id,
				title: '',
				exercises: w.exercises.map((e) => ({
					title: e.title,
					primaryMuscle: muscles[e.exercise_template_id] ?? 'other',
					sets: e.sets.map((s) => ({ type: s.type, weightKg: s.weight_kg ?? null }))
				}))
			});
			const start = Date.parse(w.start_time);
			const best: Record<string, number> = {};
			for (const e of w.exercises) {
				for (const s of e.sets) {
					if (s.type === 'warmup') continue;
					const max = estimatedMax(s.weight_kg, s.reps);
					if (max !== undefined) best[e.exercise_template_id] = Math.max(best[e.exercise_template_id] ?? 0, max);
				}
			}
			return {
				start,
				end: w.end_time ? Date.parse(w.end_time) : start + 60 * 60 * 1000,
				legSets: profile.legSets,
				legFailureSets: profile.legFailureSets,
				upperSets: profile.upperSets,
				best,
				routineId: w.routine_id ? (sourceOf.get(w.routine_id) ?? w.routine_id) : w.routine_id
			};
		});
	}

	/** Drop cached Hevy data so the next read is fresh. */
	refresh(userId: number): void {
		this.store.clearCache(userId);
	}
}
