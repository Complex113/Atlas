// 1.13.2 checks — motion that stays inside its own track:
// [162] The selected-tab indicator slides between slots inside the bar, never leaves the bar's bounds and never passes its destination.

import { test, expect } from '@playwright/test';
import { boot, cover } from './helpers/atlas.js';

test('[162] the tab indicator stays inside the bar and never reverses on its longest jump', async ({ page }, info) => {
  cover(info, ['shell']);
  await boot(page, { seed: { onboardingSeen: true, history: [] } });

  const run = () => page.evaluate(async () => {
    const lens = document.getElementById('bottom-bar-lens');
    const bar = document.getElementById('bottom-bar');
    const frames = [];
    let stop = false;
    const loop = () => {
      if (stop) return;
      const l = lens.getBoundingClientRect();
      const b = bar.getBoundingClientRect();
      frames.push({ left: l.left - b.left, right: l.right - b.right });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    document.querySelector('[data-action="switch-tab"][data-tab="settings"]').click();
    await new Promise((r) => setTimeout(r, 900));
    stop = true;
    let worstBack = 0;
    for (let i = 1; i < frames.length; i++) {
      const step = frames[i].left - frames[i - 1].left;
      if (step < worstBack) worstBack = step;
    }
    return {
      maxRightOverflow: Math.max(...frames.map((f) => f.right)),
      minLeftOffset: Math.min(...frames.map((f) => f.left)),
      worstBackwardStep: worstBack,
      finalLeft: frames[frames.length - 1].left,
    };
  });

  // The longest jump in the app: slot 0 to slot 4. The shipped 1.13.1 lens crossed the bar's
  // right edge by 4.8px at 320px wide and reversed 0.8px on the way in.
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(2200);
    await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
    const r = await run();
    expect(r.maxRightOverflow, `lens must not pass the bar's right edge at ${width}px`).toBeLessThanOrEqual(0);
    expect(r.minLeftOffset, `lens must not pass the bar's left edge at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(r.worstBackwardStep, `lens must not reverse on the way to its slot at ${width}px`).toBeGreaterThan(-0.5);
    expect(r.finalLeft).toBeGreaterThan(0);
  }
});
