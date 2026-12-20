<script lang="ts">
	import { DEMO_ATHLETES, DEMO_MUSCLES, DEMO_NOW, DEMO_ROUTINES, DEMO_SESSIONS } from '#lib/demo.ts';
	import type { Schedule } from '#lib/schedule.ts';
	import LoadHistory from '#lib/ui/LoadHistory.svelte';
	import PlanView from '#lib/ui/PlanView.svelte';
	import Setup from '#lib/ui/Setup.svelte';
	import { buildWeek } from '#lib/week.ts';

	let athlete = $state(DEMO_ATHLETES[0].id);
	let schedule = $state<Schedule>(DEMO_ATHLETES[0].schedule);
	let editing = $state(false);
	const current = $derived(DEMO_ATHLETES.find((a) => a.id === athlete));
	const week = $derived(
		buildWeek({ routines: DEMO_ROUTINES, muscles: DEMO_MUSCLES, schedule, sessions: DEMO_SESSIONS, now: DEMO_NOW })
	);

	function choose(id: string) {
		const next = DEMO_ATHLETES.find((a) => a.id === id);
		if (!next) return;
		athlete = id;
		schedule = next.schedule;
		editing = false;
	}
</script>

<svelte:head><title>Demo week · Matchweek</title></svelte:head>

<h1>Demo week</h1>
<p class="banner">
	A made-up athlete: gym on Tuesday, Wednesday and Thursday, home on Friday and Saturday.
	{#if current}{current.about}{:else}Your own sport week.{/if}
	Nothing here is saved.
</p>

{#if editing}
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
	<div class="presets" role="group" aria-label="Sample athletes">
		{#each DEMO_ATHLETES as a (a.id)}
			<button type="button" class="secondary" aria-pressed={athlete === a.id} onclick={() => choose(a.id)}>{a.label}</button>
		{/each}
	</div>
	<div class="toolbar"><button type="button" class="secondary" onclick={() => (editing = true)}>Edit this week</button></div>

	<p class="lead2">
		{#if week.changes === 0}This week fits as it is. Nothing to change.{:else}{week.changes} change{week.changes === 1 ? '' : 's'} this week. The rest stays as planned.{/if}
	</p>
	<PlanView {week} />
	<p>
		<button type="button" class="link" onclick={() => (schedule = { ...schedule, lightUntil: week.load.lighterOn ? 0 : DEMO_NOW + 7 * 86_400_000 })}>
			{week.load.lighterOn ? 'Back to the normal week' : 'Make this a lighter week (deload)'}
		</button>
	</p>
	<LoadHistory load={week.load} />
{/if}

<div class="actions">
	<a class="button primary" href="/auth/login" data-sveltekit-reload>Connect Hevy to plan your own week</a>
</div>
