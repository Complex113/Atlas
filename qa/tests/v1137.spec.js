// 1.13.7 checks — the email-verification gate:
// [162] With the gate on, signing up answers 202, the app shows Check your email, no account is signed in, and the resend button starts its minute.
// [163] Signing in while the address is unconfirmed lands on the same waiting state with copy that says the account is waiting on the email, not a wrong-password error.
// [164] The confirmation link redirects to the app, the panel reports the email confirmed, and signing in then works with no unconfirmed banner.
// [165] Resend is held to one a minute in the app: the button is disabled and counts down, so a second tap sends nothing.
// [166] A reused or expired link says so plainly and points at resend or a fresh sign-up.
// [167] An account made before the gate keeps signing in and syncing by default, and is held out when VERIFY_EXISTING_ACCOUNTS is on.
// [168] A never-confirmed account expires after a week and its address can be registered again, while a confirmed address stays taken.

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
const PASSWORD = 'atlas-strong-pass';
const GATED = { BREVO_API_KEY: 'test-key', REQUIRE_VERIFIED_EMAIL: '1' };

async function attachWorkerBridge(target, env, { clientIp = '203.0.113.20', mailFetch = null } = {}) {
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
    const prevFetch = globalThis.fetch;
    if (mailFetch) globalThis.fetch = mailFetch;
    let res;
    try {
      res = await worker.fetch(req, env, { waitUntil() {} });
    } finally {
      if (mailFetch) globalThis.fetch = prevFetch;
    }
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

async function callWorker(env, pathAndQuery, { method = 'GET', body = undefined, customFetch = null, ip = '203.0.113.20' } = {}) {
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
  const m = /[?&]token=([A-Za-z0-9_-]+)/.exec(String(mail && mail.textContent || ''));
  return m ? m[1] : '';
}

async function openAccount(page) {
  await settingsPage(page, 'account');
}

async function signUpThroughUi(page, email) {
  await page.click('#account-open-signup-btn');
  await typeInto(page.locator('#account-signup-email'), email);
  await typeInto(page.locator('#account-signup-password'), PASSWORD);
  await page.click('#account-signup-submit-btn');
  await page.waitForTimeout(800);
}

async function signInThroughUi(page, email) {
  await page.click('#account-open-login-btn');
  await typeInto(page.locator('#account-login-email'), email);
  await typeInto(page.locator('#account-login-password'), PASSWORD);
  await page.click('#account-login-submit-btn');
  await page.waitForTimeout(900);
}

test('[162] with the gate on, a sign-up lands on Check your email with no account signed in and the resend minute running', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', ...GATED };
  const captured = captureMail();
  await attachWorkerBridge(page, env, { mailFetch: captured.fn });

  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await openAccount(page);
  await signUpThroughUi(page, 'gate162@example.com');
  expect(captured.mails.length).toBe(1);

  const txt = await page.locator('#view-settings').innerText();
  expect(txt).toContain('Check your email');
  expect(txt).toContain('We sent a confirmation link to gate162@example.com. Open it to finish creating your account.');
  expect(txt).not.toContain('Signed in as gate162@example.com');
  // Brevo rewrites the sender to its own domain, so naming a From address here would be wrong.
  expect(txt).toContain('It may land in your spam folder. If it has not arrived in a few minutes, check there and mark it as not spam.');
  expect(txt).not.toContain('@gmail.com');
  // Nothing about the account is usable yet: no token was stored on the phone.
  expect(await page.evaluate(() => localStorage.getItem('ppl_ab_recomp_account_v1'))).toBeFalsy();

  const resend = page.locator('#account-resend-btn');
  expect(await resend.count()).toBe(1);
  expect(await resend.isDisabled()).toBe(true);
  expect(await resend.innerText()).toContain('Send it again in');
  await db.close();
});

test('[163] signing in while unconfirmed says the account is waiting on the email, not that the password is wrong', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', ...GATED };
  const captured = captureMail();
  await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'gate163@example.com', password: PASSWORD }, customFetch: captured.fn });
  await attachWorkerBridge(page, env);

  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await openAccount(page);
  await signInThroughUi(page, 'gate163@example.com');

  const txt = await page.locator('#view-settings').innerText();
  expect(txt).toContain('Your account is waiting on the confirmation email. Open the link we sent to gate163@example.com to finish setting it up.');
  expect(txt).toContain('This account is waiting on its confirmation email.');
  expect(txt).not.toContain('Email or password is wrong.');
  expect(txt).not.toContain('Signed in as gate163@example.com');
  await db.close();
});

