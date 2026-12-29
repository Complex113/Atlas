// 1.11.9 checks (with 1.12.0 Addendum B test refinements on [125] and [126]):
// [124] Statistics range (All Time / Last 30 Days / Last 7 Days) defaults to All Time on a fresh profile, persists in state across reloads and restores for every choice, and keeps exact single aria-pressed="true".
// [125] Settings > Backup Vault Last backup: reads Never on a fresh profile with no backups, agrees with the Settings menu Backup Vault row subtitle, and immediately names the most recent backup (manual snapshot, pre-reset automatic snapshot, and JSON file export) with its date before and after reload.
// [126] .brand-stats reserves #hdr-live-timer's line from launch so ticking the first set and second set never grows .brand-card / .brand-stats or shifts the tapped set row inside its exercise card across 100ms-1000ms at 390, 375, and 320px.

import { test, expect } from '@playwright/test';
import {
  APP_STATE_KEY, boot, reloadAndClearSplash, toolsPage, settingsPage, tab, typeInto, cover,
} from './helpers/atlas.js';

test('[124] Statistics range defaults to All Time on a fresh profile and survives reload and snapshot restore for Last 30 Days, Last 7 Days, and All Time', async ({ page }, info) => {
  await boot(page, {
    seed: {
      onboardingSeen: true,
      history: [],
    },
  });
  cover(info, ['page:tools:stats', 'page:settings:vault']);

  const readRangeButtons = () =>
    page.locator('#view-tools [data-action="stats-range"]').evaluateAll((els) =>
      els.map((el) => ({
        days: el.getAttribute('data-days'),
        label: (el.innerText || '').trim(),
        pressed: el.getAttribute('aria-pressed'),
        active: el.classList.contains('is-active'),
      }))
    );

  const readStoredStatsRange = () =>
    page.evaluate((k) => {
      const st = JSON.parse(localStorage.getItem(k) || '{}');
      return st.toolPrefs?.statsRangeDays ?? null;
    }, APP_STATE_KEY);

  await toolsPage(page, 'stats');
  await page.waitForTimeout(160);

  // Fresh profile defaults to All Time (data-days="0") with exactly one aria-pressed="true"
  const initialBtns = await readRangeButtons();
  expect(initialBtns).toEqual([
    { days: '0', label: 'All Time', pressed: 'true', active: true },
    { days: '30', label: 'Last 30 Days', pressed: 'false', active: false },
    { days: '7', label: 'Last 7 Days', pressed: 'false', active: false },
  ]);

  // Cycle through Last 30 Days ('30'), Last 7 Days ('7'), and All Time ('0'), verifying immediate tap, localStorage, and reload survival
  for (const choice of [
    { days: '30', num: 30, label: 'Last 30 Days' },
    { days: '7', num: 7, label: 'Last 7 Days' },
    { days: '0', num: 0, label: 'All Time' },
  ]) {
    await page.click(`#view-tools [data-action="stats-range"][data-days="${choice.days}"]`);
    const tapBtns = await readRangeButtons();
    expect(tapBtns.filter((b) => b.pressed === 'true').map((b) => b.days), `${choice.label} immediate tap`).toEqual([choice.days]);
    await page.waitForTimeout(240);
    expect(await readStoredStatsRange(), `${choice.label} stored in state.toolPrefs.statsRangeDays`).toBe(choice.num);

    await reloadAndClearSplash(page, 200);
    await toolsPage(page, 'stats');
    await page.waitForTimeout(160);

    const afterReloadBtns = await readRangeButtons();
    expect(afterReloadBtns.filter((b) => b.pressed === 'true'), `${choice.label} exactly 1 pressed after reload`).toHaveLength(1);
    expect(afterReloadBtns.find((b) => b.days === choice.days), `${choice.label} active after reload`).toMatchObject({
      days: choice.days,
      label: choice.label,
      pressed: 'true',
      active: true,
    });
  }

  // Also verify snapshot restore preserves the saved Statistics range (save snapshot at 7d, switch to 30d, restore snapshot -> back to 7d)
  await page.click('#view-tools [data-action="stats-range"][data-days="7"]');
  await page.waitForTimeout(240);
  await settingsPage(page, 'vault');
  await page.click('[data-action="save-snapshot-manual"]');
  await page.waitForTimeout(200);

  await toolsPage(page, 'stats');
  await page.click('#view-tools [data-action="stats-range"][data-days="30"]');
  await page.waitForTimeout(240);
  expect(await readStoredStatsRange()).toBe(30);

  await settingsPage(page, 'vault');
  await page.locator('[data-action="open-snapshot-restore"]').first().click();
  await page.waitForTimeout(200);
  await page.click('[data-action="confirm-restore"]');
  await page.waitForTimeout(260);

  await toolsPage(page, 'stats');
  await page.waitForTimeout(160);
  const restoredBtns = await readRangeButtons();
  expect(restoredBtns.find((b) => b.days === '7')?.pressed).toBe('true');
  expect(await readStoredStatsRange()).toBe(7);
});

