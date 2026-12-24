import { expect, test, type Page } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);
const APP = `http://localhost:${PORT}`;
const MOCK = `http://127.0.0.1:${PORT + 1}`;
const control = (path: string) => fetch(`${MOCK}/__control/${path}`).then((r) => r.json());

// Every test uses its own account names, so tests do not depend on each other's leftovers.
async function connectAs(page: Page, name: string) {
	await control(`user?name=${name}`);
	await page.goto('/');
	await page.getByRole('link', { name: /connect hevy/i }).first().click();
	await expect(page).toHaveURL(/\/app$/);
	await expect(page.getByRole('heading', { name: 'Set up your week' })).toBeVisible();
	await expect(page.getByText(`Connected as ${name}.`)).toBeAttached();
}

/** Step 1 of the setup: one more session, then set each field. */
async function addEvent(page: Page, sport: string, day: string, time: string, minutes?: number) {
	// The sport cards are open on an empty week; otherwise "+ Add" opens them.
	const add = page.getByRole('button', { name: '+ Match or another sport' });
	const picker = page.getByRole('group', { name: 'Pick a sport' });
	await expect(add.or(picker)).toBeVisible();
	if (!(await picker.isVisible())) await add.click();
	await picker.getByRole('button', { name: sport, exact: true }).click();
	const row = page.locator('fieldset.row-card').last();
	// Football, padel and basketball arrive as a whole usual week: these tests keep one session of it.
	if (!(await row.getByLabel('Sport').isVisible())) {
		while ((await page.locator('fieldset.row-card').count()) > 1) await page.locator('fieldset.row-card').first().getByRole('button', { name: 'Remove' }).click();
		await row.getByRole('button', { name: 'Change' }).click();
	}
	await expect(row.getByLabel('Sport')).toHaveValue(/.+/);
	await row.getByLabel('Sport').selectOption({ label: sport });
	await row.getByLabel('Day').selectOption({ label: day });
	await row.getByLabel('Starts').fill(time);
	if (minutes) await row.getByLabel('Length (min)').fill(String(minutes));
}

/** Steps 2 and 3: accept the lifting days as offered and ask for the plan. */
async function generate(page: Page) {
	await page.getByRole('button', { name: 'Next: lifting days' }).click();
	await page.getByRole('button', { name: 'Next: your week' }).click();
	await page.getByRole('button', { name: 'Generate my week' }).click();
	// From Sunday evening, once the week's last session is over, the plan shown is next week's.
	await expect(page.getByRole('heading', { name: /^(Your|Next) week$/ })).toBeVisible();
}

const dayCard = (page: Page, day: string) => page.locator('ol.plan > li').filter({ has: page.getByRole('heading', { name: day }) });

test.beforeEach(async () => {
	await control('reset');
});

test('demo shows a plan with one card per day and the reasons folded away', async ({ page }) => {
	const errors: string[] = [];
	page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
	await page.goto('/demo');
	await expect(page.getByRole('heading', { name: 'Demo week' })).toBeVisible();
	await expect(page.locator('ol.plan > li')).toHaveCount(7);
	// The first athlete is a Sunday-league footballer: the Friday leg day swaps with Wednesday, nothing is cut.
	const wednesday = dayCard(page, 'Wednesday');
	await expect(wednesday.getByText('moved', { exact: true })).toBeVisible();
	// The reason is said about the day the session left: the match is two days from Friday, not from Wednesday.
	await expect(wednesday.getByText('Moved from Friday: Friday is 2 days before your football match.')).toBeVisible();
	// A day with nothing to decide is one line, and the rules and suggestions stay folded.
	await expect(dayCard(page, 'Monday').locator('details')).toHaveCount(0);
	// "Why?" is offered only where there is something to read, and opens on a plain sentence before the sources.
	await expect(dayCard(page, 'Friday').getByText('Nothing limits this session on its new day.')).toBeVisible();
	await expect(dayCard(page, 'Friday').getByText('Why?')).toHaveCount(0);
	await wednesday.getByText('Why?').click();
	await expect(wednesday.getByText(/A leg session this size is kept at least \d+ h away from the start\./)).toBeVisible();
	await wednesday.getByText('Why?').click();
	await expect(page.getByText('MD is match day: MD-2 is two days before it, MD+1 the day after.')).toBeVisible();
	await expect(page.getByText('After a match, hard leg work waits')).toBeHidden();
	await expect(page.getByRole('group', { name: 'Sample athletes' }).getByRole('button')).toHaveText(['Football', 'Padel', 'Basketball']);
	// What a send would put into Hevy is shown without connecting.
	const folder = page.getByRole('region', { name: 'What lands in Hevy' });
	await expect(folder.getByText('Wed · MD-4 · Legs (moved)')).toBeVisible();
	await expect(folder.getByText('Fri · MD-2 · Pull (moved)')).toBeVisible();
	await page.getByRole('button', { name: 'Basketball', exact: true }).click();
	await expect(dayCard(page, 'Saturday').getByText('Basketball match')).toBeVisible();
	await page.getByText('More', { exact: true }).click();
	await page.getByRole('button', { name: 'Two match nights' }).click();
	await expect(wednesday.getByText('lighter', { exact: true })).toBeVisible();
	await expect(wednesday.getByText("Lighter: it's the day before your volleyball match.")).toBeVisible();
	// Set details and the evidence stay closed until asked for.
	await expect(wednesday.getByText(/left out/).first()).toBeHidden();
	await wednesday.getByText('Why?').click();
	await expect(wednesday.getByText(/left out/).first()).toBeVisible();
	await page.getByRole('button', { name: 'Handball weekend' }).click();
	await expect(page.getByText('Handball match').first()).toBeVisible();
	expect(errors).toEqual([]);
});

