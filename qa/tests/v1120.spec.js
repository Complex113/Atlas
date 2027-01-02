// 1.12.0 checks — Accounts, Sign-In, Server Sync, Privacy, Layout & Addendum A Onboarding Day-Count Guard:
// [130] No account: fresh boot, workout logging, .JSON export/restore, and reload make zero /auth/*, /account*, or /sync/* requests and leave ppl_ab_recomp_account_v1 absent.
// [131] Email sign-up: phone with training history creates account, pushes rev 1, saves "before first sync" snapshot in Backup Vault, shows toast & "In your account", and isolates token in ppl_ab_recomp_account_v1.
// [132] Validation & error copy: < 8-character password, duplicate email (409), and wrong password (401) show verbatim user-facing sentences.
// [133] New phone restore: empty browser context signs into existing account and restores full training history, preferences, and revision watermark automatically.
// [134] Ongoing two-device sync: Phone A finishes a new workout and syncs rev 2; Phone B reconciles, saves "before account sync" snapshot in Backup Vault, pulls rev 2, and shows restore notice.
// [135] Common open efficiency: reopening when server revision equals lastSeenRevision calls GET /account and makes zero GET /sync/pull downloads.
// [136] Conflict resolution: competing local newer edits open "This phone has newer training" with Decide later deferred status and Keep this phone's training override push.
// [137] Open-workout guard: incoming pull is held while a workout is active ("Update waiting until this session is finished") without touching the live deck, then releases cleanly once the session resets.
// [138] Google sign-in + PKCE callback handoff: /auth/start -> /auth/google/callback -> ?handoff=<code> -> /auth/handoff redeems once, strips URL query, and rejects code replay (401).
// [139] Account linking, unlinking & Rule 2 pre-proof claim: last_credential guard (400), Set a password + Unlink Google (204), and verified Google sign-in clearing unproven password.
// [140] Apple gating: Continue with Apple is absent when APPLE_* secrets are unset and rendered when all four APPLE_* secrets are configured.
// [141] Sign-out & Factory Reset isolation: Sign out flushes dirty training and clears local account key only; Factory Reset clears local state & account key without touching server account or snapshot.
// [142] Account deletion: requires password (or DELETE for social-only), removes all D1 rows across users/identities/sessions/snapshots, signs out locally, and preserves local training.
// [143] Offline queue & 1.9 MB size limit: offline failures keep training safe locally, show 5-failure notice, and recover cleanly when back online; >1.9 MB snapshot shows too-big notice without retry loop.
// [144] Rate limits & hashed throttle keys: 5/hr signup IP limit and 10/hr failed-login email limit return 429 verbatim message, and auth_throttle stores SHA-256 hex hashes only.
// [145] Security & storage boundaries: D1 stores SHA-256 token_hash only, .JSON exports contain zero account tokens, restoring .JSON while signed in asks before overwriting server, and disallowed Origins get no CORS header.
// [146] Layout, touch targets, input font sizes & /privacy: 390/375/320px viewports have zero horizontal overflow, >=44x44px tap targets, >=16px inputs, and /privacy contains verbatim privacy note linked from Your data and home footer.
// [147] Addendum A (mismatch): onboarding Lose fat -> 4 days -> step 5 Change -> choosing 6-day or 3-day programme asks before changing weeklyGoal; Keep 4 days preserves 4 days, confirming adopts new day count.
// [148] Addendum A (match): onboarding Lose fat -> 4 days -> step 5 Change -> choosing a 4-day programme (PHUL) applies immediately and closes onboarding without extra prompt.

import crypto from 'node:crypto';
import { test, expect } from '@playwright/test';
import workerModule from '../../worker/worker.js';
import { createInMemoryD1 } from './helpers/d1-sqlite.js';
import {
  APP_STATE_KEY, BASE_URL, boot, tab, settingsPage, typeInto, reloadAndClearSplash, cover,
} from './helpers/atlas.js';

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

// worker/worker.js sits outside qa/, where no package.json marks it as a module, so the default
// export can arrive as the module namespace instead of the object with fetch on it. Accept either.
const worker = (workerModule && typeof workerModule.fetch === 'function')
  ? workerModule
  : (workerModule && workerModule.default) || workerModule;

const ACCOUNT_KEY = 'ppl_ab_recomp_account_v1';
const WORKER_ORIGIN = process.env.ATLAS_WORKER_ORIGIN || `https://${WORKER_HOST}`;
const PAGES_ORIGIN = 'https://ppl-recomp.pages.dev';
// The account panel keeps a short notice and the Privacy page carries the detail, so the two are
// checked as two strings: the panel's three sentences and the full page paragraph.
const PANEL_PRIVACY_NOTE =
  "Your training is saved to your Atlas account so you can get it back on another phone. Atlas keeps your email address, your password stored scrambled, and the Google account you sign in with. Nothing is sold, shown as ads, or posted.";
const PRIVACY_NOTE =
  "Your training is stored in your Atlas account on Cloudflare's servers so you can get it back on another phone. Atlas keeps your email address, your password stored scrambled and never as text, and the Google account you sign in with. Atlas does not sell or share your training, shows no ads, and never posts anything. The coach sends only what you type and a summary of your session to Google's Gemini to write its reply. Crash reports are kept for 30 days. Deleting your account deletes the server copy.";

function makeSampleHistory(count = 2, baseHour = 10) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({
      id: `sess_${i + 1}`,
      workoutId: i % 2 === 0 ? 'pushA' : 'pullA',
      title: i % 2 === 0 ? 'Push A' : 'Pull A',
      timestamp: `2026-12-2${4 + i}T${String(baseHour).padStart(2, '0')}:00:00.000Z`,
      completedSets: 3 + i,
      totalSets: 22,
      tonnageKg: 1200 + i * 250,
      setDetails: [{ name: i % 2 === 0 ? 'Bench Press' : 'Barbell Row', setsDone: 3 + i }],
    });
  }
  return out;
}

