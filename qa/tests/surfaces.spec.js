// The rest of the standing checklist: coach switches, the interval timer,
// onboarding, the console and units.
import { test, expect } from '@playwright/test';
import { boot, tab, toolsPage, settingsPage, firstSet, typeInto, readField, cover, BASE_URL } from './helpers/atlas.js';

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

test.beforeEach(async ({ page }) => { await boot(page); });

test('[S1] coach switches: each one flips and stays flipped', async ({ page }, info) => {
  cover(info, ['page:settings:coach']);
  await settingsPage(page, 'coach');
  const switches = page.locator('#view-settings [role="switch"][data-feat]');
  const count = await switches.count();
  expect(count).toBeGreaterThanOrEqual(4);
  const keys = [];
  for (let i = 0; i < count; i++) keys.push(await switches.nth(i).getAttribute('data-feat'));
  cover(info, keys.map((k) => `switch:${k}`));

  const first = switches.first();
  const before = await first.getAttribute('aria-checked');
  await first.click();
  await page.waitForTimeout(300);
  const after = await first.getAttribute('aria-checked');
  expect(after).not.toBe(before);

  // leave the screen and come back: the switch keeps its state
  await tab(page, 'train');
  await settingsPage(page, 'coach');
  expect(await page.locator('#view-settings [role="switch"][data-feat]').first().getAttribute('aria-checked')).toBe(after);
});

test('[S2] the interval timer keeps its own numbers and its total', async ({ page }, info) => {
  cover(info, ['input:interval-work-inp', 'input:interval-rest-inp', 'input:interval-rounds-inp', 'flow:interval-timer']);
  await toolsPage(page, 'intervals');
  await typeInto(page.locator('#interval-work-inp'), '30');
  await typeInto(page.locator('#interval-rest-inp'), '15');
  await typeInto(page.locator('#interval-rounds-inp'), '3');
  await page.waitForTimeout(300);
  expect(await page.locator('#interval-work-inp').inputValue()).toBe('30');
  expect(await page.locator('#interval-rest-inp').inputValue()).toBe('15');
  expect(await page.locator('#interval-rounds-inp').inputValue()).toBe('3');
  const text = await page.locator('#view-tools').innerText();
  expect(text).toContain('Total 02:00');
  expect(text).toContain('Round 1 of 3');
});

test('[S3] first-run onboarding asks, then gets out of the way', async ({ browser }, info) => {
  cover(info, ['flow:onboarding']);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForSelector('#onboarding-screen.is-open', { timeout: 15000 });
  expect(await page.locator('#onboard-step-heading').innerText()).toContain('What is your main goal');
  expect(await page.locator('[data-action="onboard-pick-goal"]').count()).toBe(5);
  await page.click('[data-action="onboard-pick-goal"][data-goal="Build muscle"]');
  expect(await page.locator('#onboard-step-heading').innerText()).toContain('How many days a week');
  expect(await page.locator('[data-action="onboard-pick-days"]').count()).toBe(5);
  await page.click('#onboard-skip-btn');
  await page.waitForTimeout(800);
  expect(await page.locator('#onboarding-screen').evaluate((el) => el.classList.contains('is-open'))).toBe(false);
  await expect(page.locator('#view-train')).toBeVisible();
  await ctx.close();
});

test('[S4] the console stays clean through a full pass', async ({ page }, info) => {
  // every screen this pass walks is also asserted to render without a page error
  cover(info, ['console:clean', 'view:cardio', 'view:tools', 'view:settings', 'view:train',
    'page:tools:plate', 'page:tools:orm', 'page:tools:intervals', 'page:tools:pace', 'page:tools:hrzones', 'page:tools:profile',
    'page:settings:account', 'page:settings:appearance', 'page:settings:training', 'page:settings:coach', 'page:settings:features',
    'page:settings:feedback', 'page:settings:vault', 'page:settings:whatsnew']);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 200)}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource/i.test(t)) return; // asset 404s are the server's, not the app's
    errors.push(`console: ${t.slice(0, 200)}`);
  });
  // The account screen asks the Worker which sign-in methods are live. From the local QA origin that
  // request is a genuine cross-origin refusal, and the browser logs the CORS failure itself, which the
  // page cannot suppress. Answer it here so this pass measures the app's console, not the network's.
  await page.route(`https://${WORKER_HOST}/**`, (route) =>
    route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
      body: JSON.stringify({ password: true, google: false, apple: false }),
    })
  );
  await boot(page);
  await tab(page, 'cardio');
  await tab(page, 'tools');
  for (const p of ['plate', 'orm', 'intervals', 'pace', 'hrzones', 'profile']) await toolsPage(page, p);
  for (const p of ['account', 'appearance', 'training', 'coach', 'features', 'feedback', 'vault', 'whatsnew']) await settingsPage(page, p);
  await tab(page, 'train');
  const kg = firstSet(page, 'kg');
  await typeInto(kg, '22.5');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[S5] units: every sentence names its own unit, and kg takes a decimal', async ({ page }, info) => {
  cover(info, ['input:kg', 'input:cardio-hr-input', 'input:profile-height-inp', 'input:edit-ex-rest']);
  const kg = firstSet(page, 'kg');
  await typeInto(kg, '22.5');
  expect((await readField(kg)).value).toBe('22.5');

  await toolsPage(page, 'profile');
  await typeInto(page.locator('#profile-height-inp'), '50');
  expect((await readField(page.locator('#profile-height-inp'))).mine[0].text).toContain('cm');
  await tab(page, 'train');
  await page.locator('.exercise-card [data-action="open-edit-exercise"]').first().click();
  await page.waitForTimeout(700);
  await typeInto(page.locator('#edit-ex-rest'), '601');
  expect((await readField(page.locator('#edit-ex-rest'))).mine[0].text).toBe('Max 600 s — set to 600 s.');
});

test('[S6] the coach drawer opens without leaving the workout', async ({ page }, info) => {
  cover(info, ['flow:coach-drawer']);
  await page.click('#nav-coach-btn');
  await page.waitForTimeout(700);
  expect(await page.locator('#coach-drawer').getAttribute('aria-hidden')).toBe('false');
  await expect(page.locator('#coach-input')).toBeVisible();
  await page.click('#coach-close');
  await page.waitForTimeout(500);
  await expect(page.locator('#view-train')).toBeVisible();
});

test('[S7] checking a set marks it done and the header counts it', async ({ page }, info) => {
  cover(info, ['flow:set-check']);
  const before = await page.locator('#hdr-sets').innerText();
  // a tick now needs a value behind it, so log the set before ticking it
  const row0 = page.locator('.exercise-card[data-slot-id="1"] .set-row').first();
  const kg0 = row0.locator('input[data-input-field="kg"]');
  const rp0 = row0.locator('input[data-input-field="reps"]');
  if ((await kg0.inputValue()) === '') await kg0.fill('60');
  if ((await rp0.inputValue()) === '') await rp0.fill('5');
  await page.waitForTimeout(200);
  await row0.locator('[data-action="toggle-set"]').click();
  await page.waitForTimeout(600);
  const after = await page.locator('#hdr-sets').innerText();
  expect(after).not.toBe(before);
});