test('signed-out visitors cannot open the app or write', async ({ page, request }) => {
	await page.goto('/app');
	await expect(page).toHaveURL(/\/$/);
	const post = await request.post('/app/schedule', { data: {}, headers: { origin: APP } });
	expect(post.status()).toBe(401);
	const cross = await request.post('/app/schedule', { data: {}, headers: { origin: 'https://evil.example' } });
	expect(cross.status()).toBe(403);
	const send = await request.post('/app?/send', { form: { routine: 'x|y' }, headers: { origin: APP } });
	expect((await control('writes')).length).toBe(0);
	expect(await send.text()).not.toContain('Sent to Hevy');
});

test('the setup keeps exactly what was chosen, and it can be changed later', async ({ page }) => {
	await connectAs(page, 'erin');
	await addEvent(page, '5-a-side / futsal', 'Tuesday', '21:30', 60);
	// Take a moment between fields, as a person would: nothing may reset the form meanwhile.
	await page.waitForTimeout(1500);
	await addEvent(page, 'Volleyball', 'Thursday', '21:30', 120);
	await page.waitForTimeout(1500);

	const rows = page.locator('fieldset.row-card');
	await expect(rows).toHaveCount(2);
	// One session is open at a time; the others show one line, with their day and hour.
	await expect(rows.nth(0).getByText('Tuesdays · 21:30')).toBeVisible();
	await rows.nth(0).getByRole('button', { name: 'Change' }).click();
	await expect(rows.nth(0).getByLabel('Sport')).toHaveValue('fiveaside');
	await rows.nth(1).getByRole('button', { name: 'Change' }).click();
	await expect(rows.nth(1).getByLabel('Sport')).toHaveValue('volleyball');
	await expect(rows.nth(1).getByLabel('Day')).toHaveValue('3');
	await expect(rows.nth(1).getByLabel('Starts')).toHaveValue('21:30');

	// Step 2: the days Erin has been training are ticked for her; she adds a home day.
	await page.getByRole('button', { name: 'Next: lifting days' }).click();
	for (const day of ['Tuesday', 'Wednesday', 'Thursday']) await expect(page.getByRole('checkbox', { name: day })).toBeChecked();
	await page.getByRole('checkbox', { name: 'Saturday' }).check();
	await page.getByLabel('Saturday start time').fill('10:00');
	await page.getByLabel('Saturday place').selectOption('home');
	await page.getByRole('button', { name: 'Next: your week' }).click();
	await expect(page.getByText('Sat 10:00 Home')).toBeVisible();
	await page.getByRole('button', { name: 'Generate my week' }).click();

	await expect(dayCard(page, 'Tuesday').getByText('5-a-side / futsal match')).toBeVisible();
	await expect(dayCard(page, 'Thursday').getByText('21:30')).toBeVisible();
	await expect(dayCard(page, 'Thursday').getByText('Volleyball match', { exact: true })).toBeVisible();
	// The barbell leg day never goes to the home day.
	await expect(dayCard(page, 'Saturday').getByText('Legs')).toHaveCount(0);

	// Coming back later: the saved week is there and every field can still be changed.
	await page.reload();
	await page.getByRole('button', { name: 'Edit my week' }).click();
	const saved = page.locator('fieldset.row-card');
	await expect(saved).toHaveCount(2);
	await saved.nth(1).getByRole('button', { name: 'Change' }).click();
	await expect(saved.nth(1).getByLabel('Length (min)')).toHaveValue('120');
	await saved.nth(1).getByLabel('Starts').fill('20:00');
	await saved.nth(0).getByRole('button', { name: 'Remove' }).click();
	await page.getByRole('button', { name: 'Next: lifting days' }).click();
	await expect(page.getByLabel('Saturday place')).toHaveValue('home');
	await page.getByRole('checkbox', { name: 'Saturday' }).uncheck();
	await page.getByLabel('Tuesday start time').fill('06:30');
	await page.getByRole('button', { name: 'Next: your week' }).click();
	await page.getByRole('button', { name: 'Generate my week' }).click();
	await expect(dayCard(page, 'Thursday').getByText('20:00')).toBeVisible();
	await expect(page.getByText('5-a-side / futsal match')).toHaveCount(0);
	await expect(dayCard(page, 'Tuesday').getByText('06:30')).toBeVisible();
	await expect(dayCard(page, 'Saturday').getByText('Rest')).toBeVisible();
	await expect(page.getByText('Plan updated from Hevy just now.')).toHaveCount(0);
});

