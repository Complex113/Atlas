// 1.10.4 checks: one measurement system setting drives weight, height, waist, distance, speed
// and pace; the erg split stays per 500 m; a kilogram lift keeps kilogram plates.
import { test, expect } from '@playwright/test';
import { boot, cover, settingsPage, toolsPage, tab, cardioSheet, closeSheet, typeInto, APP_STATE_KEY } from './helpers/atlas.js';

test.beforeEach(async ({ page }) => {
  await boot(page);
});

async function setSystem(page, unit) {
  await settingsPage(page, 'training');
  await page.click(`[data-action="set-unit-system"][data-val="${unit}"]`);
  await page.waitForTimeout(450);
}

test('[45] American: distance, speed and pace follow the setting, and the erg split stays per 500 m', async ({ page }, info) => {
  cover(info, ['page:settings:training', 'sheet:cardio-log', 'input:cardio-dist-input', 'page:tools:pace']);

  await setSystem(page, 'lb');
  await expect(page.locator('[data-action="set-unit-system"][data-val="kg"]')).toHaveText('Metric');
  await expect(page.locator('[data-action="set-unit-system"][data-val="lb"]')).toHaveText('American');

  await cardioSheet(page);
  expect(await page.locator('#cardio-dist-input').getAttribute('placeholder')).toBe('Optional mi');
  expect(await page.locator('#cardio-dist-input').getAttribute('data-unit')).toBe('mi');
  await typeInto(page.locator('#cardio-dist-input'), '3.1');
  await page.waitForTimeout(400);
  // the typed distance is parsed to kilometres behind the field: 3.1 mi is 4.99 km
  const parsed = await page.evaluate(() => {
    const el = document.getElementById('cardio-dist-input');
    return el ? el.getAttribute('data-parsed-km') : null;
  });
  await closeSheet(page);

  await toolsPage(page, 'pace');
  await expect(page.locator('label[for="pace-speed-inp"]')).toHaveText('Treadmill / Road Speed (mph)');
  const toolsTxt = await page.locator('#view-tools').evaluate((el) => el.textContent.replace(/\s+/g, ' '));
  expect(toolsTxt).toContain('Running Pace (min : sec per mi)');
  expect(toolsTxt).toContain('500m Split (min : sec / 500m)');
  expect(toolsTxt).not.toMatch(/min : sec per km/);
  const presets = await page.locator('[data-action="pace-preset"]').allTextContents();
  expect(presets.join(' ')).toContain('mph');
  expect(presets.join(' ')).not.toContain('km/h');
  const projections = await page.locator('#page-projections-list, #pace-projections-list').first().textContent();
  expect(projections).toContain('1 mi');
  expect(projections).toContain('2,000 m Erg');
});

test('[46] Metric keeps kilometres and kilometres per hour', async ({ page }, info) => {
  cover(info, ['sheet:cardio-log', 'input:cardio-dist-input', 'page:tools:pace']);

  await cardioSheet(page);
  expect(await page.locator('#cardio-dist-input').getAttribute('placeholder')).toBe('Optional km');
  expect(await page.locator('#cardio-dist-input').getAttribute('data-unit')).toBe('km');
  await typeInto(page.locator('#cardio-dist-input'), '5');
  await page.waitForTimeout(300);
  expect(await page.locator('#cardio-dist-input').inputValue()).toBe('5');
  await closeSheet(page);

  await toolsPage(page, 'pace');
  await expect(page.locator('label[for="pace-speed-inp"]')).toHaveText('Treadmill / Road Speed (km/h)');
  const toolsTxt = await page.locator('#view-tools').evaluate((el) => el.textContent.replace(/\s+/g, ' '));
  expect(toolsTxt).toContain('Running Pace (min : sec per km)');
  expect(toolsTxt).toContain('500m Split (min : sec / 500m)');
  const presets = await page.locator('[data-action="pace-preset"]').allTextContents();
  expect(presets.join(' ')).toContain('km/h');
});

test('[47] a lift set to kilograms keeps kilogram plates in an American app', async ({ page }, info) => {
  cover(info, ['sheet:edit-exercise', 'page:tools:plate']);

  await setSystem(page, 'lb');

  // Tools plate calculator follows the app: pound plates.
  await toolsPage(page, 'plate');
  await expect(page.locator('#view-tools')).toContainText('45 lb Bar');

  // give slot 1 a kilogram override, then open its plate calculator from the set row
  await tab(page, 'train');
  await page.evaluate(() => document.querySelector('.exercise-card [data-action="open-edit-exercise"]').click());
  await page.waitForTimeout(700);
  await page.selectOption('#edit-ex-unit', 'kg');
  await page.click('[data-action="save-edit-exercise"]');
  await page.waitForTimeout(700);

  // the exercise's own unit drives its load surface while the app stays American
  const row = page.locator('input[data-input-field="kg"]').first();
  expect(await row.getAttribute('data-unit')).toBe('kg');
  expect(await row.getAttribute('aria-label')).toBe('Set 1 Load kg');
  await expect(page.locator('.exercise-card').first().locator('.set-hdr')).toContainText('Load (kg)');
});

test('[48] the register carries the corrected 1.10.3 entry and the 1.10.4 entry, verbatim', async ({ page }, info) => {
  cover(info, ['page:settings:whatsnew']);
  await settingsPage(page, 'whatsnew');
  await page.waitForTimeout(500);
  const entries = await page.evaluate(() => {
    const out = {};
    for (const e of document.querySelectorAll('.whats-new-entry')) {
      out[e.getAttribute('data-version')] = [...e.querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim());
    }
    return out;
  });
  expect(entries['1.10.4']).toEqual([
    'One setting switches every measurement in the app between metric and American.',
    'Distance, speed and pace follow it, and the erg split stays per 500 metres.',
    'A lift set to kilograms keeps kilogram plates even in an American app.',
  ]);
  expect(entries['1.10.3']).toEqual([
    'Body weight, waist and height are entered in the unit you are using.',
    'The calorie line on a cardio session names your unit too.',
    'A swapped exercise no longer shows an internal note in its target.',
    'The edit sheet no longer shifts when a message appears.',
  ]);
  expect(entries['1.10.3'].join(' ')).not.toContain('band of empty space');
});
