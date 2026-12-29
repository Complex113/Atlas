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

  // Deterministic: start the toggle, then pause the transitions it creates and step them to fixed
  // points on the curve. Nothing here depends on how many frames the machine managed to paint, so a
  // loaded runner sees exactly what an idle one sees.
  const runToggle = async () => {
    const out = await page.evaluate(() => {
      const body = document.querySelector('.warmup-box-body');
      const deck = document.getElementById('exercise-deck');
      const box = document.getElementById('warmup-box');
      const chevron = document.querySelector('.warmup-box-toggle svg');
      document.querySelector('[data-action="toggle-warmup-box"]').click();
      const anims = document.getAnimations().filter((a) => {
        const t = a.effect && a.effect.target;
        return t && (t === box || box.contains(t));
      });
      const end = Math.max(0, ...anims.map((a) => (a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().endTime : 0)));
      for (const a of anims) { try { a.pause(); } catch (e) {} }
      const read = (t) => {
        for (const a of anims) { try { a.currentTime = t; } catch (e) {} }
        return {
          t,
          h: +body.getBoundingClientRect().height.toFixed(2),
          deckTop: +deck.getBoundingClientRect().top.toFixed(2),
          deckKids: deck.children.length,
          collapsed: box.classList.contains('is-collapsed'),
          chevron: getComputedStyle(chevron).transform,
        };
      };
      const samples = [0, 0.25, 0.5, 0.75, 1].map((f) => read(end * f));
      for (const a of anims) { try { a.finish(); } catch (e) {} }
      samples.durationMs = end;
      return { samples, end };
    });
    const samples = out.samples;
    samples.durationMs = out.end;
    return samples;
  };

  const angleOf = (transform) => {
    if (!transform || transform === 'none') return 0;
    const m = transform.match(/matrix\(([^)]+)\)/);
    if (!m) return 0;
    const [a, b] = m[1].split(',').map(Number);
    return Math.round((Math.atan2(b, a) * 180) / Math.PI);
  };
  const openH = start.height;
  // A quarter of the way through the transition the card is part way there, and the whole travel is
  // given real time rather than happening in one frame. Both are properties of the build, not of the
  // runner, and both are read off the animation's own clock rather than off painted frames.
  const quarter = (samples) => samples[1].h;

  // ---- collapsing ----
  const closing = await runToggle();
  expect(closing[0].h).toBeGreaterThan(openH * 0.9);
  expect(closing[closing.length - 1].h).toBe(0);
  // It eases through the middle instead of snapping: mid-flight heights, and a travel that takes time.
  expect(quarter(closing)).toBeGreaterThan(openH * 0.05);
  expect(quarter(closing)).toBeLessThan(openH * 0.95);
  expect(closing.durationMs).toBeGreaterThanOrEqual(300);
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
  expect(quarter(opening)).toBeGreaterThan(openH * 0.05);
  expect(quarter(opening)).toBeLessThan(openH * 0.95);
  expect(opening.durationMs).toBeGreaterThanOrEqual(300);
  expect(Math.max(...opening.map((s) => s.h))).toBeLessThanOrEqual(openH + 0.5);
  expect(opening.every((s, i) => i === 0 || s.h >= opening[i - 1].h - 0.5)).toBe(true);
  expect(new Set(opening.map((s) => s.deckKids)).size).toBe(1);
  const backTop = +opening[opening.length - 1].deckTop.toFixed(1);
  expect(Math.abs(backTop - start.deckTop)).toBeLessThanOrEqual(2);
  expect(angleOf(opening[opening.length - 1].chevron)).toBe(0);
  expect(await page.locator('[data-action="toggle-warmup-box"]').getAttribute('aria-expanded')).toBe('true');
  expect(consoleErrors).toEqual([]);
});
