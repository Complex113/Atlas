// Warm-up card expand/collapse frame-timing probe.
// Measures what the browser actually does during the toggle: frame deltas, travel over time,
// and CDP performance counters (layout / style / script / task) across the animation window.
// Usage: ATLAS_BASE_URL=... node probe-warmup-perf.mjs [--label name] [--runs 3] [--throttle 4]
import { chromium } from '@playwright/test';

const BASE = process.env.ATLAS_BASE_URL || 'http://127.0.0.1:8811';
const arg = (name, dflt) => {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : dflt;
};
const LABEL = arg('label', 'probe');
const RUNS = parseInt(arg('runs', '3'), 10);
const THROTTLE = parseFloat(arg('throttle', '4'));
const OUT = arg('out', '');
const INJECT = arg('inject', '');

const seed = { onboardingSeen: true, activeCycle: 'upperLower' };

function pct(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

async function measure(page, cdp, direction) {
  // counters + rAF sampler in one shot
  const before = await cdp.send('Performance.getMetrics');
  const samples = await page.evaluate(async () => {
    const body = document.querySelector('.warmup-box-body');
    const deck = document.getElementById('exercise-deck');
    const btn = document.querySelector('[data-action="toggle-warmup-box"]');
    const out = [];
    const t0 = performance.now();
    let last = t0;
    const loop = () => {
      const now = performance.now();
      out.push({
        t: +(now - t0).toFixed(1),
        dt: +(now - last).toFixed(1),
        h: +body.getBoundingClientRect().height.toFixed(2),
        deckTop: +deck.getBoundingClientRect().top.toFixed(2),
      });
      last = now;
      if (now - t0 < 1000) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    // click on the next frame so the sampler is already running
    requestAnimationFrame(() => btn.click());
    await new Promise((r) => setTimeout(r, 1150));
    return out;
  });
  const after = await cdp.send('Performance.getMetrics');
  const get = (m, k) => (m.metrics.find((x) => x.name === k) || {}).value || 0;
  const delta = (k) => +(get(after, k) - get(before, k)).toFixed(4);

  const h0 = samples[0].h;
  const hEnd = samples[samples.length - 1].h;
  const travel = Math.abs(hEnd - h0);
  const at = (frac) => {
    const target = h0 + (hEnd - h0) * frac;
    for (const s of samples) {
      if ((hEnd > h0 && s.h >= target) || (hEnd < h0 && s.h <= target)) return s.t;
    }
    return null;
  };
  const deltas = samples.slice(1).map((s) => s.dt);
  const settled = samples.find((s) => Math.abs(s.h - hEnd) < 1 && s.t > 40);
  const moved = samples.filter((s) => Math.abs(s.h - h0) > 0.5 && Math.abs(s.h - hEnd) > 0.5);

  return {
    direction,
    fromH: +h0.toFixed(1),
    toH: +hEnd.toFixed(1),
    travel: +travel.toFixed(1),
    frames: samples.length,
    spanMs: samples[samples.length - 1].t,
    settleMs: settled ? settled.t : null,
    t50: at(0.5),
    t90: at(0.9),
    t99: at(0.99),
    meanDt: +(deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(1),
    p95Dt: pct(deltas, 95),
    maxDt: Math.max(...deltas),
    framesOver20: deltas.filter((d) => d > 20).length,
    framesOver33: deltas.filter((d) => d > 33).length,
    movingFrames: moved.length,
    movingLongFrames: moved.filter((s) => s.dt > 20).length,
    movingMaxDt: moved.length ? Math.max(...moved.map((s) => s.dt)) : 0,
    layoutCount: delta('LayoutCount'),
    layoutMs: +(delta('LayoutDuration') * 1000).toFixed(1),
    styleCount: delta('RecalcStyleCount'),
    styleMs: +(delta('RecalcStyleDuration') * 1000).toFixed(1),
    scriptMs: +(delta('ScriptDuration') * 1000).toFixed(1),
    taskMs: +(delta('TaskDuration') * 1000).toFixed(1),
    deckTravel: +(samples[samples.length - 1].deckTop - samples[0].deckTop).toFixed(1),
  };
}

const browser = await chromium.launch();
const results = [];
for (let run = 0; run < RUNS; run++) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await page.addInitScript((state) => {
    try {
      if (!sessionStorage.getItem('__probe_seeded')) {
        sessionStorage.setItem('__probe_seeded', '1');
        localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify(state));
      }
    } catch (e) {}
  }, seed);
  await page.goto(`${BASE}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(2400);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(200);
  if (INJECT) await page.addStyleTag({ content: INJECT });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });

  // warm pass so JIT and layout caches are not part of the measurement
  await page.evaluate(() => document.querySelector('[data-action="toggle-warmup-box"]').click());
  await page.waitForTimeout(900);
  await page.evaluate(() => document.querySelector('[data-action="toggle-warmup-box"]').click());
  await page.waitForTimeout(900);

  const collapsedNow = await page.evaluate(() => document.getElementById('warmup-box').classList.contains('is-collapsed'));
  const close = await measure(page, cdp, 'collapse');
  await page.waitForTimeout(400);
  const open = await measure(page, cdp, 'expand');
  await page.waitForTimeout(400);
  close.startState = collapsedNow ? 'collapsed' : 'expanded';
  results.push({ run, close, open });
  await ctx.close();
}
await browser.close();

const pick = (k) => results.map((r) => [r.open[k], r.close[k]]);
const med = (arr) => pct(arr, 50);
const summary = {
  label: LABEL,
  base: BASE,
  throttle: THROTTLE,
  runs: RUNS,
  expand: {},
  collapse: {},
};
for (const k of ['fromH', 'toH', 'travel', 'frames', 'spanMs', 'settleMs', 't50', 't90', 't99', 'meanDt', 'p95Dt', 'maxDt', 'framesOver20', 'framesOver33', 'movingFrames', 'movingLongFrames', 'movingMaxDt', 'layoutCount', 'layoutMs', 'styleCount', 'styleMs', 'scriptMs', 'taskMs', 'deckTravel']) {
  summary.expand[k] = med(results.map((r) => r.open[k]));
  summary.collapse[k] = med(results.map((r) => r.close[k]));
}
console.log(JSON.stringify(summary, null, 2));
if (OUT) {
  const fs = await import('node:fs');
  fs.writeFileSync(OUT, JSON.stringify({ summary, results }, null, 2));
}
