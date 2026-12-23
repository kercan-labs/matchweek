<script lang="ts">
	import { clock } from '../schedule';
	import { dayLong, t } from '../i18n';
	import { competitionWord, gradeWord, placeWord } from '../words';
	import type { Week } from '../week';
	import Dumbbell from './Dumbbell.svelte';
	import { briefFor, gradeOf } from '../brief';
	import type { Sport } from '../engine/types';
	import { ruleFor } from '../evidence/bySport';
	import { profileOf } from '../engine/sports';
	import Glyph from './Glyph.svelte';
	import { badgeOf, plainDay } from './icons';
	import RuleDetail from './RuleDetail.svelte';
	import type { Snippet } from 'svelte';

	let {
		week,
		onfix,
		side,
		more
	}: {
		week: Omit<Week, 'sends'>;
		/** Opens the setup at the lifting days. */
		onfix?: () => void;
		/** Shown beside the week on a wide screen and under it on a phone: what to do with the plan. */
		side?: Snippet;
		/** Further folded panels, after the plan's own. */
		more?: Snippet;
	} = $props();

	/** A day needs a card of its own only when something about its session is worth reading. */
	const open = (day: Week['days'][number]) => Boolean(day.free || (day.lift && (badgeOf(day.lift).tone !== 'ok' || day.lift.notes.length > 0)));
	/** A session already logged in Hevy; the day is named only when it was not the planned one. */
	const doneText = (done: { weekday: number; otherDay: boolean }) => (done.otherDay ? t`Done ✓ on ${dayLong(done.weekday)}` : t`Done ✓`);
	const briefWord = (sport: Sport) => competitionWord(profileOf({ sport }).competition);
	const briefs = $derived(week.sports.slice(0, 3).map((s) => briefFor(s as Sport)));
	/** How strong the evidence behind a card's change is, in a word or two. */
	const grade = (rule: Parameters<typeof ruleFor>[0] | undefined) => (rule && rule !== 'P1' ? gradeOf(ruleFor(rule, week.sports)?.strength ?? '') : '');
	const changeLine = (c: { title: string; change: string; before: number; after: number; softened: number }) =>
		c.change === 'removed'
			? t`${c.title}: left out (${c.before} sets)`
			: c.change === 'fewer-sets'
				? c.softened
					? t`${c.title}: ${c.before} → ${c.after} sets, none to failure`
					: t`${c.title}: ${c.before} → ${c.after} sets`
				: c.softened === 1
					? t`${c.title}: 1 set no longer to failure`
					: t`${c.title}: ${c.softened} sets no longer to failure`;
</script>

