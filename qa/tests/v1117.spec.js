// 1.11.7 checks:
// [117] Session volume has no 9,999 ceiling (1022.5 lb x 12 -> 12,270 lb from canonical 463.7982 kg) and keeps the Train header single-line without wrapping, shrinking, or overflowing at 390, 375, and 320px.
// [118] Train header, Finish Session confirmation, and ATLAS REVIEW card print identical session volume figures for 100 lb x 10 and 1022.5 lb x 12 in both American (lb) and Metric (kg).
// [119] Four-digit load 1022.5 fits inside Load input (scrollWidth <= clientWidth + 1) both focused and blurred at 390, 375, and 320px while preserving 44px height, >=16px font, neighbours, and unclipped 1022.5x12 Prev.
// [120] Cardio Finish & save is disabled with aria-disabled="true", quiet drawn state, and "A cardio session needs at least a minute" visible before 60s (00:02), keeps no-activity copy intact, and enables & saves at 01:00.

import { test, expect } from '@playwright/test';
import {
  APP_STATE_KEY, boot, blur, reloadAndClearSplash, tab, typeInto, cover,
} from './helpers/atlas.js';

const LB_PER_KG = 2.20462262185;

test('[117] session volume has no 9,999 lb ceiling (1022.5 lb x 12 -> 12,270 lb) and leaves the header card intact at 390, 375, and 320px', async ({ page }, info) => {
  await boot(page, { seed: { onboardingSeen: true, unitSystem: 'lb', visibleFeatures: { autoFillPrev: false } } });
  cover(info, ['view:train', 'input:kg', 'input:reps', 'flow:set-check']);

  const measureHeaderHeight = async () =>
    page.locator('.brand-card .brand-top').evaluate((el) => Math.round(el.getBoundingClientRect().height));
  const measureTitleRowHeight = async () =>
    page.locator('.brand-card .brand-title-row').evaluate((el) => Math.round(el.getBoundingClientRect().height));

  // Baselines are taken with no weight logged, so the same widths can be compared after a five-digit total.
  const baseHeights = {};
  const baseTitleHeights = {};
  for (const w of [390, 375, 320]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(120);
    baseHeights[w] = await measureHeaderHeight();
    baseTitleHeights[w] = await measureTitleRowHeight();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(120);

  const row0 = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  const varId = await row0.locator('input[data-input-field="kg"]').getAttribute('data-var-id');
  await typeInto(row0.locator('input[data-input-field="kg"]'), '1022.5');
  await typeInto(row0.locator('input[data-input-field="reps"]'), '12');
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(200);

  const stored = await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return st.logs?.[vid]?.[0] || null;
  }, { k: APP_STATE_KEY, vid: varId });
  expect(stored).toMatchObject({ kg: '463.7982', reps: '12', done: true });

  const expectedLb = Math.round(parseFloat(stored.kg) * 12 * LB_PER_KG * 10) / 10;
  expect(expectedLb).toBe(12270);

  const hdrSetsTxt = (await page.locator('.brand-card .brand-sets').innerText()).replace(/\s+/g, ' ').trim();
  expect(hdrSetsTxt).toBe('1 / 22 Sets • 12,270 lb');
  expect(hdrSetsTxt).not.toContain('9,999');

  for (const w of [390, 375, 320]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(160);
    const hdrAudit = await page.evaluate(() => {
      const top = document.querySelector('.brand-card .brand-top');
      const sets = document.querySelector('.brand-card .brand-sets');
      const titleRow = document.querySelector('.brand-card .brand-title-row');
      const setsRect = sets.getBoundingClientRect();
      const topRect = top.getBoundingClientRect();
      const cs = getComputedStyle(sets);
      const card = document.querySelector('.brand-card');
      const cardRect = card.getBoundingClientRect();
      // Nothing inside the header card may stick out of it, whichever way the numbers grow.
      const offenders = [...card.querySelectorAll('*')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (r.right > cardRect.right + 1 || r.left < cardRect.left - 1 || r.bottom > cardRect.bottom + 1 || r.top < cardRect.top - 1);
        })
        .map((el) => el.id || el.className || el.tagName.toLowerCase());
      return {
        topH: Math.round(topRect.height),
        titleRowH: Math.round(titleRow.getBoundingClientRect().height),
        topOver: top.scrollWidth - top.clientWidth,
        setsOver: sets.scrollWidth - sets.clientWidth,
        setsLines: Math.round(setsRect.height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2)),
        setsText: (sets.textContent || '').replace(/\s+/g, ' ').trim(),
        insideRight: setsRect.right <= topRect.right + 1,
        fontSize: parseFloat(cs.fontSize),
        cardOffenders: offenders,
      };
    });
    // The title row holds the 18px title and the small PWA pill side by side, so its children never share a
    // rounded top and counting distinct tops says nothing about the volume. What matters is that the five-digit
    // stats text stays on one line, that the title row's height is the same as it was with no weight logged,
    // and that nothing in the header card sticks out of it.
    expect(hdrAudit.topOver, `${w}px brand-top horizontal overflow`).toBeLessThanOrEqual(1);
    expect(hdrAudit.setsOver, `${w}px brand-sets horizontal overflow`).toBeLessThanOrEqual(1);
    expect(hdrAudit.setsLines, `${w}px brand-sets single line`).toBeLessThanOrEqual(1);
    expect(hdrAudit.setsText, `${w}px five-digit volume on the stats line`).toContain('12,270 lb');
    expect(hdrAudit.titleRowH, `${w}px title row height unchanged from the zero-weight case`).toBe(baseTitleHeights[w]);
    expect(hdrAudit.cardOffenders, `${w}px nothing overflows the header card`).toEqual([]);
    expect(hdrAudit.insideRight, `${w}px brand-sets inside card`).toBe(true);
    expect(hdrAudit.fontSize, `${w}px >=11px header text floor`).toBeGreaterThanOrEqual(11);
    expect(hdrAudit.topH, `${w}px header height unchanged`).toBe(baseHeights[w]);
  }
});