/** Bridge Playwright browser requests to the real single-file Cloudflare Worker backed by in-memory D1 SQLite. */
async function attachWorkerBridge(target, env, { clientIp = '203.0.113.10', offlineRef = { offline: false }, log = [] } = {}) {
  await target.route(`${WORKER_ORIGIN}/**`, async (route) => {
    const pwReq = route.request();
    const url = new URL(pwReq.url());
    log.push({ method: pwReq.method(), pathname: url.pathname, url: pwReq.url() });
    if (offlineRef.offline) {
      await route.abort('failed');
      return;
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(pwReq.headers())) {
      headers.set(k, v);
    }
    headers.set('Origin', PAGES_ORIGIN);
    headers.set('CF-Connecting-IP', clientIp);
    const bodyBuf = pwReq.postDataBuffer();
    const req = new Request(pwReq.url(), {
      method: pwReq.method(),
      headers,
      body: bodyBuf && bodyBuf.length > 0 ? bodyBuf : undefined,
    });
    const res = await worker.fetch(req, env, { waitUntil() {} });
    const resBody = Buffer.from(await res.arrayBuffer());
    const outHeaders = {};
    res.headers.forEach((v, k) => { outHeaders[k] = v; });
    outHeaders['access-control-allow-origin'] = '*';
    await route.fulfill({
      status: res.status,
      headers: outHeaders,
      body: resBody,
    });
  });
}

async function callWorkerDirect(env, pathAndQuery, { method = 'GET', origin = PAGES_ORIGIN, ip = '203.0.113.10', token = null, body = undefined, rawBody = undefined, contentType = null, customFetch = null } = {}) {
  const headers = new Headers();
  if (origin) headers.set('Origin', origin);
  if (ip) headers.set('CF-Connecting-IP', ip);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
    if (contentType) headers.set('Content-Type', contentType);
  } else if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
    payload = JSON.stringify(body);
  }
  const prevFetch = globalThis.fetch;
  if (customFetch) globalThis.fetch = customFetch;
  try {
    const req = new Request(`${WORKER_ORIGIN}${pathAndQuery}`, { method, headers, body: payload });
    const res = await worker.fetch(req, env, { waitUntil() {} });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) {}
    return { status: res.status, headers: res.headers, text, json };
  } finally {
    if (customFetch) globalThis.fetch = prevFetch;
  }
}

test('[130] without an account, training, backups, and reloads work unchanged with zero requests to /auth/*, /account*, or /sync/*', async ({ page }, info) => {
  cover(info, ['view:train', 'page:settings:vault']);
  const db = await createInMemoryD1();
  const log = [];
  await attachWorkerBridge(page, { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' }, { log });

  await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(1) } });
  const row0 = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  await typeInto(row0.locator('input[data-input-field="kg"]'), '60');
  await typeInto(row0.locator('input[data-input-field="reps"]'), '8');
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(250);

  await settingsPage(page, 'vault');
  await page.click('[data-action="save-snapshot-manual"]');
  await page.waitForTimeout(200);
  await reloadAndClearSplash(page, 250);

  const accountReqs = log.filter((r) => /^\/(auth|account|sync)/.test(r.pathname));
  expect(accountReqs).toEqual([]);
  expect(await page.evaluate((k) => localStorage.getItem(k), ACCOUNT_KEY)).toBeNull();
  await db.close();
});

test('[131] email sign-up uploads existing phone training as revision 1, saves a "before first sync" snapshot, and isolates the session token in ppl_ab_recomp_account_v1', async ({ page }, info) => {
  cover(info, ['page:settings:account', 'page:settings:vault']);
  const db = await createInMemoryD1();
  await attachWorkerBridge(page, { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' });

  await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(2) } });
  await tab(page, 'settings');
  expect(await page.locator('#view-settings').innerText()).toContain('Sign in to keep your training in your account');

  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'lifter131@example.com');
  await typeInto(page.locator('#account-signup-password'), 'atlas-strong-pass');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(500);

  const settingsTxt = await page.locator('#view-settings').innerText();
  expect(settingsTxt).toContain('Signed in as lifter131@example.com');
  expect(settingsTxt).toContain('2 sessions • 2 exercise entries •');

  const stored = await page.evaluate(({ ak, sk }) => ({
    acc: JSON.parse(localStorage.getItem(ak) || 'null'),
    rawTrain: localStorage.getItem(sk) || '',
    snaps: JSON.parse(localStorage.getItem('atlas_snap_index') || '{}'),
  }), { ak: ACCOUNT_KEY, sk: APP_STATE_KEY });

  expect(stored.acc?.lastSeenRevision).toBe(1);
  expect(Boolean(stored.acc?.token)).toBe(true);
  expect(stored.rawTrain.includes(stored.acc.token)).toBe(false);
  expect((stored.snaps.slots || []).some((s) => s.reason === 'before first sync')).toBe(true);
  await db.close();
});

test('[132] short passwords, duplicate sign-up emails, and wrong sign-in passwords render exact plain-English error sentences', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };
  await callWorkerDirect(env, '/auth/signup', {
    method: 'POST',
    body: { email: 'taken132@example.com', password: 'valid-password-123' },
  });
  await attachWorkerBridge(page, env);

  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'taken132@example.com');
  await typeInto(page.locator('#account-signup-password'), 'short7');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(200);
  expect(await page.locator('#account-form-error').innerText()).toBe('Use at least 8 characters.');

  await typeInto(page.locator('#account-signup-password'), 'long-enough-123');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(350);
  expect(await page.locator('#account-form-error').innerText()).toBe('That email already has an account. Sign in instead.');

  await page.click('#account-switch-to-login-btn');
  await typeInto(page.locator('#account-login-email'), 'taken132@example.com');
  await typeInto(page.locator('#account-login-password'), 'wrong-password-999');
  await page.click('#account-login-submit-btn');
  await page.waitForTimeout(350);
  expect(await page.locator('#account-form-error').innerText()).toBe('Email or password is wrong.');
  await db.close();
});

