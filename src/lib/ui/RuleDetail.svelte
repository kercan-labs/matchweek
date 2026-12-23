<script lang="ts">
	import { SOURCES } from '../evidence/data';
	import { ruleFor } from '../evidence/bySport';
	import type { RuleId } from '../engine/types';
	import { getLocale, t } from '../i18n';
	import { gradeWord } from '../words';

	let { rule, sports = [] }: { rule: RuleId; /** The athlete's sports: a rule that covers several sports shows only their part. */ sports?: readonly string[] } = $props();

	const info = $derived(rule === 'P1' ? undefined : ruleFor(rule, sports));
</script>

{#if info}
	<details class="rule">
		<summary>
			<span class="rule-id">{rule}</span>
			<span>{t`${gradeWord(info.strength.split(/[;(]| for | that /)[0].trim())} evidence · sources`}</span>
		</summary>
		<div class="rule-body">
			{#if getLocale() !== 'en'}<p class="muted small">{t`The rule and its sources are kept in English, as written in the evidence document.`}</p>{/if}
			<p lang="en">{info.text}</p>
			<p class="muted" lang="en"><strong>{t`Evidence:`}</strong> {info.strength}.</p>
			<p class="muted" lang="en"><strong>{t`Who was studied:`}</strong> {info.caveat}</p>
			<p class="muted">{t`Hour thresholds are this app's conservative rounding of these findings, not numbers the papers prescribe.`}</p>
			{#if info.narrowed}<p class="muted">{t`Shown for your sports only.`} <a href="/evidence">{t`The whole rule and every source`}</a>.</p>{/if}
			<ul class="sources" lang="en">
				{#each info.sources as key (key)}
					{const source = $derived(SOURCES[key])}
					{#if source}
						<li>
							<a href={source.url} target="_blank" rel="noopener noreferrer">{source.citation}</a>
							<span class="muted">{source.finding}</span>
						</li>
					{/if}
				{/each}
			</ul>
		</div>
	</details>
{:else}
	<p class="muted small">{t`Preference, not an evidence-based rule. No study tests it.`}</p>
{/if}