test('connect, set up, see the plan, send it to Hevy with one confirmation, then disconnect and delete', async ({ page }) => {
	await connectAs(page, 'alice');
	await addEvent(page, '5-a-side / futsal', 'Tuesday', '21:30');
	await addEvent(page, 'Volleyball', 'Thursday', '21:30');
	await generate(page);

	const wednesday = dayCard(page, 'Wednesday');
	await expect(wednesday.getByText('lighter', { exact: true })).toBeVisible();
	await expect(wednesday.getByText("Lighter: it's the day before your volleyball match.")).toBeVisible();
	await wednesday.getByText('Why?').click();
	await expect(wednesday.getByText('Leg Press (Machine): left out (3 sets)')).toBeVisible();
	await expect(dayCard(page, 'Tuesday').getByText('unchanged', { exact: true })).toBeVisible();

	// Planning alone writes nothing to Hevy.
	expect(await control('writes')).toEqual([]);
	const originals = JSON.stringify(await control('routines'));

	await page.getByRole('button', { name: 'Confirm and send to Hevy' }).click();
	await expect(page.getByText('Sent to Hevy')).toBeVisible();

	// The whole week is copied into the Matchweek folder, unchanged sessions included.
	type W = { method: string; path: string; body: { routine: { title: string; folder_id?: number; exercises: { exercise_template_id: string; sets: { type: string }[] }[] } } };
	let writes: W[] = await control('writes');
	expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual(['POST /v1/routine_folders', 'POST /v1/routines', 'POST /v1/routines', 'POST /v1/routines']);
	expect(writes.slice(1).map((w) => w.body.routine.title)).toEqual(['Wed · MD+1 / MD-1 · Legs (lighter)', 'Tue · MD · Push', 'Thu · MD · Pull']);
	expect(writes.slice(1).every((w) => w.body.routine.folder_id === 1)).toBe(true);
	const routine = writes[1].body.routine;
	expect(routine.exercises.map((e) => e.exercise_template_id)).toEqual(['SQ', 'RDL']);
	expect(routine.exercises[0].sets.map((s) => s.type)).toEqual(['warmup', 'normal', 'normal']);

	// Regenerating re-reads Hevy; the copies are not planned as routines of their own.
	await page.goto('/app');
	await page.getByRole('button', { name: 'Refresh from Hevy' }).click();
	await expect(page.getByText('Updated just now')).toBeVisible();
	await expect(page.getByText('No new workouts')).toBeVisible();
	await expect(dayCard(page, 'Wednesday').getByText('lighter', { exact: true })).toBeVisible();
	await expect(dayCard(page, 'Friday').getByText('Rest')).toBeVisible();

	// Sending again updates those three copies in place: no new routine, no duplicate.
	// The page sees for itself that Hevy holds this plan: no send button, only a small way to send anyway.
	await expect(page.getByText('Up to date in Hevy ✓')).toBeVisible();
	await expect(page.getByRole('button', { name: /Confirm and send|Update in Hevy|Send again/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'Send anyway' }).click();
	await expect(page.getByText('3 updated, no duplicates')).toBeVisible();
	writes = await control('writes');
	expect(writes.slice(4).map((w) => w.method)).toEqual(['PUT', 'PUT', 'PUT']);
	const all: { id: string; folder_id: number | null }[] = await control('routines');
	const copyIds = all.filter((r) => r.folder_id === 1).map((r) => r.id);
	expect(copyIds).toHaveLength(3);
	expect(writes.slice(4).map((w) => w.path.split('/').pop()).sort()).toEqual([...copyIds].sort());
	// The athlete's own routines are exactly as they were.
	expect(JSON.stringify(all.filter((r) => r.folder_id !== 1))).toBe(originals);

	// A routine that was read wrong can be corrected from the setup.
	await page.getByRole('button', { name: 'Edit my week' }).click();
	await page.getByRole('button', { name: 'Next: lifting days' }).click();
	await page.getByText('Your routines: gym or home').click();
	await page.getByLabel('Leg load for Legs').selectOption('none');
	await page.getByRole('button', { name: 'Next: your week' }).click();
	await page.getByRole('button', { name: 'Generate my week' }).click();
	await expect(page.locator('ol.plan').getByText('lighter', { exact: true })).toHaveCount(0);

	await page.getByText('Account', { exact: true }).click();
	// Deleting takes a deliberate act: the button opens an explanation, and stays off until DELETE is typed.
	await page.getByRole('button', { name: 'Disconnect & delete my data' }).click();
	await expect(page).toHaveURL(/\/app/);
	const confirm = page.getByRole('alertdialog');
	await expect(confirm.getByText('Your Hevy account, your workouts and your routines', { exact: false })).toBeVisible();
	await expect(confirm.getByText('This cannot be undone.')).toBeVisible();
	const forGood = confirm.getByRole('button', { name: 'Delete my data for good' });
	await expect(forGood).toBeDisabled();
	await confirm.getByLabel('Type DELETE to confirm').fill('delete me');
	await expect(forGood).toBeDisabled();
	// Cancel closes it and deletes nothing.
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.getByRole('alertdialog')).toHaveCount(0);
	await expect(page.getByText(/Connected as /)).toBeAttached();
	// A request without the typed word is refused by the server too.
	const bare = await page.request.post('/account/delete', { headers: { origin: APP }, form: {}, maxRedirects: 0 });
	expect(bare.status()).toBe(400);
	await page.reload();
	await expect(page.getByText(/Connected as /)).toBeAttached();
	await page.locator('details.account-panel > summary').click();
	await page.getByRole('button', { name: 'Disconnect & delete my data' }).click();
	await page.getByLabel('Type DELETE to confirm').fill('DELETE');
	await page.getByRole('button', { name: 'Delete my data for good' }).click();
	await expect(page).toHaveURL(/\/\?deleted=1$/);
	await page.goto('/app');
	await expect(page).toHaveURL(/\/$/);
	expect((await control('writes')).length).toBe(7);
});

