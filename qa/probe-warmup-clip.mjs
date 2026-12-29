// Experiment: can the warm-up drop keep its exact travel and easing while the card's paint bounds
// never change? Card pinned to its open size on its own compositor layer, the slot clips it and
// animates its own height, deck moves by layout. rAF cadence only, no DOM reads in the loop.
// Usage: ATLAS_BASE_URL=... node probe-warmup-clip.mjs [--runs 5] [--throttle 4]
import { chromium } from '@playwright/test';

const BASE = process.env.ATLAS_BASE_URL || 'http://127.0.0.1:8811';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const RUNS = parseInt(arg('runs', '5'), 10);
const THROTTLE = parseFloat(arg('throttle', '4'));

const browser = await chromium.launch();
const rows = [];
for (let run = 0; run < RUNS; run++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('__p4')) {
        sessionStorage.setItem('__p4', '1');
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

  const setup = await page.evaluate(() => {
    const slot = document.getElementById('warmup-box-slot');
    const box = document.getElementById('warmup-box');
    const body = box.querySelector('.warmup-box-body');
    const head = box.querySelector('.warmup-box-head');
    const deck = document.getElementById('exercise-deck');
    body.style.transition = 'none';
    body.style.maxHeight = 'none';
    body.style.opacity = '1';
    const openH = Math.ceil(box.getBoundingClientRect().height);
    // collapsed visible height: the card's own padding above and below the header
    const cs = getComputedStyle(box);
    const collapsedH = Math.ceil(head.getBoundingClientRect().height + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom));
    // constant card: always its open size, on its own layer
    box.style.height = openH + 'px';
    box.style.willChange = 'transform';
    box.classList.remove('is-collapsed');
    head.style.marginBottom = '10px';
    // the slot clips it and owns the animation
    slot.style.overflow = 'hidden';
    slot.style.borderRadius = '20px';
    slot.style.height = collapsedH + 'px';
    window.__clip = { slot, box, body, head, deck, collapsedH, openH, open: false };
    window.__toggleClip = () => {
      const c = window.__clip;
      c.open = !c.open;
      c.slot.style.transition = 'height 0.34s cubic-bezier(0.22, 1, 0.36, 1)';
      c.slot.style.height = (c.open ? c.openH : c.collapsedH) + 'px';
      const svg = c.box.querySelector('.warmup-box-toggle svg');
      svg.style.transition = 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)';
      svg.style.transform = c.open ? 'rotate(0deg)' : 'rotate(-90deg)';
      c.head.setAttribute('aria-expanded', c.open ? 'true' : 'false');
    };
    return { collapsedH, openH, deckTop: deck.getBoundingClientRect().top };
  });

  const sample = async () => page.evaluate(async () => {
    const stamps = [];
    const t0 = performance.now();
    const loop = () => { stamps.push(performance.now() - t0); if (performance.now() - t0 < 700) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    requestAnimationFrame(() => window.__toggleClip());
    await new Promise((r) => setTimeout(r, 800));
    return stamps;
  });
  // warm pass
  await page.evaluate(() => window.__toggleClip()); await page.waitForTimeout(800);
  await page.evaluate(() => window.__toggleClip()); await page.waitForTimeout(800);

  const closeStamps = await sample();
  await page.waitForTimeout(350);
  const openStamps = await sample();
  const stats = (stamps) => {
    const gaps = stamps.slice(1).map((t, i) => t - stamps[i]);
    const winGaps = gaps.filter((g, i) => stamps[i + 1] <= 340);
    const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1) : 0; };
    return {
      framesIn340: stamps.filter((t) => t <= 340).length,
      gapsOver20: winGaps.filter((g) => g > 20).length,
      gapsOver33: winGaps.filter((g) => g > 33).length,
      medianGap: q(winGaps, 50), p95Gap: q(winGaps, 95), maxGap: winGaps.length ? +Math.max(...winGaps).toFixed(1) : 0,
    };
  };
  rows.push({ run, setup, open: stats(openStamps), close: stats(closeStamps) });
  await ctx.close();
}
await browser.close();
const med = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const keys = ['framesIn340', 'gapsOver20', 'gapsOver33', 'medianGap', 'p95Gap', 'maxGap'];
const out = { label: 'clip-experiment', base: BASE, throttle: THROTTLE, runs: RUNS, open: {}, close: {}, raw: rows };
for (const k of keys) { out.open[k] = med(rows.map((r) => r.open[k])); out.close[k] = med(rows.map((r) => r.close[k])); }
console.log(JSON.stringify({ summary: out, setup: rows[0].setup }, null, 2));