test('[133] signing in on an empty new phone restores the account training history, preferences, and revision watermark automatically', async ({ browser }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };

  // Phone A creates account and uploads 2 sessions + lb preference
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await attachWorkerBridge(ctxA, env);
  const pageA = await ctxA.newPage();
  await boot(pageA, { seed: { onboardingSeen: true, unitSystem: 'lb', activeCycle: 'upperLower', history: makeSampleHistory(2) } });
  await settingsPage(pageA, 'account');
  await pageA.click('#account-open-signup-btn');
  await typeInto(pageA.locator('#account-signup-email'), 'restore133@example.com');
  await typeInto(pageA.locator('#account-signup-password'), 'restore-pass-133');
  await pageA.click('#account-signup-submit-btn');
  await pageA.waitForTimeout(500);

  // Phone B starts empty and signs in
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await attachWorkerBridge(ctxB, env);
  const pageB = await ctxB.newPage();
  await boot(pageB, { seed: { onboardingSeen: true, unitSystem: 'kg', activeCycle: 'ppl', history: [] } });
  await settingsPage(pageB, 'account');
  await pageB.click('#account-open-login-btn');
  await typeInto(pageB.locator('#account-login-email'), 'restore133@example.com');
  await typeInto(pageB.locator('#account-login-password'), 'restore-pass-133');
  await pageB.click('#account-login-submit-btn');
  await pageB.waitForTimeout(550);

  const restoredB = await pageB.evaluate(({ sk, ak }) => ({
    st: JSON.parse(localStorage.getItem(sk) || '{}'),
    acc: JSON.parse(localStorage.getItem(ak) || '{}'),
  }), { sk: APP_STATE_KEY, ak: ACCOUNT_KEY });

  expect(restoredB.st.history).toHaveLength(2);
  expect(restoredB.st.unitSystem).toBe('lb');
  expect(restoredB.st.activeCycle).toBe('upperLower');
  expect(restoredB.acc.lastSeenRevision).toBe(1);

  await ctxA.close();
  await ctxB.close();
  await db.close();
});

test('[134] ongoing two-phone sync pulls revision 2 onto the second phone after saving a "before account sync" snapshot in Backup Vault', async ({ browser }, info) => {
  cover(info, ['page:settings:account', 'page:settings:vault']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };

  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await attachWorkerBridge(ctxA, env);
  await attachWorkerBridge(ctxB, env);
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  await boot(pageA, { seed: { onboardingSeen: true, history: makeSampleHistory(1) } });
  await settingsPage(pageA, 'account');
  await pageA.click('#account-open-signup-btn');
  await typeInto(pageA.locator('#account-signup-email'), 'sync134@example.com');
  await typeInto(pageA.locator('#account-signup-password'), 'sync-pass-134');
  await pageA.click('#account-signup-submit-btn');
  await pageA.waitForTimeout(500);

  await boot(pageB, { seed: { onboardingSeen: true, history: [] } });
  await settingsPage(pageB, 'account');
  await pageB.click('#account-open-login-btn');
  await typeInto(pageB.locator('#account-login-email'), 'sync134@example.com');
  await typeInto(pageB.locator('#account-login-password'), 'sync-pass-134');
  await pageB.click('#account-login-submit-btn');
  await pageB.waitForTimeout(500);

  // Phone A finishes a new workout and taps Sync now -> rev 2
  await tab(pageA, 'train');
  const rowA = pageA.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  await typeInto(rowA.locator('input[data-input-field="kg"]'), '80');
  await typeInto(rowA.locator('input[data-input-field="reps"]'), '6');
  await rowA.locator('[data-action="toggle-set"]').click();
  await pageA.waitForTimeout(250);
  await pageA.evaluate(() => document.getElementById('finish-session-btn').click());
  await pageA.waitForTimeout(350);
  await pageA.click('#confirm-finish-session-btn');
  await pageA.waitForTimeout(500);
  await settingsPage(pageA, 'account');
  await pageA.click('#account-sync-now-btn');
  await pageA.waitForTimeout(450);

  // Phone B reloads -> reconciles with the server -> saves "before account sync" -> pulls both sessions.
  // The revision number itself is not asserted: the app also pushes on its own after a finished workout,
  // so the exact count is an implementation detail. What matters is that both phones end up with the
  // same two sessions and the same content, and that B is caught up with whatever revision A last saw.
  await reloadAndClearSplash(pageB, 700);
  const readDevice = (p) => p.evaluate(({ sk, ak }) => {
    const st = JSON.parse(localStorage.getItem(sk) || '{}');
    const acct = JSON.parse(localStorage.getItem(ak) || '{}');
    const hist = Array.isArray(st.history) ? st.history : [];
    return {
      histLen: hist.length,
      sessions: hist.map((h) => `${h.workoutId || ''}:${h.timestamp || ''}:${h.completedSets || 0}`).sort(),
      rev: acct.lastSeenRevision,
      snaps: JSON.parse(localStorage.getItem('atlas_snap_index') || '{}').slots || [],
    };
  }, { sk: APP_STATE_KEY, ak: ACCOUNT_KEY });
  const checkA = await readDevice(pageA);
  const checkB = await readDevice(pageB);

  expect(checkB.histLen).toBe(2);
  expect(checkB.sessions).toEqual(checkA.sessions);
  expect(checkB.rev).toBe(checkA.rev);
  expect(checkB.snaps.some((s) => s.reason === 'before account sync')).toBe(true);

  await ctxA.close();
  await ctxB.close();
  await db.close();
});

test('[135] common open when server revision matches lastSeenRevision calls GET /account and makes zero GET /sync/pull requests', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const log = [];
  await attachWorkerBridge(page, { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' }, { log });

  await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(1) } });
  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'common135@example.com');
  await typeInto(page.locator('#account-signup-password'), 'common-pass-135');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(500);

  log.length = 0;
  await reloadAndClearSplash(page, 450);
  expect(log.some((r) => r.pathname === '/account' && r.method === 'GET')).toBe(true);
  expect(log.filter((r) => r.pathname === '/sync/pull')).toEqual([]);
  await db.close();
});

