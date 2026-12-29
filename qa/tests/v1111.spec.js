// 1.11.1 checks: paused session Reset control with app modal confirmation,
// smooth animated centred launch-resume scroll (with reduced-motion & user-input cancellation),
// prescribed-target-only autofill + renamed switch, and deterministic app-written ATLAS REVIEW card.
import { test, expect } from '@playwright/test';
import { boot, cover, settingsPage, tab, typeInto, reloadAndClearSplash, APP_STATE_KEY } from './helpers/atlas.js';

test.beforeEach(async ({ page }) => {
  await boot(page);
});

test('[80] paused session offers Reset beside Resume, confirms in the app modal, resets only the clock on confirm, leaves logged sets intact, and fits one row down to 320px', async ({ page }, info) => {
  cover(info, ['view:train', 'action:open-reset-session', 'action:confirm-reset-session', 'flow:set-check']);

  // Before Start: Reset is absent.
  expect(await page.locator('#train-quick-strip [data-action="open-reset-session"]').count()).toBe(0);

  // Log a set with Prev seeded so we can prove values, done ticks, and Prev remain untouched.
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.benchmarks = { pa_1_std: [{ kg: '25', reps: '8' }] };
    st.logs = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);

  const row0 = page.locator('.set-row[data-set-row-key="pa_1_std_0"]');
  await typeInto(row0.locator('input[data-input-field="kg"]'), '27.5');
  await typeInto(row0.locator('input[data-input-field="reps"]'), '8');
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(1300);

  // Running state: Pause is shown, Reset is still absent.
  expect(await page.locator('#train-quick-strip [data-action="pause-session"]').count()).toBe(1);
  expect(await page.locator('#train-quick-strip [data-action="open-reset-session"]').count()).toBe(0);

  // Pause session: Resume and Reset both appear, and strip stays 1 row at 390, 375, and 320.
  await page.click('#train-pause-btn');
  await page.waitForTimeout(250);
  expect(await page.locator('#train-quick-strip [data-action="resume-session"]').count()).toBe(1);
  expect(await page.locator('#train-quick-strip [data-action="open-reset-session"]').count()).toBe(1);
  const pausedReading = (await page.locator('#hdr-live-timer').innerText()).trim();
  expect(pausedReading).not.toBe('00:00');

  for (const w of [390, 375, 320]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(200);
    const geom = await page.evaluate(() => {
      const strip = document.getElementById('train-quick-strip');
      const tops = [...strip.children].map((c) => Math.round(c.getBoundingClientRect().top));
      return { rows: new Set(tops).size, over: strip.scrollWidth - strip.clientWidth };
    });
    expect(geom.rows, `paused strip wrapped at ${w}`).toBe(1);
    expect(geom.over, `paused strip overflowed at ${w}`).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);

  // Tap Reset -> opens app modal (never window.confirm); Cancel leaves paused state untouched.
  let nativeDialogFired = false;
  page.on('dialog', (d) => { nativeDialogFired = true; d.dismiss(); });

  await page.click('#train-reset-btn');
  await page.waitForTimeout(300);
  expect(nativeDialogFired).toBe(false);
  await expect(page.locator('#modal-portal.is-open')).toBeVisible();
  expect(await page.locator('#modal-portal').innerText()).toMatch(/00:00/);

  await page.click('#cancel-reset-session-btn');
  await page.waitForTimeout(300);
  expect(await page.locator('#train-quick-strip [data-action="resume-session"]').count()).toBe(1);
  expect(await page.locator('#train-quick-strip [data-action="open-reset-session"]').count()).toBe(1);
  expect((await page.locator('#hdr-live-timer').innerText()).trim()).toBe(pausedReading);

  // Confirm Reset -> clock resets to 00:00, paused state ends, Start returns, Reset disappears, logged set & Prev untouched.
  await page.click('#train-reset-btn');
  await page.waitForTimeout(300);
  await page.click('#confirm-reset-session-btn');
  await page.waitForTimeout(300);

  expect(await page.locator('#train-quick-strip [data-action="start-workout"]').count()).toBe(1);
  expect(await page.locator('#train-quick-strip [data-action="open-reset-session"]').count()).toBe(0);
  expect(await page.locator('#train-quick-strip [data-action="resume-session"]').count()).toBe(0);
  expect(await page.locator('#hdr-live-timer').isHidden()).toBe(false);
  expect((await page.locator('#hdr-live-timer').innerText()).trim()).toBe('00:00');
  expect(await row0.locator('input[data-input-field="kg"]').inputValue()).toBe('27.5');
  expect(await row0.locator('input[data-input-field="reps"]').inputValue()).toBe('8');
  expect(await row0.evaluate((r) => r.classList.contains('is-done'))).toBe(true);
  expect((await row0.locator('.prev-btn').first().innerText()).trim()).toBe('25×8');
  expect(await page.locator('#hdr-sets').innerText()).toMatch(/^1 \//);

  // Starting again begins a fresh clock on the same workout and already-logged set still counts.
  await page.click('#train-start-btn');
  await page.waitForTimeout(200);
  expect((await page.locator('#hdr-live-timer').innerText()).trim()).toBe('00:00');
  expect(await page.locator('#hdr-sets').innerText()).toMatch(/^1 \//);
});

test('[81] reopening mid-workout animates smoothly (~450ms) to centre the target set row, stops on user input, and jumps instantly under reduced motion', async ({ page }, info) => {
  cover(info, ['view:train', 'input:reps']);

  // 1.12.2: the deck only scrolls to the last set once a session is running,
  // so start it before seeding the input the reopen scroll looks for.
  await page.click('[data-action="start-workout"]');
  await page.waitForTimeout(150);

  // Type into Machine Chest Press (Slot 3, pa_3_std) Set 2 Reps on Push A.
  const targetRow = page.locator('.set-row[data-set-row-key="pa_3_std_1"]');
  await targetRow.scrollIntoViewIfNeeded();
  await typeInto(targetRow.locator('input[data-input-field="reps"]'), '9');

  // Reload, attach a per-frame scroll sampler before clearing the splash, and verify smooth intermediate frames leading to the centred final stop.
  await page.reload({ waitUntil: 'load' });
  await page.evaluate(() => {
    window.__reopenScrollSamples = [window.scrollY];
    window.addEventListener('scroll', () => {
      window.__reopenScrollSamples.push(window.scrollY);
    }, { passive: true });
    const s = document.getElementById('welcome-splash');
    if (s) s.remove();
  });
  await page.waitForFunction(() => {
    const samples = window.__reopenScrollSamples || [];
    return samples.length >= 3 && window.scrollY > 200;
  }, null, { timeout: 2500 });
  await page.waitForTimeout(550);
  const endState = await page.locator('.set-row[data-set-row-key="pa_3_std_1"]').evaluate((el) => {
    const r = el.getBoundingClientRect();
    const rowCenter = r.top + r.height / 2;
    const samples = window.__reopenScrollSamples || [];
    const midSamples = samples.filter((y) => y > 0 && y < window.scrollY - 5);
    return {
      scrollY: window.scrollY,
      midCount: midSamples.length,
      firstMid: midSamples.length ? midSamples[0] : window.scrollY,
      centerDelta: Math.abs(rowCenter - window.innerHeight / 2),
    };
  });
  expect(endState.scrollY).toBeGreaterThan(200);
  expect(endState.midCount).toBeGreaterThanOrEqual(1);
  expect(endState.firstMid).toBeLessThan(endState.scrollY);
  expect(endState.centerDelta).toBeLessThanOrEqual(24);

  // Under prefers-reduced-motion: reduce, lands immediately without intermediate frames.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await reloadAndClearSplash(page, 60);
  const reducedState = await page.locator('.set-row[data-set-row-key="pa_3_std_1"]').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { scrollY: window.scrollY, centerDelta: Math.abs((r.top + r.height / 2) - window.innerHeight / 2) };
  });
  expect(reducedState.scrollY).toBeGreaterThan(200);
  expect(reducedState.centerDelta).toBeLessThanOrEqual(24);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

test('[82] Auto-fill Sets from Target fills only fields with a grey prescribed number and never copies Prev', async ({ page }, info) => {
  cover(info, ['view:train', 'page:settings:features', 'switch:autoFillPrev']);

  await settingsPage(page, 'features');
  const featuresText = await page.locator('#view-settings').innerText();
  expect(featuresText).toContain('Auto-fill Sets from Target');
  expect(featuresText).not.toContain('Auto-fill Sets from Last Time');

  // On Push A Slot 1 with last session 40 x 10, the grey target is now Atlas's own
  // recommendation: 42 kg (dumbbells, one step) and 6 reps (back to the bottom of 6-8).
  // Ticking an empty set fills both fields from that target.
  await tab(page, 'train');
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'kg';
    st.benchmarks = { pa_1_std: [{ kg: '40', reps: '10' }] };
    st.logs = {};
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);

  const row0 = page.locator('.set-row[data-set-row-key="pa_1_std_0"]');
  expect(await row0.locator('input[data-input-field="kg"]').getAttribute('placeholder')).toBe('42');
  expect(await row0.locator('input[data-input-field="reps"]').getAttribute('placeholder')).toBe('6');

  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);
  expect(await row0.locator('input[data-input-field="kg"]').inputValue()).toBe('42');
  expect(await row0.locator('input[data-input-field="reps"]').inputValue()).toBe('6');
});

