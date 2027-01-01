// Security-fix regressions: committed-secret handling on /errors, stored-XSS
// sanitisation of imported state, web OAuth handoff binding, session lifetime
// cap, and re-authentication for sensitive account changes.

import { test, expect } from '@playwright/test';
import workerModule from '../../worker/worker.js';
import { createInMemoryD1 } from './helpers/d1-sqlite.js';
import { boot, toolsPage, cover } from './helpers/atlas.js';

const worker = (workerModule && typeof workerModule.fetch === 'function')
  ? workerModule
  : (workerModule && workerModule.default) || workerModule;

const WORKER_ORIGIN = 'https://api.atlasco.workers.dev';
const PAGES_ORIGIN = 'https://atlasfit.pages.dev';

async function callWorker(env, pathAndQuery, { method = 'GET', body = undefined, token = null, ip = '203.0.113.60', headers = {}, customFetch = null } = {}) {
  const hdrs = new Headers(headers);
  hdrs.set('Origin', PAGES_ORIGIN);
  hdrs.set('CF-Connecting-IP', ip);
  if (token) hdrs.set('Authorization', `Bearer ${token}`);
  if (body !== undefined) hdrs.set('Content-Type', 'application/json');
  const prev = globalThis.fetch;
  if (customFetch) globalThis.fetch = customFetch;
  try {
    const req = new Request(`${WORKER_ORIGIN}${pathAndQuery}`, {
      method,
      headers: hdrs,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const res = await worker.fetch(req, env, { waitUntil() {} });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) {}
    return { status: res.status, headers: res.headers, json, text };
  } finally {
    if (customFetch) globalThis.fetch = prev;
  }
}

const googleFetch = async (url) => {
  if (String(url) === 'https://oauth2.googleapis.com/token') {
    return new Response(JSON.stringify({ access_token: 'stub-access-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (String(url) === 'https://openidconnect.googleapis.com/v1/userinfo') {
    return new Response(JSON.stringify({ sub: 'gsub-sec', email: 'sec@example.com', email_verified: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  throw new Error(`Unexpected fetch: ${url}`);
};

async function googleHandoffCode(env, webNonce) {
  const start = await callWorker(env, '/auth/start', {
    method: 'POST',
    body: { provider: 'google', mode: 'signin', returnOrigin: PAGES_ORIGIN, webNonce },
  });
  expect(start.status).toBe(200);
  const state = new URL(start.json.url).searchParams.get('state');
  const cb = await callWorker(env, `/auth/google/callback?state=${encodeURIComponent(state)}&code=gcode-sec`, {
    customFetch: googleFetch,
  });
  expect(cb.status).toBe(303);
  expect(cb.headers.get('referrer-policy')).toBe('no-referrer');
  return new URL(cb.headers.get('location')).searchParams.get('handoff');
}

test('security: /errors needs the secret key, compares safely, and rate-limits guessing', async () => {
  const kv = {
    list: async () => ({ keys: [], list_complete: true }),
    get: async () => null,
    put: async () => {},
  };
  const env = { ERRORS: kv, ERRORS_READ_KEY: 'test-errors-key-123' };
  const ip = '198.51.100.99';

  const wrong = await callWorker(env, '/errors', { ip, headers: { 'x-atlas-errors-key': 'wrong-key' } });
  expect(wrong.status).toBe(401);
  const right = await callWorker(env, '/errors', { ip, headers: { 'x-atlas-errors-key': 'test-errors-key-123' } });
  expect(right.status).toBe(200);
  expect(right.json.ok).toBe(true);

  // No key configured (secret not set) fails closed, even with a header present.
  const unconfigured = await callWorker({ ERRORS: kv }, '/errors', { ip: '198.51.100.98', headers: { 'x-atlas-errors-key': 'anything' } });
  expect(unconfigured.status).toBe(401);

  let last = null;
  for (let i = 0; i < 35; i++) {
    last = await callWorker(env, '/errors', { ip: '198.51.100.97', headers: { 'x-atlas-errors-key': 'guess-' + i } });
  }
  expect(last.status).toBe(429);
});

test('security: imported variant ids and history fields cannot break out into markup', async ({ page }, info) => {
  cover(info, ['view:train']);
  const payload = 'x" autofocus onfocus="window.__atlasXss=1';
  await boot(page, {
    seed: {
      onboardingSeen: true,
      addedExercises: {
        pushA: [{
          id: payload,
          name: 'Evil Lift',
          equipment: 'Dumbbells',
          sets: 2,
          repRange: '8-10',
          restSec: 60,
        }],
      },
      history: [{
        id: payload,
        timestamp: new Date().toISOString(),
        workoutId: 'pushA',
        workoutName: 'Push A',
        completedSets: payload,
        totalSets: payload,
        tonnageKg: payload,
        durationMin: '<img src=x onerror="window.__atlasXss=1">',
        overloads: payload,
        setDetails: [{ variantId: payload, name: 'Evil Lift', bestKg: payload, bestReps: payload, sets: [{ kg: payload, reps: payload }] }],
      }],
      logs: { [payload]: [{ kg: payload, reps: payload, done: true }] },
      exerciseNotes: { [payload]: 'note' },
      setTags: { [`${payload}_0`]: 'WARM' },
    },
  });

  expect(await page.evaluate(() => window.__atlasXss)).toBeUndefined();
  const varIds = await page.evaluate(() =>
    [...document.querySelectorAll('input[data-var-id]')].map((el) => el.getAttribute('data-var-id')));
  expect(varIds.length).toBeGreaterThan(0);
  for (const id of varIds) expect(id).toMatch(/^[A-Za-z0-9_-]{1,80}$/);
  expect(await page.evaluate(() => document.querySelectorAll('[autofocus]').length)).toBe(0);

  await toolsPage(page, 'stats');
  expect(await page.evaluate(() => window.__atlasXss)).toBeUndefined();
  expect(await page.evaluate(() => document.querySelectorAll('#stats-logbook-card img').length)).toBe(0);
});

test('security: web handoff codes only redeem in the browser that started sign-in', async () => {
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid-sec', GOOGLE_CLIENT_SECRET: 'gsec-sec' };

  const noNonce = await callWorker(env, '/auth/start', {
    method: 'POST',
    body: { provider: 'google', mode: 'signin', returnOrigin: PAGES_ORIGIN },
  });
  expect(noNonce.status).toBe(400);

  const webNonce = 'web-nonce-sec-abcdefghij';
  const code = await googleHandoffCode(env, webNonce);
  expect(code).toBeTruthy();

  // Codes and states are hashed at rest.
  const stored = await db.prepare('SELECT code, native_nonce FROM handoff_codes').first();
  expect(stored.code).not.toBe(code);
  expect(stored.native_nonce).not.toContain(webNonce);

  const wrongBrowser = await callWorker(env, '/auth/handoff', {
    method: 'POST',
    body: { code, webNonce: 'some-other-browser-secret' },
  });
  expect(wrongBrowser.status).toBe(401);

  // The failed attempt does not burn the code for the real browser.
  const right = await callWorker(env, '/auth/handoff', {
    method: 'POST',
    body: { code, webNonce },
  });
  expect(right.status).toBe(200);
  expect(Boolean(right.json.token)).toBe(true);

  const replay = await callWorker(env, '/auth/handoff', {
    method: 'POST',
    body: { code, webNonce },
  });
  expect(replay.status).toBe(401);
  await db.close();
});

test('security: sessions die at the absolute cap and sensitive changes need re-auth', async () => {
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid-sec', GOOGLE_CLIENT_SECRET: 'gsec-sec' };

  const signup = await callWorker(env, '/auth/signup', {
    method: 'POST',
    ip: '203.0.113.61',
    body: { email: 'cap-sec@example.com', password: 'cap-password-123' },
  });
  expect(signup.status).toBe(201);
  const token = signup.json.token;

  // Unlink/delete demand the current password, not just the bearer token.
  const unlinkNoPw = await callWorker(env, '/account/unlink', { method: 'POST', token, body: { provider: 'password' } });
  expect(unlinkNoPw.status).toBe(401);
  const unlinkWrongPw = await callWorker(env, '/account/unlink', { method: 'POST', token, body: { provider: 'password', currentPassword: 'wrong-password' } });
  expect(unlinkWrongPw.status).toBe(401);
  const unlinkRightPw = await callWorker(env, '/account/unlink', { method: 'POST', token, body: { provider: 'password', currentPassword: 'cap-password-123' } });
  expect(unlinkRightPw.status).toBe(400);
  expect(unlinkRightPw.json.error).toBe('last_credential');
  const deleteWrongPw = await callWorker(env, '/account/delete', { method: 'POST', token, body: { password: 'wrong-password' } });
  expect(deleteWrongPw.status).toBe(401);

  // Rolling renewal never passes 180 days from creation.
  const longAgo = new Date(Date.now() - 181 * 24 * 3600 * 1000).toISOString();
  const farFuture = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();
  await db.prepare('UPDATE sessions SET created_at = ?, expires_at = ?').bind(longAgo, farFuture).run();
  const capped = await callWorker(env, '/account', { token });
  expect(capped.status).toBe(401);
  await db.close();
});

test('security: social-only accounts need a fresh provider session to set a password or delete', async () => {
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid-sec', GOOGLE_CLIENT_SECRET: 'gsec-sec' };
  const webNonce = 'web-nonce-sec2-abcdefghij';
  const code = await googleHandoffCode(env, webNonce);
  const redeemed = await callWorker(env, '/auth/handoff', { method: 'POST', body: { code, webNonce } });
  expect(redeemed.status).toBe(200);
  const token = redeemed.json.token;

  // Fresh from the provider: setting a password works.
  const setFresh = await callWorker(env, '/auth/password', {
    method: 'POST', token, body: { newPassword: 'fresh-password-123' },
  });
  expect(setFresh.status).toBe(204);

  // A second social-only account whose session is stale is refused.
  const db2 = await createInMemoryD1();
  const env2 = { DB: db2, GOOGLE_CLIENT_ID: 'gid-sec', GOOGLE_CLIENT_SECRET: 'gsec-sec' };
  const code2 = await googleHandoffCode(env2, webNonce);
  const redeemed2 = await callWorker(env2, '/auth/handoff', { method: 'POST', body: { code: code2, webNonce } });
  const token2 = redeemed2.json.token;
  const stale = new Date(Date.now() - 11 * 60 * 1000).toISOString();
  await db2.prepare('UPDATE sessions SET created_at = ?').bind(stale).run();

  const setStale = await callWorker(env2, '/auth/password', {
    method: 'POST', token: token2, body: { newPassword: 'stale-password-123' },
  });
  expect(setStale.status).toBe(403);
  expect(setStale.json.error).toBe('reauth_required');
  const deleteStale = await callWorker(env2, '/account/delete', {
    method: 'POST', token: token2, body: { confirm: 'DELETE' },
  });
  expect(deleteStale.status).toBe(403);
  const unlinkStale = await callWorker(env2, '/account/unlink', {
    method: 'POST', token: token2, body: { provider: 'google' },
  });
  expect(unlinkStale.status).toBe(403);
  await db.close();
  await db2.close();
});
