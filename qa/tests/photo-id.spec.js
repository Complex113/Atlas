// Photo exercise identification checks (1.9.17): closed-set matching, empty state, and add-exercise prefill.
import { test, expect } from '@playwright/test';
import { boot, addSheet, cover } from './helpers/atlas.js';

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

// Valid 1x1 RGB PNG so FileReader + Image + <canvas> decode and downscale cleanly in Chromium.
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64'
);

async function stubCoachEndpoint(page, identifyReply) {
  const identifyBodies = [];
  await page.route(`**/${WORKER_HOST}/**`, async (route) => {
    let body = null;
    try {
      body = route.request().postDataJSON();
    } catch (e) {
      body = null;
    }
    if (body && body.action === 'identify') {
      identifyBodies.push(body);
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(identifyReply),
      });
      return;
    }
    if (body && body.action === 'media') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ ok: true, match: null }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({ ok: true }),
    });
  });
  return identifyBodies;
}

test.beforeEach(async ({ page }) => {
  await boot(page);
});

test('[21] photo-id entry opens from Add Exercise and closes cleanly without saving', async ({ page }, info) => {
  cover(info, ['sheet:add-exercise', 'view:train']);
  const cardsBefore = await page.locator('.exercise-card').count();

  await addSheet(page);
  const openBtn = page.locator('[data-action="photo-id-open"]');
  await expect(openBtn).toBeVisible();
  expect((await openBtn.innerText()).trim()).toBe('Identify from a photo');
  expect((await page.locator('.add-ex-photo-caption').innerText()).trim()).toBe(
    'Photograph the machine and pick from the catalogue.'
  );

  await openBtn.click();
  await page.waitForTimeout(350);

  await expect(page.locator('#modal-header h2')).toHaveText('Identify Exercise');
  await expect(page.locator('[data-action="photo-id-capture"]')).toBeVisible();
  expect((await page.locator('[data-action="photo-id-capture"]').innerText()).trim()).toBe('Take a photo');
  expect(await page.locator('#photo-id-file-input').count()).toBe(1);

  await page.locator('#modal-header .glass-close-btn').click();
  await page.waitForTimeout(400);
  expect(await page.locator('#modal-portal').getAttribute('aria-hidden')).toBe('true');
  expect(await page.locator('.exercise-card').count()).toBe(cardsBefore);
});

test('[22] closed-set match renders real catalogue cards and silently drops unknown names', async ({ page }, info) => {
  cover(info, ['sheet:add-exercise']);
  const calls = await stubCoachEndpoint(page, {
    ok: true,
    matches: [
      { name: 'Incline Machine Chest Press', confidence: 'high' },
      { name: 'Definitely Not A Real Atlas Lift', confidence: 'high' },
      { name: 'Converging Chest Press', confidence: 'medium' },
    ],
    notInCatalogue: false,
    model: 'gemini-3.5-flash-lite',
  });

  await addSheet(page);
  await page.click('[data-action="photo-id-open"]');
  await page.waitForTimeout(250);

  await page.locator('#photo-id-file-input').setInputFiles({
    name: 'chest-press.png',
    mimeType: 'image/png',
    buffer: ONE_PIXEL_PNG,
  });

  await expect(page.locator('[data-action="photo-id-pick"]')).toHaveCount(2);
  expect(calls.length).toBe(1);
  expect(calls[0].action).toBe('identify');
  expect(Array.isArray(calls[0].names)).toBe(true);
  expect(calls[0].names.length).toBeGreaterThan(300);
  expect(calls[0].names.length).toBeLessThanOrEqual(400);
  expect(typeof calls[0].image).toBe('string');
  expect(calls[0].image.startsWith('data:')).toBe(false);

  await expect(page.locator('#photo-id-preview')).toBeVisible();
  const cardTitles = await page.locator('.photo-id-card-title').allInnerTexts();
  expect(cardTitles.map((t) => t.trim())).toEqual([
    'Incline Machine Chest Press',
    'Converging Chest Press',
  ]);
  expect(await page.locator('#modal-body').innerText()).not.toContain('Definitely Not A Real Atlas Lift');
  expect(await page.locator('.photo-id-card .coach-inst-card, .photo-id-card .coach-media-card').count()).toBe(2);
});

test('[23] not-in-catalogue reply shows the empty state below the preview and returns to blank manual entry', async ({ page }, info) => {
  cover(info, ['sheet:add-exercise', 'input:add-ex-name']);
  await stubCoachEndpoint(page, {
    ok: true,
    matches: [],
    notInCatalogue: true,
    model: 'gemini-3.5-flash-lite',
  });

  await addSheet(page);
  await page.click('[data-action="photo-id-open"]');
  await page.waitForTimeout(250);

  await page.locator('#photo-id-file-input').setInputFiles({
    name: 'unknown-machine.png',
    mimeType: 'image/png',
    buffer: ONE_PIXEL_PNG,
  });

  const emptyBox = page.locator('.photo-id-empty-box');
  await expect(emptyBox).toBeVisible();
  expect(await page.locator('[data-action="photo-id-pick"]').count()).toBe(0);
  expect((await page.locator('.photo-id-empty-main').innerText()).trim()).toBe(
    'Nothing in the catalogue matches that machine.'
  );
  expect((await page.locator('.photo-id-empty-sub').innerText()).trim()).toBe('Add it by hand instead.');

  const layout = await page.evaluate(() => {
    const prev = document.getElementById('photo-id-preview').getBoundingClientRect();
    const box = document.querySelector('.photo-id-empty-box').getBoundingClientRect();
    const stack = document.querySelector('.photo-id-stack').getBoundingClientRect();
    return {
      previewBottom: +prev.bottom.toFixed(1),
      boxTop: +box.top.toFixed(1),
      boxLeft: +box.left.toFixed(1),
      boxWidth: +box.width.toFixed(1),
      stackLeft: +stack.left.toFixed(1),
      stackWidth: +stack.width.toFixed(1),
    };
  });
  expect(layout.boxTop).toBeGreaterThanOrEqual(layout.previewBottom);
  expect(layout.boxLeft).toBeCloseTo(layout.stackLeft, 0);
  expect(layout.boxWidth).toBeCloseTo(layout.stackWidth, 0);

  await page.click('[data-action="photo-id-manual"]');
  await page.waitForTimeout(350);
  await expect(page.locator('#modal-header h2')).toHaveText('Add Extra Exercise');
  expect(await page.locator('#add-ex-name').inputValue()).toBe('');
});

