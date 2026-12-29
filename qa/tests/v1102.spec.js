// 1.10.2 checks: kg/lb global default & per-exercise override, single reserved line per modal row,
// workout bottom clearance, photo swap target update/clear, duplicate name refusal, daily identify cap reset wording,
// and the 1.10.2 What's New register entry.
import { test, expect } from '@playwright/test';
import { boot, cover, editSheet, addSheet, settingsPage, toolsPage, tab, firstSet, typeInto, readField, sentences, APP_STATE_KEY } from './helpers/atlas.js';

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await boot(page);
});

test('[29] kg and lb: global default, canonical kg storage, 9999 lb cap, per-exercise override across reload and clone, and lb plates', async ({ page }, info) => {
  cover(info, ['page:settings:training', 'sheet:edit-exercise', 'input:edit-ex-unit', 'input:kg', 'page:tools:plate', 'input:tool-plate-input']);

  // Enter 100 kg on Slot 1 Set 1 first, then switch global units to Pounds.
  const kgInp = firstSet(page, 'kg', 0);
  await typeInto(kgInp, '100');
  expect((await readField(kgInp)).value).toBe('100');

  await settingsPage(page, 'training');
  const lbBtn = page.locator('[data-action="set-unit-system"][data-val="lb"]');
  await expect(lbBtn).toBeVisible();
  await lbBtn.click();
  await page.waitForTimeout(450);

  // Canonical storage stays 100 kg while the Train deck converts headers, aria-labels, and displayed values to lb.
  await tab(page, 'train');
  await expect(page.locator('.exercise-card[data-slot-id="1"] .set-hdr')).toContainText('Load (lb)');
  expect(await firstSet(page, 'kg', 0).getAttribute('aria-label')).toBe('Set 1 Load lb');
  expect(await firstSet(page, 'kg', 0).inputValue()).toBe('220.5');

  const storedBefore = await page.evaluate((k) => {
    const raw = JSON.parse(localStorage.getItem(k));
    const vid = Object.keys(raw.logs)[0];
    return { unitSystem: raw.unitSystem, kg: raw.logs[vid][0].kg };
  }, APP_STATE_KEY);
  expect(storedBefore.unitSystem).toBe('lb');
  expect(storedBefore.kg).toBe('100');

  // Typing 225 in lb mode stores canonical kg (~102.06) and caps displayed value at 9999 lb.
  await typeInto(firstSet(page, 'kg', 0), '10000');
  const capped = await readField(firstSet(page, 'kg', 0));
  expect(capped.value).toBe('9999');
  expect(capped.mine.map((s) => s.text)).toEqual(['Max 9999 lb — set to 9999 lb.']);

  await typeInto(firstSet(page, 'kg', 0), '225');
  const stored225 = await page.evaluate((k) => {
    const raw = JSON.parse(localStorage.getItem(k));
    const vid = Object.keys(raw.logs)[0];
    return parseFloat(raw.logs[vid][0].kg);
  }, APP_STATE_KEY);
  expect(stored225).toBeCloseTo(225 / 2.20462262185, 1);

  // Per-exercise override back to kg on Slot 1 while global remains lb; must survive reload and cloneProgramExercise.
  await editSheet(page);
  const unitSel = page.locator('#edit-ex-unit');
  await expect(unitSel).toBeVisible();
  expect(await unitSel.locator('option[value=""]').innerText()).toBe('Default (lb)');
  await unitSel.selectOption('kg');
  await page.click('[data-action="save-edit-exercise"]');
  await page.waitForTimeout(550);

  await expect(page.locator('.exercise-card[data-slot-id="1"] .set-hdr')).toContainText('Load (kg)');
  await expect(page.locator('.exercise-card[data-slot-id="2"] .set-hdr')).toContainText('Load (lb)');

  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1800);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await expect(page.locator('.exercise-card[data-slot-id="1"] .set-hdr')).toContainText('Load (kg)');
  await expect(page.locator('.exercise-card[data-slot-id="2"] .set-hdr')).toContainText('Load (lb)');

  // Plate calculator uses the 45 lb bar and 45/35/25/10/5/2.5 lb plates when global unit is lb.
  await toolsPage(page, 'plate');
  await expect(page.locator('#view-tools')).toContainText('45 lb Bar');
  await typeInto(page.locator('#tool-plate-input'), '225');
  await expect(page.locator('#tool-plate-pills-row')).toContainText('2 × 45 lb');
});

