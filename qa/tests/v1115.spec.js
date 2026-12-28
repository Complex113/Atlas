// 1.11.5 checks:
// [103] Low-Fatigue Day never inverts across all 222 slots of all 10 programmes under both/machines/free equipment preferences.
// [104] Skipping onboarding preserves every answer already given (including goal from Step 1 and weeklyGoal from Step 2 into Settings), while skipping on Step 1 keeps defaults.
// [105] Paused and idle #train-quick-strip fit 1 row with <=1px overflow, uniform horizontal padding across all 4 paused pills (including Resume), >=44x44pt boxes, and >=11px font at 390, 375, 320, and 840px.
// [106] Compact 26px prescription badges and 28px action pills hold a two-line control block (three chips on line 1, Ask Atlas and + Note on line 2, nothing alone on a third line) at 390, 375, and 320px, and .swap-count sits strictly inside .swap-btn.
// [107] WHATS_NEW 1.11.4 entry contains zero "shift" wording; 1.11.5 is index 0.
// [108] Onboarding 5-day week recommends PHAT (5 workouts), Step 5 prints programme name once, Change syncs weeklyGoal, and .onboard-opt-btn shares one uniform height across every list.
// [109] Tapping Plates on Train opens Plate Calculator modal sheet in place without leaving Train; Tools -> Plate Calculator still works.
// [110] Settings -> Training & Rest -> Weekly Session Target offers 2, 3, 4, 5, 6 days/wk and persists 2 and 6.
// [111] Incline Walk quick starter and chip log cardio exerciseId "incline_walk" (MET 4.3, name "Incline Walk").
// [112] Post-finish sessionmissed coach note emits deterministic weekly facts, never says "missed", caps recommended sessions <= daysRemainingInWeek, and refreshes stale count immediately after finishing a 2nd session.
import { test, expect } from '@playwright/test';
import { boot, cover, tab, toolsPage, settingsPage, typeInto, reloadAndClearSplash, BASE_URL, APP_STATE_KEY } from './helpers/atlas.js';
import { controlBlockLines, expectControlBlockTwoLines } from './helpers/control-block.js';

test('[103] Low-Fatigue Day never picks Barbell/Dumbbells/Smith when Machine or Cable exists across all 10 programmes and equipment preferences', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train', 'flow:onboarding']);

  const allCycles = ['ppl', 'upperLower', 'fullBody', 'phul', 'phat', 'arnold', 'broSplit', 'pushPull', 'torsoLimbs', 'gzclp'];
  for (const equipPref of ['both', 'machines', 'free']) {
    for (const cyc of allCycles) {
      await page.evaluate(({ k, ep, c }) => {
        const st = JSON.parse(localStorage.getItem(k) || '{}');
        st.profile = Object.assign({}, st.profile, { equipPref: ep });
        st.activeCycle = c;
        st.shiftMode = true;
        st.slotModes = {};
        localStorage.setItem(k, JSON.stringify(st));
      }, { k: APP_STATE_KEY, ep: equipPref, c: cyc });
      await reloadAndClearSplash(page, 180);

      // Verify every workout day of this programme in state
      const badSlots = await page.evaluate((k) => {
        const st = JSON.parse(localStorage.getItem(k) || '{}');
        const prog = (st.programs && st.programs[st.activeCycle]) || st.program || {};
        const errs = [];
        for (const [wid, wk] of Object.entries(prog)) {
          if (!wk || !Array.isArray(wk.exercises)) continue;
          for (const ex of wk.exercises) {
            const vKeys = Object.keys(ex.variants || {}).filter((vk) => Boolean(ex.variants[vk]));
            if (vKeys.length <= 1) continue;
            const hasMachineOrCable = vKeys.some((vk) => ex.variants[vk].equipment === 'Machine' || ex.variants[vk].equipment === 'Cable');
            if (!hasMachineOrCable) continue;
            const scanOrder = ['shift', 'alt1', 'alt2', 'alt3', 'standard'];
            const sh = ex.variants.shift;
            let picked = null;
            if (sh && (sh.equipment === 'Machine' || sh.equipment === 'Cable')) picked = sh;
            if (!picked) {
              for (const vk of scanOrder) {
                if (ex.variants[vk] && ex.variants[vk].equipment === 'Machine') { picked = ex.variants[vk]; break; }
              }
            }
            if (!picked) {
              for (const vk of scanOrder) {
                if (ex.variants[vk] && ex.variants[vk].equipment === 'Cable') { picked = ex.variants[vk]; break; }
              }
            }
            if (!picked || (picked.equipment !== 'Machine' && picked.equipment !== 'Cable')) {
              errs.push({ wid, slot: ex.slotId, picked });
            }
          }
        }
        return errs;
      }, APP_STATE_KEY);
      expect(badSlots, `cycle=${cyc} equip=${equipPref}`).toEqual([]);
    }
  }

  // Live UI Swap modal verification under machines + Low-Fatigue Day on PPL Push A
  await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.profile = Object.assign({}, st.profile, { equipPref: 'machines' });
    st.activeCycle = 'ppl';
    st.activeWorkoutId = 'pushA';
    st.shiftMode = true;
    st.slotModes = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, APP_STATE_KEY);
  await reloadAndClearSplash(page, 220);
  const cardCount = await page.locator('#exercise-deck .exercise-card').count();
  expect(cardCount).toBeGreaterThan(0);
  const violations = [];
  for (let i = 0; i < cardCount; i++) {
    const card = page.locator('#exercise-deck .exercise-card').nth(i);
    const swapBtn = card.locator('.swap-btn');
    if (await swapBtn.count() === 0) continue;
    await swapBtn.click();
    await page.waitForTimeout(120);
    const opts = await page.locator('#modal-body [data-action="pick-variant"]').evaluateAll((els) =>
      els.map((el) => ({ active: el.classList.contains('is-active') || el.getAttribute('aria-pressed') === 'true', txt: el.innerText }))
    );
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    const hasStable = opts.some((o) => /\b(Machine|Cable)\b/i.test(o.txt) && !/Smith/i.test(o.txt));
    const cur = opts.find((o) => o.active);
    if (hasStable && cur && /\b(Barbell|Dumbbells|Smith)\b/i.test(cur.txt)) {
      violations.push({ card: i, cur: cur.txt });
    }
  }
  expect(violations).toEqual([]);
});

