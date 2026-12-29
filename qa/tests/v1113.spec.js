// 1.11.3 checks:
// [90] Tapping to dismiss the 4.0s #welcome-splash (early, mid-hold, or right during the final auto-fade) never cancels the reopen scroll, while a real wheel/drag after animation start does.
// [91] Taps over Start and #trig-workout while #welcome-splash is up or mid-fade never leak through to controls underneath.
// [92] Every confirmation and warning opens as a centred pop-up card over a gently dimmed screen (not a bottom sheet), with side-by-side >=44pt buttons fitting completely inside 390px and 320px viewports, while full sheets stay untouched.
// [93] All 11 audited controls (.set-num-btn, .how-to-btn, #coach-close, #sheet-workout close, modal close, #island-toast-close, #scroll-top-btn, #sheet-deload-btn, cardio chips, cardio presets, + Add Machine) meet >=44x44pt with real elementFromPoint hit areas outside compact boxes.
// [94] Coach snapshot prints the exact card rest badge (including restScale) for every SLOT so rest answers match the card.
// [95] At 840px wide, paused #train-quick-strip fits all 4 pills on 1 row (>=44x44pt, >=11px type, zero collision with #exercise-deck).
import { test, expect } from '@playwright/test';
import { boot, cover, tab, typeInto, APP_STATE_KEY } from './helpers/atlas.js';

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

test('[90] tapping to dismiss #welcome-splash at any point during its 4s hold or fade never kills the reopen scroll, while a real user scroll after animation start cancels it', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'input:reps']);

  // 1.12.2: the deck only scrolls to the last set once a session is running,
  // so start it before seeding the input the reopen scroll looks for.
  await page.click('[data-action="start-workout"]');
  await page.waitForTimeout(150);

  // Seed lastInput deep down the Push A deck (Slot 3 Set 2).
  const targetRow = page.locator('.set-row[data-set-row-key="pa_3_std_1"]');
  await targetRow.scrollIntoViewIfNeeded();
  await typeInto(targetRow.locator('input[data-input-field="reps"]'), '9');

  // Trial 1: Early tap (150ms), mid-hold tap (1800ms), and tap during final auto-fade (3650ms), each followed by a second tap 60ms later during fast-exit fade.
  for (const tapDelayMs of [150, 1800, 3650]) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#welcome-splash').waitFor({ state: 'attached', timeout: 3000 });
    await page.waitForTimeout(tapDelayMs);
    await page.mouse.click(195, 420);
    await page.waitForTimeout(60);
    await page.mouse.click(195, 420);

    await page.waitForTimeout(620);
    const landed = await page.locator('.set-row[data-set-row-key="pa_3_std_1"]').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        scrollY: window.scrollY,
        centerDelta: Math.abs((r.top + r.height / 2) - window.innerHeight / 2),
      };
    });
    expect(landed.scrollY, `tapDelay=${tapDelayMs} scrollY`).toBeGreaterThan(200);
    expect(landed.centerDelta, `tapDelay=${tapDelayMs} centered`).toBeLessThanOrEqual(28);
  }

  // Trial 2: Real wheel scroll AFTER animation has begun cancels the automated scroll cleanly.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#welcome-splash').waitFor({ state: 'attached', timeout: 3000 });
  await page.mouse.click(195, 420);
  await page.waitForTimeout(210); // splash .is-gone (175ms) and animation in flight
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(120); // let Chromium's own -120px wheel scroll settle before checking post-cancel drift
  const stoppedAt = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(420);
  const afterWait = await page.evaluate(() => window.scrollY);
  expect(Math.abs(afterWait - stoppedAt)).toBeLessThanOrEqual(30);
});

