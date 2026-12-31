// Checklist items 191-194: the three bugs he found on 1.15.8 while training.
// 187 notification icon: the app tells the shell its chosen icon at launch, not only on a tap.
// 188 live activity elapsed: the rest payload anchors elapsed to the workout, not the rest.
// 189 replacing an exercise: tapping the Primary row must actually switch the slot.
// 190 a tap that changes nothing must not read as a swap.
import { test, expect } from '@playwright/test';
import { boot, tab } from './helpers/atlas.js';

async function bridge(page) {
  await page.addInitScript(() => {
    window.__iconPosts = [];
    window.__restPosts = [];
    const mk = (n) => ({
      postMessage: (m) => {
        if (n === 'atlasIcon') window.__iconPosts.push(m);
        if (n === 'atlasRest') window.__restPosts.push(m);
      },
    });
    const names = ['atlasIcon', 'atlasRest', 'atlasCardio', 'atlasHaptic', 'atlasWidget', 'atlasCoach', 'atlasNotify'];
    const h = {};
    names.forEach((n) => { h[n] = mk(n); });
    window.webkit = { messageHandlers: new Proxy(h, { get: (t, k) => (k in t ? t[k] : mk(String(k))) }) };
  });
}

test('[191] the app tells the shell the chosen icon at launch, and again when it comes back to the foreground', async ({ page }, info) => {
  await bridge(page);
  await boot(page, { seed: { onboardingSeen: true, appIcon: 'AtlasTitanium' } });
  const atBoot = await page.evaluate(() => window.__iconPosts.slice());
  expect(atBoot.length).toBeGreaterThan(0);
  expect(atBoot[atBoot.length - 1].icon).toBe('AtlasTitanium');

  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(250);
  const after = await page.evaluate(() => window.__iconPosts.length);
  expect(after).toBeGreaterThan(atBoot.length);
});

test('[192] the rest timer the lock screen is fed counts the workout, not the rest', async ({ page }, info) => {
  await bridge(page);
  const startedAt = Date.now() - 645000;
  await page.addInitScript((ms) => {
    try {
      const raw = JSON.parse(localStorage.getItem('ppl_ab_recomp_state_v8') || '{}');
      raw.sessionStartedAt = ms;
      localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify(raw));
    } catch (e) {}
  }, startedAt);
  await boot(page, { seed: { onboardingSeen: true, sessionStartedAt: startedAt, sessionPausedMs: 0, sessionPausedAt: null } });
  await page.evaluate(() => { const el = document.querySelector('[data-action="toggle-set"]'); if (el) el.click(); });
  await page.waitForTimeout(900);
  const post = await page.evaluate(() => (window.__restPosts || []).filter((p) => p && p.action === 'start').pop());
  expect(post).toBeTruthy();
  // the rest's own start is still carried, and it is the rest's length before the end
  const restLen = (post.endsAt - post.startedAt) / 1000;
  expect(restLen).toBeGreaterThan(30);
  // and the workout's start is carried for the elapsed clock
  expect(typeof post.workoutStartedAt).toBe('number');
  const elapsedFromWorkout = (Date.now() - post.workoutStartedAt) / 1000;
  expect(elapsedFromWorkout).toBeGreaterThan(600);
  expect(elapsedFromWorkout).toBeLessThan(720);
});

test('[193] tapping the Primary row switches the slot even when the equipment setting points at an alternate', async ({ page }, info) => {
  await bridge(page);
  await boot(page, { seed: { onboardingSeen: true, profile: { equipPref: 'free' } } });
  const before = await page.evaluate(() => {
    const c = document.querySelector('.exercise-card[data-slot-id="3"]');
    return c ? c.innerText.replace(/\s+/g, ' ') : '';
  });
  await page.evaluate(() => { const el = document.querySelector('[data-action="open-swap"][data-slot="3"]'); if (el) el.click(); });
  await page.waitForTimeout(600);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-action="select-variant"]')].map((r) => ({
    vkey: r.getAttribute('data-vkey'),
    sel: r.getAttribute('aria-pressed') === 'true',
    name: r.innerText.replace(/\s+/g, ' '),
  })));
  const primary = rows.find((r) => r.vkey === 'standard');
  expect(primary).toBeTruthy();
  // precondition: the equipment setting, not the user, chose something other than the primary
  expect(primary.sel).toBe(false);
  await page.evaluate(() => { const el = document.querySelector('[data-action="select-variant"][data-vkey="standard"]'); if (el) el.click(); });
  await page.waitForTimeout(900);
  const after = await page.evaluate(() => {
    const c = document.querySelector('.exercise-card[data-slot-id="3"]');
    const st = JSON.parse(localStorage.getItem('ppl_ab_recomp_state_v8') || '{}');
    return { card: c ? c.innerText.replace(/\s+/g, ' ') : '', modes: st.slotModes || {}, toast: (document.getElementById('island-toast-text') || {}).textContent || '' };
  });
  const primaryName = (primary.name.match(/(Machine|Cable|Barbell|Dumbbells|Bodyweight) [^ ]+.*/) || [null])[0];
  expect(after.modes.pushA_3).toBe('standard');
  expect(after.card).not.toBe(before);
  expect(after.toast).toContain('→');
  expect(after.toast.split('→')[1].trim().length).toBeGreaterThan(2);
});

test('[194] tapping the row that is already active does not report a swap', async ({ page }, info) => {
  await bridge(page);
  await boot(page, { seed: { onboardingSeen: true, profile: { equipPref: 'free' }, slotModes: { pushA_3: 'standard' } } });
  await page.evaluate(() => { const el = document.querySelector('[data-action="open-swap"][data-slot="3"]'); if (el) el.click(); });
  await page.waitForTimeout(600);
  const sel = await page.evaluate(() => {
    const r = [...document.querySelectorAll('[data-action="select-variant"]')].find((x) => x.getAttribute('aria-pressed') === 'true');
    return r ? r.getAttribute('data-vkey') : null;
  });
  expect(sel).toBe('standard');
  await page.evaluate(() => { const el = document.querySelector('[data-action="select-variant"][data-vkey="standard"]'); if (el) el.click(); });
  await page.waitForTimeout(700);
  const toast = await page.evaluate(() => ({
    text: (document.getElementById('island-toast-text') || {}).textContent || '',
    visible: !!document.getElementById('island-toast') && document.getElementById('island-toast').classList.contains('is-visible'),
  }));
  // no arrow claim: either nothing is shown, or it says the slot is already there
  expect(toast.text).not.toContain('→');
});
