<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const title = $derived(data.name ? t`${data.name}: fixtures` : t`Team fixtures`);
</script>

<svelte:head>
	<title>{title} · Matchweek</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="prose">
	<h1>{title}</h1>
	<p class="lead2">{t`A teammate shared when your team plays and practises. Add it to your own week and Matchweek fits your Hevy routines around it.`}</p>
	<ul class="fixtures">
		{#each data.lines as line, i (i)}<li>{line}</li>{/each}
	</ul>

	{#if form?.error}<p class="banner warn" role="alert">{form.error}</p>{/if}

	{#if data.connected}
		<form method="POST" action="?/add">
			<div class="actions">
				<button class="primary" type="submit">{t`Add these to my week`}</button>
				<a class="button secondary" href="/app">{t`Not now`}</a>
			</div>
		</form>
		<p class="muted">{t`Added to what you already entered; nothing of yours is removed. You can change or delete any of them under "Edit my week".`}</p>
	{:else}
		<div class="actions">
			<a class="button primary" href="/auth/login?team={data.token}" data-sveltekit-reload rel="nofollow">{t`Connect Hevy and add these`}</a>
			<a class="button secondary" href="/demo">{t`See a demo first`}</a>
		</div>
		<p class="muted">{t`You connect your own Hevy account, and you are asked once more before anything is added.`}</p>
	{/if}

	<h2>{t`What this link shares`}</h2>
	<p>{t`Only the list above: sport, day, time, and length or load where set. Not who made it, and nothing from anyone's Hevy account, routines or lifting days. Your teammates never see your plan, and you never see theirs. Whoever made the link can switch it off at any time.`}</p>
</div>
