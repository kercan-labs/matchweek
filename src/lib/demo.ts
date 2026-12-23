import { dayShort, t } from './i18n';
import type { PastSession } from './lookback';
import type { Sport } from './engine/types';
import type { Schedule } from './schedule';
import type { HevyRoutine } from './week';

/**
 * Demo data. Synthetic, written for this page: nobody's Hevy account.
 * One set of routines, named after the days they are usually done on, and a few
 * sample athletes whose sport weeks can be switched between.
 */

type Kind = 'warmup' | 'normal' | 'failure';
const sets = (working: number, weight_kg: number | null, warmup = 0, last: Kind = 'normal') => [
	...Array.from({ length: warmup }, () => ({ type: 'warmup' as const, weight_kg: weight_kg && weight_kg / 2, reps: 8 })),
	...Array.from({ length: working }, (_, i) => ({ type: i === working - 1 ? last : ('normal' as const), weight_kg, reps: 8 }))
];
const ex = (title: string, id: string, s: ReturnType<typeof sets>) => ({ title, exercise_template_id: id, rest_seconds: 120, sets: s });

export const DEMO_MUSCLES: Record<string, string> = {
	BENCH: 'chest', OHP: 'shoulders', INCLINE: 'chest', LATERAL: 'shoulders', PUSHDOWN: 'triceps',
	PULLUP: 'lats', ROW: 'upper_back', FACEPULL: 'shoulders', CURL: 'biceps',
	SQUAT: 'quadriceps', RDL: 'hamstrings', LEGPRESS: 'quadriceps', BOXJUMP: 'quadriceps', CALF: 'calves',
	SPLIT: 'quadriceps', PUSHUP: 'chest', DBROW: 'upper_back', BRIDGE: 'glutes', BIRDDOG: 'glutes', PLANK: 'abdominals'
};

export const DEMO_ROUTINES: HevyRoutine[] = [
	{
		id: 'demo-push',
		title: 'Tue · Push',
		exercises: [
			ex('Bench Press (Barbell)', 'BENCH', sets(4, 70, 2)),
			ex('Overhead Press (Dumbbell)', 'OHP', sets(3, 20)),
			ex('Incline Bench Press (Dumbbell)', 'INCLINE', sets(3, 24)),
			ex('Triceps Pushdown', 'PUSHDOWN', sets(3, 25))
		]
	},
	{
		id: 'demo-legs',
		title: 'Wed · Legs',
		exercises: [
			ex('Squat (Barbell)', 'SQUAT', sets(4, 90, 2)),
			ex('Romanian Deadlift (Barbell)', 'RDL', sets(3, 80)),
			ex('Leg Press (Machine)', 'LEGPRESS', sets(3, 160, 0, 'failure')),
			ex('Box Jump', 'BOXJUMP', sets(3, null)),
			ex('Standing Calf Raise', 'CALF', sets(3, 60))
		]
	},
	{
		id: 'demo-pull',
		title: 'Thu · Pull',
		exercises: [
			ex('Pull Up', 'PULLUP', sets(4, null)),
			ex('Bent Over Row (Barbell)', 'ROW', sets(4, 60, 1)),
			ex('Face Pull', 'FACEPULL', sets(3, 20)),
			ex('Bicep Curl (Dumbbell)', 'CURL', sets(3, 12))
		]
	},
	{
		id: 'demo-full',
		title: 'Fri · Full Body at Home',
		exercises: [
			ex('Bulgarian Split Squat (Dumbbell)', 'SPLIT', sets(3, 12)),
			ex('Push Up', 'PUSHUP', sets(4, null)),
			ex('Dumbbell Row', 'DBROW', sets(4, 12)),
			ex('Single Leg Romanian Deadlift (Dumbbell)', 'RDL', sets(3, 12))
		]
	},
	{
		id: 'demo-core',
		title: 'Sat · Arms + Core',
		exercises: [
			ex('Bicep Curl (Dumbbell)', 'CURL', sets(4, 12)),
			ex('Triceps Pushdown', 'PUSHDOWN', sets(4, 25)),
			ex('Single Leg Glute Bridge', 'BRIDGE', sets(3, null)),
			ex('Bird Dog', 'BIRDDOG', sets(2, null)),
			ex('Plank', 'PLANK', sets(3, null))
		]
	}
];

type Day = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** One athlete's week: their sport, and the days, hours and places they lift. Tuesday to Saturday at 07:00 unless said. */
const week = (events: Schedule['events'], days: readonly Day[] = [1, 2, 3, 4, 5], startMinute = 7 * 60, routineIds: string[] = []): Schedule => ({
	events,
	slots: days.map((weekday) => ({
		id: `d${weekday}`,
		weekday,
		startMinute,
		place: weekday <= 3 ? ('gym' as const) : ('home' as const)
	})),
	routineIds,
	overrides: {},
	timeZone: 'UTC',
	ready: true
});
/** Athletes who lift four days: the gym three and the home session. */
const FOUR = ['demo-push', 'demo-legs', 'demo-pull', 'demo-full'];

