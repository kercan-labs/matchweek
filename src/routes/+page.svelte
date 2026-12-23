<script lang="ts">
	import { DEMO_ATHLETES, DEMO_MUSCLES, DEMO_NOW, demoRoutines, demoSessions } from '#lib/demo.ts';
	import { dayShort, t } from '#lib/i18n/index.ts';
	import { clock, SPORTS } from '#lib/schedule.ts';
	import { sportShort } from '#lib/words.ts';
	import Glyph from '#lib/ui/Glyph.svelte';
	import { badgeOf } from '#lib/ui/icons.ts';
	import FolderPreview from '#lib/ui/FolderPreview.svelte';
	import WeekStrip from '#lib/ui/WeekStrip.svelte';
	import { buildWeek } from '#lib/week.ts';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	// The picture on this page is the product itself: the real planner run on the first demo athlete.
	const sample = buildWeek({ routines: demoRoutines(DEMO_ATHLETES[0].id), muscles: DEMO_MUSCLES, schedule: DEMO_ATHLETES[0].schedule, sessions: demoSessions(DEMO_ATHLETES[0].id), now: DEMO_NOW });
	const shown = sample.days.filter((d) => d.lift || d.events.length);
	const SHOWCASE = ['football', 'basketball', 'padel'] as const;
	const also = SPORTS.filter((s) => s !== 'other' && !(SHOWCASE as readonly string[]).includes(s));
</script>

<svelte:head><title>{t`Matchweek: for footballers who lift`}</title></svelte:head>

{#if data.deleted}<p class="banner" role="status">{t`Your data has been deleted and you are disconnected here. To remove the connection on Hevy's side too, open Hevy → Settings → Apps and AI plugins.`}</p>{/if}
{#if data.message}<p class="banner warn" role="status">{data.message}</p>{/if}

<section class="hero">
	<div>
		<p class="eyebrow">{t`Built for footballers who lift`}</p>
		<h1>{t`Lift around your matches,`} <em>{t`not into them.`}</em></h1>
		<p class="lead">{t`Two practices and a Sunday match? Matchweek keeps your own Hevy routines and moves or lightens only the gym sessions that clash with them, and shows why.`}</p>
		<div class="actions">
			{#if data.connected}
				<a class="button primary big" href="/app">{t`Open your week`}</a>
			{:else}
				<a class="button primary big" href="/auth/login" data-sveltekit-reload rel="nofollow">{t`Connect Hevy`}</a>
			{/if}
			<a class="button secondary big" href="/demo">{t`Try the demo`}</a>
		</div>
		<p class="keep"><strong>{t`Keep Hevy and keep your own routines:`}</strong> {t`no new app, no new programme, no subscription.`}</p>
	</div>

	<div class="preview">
		<div class="preview-bar"><strong>{t`A sample week`}</strong><span class="muted small">{DEMO_ATHLETES[0].label()}</span></div>
		<WeekStrip days={sample.days} link={false} />
		<ul class="mini">
			{#each shown as day (day.weekday)}
				<li class={[day.events.some((e) => e.match) && 'match', day.lift && badgeOf(day.lift).tone !== 'ok' && 'changed']}>
					<span class="mini-day">{dayShort(day.weekday)}</span>
					<span class="mini-body">
						{#if day.lift}<span class="mini-title">{day.lift.title}</span>{/if}
						{#each day.events as e (e.id)}<span class="mini-sport"><Glyph name={e.sport} />{e.label} · {clock(e.minute)}</span>{/each}
						{#if day.lift?.short[0]}<span class="mini-why">{day.lift.short[0]}</span>{/if}
					</span>
					{#if day.lift}<span class={['badge2', badgeOf(day.lift).tone]}>{badgeOf(day.lift).text}</span>{/if}
				</li>
			{/each}
		</ul>
	</div>
</section>

<section class="band" aria-labelledby="how">
	<h2 id="how">{t`Three steps`}</h2>
	<ol class="steps3">
		<li><h3>{t`Say when you play`}</h3><p>{t`Matches, races and practices, with start times.`}</p></li>
		<li><h3>{t`Say when you lift`}</h3><p>{t`Gym days and home days.`}</p></li>
		<li><h3>{t`Get your week`}</h3><p>{t`One line per day, one sentence per change. One confirmation copies it to Hevy.`}</p></li>
	</ol>
</section>

<section class="band" aria-labelledby="lands">
	<h2 id="lands">{t`What lands in Hevy`}</h2>
	<div class="lands">
		<p>{t`The sample week above, as it would arrive: copies of your routines in one folder, named for the day and how far it is from the match. MD-2 is two days before match day, MD+1 the day after.`}</p>
		<FolderPreview sends={sample.sends} compact />
	</div>
</section>

<section class="band" aria-labelledby="who">
	<h2 id="who">{t`Built for football. At home on court too.`}</h2>
	<ul class="showcase">
		{#each SHOWCASE as s (s)}<li><a href="/demo?athlete={DEMO_ATHLETES.find((a) => a.sport === s)?.id}"><Glyph name={s} />{sportShort(s)}<span class="muted small">{t`See a sample week`}</span></a></li>{/each}
	</ul>
	<p class="muted">{t`Also supports`}</p>
	<ul class="sports">
		{#each also as s (s)}<li><Glyph name={s} />{sportShort(s)}</li>{/each}
		<li><Glyph name="other" />{t`any other sport: you describe it`}</li>
	</ul>
</section>

<section class="band" aria-labelledby="promise">
	<h2 id="promise">{t`What it will not do`}</h2>
	<ul class="promise">
		<li><span class="tile"><Glyph name="lock" /></span><span><strong>{t`Never edits your routines`}</strong><span class="muted">{t`The week is saved as copies in a "Matchweek" folder, only when you confirm.`}</span></span></li>
		<li><span class="tile"><Glyph name="book" /></span><span><strong>{t`No AI, no risk scores`}</strong><span class="muted">{t`Written rules you can read, each with its sources and its limits.`}</span></span></li>
		<li><span class="tile"><Glyph name="trash" /></span><span><strong>{t`Nothing kept against your will`}</strong><span class="muted">{t`No analytics, no advertising. Delete everything from your account page.`}</span></span></li>
	</ul>
</section>