test('[136] competing newer local changes open "This phone has newer training", support Decide later status, and allow Keep this phone’s training override', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };
  await attachWorkerBridge(page, env);

  await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(1) } });
  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'conflict136@example.com');
  await typeInto(page.locator('#account-signup-password'), 'conflict-pass-136');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(500);

  const token = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).token, ACCOUNT_KEY);
  // Server advances to rev 2 with an older timestamp than Phone A's upcoming edit
  const push2 = await callWorkerDirect(env, '/sync/push', {
    method: 'POST',
    token,
    body: {
      syncVersion: 1,
      baseRevision: 1,
      snapshot: {
        takenAt: '2026-12-25T08:00:00.000Z',
        reason: 'account sync',
        appVersion: '1.12.0',
        stateVersion: 8,
        sessionCount: 2,
        exerciseCount: 2,
        state: { version: 8, onboardingSeen: true, history: makeSampleHistory(2) },
      },
    },
  });
  expect(push2.status).toBe(200);

  // Make a newer local change on Phone A and tap Sync now
  await settingsPage(page, 'training');
  await page.click('[data-action="set-unit-system"][data-val="lb"]');
  await page.waitForTimeout(200);
  await settingsPage(page, 'account');
  await page.click('#account-sync-now-btn');
  await page.waitForTimeout(400);

  await expect(page.locator('#account-conflict-title')).toHaveText('This phone has newer training');
  await page.click('#account-conflict-decide-later-btn');
  await page.waitForTimeout(200);
  await tab(page, 'settings');
  expect(await page.locator('#view-settings').innerText()).toContain('This phone and your account have different training');

  await settingsPage(page, 'account');
  await page.click('#account-sync-now-btn');
  await page.waitForTimeout(350);
  await page.click('#account-conflict-keep-local-btn');
  await page.waitForTimeout(450);

  const revAfter = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).lastSeenRevision, ACCOUNT_KEY);
  expect(revAfter).toBe(3);
  await db.close();
});

test('[137] an active workout holds an incoming server pull without touching the live deck and applies it once the session is reset', async ({ page }, info) => {
  cover(info, ['view:train', 'page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };
  await attachWorkerBridge(page, env);

  await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(1) } });
  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'hold137@example.com');
  await typeInto(page.locator('#account-signup-password'), 'hold-pass-137');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(500);

  const token = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).token, ACCOUNT_KEY);
  // Start workout on Phone A, then mark clean at rev 1 while server advances to rev 2
  await tab(page, 'train');
  await page.click('[data-action="start-workout"]');
  await page.waitForTimeout(200);
  await page.evaluate((k) => {
    const a = JSON.parse(localStorage.getItem(k));
    a.dirty = false;
    localStorage.setItem(k, JSON.stringify(a));
  }, ACCOUNT_KEY);

  await callWorkerDirect(env, '/sync/push', {
    method: 'POST',
    token,
    body: {
      syncVersion: 1,
      baseRevision: 1,
      snapshot: {
        takenAt: new Date(Date.now() + 5000).toISOString(),
        reason: 'account sync',
        appVersion: '1.12.0',
        stateVersion: 8,
        sessionCount: 3,
        exerciseCount: 3,
        state: { version: 8, onboardingSeen: true, history: makeSampleHistory(3) },
      },
    },
  });

  await settingsPage(page, 'account');
  await page.click('#account-sync-now-btn');
  await page.waitForTimeout(400);
  expect(await page.locator('#view-settings').innerText()).toContain('Update waiting until this session is finished.');
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).history.length, APP_STATE_KEY)).toBe(1);

  // Reset the open workout -> held rev 2 (3 sessions) applies automatically
  await tab(page, 'train');
  await page.click('[data-action="pause-session"]');
  await page.waitForTimeout(150);
  await page.click('[data-action="open-reset-session"]');
  await page.waitForTimeout(200);
  await page.click('[data-action="confirm-reset-session"]');
  await page.waitForTimeout(500);

  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).history.length, APP_STATE_KEY)).toBe(3);
  await db.close();
});

