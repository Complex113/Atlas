// 1.13.5 checks — the warm-up card's collapse and expand is a real eased movement:
// [169] The card travels its own height in both directions frame by frame, the chevron turns with it,
//       and the workout below moves as one block with no re-render.

import { test, expect } from '@playwright/test';
import { boot } from './helpers/atlas.js';

function historySeed(n, daysBack) {
  const out = [];
  const now = Date.now();
  for (let i = 0; i < n; i++) {
    const t = now - Math.floor((i * daysBack * 86400000) / n) - 3600000;
    out.push({
      id: t,
      timestamp: new Date(t).toISOString(),
      cycleId: 'upperLower',
      workoutId: 'upperA',
      workoutName: 'Upper A',
      completedSets: 12,
      totalSets: 14,
      tonnageKg: 4200,
      durationMin: 52,
      overloads: [],
      setDetails: [],
      lissCompleted: false,
      deload: false,
    });
  }
  return out;
}

test('[169] the warm-up card collapses and expands in one eased movement', async ({ page }) => {
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

  await boot(page, { seed: { onboardingSeen: true, history: historySeed(20, 20), activeCycle: 'upperLower' } });
  await page.waitForTimeout(500);

  const start = await page.evaluate(() => ({
    height: Math.round(document.querySelector('.warmup-box-body').getBoundingClientRect().height),
    deckTop: +document.getElementById('exercise-deck').getBoundingClientRect().top.toFixed(1),
    deckKids: document.getElementById('exercise-deck').children.length,
    chevron: getComputedStyle(document.querySelector('.warmup-box-toggle svg')).transform,
  }));
  expect(start.height).toBeGreaterThan(40);

  // Sample every frame through one toggle, then read back what the browser actually painted.
  const runToggle = async () => {
    await page.evaluate(() => {
      window.__wuSamples = [];
      const body = document.querySelector('.warmup-box-body');
      const deck = document.getElementById('exercise-deck');
      const box = document.getElementById('warmup-box');
      const chevron = document.querySelector('.warmup-box-toggle svg');
      const t0 = performance.now();
      const loop = () => {
        window.__wuSamples.push({
          t: Math.round(performance.now() - t0),
          h: +body.getBoundingClientRect().height.toFixed(2),
          deckTop: +deck.getBoundingClientRect().top.toFixed(2),
          deckKids: deck.children.length,
          collapsed: box.classList.contains('is-collapsed'),
          chevron: getComputedStyle(chevron).transform,
        });
        if (performance.now() - t0 < 900) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      document.querySelector('[data-action="toggle-warmup-box"]').click();
    });
    await page.waitForTimeout(1100);
    return page.evaluate(() => window.__wuSamples);
  };

  const angleOf = (transform) => {
    if (!transform || transform === 'none') return 0;
    const m = transform.match(/matrix\(([^)]+)\)/);
    if (!m) return 0;
    const [a, b] = m[1].split(',').map(Number);
    return Math.round((Math.atan2(b, a) * 180) / Math.PI);
  };
  const openH = start.height;
  // Frame density depends on how loaded the machine is, so count distinct mid-flight heights as a
  // sign it eased through the middle, and measure the travel in wall time instead of in frames.
  const between = (samples) => {
    const seen = new Set();
    for (const s of samples) {
      const pct = s.h / openH;
      if (pct > 0.1 && pct < 0.9) seen.add(Math.round(s.h));
    }
    return seen.size;
  };
  const travelMs = (samples) => {
    const first = samples.find((s) => s.h < openH * 0.98);
    const last = [...samples].reverse().find((s) => s.h > openH * 0.02);
    if (!first || !last || last.t <= first.t) return 0;
    return last.t - first.t;
  };

  // ---- collapsing ----
  const closing = await runToggle();
  expect(closing[0].h).toBeGreaterThan(openH * 0.9);
  expect(closing[closing.length - 1].h).toBe(0);
  // It eases through the middle instead of snapping: mid-flight heights, and a travel that takes time.
  expect(between(closing)).toBeGreaterThanOrEqual(2);
  expect(travelMs(closing)).toBeGreaterThanOrEqual(120);
  // Never taller than it started (no overshoot) and never taller again on the way down.
  expect(Math.max(...closing.map((s) => s.h))).toBeLessThanOrEqual(openH + 0.5);
  expect(closing.every((s, i) => i === 0 || s.h <= closing[i - 1].h + 0.5)).toBe(true);
  // The deck below keeps every one of its cards for the whole movement: nothing re-renders.
  expect(new Set(closing.map((s) => s.deckKids)).size).toBe(1);
  expect(closing[0].deckKids).toBe(start.deckKids);
  // It moves up with the card: the body's height plus the 10px gap under the header that closes with it.
  const deckTravel = +(closing[0].deckTop - closing[closing.length - 1].deckTop).toFixed(1);
  expect(deckTravel).toBeGreaterThanOrEqual(openH - 1);
  expect(deckTravel).toBeLessThanOrEqual(openH + 12);
  expect(angleOf(closing[closing.length - 1].chevron)).toBe(-90);
  expect(await page.locator('[data-action="toggle-warmup-box"]').getAttribute('aria-expanded')).toBe('false');

  // ---- expanding ----
  const opening = await runToggle();
  expect(opening[0].h).toBe(0);
  expect(opening[opening.length - 1].h).toBeGreaterThan(openH - 1);
  expect(between(opening)).toBeGreaterThanOrEqual(2);
  expect(travelMs(opening)).toBeGreaterThanOrEqual(120);
  expect(Math.max(...opening.map((s) => s.h))).toBeLessThanOrEqual(openH + 0.5);
  expect(opening.every((s, i) => i === 0 || s.h >= opening[i - 1].h - 0.5)).toBe(true);
  expect(new Set(opening.map((s) => s.deckKids)).size).toBe(1);
  const backTop = +opening[opening.length - 1].deckTop.toFixed(1);
  expect(Math.abs(backTop - start.deckTop)).toBeLessThanOrEqual(2);
  expect(angleOf(opening[opening.length - 1].chevron)).toBe(0);
  expect(await page.locator('[data-action="toggle-warmup-box"]').getAttribute('aria-expanded')).toBe('true');
  expect(consoleErrors).toEqual([]);
});