test('[125] Backup Vault Last backup reads Never with no backups, agrees with Settings menu subtitle, and updates immediately and across reloads for manual snapshots, pre-reset snapshots, and JSON exports', async ({ page }, info) => {
  await boot(page, {
    seed: {
      onboardingSeen: true,
      lastBackupAt: null,
      history: [],
    },
  });
  cover(info, ['page:settings:vault']);

  // Seed empty snapshot ring at the current app version so reload does not trigger an automatic "before an upgrade" snapshot
  await page.evaluate(() => {
    let curVer = '1.12.0';
    try {
      const existing = JSON.parse(localStorage.getItem('atlas_snap_index') || '{}');
      if (existing && typeof existing.lastAppVersion === 'string' && existing.lastAppVersion) {
        curVer = existing.lastAppVersion;
      }
    } catch (e) {}
    for (let s = 1; s <= 5; s++) localStorage.removeItem(`atlas_snap_${s}`);
    localStorage.setItem('atlas_snap_index', JSON.stringify({ next: 1, lastAppVersion: curVer, slots: [] }));
  });

  // Every reload below is the same build, so the recorded build version is kept as the app wrote it and
  // stamped back before each reload. Without that a reload looks like an upgrade, the app writes a
  // 'before an upgrade' snapshot and the 0 / 5 expectation can never hold.
  const buildVer = await page.evaluate(() => {
    try {
      const idx = JSON.parse(localStorage.getItem('atlas_snap_index') || 'null');
      return (idx && typeof idx.lastAppVersion === 'string') ? idx.lastAppVersion : '';
    } catch (e) { return ''; }
  });
  const stampIndexVersion = async () => {
    if (!buildVer) return;
    await page.evaluate((ver) => {
      try {
        const idx = JSON.parse(localStorage.getItem('atlas_snap_index') || 'null') || {};
        const slots = Array.isArray(idx.slots) ? idx.slots : [];
        localStorage.setItem('atlas_snap_index', JSON.stringify({ next: idx.next || 1, lastAppVersion: ver, slots }));
      } catch (e) {}
    }, buildVer);
  };
  await reloadAndClearSplash(page, 180);

  const readLastBackupValue = async () =>
    (await page.locator('#vault-last-backup-row strong').innerText()).replace(/\s+/g, ' ').trim();

  const readMenuVaultSub = async () => {
    await tab(page, 'settings');
    const txt = await page.locator('[data-action="open-settings-page"][data-page="vault"]').innerText();
    return txt.replace(/\s+/g, ' ').trim();
  };

  // 1. Fresh profile with zero backups -> Never on both Settings menu row and Backup Vault screen
  expect(await readMenuVaultSub()).toContain('Last backup: Never');
  await settingsPage(page, 'vault');
  expect(await readLastBackupValue()).toBe('Never');
  expect(await page.locator('#vault-snapshots-section').innerText()).toContain('0 / 5 on device');

  // 2. Manual snapshot ("Save a snapshot now") -> updates immediately (before reload) and persists after reload
  await page.click('[data-action="save-snapshot-manual"]');
  await page.waitForTimeout(160);
  const afterManualBeforeReload = await readLastBackupValue();
  expect(afterManualBeforeReload).not.toBe('Never');
  const manualDateMatch = afterManualBeforeReload.match(/^Manual snapshot\s*·\s*(\d{1,2}\s+[A-Z][a-z]{2}\s+\d{2}:\d{2})$/);
  expect(manualDateMatch).not.toBeNull();
  expect(await page.locator('#vault-snapshots-section').innerText()).toContain('1 / 5 on device');
  expect(await readMenuVaultSub()).toContain(`Last backup: ${manualDateMatch[1]}`);

  await stampIndexVersion();
  await reloadAndClearSplash(page, 200);
  expect(await readMenuVaultSub()).toContain(`Last backup: ${manualDateMatch[1]}`);
  await settingsPage(page, 'vault');
  const afterManualAfterReload = await readLastBackupValue();
  expect(afterManualAfterReload).toBe(afterManualBeforeReload);

  // 3. Factory reset ("Reset All") takes an automatic "before a reset" snapshot on device -> Last backup names it before & after reload
  await page.click('[data-action="reset-all"]');
  await page.waitForTimeout(180);
  await page.click('[data-action="confirm-reset-all"]');
  await page.waitForTimeout(240);

  await settingsPage(page, 'vault');
  const afterResetBeforeReload = await readLastBackupValue();
  expect(afterResetBeforeReload).not.toBe('Never');
  const resetDateMatch = afterResetBeforeReload.match(/^Snapshot \(before a reset\)\s*·\s*(\d{1,2}\s+[A-Z][a-z]{2}\s+\d{2}:\d{2})$/);
  expect(resetDateMatch).not.toBeNull();
  expect(await page.locator('#vault-snapshots-section').innerText()).toContain('2 / 5 on device');
  expect(await readMenuVaultSub()).toContain(`Last backup: ${resetDateMatch[1]}`);

  await stampIndexVersion();
  await reloadAndClearSplash(page, 200);
  await settingsPage(page, 'vault');
  expect(await readLastBackupValue()).toBe(afterResetBeforeReload);

  // 4. Deleting all snapshots when no JSON export exists returns Last backup to Never on both surfaces
  await page.click('[data-action="delete-all-snapshots"]');
  await page.waitForTimeout(180);
  await page.click('[data-action="confirm-delete-all-snapshots"]');
  await page.waitForTimeout(220);
  expect(await readLastBackupValue()).toBe('Never');
  expect(await readMenuVaultSub()).toContain('Last backup: Never');

  // 5. File export ("Share / Save .JSON") stamps lastBackupAt and updates Last backup immediately and across reload
  await settingsPage(page, 'vault');
  const downloadPromise = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await page.click('[data-action="backup-share"]');
  await downloadPromise;
  await page.waitForTimeout(180);
  const afterExportBeforeReload = await readLastBackupValue();
  expect(afterExportBeforeReload).not.toBe('Never');
  const exportDateMatch = afterExportBeforeReload.match(/^JSON export\s*·\s*(\d{1,2}\s+[A-Z][a-z]{2}\s+\d{2}:\d{2})$/);
  expect(exportDateMatch).not.toBeNull();
  expect(await readMenuVaultSub()).toContain(`Last backup: ${exportDateMatch[1]}`);

  await stampIndexVersion();
  await reloadAndClearSplash(page, 200);
  expect(await readMenuVaultSub()).toContain(`Last backup: ${exportDateMatch[1]}`);
  await settingsPage(page, 'vault');
  expect(await readLastBackupValue()).toBe(afterExportBeforeReload);
});

