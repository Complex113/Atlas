// 1.13.0 checks — email proof and password reset:
// [157] Forgot password? opens the reset request screen, and the answer reads the same whether or not the address has an account.
// [158] A reset link opens the new-password screen, saves, signs the device out, and only the new password works afterwards.
// [159] Signing up with the stub sender says plainly that no mail was sent and keeps an unconfirmed banner with a resend control.
// [160] A confirmation link redirects to the app with verified=1 and the account screen says the email is confirmed.
// [161] The email-verification gate cannot be on while the sender is a stub, and takes effect once mail can leave.

import { test, expect } from '@playwright/test';
import workerModule from '../../worker/worker.js';
import { createInMemoryD1 } from './helpers/d1-sqlite.js';
import { BASE_URL, boot, settingsPage, typeInto, cover } from './helpers/atlas.js';

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

const worker = (workerModule && typeof workerModule.fetch === 'function')
  ? workerModule
  : (workerModule && workerModule.default) || workerModule;

const WORKER_ORIGIN = process.env.ATLAS_WORKER_ORIGIN || `https://${WORKER_HOST}`;
const PAGES_ORIGIN = 'https://atlasfit.pages.dev';

async function attachWorkerBridge(target, env, { clientIp = '203.0.113.10' } = {}) {
  await target.route(`${WORKER_ORIGIN}/**`, async (route) => {
    const pwReq = route.request();
    const headers = new Headers();
    for (const [k, v] of Object.entries(pwReq.headers())) headers.set(k, v);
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
    await route.fulfill({ status: res.status, headers: outHeaders, body: resBody });
  });
}

function captureMail() {
  const mails = [];
  const fn = (url, opts) => {
    try { mails.push(JSON.parse(opts.body)); } catch (e) {}
    return Promise.resolve(new Response('{"messageId":"test"}', { status: 201 }));
  };
  return { mails, fn };
}