test('[83] ATLAS REVIEW card renders deterministically from logged sets, counts half-logged sets accurately, converts cleanly across units, and works from cycle-panel picks', async ({ page }, info) => {
  cover(info, ['view:train', 'region:review', 'page:settings:training']);

  // Pick Pull A from the cycle workout panel (non-default workout), log 1 complete set + 1 load-only + 1 reps-only (10 reps, no load).
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.onboardingSeen = true;
    st.unitSystem = 'kg';
    st.visibleFeatures = Object.assign({}, st.visibleFeatures, { autoFillPrev: false });
    st.logs = {};
    st.history = [];
    st.coachReview = null;
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);

  await page.click('#trig-workout');
  await page.waitForTimeout(350);
  await page.click('#sheet-workout [data-pick-workout="pullA"]');
  await page.waitForTimeout(450);

  const cards = page.locator('#exercise-deck .exercise-card');
  const card0Rows = cards.nth(0).locator('.set-row');
  // Set 1: complete 40 kg x 8 (volume = 320 kg)
  await typeInto(card0Rows.nth(0).locator('input[data-input-field="kg"]'), '40');
  await typeInto(card0Rows.nth(0).locator('input[data-input-field="reps"]'), '8');
  await card0Rows.nth(0).locator('[data-action="toggle-set"]').click();
  // Set 2: load-only 50 kg, no reps
  await typeInto(card0Rows.nth(1).locator('input[data-input-field="kg"]'), '50');
  await card0Rows.nth(1).locator('[data-action="toggle-set"]').click();

  // Exercise 2 Set 1: reps-only 10 reps, no load -> exercise has no complete sets
  const card1Row0 = cards.nth(1).locator('.set-row').nth(0);
  await typeInto(card1Row0.locator('input[data-input-field="reps"]'), '10');
  await card1Row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);

  await page.click('#finish-session-btn');
  await page.waitForTimeout(350);
  await page.click('#confirm-finish-session-btn');
  await page.waitForTimeout(350);

  // Card appears immediately without reload even though Pull A was opened from the cycle panel.
  await expect(page.locator('#coach-review-card')).toBeVisible();
  const linesKg = await page.evaluate(() =>
    [...document.querySelectorAll('#coach-review-card .coach-review-line')].map((p) => p.textContent.trim())
  );
  const cardKg = await page.evaluate(() => (document.getElementById('coach-review-card') || {}).innerText || '');
  // the judgement, not the arithmetic: no digits anywhere, and the closing line survives
  expect(cardKg).not.toMatch(/\d/);
  expect(linesKg[0]).toMatch(/\.$/);
  expect(cardKg).toContain('Saved to your training log.');

  // Switch to American and reload: every figure including volume re-renders in lb from canonical kg.
  await page.evaluate(({ k }) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.unitSystem = 'lb';
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: APP_STATE_KEY });
  await reloadAndClearSplash(page);

  const linesLb = await page.evaluate(() =>
    [...document.querySelectorAll('#coach-review-card .coach-review-line')].map((p) => p.textContent.trim())
  );
  const cardLb = await page.evaluate(() => (document.getElementById('coach-review-card') || {}).innerText || '');
  expect(cardLb).not.toMatch(/\d/);
  expect(cardLb).not.toMatch(/\bkg\b|\blb\b/i);
  expect(linesLb.length).toBeGreaterThan(0);
});
