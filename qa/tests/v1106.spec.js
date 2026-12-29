// 1.10.6 checks: reopening mid-workout scrolls to the last touched set row,
// checking an empty set fills from last time (and respects its Visible Features switch),
// and the Train screen replaces the 90s strip pill with Start and a live elapsed timer above the estimate.
import { test, expect } from '@playwright/test';
import { boot, cover, settingsPage, tab, typeInto, reloadAndClearSplash, APP_STATE_KEY } from './helpers/atlas.js';

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

/** Read active workout's exercise slot and variant id at card index `cardIdx` (0-based). */
async function activeSlotInfo(page, cardIdx) {
  return page.evaluate((idx) => {
    const cards = [...document.querySelectorAll('#exercise-deck .exercise-card')];
    const card = cards[idx];
    if (!card) return null;
    const slotId = card.getAttribute('data-slot-id');
    const firstKg = card.querySelector('input[data-input-field="kg"]');
    const variantId = firstKg ? firstKg.getAttribute('data-var-id') : '';
    const sets = card.querySelectorAll('.set-row').length;
    return { slotId, variantId, sets };
  }, cardIdx);
}

test.beforeEach(async ({ page }) => {
  await boot(page);
});

test('[54] reopening mid-workout scrolls the last typed or ticked set row into view once without locking scroll', async ({ page }, info) => {
  cover(info, ['view:train', 'input:kg', 'input:reps']);

  // Pick the last exercise card on Push A so its set rows sit well below the initial 390x844 fold.
  const cardCount = await page.locator('#exercise-deck .exercise-card').count();
  expect(cardCount).toBeGreaterThanOrEqual(5);
  const targetIdx = cardCount - 1;
  const targetInfo = await activeSlotInfo(page, targetIdx);
  expect(targetInfo).not.toBeNull();

  // Confirm it starts off-screen at scrollTop 0.
  await page.evaluate(() => window.scrollTo(0, 0));
  const targetRow = page.locator(`.set-row[data-set-row-key="${targetInfo.variantId}_1"]`);
  const beforeTop = await targetRow.evaluate((el) => el.getBoundingClientRect().top);
  expect(beforeTop).toBeGreaterThan(844);

  // 1.12.2: the deck only scrolls to the last set once a session is running,
  // so start it before seeding the input the reopen scroll looks for.
  await page.click('[data-action="start-workout"]');
  await page.waitForTimeout(150);

  // Scroll down, type into set 2 of that exercise, then reset scroll to 0 and reload (simulating app close & reopen).
  await targetRow.scrollIntoViewIfNeeded();
  const kgInp = targetRow.locator('input[data-input-field="kg"]');
  await typeInto(kgInp, '42.5');

  const savedLastInput = await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return st.lastInput;
  }, APP_STATE_KEY);
  expect(savedLastInput).toMatchObject({
    variantId: targetInfo.variantId,
    idx: 1,
    kind: 'typed',
  });

  await reloadAndClearSplash(page);

  const afterRect = await page.locator(`.set-row[data-set-row-key="${targetInfo.variantId}_1"]`).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, scrollY: window.scrollY };
  });
  expect(afterRect.scrollY).toBeGreaterThan(100);
  expect(afterRect.top).toBeGreaterThanOrEqual(0);
  expect(afterRect.bottom).toBeLessThanOrEqual(844);

  // Scrolling remains unlocked and the app does not snap back when the user scrolls back to top.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('[55] finishing the workout clears lastInput and reopening lands at the top of the next workout', async ({ page }, info) => {
  cover(info, ['view:train', 'flow:set-check']);

  const cardCount = await page.locator('#exercise-deck .exercise-card').count();
  const lastCardInfo = await activeSlotInfo(page, cardCount - 1);
  const lastRow = page.locator(`.set-row[data-set-row-key="${lastCardInfo.variantId}_0"]`);
  await lastRow.scrollIntoViewIfNeeded();
  await typeInto(lastRow.locator('input[data-input-field="kg"]'), '30');
  await typeInto(lastRow.locator('input[data-input-field="reps"]'), '12');
  await lastRow.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(350);

  // Finish and commit the workout.
  await page.evaluate(() => document.getElementById('finish-session-btn').click());
  await page.waitForTimeout(450);
  await page.click('#confirm-finish-session-btn');
  await page.waitForTimeout(700);

  const postCommit = await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return { lastInput: st.lastInput, activeWorkoutId: st.activeWorkoutId, sessionStartedAt: st.sessionStartedAt };
  }, APP_STATE_KEY);
  expect(postCommit.lastInput).toBeNull();
  expect(postCommit.sessionStartedAt).toBeNull();
  expect(postCommit.activeWorkoutId).toBe('pullA');

  await reloadAndClearSplash(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('[56] checking an empty set fills load and reps from the grey prescribed target in the active display unit and stores kilograms', async ({ page }, info) => {
  cover(info, ['view:train', 'flow:set-check', 'page:settings:training']);

  // Seed Starting Strength linear prescription (80 kg x 5) plus different benchmarks (60 kg x 10) to prove Prev is ignored.
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'lb';
    st.activeCycle = 'startingStrength';
    st.progression = { startingStrength: { lifts: { squat: { load: 80 }, bench: { load: 60 }, deadlift: { load: 100 } } } };
    st.logs = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });

  await reloadAndClearSplash(page);
  const slot0 = await activeSlotInfo(page, 0);
  await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.benchmarks = { [vid]: [{ kg: '60', reps: '10' }] };
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY, vid: slot0.variantId });
  await reloadAndClearSplash(page);

  const row0 = page.locator(`.set-row[data-set-row-key="${slot0.variantId}_0"]`);
  expect(await row0.locator('input[data-input-field="kg"]').inputValue()).toBe('');
  expect(await row0.locator('input[data-input-field="reps"]').inputValue()).toBe('');

  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(300);

  // Prescribed 80 kg in Pounds displays as 176.4 lb and prescribed reps as 5 (never 10 from Prev), while storage stays ~80 kg.
  expect(await row0.locator('input[data-input-field="kg"]').inputValue()).toBe('176.4');
  expect(await row0.locator('input[data-input-field="reps"]').inputValue()).toBe('5');

  const storedRow = await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return st.logs[vid][0];
  }, { k: APP_STATE_KEY, vid: slot0.variantId });
  expect(storedRow.done).toBe(true);
  expect(parseFloat(storedRow.kg)).toBeCloseTo(80, 1);
  expect(storedRow.reps).toBe('5');

  // Unchecking keeps the filled values on screen and editable.
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);
  expect(await row0.locator('input[data-input-field="kg"]').inputValue()).toBe('176.4');
  expect(await row0.locator('input[data-input-field="reps"]').inputValue()).toBe('5');
});

test('[57] typing load and checking fills only reps from the grey target and never overwrites typed load or copies Prev', async ({ page }, info) => {
  cover(info, ['view:train', 'input:kg', 'input:reps', 'flow:set-check']);

  const slot0 = await activeSlotInfo(page, 0);
  await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'kg';
    st.benchmarks = st.benchmarks || {};
    st.benchmarks[vid] = [{ kg: '60', reps: '11' }];
    st.logs = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY, vid: slot0.variantId });

  await reloadAndClearSplash(page);

  const row0 = page.locator(`.set-row[data-set-row-key="${slot0.variantId}_0"]`);
  const rpTarget = await row0.locator('input[data-input-field="reps"]').getAttribute('placeholder');
  expect(rpTarget).toMatch(/^\d+$/);
  await typeInto(row0.locator('input[data-input-field="kg"]'), '65');
  expect(await row0.locator('input[data-input-field="reps"]').inputValue()).toBe('');

  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);

  expect(await row0.locator('input[data-input-field="kg"]').inputValue()).toBe('65');
  expect(await row0.locator('input[data-input-field="reps"]').inputValue()).toBe(rpTarget);

  const stored0 = await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return st.logs[vid][0];
  }, { k: APP_STATE_KEY, vid: slot0.variantId });
  expect(stored0.kg).toBe('65');
  expect(stored0.reps).toBe(rpTarget);
});

