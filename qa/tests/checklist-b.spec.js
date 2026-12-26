// Checklist items 11-20: the standing list every build is measured against.
import { test, expect } from '@playwright/test';
import { boot, editSheet, addSheet, cardioSheet, toolsPage, settingsPage, firstSet, typeInto, blur, readField, sentences, cover, closeSheet } from './helpers/atlas.js';

test.beforeEach(async ({ page }) => { await boot(page); });

test('[11] a warning stays under its own row, never another', async ({ page }, info) => {
  cover(info, ['input:edit-ex-sets', 'input:edit-ex-rest']);
  await editSheet(page);
  await typeInto(page.locator('#edit-ex-sets'), '');
  await typeInto(page.locator('#edit-ex-rest'), '');
  const sets = await readField(page.locator('#edit-ex-sets'));
  const rest = await readField(page.locator('#edit-ex-rest'));
  expect(sets.mine[0].key).toBe('edit-ex-sets');
  expect(rest.mine[0].key).toBe('edit-ex-rest');
  // each line belongs to its own field and sits below it; the two lines keep field order
  expect(sets.mine[0].top).toBeGreaterThanOrEqual(sets.box.bottom);
  expect(rest.mine[0].top).toBeGreaterThanOrEqual(rest.box.bottom);
  expect(sets.mine[0].top).toBeLessThan(rest.mine[0].top);
});

test('[12] What\'s New: every entry renders whole, consistently, oldest to newest', async ({ page }, info) => {
  cover(info, ['page:settings:whatsnew']);
  await settingsPage(page, 'whatsnew');
  const data = await page.evaluate(() => {
    const entries = [...document.querySelectorAll('.whats-new-entry')];
    return entries.map((e) => {
      const lis = [...e.querySelectorAll('li')];
      const groups = [...e.querySelectorAll('.whats-new-group')].map((g) => ({
        key: g.getAttribute('data-whats-new-group'),
        label: g.querySelector('.whats-new-group-label') ? g.querySelector('.whats-new-group-label').textContent.trim() : '',
        count: g.querySelectorAll('li').length,
      }));
      return {
        version: e.getAttribute('data-version'),
        count: lis.length,
        groups,
        items: lis.map((li) => {
          const b = li.getBoundingClientRect();
          const cs = getComputedStyle(li);
          const lh = parseFloat(cs.lineHeight);
          return { text: li.innerText.trim(), height: +b.height.toFixed(2), width: +b.width.toFixed(2), lineHeight: +lh.toFixed(2), scroll: li.scrollHeight, client: li.clientHeight };
        }),
      };
    });
  });
  expect(data.length).toBeGreaterThan(5);
  const appVersion = await page.evaluate(() => document.querySelector('meta[name="app-version"]').getAttribute('content'));
  expect(data[0].version).toBe(appVersion);
  for (const entry of data) {
    expect(entry.count).toBeGreaterThan(0);
    // every sentence sits under a label, and an entry that carries features shows them first
    expect(entry.groups.length).toBeGreaterThan(0);
    for (const g of entry.groups) {
      expect(['features', 'fixes']).toContain(g.key);
      expect(g.label).toBe(g.key === 'features' ? 'Features' : 'Bug fixes');
      expect(g.count).toBeGreaterThan(0);
    }
    expect(entry.groups.reduce((n, g) => n + g.count, 0)).toBe(entry.count);
    const keys = entry.groups.map((g) => g.key);
    if (keys.includes('features') && keys.includes('fixes')) expect(keys).toEqual(['features', 'fixes']);
    for (const li of entry.items) {
      expect(li.text.length).toBeGreaterThan(10);
      // nothing clipped and nothing spilling: the box is exactly its line boxes
      expect(li.scroll).toBeLessThanOrEqual(li.client + 1);
      const lines = li.height / li.lineHeight;
      expect(Math.abs(lines - Math.round(lines))).toBeLessThan(0.08);
      // same column width and same leading for every entry, oldest to newest
      expect(li.width).toBeCloseTo(284, 0);
      expect(li.lineHeight).toBeCloseTo(17.76, 1);
    }
  }
});

