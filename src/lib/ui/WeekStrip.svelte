<script lang="ts">
	import { dayShort, listOf, t } from '../i18n';
	import type { DayView } from '../week';
	import Dumbbell from './Dumbbell.svelte';
	import Glyph from './Glyph.svelte';
	import { badgeOf, plainDay } from './icons';

	let { days, link = true }: { days: DayView[]; /** Each day links to its card below. */ link?: boolean } = $props();

	/** One word under a competition day: the cell is narrow, and the card below says the rest. */
	const tag = (d: DayView) => {
		const e = d.events.find((x) => x.match);
		return e ? (e.dayWord === 'MD' ? t`match` : e.dayWord === 'race day' ? t`race` : t`comp`) : '';
	};

	/** The whole cell in words, for a screen reader: the pictures in it are decoration. */
	const say = (d: DayView) =>
		[
			d.name,
			d.labels.length ? listOf(d.labels.map(plainDay)) : '',
			d.lift ? `${d.lift.title}, ${badgeOf(d.lift).text}` : d.free ? t`lifting day with no routine` : '',
			...d.events.map((e) => e.label)
		]
			.filter(Boolean)
			.join(': ') || d.name;
</script>

{#snippet cell(d: DayView)}
	<span class="s-day" aria-hidden="true">{dayShort(d.weekday)}</span>
	<span class="s-marks" aria-hidden="true">
		{#if d.lift}<span class={['s-lift', badgeOf(d.lift).tone]}><Dumbbell /></span>{:else if d.free}<span class="s-lift free"><Dumbbell /></span>{/if}
		{#each d.events as e (e.id)}<span class="s-sport"><Glyph name={e.sport} /></span>{/each}
		{#if !d.lift && !d.free && d.events.length === 0}<span class="s-rest">–</span>{/if}
	</span>
	<span class="s-md" aria-hidden="true">{tag(d)}</span>
{/snippet}

<nav class="strip" aria-label={t`The week at a glance`}>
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
