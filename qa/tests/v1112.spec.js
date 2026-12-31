// 1.11.2 checks: ticking/unticking sets never moves the scroll position,
// #welcome-splash swallows the first tap while up and intercepts nothing once gone,
// all flagged compact controls hit >=44x44pt, 840px Train command rail never overlaps #exercise-deck,
// paused quick-strip holds 1 row with <=1px overflow at 390/375/320 in both shift states,
// and reopen scroll begins promptly without a ~3s wait.
import { test, expect } from '@playwright/test';
import { boot, cover, settingsPage, tab, typeInto, APP_STATE_KEY } from './helpers/atlas.js';

test('[84] ticking or unticking a set while scrolled down never moves the page or the tapped row', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'flow:set-check']);

  // Scroll mid-workout to card 3 so window.scrollY is ~350-850px before any rest timer is active.
  const targetRow = page.locator('.set-row[data-set-row-key="pa_3_std_0"]');
  await targetRow.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 80));
  await page.waitForTimeout(150);

  await typeInto(targetRow.locator('input[data-input-field="kg"]'), '60');
  await typeInto(targetRow.locator('input[data-input-field="reps"]'), '8');

  // Tap by coordinates rather than locator.click(): since 1.13.1 the ticked row carries a 460ms
  // settle animation, and Playwright re-scrolls an animating element into view before clicking,
  // which moves the page itself. A real finger does not do that, and this check is about the app.
  const tapSet = async () => {
    const box = await targetRow.locator('[data-action="toggle-set"]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(60);
    await page.mouse.down();
    await page.waitForTimeout(40);
    await page.mouse.up();
  };

  // The document is the only scroller now, in both states: a rest no longer hands scrolling
  // to the shell, so the offset is window.scrollY before and after, and the shell must never
  // become a scroller of its own.
  const readOffset = (loc) => loc.evaluate((el) => ({
    rowTop: el.getBoundingClientRect().top,
    scrollerTop: window.scrollY,
    docScroller: document.scrollingElement === document.documentElement,
    shellOverflowY: getComputedStyle(document.getElementById('app-shell')).overflowY,
    hasRest: document.body.classList.contains('has-active-rest'),
  }));

  const beforeTick = await readOffset(targetRow);
  expect(beforeTick.scrollerTop).toBeGreaterThan(150);

  // Tick set -> starts rest timer (toggles body.has-active-rest on); row and scroll offset must stay completely still.
  await tapSet();
  await page.waitForTimeout(250);
  await expect(page.locator('#rest-dock')).toBeVisible();

  const afterTick = await readOffset(targetRow);
  expect(afterTick.hasRest, 'the tick did not start a rest').toBe(true);
  expect(afterTick.docScroller, 'the document stopped being the scroller').toBe(true);
  expect(afterTick.shellOverflowY, 'the shell became a scroller').toBe('visible');
  expect(Math.abs(afterTick.rowTop - beforeTick.rowTop)).toBeLessThanOrEqual(2);
  expect(Math.abs(afterTick.scrollerTop - beforeTick.scrollerTop)).toBeLessThanOrEqual(2);

  // Untick set -> cancels rest timer (toggles body.has-active-rest off); row and scroll offset must still stay put.
  await tapSet();
  await page.waitForTimeout(250);

  const afterUntick = await readOffset(targetRow);
  expect(afterUntick.docScroller, 'the document stopped being the scroller').toBe(true);
  expect(afterUntick.shellOverflowY, 'the shell became a scroller').toBe('visible');
  expect(Math.abs(afterUntick.rowTop - beforeTick.rowTop)).toBeLessThanOrEqual(2);
  expect(Math.abs(afterUntick.scrollerTop - beforeTick.scrollerTop)).toBeLessThanOrEqual(2);
});

test('[85] #welcome-splash swallows a tap over Start while up and intercepts nothing once gone', async ({ page }, info) => {
  cover(info, ['view:train']);
  await page.addInitScript((k) => {
    localStorage.setItem(k, JSON.stringify({ onboardingSeen: true }));
  }, APP_STATE_KEY);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#train-start-btn').waitFor({ state: 'attached', timeout: 5000 });

  // Confirm splash is currently visible above Start, then tap directly at Start's centre coordinates.
  const startCenter = await page.locator('#train-start-btn').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(startCenter.x, startCenter.y);
  await page.waitForTimeout(260);

  // First tap dismissed the splash ONLY: session must NOT have started.
  const afterFirstTap = await page.evaluate((k) => {
    const sp = document.getElementById('welcome-splash');
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    return {
      splashGone: !sp || sp.classList.contains('is-gone'),
      startedAt: st.sessionStartedAt || null,
      startBtnCount: document.querySelectorAll('#train-quick-strip [data-action="start-workout"]').length,
    };
  }, APP_STATE_KEY);
  expect(afterFirstTap.splashGone).toBe(true);
  expect(afterFirstTap.startedAt).toBeNull();
  expect(afterFirstTap.startBtnCount).toBe(1);

  // Second tap at the exact same spot now reaches Start normally.
  await page.mouse.click(startCenter.x, startCenter.y);
  await page.waitForTimeout(200);
  expect(await page.locator('#train-quick-strip [data-action="pause-session"]').count()).toBe(1);
});

