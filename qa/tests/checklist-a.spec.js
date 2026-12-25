// Checklist items 1-10: what 1.9.16 changed, and the day's fixes.
import { test, expect } from '@playwright/test';
import { boot, editSheet, addSheet, cardioSheet, toolsPage, firstSet, typeInto, typeAppend, replaceTail, blur, readField, sentences, cover } from './helpers/atlas.js';

const MINUS = 'No minus sign here — this field cannot go below zero.';

test.beforeEach(async ({ page }) => { await boot(page); });

test('[1] a refused minus does not come back once the number is accepted', async ({ page }, info) => {
  cover(info, ['input:reps', 'view:train']);
  const reps = firstSet(page, 'reps');
  await typeInto(reps, '-');
  expect((await readField(reps)).value).toBe('');
  await typeInto(reps, '5');
  let f = await readField(reps);
  expect(f.value).toBe('5');
  await blur(page);
  f = await readField(reps);
  expect(f.value).toBe('5');
  expect(f.sentences.map((s) => s.text)).not.toContain(MINUS);
  expect(f.sentences).toHaveLength(0);
});

test('[2] a range field refuses a trailing dash, and nothing ending in a dash saves', async ({ page }, info) => {
  cover(info, ['input:edit-ex-reps', 'sheet:edit-exercise']);
  await editSheet(page);
  const reps = page.locator('#edit-ex-reps');
  await typeInto(reps, '5');
  await typeAppend(reps, '-');
  let f = await readField(reps);
  expect(f.value).toBe('5–');
  expect(f.mine.map((s) => s.text)).toEqual(['Finish the range like 6–8.']);
  expect(f.mine[0].width).toBe(324);
  expect(f.mine[0].left).toBe(33);
  await blur(page);
  f = await readField(reps);
  expect(f.value).toBe('5');
  expect(f.mine).toHaveLength(0);

  // save with the dash still in the field: it must not reach the workout
  await typeAppend(reps, '-');
  await page.click('[data-action="save-edit-exercise"]');
  await page.waitForTimeout(600);
  const rx = await page.locator('.exercise-card[data-slot-id="1"] .rx-pill').first().innerText();
  expect(rx).toBe('4 × 5');
  await editSheet(page);
  expect(await page.locator('#edit-ex-reps').inputValue()).toBe('5');
});

test('[3] height and birth year keep what he typed, and nothing derived uses it', async ({ page }, info) => {
  cover(info, ['input:profile-height-inp', 'input:profile-birthyear-inp', 'page:tools:profile', 'page:tools:hrzones']);
  await toolsPage(page, 'profile');
  const h = page.locator('#profile-height-inp');
  await typeInto(h, '50');
  let f = await readField(h);
  expect(f.value).toBe('50');
  expect(f.mine.map((s) => s.text)).toEqual(['Min 80 cm — this field accepts 80 to 260 cm.']);

  const b = page.locator('#profile-birthyear-inp');
  await typeInto(b, '1800');
  f = await readField(b);
  expect(f.value).toBe('1800');
  expect(f.mine.map((s) => s.text)).toEqual(['Min 1920 — this field accepts 1920 to 2016.']);
  await blur(page);
  expect((await readField(b)).value).toBe('1800');

  // the heart-rate ceiling is derived from birth year: with 1800 there is none
  await toolsPage(page, 'hrzones');
  const hz = await page.locator('#view-tools').innerText();
  expect(hz).toContain('Add your birth year');
  expect(hz).not.toMatch(/\b\d{2,3}\s*bpm\b/);

  // above the ceiling the field caps and says so, rather than storing 300
  await toolsPage(page, 'profile');
  await typeInto(page.locator('#profile-height-inp'), '300');
  f = await readField(page.locator('#profile-height-inp'));
  expect(f.value).toBe('260');
  expect(f.mine.map((s) => s.text)).toEqual(['Max 260 cm — set to 260 cm.']);
});

test('[4] a warning clears the moment the value is right again', async ({ page }, info) => {
  cover(info, ['input:profile-height-inp']);
  await toolsPage(page, 'profile');
  const h = page.locator('#profile-height-inp');
  await typeInto(h, '50');
  expect((await readField(h)).mine).toHaveLength(1);
  await typeInto(h, '175');
  expect((await readField(h)).mine).toHaveLength(0);
  await blur(page);
  expect((await readField(h)).mine).toHaveLength(0);
});

