import { minutesOf } from './sports';
import type { LiftSlot, SportEvent, Weekday } from './types';

export const WEEK_MINUTES = 7 * 24 * 60;
const DAY_MINUTES = 24 * 60;

export const DEFAULT_LIFT_MINUTES = 60;

/** Minutes since Monday 00:00 local time. */
export function weekMinute(weekday: Weekday, minuteOfDay: number): number {
	return weekday * DAY_MINUTES + minuteOfDay;
}

/** Start of a session in minutes since Monday 00:00 of the planned week; negative or past the week for a one-off session outside it. */
export function eventStart(event: SportEvent): number {
	return weekMinute(event.weekday, event.startMinute) + (event.week ?? 0) * WEEK_MINUTES;
}

export function eventEnd(event: SportEvent): number {
	return eventStart(event) + minutesOf(event);
}

export function slotStart(slot: LiftSlot): number {
	return weekMinute(slot.weekday, slot.startMinute);
}

export function slotEnd(slot: LiftSlot): number {
	return slotStart(slot) + (slot.durationMinutes ?? DEFAULT_LIFT_MINUTES);
}

/** Forward distance from `from` to `to` in a repeating week, in (0, WEEK_MINUTES]. */
export function minutesUntil(from: number, to: number): number {
	const diff = (((to - from) % WEEK_MINUTES) + WEEK_MINUTES) % WEEK_MINUTES;
	return diff === 0 ? WEEK_MINUTES : diff;
}

/** Whole hours, rounded down, so "47 h 59 min" is never shown as 48 h. */
export function wholeHours(minutes: number): number {
	return Math.floor(minutes / 60);
}

/** Calendar days from the lift to the event: 0 = same day, 1 = the next day. */
export function daysUntilEvent(slot: LiftSlot, event: SportEvent): number {
	return (((event.weekday - slot.weekday) % 7) + 7) % 7;
}

/**
 * Calendar days between a lifting day and a session, counted the way the rules see them.
 * A weekly session comes round again, so it is always both ahead and behind. A one-off session
 * is on one date: `undefined` when it lies on the other side of the lift.
 */
export function dayGap(slot: Pick<LiftSlot, 'weekday'>, event: SportEvent, direction: 'before' | 'after'): number | undefined {
	if (event.date === undefined) {
		const ahead = (((event.weekday - slot.weekday) % 7) + 7) % 7;
		return direction === 'before' ? ahead : (7 - ahead) % 7;
	}
	const ahead = event.weekday + 7 * (event.week ?? 0) - slot.weekday;
	if (direction === 'before') return ahead >= 0 ? ahead : undefined;
	return ahead <= 0 ? -ahead : undefined;
}
