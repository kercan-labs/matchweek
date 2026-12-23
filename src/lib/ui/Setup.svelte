<script lang="ts">
	import { untrack } from 'svelte';
	import { DISTANCES, profileOf } from '../engine/sports';
	import type { Distance, LowerLoad, Needs, Place, Sport, Weekday } from '../engine/types';
	import { clock, DAY_LONG, parseClock, SPORT_LABEL, SPORTS, type Schedule } from '../schedule';
	import Glyph from './Glyph.svelte';

	let {
		schedule,
		suggested,
		routines,
		busy = false,
		failed = false,
		now = Date.now(),
		start = 1,
		onsave,
		oncancel
	}: {
		schedule: Schedule;
		/** Lifting days read from routine names and history, offered when none are saved yet. */
		suggested: { weekday: Weekday; minute: number }[];
		routines: { id: string; title: string; auto: LowerLoad; needs: Needs }[];
		busy?: boolean;
		failed?: boolean;
		/** The moment "this week" is counted from; the demo passes its own. */
		now?: number;
		/** The step to open on. */
		start?: number;
		/** Called once, with the whole week, when the user asks for the plan. */
		onsave: (next: Schedule) => void;
		oncancel?: () => void;
	} = $props();

	// A private copy: nothing is saved, and nothing reloads, until "Generate my week".
	const initial = untrack(() => ({ schedule: $state.snapshot(schedule), suggested: $state.snapshot(suggested) }));
	const fromSlots = initial.schedule.slots.length > 0;
	let step = $state(untrack(() => (initial.schedule.ready ? start : 1)));
	let reached = $state(initial.schedule.ready ? 3 : 1);
	const go = (n: number) => {
		step = n;
		reached = Math.max(reached, n);
	};
	let events = $state(
		initial.schedule.events.map((e) => ({
			...e,
			levels: e.levels ?? { legs: 2, upper: 2, trunk: 2, jump: 2 },
			big: e.date ? !!e.key : (e.keyUntil ?? 0) > untrack(() => now)
		}))
	);

	const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	const weekdayOf = (date: string) => ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) as Weekday;
	/** The next time a weekly session comes round, in this device's local time. */
	function nextOccurrence(weekday: number, startMinute: number): Date {
		const today = new Date(now);
		const ahead = (weekday - ((today.getDay() + 6) % 7) + 7) % 7;
		const next = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead, 0, startMinute);
		if (next.getTime() <= now) next.setDate(next.getDate() + 7);
		return next;
	}
	let days = $state(
		DAY_LONG.map((_, d) => {
			const slot = initial.schedule.slots.find((s) => s.weekday === d);
			const hint = initial.suggested.find((s) => s.weekday === d);
			return {
				on: fromSlots ? !!slot : !!hint,
				time: clock(slot?.startMinute ?? hint?.minute ?? initial.schedule.slots[0]?.startMinute ?? initial.suggested[0]?.minute ?? 18 * 60),
				place: (slot?.place ?? 'gym') as Place
			};
		})
	);
	let overrides = $state<Record<string, LowerLoad>>({ ...initial.schedule.overrides });
	let places = $state<Record<string, Needs>>({ ...(initial.schedule.places ?? {}) });

	/** Sports whose competitions are entered as one date unless the athlete says otherwise. */
	const ONE_DATE: Sport[] = ['running', 'cycling', 'swimming', 'grappling'];
	const newId = () => Math.random().toString(36).slice(2, 10);
	const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
	const LEVEL = ['none', 'low', 'moderate', 'high'];
	const REGION = { legs: 'Legs', upper: 'Shoulders, upper body', trunk: 'Trunk, lower back', jump: 'Jumping, sprinting' } as const;
	const PLACE: Record<Place, string> = { gym: 'Gym', home: 'Home', outdoor: 'Outdoor' };
	const NEEDS: Record<Needs, string> = { gym: 'gym equipment', home: 'home equipment', body: 'bodyweight only' };
	const LOAD: Record<LowerLoad, string> = { none: 'no legs', light: 'light legs', hard: 'hard legs', high: 'high-volume legs' };

	/** The sport cards are shown first, and again each time another session is added. */
	let picking = $state(initial.schedule.events.length === 0);
	function addEvent(sport: Sport) {
		picking = false;
		if (events.length >= 14) return;
		// A race or a competition day is usually one date, not every week; a league match is weekly.
		const once = ONE_DATE.includes(sport);
		events.push({ id: newId(), sport, kind: 'match', weekday: 5, startMinute: (once ? 9 : 20) * 60, levels: { legs: 2, upper: 2, trunk: 2, jump: 2 }, big: false, ...(once ? { date: iso(nextOccurrence(5, 9 * 60)) } : {}) });
	}

	const liftDays = $derived(days.filter((d) => d.on).length);
	/** Places the user ticked for which Hevy holds no routine. */
	const unusedPlaces = $derived.by(() => {
		const needs = routines.map((r) => places[r.id] ?? r.needs);
		const on = days.filter((d) => d.on).map((d) => d.place);
		const out: string[] = [];
		if (on.includes('home') && !needs.some((n) => n !== 'gym')) out.push('home');
		if (on.includes('gym') && on.some((p) => p !== 'gym') && !needs.includes('gym')) out.push('gym');
		return out;
	});

	function generate() {
		const slots = days.flatMap((d, i) => {
			const startMinute = parseClock(d.time);
			return d.on && startMinute !== undefined ? [{ id: `d${i}`, weekday: i as Weekday, startMinute, place: d.place }] : [];
		});
		const clean = events.map(({ levels, durationMinutes, big, key: _key, keyUntil: _until, date, distance, doubles, name, through, role, ...e }) => ({
			...(through && !big && e.kind === 'match' ? { through: true } : {}),
			...(role && e.sport === 'volleyball' ? { role } : {}),
			...e,
			...(e.sport === 'other' && name?.trim() ? { name: name.trim().slice(0, 30) } : {}),
			...(doubles && e.sport === 'tennis' ? { doubles: true } : {}),
			sprint: e.sprint && e.sport === 'cycling' && e.kind === 'match' ? true : undefined,
			...(distance && e.sport === 'running' && e.kind === 'match' ? { distance } : {}),
			...(date ? { date, weekday: weekdayOf(date) } : {}),
			// The big one holds until it starts: a dated one by its date, a weekly one until its next occurrence.
			...(big && e.kind === 'match' ? (date ? { key: true } : { keyUntil: nextOccurrence(e.weekday, e.startMinute).getTime() }) : {}),
			...(durationMinutes && durationMinutes >= 15 && durationMinutes <= 600 ? { durationMinutes: Math.round(durationMinutes) } : {}),
			...(e.sport === 'other' ? { levels } : {})
		}));
		onsave({ ...initial.schedule, events: clean, slots, overrides: { ...overrides }, places: { ...places }, ready: true });
	}
