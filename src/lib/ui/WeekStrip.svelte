<script lang="ts">
	import type { DayView } from '../week';
	import Dumbbell from './Dumbbell.svelte';
	import { badgeOf, SPORT_ICON } from './icons';

	let { days, link = true }: { days: DayView[]; /** Each day links to its card below. */ link?: boolean } = $props();

	/** "MD-1 volleyball" is "MD-1" here: the cell is narrow, and the card below says which sport. */
	const tags = (d: DayView) => [...new Set(d.labels.map((l) => l.split(' ')[0]))].slice(0, 2);

	/** The whole cell in words, for a screen reader: the pictures in it are decoration. */
	const say = (d: DayView) =>
		[
			d.name,
			d.labels.join(' and '),
			d.lift ? `${d.lift.title}, ${badgeOf(d.lift).text}` : d.free ? 'lifting day with no routine' : '',
			...d.events.map((e) => e.label)
		]
			.filter(Boolean)
			.join(': ') || d.name;
</script>

{#snippet cell(d: DayView)}
	<span class="s-day" aria-hidden="true">{d.name.slice(0, 3)}</span>
	<span class="s-marks" aria-hidden="true">
		{#if d.lift}<span class={['s-lift', badgeOf(d.lift).tone]}><Dumbbell /></span>{:else if d.free}<span class="s-lift free"><Dumbbell /></span>{/if}
		{#each d.events as e (e.id)}<span>{SPORT_ICON[e.sport] ?? SPORT_ICON.other}</span>{/each}
		{#if !d.lift && !d.free && d.events.length === 0}<span class="s-rest">–</span>{/if}
	</span>
	<span class="s-md" aria-hidden="true">{#each tags(d) as t (t)}<span>{t}</span>{/each}</span>
{/snippet}

<nav class="strip" aria-label="The week at a glance">
	<ol>
		{#each days as d (d.weekday)}
			<li class={[d.events.some((e) => e.match) && 'match', !d.lift && !d.free && d.events.length === 0 && 'quiet']}>
				{#if link}
					<a class="cell" href="#day-{d.weekday}" aria-label={say(d)}>{@render cell(d)}</a>
				{:else}
					<span class="cell" role="img" aria-label={say(d)}>{@render cell(d)}</span>
				{/if}
			</li>
		{/each}
	</ol>
</nav>
