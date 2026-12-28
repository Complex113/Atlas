// 1.13.3 checks — the first-open flow, and the workout's warm-up card and deload indicator:
// [163] A cold first open goes splash to onboarding with no frame of the home screen, and the shell stays hidden behind onboarding.
// [164] A returning lifter boots straight into the app: no hold on the shell and onboarding does not open.
// [165] The account screen a new user reaches from onboarding is the Settings component itself, with a skip on every view.
// [166] The warm-up checklist is the first thing in the workout, ticks count, and the card minimises and remembers it.
// [167] The deload indicator follows the log: due with 20 sessions in three weeks, absent with three, and arming clears it.

import { test, expect } from '@playwright/test';
import { BASE_URL, boot, cover, settingsPage, APP_STATE_KEY } from './helpers/atlas.js';

function historySeed(n, daysBack) {
  const out = [];
  const now = Date.now();
  for (let i = 0; i < n; i++) {
    const t = now - Math.floor((i * daysBack * 86400000) / n) - 3600000;
    out.push({
      id: t,
      timestamp: new Date(t).toISOString(),
      cycleId: 'upperLower',
      workoutId: 'upperA',
      workoutName: 'Upper A',
      completedSets: 12,
      totalSets: 14,
      tonnageKg: 4200,
      durationMin: 52,
      overloads: [],
      setDetails: [],
      lissCompleted: false,
      deload: false,
    });
  }
  return out;
}

async function walkOnboarding(page) {
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(3300);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.click('[data-action="onboard-pick-goal"][data-goal="Build muscle"]');
  await page.waitForTimeout(250);
  await page.click('[data-action="onboard-pick-days"][data-days="4"]');
  await page.waitForTimeout(250);
  await page.click('[data-action="onboard-pick-exp"][data-exp="months"]');
  await page.waitForTimeout(250);
  await page.click('[data-action="onboard-pick-equip"][data-equip="both"]');
  await page.waitForTimeout(250);
  await page.click('#onboard-start-btn');
  await page.waitForTimeout(500);
}

