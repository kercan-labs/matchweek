<div class="prose">
	<h1>Privacy notice</h1>
	<p class="muted">Last updated 24 December 2026.</p>

	<h2>Who runs this</h2>
	<p>Matchweek is a personal project by an independent developer (GitHub: kercan-labs). It is not operated, sponsored or endorsed by Hevy.</p>
	<p class="banner"><strong>To delete your data:</strong> on the "Your week" page, press <strong>Disconnect &amp; delete my data</strong>. It takes effect immediately and needs no request to anyone. For anything else, open a <a href="https://github.com/kercan-labs/matchweek/issues" rel="noopener noreferrer">GitHub issue</a> (it is public, so leave personal details out).</p>

	<h2>What is read from Hevy, and why</h2>
	<div class="table-scroll">
		<table>
			<thead><tr><th scope="col">Permission</th><th scope="col">What is read</th><th scope="col">Used for</th></tr></thead>
			<tbody>
				<tr><td>Read workouts</td><td>Workouts from the last eight weeks: dates, exercises, set types, weights and reps</td><td>Learning which days you lift; comparing this week's sets with your recent weeks; noticing lifts that keep dropping; showing leg load before past competitions. Weights never leave the server.</td></tr>
				<tr><td>Read exercises</td><td>Exercise names, muscle groups and equipment, including your custom exercises</td><td>Telling leg work from upper-body work, and gym routines from home routines</td></tr>
				<tr><td>Read and write routines</td><td>Your routines and routine folders</td><td>Planning with your routines; saving the week as copies in a "Matchweek" folder, only after you confirm a preview. Only those copies are ever updated; your own routines are never edited or deleted</td></tr>
				<tr><td>Identity</td><td>Your Hevy user id and username, which Hevy sends with every connection</td><td>Recognising your account when you come back</td></tr>
			</tbody>
		</table>
	</div>
	<p>Not requested: profile, body measurements, the ability to log or edit workouts. Hevy's API does not provide your email, password, payment details or heart rate.</p>

	<h2>What is stored</h2>
	<ul>
		<li><strong>Your Hevy tokens</strong>, encrypted (AES-256-GCM). The key is kept outside the database.</li>
		<li><strong>The week you enter</strong>: sports, days, times, selected routines and your time zone.</li>
		<li><strong>A temporary copy of the Hevy data listed above</strong>, encrypted, for at most 24 hours, so the app does not re-download it on every visit.</li>
		<li><strong>The ids of the folder and routines Matchweek created in your Hevy</strong>, so that only those are ever updated, and whether Hevy has told us your account is at its routine limit.</li>
		<li><strong>A sign-in session</strong>, stored only as a keyed hash.</li>
		<li><strong>Your choice of light or dark</strong>, if you press the theme button: kept in this browser only (local storage), never sent to the server.</li>
		<li><strong>Your choice of language</strong>, if you press the language link: kept in a cookie in this browser for a year. Without it, the language your browser asks for is used and nothing is stored.</li>
		<li><strong>A connection in progress</strong>, for at most ten minutes: a one-time code that ties Hevy's answer to your attempt, and the network address the answer arrived from, so that only a browser at that address can pick the connection up.</li>
		<li><strong>A team link, only if you create one</strong>: the matches and practices you chose to share (sport, day, time, length) and an optional team name. Anyone who has the link can read that list. It does not contain your name, your Hevy username, your routines or your lifting days. Switch it off on the "Your week" page; it is also removed when your data is deleted.</li>
	</ul>
	<p>The demo uses made-up data and stores nothing.</p>

	<h2>What is never done</h2>
	<ul>
		<li>No data is sent to any AI model or AI provider. The plan is computed by fixed rules.</li>
		<li>No data is used to train AI models, sold, or used for advertising.</li>
		<li>No analytics, tracking scripts or third-party resources are loaded.</li>
		<li>Data from different users is never combined, compared or aggregated. The only cross-user figure kept is a count of connected accounts.</li>
		<li>Your own routines are never edited or deleted. Only when you confirm, copies of your week are created in a "Matchweek" folder; sending again updates those copies and nothing else.</li>
	</ul>

	<h2>Who receives your data</h2>
	<p>Only the companies that host the server and carry the traffic to it, as processors:</p>
	<ul>
		<li>The hosting provider of the single server this app runs on.</li>
		<li><strong>Cloudflare</strong>, when you use the site at mymatchweek.com. Your requests pass through Cloudflare's network, which protects the server and is where the encrypted connection from your browser ends. Cloudflare therefore handles your IP address and can technically see the pages you load. It is set not to cache them, and no Cloudflare analytics or scripts are added. If a page fails to load, your browser may report that network error to Cloudflare.</li>
		<li><strong>Tailscale</strong>, when you use the address ending in ts.net. Tailscale relays the encrypted connection to the server and handles your IP address; it cannot read the pages.</li>
	</ul>
	<p>Your Hevy tokens never leave the server and are never sent to your browser, so neither Cloudflare nor Tailscale receives them. There are no other recipients.</p>

	<h2>How long it is kept</h2>
	<ul>
		<li>Cached Hevy data: 24 hours.</li>
		<li>Sessions: 30 days.</li>
		<li>Everything else: until you delete it, until your Hevy connection ends, or 30 days after your last visit, whichever comes first.</li>
	</ul>

	<h2>Deleting your data</h2>
	<p>On the "Your week" page, press <strong>Disconnect &amp; delete my data</strong>. Tokens, your week, cached data and sessions are removed immediately. If you disconnect Matchweek inside Hevy (Settings → Apps and AI plugins), your data here is deleted the next time the app tries to use the connection, and after 30 days at the latest.</p>

	<h2>Legal basis and your rights</h2>
	<p>Your data is processed to provide the service you ask for when you connect, on the basis of your consent, which you can withdraw at any time by disconnecting. Deletion is in your own hands: <strong>Disconnect &amp; delete my data</strong> on the "Your week" page removes everything at once. What is stored is listed above and shown to you in the app; to correct it, edit your week or your routines in Hevy. For any other request, open a <a href="https://github.com/kercan-labs/matchweek/issues" rel="noopener noreferrer">GitHub issue</a>. If you are in the EU or UK you can also complain to your data protection authority.</p>

	<h2>Cookies</h2>
	<p>Strictly necessary cookies only: one to keep you signed in, one that lasts ten minutes while you connect to Hevy (and, when Hevy hands you back to a different browser, one there for ten minutes so you can continue), if you open a team link before connecting, one that remembers that link for thirty minutes, and, if you choose a language, one that remembers it. No others.</p>

	<h2>Age</h2>
	<p>Matchweek is for people aged 16 and over.</p>
</div>