test('a free Hevy account: what fits is copied, the rest is left to the originals, and nothing fails', async ({ page }) => {
	await control('free?name=gina');
	await connectAs(page, 'gina');
	await addEvent(page, 'Volleyball', 'Thursday', '21:30');
	await page.getByRole('button', { name: 'Next: lifting days' }).click();
	await page.getByRole('button', { name: 'Next: your week' }).click();
	await page.getByRole('button', { name: 'Generate my week' }).click();
	await expect(page.getByText('there may be room for the changed sessions only')).toBeVisible();

	// Three routines of her own and room for one more: the lighter leg day gets it.
	await page.getByRole('button', { name: 'Confirm and send to Hevy' }).click();
	await expect(page.getByText('Not sent to Hevy.')).toHaveCount(0);
	const summary = page.getByRole('status').filter({ hasText: 'sent to Hevy' });
	await expect(summary.getByText('1 of 3 sessions sent to Hevy')).toBeVisible();
	await expect(summary.getByRole('listitem')).toHaveText(['Wed · MD-1 · Legs (lighter)', 'Tuesday: Push', 'Thursday: Pull']);
	await expect(summary.getByText('Not copied: do these from your own routines.')).toBeVisible();
	const all: { title: string; folder_id: number | null }[] = await control('routines?name=gina');
	expect(all.filter((r) => r.folder_id === 1).map((r) => r.title)).toEqual(['Wed · MD-1 · Legs (lighter)']);

	// From now on the plan says so before sending, and a second send only updates that one copy.
	await page.goto('/app');
	await expect(page.getByText('Tuesday: use your own routine "Push" (unchanged)')).toBeVisible();
	await expect(page.getByText('Thursday: use your own routine "Pull" (unchanged)')).toBeVisible();
	await expect(page.getByText('Up to date in Hevy ✓')).toBeVisible();
	await page.getByRole('button', { name: 'Send anyway' }).click();
	await expect(page.getByText('1 updated, no duplicates')).toBeVisible();
	const writes: { method: string; path: string }[] = await control('writes');
	expect(writes.filter((w) => w.method === 'PUT')).toHaveLength(1);
	expect((await control('routines?name=gina')).length).toBe(4);
});

test('a failed send is said plainly, at the top', async ({ page }) => {
	await connectAs(page, 'frank');
	await addEvent(page, 'Volleyball', 'Thursday', '21:30');
	await generate(page);
	await control('failwrites');
	await page.getByRole('button', { name: 'Confirm and send to Hevy' }).click();
	await expect(page.getByRole('alert').getByText('Not sent to Hevy.')).toBeVisible();
	await expect(page.getByText('Sent to Hevy', { exact: true })).toHaveCount(0);
});

test('one user never sees or changes another user\'s data', async ({ browser }) => {
	const a = await browser.newContext();
	const b = await browser.newContext();
	const alice = await a.newPage();
	const bob = await b.newPage();

	await connectAs(alice, 'carol');
	await addEvent(alice, 'Padel', 'Friday', '19:00');
	await generate(alice);

	await connectAs(bob, 'bob');
	// Bob starts empty: Carol's week is not his.
	await expect(bob.locator('fieldset.row-card')).toHaveCount(0);
	await addEvent(bob, 'Basketball', 'Monday', '18:00');
	await generate(bob);
	await expect(bob.getByText('Bob secret legs').first()).toBeVisible();
	await expect(alice.getByText('Bob secret legs')).toHaveCount(0);

	await alice.reload();
	await expect(alice.getByText('Padel match', { exact: true })).toBeVisible();
	await expect(alice.getByText('Basketball match', { exact: true })).toHaveCount(0);
	await expect(alice.getByText('Bob secret legs')).toHaveCount(0);

	await bob.getByText('Account', { exact: true }).click();
	await bob.getByRole('button', { name: 'Disconnect & delete my data' }).click();
	await bob.getByLabel('Type DELETE to confirm').fill('DELETE');
	await bob.getByRole('button', { name: 'Delete my data for good' }).click();
	await alice.reload();
	await expect(alice.getByText('Connected as carol.')).toBeAttached();
	await a.close();
	await b.close();
});

test('a connection revoked in Hevy signs the user out and deletes their data', async ({ page }) => {
	await connectAs(page, 'dave');
	await generate(page);
	await control('revoke');
	// Regenerating has to talk to Hevy again, finds the connection gone and signs the user out.
	await page.getByRole('button', { name: 'Refresh from Hevy' }).click();
	await expect(page).toHaveURL(/\/\?connect=expired$/);
	await page.goto('/app');
	await expect(page).toHaveURL(/\/$/);
});

