<script lang="ts">
	import { onMount } from 'svelte';
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	/**
	 * On a phone, "Connect Hevy" can open the Hevy app, which then hands back to another browser.
	 * This tab stays where it was, so it asks every few seconds whether its connection was finished
	 * elsewhere, and signs in by itself when it was.
	 */
	const KEY = 'mw_connecting';
	const WAIT_MS = 10 * 60 * 1000;
	let waiting = $state<'no' | 'pending' | 'elsewhere'>('no');
	onMount(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const started = () => {
			const at = Number(sessionStorage.getItem(KEY));
			return at > 0 && Date.now() - at < WAIT_MS;
		};
		const finish = () => {
			sessionStorage.removeItem(KEY);
			waiting = 'no';
		};
		async function ask() {
			timer = undefined;
			if (!started()) return finish();
			if (document.visibilityState === 'visible') {
				try {
					const response = await fetch('/connect/status', { method: 'POST' });
					const answer = (await response.json()) as { state?: string };
					if (answer.state === 'done') {
						sessionStorage.removeItem(KEY);
						window.location.assign('/app');
						return;
					}
					if (answer.state === 'none') return finish();
					if (answer.state === 'elsewhere') {
						// The other end is on another network: this tab is not signed in, and stops asking.
						sessionStorage.removeItem(KEY);
						waiting = 'elsewhere';
						return;
					}
					waiting = 'pending';
				} catch {
					// Offline for a moment: ask again.
				}
			}
			// Every three seconds for the first minute, then less often.
			timer = setTimeout(() => void ask(), Date.now() - Number(sessionStorage.getItem(KEY)) < 60_000 ? 3000 : 8000);
		}
		const wake = (delay: number) => {
			if (timer === undefined && started()) timer = setTimeout(() => void ask(), delay);
		};
		const onClick = (e: MouseEvent) => {
			const link = e.target instanceof Element ? e.target.closest('a[href^="/auth/login"]') : null;
			if (!link) return;
			sessionStorage.setItem(KEY, String(Date.now()));
			// If the tab is still here in a moment, Hevy opened somewhere else.
			wake(2000);
		};
		const onShow = () => wake(0);
		document.addEventListener('click', onClick, true);
		document.addEventListener('visibilitychange', onShow);
		window.addEventListener('pageshow', onShow);
		wake(0);
		return () => {
			if (timer !== undefined) clearTimeout(timer);
			document.removeEventListener('click', onClick, true);
			document.removeEventListener('visibilitychange', onShow);
			window.removeEventListener('pageshow', onShow);
		};
	});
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

	{#if waiting === 'pending'}
		<p class="banner" role="status"><strong>Waiting for Hevy.</strong> Approve the connection in Hevy. If it ends up in another browser, press a button on the "Connected" page there: either continue there, or come back to this tab, which then signs in by itself.</p>
	{:else if waiting === 'elsewhere'}
		<p class="banner" role="status"><strong>Connected in another browser, on another network.</strong> This tab was not signed in. Press "Continue here" in that browser, or press Connect Hevy on this page again.</p>
	{/if}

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
