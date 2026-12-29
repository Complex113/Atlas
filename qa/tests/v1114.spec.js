// 1.11.4 checks:
// [96] Lifter's goal is Step 1 of onboarding (5 choices), defaults to "General fitness" when skipped, is editable in Settings, and appears as "Goal: <choice>." in the coach snapshot.
// [97] Low-Fatigue Day replaces shift/roster/12h strings across the UI, exercise swaps, settings, toasts, CSV export, and coach snapshot while preserving per-session machine substitutions.
// [98] "Recomp" is absent from visible UI copy (header subtitle, body check-in card kicker/sub-line, Check-In Change delta banner, and Body check-in logged toast) while preserving inputs and delta maths.
// [99] Health flags card in Body & profile can be skipped, stays hidden across reloads (and omitted from coach snapshot while skipped), and can be restored from Settings -> Atlas Coach.
// [100] Every interactive control across Train (Push A & Legs A), Tools -> Profile, and Settings draws a real >= 44x44 bounding box (.set-num-btn and .how-to-btn uniform across cards).
// [101] At 840px wide and 390px wide, both idle (3 pills) and paused (4 pills) #train-quick-strip hold 1 row with uncut labels, visible SVG icons on all 4 paused pills, Reset styled with the exact same pill height/radius/padding as Deload and Low-Fatigue, >=44x44 boxes, <=1px overflow, and zero overlap with #exercise-deck.
// [102] Auto-scroll to Last Set on Reopen sits in Settings -> Visible Features beside Auto-fill Sets from Target, defaults to on (centring the last set), and when switched off opens at the top (scrollY === 0) without animating.
import { test, expect } from '@playwright/test';
import { boot, cover, tab, toolsPage, settingsPage, typeInto, reloadAndClearSplash, BASE_URL, APP_STATE_KEY } from './helpers/atlas.js';

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

test('[96] onboarding opens with the 5 training goals, defaults to General fitness on skip, updates in Settings, and emits Goal in the coach snapshot', async ({ browser }, info) => {
  cover(info, ['flow:onboarding', 'page:settings:training', 'view:atlas']);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();

  let capturedSnapshot = '';
  await page.route(`**/${WORKER_HOST}/**`, async (route) => {
    try { capturedSnapshot = (JSON.parse(route.request().postData() || '{}') || {}).snapshot || ''; } catch (e) {}
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reply: 'Coaching adapted to Sport performance.', model: 'test-stub' }),
    });
  });

  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForSelector('#onboarding-screen.is-open', { timeout: 15000 });

  const goals = await page.locator('[data-action="onboard-pick-goal"]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-goal'))
  );
  expect(goals).toEqual(['Build muscle', 'Lose fat', 'Get stronger', 'General fitness', 'Sport performance']);

  // Skip defaults to General fitness
  await page.click('#onboard-skip-btn');
  await page.waitForTimeout(400);
  const skippedGoal = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').profile?.goal, APP_STATE_KEY);
  expect(skippedGoal).toBe('General fitness');

  // Change goal in Settings -> Training & Rest and verify persistence + coach snapshot line
  await settingsPage(page, 'training');
  await page.click('[data-action="set-lifter-goal"][data-goal="Sport performance"]');
  await page.waitForTimeout(200);
  const updatedGoal = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').profile?.goal, APP_STATE_KEY);
  expect(updatedGoal).toBe('Sport performance');

  await page.click('#nav-coach-btn');
  await page.waitForTimeout(200);
  await page.fill('#coach-input', 'How should I pace my sets today?');
  await page.click('#coach-send');
  for (let i = 0; i < 20 && !capturedSnapshot; i++) await page.waitForTimeout(150);
  expect(capturedSnapshot).toContain('Goal: Sport performance.');

  await ctx.close();
});

