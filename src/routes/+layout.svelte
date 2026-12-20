<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="description" content="Plan your lifting week around match days. For people who lift and play volleyball, football, basketball or padel. An independent companion for Hevy." />
</svelte:head>

<div class="wrap">
	<header class="site-header">
		<a class="brand" href="/">Match<span>week</span></a>
		<nav aria-label="Main">
			<a href="/demo">Demo</a>
			<a href="/evidence">Evidence</a>
		</nav>
	</header>

	<main>{@render children()}</main>

	<footer class="site-footer">
		<nav aria-label="Legal">
			<a href="/privacy">Privacy</a>
			<a href="/terms">Terms</a>
			<a href="/evidence">Evidence and limits</a>
		</nav>
		<p>Matchweek is an independent companion for Hevy. It is not operated, sponsored or endorsed by Hevy. Not medical advice.</p>
	</footer>
</div>