/** Sample athletes: the same gym programme around different sports, each on their own lifting days. */
export const DEMO_ATHLETES: { id: string; /** One of the three shown first, by the name of its sport. */ sport?: Sport; label: () => string; about: () => string; schedule: Schedule }[] = [
	{
		id: 'footballer',
		sport: 'football',
		label: () => t`Sunday league football`,
		about: () => t`Team practice on Tuesday and Thursday evening, a league match on Sunday morning. Lifts after work on Monday, Wednesday and Friday.`,
		schedule: {
			...week(
				[
					{ id: 'fp1', sport: 'football', kind: 'practice', weekday: 1, startMinute: 20 * 60 },
					{ id: 'fp2', sport: 'football', kind: 'practice', weekday: 3, startMinute: 20 * 60 },
					{ id: 'fm', sport: 'football', kind: 'match', weekday: 6, startMinute: 11 * 60 }
				],
				[0, 2, 4],
				18 * 60 + 30,
				['demo-push', 'demo-pull', 'demo-legs']
			),
			slots: ([0, 2, 4] as const).map((weekday) => ({ id: `d${weekday}`, weekday, startMinute: 18 * 60 + 30, place: 'gym' as const }))
		}
	},
	{
		id: 'padel',
		sport: 'padel',
		label: () => t`Padel tournament`,
		about: () => t`A low-key padel league match on Tuesday night and a tournament on Saturday: two matches that day. Lifts Tuesday to Friday.`,
		schedule: week(
			[
				{ id: 'pl', sport: 'padel', kind: 'match', weekday: 1, startMinute: 20 * 60, through: true },
				{ id: 'pt1', sport: 'padel', kind: 'match', weekday: 5, startMinute: 10 * 60 },
				{ id: 'pt2', sport: 'padel', kind: 'match', weekday: 5, startMinute: 13 * 60 }
			],
			[1, 2, 3, 4],
			7 * 60,
			FOUR
		)
	},
	{
		id: 'basketball',
		sport: 'basketball',
		label: () => t`Saturday basketball`,
		about: () => t`Team practice on Tuesday and Thursday evening, a league game on Saturday afternoon. Lifts before work, Tuesday to Friday.`,
		schedule: week(
			[
				{ id: 'bp1', sport: 'basketball', kind: 'practice', weekday: 1, startMinute: 20 * 60 + 30 },
				{ id: 'bp2', sport: 'basketball', kind: 'practice', weekday: 3, startMinute: 20 * 60 + 30 },
				{ id: 'bm', sport: 'basketball', kind: 'match', weekday: 5, startMinute: 18 * 60 }
			],
			[1, 2, 3, 4],
			7 * 60,
			FOUR
		)
	},
	{
		id: 'two-matches',
		label: () => t`Two match nights`,
		about: () => t`5-a-side on Tuesday night and volleyball on Thursday night. Lifts before work, Tuesday to Saturday.`,
		schedule: week([
			{ id: 'fives', sport: 'fiveaside', kind: 'match', weekday: 1, startMinute: 21 * 60 + 30 },
			{ id: 'volley', sport: 'volleyball', kind: 'match', weekday: 3, startMinute: 21 * 60 + 30 }
		])
	},
	{
		id: 'cyclist',
		label: () => t`Midweek criterium`,
		about: () => t`A criterium on Wednesday evening and a long ride on Sunday. Lifts Tuesday, Wednesday, Thursday and Saturday.`,
		schedule: week(
			[
				{ id: 'crit', sport: 'cycling', kind: 'match', weekday: 2, startMinute: 19 * 60, durationMinutes: 60, sprint: true },
				{ id: 'long', sport: 'cycling', kind: 'practice', weekday: 6, startMinute: 9 * 60, durationMinutes: 180 }
			],
			[1, 2, 3, 5],
			7 * 60,
			['demo-push', 'demo-legs', 'demo-pull', 'demo-core']
		)
	},
	{
		id: 'runner',
		label: () => t`Sunday half marathon`,
		about: () => t`Intervals on Wednesday evening and a half marathon this Sunday, marked as the main one.`,
		schedule: week([
			{ id: 'intervals', sport: 'running', kind: 'practice', weekday: 2, startMinute: 18 * 60 + 30, durationMinutes: 50 },
			{ id: 'race', sport: 'running', kind: 'match', weekday: 6, startMinute: 9 * 60, distance: 'half', date: '2027-01-10', key: true }
		])
	},
	{
		id: 'handball',
		label: () => t`Handball weekend`,
		about: () => t`Handball practice on Tuesday and Thursday, match on Saturday afternoon. Lifts Tuesday to Friday.`,
		schedule: week(
			[
				{ id: 'hp1', sport: 'handball', kind: 'practice', weekday: 1, startMinute: 19 * 60 },
				{ id: 'hp2', sport: 'handball', kind: 'practice', weekday: 3, startMinute: 19 * 60 },
				{ id: 'hm', sport: 'handball', kind: 'match', weekday: 5, startMinute: 16 * 60 }
			],
			[1, 2, 3, 4],
			7 * 60,
			FOUR
		)
	},
	{
		id: 'after-marathon',
		label: () => t`Week after a marathon`,
		about: () => t`A marathon last Sunday, an easy run on Thursday. The race is not in this week, and still decides it.`,
		schedule: week([
			{ id: 'easy', sport: 'running', kind: 'practice', weekday: 3, startMinute: 18 * 60 + 30, durationMinutes: 40, easy: true },
			{ id: 'mara', sport: 'running', kind: 'match', weekday: 6, startMinute: 9 * 60, distance: 'marathon', date: '2027-01-03' }
		])
	},
	{
		id: 'tennis',
		label: () => t`Tennis league night`,
		about: () => t`A hitting session on Tuesday and a singles league match on Thursday evening.`,
		schedule: week([
			{ id: 'hit', sport: 'tennis', kind: 'practice', weekday: 1, startMinute: 19 * 60 },
			{ id: 'league', sport: 'tennis', kind: 'match', weekday: 3, startMinute: 19 * 60 }
		])
	},
	{
		id: 'grappler',
		label: () => t`BJJ comp on Saturday`,
		about: () => t`BJJ sparring on Monday and Wednesday, a competition on Saturday morning. Lifts Tuesday to Friday.`,
		schedule: week(
			[
				{ id: 'roll1', sport: 'grappling', kind: 'practice', weekday: 0, startMinute: 19 * 60 + 30 },
				{ id: 'roll2', sport: 'grappling', kind: 'practice', weekday: 2, startMinute: 19 * 60 + 30 },
				{ id: 'comp', sport: 'grappling', kind: 'match', weekday: 5, startMinute: 11 * 60 }
			],
			[1, 2, 3, 4],
			7 * 60,
			FOUR
		)
	}
];

