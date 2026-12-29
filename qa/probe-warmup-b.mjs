// Variant B prototype: the card keeps one paint size for the whole drop. The reveal is a composited
// clip-path on the card, the deck is moved by transform, and layout never runs mid-animation.
// Measures rAF cadence, captures a clip and a still at 50% travel for the edge comparison.
// Usage: ATLAS_BASE_URL=... node probe-warmup-b.mjs [--runs 4] [--throttle 4] [--dir /downloads/wu-b]
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const BASE = process.env.ATLAS_BASE_URL || 'http://127.0.0.1:8811';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const RUNS = parseInt(arg('runs', '4'), 10);
const THROTTLE = parseFloat(arg('throttle', '4'));
const DIR = arg('dir', '/downloads/wu-b');
fs.mkdirSync(DIR, { recursive: true });

const SETUP = () => {
  const slot = document.getElementById('warmup-box-slot');
  const box = document.getElementById('warmup-box');
  const body = box.querySelector('.warmup-box-body');
  const head = box.querySelector('.warmup-box-head');
  const deck = document.getElementById('exercise-deck');
  const svg = box.querySelector('.warmup-box-toggle svg');
  body.style.transition = 'none';
  body.style.maxHeight = 'none';
  body.style.opacity = '1';
  box.classList.remove('is-collapsed');
  head.style.marginBottom = '10px';
  const cs = getComputedStyle(box);
  const openH = Math.ceil(box.getBoundingClientRect().height);
  const headH = Math.ceil(head.getBoundingClientRect().height);
  const collapsedH = Math.ceil(headH + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom));
  const delta = openH - collapsedH;
  // One paint size for the card and for its slot: nothing reflows while the drop runs.
  box.style.height = openH + 'px';
  slot.style.height = openH + 'px';
  box.style.willChange = 'clip-path';
  deck.style.willChange = 'transform';
  const apply = (p) => {
    const cut = Math.round(delta * (1 - p));
    box.style.clipPath = `inset(0px 0px ${cut}px 0px round 0px 0px 20px 20px)`;
    deck.style.transform = `translateY(${-cut}px)`;
    svg.style.transform = `rotate(${-90 * (1 - p)}deg)`;
  };
  apply(0);
  window.__B = { open: false, apply, delta, openH, collapsedH };
  window.__toggleB = () => {
    const c = window.__B;
    c.open = !c.open;
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    box.style.transition = `clip-path 0.34s ${ease}`;
    deck.style.transition = `transform 0.34s ${ease}`;
    svg.style.transition = `transform 0.3s ${ease}`;
    const p = c.open ? 1 : 0;
    const cut = Math.round(c.delta * (1 - p));
    box.style.clipPath = `inset(0px 0px ${cut}px 0px round 0px 0px 20px 20px)`;
    deck.style.transform = `translateY(${-cut}px)`;
    svg.style.transform = `rotate(${-90 * (1 - p)}deg)`;
  };
  return { openH, collapsedH, delta };
};

const browser = await chromium.launch();
const rows = [];
let setupInfo = null;
for (let run = 0; run < RUNS; run++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('__p6')) {
        sessionStorage.setItem('__p6', '1');
        localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify({ onboardingSeen: true, activeCycle: 'upperLower' }));
      }
    } catch (e) {}
  });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(2400);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(200);
  const cdp = await ctx.newCDPSession(page);
  if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  setupInfo = await page.evaluate(SETUP);
  await page.evaluate(() => window.__toggleB()); await page.waitForTimeout(800);
  await page.evaluate(() => window.__toggleB()); await page.waitForTimeout(800);

  const sample = async () => page.evaluate(async () => {
    const stamps = [];
    const t0 = performance.now();
    const loop = () => { stamps.push(performance.now() - t0); if (performance.now() - t0 < 700) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    requestAnimationFrame(() => window.__toggleB());
    await new Promise((r) => setTimeout(r, 800));
    return stamps;
  });
  const closeStamps = await sample();
  await page.waitForTimeout(350);
  const openStamps = await sample();
  const stats = (stamps) => {
    const gaps = stamps.slice(1).map((t, i) => t - stamps[i]);
    const win = gaps.filter((g, i) => stamps[i + 1] <= 340);
    const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1) : 0; };
    return { framesIn340: stamps.filter((t) => t <= 340).length, gapsOver20: win.filter((g) => g > 20).length, gapsOver33: win.filter((g) => g > 33).length, medianGap: q(win, 50), p95Gap: q(win, 95), maxGap: win.length ? +Math.max(...win).toFixed(1) : 0 };
  };
  rows.push({ run, open: stats(openStamps), close: stats(closeStamps) });
  await ctx.close();
}
await browser.close();
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const keys = ['framesIn340', 'gapsOver20', 'gapsOver33', 'medianGap', 'p95Gap', 'maxGap'];
const out = { label: 'variant-b', base: BASE, throttle: THROTTLE, runs: RUNS, setup: setupInfo, open: {}, close: {} };
for (const k of keys) { out.open[k] = med(rows.map((r) => r.open[k])); out.close[k] = med(rows.map((r) => r.close[k])); }
console.log(JSON.stringify(out, null, 2));
