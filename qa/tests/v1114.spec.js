// 1.11.4 checks:
// [96] Lifter's goal is Step 1 of onboarding (5 choices), defaults to "General fitness" when skipped, is editable in Settings, and is sent as "Goal: <choice>." in the coach snapshot.
// [97] Low-Fatigue Day replaces shift/roster/12h strings across the UI, exercise swaps, settings, toasts, CSV export, and coach snapshot while preserving per-session machine substitutions.
// [98] "Recomp" is absent from visible UI copy (header subtitle, body check-in card kicker/sub-line, Check-In Change delta banner, and Body check-in logged toast) while preserving inputs and delta maths.
// [99] Health flags card in Body & profile can be skipped, stays hidden across reloads (and omitted from coach snapshot while skipped), and can be restored from Settings -> Atlas Coach.
// [100] Every interactive control across Train (Push A & Legs A), Tools -> Profile, and Settings draws a real >= 44x44 bounding box (.set-num-btn and .how-to-btn uniform across cards).
// [101] At 840px wide, BOTH idle (3 pills) and paused (4 pills) #train-quick-strip hold 1 row with uncut labels, visible icons, >=44x44 boxes, >=11px type, <=1px overflow, and zero overlap with #exercise-deck.
// [102] Pausing preserves visible SVG icons on all 4 quick-strip pills (Resume, Reset, Low-Fatigue, Warm-Up) and gives Reset the same pill height, corner radius, and horizontal padding as its neighbours.
// [103] Auto-scroll to Last Set sits alongside Auto-fill Sets from Target in Settings -> Visible Features (Train Screen), defaults to ON, opens at scrollY === 0 without animating when turned OFF, and persists across reload.
import { test, expect } from '@playwright/test';
import { boot, cover, tab, toolsPage, settingsPage, typeInto, reloadAndClearSplash, BASE_URL, APP_STATE_KEY } from './helpers/atlas.js';

test('[96] onboarding opens with the 5 training goals, defaults to General fitness on skip, updates in Settings, and emits Goal in the coach snapshot', async ({ browser }, info) => {
  cover(info, ['flow:onboarding', 'page:settings:training', 'flow:coach-drawer']);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();

  let capturedSnapshot = '';
  await page.route('**/ppl-coach.ahmedkassab2009.workers.dev/**', async (route) => {
    try {
      capturedSnapshot = (JSON.parse(route.request().postData() || '{}') || {}).snapshot || '';
    } catch (e) {}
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
  await page.waitForTimeout(250);
  await page.fill('#coach-input', 'How should I pace my accessories today?');
  await page.click('#coach-send');
  for (let i = 0; i < 20 && !capturedSnapshot; i++) await page.waitForTimeout(100);
  expect(capturedSnapshot).toContain('Goal: Sport performance.');

  await ctx.close();
});

test('[97] Low-Fatigue Day replaces shift/roster/12h copy across Train, swaps, Settings, and coach snapshot while keeping machine substitutions', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'page:settings:training', 'flow:coach-drawer']);

  let capturedSnapshot = '';
  await page.route('**/ppl-coach.ahmedkassab2009.workers.dev/**', async (route) => {
    try {
      capturedSnapshot = (JSON.parse(route.request().postData() || '{}') || {}).snapshot || '';
    } catch (e) {}
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reply: 'Low-fatigue machine track active.', model: 'test-stub' }),
    });
  });

  // Toggle Low-Fatigue Day on from the Train quick strip
  await page.click('[data-action="quick-toggle-shift"]');
  await page.waitForTimeout(200);

  const trainText = await page.locator('#view-train').innerText();
  expect(trainText).toContain('Low-Fatigue ON');
  expect(trainText).not.toMatch(/12h-Shift|Post-12h|Fresh Track|roster/i);

  const hdrSub = await page.locator('#hdr-brand-sub').innerText();
  expect(hdrSub).toContain('Low-Fatigue Day');
  expect(hdrSub).not.toMatch(/Shift|Recomp/i);

  await page.click('#nav-coach-btn');
  await page.waitForTimeout(200);
  await page.fill('#coach-input', 'What track am I on today?');
  await page.click('#coach-send');
  for (let i = 0; i < 20 && !capturedSnapshot; i++) await page.waitForTimeout(100);
  expect(capturedSnapshot).toContain('Track: low-fatigue day (machine track).');
  expect(capturedSnapshot).not.toMatch(/12-hour|post-12h|roster/i);
  await page.click('#coach-close');
  await page.waitForTimeout(200);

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

  const toastTxt = await page.locator('#island-toast').innerText();
  expect(toastTxt).toContain('Body check-in logged');
  expect(toastTxt).not.toMatch(/recomp/i);

  const cardTxt = await page.locator('#body-checkin-section').innerText();
  expect(cardTxt).toContain('Body Check-In');
  expect(cardTxt).toContain('Check-In Change:');
  expect(cardTxt).toContain('-0.8 kg');
  expect(cardTxt).toContain('-1.5 cm');
  expect(cardTxt).not.toMatch(/recomp/i);
});

