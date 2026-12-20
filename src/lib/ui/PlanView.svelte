<script lang="ts">
	import { clock } from '../schedule';
	import type { Week } from '../week';
	import RuleDetail from './RuleDetail.svelte';

	let { week, onfix }: { week: Omit<Week, 'sends'>; /** Opens the setup at the lifting days. */ onfix?: () => void } = $props();

	const PLACE = { gym: 'Gym', home: 'Home', outdoor: 'Outdoor' } as const;
	const changeLine = (c: { title: string; change: string; before: number; after: number; softened: number }) =>
		c.change === 'removed'
			? `${c.title}: left out (${c.before} sets)`
			: c.change === 'fewer-sets'
				? `${c.title}: ${c.before} → ${c.after} sets${c.softened ? ', none to failure' : ''}`
				: `${c.title}: ${c.softened} set${c.softened === 1 ? '' : 's'} no longer to failure`;
</script>

{#each week.later as line, i (i)}<p class="muted">{line}</p>{/each}
<ol class="plan">
	{#each week.days as day (day.weekday)}
		{const lift = $derived(day.lift)}
		{const sport = $derived(day.events)}
		<li class={['card', !lift && sport.length === 0 && !day.free && 'rest']}>
			<h3>{day.name}</h3>
			{#if !lift && sport.length === 0 && !day.free}
				<p class="muted">Rest</p>
			{/if}
			{#if day.free}
				<div class="line">
					<span class="when">{clock(day.free.minute)}{day.free.place ? ` · ${PLACE[day.free.place]}` : ''}</span>
					<span class="muted">{day.free.reason}</span>
					{#if onfix}<button type="button" class="link" onclick={onfix}>Fix this</button>{/if}
				</div>
			{/if}
			{#if lift}
				<div class="line">
					<span class="when">{clock(lift.minute)}{lift.place ? ` · ${PLACE[lift.place]}` : ''}</span>
					<span class="what">{lift.title}</span>
					<span class={['badge2', lift.stillTooClose ? 'warn' : lift.badge === 'unchanged' ? 'ok' : 'chg']}>
						{lift.stillTooClose ? 'too close' : lift.badge}
					</span>
				</div>
				{#each lift.short as sentence, i (i)}<p class="why-line">{sentence}</p>{/each}
				{#if lift.stillTooClose && lift.notes[0]}<p class="why-line">Still: {lift.notes[0].headline}.</p>{/if}
				{#if lift.moved || lift.trimmed || lift.notes.length}
					<details class="why">
						<summary>Why?</summary>
						{#if lift.moved?.rule}<RuleDetail rule={lift.moved.rule} />{/if}
						{#if lift.trimmed}
							<ul class="changes">
								{#each lift.trimmed.changes as c, i (i)}<li>{changeLine(c)}</li>{/each}
							</ul>
							<p>{lift.trimmed.steps.join(' ')}</p>
							{#if lift.trimmed.rule}<RuleDetail rule={lift.trimmed.rule} />{/if}
							{#each lift.trimmed.more as extra, i (i)}
								<p>{extra.text}</p>
								{#if extra.rule}<RuleDetail rule={extra.rule} />{/if}
							{/each}
						{/if}
						{#each lift.notes as note, i (i)}
							<p>{note.headline}. {note.detail}</p>
							<RuleDetail rule={note.rule} />
						{/each}
					</details>
				{/if}
			{/if}
			{#each sport as e (e.id)}
				<div class="line sport">
					<span class="when">{clock(e.minute)}</span>
					<span class="what">{e.label}</span>
				</div>
			{/each}
		</li>
	{/each}
</ol>

{#if week.prevention.length}
	<section class="tips" aria-label="Suggestions for your sport">
		<h3>{week.prevention.length === 1 ? 'A suggestion' : `${week.prevention.length} suggestions`} for your sport</h3>
		{#each week.prevention as tip, i (i)}
			<p class="tip">{tip.short}</p>
			<details class="why">
				<summary>Why?</summary>
				<p>{tip.text} A suggestion only: Matchweek never adds exercises to your routines.</p>
				<RuleDetail rule={tip.rule} />
			</details>
		{/each}
	</section>
{/if}

{#if week.unplaced.length}
	<section class="waiting" aria-label="Left for next week">
		<h3>Left for next week</h3>
		{#each week.unplaced as u, i (i)}<p><strong>{u.title}.</strong> {u.reason}</p>{/each}
	</section>
{/if}