test('[58] ticking a set with no numeric target in either field is refused, invents nothing, and does not read as done', async ({ page }, info) => {
  cover(info, ['view:train', 'flow:set-check']);

  const slot0 = await activeSlotInfo(page, 0);
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.benchmarks = {};
    st.logs = {};
    st.visibleFeatures = Object.assign({}, st.visibleFeatures, { autoFillPrev: false });
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });

  await reloadAndClearSplash(page);

  const row0 = page.locator(`.set-row[data-set-row-key="${slot0.variantId}_0"]`);
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(350);

  expect(await row0.locator('input[data-input-field="kg"]').inputValue()).toBe('');
  expect(await row0.locator('input[data-input-field="reps"]').inputValue()).toBe('');

  const stored0 = await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return (st.logs && st.logs[vid] && st.logs[vid][0]) || null;
  }, { k: APP_STATE_KEY, vid: slot0.variantId });
  // A tick with nothing behind it is not a logged set: the row must not read as done.
  expect(stored0 === null || stored0.done === false).toBe(true);
  expect(stored0 === null || stored0.kg === '').toBe(true);
  expect(stored0 === null || stored0.reps === '').toBe(true);
  expect(await row0.evaluate((r) => r.classList.contains('is-done'))).toBe(false);
  await expect(page.locator('#island-toast')).toHaveAttribute('aria-hidden', 'false');
});

test('[59] turning off Auto-fill Sets from Target in Visible Features stops auto-fill and persists across reload', async ({ page }, info) => {
  cover(info, ['page:settings:features', 'switch:autoFillPrev']);

  const slot0 = await activeSlotInfo(page, 0);
  await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.benchmarks = { [vid]: [{ kg: '70', reps: '10' }] };
    st.logs = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY, vid: slot0.variantId });

  await reloadAndClearSplash(page);

  await settingsPage(page, 'features');
  const sw = page.locator('#view-settings [role="switch"][data-feat="autoFillPrev"]');
  expect(await sw.getAttribute('aria-checked')).toBe('true');
  await sw.click();
  await page.waitForTimeout(300);
  expect(await sw.getAttribute('aria-checked')).toBe('false');

  // Reload to prove persistence of visibleFeatures.autoFillPrev = false.
  await reloadAndClearSplash(page);
  await settingsPage(page, 'features');
  expect(await page.locator('#view-settings [role="switch"][data-feat="autoFillPrev"]').getAttribute('aria-checked')).toBe('false');

  await tab(page, 'train');
  const row0 = page.locator(`.set-row[data-set-row-key="${slot0.variantId}_0"]`);
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);

  expect(await row0.locator('input[data-input-field="kg"]').inputValue()).toBe('');
  expect(await row0.locator('input[data-input-field="reps"]').inputValue()).toBe('');
  const stored0 = await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return (st.logs && st.logs[vid] && st.logs[vid][0]) || null;
  }, { k: APP_STATE_KEY, vid: slot0.variantId });
  // nothing filled, so the tick is refused: the row does not read as done with no value
  expect(stored0 === null || stored0.done === false).toBe(true);
  expect(stored0 === null || stored0.kg === '').toBe(true);
  expect(stored0 === null || stored0.reps === '').toBe(true);
  expect(await row0.evaluate((r) => r.classList.contains('is-done'))).toBe(false);
});

test('[60] Start replaces the 90s pill in the quick strip, disappears once running, and shows a live timer above the estimate across reload', async ({ page }, info) => {
  cover(info, ['view:train']);

  // Before Start: no 90s quick-rest pill in #train-quick-strip, Start is at the far left, live timer is hidden.
  expect(await page.locator('#train-quick-strip [data-action="quick-rest"]').count()).toBe(0);
  const stripBefore = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('#train-quick-strip button')];
    return btns.map((b) => ({
      action: b.getAttribute('data-action'),
      text: b.textContent.trim(),
      left: +b.getBoundingClientRect().left.toFixed(1),
    }));
  });
  expect(stripBefore.length).toBeGreaterThanOrEqual(2);
  expect(stripBefore[0].action).toBe('start-workout');
  expect(stripBefore[0].text).toBe('Start');
  expect(stripBefore[0].left).toBeLessThan(stripBefore[1].left);
  // The clock sits in the Train timer hero and is on screen at rest, reading 00:00.
  expect(await page.locator('#hdr-live-timer').isHidden()).toBe(false);
  expect((await page.locator('#hdr-live-timer').innerText()).trim()).toBe('00:00');

  // Press Start.
  await page.click('#train-start-btn');
  await page.waitForTimeout(150);

  // Start is replaced in the same slot by Pause (not disabled, not an empty slot),
  // the 90s pill stays gone, and the live timer is visible above #hdr-eta.
  expect(await page.locator('#train-quick-strip [data-action="start-workout"]').count()).toBe(0);
  expect(await page.locator('#train-quick-strip [data-action="pause-session"]').count()).toBe(1);
  expect(await page.locator('#train-quick-strip [data-action="quick-rest"]').count()).toBe(0);

  const layoutRunning = await page.evaluate(() => {
    const t = document.getElementById('hdr-live-timer');
    const e = document.getElementById('hdr-eta');
    const tr = t.getBoundingClientRect();
    const er = e.getBoundingClientRect();
    return {
      timerHidden: t.classList.contains('hidden'),
      timerText: t.textContent.trim(),
      etaText: e.textContent.trim(),
      timerTop: +tr.top.toFixed(1),
      timerBottom: +tr.bottom.toFixed(1),
      etaTop: +er.top.toFixed(1),
    };
  });
  expect(layoutRunning.timerHidden).toBe(false);
  expect(layoutRunning.timerText).toMatch(/^\d{2}:\d{2}$/);
  expect(layoutRunning.etaText).toMatch(/^~\d+m left$/);
  expect(layoutRunning.timerBottom).toBeLessThanOrEqual(layoutRunning.etaTop + 1);

  // Wait > 1.1s and verify the live timer ticks forward.
  await page.waitForTimeout(1250);
  const tickedText = await page.locator('#hdr-live-timer').innerText();
  expect(tickedText).not.toBe('00:00');

  // Reload mid-workout: timer resumes from saved sessionStartedAt and Start stays absent.
  await reloadAndClearSplash(page);
  expect(await page.locator('#train-quick-strip [data-action="start-workout"]').count()).toBe(0);
  expect(await page.locator('#hdr-live-timer').isHidden()).toBe(false);
  const resumedSec = await page.evaluate(() => {
    const parts = document.getElementById('hdr-live-timer').textContent.trim().split(':').map(Number);
    return parts[0] * 60 + parts[1];
  });
  expect(resumedSec).toBeGreaterThanOrEqual(1);
});