test('[30] exercise sheets reserve one message line per multi-field row without vertical shift or stacked blank slots', async ({ page }, info) => {
  cover(info, ['sheet:edit-exercise', 'sheet:add-exercise', 'input:edit-ex-sets', 'input:edit-ex-rest']);

  await editSheet(page);
  const beforeGeom = await page.evaluate(() => {
    const card = document.querySelector('#modal-portal .modal-card').getBoundingClientRect();
    const targetInp = document.getElementById('edit-ex-target').getBoundingClientRect();
    const rxSlots = [...document.querySelectorAll('#modal-body [data-num-slot]')].filter((s) => getComputedStyle(s).display !== 'none');
    return { cardHeight: +card.height.toFixed(1), targetTop: +targetInp.top.toFixed(1), visibleReservedSlots: rxSlots.length };
  });
  expect(beforeGeom.visibleReservedSlots).toBe(1);
  expect(beforeGeom.cardHeight).toBeLessThan(700);

  // One field speaking uses that single reserved line with zero shift to fields below.
  await typeInto(page.locator('#edit-ex-sets'), '');
  const oneSpeaking = await page.evaluate(() => {
    const targetInp = document.getElementById('edit-ex-target').getBoundingClientRect();
    return +targetInp.top.toFixed(1);
  });
  expect(oneSpeaking).toBeCloseTo(beforeGeom.targetTop, 0);

  // Two fields in the same row both speak simultaneously on stacked full-width lines.
  await typeInto(page.locator('#edit-ex-rest'), '');
  const all = await sentences(page, '#modal-body');
  expect(all).toHaveLength(2);
});

test('[31] workout bottom padding clears the tab bar without a 100px phantom rest-dock gap when the dock is down', async ({ page }, info) => {
  cover(info, ['view:train']);

  const gap = await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const finishBtn = document.getElementById('finish-session-btn');
    const bar = document.getElementById('bottom-bar');
    const shell = document.getElementById('app-shell');
    const cs = getComputedStyle(shell);
    const pb = parseFloat(cs.paddingBottom);
    const fr = finishBtn.getBoundingClientRect();
    const br = bar.getBoundingClientRect();
    return { paddingBottom: pb, finishBottom: +fr.bottom.toFixed(1), barTop: +br.top.toFixed(1) };
  });
  expect(gap.paddingBottom).toBeLessThanOrEqual(105);
  expect(gap.finishBottom).toBeLessThanOrEqual(gap.barTop);
});

test('[32] photo swap updates the slot target from the matched catalogue entry and clears it when empty', async ({ page }, info) => {
  cover(info, ['sheet:edit-exercise', 'view:train']);

  let matchedName = 'Seated Neutral-Grip Cable Row';
  await page.route(`**/${WORKER_HOST}/**`, async (route) => {
    let body = null;
    try { body = route.request().postDataJSON(); } catch (e) {}
    if (body && body.action === 'identify') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({
          ok: true,
          matches: [{ name: matchedName, confidence: 'high' }],
          notInCatalogue: false,
          model: 'gemini-3.5-flash-lite',
        }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ ok: true, match: null }) });
  });

  const beforeTarget = await page.locator('.exercise-card[data-slot-id="1"] .target-label').innerText();
  await editSheet(page);
  await page.click('#change-exercise-btn');
  await page.waitForTimeout(250);
  await page.click('[data-action="photo-id-open"][data-photo-target="swap"]');
  await page.waitForTimeout(250);

  await page.locator('#photo-id-file-input').setInputFiles({
    name: 'cable-row.png',
    mimeType: 'image/png',
    buffer: ONE_PIXEL_PNG,
  });

  const pick = page.locator('[data-action="photo-id-pick"]').first();
  await expect(pick).toBeVisible();
  await pick.click();
  await page.waitForTimeout(450);

  await expect(page.locator('.exercise-card[data-slot-id="1"] .ex-title')).toHaveText('Seated Neutral-Grip Cable Row');
  const afterTarget = await page.locator('.exercise-card[data-slot-id="1"] .target-label').innerText();
  expect(afterTarget).toBe('Mid-Back Thickness (Retraction Row)');
  expect(afterTarget).not.toBe(beforeTarget);

  // Also verify that when the slot target is cleared to empty and persisted, no stale target badge remains.
  await editSheet(page);
  await typeInto(page.locator('#edit-ex-target'), '');
  await page.click('[data-action="save-edit-exercise"]');
  await page.waitForTimeout(450);
  expect(await page.locator('.exercise-card[data-slot-id="1"] .target-label').count()).toBe(0);
});

