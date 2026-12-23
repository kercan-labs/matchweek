import { AREA_MIN_SETS, fitsPlace } from './classify';
import { applyTrims, evaluateSession, trimsFor } from './evaluate';
import { slotStart } from './time';
import type {
	Assignment,
	Finding,
	LiftSlot,
	PlannedRoutine,
	RoutineProfile,
	SportEvent,
	Weekday,
	WeekPlan
} from './types';

/** More than this and the exhaustive search is no longer instant. */
export const MAX_PLANNED = 8;

/**
 * How much each finding counts when comparing arrangements. The order follows
 * "When rules collide" in docs/evidence.md: before a match outranks after a match,
 * and after-match rules are relaxed first for the lighter sports.
 */
export function findingWeight(finding: Finding): number {
	if (finding.severity === 'note') return 1;
	// Legs on the day of a competition, even cut down, rest on the weakest evidence (R10). Giving up
	// a few upper-body sets elsewhere is the better trade: match performance comes before the training goal.
	if (finding.code === 'light-legs-same-day-ok') return 200;
	if (finding.severity === 'caution') return 5;
	switch (finding.rule) {
		case 'R1':
		case 'R10':
			return 100;
		case 'R5':
			return finding.windowHours === 72 ? 60 : 50;
		case 'R6':
			return 40;
		default:
			return 30;
	}
}

const sum = (findings: readonly Finding[]) => findings.reduce((total, f) => total + findingWeight(f), 0);

/** The finding that matters most, ignoring plain notes. */
export function worstFinding(findings: readonly Finding[]): Finding | undefined {
	return [...findings].filter((f) => f.severity !== 'note').sort((a, b) => findingWeight(b) - findingWeight(a))[0];
}

/**
 * Cost of one placement. In order of importance:
 * 1. a rule still broken after trimming (health, then match performance);
 * 2. training taken out by trimming;
 * 3. moving a session off the day its owner planned it for.
 *
 * The owner's week is kept wherever it can be. A session only leaves its day for a day
 * where its equipment is and where it either fits as written, or needs a smaller cut than
 * on its own day and ends up breaking no rule and drawing no caution. If there is no such
 * day it stays and is cut down.
 *
 * Moving comes before cutting: a move, or a swap of two sessions, costs less than a single
 * set taken out for a rule, so sets are only cut when no arrangement of the week avoids it.
 * A cut made for a labelled preference alone (no rule, no caution) is not a reason to move.
 */
const BROKEN = 1000;
const PER_REMOVED_SET = 10;
const PER_PREFERENCE_SET = 2;
const MOVED = 4;
const NOT_PLACED = 100_000;
/**
 * The same body area on two days running. A training preference, not a match rule: it
 * decides between otherwise equal plans and never moves a session off its day.
 */
const BACK_TO_BACK = 1;

const sharedAreas = (a: readonly string[], b: readonly string[]) => a.filter((g) => b.includes(g));
/** No leg session in the week although the user has one: R11 asks for one every week in season. */
const NO_LEGS = 1000;
const adjacent = (a: LiftSlot, b: LiftSlot) => (a.weekday + 1) % 7 === b.weekday || (b.weekday + 1) % 7 === a.weekday;

interface Cell extends Assignment {
	cost: number;
	/** Body areas the session still trains after trimming. */
	areas: readonly string[];
	legSetsAfter: number;
}

function place(slot: LiftSlot, routine: PlannedRoutine, events: readonly SportEvent[], hasOwnDay: boolean, hasHomeDays: boolean): Cell | null {
	// Equipment decides first: a gym routine never lands on a home day, or the other way round.
	if (!fitsPlace(routine.needs, slot.place, hasHomeDays)) return null;
	const findings = evaluateSession(slot, routine, events);
	// A session never leaves its own day for a day where a rule is broken as written.
	const leaving = hasOwnDay && routine.plannedDay !== slot.weekday;
	if (leaving && findings.some((f) => f.severity === 'conflict')) return null;
	const trims = trimsFor(routine, findings, (after) => evaluateSession(slot, after, events));
	const after = trims.length ? applyTrims(routine, trims) : routine;
	const remaining = trims.length ? evaluateSession(slot, after, events) : findings;
	const removedSets = routine.totalSets - after.totalSets;
	const moved = routine.plannedDay !== undefined && routine.plannedDay !== slot.weekday;
	// For a day that only draws a caution, the cut has to settle it completely.
	if (leaving && findings.some((f) => f.severity !== 'note') && remaining.some((f) => f.severity !== 'note')) return null;
	const broken = remaining.filter((f) => f.severity === 'conflict');
	const cost =
		sum(broken) * BROKEN +
		sum(remaining.filter((f) => f.severity !== 'conflict')) +
		sum(findings) +
		removedSets * (findings.some((f) => f.severity !== 'note') ? PER_REMOVED_SET : PER_PREFERENCE_SET) +
		(moved ? MOVED : 0);
	return {
		slotId: slot.id,
		routineId: routine.id,
		findings,
		trims,
		remaining,
		removedSets,
		...(moved ? { movedFrom: routine.plannedDay } : {}),
		cost,
		areas: (routine.groups ?? []).filter((g) => g !== 'legs' || after.legSets >= AREA_MIN_SETS),
		legSetsAfter: after.legSets
	};
}

/**
 * Put each routine on a lifting day so that the week breaks as few rules as possible while
 * keeping as much of the training, on the planned days, as it can. One routine per slot.
 *
 * Deterministic: the same input always gives the same plan. Ties keep routines on their
 * planned day and otherwise in the order they were given.
 */