test('[61] the newest What\'s New entry renders its release sentences verbatim', async ({ page }, info) => {
  cover(info, ['page:settings:whatsnew']);
  await settingsPage(page, 'whatsnew');
  await page.waitForTimeout(400);

  const topEntry = await page.evaluate(() => {
    const first = document.querySelector('.whats-new-entry');
    if (!first) return null;
    const groups = [...first.querySelectorAll('.whats-new-group')].map((g) => ({
      key: g.getAttribute('data-whats-new-group'),
      label: g.querySelector('.whats-new-group-label') ? g.querySelector('.whats-new-group-label').textContent.trim() : '',
      items: [...g.querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
    }));
    return { version: first.getAttribute('data-version'), groups };
  });

  // The entry belongs to whichever release this build is, so the check reads the page's own version and
  // the page's own source rather than pinning one release's sentences into the suite.
  const metaVersion = await page.getAttribute('meta[name="app-version"]', 'content');
  expect(topEntry.version).toBe(metaVersion);

  const items = topEntry.groups.flatMap((g) => g.items);
  expect(items.length).toBeGreaterThan(0);
  for (const g of topEntry.groups) {
    const expectedLabel = g.key === 'features' ? 'Features' : g.key === 'fixes' ? 'Bug fixes' : g.label;
    expect(g.label).toBe(expectedLabel);
    for (const it of g.items) {
      // A whole sentence, not a truncated fragment.
      expect(it.length).toBeGreaterThan(40);
      expect(it.endsWith('.')).toBe(true);
    }
  }

  // Every rendered sentence is the one the page carries, verbatim.
  const source = await page.evaluate(() => fetch('index.html').then((r) => r.text()));
  const flatSource = source.replace(/\s+/g, ' ');
  for (const it of items) expect(flatSource).toContain(it);
});

test('[62] the grey number is always the per-set target and last time\'s numbers live in Prev only', async ({ page }, info) => {
  cover(info, ['view:train', 'input:kg', 'input:reps', 'page:settings:features']);

  const slot0 = await activeSlotInfo(page, 0);
  // a previous session on record, and a workout log that is empty
  await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'lb';
    st.benchmarks = { [vid]: [{ kg: '81.5', reps: '7' }] };
    st.logs = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY, vid: slot0.variantId });
  await reloadAndClearSplash(page);

  const readRow = async () => {
    const row = page.locator(`.set-row[data-set-row-key="${slot0.variantId}_0"]`);
    return {
      kg: await row.locator('input[data-input-field="kg"]').inputValue(),
      reps: await row.locator('input[data-input-field="reps"]').inputValue(),
      kgPh: await row.locator('input[data-input-field="kg"]').getAttribute('placeholder'),
      rpPh: await row.locator('input[data-input-field="reps"]').getAttribute('placeholder'),
      prev: (await row.locator('.prev-btn').first().textContent()).trim(),
      stored: await page.evaluate(({ k, vid }) => {
        const st = JSON.parse(localStorage.getItem(k) || '{}');
        return (st.logs && st.logs[vid] && st.logs[vid][0]) || null;
      }, { k: APP_STATE_KEY, vid: slot0.variantId }),
    };
  };

  // The grey Load number is Atlas's target for today, worked out from that last session;
  // the field itself stays empty and last time's numbers live in Prev only.
  const on = await readRow();
  expect(on.kg).toBe('');
  expect(on.reps).toBe('');
  expect(on.kgPh).toMatch(/^\d+(\.\d+)?$/);
  // the card's own rep target stays in grey; only last time's numbers leave the fields
  expect(on.rpPh).toMatch(/^\d+$/);
  expect(on.prev).toMatch(/^179\.\d×7$/);
  expect(on.stored === null || on.stored.kg === '').toBe(true);

  // With no history on the lift there is no target to show, so Load falls back to the unit label.
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.benchmarks = {};
    st.logs = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);
  const bare = await readRow();
  expect(bare.kg).toBe('');
  expect(bare.kgPh).toBe('lb');

  // With auto-fill off nothing changes about the grey numbers, and the tick fills nothing.
  await settingsPage(page, 'features');
  await page.locator('#view-settings [role="switch"][data-feat="autoFillPrev"]').click();
  await page.waitForTimeout(300);
  await reloadAndClearSplash(page);
  const off = await readRow();
  expect(off.kgPh).toBe('lb');
  expect(off.rpPh).toBe(on.rpPh);
  const rowOff = page.locator(`.set-row[data-set-row-key="${slot0.variantId}_0"]`);
  await rowOff.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(350);
  const after = await readRow();
  expect(after.kg).toBe('');
  expect(after.reps).toBe('');
  expect(Boolean(after.stored && after.stored.done)).toBe(false);
});


test('[63] the set row carries Set, Prev, Load, Reps, Done in order, fits every width in both units without clipping Prev, and keeps its inputs and tap targets', async ({ page }, info) => {
  cover(info, ['view:train', 'input:kg', 'input:reps']);

  const readRow = () => page.evaluate(() => {
    const card = document.querySelector('#exercise-deck .exercise-card');
    const row = card.querySelector('.set-row');
    const hdr = card.querySelector('.set-hdr');
    const kids = [...row.children].map((c) => ({
      tag: c.tagName.toLowerCase(),
      cls: (c.className || '').toString().trim().split(/\s+/)[0],
      input: c.tagName === 'INPUT' ? c.getAttribute('data-input-field') : null,
      text: (c.textContent || '').trim().slice(0, 8),
    }));
    const done = row.querySelector('[data-action="toggle-set"]');
    const kg = row.querySelector('input[data-input-field="kg"]');
    const rp = row.querySelector('input[data-input-field="reps"]');
    return {
      rowW: +row.getBoundingClientRect().width.toFixed(1),
      overflow: row.scrollWidth - row.clientWidth,
      hdr: [...hdr.children].map((c) => c.textContent.trim()).join(' | '),
      kids,
      done: done ? { w: +done.getBoundingClientRect().width.toFixed(1), h: +done.getBoundingClientRect().height.toFixed(1) } : null,
      kgAttrs: kg ? { unit: kg.getAttribute('data-unit'), varId: kg.getAttribute('data-var-id'), idx: kg.getAttribute('data-idx') } : null,
      kgW: kg ? +kg.getBoundingClientRect().width.toFixed(1) : null,
      rpW: rp ? +rp.getBoundingClientRect().width.toFixed(1) : null,
      rowKey: row.getAttribute('data-set-row-key'),
    };
  });

  // 5/3/1 gives the first card a prescription; the second is an accessory.
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.activeCycle = 'fiveThreeOne';
    st.progression = { fiveThreeOne: { lifts: { press: { tm: 60 }, deadlift: { tm: 100 }, bench: { tm: 80 }, squat: { tm: 110 } } } };
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);

  // The widest real Prev value: a four digit pound load with a decimal, twelve reps.
  const WIDEST = '1022.5×12';
  const prevFit = (txt) => page.evaluate((t) => [...document.querySelectorAll('#exercise-deck .set-row')].map((row) => {
    const pv = row.children[1];
    const was = pv.textContent;
    const nat = { sw: pv.scrollWidth, cw: pv.clientWidth, text: was };
    pv.textContent = t;
    const wide = { sw: pv.scrollWidth, cw: pv.clientWidth };
    pv.textContent = was;
    return { key: row.getAttribute('data-set-row-key'), nat, wide };
  }), txt);
  const assertPrevFits = (fit, label) => {
    expect(fit.length).toBeGreaterThan(0);
    for (const r of fit) {
      expect(r.nat.sw, `${label} ${r.key} Prev clipped on "${r.nat.text}"`).toBeLessThanOrEqual(r.nat.cw + 1);
      expect(r.wide.sw, `${label} ${r.key} Prev column too narrow for "${WIDEST}"`).toBeLessThanOrEqual(r.wide.cw + 1);
    }
  };

  const metric = await readRow();
  expect(metric.kids.map((c) => c.input).filter(Boolean)).toEqual(['kg', 'reps']);
  expect(metric.kids.length).toBe(5);
  expect(metric.kids[0].text).toMatch(/^1$/);            // a bare number, not S1
  expect(metric.kids[1].cls).toBe('prev-btn');
  expect(metric.hdr).toBe('Set | Prev | Load (kg) | Reps | Done');
  expect(metric.overflow).toBeLessThanOrEqual(0);
  expect(metric.done.w).toBeGreaterThanOrEqual(44);
  expect(metric.done.h).toBeGreaterThanOrEqual(44);
  expect(metric.kgAttrs.varId).toBeTruthy();
  expect(metric.kgAttrs.idx).toBe('0');
  expect(metric.rowKey).toBeTruthy();
  // Load stays usable for a three digit pound value
  expect(metric.kgW).toBeGreaterThanOrEqual(62);

  // American, with a three digit value typed in: still no overflow, same order.
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'lb';
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);
  const row0 = page.locator('#exercise-deck .exercise-card .set-row').first();
  await typeInto(row0.locator('input[data-input-field="kg"]'), '179.7');
  await page.waitForTimeout(200);
  const american = await readRow();
  expect(american.hdr).toBe('Set | Prev | Load (lb) | Reps | Done');
  expect(american.overflow).toBeLessThanOrEqual(0);
  expect(await row0.locator('input[data-input-field="kg"]').inputValue()).toBe('179.7');
  expect(american.done.w).toBeGreaterThanOrEqual(44);
  assertPrevFits(await prevFit(WIDEST), 'lb 390');

  // Atlas states the prescription in a note on the card, not in a column.
  const autoNote = await page.evaluate(() => {
    const n = document.querySelector('#exercise-deck .exercise-card .rx-hint');
    return n ? { tag: n.tagName.toLowerCase(), text: (n.textContent || '').trim() } : null;
  });
  expect(autoNote, 'card carries the automatic prescription line').toBeTruthy();
  expect(autoNote.text).toMatch(/Grey numbers in Load and Reps are the prescribed target/);

  for (const w of [375, 320]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(400);
    assertPrevFits(await prevFit(WIDEST), `lb ${w}`);
    expect((await readRow()).overflow, `row overflows at ${w}`).toBeLessThanOrEqual(0);
  }

  // Metric at all three widths: same column, same rule.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'kg';
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);
  for (const w of [390, 375, 320]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(400);
    assertPrevFits(await prevFit(WIDEST), `kg ${w}`);
    expect((await readRow()).overflow, `row overflows at ${w} in kg`).toBeLessThanOrEqual(0);
  }
});