async function callWorker(env, pathAndQuery, { method = 'GET', body = undefined, customFetch = null, ip = '203.0.113.10' } = {}) {
  const headers = new Headers();
  headers.set('Origin', PAGES_ORIGIN);
  headers.set('CF-Connecting-IP', ip);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const prev = globalThis.fetch;
  if (customFetch) globalThis.fetch = customFetch;
  try {
    const req = new Request(`${WORKER_ORIGIN}${pathAndQuery}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const res = await worker.fetch(req, env, { waitUntil() {} });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) {}
    return { status: res.status, headers: res.headers, json };
  } finally {
    if (customFetch) globalThis.fetch = prev;
  }
}

function tokenFromMail(mail) {
  const m = /[?&](?:token|reset)=([A-Za-z0-9_-]+)/.exec(String(mail && mail.textContent || ''));
  return m ? m[1] : '';
}

const GENERIC = 'If that address has an Atlas account, a link is on its way.';

test('[157] Forgot password? asks for an address and answers the same sentence for a registered and an unregistered one', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };
  await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'known149@example.com', password: 'valid-password-123' } });
  await attachWorkerBridge(page, env);

  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await settingsPage(page, 'account');
  await page.click('#account-open-login-btn');
  await page.click('#account-forgot-open-btn');
  await page.waitForTimeout(200);
  expect(await page.locator('#account-forgot-email').count()).toBe(1);

  await typeInto(page.locator('#account-forgot-email'), 'known149@example.com');
  await page.click('#account-forgot-submit-btn');
  await page.waitForTimeout(500);
  const knownText = await page.locator('#view-settings').innerText();
  expect(knownText).toContain('Check your email');
  expect(knownText).toContain(GENERIC);
  expect(knownText).toContain('spam folder');
  expect(await page.locator('#account-mail-stub-note').count()).toBe(1);

  await page.click('#account-sent-back-btn');
  await page.click('#account-forgot-open-btn');
  await typeInto(page.locator('#account-forgot-email'), 'nobody149@example.com');
  await page.click('#account-forgot-submit-btn');
  await page.waitForTimeout(500);
  const unknownText = await page.locator('#view-settings').innerText();
  expect(unknownText).toContain(GENERIC);
  // Same words, so the screen cannot be used to discover who has an account.
  expect(unknownText.replace('nobody149@example.com', 'known149@example.com')).toBe(knownText);
  await db.close();
});

test('[158] a reset link sets a new password, signs the device out, and retires the old password', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', BREVO_API_KEY: 'test-key' };
  const captured = captureMail();
  const signup = await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'reset150@example.com', password: 'valid-password-123' }, customFetch: captured.fn });
  expect(signup.status).toBe(201);
  captured.mails.length = 0;
  const asked = await callWorker(env, '/auth/reset/request', { method: 'POST', body: { email: 'reset150@example.com' }, customFetch: captured.fn });
  expect(asked.status).toBe(200);
  const token = tokenFromMail(captured.mails[0]);
  expect(token.length).toBeGreaterThan(20);
  await attachWorkerBridge(page, env);

  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await page.goto(`${BASE_URL}/index.html?reset=${token}`, { waitUntil: 'load' });
  await page.waitForTimeout(2200);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(200);

  await typeInto(page.locator('#account-reset-password'), 'brand-new-pass-9');
  await typeInto(page.locator('#account-reset-confirm'), 'brand-new-pass-9');
  await page.click('#account-reset-submit-btn');
  await page.waitForTimeout(700);

  const txt = await page.locator('#view-settings').innerText();
  expect(txt).toContain('Password changed. Sign in with your new password.');
  expect(await page.locator('#account-login-email').count()).toBe(1);

  const oldLogin = await callWorker(env, '/auth/login', { method: 'POST', body: { email: 'reset150@example.com', password: 'valid-password-123' } });
  expect(oldLogin.status).toBe(401);
  const newLogin = await callWorker(env, '/auth/login', { method: 'POST', body: { email: 'reset150@example.com', password: 'brand-new-pass-9' } });
  expect(newLogin.status).toBe(200);
  const sessionGone = await callWorker(env, '/account', { method: 'GET' });
  expect([401, 403]).toContain(sessionGone.status);
  await db.close();
});

test('[159] signing up with the stub sender says no mail was sent and keeps an unconfirmed banner with a resend control', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec' };
  await attachWorkerBridge(page, env);

  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await settingsPage(page, 'account');
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), 'stub151@example.com');
  await typeInto(page.locator('#account-signup-password'), 'atlas-strong-pass');
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(700);

  const txt = await page.locator('#view-settings').innerText();
  expect(txt).toContain('Signed in as stub151@example.com');
  expect(txt).toContain('Your email is not confirmed yet, and this version cannot send mail, so no confirmation email went out.');
  expect(await page.locator('#account-resend-verify-btn').count()).toBe(1);
  await db.close();
});

test('[160] a confirmation link redirects to the app and the account screen reports the email as confirmed', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', BREVO_API_KEY: 'test-key' };
  const captured = captureMail();
  const signup = await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'confirm152@example.com', password: 'valid-password-123' }, customFetch: captured.fn });
  expect(signup.status).toBe(201);
  const token = tokenFromMail(captured.mails[0]);
  expect(token.length).toBeGreaterThan(20);

  const confirmed = await callWorker(env, `/auth/verify/confirm?token=${encodeURIComponent(token)}`);
  expect(confirmed.status).toBe(303);
  expect(confirmed.headers.get('location')).toBe('https://atlasfit.pages.dev/?verified=1');
  const replay = await callWorker(env, `/auth/verify/confirm?token=${encodeURIComponent(token)}`);
  expect(replay.headers.get('location')).toContain('verify_error=expired');

  await attachWorkerBridge(page, env);
  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await page.goto(`${BASE_URL}/index.html?verified=1`, { waitUntil: 'load' });
  await page.waitForTimeout(2200);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(300);
  expect(await page.locator('#view-settings').innerText()).toContain('Email confirmed. Thanks.');
  await db.close();
});

test('[161] the email-verification gate cannot be on while the sender is a stub, and takes effect the moment mail can leave', async () => {
  const db = await createInMemoryD1();
  const requested = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', REQUIRE_VERIFIED_EMAIL: '1' };

  // Gate requested, sender is the stub: the switch stays inert, so a signup still gets a session
  // and nobody is locked out of an app that cannot deliver a link.
  const inert = await callWorker(requested, '/auth/signup', {
    method: 'POST',
    body: { email: 'gate161stub@example.com', password: 'valid-password-123' },
  });
  expect(inert.status).toBe(201);
  expect(inert.json && inert.json.token ? true : false).toBe(true);

  // Same switch with a real sender configured: the gate takes effect, and signup answers 202
  // with no session until the address is proven.
  const captured = captureMail();
  const gated = await callWorker({ ...requested, BREVO_API_KEY: 'test-key' }, '/auth/signup', {
    method: 'POST',
    body: { email: 'gate161live@example.com', password: 'valid-password-123' },
    customFetch: captured.fn,
  });
  expect(gated.status).toBe(202);
  expect(gated.json && gated.json.token ? true : false).toBe(false);
  expect(captured.mails.length).toBe(1);
  await db.close();
});
