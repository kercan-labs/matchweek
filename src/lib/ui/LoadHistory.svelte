<script lang="ts">
	import type { Snippet } from 'svelte';
	import { t } from '../i18n';
	import type { LoadView } from '../week';
	import RuleDetail from './RuleDetail.svelte';

	let { load, actions }: { load: LoadView; /** What the reader can do about their load, shown first in the panel. */ actions?: Snippet } = $props();

	const top = $derived(Math.max(1, load.planned.legs, load.planned.upper, ...load.weeks.flatMap((w) => [w.legs, w.upper])));
	const rows = $derived([...load.weeks, { label: t`this week (plan)`, current: true, ...load.planned }]);
</script>

<details class="panel history">
	<summary>{t`Load history and lighter week`}</summary>
	{@render actions?.()}
	{#each load.notes as note, i (i)}
		<p>{note.text}</p>
		{#if note.rule}<RuleDetail rule={note.rule} />{/if}
	{/each}
	{#if load.hasHistory}
		<table class="loadtable">
			<caption class="visually-hidden">{t`Working sets per week from your Hevy history, and this week's plan`}</caption>
			<thead><tr><th scope="col">{t`Week`}</th><th scope="col">{t`Leg sets`}</th><th scope="col">{t`Upper-body sets`}</th></tr></thead>
			<tbody>
				{#each rows as row (row.label)}
					<tr class={['current' in row && 'current']}>
						<th scope="row">{row.label}</th>
						{#each [row.legs, row.upper] as n, i (i)}
							<td>
								<svg width="90" height="12" viewBox="0 0 90 12" aria-hidden="true" focusable="false">
									<rect class="lb-track" x="0" y="4" width="90" height="4" rx="2" />
									{#if n > 0}<rect class="lb-bar" x="0" y="2" width={Math.max(4, (n / top) * 90)} height="8" rx="4" />{/if}
								</svg>
								<span class="n">{n}</span>
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<p class="muted">{t`No workouts in the last six weeks yet, so there is nothing to compare this week with.`}</p>
	{/if}
	{#if load.sport}<p class="muted">{load.sport}</p>{/if}
	<p class="muted">{t`Compared with your own recent weeks only. No injury-risk estimate.`}</p>
</details>