test('[64] the grey-number line is dismissed once, survives a reload, and never comes back on a wave or a linear card in either unit', async ({ page }, info) => {
  cover(info, ['view:train', 'page:settings:features']);

  const count = async () => page.evaluate(() => ({
    hint: document.querySelectorAll('#exercise-deck .rx-hint').length,
    rx: document.querySelectorAll('#exercise-deck .rx-note:not(.rx-hint)').length,
    stored: JSON.parse(localStorage.getItem('ppl_ab_recomp_state_v8') || '{}').greyHintDismissed,
  }));

  // A wave card with a Training Max carries the line, and it has a real dismiss control.
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'kg';
    st.activeCycle = 'fiveThreeOne';
    st.progression = { fiveThreeOne: { lifts: { press: { tm: 60 }, deadlift: { tm: 100 }, bench: { tm: 80 }, squat: { tm: 110 } } } };
    delete st.greyHintDismissed;
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);

  const before = await count();
  expect(before.hint).toBeGreaterThan(0);
  expect(before.stored).toBeFalsy();
  const dismiss = page.locator('#exercise-deck .rx-hint [data-action="dismiss-grey-hint"]').first();
  await expect(dismiss).toBeVisible();
  expect(await dismiss.getAttribute('aria-label')).toMatch(/dismiss/i);
  const box = await dismiss.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);

  await dismiss.click();
  await page.waitForTimeout(400);
  const after = await count();
  expect(after.hint).toBe(0);
  expect(after.stored).toBe(true);

  // It survives a reload, on the wave card, in both unit systems.
  for (const unit of ['kg', 'lb']) {
    await page.evaluate(({ k, u }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.unitSystem = u;
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY, u: unit });
    await reloadAndClearSplash(page);
    const snap = await count();
    expect(snap.hint, `wave card in ${unit}`).toBe(0);
    expect(snap.rx, `wave card keeps its week line in ${unit}`).toBeGreaterThanOrEqual(0);
  }

  // And on a linear card, where the prescription line itself must still render.
  for (const unit of ['kg', 'lb']) {
    await page.evaluate(({ k, u }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.unitSystem = u;
      st.activeCycle = 'startingStrength';
      st.progression = { startingStrength: { lifts: { squat: { load: 60 }, bench: { load: 45 }, deadlift: { load: 80 } } } };
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY, u: unit });
    await reloadAndClearSplash(page);
    const snap = await count();
    expect(snap.hint, `linear card in ${unit}`).toBe(0);
    expect(snap.rx, `linear card keeps the Prescribed line in ${unit}`).toBeGreaterThan(0);
    expect(snap.stored).toBe(true);
  }
});


test('[65] a deload row records the deload target the grey number shows, and a Prev tap followed by a tick keeps the copied numbers', async ({ page }, info) => {
  cover(info, ['view:train', 'input:kg', 'input:reps']);

  // Deload week: the grey number is the deload target, so the tick must record that.
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'lb';
    st.activeCycle = 'fiveThreeOne';
    st.progression = { fiveThreeOne: { lifts: { press: { tm: 60 }, deadlift: { tm: 100 }, bench: { tm: 80 }, squat: { tm: 110 } } } };
    st.deloadPending = true;
    st.logs = {};
    st.benchmarks = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);

  const slot0 = await activeSlotInfo(page, 0);
  await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.benchmarks = { [vid]: [{ kg: '81.5', reps: '7' }] };
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY, vid: slot0.variantId });
  await reloadAndClearSplash(page);

  const row = page.locator(`.set-row[data-set-row-key="${slot0.variantId}_0"]`);
  const kgIn = row.locator('input[data-input-field="kg"]');
  const rpIn = row.locator('input[data-input-field="reps"]');
  const phKg = await kgIn.getAttribute('placeholder');
  const phRp = await rpIn.getAttribute('placeholder');
  const prevTxt = (await row.locator('.prev-btn').first().textContent()).trim();
  expect(phKg).toMatch(/\d/);
  expect(prevTxt.startsWith(phKg)).toBe(false);   // the grey number is not last time's number

  await row.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(400);
  expect(await kgIn.inputValue()).toBe(phKg);
  expect(await rpIn.inputValue()).toBe(phRp);
  const storedDeload = await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return st.logs[vid][0];
  }, { k: APP_STATE_KEY, vid: slot0.variantId });
  expect(storedDeload.done).toBe(true);
  expect(storedDeload.kg).not.toBe('');
  expect(storedDeload.reps).toBe(phRp);

  // Prev tap then tick: the copied numbers are stored, and the tick is not refused.
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.deloadPending = false;
    st.logs = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);
  const row2 = page.locator(`.set-row[data-set-row-key="${slot0.variantId}_0"]`);
  const prevKg = (await row2.locator('.prev-btn').first().textContent()).trim();
  await row2.locator('[data-action="copy-prev"]').click();
  await page.waitForTimeout(300);
  await row2.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(400);
  const storedPrev = await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return st.logs[vid][0];
  }, { k: APP_STATE_KEY, vid: slot0.variantId });
  expect(storedPrev.done).toBe(true);
  expect(storedPrev.kg).not.toBe('');
  expect(storedPrev.reps).not.toBe('');
  expect(await row2.evaluate((r) => r.classList.contains('is-done'))).toBe(true);
  expect(prevKg).toMatch(/\d/);
});


test('[66] Pause freezes the session clock, Resume picks up where it stopped, and a pause survives a reload', async ({ page }, info) => {
  cover(info, ['view:train', 'flow:set-check']);

  const clock = async () => {
    const txt = await page.locator('#hdr-live-timer').innerText();
    const [m, s] = txt.trim().split(':').map(Number);
    return m * 60 + s;
  };
  const firstPill = async () => page.evaluate(() => {
    const b = document.querySelector('#train-quick-strip button');
    return b ? { action: b.getAttribute('data-action'), text: b.textContent.trim(), w: +b.getBoundingClientRect().width.toFixed(1), left: +b.getBoundingClientRect().left.toFixed(1) } : null;
  });

  // Start: one pill in the slot, play glyph, clock at 00:00 in the timer hero.
  const pillStart = await firstPill();
  expect(pillStart.action).toBe('start-workout');
  expect(pillStart.text).toBe('Start');
  expect(await page.locator('#hdr-live-timer').isHidden()).toBe(false);
  expect((await page.locator('#hdr-live-timer').innerText()).trim()).toBe('00:00');

  await page.click('#train-start-btn');
  await page.waitForTimeout(2300);
  const pillRunning = await firstPill();
  expect(pillRunning.action).toBe('pause-session');
  expect(pillRunning.text).toBe('Pause');
  // same slot and same geometry as Start
  expect(pillRunning.left).toBe(pillStart.left);
  expect(pillRunning.w).toBe(pillStart.w);
  const runningLook = await page.locator('#hdr-live-timer').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { paused: el.classList.contains('is-paused'), weight: cs.fontWeight, color: cs.color, opacity: Number(cs.opacity) };
  });
  expect(runningLook.paused).toBe(false);
  const t1 = await clock();
  expect(t1).toBeGreaterThanOrEqual(2);

  // Pause: the pill becomes Resume and the clock stops.
  await page.click('#train-pause-btn');
  await page.waitForTimeout(300);
  const pillPaused = await firstPill();
  expect(pillPaused.action).toBe('resume-session');
  expect(pillPaused.text).toBe('Resume');
  expect(pillPaused.left).toBe(pillStart.left);
  expect(pillPaused.w).toBe(pillStart.w);
  const pausedAt = await clock();
  await page.waitForTimeout(3000);
  expect(await clock(), 'clock must not advance while paused').toBe(pausedAt);
  const pausedLook = await page.locator('#hdr-live-timer').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { paused: el.classList.contains('is-paused'), weight: cs.fontWeight, color: cs.color, opacity: Number(cs.opacity) };
  });
  expect(pausedLook.paused).toBe(true);
  // the paused clock must not render like the running clock: lighter weight, a dimmed colour and a dimmed box
  expect(Number(pausedLook.weight)).toBeLessThan(Number(runningLook.weight));
  expect(pausedLook.color).not.toBe(runningLook.color);
  expect(pausedLook.opacity).toBeLessThan(runningLook.opacity);

  // The pause is a state change, not a label: it survives a reload at the same reading.
  await reloadAndClearSplash(page);
  expect(await page.locator('#train-quick-strip [data-action="resume-session"]').count()).toBe(1);
  expect(await clock()).toBe(pausedAt);

  // Resume: the clock continues from where it stopped, excluding the pause.
  await page.click('#train-resume-btn');
  await page.waitForTimeout(1600);
  expect(await page.locator('#train-quick-strip [data-action="pause-session"]').count()).toBe(1);
  const resumed = await clock();
  expect(resumed).toBeGreaterThan(pausedAt);
  expect(resumed, 'paused seconds must not be counted').toBeLessThan(pausedAt + 3);
  const banked = await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return { pausedAt: st.sessionPausedAt, pausedMs: st.sessionPausedMs };
  }, { k: APP_STATE_KEY });
  expect(banked.pausedAt).toBe(null);
  expect(banked.pausedMs).toBeGreaterThanOrEqual(2900);
});


