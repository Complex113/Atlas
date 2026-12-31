// 1.10.5 checks: the register keeps features and fixes apart, a distance typed in miles is
// stored in kilometres, and every hint that names a unit follows the measurement system.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { boot, cover, settingsPage, toolsPage, tab, typeInto, APP_STATE_KEY } from './helpers/atlas.js';

const HTML = fs.readFileSync(new URL('../../app.js', import.meta.url), 'utf8');

/** Read the quoted strings of the array that starts at `start` (an opening bracket). */
function readStringArray(src, start) {
  const items = [];
  let i = start + 1;
  let inStr = false;
  let quote = '';
  let esc = false;
  let cur = '';
  for (; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (esc) { cur += c; esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === quote) { items.push(cur); cur = ''; inStr = false; continue; }
      cur += c;
      continue;
    }
    if (c === '"' || c === "'") { inStr = true; quote = c; continue; }
    if (c === ']') break;
  }
  return items;
}

/** Every WHATS_NEW entry as { version, groups: [{ key, items }] }, in source order. */
function registerFromSource(html) {
  const block = html.slice(html.indexOf('var WHATS_NEW = ['));
  const entries = [];
  let i = block.indexOf('{ version: "');
  while (i !== -1) {
    let j = i + 1;
    let depth = 1;
    let inStr = false;
    let quote = '';
    let esc = false;
    for (; j < block.length; j++) {
      const c = block[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === quote) inStr = false;
        continue;
      }
      if (c === '"' || c === "'") { inStr = true; quote = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) break; }
    }
    const obj = block.slice(i, j + 1);
    const version = (obj.match(/version:\s*"([^"]+)"/) || [])[1];
    const groups = [];
    for (const key of ['features', 'fixes']) {
      const at = obj.indexOf(key + ': [');
      if (at === -1) continue;
      const items = readStringArray(obj, obj.indexOf('[', at));
      // An empty array carries no category: the renderer never draws a group with no items
      // (this same check requires items.length > 0 for every drawn group), so the source
      // must not ask for one either.
      if (!items.length) continue;
      groups.push({ key, items });
    }
    entries.push({ version, groups });
    i = block.indexOf('{ version: "', j);
  }
  return entries;
}

const domRegister = (page) => page.evaluate(() => [...document.querySelectorAll('.whats-new-entry')].map((e) => ({
  version: e.getAttribute('data-version'),
  groups: [...e.querySelectorAll('.whats-new-group')].map((g) => ({
    key: g.getAttribute('data-whats-new-group'),
    label: g.querySelector('.whats-new-group-label') ? g.querySelector('.whats-new-group-label').textContent.trim() : '',
    items: [...g.querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
  })),
})));

const sessions = (page) => page.evaluate(() => {
  const st = JSON.parse(localStorage.getItem('ppl_ab_recomp_state_v8') || '{}');
  return (st.cardio || []).map((c) => ({ name: c.name, distanceKm: c.distanceKm, minutes: c.minutes }));
});

async function setSystem(page, unit) {
  await settingsPage(page, 'training');
  await page.click(`[data-action="set-unit-system"][data-val="${unit}"]`);
  await page.waitForTimeout(450);
}

/** Start a cardio session, type minutes and a distance, and save it. */
async function logCardio(page, { minutes, distance }) {
  await tab(page, 'cardio');
  await page.locator('[data-action="open-cardio-log"]').first().click();
  await page.waitForTimeout(700);
  const toggle = page.locator('[data-action="cardio-toggle-details"]');
  if (await toggle.count()) {
    const open = await page.locator('#cardio-dist-input').count();
    if (!open) { await toggle.click(); await page.waitForTimeout(400); }
  }
  await typeInto(page.locator('#cardio-min-input'), String(minutes));
  await typeInto(page.locator('#cardio-dist-input'), String(distance));
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelector('[data-action="save-cardio-session"]').click());
  await page.waitForTimeout(1800);
}

/** Open the newest saved session in the edit sheet and read the distance field. */
async function distanceFieldOfNewest(page) {
  await tab(page, 'cardio');
  await page.click('#cardio-history-open-row');
  await page.waitForTimeout(1200);
  await page.locator('[data-action="edit-cardio-session"]').first().click();
  await page.waitForTimeout(1000);
  if (!(await page.locator('#cardio-dist-input').count())) {
    await page.locator('[data-action="cardio-toggle-details"]').click();
    await page.waitForTimeout(400);
  }
  return page.locator('#cardio-dist-input').inputValue();
}

test.beforeEach(async ({ page }) => {
  await boot(page);
});