test('[5] no digit joins behind a refused minus', async ({ page }, info) => {
  cover(info, ['input:reps']);
  const reps = firstSet(page, 'reps');
  await typeInto(reps, '20');
  await typeAppend(reps, '-');
  expect((await readField(reps)).value).toBe('20');
  await typeAppend(reps, '5');
  expect((await readField(reps)).value).toBe('20');
  await blur(page);
  expect((await readField(reps)).value).toBe('20');
});

test('[6] a backwards range is refused and put back to the range he had', async ({ page }, info) => {
  cover(info, ['input:edit-ex-reps']);
  await editSheet(page);
  const reps = page.locator('#edit-ex-reps');
  await typeInto(reps, '8-12');
  expect((await readField(reps)).value).toBe('8–12');
  await replaceTail(reps, 2, '6');
  let f = await readField(reps);
  expect(f.value).toBe('8–6');
  expect(f.mine.map((s) => s.text)).toEqual(['Low 8 is above high 6 — write a range low to high.']);
  await blur(page);
  f = await readField(reps);
  expect(f.value).toBe('8–12');
  expect(f.mine).toHaveLength(0);
});

test('[7] a dash into a field that already has one says why', async ({ page }, info) => {
  cover(info, ['input:edit-ex-reps']);
  await editSheet(page);
  const reps = page.locator('#edit-ex-reps');
  await typeInto(reps, '6-8');
  await typeAppend(reps, '-');
  const f = await readField(reps);
  expect(f.value).toBe('6–8');
  expect(f.mine.map((s) => s.text)).toEqual(['Only digits and a single range dash like 6–8 are allowed here.']);
});

test('[8] a dropped decimal and a cap are stated in one sentence', async ({ page }, info) => {
  cover(info, ['input:cardio-sec-input', 'sheet:cardio-log']);
  await cardioSheet(page);
  const sec = page.locator('#cardio-sec-input');
  await typeInto(sec, '75');
  let f = await readField(sec);
  expect(f.value).toBe('59');
  expect(f.mine.map((s) => s.text)).toEqual(['Max 59 s — set to 59 s.']);
  await typeAppend(sec, '.');
  f = await readField(sec);
  expect(f.value).toBe('59');
  expect(f.mine.map((s) => s.text)).toEqual(['Max 59 s — set to 59 s, and the point was not taken.']);
  expect(f.mine).toHaveLength(1);
});

test('[9] every field that needs a warning has its own, running the full sheet width', async ({ page }, info) => {
  cover(info, ['input:edit-ex-sets', 'input:edit-ex-rest']);
  await editSheet(page);
  await typeInto(page.locator('#edit-ex-sets'), '');
  await typeInto(page.locator('#edit-ex-rest'), '');
  const all = await sentences(page, '#modal-body');
  expect(all).toHaveLength(2);
  expect(all.map((s) => s.text)).toEqual(['This field cannot be empty.', 'This field cannot be empty.']);
  for (const s of all) { expect(s.width).toBe(324); expect(s.left).toBe(33); }
});

test('[10] two empty fields each say so, in the order they sit on screen', async ({ page }, info) => {
  cover(info, ['input:add-ex-sets', 'input:add-ex-rest', 'sheet:add-exercise']);
  await addSheet(page);
  const sets = await readField(page.locator('#add-ex-sets'));
  const rest = await readField(page.locator('#add-ex-rest'));
  await typeInto(page.locator('#add-ex-sets'), '');
  await typeInto(page.locator('#add-ex-rest'), '');
  const a = await readField(page.locator('#add-ex-sets'));
  const b = await readField(page.locator('#add-ex-rest'));
  expect(a.mine.map((s) => s.text)).toEqual(['This field cannot be empty.']);
  expect(b.mine.map((s) => s.text)).toEqual(['This field cannot be empty.']);
  // screen order: top first, then left when two fields share a row
  const order = (x, y) => (x.box.top !== y.box.top ? x.box.top - y.box.top : x.box.left - y.box.left);
  expect(order(sets, rest)).toBeLessThan(0);
  expect(a.mine[0].top).toBeLessThan(b.mine[0].top);
  expect(a.mine[0].top).toBeGreaterThan(a.box.bottom);
  expect(b.mine[0].top).toBeGreaterThan(b.box.bottom);
});
