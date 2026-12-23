<script lang="ts">
	import { getLocale, t } from '#lib/i18n/index.ts';
	import En from './En.svelte';
	import Es from './Es.svelte';
</script>

<svelte:head><title>{t`How it works · Matchweek`}</title></svelte:head>

{#if getLocale() === 'es'}<Es />{:else}<En />{/if}
