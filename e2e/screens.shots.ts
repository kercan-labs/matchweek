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
			await page.getByRole('button', { name: 'Volleyball', exact: true }).click();
			const row = page.locator('fieldset.row-card').last();
			await row.getByLabel('Day').selectOption({ label: 'Thursday' });
			await row.getByLabel('Starts').fill('21:30');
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
			await page.locator('details.account-panel > summary').click();
			await page.getByRole('button', { name: 'Disconnect & delete my data' }).click();
			await page.getByRole('alertdialog').scrollIntoViewIfNeeded();
			await shot(page, `${tag}-14-delete-confirm`, false);
			await context.close();
		});
	}
}