test('[86] set-num-btn, swap-btn, edit-ex-btn, toast dismiss, rest-adj pills, and open-snapshot-restore all meet >=44x44pt', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'page:settings:vault']);

  // Trigger a toast and an active expanded rest timer on Train so every flagged control is live on screen.
  const row0 = page.locator('.set-row').first();
  await typeInto(row0.locator('input[data-input-field="kg"]'), '50');
  await typeInto(row0.locator('input[data-input-field="reps"]'), '8');
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);
  // Trigger toast via Prev copy or quick-toggle-shift
  await page.click('[data-action="quick-toggle-shift"]');
  await page.waitForTimeout(100);
  // The shift toggle re-renders the deck with a card entrance animation, so a rect read straight after
  // the click catches the card mid-transition and reports a 44px control as 43.9. Wait for the drawn box
  // to stop moving before measuring anything.
  let lastRect = '';
  for (let i = 0; i < 40; i++) {
    const rect = await page.locator('.swap-btn').first().evaluate((el) => {
      const r = el.getBoundingClientRect();
      return `${r.width.toFixed(2)}x${r.height.toFixed(2)}`;
    });
    if (rect === lastRect) break;
    lastRect = rect;
    await page.waitForTimeout(25);
  }

  const measureHit = async (selector) => page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    let top = r.top, right = r.right, bottom = r.bottom, left = r.left;
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(el, pseudo);
      if (!ps || ps.content === 'none' || ps.content === '' || ps.display === 'none') continue;
      if (ps.position === 'absolute') {
        const it = parseFloat(ps.top), ir = parseFloat(ps.right), ib = parseFloat(ps.bottom), il = parseFloat(ps.left);
        if (!Number.isNaN(it)) top = Math.min(top, r.top + it);
        if (!Number.isNaN(ir)) right = Math.max(right, r.right - ir);
        if (!Number.isNaN(ib)) bottom = Math.max(bottom, r.bottom - ib);
        if (!Number.isNaN(il)) left = Math.min(left, r.left + il);
      }
    }
    return { w: +(right - left).toFixed(1), h: +(bottom - top).toFixed(1) };
  });

  // A half-pixel of slack: these controls are drawn at exactly 44px (offsetHeight 44, computed height
  // 44px), and the fractional rect a browser returns can land a few hundredths under through sub-pixel
  // rounding. 43.5 is the floor, so a control that is really short still fails.
  const TAP_FLOOR = 43.5;
  for (const sel of ['.set-num-btn', '.swap-btn', '.edit-ex-btn', '#island-toast-close', '[data-action="rest-adj"]']) {
    const box = await measureHit(sel);
    expect(box.w, `${sel} width`).toBeGreaterThanOrEqual(TAP_FLOOR);
    expect(box.h, `${sel} height`).toBeGreaterThanOrEqual(TAP_FLOOR);
  }

  // Settings -> Backup Vault -> create snapshot -> verify open-snapshot-restore >= 44pt high.
  await settingsPage(page, 'vault');
  await page.click('[data-action="save-snapshot-manual"]');
  await page.waitForTimeout(250);
  const snapBox = await measureHit('[data-action="open-snapshot-restore"]');
  expect(snapBox.w).toBeGreaterThanOrEqual(TAP_FLOOR);
  expect(snapBox.h).toBeGreaterThanOrEqual(TAP_FLOOR);
});