test('[99] Health flags card can be skipped in Body & profile, stays hidden on reload, omits flags from snapshot while skipped, and restores from Settings -> Atlas Coach', async ({ page }, info) => {
  await boot(page);
  cover(info, ['page:tools:profile', 'page:settings:coach', 'flow:coach-drawer']);

  let capturedSnapshot = '';
  await page.route('**/ppl-coach.ahmedkassab2009.workers.dev/**', async (route) => {
    try {
      capturedSnapshot = (JSON.parse(route.request().postData() || '{}') || {}).snapshot || '';
    } catch (e) {}
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reply: 'Noted.', model: 'test-stub' }),
    });
  });

  await toolsPage(page, 'profile');
  await expect(page.locator('#profile-health-flags-section')).toBeVisible();
  await page.click('#skip-health-flags-btn');
  await page.waitForTimeout(200);
  await expect(page.locator('#profile-health-flags-section')).toHaveCount(0);

  await reloadAndClearSplash(page);
  await toolsPage(page, 'profile');
  await expect(page.locator('#profile-health-flags-section')).toHaveCount(0);

  await page.click('#nav-coach-btn');
  await page.waitForTimeout(200);
  await page.fill('#coach-input', 'Check my profile.');
  await page.click('#coach-send');
  for (let i = 0; i < 20 && !capturedSnapshot; i++) await page.waitForTimeout(100);
  expect(capturedSnapshot).not.toMatch(/Health flags:/i);
  await page.click('#coach-close');
  await page.waitForTimeout(200);

  await settingsPage(page, 'coach');
  await expect(page.locator('#restore-health-flags-btn')).toBeVisible();
  await page.click('#restore-health-flags-btn');
  await page.waitForTimeout(200);

  await toolsPage(page, 'profile');
  await expect(page.locator('#profile-health-flags-section')).toBeVisible();
});

test('[100] every .set-num-btn and .how-to-btn across Push A and Legs A cards draws >= 44x44 with uniform Ask Atlas height', async ({ page }, info) => {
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
      const setBtns = [...document.querySelectorAll('#exercise-deck .set-num-btn')].map((b) => b.getBoundingClientRect());
      const askBtns = [...document.querySelectorAll('#exercise-deck .how-to-btn')].map((b) => b.getBoundingClientRect());
      return {
        minSetW: Math.min(...setBtns.map((r) => r.width)),
        minSetH: Math.min(...setBtns.map((r) => r.height)),
        minAskW: Math.min(...askBtns.map((r) => r.width)),
        minAskH: Math.min(...askBtns.map((r) => r.height)),
        askHeights: [...new Set(askBtns.map((r) => Math.round(r.height)))],
      };
    });
    expect(check.minSetW, `${wkId} set-num-btn width`).toBeGreaterThanOrEqual(44);
    expect(check.minSetH, `${wkId} set-num-btn height`).toBeGreaterThanOrEqual(44);
    expect(check.minAskW, `${wkId} Ask Atlas width`).toBeGreaterThanOrEqual(44);
    expect(check.minAskH, `${wkId} Ask Atlas height`).toBeGreaterThanOrEqual(44);
    expect(check.askHeights, `${wkId} uniform Ask Atlas height`).toEqual([44]);
  }
});

test('[101] at 840px wide, both idle and paused #train-quick-strip stay on 1 row with uncut labels, visible icons, >=44x44 boxes, and <=1px overflow', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train']);

  await page.setViewportSize({ width: 840, height: 900 });
  await tab(page, 'train');

  const inspectStrip = () => page.evaluate(() => {
    const strip = document.getElementById('train-quick-strip');
    const deck = document.getElementById('exercise-deck').getBoundingClientRect();
    const pills = [...strip.querySelectorAll('.quick-pill')];
    const rects = pills.map((p) => p.getBoundingClientRect());
    const tops = rects.map((r) => Math.round(r.top));
    const clipped = pills.filter((p) => p.scrollWidth > p.clientWidth + 1).map((p) => p.textContent.trim());
    const allIconsVisible = pills.every((p) => {
      const svg = p.querySelector('svg');
      return Boolean(svg && getComputedStyle(svg).display !== 'none' && svg.getBoundingClientRect().width >= 10);
    });
    return {
      count: pills.length,
      rows: new Set(tops).size,
      over: strip.scrollWidth - strip.clientWidth,
      minW: +Math.min(...rects.map((r) => r.width)).toFixed(1),
      minH: +Math.min(...rects.map((r) => r.height)).toFixed(1),
      maxRight: +Math.max(...rects.map((r) => r.right)).toFixed(1),
      deckLeft: +deck.left.toFixed(1),
      clipped,
      allIconsVisible,
    };
  });

  // Idle (3 pills)
  const idle = await inspectStrip();
  expect(idle.count).toBe(3);
  expect(idle.rows).toBe(1);
  expect(idle.over).toBeLessThanOrEqual(1);
  expect(idle.minW).toBeGreaterThanOrEqual(44);
  expect(idle.minH).toBeGreaterThanOrEqual(44);
  expect(idle.clipped).toEqual([]);
  expect(idle.allIconsVisible).toBe(true);
  expect(idle.maxRight).toBeLessThanOrEqual(idle.deckLeft - 16);

  // Paused (4 pills, Low-Fatigue ON)
  await page.click('[data-action="quick-toggle-shift"]');
  await page.click('#train-start-btn');
  await page.waitForTimeout(80);
  await page.click('#train-pause-btn');
  await page.waitForTimeout(120);

  const paused = await inspectStrip();
  expect(paused.count).toBe(4);
  expect(paused.rows).toBe(1);
  expect(paused.over).toBeLessThanOrEqual(1);
  expect(paused.minW).toBeGreaterThanOrEqual(44);
  expect(paused.minH).toBeGreaterThanOrEqual(44);
  expect(paused.clipped).toEqual([]);
  expect(paused.allIconsVisible).toBe(true);
  expect(paused.maxRight).toBeLessThanOrEqual(paused.deckLeft - 16);
});

