// Trace the warm-up card toggle and report where the browser's time actually goes.
// Usage: ATLAS_BASE_URL=... node probe-warmup-trace.mjs [--dir expand|collapse] [--throttle 4]
import { chromium } from '@playwright/test';

const BASE = process.env.ATLAS_BASE_URL || 'http://127.0.0.1:8811';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const THROTTLE = parseFloat(arg('throttle', '4'));
const DIR = arg('dir', 'both');

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.addInitScript(() => {
  try {
    if (!sessionStorage.getItem('__p2')) {
      sessionStorage.setItem('__p2', '1');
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

async function traceOnce() {
  const events = [];
  const handler = (e) => { for (const ev of e.value) events.push(ev); };
  cdp.on('Tracing.dataCollected', handler);
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', {
    traceConfig: {
      includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc', 'benchmark'],
    },
    transferMode: 'ReportEvents',
  });
  await page.waitForTimeout(150);
  const tClick = await page.evaluate(() => {
    const btn = document.querySelector('[data-action="toggle-warmup-box"]');
    btn.click();
    return performance.timeOrigin + performance.now();
  });
  await page.waitForTimeout(900);
  await cdp.send('Tracing.end');
  await done;
  cdp.off('Tracing.dataCollected', handler);
  return { events, tClick };
}

function summarise(events, tClick) {
  // trace timestamps are microseconds in monotonic time; performance.timeOrigin-based wall clock differs.
  // Anchor on the click: find the click's own trace event and measure from there.
  const clickEv = events.find((e) => /EventDispatch|FireAnimationFrame|FunctionCall/.test(e.name) && e.dur);
  const t0 = Math.min(...events.filter((e) => e.ph === 'X' && e.dur).map((e) => e.ts));
  const anchor = t0;
  const windowUs = 800 * 1000;
  const inWin = events.filter((e) => e.ph === 'X' && e.dur && e.ts - anchor <= windowUs);
  const byName = {};
  for (const e of inWin) {
    const k = e.name;
    byName[k] = byName[k] || { count: 0, durMs: 0, maxMs: 0 };
    byName[k].count++;
    byName[k].durMs += e.dur / 1000;
    byName[k].maxMs = Math.max(byName[k].maxMs, e.dur / 1000);
  }
  const rows = Object.entries(byName)
    .map(([name, v]) => ({ name, count: v.count, totalMs: +v.durMs.toFixed(1), maxMs: +v.maxMs.toFixed(1) }))
    .sort((a, b) => b.totalMs - a.totalMs)
    .slice(0, 18);
  const count = (n) => inWin.filter((e) => e.name === n).length;
  return {
    windowMs: 800,
    clickEvents: clickEv ? clickEv.name : null,
    frames: {
      BeginMainFrame: count('BeginMainFrame'),
      DrawFrame: count('DrawFrame'),
      ActivateLayerTree: count('ActivateLayerTree'),
      BeginFrame: count('BeginFrame'),
      UpdateLayerTree: count('UpdateLayerTree'),
    },
    top: rows,
  };
}

const out = [];
for (const dir of DIR === 'both' ? ['expand', 'collapse'] : [DIR]) {
  // put the card in the opposite state first
  const wantCollapsed = dir === 'expand';
  const isCollapsed = await page.evaluate(() => document.getElementById('warmup-box').classList.contains('is-collapsed'));
  if (isCollapsed !== wantCollapsed) {
    await page.evaluate(() => document.querySelector('[data-action="toggle-warmup-box"]').click());
    await page.waitForTimeout(800);
  }
  const { events, tClick } = await traceOnce();
  out.push({ dir, ...summarise(events, tClick) });
}
console.log(JSON.stringify(out, null, 2));
await browser.close();
