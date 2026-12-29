// 1.11.10 checks:
// [127] After ticking a set with load and reps, typing a question in Ask Atlas and sending receives a non-empty reply and re-enables #coach-send; a forced payload build failure replaces .coach-typing with a plain error bubble and leaves #coach-send enabled for the next question.
// [128] Typing an exercise setup note commits on blur, Enter, and Save (persisting across reloads), and keeps the editor open with an inline error if storage fails.
// [129] Statistics Volume Lifted, Avg, and Best share one rounding and formatting path so 1-session Avg === Volume === Best in both lb and kg, and 2-session Avg equals the mean in both lb and kg.

import { test, expect } from '@playwright/test';
import {
  APP_STATE_KEY, boot, blur, reloadAndClearSplash, toolsPage, typeInto, cover,
} from './helpers/atlas.js';
import localWorkerModule from '../../worker/worker.js';
// worker/worker.js sits outside qa/, where no package.json marks it as a module, so the default
// export can arrive as the module namespace instead of the object with fetch on it.
const localWorker = (localWorkerModule && typeof localWorkerModule.fetch === 'function')
  ? localWorkerModule
  : (localWorkerModule && localWorkerModule.default) || localWorkerModule;

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

const ENDPOINT = `https://${WORKER_HOST}/`;

test('[127] Ask Atlas answers a typed question after ticking a set and recovers cleanly with a plain error bubble and enabled Send button if payload building throws', async ({ page }, info) => {
  cover(info, ['view:train', 'sheet:coach', 'input:coach-input']);

  const clientErrors = [];
  const capturedSnapshots = [];

  await page.route(ENDPOINT, async (route) => {
    const rawBody = route.request().postData() || '{}';
    let bodyIn = {};
    try { bodyIn = JSON.parse(rawBody) || {}; } catch (e) {}

    if (bodyIn.action === 'error') {
      clientErrors.push(bodyIn.message || '');
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
        body: JSON.stringify({ ok: true }),
      });
      return;
    }

    if (bodyIn.action === 'media') {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
        body: JSON.stringify({ ok: true, match: null }),
      });
      return;
    }

    if (typeof bodyIn.snapshot === 'string') {
      capturedSnapshots.push(bodyIn.snapshot);
    }

    // Try live Worker when reachable; fall back to local Worker module offline.
    try {
      const liveRes = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://ppl-recomp.pages.dev' },
        body: rawBody,
      });
      if (liveRes.ok) {
        const txt = await liveRes.text();
        const parsed = JSON.parse(txt || '{}');
        if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
          await route.fulfill({
            status: liveRes.status,
            headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
            body: txt,
          });
          return;
        }
      }
    } catch (e) {}

    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => new Response(JSON.stringify({
        candidates: [{
          content: {
            parts: [{
              text: 'You logged 1,022.5 lb for 12 reps on Incline Dumbbell Press (30°) today (12,270 lb volume). Keep 1 to 2 reps in reserve on your remaining sets.',
            }],
          },
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });

      const wReq = new Request(ENDPOINT, {
        method: 'POST',
        headers: { Origin: 'https://ppl-recomp.pages.dev', 'Content-Type': 'application/json' },
        body: rawBody,
      });
      const wRes = await localWorker.fetch(wReq, { GEMINI_API_KEY: 'qa-local-key' });
      const wText = await wRes.text();
      await route.fulfill({
        status: wRes.status,
        headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
        body: wText,
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await boot(page, {
    seed: {
      onboardingSeen: true,
      unitSystem: 'lb',
      activeCycle: 'ppl',
      activeWorkoutId: 'pushA',
      logs: {},
      history: [],
      coachChat: [],
      visibleFeatures: { autoFillPrev: false },
    },
  });

  // 1. Tick one set with a load and reps (1022.5 lb x 12)
  const row0 = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  await typeInto(row0.locator('input[data-input-field="kg"]'), '1022.5');
  await typeInto(row0.locator('input[data-input-field="reps"]'), '12');
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(160);

  // Open Ask Atlas, type a question, and send it
  await page.click('[data-action="coach-open"]');
  await page.waitForTimeout(220);
  await page.fill('#coach-input', 'What should I focus on for my next set?');
  await page.click('#coach-send');

  await page.waitForFunction(
    () => !document.querySelector('#coach-messages .coach-typing') &&
          document.querySelectorAll('#coach-messages .coach-bubble-coach').length >= 1,
    null,
    { timeout: 10000 },
  );

  expect(clientErrors).toEqual([]);
  expect(capturedSnapshots.length).toBeGreaterThanOrEqual(1);
  expect(capturedSnapshots[0]).toContain('best set today: S1 1,022.5 lb x 12 (heaviest load 1,022.5 lb, set volume 12,270 lb)');

  const firstReply = (await page.locator('#coach-messages .coach-bubble-coach').first().innerText()).trim();
  expect(firstReply.length).toBeGreaterThan(0);
  expect(await page.locator('#coach-messages .coach-typing').count()).toBe(0);
  expect(await page.locator('#coach-send').isDisabled()).toBe(false);

  // 2. Force a synchronous throw inside buildCoachSnapshot() on the next send and verify clean error recovery
  await page.evaluate(() => {
    const origToDateString = Date.prototype.toDateString;
    Date.prototype.toDateString = function () {
      Date.prototype.toDateString = origToDateString;
      throw new Error('forced_snapshot_build_failure');
    };
  });

  await page.fill('#coach-input', 'Will this recover if payload build throws?');
  await page.click('#coach-send');
  await page.waitForTimeout(160);

  expect(await page.locator('#coach-messages .coach-typing').count()).toBe(0);
  expect(await page.locator('#coach-send').isDisabled()).toBe(false);

  const errBubbles = page.locator('#coach-messages .coach-bubble-coach.is-error');
  expect(await errBubbles.count()).toBe(1);
  const errText = (await errBubbles.first().innerText()).trim();
  expect(errText).toBe('The message could not be sent. Try again.');

  // 3. Verify the next typed question sends immediately without reloading
  await page.fill('#coach-input', 'What did I log on my first set today?');
  await page.click('#coach-send');
  await page.waitForFunction(
    () => !document.querySelector('#coach-messages .coach-typing') &&
          document.querySelectorAll('#coach-messages .coach-bubble-coach:not(.is-error)').length >= 2,
    null,
    { timeout: 10000 },
  );
  expect(await page.locator('#coach-send').isDisabled()).toBe(false);
});

test('[128] typed exercise setup notes commit on blur, Enter, and Save across reloads, and stay open with an explicit error if storage fails', async ({ page }, info) => {
  await boot(page, {
    seed: {
      onboardingSeen: true,
      activeCycle: 'ppl',
      activeWorkoutId: 'pushA',
      exerciseNotes: {},
      logs: {},
    },
  });
  cover(info, ['view:train']);

  const readStoredNotes = () =>
    page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').exerciseNotes || {}, APP_STATE_KEY);

  // 1. Commit on blur (tap elsewhere on card without pressing Save) -> persists across reload
  const card1 = page.locator('.exercise-card[data-slot-id="1"]');
  const toggle1 = card1.locator('.rx-row [data-action="toggle-ex-note"]');
  const varId1 = await toggle1.getAttribute('data-var-id');
  await toggle1.click();
  const inp1 = page.locator(`#note-inp-${varId1}`);
  await expect(inp1).toBeVisible();
  await inp1.fill('seat pin 4');
  // Tap non-button text on the card so the field loses focus without pressing Save
  await card1.locator('.ex-title').click();
  await page.waitForTimeout(140);

  await expect(card1.locator('.note-box')).toContainText('Setup: seat pin 4');
  await expect(card1.locator('.rx-row [data-action="toggle-ex-note"]')).toHaveText('Note ✓');
  expect((await readStoredNotes())[varId1]).toBe('seat pin 4');

  await reloadAndClearSplash(page, 200);
  await expect(page.locator('.exercise-card[data-slot-id="1"] .note-box')).toContainText('Setup: seat pin 4');
  expect((await readStoredNotes())[varId1]).toBe('seat pin 4');

  // 2. Commit on Enter -> persists across reload
  const card2 = page.locator('.exercise-card[data-slot-id="2"]');
  const toggle2 = card2.locator('.rx-row [data-action="toggle-ex-note"]');
  const varId2 = await toggle2.getAttribute('data-var-id');
  await toggle2.click();
  const inp2 = page.locator(`#note-inp-${varId2}`);
  await inp2.fill('pad 2');
  await inp2.press('Enter');
  await page.waitForTimeout(140);

  await expect(card2.locator('.note-box')).toContainText('Setup: pad 2');
  expect((await readStoredNotes())[varId2]).toBe('pad 2');

  await reloadAndClearSplash(page, 200);
  await expect(page.locator('.exercise-card[data-slot-id="2"] .note-box')).toContainText('Setup: pad 2');
  expect((await readStoredNotes())[varId2]).toBe('pad 2');

  // 3. Commit on explicit Save button -> persists across reload
  const card3 = page.locator('.exercise-card[data-slot-id="3"]');
  const toggle3 = card3.locator('.rx-row [data-action="toggle-ex-note"]');
  const varId3 = await toggle3.getAttribute('data-var-id');
  await toggle3.click();
  const inp3 = page.locator(`#note-inp-${varId3}`);
  await inp3.fill('cable pin 3');
  await card3.locator('[data-action="save-ex-note"]').click();
  await page.waitForTimeout(140);

  await expect(card3.locator('.note-box')).toContainText('Setup: cable pin 3');
  expect((await readStoredNotes())[varId3]).toBe('cable pin 3');

  await reloadAndClearSplash(page, 200);
  await expect(page.locator('.exercise-card[data-slot-id="3"] .note-box')).toContainText('Setup: cable pin 3');
  expect((await readStoredNotes())[varId3]).toBe('cable pin 3');

  // 4. Uncommittable note (storage quota failure): does NOT look committed, keeps text in open editor, shows explicit error
  const card4 = page.locator('.exercise-card[data-slot-id="4"]');
  const toggle4 = card4.locator('.rx-row [data-action="toggle-ex-note"]');
  const varId4 = await toggle4.getAttribute('data-var-id');
  await toggle4.click();
  const inp4 = page.locator(`#note-inp-${varId4}`);
  await inp4.fill('bench notch 5');

  await page.evaluate((stateKey) => {
    const origSetItem = Storage.prototype.setItem;
    window.__origSetItem128 = origSetItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === stateKey) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      return origSetItem.call(this, k, v);
    };
  }, APP_STATE_KEY);

  try {
    await blur(page);
    await page.waitForTimeout(140);

    await expect(page.locator(`#note-inp-${varId4}`)).toBeVisible();
    expect(await page.locator(`#note-inp-${varId4}`).inputValue()).toBe('bench notch 5');
    expect(await card4.locator('.note-box').count()).toBe(0);
    await expect(card4.locator('.note-save-error')).toContainText('Note could not be saved');
  } finally {
    await page.evaluate(() => {
      if (window.__origSetItem128) {
        Storage.prototype.setItem = window.__origSetItem128;
        delete window.__origSetItem128;
      }
    });
  }
});

test('[129] Statistics Volume Lifted, Avg, and Best match identically for 1 session and compute exact mean for 2 sessions in both lb and kg', async ({ page }, info) => {
  cover(info, ['view:train', 'page:tools:stats']);

  await boot(page, {
    seed: {
      onboardingSeen: true,
      unitSystem: 'lb',
      activeCycle: 'ppl',
      activeWorkoutId: 'pushA',
      logs: {},
      history: [],
      benchmarks: {},
      visibleFeatures: { autoFillPrev: false },
    },
  });

  const readVolumeKpi = async () =>
    page.evaluate(() => {
      const tiles = [...document.querySelectorAll('#view-tools .kpi-tile')];
      const volTile = tiles.find((t) => /volume lifted/i.test((t.querySelector('.kpi-label') || {}).textContent || ''));
      if (!volTile) return null;
      const total = (volTile.querySelector('.kpi-val') || {}).textContent.replace(/\s+/g, ' ').trim();
      const foot = (volTile.querySelector('.kpi-foot') || {}).textContent.replace(/\s+/g, ' ').trim();
      const m = foot.match(/^Avg\s+(.+?)\s*•\s*Best\s+(.+)$/);
      return {
        total,
        foot,
        avg: m ? m[1].trim() : '',
        best: m ? m[2].trim() : '',
      };
    });

  const setGlobalUnit = async (u) => {
    await page.evaluate(({ k, unit }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.unitSystem = unit;
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY, unit: u });
    await reloadAndClearSplash(page, 200);
  };

  // 1. Log and finish Session 1: 1022.5 lb x 12 (stored 463.7982 kg * 12 = 5,565.5784 kg)
  const s1Row = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  await typeInto(s1Row.locator('input[data-input-field="kg"]'), '1022.5');
  await typeInto(s1Row.locator('input[data-input-field="reps"]'), '12');
  await s1Row.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(160);

  await page.click('#finish-session-btn');
  await page.waitForTimeout(200);
  await page.click('#confirm-finish-session-btn');
  await page.waitForTimeout(240);

  // Check 1-session Statistics in American (lb): Volume === Avg === Best === '12,270 lb'
  await toolsPage(page, 'stats');
  const oneLb = await readVolumeKpi();
  expect(oneLb).toEqual({
    total: '12,270 lb',
    foot: 'Avg 12,270 lb • Best 12,270 lb',
    avg: '12,270 lb',
    best: '12,270 lb',
  });
  expect(oneLb.avg).toBe(oneLb.total);
  expect(oneLb.best).toBe(oneLb.total);

  // Check 1-session Statistics in Metric (kg): Volume === Avg === Best === '5,565.6 kg'
  await setGlobalUnit('kg');
  await toolsPage(page, 'stats');
  const oneKg = await readVolumeKpi();
  expect(oneKg).toEqual({
    total: '5,565.6 kg',
    foot: 'Avg 5,565.6 kg • Best 5,565.6 kg',
    avg: '5,565.6 kg',
    best: '5,565.6 kg',
  });
  expect(oneKg.avg).toBe(oneKg.total);
  expect(oneKg.best).toBe(oneKg.total);

  // 2. Switch back to lb and log Session 2: 100 lb x 10 (1,000 lb / 453.6 kg)
  await setGlobalUnit('lb');
  const s2Row = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  await typeInto(s2Row.locator('input[data-input-field="kg"]'), '100');
  await typeInto(s2Row.locator('input[data-input-field="reps"]'), '10');
  await s2Row.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(160);

  await page.click('#finish-session-btn');
  await page.waitForTimeout(200);
  await page.click('#confirm-finish-session-btn');
  await page.waitForTimeout(240);

  // Check 2-session Statistics in American (lb): Total 13,270 lb, Avg 6,635 lb, Best 12,270 lb
  await toolsPage(page, 'stats');
  const twoLb = await readVolumeKpi();
  expect(twoLb).toEqual({
    total: '13,270 lb',
    foot: 'Avg 6,635 lb • Best 12,270 lb',
    avg: '6,635 lb',
    best: '12,270 lb',
  });

  // Check 2-session Statistics in Metric (kg): Total 6,019.2 kg, Avg 3,009.6 kg, Best 5,565.6 kg
  await setGlobalUnit('kg');
  await toolsPage(page, 'stats');
  const twoKg = await readVolumeKpi();
  expect(twoKg).toEqual({
    total: '6,019.2 kg',
    foot: 'Avg 3,009.6 kg • Best 5,565.6 kg',
    avg: '3,009.6 kg',
    best: '5,565.6 kg',
  });
});
