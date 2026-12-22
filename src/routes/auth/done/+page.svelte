<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Connected · Matchweek</title></svelte:head>

<div class="prose">
	<h1>Connected</h1>
	<p class="lead2">Hevy account <strong>{data.username}</strong> is connected to Matchweek.</p>
	{#if data.current}<p class="banner warn" role="status">This browser is signed in as <strong>{data.current}</strong>. Continuing here switches it to {data.username}.</p>{/if}

	{#if form?.confirmed}
		<p class="banner" role="status"><strong>Go back to the browser where you pressed "Connect Hevy".</strong> It signs in by itself within a few seconds. You can also continue here.</p>
	{/if}

	<p>This connection was started in another browser or app. Only go on if <strong>you</strong> pressed "Connect Hevy" a moment ago.</p>
	<div class="actions">
		<form method="POST" action="?/here">
			<input type="hidden" name="tag" value={data.tag} />
			<button class="primary" type="submit">Continue here</button>
		</form>
		{#if !form?.confirmed}
			<form method="POST" action="?/there">
				<input type="hidden" name="tag" value={data.tag} />
				<button class="secondary" type="submit">Continue where I started</button>
			</form>
		{/if}
	</div>
	<p class="muted">Did not start this yourself, or not your Hevy account? Close this page: nothing is signed in anywhere until you press a button.</p>
</div>
