<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{t`Connected · Matchweek`}</title></svelte:head>

<div class="prose">
	<h1>{t`Connected`}</h1>
	<p class="lead2">{t`Hevy account ${data.username} is connected to Matchweek.`}</p>
	{#if data.current}<p class="banner warn" role="status">{t`This browser is signed in as ${data.current}. Continuing here switches it to ${data.username}.`}</p>{/if}

	{#if form?.confirmed}
		<p class="banner" role="status"><strong>{t`Go back to the browser where you pressed "Connect Hevy".`}</strong> {t`It signs in by itself within a few seconds. You can also continue here.`}</p>
	{/if}

	<p>{t`This connection was started in another browser or app. Only go on if you yourself pressed "Connect Hevy" a moment ago.`}</p>
	<div class="actions">
		<form method="POST" action="?/here">
			<input type="hidden" name="tag" value={data.tag} />
			<button class="primary" type="submit">{t`Continue here`}</button>
		</form>
		{#if !form?.confirmed}
			<form method="POST" action="?/there">
				<input type="hidden" name="tag" value={data.tag} />
				<button class="secondary" type="submit">{t`Continue where I started`}</button>
			</form>
		{/if}
	</div>
	<p class="muted">{t`Did not start this yourself, or not your Hevy account? Close this page: nothing is signed in anywhere until you press a button.`}</p>
</div>