</script>

<ol class="steps" aria-label="Setup steps">
	{#each ['Your sport', 'Lifting days', 'Generate'] as name, i (name)}
		<li aria-current={step === i + 1 ? 'step' : undefined} class={[step > i + 1 && 'done']}>
			<button type="button" class="stepbtn" disabled={i + 1 > reached} onclick={() => go(i + 1)}><span class="num">{i + 1}</span> {name}</button>
		</li>
	{/each}
</ol>

{#if step === 1}
	<section class="setup" aria-labelledby="s1">
		<h2 id="s1">When do you play, race or compete?</h2>
		<p class="muted">{events.length ? 'Your matches and practices in a normal week.' : 'Start with your sport. You can add more than one.'}</p>
		{#each events as event, i (event.id)}
			{const words = $derived(profileOf(event))}
			<fieldset class="row-card">
				<legend class="visually-hidden">Session {i + 1}</legend>
				<div class="row-head">
					<span class="tile sport" aria-hidden="true"><Glyph name={event.sport} /></span>
					<span class="name">
						<strong>{event.sport === 'other' && event.name?.trim() ? event.name : SPORT_LABEL[event.sport].split(' (')[0]} {event.kind === 'match' ? words.competition : words.training}</strong>
						<span class="muted small">{event.date ?? `${DAY_LONG[event.weekday]}s`} · {clock(event.startMinute)}</span>
					</span>
					<button type="button" class="link remove" onclick={() => events.splice(i, 1)}>Remove</button>
				</div>
				<label>Sport
					<select bind:value={event.sport}>
						{#each SPORTS as s (s)}<option value={s}>{SPORT_LABEL[s]}</option>{/each}
					</select>
				</label>
				<label>Type
					<select bind:value={event.kind}>
						<option value="match">{cap(words.competition)}</option>
						<option value="practice">{cap(words.training)}</option>
					</select>
				</label>
				<label>Repeats
					<select
						value={event.date ? 'once' : 'weekly'}
						onchange={(e) => (event.date = e.currentTarget.value === 'once' ? iso(nextOccurrence(event.weekday, event.startMinute)) : undefined)}
					>
						<option value="weekly">Weekly</option>
						<option value="once">One date</option>
					</select>
				</label>
				{#if event.date}
					<label>Date
						<input
							type="date"
							required
							value={event.date}
							onchange={(e) => {
								if (!/^\d{4}-\d{2}-\d{2}$/.test(e.currentTarget.value)) return;
								event.date = e.currentTarget.value;
								event.weekday = weekdayOf(event.date);
							}}
						/>
					</label>
				{:else}
					<label>Day
						<select value={event.weekday} onchange={(e) => (event.weekday = Number(e.currentTarget.value) as Weekday)}>
							{#each DAY_LONG as d, n (d)}<option value={n}>{d}</option>{/each}
						</select>
					</label>
				{/if}
				<label>Starts
					<input type="time" required value={clock(event.startMinute)} onchange={(e) => (event.startMinute = parseClock(e.currentTarget.value) ?? event.startMinute)} />
				</label>
				{#if event.sport === 'tennis'}
					<label>Format
						<select value={event.doubles ? 'doubles' : 'singles'} onchange={(e) => (event.doubles = e.currentTarget.value === 'doubles' ? true : undefined)}>
							<option value="singles">Singles</option>
							<option value="doubles">Doubles (lighter)</option>
						</select>
					</label>
				{/if}
				{#if event.sport === 'cycling' && event.kind === 'match'}
					<label>Race type
						<select value={event.sprint ? 'sprint' : 'steady'} onchange={(e) => (event.sprint = e.currentTarget.value === 'sprint' ? true : undefined)}>
							<option value="steady">Road race, time trial or sportive</option>
							<option value="sprint">Criterium, track or mountain bike (sprint-heavy)</option>
						</select>
					</label>
				{/if}
				{#if event.sport === 'running' && event.kind === 'match'}
					<label>Distance
						<select value={event.distance ?? ''} onchange={(e) => (event.distance = (e.currentTarget.value || undefined) as Distance | undefined)}>
							<option value="">Other or not sure</option>
							{#each Object.entries(DISTANCES) as [value, d] (value)}<option {value}>{d.label}</option>{/each}
						</select>
					</label>
				{/if}
				<label>{event.sport === 'running' && event.kind === 'match' ? 'Finish time (min)' : 'Length (min)'}
					<input
						type="number"
						inputmode="numeric"
						min="15"
						max="600"
						placeholder={String(event.sport === 'running' && event.kind === 'match' && event.distance ? DISTANCES[event.distance].minutes : words.minutes)}
						value={event.durationMinutes ?? ''}
						onchange={(e) => (event.durationMinutes = Number(e.currentTarget.value) || undefined)}
					/>
				</label>
				{#if event.kind === 'practice'}
					<label>Effort
						<select value={event.easy ? 'easy' : 'hard'} onchange={(e) => (event.easy = e.currentTarget.value === 'easy' ? true : undefined)}>
							<option value="hard">{words.dayWord === 'race day' ? 'Hard (intervals, tempo, long)' : 'Hard'}</option>
							<option value="easy">Easy (no limit on lifting)</option>
						</select>
					</label>
				{:else}
					<label class="wide">How much does it matter?
						<select
							value={event.big ? 'big' : event.through ? 'through' : 'normal'}
							onchange={(e) => {
								event.big = e.currentTarget.value === 'big';
								event.through = e.currentTarget.value === 'through' ? true : undefined;
							}}
						>
							<option value="normal">A normal {words.competition}</option>
							<option value="big">{event.date ? `My main ${words.competition}: taper before it` : 'My next one is the main one: taper before it'}</option>
							<option value="through">Low-key: I train through it</option>
						</select>
						{#if event.big}<small>{event.date ? 'Lifting in the two weeks before it is cut to about half the sets, same weight.' : 'Until then, lifting is cut to about half the sets, same weight.'}</small>{/if}
						{#if event.through}<small>Lifting before it is planned as before a hard practice. What it costs your legs afterwards still counts.</small>{/if}
					</label>
					{#if event.sport === 'volleyball'}
						<label>Your position
							<select value={event.role ?? 'hitter'} onchange={(e) => (event.role = e.currentTarget.value === 'hitter' ? undefined : (e.currentTarget.value as 'setter' | 'libero'))}>
								<option value="hitter">Hitter or blocker</option>
								<option value="setter">Setter (less hitting)</option>
								<option value="libero">Libero (no hitting)</option>
							</select>
						</label>
					{/if}
					{#if ['padel', 'tennis', 'volleyball'].includes(event.sport)}
						<p class="muted small wide">A tournament day? Add each match, or enter the total playing time as the length: several matches in a day count as one long one.</p>
					{/if}
					{#if event.sport === 'running' && !event.date && ['half', 'marathon', 'ultra'].includes(event.distance ?? '')}
						<p class="banner warn wide" role="status">This is entered as a race <strong>every week</strong>. If it is one race, set "Repeats" to "One date": otherwise every week is planned as the week of the race.</p>
					{/if}
				{/if}
				{#if event.sport === 'other'}
					<label>What is it called? (optional)
						<input type="text" maxlength="30" placeholder="e.g. Rugby" value={event.name ?? ''} oninput={(e) => (event.name = e.currentTarget.value)} />
					</label>
					<p class="muted levels-head">How hard does it load each area? The plan uses these four answers, not the name. As a guide, "high" is: legs like football, shoulder like swimming or throwing, trunk like wrestling, jumping and sprinting like basketball or volleyball. No study has measured recovery for a sport you describe yourself, so adjust the levels if the plan does not match how you feel after playing.</p>
					<div class="levels">
						{#each ['legs', 'upper', 'trunk', 'jump'] as const as key (key)}
							<label>{REGION[key]}
								<select value={event.levels[key]} onchange={(e) => (event.levels[key] = Number(e.currentTarget.value))}>
									{#each LEVEL as name, value (name)}<option {value}>{name}</option>{/each}
								</select>
							</label>
						{/each}
					</div>
				{/if}
			</fieldset>
		{/each}
		{#if picking}
			<fieldset class="picker">
				<legend>Pick a sport</legend>
				<div class="sport-grid">
					{#each SPORTS as s (s)}
						<button type="button" class="sport-card" aria-label={SPORT_LABEL[s]} onclick={() => addEvent(s)}><span class="tile sport" aria-hidden="true"><Glyph name={s} /></span>{SPORT_LABEL[s].split(' (')[0]}</button>
					{/each}
				</div>
				{#if events.length}<button type="button" class="link" onclick={() => (picking = false)}>Cancel</button>{/if}
			</fieldset>
		{:else if events.length < 14}
			<p><button type="button" class="secondary" onclick={() => (picking = true)}>+ Add a match or practice</button></p>
		{/if}
		<div class="actions">
			<button type="button" class="primary" onclick={() => go(2)}>Next: lifting days</button>
			{#if oncancel}<button type="button" class="link" onclick={oncancel}>Cancel</button>{/if}
		</div>
	</section>
{:else if step === 2}
	<section class="setup" aria-labelledby="s2">
		<h2 id="s2">When and where do you lift?</h2>
		<p class="muted">Tick the days you lift. {#if !fromSlots && suggested.length}Some are ticked from your Hevy history.{/if}</p>
		<div class="day-row head" aria-hidden="true"><span>Day</span><span>Start</span><span>Place</span></div>
		{#each days as day, d (d)}
			<div class={['day-row', day.on && 'on']}>
				<label class="check"><input type="checkbox" bind:checked={day.on} /> <span>{DAY_LONG[d]}</span></label>
				{#if day.on}
					<label><span class="visually-hidden">{DAY_LONG[d]} start time</span><input type="time" required bind:value={day.time} /></label>
					<label>
						<span class="visually-hidden">{DAY_LONG[d]} place</span>
						<select bind:value={day.place}>
							{#each Object.entries(PLACE) as [value, name] (value)}<option {value}>{name}</option>{/each}
						</select>
					</label>
				{:else}
					<span class="muted">Rest</span>
				{/if}
			</div>
		{/each}

		{#if routines.length}
			{#if unusedPlaces.length}
			<p class="banner warn" role="status">
				None of your routines is set for {unusedPlaces.join(' or ')}, so those days will be empty. Change a routine below, or switch those days.
				{#if unusedPlaces.includes('home')}
					<button type="button" class="secondary" onclick={() => days.forEach((d) => d.on && d.place !== 'gym' && (d.place = 'gym'))}>Use the gym on those days</button>
				{/if}
			</p>
		{/if}
		<details class="panel" open={unusedPlaces.length > 0}>
				<summary>Your routines: gym or home ({routines.length})</summary>
				<p class="muted">Read from each exercise's muscle group, sets, weight and equipment, never from the routine's name. Correct one only if it is wrong.</p>
				<ul class="routines">
					{#each routines as r (r.id)}
						<li>
							<span>{r.title}</span>
							<label><span class="visually-hidden">Equipment for {r.title}</span>
								<select
									value={places[r.id] ?? 'auto'}
									onchange={(e) => {
										if (e.currentTarget.value === 'auto') delete places[r.id];
										else places[r.id] = e.currentTarget.value as Needs;
									}}
								>
									<option value="auto">Needs {NEEDS[r.needs]}</option>
									<option value="gym">Set: gym equipment</option>
									<option value="home">Set: home equipment</option>
									<option value="body">Set: bodyweight only</option>
								</select>
							</label>
							<label><span class="visually-hidden">Leg load for {r.title}</span>
								<select
									value={overrides[r.id] ?? 'auto'}
									onchange={(e) => {
										if (e.currentTarget.value === 'auto') delete overrides[r.id];
										else overrides[r.id] = e.currentTarget.value as LowerLoad;
									}}
								>
									<option value="auto">Read as {LOAD[r.auto]}</option>
									<option value="none">Set: no legs</option>
									<option value="light">Set: light legs</option>
									<option value="hard">Set: hard legs</option>
									<option value="high">Set: high-volume legs</option>
								</select>
							</label>
						</li>
					{/each}
				</ul>
			</details>
		{/if}

		<div class="actions">
			<button type="button" class="primary" disabled={liftDays === 0} onclick={() => go(3)}>Next: your week</button>
			<button type="button" class="secondary" onclick={() => (step = 1)}>Back</button>
		</div>
		{#if liftDays === 0}<p class="muted">Tick at least one lifting day.</p>{/if}
	</section>
{:else}
	<section class="setup" aria-labelledby="s3">
		<h2 id="s3">Check and generate</h2>
		<ul class="recap">
			<li>
				<strong>{events.length} sport session{events.length === 1 ? '' : 's'}:</strong>
				{events.length ? events.map((e) => `${e.date ?? DAY_LONG[e.weekday].slice(0, 3)} ${clock(e.startMinute)} ${SPORT_LABEL[e.sport].split(' (')[0]}`).join(', ') : 'none yet'}
			</li>
			<li>
				<strong>{liftDays} lifting day{liftDays === 1 ? '' : 's'}:</strong>
				{days.flatMap((d, i) => (d.on ? [`${DAY_LONG[i].slice(0, 3)} ${d.time} ${PLACE[d.place]}`] : [])).join(', ') || 'none'}
			</li>
			<li>
				<strong>{routines.length} routine{routines.length === 1 ? '' : 's'}</strong> read from Hevy{#if unusedPlaces.length}. No {unusedPlaces.join(' or ')} routine found, so those days stay empty{/if}.
			</li>
		</ul>
		{#if failed}<p class="banner warn" role="alert">Could not save your week. Check your connection and try again.</p>{/if}
		<div class="actions">
			<button type="button" class="primary" disabled={busy || liftDays === 0} onclick={generate}>{busy ? 'Working…' : 'Generate my week'}</button>
			<button type="button" class="secondary" onclick={() => (step = 2)}>Back</button>
		</div>
		<p class="muted">Nothing is sent to Hevy yet. You see the plan first.</p>
	</section>
{/if}
