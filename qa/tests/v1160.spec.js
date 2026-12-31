// 1.15.12 checks.
// [196] A coach reply that comes back empty must never leave the thread silent: the app answers
// from its own records, as a normal coach bubble, and Send stays usable.
import { test, expect } from '@playwright/test';
import { boot, cover, typeInto } from './helpers/atlas.js';

const ENDPOINT = 'https://api.atlasco.workers.dev/';

test('[196] an empty coach reply is answered from the app\'s own numbers, as a normal bubble, with Send still usable', async ({ page }, info) => {
  cover(info, ['sheet:coach', 'input:coach-input']);

  // Every coach call answers 200 with an empty reply - the exact shape that used to leave the
  // thread with nothing in it.
  await page.route(ENDPOINT, async (route) => {
    const raw = route.request().postData() || '{}';
    let bodyIn = {};
    try { bodyIn = JSON.parse(raw) || {}; } catch (e) {}
    if (bodyIn.action === 'media' || bodyIn.action === 'error') {
      await route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, match: null }) });
      return;
    }
    await route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, reply: '' }) });
  });

  await boot(page, {
    seed: {
      onboardingSeen: true,
      unitSystem: 'lb',
      activeCycle: 'ppl',
      activeWorkoutId: 'pushA',
      logs: {},
      history: [{
        date: '2026-12-29',
        cycleId: 'ppl',
        workoutId: 'pushA',
        title: 'Push A',
        setDetails: [{
          variantId: 'machine-chest-press',
          name: 'Machine Chest Press',
          setsDone: 3,
          setsPrescribed: 3,
          bestKg: 45.359237,
          tonnageKg: 400,
        }],
      }],
      coachChat: [],
      visibleFeatures: { autoFillPrev: false },
    },
  });

  await page.click('[data-action="coach-open"]');
  await page.waitForTimeout(220);
  await page.fill('#coach-input', 'How is my machine chest press going?');
  await page.click('#coach-send');

  await page.waitForFunction(
    () => !document.querySelector('#coach-messages .coach-typing') &&
          document.querySelectorAll('#coach-messages .coach-bubble-coach').length >= 1,
    null,
    { timeout: 15000 },
  );

  const bubbles = page.locator('#coach-messages .coach-bubble-coach');
  expect(await bubbles.count()).toBeGreaterThanOrEqual(1);
  const text = (await bubbles.last().innerText()).trim();

  // It speaks, it says something, and it is not an error bubble.
  expect(text.length).toBeGreaterThan(0);
  expect(text).toContain("I couldn't reach the coach just now");
  expect(await page.locator('#coach-messages .coach-bubble-coach.is-error').count()).toBe(0);
  // The line is built from his own log, so it carries a real number rather than a generic sentence.
  expect(text).toMatch(/[0-9]/);
  // It names something real: either the lift from his log or the session he is in.
  expect(text.toLowerCase()).toMatch(/machine chest press|push a|pull a/);
  // And the sheet is usable straight away.
  expect(await page.locator('#coach-typing').count()).toBe(0);
  expect(await page.locator('#coach-send').isDisabled()).toBe(false);

  // A second ask works the same way rather than leaving the thread stuck.
  await page.fill('#coach-input', 'And what about today?');
  await page.click('#coach-send');
  await page.waitForFunction(
    () => !document.querySelector('#coach-messages .coach-typing') &&
          document.querySelectorAll('#coach-messages .coach-bubble-coach').length >= 2,
    null,
    { timeout: 15000 },
  );
  const second = (await page.locator('#coach-messages .coach-bubble-coach').last().innerText()).trim();
  expect(second.length).toBeGreaterThan(0);
  expect(second).toMatch(/[0-9]/);
  expect(await page.locator('#coach-send').isDisabled()).toBe(false);
});