test('[163] a cold first open shows onboarding without a frame of the home screen', async ({ page }, info) => {
  cover(info, ['view:train']);
  await page.addInitScript(() => {
    window.__firstRunWatch = [];
    const t0 = performance.now();
    const tick = () => {
      const shell = document.getElementById('app-shell');
      const onb = document.getElementById('onboarding-screen');
      if (shell && onb) {
        window.__firstRunWatch.push({
          t: Math.round(performance.now() - t0),
          shellPainted: getComputedStyle(shell).visibility !== 'hidden' && getComputedStyle(shell).opacity !== '0',
          onbOpen: onb.classList.contains('is-open'),
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(5200);

  const watch = await page.evaluate(() => window.__firstRunWatch || []);
  expect(watch.length).toBeGreaterThan(60);
  // The home screen must never be painted while onboarding is not open.
  expect(watch.filter((w) => w.shellPainted && !w.onbOpen).length).toBe(0);
  const opened = watch.find((w) => w.onbOpen);
  expect(opened ? true : false).toBe(true);
  const state = await page.evaluate(() => ({
    onbOpen: document.getElementById('onboarding-screen').classList.contains('is-open'),
    shellHidden: getComputedStyle(document.getElementById('app-shell')).visibility === 'hidden',
  }));
  expect(state.onbOpen).toBe(true);
  expect(state.shellHidden).toBe(true);
});

test('[164] a returning lifter boots straight into the app with no hold and no onboarding', async ({ page }, info) => {
  cover(info, ['view:train']);
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(200);
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ onboardingSeen: true, history: [] })), APP_STATE_KEY);
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const early = await page.evaluate(() => ({
    held: document.documentElement.classList.contains('first-run-pending'),
    opacity: getComputedStyle(document.getElementById('app-shell')).opacity,
  }));
  expect(early.held).toBe(false);
  expect(early.opacity).toBe('1');
  await page.waitForTimeout(3000);
  const later = await page.evaluate(() => ({
    onbOpen: document.getElementById('onboarding-screen').classList.contains('is-open'),
    shellVisible: getComputedStyle(document.getElementById('app-shell')).visibility !== 'hidden',
  }));
  expect(later.onbOpen).toBe(false);
  expect(later.shellVisible).toBe(true);
});

test('[165] the onboarding account screen is the Settings component, with a skip on every view', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  // Settings path
  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await settingsPage(page, 'account');
  await page.waitForTimeout(400);
  await page.click('#account-open-signup-btn');
  await page.waitForTimeout(500);
  const settingsIds = await page.evaluate(() => [...document.querySelectorAll('#view-settings [id]')].map((e) => e.id).sort());

  // First-run path
  await page.evaluate((k) => localStorage.removeItem(k), APP_STATE_KEY);
  await walkOnboarding(page);
  expect(await page.locator('#onboard-account-skip-btn').count()).toBe(1);
  await page.click('#onboard-account-create-btn');
  await page.waitForTimeout(900);
  const onboardingIds = await page.evaluate(() => [...document.querySelectorAll('#view-settings [id]')].map((e) => e.id).sort());

  // Same component: the only extra element is the skip that onboarding adds.
  expect(onboardingIds.filter((i) => !settingsIds.includes(i))).toEqual(['account-skip-onboarding-btn']);
  expect(settingsIds.filter((i) => !onboardingIds.includes(i))).toEqual([]);

  // Sign up carries email, password, create, Google and the sign-in way.
  for (const id of ['account-signup-email', 'account-signup-password', 'account-signup-submit-btn', 'account-switch-to-login-btn', 'account-skip-onboarding-btn']) {
    expect(await page.locator('#' + id).count(), id).toBe(1);
  }
  await page.click('#account-switch-to-login-btn');
  await page.waitForTimeout(400);
  for (const id of ['account-login-email', 'account-login-password', 'account-login-submit-btn', 'account-forgot-open-btn', 'account-skip-onboarding-btn']) {
    expect(await page.locator('#' + id).count(), id).toBe(1);
  }
  await page.click('#account-skip-onboarding-btn');
  await page.waitForTimeout(600);
  expect(await page.locator('#view-train').isVisible()).toBe(true);
});

test('[166] the warm-up card is the first thing in the workout and remembers being minimised', async ({ page }, info) => {
  cover(info, ['view:train']);
  await boot(page, { seed: { onboardingSeen: true, history: historySeed(20, 20), activeCycle: 'upperLower' } });
  await page.waitForTimeout(500);

  const geom = await page.evaluate(() => {
    const box = document.getElementById('warmup-box');
    const deck = document.getElementById('exercise-deck');
    const note = document.getElementById('deload-note');
    return {
      hasBox: !!box,
      steps: document.querySelectorAll('.warmup-step').length,
      boxAboveDeck: box.getBoundingClientRect().top < deck.getBoundingClientRect().top,
      noteAboveBox: !note || note.getBoundingClientRect().top < box.getBoundingClientRect().top,
      backupBanner: !!document.getElementById('backup-reminder-banner'),
    };
  });
  expect(geom.hasBox).toBe(true);
  expect(geom.steps).toBeGreaterThan(0);
  expect(geom.boxAboveDeck).toBe(true);
  expect(geom.noteAboveBox).toBe(true);
  // The backup reminder note and its switch are gone in 1.13.3.
  expect(geom.backupBanner).toBe(false);

  const first = page.locator('.warmup-step').first();
  const countBefore = await page.locator('.warmup-box-count').innerText();
  await first.click();
  await page.waitForTimeout(250);
  const countAfter = await page.locator('.warmup-box-count').innerText();
  expect(countAfter).not.toBe(countBefore);

  // The collapse is animated since 1.13.5, so the rows stay in the DOM and the body closes to zero height.
  const bodyHeight = () => page.evaluate(() => Math.round(document.querySelector('.warmup-box-body').getBoundingClientRect().height));
  expect(await bodyHeight()).toBeGreaterThan(40);
  await page.click('[data-action="toggle-warmup-box"]');
  await page.waitForTimeout(60);
  const mid = await bodyHeight();
  expect(mid).toBeGreaterThan(0);
  expect(mid).toBeLessThan(await page.evaluate(() => 900));
  await page.waitForTimeout(700);
  expect(await bodyHeight()).toBe(0);
  expect(await page.locator('[data-action="toggle-warmup-box"]').getAttribute('aria-expanded')).toBe('false');
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2600);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(200);
  const afterReload = await page.evaluate(() => {
    const box = document.getElementById('warmup-box');
    const body = document.querySelector('.warmup-box-body');
    return {
      collapsed: !!box && box.classList.contains('is-collapsed'),
      bodyHeight: body ? Math.round(body.getBoundingClientRect().height) : -1,
      count: box ? box.querySelector('.warmup-box-count').textContent : '',
    };
  });
  expect(afterReload.collapsed).toBe(true);
  expect(afterReload.bodyHeight).toBe(0);
  expect(afterReload.count).toBe(countAfter);
});