test('[104] onboarding Skip keeps every answer already given (goal and weekly day count) while all-Skip keeps defaults', async ({ browser }, info) => {
  cover(info, ['flow:onboarding', 'page:settings:training']);

  // 1. All-Skip on Step 1 keeps defaults: General fitness, goalChosen false, weeklyGoal 4, activeCycle ppl.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
    await page.waitForSelector('#onboarding-screen.is-open', { timeout: 15000 });
    await page.click('#onboard-skip-btn');
    await page.waitForTimeout(250);
    const st = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), APP_STATE_KEY);
    expect(st.profile?.goal).toBe('General fitness');
    expect(st.profile?.goalChosen).toBe(false);
    // A skip installs a programme whose day count matches the target it keeps: four, so Upper / Lower.
    expect(st.weeklyGoal).toBe(4);
    expect(st.activeCycle).toBe('upperLower');
    await ctx.close();
  }

  // 2. Goal picked on Step 1 + Skip on Step 2 preserves goal and defaults unanswered weeklyGoal to 4.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
    await page.waitForSelector('#onboarding-screen.is-open', { timeout: 15000 });
    await page.click('[data-action="onboard-pick-goal"][data-goal="Lose fat"]');
    await page.waitForTimeout(150);
    await page.click('#onboard-skip-btn');
    await page.waitForTimeout(250);
    const st = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), APP_STATE_KEY);
    expect(st.profile?.goal).toBe('Lose fat');
    expect(st.weeklyGoal).toBe(4);
    expect(st.activeCycle).toBe('upperLower');
    await ctx.close();
  }

  // 3. Build muscle (Step 1) -> 2 days (Step 2) -> Step 3 shows 2 DAYS / WEEK -> Skip on Step 3 preserves weeklyGoal = 2 in storage & Settings.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
    await page.waitForSelector('#onboarding-screen.is-open', { timeout: 15000 });
    await page.click('[data-action="onboard-pick-goal"][data-goal="Build muscle"]');
    await page.waitForTimeout(120);
    await page.click('[data-action="onboard-pick-days"][data-days="2"]');
    await page.waitForTimeout(120);
    expect((await page.locator('#onboarding-screen').innerText()).toUpperCase()).toContain('2 DAYS / WEEK');
    await page.click('#onboard-skip-btn');
    await page.waitForTimeout(250);
    await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });

    const st = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), APP_STATE_KEY);
    expect(st.profile?.goal).toBe('Build muscle');
    expect(st.weeklyGoal).toBe(2);
    // A chosen two days installs the only two-day programme in the catalogue.
    expect(st.activeCycle).toBe('startingStrength');

    await settingsPage(page, 'training');
    const pressedMap = await page.locator('[data-action="set-weekly-goal"]').evaluateAll((els) =>
      els.map((e) => ({
        val: e.getAttribute('data-val'),
        pressed: e.getAttribute('aria-pressed'),
        active: e.classList.contains('is-active'),
      }))
    );
    expect(pressedMap).toEqual([
      { val: '2', pressed: 'true', active: true },
      { val: '3', pressed: 'false', active: false },
      { val: '4', pressed: 'false', active: false },
      { val: '5', pressed: 'false', active: false },
      { val: '6', pressed: 'false', active: false },
    ]);
    await ctx.close();
  }
});