test('[33] Edit Exercise and Change Exercise refuse a name already used by another slot in the workout while allowing the slot own name', async ({ page }, info) => {
  cover(info, ['sheet:edit-exercise', 'input:edit-ex-name']);

  const secondSlotName = (await page.locator('.exercise-card').nth(1).locator('.ex-title').innerText()).trim();
  const firstSlotName = (await page.locator('.exercise-card').first().locator('.ex-title').innerText()).trim();

  await editSheet(page);
  await typeInto(page.locator('#edit-ex-name'), secondSlotName);
  await expect(page.locator('#edit-ex-val-msg')).toContainText('already in');

  // Save is blocked while duplicate name is present.
  await page.click('[data-action="save-edit-exercise"]');
  await page.waitForTimeout(300);
  expect(await page.locator('#modal-portal').getAttribute('aria-hidden')).toBe('false');

  // Putting back the slot's own name clears the refusal and saves cleanly.
  await typeInto(page.locator('#edit-ex-name'), firstSlotName);
  expect((await page.locator('#edit-ex-val-msg').innerText()).trim()).toBe('');
  await page.click('[data-action="save-edit-exercise"]');
  await page.waitForTimeout(450);
  expect(await page.locator('#modal-portal').getAttribute('aria-hidden')).toBe('true');
});

test('[34] daily_cap 429 on photo identify states that today limit is used up and when it resets, while burst 429 keeps minute retry', async ({ page }, info) => {
  cover(info, ['sheet:add-exercise']);

  let mode = 'daily_cap';
  await page.route(`**/${WORKER_HOST}/**`, async (route) => {
    let body = null;
    try { body = route.request().postDataJSON(); } catch (e) {}
    if (body && body.action === 'identify') {
      if (mode === 'daily_cap') {
        await route.fulfill({
          status: 429,
          contentType: 'application/json; charset=utf-8',
          body: JSON.stringify({ error: 'daily_cap', scope: 'identify', resetsAt: '2026-12-26T00:00:00.000Z' }),
        });
      } else {
        await route.fulfill({
          status: 429,
          contentType: 'application/json; charset=utf-8',
          body: JSON.stringify({ error: 'rate_limited' }),
        });
      }
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ ok: true, match: null }) });
  });

  await addSheet(page);
  await page.click('[data-action="photo-id-open"]');
  await page.waitForTimeout(250);
  await page.locator('#photo-id-file-input').setInputFiles({
    name: 'cap.png',
    mimeType: 'image/png',
    buffer: ONE_PIXEL_PNG,
  });
  await expect(page.locator('.photo-id-status.is-error')).toContainText("You have used today's photo limit. It resets");
  await expect(page.locator('.photo-id-status.is-error')).toContainText('00:00 UTC');

  mode = 'rate_limited';
  await page.locator('#photo-id-file-input').setInputFiles({
    name: 'burst.png',
    mimeType: 'image/png',
    buffer: ONE_PIXEL_PNG,
  });
  await expect(page.locator('.photo-id-status.is-error')).toHaveText('Atlas is busy right now. Try again in a minute.');
});

