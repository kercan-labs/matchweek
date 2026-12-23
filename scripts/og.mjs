// Draws the picture a shared link shows (static/og.png, 1200×630) with the browser the tests already use.
// Run: PLAYWRIGHT_BROWSERS_PATH=.tools/pw node scripts/og.mjs
import { chromium } from '@playwright/test';

const html = `<!doctype html><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#f6f6f4;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Helvetica,Arial,sans-serif;color:#10140f;padding:72px 80px;display:flex;flex-direction:column;justify-content:space-between}
.brand{display:flex;align-items:center;gap:20px;font-size:40px;font-weight:800;letter-spacing:-0.02em}
.brand span{color:#0a6e42}
.eyebrow{font-size:26px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#0a6e42;margin-bottom:18px}
h1{font-size:92px;line-height:1.02;font-weight:800;letter-spacing:-0.035em}
h1 em{font-style:normal;color:#0a6e42}
.week{display:flex;gap:14px}
.day{flex:1;border:2px solid #dcdcd6;border-radius:18px;background:#fff;padding:14px 0;text-align:center;font-size:22px;font-weight:800;letter-spacing:0.08em;color:#5b6159}
.day.lift{border-color:#0a6e42;color:#0a6e42}
.day.match{border-color:#c2410c;background:#fdeee4;color:#c2410c}
.foot{font-size:26px;color:#5b6159}
</style>
<div class="brand"><svg width="72" height="72" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0a6e42"/><path d="M14 44V22l10 12 8-10 8 10 10-12v22" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg><div>Match<span>week</span></div></div>
<div><div class="eyebrow">For athletes who lift</div><h1>Lift around your matches, <em>not into them.</em></h1></div>
<div><div class="week"><div class="day lift">MON</div><div class="day">TUE</div><div class="day lift">WED</div><div class="day">THU</div><div class="day lift">FRI</div><div class="day">SAT</div><div class="day match">MATCH</div></div>
<p class="foot" style="margin-top:22px">An independent companion for Hevy · mymatchweek.com</p></div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.screenshot({ path: 'static/og.png' });
await browser.close();
