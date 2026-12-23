<script lang="ts">
	import { page } from '$app/state';
	import { DEMO_ATHLETES, DEMO_MUSCLES, DEMO_NOW, demoRoutines, demoSessions } from '#lib/demo.ts';
	import { t } from '#lib/i18n/index.ts';
	import { sportShort } from '#lib/words.ts';
	import type { Schedule } from '#lib/schedule.ts';
	import FolderPreview from '#lib/ui/FolderPreview.svelte';
	import LoadHistory from '#lib/ui/LoadHistory.svelte';
	import PlanView from '#lib/ui/PlanView.svelte';
	import Setup from '#lib/ui/Setup.svelte';
	import { buildWeek } from '#lib/week.ts';

	// A link can open one athlete's week: /demo?athlete=padel.
	const first = DEMO_ATHLETES.find((a) => a.id === page.url.searchParams.get('athlete')) ?? DEMO_ATHLETES[0];
	let athlete = $state(first.id);
	let schedule = $state<Schedule>(first.schedule);
	let editing = $state(false);
	const current = $derived(DEMO_ATHLETES.find((a) => a.id === athlete));
	// Three weeks first, by the name of their sport; the rest are one tap further.
	const featured = DEMO_ATHLETES.filter((a) => a.sport);
	const others = DEMO_ATHLETES.filter((a) => !a.sport);
	const week = $derived(
		buildWeek({ routines: demoRoutines(athlete), muscles: DEMO_MUSCLES, schedule, sessions: demoSessions(athlete), now: DEMO_NOW })
	);

	function choose(id: string) {
		const next = DEMO_ATHLETES.find((a) => a.id === id);
		if (!next) return;
		athlete = id;
		schedule = next.schedule;
		editing = false;
	}
</script>

<svelte:head><title>{t`Demo week · Matchweek`}</title></svelte:head>

{#if editing}
	<h1>{t`Demo week`}</h1>
	<Setup
		{schedule}
		suggested={[]}
		now={DEMO_NOW}
		routines={week.routines}
		onsave={(next) => {
			schedule = next;
			athlete = '';
			editing = false;
		}}
		oncancel={() => (editing = false)}
	/>
{:else}
	<div class="page-head demo-head">
	<h1>{t`Demo week`}</h1>
	<div class="presets" role="group" aria-label={t`Sample athletes`}>
		{#each featured as a (a.id)}
			<button type="button" class="secondary" aria-pressed={athlete === a.id} onclick={() => choose(a.id)}>{sportShort(a.sport!)}</button>
		{/each}
		<details class="more-sports" open={others.some((a) => a.id === athlete)}>
			<summary class="button secondary">{t`More`}</summary>
			<div class="more-list">
				{#each others as a (a.id)}
					<button type="button" class="secondary" aria-pressed={athlete === a.id} onclick={() => choose(a.id)}>{a.label()}</button>
				{/each}
			</div>
		</details>
	</div>
	</div>
	<p class="muted range">{t`A made-up athlete.`} {#if current}{current.about()}{:else}{t`Your own sport week.`}{/if} {t`Nothing here is saved.`}</p>
	<p class="lead2">
		{#if week.changes === 0}{t`This week fits as it is. Nothing to change.`}{:else}{week.changes === 1 ? t`1 change this week.` : t`${week.changes} changes this week.`} {t`The rest stays as planned.`}{/if}
	</p>
	<PlanView {week}>
		{#snippet side()}
			<h2 class="side-title">{t`What lands in Hevy`}</h2>
			<FolderPreview sends={week.sends} />
			<p class="muted small">{t`Connected, one confirmation would put these copies in your Hevy account. Nothing is sent from the demo.`} {t`On Hevy's free plan (four routines in all) there may be room for the changed sessions only; the others you do from your own routines.`}</p>
			<div class="toolbar">
				<a class="button primary" href="/auth/login" data-sveltekit-reload rel="nofollow">{t`Connect Hevy to plan your own week`}</a>
				<button type="button" class="secondary" onclick={() => (editing = true)}>{t`Edit this week`}</button>
			</div>
		{/snippet}
		{#snippet more()}
			<LoadHistory load={week.load}>
				{#snippet actions()}
					<p>
						<button type="button" class="secondary" onclick={() => (schedule = { ...schedule, lightUntil: week.load.lighterOn ? 0 : week.until })}>
							{week.load.lighterOn ? t`Back to the normal week` : t`Make this a lighter week (deload)`}
						</button>
					</p>
				{/snippet}
			</LoadHistory>
		{/snippet}
	</PlanView>
{/if}
