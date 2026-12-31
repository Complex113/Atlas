// 1.10.3 checks: body weight follows the display unit, the pound cap is a pound cap,
// the reserved message line never moves the sheet, the catalogue gap marker never reaches the
// screen, the density label names the active unit, and the bottom clearance stays the tab band.
import { test, expect } from '@playwright/test';
import { boot, cover, settingsPage, toolsPage, typeInto, APP_STATE_KEY } from './helpers/atlas.js';

const LB_PER_KG = 2.20462262185;

test.beforeEach(async ({ page }) => {
  await boot(page);
});

async function setUnits(page, unit) {
  await settingsPage(page, 'training');
  await page.click(`[data-action="set-unit-system"][data-val="${unit}"]`);
  await page.waitForTimeout(450);
}

async function deepestBottom(page) {
  return page.evaluate(() => {
    const shell = document.getElementById('app-shell');
    const bar = document.getElementById('bottom-bar');
    let maxB = -1;
    const walk = (el) => {
      for (const c of el.children) {
        const r = c.getBoundingClientRect();
        if (r.height > 0 && r.width > 0) {
          if (r.bottom > maxB) maxB = r.bottom;
          walk(c);
        }
      }
    };
    walk(shell);
    return { deepest: maxB, barTop: bar.getBoundingClientRect().top };
  });
}

test('[38] body weight is entered and read in the display unit, and stored in kilograms', async ({ page }, info) => {
  cover(info, ['page:tools:profile', 'input:body-weight-inp', 'page:settings:training']);

  await setUnits(page, 'lb');
  await toolsPage(page, 'profile');

  await expect(page.locator('label[for="body-weight-inp"]')).toHaveText('Weight (lb)');
  expect(await page.locator('#body-weight-inp').getAttribute('placeholder')).toBe('e.g. 181.9');
  expect(await page.locator('#body-weight-inp').getAttribute('data-unit')).toBe('lb');

  await typeInto(page.locator('#body-weight-inp'), '180');
  await page.click('#add-body-log-btn');
  await page.waitForTimeout(500);

  const lbEntry = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).bodyLog[0], APP_STATE_KEY);
  expect(Math.abs(lbEntry.weightKg - 180 / LB_PER_KG)).toBeLessThan(0.05);
  await expect(page.locator('#body-log-recent-list')).toContainText('180 lb');

  // back to kilograms: the reading shows in kg and re-saving it does not drift
  await setUnits(page, 'kg');
  await toolsPage(page, 'profile');
  await expect(page.locator('label[for="body-weight-inp"]')).toHaveText('Weight (kg)');
  const kgShown = parseFloat(await page.locator('#body-weight-inp').inputValue());
  expect(Math.abs(kgShown - lbEntry.weightKg)).toBeLessThan(0.02);
  await page.click('#add-body-log-btn');
  await page.waitForTimeout(500);
  const kgEntry = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).bodyLog[0], APP_STATE_KEY);
  expect(Math.abs(kgEntry.weightKg - lbEntry.weightKg)).toBeLessThan(0.02);
});

test('[39] the pound cap is a pound cap: 500 lb is a real weight, 900 lb is refused in pounds', async ({ page }, info) => {
  cover(info, ['page:tools:profile', 'input:body-weight-inp']);

  await setUnits(page, 'lb');
  await toolsPage(page, 'profile');

  await typeInto(page.locator('#body-weight-inp'), '500');
  await page.click('#add-body-log-btn');
  await page.waitForTimeout(500);
  const mid = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).bodyLog[0].weightKg, APP_STATE_KEY);
  expect(Math.abs(mid - 500 / LB_PER_KG)).toBeLessThan(0.2);
  await expect(page.locator('#body-log-recent-list')).toContainText('500 lb');

  await typeInto(page.locator('#body-weight-inp'), '900');
  await page.waitForTimeout(400);
  expect(await page.locator('#body-weight-inp').inputValue()).toBe('881.8');
  const pageTxt = await page.locator('#view-tools').evaluate((el) => el.textContent.replace(/\s+/g, ' '));
  expect(pageTxt).toContain('Max 881.8 lb');
});