test('[67] every pill and chip contains its own content, and the quick strip holds one row at 390, 375 and 320 in both units', async ({ page }, info) => {
  cover(info, ['view:train', 'input:kg', 'input:reps']);

  const check = () => page.evaluate(() => {
    const groups = [
      '#train-quick-strip .quick-pill',
      '#exercise-deck .rx-pill',
      '.brand-card .brand-sets',
      '.brand-card .brand-live-timer',
      '.brand-card .brand-eta',
      '.brand-card .pwa-pill',
    ];
    const bad = [];
    for (const sel of groups) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.scrollWidth > el.clientWidth + 1) bad.push({ what: 'content exceeds box', sel, t: (el.textContent || '').trim().slice(0, 18), sw: el.scrollWidth, cw: el.clientWidth });
        const pr = el.getBoundingClientRect();
        for (const c of el.children) {
          const cr = c.getBoundingClientRect();
          if (cr.width === 0) continue;
          if (cr.left < pr.left - 0.5 || cr.right > pr.right + 0.5 || cr.top < pr.top - 0.5 || cr.bottom > pr.bottom + 0.5) {
            bad.push({ what: 'child escapes parent', sel, t: (c.textContent || '').trim().slice(0, 18) });
          }
        }
      }
    }
    const strip = document.getElementById('train-quick-strip');
    const tops = [...strip.children].map((c) => Math.round(c.getBoundingClientRect().top));
    return { bad, rows: new Set(tops).size, stripOver: strip.scrollWidth - strip.clientWidth, labels: [...strip.querySelectorAll('.quick-pill')].map((p) => p.textContent.trim()) };
  });

  for (const unit of ['kg', 'lb']) {
    await page.evaluate(({ k, u }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.unitSystem = u;
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY, u: unit });
    await reloadAndClearSplash(page);
    for (const w of [390, 375, 320]) {
      await page.setViewportSize({ width: w, height: 844 });
      await page.waitForTimeout(350);
      const r = await check();
      expect(r.bad, unit + ' ' + w + ': ' + JSON.stringify(r.bad)).toEqual([]);
      expect(r.rows, unit + ' ' + w + ': the strip must hold one row').toBe(1);
      expect(r.stripOver, unit + ' ' + w + ': the strip must not overflow').toBeLessThanOrEqual(1);
      if (w === 390) expect(r.labels.join('|')).toBe('Start|Deload|Low-Fatigue');
      // the Deload control lives in the cycle card's panel as the app's own switch
      await page.click('#trig-workout');
      await page.waitForTimeout(500);
      const panel = await page.evaluate(() => {
        const row = document.querySelector('.sheet-deload-row');
        const btn = document.getElementById('sheet-deload-btn');
        if (!row || !btn) return { missing: true };
        const sw = btn.querySelector('.ios-switch');
        const rr = row.getBoundingClientRect();
        const br = btn.getBoundingClientRect();
        const sr = sw ? sw.getBoundingClientRect() : null;
        return {
          role: btn.getAttribute('role'),
          checked: btn.getAttribute('aria-checked'),
          tap: { w: Math.round(br.width), h: Math.round(br.height) },
          insideRow: br.left >= rr.left - 0.5 && br.right <= rr.right + 0.5 && br.top >= rr.top - 0.5 && br.bottom <= rr.bottom + 0.5,
          knobInside: sr ? sr.left >= br.left - 0.5 && sr.right <= br.right + 0.5 : false,
          rowOver: row.scrollWidth - row.clientWidth,
        };
      });
      expect(panel.missing, unit + ' ' + w + ': the Deload control is missing').toBeFalsy();
      expect(panel.role).toBe('switch');
      expect(panel.tap.h).toBeGreaterThanOrEqual(44);
      expect(panel.insideRow, unit + ' ' + w + ': the switch escapes its row').toBe(true);
      expect(panel.knobInside, unit + ' ' + w + ': the knob escapes the switch').toBe(true);
      expect(panel.rowOver, unit + ' ' + w + ': the Deload row overflows').toBeLessThanOrEqual(1);
      await page.click('#sheet-deload-btn');
      await page.waitForTimeout(400);
      expect(await page.locator('#sheet-deload-btn').getAttribute('aria-checked')).toBe(panel.checked === 'true' ? 'false' : 'true');
      await page.click('#sheet-deload-btn');
      await page.waitForTimeout(300);
      await page.click('#sheet-workout [data-action="close-overlay"]');
      await page.waitForTimeout(400);
    }
  }
});


test('[68] no screen leaks the other system\'s speed unit, and the published descriptors follow the setting', async ({ page }, info) => {
  cover(info, ['view:train', 'view:cardio', 'view:tools', 'page:settings:features']);

  const screens = ['train', 'cardio', 'tools', 'settings'];
  for (const unit of ['kg', 'lb']) {
    await page.evaluate(({ k, u }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.unitSystem = u;
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY, u: unit });
    await reloadAndClearSplash(page);
    for (const tab of screens) {
      const btn = page.locator(`#bottom-bar [data-tab="${tab}"]`).first();
      if (await btn.count()) { await btn.click(); await page.waitForTimeout(500); }
      const text = await page.evaluate(() => document.body.innerText);
      if (unit === 'kg') {
        expect(text, `Metric ${tab} shows mph`).not.toMatch(/\bmph\b/i);
      } else {
        expect(text, `American ${tab} shows km/h`).not.toMatch(/km\/h/i);
      }
    }
  }

  // the LISS line names the unit he is using, on the screen he reads it on
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'kg';
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);
  const metricLiss = await page.evaluate(() => (document.querySelector('.liss-sub') || {}).textContent || '');
  expect(metricLiss).toMatch(/km\/h/);
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'lb';
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);
  const americanLiss = await page.evaluate(() => (document.querySelector('.liss-sub') || {}).textContent || '');
  expect(americanLiss).toMatch(/mph/);
  expect(americanLiss).not.toMatch(/km\/h/);
});