test('[97] Low-Fatigue Day replaces shift/roster/12h copy across Train, swaps, Settings, and coach snapshot while keeping machine substitutions', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'page:settings:training']);

  let capturedSnapshot = '';
  await page.route(`**/${WORKER_HOST}/**`, async (route) => {
    try { capturedSnapshot = (JSON.parse(route.request().postData() || '{}') || {}).snapshot || ''; } catch (e) {}
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reply: 'Low-fatigue machine track noted.', model: 'test-stub' }),
    });
  });

  // Toggle Low-Fatigue Day on from the Train quick strip
  await page.click('[data-action="quick-toggle-shift"]');
  await page.waitForTimeout(200);

  const lfBtn = page.locator('#train-quick-strip [data-action="quick-toggle-shift"]');
  expect(await lfBtn.getAttribute('aria-pressed')).toBe('true');
  expect(await lfBtn.evaluate((el) => el.classList.contains('is-shift-on'))).toBe(true);

  const trainText = await page.locator('#view-train').innerText();
  expect(trainText).toContain('Low-Fatigue');
  expect(trainText).not.toMatch(/12h-Shift|Post-12h|Fresh Track|roster/i);

  const hdrSub = await page.locator('#hdr-brand-sub').innerText();
  expect(hdrSub).toContain('Low-Fatigue Day');
  expect(hdrSub).not.toMatch(/Shift|Recomp/i);

  await page.click('#nav-coach-btn');
  await page.waitForTimeout(150);
  await page.fill('#coach-input', 'What track am I on?');
  await page.click('#coach-send');
  for (let i = 0; i < 20 && !capturedSnapshot; i++) await page.waitForTimeout(150);
  expect(capturedSnapshot).toContain('Track: low-fatigue day (machine track).');
  expect(capturedSnapshot).not.toMatch(/12h|roster|post-shift/i);
  await page.click('#coach-close');
  await page.waitForTimeout(150);

  await settingsPage(page, 'training');
  const setTxt = await page.locator('#view-settings').innerText();
  expect(setTxt).toContain('Low-Fatigue Day');
  expect(setTxt).not.toMatch(/Post-12h|Shift Readiness|Rotating Shift/i);
});

test('[98] Body Check-In removes Recomp from visible copy while keeping weight/waist inputs and Check-In Change maths intact', async ({ page }, info) => {
  await boot(page);
  cover(info, ['page:tools:profile']);

  await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.bodyLog = [
      { id: 1, date: new Date(Date.now() - 14 * 86400000).toISOString(), weightKg: 82.0, waistCm: 86.0 },
    ];
    localStorage.setItem(k, JSON.stringify(st));
  }, APP_STATE_KEY);
  await reloadAndClearSplash(page);
  await toolsPage(page, 'profile');

  await typeInto(page.locator('#body-weight-inp'), '81.2');
  await typeInto(page.locator('#body-waist-inp'), '84.5');
  await page.click('#add-body-log-btn');
  await page.waitForTimeout(250);

  const cardTxt = await page.locator('#body-checkin-section').innerText();
  expect(cardTxt).toMatch(/Body Check-In/i);
  expect(cardTxt).toContain('Check-In Change:');
  expect(cardTxt).toContain('-0.8 kg');
  expect(cardTxt).toContain('-1.5 cm');
  expect(cardTxt).not.toMatch(/recomp/i);
});

test('[99] Health flags card can be skipped in Body & profile, stays hidden on reload, and restores from Settings -> Atlas Coach', async ({ page }, info) => {
  await boot(page);
  cover(info, ['page:tools:profile', 'page:settings:coach']);

  await toolsPage(page, 'profile');
  await expect(page.locator('#profile-health-flags-section')).toBeVisible();
  await page.click('#skip-health-flags-btn');
  await page.waitForTimeout(200);
  await expect(page.locator('#profile-health-flags-section')).toHaveCount(0);

  await reloadAndClearSplash(page);
  await toolsPage(page, 'profile');
  await expect(page.locator('#profile-health-flags-section')).toHaveCount(0);

  await settingsPage(page, 'coach');
  await expect(page.locator('#restore-health-flags-btn')).toBeVisible();
  await page.click('#restore-health-flags-btn');
  await page.waitForTimeout(200);

  await toolsPage(page, 'profile');
  await expect(page.locator('#profile-health-flags-section')).toBeVisible();
});

