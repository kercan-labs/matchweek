<script lang="ts">
	import { FOLDER_TITLE } from '../copies';
	import { t } from '../i18n';

	/** What a send would put into the user's Hevy account: the folder and the routine names, nothing else. */
	let { sends, compact = false }: { sends: readonly { newTitle: string; originalTitle: string; changed: boolean }[]; compact?: boolean } = $props();
</script>

<section class={['folder', compact && 'compact']} aria-label={t`What lands in Hevy`}>
	<header>
		<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
		<span class="folder-name">{FOLDER_TITLE}</span>
		<span class="muted small">{sends.length === 1 ? t`1 routine · a folder in your Hevy` : t`${sends.length} routines · a folder in your Hevy`}</span>
	</header>
	<ul>
		{#each sends as s (s.newTitle)}
			<li>
				<span class="r-title">{s.newTitle}</span>
				<span class="r-from muted small">{s.changed ? t`Copy of “${s.originalTitle}”` : t`Same as “${s.originalTitle}”`}</span>
			</li>
		{/each}
	</ul>
	{#if !compact && sends.some((s) => /\bMD\b/.test(s.newTitle))}<p class="muted small">{t`MD is match day: MD-2 is two days before it, MD+1 the day after.`}</p>{/if}
	{#if !compact}<p class="muted small">{t`Your own routines stay exactly as they are. Send again and these copies are updated, not duplicated.`}</p>{/if}
</section>
