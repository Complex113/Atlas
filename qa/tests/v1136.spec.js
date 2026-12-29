// 1.13.6 checks — the warm-up card answers a tap anywhere in its header:
// [170] The whole header row is the control, it announces its state, and the chevron is only the cue.

import { test, expect } from '@playwright/test';
import { boot } from './helpers/atlas.js';

// Which Worker the suite talks to: the live api by default, or a preview Worker for a gate-on run.
const WORKER_HOST = process.env.ATLAS_WORKER_HOST || 'api.atlasco.workers.dev';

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

test('[170] a tap anywhere in the warm-up header opens and closes the card', async ({ page }) => {
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

  await boot(page, { seed: { onboardingSeen: true, history: historySeed(20, 20), activeCycle: 'upperLower' } });
  await page.waitForTimeout(500);

  // The session timer hero above the day can leave the warm-up card under the fixed bottom nav on
  // first load at 390x844. Scroll it into view first, as a person would before tapping, and take the
  // points from where it actually sits; the assertions are unchanged.
  const headerPoints = async () => {
    await page.locator('.warmup-box-head').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(250);
    return page.evaluate(() => {
      const h = document.querySelector('.warmup-box-head').getBoundingClientRect();
      const t = document.querySelector('.warmup-box-toggle').getBoundingClientRect();
      return {
        left: { x: Math.round(h.x + 46), y: Math.round(h.y + h.height / 2) },
        chevron: { x: Math.round(t.x + t.width / 2), y: Math.round(t.y + t.height / 2) },
      };
    });
  };
  let pts;

  const geom = await page.evaluate(() => {
    const head = document.querySelector('.warmup-box-head');
    const h = head.getBoundingClientRect();
    const t = document.querySelector('.warmup-box-toggle').getBoundingClientRect();
    return {
      tag: head.tagName,
      label: head.getAttribute('aria-label'),
      expanded: head.getAttribute('aria-expanded'),
      height: Math.round(h.height),
      // a point in the header, well left of the chevron pill
      left: { x: Math.round(h.x + 46), y: Math.round(h.y + h.height / 2) },
      chevron: { x: Math.round(t.x + t.width / 2), y: Math.round(t.y + t.height / 2) },
      nested: document.querySelectorAll('.warmup-box-head button').length,
      toggles: document.querySelectorAll('[data-action="toggle-warmup-box"]').length,
      body: Math.round(document.querySelector('.warmup-box-body').getBoundingClientRect().height),
    };
  });

  // The header itself is the control: one toggle in the card, nothing nested inside it, and the
  // chevron is only the cue on the right.
  expect(geom.tag).toBe('BUTTON');
  expect(geom.toggles).toBe(1);
  expect(geom.nested).toBe(0);
  expect(geom.height).toBeGreaterThanOrEqual(44);
  expect(geom.label).toBe('Minimise the warm-up checklist');
  expect(geom.expanded).toBe('true');
  expect(geom.body).toBeGreaterThan(40);

  const state = () => page.evaluate(() => ({
    body: Math.round(document.querySelector('.warmup-box-body').getBoundingClientRect().height),
    expanded: document.querySelector('.warmup-box-head').getAttribute('aria-expanded'),
    label: document.querySelector('.warmup-box-head').getAttribute('aria-label'),
  }));

  // A tap in the header away from the chevron closes it.
  pts = await headerPoints();
  await page.mouse.click(pts.left.x, pts.left.y);
  await page.waitForTimeout(700);
  let s = await state();
  expect(s.body).toBe(0);
  expect(s.expanded).toBe('false');
  expect(s.label).toBe('Show the warm-up checklist');

  // The same tap opens it again.
  pts = await headerPoints();
  await page.mouse.click(pts.left.x, pts.left.y);
  await page.waitForTimeout(700);
  s = await state();
  expect(s.body).toBeGreaterThan(40);
  expect(s.expanded).toBe('true');

  // The chevron keeps working as the cue on the right.
  pts = await headerPoints();
  await page.mouse.click(pts.chevron.x, pts.chevron.y);
  await page.waitForTimeout(700);
  expect((await state()).body).toBe(0);
  pts = await headerPoints();
  await page.mouse.click(pts.chevron.x, pts.chevron.y);
  await page.waitForTimeout(700);
  expect((await state()).body).toBeGreaterThan(40);

  // Tapping a checklist line still ticks it and must not close the card.
  await page.locator('.warmup-step').first().click();
  await page.waitForTimeout(400);
  expect((await state()).body).toBeGreaterThan(40);
  expect(await page.locator('.warmup-step.is-done').count()).toBe(1);

  expect(consoleErrors).toEqual([]);
});

test('[171] a question typed while Atlas is answering is kept and sent next', async ({ page }) => {
  const ENDPOINT = `https://${WORKER_HOST}/`;
  const sent = [];
  await page.route(ENDPOINT, async (route) => {
    let message = '';
    try { message = (JSON.parse(route.request().postData() || '{}') || {}).message || ''; } catch (e) {}
    sent.push(message);
    await new Promise((r) => setTimeout(r, 1200));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'answer to ' + message }) });
  });

  await boot(page, { seed: { onboardingSeen: true, history: historySeed(20, 20), activeCycle: 'upperLower' } });
  await page.waitForTimeout(400);
  await page.click('[data-action="coach-open"]');
  await page.waitForTimeout(400);

  await page.fill('#coach-input', 'first question');
  await page.click('#coach-send');
  await page.waitForTimeout(250);
  // typed and sent while the first answer is still on its way
  // Send stays live while the answer streams: the message is queued rather than refused.
  expect(await page.locator('#coach-send').isDisabled()).toBe(false);
  await page.fill('#coach-input', 'What is in my warm-up today?');
  await page.click('#coach-send');
  await page.waitForTimeout(200);
  // the box empties straight away, so the question does not look swallowed
  expect(await page.inputValue('#coach-input')).toBe('');

  await page.waitForTimeout(3600);
  expect(sent).toEqual(['first question', 'What is in my warm-up today?']);
  const thread = await page.evaluate(() => document.getElementById('coach-messages').innerText.replace(/\s+/g, ' '));
  expect(thread).toContain('first question');
  expect(thread).toContain('What is in my warm-up today?');
  expect(thread).toContain('answer to What is in my warm-up today?');
});