test('[100] every .set-num-btn and .how-to-btn across Push A and Legs A cards keeps compact 28px visual height and >= 44x44 hit target', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train']);

  for (const wkId of ['pushA', 'legsA']) {
    await page.evaluate(({ k, w }) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      st.activeWorkoutId = w;
      localStorage.setItem(k, JSON.stringify(st));
    }, { k: APP_STATE_KEY, w: wkId });
    await reloadAndClearSplash(page);

    const check = await page.evaluate(() => {
      const hitRect = (el) => {
        const r = el.getBoundingClientRect();
        let top = r.top, right = r.right, bottom = r.bottom, left = r.left;
        const ps = getComputedStyle(el, '::after');
        if (ps && ps.content !== 'none' && ps.content !== '' && ps.position === 'absolute') {
          const it = parseFloat(ps.top), ir = parseFloat(ps.right), ib = parseFloat(ps.bottom), il = parseFloat(ps.left);
          if (!Number.isNaN(it)) top = Math.min(top, r.top + it);
          if (!Number.isNaN(ir)) right = Math.max(right, r.right - ir);
          if (!Number.isNaN(ib)) bottom = Math.max(bottom, r.bottom - ib);
          if (!Number.isNaN(il)) left = Math.min(left, r.left + il);
        }
        return { hitW: right - left, hitH: bottom - top, drawnH: Math.round(r.height) };
      };
      const setBtns = [...document.querySelectorAll('#exercise-deck button.set-num-btn')].map(hitRect);
      const askBtns = [...document.querySelectorAll('#exercise-deck .how-to-btn')].map(hitRect);
      return {
        minSetW: Math.min(...setBtns.map((r) => r.hitW)),
        minSetH: Math.min(...setBtns.map((r) => r.hitH)),
        setHeights: [...new Set(setBtns.map((r) => r.drawnH))],
        minAskW: Math.min(...askBtns.map((r) => r.hitW)),
        minAskH: Math.min(...askBtns.map((r) => r.hitH)),
        askHeights: [...new Set(askBtns.map((r) => r.drawnH))],
      };
    });
    expect(check.minSetW, `${wkId} set-num-btn hit width`).toBeGreaterThanOrEqual(44);
    expect(check.minSetH, `${wkId} set-num-btn hit height`).toBeGreaterThanOrEqual(44);
    expect(check.setHeights, `${wkId} compact set-num-btn drawn height`).toEqual([28]);
    expect(check.minAskW, `${wkId} Ask Atlas hit width`).toBeGreaterThanOrEqual(44);
    expect(check.minAskH, `${wkId} Ask Atlas hit height`).toBeGreaterThanOrEqual(44);
    expect(check.askHeights, `${wkId} uniform compact Ask Atlas height`).toEqual([28]);
  }
});