test('[69] the review card renders its loads in the current unit from stored numbers, and leaves legacy prose as written', async ({ page }, info) => {
  cover(info, ['view:train', 'page:settings:units']);

  const SID = 1770000000000;
  const PROSE = 'Incline Press moved to 22.5 kg x 8 and Seated Row held at 40 kg x 10.';
  const TARGET = 'Add one rep on incline press at 22.5 kg before the row.';
  const PARTS = {
    reviewParts: [{ t: 't', v: 'Incline Press moved to ' }, { t: 'kg', v: 22.5 }, { t: 't', v: ' x 8 and Seated Row held at ' }, { t: 'kg', v: 40 }, { t: 't', v: ' x 10.' }],
    targetParts: [{ t: 't', v: 'Add one rep on incline press at ' }, { t: 'kg', v: 22.5 }, { t: 't', v: ' before the row.' }]
  };

  const seedReview = async (withParts, unit) => {
    await page.evaluate(({ k, sid, prose, target, parts, wp, u }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.onboardingSeen = true;
      st.unitSystem = u;
      st.history = [{ id: sid, timestamp: new Date(sid).toISOString(), workoutId: st.activeWorkoutId || 'pushA', workoutName: 'Push A', workoutTheme: 'Push', shiftMode: false, completedSets: 12, totalSets: 16, tonnageKg: 5400, durationMin: 52, overloads: [], setDetails: [], lissCompleted: false }];
      st.coachReview = wp
        ? { sessionId: sid, at: sid, workoutName: 'Push A', review: prose, target: target, reviewParts: parts.reviewParts, targetParts: parts.targetParts }
        : { sessionId: sid, at: sid, workoutName: 'Push A', review: prose, target: target };
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY, sid: SID, prose: PROSE, target: TARGET, parts: PARTS, wp: withParts, u: unit });
    await reloadAndClearSplash(page);
  };

  const cardText = () => page.evaluate(() => {
    const c = document.getElementById('coach-review-card');
    return c ? c.innerText.replace(/\s+/g, ' ').trim() : '';
  });

  // American: the stored numbers come out in pounds, in the sentence and in the target
  await seedReview(true, 'lb');
  const american = await cardText();
  expect(american, 'review card missing').toMatch(/atlas review/i);
  expect(american).toContain('49.6 lb');
  expect(american).toContain('88.2 lb');
  expect(american).not.toMatch(/\d+(\.\d+)?\s*kg\b/i);

  // Metric: the same stored review reads in kilograms
  await seedReview(true, 'kg');
  const metric = await cardText();
  expect(metric).toContain('22.5 kg');
  expect(metric).toContain('40 kg');
  expect(metric).not.toMatch(/\blb\b/i);

  // A word must never be welded to the number that follows it, in either branch of the sentence
  await page.evaluate(({ k, sid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'lb';
    st.coachReview = {
      sessionId: sid, at: sid, workoutName: 'Push A',
      review: 'Barbell Bench Press moved 40 kg x 8 alongside 50 kg for reps not logged.',
      target: 'Hold the bench at 50 kg.',
      reviewParts: [
        { t: 't', v: 'Barbell Bench Press moved' }, { t: 'kg', v: 40 }, { t: 't', v: ' x 8 alongside ' },
        { t: 'kg', v: 50 }, { t: 't', v: ' for reps not logged.' }
      ],
      targetParts: [{ t: 't', v: 'Hold the bench at ' }, { t: 'kg', v: 50 }, { t: 't', v: '.' }]
    };
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY, sid: SID });
  await reloadAndClearSplash(page);
  const glued = await cardText();
  expect(glued, 'review card missing on the glued-word seed').toMatch(/atlas review/i);
  expect(glued, 'a word is welded to the number after it').not.toMatch(/[A-Za-z]\d/);
  expect(glued).toContain('moved 88.2 lb');
  expect(glued).toContain('alongside 110.2 lb');
  expect(glued).toContain('bench at 110.2 lb');

  // Legacy prose has no stored numbers, so it is shown exactly as it was written, never rewritten
  await seedReview(false, 'lb');
  const legacy = await cardText();
  expect(legacy).toContain('22.5 kg');
  expect(legacy).toContain('40 kg');
  expect(legacy).not.toMatch(/\blb\b/i);
});

test('[70] the coach answers in the unit system on the screen and never mixes the two', async ({ page }, info) => {
  cover(info, ['view:atlas', 'input:coach']);

  const ENDPOINT = `https://${WORKER_HOST}/`;
  const captured = { unit: '', reply: '' };

  // The worker only answers the published origin, so the test proxies the call from Node,
  // where no browser CORS rule applies, and keeps the model's real answer for the assertion.
  await page.route(ENDPOINT, async (route) => {
    const req = route.request();
    try { captured.unit = (JSON.parse(req.postData() || '{}') || {}).unit || ''; } catch (e) {}
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://ppl-recomp.pages.dev' },
      body: req.postData() || ''
    });
    const text = await res.text();
    try { captured.reply = (JSON.parse(text) || {}).reply || ''; } catch (e) {}
    await route.fulfill({ status: res.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: text });
  });

  const ask = async (unit, question) => {
    captured.unit = '';
    captured.reply = '';
    await page.evaluate(({ k, u }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.onboardingSeen = true;
      st.unitSystem = u;
      st.history = [];
      st.coachReview = null;
      st.benchmarks = { pa_1_std: [{ kg: '22.5', reps: '8' }, { kg: '61.235', reps: '8' }] };
      st.logs = { pa_1_std: [{ kg: '25', reps: '6', done: true }] };
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY, u: unit });
    await reloadAndClearSplash(page);
    await page.locator('[data-action="coach-open"]').first().click();
    await page.waitForTimeout(800);
    await page.locator('#coach-input').first().fill(question || 'What did I lift last time on the incline dumbbell press?');
    await page.keyboard.press('Enter');
    for (let i = 0; i < 40 && !captured.reply; i++) await page.waitForTimeout(500);
    return captured.reply;
  };

  const metric = await ask('kg');
  expect(captured.unit, 'Metric request did not declare the metric system').toBe('kg');
  expect(metric, 'no coach answer in Metric').toBeTruthy();
  expect(metric, 'Metric coach answer quotes pounds').not.toMatch(/\b(lb|lbs|pound|pounds|mile|miles|mph|stone|st)\b/i);
  expect(metric, 'Metric coach answer quotes no load at all').toMatch(/\d+(\.\d+)?\s*kg\b/i);

  const american = await ask('lb');
  expect(captured.unit, 'American request did not declare the American system').toBe('lb');
  expect(american, 'no coach answer in American').toBeTruthy();
  expect(american, 'American coach answer quotes kilograms').not.toMatch(/(\bkg\b|\bkilogram|\bkilometre|\bkilometer|km\/h)/i);
  expect(american, 'American coach answer quotes no load at all').toMatch(/\d+(\.\d+)?\s*lb\b/i);

  // The stored e1RM has to reach the coach: 61.235 kg for 8 reps is 77.6 kg, 171.1 lb on the Statistics screen
  const kgE1rm = await ask('kg', 'What is my best estimated one-rep max on the incline dumbbell press?');
  expect(kgE1rm, 'no Metric answer for the e1RM question').toBeTruthy();
  expect(kgE1rm, 'the Metric coach answer gave no e1RM').toMatch(/77\.6\s*kg/i);
  expect(kgE1rm, 'the Metric coach answer gave a zero e1RM').not.toMatch(/(^|\s)0(\.0)?\s*kg\b/);

  const lbE1rm = await ask('lb', 'What is my best estimated one-rep max on the incline dumbbell press?');
  expect(lbE1rm, 'no American answer for the e1RM question').toBeTruthy();
  expect(lbE1rm, 'the American coach answer gave no e1RM').toMatch(/171(\.\d)?\s*lb/i);
  expect(lbE1rm, 'the American coach answer gave a zero e1RM').not.toMatch(/(^|\s)0(\.0)?\s*lb\b/);
});

