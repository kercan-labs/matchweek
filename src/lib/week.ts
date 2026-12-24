import { dateShort, dayLong, dayShort, dayTitle, listOf, setLocale, t, type Locale } from './i18n';
import { dayCode, sportWord, untitled } from './words';
import { parseDayPrefix, withDay } from './dayprefix';
import { describeFinding, describeTrim, matchDayLabel, movedCause, shortCause, type Described } from './describe';
import { fitsPlace, profileRoutine } from './engine/classify';
import { BASELINE_WEEKS, loadReport, sportWeek } from './load';
import { eventLabel, hoursAfter, loadsLegs, noLegHoursAfter, profileOf, withDayLoad, minutesOf } from './engine/sports';
import { dayGap, DEFAULT_LIFT_MINUTES, eventEnd } from './engine/time';
import { applyTrims, evaluateSession, trimsFor } from './engine/evaluate';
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
	/**
	 * Which week to plan. Left out, it is the current week until its last lifting day is over,
	 * and the week after from then on.
	 */
	which?: 'this' | 'next';
	/** The language of every sentence in the result. */
	locale?: Locale;
}

export interface Reason {
	text: string;
	rule?: RuleId;
	/** The rule behind it in a plain sentence, for whoever asks why. */
	detail?: string;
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
	/** A workout from this routine is already logged in the week shown; `weekday` is the day it was really done. */
	done?: { weekday: Weekday; otherDay: boolean };
	/** Another free day on which this session would fit without being cut down. */
	fitsInFullOn?: { weekday: Weekday; minute: number };
}

export interface DayView {
	weekday: Weekday;
	name: string;
	events: { id: string; sport: string; minute: number; label: string; match: boolean; dayWord: string }[];
	/** Where the day sits next to the competitions around it: "MD+1", "MD-1". Both when it is both. */
	labels: string[];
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
	/** The sports in the athlete's week: the evidence shown is narrowed to these. */
	sports: string[];
	changes: number;
	lifts: number;
	/** How many of the week's sessions are already logged in Hevy. */
	done: number;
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
	/** One-off events outside the week shown, a sentence each: those that still count, and those not in the plan yet. */
	outside: string[];
	/** The plan is for the week after the current one. */
	next: boolean;
	/** The moment the week shown ends, epoch milliseconds. A lighter week switched on for it lasts until then. */
	until: number;
	/** Injury-prevention work the sport's evidence supports and the week lacks. Suggestions only: never added. */
	prevention: { short: string; text: string; rule: RuleId }[];
	/** Where a full leg session would fit this week, as a sentence; absent when the week has no competition or no leg routine. */
	legRoom?: string;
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
		title: routine.title || untitled(),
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
	if (p.legSets) parts.push(p.legFailureSets ? t`${p.legSets} leg sets, ${p.legFailureSets} to failure` : t`${p.legSets} leg sets`);
	if (p.jumpSets) parts.push(t`${p.jumpSets} jump sets`);
	if (p.upperSets) parts.push(t`${p.upperSets} upper-body sets`);
	return parts.join(' · ') || t`No leg or upper-body sets`;
}

/** "24 Dec" from "2026-12-24". */
const shortDate = (date: string, withMonth = true) => (withMonth ? dateShort(date) : String(Number(date.slice(8, 10))));

/** A taper covers the two weeks before the competition (R12; the main meta-analysis found two weeks best). */
const TAPER_DAYS = 14;
const DAY_MS = 86_400_000;
/** How far back a one-off competition can still hold lifting back: the longest gap any sport asks for. */
const REACH_BACK_WEEKS = 3;

const cleanTitle = (title: string) => parseDayPrefix(title)?.rest || title.trim() || untitled();
const AREA_WORD: Record<string, () => string> = { chest: () => t`chest`, back: () => t`back`, shoulders: () => t`shoulders`, arms: () => t`arms`, legs: () => t`legs` };
const areaWord = (area: string): string => AREA_WORD[area]?.() ?? area;
/** "Lighter: …" with its cause, as one sentence. */
const lighter = (cause: string): string => t`Lighter: ${cause}.`;