test('[172] Reset clears the card on screen, not only the stored checks', async ({ page }) => {
  await boot(page, { seed: { onboardingSeen: true, history: historySeed(20, 20), activeCycle: 'upperLower' } });
  await page.waitForTimeout(500);

  const read = () => page.evaluate(() => ({
    count: document.querySelector('.warmup-box-count').textContent.trim(),
    done: document.querySelectorAll('.warmup-step.is-done').length,
    stored: Object.keys(JSON.parse(localStorage.getItem('ppl_ab_recomp_state_v8') || '{}').warmupChecks || {}).length,
    complete: document.getElementById('warmup-box').classList.contains('is-complete'),
  }));

  await page.locator('.warmup-step').first().click();
  await page.waitForTimeout(300);
  const ticked = await read();
  expect(ticked.count).toBe('1/4');
  expect(ticked.done).toBe(1);
  expect(ticked.stored).toBe(1);

  await page.click('[data-action="reset-warmup"]');
  await page.waitForTimeout(300);
  const afterReset = await read();
  // The card repaints immediately: no reload, no stale count, no stale tick.
  expect(afterReset.count).toBe('0/4');
  expect(afterReset.done).toBe(0);
  expect(afterReset.stored).toBe(0);
  expect(afterReset.complete).toBe(false);

  // And it is still 0/4 two seconds later, so nothing re-painted the old count back.
  await page.waitForTimeout(2000);
  expect((await read()).count).toBe('0/4');
});

test('[173] the coach is given the card rest for every slot, and told not to invent a standard one', async ({ page }) => {
  const ENDPOINT = `https://${WORKER_HOST}/`;
  let snapshot = '';
  await page.route(ENDPOINT, async (route) => {
    try { snapshot = (JSON.parse(route.request().postData() || '{}') || {}).snapshot || ''; } catch (e) {}
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'ok' }) });
  });

  await boot(page, { seed: { onboardingSeen: true, history: [], activeCycle: 'upperLower', activeWorkoutId: 'upperB', nextWorkoutId: 'upperB' } });
  await page.waitForTimeout(400);
  await page.click('[data-action="coach-open"]');
  await page.waitForTimeout(400);
  await page.fill('#coach-input', 'How much rest for Incline Dumbbell Press?');
  await page.click('#coach-send');
  await page.waitForTimeout(1200);

  expect(snapshot).toContain('Numbers rule');
  // Every slot line carries its own sets, reps and rest, read from the same data the card renders.
  const slotLine = snapshot.split('\n').find((l) => /Incline Dumbbell Press/.test(l) && /sets x/.test(l)) || '';
  expect(slotLine).toMatch(/4 sets x 8.10 reps/);
  expect(slotLine).toMatch(/rest 120s/);
  // And the next session preview carries rest too, for a lift that is not on today's card.
  expect(snapshot).toMatch(/Next session[\s\S]{0,400}rest \d+s/);
  // Every day of the programme is listed with its own figures, so a lift on another day can be
  // answered with that day's number instead of "not in your programme".
  const progLine = snapshot.split('\n').find((l) => /Programme lifts by day/.test(l)) || '';
  expect(progLine).toContain('Upper B');
  expect(progLine).toMatch(/Incline Dumbbell Press[^|]{0,60}rest 120s/);
});

test('[174] each 429 the Worker can return gets its own sentence, and a daily cap does not retry', async ({ page }) => {
  const ENDPOINT = `https://${WORKER_HOST}/`;
  let mode = 'quota';
  let hits = 0;
  await page.route(ENDPOINT, async (route) => {
    hits++;
    const bodies = {
      quota: { error: 'quota_exceeded' },
      daily: { error: 'daily_cap', scope: 'chat' },
      rate: { error: 'rate_limited' },
    };
    await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify(bodies[mode]) });
  });

  await boot(page, { seed: { onboardingSeen: true, history: [], activeCycle: 'upperLower' } });
  await page.waitForTimeout(400);
  await page.click('[data-action="coach-open"]');
  await page.waitForTimeout(400);

  const ask = async (m, waitMs) => {
    mode = m;
    hits = 0;
    await page.fill('#coach-input', 'question ' + m);
    await page.click('#coach-send');
    await page.waitForTimeout(waitMs);
    const text = await page.evaluate(() => document.getElementById('coach-messages').innerText.replace(/\s+/g, ' '));
    return { tail: text.split('question ' + m).pop().trim(), hits };
  };

  const quota = await ask('quota', 8000);
  expect(quota.tail).toContain('Atlas is taking a lot of questions at once');
  // the provider quota is retried, so more than one request goes out
  expect(quota.hits).toBeGreaterThan(1);

  const daily = await ask('daily', 3000);
  expect(daily.tail).toContain("That is all of today's coach questions");
  // a daily cap clears tomorrow, so it is not retried
  expect(daily.hits).toBe(1);

  const rate = await ask('rate', 8000);
  expect(rate.tail).toContain('Atlas is taking a lot of questions at once');
});