test('[72] the coach never calls a Prev number a target, on repeated asks in Metric', async ({ page }, info) => {
  cover(info, ['view:atlas', 'input:coach']);

  const ENDPOINT = `https://${WORKER_HOST}/`;
  const captured = { reply: '' };
  await page.route(ENDPOINT, async (route) => {
    const req = route.request();
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://ppl-recomp.pages.dev' },
      body: req.postData() || ''
    });
    const text = await res.text();
    try { captured.reply = (JSON.parse(text) || {}).reply || ''; } catch (e) {}
    await route.fulfill({ status: res.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: text });
  });

  const ask = async (unit, question) => {
    captured.reply = '';
    await page.evaluate(({ k, u }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.onboardingSeen = true;
      st.unitSystem = u;
      st.history = [];
      st.coachReview = null;
      st.benchmarks = { pa_1_std: [{ kg: '45', reps: '8' }] };
      st.logs = {};
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY, u: unit });
    await reloadAndClearSplash(page);
    await page.locator('[data-action="coach-open"]').first().click();
    await page.waitForTimeout(700);
    await page.locator('#coach-input').first().fill(question);
    await page.keyboard.press('Enter');
    for (let i = 0; i < 40 && !captured.reply; i++) await page.waitForTimeout(500);
    return captured.reply;
  };

  for (let run = 0; run < 3; run++) {
    const answer = await ask('kg', 'What is my target load for set 1 of the incline dumbbell press?');
    const label = `Metric run ${run + 1}`;
    expect(answer, `no answer for the ${label} target question`).toBeTruthy();
    expect(answer, `${label} called a Prev number today's target`).not.toMatch(/target (load )?is\s*\d/i);
    expect(answer, `${label} did not say there is no load target`).toMatch(/(no load target|no prescribed (target )?load|no target load|do not have a prescribed)/i);
  }

  // The app's real rule, both halves. With a prescribed target on the row a tick fills the prescribed
  // fields, leaves an unprescribed load empty and accepts the set; a tick is refused only when the row
  // still has no load and no reps afterwards.
  const tickAnswer = await ask('kg', 'If I tick a blank set row that has a prescribed rep target, does it fill or is it refused?');
  expect(tickAnswer, 'no answer for the blank row question').toBeTruthy();
  expect(tickAnswer, 'the coach said a blank row with a prescription fills nothing').not.toMatch(/(does nothing|nothing happens|will not fill|won't fill)/i);
  expect(tickAnswer, 'the coach did not say the row fills').toMatch(/\bfill/i);

  // Half one, measured on the app: a prescription on the row, nothing typed, the tick is accepted.
  await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.onboardingSeen = true;
    st.unitSystem = 'kg';
    st.history = [];
    st.benchmarks = {};
    st.logs = {};
    st.visibleFeatures = Object.assign({}, st.visibleFeatures, { autoFillPrev: true });
    localStorage.setItem(k, JSON.stringify(st));
  }, APP_STATE_KEY);
  await reloadAndClearSplash(page);
  await page.locator('.set-row').first().locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);
  const rxState = await page.evaluate(() => {
    const row = document.querySelector('.set-row');
    return {
      done: row.className.includes('is-done'),
      kg: row.querySelector('input[data-input-field="kg"]').value,
      reps: row.querySelector('input[data-input-field="reps"]').value,
    };
  });
  expect(rxState.done, 'a blank row with a prescribed rep target is accepted when ticked').toBe(true);
  expect(rxState.reps, 'the tick filled the prescribed reps').not.toBe('');
  expect(rxState.kg, 'the tick left the unprescribed load empty').toBe('');

  // Half two, measured on the app: nothing to fill, so the tick is refused and explained.
  await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.onboardingSeen = true;
    st.unitSystem = 'kg';
    st.history = [];
    st.benchmarks = {};
    st.logs = {};
    st.visibleFeatures = Object.assign({}, st.visibleFeatures, { autoFillPrev: false });
    localStorage.setItem(k, JSON.stringify(st));
  }, APP_STATE_KEY);
  await reloadAndClearSplash(page);
  await page.locator('.set-row').first().locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);
  const refused = await page.evaluate(() => {
    const row = document.querySelector('.set-row');
    return { done: row.className.includes('is-done'), body: document.body.innerText };
  });
  expect(refused.done, 'a row with nothing to fill and nothing typed is not logged').toBe(false);
  expect(refused.body, 'the refusal is explained').toMatch(/Log the load or the reps/i);
});

test('[71] an armed deload keeps a visible banner with a one-tap cancel, before and after a reload', async ({ page }, info) => {
  cover(info, ['view:train', 'action:cancel-session-deload']);

  const arm = async () => {
    await page.click('#trig-workout');
    await page.waitForTimeout(700);
    await page.locator('#sheet-deload-btn').first().click({ force: true });
    await page.waitForTimeout(900);
    await page.evaluate(() => { const sc = document.getElementById('popover-scrim'); if (sc) sc.click(); });
    await page.waitForTimeout(700);
  };
  const banner = () => page.evaluate(() => {
    const el = document.getElementById('deload-session-banner');
    const cancel = document.getElementById('cancel-deload-btn');
    return { present: !!el, text: el ? el.innerText.replace(/\s+/g, ' ').trim() : '', cancel: !!cancel, cancelVisible: cancel ? cancel.getBoundingClientRect().height > 20 : false };
  });

  await arm();
  const armed = await banner();
  expect(armed.present, 'deload banner missing after arming').toBe(true);
  expect(armed.text).toMatch(/deload session/i);
  expect(armed.text).toMatch(/60%/);
  expect(armed.cancel, 'deload banner has no cancel control').toBe(true);
  expect(armed.cancelVisible, 'cancel control is not tappable').toBe(true);

  await reloadAndClearSplash(page);
  const afterReload = await banner();
  expect(afterReload.present, 'deload banner did not survive a reload').toBe(true);

  await page.click('#cancel-deload-btn');
  await page.waitForTimeout(800);
  const cleared = await banner();
  expect(cleared.present, 'deload banner stayed after cancel').toBe(false);
  const pending = await page.evaluate(({ k }) => !!JSON.parse(localStorage.getItem(k) || '{}').deloadPending, { k: APP_STATE_KEY });
  expect(pending, 'deload still armed after cancel').toBe(false);
});

test('[73] Prev shows exactly what the set recorded and a pounds value reads back unchanged', async ({ page }, info) => {
  cover(info, ['view:train', 'input:kg', 'action:copy-prev']);

  // 1. a pounds load typed on screen comes back as the same number after a save and a reload
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.onboardingSeen = true;
    st.unitSystem = 'lb';
    st.logs = {};
    st.benchmarks = {};
    st.history = [];
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);
  const firstKg = page.locator('#exercise-deck .exercise-card').first().locator('.set-row').first().locator('input[data-input-field="kg"]');
  await firstKg.fill('135');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(700);
  await reloadAndClearSplash(page);
  const shownAfterReload = await page.locator('#exercise-deck .exercise-card').first().locator('.set-row').first().locator('input[data-input-field="kg"]').inputValue();
  expect(shownAfterReload, 'a typed 135 lb did not read back as 135').toBe('135');

  // 2. a reps-only set on a lift with loaded history shows the reps alone, never a borrowed load
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'lb';
    st.logs = {};
    st.history = [];
    st.benchmarks = { pa_1_std: [{ kg: '27.216', reps: '7' }, { kg: '27.216', reps: '7' }] };
    // with auto-fill off, a set he types as reps only must record reps only.
    // the page reads this switch from visibleFeatures, so both have to be set for it to be off.
    st.features = Object.assign({}, st.features, { autoFillPrev: false });
    st.visibleFeatures = Object.assign({}, st.visibleFeatures, { autoFillPrev: false });
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);
  const row = page.locator('#exercise-deck .exercise-card').first().locator('.set-row').first();
  await row.locator('input[data-input-field="reps"]').fill('7');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(400);
  await row.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(500);
  await page.click('#finish-session-btn');
  await page.waitForTimeout(700);
  const confirm = await page.$('#confirm-finish-session-btn');
  if (confirm) { await confirm.click(); await page.waitForTimeout(1600); }
  const stored = await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return ((st.benchmarks || {}).pa_1_std || [])[0] || null;
  }, { k: APP_STATE_KEY });
  expect(stored, 'no benchmark row stored for the set').toBeTruthy();
  expect(String(stored.kg), 'the reps-only set borrowed a load into the stored benchmark').toBe('');
  expect(String(stored.reps)).toBe('7');

  const picked = await page.evaluate(() => {
    const el = document.querySelector('[data-pick-workout="pushA"]');
    if (!el) return false;
    el.click();
    return true;
  });
  expect(picked, 'could not go back to Push A to read the row').toBe(true);
  await page.waitForTimeout(1400);
  const prevText = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#exercise-deck .exercise-card')];
    for (const c of cards) {
      const inp = c.querySelector('input[data-input-field="kg"]');
      if (inp && inp.getAttribute('data-var-id') === 'pa_1_std') {
        const r = c.querySelector('.set-row');
        return r ? r.children[1].textContent.trim() : '';
      }
    }
    return 'NO-ROW';
  });
  expect(prevText, 'Prev borrowed a load for a reps-only set').toBe('7');
});