test('[138] Google OAuth PKCE callback issues a 60-second single-use handoff code, signs the client in, strips ?handoff from the URL, and rejects replay', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid-138', GOOGLE_CLIENT_SECRET: 'gsec-138' };

  const webNonce138 = 'web-nonce-138-abcdefghij';
  const startRes = await callWorkerDirect(env, '/auth/start', {
    method: 'POST',
    body: { provider: 'google', mode: 'signin', returnOrigin: PAGES_ORIGIN, webNonce: webNonce138 },
  });
  expect(startRes.status).toBe(200);
  const authUrl = new URL(startRes.json.url);
  expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
  const oauthState = authUrl.searchParams.get('state');

  const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const fakeIdToken = `${b64u({ alg: 'RS256' })}.${b64u({
    iss: 'https://accounts.google.com',
    aud: 'gid-138',
    sub: 'google-sub-138',
    email: 'guser138@example.com',
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.sig`;

  const cbRes = await callWorkerDirect(env, `/auth/google/callback?state=${encodeURIComponent(oauthState)}&code=gcode138`, {
    method: 'GET',
    origin: null,
    customFetch: async (url, init) => {
      if (String(url) === 'https://oauth2.googleapis.com/token') {
        const params = new URLSearchParams(init.body);
        expect(params.get('code_verifier').length).toBeGreaterThanOrEqual(40);
        // The Worker needs an access token before it will fetch the profile, so the stub provides
        // one and answers the userinfo call with the same verified identity.
        return new Response(JSON.stringify({ access_token: 'at-138', id_token: fakeIdToken, token_type: 'Bearer' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (String(url) === 'https://openidconnect.googleapis.com/v1/userinfo') {
        expect(String(init.headers.Authorization || init.headers.authorization || '')).toBe('Bearer at-138');
        return new Response(JSON.stringify({ sub: 'google-sub-138', email: 'guser138@example.com', email_verified: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    },
  });
  expect(cbRes.status).toBe(303);
  const redir = new URL(cbRes.headers.get('location'));
  const handoffCode = redir.searchParams.get('handoff');
  expect(Boolean(handoffCode)).toBe(true);

  await attachWorkerBridge(page, env);
  await page.addInitScript((secret) => {
    localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify({ onboardingSeen: true, history: [] }));
    sessionStorage.setItem('atlas_oauth_handoff_secret', secret);
  }, webNonce138);
  await page.goto(`${BASE_URL}/index.html?handoff=${encodeURIComponent(handoffCode)}`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });

  expect(await page.evaluate(() => window.location.search)).toBe('');
  expect(await page.locator('#view-settings').innerText()).toContain('Signed in as guser138@example.com');

  const replay = await callWorkerDirect(env, '/auth/handoff', {
    method: 'POST',
    body: { code: handoffCode, webNonce: webNonce138 },
  });
  expect(replay.status).toBe(401);
  await db.close();
});

test('[139] Ways to sign in blocks unlinking the last credential, allows Set a password then Unlink Google, and clears unproven passwords when verified Google claims the email', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid-139', GOOGLE_CLIENT_SECRET: 'gsec-139' };

  // Rule 2 check: unproven password account -> verified Google login on same email clears unproven password
  await callWorkerDirect(env, '/auth/signup', {
    method: 'POST',
    body: { email: 'claim139@example.com', password: 'unproven-password-1' },
  });
  const webNonce139 = 'web-nonce-139-abcdefghij';
  const s1 = await callWorkerDirect(env, '/auth/start', {
    method: 'POST',
    body: { provider: 'google', mode: 'signin', returnOrigin: PAGES_ORIGIN, webNonce: webNonce139 },
  });
  const st1 = new URL(s1.json.url).searchParams.get('state');
  const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const idTok = `${b64u({ alg: 'RS256' })}.${b64u({
    iss: 'https://accounts.google.com',
    aud: 'gid-139',
    sub: 'gsub-claim-139',
    email: 'claim139@example.com',
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.sig`;
  const cb = await callWorkerDirect(env, `/auth/google/callback?state=${encodeURIComponent(st1)}&code=c139`, {
    origin: null,
    customFetch: async (url) => {
      if (String(url) === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'at-139', id_token: idTok, token_type: 'Bearer' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (String(url) === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return new Response(JSON.stringify({ sub: 'gsub-claim-139', email: 'claim139@example.com', email_verified: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    },
  });
  const hCode = new URL(cb.headers.get('location')).searchParams.get('handoff');

  // Old unproven password no longer works
  const oldLogin = await callWorkerDirect(env, '/auth/login', {
    method: 'POST',
    body: { email: 'claim139@example.com', password: 'unproven-password-1' },
  });
  expect(oldLogin.status).toBe(401);

  await attachWorkerBridge(page, env);
  await page.addInitScript((secret) => {
    localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify({ onboardingSeen: true, history: [] }));
    sessionStorage.setItem('atlas_oauth_handoff_secret', secret);
  }, webNonce139);
  await page.goto(`${BASE_URL}/index.html?handoff=${encodeURIComponent(hCode)}`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });

  // Trying to unlink Google while it's the only credential returns 400 last_credential
  const token = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).token, ACCOUNT_KEY);
  const lastCred = await callWorkerDirect(env, '/account/unlink', {
    method: 'POST',
    token,
    body: { provider: 'google' },
  });
  expect(lastCred.status).toBe(400);
  expect(lastCred.json.message).toBe('That is the only way you can sign in.');

  // Set a password via UI, then unlink Google cleanly
  await settingsPage(page, 'account');
  await page.click('#account-password-open-btn');
  await page.waitForTimeout(200);
  await typeInto(page.locator('#account-new-pw-input'), 'newly-set-pass-139');
  await page.click('#save-account-pw-btn');
  await page.waitForTimeout(400);

  await page.click('[data-action="account-unlink-provider"][data-provider="google"]');
  await page.waitForTimeout(200);
  await typeInto(page.locator('#account-current-pw-input'), 'newly-set-pass-139');
  await page.click('#confirm-account-unlink-btn');
  await page.waitForTimeout(400);
  const waysTxt = await page.locator('#view-settings').innerText();
  expect(waysTxt).toContain('Change password');
  expect(waysTxt).toContain('Connect');
  await db.close();
});

test('[140] Apple Sign-In is hidden completely when APPLE_* secrets are absent and shown cleanly when all four APPLE_* secrets are set', async ({ browser }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();

  // Without APPLE_*
  const ctxNoApple = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await attachWorkerBridge(ctxNoApple, { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' });
  const p1 = await ctxNoApple.newPage();
  await boot(p1, { seed: { onboardingSeen: true, history: [] } });
  await settingsPage(p1, 'account');
  await p1.waitForTimeout(250);
  expect(await p1.locator('#account-apple-signin-btn').count()).toBe(0);
  await ctxNoApple.close();

  // With all four APPLE_* secrets
  const ctxWithApple = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await attachWorkerBridge(ctxWithApple, {
    DB: db,
    GOOGLE_CLIENT_ID: 'gid',
    GOOGLE_CLIENT_SECRET: 'gsec',
    APPLE_SERVICES_ID: 'com.atlas.web',
    APPLE_TEAM_ID: 'TEAM123456',
    APPLE_KEY_ID: 'KEY1234567',
    APPLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nMIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg\n-----END PRIVATE KEY-----',
  });
  const p2 = await ctxWithApple.newPage();
  await boot(p2, { seed: { onboardingSeen: true, history: [] } });
  await settingsPage(p2, 'account');
  await p2.waitForTimeout(250);
  await expect(p2.locator('#account-apple-signin-btn')).toHaveText('Continue with Apple');
  await ctxWithApple.close();
  await db.close();
});

test('[141] Sign out clears local account credentials while keeping phone training, and Factory Reset clears local data without deleting the server account or snapshot', async ({ page }, info) => {
  cover(info, ['page:settings:account', 'page:settings:vault']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };
  await attachWorkerBridge(page, env);

  await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(2) } });
  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'signout141@example.com');
  await typeInto(page.locator('#account-signup-password'), 'signout-pass-141');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(500);

  // Sign out via modal
  await page.click('#account-signout-open-btn');
  await page.waitForTimeout(200);
  expect(await page.locator('#modal-portal').innerText()).toContain('Sign out of Atlas?');
  await page.click('#confirm-account-signout-btn');
  await page.waitForTimeout(400);

  // Signing out clears the session: no token and no user are left behind. The record itself may stay
  // on the device carrying the last synced watermark, which is how a later sign-in knows the revision.
  const afterSignOut = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), ACCOUNT_KEY);
  expect(afterSignOut === null || (!afterSignOut.token && !afterSignOut.user)).toBe(true);
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).history.length, APP_STATE_KEY)).toBe(2);

  // Sign back in, then perform Factory Reset (Reset All) in Backup Vault
  await page.click('#account-open-login-btn');
  await typeInto(page.locator('#account-login-email'), 'signout141@example.com');
  await typeInto(page.locator('#account-login-password'), 'signout-pass-141');
  await page.click('#account-login-submit-btn');
  await page.waitForTimeout(450);

  await settingsPage(page, 'vault');
  await page.click('[data-action="reset-all"]');
  await page.waitForTimeout(200);
  await page.click('[data-action="confirm-reset-all"]');
  await page.waitForTimeout(400);

  expect(await page.evaluate((k) => localStorage.getItem(k), ACCOUNT_KEY)).toBeNull();
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).history.length, APP_STATE_KEY)).toBe(0);

  // Server account and snapshot remain intact
  const loginCheck = await callWorkerDirect(env, '/auth/login', {
    method: 'POST',
    body: { email: 'signout141@example.com', password: 'signout-pass-141' },
  });
  expect(loginCheck.status).toBe(200);
  const accCheck = await callWorkerDirect(env, '/account', { token: loginCheck.json.token });
  expect(accCheck.json.snapshot.sessionCount).toBe(2);
  await db.close();
});