test('[40] a message in the reserved line moves nothing above it', async ({ page }, info) => {
  cover(info, ['sheet:edit-exercise']);

  await page.evaluate(() => document.querySelector('.exercise-card [data-action="open-edit-exercise"]').click());
  await page.waitForTimeout(700);

  const geom = () => page.evaluate(() => {
    const card = document.querySelector('.modal-card');
    const labelTop = (t) => {
      const els = [...document.querySelectorAll('.modal-card label, .modal-card .add-ex-field-lbl')];
      const el = els.find((e) => (e.textContent || '').trim().toUpperCase().startsWith(t));
      return el ? Math.round(el.getBoundingClientRect().top * 10) / 10 : null;
    };
    return {
      cardTop: Math.round(card.getBoundingClientRect().top * 10) / 10,
      sets: labelTop('SETS'),
      target: labelTop('TARGET'),
    };
  });

  const before = await geom();
  const reps = page.locator('#edit-ex-reps');
  await reps.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await reps.type('0', { delay: 30 });
  await page.waitForTimeout(500);
  const after = await geom();

  await expect(page.locator('.modal-card')).toContainText('Min 1 rep');
  expect(after.cardTop).toBe(before.cardTop);
  expect(after.sets).toBe(before.sets);
  expect(after.target).toBe(before.target);
});

test('[41] the catalogue gap marker never reaches the screen', async ({ page }, info) => {
  cover(info, ['view:train', 'sheet:edit-exercise']);

  await page.evaluate((k) => {
    const raw = JSON.parse(localStorage.getItem(k));
    const day = raw.programs.ppl.days[0];
    day.exercises[0].target = 'Chest-Supported Row [GAP PATCH]';
    localStorage.setItem(k, JSON.stringify(raw));
  }, APP_STATE_KEY);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1800);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });

  const label = await page.locator('.exercise-card[data-slot-id="1"] .target-label').first().textContent();
  expect(label).toBe('Chest-Supported Row');
  expect(await page.locator('#view-train').evaluate((el) => el.textContent)).not.toContain('GAP PATCH');

  await page.evaluate(() => document.querySelector('.exercise-card [data-action="open-edit-exercise"]').click());
  await page.waitForTimeout(700);
  expect(await page.locator('#edit-ex-target').inputValue()).toBe('Chest-Supported Row');
});

test('[42] the density label names the unit in use', async ({ page }, info) => {
  cover(info, ['page:settings:training']);

  await settingsPage(page, 'training');
  await expect(page.locator('[data-action="set-density"][data-val="pro"]')).toHaveText('Pro Logger (kg × rep)');

  await page.click('[data-action="set-unit-system"][data-val="lb"]');
  await page.waitForTimeout(500);
  await expect(page.locator('[data-action="set-density"][data-val="pro"]')).toHaveText('Pro Logger (lb × rep)');

  await page.click('[data-action="set-unit-system"][data-val="kg"]');
  await page.waitForTimeout(500);
  await expect(page.locator('[data-action="set-density"][data-val="pro"]')).toHaveText('Pro Logger (kg × rep)');
});