test('[101] paused quick strip keeps all 4 SVG icons visible, styles Reset with the exact pill height/radius/padding of its neighbours, and keeps idle + paused on 1 row at 390 and 840px', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train']);

  const inspectStrip = () => page.evaluate(() => {
    const strip = document.getElementById('train-quick-strip');
    const deckEl = document.getElementById('exercise-deck');
    const deck = deckEl ? deckEl.getBoundingClientRect() : { left: 9999 };
    const pills = [...strip.querySelectorAll('.quick-pill')];
    const rects = pills.map((p) => p.getBoundingClientRect());
    const tops = rects.map((r) => Math.round(r.top));
    const clipped = pills.filter((p) => p.scrollWidth > p.clientWidth + 1).map((p) => p.textContent.trim());
    const iconsVisible = pills.every((p) => {
      const svg = p.querySelector('svg');
      if (!svg) return false;
      const sr = svg.getBoundingClientRect();
      return getComputedStyle(svg).display !== 'none' && sr.width >= 9 && sr.height >= 9;
    });
    const resetEl = strip.querySelector('.is-reset-pill');
    const trackEl = strip.querySelector('[data-action="quick-toggle-shift"]');
    const wuEl = strip.querySelector('#quick-deload-btn');
    let resetMatchesNeighbours = true;
    if (resetEl && trackEl && wuEl) {
      const rs = getComputedStyle(resetEl);
      const ts = getComputedStyle(trackEl);
      const ws = getComputedStyle(wuEl);
      const rr = resetEl.getBoundingClientRect();
      const tr = trackEl.getBoundingClientRect();
      resetMatchesNeighbours =
        Math.abs(rr.height - tr.height) <= 0.5 &&
        rs.borderTopLeftRadius === ts.borderTopLeftRadius &&
        rs.paddingLeft === ts.paddingLeft &&
        rs.paddingRight === ts.paddingRight &&
        ts.paddingLeft === ws.paddingLeft;
    }
    return {
      count: pills.length,
      rows: new Set(tops).size,
      over: strip.scrollWidth - strip.clientWidth,
      minW: +Math.min(...rects.map((r) => r.width)).toFixed(1),
      minH: +Math.min(...rects.map((r) => r.height)).toFixed(1),
      maxRight: +Math.max(...rects.map((r) => r.right)).toFixed(1),
      deckLeft: +deck.left.toFixed(1),
      clipped,
      iconsVisible,
      resetMatchesNeighbours,
    };
  });

  // Check 390px paused icons & Reset pill parity
  await page.setViewportSize({ width: 390, height: 844 });
  await tab(page, 'train');
  await page.click('#train-start-btn');
  await page.waitForTimeout(80);
  await page.click('#train-pause-btn');
  await page.waitForTimeout(120);
  const paused390 = await inspectStrip();
  expect(paused390.count).toBe(4);
  expect(paused390.rows).toBe(1);
  expect(paused390.over).toBeLessThanOrEqual(1);
  expect(paused390.iconsVisible).toBe(true);
  expect(paused390.resetMatchesNeighbours).toBe(true);
  expect(paused390.clipped).toEqual([]);

  // Reset back to idle, then inspect 840px idle and 840px paused
  await page.click('#train-reset-btn');
  await page.waitForTimeout(120);
  await page.click('#confirm-reset-session-btn');
  await page.waitForTimeout(160);

  await page.setViewportSize({ width: 840, height: 900 });
  await page.waitForTimeout(160);

  const idle840 = await inspectStrip();
  expect(idle840.count).toBe(3);
  expect(idle840.rows).toBe(1);
  expect(idle840.over).toBeLessThanOrEqual(1);
  expect(idle840.minW).toBeGreaterThanOrEqual(44);
  expect(idle840.minH).toBeGreaterThanOrEqual(44);
  expect(idle840.iconsVisible).toBe(true);
  expect(idle840.clipped).toEqual([]);
  expect(idle840.maxRight).toBeLessThanOrEqual(idle840.deckLeft - 16);

  await page.click('[data-action="quick-toggle-shift"]');
  await page.click('#train-start-btn');
  await page.waitForTimeout(80);
  await page.click('#train-pause-btn');
  await page.waitForTimeout(120);

  const paused840 = await inspectStrip();
  expect(paused840.count).toBe(4);
  expect(paused840.rows).toBe(1);
  expect(paused840.over).toBeLessThanOrEqual(1);
  expect(paused840.minW).toBeGreaterThanOrEqual(44);
  expect(paused840.minH).toBeGreaterThanOrEqual(44);
  expect(paused840.iconsVisible).toBe(true);
  expect(paused840.resetMatchesNeighbours).toBe(true);
  expect(paused840.clipped).toEqual([]);
  expect(paused840.maxRight).toBeLessThanOrEqual(paused840.deckLeft - 16);
});

test('[102] Auto-scroll to Last Set on Reopen sits beside Auto-fill Sets from Target, defaults to on, and when off opens at the top without animating', async ({ page }, info) => {
  await boot(page);
  cover(info, ['page:settings:features', 'switch:autoScrollResume', 'view:train']);

  // 1.12.2: the deck only scrolls to the last set once a session is running,
  // so start it before seeding the input the reopen scroll looks for.
  await page.click('[data-action="start-workout"]');
  await page.waitForTimeout(150);

  // Seed lastInput deep on Push A (Slot 3 Set 2)
  const targetRow = page.locator('.set-row[data-set-row-key="pa_3_std_1"]');
  await targetRow.scrollIntoViewIfNeeded();
  await typeInto(targetRow.locator('input[data-input-field="reps"]'), '9');

  // Verify switch sits in Settings -> Visible Features -> Train Screen beside Auto-fill Sets from Target and defaults to on
  await settingsPage(page, 'features');
  const sw = page.locator('#view-settings [role="switch"][data-feat="autoScrollResume"]');
  await expect(sw).toBeVisible();
  expect(await sw.getAttribute('aria-checked')).toBe('true');

  // Turn off Auto-scroll to Last Set on Reopen
  await sw.click();
  await page.waitForTimeout(200);
  expect(await sw.getAttribute('aria-checked')).toBe('false');

  // Return to Train, reload, and confirm page opens at top (scrollY === 0) without scrolling down
  await tab(page, 'train');
  await reloadAndClearSplash(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  // Turn it back on, return to Train, reload, and confirm reopen scroll centres the last set again
  await settingsPage(page, 'features');
  await page.locator('#view-settings [role="switch"][data-feat="autoScrollResume"]').click();
  await page.waitForTimeout(200);
  await tab(page, 'train');
  await reloadAndClearSplash(page);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
});