test('a team link shares the fixtures and nothing else, and can be switched off', async ({ page, browser }) => {
	await connectAs(page, 'teamcaptain');
	await addEvent(page, 'Football (11-a-side)', 'Saturday', '15:00');
	await generate(page);
	await page.getByText("Share your team's fixtures").click();
	await page.getByLabel('Team name (optional)').fill('Sunday League FC');
	await page.getByRole('button', { name: 'Create a team link' }).click();
	const link = await page.getByLabel('Team link').inputValue();
	expect(link).toMatch(/\/team\/[A-Za-z0-9_-]{43}$/);

	// A teammate who is not connected: sees the fixtures, connects their own Hevy, confirms, and has them.
	const mateContext = await browser.newContext();
	const mate = await mateContext.newPage();
	const shown = await mate.goto(link);
	expect(shown?.headers()['cache-control']).toBe('no-store');
	expect(shown?.headers()['x-robots-tag']).toContain('noindex');
	await expect(mate.getByRole('heading', { name: 'Sunday League FC: fixtures' })).toBeVisible();
	await expect(mate.getByText('Saturdays 15:00 · Football match')).toBeVisible();
	expect(await mate.content()).not.toContain('teamcaptain');
	const raw = await mateContext.request.get(`${link}/__data.json`);
	expect(await raw.text()).not.toContain('teamcaptain');
	// Opening the link sets no cookie, and a link on another site cannot make the app remember a team link.
	expect(await mateContext.cookies()).toEqual([]);
	await mateContext.request.get(`${new URL(link).origin}/auth/login?team=${link.split('/').pop()}`, { maxRedirects: 0, headers: { 'sec-fetch-site': 'cross-site' } });
	expect((await mateContext.cookies()).map((c) => c.name)).toEqual(['mw_oauth']);
	// A request from another site cannot add anything either.
	const foreign = await mateContext.request.post(`${link}?/add`, { headers: { origin: 'https://evil.example', accept: 'text/html' }, form: {}, maxRedirects: 0 });
	expect(foreign.status()).toBe(403);
	// Without an account nothing can be added.
	const refused = await mateContext.request.post(`${link}?/add`, { headers: { origin: new URL(link).origin, accept: 'text/html' }, form: {}, maxRedirects: 0 });
	expect(refused.status()).toBe(303);
	expect(refused.headers()['location']).toBe('/');
	await control('user?name=teammate');
	await mate.goto(link);
	await mate.getByRole('link', { name: 'Connect Hevy and add these' }).click();
	await expect(mate).toHaveURL(link);
	await mate.getByRole('button', { name: 'Add these to my week' }).click();
	await expect(mate).toHaveURL(/\/app\?team=added$/);
	await expect(mate.getByRole('heading', { name: 'Set up your week' })).toBeVisible();
	const row = mate.locator('fieldset.row-card').first();
	await row.getByRole('button', { name: 'Change' }).click();
	await expect(row.getByLabel('Sport')).toHaveValue('football');
	await expect(row.getByLabel('Day')).toHaveValue('5');
	await expect(mate.locator('fieldset.row-card')).toHaveCount(1);
	// Opening the link again does not add it twice.
	await mate.goto(link);
	await mate.getByRole('button', { name: 'Add these to my week' }).click();
	await expect(mate.locator('fieldset.row-card')).toHaveCount(1);
	// The teammate's account is their own: the captain's page does not change.
	await page.goto('/app');
	await expect(page.getByText('Connected as teamcaptain.')).toBeAttached();
	await expect(page.locator('fieldset.row-card')).toHaveCount(0);

	// Switched off: the address is dead for everyone, and says nothing about why.
	await page.getByText("Share your team's fixtures").click();
	await page.getByRole('button', { name: 'Switch this link off' }).click();
	await expect(page.getByText('The link is switched off.')).toBeVisible();
	const gone = await mate.goto(link);
	expect(gone?.status()).toBe(404);
	const goneText = await mate.locator('main').innerText();
	const never = await mate.goto(link.slice(0, -1) + (link.endsWith('A') ? 'B' : 'A'));
	expect(never?.status()).toBe(404);
	expect(await mate.locator('main').innerText()).toBe(goneText);
	// A made-up "added" notice is not shown for any other value.
	await page.goto('/app?team=x');
	await expect(page.getByText("Your team's fixtures are in your week.")).toHaveCount(0);
	expect((await mate.goto(link.replace(/\/team\/.*/, '/team/short')))?.status()).toBe(404);
	await mateContext.close();
});

test('the return from Hevy arrives in another browser: the connection completes, and both can continue', async ({ page, browser }) => {
	await control('user?name=phoneuser');
	const post = { headers: { origin: APP } };
	// Safari: the tab where "Connect Hevy" was pressed. It gets the cookie; Hevy opens somewhere else.
	await page.goto('/');
	const start = await page.request.get('/auth/login', { maxRedirects: 0 });
	const authorize = start.headers()['location'];
	expect(start.status()).toBe(302);
	expect(await (await page.request.post('/connect/status', post)).json()).toEqual({ state: 'pending' });

	// Chrome: the default browser, where the Hevy app hands back. No cookie from the start.
	const otherContext = await browser.newContext();
	const other = await otherContext.newPage();
	await other.goto(authorize);
	await expect(other).toHaveURL(/\/auth\/done$/);
	await expect(other.getByRole('heading', { name: 'Connected' })).toBeVisible();
	await expect(other.getByText('phoneuser')).toBeVisible();
	// Arriving signs nobody in.
	expect((await otherContext.cookies()).map((c) => c.name)).toEqual(['mw_claim']);
	expect((await otherContext.request.get('/app', { maxRedirects: 0 })).status()).toBe(303);

	// The same return address a second time (a replay, or a link passed on) does nothing.
	const callback = (await otherContext.request.get(authorize, { maxRedirects: 0 })).headers()['location'];
	const stranger = await browser.newContext();
	const replay = await stranger.request.get(callback, { maxRedirects: 0 });
	expect(replay.headers()['location']).toBe('/?connect=failed');
	expect(await stranger.cookies()).toEqual([]);
	// A browser that did not start has nothing to pick up.
	expect(await (await stranger.request.post('/connect/status', post)).json()).toEqual({ state: 'none' });
	await stranger.close();

	// Nothing has been pressed in the browser the return arrived in: the first tab is NOT signed in.
	// (Somebody who started a connection and had another person approve it gets nothing.)
	expect(await (await page.request.post('/connect/status', post)).json()).toEqual({ state: 'pending' });
	expect((await page.request.get('/app', { maxRedirects: 0 })).status()).toBe(303);
	// Neither page can be driven from another site.
	expect((await otherContext.request.post('/auth/done?/there', { headers: { origin: 'https://evil.example' }, form: {} })).status()).toBe(403);
	expect((await page.request.post('/connect/status', { headers: { origin: 'https://evil.example' } })).status()).toBe(403);
	// A button pressed for another page than the one shown does nothing.
	const wrong = await otherContext.request.post('/auth/done?/there', { headers: { ...post.headers, accept: 'text/html' }, form: { tag: 'not-the-shown-one' }, maxRedirects: 0 });
	expect(wrong.headers()['location']).toBe('/?connect=failed');
	expect(await (await page.request.post('/connect/status', post)).json()).toEqual({ state: 'pending' });
	await otherContext.close();
});