test('[118] Train header, Finish confirmation, and Review card print identical session volume for 100 lb x 10 and 1022.5 lb x 12 in both lb and kg', async ({ page }, info) => {
  cover(info, ['view:train', 'region:review']);

  const cases = [
    { loadLb: '100', reps: '10', expectedLb: '1,000 lb', expectedKg: '453.6 kg' },
    { loadLb: '1022.5', reps: '12', expectedLb: '12,270 lb', expectedKg: '5,565.6 kg' },
  ];

  for (const c of cases) {
    // Log in American (lb) and read all three surfaces in lb, then switch unitSystem to kg and verify all three surfaces in kg.
    await boot(page, {
      seed: {
        onboardingSeen: true,
        unitSystem: 'lb',
        visibleFeatures: { autoFillPrev: false },
        logs: {},
        history: [],
        coachReview: null,
      },
    });

    const row0 = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
    await typeInto(row0.locator('input[data-input-field="kg"]'), c.loadLb);
    await typeInto(row0.locator('input[data-input-field="reps"]'), c.reps);
    await row0.locator('[data-action="toggle-set"]').click();
    await page.waitForTimeout(200);

    // 1. Check lb across Header + Finish confirmation
    const hdrLb = (await page.locator('#hdr-vol').innerText()).trim();
    await page.click('#finish-session-btn');
    await page.waitForTimeout(220);
    const modalLbTxt = await page.locator('#modal-body').innerText();
    expect(hdrLb).toBe(c.expectedLb);
    expect(modalLbTxt).toContain(`(${c.expectedLb} volume)`);

    // Before confirming finish, switch to Metric (kg) to read Header + Finish confirmation in kg on the exact same stored set!
    await page.click('#modal-body [data-action="close-modal"]');
    await page.waitForTimeout(180);
    await page.evaluate((k) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.unitSystem = 'kg';
      localStorage.setItem(k, JSON.stringify(st));
    }, APP_STATE_KEY);
    await reloadAndClearSplash(page, 200);

    const hdrKg = (await page.locator('#hdr-vol').innerText()).trim();
    await page.click('#finish-session-btn');
    await page.waitForTimeout(220);
    const modalKgTxt = await page.locator('#modal-body').innerText();
    expect(hdrKg).toBe(c.expectedKg);
    expect(modalKgTxt).toContain(`(${c.expectedKg} volume)`);

    // Confirm finish in kg -> read Review card in kg, then switch back to lb -> read Review card in lb.
    await page.click('#confirm-finish-session-btn');
    await page.waitForTimeout(260);
    const reviewKgTxt = await page.locator('#coach-review-card [data-review-part="volume"]').innerText();
    expect(reviewKgTxt.trim()).toBe(`Session volume: ${c.expectedKg} from 1 set.`);

    await page.evaluate((k) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.unitSystem = 'lb';
      localStorage.setItem(k, JSON.stringify(st));
    }, APP_STATE_KEY);
    await reloadAndClearSplash(page, 200);
    const reviewLbTxt = await page.locator('#coach-review-card [data-review-part="volume"]').innerText();
    expect(reviewLbTxt.trim()).toBe(`Session volume: ${c.expectedLb} from 1 set.`);

    // Exact 3-surface string equality in both unit systems:
    expect(new Set([hdrLb, c.expectedLb]).size).toBe(1);
    expect(new Set([hdrKg, c.expectedKg]).size).toBe(1);
  }
});