export const DEMO_SCHEDULE: Schedule = DEMO_ATHLETES[0].schedule;

/** A fixed "today" for the demo, so it reads the same on every visit: Monday 4 January 2027, 06:00 UTC. */
export const DEMO_NOW = Date.UTC(2027, 0, 4, 6, 0);

/**
 * Six made-up weeks of workouts before the demo's today: the leg day skipped in two of them
 * and done on Wednesday, the day before a match, in the rest.
 */
const history = (days: Record<string, number>, everyWeek = false): PastSession[] =>
	Array.from({ length: 6 }, (_, w) => {
		const monday = DEMO_NOW - (w + 1) * 7 * 86_400_000 + 3_600_000;
		const at = (routineId: string, legSets: number, upperSets: number, legFailureSets = 0): PastSession[] =>
			days[routineId] === undefined
				? []
				: [{ start: monday + days[routineId] * 86_400_000, end: monday + days[routineId] * 86_400_000 + 3_600_000, legSets, legFailureSets, upperSets, routineId }];
		const legDay = !everyWeek && (w === 1 || w === 4) ? [] : at('demo-legs', 10, 0, 1);
		return [...at('demo-push', 0, 13), ...legDay, ...at('demo-pull', 0, 14), ...at('demo-full', 4, 8), ...at('demo-core', 0, 11)];
	}).flat();

export const DEMO_SESSIONS: PastSession[] = history({ 'demo-push': 1, 'demo-legs': 2, 'demo-pull': 3, 'demo-full': 4, 'demo-core': 5 });

/** The footballer's own habit: push on Monday, pull on Wednesday, legs on Friday. */
const FOOTBALLER_DAYS: Record<string, number> = { 'demo-push': 0, 'demo-pull': 2, 'demo-legs': 4 };
const FOOTBALLER_SESSIONS = history(FOOTBALLER_DAYS, true);
/** The sample routines' names without their day, in the reader's language: they stand for the athlete's own names in Hevy. */
const ROUTINE_NAME: Record<string, () => string> = {
	'demo-push': () => t`Push`,
	'demo-legs': () => t`Legs`,
	'demo-pull': () => t`Pull`,
	'demo-full': () => t`Full Body at Home`,
	'demo-core': () => t`Arms + Core`
};
const USUAL_DAYS: Record<string, number> = { 'demo-push': 1, 'demo-legs': 2, 'demo-pull': 3, 'demo-full': 4, 'demo-core': 5 };

/** The routines a sample athlete has in Hevy: the same programme, named for their own days. */
export const demoRoutines = (id: string): HevyRoutine[] =>
	DEMO_ROUTINES.map((r) => {
		const day = (id === 'footballer' ? FOOTBALLER_DAYS[r.id] : undefined) ?? USUAL_DAYS[r.id];
		return ROUTINE_NAME[r.id] ? { ...r, title: `${dayShort(day)} · ${ROUTINE_NAME[r.id]()}` } : r;
	});

/** The workouts a sample athlete logged before the demo's today. */
export const demoSessions = (id: string): PastSession[] => (id === 'footballer' ? FOOTBALLER_SESSIONS : DEMO_SESSIONS);