test('[167] the deload indicator follows the log, and arming it clears the note and the dot', async ({ page }, info) => {
  cover(info, ['view:train']);
  await boot(page, { seed: { onboardingSeen: true, history: historySeed(20, 20), activeCycle: 'upperLower' } });
  await page.waitForTimeout(500);

  const due = await page.evaluate(() => ({
    note: !!document.getElementById('deload-note'),
    dot: !!document.querySelector('.deload-due-dot'),
    pills: [...document.querySelectorAll('#train-quick-strip .quick-pill')].map((p) => p.textContent.trim()),
    noteText: document.getElementById('deload-note') ? document.getElementById('deload-note').innerText.replace(/\s+/g, ' ') : '',
  }));
  expect(due.note).toBe(true);
  expect(due.dot).toBe(true);
  expect(due.pills.join('|')).toContain('Deload');
  expect(due.noteText).toContain('sessions');
  expect(due.noteText).toContain('weeks');

  await page.click('[data-action="arm-deload-from-note"]');
  await page.waitForTimeout(500);
  const armed = await page.evaluate(() => ({
    note: !!document.getElementById('deload-note'),
    dot: !!document.querySelector('.deload-due-dot'),
    banner: !!document.getElementById('deload-session-banner'),
    pillOn: document.querySelector('#quick-deload-btn').classList.contains('is-deload-on'),
  }));
  expect(armed.note).toBe(false);
  expect(armed.dot).toBe(false);
  expect(armed.banner).toBe(true);
  expect(armed.pillOn).toBe(true);

  // Three sessions in the last few days is not a deload signal.
  await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k) || '{}');
    st.deloadPending = false;
    st.history = st.history.slice(0, 3);
    st.deloadNoteSnoozedUntil = 0;
    localStorage.setItem(k, JSON.stringify(st));
  }, APP_STATE_KEY);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2600);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(300);
  const quiet = await page.evaluate(() => ({ note: !!document.getElementById('deload-note'), dot: !!document.querySelector('.deload-due-dot') }));
  expect(quiet.note).toBe(false);
  expect(quiet.dot).toBe(false);
});

test('[168] nothing in the app claims the training is only on this phone', async ({ page }, info) => {
  cover(info, ['view:train', 'page:settings:backup']);
  const banned = ['not on a server', 'lives on this phone', 'Export a backup from Settings, Backup Vault whenever'];
  const scan = async (where) => {
    const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
    const hits = banned.filter((b) => text.toLowerCase().includes(b.toLowerCase()));
    expect(hits, where + ' still carries: ' + hits.join(' | ')).toEqual([]);
  };

  // A brand new log: this is where the removed notice used to appear.
  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await page.waitForTimeout(600);
  await scan('the Train screen with an empty log');
  const slot = await page.evaluate(() => (document.getElementById('data-safety-slot') || {}).innerHTML || '');
  expect(slot).toBe('');

  // Settings, and Backup Vault where the removed switch used to live.
  await page.click('[data-action="switch-tab"][data-tab="settings"]');
  await page.waitForTimeout(400);
  await scan('the Settings menu');
  await settingsPage(page, 'vault');
  await page.waitForTimeout(400);
  await scan('Backup Vault');
  expect(await page.locator('#vault-reminder-row').count()).toBe(0);
  expect(await page.locator('[data-action="toggle-backup-reminder"]').count()).toBe(0);
});