{#each week.outside as line, i (i)}<p class="muted">{line}</p>{/each}
<div class={['plan-layout', side && 'with-side']}>
	<ol class="plan">
		{#each week.days as day (day.weekday)}
			{const lift = $derived(day.lift)}
			{const sport = $derived(day.events)}
			{const badge = $derived(lift ? badgeOf(lift) : undefined)}
			{const rest = $derived(!lift && sport.length === 0 && !day.free)}
			{#if open(day)}
				<li id="day-{day.weekday}" class={['card', sport.some((e) => e.match) && 'match']}>
					<h3>{day.name}{#each day.labels as label (label)}<span class="md">{plainDay(label)}</span>{/each}</h3>
					{#if day.free}
						<div class="line free">
							<span class="body">
								<span class="when">{clock(day.free.minute)}{day.free.place ? ` · ${placeWord(day.free.place)}` : ''}</span>
								<span class="muted">{day.free.reason}</span>
							</span>
							{#if onfix}<button type="button" class="link" onclick={onfix}>{t`Fix this`}</button>{/if}
						</div>
					{/if}
					{#if lift && badge}
						<div class="line">
							<span class="tile" aria-hidden="true"><Dumbbell /></span>
							<span class="body">
								<span class="what">{lift.title}</span>
								<span class="when">{clock(lift.minute)}{lift.place ? ` · ${placeWord(lift.place)}` : ''}</span>
							</span>
							<span class={['badge2', badge.tone]}>{badge.text}</span>
						</div>
						{#if lift.done}<p class="done-line"><span class="badge2 ok done">{doneText(lift.done)}</span></p>{/if}
						{#each lift.short as sentence, i (i)}<p class="why-line">{sentence}</p>{/each}
						{#if lift.stillTooClose && lift.notes[0]}<p class="why-line">{t`Still: ${lift.notes[0].headline}.`}</p>{/if}
						{#if lift.moved?.rule || lift.moved?.detail || lift.trimmed || lift.notes.length}
							<details class="why">
								<summary>{t`Why?`}{#if grade(lift.trimmed?.rule ?? lift.moved?.rule)}<span class="grade">{t`${gradeWord(grade(lift.trimmed?.rule ?? lift.moved?.rule))} evidence`}</span>{/if}</summary>
								{#if lift.moved?.detail}<p>{lift.moved.detail}</p>{/if}
								{#if lift.moved?.rule}<RuleDetail rule={lift.moved.rule} sports={week.sports} />{/if}
								{#if lift.trimmed}
									<ul class="changes">
										{#each lift.trimmed.changes as c, i (i)}<li>{changeLine(c)}</li>{/each}
									</ul>
									<p>{lift.trimmed.steps.join(' ')}</p>
									{#if lift.fitsInFullOn}<p class="muted">{t`In full, it would fit on ${dayLong(lift.fitsInFullOn.weekday)} at ${clock(lift.fitsInFullOn.minute)}.`}</p>{/if}
									{#if lift.trimmed.rule}<RuleDetail rule={lift.trimmed.rule} sports={week.sports} />{/if}
									{#each lift.trimmed.more as extra, i (i)}
										<p>{extra.text}</p>
										{#if extra.rule}<RuleDetail rule={extra.rule} sports={week.sports} />{/if}
									{/each}
								{/if}
								{#each lift.notes as note, i (i)}
									<p>{note.headline}. {note.detail}</p>
									<RuleDetail rule={note.rule} sports={week.sports} />
								{/each}
							</details>
						{/if}
					{/if}
					{#each sport as e (e.id)}
						<div class={['line', 'sport', e.match && 'match']}>
							<span class="tile" aria-hidden="true"><Glyph name={e.sport} /></span>
							<span class="what">{e.label}</span>
							<span class="when">{clock(e.minute)}</span>
						</div>
					{/each}
				</li>
			{:else}
				<!-- Nothing to decide on this day: one line. -->
				<li id="day-{day.weekday}" class={['row', rest && 'rest', sport.some((e) => e.match) && 'match']}>
					<h3>{day.name}</h3>
					<span class="row-body">
						{#if lift}<span class="row-item"><Dumbbell /><span class="what">{lift.title}</span><span class="when">{clock(lift.minute)}</span></span>{/if}
						{#each sport as e (e.id)}<span class="row-item sport"><Glyph name={e.sport} /><span class="what">{e.label}</span><span class="when">{clock(e.minute)}</span></span>{/each}
						{#if rest}<span class="muted">{t`Rest`}</span>{/if}
					</span>
					{#if lift?.done}<span class="badge2 ok done">{doneText(lift.done)}</span>{:else if lift && badge}<span class={['badge2', badge.tone]}>{badge.text}</span>{/if}
				</li>
			{/if}
		{/each}
	</ol>

	<div class="plan-side">
		{#if week.unplaced.length}
			<section class="waiting" aria-label={t`Left for next week`}>
				<h3>{t`Left for next week`}</h3>
				{#each week.unplaced as u, i (i)}<p><strong>{u.title}.</strong> {u.reason}</p>{/each}
			</section>
		{/if}
		{@render side?.()}
		{#if briefs.length}
			<details class="panel rules">
				<summary>{t`The rules for your sport`}</summary>
				{#if week.legRoom}<p>{week.legRoom}</p>{/if}
				{#each briefs as b (b.sport)}
					<div class="brief-sport">
						<h3><span class="tile sport" aria-hidden="true"><Glyph name={b.sport} /></span>{t`For ${b.name.toLowerCase()}`} <span class="grade">{t`after-${briefWord(b.sport)} hours: ${gradeWord(b.grade).toLowerCase()} evidence`}</span></h3>
						<ul>
							<li>{b.after}</li>
							<li>{b.before}</li>
							<li class="muted">{b.sure}</li>
						</ul>
					</div>
				{/each}
			</details>
		{/if}
		{#if week.prevention.length}
			<details class="panel tips">
				<summary>{week.prevention.length === 1 ? t`A suggestion for your sport` : t`${week.prevention.length} suggestions for your sport`}</summary>
				{#each week.prevention as tip, i (i)}
					<p class="tip">{tip.short}</p>
					<p>{tip.text} {t`A suggestion only: Matchweek never adds exercises to your routines.`}</p>
					<RuleDetail rule={tip.rule} sports={week.sports} />
				{/each}
			</details>
		{/if}
		{@render more?.()}
	</div>
</div>