test('[164] the confirmation link finishes the account, and signing in then works with no unconfirmed banner', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', ...GATED };
  const captured = captureMail();
  const signup = await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'gate164@example.com', password: PASSWORD }, customFetch: captured.fn });
  expect(signup.status).toBe(202);
  const token = tokenFromMail(captured.mails[0]);
  const confirmed = await callWorker(env, `/auth/verify/confirm?token=${encodeURIComponent(token)}`);
  expect(confirmed.status).toBe(303);
  expect(confirmed.headers.get('location')).toBe('https://atlasfit.pages.dev/?verified=1');

  await attachWorkerBridge(page, env);
  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await page.goto(`${BASE_URL}/index.html?verified=1`, { waitUntil: 'load' });
  await page.waitForTimeout(2200);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(300);
  expect(await page.locator('#view-settings').innerText()).toContain('Email confirmed. Thanks.');

  await openAccount(page);
  await signInThroughUi(page, 'gate164@example.com');
  const txt = await page.locator('#view-settings').innerText();
  expect(txt).toContain('Signed in as gate164@example.com');
  expect(await page.locator('#account-unverified-banner').count()).toBe(0);
  expect(txt).toContain('In your account');
  await db.close();
});

test('[165] the app holds resend to one a minute, so a second tap sends nothing', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', ...GATED };
  const captured = captureMail();
  await attachWorkerBridge(page, env, { mailFetch: captured.fn });

  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await openAccount(page);
  await signUpThroughUi(page, 'gate165@example.com');

  const resend = page.locator('#account-resend-btn');
  expect(await resend.isDisabled()).toBe(true);
  const label = await resend.innerText();
  expect(label).toContain('Send it again in');
  // The button cannot be pressed while it counts down, so the address sees one mail, not a stream.
  await resend.click({ force: true }).catch(() => {});
  await page.waitForTimeout(400);
  expect(captured.mails.length).toBe(1);
  await db.close();
});

test('[166] a reused confirmation link says it expired and points at resend or a fresh sign-up', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', ...GATED };
  const captured = captureMail();
  await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'gate166@example.com', password: PASSWORD }, customFetch: captured.fn });
  const token = tokenFromMail(captured.mails[0]);
  await callWorker(env, `/auth/verify/confirm?token=${encodeURIComponent(token)}`);
  const reused = await callWorker(env, `/auth/verify/confirm?token=${encodeURIComponent(token)}`);
  expect(reused.headers.get('location')).toContain('verify_error=expired');

  await attachWorkerBridge(page, env);
  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await page.goto(`${BASE_URL}/index.html?verify_error=expired`, { waitUntil: 'load' });
  await page.waitForTimeout(2200);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(300);
  expect(await page.locator('#view-settings').innerText())
    .toContain('That confirmation link has expired or was already used. Sign in and tap Resend confirmation email, or sign up again to get a fresh link.');
  await db.close();
});