test('[87] at 840px wide, the strip pills and command rail stay completely clear of #exercise-deck', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train']);

  await page.setViewportSize({ width: 840, height: 900 });
  await tab(page, 'train');
  await page.waitForTimeout(250);

  const check840 = async () => page.evaluate(() => {
    const cmd = document.querySelector('#view-train .train-command-stack').getBoundingClientRect();
    const strip = document.getElementById('train-quick-strip').getBoundingClientRect();
    const deck = document.getElementById('exercise-deck').getBoundingClientRect();
    const pills = [...document.querySelectorAll('#train-quick-strip .quick-pill')].map((p) => p.getBoundingClientRect());
    const maxPillRight = Math.max(...pills.map((r) => r.right));
    return {
      cmdRight: cmd.right,
      stripRight: strip.right,
      maxPillRight,
      deckLeft: deck.left,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });

  // Check default state and paused + 12h-Shift ON state at 840px
  const normal = await check840();
  expect(normal.maxPillRight).toBeLessThanOrEqual(normal.deckLeft - 12);
  expect(normal.cmdRight).toBeLessThanOrEqual(normal.deckLeft - 16);
  expect(normal.overflow).toBeLessThanOrEqual(0);

  await page.click('[data-action="quick-toggle-shift"]');
  await page.click('#train-start-btn');
  await page.waitForTimeout(150);
  await page.click('#train-pause-btn');
  await page.waitForTimeout(200);

  const paused = await check840();
  expect(paused.maxPillRight).toBeLessThanOrEqual(paused.deckLeft - 12);
  expect(paused.cmdRight).toBeLessThanOrEqual(paused.deckLeft - 16);
  expect(paused.overflow).toBeLessThanOrEqual(0);
});

test('[88] paused #train-quick-strip fits on one row with <=1px overflow and >=44x44pt controls at 390, 375, and 320px in both shift modes', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train']);

  await page.click('#train-start-btn');
  await page.waitForTimeout(150);
  await page.click('#train-pause-btn');
  await page.waitForTimeout(200);

  for (const shiftOn of [false, true]) {
    const curShift = await page.evaluate((k) => Boolean(JSON.parse(localStorage.getItem(k) || '{}').shiftMode), APP_STATE_KEY);
    if (curShift !== shiftOn) {
      await page.click('[data-action="quick-toggle-shift"]');
      await page.waitForTimeout(150);
    }
    for (const w of [390, 375, 320]) {
      await page.setViewportSize({ width: w, height: 844 });
      await page.waitForTimeout(200);
      const res = await page.evaluate(() => {
        const strip = document.getElementById('train-quick-strip');
        const pills = [...strip.querySelectorAll('.quick-pill')];
        const tops = pills.map((c) => Math.round(c.getBoundingClientRect().top));
        const minW = Math.min(...pills.map((c) => c.getBoundingClientRect().width));
        const minH = Math.min(...pills.map((c) => c.getBoundingClientRect().height));
        return {
          count: pills.length,
          rows: new Set(tops).size,
          over: strip.scrollWidth - strip.clientWidth,
          minW: +minW.toFixed(1),
          minH: +minH.toFixed(1),
        };
      });
      expect(res.count).toBe(4);
      expect(res.rows, `shift=${shiftOn} width=${w} rows`).toBe(1);
      expect(res.over, `shift=${shiftOn} width=${w} overflow`).toBeLessThanOrEqual(1);
      expect(res.minW, `shift=${shiftOn} width=${w} minW`).toBeGreaterThanOrEqual(44);
      expect(res.minH, `shift=${shiftOn} width=${w} minH`).toBeGreaterThanOrEqual(44);
    }
  }
});

test('[89] reopening mid-workout waits for the 4-second welcome splash (or early tap) and starts scrolling ~50ms after the splash leaves', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'input:reps']);

  // 1.12.2: the deck only scrolls to the last set once a session is running,
  // so start it before seeding the input the reopen scroll looks for.
  await page.click('[data-action="start-workout"]');
  await page.waitForTimeout(150);

  const targetRow = page.locator('.set-row[data-set-row-key="pa_3_std_1"]');
  await targetRow.scrollIntoViewIfNeeded();
  await typeInto(targetRow.locator('input[data-input-field="reps"]'), '9');

  // Case A: Automatic 4.0s splash hold starts scrolling promptly (~50ms) once #welcome-splash.is-gone is set.
  const t0 = Date.now();
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => {
    const sp = document.getElementById('welcome-splash');
    return !sp || sp.classList.contains('is-gone');
  }, null, { timeout: 5500 });
  const splashGoneAt = Date.now();
  expect(splashGoneAt - t0).toBeGreaterThanOrEqual(3500);
  await page.waitForFunction(() => window.scrollY > 20, null, { timeout: 400 });
  expect(Date.now() - splashGoneAt).toBeLessThan(320);
  await page.waitForTimeout(550);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200);

  // Case B: Tapping through the splash early starts the reopen scroll right away (~50ms) instead of cancelling it.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#welcome-splash').waitFor({ state: 'visible', timeout: 2000 });
  await page.mouse.click(195, 420);
  await page.waitForFunction(() => window.scrollY > 20, null, { timeout: 600 });
  await page.waitForTimeout(550);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
});
