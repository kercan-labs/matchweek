import { expect, test, type Page } from '@playwright/test';

/** Writes pictures of the main screens to .tmp/screens/, phone and desktop, for a design review. */
const MOCK = 'http://127.0.0.1:4174';
const control = (path: string) => fetch(`${MOCK}/__control/${path}`).then((r) => r.json());
const OUT = '.tmp/screens';
const SIZES = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } } as const;

async function shot(page: Page, name: string, fullPage = true) {
	await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
}

for (const [device, viewport] of Object.entries(SIZES)) {
	for (const scheme of ['light', 'dark'] as const) {
		test(`screens: ${device} ${scheme}`, async ({ browser }) => {
			test.setTimeout(120_000);
			await control('reset');
			const context = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: device === 'phone' ? 2 : 1, timezoneId: 'Europe/Istanbul', locale: 'en-GB', baseURL: 'http://localhost:4173' });
			const page = await context.newPage();
			const tag = `${device}-${scheme}`;

			await page.goto('/');
			await shot(page, `${tag}-01-landing-top`, false);
			await shot(page, `${tag}-02-landing-full`);
			await page.goto('/demo');
			await shot(page, `${tag}-03-demo-top`, false);
			await page.locator('ol.plan details.why > summary').first().click();
			await shot(page, `${tag}-04-demo-full-why-open`);
			if (scheme === 'dark') return context.close();

			await page.goto('/how-it-works');
			await shot(page, `${tag}-05-how-it-works`);
			await page.goto('/evidence');
			await shot(page, `${tag}-06-evidence-top`, false);

			await control(`user?name=shots${device}`);
			await page.goto('/');
			await page.getByRole('link', { name: /connect hevy/i }).first().click();
			await expect(page.getByRole('group', { name: 'Pick a sport' })).toBeVisible();
			await shot(page, `${tag}-07-setup-pick-sport`);
			// The app's own first run: a footballer takes the usual week as offered.
			await page.getByRole('button', { name: 'Football (11-a-side)', exact: true }).click();
			await shot(page, `${tag}-08-setup-session`);
			await page.getByRole('button', { name: 'Next: lifting days' }).click();
			await shot(page, `${tag}-09-setup-lifting-days`);
			await page.getByRole('button', { name: 'Next: your week' }).click();
			await shot(page, `${tag}-10-setup-check`);
			await page.getByRole('button', { name: 'Generate my week' }).click();
			await expect(page.getByRole('heading', { name: /^(Your|Next) week$/ })).toBeVisible();
			await shot(page, `${tag}-11-week-top`, false);
			await shot(page, `${tag}-12-week-full`);
			await page.getByRole('button', { name: 'Confirm and send to Hevy' }).click();
			await expect(page.getByText('Sent to Hevy')).toBeVisible();
			await shot(page, `${tag}-13-week-sent-top`, false);
			// One session done from the copy, then a refresh: done marks and an up-to-date send box.
			const made: { id: string; title: string; folder_id: number | null }[] = await control(`routines?name=shots${device}`);
			await control(`workout?name=shots${device}&id=shot1&routine=${encodeURIComponent(made.find((r) => r.folder_id === 1 && r.title.includes('Push'))!.id)}`);
			await page.goto('/app?week=this');
			await page.getByRole('button', { name: 'Refresh from Hevy' }).click();
			await expect(page.getByText('Updated just now')).toBeVisible();
			await shot(page, `${tag}-15-week-done`);
			await page.locator('details.account-panel > summary').click();
			await page.getByRole('button', { name: 'Disconnect & delete my data' }).click();
			await page.getByRole('alertdialog').scrollIntoViewIfNeeded();
			await shot(page, `${tag}-14-delete-confirm`, false);
			await context.close();
		});
	}
}

// The same screens as a visitor in Spain sees them.
for (const [device, viewport] of Object.entries(SIZES)) {
	test(`screens: ${device} in Spanish`, async ({ browser }) => {
		test.setTimeout(120_000);
		await control('reset');
		const context = await browser.newContext({ viewport, colorScheme: 'light', deviceScaleFactor: device === 'phone' ? 2 : 1, timezoneId: 'Europe/Madrid', locale: 'es-ES', baseURL: 'http://localhost:4173' });
		const page = await context.newPage();
		const tag = `${device}-es`;

		await page.goto('/');
		await shot(page, `${tag}-01-landing-top`, false);
		await shot(page, `${tag}-02-landing-full`);
		await page.goto('/demo');
		await page.locator('ol.plan details.why > summary').first().click();
		await shot(page, `${tag}-03-demo-full-why-open`);
		await page.goto('/demo?athlete=padel');
		await shot(page, `${tag}-04-demo-padel`);
		await page.goto('/how-it-works');
		await shot(page, `${tag}-05-how-it-works`);

		await control(`user?name=fotos${device}`);
		await page.goto('/');
		await page.getByRole('link', { name: 'Conectar Hevy' }).first().click();
		await expect(page.getByRole('group', { name: 'Elige un deporte' })).toBeVisible();
		await shot(page, `${tag}-06-setup-pick-sport`);
		await page.getByRole('button', { name: 'Fútbol (11)', exact: true }).click();
		await shot(page, `${tag}-07-setup-session`);
		await page.getByRole('button', { name: 'Siguiente: días de pesas' }).click();
		await shot(page, `${tag}-08-setup-lifting-days`);
		await page.getByRole('button', { name: 'Siguiente: tu semana' }).click();
		await page.getByRole('button', { name: 'Generar mi semana' }).click();
		await expect(page.getByRole('heading', { name: /^(Tu semana|La semana que viene)$/ })).toBeVisible();
		await shot(page, `${tag}-09-week-full`);
		await page.getByRole('button', { name: 'Confirmar y enviar a Hevy' }).click();
		await expect(page.getByText('Enviado a Hevy')).toBeVisible();
		await shot(page, `${tag}-10-week-sent-top`, false);
		await context.close();
	});
}