test('[24] picking a matched card prefills Add Exercise without saving until Add Exercise is pressed', async ({ page }, info) => {
  cover(info, [
    'sheet:add-exercise',
    'input:add-ex-name',
    'input:add-ex-equip',
    'input:add-ex-sets',
    'input:add-ex-reps',
    'input:add-ex-rest',
    'input:add-ex-rir',
    'input:add-ex-note',
    'view:train',
  ]);
  await stubCoachEndpoint(page, {
    ok: true,
    matches: [{ name: 'Converging Chest Press', confidence: 'high' }],
    notInCatalogue: false,
    model: 'gemini-3.5-flash-lite',
  });

  const beforeCount = await page.locator('.exercise-card').count();

  await addSheet(page);
  await page.click('[data-action="photo-id-open"]');
  await page.waitForTimeout(250);

  await page.locator('#photo-id-file-input').setInputFiles({
    name: 'converging-press.png',
    mimeType: 'image/png',
    buffer: ONE_PIXEL_PNG,
  });

  const card = page.locator('[data-action="photo-id-pick"]').first();
  await expect(card).toBeVisible();
  await card.click();
  await page.waitForTimeout(350);

  // Tapping the card only fills the form; nothing is committed to the workout yet.
  await expect(page.locator('#modal-header h2')).toHaveText('Add Extra Exercise');
  expect(await page.locator('.exercise-card').count()).toBe(beforeCount);
  expect(await page.locator('#add-ex-name').inputValue()).toBe('Converging Chest Press');
  expect(await page.locator('#add-ex-equip').inputValue()).toBe('Machine');
  expect(await page.locator('#add-ex-reps').inputValue()).toBe('8–10');
  expect(await page.locator('#add-ex-sets').inputValue()).toBe('3');
  expect(await page.locator('#add-ex-rest').inputValue()).toBe('90');
  expect(await page.locator('#add-ex-rir').inputValue()).toBe('1–2 RIR');
  expect((await page.locator('#add-ex-note').inputValue()).length).toBeGreaterThan(10);

  // Pressing Add Exercise commits the new slot to today's workout.
  await page.click('[data-action="confirm-add-exercise"]');
  await page.waitForTimeout(450);
  expect(await page.locator('#modal-portal').getAttribute('aria-hidden')).toBe('true');
  expect(await page.locator('.exercise-card').count()).toBe(beforeCount + 1);
  expect(await page.locator('#view-train').innerText()).toContain('Converging Chest Press');
});

test('[25] picking a card that is already in the workout lands in the duplicate state at once', async ({ page }, info) => {
  cover(info, ['sheet:add-exercise', 'view:train']);
  await stubCoachEndpoint(page, {
    ok: true,
    matches: [{ name: 'Converging Chest Press', confidence: 'high' }],
    notInCatalogue: false,
    model: 'gemini-3.5-flash-lite',
  });

  const beforeCount = await page.locator('.exercise-card').count();

  // Put the exercise in the day first, by hand.
  await addSheet(page);
  await page.fill('#add-ex-name', 'Converging Chest Press');
  await page.waitForTimeout(200);
  await page.click('[data-action="confirm-add-exercise"]');
  await page.waitForTimeout(500);
  expect(await page.locator('.exercise-card').count()).toBe(beforeCount + 1);

  // Now pick the same exercise from a photo match.
  await addSheet(page);
  await page.click('[data-action="photo-id-open"]');
  await page.waitForTimeout(250);
  await page.locator('#photo-id-file-input').setInputFiles({
    name: 'converging-press-again.png',
    mimeType: 'image/png',
    buffer: ONE_PIXEL_PNG,
  });
  const card = page.locator('[data-action="photo-id-pick"]').first();
  await expect(card).toBeVisible();
  await card.click();
  await page.waitForTimeout(400);

  // The duplicate state is already on screen: banner up and the primary button says Add Anyway.
  await expect(page.locator('#add-ex-dup-warning')).toBeVisible();
  const confirm = page.locator('#confirm-add-exercise-btn');
  expect((await confirm.innerText()).trim()).toBe('Add Anyway');
  expect(await page.locator('.exercise-card').count()).toBe(beforeCount + 1);

  // One tap adds exactly one, and nothing is left waiting for a second tap.
  await confirm.click();
  await page.waitForTimeout(500);
  expect(await page.locator('#modal-portal').getAttribute('aria-hidden')).toBe('true');
  expect(await page.locator('.exercise-card').count()).toBe(beforeCount + 2);
});
