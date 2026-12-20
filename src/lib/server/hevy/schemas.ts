import { z } from 'zod';

/**
 * Shapes of the Hevy responses this app reads. Everything from Hevy is untrusted input:
 * unknown fields are dropped, and only the fields listed here ever reach the rest of the app.
 */

const id = z.union([z.string(), z.number()]).transform(String);
const text = z.string().max(2000);
const optionalNumber = z.number().nullish().transform((v) => v ?? null);

export const TokenResponse = z.object({
	access_token: z.string().min(1),
	refresh_token: z.string().min(1),
	expires_in: z.number().positive(),
	user_id: id.optional(),
	username: text.optional()
});
export type TokenResponse = z.infer<typeof TokenResponse>;

const setType = z
	.string()
	.transform((v) => (v === 'warmup' || v === 'failure' || v === 'dropset' ? v : ('normal' as const)));

export const WorkoutSet = z.object({
	type: setType,
	weight_kg: optionalNumber,
	reps: optionalNumber
});

export const Workout = z.object({
	id,
	title: text.catch(''),
	routine_id: id.nullish().transform((v) => v ?? null),
	start_time: z.iso.datetime({ offset: true }),
	end_time: z.iso.datetime({ offset: true }).nullish().transform((v) => v ?? null),
	exercises: z
		.array(
			z.object({
				title: text.catch(''),
				exercise_template_id: id,
				sets: z.array(WorkoutSet).catch([])
			})
		)
		.catch([])
});
export type Workout = z.infer<typeof Workout>;

export const RoutineSet = z.object({
	type: setType,
	weight_kg: optionalNumber,
	reps: optionalNumber,
	rep_range: z
		.object({ start: optionalNumber, end: optionalNumber })
		.nullish()
		.transform((v) => v ?? null),
	distance_meters: optionalNumber,
	duration_seconds: optionalNumber,
	custom_metric: optionalNumber
});
export type RoutineSet = z.infer<typeof RoutineSet>;

export const RoutineExercise = z.object({
	title: text.catch(''),
	exercise_template_id: id,
	superset_id: optionalNumber,
	rest_seconds: optionalNumber,
	notes: text.nullish().transform((v) => v ?? null),
	sets: z.array(RoutineSet).catch([])
});
export type RoutineExercise = z.infer<typeof RoutineExercise>;

export const Routine = z.object({
	id,
	title: text.catch(''),
	folder_id: optionalNumber,
	exercises: z.array(RoutineExercise).catch([])
});
export type Routine = z.infer<typeof Routine>;

export const RoutineFolder = z.object({ id: z.number(), title: text.catch('') });
export type RoutineFolder = z.infer<typeof RoutineFolder>;
/** Documented as the bare folder; a wrapped form is accepted too in case the live API differs. */
export const CreatedFolder = z.union([
	RoutineFolder,
	z.object({ routine_folder: RoutineFolder }).transform((r) => r.routine_folder)
]);

export const ExerciseTemplate = z.object({
	id,
	title: text.catch(''),
	primary_muscle_group: z.string().max(40).catch('other'),
	equipment: z.string().max(40).optional().catch(undefined),
	// Unknown counts as custom: personal data must never land in the cache shared by all users.
	is_custom: z.boolean().catch(true)
});
export type ExerciseTemplate = z.infer<typeof ExerciseTemplate>;

const paging = { page: z.number().catch(1), page_count: z.number().catch(1) };

export const WorkoutsPage = z.object({ ...paging, workouts: z.array(Workout) });
export const RoutinesPage = z.object({ ...paging, routines: z.array(Routine) });
export const FoldersPage = z.object({ ...paging, routine_folders: z.array(RoutineFolder) });
export const TemplatesPage = z.object({ ...paging, exercise_templates: z.array(ExerciseTemplate) });

export const CreatedRoutine = z.object({ routine: z.union([Routine, z.array(Routine).min(1).transform((a) => a[0])]) });
