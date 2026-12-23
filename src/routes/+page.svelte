<script lang="ts">
	import { DEMO_ATHLETES, DEMO_MUSCLES, DEMO_NOW, DEMO_ROUTINES, DEMO_SESSIONS } from '#lib/demo.ts';
	import { clock, SPORT_LABEL, SPORTS } from '#lib/schedule.ts';
	import { badgeOf, SPORT_ICON } from '#lib/ui/icons.ts';
	import WeekStrip from '#lib/ui/WeekStrip.svelte';
	import { buildWeek } from '#lib/week.ts';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	// The picture on this page is the product itself: the real planner run on the first demo athlete.
	const sample = buildWeek({ routines: DEMO_ROUTINES, muscles: DEMO_MUSCLES, schedule: DEMO_ATHLETES[0].schedule, sessions: DEMO_SESSIONS, now: DEMO_NOW });
	const shown = sample.days.filter((d) => d.lift || d.events.length);
	const sports = SPORTS.filter((s) => s !== 'other');
</script>

<svelte:head><title>Matchweek: plan your lifting week around the days you compete</title></svelte:head>

{#if data.deleted}<p class="banner" role="status">Your data has been deleted and you are disconnected here. To remove the connection on Hevy's side too, open Hevy → Settings → Apps and AI plugins.</p>{/if}
{#if data.message}<p class="banner warn" role="status">{data.message}</p>{/if}

<section class="hero">
	<div>
		<h1>Lift around your matches, <em>not into them.</em></h1>
		<p class="lead">Matchweek fits your own Hevy routines around match day: it lightens or moves only what clashes, and shows the evidence, and its limits, behind every call.</p>
		<div class="actions">
			{#if data.connected}
				<a class="button primary big" href="/app">Open your week</a>
			{:else}
				<a class="button primary big" href="/auth/login" data-sveltekit-reload rel="nofollow">Connect Hevy</a>
			{/if}
			<a class="button secondary big" href="/demo">Try the demo</a>
		</div>
		<p class="keep"><strong>Keep Hevy and keep your own routines:</strong> no new app, no new programme, no subscription. The demo needs no sign-in.</p>
	</div>

	<div class="preview">
		<div class="preview-bar"><strong>A sample week</strong><span class="muted small">{DEMO_ATHLETES[0].label}</span></div>
		<WeekStrip days={sample.days} link={false} />
		<ul class="mini">
			{#each shown as day (day.weekday)}
				<li class={[day.events.some((e) => e.match) && 'match']}>
					<span class="mini-day">{day.name.slice(0, 3)}</span>
					<span class="mini-body">
						{#if day.lift}<span class="mini-title">{day.lift.title}</span>{/if}
						{#each day.events as e (e.id)}<span class="mini-sport"><span aria-hidden="true">{SPORT_ICON[e.sport]}</span> {e.label} · {clock(e.minute)}</span>{/each}
						{#if day.lift?.short[0]}<span class="mini-why">{day.lift.short[0]}</span>{/if}
					</span>
					{#if day.lift}<span class={['badge2', badgeOf(day.lift).tone]}>{badgeOf(day.lift).text}</span>{/if}
				</li>
			{/each}
		</ul>
	</div>
</section>

<section class="band" aria-labelledby="how">
	<h2 id="how">Three steps</h2>
	<ol class="steps3">
		<li><h3>Say when you play</h3><p>Matches, races and practices, with start times.</p></li>
		<li><h3>Say when you lift</h3><p>Gym days and home days.</p></li>
		<li><h3>Get your week</h3><p>One card per day, one sentence per change. One tap sends it to Hevy.</p></li>
	</ol>
</section>

<section class="band" aria-labelledby="who">
	<h2 id="who">For people who lift and play</h2>
	<ul class="sports">
		{#each sports as s (s)}<li><span aria-hidden="true">{SPORT_ICON[s]}</span>{SPORT_LABEL[s].split(' (')[0]}</li>{/each}
		<li><span aria-hidden="true">{SPORT_ICON.other}</span>or your own sport</li>
	</ul>
</section>

<section class="band" aria-labelledby="promise">
	<h2 id="promise">What it will not do</h2>
	<ul class="promise">
		<li><span class="tile" aria-hidden="true">🔒</span><span><strong>Never edits your routines</strong><span class="muted">The week is saved as copies in a "Matchweek" folder, only when you confirm.</span></span></li>
		<li><span class="tile" aria-hidden="true">📖</span><span><strong>No AI, no risk scores</strong><span class="muted">Written rules you can read, each with its sources and its limits.</span></span></li>
		<li><span class="tile" aria-hidden="true">🗑️</span><span><strong>Nothing kept against your will</strong><span class="muted">No analytics, no advertising. Delete everything from your account page.</span></span></li>
	</ul>
	<div class="more">
		<a class="button secondary" href="/how-it-works">How it works</a>
		<a class="button secondary" href="/evidence">Evidence and limits</a>
	</div>
</section>