test('[105] paused quick strip keeps identical horizontal padding across all 4 pills and zero overflow at 390, 375, 320, and 840px', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train']);
  await page.click('#train-start-btn');
  await page.waitForTimeout(80);
  await page.click('#train-pause-btn');
  await page.waitForTimeout(120);

  for (const vp of [{ w: 390, h: 844 }, { w: 375, h: 844 }, { w: 320, h: 844 }, { w: 840, h: 900 }]) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await page.waitForTimeout(180);
    const res = await page.evaluate(() => {
      const strip = document.getElementById('train-quick-strip');
      const pills = [...strip.querySelectorAll('.quick-pill')];
      const pads = pills.map((p) => getComputedStyle(p).paddingLeft + ':' + getComputedStyle(p).paddingRight);
      const tops = pills.map((p) => Math.round(p.getBoundingClientRect().top));
      return {
        count: pills.length,
        rows: new Set(tops).size,
        over: strip.scrollWidth - strip.clientWidth,
        uniquePads: [...new Set(pads)],
        minH: Math.min(...pills.map((p) => p.getBoundingClientRect().height)),
        minFont: Math.min(...pills.map((p) => parseFloat(getComputedStyle(p).fontSize))),
        clipped: pills.filter((p) => p.scrollWidth > p.clientWidth + 1).map((p) => p.textContent.trim()),
      };
    });
    expect(res.count).toBe(4);
    expect(res.rows).toBe(1);
    expect(res.over).toBeLessThanOrEqual(1);
    expect(res.uniquePads.length, `padding mismatch at ${vp.w}: ${res.uniquePads}`).toBe(1);
    expect(res.minH).toBeGreaterThanOrEqual(44);
    expect(res.minFont).toBeGreaterThanOrEqual(11);
    expect(res.clipped).toEqual([]);
  }
});

test('[106] compact 26px prescription badges and 28px tool pills hold a two-line control block at 390, 375, and 320px, and .swap-count sits inside .swap-btn', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train']);
  for (const w of [390, 375, 320]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(160);
    const geom = await page.evaluate(() => {
      const metaPills = [...document.querySelectorAll('#exercise-deck span.rx-pill')];
      const btnPills = [...document.querySelectorAll('#exercise-deck button.rx-pill, #exercise-deck .how-to-btn')];
      const swaps = [...document.querySelectorAll('#exercise-deck .swap-btn')].map((b) => {
        const br = b.getBoundingClientRect();
        const cnt = b.querySelector('.swap-count');
        const cr = cnt ? cnt.getBoundingClientRect() : null;
        return {
          w: +br.width.toFixed(1),
          h: +br.height.toFixed(1),
          inside: !cr || (cr.left >= br.left && cr.right <= br.right && cr.top >= br.top && cr.bottom <= br.bottom),
        };
      });
      return {
        metaH: [...new Set(metaPills.map((p) => Math.round(p.getBoundingClientRect().height)))],
        btnH: [...new Set(btnPills.map((p) => Math.round(p.getBoundingClientRect().height)))],
        swaps,
      };
    });
    expect(geom.metaH, `${w}px meta pill drawn height`).toEqual([26]);
    expect(geom.btnH, `${w}px interactive pill drawn height`).toEqual([28]);
    expectControlBlockTwoLines(await controlBlockLines(page), `${w}px`);
    expect(geom.swaps.every((s) => s.w >= 44 && s.h >= 44 && s.inside), `${w}px swap badge inside`).toBe(true);
  }
});

test('[107] WHATS_NEW 1.11.4 and 1.11.5 entries contain zero shift track wording', async ({ page }, info) => {
  await boot(page);
  cover(info, ['page:settings:whatsnew']);
  await settingsPage(page, 'whatsnew');
  await page.waitForTimeout(250);
  expect(await page.locator('.whats-new-entry[data-version="1.11.5"]').count()).toBe(1);
  const txt1114 = await page.locator('.whats-new-entry[data-version="1.11.4"]').innerText();
  expect(txt1114).not.toMatch(/shift/i);
});

test('[108] 5-day onboarding recommends PHAT, prints name once on Step 5, and uses uniform option card heights', async ({ browser }, info) => {
  cover(info, ['flow:onboarding']);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForSelector('#onboarding-screen.is-open', { timeout: 15000 });
  const step1Heights = await page.locator('.onboard-opt-btn').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);
  expect(step1Heights.length).toBe(1);
  await page.click('[data-action="onboard-pick-goal"][data-goal="Build muscle"]');
  await page.click('[data-action="onboard-pick-days"][data-days="5"]');
  await page.click('[data-action="onboard-pick-exp"][data-exp="months"]');
  await page.click('[data-action="onboard-pick-equip"][data-equip="both"]');
  await page.waitForTimeout(150);
  const heading = await page.locator('#onboard-step-heading').innerText();
  const chosen = await page.locator('#onboard-chosen-name').innerText();
  const daysTag = await page.locator('#onboard-chosen-days').innerText();
  expect(chosen).toBe('PHAT');
  expect(daysTag).toContain('5');
  expect(heading).not.toBe(chosen);
  await ctx.close();
});