export function buildWeek({ routines, muscles, schedule, sessions, now: at, which, locale }: WeekInput): Week {
	// The whole week is built in one go, in the language asked for; without one, the language already in use.
	if (locale) setLocale(locale);
	const habit = habits(sessions, schedule.timeZone);
	const latest = Math.max(0, ...sessions.map((s) => s.start));
	const now = at ?? latest;
	const zone = safeTimeZone(schedule.timeZone);
	const weekly = schedule.events.filter((e) => !e.date);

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

	// Which week this is. Once the last lifting day of the current week is over there is nothing
	// left in it to plan, so the plan is for the week after: on a Sunday evening it is next week's.
	const current = weekOf(zone, now);
	const over = (slot: LiftSlot) => current.start + (slot.weekday * 1440 + slot.startMinute + (slot.durationMinutes ?? DEFAULT_LIFT_MINUTES)) * 60_000 <= now;
	const next = which === 'next' || (which === undefined && at !== undefined && !guessedDays && slots.size > 0 && [...slots.values()].every(over));
	const thisWeek = next ? weekOf(zone, current.start + 7 * DAY_MS + DAY_MS / 2) : current;
	// From here on nothing is planned before this moment: the start of the week shown, or now if it has begun.
	const from = Math.max(now, thisWeek.start);

	// One-off sessions get their weekday from their date. Those in the week shown are on the plan.
	// Those shortly before or after it are not shown on a day, but the rules still see them: a race
	// next Monday reaches back into this weekend, and a marathon last Sunday into most of this week.
	const around = withDayLoad(schedule.events.flatMap((e): SportEvent[] => {
		if (!e.date) return [e];
		const index = Math.round((Date.parse(`${e.date}T00:00:00Z`) - Date.parse(`${thisWeek.dates[0]}T00:00:00Z`)) / DAY_MS);
		const week = Math.floor(index / 7);
		if (!Number.isFinite(index) || week < -REACH_BACK_WEEKS || week > 1) return [];
		return [{ ...e, weekday: (((index % 7) + 7) % 7) as Weekday, ...(week === 0 ? {} : { week }) }];
	}));
	const events = around.filter((e) => !e.week);
	// The competitions marked as the big one, with the instant each starts. One on a date may be next week.
	const big = schedule.events.flatMap((e) => {
		if (e.kind !== 'match') return [];
		if (e.date && e.key) {
			const [y, m, d] = e.date.split('-').map(Number);
			return [{ event: e, starts: zonedInstant(zone, y, m, d, e.startMinute) }];
		}
		return !e.date && (e.keyUntil ?? 0) > now ? [{ event: e, starts: e.keyUntil as number }] : [];
	}).filter((b) => b.starts > from);
	const lighterOn = (schedule.lightUntil ?? 0) > from;

	const plan = planWeek([...slots.values()], included.map((r) => r.planned), around);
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
				text: lighter(layoff.week === 1 ? t`first week back after ${layoff.daysOff} days without leg work` : t`week ${layoff.week} of ${layoff.weeks} back after ${layoff.daysOff} days without leg work`),
				rule: 'R18'
			}
		: spike
			? { text: lighter(t`${spike.planned} leg sets planned, your last ${BASELINE_WEEKS} weeks averaged ${Math.round(spike.usual)}`), rule: 'R17' }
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
		if (lighterOn) p.more.push({ text: lighter(t`this is your lighter week (deload)`), rule: 'R20' });
		if (p.taper) {
			const e = p.taper.event;
			const peak = profileOf(e).dayWord === 'MD';
			const days = Math.round((p.taper.starts - thisWeek.start) / 86_400_000 - 0.5);
			const what = eventLabel(e, 'match').toLowerCase();
			// This week by its day, next week as "next Sunday's", further out by its date.
			const target =
				days < 7
					? t`${dayLong(Math.max(0, days))}'s ${what}`
					: days < 14
						? t`next ${dayLong(days - 7)}'s ${what}`
						: e.date
							? t`your ${what} on ${shortDate(e.date)}`
							: t`your ${what}`;
			p.more.push({ text: lighter(peak ? t`peak week for ${target}` : t`taper for ${target}`), rule: 'R12' });
		}
	}
	const planned = total();
	if (capReason && placed.some((p) => p.more.includes(capReason))) {
		loadNotes.push(
			layoff
				? {
						text:
							layoff.weeks === 1
								? t`You are coming back from ${layoff.daysOff} days without leg work. Leg sets step back up over 1 week; this is week ${layoff.week}. If the break was for an injury or illness, follow your clinician first.`
								: t`You are coming back from ${layoff.daysOff} days without leg work. Leg sets step back up over ${layoff.weeks} weeks; this is week ${layoff.week}. If the break was for an injury or illness, follow your clinician first.`,
						rule: 'R18'
					}
				: { text: t`Leg sets were set to jump from about ${Math.round(spike?.usual ?? 0)} a week to ${before.legs}. The plan holds them at ${planned.legs}. This is a cap on a sudden jump, not an injury threshold.`, rule: 'R17' }
		);
	}
	if (report.upperJump) {
		loadNotes.push({ text: t`Upper-body sets are up from about ${Math.round(report.upperJump.usual)} a week to ${report.upperJump.planned}. Left as it is: the evidence on sudden jumps is about leg and whole-body load.`, rule: 'R17' });
	}
	if (report.repeated) {
		loadNotes.push({ text: t`In ${report.repeated.weeks} of your last ${report.repeated.of} weeks with a competition, hard leg work ended inside the 48–72 hours before it. This week's plan moves or lightens it.`, rule: 'R19' });
	}
	const suggestLighter: Reason | undefined =
		report.lighter && !lighterOn
			? {
					text:
						report.lighter.reason === 'block'
							? t`${report.lighter.weeks} weeks in a row at your usual load or above, with no lighter week. A lighter week keeps the sessions and the weight and halves the sets. Common practice, not a proven need.`
							: t`${report.lighter.exercises} of your lifts have stayed 5% or more below their recent best for two weeks. A lighter week is a reasonable response; if it comes with pain or unusual tiredness, see a professional instead.`,
					rule: 'R20'
				}
			: undefined;
	const sport = sportWeek(events);
	const hardest = (['legs', 'jump', 'upper', 'trunk'] as const).filter((k) => sport.regions[k] === Math.max(2, ...Object.values(sport.regions)));
	const REGION = { legs: t`legs`, jump: t`jumping and sprinting`, upper: t`shoulders and upper body`, trunk: t`trunk and lower back` };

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
			const day = dayLong(a.movedFrom);
			const there = slots.get(a.movedFrom);
			const cause = there ? worstFinding(evaluateSession(there, planned, around)) : undefined;
			const occupant = plan.assignments.find((o) => o.slotId === there?.id);
			const occupantTitle = occupant && included.find((r) => r.routine.id === occupant.routineId)?.routine.title;
			if (cause && there) {
				moved = { text: t`Moved from ${day}: ${movedCause(cause, there, around)}.`, rule: cause.rule, detail: describeFinding(cause, there, around).detail };
			} else if (occupantTitle) {
				// Said so that the reader does not wonder why this one may sit where the other could not.
				moved = { text: `${t`Moved from ${day} to make room for ${cleanTitle(occupantTitle)}.`}${a.findings.length === 0 ? ` ${t`Nothing limits this session on its new day.`}` : ''}` };
			} else if (!there) {
				moved = { text: t`Moved from ${day}, which is not one of your lifting days.` };
			} else if (there && !fitsPlace(planned.needs, there.place, homeDays)) {
				const kind = planned.needs === 'gym' ? t`a gym routine` : t`a home routine`;
				const dayKind = there.place === 'gym' ? t`a gym day` : there.place === 'home' ? t`a home day` : t`an outdoor day`;
				moved = { text: t`Moved from ${day}: it is ${kind}, and ${day} is ${dayKind}.` };
			} else {
				moved = { text: t`Moved from ${day}: the week fits better this way.` };
			}
		}

		let trimmed: LiftCard['trimmed'];
		let exercises = routine.exercises;
		if (p.trims.length) {
			const cause = a.trims.length ? (worstFinding(a.findings) ?? a.findings[0]) : undefined;
			const result = trimExercises(routine.exercises, muscles, p.trims);
			exercises = result.exercises;
			const reasons: Reason[] = [
				...(cause ? [{ text: lighter(shortCause(cause, slot, around)), rule: cause.rule }] : []),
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
		// Only where a rule about this day cut it: a taper or a lighter week follows the session to any day.
		if (trimmed && a.trims.length && !p.taper && !lighterOn) {
			for (let step = 1; step < 7 && !fitsInFullOn; step++) {
				const weekday = ((slot.weekday + step) % 7) as Weekday;
				if (takenDays.has(weekday)) continue;
				const minute = minuteFor(weekday);
				if (fitsInFull({ id: 'probe', weekday, startMinute: minute }, planned, around)) fitsInFullOn = { weekday, minute };
			}
		}

		// Nothing left to do (a leg day inside the first days after a marathon): the session is skipped, and not sent.
		const skipped = exercises.length === 0;
		if (trimmed && skipped) trimmed = { ...trimmed, text: t`Skip this session: ${trimmed.text.slice(lighter('').length - 1)} It is all leg work, and none is planned yet.` };
		const short: string[] = [];
		if (moved) short.push(moved.text);
		if (trimmed) short.push(trimmed.text);
		// An unchanged session that still has something worth knowing says it in one sentence.
		if (short.length === 0 && a.remaining.length) short.push(`${describeFinding(a.remaining[0], slot, around).headline}.`);
		cards.set(slot.weekday, {
			routineId: routine.id,
			title,
			minute: slot.startMinute,
			...(slot.place ? { place: slot.place } : {}),
			badge: moved && trimmed ? 'moved, lighter' : moved ? 'moved' : trimmed ? 'lighter' : 'unchanged',
			short,
			// Counted from the exercises as they will be sent, so the card and the routine in Hevy agree.
			load: skipped ? t`Skipped this week` : loadText(trimmed ? { ...planned, ...after(routine, p.trims) } : planned),
			...(moved ? { moved } : {}),
			...(trimmed ? { trimmed } : {}),
			// Two matches on one day can say the same thing in the same words: once is enough.
			notes: a.remaining
				.map((f) => describeFinding(f, slot, around))
				.filter((n, i, all) => all.findIndex((x) => x.rule === n.rule && x.headline === n.headline && x.detail === n.detail) === i),
			stillTooClose: a.remaining.some((f) => f.severity === 'conflict'),
			...(fitsInFullOn ? { fitsInFullOn } : {})
		});

		// The whole week goes to the Matchweek folder, unchanged sessions included, so the athlete
		// follows the week from one place and the originals are never opened for editing.
		if (exercises.length > 0) {
			const card = cards.get(slot.weekday) as LiftCard;
			const newTitle = copyTitle(slot.weekday, dayLabels(slot.weekday, around, false, true).map(dayCode).join(' / ') || undefined, routine.title, card.badge);
			const why = [moved?.text, trimmed?.text, ...(trimmed?.more ?? []).map((r) => r.text)].filter(Boolean).join(' ') || t`Unchanged this week.`;
			const shortOfFailure = p.trims.some((x) => x.kind === 'cap-leg-sets' || x.kind === 'no-failure-sets' || x.kind === 'lighter-week');
			const guide = trimmed ? ` ${shortOfFailure ? t`Keep your usual weight and stop every leg set 2–3 reps short of failure.` : t`Keep your usual weight.`}` : '';
			sends.push({
				routineId: routine.id,
				originalTitle: routine.title,
				newTitle,
				day: dayTitle(slot.weekday),
				changed: card.badge !== 'unchanged',
				body: toRoutineBody(exercises, newTitle, `${t`Made by Matchweek from "${routine.title.slice(0, 80)}".`} ${why}${guide}`.slice(0, 900))
			});
		}
	}

	// 5. Check the finished plan against every rule once more. Nothing here should ever fire.
	const problems: string[] = [];
	const hasHomeDays = homeDays;
	for (const p of placed) {
		const slot = slotById.get(p.a.slotId) as LiftSlot;
		const name = cleanTitle(p.routine.title);
		if (!fitsPlace(p.planned.needs, slot.place, hasHomeDays)) problems.push(t`${name} needs equipment that ${dayLong(slot.weekday)} does not have.`);
		const ownDay = p.planned.plannedDay !== undefined && [...slots.values()].some((s) => s.weekday === p.planned.plannedDay && fitsPlace(p.planned.needs, s.place, hasHomeDays));
		if (ownDay && p.a.movedFrom !== undefined) {
			// A session leaves its day only for a day where, as it is sent, nothing objects; and if it was cut there, its own day would have cut more.
			if (p.a.remaining.some((f) => f.severity !== 'note')) problems.push(t`${name} was moved to ${dayLong(slot.weekday)}, where a rule objects to it.`);
			const home = [...slots.values()].find((s) => s.weekday === p.planned.plannedDay) as LiftSlot;
			const there = evaluateSession(home, p.planned, around);
			const cutThere = p.planned.totalSets - applyTrims(p.planned, trimsFor(p.planned, there, (after) => evaluateSession(home, after, around))).totalSets;
			if (p.a.removedSets > 0 && p.a.removedSets >= cutThere) problems.push(t`${name} was moved to ${dayLong(slot.weekday)} and cut more than on its own day.`);
		}
		const result = trimExercises(p.routine.exercises, muscles, p.trims);
		for (const c of result.changes) {
			if (c.after > c.before) problems.push(t`${name}: ${c.title} gained sets.`);
			if (c.after === 1 && c.before > 1) problems.push(t`${name}: ${c.title} was left with one set.`);
		}
	}

	const freeDay = (slot: LiftSlot) => {
		const waiting = plan.unassigned.length > 0;
		const kind = slot.place === 'gym' ? t`gym` : slot.place === 'home' ? t`home` : slot.place === 'outdoor' ? t`bodyweight` : '';
		return {
			minute: slot.startMinute,
			...(slot.place ? { place: slot.place } : {}),
			reason: !kind
				? t`No routine left to place.`
				: !included.some((r) => fitsPlace(r.planned.needs, slot.place, true))
					? t`No ${kind} routine yet.`
					: waiting
						? t`No ${kind} routine fits here this week.`
						: t`No ${kind} routine left to place.`
		};
	};

	const sportsCompeting = new Set(around.filter((e) => e.kind === 'match').map((e) => e.sport)).size;
	const days: DayView[] = DAY_LONG.map((_, d) => {
		const name = dayTitle(d);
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
					sport: e.sport,
					minute: e.startMinute,
					label: e.date ? `${eventLabel(e, e.kind)} · ${shortDate(e.date)}` : eventLabel(e, e.kind),
					dayWord: profileOf(e).dayWord,
					match: e.kind === 'match'
				})),
			labels: dayLabels(weekday, around, sportsCompeting > 1),
			...(lift ? { lift } : {}),
			...(!lift && slots.has(weekday) && !guessedDays ? { free: freeDay(slots.get(weekday) as LiftSlot) } : {})
		};
	});

	// What is already done, by routine and not by day: a session done from the copy or from the
	// athlete's own routine, on its day or another, is the same session. Each workout marks one card.
	const weekEnd = thisWeek.start + 7 * DAY_MS;
	for (const s of [...sessions].filter((s) => s.routineId && s.start >= thisWeek.start && s.start < weekEnd).sort((a, b) => a.start - b.start)) {
		const on = Math.min(6, Math.floor((s.start - thisWeek.start) / DAY_MS)) as Weekday;
		const open = days.filter((d) => d.lift && !d.lift.done && d.lift.routineId === s.routineId);
		const day = open.find((d) => d.weekday === on) ?? open[0];
		if (day?.lift) day.lift.done = { weekday: on, otherDay: day.weekday !== on };
	}

	const anySlot = [...slots.values()][0];
	// Which of the athlete's own lifting days take a full leg session at the usual hour, if any.
	const openLiftDays = plan.openLegDays.filter((d) => slots.has(d));
	const legRoom =
		events.some((e) => e.kind === 'match') && included.some((r) => r.planned.lowerLoad === 'hard' || r.planned.lowerLoad === 'high') && anySlot
			? openLiftDays.length
				? t`A full leg session fits this week on ${listOf(openLiftDays.map((d) => dayLong(d)))}, at ${clock(anySlot.startMinute)}.`
				: plan.openLegDays.length
					? t`A full leg session fits this week only on days you do not lift: ${listOf(plan.openLegDays.map((d) => dayLong(d)))}.`
					: t`No day this week takes a full leg session without breaking a rule, so a leg day is kept short.`
			: undefined;
	return {
		days,
		range: now > 0 ? `${dayShort(0)} ${shortDate(thisWeek.dates[0], thisWeek.dates[0].slice(0, 7) !== thisWeek.dates[6].slice(0, 7))} – ${dayShort(6)} ${shortDate(thisWeek.dates[6])}` : '',
		outside: outsideNotes(schedule.events, around, thisWeek.dates),
		sports: [...new Set(schedule.events.map((e) => e.sport))],
		next,
		until: thisWeek.start + 7 * DAY_MS,
		prevention: preventionFor(placed.map((p) => ({ weekday: (slotById.get(p.a.slotId) as LiftSlot).weekday, titles: p.routine.exercises.map((e) => e.title), cut: p.a.removedSets > 0, startMinute: (slotById.get(p.a.slotId) as LiftSlot).startMinute })), events),
		changes: [...cards.values()].filter((c) => c.moved || c.trimmed).length,
		lifts: cards.size,
		done: days.filter((d) => d.lift?.done).length,
		liftDays: guessedDays ? cards.size : slots.size,
		guessedDays,
		unplaced: plan.unassigned.map((id) => {
			const { routine, planned } = included.find((r) => r.routine.id === id) as (typeof included)[number];
			const recent = planned.daysSinceDone !== undefined && planned.daysSinceDone <= 7;
			return {
				title: cleanTitle(routine.title),
				reason:
					slots.size === 0
						? t`No lifting days are known yet.`
						: guessedDays
							? t`Left for next week: it does not fit this week without breaking a rule.`
						: `${slots.size === 1 ? t`Left for next week: ${included.length} routines, 1 lifting day.` : t`Left for next week: ${included.length} routines, ${slots.size} lifting days.`} ${
								recent ? t`You did this one most recently.` : t`The others fit around this week's sport better.`
							}`
			};
		}),
		heads: plan.backToBack.map(([a, b, area]) => {
			const first = dayLong((slotById.get(a) as LiftSlot).weekday);
			const second = dayLong((slotById.get(b) as LiftSlot).weekday);
			const part = areaWord(area);
			return t`${part.charAt(0).toUpperCase()}${part.slice(1)} is trained on ${first} and again on ${second}. No other arrangement avoids it without breaking a match rule.`;
		}),
		weekNotes: anySlot ? plan.weekFindings.map((f) => describeFinding(f, anySlot, around)) : [],
		routines: read.map((r) => ({ id: r.routine.id, title: r.routine.title || untitled(), auto: r.auto, needs: r.needs })),
		...(legRoom ? { legRoom } : {}),
		problems,
		load: {
			weeks: report.weeks.map((w, i) => ({
				label: i === report.weeks.length - 1 ? t`last week` : t`${report.weeks.length - i} weeks ago`,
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
						sport: `${sport.sessions === 1 ? t`Sport this week: 1 session, about ${sport.minutes} min` : t`Sport this week: ${sport.sessions} sessions, about ${sport.minutes} min`}${
							hardest.length ? t`, hardest on ${hardest.map((k) => REGION[k]).join('; ')}` : ''
						}. ${t`An estimate, never added to your gym load.`}`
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
/** App default: no Nordic suggestion inside the first day after a match. */
const NORDIC_HOURS_AFTER_MATCH = 24;
const CUFF = /external rotation|face pull|y[- ]?t[- ]?w|pull[- ]?apart|reverse fly|rear delt|scap|cuff/i;

/**
 * R13 and R15: what the sport's prevention evidence asks for and this week's sessions do not
 * contain. Read from exercise names; the app never adds an exercise, it only says so.
 */
function preventionFor(sessions: readonly { weekday: Weekday; titles: string[]; cut?: boolean; startMinute?: number }[], events: readonly SportEvent[]): Week['prevention'] {
	const out: Week['prevention'] = [];
	if (sessions.length === 0) return out;
	const plays = (...sports: string[]) => events.some((e) => sports.includes(e.sport));
	const all = sessions.flatMap((s) => s.titles);

	if (plays('football', 'fiveaside')) {
		const missing = [NORDIC.test(all.join('|')) ? '' : t`Nordic hamstring curl`, COPENHAGEN.test(all.join('|')) ? '' : t`Copenhagen plank`].filter(Boolean);
		if (missing.length) {
			// Nordics leave the hamstrings sore: never the day of a match or the three days before it (R13).
			const matches = events.filter((e) => e.kind === 'match');
			const daysToNext = (weekday: number) => Math.min(7, ...matches.map((m) => (((m.weekday - weekday) % 7) + 7) % 7));
			// A session this week's plan already had to cut down (too soon after a match of any sport, or too close to one) is not the place for more hamstring work.
			// Nor is the first day after a match of any sport: the one scheduling study (Lovell2018sched) had a day in between and one sport.
			const WEEK = 7 * 24 * 60;
			const sinceMatch = (s: { weekday: number; startMinute?: number }) =>
				Math.min(WEEK, ...matches.map((m) => (((s.weekday * 1440 + (s.startMinute ?? 18 * 60) - (m.weekday * 1440 + m.startMinute + minutesOf(m))) % WEEK) + WEEK) % WEEK));
			const open = sessions.filter((s) => !s.cut && sinceMatch(s) >= NORDIC_HOURS_AFTER_MATCH * 60);
			const best = [...(open.length ? open : sessions)].sort((a, b) => daysToNext(b.weekday) - daysToNext(a.weekday))[0];
			const days = open.length ? daysToNext(best.weekday) : 0;
			const where =
				matches.length === 0
					? t`Any lifting day works, for example ${dayLong(best.weekday)}.`
					: days >= 4
						? days === 7
							? t`Best day: ${dayLong(best.weekday)}, a full week before your next match.`
							: t`Best day: ${dayLong(best.weekday)}, ${days} days before your next match.`
						: t`No good day this week: every lifting day is within three days of a match, within a day after one, or already cut down for one. Leave it for a quieter week.`;
			out.push({
				short: t`Once a week: ${listOf(missing)}.`,
				text: `${missing.length === 2 ? t`Not in this week's sessions. In trials with footballers, teams that did these exercises about once a week in season had fewer hamstring and groin injuries. That is a finding about the exercise in those teams, not a promise for you, and not something this schedule has been tested for.` : t`Not in this week's sessions. In trials with footballers, teams that did this exercise about once a week in season had fewer hamstring and groin injuries. That is a finding about the exercise in those teams, not a promise for you, and not something this schedule has been tested for.`} ${where}`,
				rule: 'R13'
			});
		}
	}
	if (plays('volleyball', 'padel', 'handball', 'swimming', 'tennis')) {
		const n = sessions.filter((s) => s.titles.some((t) => CUFF.test(t))).length;
		if (n < 2) {
			const inWeek = n === 0 ? t`It is in none of your sessions this week.` : t`It is in one of your sessions this week.`;
			out.push({
				short: t`Two to three times a week: shoulder external-rotation work.`,
				text: plays('swimming')
					? `${inWeek} ${t`In swimmers, band or light-weight work for the external rotators and shoulder blades two to three times a week kept rotator strength in balance over a season. It is strength work: no trial shows it lowers injuries.`}`
					: plays('tennis')
						? `${inWeek} ${t`In tennis players, a few weeks of band and light-dumbbell rotator work raised rotator strength and serve speed. Said as support for the serve: no tennis trial shows it prevents injury.`}`
						: `${inWeek} ${t`Two to three times a week is the dose from the one injury trial, in handball players; for other hitting sports it is carried over, not tested.`}`,
				rule: 'R15'
			});
		}
	}
	return out;
}

/**
 * Where a day sits next to the competitions around it, in the sport's own words: "MD", "MD-1",
 * "race day -2". A day that is both the day after one competition and the day before another
 * carries both labels. Two days away is only said when nothing is closer.
 */
export function dayLabels(weekday: Weekday, events: readonly SportEvent[], withSport = false, far = false): string[] {
	const matches = events.filter((e) => e.kind === 'match');
	const at = (direction: 'before' | 'after', days: number) =>
		matches
			.filter((m) => dayGap({ weekday }, m, direction) === days)
			.map((m) => `${matchDayLabel({ weekday }, m, direction)}${withSport ? ` ${m.sport === 'other' ? profileOf(m).label.toLowerCase() : sportWord(m.sport)}` : ''}`);
	const near = [...at('after', 1), ...at('before', 0), ...at('before', 1)];
	const labels = near.length ? near : [...at('before', 2), ...at('after', 2)].slice(0, 1);
	// A routine's name in Hevy always says where its day sits: the next competition if one is within
	// the week ("MD-4"), else the last one ("MD+3").
	if (far && labels.length === 0) labels.push(...[3, 4, 5, 6].flatMap((n) => at('before', n)).slice(0, 1));
	if (far && labels.length === 0) labels.push(...[3, 4, 5, 6].flatMap((n) => at('after', n)).slice(0, 1));
	return [...new Set(labels)];
}

/** One-off sessions outside the week shown: what they still do to it, or that they are not in it yet. */
function outsideNotes(all: readonly SportEvent[], around: readonly SportEvent[], dates: readonly string[]): string[] {
	const out: string[] = [];
	for (const e of around) {
		if (!e.week || !e.date) continue;
		const what = eventLabel(e, e.kind).toLowerCase();
		if (e.week < 0) {
			// Still inside its after-competition gap when the week begins.
			if (e.kind !== 'match' || !loadsLegs(e)) continue;
			const gap = hoursAfter(e);
			const opens = eventEnd(e) + gap.conflict * 60;
			const when = e.week === -1 ? t`Last ${dayLong(e.weekday)}'s ${what} (${shortDate(e.date)})` : t`Your ${what} on ${shortDate(e.date)}`;
			if (opens > 0) {
				const day = Math.floor(opens / 1440);
				const noLegs = eventEnd(e) + noLegHoursAfter(e) * 60 > 1440 ? t`, and the first three days after the race have no leg work at all` : '';
				out.push(`${day > 6 ? t`${when} still counts: until after this week leg sessions are kept short (up to 4 sets, none to failure)` : t`${when} still counts: until ${dayLong(day)} leg sessions are kept short (up to 4 sets, none to failure)`}${noLegs}.`);
			} else if (eventEnd(e) + gap.caution * 60 > 0) {
				// The second week after a marathon: leg work is allowed again, kept short.
				out.push(t`${when} still counts: this is the second week after it, so a leg session is at most a moderate one (up to 7 sets, none to failure).`);
			}
		} else if (e.kind === 'match' && loadsLegs(e) && e.weekday <= 2) {
			out.push(t`Next ${dayLong(e.weekday)}'s ${what} (${shortDate(e.date)}) already counts: the last days of this week are planned as the days before it.`);
		}
	}
	const counted = new Set(around.map((e) => e.id));
	for (const e of all) {
		if (!e.date || e.date <= dates[6]) continue;
		const near = around.find((a) => a.id === e.id);
		if (near && counted.has(e.id) && near.kind === 'match' && loadsLegs(near) && near.weekday <= 2) continue;
		// A big one within two weeks already tapers this week's lifting: say so instead of "not yet".
		const tapering = e.key === true && (Date.parse(e.date) - Date.parse(dates[6])) / DAY_MS < TAPER_DAYS;
		const what = eventLabel(e, e.kind).toLowerCase();
		out.push(tapering ? t`Your ${what} on ${shortDate(e.date)} is after this week, and its taper has started: lifting is already lighter.` : t`Your ${what} on ${shortDate(e.date)} is not in this week yet.`);
	}
	return out;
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