test('[13] blur and return: the value holds and the warning is still there', async ({ page }, info) => {
  cover(info, ['input:profile-height-inp']);
  await toolsPage(page, 'profile');
  const h = page.locator('#profile-height-inp');
  await typeInto(h, '50');
  await blur(page);
  await page.waitForTimeout(400);
  const f = await readField(h);
  expect(f.value).toBe('50');
  expect(f.mine.map((s) => s.text)).toEqual(['Min 80 cm — this field accepts 80 to 260 cm.']);
});

test('[14] set rows: the warning sits under the row he is in, not under Set 1', async ({ page }, info) => {
  cover(info, ['input:reps']);
  const reps2 = firstSet(page, 'reps', 1);
  await typeInto(reps2, '1000');
  const f = await readField(reps2);
  expect(f.value).toBe('999');
  const rows = await page.evaluate(() => [...document.querySelectorAll('.exercise-card[data-slot-id="1"] .set-row')].map((r) => {
    const b = r.getBoundingClientRect();
    return { key: r.getAttribute('data-set-row-key'), top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), width: +b.width.toFixed(1) };
  }));
  const mine = f.mine[0];
  expect(mine.text).toBe('Max 999 — set to 999.');
  expect(mine.top).toBeGreaterThan(rows[1].bottom);
  expect(mine.top).toBeLessThan(rows[2].top);
  expect(mine.width).toBe(rows[1].width);
});

test('[15] the four range fields all speak when they refuse', async ({ page }, info) => {
  cover(info, ['input:edit-ex-reps', 'input:edit-ex-rir', 'input:add-ex-reps', 'input:add-ex-rir']);
  const say = 'Low 8 is above high 2 — write a range low to high.';
  await editSheet(page);
  for (const id of ['#edit-ex-reps', '#edit-ex-rir']) {
    await typeInto(page.locator(id), '8-2');
    const f = await readField(page.locator(id));
    expect(f.value).toBe('8–2');
    expect(f.mine.map((s) => s.text)).toEqual([say]);
  }
  await page.click('[data-action="close-modal"]');
  await page.waitForTimeout(400);
  await addSheet(page);
  for (const id of ['#add-ex-reps', '#add-ex-rir']) {
    await typeInto(page.locator(id), '8-2');
    const f = await readField(page.locator(id));
    expect(f.value).toBe('8–2');
    expect(f.mine.map((s) => s.text)).toEqual([say]);
  }
});

test('[16] pace and split: values kept, each warning under its own row', async ({ page }, info) => {
  cover(info, ['input:pace-speed-inp', 'input:pace-min-inp', 'input:pace-sec-inp', 'input:pace-split-min-inp', 'input:pace-split-sec-inp', 'page:tools:pace']);
  await toolsPage(page, 'pace');
  const speed = page.locator('#pace-speed-inp');
  await typeInto(speed, '99');
  const s = await readField(speed);
  expect(s.value).toBe('40');
  expect(s.mine.map((t) => t.text)).toEqual(['Max 40 km/h — set to 40 km/h.']);
  expect(s.mine[0].top).toBeGreaterThanOrEqual(s.box.bottom);

  const min = page.locator('#pace-min-inp');
  await typeInto(min, '99');
  const m = await readField(min);
  expect(m.value).toBe('60');
  expect(m.mine.map((t) => t.text)).toEqual(['Max 60 min — set to 60 min.']);
  expect(m.mine[0].top).toBeGreaterThanOrEqual(m.box.bottom); // below its own field, not above it

  const splitMin = page.locator('#pace-split-min-inp');
  await typeInto(splitMin, '99');
  const sm = await readField(splitMin);
  expect(sm.value).toBe('10');
  expect(sm.mine.map((t) => t.text)).toEqual(['Max 10 min — set to 10 min.']);
});

