import { parseDayPrefix, withDay } from './dayprefix';
import { describeFinding, describeTrim, matchDayLabel, shortCause, type Described } from './describe';
import { fitsPlace, profileRoutine } from './engine/classify';
import { BASELINE_WEEKS, loadReport, sportWeek } from './load';
import { eventLabel, profileOf } from './engine/sports';
import { applyTrims, evaluateSession } from './engine/evaluate';
import { fitsInFull, MAX_PLANNED, planWeek, worstFinding } from './engine/plan';
import type { SportEvent } from './engine/types';
import type { LiftSlot, LowerLoad, Needs, Place, PlannedRoutine, RoutineInput, RuleId, TrimAction, Weekday } from './engine/types';
import { habits, safeTimeZone, weekOf, zonedInstant, type PastSession } from './lookback';
import { clock, DAY_LONG, type Schedule } from './schedule';
import { copyTitle } from './copies';
import { engineSets, trimExercises, type ExerciseChange, type TrimExercise } from './trim';

/**
 * Turns a user's routines, their week and their training history into the plan that is
 * shown and, on confirmation, sent to Hevy. Pure: the page and the server run the same code.
 */

export interface HevyRoutine {
	id: string;
	title: string;
	folder_id?: number | null;
	exercises: (TrimExercise & { superset_id?: unknown; rest_seconds?: unknown; notes?: unknown })[];
}

export interface WeekInput {
	routines: readonly HevyRoutine[];
	/** Exercise template id → Hevy primary muscle group. */
	muscles: Readonly<Record<string, string>>;
	schedule: Schedule;
	sessions: readonly PastSession[];
	/** The moment the plan is made for. Defaults to the latest workout on record. */
	now?: number;
}

export interface Reason {
	text: string;
	rule?: RuleId;
}

export interface LiftCard {
	routineId: string;
	title: string;
	minute: number;
	/** Where the session is done, when the user said. */
	place?: Place;
	/** unchanged, moved, lighter, or both. */
	badge: 'unchanged' | 'moved' | 'lighter' | 'moved, lighter';
	/** One short sentence per change, for the card. The detail sits under "Why?". */
	short: string[];
	load: string;
	/** Present when the session was moved off the day it was planned for. */
	moved?: Reason;
	/** Present when the session was cut down. */
	trimmed?: Reason & { steps: string[]; changes: ExerciseChange[]; more: Reason[] };
	/** What still applies after the changes. */
	notes: Described[];
	stillTooClose: boolean;
	/** Another free day on which this session would fit without being cut down. */
	fitsInFullOn?: { weekday: Weekday; minute: number };
}

export interface DayView {
	weekday: Weekday;
	name: string;
	events: { id: string; minute: number; label: string; match: boolean; dayWord: string }[];
	lift?: LiftCard;
	/** A lifting day with nothing on it, and why. */
	free?: { minute: number; place?: Place; reason: string };
}

export interface SendItem {
	routineId: string;
	originalTitle: string;
	newTitle: string;
	day: string;
	changed: boolean;
	/** The routine to create, in Hevy's shape. */
	body: unknown;
}

export interface Week {
	days: DayView[];
	changes: number;
	lifts: number;
	/** True when nothing said which days the user lifts, so the planner chose them. */
	guessedDays: boolean;
	/** Lifting days this week; the rest are rest days. */
	liftDays: number;
	/** Routines left for next week, each with the reason. */
	unplaced: { title: string; reason: string }[];
	/** Things worth knowing about the week as arranged, in plain words. */
	heads: string[];
	weekNotes: Described[];
	/** Routines read from Hevy, for the correction panel. */
	routines: { id: string; title: string; auto: LowerLoad; needs: Needs }[];
	/** The dates the plan covers, "Mon 21 – Sun 27 Dec"; empty when the plan has no date to go by. */
	range: string;
	/** One-off events that fall after this week, said in a sentence each. */
	later: string[];
	/** Injury-prevention work the sport's evidence supports and the week lacks. Suggestions only: never added. */
	prevention: { short: string; text: string; rule: RuleId }[];
	/** Checks the finished plan failed. Always empty; anything here blocks sending. */
	problems: string[];
	load: LoadView;
	sends: SendItem[];
}