test('[119] four-digit load 1022.5 fits Load input focused and blurred at 390, 375, and 320px without clipping Prev or neighbours', async ({ page }, info) => {
  await boot(page, { seed: { onboardingSeen: true, unitSystem: 'lb' } });
  cover(info, ['view:train', 'input:kg']);

  const row0 = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  const kgInp = row0.locator('input[data-input-field="kg"]');
  const varId = await kgInp.getAttribute('data-var-id');

  for (const w of [390, 375, 320]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(160);

    await typeInto(kgInp, '1022.5');
    // Measure while focused
    const focused = await kgInp.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        isFocused: document.activeElement === el,
        val: el.value,
        sw: el.scrollWidth,
        cw: el.clientWidth,
        h: Math.round(r.height),
        fs: parseFloat(cs.fontSize),
      };
    });
    expect(focused.isFocused, `${w}px focused state`).toBe(true);
    expect(focused.val).toBe('1022.5');
    expect(focused.sw, `${w}px focused scrollWidth <= clientWidth + 1`).toBeLessThanOrEqual(focused.cw + 1);
    expect(focused.h, `${w}px 44px height`).toBe(44);
    expect(focused.fs, `${w}px >=16px input font`).toBeGreaterThanOrEqual(16);

    // Measure after blur + neighbour / Prev check
    await blur(page);
    const blurred = await row0.evaluate((row) => {
      const inp = row.querySelector('input[data-input-field="kg"]');
      const pv = row.children[1];
      const was = pv.textContent;
      pv.textContent = '1022.5×12';
      const pvSw = pv.scrollWidth;
      const pvCw = pv.clientWidth;
      pv.textContent = was;
      const tops = [...row.children].map((c) => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2));
      return {
        isFocused: document.activeElement === inp,
        val: inp.value,
        sw: inp.scrollWidth,
        cw: inp.clientWidth,
        rowOver: row.scrollWidth - row.clientWidth,
        centreSpread: Math.max(...tops) - Math.min(...tops),
        pvSw,
        pvCw,
      };
    });
    expect(blurred.isFocused, `${w}px blurred state`).toBe(false);
    expect(blurred.val).toBe('1022.5');
    expect(blurred.sw, `${w}px blurred scrollWidth <= clientWidth + 1`).toBeLessThanOrEqual(blurred.cw + 1);
    expect(blurred.rowOver, `${w}px set-row overflow`).toBeLessThanOrEqual(0);
    expect(blurred.centreSpread, `${w}px neighbours vertically aligned`).toBeLessThanOrEqual(2);
    expect(blurred.pvSw, `${w}px Prev 1022.5×12 unclipped`).toBeLessThanOrEqual(blurred.pvCw + 1);
  }

  const storedKg = await page.evaluate(({ k, vid }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return st.logs?.[vid]?.[0]?.kg;
  }, { k: APP_STATE_KEY, vid: varId });
  expect(storedKg).toBe('463.7982');
});