test('[167] an account made before the gate keeps working by default, and is held out when VERIFY_EXISTING_ACCOUNTS is on', async ({ page }, info) => {
  cover(info, ['page:settings:account']);
  const db = await createInMemoryD1();
  const before = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', BREVO_API_KEY: 'test-key' };
  const captured = captureMail();
  const old = await callWorker(before, '/auth/signup', { method: 'POST', body: { email: 'gate167@example.com', password: PASSWORD }, customFetch: captured.fn });
  expect(old.status).toBe(201);

  const held = { ...before, REQUIRE_VERIFIED_EMAIL: '1', VERIFY_EXISTING_ACCOUNTS: '1' };
  await attachWorkerBridge(page, held);
  await boot(page, { seed: { onboardingSeen: true, history: [] } });
  await openAccount(page);
  await signInThroughUi(page, 'gate167@example.com');
  let txt = await page.locator('#view-settings').innerText();
  expect(txt).toContain('Your account is waiting on the confirmation email.');
  expect(txt).not.toContain('Signed in as gate167@example.com');

  // Same account, same password, with the flag back to its default: it signs in as it always did.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const lenient = { ...before, REQUIRE_VERIFIED_EMAIL: '1' };
  await attachWorkerBridge(page, lenient, { clientIp: '203.0.113.21' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2200);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await openAccount(page);
  await signInThroughUi(page, 'gate167@example.com');
  txt = await page.locator('#view-settings').innerText();
  expect(txt).toContain('Signed in as gate167@example.com');
  expect(await page.locator('#account-unverified-banner').count()).toBe(1);
  expect(txt).toContain('Confirm your email so you can get back in if you forget your password.');
  await db.close();
});

test('[168] a week-old unconfirmed account can be registered again, and a confirmed address stays taken', async () => {
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', ...GATED };
  const captured = captureMail();
  const first = await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'gate168@example.com', password: PASSWORD }, customFetch: captured.fn });
  expect(first.status).toBe(202);

  // Inside the week, signing up again only resends (here the per-address minute
  // cooldown holds the mail) and never replaces the pending password: a stranger
  // must not be able to pre-hijack the address with a password only they know.
  const again = await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'gate168@example.com', password: 'attacker-password-168' }, customFetch: captured.fn, ip: '203.0.113.31' });
  expect(again.status).toBe(202);
  expect(captured.mails.length).toBe(1);

  // A week later the pending row is gone and a fresh sign-up starts a new account.
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString();
  await db.prepare('UPDATE users SET created_at = ? WHERE email = ?')
    .bind(eightDaysAgo, 'gate168@example.com').run();
  await db.prepare('UPDATE auth_throttle SET window_start = ?').bind(eightDaysAgo).run();
  const stale = await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'gate168@example.com', password: PASSWORD }, customFetch: captured.fn, ip: '203.0.113.32' });
  expect(stale.status).toBe(202);
  expect(captured.mails.length).toBe(2);

  // Confirming the address makes it permanent: a later sign-up is refused with the plain sentence.
  const token = tokenFromMail(captured.mails[captured.mails.length - 1]);
  await callWorker(env, `/auth/verify/confirm?token=${encodeURIComponent(token)}`);
  // The second attempt's password was never stored on the pending account.
  const attackerLogin = await callWorker(env, '/auth/login', { method: 'POST', body: { email: 'gate168@example.com', password: 'attacker-password-168' }, ip: '203.0.113.34' });
  expect(attackerLogin.status).toBe(401);
  const ownerLogin = await callWorker(env, '/auth/login', { method: 'POST', body: { email: 'gate168@example.com', password: PASSWORD }, ip: '203.0.113.35' });
  expect(ownerLogin.status).toBe(200);

  const taken = await callWorker(env, '/auth/signup', { method: 'POST', body: { email: 'gate168@example.com', password: PASSWORD }, ip: '203.0.113.33' });
  expect(taken.status).toBe(409);
  expect(taken.json.message).toBe('That email already has an account. Sign in instead.');
  await db.close();
});

test('[175] two confirmation requests in a row send one mail, and the answer never changes', async () => {
  const db = await createInMemoryD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', ...GATED };
  const captured = captureMail();
  const email = 'gate175@example.com';
  const signup = await callWorker(env, '/auth/signup', { method: 'POST', body: { email, password: PASSWORD }, customFetch: captured.fn });
  expect(signup.status).toBe(202);
  expect(captured.mails.length).toBe(1);

  // The sign-up mail already used this minute's slot, so resend requests right
  // after it send nothing: the per-address cooldown is shared across endpoints.
  const first = await callWorker(env, '/auth/verify/request', { method: 'POST', body: { email }, customFetch: captured.fn, ip: '203.0.113.41' });
  const second = await callWorker(env, '/auth/verify/request', { method: 'POST', body: { email }, customFetch: captured.fn, ip: '203.0.113.42' });
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect(captured.mails.length).toBe(1);
  // Same sentence, same shape, whether or not a mail went out: no enumeration oracle.
  expect(second.json).toEqual(first.json);

  // An address with no account answers identically and sends nothing.
  const stranger = await callWorker(env, '/auth/verify/request', { method: 'POST', body: { email: 'nobody175@example.com' }, customFetch: captured.fn, ip: '203.0.113.43' });
  expect(stranger.status).toBe(200);
  expect(stranger.json).toEqual(first.json);
  expect(captured.mails.length).toBe(1);
  await db.close();
});