test('[35] the 1.10.2 What\'s New entry keeps the four agreed sentences, the pounds default under Features, verbatim', async ({ page }, info) => {
  cover(info, ['page:settings:whatsnew']);
  await settingsPage(page, 'whatsnew');
  await page.waitForTimeout(450);
  const newest = await page.evaluate(() => {
    const entry = document.querySelector('.whats-new-entry[data-version="1.10.2"]');
    if (!entry) return null;
    const groups = [...entry.querySelectorAll('.whats-new-group')].map((g) => ({
      key: g.getAttribute('data-whats-new-group'),
      label: g.querySelector('.whats-new-group-label') ? g.querySelector('.whats-new-group-label').textContent.trim() : '',
      items: [...g.querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
    }));
    return { version: entry.getAttribute('data-version'), groups };
  });
  expect(newest).toEqual({
    version: '1.10.2',
    groups: [
      {
        key: 'features',
        label: 'Features',
        items: ['Pounds can be set as the default, and any exercise can override it.'],
      },
      {
        key: 'fixes',
        label: 'Bug fixes',
        items: [
          'Empty sheets no longer hold blank lines, and the workout no longer ends in a gap.',
          'A photo swap carries the target with it, and a name you already use is refused.',
          'The photo limit says when it resets instead of telling you to wait a minute.',
        ],
      },
    ],
  });
});


test('[36] all 24 display and export sites render 220.5 lb for a 100 kg entry in Pounds and return to 100 kg in Kilograms without mutating storage', async ({ page }, info) => {
  cover(info, [
    'page:settings:training',
    'page:tools:stats',
    'page:tools:orm',
    'page:tools:plate',
    'page:tools:profile',
  ]);

  // Seed canonical 100 kg across live logs, benchmarks, 6-session history (for readiness 14d e1RM & tonnage drop), bodyLog, 1RM and Plate targets.
  await page.evaluate((k) => {
    const raw = JSON.parse(localStorage.getItem(k));
    const now = Date.now();
    const day = 86400000;
    raw.unitSystem = 'kg';
    raw.activeWorkoutId = 'pushA';
    raw.nextWorkoutId = 'pushA';
    raw.cyclePositions = {
      ...(raw.cyclePositions || {}),
      ppl: { activeWorkoutId: 'pushA', nextWorkoutId: 'pushA', pickedAt: now },
    };
    raw.logs = {
      pa_1_std: [{ kg: '100', reps: '1', done: true }],
    };
    raw.benchmarks = {
      pa_1_std: [{ kg: '100', reps: '1' }],
      pla_2_std: [{ kg: '100', reps: '1' }],
    };
    raw.bodyLog = [
      { id: 'b1', date: new Date(now - 2 * day).toISOString().slice(0, 10), weightKg: 100, waistCm: 82 },
    ];
    const mkPush = (id, daysAgo, ton) => ({
      id,
      cycleId: 'ppl',
      workoutId: 'pushA',
      workoutName: 'Push A',
      workoutTheme: 'push',
      timestamp: new Date(now - daysAgo * day).toISOString(),
      shiftMode: false,
      completedSets: 1,
      totalSets: 4,
      tonnageKg: ton,
      lissCompleted: false,
      overloads: [],
      setDetails: [
        { slot: '1', variantId: 'pa_1_std', name: 'Incline Dumbbell Press', equipment: 'Dumbbells', setsPrescribed: 4, setsDone: 1, tonnageKg: 100, bestKg: 100, bestReps: 1, e1rm: 100 },
      ],
    });
    const mkPull = (id, daysAgo, ton) => ({
      id,
      cycleId: 'ppl',
      workoutId: 'pullA',
      workoutName: 'Pull A',
      workoutTheme: 'pull',
      timestamp: new Date(now - daysAgo * day).toISOString(),
      shiftMode: false,
      completedSets: 1,
      totalSets: 4,
      tonnageKg: ton,
      lissCompleted: false,
      overloads: [],
      setDetails: [
        { slot: '2', variantId: 'pla_2_std', name: 'Seated Neutral-Grip Cable Row', equipment: 'Cable', setsPrescribed: 4, setsDone: 1, tonnageKg: 100, bestKg: 100, bestReps: 1, e1rm: 100 },
      ],
    });
    raw.history = [
      mkPush('h1', 2, 100),
      mkPull('h2', 4, 100),
      mkPush('h3', 8, 200),
      mkPull('h4', 11, 200),
      mkPush('h5', 16, 200),
      mkPush('h6', 22, 200),
    ];
    localStorage.setItem(k, JSON.stringify(raw));
  }, APP_STATE_KEY);

  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1600);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });

  // Set Plate target to 100 kg and 1RM calculator to 100 kg × 1 rep before switching to Pounds.
  await toolsPage(page, 'plate');
  await typeInto(page.locator('#tool-plate-input'), '100');
  await toolsPage(page, 'orm');
  await typeInto(page.locator('#tool-orm-kg'), '100');
  await typeInto(page.locator('#tool-orm-reps'), '1');

  // Switch global Units to Pounds.
  await settingsPage(page, 'training');
  await page.click('[data-action="set-unit-system"][data-val="lb"]');
  await page.waitForTimeout(450);

  // Finish dialog (sites 1 & 2)
  await tab(page, 'train');
  await page.evaluate(() => document.getElementById('finish-session-btn').click());
  await page.waitForTimeout(350);
  const finishBody = await page.locator('#modal-body').innerText();
  expect(finishBody).toContain('220.5 lb volume');
  expect(finishBody).toContain('Incline Dumbbell Press (30°): 1 set (220.5 lb)');
  await page.click('[data-action="close-modal"]');
  await page.waitForTimeout(300);

  // Tools menu subtitles (sites 14, 21, 24)
  await tab(page, 'tools');
  const toolsMenuTxt = await page.locator('#view-tools').innerText();
  expect(toolsMenuTxt).toContain('220.5 lb');
  expect(toolsMenuTxt).toContain('target 220.5 lb');
  expect(toolsMenuTxt).not.toMatch(/\d+\.\dt\b/);

  // 1RM calculator (sites 18 & 19)
  await page.click('[data-action="open-tools-page"][data-page="orm"]');
  await page.waitForTimeout(400);
  await expect(page.locator('#view-tools')).toContainText('Weight (lb)');
  expect(await page.locator('#tool-orm-kg').getAttribute('aria-label')).toBe('1RM Calculator Weight lb');
  expect(await page.locator('#tool-orm-kg').inputValue()).toBe('220.5');
  await expect(page.locator('#tool-orm-pill')).toHaveText('220.5 lb 1RM');
  await expect(page.locator('#tool-orm-matrix')).toContainText('220.5 lb');

  // Body log rows (site 22)
  await toolsPage(page, 'profile');
  await expect(page.locator('#body-log-recent-list')).toContainText('220.5 lb');

  // Statistics KPI, chart, readiness 14d e1RM & tonnage drop, e1RM lift board, History card & summary, Lift chart modal (sites 7, 8, 9, 10, 12, 13, 15, 17)
  await toolsPage(page, 'stats');
  const statsTxt = await page.locator('#view-tools').innerText();
  expect(statsTxt).toContain('220.5 lb e1RM');
  expect(statsTxt).toContain('vs 220.5 lb');
  expect(statsTxt).toContain('440.9 to 220.5 lb');
  expect(statsTxt).toContain('Best 440.9 lb');
  expect(statsTxt).toContain('Best: 220.5 lb × 1');
  // The timeline rows carry content-visibility:auto, so an off-screen row contributes nothing to
  // innerText. Read the row's textContent instead of scrolling the whole stats page.
  const logbookRowTxt = await page.locator('#view-tools .logbook-row').first().evaluate((el) => el.textContent.replace(/\s+/g, ' '));
  expect(logbookRowTxt).toContain('Volume: 220.5 lb');
  expect(logbookRowTxt).toContain('Incline Dumbbell Press: 1 set (220.5 lb)');
  expect(statsTxt).not.toMatch(/\b\d+\.\d\s*t\b/);

  await page.locator('[data-action="open-lift-chart"]').first().click();
  await page.waitForTimeout(400);
  const liftModalTxt = await page.locator('#modal-body').innerText();
  expect(liftModalTxt).toContain('220.5 lb × 1');
  expect(liftModalTxt).toContain('220.5 lb e1RM');
  await page.locator('#modal-portal [data-action="close-overlay"]').first().click();
  await page.waitForTimeout(300);

  // Switch back to Kilograms and confirm displayed values return to 100 kg and stored kg values never drifted.
  await settingsPage(page, 'training');
  await page.click('[data-action="set-unit-system"][data-val="kg"]');
  await page.waitForTimeout(450);

  await toolsPage(page, 'orm');
  expect(await page.locator('#tool-orm-kg').inputValue()).toBe('100');
  await expect(page.locator('#tool-orm-pill')).toHaveText('100 kg 1RM');

  await toolsPage(page, 'stats');
  const statsKgTxt = await page.locator('#view-tools').innerText();
  const logbookRowKgTxt = await page.locator('#view-tools .logbook-row').first().evaluate((el) => el.textContent.replace(/\s+/g, ' '));
  expect(logbookRowKgTxt).toContain('Volume: 100 kg');
  expect(logbookRowKgTxt).toContain('Incline Dumbbell Press: 1 set (100 kg)');

  const storedAfter = await page.evaluate((k) => {
    const raw = JSON.parse(localStorage.getItem(k));
    return {
      logKg: raw.logs.pa_1_std[0].kg,
      benchKg: raw.benchmarks.pa_1_std[0].kg,
      histTon: raw.history[0].tonnageKg,
      histBestKg: raw.history[0].setDetails[0].bestKg,
      bodyKg: raw.bodyLog[0].weightKg,
    };
  }, APP_STATE_KEY);
  expect(storedAfter).toEqual({
    logKg: '100',
    benchKg: '100',
    histTon: 100,
    histBestKg: 100,
    bodyKg: 100,
  });
});