test('[126] .brand-stats reserves the live timer line from launch so ticking the first and second sets never grows .brand-card or shifts the tapped row inside its card at 390, 375, and 320px', async ({ browser }, info) => {
  cover(info, ['view:train', 'input:kg', 'input:reps', 'flow:set-check']);

  for (const w of [390, 375, 320]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 844 } });
    const page = await ctx.newPage();
    await boot(page, {
      seed: {
        onboardingSeen: true,
        unitSystem: 'kg',
        activeCycle: 'ppl',
        activeWorkoutId: 'pushA',
        logs: {},
        history: [],
        sessionStartedAt: null,
        sessionPausedAt: null,
        sessionPausedMs: 0,
        visibleFeatures: { autoFillPrev: false },
      },
    });

    // Scroll down to Card 3 Set 1 & Set 2
    const row1 = page.locator('.set-row[data-set-row-key="pa_3_std_0"]');
    const row2 = page.locator('.set-row[data-set-row-key="pa_3_std_1"]');
    await row1.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 70));
    await page.waitForTimeout(140);

    await typeInto(row1.locator('input[data-input-field="kg"]'), '60');
    await typeInto(row1.locator('input[data-input-field="reps"]'), '8');
    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    await page.waitForTimeout(120);

    const sampleGeometry = (rowKey) =>
      page.evaluate((rk) => {
        const card = document.querySelector('.brand-card');
        const stats = document.querySelector('.brand-card .brand-stats');
        const timer = document.getElementById('hdr-live-timer');
        const row = document.querySelector(`.set-row[data-set-row-key="${rk}"]`);
        const exCard = row.closest('.exercise-card');
        return {
          cardH: +card.getBoundingClientRect().height.toFixed(2),
          statsH: +stats.getBoundingClientRect().height.toFixed(2),
          rowRelTop: +(row.getBoundingClientRect().top - exCard.getBoundingClientRect().top).toFixed(2),
          timerHiddenClass: timer.classList.contains('hidden'),
          timerVisibility: getComputedStyle(timer).visibility,
        };
      }, rowKey);

    const beforeFirstTick = await sampleGeometry('pa_3_std_0');
    // The clock lives in the Train timer hero and is already on screen at rest, so the header
    // card has no clock line to reserve or grow: the invariant is that nothing in the header moves.
    expect(beforeFirstTick.timerHiddenClass, `${w}px timer never carries the old reserved-hidden class`).toBe(false);
    expect(beforeFirstTick.timerVisibility, `${w}px timer visible before first tick`).toBe('visible');

    // First tick starts the session timer (#hdr-live-timer becomes visible; #app-shell switches to session scroll container)
    await row1.locator('[data-action="toggle-set"]').click();

    // Sample every 100 ms up to 1,000 ms (1 second after first tick)
    for (let step = 1; step <= 10; step++) {
      await page.waitForTimeout(100);
      const s = await sampleGeometry('pa_3_std_0');
      expect(s.timerHiddenClass, `${w}px @ ${step * 100}ms timer active`).toBe(false);
      expect(s.timerVisibility, `${w}px @ ${step * 100}ms timer visible`).toBe('visible');
      expect(Math.abs(s.cardH - beforeFirstTick.cardH), `${w}px @ ${step * 100}ms brand-card height unchanged`).toBeLessThanOrEqual(0.05);
      expect(Math.abs(s.statsH - beforeFirstTick.statsH), `${w}px @ ${step * 100}ms brand-stats height unchanged`).toBeLessThanOrEqual(0.05);
      expect(Math.abs(s.rowRelTop - beforeFirstTick.rowRelTop), `${w}px @ ${step * 100}ms tapped row 1 offset inside exercise-card unchanged`).toBeLessThanOrEqual(0.5);
    }

    // Second tick (timer already visible): type 60 x 8 on Set 2, measure before and after tick
    await typeInto(row2.locator('input[data-input-field="kg"]'), '60');
    await typeInto(row2.locator('input[data-input-field="reps"]'), '8');
    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    await page.waitForTimeout(120);

    const beforeSecondTick = await sampleGeometry('pa_3_std_1');
    await row2.locator('[data-action="toggle-set"]').click();
    await page.waitForTimeout(250);
    const afterSecondTick = await sampleGeometry('pa_3_std_1');

    expect(Math.abs(afterSecondTick.cardH - beforeSecondTick.cardH), `${w}px second tick brand-card height unchanged`).toBeLessThanOrEqual(0.05);
    expect(Math.abs(afterSecondTick.statsH - beforeSecondTick.statsH), `${w}px second tick brand-stats height unchanged`).toBeLessThanOrEqual(0.05);
    expect(Math.abs(afterSecondTick.rowRelTop - beforeSecondTick.rowRelTop), `${w}px second tick tapped row 2 offset unchanged`).toBeLessThanOrEqual(0.5);

    await ctx.close();
  }
});
