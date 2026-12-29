import { test, expect } from '@playwright/test';
import { boot, APP_STATE_KEY } from './helpers/atlas.js';

// [190] 1.15.0: the reopen scroll fires on the way back from the background, not only
// on a cold launch. Once per return, never on a quick peek, and it gives way to a scroll.
const todayKey = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

const seedRunningSession = async (page) => {
  await page.evaluate(({ k, dateKey }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.onboardingSeen = true;
    st.unitSystem = 'kg';
    st.activeWorkoutId = 'pushA';
    st.nextWorkoutId = 'pushA';
    st.sessionStartedAt = Date.now() - 20 * 60000;
    st.benchmarks = { pa_1_std: [{ kg: '28', reps: '8' }] };
    st.logs = {};
    // he typed a load into the third set of the fourth lift, which is where a reopen lands
    st.lastInput = { variantId: 'pa_4_std', idx: 2, kind: 'typed', at: Date.now() - 60000, workoutId: 'pushA', cycleId: 'ppl', dateKey };
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY, dateKey: todayKey() });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2400);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(600);
};

const goHidden = (page) => page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
});

const comeBack = (page) => page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  document.dispatchEvent(new Event('visibilitychange'));
});

const targetRowTop = (page) => page.evaluate(() => {
  const row = document.querySelector('.set-row[data-set-row-key="pa_4_std_2"]');
  return row ? Math.round(row.getBoundingClientRect().top) : null;
});

test('[190] returning from the background scrolls to the last set again, once, and yields to a real scroll', async ({ page }, info) => {
  await boot(page, { seed: { onboardingSeen: true, unitSystem: 'kg' } });
  info.annotations.push({ type: 'cover', description: 'view:train' });
  await seedRunningSession(page);

  // cold launch already centres the set he was on
  const coldTop = await targetRowTop(page);
  expect(coldTop, 'cold launch did not centre the target set').not.toBeNull();
  expect(Math.abs(coldTop - 422)).toBeLessThan(60);

  // he scrolls away to the top of the screen and leaves the app
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await goHidden(page);
  await page.waitForTimeout(1600);
  await comeBack(page);
  await page.waitForTimeout(900);

  const backTop = await targetRowTop(page);
  const backY = await page.evaluate(() => window.scrollY);
  expect(backY, 'the return did not scroll').toBeGreaterThan(500);
  expect(Math.abs(backTop - 422), 'the return did not centre the target set').toBeLessThan(60);

  // a quick peek (under 1.2s) must not move the screen
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  await goHidden(page);
  await page.waitForTimeout(400);
  await comeBack(page);
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => window.scrollY), 'a quick peek moved the screen').toBeLessThan(200);

  // and a real scroll on the way back stops it
  await goHidden(page);
  await page.waitForTimeout(1600);
  await comeBack(page);
  await page.waitForTimeout(260);
  // a real user scroll: the page moves and the app sees the wheel
  await page.evaluate(() => {
    window.scrollBy(0, 240);
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 240, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(120);
  const yAtHandover = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(900);
  const yLater = await page.evaluate(() => window.scrollY);
  // the animation must stop the moment he takes over, not keep pulling the screen
  expect(Math.abs(yLater - yAtHandover), 'the reopen scroll kept moving after he scrolled').toBeLessThan(120);
});
