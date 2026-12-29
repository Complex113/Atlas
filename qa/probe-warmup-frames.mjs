// Capture the warm-up drop at fixed animation times, so two builds can be compared frame by frame
// instead of by eye. Pauses the running transitions, steps currentTime, screenshots each step.
// Usage: ATLAS_BASE_URL=... node probe-warmup-frames.mjs --out /downloads/frames-a [--points 12] [--dir collapse]
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const BASE = process.env.ATLAS_BASE_URL || 'http://127.0.0.1:8811';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const OUT = arg('out', '/tmp/frames');
const POINTS = parseInt(arg('points', '12'), 10);
const DIR = arg('dir', 'collapse');
const INJECT = arg('inject', '');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.addInitScript(() => {
  try {
    if (!sessionStorage.getItem('__p8')) {
      sessionStorage.setItem('__p8', '1');
      localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify({ onboardingSeen: true, activeCycle: 'upperLower' }));
    }
  } catch (e) {}
});
await page.goto(`${BASE}/index.html`, { waitUntil: 'load' });
await page.waitForTimeout(2400);
await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
if (INJECT) await page.addStyleTag({ content: INJECT });
await page.waitForTimeout(500);

// make sure the card starts expanded
const collapsed = await page.evaluate(() => document.getElementById('warmup-box').classList.contains('is-collapsed'));
if (collapsed) {
  await page.evaluate(() => document.querySelector('[data-action="toggle-warmup-box"]').click());
  await page.waitForTimeout(900);
}
if (DIR === 'collapse') {
  await page.waitForTimeout(200);
} else {
  await page.evaluate(() => document.querySelector('[data-action="toggle-warmup-box"]').click());
  await page.waitForTimeout(900);
}

// start the drop and freeze every animation on the page at once
const times = await page.evaluate(async () => {
  const btn = document.querySelector('[data-action="toggle-warmup-box"]');
  btn.click();
  // transitions are only created on the next style flush, so wait a frame before pausing them
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const box = document.getElementById('warmup-box');
  const anims = document.getAnimations().filter((a) => {
    const t = a.effect && a.effect.target;
    return t && (t === box || box.contains(t));
  });
  for (const a of anims) a.pause();
  return anims.map((a) => {
    const d = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().endTime : 0;
    return { duration: d, prop: a.transitionProperty || a.animationName || a.constructor.name };
  });
});
const longest = Math.max(...times.map((t) => t.duration || 0), 1);

const files = [];
for (let i = 0; i < POINTS; i++) {
  const t = (longest * i) / (POINTS - 1);
  await page.evaluate((ms) => {
    const box = document.getElementById('warmup-box');
    for (const a of document.getAnimations().filter((x) => x.effect && x.effect.target && (x.effect.target === box || box.contains(x.effect.target)))) {
      try { a.currentTime = ms; } catch (e) {}
    }
  }, t);
  await page.waitForTimeout(60);
  const p = `${OUT}/${DIR}-${String(i).padStart(2, '0')}-t${Math.round(t)}.png`;
  await page.screenshot({ path: p });
  files.push({ t: Math.round(t), file: p });
}
console.log(JSON.stringify({ base: BASE, dir: DIR, animations: times, longest, frames: files }, null, 2));
await ctx.close();
await browser.close();