/** The last weeks next to this one, with what the app made of them. */
export interface LoadView {
	weeks: { label: string; legs: number; upper: number }[];
	planned: { legs: number; upper: number };
	hasHistory: boolean;
	notes: Reason[];
	/** A lighter week is suggested, with the reason. Never applied without the user. */
	suggestLighter?: Reason;
	lighterOn: boolean;
	/** The sport side of the week, in one sentence. */
	sport?: string;
}

const OVERRIDE_SETS = { none: 0, light: 4, hard: 6, high: 10 } as const;

export function toRoutineInput(routine: HevyRoutine, muscles: Readonly<Record<string, string>>): RoutineInput {
	return {
		id: routine.id,
		title: routine.title || 'Untitled routine',
		exercises: routine.exercises.map((e) => ({
			title: e.title,
			primaryMuscle: muscles[e.exercise_template_id] ?? 'other',
			// Equipment travels in the same map, under a prefixed key.
			...(muscles[`eq:${e.exercise_template_id}`] ? { equipment: muscles[`eq:${e.exercise_template_id}`] } : {}),
			sets: engineSets(e.sets)
		}))
	};
}

function loadText(p: PlannedRoutine): string {
	const parts: string[] = [];
	if (p.legSets) parts.push(`${p.legSets} leg sets${p.legFailureSets ? `, ${p.legFailureSets} to failure` : ''}`);
	if (p.jumpSets) parts.push(`${p.jumpSets} jump sets`);
	if (p.upperSets) parts.push(`${p.upperSets} upper-body sets`);
	return parts.join(' · ') || 'No leg or upper-body sets';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "24 Dec" from "2026-12-24". */
const shortDate = (date: string, withMonth = true) => `${Number(date.slice(8, 10))}${withMonth ? ` ${MONTHS[Number(date.slice(5, 7)) - 1]}` : ''}`;

/** A taper covers the two weeks before the competition (R12; the main meta-analysis found two weeks best). */
const TAPER_DAYS = 14;

const cleanTitle = (title: string) => parseDayPrefix(title)?.rest || title.trim() || 'Untitled routine';

export function buildWeek({ routines, muscles, schedule, sessions, now: at }: WeekInput): Week {
	const habit = habits(sessions, schedule.timeZone);
	const latest = Math.max(0, ...sessions.map((s) => s.start));
	const now = at ?? latest;
	// One-off events count only in the week they fall in; their weekday comes from their date.
	const zone = safeTimeZone(schedule.timeZone);
	const thisWeek = weekOf(zone, now);
	const events = schedule.events.flatMap((e) => {
		if (!e.date) return [e];
		const day = thisWeek.dates.indexOf(e.date);
		return day < 0 ? [] : [{ ...e, weekday: day as Weekday }];
	});
	const weekly = schedule.events.filter((e) => !e.date);
	// The competitions marked as the big one, with the instant each starts. One on a date may be next week.
	const big = schedule.events.flatMap((e) => {
		if (e.kind !== 'match') return [];
		if (e.date && e.key) {
			const [y, m, d] = e.date.split('-').map(Number);
			return [{ event: e, starts: zonedInstant(zone, y, m, d, e.startMinute) }];
		}
		return !e.date && (e.keyUntil ?? 0) > now ? [{ event: e, starts: e.keyUntil as number }] : [];
	}).filter((b) => b.starts > now);
	const lighterOn = (schedule.lightUntil ?? 0) > now;

	// 1. Read every routine: how hard it is on the legs, and which day its owner does it.
	const read = routines.map((routine) => {
		const profile = profileRoutine(toRoutineInput(routine, muscles));
		const override = schedule.overrides[routine.id];
		// A weak hint only: the day in the name, else the day the routine is usually done.
		const plannedDay = parseDayPrefix(routine.title)?.weekday ?? habit.byRoutine.get(routine.id)?.weekday;
		const last = Math.max(0, ...sessions.filter((s) => s.routineId === routine.id).map((s) => s.start));
		const needs = schedule.places?.[routine.id] ?? profile.needs;
		const planned: PlannedRoutine = {
			...profile,
			...(needs ? { needs } : {}),
			...(override ? { lowerLoad: override, legSets: OVERRIDE_SETS[override], legFailureSets: 0 } : {}),
			...(plannedDay === undefined ? {} : { plannedDay }),
			...(last > 0 ? { daysSinceDone: Math.floor((latest - last) / 86_400_000) } : {})
		};
		return { routine, auto: profile.lowerLoad, needs: profile.needs ?? 'body', planned };
	});
	const included = read
		.filter((r) => schedule.routineIds.length === 0 || schedule.routineIds.includes(r.routine.id))
		.sort((a, b) => Number(b.planned.plannedDay !== undefined) - Number(a.planned.plannedDay !== undefined))
		.slice(0, MAX_PLANNED);

	// 2. Lifting days. Days the user set by hand are final. Otherwise: the days they have
	//    actually been training, plus the days their routines are named or usually done on.
	const usualMinute = schedule.slots[0]?.startMinute ?? habit.usualMinute ?? 18 * 60;
	const minuteFor = (weekday: Weekday) => habit.byWeekday.get(weekday) ?? usualMinute;
	const slots = new Map<Weekday, LiftSlot>();
	for (const slot of schedule.slots) if (!slots.has(slot.weekday)) slots.set(slot.weekday, slot);
	if (slots.size === 0) {
		for (const [day, minute] of habit.byWeekday) slots.set(day, { id: `day-${day}`, weekday: day, startMinute: minute });
		for (const { planned, routine } of included) {
			const day = planned.plannedDay;
			if (day === undefined || slots.has(day)) continue;
			const own = habit.byRoutine.get(routine.id);
			slots.set(day, { id: `day-${day}`, weekday: day, startMinute: own?.weekday === day ? own.startMinute : minuteFor(day) });
		}
	}
	// Nothing to go on: let the planner pick the best days of the week itself, and say so.
	const guessedDays = slots.size === 0 && included.length > 0;
	if (guessedDays) {
		for (let d = 0; d < 7; d++) slots.set(d as Weekday, { id: `day-${d}`, weekday: d as Weekday, startMinute: usualMinute });
	}

	const plan = planWeek([...slots.values()], included.map((r) => r.planned), events);
	const slotById = new Map([...slots.values()].map((s) => [s.id, s]));
	const takenDays = new Set(plan.assignments.map((a) => slotById.get(a.slotId)?.weekday));

	// 3. The week against the weeks before it (R17–R20). Caps only ever take sets away.
	const after = (routine: HevyRoutine, trims: readonly TrimAction[]) =>
		profileRoutine(toRoutineInput({ ...routine, exercises: trimExercises(routine.exercises, muscles, trims).exercises }, muscles));
	const placed = plan.assignments.map((a) => {
		const entry = included.find((r) => r.routine.id === a.routineId) as (typeof included)[number];
		// R12: lifting before the competition marked as the big one is tapered: about half the sets, same weight.
		const at = slotById.get(a.slotId) as LiftSlot;
		const lifts = thisWeek.start + (at.weekday * 1440 + at.startMinute) * 60_000;
		const taper = lighterOn ? undefined : big.find((b) => lifts < b.starts && b.starts - lifts <= TAPER_DAYS * 86_400_000);
		const trims: TrimAction[] = [...a.trims, ...(lighterOn || taper ? [{ kind: 'lighter-week' } as const] : [])];
		return { a, ...entry, trims, now: after(entry.routine, trims), more: [] as Reason[], taper };
	});
	const total = () => ({
		legs: placed.reduce((n, p) => n + p.now.legSets, 0),
		upper: placed.reduce((n, p) => n + p.now.upperSets, 0)
	});
	const before = total();
	// History is compared with the events that repeat; a one-off race did not happen in earlier weeks.
	const report = loadReport(sessions, weekly, schedule.timeZone, now, before);
	const loadNotes: Reason[] = [];
	const { layoff, spike } = report;
	const cap = layoff?.cap ?? spike?.cap;
	const capReason: Reason | undefined = layoff
		? {
				text: `Lighter: ${layoff.week === 1 ? 'first week' : `week ${layoff.week} of ${layoff.weeks}`} back after ${layoff.daysOff} days without leg work.`,
				rule: 'R18'
			}
		: spike
			? { text: `Lighter: ${spike.planned} leg sets planned, your last ${BASELINE_WEEKS} weeks averaged ${Math.round(spike.usual)}.`, rule: 'R17' }
			: undefined;
	for (const p of placed) {
		const extra: TrimAction[] = [];
		if (cap !== undefined && before.legs > cap && p.now.legSets > 0) {
			const to = Math.max(2, Math.floor((p.now.legSets * cap) / before.legs));
			const own = p.trims.find((t) => t.kind === 'cap-leg-sets');
			if (to < p.now.legSets) {
				p.trims = p.trims.filter((t) => t.kind !== 'cap-leg-sets');
				extra.push(own?.kind === 'cap-leg-sets' ? { kind: 'cap-leg-sets', to: Math.min(own.to, to) } : { kind: 'cap-leg-sets', to });
			}
		}
		if (layoff) {
			if (p.now.legFailureSets > 0 && !p.trims.some((t) => t.kind === 'no-failure-sets')) extra.push({ kind: 'no-failure-sets' });
			if (layoff.week === 1 && p.now.jumpSets > 0 && !p.trims.some((t) => t.kind === 'drop-jump-sets')) extra.push({ kind: 'drop-jump-sets' });
		}
		if (extra.length && capReason) {
			p.trims = [...p.trims, ...extra];
			p.now = after(p.routine, p.trims);
			p.more.push(capReason);
		}
		if (lighterOn) p.more.push({ text: 'Lighter: this is your lighter week (deload).', rule: 'R20' });
		if (p.taper) {
			const e = p.taper.event;
			const word = profileOf(e).dayWord === 'MD' ? 'peak week' : 'taper';
			const days = Math.round((p.taper.starts - thisWeek.start) / 86_400_000 - 0.5);
			const when = days >= 7 ? `next ${DAY_LONG[days - 7]}'s` : `${DAY_LONG[Math.max(0, days)]}'s`;
			p.more.push({ text: `Lighter: ${word} for ${when} ${eventLabel(e, 'match').toLowerCase()}.`, rule: 'R12' });
		}
	}
	const planned = total();
	if (capReason && placed.some((p) => p.more.includes(capReason))) {
		loadNotes.push(
			layoff
				? { text: `You are coming back from ${layoff.daysOff} days without leg work. Leg sets step back up over ${layoff.weeks} week${layoff.weeks === 1 ? '' : 's'}; this is week ${layoff.week}. If the break was for an injury or illness, follow your clinician first.`, rule: 'R18' }
				: { text: `Leg sets were set to jump from about ${Math.round(spike?.usual ?? 0)} a week to ${before.legs}. The plan holds them at ${planned.legs}. This is a cap on a sudden jump, not an injury threshold.`, rule: 'R17' }
		);
	}
	if (report.upperJump) {
		loadNotes.push({ text: `Upper-body sets are up from about ${Math.round(report.upperJump.usual)} a week to ${report.upperJump.planned}. Left as it is: the evidence on sudden jumps is about leg and whole-body load.`, rule: 'R17' });
	}
	if (report.repeated) {
		loadNotes.push({ text: `In ${report.repeated.weeks} of your last ${report.repeated.of} weeks with a competition, hard leg work ended inside the 48–72 hours before it. This week's plan moves or lightens it.`, rule: 'R19' });
	}
	const suggestLighter: Reason | undefined =
		report.lighter && !lighterOn
			? {
					text:
						report.lighter.reason === 'block'
							? `${report.lighter.weeks} weeks in a row at your usual load or above, with no lighter week. A lighter week keeps the sessions and the weight and halves the sets. Common practice, not a proven need.`
							: `${report.lighter.exercises} of your lifts have stayed 5% or more below their recent best for two weeks. A lighter week is a reasonable response; if it comes with pain or unusual tiredness, see a professional instead.`,
					rule: 'R20'
				}
			: undefined;
	const sport = sportWeek(events);
	const hardest = (['legs', 'jump', 'upper', 'trunk'] as const).filter((k) => sport.regions[k] === Math.max(2, ...Object.values(sport.regions)));
	const REGION = { legs: 'legs', jump: 'jumping and sprinting', upper: 'shoulders and upper body', trunk: 'trunk and lower back' };

	const homeDays = [...slots.values()].some((s) => s.place === 'home' || s.place === 'outdoor');

	// 4. Describe each placement and what it changes.
	const cards = new Map<Weekday, LiftCard>();
	const sends: SendItem[] = [];
	for (const p of placed) {
		const { a, routine, planned: plannedRoutine } = p;
		const planned = plannedRoutine;
		const slot = slotById.get(a.slotId) as LiftSlot;
		const title = cleanTitle(routine.title);

		let moved: Reason | undefined;
		if (a.movedFrom !== undefined) {
			const from = DAY_LONG[a.movedFrom];
			const there = slots.get(a.movedFrom);
			const cause = there ? worstFinding(evaluateSession(there, planned, events)) : undefined;
			const occupant = plan.assignments.find((o) => o.slotId === there?.id);
			const occupantTitle = occupant && included.find((r) => r.routine.id === occupant.routineId)?.routine.title;
			if (cause && there) {
				moved = { text: `Moved from ${from}: ${shortCause(cause, there, events)}.`, rule: cause.rule };
			} else if (occupantTitle) {
				moved = { text: `Moved from ${from} to make room for ${cleanTitle(occupantTitle)}.` };
			} else if (!there) {
				moved = { text: `Moved from ${from}, which is not one of your lifting days.` };
			} else if (there && !fitsPlace(planned.needs, there.place, homeDays)) {
				const kind = planned.needs === 'gym' ? 'a gym routine' : 'a home routine';
				moved = { text: `Moved from ${from}: it is ${kind}, and ${from} is ${there.place === 'gym' ? 'a gym' : there.place === 'home' ? 'a home' : 'an outdoor'} day.` };
			} else {
				moved = { text: `Moved from ${from}: the week fits better this way.` };
			}
		}

		let trimmed: LiftCard['trimmed'];
		let exercises = routine.exercises;
		if (p.trims.length) {
			const cause = a.trims.length ? (worstFinding(a.findings) ?? a.findings[0]) : undefined;
			const result = trimExercises(routine.exercises, muscles, p.trims);
			exercises = result.exercises;
			const reasons: Reason[] = [
				...(cause ? [{ text: `Lighter: ${shortCause(cause, slot, events)}.`, rule: cause.rule }] : []),
				...p.more
			];
			trimmed = {
				...reasons[0],
				more: reasons.slice(1),
				steps: p.trims.map(describeTrim),
				changes: result.changes.filter((c) => c.change !== 'unchanged')
			};
		}

		let fitsInFullOn: LiftCard['fitsInFullOn'];
		if (trimmed) {
			for (let step = 1; step < 7 && !fitsInFullOn; step++) {
				const weekday = ((slot.weekday + step) % 7) as Weekday;
				if (takenDays.has(weekday)) continue;
				const minute = minuteFor(weekday);
				if (fitsInFull({ id: 'probe', weekday, startMinute: minute }, planned, events)) fitsInFullOn = { weekday, minute };
			}
		}

		const short: string[] = [];
		if (moved) short.push(moved.text);
		if (trimmed) short.push(trimmed.text);
		// An unchanged session that still has something worth knowing says it in one sentence.
		if (short.length === 0 && a.remaining.length) short.push(`${describeFinding(a.remaining[0], slot, events).headline}.`);
		cards.set(slot.weekday, {
			routineId: routine.id,
			title,
			minute: slot.startMinute,
			...(slot.place ? { place: slot.place } : {}),
			badge: moved && trimmed ? 'moved, lighter' : moved ? 'moved' : trimmed ? 'lighter' : 'unchanged',
			short,
			load: loadText(trimmed ? { ...planned, ...applyTrims(planned, p.trims) } : planned),
			...(moved ? { moved } : {}),
			...(trimmed ? { trimmed } : {}),
			notes: a.remaining.map((f) => describeFinding(f, slot, events)),
			stillTooClose: a.remaining.some((f) => f.severity === 'conflict'),
			...(fitsInFullOn ? { fitsInFullOn } : {})
		});

		// The whole week goes to the Matchweek folder, unchanged sessions included, so the athlete
		// follows the week from one place and the originals are never opened for editing.
		if (exercises.length > 0) {
			const card = cards.get(slot.weekday) as LiftCard;
			const newTitle = copyTitle(slot.weekday, dayLabel(slot, events), routine.title, card.badge);
			const why = [moved?.text, trimmed?.text, ...(trimmed?.more ?? []).map((r) => r.text)].filter(Boolean).join(' ') || 'Unchanged this week.';
			const guide = trimmed ? ` Keep your usual weight${planned.legSets > 0 ? ' and stop every leg set 2–3 reps short of failure' : ''}.` : '';
			sends.push({
				routineId: routine.id,
				originalTitle: routine.title,
				newTitle,
				day: DAY_LONG[slot.weekday],
				changed: card.badge !== 'unchanged',
				body: toRoutineBody(exercises, newTitle, `Made by Matchweek from "${routine.title.slice(0, 80)}". ${why}${guide}`.slice(0, 900))
			});
		}
	}

	// 5. Check the finished plan against every rule once more. Nothing here should ever fire.
	const problems: string[] = [];
	const hasHomeDays = homeDays;
	for (const p of placed) {
		const slot = slotById.get(p.a.slotId) as LiftSlot;
		const name = cleanTitle(p.routine.title);
		if (!fitsPlace(p.planned.needs, slot.place, hasHomeDays)) problems.push(`${name} needs equipment that ${DAY_LONG[slot.weekday]} does not have.`);
		const ownDay = p.planned.plannedDay !== undefined && [...slots.values()].some((s) => s.weekday === p.planned.plannedDay && fitsPlace(p.planned.needs, s.place, hasHomeDays));
		if (ownDay && p.a.movedFrom !== undefined && !fitsInFull(slot, p.planned, events)) problems.push(`${name} was moved to ${DAY_LONG[slot.weekday]}, where a rule objects to it.`);
		const result = trimExercises(p.routine.exercises, muscles, p.trims);
		for (const c of result.changes) {
			if (c.after > c.before) problems.push(`${name}: ${c.title} gained sets.`);
			if (c.after === 1 && c.before > 1) problems.push(`${name}: ${c.title} was left with one set.`);
		}
	}

	const freeDay = (slot: LiftSlot) => {
		const waiting = plan.unassigned.length > 0;
		const kind = slot.place === 'gym' ? 'gym' : slot.place === 'home' ? 'home' : slot.place === 'outdoor' ? 'bodyweight' : '';
		return {
			minute: slot.startMinute,
			...(slot.place ? { place: slot.place } : {}),
			reason: !kind
				? 'No routine left to place.'
				: !included.some((r) => fitsPlace(r.planned.needs, slot.place, true))
					? `No ${kind} routine yet.`
					: waiting
						? `No ${kind} routine fits here this week.`
						: `No ${kind} routine left to place.`
		};
	};

	const days: DayView[] = DAY_LONG.map((name, d) => {
		const weekday = d as Weekday;
		const lift = cards.get(weekday);
		return {
			weekday,
			name,
			events: events
				.filter((e) => e.weekday === weekday)
				.sort((a, b) => a.startMinute - b.startMinute)
				.map((e) => ({
					id: e.id,
					minute: e.startMinute,
					label: e.date ? `${eventLabel(e, e.kind)} · ${shortDate(e.date)}` : eventLabel(e, e.kind),
					dayWord: profileOf(e).dayWord,
					match: e.kind === 'match'
				})),
			...(lift ? { lift } : {}),
			...(!lift && slots.has(weekday) && !guessedDays ? { free: freeDay(slots.get(weekday) as LiftSlot) } : {})
		};
	});

	const anySlot = [...slots.values()][0];
	return {
		days,
		range: now > 0 ? `${DAY_LONG[0].slice(0, 3)} ${shortDate(thisWeek.dates[0], thisWeek.dates[0].slice(0, 7) !== thisWeek.dates[6].slice(0, 7))} – ${DAY_LONG[6].slice(0, 3)} ${shortDate(thisWeek.dates[6])}` : '',
		later: schedule.events
			.filter((e) => e.date && e.date > thisWeek.dates[6])
			.map((e) => `Your ${eventLabel(e, e.kind).toLowerCase()} on ${shortDate(e.date as string)} is not in this week yet.`),
		prevention: preventionFor(placed.map((p) => ({ weekday: (slotById.get(p.a.slotId) as LiftSlot).weekday, titles: p.routine.exercises.map((e) => e.title) })), events),
		changes: [...cards.values()].filter((c) => c.moved || c.trimmed).length,
		lifts: cards.size,
		liftDays: guessedDays ? cards.size : slots.size,
		guessedDays,
		unplaced: plan.unassigned.map((id) => {
			const { routine, planned } = included.find((r) => r.routine.id === id) as (typeof included)[number];
			const recent = planned.daysSinceDone !== undefined && planned.daysSinceDone <= 7;
			return {
				title: cleanTitle(routine.title),
				reason:
					slots.size === 0
						? 'No lifting days are known yet.'
						: guessedDays
							? 'Left for next week: it does not fit this week without breaking a rule.'
						: `Left for next week: ${included.length} routines, ${slots.size} lifting day${slots.size === 1 ? '' : 's'}. ${
								recent ? 'You did this one most recently.' : 'The others fit around this week\'s sport better.'
							}`
			};
		}),
		heads: plan.backToBack.map(([a, b, area]) => {
			const first = DAY_LONG[(slotById.get(a) as LiftSlot).weekday];
			const second = DAY_LONG[(slotById.get(b) as LiftSlot).weekday];
			return `${area.charAt(0).toUpperCase()}${area.slice(1)} is trained on ${first} and again on ${second}. No other arrangement avoids it without breaking a match rule.`;
		}),
		weekNotes: anySlot ? plan.weekFindings.map((f) => describeFinding(f, anySlot, events)) : [],
		routines: read.map((r) => ({ id: r.routine.id, title: r.routine.title || 'Untitled routine', auto: r.auto, needs: r.needs })),
		problems,
		load: {
			weeks: report.weeks.map((w, i) => ({
				label: i === report.weeks.length - 1 ? 'last week' : `${report.weeks.length - i} weeks ago`,
				legs: w.legs,
				upper: w.upper
			})),
			planned,
			hasHistory: report.weeks.some((w) => w.sessions > 0),
			notes: loadNotes,
			...(suggestLighter ? { suggestLighter } : {}),
			lighterOn,
			...(sport.sessions
				? {
						sport: `Sport this week: ${sport.sessions} session${sport.sessions === 1 ? '' : 's'}, about ${sport.minutes} min${
							hardest.length ? `, hardest on ${hardest.map((k) => REGION[k]).join('; ')}` : ''
						}. An estimate, never added to your gym load.`
					}
				: {})
		},
		sends
	};
}

export { clock };

/** The body of Hevy's "create routine" request. Only fields Hevy documents are copied. */
const NORDIC = /nordic/i;
const COPENHAGEN = /copenhagen/i;
const CUFF = /external rotation|face pull|y[- ]?t[- ]?w|pull[- ]?apart|reverse fly|rear delt|scap|cuff/i;

/**
 * R13 and R15: what the sport's prevention evidence asks for and this week's sessions do not
 * contain. Read from exercise names; the app never adds an exercise, it only says so.
 */
function preventionFor(sessions: readonly { weekday: Weekday; titles: string[] }[], events: readonly SportEvent[]): Week['prevention'] {
	const out: Week['prevention'] = [];
	if (sessions.length === 0) return out;
	const plays = (...sports: string[]) => events.some((e) => sports.includes(e.sport));
	const all = sessions.flatMap((s) => s.titles);

	if (plays('football', 'fiveaside')) {
		const missing = [NORDIC.test(all.join('|')) ? '' : 'Nordic hamstring curl', COPENHAGEN.test(all.join('|')) ? '' : 'Copenhagen plank'].filter(Boolean);
		if (missing.length) {
			// Nordics leave the hamstrings sore: never the day of a match or the two days before it.
			const matches = events.filter((e) => e.kind === 'match');
			const daysToNext = (weekday: number) => Math.min(7, ...matches.map((m) => (((m.weekday - weekday) % 7) + 7) % 7));
			const best = [...sessions].sort((a, b) => daysToNext(b.weekday) - daysToNext(a.weekday))[0];
			const days = daysToNext(best.weekday);
			const where =
				matches.length === 0
					? `Any lifting day works, for example ${DAY_LONG[best.weekday]}.`
					: days >= 3
						? `Best day: ${DAY_LONG[best.weekday]}, ${days === 7 ? 'a full week' : `${days} days`} before your next match.`
						: 'No good day this week: every lifting day is within two days of a match. Leave it for a quieter week.';
			out.push({
				short: `Once a week: ${missing.join(' and ')}.`,
				text: `Not in this week's sessions. Done about once a week in season, ${missing.length === 2 ? 'they lower' : 'it lowers'} hamstring and groin injuries in footballers. ${where}`,
				rule: 'R13'
			});
		}
	}
	if (plays('volleyball', 'padel', 'handball')) {
		const n = sessions.filter((s) => s.titles.some((t) => CUFF.test(t))).length;
		if (n < 2) {
			out.push({
				short: 'Two to three times a week: shoulder external-rotation work.',
				text: `It is in ${n === 0 ? 'none' : 'one'} of your sessions this week. For hitting and throwing shoulders the studied dose is two to three times a week.`,
				rule: 'R15'
			});
		}
	}
	return out;
}

/** Where a lifting day sits next to the nearest competition: "MD", "MD-1", "MD+1", "race day -2". */
function dayLabel(slot: LiftSlot, events: readonly SportEvent[]): string | undefined {
	const matches = events.filter((e) => e.kind === 'match');
	const gap = (from: number, to: number) => (((to - from) % 7) + 7) % 7;
	const pick = (direction: 'before' | 'after', days: number) => {
		const e = matches.find((m) => {
			// A one-off competition is only ahead of the lifts before it and behind the lifts after it.
			if (m.date && (direction === 'before' ? m.weekday < slot.weekday : m.weekday > slot.weekday)) return false;
			return (direction === 'before' ? gap(slot.weekday, m.weekday) : gap(m.weekday, slot.weekday)) === days;
		});
		return e ? matchDayLabel(slot, e, direction) : undefined;
	};
	return pick('before', 0) ?? pick('before', 1) ?? pick('after', 1) ?? pick('before', 2);
}

export function toRoutineBody(exercises: HevyRoutine['exercises'], title: string, notes: string): object {
	const pick = (set: Record<string, unknown>, key: string) => (set[key] === undefined ? null : set[key]);
	return {
		title,
		folder_id: null,
		notes,
		exercises: exercises.map((e) => ({
			exercise_template_id: e.exercise_template_id,
			superset_id: e.superset_id ?? null,
			rest_seconds: e.rest_seconds ?? null,
			notes: e.notes ?? null,
			sets: e.sets.map((s) => {
				const range = s.rep_range as { start: unknown; end: unknown } | null | undefined;
				return {
					type: s.type,
					weight_kg: pick(s, 'weight_kg'),
					reps: pick(s, 'reps'),
					distance_meters: pick(s, 'distance_meters'),
					duration_seconds: pick(s, 'duration_seconds'),
					custom_metric: pick(s, 'custom_metric'),
					...(range && (range.start !== null || range.end !== null) ? { rep_range: range } : {})
				};
			})
		}))
	};
}
