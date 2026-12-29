// Capture the warm-up drop: stills of both states and a screen recording at 390 wide, both directions.
// Usage: ATLAS_BASE_URL=... node probe-warmup-capture.mjs --label after --dir /downloads/wu-after
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const BASE = process.env.ATLAS_BASE_URL || 'http://127.0.0.1:8811';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const LABEL = arg('label', 'clip');
const DIR = arg('dir', '/tmp/wu-capture');
fs.mkdirSync(DIR, { recursive: true });
fs.mkdirSync(DIR + '/video', { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  recordVideo: { dir: DIR + '/video', size: { width: 390, height: 844 } },
});
const page = await ctx.newPage();
await page.addInitScript(() => {
  try {
    if (!sessionStorage.getItem('__p5')) {
      sessionStorage.setItem('__p5', '1');
      localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify({ onboardingSeen: true, activeCycle: 'upperLower' }));
    }
  } catch (e) {}
});
await page.goto(`${BASE}/index.html`, { waitUntil: 'load' });
await page.waitForTimeout(2400);
await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
await page.waitForTimeout(600);

const box = page.locator('#warmup-box');
await box.scrollIntoViewIfNeeded().catch(() => {});
await page.waitForTimeout(300);
await page.screenshot({ path: `${DIR}/${LABEL}-expanded.png` });
await page.click('[data-action="toggle-warmup-box"]');
await page.waitForTimeout(900);
await page.screenshot({ path: `${DIR}/${LABEL}-collapsed.png` });
await page.waitForTimeout(600);

// the recording: open, settle, close, settle, twice, so the clip has both directions clean
for (let i = 0; i < 2; i++) {
  await page.click('[data-action="toggle-warmup-box"]');
  await page.waitForTimeout(1100);
  await page.click('[data-action="toggle-warmup-box"]');
  await page.waitForTimeout(1100);
}
await page.waitForTimeout(300);
const video = page.video();
await ctx.close();
await browser.close();
if (video) {
  const p = await video.path();
  const dest = `${DIR}/${LABEL}.webm`;
  fs.copyFileSync(p, dest);
  console.log(JSON.stringify({ video: dest, expanded: `${DIR}/${LABEL}-expanded.png`, collapsed: `${DIR}/${LABEL}-collapsed.png` }));
} else {
  console.log(JSON.stringify({ video: null }));
}