test('after a return in another browser, pressing a button there lets both browsers continue, each once', async ({ page, browser }) => {
	await control('user?name=phoneuser2');
	const post = { headers: { origin: APP } };
	await page.goto('/');
	const authorize = (await page.request.get('/auth/login', { maxRedirects: 0 })).headers()['location'];
	const otherContext = await browser.newContext();
	const other = await otherContext.newPage();
	await other.goto(authorize);
	await expect(other.getByText('phoneuser2')).toBeVisible();

	// "Continue where I started": this browser stays signed out, the first tab signs in by itself.
	await other.getByRole('button', { name: 'Continue where I started' }).click();
	await expect(other.getByText('Go back to the browser where you pressed "Connect Hevy".')).toBeVisible();
	expect((await otherContext.request.get('/app', { maxRedirects: 0 })).status()).toBe(303);
	await page.evaluate(() => sessionStorage.setItem('mw_connecting', String(Date.now())));
	await page.reload();
	await expect(page).toHaveURL(/\/app$/, { timeout: 10_000 });
	await expect(page.getByText('Connected as phoneuser2.')).toBeAttached();
	expect(await (await page.request.post('/connect/status', post)).json()).toEqual({ state: 'none' });

	// And the browser the return arrived in can still continue, once.
	await other.getByRole('button', { name: 'Continue here' }).click();
	await expect(other).toHaveURL(/\/app$/);
	await expect(other.getByText('Connected as phoneuser2.')).toBeAttached();
	await other.goto('/auth/done');
	await expect(other).toHaveURL(/\/$/);
	await otherContext.close();
});

test('a return with a state this server never issued is refused', async ({ request }) => {
	const response = await request.get('/auth/callback?code=anything&state=made-up', { maxRedirects: 0 });
	expect(response.headers()['location']).toBe('/?connect=failed');
	expect(response.headers()['set-cookie'] ?? '').not.toContain('mw_session');
});

