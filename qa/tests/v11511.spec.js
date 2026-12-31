// Checklist item 195: inside the iOS wrapper the welcome mark must be on screen from the first
// frame. The wrapper holds the timeline until it says the web view is visible, and a held screen
// that shows nothing is worse than an animation that started too early: build 103 shipped exactly
// that, 1.67s of flat dark before the mark, and no check in this suite could see it.
import { test, expect } from '@playwright/test';
import { BASE_URL, APP_STATE_KEY } from './helpers/atlas.js';

test('[195] inside the wrapper the welcome mark is on screen while the timeline is held, and the fallback is short', async ({ page }) => {
  // The wrapper sets this at document start; the page then waits for the arm call.
  await page.addInitScript(({ key }) => {
    window.__atlasNativeShell = true;
    try { localStorage.setItem(key, JSON.stringify({ onboardingSeen: true })); } catch (e) {}
  }, { key: APP_STATE_KEY });

  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });

  // Sample while the timeline is still held - before the 250ms fallback can have armed it.
  const held = await page.evaluate(() => {
    const arc = document.querySelector('.welcome-arc-path');
    const a = document.querySelector('.welcome-a-glyph');
    const splash = document.getElementById('welcome-splash');
    const op = (el) => (el ? parseFloat(getComputedStyle(el).opacity) : 0);
    const cs = arc ? getComputedStyle(arc) : null;
    return {
      holdClass: document.documentElement.classList.contains('splash-hold'),
      arcOpacity: op(arc),
      aOpacity: op(a),
      arcDashoffset: cs ? parseFloat(cs.strokeDashoffset) : -1,
      splashOnScreen: !!splash && splash.getBoundingClientRect().height > 0 && !splash.classList.contains('is-gone'),
    };
  });

  expect(held.splashOnScreen, 'the welcome screen is not up at all').toBe(true);
  // While held, the mark is drawn rather than hidden: nothing may sit blank on screen.
  expect(held.arcOpacity, 'the arc is invisible while the timeline is held').toBeGreaterThan(0.9);
  expect(held.aOpacity, 'the A is invisible while the timeline is held').toBeGreaterThan(0.9);
  expect(held.arcDashoffset, 'the arc is not drawn while the timeline is held').toBeLessThanOrEqual(0.5);

  // The wrapper never calls arm in this check, so the page has to arm itself - and quickly.
  await page.waitForTimeout(700);
  const timing = await page.evaluate(() => window.__atlasSplashTiming || {});
  expect(timing.source, 'the held timeline did not arm itself').toBe('fallback');
  expect(timing.firstPaint, 'no first paint was recorded').toBeGreaterThan(0);
  expect(timing.armedAt, 'the fallback never armed').toBeGreaterThan(0);
  expect(timing.holdMs, 'the held state lasted longer than a quarter of a second').toBeLessThanOrEqual(400);
  expect(timing.nativeShell, 'the page did not see the wrapper').toBe(true);

  // And the sequence continues from there instead of restarting into a blank.
  const afterArm = await page.evaluate(() => {
    const arc = document.querySelector('.welcome-arc-path');
    const a = document.querySelector('.welcome-a-glyph');
    const op = (el) => (el ? parseFloat(getComputedStyle(el).opacity) : 0);
    return {
      resumeClass: document.documentElement.classList.contains('splash-resume'),
      holdClass: document.documentElement.classList.contains('splash-hold'),
      arcOpacity: op(arc),
      aOpacity: op(a),
    };
  });
  expect(afterArm.holdClass, 'the held state never came off').toBe(false);
  expect(afterArm.resumeClass, 'the resumed sequence never started').toBe(true);
  expect(afterArm.arcOpacity, 'the mark disappeared when the timeline resumed').toBeGreaterThan(0.9);
  expect(afterArm.aOpacity, 'the A disappeared when the timeline resumed').toBeGreaterThan(0.9);
});
