// Draws the home-screen icons (static/icon-*.png, apple-touch-icon.png) with the browser the tests already use.
// Run: PLAYWRIGHT_BROWSERS_PATH=.tools/pw node scripts/icons.mjs
import { chromium } from '@playwright/test';

const mark = '<path d="M14 44V22l10 12 8-10 8 10 10-12v22" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="14" r="5" fill="#ffa46f"/>';
// iOS and Android cut their own shape: those two fill the square, with the mark kept clear of the edge.
const ICONS = [
	{ file: 'icon-192.png', size: 192, radius: 16, scale: 1 },
	{ file: 'icon-512.png', size: 512, radius: 16, scale: 1 },
	{ file: 'icon-maskable-512.png', size: 512, radius: 0, scale: 0.8 },
	{ file: 'apple-touch-icon.png', size: 180, radius: 0, scale: 0.88 }
];

const browser = await chromium.launch();
for (const { file, size, radius, scale } of ICONS) {
	const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
	await page.setContent(`<style>*{margin:0}svg{display:block}</style><svg width="${size}" height="${size}" viewBox="0 0 64 64"><rect width="64" height="64" rx="${radius}" fill="#0a6e42"/><g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${mark}</g></svg>`);
	await page.screenshot({ path: `static/${file}`, omitBackground: radius > 0 });
	await page.close();
}
await browser.close();