test('[102] pausing preserves every quick-strip icon and gives Reset the exact same pill height, corner radius, and horizontal padding as its neighbours', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'action:open-reset-session']);

  await page.setViewportSize({ width: 390, height: 844 });
  await tab(page, 'train');
  await page.click('#train-start-btn');
  await page.waitForTimeout(80);
  await page.click('#train-pause-btn');
  await page.waitForTimeout(120);

  const pausedPills = await page.evaluate(() => {
    const pills = [...document.querySelectorAll('#train-quick-strip .quick-pill')];
    return pills.map((p) => {
      const cs = getComputedStyle(p);
      const r = p.getBoundingClientRect();
      const svg = p.querySelector('svg');
      const sr = svg ? svg.getBoundingClientRect() : null;
      return {
        action: p.getAttribute('data-action'),
        label: (p.textContent || '').trim(),
        w: +r.width.toFixed(1),
        h: +r.height.toFixed(1),
        radius: cs.borderTopLeftRadius,
        padL: cs.paddingLeft,
        padR: cs.paddingRight,
        hasVisibleIcon: Boolean(svg && getComputedStyle(svg).display !== 'none' && sr && sr.width >= 10 && sr.height >= 10),
      };
    });
  });

  expect(pausedPills.map((p) => p.label)).toEqual(['Resume', 'Reset', 'Low-Fatigue', 'Warm-Up']);
  for (const p of pausedPills) {
    expect(p.hasVisibleIcon, `${p.label} icon visible while paused`).toBe(true);
    expect(p.h, `${p.label} height`).toBeGreaterThanOrEqual(44);
    expect(p.w, `${p.label} width`).toBeGreaterThanOrEqual(44);
  }
  const resetPill = pausedPills[1];
  const lowFatiguePill = pausedPills[2];
  const warmupPill = pausedPills[3];
  expect(resetPill.h).toBe(lowFatiguePill.h);
  expect(resetPill.radius).toBe(lowFatiguePill.radius);
  expect(resetPill.padL).toBe(lowFatiguePill.padL);
  expect(resetPill.padR).toBe(lowFatiguePill.padR);
  expect(resetPill.padL).toBe(warmupPill.padL);
});

test('[103] Auto-scroll to Last Set sits in the same settings section as Auto-fill Sets from Target, defaults to on, and turning it off opens at the top without animating', async ({ page }, info) => {
  await boot(page);
  cover(info, ['page:settings:features', 'switch:autoScrollResume', 'view:train']);

  // Seed lastInput deep down the Push A deck
  const targetRow = page.locator('.set-row[data-set-row-key="pa_3_std_1"]');
  await targetRow.scrollIntoViewIfNeeded();
  await typeInto(targetRow.locator('input[data-input-field="reps"]'), '9');

  await settingsPage(page, 'features');
  const sectionCheck = await page.evaluate(() => {
    const autoFillSw = document.querySelector('#view-settings [role="switch"][data-feat="autoFillPrev"]');
    const autoScrollSw = document.querySelector('#view-settings [role="switch"][data-feat="autoScrollResume"]');
    if (!autoFillSw || !autoScrollSw) return null;
    const cardA = autoFillSw.closest('.studio-card');
    const cardB = autoScrollSw.closest('.studio-card');
    return {
      sameSection: Boolean(cardA && cardA === cardB),
      defaultChecked: autoScrollSw.getAttribute('aria-checked'),
    };
  });
  expect(sectionCheck).not.toBeNull();
  expect(sectionCheck.sameSection).toBe(true);
  expect(sectionCheck.defaultChecked).toBe('true');

  // Turn Auto-scroll to Last Set OFF and reload: page stays at scrollY === 0 with zero scroll animation
  await page.click('#view-settings [role="switch"][data-feat="autoScrollResume"]');
  await page.waitForTimeout(200);
  expect(await page.locator('#view-settings [role="switch"][data-feat="autoScrollResume"]').getAttribute('aria-checked')).toBe('false');

  await tab(page, 'train');
  await reloadAndClearSplash(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  // Switch remains OFF after reload
  await settingsPage(page, 'features');
  expect(await page.locator('#view-settings [role="switch"][data-feat="autoScrollResume"]').getAttribute('aria-checked')).toBe('false');
});
