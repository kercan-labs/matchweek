import type { Weekday } from './engine/types';
import type { PastSession } from './lookback';
import type { Schedule } from './schedule';
import type { HevyRoutine } from './week';

/** Synthetic routines for tests, in the shape Hevy returns them. */

export const MUSCLES: Record<string, string> = {
	SQ: 'quadriceps', BSS: 'quadriceps', LEGEXT: 'quadriceps', RDL: 'hamstrings', CURL_LEG: 'hamstrings', THRUST: 'glutes',
	BRIDGE: 'glutes', BIRDDOG: 'glutes', DEADBUG: 'abdominals', PLANK: 'abdominals', CALF: 'calves',
	BENCH: 'chest', PUSHUP: 'chest', FLY: 'chest', ROW: 'upper_back', PULLDOWN: 'lats', PULLOVER: 'lats',
	OHP: 'shoulders', RAISE: 'shoulders', CURL: 'biceps', PUSHDOWN: 'triceps', SKULL: 'triceps'
};

const s = (n: number, weight_kg: number | null = 40, reps = 10) =>
	Array.from({ length: n }, () => ({ type: 'normal' as const, weight_kg, reps }));
const ex = (id: string, sets: ReturnType<typeof s>, title = id) => ({ title, exercise_template_id: id, rest_seconds: 90, sets });

export const routine = (id: string, title: string, exercises: ReturnType<typeof ex>[]): HevyRoutine => ({ id, title, exercises });

export const lower = (id: string, title: string) =>
	routine(id, title, [ex('SQ', s(3), 'Goblet Squat'), ex('BSS', s(3), 'Bulgarian Split Squat (Dumbbell)'), ex('THRUST', s(3, 80), 'Hip Thrust (Machine)'), ex('CURL_LEG', s(3), 'Seated Leg Curl (Machine)'), ex('LEGEXT', s(2), 'Leg Extension (Machine)'), ex('CALF', s(3), 'Calf Press (Machine)')]);
export const chestBack = (id: string, title: string) =>
	routine(id, title, [ex('BENCH', s(3), 'Incline Bench Press (Dumbbell)'), ex('ROW', s(3), 'Chest Supported T Bar Row'), ex('FLY', s(3), 'Chest Press (Machine)'), ex('PULLDOWN', s(3), 'Lat Pulldown (Cable)'), ex('PUSHDOWN', s(2), 'Triceps Rope Pushdown')]);
export const backShoulders = (id: string, title: string) =>
	routine(id, title, [ex('ROW', s(3), 'Seated Cable Row'), ex('PULLDOWN', s(3), 'Iso-Lateral High Row (Machine)'), ex('RAISE', s(3), 'Rear Delt Reverse Fly (Machine)'), ex('RAISE', s(3), 'Lateral Raise (Cable)'), ex('DEADBUG', s(3, 0), 'Dead Bug')]);
export const fullBody = (id: string, title: string) =>
	routine(id, title, [ex('BSS', s(3, 12), 'Bulgarian Split Squat (Dumbbell)'), ex('PUSHUP', s(4, null), 'Push Up'), ex('ROW', s(4, 10), 'Dumbbell Row'), ex('RDL', s(3, 10), 'Single Leg Romanian Deadlift (Dumbbell)'), ex('CURL', s(3, 10), 'Bicep Curl (Dumbbell)')]);
/** Upper body plus floor work that Hevy files under glutes: no leg load. */
export const upperCore = (id: string, title: string) =>
	routine(id, title, [ex('PUSHUP', s(5, null), 'Push Up'), ex('ROW', s(3, 10), 'Dumbbell Row'), ex('BENCH', s(3, 10), 'Floor Press (Dumbbell)'), ex('CURL', s(3, 10), 'Hammer Curl (Dumbbell)'), ex('BRIDGE', s(3, null), 'Single Leg Glute Bridge'), ex('BIRDDOG', s(2, null), 'Bird Dog')]);
export const armsCore = (id: string, title: string) =>
	routine(id, title, [ex('PLANK', s(3, 0), 'Side Plank'), ex('DEADBUG', s(3, 0), 'Dead Bug'), ex('CURL', s(3, 10), 'Bicep Curl (Dumbbell)'), ex('SKULL', s(3, 10), 'Skullcrusher (Dumbbell)')]);
export const push = (id: string, title: string) =>
	routine(id, title, [ex('BENCH', s(4), 'Bench Press (Barbell)'), ex('OHP', s(3), 'Shoulder Press (Dumbbell)'), ex('FLY', s(3), 'Butterfly (Pec Deck)'), ex('PUSHDOWN', s(3), 'Triceps Pushdown')]);
export const pull = (id: string, title: string) =>
	routine(id, title, [ex('PULLDOWN', s(4), 'Lat Pulldown (Cable)'), ex('ROW', s(4), 'Bent Over Row (Barbell)'), ex('CURL', s(3), 'Bicep Curl (Dumbbell)')]);

/** 5-a-side on Tuesday 21:30 and volleyball on Thursday 21:30. */
export const twoMatches: Schedule['events'] = [
	{ id: 'fives', sport: 'fiveaside', kind: 'match', weekday: 1, startMinute: 21 * 60 + 30 },
	{ id: 'volley', sport: 'volleyball', kind: 'match', weekday: 3, startMinute: 21 * 60 + 30 }
];

export const schedule = (events: Schedule['events'], days: Weekday[] = [], startMinute = 7 * 60): Schedule => ({
	events,
	slots: days.map((weekday) => ({ id: `d${weekday}`, weekday, startMinute })),
	routineIds: [],
	overrides: {},
	timeZone: 'UTC'
});

/** A workout from `routineId` on each of the last `weeks` occurrences of a weekday, at 07:00 UTC. */
export function history(routineId: string, weekday: Weekday, weeks = 4, legSets = 0, upperSets = 0): PastSession[] {
	// Monday 14 December 2026.
	const monday = Date.UTC(2026, 11, 14, 7, 0);
	return Array.from({ length: weeks }, (_, w) => {
		const start = monday + weekday * 86_400_000 - w * 7 * 86_400_000;
		return { start, end: start + 3_600_000, legSets, legFailureSets: 0, upperSets, routineId };
	});
}