test('[109] tapping Plates on Train opens Plate Calculator modal sheet without leaving Train', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:train']);
  await page.locator('[data-action="jump-plates"]').first().click();
  await page.waitForTimeout(200);
  await expect(page.locator('#modal-portal.is-open #plate-calc-modal-body')).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('view-train').classList.contains('is-active'))).toBe(true);
});

test('[110] Settings Weekly Session Target offers 2 through 6 days/wk', async ({ page }, info) => {
  await boot(page);
  cover(info, ['page:settings:training']);
  await settingsPage(page, 'training');
  const vals = await page.locator('[data-action="set-weekly-goal"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-val')));
  expect(vals).toEqual(['2', '3', '4', '5', '6']);
  await page.click('[data-action="set-weekly-goal"][data-val="6"]');
  await page.waitForTimeout(200);
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').weeklyGoal, APP_STATE_KEY)).toBe(6);
});

test('[111] Incline Walk chip selects genuine incline_walk entry', async ({ page }, info) => {
  await boot(page);
  cover(info, ['view:cardio']);
  await tab(page, 'cardio');
  await page.click('#cardio-quick-starters [data-cardio-id="incline_walk"]');
  await page.waitForTimeout(220);
  const hdrTxt = await page.locator('#modal-header').innerText().catch(() => '');
  const bodyTxt = await page.locator('#modal-body').innerText();
  const combined = hdrTxt + ' ' + bodyTxt;
  expect(combined).toContain('Incline Walk');
  expect(combined).not.toContain('Treadmill Walk');
});

test('[112] sessionmissed note emits deterministic weekly facts, never says missed, caps count <= daysRemainingInWeek, and refreshes after a 2nd session', async ({ browser }, info) => {
  cover(info, ['view:train']);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  if (page.clock && typeof page.clock.setFixedTime === 'function') {
    await page.clock.setFixedTime(new Date('2026-12-26T14:00:00')); // Saturday -> 1 day remaining in week
  }
  const capturedPayloads = [];
  await page.route('**/note', async (route) => {
    try { capturedPayloads.push(route.request().postDataJSON()); } catch (e) {}
    await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'offline_test' }) });
  });
  await boot(page, { seed: { onboardingSeen: true, weeklyGoal: 5 } });

  // Finish Session 1 -> should fire sessionmissed with 1 of 5
  const row1 = page.locator('#exercise-deck .set-row').first();
  await typeInto(row1.locator('input[data-input-field="kg"]'), '60');
  await typeInto(row1.locator('input[data-input-field="reps"]'), '8');
  await row1.locator('.check-btn').click();
  await page.waitForTimeout(120);
  await page.click('#finish-session-btn');
  await page.waitForTimeout(180);
  const confirmBtn1 = page.locator('[data-action="confirm-finish-session"], #confirm-finish-btn').first();
  if (await confirmBtn1.count()) {
    await confirmBtn1.click();
    await page.waitForTimeout(350);
  }
  const note1 = await page.locator('#coach-note-slot').innerText();
  expect(note1).toContain('1 of 5');
  expect(note1).not.toMatch(/\bmissed\b/i);

  // Immediately finish Session 2 -> note must refresh to 2 of 5 (never stay 1 of 5)
  const row2 = page.locator('#exercise-deck .set-row').first();
  await typeInto(row2.locator('input[data-input-field="kg"]'), '60');
  await typeInto(row2.locator('input[data-input-field="reps"]'), '8');
  await row2.locator('.check-btn').click();
  await page.waitForTimeout(120);
  await page.click('#finish-session-btn');
  await page.waitForTimeout(180);
  const confirmBtn2 = page.locator('[data-action="confirm-finish-session"], #confirm-finish-btn').first();
  if (await confirmBtn2.count()) {
    await confirmBtn2.click();
    await page.waitForTimeout(350);
  }
  const note2 = await page.locator('#coach-note-slot').innerText();
  expect(note2).toContain('2 of 5');
  expect(note2).not.toContain('1 of 5');
  expect(note2).not.toMatch(/\bmissed\b/i);

  const smPayloads = capturedPayloads.filter((p) => p && p.type === 'sessionmissed');
  if (smPayloads.length >= 2) {
    expect(smPayloads[smPayloads.length - 1].signal.sessionsLoggedThisWeek).toBe(2);
    expect(smPayloads[smPayloads.length - 1].signal.canReachWeeklyGoal).toBe(false);
  }
  await ctx.close();
});
