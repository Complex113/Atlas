// 1.10.1 checks: the generated cue follows its sets, a hand-written cue is left alone,
// and the rest dock can never sit over a set's DONE control.
import { test, expect } from '@playwright/test';
import { boot, cover, settingsPage } from './helpers/atlas.js';

async function addCustom(page, name) {
  await page.evaluate(() => document.querySelector('[data-action="open-add-exercise"]').click());
  await page.waitForTimeout(700);
  await page.fill('#add-ex-name', name);
  await page.fill('#add-ex-sets', '3');
  await page.fill('#add-ex-reps', '10-12');
  await page.fill('#add-ex-rir', '1-2');
  await page.waitForTimeout(150);
  await page.click('[data-action="confirm-add-exercise"]');
  await page.waitForTimeout(600);
}

async function openLastEdit(page) {
  await page.evaluate(() => {
    const cards = [].slice.call(document.querySelectorAll('[data-action="open-edit-exercise"]'));
    cards[cards.length - 1].click();
  });
  await page.waitForTimeout(700);
}

async function setField(page, sel, value) {
  await page.fill(sel, value);
  await page.waitForTimeout(200);
}

async function saveEdit(page) {
  await page.click('[data-action="save-edit-exercise"]');
  await page.waitForTimeout(700);
}

test.beforeEach(async ({ page }) => {
  await boot(page);
});

test('[26] a generated cue follows the sets it describes, and a hand-written cue is left alone', async ({ page }, info) => {
  cover(info, ['sheet:add-exercise', 'sheet:edit-exercise', 'view:train']);

  await addCustom(page, 'Zercher Carry');
  await expect(page.locator('#view-train')).toContainText('Added Push exercise • 3 × 10–12 (1–2 RIR).');

  await openLastEdit(page);
  await setField(page, '#edit-ex-sets', '4');
  await saveEdit(page);
  await expect(page.locator('#view-train')).toContainText('Added Push exercise • 4 × 10–12 (1–2 RIR).');
  await expect(page.locator('#view-train')).not.toContainText('Added Push exercise • 3 × 10–12');

  // A cue the user writes is theirs: changing the sets must not rewrite it.
  await openLastEdit(page);
  await setField(page, '#edit-ex-cue', 'Chest tall, slow down.');
  await saveEdit(page);
  await openLastEdit(page);
  await setField(page, '#edit-ex-sets', '5');
  await saveEdit(page);
  await expect(page.locator('#view-train')).toContainText('Chest tall, slow down.');
  await expect(page.locator('#view-train')).not.toContainText('Added Push exercise • 5 × 10–12');
});

test('[27] the rest dock never sits over a set DONE control', async ({ page }, info) => {
  cover(info, ['view:train', 'flow:set-check']);

  // a tick now needs a value behind it, so log the set before ticking it
  const row0 = page.locator('.set-row').first();
  const kg0 = row0.locator('input[data-input-field="kg"]');
  const rp0 = row0.locator('input[data-input-field="reps"]');
  if ((await kg0.inputValue()) === '') await kg0.fill('60');
  if ((await rp0.inputValue()) === '') await rp0.fill('5');
  await page.waitForTimeout(200);
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(900);

  const dock = page.locator('#rest-dock');
  await expect(dock).toBeVisible();
  const expand = dock.locator('[data-action="rest-expand"]');
  if (await expand.count()) {
    await expand.first().click();
    await page.waitForTimeout(600);
  }

  // Bring a DONE control to the lowest reachable point of the scrolling box and measure it there.
  await page.evaluate(() => {
    const sh = document.getElementById('app-shell');
    if (sh) sh.scrollTop = 0;
  });
  await page.waitForTimeout(300);

  const geom = await page.evaluate(() => {
    const sh = document.getElementById('app-shell');
    const buttons = [].slice.call(document.querySelectorAll('[data-action="toggle-set"]'));
    const target = buttons[buttons.length > 1 ? 1 : 0];
    if (target && target.scrollIntoView) target.scrollIntoView({ block: 'center' });
    const d = document.getElementById('rest-dock').getBoundingClientRect();
    const sr = sh.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const dockEl = document.getElementById('rest-dock');
    return {
      dockTop: d.top,
      shellBottom: sr.bottom,
      btn: { top: r.top, bottom: r.bottom },
      insideShell: r.top >= sr.top - 1 && r.bottom <= sr.bottom + 1,
      stolenByDock: !!(hit && dockEl && dockEl.contains(hit)),
      hitIsButton: !!(hit && (hit === target || target.contains(hit) || hit.contains(target))),
    };
  });

  // the scrolling box ends above the dock band, so no row can enter it
  expect(geom.shellBottom).toBeLessThanOrEqual(geom.dockTop);
  // and the row that is on screen is fully inside that box and keeps its own tap
  expect(geom.insideShell).toBe(true);
  expect(geom.btn.bottom).toBeLessThanOrEqual(geom.dockTop);
  expect(geom.stolenByDock).toBe(false);
  expect(geom.hitIsButton).toBe(true);
});

test('[28] the 1.10.1 register entry keeps the agreed three sentences, verbatim', async ({ page }, info) => {
  cover(info, ['page:settings:whatsnew']);
  await settingsPage(page, 'whatsnew');
  await page.waitForTimeout(600);
  const first = await page.evaluate(() => {
    const entry = document.querySelector('.whats-new-entry[data-version="1.10.1"]');
    const g = entry ? entry.querySelector('.whats-new-group') : null;
    if (!g) return null;
    const items = [].slice.call(g.querySelectorAll('li')).map((li) => li.textContent.replace(/\s+/g, ' ').trim());
    const ver = g.querySelector('.whats-new-group-label, .whats-new-ver, [data-version]');
    return { label: ver ? ver.textContent.replace(/\s+/g, ' ').trim() : '', items, pageHas: document.body.innerText.indexOf('1.10.1') >= 0 };
  });
  expect(first).not.toBeNull();
  expect(first.pageHas).toBe(true);
  expect(first.items).toEqual([
    "A generated cue now follows the sets it describes; a cue you wrote yourself is left alone.",
    "The rest timer can no longer sit over a set's Done button.",
    "The page behind a small sheet is no longer readable through it.",
  ]);
});
