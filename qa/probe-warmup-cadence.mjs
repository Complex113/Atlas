// Frame cadence of the warm-up card toggle, measured with rAF timestamps only (no DOM reads,
// so the probe does not force a layout of its own). Reports frames delivered during the drop.
// Usage: ATLAS_BASE_URL=... node probe-warmup-cadence.mjs [--runs 5] [--throttle 4] [--label x]
import { chromium } from '@playwright/test';

const BASE = process.env.ATLAS_BASE_URL || 'http://127.0.0.1:8811';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const RUNS = parseInt(arg('runs', '5'), 10);
const THROTTLE = parseFloat(arg('throttle', '4'));
const LABEL = arg('label', 'cadence');
const OUT = arg('out', '');
const IDLE = process.argv.includes('--idle');
const INJECT = arg('inject', '');
const SCRIPT = arg('script', '');

const browser = await chromium.launch();
const rows = [];
for (let run = 0; run < RUNS; run++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('__p3')) {
        sessionStorage.setItem('__p3', '1');
        localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify({ onboardingSeen: true, activeCycle: 'upperLower' }));
      }
    } catch (e) {}
  });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(2400);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(200);
  if (INJECT) await page.addStyleTag({ content: INJECT });
  if (SCRIPT) await page.addScriptTag({ path: SCRIPT });
  const cdp = await ctx.newCDPSession(page);
  if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });

  // warm pass
  await page.evaluate(() => document.querySelector('[data-action="toggle-warmup-box"]').click());
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('[data-action="toggle-warmup-box"]').click());
  await page.waitForTimeout(800);

  if (IDLE) await page.evaluate(() => { window.__IDLE = true; });
  const sample = async () => page.evaluate(async () => {
    const stamps = [];
    const t0 = performance.now();
    const loop = () => { stamps.push(performance.now() - t0); if (performance.now() - t0 < 700) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    if (!window.__IDLE) requestAnimationFrame(() => document.querySelector('[data-action="toggle-warmup-box"]').click());
    await new Promise((r) => setTimeout(r, 800));
    return stamps;
  });

  const closeStamps = await sample();
  await page.waitForTimeout(350);
  const openStamps = await sample();
  const stats = (stamps) => {
    const gaps = stamps.slice(1).map((t, i) => t - stamps[i]);
    const inWin = stamps.filter((t) => t <= 340).length;
    const winGaps = gaps.filter((g, i) => stamps[i + 1] <= 340);
    const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1) : 0; };
    return {
      framesIn340: inWin,
      idealFrames: 20,
      gapsOver20: winGaps.filter((g) => g > 20).length,
      gapsOver33: winGaps.filter((g) => g > 33).length,
      gapsOver50: winGaps.filter((g) => g > 50).length,
      medianGap: q(winGaps, 50),
      p95Gap: q(winGaps, 95),
      maxGap: winGaps.length ? +Math.max(...winGaps).toFixed(1) : 0,
    };
  };
  rows.push({ run, open: stats(openStamps), close: stats(closeStamps) });
  await ctx.close();
}
await browser.close();

const med = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const keys = ['framesIn340', 'gapsOver20', 'gapsOver33', 'gapsOver50', 'medianGap', 'p95Gap', 'maxGap'];
const out = { label: LABEL, base: BASE, throttle: THROTTLE, runs: RUNS, open: {}, close: {}, raw: rows };
for (const k of keys) {
  out.open[k] = med(rows.map((r) => r.open[k]));
  out.close[k] = med(rows.map((r) => r.close[k]));
}
console.log(JSON.stringify(out, null, 2));
if (OUT) { const fs = await import('node:fs'); fs.writeFileSync(OUT, JSON.stringify(out, null, 2)); }