export function planWeek(
	slots: readonly LiftSlot[],
	routines: readonly PlannedRoutine[],
	events: readonly SportEvent[]
): WeekPlan {
	if (slots.length > MAX_PLANNED || routines.length > MAX_PLANNED) {
		throw new RangeError(`planWeek handles at most ${MAX_PLANNED} slots and ${MAX_PLANNED} routines`);
	}

	const ordered = [...slots].sort((a, b) => slotStart(a) - slotStart(b));
	const hasHomeDays = ordered.some((s) => s.place === 'home' || s.place === 'outdoor');
	const table = routines.map((routine) => {
		const hasOwnDay = ordered.some((s) => s.weekday === routine.plannedDay && fitsPlace(routine.needs, s.place, hasHomeDays));
		const cells = ordered.map((slot) => place(slot, routine, events, hasOwnDay, hasHomeDays));
		// A cut-down session on another day is only worth the move when its own day would cut more.
		const own = cells.find((c, i) => c && ordered[i].weekday === routine.plannedDay);
		return cells.map((c, i) => (c && own && ordered[i].weekday !== routine.plannedDay && c.removedSets > 0 && c.removedSets >= own.removedSets ? null : c));
	});
	const at = (r: number, s: number) => table[r][s] as Cell;
	// Try each routine's planned day first, so that equal-cost plans keep it there.
	const order = routines.map((routine) => {
		const indices = ordered.map((_, i) => i);
		return indices.sort(
			(a, b) => Number(ordered[b].weekday === routine.plannedDay) - Number(ordered[a].weekday === routine.plannedDay)
		);
	});

	const anyLegRoutine = routines.some((r) => r.legSets > 0);
	let best: { total: number; picks: (number | null)[] } | null = null;
	const picks: (number | null)[] = new Array(routines.length).fill(null);
	const used = new Array<boolean>(ordered.length).fill(false);

	const search = (r: number, total: number): void => {
		if (best && total >= best.total) return;
		if (r === routines.length) {
			const legs = picks.some((s, i) => s !== null && at(i, s).legSetsAfter > 0);
			const final = total + (!legs && anyLegRoutine ? NO_LEGS : 0);
			if (!best || final < best.total) best = { total: final, picks: [...picks] };
			return;
		}
		for (const s of order[r]) {
			if (used[s] || table[r][s] === null) continue;
			let clash = 0;
			for (let earlier = 0; earlier < r; earlier++) {
				const other = picks[earlier];
				if (other !== null && adjacent(ordered[other], ordered[s])) {
					clash += sharedAreas(at(earlier, other).areas, at(r, s).areas).length * BACK_TO_BACK;
				}
			}
			used[s] = true;
			picks[r] = s;
			search(r + 1, total + at(r, s).cost + clash);
			used[s] = false;
		}
		picks[r] = null;
		// When there are more routines than days, the one done most recently waits.
		search(r + 1, total + NOT_PLACED + Math.min(routines[r].daysSinceDone ?? 60, 60) * 10);
	};
	search(0, 0);

	const chosen = (best as { total: number; picks: (number | null)[] } | null)?.picks ?? picks;
	const assignments: Assignment[] = [];
	const unassigned: string[] = [];
	chosen.forEach((slotIndex, r) => {
		if (slotIndex === null) {
			unassigned.push(routines[r].id);
			return;
		}
		const { cost: _cost, areas: _areas, legSetsAfter: _legs, ...assignment } = at(r, slotIndex);
		assignments.push(assignment);
	});
	assignments.sort(
		(a, b) => ordered.findIndex((s) => s.id === a.slotId) - ordered.findIndex((s) => s.id === b.slotId)
	);

	const weekFindings: Finding[] = [];
	const hasLegWork = assignments.some((a) => {
		const profile = routines.find((r) => r.id === a.routineId) as RoutineProfile;
		return applyTrims(profile, a.trims).legSets > 0;
	});
	if (assignments.length > 0 && !hasLegWork) {
		weekFindings.push({ rule: 'R11', severity: 'note', code: 'no-leg-session-in-week' });
	}

	const backToBack: [string, string, string][] = [];
	for (let i = 0; i < routines.length; i++) {
		for (let j = 0; j < routines.length; j++) {
			const a = chosen[i];
			const b = chosen[j];
			if (a === null || b === null || (ordered[a].weekday + 1) % 7 !== ordered[b].weekday) continue;
			for (const area of sharedAreas(at(i, a).areas, at(j, b).areas)) backToBack.push([ordered[a].id, ordered[b].id, area]);
		}
	}

	return { assignments, unassigned, weekFindings, backToBack, openLegDays: openLegDays(ordered, events) };
}

/** Whether a routine, as written, breaks no rule and draws no caution in this slot. */
export function fitsInFull(slot: LiftSlot, routine: RoutineProfile, events: readonly SportEvent[]): boolean {
	return !evaluateSession(slot, routine, events).some((f) => f.severity !== 'note');
}

const FULL_LEG_SESSION: RoutineProfile = {
	id: '__probe__',
	title: 'Full leg session',
	lowerLoad: 'high',
	legSets: 12,
	legFailureSets: 0,
	jumpSets: 0,
	overheadSets: 0,
	upperSets: 0,
	totalSets: 12
};

/**
 * Weekdays on which a full leg session, at the hour the user usually lifts,
 * would break no rule and draw no caution.
 */
export function openLegDays(slots: readonly LiftSlot[], events: readonly SportEvent[]): Weekday[] {
	if (slots.length === 0) return [];
	const usual = slots[0];
	const days: Weekday[] = [];
	for (let d = 0; d < 7; d++) {
		const probe: LiftSlot = { ...usual, id: '__probe__', weekday: d as Weekday };
		if (fitsInFull(probe, FULL_LEG_SESSION, events)) days.push(d as Weekday);
	}
	return days;
}