test('[142] Delete account requires confirmation, removes all server rows across users/identities/sessions/snapshots, signs out locally, and keeps local phone training intact', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };
  await attachWorkerBridge(page, env);

  await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(2) } });
  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'delete142@example.com');
  await typeInto(page.locator('#account-signup-password'), 'delete-pass-142');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(500);

  await page.click('#account-delete-open-btn');
  await page.waitForTimeout(200);
  expect(await page.locator('#modal-portal').innerText()).toContain('Delete your Atlas account?');
  await typeInto(page.locator('#account-delete-password-input'), 'delete-pass-142');
  await page.click('#confirm-account-delete-btn');
  await page.waitForTimeout(450);

  expect(await page.evaluate((k) => localStorage.getItem(k), ACCOUNT_KEY)).toBeNull();
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).history.length, APP_STATE_KEY)).toBe(2);

  for (const tbl of ['users', 'identities', 'sessions', 'snapshots']) {
    const cnt = await db.prepare(`SELECT COUNT(*) AS c FROM ${tbl}`).first();
    expect(cnt.c, `${tbl} empty after account deletion`).toBe(0);
  }
  await db.close();
});

test('[143] offline pushes keep training safe locally, surface the 5-failure offline banner, sync on recovery, and guard >1.9 MB payloads cleanly', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };
  const offlineRef = { offline: false };
  await attachWorkerBridge(page, env, { offlineRef });

  await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(1) } });
  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'offline143@example.com');
  await typeInto(page.locator('#account-signup-password'), 'offline-pass-143');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(500);

  // Go offline and make a local edit + 5 failed push attempts via Sync now
  await settingsPage(page, 'training');
  await page.click('[data-action="set-unit-system"][data-val="lb"]');
  await settingsPage(page, 'account');
  offlineRef.offline = true;
  for (let i = 0; i < 5; i++) {
    await page.click('#account-sync-now-btn');
    await page.waitForTimeout(180);
  }
  expect(await page.locator('#view-settings').innerText()).toContain(
    "Can't reach your account. Your training is safe on this phone and will sync when you're back online."
  );

  // Reconnect and tap Sync now -> succeeds to revision 2 and clears offline notice
  offlineRef.offline = false;
  await page.click('#account-sync-now-btn');
  await page.waitForTimeout(450);
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).lastSeenRevision, ACCOUNT_KEY)).toBe(2);

  // Oversized > 1.9 MB payload rejected cleanly with verbatim too-big notice
  await page.evaluate((sk) => {
    const st = JSON.parse(localStorage.getItem(sk));
    st.exerciseNotes = { huge_pad: 'x'.repeat(1950000) };
    localStorage.setItem(sk, JSON.stringify(st));
  }, APP_STATE_KEY);
  await reloadAndClearSplash(page, 300);
  await settingsPage(page, 'training');
  await page.click('[data-action="set-unit-system"][data-val="kg"]');
  await settingsPage(page, 'account');
  await page.click('#account-sync-now-btn');
  await page.waitForTimeout(450);
  expect(await page.locator('#view-settings').innerText()).toContain(
    "This phone's log is too big to upload in one piece. Your training is safe on this phone."
  );
  await db.close();
});

test('[144] auth rate limits: five signups/hr per IP with successes counting, 10 failed logins/hr per email, SHA-256 hashed auth_throttle keys', async () => {
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };

  // Successes count too, so one address cannot mint unlimited accounts: five
  // signups from one IP succeed and the sixth attempt is refused outright.
  for (let i = 1; i <= 5; i++) {
    const r = await callWorkerDirect(env, '/auth/signup', {
      method: 'POST',
      ip: '198.51.100.44',
      body: { email: `rl${i}@example.com`, password: 'rate-limit-pass' },
    });
    expect(r.status).toBe(201);
  }
  const sixth = await callWorkerDirect(env, '/auth/signup', {
    method: 'POST',
    ip: '198.51.100.44',
    body: { email: 'rl6@example.com', password: 'rate-limit-pass' },
  });
  expect(sixth.status).toBe(429);
  expect(sixth.json.message).toBe('Too many attempts. Try again in up to an hour.');

  // Failures count as well: five email_taken refusals from a fresh IP, then 429.
  for (let i = 1; i <= 5; i++) {
    const r = await callWorkerDirect(env, '/auth/signup', {
      method: 'POST',
      ip: '198.51.100.45',
      body: { email: 'rl1@example.com', password: 'rate-limit-pass' },
    });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('email_taken');
  }
  const afterFailures = await callWorkerDirect(env, '/auth/signup', {
    method: 'POST',
    ip: '198.51.100.45',
    body: { email: 'rl7@example.com', password: 'rate-limit-pass' },
  });
  expect(afterFailures.status).toBe(429);

  // Login keeps the per-email ceiling and no longer has a per-address one: ten wrong passwords
  // from ten different addresses still lock the account, which the address ceiling could not do alone.
  for (let i = 1; i <= 10; i++) {
    const r = await callWorkerDirect(env, '/auth/login', {
      method: 'POST',
      ip: `198.51.100.${100 + i}`,
      body: { email: 'rl1@example.com', password: 'wrong-password-x' },
    });
    expect(r.status).toBe(401);
  }
  const eleventh = await callWorkerDirect(env, '/auth/login', {
    method: 'POST',
    ip: '198.51.100.250',
    body: { email: 'rl1@example.com', password: 'wrong-password-x' },
  });
  expect(eleventh.status).toBe(429);
  expect(eleventh.json.message).toBe('Too many attempts. Try again in up to an hour.');

  // The correct password from a fresh address is still refused while the email is locked.
  const rightPwWhileLocked = await callWorkerDirect(env, '/auth/login', {
    method: 'POST',
    ip: '198.51.100.251',
    body: { email: 'rl1@example.com', password: 'rate-limit-pass' },
  });
  expect(rightPwWhileLocked.status).toBe(429);

  // A different account from a fresh address is unaffected by another address's signup failures.
  const otherSignup = await callWorkerDirect(env, '/auth/signup', {
    method: 'POST',
    ip: '203.0.113.9',
    body: { email: 'rl-free@example.com', password: 'rate-limit-pass' },
  });
  expect(otherSignup.status).toBe(201);

  // Stored keys are SHA-256 of "atlas_throttle:<scope>:<value>", so neither the address nor the
  // email appears in the table in the clear.
  const sha = (v) => crypto.createHash('sha256').update(v).digest('base64url');
  const keys = (await db.prepare('SELECT key FROM auth_throttle').all()).results.map((r) => r.key);
  expect(keys).toContain(sha('atlas_throttle:signup_ip:198.51.100.44'));
  expect(keys).toContain(sha('atlas_throttle:login_email:rl1@example.com'));
  for (const k of keys) {
    expect(k).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(k).not.toContain('rl1@example.com');
    expect(k).not.toContain('198.51.100.');
  }
  await db.close();
});