test('[49] the register renders exactly the features and fixes the page carries, in source order', async ({ page }, info) => {
  cover(info, ['page:settings:whatsnew']);
  const source = registerFromSource(HTML);
  expect(source.length).toBeGreaterThan(5);
  await settingsPage(page, 'whatsnew');
  await page.waitForTimeout(500);
  const dom = await domRegister(page);
  expect(dom.map((e) => e.version)).toEqual(source.map((e) => e.version));
  for (let i = 0; i < source.length; i++) {
    // no category the page carries may be dropped by the renderer, and none may move
    expect(dom[i].groups.map((g) => g.key), `groups for ${source[i].version}`).toEqual(source[i].groups.map((g) => g.key));
    expect(dom[i].groups.map((g) => g.items), `items for ${source[i].version}`).toEqual(source[i].groups.map((g) => g.items));
    for (const g of dom[i].groups) {
      expect(g.label, `label for ${source[i].version}/${g.key}`).toBe(g.key === 'features' ? 'Features' : 'Bug fixes');
      expect(g.items.length, `items in ${source[i].version}/${g.key}`).toBeGreaterThan(0);
    }
    if (dom[i].groups.length === 2) expect(dom[i].groups[0].key, `order for ${source[i].version}`).toBe('features');
  }
  const appVersion = await page.evaluate(() => document.querySelector('meta[name="app-version"]').getAttribute('content'));
  expect(dom[0].version).toBe(appVersion);
  // the four entries that carried features before 1.10.0 still carry them
  for (const v of ['1.8', '1.7', '1.6.2', '1.6']) {
    expect(dom.find((e) => e.version === v).groups.map((g) => g.key), v).toEqual(['features', 'fixes']);
  }
});

test('[50] a distance typed in miles is stored in kilometres and reads back in either unit', async ({ page }, info) => {
  cover(info, ['sheet:cardio-log', 'input:cardio-dist-input', 'page:settings:training']);
  await setSystem(page, 'lb');
  await tab(page, 'cardio');
  await page.locator('[data-action="open-cardio-log"]').first().click();
  await page.waitForTimeout(700);
  await page.locator('[data-action="cardio-toggle-details"]').click();
  await page.waitForTimeout(400);
  expect(await page.locator('label[for="cardio-dist-input"]').textContent()).toBe('Distance (mi, optional)');
  expect(await page.locator('#cardio-dist-input').getAttribute('placeholder')).toBe('Optional mi');
  await typeInto(page.locator('#cardio-min-input'), '5');
  await typeInto(page.locator('#cardio-dist-input'), '3.1');
  await page.waitForTimeout(250);
  expect(await page.locator('#cardio-dist-input').inputValue()).toBe('3.1');
  await page.evaluate(() => document.querySelector('[data-action="save-cardio-session"]').click());
  await page.waitForTimeout(1000);

  const stored = await sessions(page);
  expect(stored.length).toBe(1);
  expect(stored[0].distanceKm).toBe(4.989);

  await setSystem(page, 'kg');
  expect(await distanceFieldOfNewest(page)).toBe('4.99');
});

test('[51] five kilometres typed in Metric stores five and shows 3.11 mi in American', async ({ page }, info) => {
  cover(info, ['sheet:cardio-log', 'input:cardio-dist-input']);
  await logCardio(page, { minutes: 6, distance: 5 });
  const stored = await sessions(page);
  expect(stored[0].distanceKm).toBe(5);

  await setSystem(page, 'lb');
  await tab(page, 'cardio');
  await page.click('#cardio-history-open-row');
  await page.waitForTimeout(700);
  const row = await page.locator('.cardio-session-row').first().textContent();
  expect(row.replace(/\s+/g, ' ')).toContain('3.11 mi');
  expect(await distanceFieldOfNewest(page)).toBe('3.11');
});

test('[52] a distance entered in American re-saves in Metric without drift', async ({ page }, info) => {
  cover(info, ['sheet:cardio-log', 'input:cardio-dist-input']);
  await setSystem(page, 'lb');
  await logCardio(page, { minutes: 7, distance: 3.1 });
  expect((await sessions(page))[0].distanceKm).toBe(4.989);

  await setSystem(page, 'kg');
  const field = await distanceFieldOfNewest(page);
  expect(field).toBe('4.99');
  await page.evaluate(() => document.querySelector('[data-action="save-cardio-session"]').click());
  await page.waitForTimeout(1800);
  const after = await sessions(page);
  expect(after.length).toBe(1);
  // re-saving the value it shows keeps the distance; it must not convert twice
  expect(after[0].distanceKm).toBe(4.989);
});

test('[53] the Tools pace subtitle and the erg sentence name the unit you are using', async ({ page }, info) => {
  cover(info, ['page:tools:menu', 'page:tools:pace', 'page:settings:training']);
  await setSystem(page, 'lb');
  await tab(page, 'tools');
  await page.waitForTimeout(600);
  const menu = await page.evaluate(() => {
    const row = [...document.querySelectorAll('#view-tools button')].find((b) => /Pace/i.test(b.textContent || ''));
    return row ? row.textContent.replace(/\s+/g, ' ').trim() : '';
  });
  expect(menu).toContain('mph');
  expect(menu).not.toContain('km/h');

  await toolsPage(page, 'pace');
  const body = await page.locator('#view-tools').evaluate((el) => el.textContent.replace(/\s+/g, ' '));
  expect(body).toContain('1 mi running pace');
  expect(body).not.toContain('1 km running pace');

  await setSystem(page, 'kg');
  await toolsPage(page, 'pace');
  const bodyKg = await page.locator('#view-tools').evaluate((el) => el.textContent.replace(/\s+/g, ' '));
  expect(bodyKg).toContain('1 km running pace');
  expect(bodyKg).not.toContain('1 mi running pace');
});