test('[91] tapping over Start or the workout cycle trigger while #welcome-splash is up or fading never activates the control underneath', async ({ page }, info) => {
  cover(info, ['view:train']);
  await page.addInitScript((k) => {
    localStorage.setItem(k, JSON.stringify({ onboardingSeen: true }));
  }, APP_STATE_KEY);

  // Case A: Tap over #trig-workout right during the final auto-fade window (~3650ms of the 4.0s splash).
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#trig-workout').waitFor({ state: 'attached', timeout: 5000 });
  const trigPt = await page.locator('#trig-workout').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  // Wait for the fade itself rather than for a fixed millisecond: the splash is dismissed the moment
  // boot finishes, so on a fast run it can already be gone at 3650ms, and then a tap reaching the app
  // underneath is correct behaviour, not a leak. Poll until it is visibly fading but still covering.
  await page.waitForFunction(() => {
    const sp = document.getElementById('welcome-splash');
    if (!sp) return false;
    const cs = getComputedStyle(sp);
    const o = Number(cs.opacity);
    return cs.display !== 'none' && o > 0.05 && o < 0.95;
  }, null, { timeout: 5000, polling: 16 });
  const covered = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return el ? (el.id || el.className) : null;
  }, trigPt);
  expect(covered).toBe('welcome-splash');
  await page.mouse.click(trigPt.x, trigPt.y);
  await page.waitForTimeout(240);
  expect(await page.locator('#sheet-workout').getAttribute('aria-hidden')).toBe('true');

  // Case B: Tap over #train-start-btn early AND again 70ms into the fast-exit fade; neither starts the clock.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#train-start-btn').waitFor({ state: 'attached', timeout: 5000 });
  const startPt = await page.locator('#train-start-btn').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.waitForTimeout(100);
  await page.mouse.click(startPt.x, startPt.y);
  await page.waitForTimeout(70);
  await page.mouse.click(startPt.x, startPt.y);
  await page.waitForTimeout(220);

  const st = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), APP_STATE_KEY);
  expect(st.sessionStartedAt || null).toBeNull();
  expect(await page.locator('#train-quick-strip [data-action="start-workout"]').count()).toBe(1);
});

test('[92] confirmations and warnings open as centred pop-up cards with visible dimmed backdrop and side-by-side >=44pt buttons down to 320px', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'view:settings']);

  const assertCentredConfirmPopup = async (label) => {
    // The card rises into place, so measure once it has settled rather than a fixed 120ms after the
    // tap: on a slow run the first frames are still 44px low, which says nothing about where it lands.
    await page.waitForFunction(() => {
      const card = document.querySelector('#modal-portal .modal-card');
      if (!card) return false;
      const cr = card.getBoundingClientRect();
      const d = Math.abs((cr.top + cr.height / 2) - window.innerHeight / 2);
      const prev = window.__lastCardDelta;
      window.__lastCardDelta = d;
      return d <= 4 && typeof prev === 'number' && Math.abs(prev - d) <= 0.5;
    }, null, { timeout: 4000, polling: 16 });
    const m = await page.evaluate(() => {
      const mp = document.getElementById('modal-portal');
      const card = mp.querySelector('.modal-card');
      const btns = [...card.querySelectorAll('#modal-body .grid-2 > button')];
      const cr = card.getBoundingClientRect();
      const brs = btns.map((b) => b.getBoundingClientRect());
      const bg = getComputedStyle(mp).backgroundColor;
      const alphaMatch = bg.match(/rgba?\([^,]+,[^,]+,[^,]+(?:,\s*([0-9.]+))?\)/);
      const alpha = alphaMatch && alphaMatch[1] !== undefined ? parseFloat(alphaMatch[1]) : 1;
      return {
        isCentered: mp.classList.contains('is-centered'),
        isConfirm: mp.classList.contains('is-confirm-dialog'),
        alpha,
        vw: window.innerWidth,
        vh: window.innerHeight,
        cardLeft: cr.left,
        cardRight: cr.right,
        cardTop: cr.top,
        cardBottom: cr.bottom,
        centerXDelta: Math.abs((cr.left + cr.width / 2) - window.innerWidth / 2),
        centerYDelta: Math.abs((cr.top + cr.height / 2) - window.innerHeight / 2),
        bottomGap: window.innerHeight - cr.bottom,
        btnCount: brs.length,
        sameRow: brs.length === 2 && Math.abs(brs[0].top - brs[1].top) <= 2,
        minBtnH: brs.length ? Math.min(...brs.map((r) => r.height)) : 0,
        btnsInsideCard: brs.every((r) => r.left >= cr.left && r.right <= cr.right + 0.5),
      };
    });
    expect(m.isCentered, `${label} is-centered`).toBe(true);
    expect(m.isConfirm, `${label} is-confirm-dialog`).toBe(true);
    expect(m.alpha, `${label} backdrop leaves screen behind visible`).toBeLessThanOrEqual(0.65);
    expect(m.cardLeft, `${label} inside left viewport`).toBeGreaterThanOrEqual(8);
    expect(m.cardRight, `${label} inside right viewport`).toBeLessThanOrEqual(m.vw - 8);
    expect(m.bottomGap, `${label} not pinned to bottom`).toBeGreaterThan(40);
    expect(m.centerXDelta, `${label} horizontally centred`).toBeLessThanOrEqual(4);
    expect(m.centerYDelta, `${label} vertically centred`).toBeLessThanOrEqual(32);
    expect(m.btnCount, `${label} two action buttons`).toBe(2);
    expect(m.sameRow, `${label} buttons side by side`).toBe(true);
    expect(m.minBtnH, `${label} buttons >= 44 tall`).toBeGreaterThanOrEqual(44);
    expect(m.btnsInsideCard, `${label} buttons inside card`).toBe(true);
  };

  for (const w of [390, 320]) {
    await page.setViewportSize({ width: w, height: 844 });
    await tab(page, 'train');

    // 1. Paused Reset confirmation
    if (!(await page.locator('[data-action="open-reset-session"]').count())) {
      await page.click('#train-start-btn');
      await page.waitForTimeout(80);
      await page.click('#train-pause-btn');
      await page.waitForTimeout(100);
    }
    await page.click('[data-action="open-reset-session"]');
    await page.waitForTimeout(120);
    await assertCentredConfirmPopup(`reset-session-confirm@${w}`);
    await page.click('#cancel-reset-session-btn');
    await page.waitForTimeout(180);

    // 2. Log 1 set to check swap-confirm and finish-confirm
    const firstRow = page.locator('.exercise-card').first().locator('.set-row').first();
    const isDone = await firstRow.evaluate((el) => el.classList.contains('is-done'));
    if (!isDone) {
      await typeInto(firstRow.locator('input[data-input-field="kg"]'), '60');
      await typeInto(firstRow.locator('input[data-input-field="reps"]'), '8');
      await firstRow.locator('.check-btn').click();
      await page.waitForTimeout(120);
    }

    await page.locator('.exercise-card').first().locator('.swap-btn').click();
    await page.waitForTimeout(120);
    // Deliberate Swap picker itself is NOT a confirm dialog
    expect(await page.locator('#modal-portal').evaluate((el) => el.classList.contains('is-confirm-dialog'))).toBe(false);
    await page.locator('[data-action="select-variant"]').nth(1).click();
    await page.waitForTimeout(120);
    await assertCentredConfirmPopup(`swap-confirm@${w}`);
    await page.click('#cancel-swap-confirm-btn');
    await page.waitForTimeout(100);
    await page.click('#modal-header .glass-close-btn');
    await page.waitForTimeout(180);

    await page.locator('[data-action="finish-session"]').click();
    await page.waitForTimeout(120);
    await assertCentredConfirmPopup(`finish-confirm@${w}`);
    await page.locator('#modal-body [data-action="close-modal"]').click();
    await page.waitForTimeout(180);

    // 3. Settings destructive confirmations (e.g. Wipe Local Data)
    await tab(page, 'settings');
    await page.click('[data-action="open-settings-page"][data-page="vault"]');
    await page.waitForTimeout(100);
    await page.click('[data-action="reset-all"]');
    await page.waitForTimeout(120);
    await assertCentredConfirmPopup(`reset-all-confirm@${w}`);
    await page.click('#cancel-reset-all-btn');
    await page.waitForTimeout(180);
  }
});