test('a Spanish browser gets Spanish, the header link switches, and the copies in Hevy are named in Spanish', async ({ browser }) => {
	const context = await browser.newContext({ locale: 'es-ES', timezoneId: 'Europe/Madrid', baseURL: APP });
	const page = await context.newPage();
	const errors: string[] = [];
	page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

	// The browser's language decides, with no link pressed.
	await page.goto('/');
	await expect(page.locator('html')).toHaveAttribute('lang', 'es');
	await expect(page.getByText('Para deportistas que hacen pesas', { exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Probar la demo' })).toBeVisible();

	// The demo week reads in Spanish, with the words a player in Spain uses.
	await page.goto('/demo');
	await expect(page.getByRole('heading', { name: 'Semana de demo' })).toBeVisible();
	const miercoles = dayCard(page, 'Miércoles');
	await expect(miercoles.getByText('movida', { exact: true })).toBeVisible();
	await expect(miercoles.getByText('Movida del viernes: el viernes te tocaba 2 días antes de tu partido de fútbol.')).toBeVisible();
	const carpeta = page.getByRole('region', { name: 'Lo que llega a Hevy' });
	await expect(carpeta.getByText('Mié · MD-4 · Pierna (movida)')).toBeVisible();
	await expect(carpeta.getByText('Vie · MD-2 · Tracción (movida)')).toBeVisible();

	// The header link changes the language and keeps what the page was showing.
	await page.goto('/demo?athlete=padel');
	await page.getByRole('link', { name: 'English' }).click();
	await expect(page).toHaveURL(/\/demo\?athlete=padel$/);
	// The link opened the padel week, not the first athlete's.
	await expect(page.getByRole('button', { name: 'Padel', exact: true })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await expect(page.getByRole('heading', { name: 'Demo week' })).toBeVisible();
	// The choice is kept on the next page, against the browser's own language.
	await page.goto('/how-it-works');
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await page.getByRole('link', { name: 'Español' }).click();
	await expect(page.locator('html')).toHaveAttribute('lang', 'es');
	await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(/How it works/);

	// The evidence page stays in English, and says so.
	await page.goto('/evidence');
	await expect(page.getByText('Esta página se deja en inglés')).toBeVisible();

	// The whole flow in Spanish: connect, set up, plan, send.
	await control('user?name=lucia');
	await page.goto('/');
	await page.getByRole('link', { name: 'Conectar Hevy' }).first().click();
	await expect(page.getByRole('heading', { name: 'Configura tu semana' })).toBeVisible();
	const picker = page.getByRole('group', { name: 'Elige un deporte' });
	await picker.getByRole('button', { name: 'Fútbol sala / fútbol 7', exact: true }).click();
	let row = page.locator('fieldset.row-card').last();
	await row.getByLabel('Día').selectOption({ label: 'Martes' });
	await row.getByLabel('Empieza').fill('21:30');
	await page.getByRole('button', { name: '+ Partido u otro deporte' }).click();
	await picker.getByRole('button', { name: 'Voleibol', exact: true }).click();
	row = page.locator('fieldset.row-card').last();
	await row.getByLabel('Día').selectOption({ label: 'Jueves' });
	await row.getByLabel('Empieza').fill('21:30');
	await page.getByRole('button', { name: 'Siguiente: días de pesas' }).click();
	await page.getByRole('button', { name: 'Siguiente: tu semana' }).click();
	await page.getByRole('button', { name: 'Generar mi semana' }).click();
	await expect(page.getByRole('heading', { name: /^(Tu semana|La semana que viene)$/ })).toBeVisible();
	await expect(miercoles.getByText('más ligera', { exact: true })).toBeVisible();
	await expect(miercoles.getByText('Más ligera: es la víspera de tu partido de voleibol.')).toBeVisible();
	await miercoles.getByText('¿Por qué?').click();
	await expect(miercoles.getByText('Leg Press (Machine): fuera (3 series)')).toBeVisible();

	await page.getByRole('button', { name: 'Confirmar y enviar a Hevy' }).click();
	await expect(page.getByText('Enviado a Hevy')).toBeVisible();
	// The athlete's own routine names are kept; the day, the label and the mark are Spanish.
	const writes: { method: string; body: { routine: { title: string; notes?: string } } }[] = await control('writes');
	expect(writes.slice(1).map((w) => w.body.routine.title)).toEqual(['Mié · MD+1 / MD-1 · Legs (más ligera)', 'Mar · MD · Push', 'Jue · MD · Pull']);

	// Sending again finds the Spanish-named copies and updates them: no duplicates.
	await page.goto('/app');
	await page.getByRole('button', { name: 'Actualizar desde Hevy' }).click();
	await expect(page.getByText('Actualizado ahora mismo')).toBeVisible();
	await expect(page.getByText('Ningún entrenamiento nuevo')).toBeVisible();
	await expect(dayCard(page, 'Viernes').getByText('Descanso')).toBeVisible();
	await expect(page.getByText('Al día en Hevy ✓')).toBeVisible();
	await page.getByRole('button', { name: 'Enviar de todos modos' }).click();
	await expect(page.getByText('3 actualizadas, sin duplicados')).toBeVisible();
	expect(((await control('routines')) as { folder_id: number | null }[]).filter((r) => r.folder_id === 1)).toHaveLength(3);

	// Switching to English afterwards renames the same copies instead of adding new ones.
	await page.getByRole('link', { name: 'English' }).click();
	await page.getByRole('button', { name: 'Refresh from Hevy' }).click();
	// The names are in another language now, so what Hevy holds is out of date.
	await expect(page.getByText('Your plan changed')).toBeVisible();
	await page.getByRole('button', { name: 'Update in Hevy' }).click();
	await expect(page.getByText(/Sent to Hevy/)).toBeVisible();
	const after: { title: string; folder_id: number | null }[] = await control('routines');
	expect(after.filter((r) => r.folder_id === 1).map((r) => r.title).sort()).toEqual(['Thu · MD · Pull', 'Tue · MD · Push', 'Wed · MD+1 / MD-1 · Legs (lighter)']);
	expect(errors).toEqual([]);
	await context.close();
});

test('a footballer accepts the usual week and reaches the plan in five taps or fewer', async ({ page }) => {
	await control('user?name=marta');
	await page.goto('/');
	await page.getByRole('link', { name: /connect hevy/i }).first().click();
	await expect(page.getByRole('heading', { name: 'Set up your week' })).toBeVisible();

	let taps = 0;
	const tap = async (name: string) => {
		taps++;
		await page.getByRole('button', { name, exact: true }).click();
	};
	await tap('Football (11-a-side)');
	// The whole usual week is there, one line each, ready to accept.
	const rows = page.locator('fieldset.row-card');
	await expect(rows).toHaveCount(3);
	await expect(rows.nth(0)).toContainText('Football practice');
	await expect(rows.nth(0)).toContainText('Tuesdays · 20:00');
	await expect(rows.nth(2)).toContainText('Football match');
	await expect(rows.nth(2)).toContainText('Sundays · 11:00');
	await expect(page.getByLabel('Sport')).toHaveCount(0);
	await tap('Next: lifting days');
	await tap('Next: your week');
	await tap('Generate my week');
	await expect(page.getByRole('heading', { name: /^(Your|Next) week$/ })).toBeVisible();
	expect(taps).toBeLessThanOrEqual(5);
	await expect(dayCard(page, 'Tuesday').getByText('Football practice')).toBeVisible();
	await expect(dayCard(page, 'Thursday').getByText('Football practice')).toBeVisible();
	await expect(dayCard(page, 'Sunday').getByText('Football match')).toBeVisible();

	// One more practice is one tap, on a day that has nothing yet, and opens to be changed.
	await page.getByRole('button', { name: 'Edit my week' }).click();
	await page.getByRole('button', { name: '+ Practice' }).click();
	await expect(rows).toHaveCount(4);
	await expect(rows.nth(3).getByLabel('Type')).toHaveValue('practice');
	await expect(rows.nth(3).getByLabel('Sport')).toHaveValue('football');
	await expect(rows.nth(3).getByLabel('Day')).toHaveValue('0');
});

test('the send box follows the plan: first send, up to date, changed, updated', async ({ page }) => {
	await connectAs(page, 'dana');
	await addEvent(page, 'Volleyball', 'Thursday', '21:30');
	await generate(page);
	await expect(page.getByText('Send your week to Hevy')).toBeVisible();
	await page.getByRole('button', { name: 'Confirm and send to Hevy' }).click();
	await expect(page.getByText('Sent to Hevy')).toBeVisible();
	await page.goto('/app');
	await expect(page.getByText('Up to date in Hevy ✓')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Update in Hevy' })).toHaveCount(0);

	// The match goes: the leg day is no longer lighter, so what Hevy holds is out of date.
	await page.getByRole('button', { name: 'Edit my week' }).click();
	await page.locator('fieldset.row-card').first().getByRole('button', { name: 'Remove' }).click();
	await page.getByRole('button', { name: 'Next: lifting days' }).click();
	await page.getByRole('button', { name: 'Next: your week' }).click();
	await page.getByRole('button', { name: 'Generate my week' }).click();
	await expect(page.getByText('Your plan changed')).toBeVisible();
	await expect(page.getByText('Up to date in Hevy ✓')).toHaveCount(0);
	await page.locator('#send').getByRole('button', { name: 'Update in Hevy' }).click();
	await expect(page.getByText('3 updated, no duplicates')).toBeVisible();
	await page.goto('/app');
	await expect(page.getByText('Up to date in Hevy ✓')).toBeVisible();

	// The copies deleted in Hevy: after a refresh it is a first send again.
	const writes: { method: string }[] = await control('writes');
	expect(writes.filter((w) => w.method === 'POST')).toHaveLength(4);
});

test('workouts done this week are marked by routine, whatever the day, and a refresh says what it found', async ({ page }) => {
	await connectAs(page, 'emre');
	await addEvent(page, 'Volleyball', 'Thursday', '21:30');
	await generate(page);
	await page.getByRole('button', { name: 'Confirm and send to Hevy' }).click();
	await expect(page.getByText('Sent to Hevy')).toBeVisible();
	await page.goto('/app?week=this');
	await expect(page.getByText(/of 3 done/)).toHaveCount(0);
	const refresh = async () => {
		await page.getByRole('button', { name: 'Refresh from Hevy' }).click();
		await expect(page.getByText('Updated just now')).toBeVisible();
	};
	await refresh();
	await expect(page.getByText('No new workouts')).toBeVisible();

	// Done from the copy in the Matchweek folder. Push is planned for Tuesday; the workout is logged now.
	const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Europe/Istanbul' });
	const doneOn = (planned: string) => (today === planned ? 'Done ✓' : `Done ✓ on ${today}`);
	const routines: { id: string; title: string; folder_id: number | null }[] = await control('routines?name=emre');
	const copy = routines.find((r) => r.folder_id === 1 && r.title.includes('Push'))!;
	await control(`workout?name=emre&id=x1&routine=${encodeURIComponent(copy.id)}`);
	await refresh();
	await expect(page.getByText('1 new workout', { exact: false })).toBeVisible();
	await expect(page.getByText('1 of 3 done')).toBeVisible();
	await expect(dayCard(page, 'Tuesday').getByText(doneOn('Tuesday'), { exact: true })).toBeVisible();
	await expect(dayCard(page, 'Thursday').getByText(/Done/)).toHaveCount(0);

	// Done from her own routine, not the copy: the same session all the same.
	await control('workout?name=emre&id=x2&routine=emre-pull');
	await refresh();
	await expect(page.getByText('1 new workout', { exact: false })).toBeVisible();
	await expect(page.getByText('2 of 3 done')).toBeVisible();
	await expect(dayCard(page, 'Thursday').getByText(doneOn('Thursday'), { exact: true })).toBeVisible();

	// Deleted in Hevy afterwards: gone from the plan after a refresh, and the page says so.
	await control('unworkout?name=emre&id=x1');
	await refresh();
	await expect(page.getByText('No new workouts')).toBeVisible();
	await expect(page.getByText('1 workout is no longer in Hevy and was taken out')).toBeVisible();
	await expect(page.getByText('1 of 3 done')).toBeVisible();
	await expect(dayCard(page, 'Tuesday').getByText(/Done/)).toHaveCount(0);
});

test('a shared link gets a picture and one address; pages are not for shared caches; personal pages say nothing', async ({ page, request }) => {
	const home = await request.get('/');
	expect(home.headers()['cache-control']).toBe('private, no-cache');
	expect(home.headers()['cdn-cache-control']).toBe('no-store');
	const personal = await request.get('/app', { maxRedirects: 0 });
	expect(personal.headers()['cache-control']).toBe('no-store');
	expect(personal.headers()['cdn-cache-control']).toBe('no-store');
	// The same page spelled another way is still the same page.
	const spelled = await request.get('/%61pp', { maxRedirects: 0 });
	expect(spelled.status()).toBe(personal.status());
	expect(spelled.headers()['cache-control']).toBe('no-store');
	const language = await request.get('/?lang=es', { maxRedirects: 0 });
	expect(language.headers()['cdn-cache-control']).toBe('no-store');

	await page.goto('/demo');
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${APP}/demo`);
	await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${APP}/og.png`);
	await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Matchweek: for athletes who lift');
	const picture = await request.get('/og.png');
	expect(picture.status()).toBe(200);
	expect(picture.headers()['content-type']).toBe('image/png');

	await connectAs(page, 'olga');
	await expect(page.locator('meta[property="og:image"]')).toHaveCount(0);
	await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
});

test('the sport tiles on the first page open that sport\'s sample week', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('link', { name: /Basketball/ }).click();
	await expect(page).toHaveURL(/\/demo\?athlete=basketball$/);
	await expect(page.getByRole('button', { name: 'Basketball', exact: true })).toHaveAttribute('aria-pressed', 'true');
	await expect(dayCard(page, 'Saturday').getByText('Basketball match')).toBeVisible();
});

test('the site can be put on the home screen, and a phone is told so once, after the first send', async ({ page, browser, request }) => {
	const manifest = await request.get('/manifest.webmanifest');
	expect(manifest.headers()['content-type']).toContain('application/manifest+json');
	const { start_url, display, icons } = (await manifest.json()) as { start_url: string; display: string; icons: { src: string }[] };
	expect([start_url, display]).toEqual(['/app', 'standalone']);
	for (const src of [...icons.map((i) => i.src), '/apple-touch-icon.png']) {
		expect((await request.get(src)).headers()['content-type']).toBe('image/png');
	}
	await page.goto('/');
	await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');

	const phone = await browser.newContext({ baseURL: APP, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-GB' });
	const p = await phone.newPage();
	await connectAs(p, 'pwa');
	await addEvent(p, 'Volleyball', 'Thursday', '21:30');
	await generate(p);
	const hint = p.getByText(/Add to Home Screen/);
	await expect(hint).toHaveCount(0);
	await p.getByRole('button', { name: 'Confirm and send to Hevy' }).click();
	await expect(p.getByText('Sent to Hevy')).toBeVisible();
	await expect(hint).toBeVisible();
	await p.screenshot({ path: '.tmp/pwa-hint.png' });
	// On a computer the same line stays out of the way.
	await p.setViewportSize({ width: 1280, height: 900 });
	await expect(hint).toBeHidden();
	await p.goto('/app');
	await expect(hint).toHaveCount(0);
	await phone.close();
});