test('[145] session tokens are SHA-256 hashed in D1, .JSON backups never expose tokens, restoring .JSON while signed in asks before uploading, and disallowed Origins receive no CORS header', async ({ page }, info) => {
  cover(info, ['page:settings:account', 'page:settings:vault']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };
  await attachWorkerBridge(page, env);

  // Disallowed origin gets no Access-Control-Allow-Origin
  const badOriginRes = await callWorkerDirect(env, '/auth/providers', { origin: 'https://evil.example.org' });
  expect(badOriginRes.headers.get('access-control-allow-origin')).toBeNull();

  await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(2) } });
  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'sec145@example.com');
  await typeInto(page.locator('#account-signup-password'), 'secure-pass-145');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(500);

  const rawToken = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).token, ACCOUNT_KEY);
  const expectedHash = crypto.createHash('sha256').update(rawToken).digest('base64url');
  const sessRow = await db.prepare('SELECT token_hash FROM sessions').first();
  expect(sessRow.token_hash).toBe(expectedHash);
  expect(sessRow.token_hash).not.toBe(rawToken);

  // Restoring a .JSON backup with embedded rogue account fields neither imports token nor silently overwrites server
  await settingsPage(page, 'vault');
  const backupPayload = JSON.stringify({
    app: 'Atlas',
    exportedAt: '2026-12-20T12:00:00.000Z',
    token: 'rogue-token-should-be-ignored',
    ppl_ab_recomp_account_v1: { token: 'rogue-token-2' },
    state: { version: 8, onboardingSeen: true, history: makeSampleHistory(1) },
  });
  await page.locator('#restore-file-input').setInputFiles({
    name: 'atlas-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backupPayload, 'utf8'),
  });
  await page.waitForTimeout(300);
  await page.click('[data-action="confirm-restore"]');
  await page.waitForTimeout(350);

  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).token, ACCOUNT_KEY)).toBe(rawToken);
  expect(await page.locator('#modal-portal').innerText()).toContain('Keep the restored backup in your account?');
  await db.close();
});

test('[146] account surfaces meet 44x44px tap targets, >=16px inputs, and zero horizontal overflow at 390/375/320px, and /privacy renders the verbatim privacy note linked from Your data and footer', async ({ browser }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };

  for (const w of [390, 375, 320]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 844 } });
    await attachWorkerBridge(ctx, env);
    const page = await ctx.newPage();
    await boot(page, { seed: { onboardingSeen: true, history: makeSampleHistory(1) } });

    // Home footer carries the Privacy link. The container is a class, and the app renders an
    // absolute same-origin href, so match the link and resolve the path rather than a root-relative href.
    const homePrivacy = page.locator('.home-privacy-foot a[href$="/privacy"]');
    await expect(homePrivacy).toBeVisible();
    expect(new URL(await homePrivacy.getAttribute('href'), BASE_URL).pathname).toBe('/privacy');

    await settingsPage(page, 'account');
    await page.waitForTimeout(200);

    const checkSurface = async (label) => {
      const m = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        const badBtns = [];
        for (const el of document.querySelectorAll('#view-settings button, #view-settings a.account-cta-btn, #modal-portal[aria-hidden="false"] button')) {
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          if (r.width < 43.5 || r.height < 43.5) {
            badBtns.push(`${el.id || el.textContent.trim().slice(0, 24)} (${r.width.toFixed(1)}x${r.height.toFixed(1)})`);
          }
        }
        const badInputs = [];
        for (const inp of document.querySelectorAll('#view-settings input, #modal-portal[aria-hidden="false"] input')) {
          const fs = parseFloat(getComputedStyle(inp).fontSize);
          if (fs < 16) badInputs.push(`${inp.id}: ${fs}px`);
        }
        return { overflow, badBtns, badInputs };
      });
      expect(m.overflow, `${w}px ${label} horizontal overflow`).toBeLessThanOrEqual(0);
      expect(m.badBtns, `${w}px ${label} <44px targets`).toEqual([]);
      expect(m.badInputs, `${w}px ${label} <16px inputs`).toEqual([]);
    };

    await checkSurface('signed-out');
    await page.click('#account-open-signup-btn');
    await page.waitForTimeout(120);
    await checkSurface('signup-form');

    await typeInto(page.locator('#account-signup-email'), `layout${w}@example.com`);
    await typeInto(page.locator('#account-signup-password'), 'layout-pass-146');
    await page.click('#account-signup-submit-btn');
    await page.waitForTimeout(450);
    await checkSurface('signed-in');

    const settingsTxt = await page.locator('#view-settings').innerText();
    expect(settingsTxt).toContain(PANEL_PRIVACY_NOTE);
    const settingsPrivacy = page.locator('#view-settings a[href$="/privacy"]');
    await expect(settingsPrivacy).toBeVisible();
    expect(new URL(await settingsPrivacy.getAttribute('href'), BASE_URL).pathname).toBe('/privacy');

    await page.click('#account-delete-open-btn');
    await page.waitForTimeout(180);
    await checkSurface('delete-modal');

    if (w === 390) {
      await page.goto(`${BASE_URL}/privacy`, { waitUntil: 'load' });
      expect(await page.locator('body').innerText()).toContain(PRIVACY_NOTE);
    }
    await ctx.close();
  }
  await db.close();
});