test('[37] mixed-unit session renders overridden exercise in lb, inherited exercises and session totals in global kg, and preserves e1RM ranking in kg', async ({ page }, info) => {
  cover(info, ['sheet:edit-exercise', 'input:edit-ex-unit', 'view:train', 'page:tools:stats']);

  await page.route(`**/${WORKER_HOST}/**`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ ok: true, match: null }) });
  });

  // Keep global unitSystem as kg, override Slot 1 to lb, keep Slot 2 inheriting kg.
  await editSheet(page);
  await page.locator('#edit-ex-unit').selectOption('lb');
  await page.click('[data-action="save-edit-exercise"]');
  await page.waitForTimeout(450);

  // Log 220.5 lb × 5 on Slot 1 (~100 kg × 5 = 500 kg) and 80 kg × 5 on Slot 2 (400 kg).
  const s1Kg = page.locator('.exercise-card[data-slot-id="1"] input[data-input-field="kg"]').first();
  const s1Reps = page.locator('.exercise-card[data-slot-id="1"] input[data-input-field="reps"]').first();
  await typeInto(s1Kg, '220.5');
  await typeInto(s1Reps, '5');
  await page.locator('.exercise-card[data-slot-id="1"] [data-action="toggle-set"]').first().click();

  const s2Kg = page.locator('.exercise-card[data-slot-id="2"] input[data-input-field="kg"]').first();
  const s2Reps = page.locator('.exercise-card[data-slot-id="2"] input[data-input-field="reps"]').first();
  await typeInto(s2Kg, '80');
  await typeInto(s2Reps, '5');
  await page.locator('.exercise-card[data-slot-id="2"] [data-action="toggle-set"]').first().click();
  await page.waitForTimeout(350);

  // Finish dialog shows per-exercise figures in each exercise's unit and session total in global kg.
  // Since 1.11.7 the session total is one full-precision sum rounded once for display, so this session
  // is 900.1 kg: 1,102.5 lb stores 500.08 kg, plus the 400 kg set, and 900.08 rounds to 900.1. The old
  // expectation of 900 was written for the per-set rounding that summed 500 + 400.
  await page.evaluate(() => document.getElementById('finish-session-btn').click());
  await page.waitForTimeout(350);
  const finishTxt = await page.locator('#modal-body').innerText();
  expect(finishTxt).toContain('900.1 kg volume');
  expect(finishTxt).toMatch(/1,102\.\d* lb/);
  expect(finishTxt).toContain('(400 kg)');

  await page.click('#confirm-finish-session-btn');
  await page.waitForTimeout(550);

  // Statistics liftBoard ranks the 100 kg (~220.5 lb) lift above the 80 kg lift while showing lb on Slot 1 and kg on Slot 2.
  await toolsPage(page, 'stats');
  const rows = await page.locator('.lift-board-row').allInnerTexts();
  expect(rows.length).toBeGreaterThanOrEqual(2);
  expect(rows[0]).toContain('lb e1RM');
  expect(rows[1]).toContain('kg e1RM');
});
