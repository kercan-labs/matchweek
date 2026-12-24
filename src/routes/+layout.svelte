<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import { LOCALE_NAME, LOCALES, setLocale, t } from '#lib/i18n/index.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// Set before anything below renders: every message on the page reads the language from here.
	// svelte-ignore state_referenced_locally
	setLocale(data.locale);
	const other = $derived(LOCALES.find((l) => l !== data.locale) ?? 'en');
	// The same page, with whatever it was showing, in the other language.
	const otherHref = $derived.by(() => {
		const params = new URLSearchParams(page.url.search);
		params.set('lang', other);
		return `?${params}`;
	});

	/**
	 * On a phone, "Connect Hevy" can open the Hevy app, which then hands back to another browser.
	 * This tab stays where it was, so it asks every few seconds whether its connection was finished
	 * elsewhere, and signs in by itself when it was.
	 */
	const KEY = 'mw_connecting';
	/** This page at the address the site is known by. */
	const here = $derived(`${data.site}${page.url.pathname === '/' ? '' : page.url.pathname}`);
	/** Fixed values of a link preview: codes and a name, not text to translate. */
	const OG = { type: 'website', name: 'Matchweek', width: '1200', height: '630', card: 'summary_large_image' };
	/** Pages that belong to one person: never described to link previews or search engines. */
	const PRIVATE = ['/app', '/team/', '/auth/', '/connect/', '/account/'];
	const WAIT_MS = 10 * 60 * 1000;
	let waiting = $state<'no' | 'pending' | 'elsewhere'>('no');

	/** Light or dark, when the visitor chose one with the button; otherwise the device decides. */
	function switchTheme() {
		const root = document.documentElement;
		const dark = root.dataset.theme ? root.dataset.theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
		root.dataset.theme = dark ? 'light' : 'dark';
		try {
			localStorage.setItem('mw_theme', root.dataset.theme);
		} catch {
			// Storage switched off: the choice lasts until the page is left.
		}
	}
	const at = (path: string) => (page.url.pathname === path ? 'page' : undefined);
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
			// On the second address the sign-in continues at the other one: there is nothing here to wait for.
			if (!link || data.second) return;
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
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<meta name="apple-mobile-web-app-title" content={OG.name} />
	<!-- Installable only where signing in happens: from the second address the visitor's own week would open outside the app. -->
	{#if !data.second}<link rel="manifest" href="/manifest.webmanifest" />{/if}
	<meta name="description" content={t`Plan your gym week around your matches, races and tournaments. For athletes who lift: football, basketball, padel, running and more. An independent companion for Hevy.`} />
	<!-- What a shared link shows. Personal pages carry none of it. -->
	{#if !PRIVATE.some((p) => page.url.pathname.startsWith(p))}
		<link rel="canonical" href={here} />
		<meta property="og:type" content={OG.type} />
		<meta property="og:site_name" content={OG.name} />
		<meta property="og:url" content={here} />
		<meta property="og:title" content={t`Matchweek: for athletes who lift`} />
		<meta property="og:description" content={t`Plan your gym week around your matches, races and tournaments. For athletes who lift: football, basketball, padel, running and more. An independent companion for Hevy.`} />
		<meta property="og:image" content={`${data.site}/og.png`} />
		<meta property="og:image:width" content={OG.width} />
		<meta property="og:image:height" content={OG.height} />
		<meta property="og:image:alt" content={t`Matchweek: lift around your matches, not into them.`} />
		<meta name="twitter:card" content={OG.card} />
	{/if}
</svelte:head>

<div class="topbar">
	<header class="site-header wrap">
		<a class="brand" href="/" aria-label={t`Matchweek home`}>
			<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="16" fill="#0a6e42" /><path d="M14 44V22l10 12 8-10 8 10 10-12v22" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" /><circle cx="50" cy="14" r="5" fill="#ffa46f" /></svg>
			<span class="brand-name">Match<span>week</span></span>
		</a>
		<nav aria-label={t`Main`}>
			{#if data.signedIn}<a href="/app" aria-current={at('/app')}>{t`My week`}</a>{/if}
			<a href="/demo" aria-current={at('/demo')}>{t`Demo`}</a>
			<a href="/how-it-works" aria-current={at('/how-it-works')}>{t`How it works`}</a>
			<a href="/evidence" aria-current={at('/evidence')}>{t`Evidence`}</a>
			<a class="lang" href={otherHref} hreflang={other} lang={other} data-sveltekit-reload rel="nofollow" aria-label={LOCALE_NAME[other]}>{other.toUpperCase()}</a>
			<button type="button" class="theme" onclick={switchTheme} aria-label={t`Switch between light and dark`}>
				<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></svg>
			</button>
		</nav>
	</header>
</div>
<div class="wrap">

	{#if waiting === 'pending'}
		<p class="banner" role="status"><strong>{t`Waiting for Hevy.`}</strong> {t`Approve the connection in Hevy. If it ends up in another browser, press a button on the "Connected" page there: either continue there, or come back to this tab, which then signs in by itself.`}</p>
	{:else if waiting === 'elsewhere'}
		<p class="banner" role="status"><strong>{t`Connected in another browser, on another network.`}</strong> {t`This tab was not signed in. Press "Continue here" in that browser, or press Connect Hevy on this page again.`}</p>
	{/if}

	<main>{@render children()}</main>

	<footer class="site-footer">
		<nav aria-label={t`Legal`}>
			<a href="/privacy">{t`Privacy`}</a>
			<a href="/terms">{t`Terms`}</a>
			<a href="/how-it-works">{t`How it works`}</a>
			<a href="/evidence">{t`Evidence and limits`}</a>
		</nav>
		<p>{t`Matchweek is an independent companion for Hevy. It is not operated, sponsored or endorsed by Hevy. Not medical advice.`}</p>
	</footer>
</div>