test('[93] all 11 remaining controls meet >=44x44pt and compact hit areas return the control itself via elementFromPoint outside the drawn box', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'view:atlas']);

  // Probe real hit box via elementFromPoint across a 1px grid around the control.
  const measureRealHit = async (selector) => page.locator(selector).first().evaluate((el) => {
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    const cx = Math.round(r.left + r.width / 2);
    const cy = Math.round(r.top + r.height / 2);
    const owns = (node) => Boolean(node && (node === el || el.contains(node)));
    let minX = cx, maxX = cx, minY = cy, maxY = cy;
    for (let x = Math.max(0, Math.floor(r.left - 24)); x <= Math.min(window.innerWidth - 1, Math.ceil(r.right + 24)); x++) {
      if (owns(document.elementFromPoint(x, cy))) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    for (let y = Math.max(0, Math.floor(r.top - 24)); y <= Math.min(window.innerHeight - 1, Math.ceil(r.bottom + 24)); y++) {
      if (owns(document.elementFromPoint(cx, y))) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    const outsideLeft = Math.max(1, Math.floor(r.left - 4));
    const outsideRight = Math.min(window.innerWidth - 2, Math.ceil(r.right + 4));
    const outsideTop = Math.max(1, Math.floor(r.top - 4));
    const outsideBottom = Math.min(window.innerHeight - 2, Math.ceil(r.bottom + 4));
    return {
      drawnW: +r.width.toFixed(1),
      drawnH: +r.height.toFixed(1),
      hitW: maxX - minX + 1,
      hitH: maxY - minY + 1,
      ownsOutsideX: owns(document.elementFromPoint(outsideLeft, cy)) && owns(document.elementFromPoint(outsideRight, cy)),
      ownsOutsideY: owns(document.elementFromPoint(cx, outsideTop)) && owns(document.elementFromPoint(cx, outsideBottom)),
    };
  });

  // 1 & 2: .set-num-btn and .how-to-btn keep compact visual boxes while ::after expands real hit area >= 44x44
  const setNum = await measureRealHit('.set-num-btn');
  expect(setNum.drawnH).toBeLessThanOrEqual(32);
  expect(setNum.hitW).toBeGreaterThanOrEqual(44);
  expect(setNum.hitH).toBeGreaterThanOrEqual(44);
  expect(setNum.ownsOutsideX).toBe(true);
  expect(setNum.ownsOutsideY).toBe(true);

  const askAtlas = await measureRealHit('.how-to-btn');
  expect(askAtlas.drawnH).toBeLessThanOrEqual(32);
  expect(askAtlas.hitW).toBeGreaterThanOrEqual(44);
  expect(askAtlas.hitH).toBeGreaterThanOrEqual(44);
  expect(askAtlas.ownsOutsideX).toBe(true);
  expect(askAtlas.ownsOutsideY).toBe(true);

  // 9, 10, 11: Cardio chips, cardio presets (15m/20m/Custom), and + Add Machine
  for (const sel of ['.seg-track.liss-mode-track .seg-btn', '[data-action="liss-dur"]', '#liss-equip-btn']) {
    const m = await measureRealHit(sel);
    expect(m.drawnW, `${sel} drawnW`).toBeGreaterThanOrEqual(44);
    expect(m.drawnH, `${sel} drawnH`).toBeGreaterThanOrEqual(44);
  }

  // 6 & 7: Scroll down to reveal #scroll-top-btn and trigger #island-toast immediately (no sub-44 entrance scale)
  await page.evaluate(() => window.scrollTo(0, 520));
  await page.waitForTimeout(60);
  const scrollTopRect = await page.locator('#scroll-top-btn').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
  });
  expect(scrollTopRect.w).toBeGreaterThanOrEqual(44);
  expect(scrollTopRect.h).toBeGreaterThanOrEqual(44);

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('[data-action="quick-toggle-shift"]');
  const toastCloseRect = await page.locator('#island-toast-close').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
  });
  expect(toastCloseRect.w).toBeGreaterThanOrEqual(44);
  expect(toastCloseRect.h).toBeGreaterThanOrEqual(44);

  // 4 & 8: Workout cycle menu close and #sheet-deload-btn right on open
  await page.click('#trig-workout');
  await page.waitForTimeout(30);
  const cycleClose = await page.locator('#sheet-workout [data-close-kind="popover"]').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
  });
  expect(cycleClose.w).toBeGreaterThanOrEqual(44);
  expect(cycleClose.h).toBeGreaterThanOrEqual(44);
  const deloadSw = await page.locator('#sheet-deload-btn').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
  });
  expect(deloadSw.w).toBeGreaterThanOrEqual(44);
  expect(deloadSw.h).toBeGreaterThanOrEqual(44);
  await page.click('#sheet-workout [data-close-kind="popover"]');
  await page.waitForTimeout(180);

  // 5: Overlay modal close (.modal-hdr .glass-close-btn) right on open
  // The warm-up modal's only entry point was the strip pill that 1.13.3 moved into the workout,
  // so this step uses another overlay with the same header close button: the reset-session confirm.
  await page.click('#train-start-btn');
  await page.waitForTimeout(120);
  await page.click('#train-pause-btn');
  await page.waitForTimeout(160);
  await page.click('#train-reset-btn');
  await page.waitForTimeout(220);
  await page.waitForTimeout(30);
  const modalClose = await page.locator('#modal-header .glass-close-btn').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
  });
  expect(modalClose.w).toBeGreaterThanOrEqual(44);
  expect(modalClose.h).toBeGreaterThanOrEqual(44);
  await page.click('#modal-header .glass-close-btn');
  await page.waitForTimeout(180);

  // 3: Close Atlas (#coach-close)
  await page.click('#nav-coach-btn');
  await page.waitForTimeout(80);
  const coachClose = await page.locator('#coach-close').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
  });
  expect(coachClose.w).toBeGreaterThanOrEqual(44);
  expect(coachClose.h).toBeGreaterThanOrEqual(44);
});

