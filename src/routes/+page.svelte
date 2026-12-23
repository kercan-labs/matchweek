<script lang="ts">
	import { DEMO_ATHLETES, DEMO_MUSCLES, DEMO_NOW, DEMO_ROUTINES, DEMO_SESSIONS } from '#lib/demo.ts';
	import { clock } from '#lib/schedule.ts';
	import { buildWeek } from '#lib/week.ts';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	// The picture on this page is the product itself: the real planner run on the demo athlete.
	const sample = buildWeek({ routines: DEMO_ROUTINES, muscles: DEMO_MUSCLES, schedule: DEMO_ATHLETES[0].schedule, sessions: DEMO_SESSIONS, now: DEMO_NOW });
	const shown = sample.days.filter((d) => d.lift || d.events.length);
</script>

<svelte:head><title>Matchweek: plan your lifting week around the days you compete</title></svelte:head>

<section class="hero">
	<h1>Lift around your matches, not into them.</h1>
	<p class="lead">
		Tell Matchweek when you play. It keeps your Hevy routines where they are and lightens or moves only what clashes with a
		match, a race or a competition, with the evidence, and its limits, behind every call.
	</p>
	<p class="lead keep"><strong>Keep Hevy and keep your own routines:</strong> no new app, no new programme, no subscription. Free, and connected through Hevy's own sign-in.</p>
	<p class="muted">
		For amateur and semi-pro athletes who lift: football and 5-a-side, basketball, volleyball, handball, tennis, padel, running,
		cycling, swimming, grappling, or your own sport described by what it loads.
	</p>

	{#if data.deleted}<p class="banner" role="status">Your data has been deleted and you are disconnected here. To remove the connection on Hevy's side too, open Hevy → Settings → Apps and AI plugins.</p>{/if}
	{#if data.message}<p class="banner warn" role="status">{data.message}</p>{/if}

	<div class="actions">
		{#if data.connected}
			<a class="button primary" href="/app">Open your week</a>
		{:else}
			<a class="button primary" href="/auth/login" data-sveltekit-reload rel="nofollow">Connect Hevy</a>
		{/if}
		<a class="button secondary" href="/demo">Try the demo: six sample athletes</a>
	</div>
</section>

<section class="sample" aria-label="A sample week">
	<p class="muted">A sample week: {DEMO_ATHLETES[0].about} MD is match day, MD-1 the day before, MD+1 the day after.</p>
	<ol class="plan">
		{#each shown as day (day.weekday)}
			<li class="card">
				<h3>{day.name}{#each day.labels as label (label)}<span class="md">{label}</span>{/each}</h3>
				{#if day.lift}
					<div class="line">
						<span class="when">{clock(day.lift.minute)}</span>
						<span class="what">{day.lift.title}</span>
						<span class={['badge2', day.lift.badge === 'unchanged' ? 'ok' : 'chg']}>{day.lift.badge}</span>
					</div>
					{#each day.lift.short as sentence, i (i)}<p class="why-line">{sentence}</p>{/each}
				{/if}
				{#each day.events as e (e.id)}
					<div class="line sport"><span class="when">{clock(e.minute)}</span><span class="what">{e.label}</span></div>
				{/each}
			</li>
		{/each}
	</ol>
	<p><a href="/demo">Open this week in the demo</a> and change the sport, the days or the place.</p>
</section>

<section class="grid" aria-label="How it works">
	<div class="card">
		<h3>1. Say when you play</h3>
		<p>Matches, races, competitions and practices, with start times.</p>
	</div>
	<div class="card">
		<h3>2. Say when and where you lift</h3>
		<p>Gym days and home days. A gym routine never lands on a home day.</p>
	</div>
	<div class="card">
		<h3>3. Get your week</h3>
		<p>One card per day, one sentence per change. One tap copies the week into a "Matchweek" folder in Hevy; your own routines are never edited.</p>
	</div>
</section>

<section class="prose">
	<h2>What connecting allows</h2>
	<ul>
		<li><strong>Read your workouts</strong>, to see which days you lift, how this week compares with your last six, and how your legs were loaded before past competitions.</li>
		<li><strong>Read Hevy's exercise list</strong>, to know which muscles each exercise trains.</li>
		<li><strong>Read and write routines and folders</strong>, to plan with your routines and, only when you confirm, save the week as copies in a "Matchweek" folder. Only those copies are ever updated.</li>
	</ul>
	<p>
		It does not ask for your profile, body measurements or anything else. Your data goes nowhere except this app's own server:
		no AI model, no analytics, no advertising. Disconnect and delete everything with one button. Details in the
		<a href="/privacy">privacy notice</a>.
	</p>
</section>
