<script lang="ts">
	import type { SportEvent } from '../engine/types';
	import { lookBack, lookbackScale, type PastSession } from '../lookback';
	import { getLocale, t } from '../i18n';
	import { sportLabel } from '../words';

	let {
		sessions,
		events,
		timeZone,
		now
	}: { sessions: PastSession[]; events: SportEvent[]; timeZone: string; now: number } = $props();

	const rows = $derived(lookBack(sessions, events, timeZone, now));
	const scale = $derived(lookbackScale(rows));
	const flagged = $derived(rows.filter((r) => r.insideWindow).length);

	const dateOf = (at: number) =>
		new Intl.DateTimeFormat(getLocale() === 'es' ? 'es-ES' : 'en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short' }).format(at);
	const sportOf = (id: string) => {
		const e = events.find((x) => x.id === id);
		return e ? sportLabel(e.sport) : '';
	};
	const WINDOWS = ['0–24 h', '24–48 h', '48–72 h'];
	const BAR = 44;
</script>

<section class="lookback" aria-labelledby="lookback-title">
	<h2 id="lookback-title">{t`Before your last competitions`}</h2>
	{#if rows.length === 0}
		<p class="muted">
			{t`Nothing to show yet. This needs at least one match day in your week and workouts in Hevy from the days before it.`}
		</p>
	{:else}
		<p>
			<strong>{t`${flagged} of ${rows.length}`}</strong> {t`recent match days had a hard leg session inside its window (48 h, or 72 h for a high-volume one).`}
		</p>
		<p class="muted small">{t`Working leg sets finished in each window before the match started.`}</p>
		<div class="table-scroll">
			<table class="lb">
				<caption class="visually-hidden">{t`Working leg sets finished in the three days before each match`}</caption>
				<thead>
					<tr>
						<th scope="col">{t`Match`}</th>
						{#each WINDOWS as w (w)}<th scope="col">{w}</th>{/each}
						<th scope="col">{t`Too close`}</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.eventId + row.at)}
						<tr>
							<th scope="row">{dateOf(row.at)}<span class="lb-sport muted small">{sportOf(row.eventId)}</span></th>
							{#each row.legSets as n, i (i)}
								<td>
									<span class="lb-cell">
										<svg width={BAR} height="12" viewBox="0 0 {BAR} 12" aria-hidden="true" focusable="false">
											<title>{t`${n} leg sets, ${WINDOWS[i]} before`}</title>
											<rect class="lb-track" x="0" y="4" width={BAR} height="4" rx="2" />
											{#if n > 0}<rect class="lb-bar" x="0" y="2" width={Math.max(4, (n / scale) * BAR)} height="8" rx="4" />{/if}
										</svg>
										<span class="lb-n">{n}</span>
									</span>
								</td>
							{/each}
							<td>{#if row.insideWindow}<span class="badge2 warn">{t`yes`}</span>{:else}<span class="muted">{t`no`}</span>{/if}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="muted small">
			{t`Numbers are working leg sets (quads, hamstrings, glutes, adductors) from your Hevy workouts, counted by when the workout ended. Match dates are assumed from the weekly schedule you entered: the app does not know whether a match was actually played, how hard it was, or how you felt. Times are shown in ${timeZone}.`}
		</p>
	{/if}
</section>