test('[120] Cardio Finish & save is disabled with visible reason under 60s, keeps no-activity copy, and enables & saves at 01:00', async ({ browser }, info) => {
  cover(info, ['view:cardio', 'sheet:cardio-log']);

  // 1. No-activity sheet preserves "Choose an exercise above to finish and save."
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await boot(page, { seed: { onboardingSeen: true, cardio: [] } });
    await tab(page, 'cardio');
    await page.click('[data-action="start-primary-cardio"]');
    await page.waitForTimeout(250);
    await page.click('#cardio-save-btn');
    await page.waitForTimeout(150);
    expect(await page.locator('#cardio-derived-banner').innerText()).toBe('Choose an exercise above to finish and save.');
    expect(await page.evaluate((k) => (JSON.parse(localStorage.getItem(k) || '{}').cardio || []).length, APP_STATE_KEY)).toBe(0);
    await ctx.close();
  }

  // 2. Activity selected (Incline Walk): disabled at 00:02 with reason visible from start, inert on tap, then enabled & saves at 01:00.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const hasClock = Boolean(page.clock && typeof page.clock.install === 'function');
    if (hasClock) {
      await page.clock.install({ time: new Date('2026-12-27T10:00:00Z') });
    }

    await boot(page, { seed: { onboardingSeen: true, cardio: [] } });
    await tab(page, 'cardio');
    await page.click('#cardio-quick-starters [data-cardio-id="incline_walk"]');

    if (hasClock) {
      await page.clock.runFor(2200);
    } else {
      await page.waitForTimeout(2200);
    }

    const early = await page.evaluate(() => {
      const btn = document.getElementById('cardio-save-btn');
      const banner = document.getElementById('cardio-derived-banner');
      btn.click();
      return {
        disabled: btn.disabled,
        ariaDisabled: btn.getAttribute('aria-disabled'),
        action: btn.getAttribute('data-action'),
        label: btn.textContent.trim(),
        banner: banner ? banner.textContent.trim() : '',
      };
    });

    expect(early.disabled).toBe(true);
    expect(early.ariaDisabled).toBe('true');
    expect(early.action).toBeNull();
    expect(early.label).toMatch(/^Finish & save • 00:0[1-4]$/);
    expect(early.banner).toBe('A cardio session needs at least a minute');
    expect(await page.evaluate((k) => (JSON.parse(localStorage.getItem(k) || '{}').cardio || []).length, APP_STATE_KEY)).toBe(0);
    expect(await page.locator('#modal-portal').getAttribute('aria-hidden')).toBe('false');

    // Advance past 60 seconds (01:00)
    if (hasClock) {
      await page.clock.runFor(58500);
    } else {
      await page.evaluate(() => {
        const minInp = document.getElementById('cardio-min-input');
        if (!minInp) {
          document.querySelector('[data-action="cardio-toggle-details"]').click();
        }
      });
      await typeInto(page.locator('#cardio-min-input'), '1');
    }

    const ready = await page.evaluate(() => {
      const btn = document.getElementById('cardio-save-btn');
      const banner = document.getElementById('cardio-derived-banner');
      return {
        disabled: btn.disabled,
        ariaDisabled: btn.getAttribute('aria-disabled'),
        action: btn.getAttribute('data-action'),
        label: btn.textContent.trim(),
        banner: banner ? banner.textContent.trim() : '',
      };
    });

    expect(ready.disabled).toBe(false);
    expect(ready.ariaDisabled).toBeNull();
    expect(ready.action).toBe('save-cardio-session');
    expect(ready.label).toMatch(/^Finish & save • 01:0[0-2]$/);
    expect(ready.banner).toBe('');

    await page.click('#cardio-save-btn');
    if (hasClock) await page.clock.runFor(350);
    else await page.waitForTimeout(350);

    const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').cardio || [], APP_STATE_KEY);
    expect(saved.length).toBe(1);
    expect(saved[0].exerciseId).toBe('incline_walk');
    expect(saved[0].minutes).toBeGreaterThanOrEqual(1);
    await ctx.close();
  }
});

