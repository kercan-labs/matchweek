import { z } from 'zod';
import { profileOf } from './engine/sports';
import type { LiftSlot, LowerLoad, Needs, SportEvent, Weekday } from './engine/types';

/** The week a user enters: when they play and when they can lift. Shared by browser and server. */

const weekday = z
	.number()
	.int()
	.min(0)
	.max(6)
	.transform((v) => v as Weekday);
const minute = z.number().int().min(0).max(24 * 60 - 1);
const id = z.string().min(1).max(40).regex(/^[\w-]+$/);

export const SPORTS = [
	'football',
	'fiveaside',
	'basketball',
	'volleyball',
	'handball',
	'tennis',
	'padel',
	'running',
	'cycling',
	'swimming',
	'striking',
	'grappling',
	'other'
] as const;

const level = z.number().int().min(0).max(3);

export const ScheduleSchema = z.object({
	events: z
		.array(
			z.object({
				id,
				sport: z.enum(SPORTS),
				kind: z.enum(['match', 'practice']),
				weekday,
				startMinute: minute,
				durationMinutes: z.number().int().min(15).max(600).optional(),
				levels: z.object({ legs: level, upper: level, trunk: level, jump: level }).optional(),
				easy: z.boolean().optional(),
				keyUntil: z.number().int().nonnegative().optional(),
				date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
				key: z.boolean().optional()
			})
		)
		.max(14),
	slots: z
		.array(
			z.object({
				id,
				weekday,
				startMinute: minute,
				durationMinutes: z.number().int().min(15).max(300).optional(),
				place: z.enum(['gym', 'home', 'outdoor']).optional()
			})
		)
		.max(8),
	/** Routines to plan with; empty means "let me choose". */
	routineIds: z.array(z.string().min(1).max(80)).max(8),
	/** Per-routine correction of the automatic leg-load reading. */
	overrides: z.record(z.string().max(80), z.enum(['none', 'light', 'hard', 'high'])).default({}),
	/** Per-routine correction of what the routine needs. */
	places: z.record(z.string().max(80), z.enum(['gym', 'home', 'body'])).optional(),
	/** Set once the user has been through the setup and asked for a plan. */
	ready: z.boolean().optional(),
	/** IANA time zone of the browser, used only to place past workouts on the right day. */
	timeZone: z.string().max(64).default('UTC'),
	/** A lighter week the user switched on, and when it ends (epoch milliseconds). */
	lightUntil: z.number().int().nonnegative().optional()
});

export interface Schedule {
	events: SportEvent[];
	slots: LiftSlot[];
	routineIds: string[];
	overrides: Record<string, LowerLoad>;
	timeZone: string;
	lightUntil?: number;
	places?: Record<string, Needs>;
	ready?: boolean;
}

export const EMPTY_SCHEDULE: Schedule = { events: [], slots: [], routineIds: [], overrides: {}, timeZone: 'UTC' };

export const SPORT_LABEL = Object.fromEntries(
	SPORTS.map((sport) => [sport, profileOf({ sport }).label])
) as Record<(typeof SPORTS)[number], string>;

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const DAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export function clock(minuteOfDay: number): string {
	const h = Math.floor(minuteOfDay / 60);
	const m = minuteOfDay % 60;
	return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseClock(value: string): number | undefined {
	const match = /^(\d{1,2}):(\d{2})$/.exec(value);
	if (!match) return undefined;
	const total = Number(match[1]) * 60 + Number(match[2]);
	return total >= 0 && total < 24 * 60 ? total : undefined;
}
