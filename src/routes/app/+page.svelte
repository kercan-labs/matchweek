<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import type { Schedule } from '#lib/schedule.ts';
	import { fixtureLine } from '#lib/team.ts';
	import LoadHistory from '#lib/ui/LoadHistory.svelte';
	import Lookback from '#lib/ui/Lookback.svelte';
	import PlanView from '#lib/ui/PlanView.svelte';
	import Setup from '#lib/ui/Setup.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const schedule = $derived(data.schedule);
	const week = $derived(data.week);
	// Setup until the user has asked for a plan once; afterwards only when they choose "Edit my week".
	let editing = $state(untrack(() => !data.schedule.ready));
	let prepared = $state(false);
	let busy = $state(false);
	let failed = $state(false);
	let confirmDelete = $state(false);
	let typed = $state('');
	let startStep = $state(1);
	let copied = $state(false);

	async function copyLink(url: string) {
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
		} catch {
			copied = false;
		}
	}

	const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

	/** Saves the week, then asks the server for the plan again: the plan is always computed there. */
	async function save(next: Schedule): Promise<boolean> {
		busy = true;
		failed = false;
		try {
			const response = await fetch('/app/schedule', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ...next, timeZone: browserZone() })
			});
			if (!response.ok) throw new Error('save failed');
			await invalidateAll();
			return true;
		} catch {
			failed = true;
			return false;
		} finally {
			busy = false;
		}
	}

	// Past workouts are placed on days in the visitor's own time zone. Settle that before the
	// setup opens, so that nothing reloads under the user while they fill it in.
	onMount(async () => {
		if (data.schedule.timeZone !== browserZone()) await save(data.schedule);
		prepared = true;
	});

	async function generate(next: Schedule) {
		if (await save(next)) {
			editing = false;
			window.scrollTo({ top: 0 });
		}
	}

	const suggested = $derived(week?.days.filter((d) => d.lift).map((d) => ({ weekday: d.weekday, minute: d.lift!.minute })) ?? []);
	const sends = $derived(week?.sends ?? []);
	const empty = $derived(week?.days.filter((d) => d.free).length ?? 0);
	const writes = $derived(sends.filter((s) => s.action !== 'keep'));
	const inHevy = $derived(writes.length > 0 && writes.every((s) => s.action === 'update'));
	const updating = $derived(sends.some((s) => s.action === 'update'));
	const kept = $derived(sends.filter((s) => s.action === 'keep'));
	/** The week the visitor asked for in the address, if any. */
	const asked = $derived(data.asked);
</script>

<svelte:head><title>Your week · Matchweek</title></svelte:head>

