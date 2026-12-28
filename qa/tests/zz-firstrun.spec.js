import { test, expect } from '@playwright/test';
import { BASE_URL } from './helpers/atlas.js';

const SHOTS = '/downloads/atlas133';

test('F first open: splash to onboarding with no home flash', async ({ page }) => {
  const flashLog = [];
  await page.addInitScript(() => {
    window.__flashWatch = [];
    const t0 = performance.now();
    const tick = () => {
      const shell = document.getElementById('app-shell');
      const onb = document.getElementById('onboarding-screen');
      const splash = document.getElementById('welcome-splash');
      if (shell && onb) {
        const shellVisible = getComputedStyle(shell).visibility !== 'hidden' && getComputedStyle(shell).opacity !== '0';
        const onbOpen = onb.classList.contains('is-open');
        const splashUp = !!(splash && splash.isConnected && getComputedStyle(splash).visibility !== 'hidden' && getComputedStyle(splash).opacity !== '0');
        window.__flashWatch.push({ t: Math.round(performance.now() - t0), shellVisible, onbOpen, splashUp });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  let i = 0;
  const shot = async () => { await page.screenshot({ path: `${SHOTS}/a-${String(i++).padStart(2, '0')}.png` }); };
  const t0 = Date.now();
  while (Date.now() - t0 < 5200) await shot();

  const watch = await page.evaluate(() => window.__flashWatch || []);
  const violations = watch.filter((w) => w.shellVisible && !w.onbOpen);
  console.log(`FLASH frames=${watch.length} shellVisibleWithoutOnboarding=${violations.length} firstViolation=${violations.length ? violations[0].t : 'none'}`);
  const onbAt = watch.find((w) => w.onbOpen);
  console.log(`ONBOARDING openedAt=${onbAt ? onbAt.t : 'never'}ms splashStillUpAtOpen=${onbAt ? onbAt.splashUp : 'n/a'}`);
  expect(violations.length).toBe(0);
  expect(onbAt ? true : false).toBe(true);
});

test('F walk to the account step, then sign-up page, then home', async ({ page }) => {
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(3200);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  let i = 0;
  const shot = async (tag) => { await page.screenshot({ path: `${SHOTS}/b-${tag}-${String(i++).padStart(2, '0')}.png` }); };

  await shot('onboarding');
  await page.click('[data-action="onboard-pick-goal"][data-goal="Build muscle"]');
  await page.waitForTimeout(400);
  await page.click('[data-action="onboard-pick-days"][data-days="4"]');
  await page.waitForTimeout(400);
  await page.click('[data-action="onboard-pick-exp"][data-exp="months"]');
  await page.waitForTimeout(400);
  await page.click('[data-action="onboard-pick-equip"][data-equip="both"]');
  await page.waitForTimeout(400);
  await shot('ready');

  await page.click('#onboard-start-btn');
  const t0 = Date.now();
  while (Date.now() - t0 < 900) await shot('accountstep');
  const stepText = await page.locator('#onboarding-screen').innerText();
  expect(stepText).toContain('Keep your training safe');
  expect(await page.locator('#onboard-account-skip-btn').count()).toBe(1);

  await page.click('#onboard-account-create-btn');
  const t1 = Date.now();
  while (Date.now() - t1 < 1100) await shot('signup');
  const accText = await page.locator('#view-settings').innerText();
  console.log('SIGNUP PAGE hasSkip=' + (await page.locator('#account-skip-onboarding-btn').count()) + ' hasEmail=' + (await page.locator('#account-signup-email').count()));
  expect(await page.locator('#account-skip-onboarding-btn').count()).toBe(1);

  await page.click('#account-skip-onboarding-btn');
  const t2 = Date.now();
  while (Date.now() - t2 < 900) await shot('home');
  const homeText = await page.locator('#view-train').innerText();
  console.log('HOME after skip hasTrain=' + (homeText.length > 20) + ' activeNav=' + await page.evaluate(() => [...document.querySelectorAll('#bottom-bar .nav-tab-btn.is-active')].map((b) => b.getAttribute('data-tab')).join(',')));
  expect(homeText.length).toBeGreaterThan(20);
});