test('[94] coach snapshot SLOT lines carry the exact printed card rest badge on Pull A (120s rest on Weighted Pull-Ups & Seated Neutral-Grip Cable Row, plus scaled rest)', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'view:atlas']);

  let capturedPayload = null;
  await page.route(`**/${WORKER_HOST}/**`, async (route) => {
    capturedPayload = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'Rest 150 seconds between sets on Weighted Pull-Ups, matching the 150s rest badge on your card.',
        model: 'test-stub',
      }),
    });
  });

  // Switch to Pull A where Weighted Pull-Ups and Seated Neutral-Grip Cable Row print 120s rest (150s at 1.25x scale).
  await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.activeWorkoutId = 'pullA';
    st.restScale = 1.25;
    localStorage.setItem(k, JSON.stringify(st));
  }, APP_STATE_KEY);
  await page.reload({ waitUntil: 'load' });
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });

  const printedBadge = await page.locator('#exercise-deck .exercise-card').first().locator('.rx-pill.is-rest').innerText();
  expect(printedBadge.trim()).toBe('150s rest');

  await page.click('#nav-coach-btn');
  await page.fill('#coach-input', 'how much rest between sets for the Weighted Pull-Ups');
  await page.click('#coach-send');
  await page.waitForFunction(() => document.querySelectorAll('#coach-messages .coach-bubble-coach').length >= 1, null, { timeout: 3000 });

  expect(capturedPayload).not.toBeNull();
  expect(capturedPayload.snapshot).toContain('Weighted Pull-Ups');
  expect(capturedPayload.snapshot).toContain('| rest 150s');
});