// item 17: every number field that has a ceiling speaks exactly once at it
const FIELDS = [
  { where: 'edit', id: '#edit-ex-sets', ceiling: 12, unit: '' },
  { where: 'edit', id: '#edit-ex-rest', ceiling: 600, unit: ' s' },
  { where: 'add', id: '#add-ex-sets', ceiling: 12, unit: '' },
  { where: 'add', id: '#add-ex-rest', ceiling: 600, unit: ' s' },
  { where: 'cardio', id: '#cardio-min-input', ceiling: 1440, unit: ' min' },
  { where: 'cardio', id: '#cardio-kcal-input', ceiling: 20000, unit: ' kcal' },
  { where: 'cardio', id: '#cardio-dist-input', ceiling: 500, unit: ' km' },
  { where: 'cardio', id: '#cardio-hr-input', ceiling: 240, unit: ' bpm' },
  { where: 'plate', id: '#tool-plate-input', ceiling: 9999, unit: ' kg' },
  { where: 'orm', id: '#tool-orm-kg', ceiling: 9999, unit: ' kg' },
  { where: 'orm', id: '#tool-orm-reps', ceiling: 36, unit: ' reps' },
  { where: 'pace', id: '#pace-speed-inp', ceiling: 40, unit: ' km/h' },
  { where: 'pace', id: '#pace-min-inp', ceiling: 60, unit: ' min' },
  { where: 'pace', id: '#pace-split-min-inp', ceiling: 10, unit: ' min' },
  { where: 'intervals', id: '#interval-work-inp', ceiling: 3600, unit: ' s' },
  { where: 'intervals', id: '#interval-rest-inp', ceiling: 1800, unit: ' s' },
  { where: 'intervals', id: '#interval-rounds-inp', ceiling: 99, unit: ' rounds' },
  { where: 'profile', id: '#body-weight-inp', ceiling: 400, unit: ' kg' },
  { where: 'profile', id: '#body-waist-inp', ceiling: 300, unit: ' cm' },
  { where: 'profile', id: '#profile-height-inp', ceiling: 260, unit: ' cm' },
  { where: 'profile', id: '#profile-birthyear-inp', ceiling: 2016, unit: '' },
];

async function open(page, where) {
  if (where === 'edit') return editSheet(page);
  if (where === 'add') return addSheet(page);
  if (where === 'cardio') return cardioSheet(page);
  return toolsPage(page, where);
}

test('[17] every number field speaks exactly once at its own limit', async ({ page }, info) => {
  cover(info, FIELDS.map((f) => `input:${f.id.slice(1)}`).concat(['page:tools:plate', 'page:tools:orm', 'page:tools:intervals', 'page:tools:profile', 'page:tools:pace']));
  const byScreen = {};
  for (const f of FIELDS) (byScreen[f.where] = byScreen[f.where] || []).push(f);
  expect(FIELDS.length).toBeGreaterThanOrEqual(12);
  for (const [where, list] of Object.entries(byScreen)) {
    await open(page, where);
    for (const f of list) {
      const loc = page.locator(f.id);
      await typeInto(loc, String(f.ceiling + 1));
      const got = await readField(loc);
      const expected = `Max ${f.ceiling}${f.unit} — set to ${f.ceiling}${f.unit}.`;
      expect(got.value, `${f.id} value at ceiling`).toBe(String(f.ceiling));
      expect(got.mine.map((s) => s.text), `${f.id} sentence`).toEqual([expected]);
    }
    if (where === 'edit' || where === 'add' || where === 'cardio') await closeSheet(page);
  }
});