test('[43] the workout ends just above the tab bar, and the dock still owns its own band', async ({ page }, info) => {
  cover(info, ['view:train']);

  for (const vh of [844, 780]) {
    await page.setViewportSize({ width: 390, height: vh });
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(400);
    const m = await deepestBottom(page);
    const gap = Math.round(m.barTop - m.deepest);
    expect(gap, `dock-down gap at ${vh}`).toBeGreaterThanOrEqual(8);
    expect(gap, `dock-down gap at ${vh}`).toBeLessThanOrEqual(12);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  // a tick now needs a value behind it, so log the set before ticking it
  const firstRow = page.locator('.set-row').first();
  const kgField = firstRow.locator('input[data-input-field="kg"]');
  const rpField = firstRow.locator('input[data-input-field="reps"]');
  if ((await kgField.inputValue()) === '') await kgField.fill('60');
  if ((await rpField.inputValue()) === '') await rpField.fill('5');
  await page.waitForTimeout(200);
  await firstRow.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(900);
  await expect(page.locator('#rest-dock')).toBeVisible();
  // The document stays the scroller while the dock is up, so the band it owns is measured
  // against the content itself: the deepest thing on the page ends above the dock, and the
  // last DONE control keeps its own tap.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(400);
  // measure the page's deepest content with the page parked at the end, before any scrolling
  const bottom = await page.evaluate(() => {
    const dockEl = document.getElementById('rest-dock');
    const shell = document.getElementById('app-shell');
    const bar = document.getElementById('bottom-bar');
    const d = dockEl.getBoundingClientRect();
    let maxB = -1;
    const walk = (el) => {
      for (const c of el.children) {
        const cr = c.getBoundingClientRect();
        if (cr.height > 0 && cr.width > 0) {
          if (cr.bottom > maxB) maxB = cr.bottom;
          walk(c);
        }
      }
    };
    walk(shell);
    return { dockTop: d.top, dockBottom: d.bottom, barTop: bar.getBoundingClientRect().top, deepest: maxB };
  });

  // and the last DONE control keeps its own tap once it is centred
  const up = await page.evaluate(() => {
    const dockEl = document.getElementById('rest-dock');
    const buttons = [].slice.call(document.querySelectorAll('[data-action="toggle-set"]'));
    const last = buttons[buttons.length - 1];
    if (last && last.scrollIntoView) last.scrollIntoView({ block: 'center' });
    const d = dockEl.getBoundingClientRect();
    const r = last.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      dockTop: d.top,
      lastBottom: r.bottom,
      hitIsButton: !!(hit && (hit === last || last.contains(hit) || hit.contains(last))),
    };
  });
  // the dock sits in its own band above the tab bar
  expect(bottom.dockBottom).toBeLessThanOrEqual(bottom.barTop);
  // and the page's deepest content ends above that band, so the dock owns it alone
  expect(bottom.deepest, 'deepest content under the dock band').toBeLessThanOrEqual(bottom.dockTop);
  expect(up.lastBottom).toBeLessThanOrEqual(up.dockTop);
  expect(up.hitIsButton).toBe(true);
});

test('[44] waist and height follow the unit in inches, and centimetres stay the stored value', async ({ page }, info) => {
  cover(info, ['page:tools:profile', 'input:body-waist-inp', 'input:profile-height-inp']);

  await setUnits(page, 'lb');
  await toolsPage(page, 'profile');

  await expect(page.locator('label[for="body-waist-inp"]')).toHaveText('Waist (in)');
  expect(await page.locator('#body-waist-inp').getAttribute('placeholder')).toBe('e.g. 33.1');
  await expect(page.locator('label[for="profile-height-inp"]')).toHaveText('Height (in)');
  expect(await page.locator('#profile-height-inp').getAttribute('placeholder')).toBe('e.g. 70.1');

  await typeInto(page.locator('#profile-height-inp'), '70');
  await page.waitForTimeout(300);
  const hCm = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).profile.heightCm, APP_STATE_KEY);
  expect(Math.abs(hCm - 70 * 2.54)).toBeLessThan(0.02);

  await typeInto(page.locator('#body-waist-inp'), '34');
  await page.click('#add-body-log-btn');
  await page.waitForTimeout(500);
  const waistCm = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).bodyLog[0].waistCm, APP_STATE_KEY);
  expect(Math.abs(waistCm - 34 * 2.54)).toBeLessThan(0.02);
  await expect(page.locator('#body-log-recent-list')).toContainText('34 in');

  // back to centimetres: same reading, and a re-save does not drift
  await setUnits(page, 'kg');
  await toolsPage(page, 'profile');
  await expect(page.locator('label[for="body-waist-inp"]')).toHaveText('Waist (cm)');
  const shownCm = parseFloat(await page.locator('#body-waist-inp').inputValue());
  expect(Math.abs(shownCm - waistCm)).toBeLessThan(0.02);
  await page.click('#add-body-log-btn');
  await page.waitForTimeout(500);
  const waistCm2 = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).bodyLog[0].waistCm, APP_STATE_KEY);
  expect(Math.abs(waistCm2 - waistCm)).toBeLessThan(0.02);

  // the inch cap refuses a value the centimetre cap would accept as inches
  await setUnits(page, 'lb');
  await toolsPage(page, 'profile');
  await typeInto(page.locator('#body-waist-inp'), '200');
  await page.waitForTimeout(400);
  expect(await page.locator('#body-waist-inp').inputValue()).toBe('118.1');
  const txt = await page.locator('#view-tools').evaluate((el) => el.textContent.replace(/\s+/g, ' '));
  expect(txt).toContain('118.1 in');
});