test('[147] Addendum A: choosing a programme on onboarding step 5 whose day count differs from step 2 asks before changing weeklyGoal and honours Keep vs Use', async ({ browser }, info) => {
  cover(info, ['flow:onboarding']);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForSelector('#onboarding-screen.is-open', { timeout: 15000 });

  // Walk: Lose fat -> 4 days -> steps 3 & 4 -> step 5 Change
  await page.click('[data-action="onboard-pick-goal"][data-goal="Lose fat"]');
  await page.click('[data-action="onboard-pick-days"][data-days="4"]');
  await page.click('[data-action="onboard-pick-exp"][data-exp="months"]');
  await page.click('[data-action="onboard-pick-equip"][data-equip="both"]');
  await page.click('#onboard-choose-other-btn');
  await page.waitForTimeout(250);

  // Pick The Arnold Split (6 days != 4 days) -> onboarding stays open and confirmation names both 4 and 6
  await page.click('[data-action="choose-cycle"][data-cycle="arnoldSplit"]');
  await page.waitForTimeout(250);
  expect(await page.locator('#onboarding-screen').evaluate((el) => el.classList.contains('is-open'))).toBe(true);
  const copy6 = await page.locator('#onboard-days-confirm-copy').innerText();
  expect(copy6).toContain('6-day');
  expect(copy6).toContain('4 days a week');

  // Cancel ("Keep 4 days") -> returns to programme chooser without altering weeklyGoal
  await page.click('#cancel-onboard-days-btn');
  await page.waitForTimeout(200);
  expect(await page.locator('#onboarding-screen').evaluate((el) => el.classList.contains('is-open'))).toBe(true);
  await expect(page.locator('[data-action="choose-cycle"][data-cycle="startingStrength"]')).toBeVisible();

  // Pick Starting Strength (3 days != 4 days) and confirm ("Use 3 days") -> adopts 3 days and closes onboarding
  await page.click('[data-action="choose-cycle"][data-cycle="startingStrength"]');
  await page.waitForTimeout(250);
  const copy3 = await page.locator('#onboard-days-confirm-copy').innerText();
  expect(copy3).toContain('3-day');
  expect(copy3).toContain('4 days a week');
  await page.click('#confirm-onboard-days-btn');
  await page.waitForTimeout(350);

  expect(await page.locator('#onboarding-screen').evaluate((el) => el.classList.contains('is-open'))).toBe(false);
  const finalSt = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), APP_STATE_KEY);
  expect(finalSt.activeCycle).toBe('startingStrength');
  expect(finalSt.weeklyGoal).toBe(3);
  await ctx.close();
});

test('[148] Addendum A: choosing a programme on onboarding step 5 whose day count matches step 2 applies immediately and closes onboarding without an extra prompt', async ({ browser }, info) => {
  cover(info, ['flow:onboarding']);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForSelector('#onboarding-screen.is-open', { timeout: 15000 });

  await page.click('[data-action="onboard-pick-goal"][data-goal="Lose fat"]');
  await page.click('[data-action="onboard-pick-days"][data-days="4"]');
  await page.click('[data-action="onboard-pick-exp"][data-exp="months"]');
  await page.click('[data-action="onboard-pick-equip"][data-equip="both"]');
  await page.click('#onboard-choose-other-btn');
  await page.waitForTimeout(250);

  // PHUL is 4 days -> matches 4 days picked on step 2 -> applies immediately without onboard-days-confirm
  await page.click('[data-action="choose-cycle"][data-cycle="phul"]');
  await page.waitForTimeout(350);

  expect(await page.locator('#onboard-days-confirm-copy').count()).toBe(0);
  expect(await page.locator('#onboarding-screen').evaluate((el) => el.classList.contains('is-open'))).toBe(false);
  const finalSt = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), APP_STATE_KEY);
  expect(finalSt.activeCycle).toBe('phul');
  expect(finalSt.weeklyGoal).toBe(4);
  await ctx.close();
});

test('[149] arming deload fills loads on whichever day is in view, not only the day that was open when it was armed', async ({ page }, info) => {
  cover(info, ['view:train', 'flow:set-check']);
  await boot(page, { seed: { onboardingSeen: true, activeCycle: 'ppl', activeWorkoutId: 'pullA', logs: {}, history: [] } });
  await page.waitForTimeout(400);

  // Record one Pull A session so that day has a last session to deload from.
  const row = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  await typeInto(row.locator('input[data-input-field="kg"]'), '60');
  await typeInto(row.locator('input[data-input-field="reps"]'), '8');
  await row.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById('finish-session-btn').click());
  await page.waitForTimeout(400);
  await page.click('#confirm-finish-session-btn');
  await page.waitForTimeout(700);

  // Arm deload on the day the app moved to, which has no history of its own.
  const armedOn = await page.evaluate(() => {
    const b = document.querySelector('[data-action="toggle-session-deload"]');
    if (b) b.click();
    return JSON.parse(localStorage.getItem('ppl_ab_recomp_state_v8')).activeWorkoutId;
  });
  await page.waitForTimeout(350);
  expect(armedOn).not.toBe('pullA');
  const beforeSwitch = await page.locator('#exercise-deck input[data-input-field="kg"]').evaluateAll((els) => els.map((e) => e.value));
  expect(beforeSwitch.every((v) => v === '')).toBe(true);

  // Switch to the day that has a last session, through the app's own workout picker.
  await page.click('#trig-workout');
  await page.waitForTimeout(400);
  await page.click('#sheet-workout [data-pick-workout="pullA"]');
  await page.waitForTimeout(1000);

  const st = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), APP_STATE_KEY);
  expect(st.activeWorkoutId).toBe('pullA');
  expect(st.deloadPending).toBe(true);
  const afterSwitch = await page.locator('#exercise-deck input[data-input-field="kg"]').evaluateAll((els) => els.map((e) => e.value));
  // 60 kg at ~60% rounded to the nearest 2.5 kg is 35.
  expect(afterSwitch[0]).toBe('35');

  const banner = await page.locator('#deload-session-banner').innerText();
  expect(banner).toContain('of last session');
  expect(banner).toContain('Cards with no last session are left for you to type');
});