test('[18] two invalid profile fields both speak, each under its own field', async ({ page }, info) => {
  cover(info, ['input:profile-height-inp', 'input:profile-birthyear-inp']);
  await toolsPage(page, 'profile');
  const h = page.locator('#profile-height-inp');
  const b = page.locator('#profile-birthyear-inp');
  await typeInto(h, '50');
  await typeInto(b, '1800');
  const hf = await readField(h);
  const bf = await readField(b);
  expect(hf.mine.map((s) => s.text)).toEqual(['Min 80 cm — this field accepts 80 to 260 cm.']);
  expect(bf.mine.map((s) => s.text)).toEqual(['Min 1920 — this field accepts 1920 to 2016.']);
  expect(hf.mine[0].key).toBe('profile-height-inp');
  expect(bf.mine[0].key).toBe('profile-birthyear-inp');
  expect(hf.mine[0].top).toBeGreaterThan(hf.box.bottom);
  expect(hf.mine[0].top).toBeLessThan(bf.box.top);
  expect(bf.mine[0].top).toBeGreaterThan(bf.box.bottom);
});

test('[19] singular wording: 1 rep, 1 round, never 1 reps', async ({ page }, info) => {
  cover(info, ['input:tool-orm-reps', 'input:interval-rounds-inp', 'flow:interval-timer']);
  await toolsPage(page, 'orm');
  await typeInto(page.locator('#tool-orm-reps'), '0');
  expect((await readField(page.locator('#tool-orm-reps'))).mine.map((s) => s.text))
    .toEqual(['Min 1 rep — this field accepts 1 rep to 36 reps.']);

  await toolsPage(page, 'intervals');
  await typeInto(page.locator('#interval-rounds-inp'), '0');
  const f = await readField(page.locator('#interval-rounds-inp'));
  expect(f.mine.map((s) => s.text)).toEqual(['Min 1 round — this field accepts 1 round to 99 rounds.']);
  const body = await page.locator('#view-tools').innerText();
  expect(body).toContain('Round 1 of 1');
  expect(body).not.toMatch(/\b1 reps\b/);
  expect(body).not.toMatch(/\b1 rounds\b/);
});

test('[20] no regressions: decimals, caps, the 24-hour cap, the shared slot, no doubles', async ({ page }, info) => {
  cover(info, ['input:kg', 'input:reps', 'input:cardio-min-input', 'input:cardio-sec-input', 'input:edit-ex-sets', 'input:edit-ex-reps']);

  // 22.5 stays 22.5
  const kg = firstSet(page, 'kg');
  await typeInto(kg, '22.5');
  expect((await readField(kg)).value).toBe('22.5');
  await blur(page);
  expect((await readField(kg)).value).toBe('22.5');

  // every cap names itself
  const reps = firstSet(page, 'reps');
  await typeInto(reps, '1000');
  expect((await readField(reps)).mine.map((s) => s.text)).toEqual(['Max 999 — set to 999.']);

  // the 24-hour cardio cap holds and a seconds entry does not move it
  await cardioSheet(page);
  const min = page.locator('#cardio-min-input');
  await typeInto(min, '1440');
  expect((await readField(min)).value).toBe('1440');
  const sec = page.locator('#cardio-sec-input');
  await sec.click();
  await sec.type('30', { delay: 25 });
  await page.waitForTimeout(200);
  expect((await readField(min)).value).toBe('1440');
  await typeInto(min, '1441');
  expect((await readField(min)).mine.map((s) => s.text)).toEqual(['Max 1440 min — set to 1440 min.']);

  // the shared slot: two fields in one row each keep their own line
  await closeSheet(page);
  await editSheet(page);
  await typeInto(page.locator('#edit-ex-sets'), '');
  await typeInto(page.locator('#edit-ex-reps'), '');
  const all = await sentences(page, '#modal-body');
  const keys = all.map((s) => s.key);
  expect(keys).toContain('edit-ex-sets');
  expect(keys).toContain('edit-ex-reps');
  expect(new Set(keys).size).toBe(keys.length); // nothing printed twice
});
