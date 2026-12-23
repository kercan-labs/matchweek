<script lang="ts">
	/** One line-drawn picture per sport, and a few for the landing page. Decoration: the name is always written next to it. */
	let { name }: { name: string } = $props();
	const KNOWN = ['football', 'fiveaside', 'basketball', 'volleyball', 'handball', 'tennis', 'padel', 'running', 'cycling', 'swimming', 'grappling', 'lock', 'book', 'trash'];
	const shown = $derived(KNOWN.includes(name) ? name : 'other');
</script>

<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
	{#if shown === 'football'}
		<circle cx="12" cy="12" r="9" /><path d="M12 8.8l3.04 2.21-1.16 3.58h-3.76l-1.16-3.58zM12 8.8V3M15.04 11.01l5.52-1.79M13.88 14.59l3.41 4.69M10.12 14.59l-3.41 4.69M8.96 11.01L3.44 9.22" />
	{:else if shown === 'fiveaside'}
		<path d="M3 19V6h18v13M3 10.5h18M9 6v9M15 6v9M3 15h18" /><circle cx="12" cy="19" r="1.6" />
	{:else if shown === 'basketball'}
		<circle cx="12" cy="12" r="9" /><path d="M12 3v18M3 12h18M5.6 5.6c3 3.4 3 9.4 0 12.8M18.4 5.6c-3 3.4-3 9.4 0 12.8" />
	{:else if shown === 'volleyball'}
		<circle cx="12" cy="12" r="9" /><path d="M12 12c0-4.2 2-7.2 5.2-8.3M12 12c3.6 2 5.6 5 5.6 8.2M12 12c-3.6 2.2-7.2 1.7-8.8-.4M8 4c2.6 1.4 4 4 4 8M20.7 10c-2.4 1.6-5.6 2.4-8.7 2M7.5 19.8c0-3 1.6-5.9 4.5-7.8" />
	{:else if shown === 'handball'}
		<circle cx="12" cy="12" r="9" /><path d="M9 4c1.8 1.6 4.2 1.6 6 0M9 20c1.8-1.6 4.2-1.6 6 0M4 9c1.6 1.8 1.6 4.2 0 6M20 9c-1.6 1.8-1.6 4.2 0 6" /><circle cx="12" cy="12" r="2.6" />
	{:else if shown === 'tennis'}
		<circle cx="12" cy="12" r="9" /><path d="M5.2 6.1c3.8 2.8 3.8 9 0 11.8M18.8 6.1c-3.8 2.8-3.8 9 0 11.8" />
	{:else if shown === 'padel'}
		<ellipse cx="12" cy="9" rx="5.5" ry="6.5" /><path d="M12 15.5V21M10.5 21h3" /><path d="M10 7.2h.01M14 7.2h.01M12 9.4h.01M10 11.4h.01M14 11.4h.01" stroke-width="2.2" />
	{:else if shown === 'running'}
		<path d="M2.5 15.5c1.2-1 2-2.6 2.2-4.5l3.3 1.2L11.5 8l1.8 3.2c2.2 1 5.2 1.4 8.2 3.3v2.5h-19z" /><path d="M2.5 19.5h19M13 12.6l-1.6 1.6M15.5 13.6l-1.4 1.4" />
	{:else if shown === 'cycling'}
		<circle cx="5.5" cy="16" r="3.5" /><circle cx="18.5" cy="16" r="3.5" /><path d="M5.5 16l4-7.5h5.5l3.5 7.5M9.5 8.5l3.5 7.5h-7.5M8 6h3M15 8.5L14 5.5h2.5" />
	{:else if shown === 'swimming'}
		<circle cx="17" cy="7" r="2" /><path d="M4.5 12.5l5.5-4 3.5 3 3 1M2.5 16.5c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0 3.2-1.6 4.8 0 3.2 1.6 4.6.2M2.5 20.5c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0 3.2-1.6 4.8 0 3.2 1.6 4.6.2" />
	{:else if shown === 'grappling'}
		<path d="M8 3.5L4 6l-1.5 6 3 .8V20.5h13V12.800l3-.8L20 6l-4-2.500L12 10zM5.500 15.500h13M12 15.500v3" />
	{:else if shown === 'lock'}
		<rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3M12 14.500v2" />
	{:else if shown === 'book'}
		<path d="M3.500 5h6a2.500 2.500 0 0 1 2.500 2.500V20a2 2 0 0 0-2-2H3.500zM20.500 5h-6A2.500 2.500 0 0 0 12 7.500V20a2 2 0 0 1 2-2h6.500z" />
	{:else if shown === 'trash'}
		<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
	{:else}
		<path d="M12 3l2.700 5.600 6.100.800-4.500 4.300 1.100 6.100L12 16.900 6.600 19.800l1.100-6.100L3.200 9.400l6.100-.800z" />
	{/if}
</svg>