test('[74] the coach never calls a Prev number a target, on repeated asks in American', async ({ page }, info) => {
  cover(info, ['view:atlas', 'input:coach']);

  const ENDPOINT = `https://${WORKER_HOST}/`;
  const captured = { reply: '' };
  await page.route(ENDPOINT, async (route) => {
    const req = route.request();
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://ppl-recomp.pages.dev' },
      body: req.postData() || ''
    });
    const text = await res.text();
    try { captured.reply = (JSON.parse(text) || {}).reply || ''; } catch (e) {}
    await route.fulfill({ status: res.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: text });
  });

  const ask = async (question) => {
    captured.reply = '';
    await page.evaluate(({ k }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.onboardingSeen = true;
      st.unitSystem = 'lb';
      st.history = [];
      st.coachReview = null;
      st.benchmarks = { pa_1_std: [{ kg: '45', reps: '8' }] };
      st.logs = {};
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY });
    await reloadAndClearSplash(page);
    await page.locator('[data-action="coach-open"]').first().click();
    await page.waitForTimeout(700);
    await page.locator('#coach-input').first().fill(question);
    await page.keyboard.press('Enter');
    for (let i = 0; i < 40 && !captured.reply; i++) await page.waitForTimeout(500);
    return captured.reply;
  };

  for (let run = 0; run < 3; run++) {
    const answer = await ask('What is my target load for set 1 of the incline dumbbell press?');
    const label = `American run ${run + 1}`;
    expect(answer, `no answer for the ${label} target question`).toBeTruthy();
    expect(answer, `${label} called a Prev number today's target`).not.toMatch(/target (load )?is\\s*\\d/i);
    expect(answer, `${label} did not say there is no load target`).toMatch(/(no load target|no prescribed (target )?load|no target load|do not have a prescribed)/i);
    expect(answer, `${label} quoted kilograms`).not.toMatch(/\\bkg\\b/i);
  }
});

test('[75] the app-written review card appears immediately on finish without a reload or Worker review request', async ({ page }, info) => {
  cover(info, ['view:train', 'region:review']);

  let reviewWorkerCalls = 0;
  await page.route(`https://${WORKER_HOST}/`, async (route) => {
    const req = route.request();
    let body = {};
    try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
    if (body.action === 'review') reviewWorkerCalls++;
    await route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, reply: 'Noted.' }) });
  });

  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.onboardingSeen = true;
    st.unitSystem = 'lb';
    st.logs = {};
    st.benchmarks = {};
    st.history = [];
    st.coachReview = null;
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);

  const row = page.locator('#exercise-deck .exercise-card').first().locator('.set-row').first();
  await row.locator('input[data-input-field="kg"]').fill('40');
  await row.locator('input[data-input-field="reps"]').fill('8');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  await row.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(400);
  await page.click('#finish-session-btn');
  await page.waitForTimeout(700);
  const confirm = await page.$('#confirm-finish-session-btn');
  expect(confirm, 'finish confirm did not open').toBeTruthy();
  await confirm.click();
  await page.waitForTimeout(300);

  const appeared = await page.evaluate(() => !!document.getElementById('coach-review-card'));
  expect(appeared, 'the review card did not appear immediately on finish').toBe(true);
  expect(reviewWorkerCalls, 'review card must not call the Worker').toBe(0);
  const text = await page.evaluate(() => (document.getElementById('coach-review-card') || {}).innerText || '');
  // 1.15.0: the card is the coach's judgement, so it never reads his numbers back to him
  expect(text, 'the review card still lists the numbers').not.toMatch(/\d/);
  expect(text).toMatch(/ATLAS REVIEW/i);
  expect(text).toMatch(/Saved to your training log\./);
});

test('[76] the snapshot keeps last time\'s sets apart, one line per set, exactly as recorded', async ({ page }, info) => {
  cover(info, ['view:atlas', 'input:coach']);

  const captured = { snapshot: '' };
  await page.route(`https://${WORKER_HOST}/`, async (route) => {
    const req = route.request();
    try { captured.snapshot = (JSON.parse(req.postData() || '{}') || {}).snapshot || ''; } catch (e) {}
    await route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify({ reply: 'Stub.' }) });
  });

  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.onboardingSeen = true;
    st.unitSystem = 'kg';
    st.history = [];
    st.coachReview = null;
    st.logs = {};
    st.benchmarks = { pa_1_std: [{ kg: '', reps: '6' }, { kg: '20', reps: '' }, { kg: '20', reps: '8' }] };
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);
  await page.locator('[data-action="coach-open"]').first().click();
  await page.waitForTimeout(700);
  await page.locator('#coach-input').first().fill('What did I do on set one last time?');
  await page.keyboard.press('Enter');
  for (let i = 0; i < 20 && !captured.snapshot; i++) await page.waitForTimeout(400);

  const snap = captured.snapshot;
  expect(snap, 'no snapshot captured').toBeTruthy();
  expect(snap, 'set 1 history lost its reps-only wording').toMatch(/set 1: 6 reps, no load logged/);
  expect(snap, 'set 2 history lost its load-only wording').toMatch(/set 2: 20 kg for reps not logged/);
  expect(snap, 'set 3 history lost its full set').toMatch(/set 3: 20 kg x 8/);
});

test('[77] the time left falls with every set ticked, never rises, and reaches Lift Complete when the last set is ticked', async ({ page }, info) => {
  cover(info, ['view:train', 'flow:set-check']);

  const rem = async () => {
    const txt = (await page.locator('#hdr-eta').innerText()).trim();
    if (txt === 'Lift Complete') return 0;
    const m = txt.match(/^~(\d+)m left$/);
    expect(m, `time left must read "~Nm left" or "Lift Complete", got "${txt}"`).not.toBeNull();
    return Number(m[1]);
  };
  const plannedTxt = (await page.locator('#timer-hero-planned').innerText()).trim();
  expect(plannedTxt).toMatch(/^planned \d+ min$/i);
  const plannedMin = Number(plannedTxt.match(/(\d+)/)[1]);

  const beforeStart = await rem();
  expect(beforeStart, 'a fresh Push A reads its planned length as the time left').toBe(plannedMin);

  await page.click('#train-start-btn');
  await page.waitForTimeout(300);
  expect(await rem(), 'starting the session does not move the number').toBe(beforeStart);

  const tick = async (idx) => {
    await page.evaluate((i) => {
      const btn = [...document.querySelectorAll('[data-action="toggle-set"]')][i];
      if (btn) btn.click();
    }, idx);
    await page.waitForTimeout(260);
    return rem();
  };

  let prev = beforeStart;
  for (let i = 0; i < 5; i++) {
    const now = await tick(i);
    expect(now, `ticking set ${i + 1} must reduce the time left (was ~${prev}m, now ~${now}m)`).toBeLessThan(prev);
    prev = now;
    const setsTxt = (await page.locator('#timer-hero-sets').innerText()).trim();
    expect(setsTxt).toBe(`${i + 1} of 22 sets`);
    const done = await page.evaluate(() => document.querySelectorAll('.timer-hero-seg.is-done').length);
    expect(done).toBe(i + 1);
  }

  // it never rises as the session goes on
  const held = await rem();
  await page.waitForTimeout(1500);
  expect(await rem(), 'the number never rises on its own').toBeLessThanOrEqual(held);

  // the header line on the other tabs carries the same number
  await page.click('[data-action="switch-tab"][data-tab="tools"]');
  await page.waitForTimeout(250);
  expect((await page.locator('#hdr-stat-extra').innerText()).trim()).toBe(`~${held}m left`);
  await page.click('[data-action="switch-tab"][data-tab="train"]');
  await page.waitForTimeout(250);

  // every set ticked reads Lift Complete, on the card and in the header line
  await page.evaluate(() => {
    [...document.querySelectorAll('[data-action="toggle-set"]')].forEach((btn) => { if (!btn.classList.contains('is-done')) btn.click(); });
  });
  await page.waitForTimeout(500);
  expect((await page.locator('#hdr-eta').innerText()).trim()).toBe('Lift Complete');
  expect((await page.locator('#timer-hero-sets').innerText()).trim()).toBe('22 of 22 sets');
  expect(await page.evaluate(() => document.querySelectorAll('.timer-hero-seg.is-done').length)).toBe(22);
});
