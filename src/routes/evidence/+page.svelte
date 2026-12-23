<script lang="ts">
	import { SPORT_PROFILES } from '#lib/engine/sports.ts';
	import { EVIDENCE_CHECKED, RULES, SOURCES } from '#lib/evidence/data.ts';
	import { getLocale, t } from '#lib/i18n/index.ts';

	const rules = Object.entries(RULES);
	const sources = Object.entries(SOURCES).sort(([a], [b]) => a.localeCompare(b));

	const HOURS: Record<string, string> = {
		football: '48, and only a moderate session until 72', fiveaside: '48', basketball: '24, and only a moderate session until 48', volleyball: '24', handball: '48',
		tennis: '24 (48 after a singles match over 2.5 h); upper body 24 after singles',
		padel: '24 (48 after more than 2 h of play in a day)',
		running: '24 after a 5K, 48 after a 10K, 72 after a half marathon, 7 days after a marathon (no leg work in the first 3) with a moderate second week, 14 days after an ultra',
		cycling: '24 (48 after a sprint-heavy race or a race over 4 h)', swimming: 'none for legs; upper body 24', grappling: '48, upper body too'
	};
	const profiles = Object.entries(SPORT_PROFILES).map(([key, p]) => ({ ...p, hours: HOURS[key] }));
</script>

<svelte:head><title>{t`Evidence and limits · Matchweek`}</title></svelte:head>

{#if getLocale() !== 'en'}<p class="banner" role="note">{t`This page is kept in English: it quotes the rules and the studies as they were written and checked.`}</p>{/if}
<div class="prose" lang="en">
	<h1>Evidence and limits</h1>
	<p class="lead">Every rule Matchweek applies, how strong the evidence is, who was studied, and what the app cannot tell you.</p>

	<h2>How to read this</h2>
	<ul>
		<li><strong>The hour numbers are this app's conservative defaults, not values the papers prescribe.</strong> Studies report when a group's average performance returned to baseline in one protocol. The rules round those findings to simple thresholds of 24, 48 and 72 hours.</li>
		<li><strong>Almost all of this research is in trained or elite athletes, mostly young men.</strong> No study was found that tests gym-around-match scheduling in recreational players. Every rule here is an extrapolation to you.</li>
		<li><strong>Each source was checked against its PubMed record and abstract</strong> on {EVIDENCE_CHECKED}. Full texts were not read.</li>
		<li><strong>Strong</strong>: a meta-analysis or several consistent controlled studies. <strong>Moderate</strong>: a few consistent studies or small samples. <strong>Limited</strong>: one or two small studies, or indirect evidence. <strong>Expert consensus</strong>: what practitioners do, with no trial showing it beats an alternative.</li>
		<li>These are also the app's own defaults, not findings: a leg session counts as "light" at up to 4 working sets with none to failure and as "high-volume" from 8; a match is assumed to last 60 minutes for 5-a-side, 90 for volleyball, basketball and padel, and 105 for 11-a-side football.</li>
	</ul>

	<h2>What this cannot tell you</h2>
	<ul>
		<li><strong>It cannot predict injury for you.</strong> No screening test or load number does that reliably, and Matchweek gives no injury-risk score.</li>
		<li><strong>It does not show that this schedule prevents injuries.</strong> It aims for fresh legs on match day and for keeping strength work in the week.</li>
		<li><strong>Group averages hide individuals.</strong> "Recovered by 48 hours" describes a small group's mean, not every person.</li>
		<li><strong>Two sports in one week is unstudied.</strong> How the rules are ranked when they collide is reasoned, not tested.</li>
		<li><strong>Same-day lifting before a match</strong> rests on small studies in trained athletes, measured with jump tests, not match results.</li>
		<li><strong>Volleyball and padel recovery after a match is barely studied</strong>: no padel study measures anything once the players have left the court. Their 24-hour defaults are judgement calls.</li>
		<li><strong>Cycling hours come from laboratory rides</strong>, not from races or sportives; nobody has followed riders in the days after a real event.</li>
		<li><strong>Not medical advice.</strong> Pain, swelling or a suspected injury is a question for a clinician, not for a scheduling rule.</li>
	</ul>

	<h2>Rules</h2>
	<div class="table-scroll">
		<table class="stack">
			<thead><tr><th scope="col">Rule</th><th scope="col">What the app applies</th><th scope="col">Sports</th><th scope="col">Evidence</th><th scope="col">Who was studied</th></tr></thead>
			<tbody>
				{#each rules as [id, rule] (id)}
					<tr id={id}>
						<th scope="row">{id}</th>
						<td data-label="What the app applies">{rule.text}</td>
						<td data-label="Sports">{rule.sports}</td>
						<td data-label="Evidence">{rule.strength}</td>
						<td data-label="Who was studied">{rule.caveat} <span class="muted">Sources: {rule.sources.join(', ')}.</span></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="muted">R12 (taper) applies when you mark a competition as the big one this week. R13 and R15 (prevention exercises for footballers and overhead athletes) are shown as suggestions only: Matchweek never adds work to a routine. Not automated: R4 for a new exercise (the return after a break is covered by R18), and the once-a-week leg session for cyclists in season (R27), which is advice only. A practice counts for less than a competition, and one you mark easy places no limit on lifting. R17 rests partly on research graded "Contested": studies report an association, a randomised trial found no benefit, so the app uses the number only as a cautious cap and never as an injury threshold.</p>

	<h2 id="profiles">Sport load profiles</h2>
	<p>Each sport is described by how hard it is on four regions, from 0 (none) to 3 (high). The rules read these levels, not the sport's name. No paper scores sports this way: the levels are the app's reading of match-demand, fatigue and injury-site studies, and several rest on judgement. The hours are app defaults. Sources per sport are in the <a href="https://github.com/kercan-labs/matchweek/blob/main/docs/evidence.md" rel="noopener noreferrer">evidence document</a>.</p>
	<div class="table-scroll">
		<table>
			<thead><tr><th scope="col">Sport</th><th scope="col">Legs</th><th scope="col">Shoulder, upper body</th><th scope="col">Trunk, lower back</th><th scope="col">Jump, sprint</th><th scope="col">Hours before hard gym work (applied after competitions)</th></tr></thead>
			<tbody>
				{#each profiles as p (p.label)}
					<tr><th scope="row">{p.label}</th><td>{p.legs}</td><td>{p.upper}</td><td>{p.trunk}</td><td>{p.jump}</td><td>{p.hours}</td></tr>
				{/each}
				<tr><th scope="row">Other sport</th><td colspan="4">You set the four levels yourself.</td><td>48 if legs or jump is high (72 for a competition of 90 min or more), 24 if anything is moderate</td></tr>
			</tbody>
		</table>
	</div>

	<h2>Sources</h2>
	<ul class="sources">
		{#each sources as [key, source] (key)}
			<li id="src-{key}">
				<strong>{key}.</strong>
				<a href={source.url} target="_blank" rel="noopener noreferrer">{source.citation}</a>
				<span class="muted">{source.finding}</span>
			</li>
		{/each}
	</ul>
</div>