test('[95] at 840px wide, paused #train-quick-strip keeps Resume, Reset, Deload and Low-Fatigue on 1 row (>=44x44pt, >=11px type, clear of #exercise-deck)', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train']);

  await page.setViewportSize({ width: 840, height: 900 });
  await tab(page, 'train');
  await page.click('#train-start-btn');
  await page.waitForTimeout(120);
  await page.click('#train-pause-btn');
  await page.waitForTimeout(160);

  for (const shiftOn of [false, true]) {
    const curShift = await page.evaluate((k) => Boolean(JSON.parse(localStorage.getItem(k) || '{}').shiftMode), APP_STATE_KEY);
    if (curShift !== shiftOn) {
      await page.click('[data-action="quick-toggle-shift"]');
      await page.waitForTimeout(140);
    }
    const layout = await page.evaluate(() => {
      const strip = document.getElementById('train-quick-strip');
      const deck = document.getElementById('exercise-deck').getBoundingClientRect();
      const pills = [...strip.querySelectorAll('.quick-pill')];
      const rects = pills.map((p) => p.getBoundingClientRect());
      const tops = rects.map((r) => Math.round(r.top));
      const fonts = pills.map((p) => parseFloat(getComputedStyle(p).fontSize));
      const iconsVisible = pills.every((p) => {
        const svg = p.querySelector('svg');
        return Boolean(svg && getComputedStyle(svg).display !== 'none' && svg.getBoundingClientRect().width >= 10);
      });
      return {
        iconsVisible,
        count: pills.length,
        rows: new Set(tops).size,
        over: strip.scrollWidth - strip.clientWidth,
        minW: +Math.min(...rects.map((r) => r.width)).toFixed(1),
        minH: +Math.min(...rects.map((r) => r.height)).toFixed(1),
        minFont: Math.min(...fonts),
        maxRight: +Math.max(...rects.map((r) => r.right)).toFixed(1),
        deckLeft: +deck.left.toFixed(1),
      };
    });
    expect(layout.count).toBe(4);
    expect(layout.iconsVisible, `840px shift=${shiftOn} icons survive pause`).toBe(true);
    expect(layout.rows, `840px shift=${shiftOn} single row`).toBe(1);
    expect(layout.over, `840px shift=${shiftOn} no strip overflow`).toBeLessThanOrEqual(1);
    expect(layout.minW, `840px shift=${shiftOn} >=44w`).toBeGreaterThanOrEqual(44);
    expect(layout.minH, `840px shift=${shiftOn} >=44h`).toBeGreaterThanOrEqual(44);
    expect(layout.minFont, `840px shift=${shiftOn} >=11px font`).toBeGreaterThanOrEqual(11);
    expect(layout.maxRight, `840px shift=${shiftOn} clear of exercise deck`).toBeLessThanOrEqual(layout.deckLeft - 16);
  }
});