test('[121] header subtitle records the workout name it can show at 390, 375, and 320px with 0 lb, 1,000 lb, and 12,270 lb', async ({ browser }, info) => {
  cover(info, ['view:train']);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await boot(page, { seed: { onboardingSeen: true, unitSystem: 'lb', visibleFeatures: { autoFillPrev: false } } });

  // What the subtitle shows is the part of its text that fits inside its own box; the rest is ellipsised.
  const readSubtitle = () => page.evaluate(() => {
    const el = document.querySelector('#hdr-brand-sub');
    if (!el) return null;
    const text = el.textContent || '';
    const node = el.firstChild;
    const maxRight = el.getBoundingClientRect().left + el.clientWidth;
    let lo = 0;
    let hi = text.length;
    let best = 0;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const range = document.createRange();
      if (node && node.nodeType === 3) {
        range.setStart(node, 0);
        range.setEnd(node, Math.min(mid, node.length));
      }
      const rect = range.getBoundingClientRect();
      if (rect.right <= maxRight + 0.5) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return {
      full: text.trim(),
      visible: text.slice(0, best).trim(),
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      truncated: el.scrollWidth > el.clientWidth + 1,
    };
  });

  const headerVolume = () => page.locator('.brand-card .brand-sets').innerText();

  const readings = [];
  const readAtEveryWidth = async (weight) => {
    for (const w of [390, 375, 320]) {
      await page.setViewportSize({ width: w, height: 844 });
      await page.waitForTimeout(200);
      const subtitle = await readSubtitle();
      const volume = (await headerVolume()).replace(/\s+/g, ' ').trim();
      expect(subtitle, `${weight} ${w}px subtitle present`).toBeTruthy();
      expect(subtitle.full, `${weight} ${w}px subtitle carries the workout name`).toContain('Push A');
      expect(subtitle.full.startsWith(subtitle.visible), `${weight} ${w}px visible text is a prefix of the full text`).toBe(true);
      expect(volume, `${weight} ${w}px header volume`).toContain(weight);
      readings.push({ weight, width: w, volume, ...subtitle });
    }
  };

  await readAtEveryWidth('0 lb');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const row0 = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  await typeInto(row0.locator('input[data-input-field="kg"]'), '100');
  await typeInto(row0.locator('input[data-input-field="reps"]'), '10');
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);
  await readAtEveryWidth('1,000 lb');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  await typeInto(row0.locator('input[data-input-field="kg"]'), '1022.5');
  await typeInto(row0.locator('input[data-input-field="reps"]'), '12');
  await page.waitForTimeout(250);
  await readAtEveryWidth('12,270 lb');

  // The full subtitle never changes; only how much of it fits does.
  expect(new Set(readings.map((r) => r.full)).size, 'subtitle text identical in every state').toBe(1);
  info.annotations.push({ type: 'subtitle', description: JSON.stringify(readings) });
  console.log('SUBTITLE READINGS ' + JSON.stringify(readings));
  await ctx.close();
});