{#if !week}
	<h1>Your week</h1>
	<p class="banner warn" role="status">Hevy is not responding right now, so your routines could not be loaded. Your saved week is safe; try again in a few minutes.</p>
{:else if editing}
	<h1>Set up your week</h1>
	{#if prepared}
		<Setup
			{schedule}
			{suggested}
			routines={week.routines}
			{busy}
			{failed}
			onsave={generate}
			oncancel={schedule.ready ? () => (editing = false) : undefined}
			start={startStep}
		/>
	{:else}
		<p class="muted">Loading…</p>
	{/if}
{:else}
	<div class="page-head">
		<div>
			<h1>{week.next ? 'Next week' : 'Your week'}</h1>
			{#if week.range}
				<p class="muted range">
					{week.range}{#if week.next && !asked} · this week's lifting is done, so this is the week ahead{/if}
				</p>
			{/if}
		</div>
	</div>
	<div class="toolbar">
		{#if writes.length && week.problems.length === 0 && !inHevy}<a class="button primary" href="#send">Send to Hevy</a>{/if}
		<button type="button" class="secondary" onclick={() => { startStep = 1; editing = true; }}>Edit my week</button>
		<form method="POST" action="/app/refresh">
			{#if asked}<input type="hidden" name="week" value={asked} />{/if}
			<button class="secondary" type="submit">Regenerate</button>
		</form>
		<a class="button secondary" href={week.next ? '/app?week=this' : '/app?week=next'}>{week.next ? 'Show this week' : 'Plan next week'}</a>
	</div>

	{#if form && 'error' in form && form.error}
		<div class="banner warn" role="alert"><p><strong>Not sent to Hevy.</strong> {form.error}</p></div>
	{:else if form && 'done' in form && form.done}
		<div class="banner ok" role="status">
			{#if form.sent.length}
				<p><strong>{form.own.length ? `${form.sent.length} of ${form.sent.length + form.own.length} sessions sent to Hevy` : 'Sent to Hevy'}</strong>, in your "Matchweek" folder{form.updated ? ` (${form.updated} updated, no duplicates)` : ''}:</p>
				<ul>{#each form.sent as title (title)}<li>{title}</li>{/each}</ul>
			{:else}
				<p><strong>Nothing needed copying.</strong></p>
			{/if}
			{#if form.own.length}
				<p><strong>Not copied: {form.own.length === 1 ? 'do this one' : 'do these'} from your own routines.</strong></p>
				<p>Hevy's free plan holds four routines, so there was no room to copy {form.own.length === 1 ? 'it' : 'them'}. Where a line says "with the changes shown in the plan", open "Why?" on that day's card for the sets to do.</p>
				<ul>{#each form.own as line (line)}<li>{line}</li>{/each}</ul>
			{/if}
			<p>Your own routines were not touched.{form.sent.length ? ' Pull down in Hevy to refresh.' : ''}</p>
		</div>
	{/if}
	{#if week.problems.length}
		<div class="banner warn" role="alert"><p><strong>This plan did not pass its own check, so it cannot be sent.</strong> {week.problems.join(' ')}</p></div>
	{/if}

	<p class="lead2">
		{#if week.lifts === 0}
			No routine could be placed. Check your lifting days under "Edit my week".
		{:else if schedule.events.length === 0}
			No sport entered, so nothing changes. Add your matches under "Edit my week".
		{:else if week.changes === 0}
			Your week fits as it is. Nothing to change.
		{:else}
			{week.changes} change{week.changes === 1 ? '' : 's'} {week.next ? 'next' : 'this'} week. {empty ? `${empty} lifting day${empty === 1 ? ' has' : 's have'} no routine yet.` : 'The rest stays as you planned it.'}
		{/if}
	</p>
	{#if data.fresh}<p class="banner" role="status">Plan updated from Hevy just now.</p>{/if}
	{#if data.teamAdded}<p class="banner" role="status"><strong>Your team's fixtures are in your week.</strong> Check your lifting days under "Edit my week" if this is your first plan.</p>{/if}
	{#if week.load.lighterOn}
		<p class="banner">
			<strong>Lighter week is on.</strong>
			<button type="button" class="link" onclick={() => void save({ ...schedule, lightUntil: 0 })}>Back to the normal week</button>
		</p>
	{:else if week.load.suggestLighter}
		<p class="banner">
			<strong>Suggested: a lighter week.</strong> {week.load.suggestLighter.text}
			<button type="button" class="link" onclick={() => void save({ ...schedule, lightUntil: week.until })}>Make this a lighter week</button>
		</p>
	{/if}

	<PlanView {week} onfix={() => { startStep = 2; editing = true; }} />

	{#if !week.load.lighterOn && !week.load.suggestLighter && week.lifts > 0}
		<p><button type="button" class="secondary" onclick={() => void save({ ...schedule, lightUntil: week.until })}>Make this a lighter week (deload)</button></p>
	{/if}

	{#if sends.length && week.problems.length === 0}
		<form method="POST" action="?/send" class="send" id="send">
			<input type="hidden" name="week" value={week.next ? 'next' : 'this'} />
			<p><strong>{writes.length === 0 ? 'Your Hevy account is full' : inHevy ? 'Already in Hevy. Changed something? Send again.' : updating ? 'Update your week in Hevy' : 'Send your week to Hevy'}</strong></p>
			{#if week.limited}
				<p>
					Hevy's free plan holds four routines, so {writes.length ? 'only changed sessions are copied' : 'nothing can be copied'}.
					{#if kept.some((k) => k.changed)}For a lighter session with no copy, follow the sets under "Why?" on its card.{/if}
				</p>
			{/if}
			<ul>
				{#each sends as item (item.routineId)}
					<li>
						{#if item.action === 'keep'}
							{item.day}: use your own routine "{item.originalTitle}"{item.changed ? ', with the changes shown above' : ' (unchanged)'}
						{:else}
							{item.newTitle}
						{/if}
						<input type="hidden" name="routine" value="{item.routineId}|{item.digest}" />
					</li>
				{/each}
			</ul>
			{#if kept.length && writes.length}
				<p>The sessions with a new name above are copied into a "Matchweek" folder in Hevy{updating ? ', replacing the copies already there' : ''}: train those from that folder, and the others from your own routines. Your own routines are never changed.</p>
			{:else if writes.length}
				<p>Copies your week into a "Matchweek" folder in Hevy{updating ? ', replacing the copies already there' : ''}. Train from that folder. Your own routines are never changed.</p>
			{/if}
			{#if inHevy}<p class="muted">To change an exercise, edit your own routine and send again.</p>{/if}
			{#if week.leftover}<p class="muted">{week.leftover === 1 ? 'One copy' : `${week.leftover} copies`} from an earlier week will be marked "Old".</p>{/if}
			{#if week.mayNotFit}<p class="muted">If your Hevy plan holds only four routines, changed days are copied and you use your own routines for the rest.</p>{/if}
			{#if writes.length}
				<div class="actions"><button class={inHevy ? 'secondary' : 'primary'} type="submit">{inHevy ? 'Send again' : 'Confirm and send to Hevy'}</button></div>
			{/if}
		</form>
	{/if}

	<details class="panel team" open={Boolean(form && ('shared' in form || 'unshared' in form || 'teamError' in form))}>
		<summary>Share your team's fixtures</summary>
		{#if form && 'teamError' in form && form.teamError}<p class="banner warn" role="alert">{form.teamError}</p>{/if}
		{#if data.team}
			<p>{#if form && 'shared' in form}<strong>Link updated.</strong> {/if}Send this link to your teammates. It shows only the sessions below{data.team.name ? ` and the name "${data.team.name}"` : ''}: not your name, your routines or anything from Hevy.</p>
			<div class="copy">
				<input type="text" readonly value={data.team.url} aria-label="Team link" onfocus={(e) => e.currentTarget.select()} />
				<button type="button" class="secondary" onclick={() => void copyLink(data.team!.url)}>{copied ? 'Copied' : 'Copy link'}</button>
			</div>
			<ul>{#each data.team.lines as line, i (i)}<li>{line}</li>{/each}</ul>
			<form method="POST" action="?/unshare">
				<button class="danger" type="submit">Switch this link off</button>
			</form>
			<p class="muted">Switching it off stops the link for everyone at once. Teammates who already added the fixtures keep their own copy. A new link gets a new address.</p>
			<p><strong>Fixtures changed?</strong> Choose what the link should show now; its address stays the same.</p>
		{:else}
			{#if form && 'unshared' in form}<p class="banner" role="status">The link is switched off. Its address no longer works.</p>{/if}
			<p>One player enters the team's matches and practices; everyone else opens a link, adds them to their own week and connects their own Hevy. The link shares the sessions you tick and nothing else: not your name, your routines, your lifting days or anything from Hevy.</p>
		{/if}
		{#if schedule.events.length}
			<form method="POST" action="?/share" class="share">
				{#each schedule.events as e (e.id)}
					<label class="check"><input type="checkbox" name="event" value={e.id} checked /> {fixtureLine(e)}</label>
				{/each}
				<label>Team name (optional)<input type="text" name="name" maxlength="40" value={data.team?.name ?? ''} autocomplete="off" /></label>
				<div class="actions"><button class="secondary" type="submit">{data.team ? 'Update the link' : 'Create a team link'}</button></div>
			</form>
		{:else}
			<p class="muted">Add your matches under "Edit my week" first.</p>
		{/if}
	</details>

	<LoadHistory load={week.load} />
	<details class="panel">
		<summary>Before your last competitions</summary>
		<Lookback sessions={data.sessions} events={schedule.events} timeZone={schedule.timeZone} now={data.now} />
	</details>
{/if}

<details class="panel account-panel">
	<summary>Account</summary>
	<p class="muted">Connected as {data.username}.</p>
	<form method="POST" action="/auth/logout"><button class="secondary" type="submit">Sign out</button></form>
	<div class="danger-zone">
		<h3>Delete your data</h3>
		{#if confirmDelete}
			<div class="confirm-delete" role="alertdialog" aria-labelledby="delete-title" aria-describedby="delete-what">
				<p id="delete-title"><strong>Delete everything Matchweek holds about you?</strong></p>
				<div id="delete-what">
					<ul>
						<li><strong>Deleted from Matchweek:</strong> your saved week (sports, days, times), the connection to Hevy, the copy of your Hevy data kept here, your team link, and every sign-in.</li>
						<li><strong>Not touched:</strong> your Hevy account, your workouts and your routines, including the copies in the "Matchweek" folder in Hevy.</li>
						<li><strong>This cannot be undone.</strong> To come back you connect Hevy again and set your week up from the start.</li>
					</ul>
				</div>
				<form method="POST" action="/account/delete">
					<label>Type DELETE to confirm
						<input type="text" name="confirm" bind:value={typed} autocomplete="off" autocapitalize="characters" spellcheck="false" />
					</label>
					<div class="actions">
						<button class="danger solid" type="submit" disabled={typed.trim() !== 'DELETE'}>Delete my data for good</button>
						<button type="button" class="secondary" onclick={() => { confirmDelete = false; typed = ''; }}>Cancel</button>
					</div>
				</form>
			</div>
		{:else}
			<p class="muted">Removes everything Matchweek holds about you. Your Hevy account stays as it is.</p>
			<p><button type="button" class="danger" onclick={() => (confirmDelete = true)}>Disconnect &amp; delete my data</button></p>
		{/if}
	</div>
</details>
<p class="muted">Not medical advice. With pain or a suspected injury, see a doctor or physiotherapist.</p>
