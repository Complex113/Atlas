// 1.11.6 checks:
// [113] Entire WHATS_NEW version history contains zero occurrences of "shift", opening with the active app-version.
// [114] Deterministic app-written Atlas note makes zero /note network calls, renders exact human sentences with plural agreement across 1 of 4 (0 days), 2 of 4 (3 days), 1 of 5 (2 days), goal met (4 of 4), above-goal (5 of 4), and fires on every finished session through 5 consecutive finishes.
// [115] Coach chat Worker guards: multi-part question coverage re-ask, off-topic form-paragraph re-ask, and zero-history progress actionable baseline re-ask.
// [116] Exercise card top hierarchy, compact visual pills (26px/28px) with >= 44x44 hit targets, single-line chip rows, and unclipped "1022.5×12" Prev column at 390, 375, and 320px.

import { test, expect } from '@playwright/test';
import {
  BASE_URL, APP_STATE_KEY, boot, reloadAndClearSplash, settingsPage, typeInto, cover,
} from './helpers/atlas.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let _workerModPromise = null;
function loadWorkerModule() {
  if (!_workerModPromise) {
    const srcUrl = new URL('../../worker/worker.js', import.meta.url);
    const tmpMjs = path.join(os.tmpdir(), `atlas_worker_1116_${process.pid}.mjs`);
    fs.copyFileSync(srcUrl, tmpMjs);
    _workerModPromise = import(pathToFileURL(tmpMjs).href);
  }
  return _workerModPromise;
}

test('[113] entire WHATS_NEW version history contains zero shift wording and opens with the active app version', async ({ page }, info) => {
  await boot(page);
  cover(info, ['page:settings:whatsnew']);
  await settingsPage(page, 'whatsnew');
  await page.waitForTimeout(250);

  const report = await page.evaluate(() => {
    const entries = [...document.querySelectorAll('.whats-new-entry')];
    const hits = [];
    for (const el of entries) {
      const ver = el.getAttribute('data-version');
      const txt = el.innerText || '';
      if (/shift/i.test(txt)) hits.push({ ver, txt });
    }
    return {
      count: entries.length,
      appVer: document.querySelector('meta[name="app-version"]')?.getAttribute('content') || null,
      firstVer: entries[0] ? entries[0].getAttribute('data-version') : null,
      has1116: Boolean(document.querySelector('.whats-new-entry[data-version="1.11.6"]')),
      v1103: (document.querySelector('.whats-new-entry[data-version="1.10.3"]')?.innerText || ''),
      v147: (document.querySelector('.whats-new-entry[data-version="1.4.7"]')?.innerText || ''),
      hits,
    };
  });

  expect(report.firstVer).toBe(report.appVer);
  expect(report.has1116).toBe(true);
  expect(report.count).toBeGreaterThanOrEqual(63);
  expect(report.hits).toEqual([]);
  expect(report.v1103).toContain('The edit sheet no longer moves when a message appears.');
  expect(report.v147).toContain('Switching tracks mid-session no longer shows zero sets.');
});

test('[114] Atlas note is written deterministically by the app across all weekly schedule states and updates through 5 consecutive finishes with zero /note calls', async ({ browser }, info) => {
  cover(info, ['view:train']);

  // Helper to log 1 set and finish the open session
  const finishOneSession = async (pg) => {
    const row = pg.locator('#exercise-deck .set-row').first();
    await typeInto(row.locator('input[data-input-field="kg"]'), '60');
    await typeInto(row.locator('input[data-input-field="reps"]'), '8');
    await row.locator('.check-btn').click();
    await pg.waitForTimeout(100);
    await pg.click('#finish-session-btn');
    await pg.waitForTimeout(150);
    const confirmBtn = pg.locator('[data-action="confirm-finish-session"], #confirm-finish-btn').first();
    if (await confirmBtn.count()) {
      await confirmBtn.click();
      await pg.waitForTimeout(260);
    }
  };

  // Scenario A: Sunday (0 days remaining), 1 of 4 logged -> goal impossible, 0 days left
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    if (page.clock && typeof page.clock.setFixedTime === 'function') {
      await page.clock.setFixedTime(new Date('2026-12-27T18:00:00')); // Sunday -> 0 days remaining
    }
    const noteCalls = [];
    await page.route('**/*', async (route) => {
      const req = route.request();
      if (req.method() === 'POST' && (req.postData() || '').includes('"action":"note"')) {
        noteCalls.push(req.url());
      }
      await route.continue();
    });
    await boot(page, { seed: { onboardingSeen: true, weeklyGoal: 4 } });
    await finishOneSession(page);
    const txt = await page.locator('#coach-note-slot').innerText();
    expect(noteCalls).toEqual([]);
    expect(txt).toContain('You closed the week at 1 of 4 planned sessions with 0 days left.');
    expect(txt).toContain('Leave this week where it stands and pick up your next queued workout on Monday.');
    expect(txt).not.toMatch(/\bmissed\b|!|true|false|undefined|null/i);
    await ctx.close();
  }

  // Scenario B: Friday (2 days remaining), weeklyGoal 5 -> 1 of 5 impossible (caps at 2 sessions)
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    if (page.clock && typeof page.clock.setFixedTime === 'function') {
      await page.clock.setFixedTime(new Date('2026-12-25T15:00:00')); // Friday -> 2 days remaining
    }
    await boot(page, { seed: { onboardingSeen: true, weeklyGoal: 5 } });
    await finishOneSession(page);
    const txt = await page.locator('#coach-note-slot').innerText();
    expect(txt).toContain('You have logged 1 of 5 planned sessions with 2 days left this week.');
    expect(txt).toContain('Fit up to 2 steady sessions across the remaining 2 days without doubling up.');
    expect(txt).not.toMatch(/\bmissed\b/i);
    await ctx.close();
  }

  // Scenario C: Thursday (3 days remaining), weeklyGoal 4 -> run 5 consecutive finishes (1..5 of 4), verifying 2 of 4 (3 days), 4 of 4 (goal met), and 5 against 4 (above goal) without stopping at 3 finishes!
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    if (page.clock && typeof page.clock.setFixedTime === 'function') {
      await page.clock.setFixedTime(new Date('2026-12-24T15:00:00')); // Thursday -> 3 days remaining
    }
    const noteCalls = [];
    await page.route('**/*', async (route) => {
      const req = route.request();
      if (req.method() === 'POST' && (req.postData() || '').includes('"action":"note"')) {
        noteCalls.push(req.url());
      }
      await route.continue();
    });
    await boot(page, { seed: { onboardingSeen: true, weeklyGoal: 4 } });

    // Finish 1 -> 1 of 4 with 3 days left
    await finishOneSession(page);
    // Close cycle-complete modal if ever opened
    expect(await page.locator('#coach-note-slot').innerText()).toContain('You are at 1 of 4 planned sessions with 3 days left this week.');

    // Finish 2 -> 2 of 4 with 3 days left
    await finishOneSession(page);
    const txt2 = await page.locator('#coach-note-slot').innerText();
    expect(txt2).toContain('You are at 2 of 4 planned sessions with 3 days left this week.');
    expect(txt2).toContain('Space your remaining 2 sessions across the next 3 days with recovery between them.');

    // Finish 3 -> 3 of 4 with 3 days left (singular "final 1 session")
    await finishOneSession(page);
    const txt3 = await page.locator('#coach-note-slot').innerText();
    expect(txt3).toContain('You are at 3 of 4 planned sessions with 3 days left this week.');
    expect(txt3).toContain('Place your final 1 session on whichever of the next 3 days gives you the best recovery.');

    // Finish 4 -> 4 of 4 goal met (must NOT stop after 3 finishes!)
    await finishOneSession(page);
    const txt4 = await page.locator('#coach-note-slot').innerText();
    expect(txt4).toContain('You have completed 4 of 4 planned sessions for this week.');
    expect(txt4).toContain('Recover across the 3 days left this week so your next cycle starts fresh.');

    // Finish 5 -> 5 sessions against 4-session target (above goal)
    await finishOneSession(page);
    const txt5 = await page.locator('#coach-note-slot').innerText();
    expect(txt5).toContain('You have logged 5 sessions against your 4-session target this week (1 extra session).');
    expect(noteCalls).toEqual([]);
    await ctx.close();
  }
});

test('[115] Coach chat Worker guards re-ask once on skipped multi-part half, unsolicited form paragraph, and bare no-history progress answer', async () => {
  const { default: workerModule, analyzeCoachQuestion, evaluateCoachReplyGuard } = await loadWorkerModule();
  const origin = 'https://ppl-recomp.pages.dev';
  const zeroHistSnapshot = [
    'Goal: Build muscle',
    'Programme: PPL (6 workouts, 4 sessions/week)',
    'SLOT 1 | Barbell Back Squat [Barbell] | Quads | 4 x 6-8 | 1-2 RIR | rest 150s',
    '  today: S1 blank; S2 blank; S3 blank; S4 blank',
    '  last session: no history yet',
    '  trend: no history yet',
    'Recent sessions: none logged yet',
  ].join('\n');

  // Unit check on pure guard analyzers
  const qMulti = 'How is my squat progressing and what should I eat after training?';
  const aMulti = analyzeCoachQuestion(qMulti, zeroHistSnapshot);
  expect(aMulti.isMultiPart).toBe(true);
  expect(aMulti.asksForm).toBe(false);
  expect(evaluateCoachReplyGuard(qMulti, zeroHistSnapshot, 'Your Barbell Back Squat has no prior sessions yet, so log your 4 sets of 6 to 8 at 1 to 2 RIR today to set your baseline.').needsRetry).toBe(true);
  expect(evaluateCoachReplyGuard('What load did I lift last time on bench?', zeroHistSnapshot, 'Retract and hold your scapulae on the bench, tuck 45 to 60 degrees with your elbows, and avoid bouncing off the chest.').reason).toBe('off_topic_form');
  expect(evaluateCoachReplyGuard('How is my Barbell Back Squat progressing?', zeroHistSnapshot, 'There is no history yet on Barbell Back Squat.').reason).toBe('bare_no_history');

  // Full Worker fetch() integration test with mocked upstream Gemini fetch
  const origFetch = globalThis.fetch;
  try {
    let upstreamCalls = 0;
    const drafts = [
      // Draft 1 drops nutrition half of multi-part question -> must trigger 1 automatic re-ask
      'You have no prior Barbell Back Squat session logged yet, so work today\'s 4 sets of 6 to 8 at 1 to 2 RIR to establish your baseline.',
      // Retry 1 answers both squat progress (with zero-history today baseline) AND post-workout food
      'You have no prior Barbell Back Squat session logged yet, so run today\'s 4 prescribed sets of 6 to 8 reps at 1 to 2 RIR and log each set to establish your baseline benchmark. After training, eat a balanced meal with 0.3 to 0.5 g/kg of protein alongside carbohydrates within two hours to support recovery.',
    ];
    globalThis.fetch = async () => {
      const text = drafts[Math.min(upstreamCalls, drafts.length - 1)];
      upstreamCalls++;
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text }] } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const req = new Request('https://ppl-coach.ahmedkassab2009.workers.dev/', {
      method: 'POST',
      headers: { 'Origin': origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        installId: 'testinstall11160001',
        message: qMulti,
        snapshot: zeroHistSnapshot,
        history: [],
        unit: 'kg',
      }),
    });
    const resp = await workerModule.fetch(req, { GEMINI_API_KEY: 'test-key' });
    const body = await resp.json();
    expect(resp.status).toBe(200);
    expect(upstreamCalls).toBe(2);
    expect(body.reply).toMatch(/baseline/i);
    expect(body.reply).toMatch(/protein/i);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('[116] exercise card hierarchy keeps 1-line compact chip rows, >= 44x44 outward hit boxes on both plain prescription chips, tool pills, and 26px set-num-btn, and unclipped Prev at 390, 375, and 320px', async ({ page }, info) => {
  await boot(page, { seed: { onboardingSeen: true, unitSystem: 'lb' } });
  cover(info, ['view:train']);

  for (const w of [390, 375, 320]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(160);

    const audit = await page.evaluate((widest) => {
      const card = document.querySelector('#exercise-deck .exercise-card');
      const titleFs = parseFloat(getComputedStyle(card.querySelector('.ex-title')).fontSize);
      const tagFs = parseFloat(getComputedStyle(card.querySelector('.target-label')).fontSize);
      const metaRow = card.querySelector('.rx-row.rx-meta-row');
      const toolsRow = card.querySelector('.rx-row.card-tools-row');
      const rowLines = (r) => r ? new Set([...r.children].map((c) => Math.round(c.getBoundingClientRect().top))).size : 0;
      const rowOver = (r) => r ? (r.scrollWidth - r.clientWidth) : 0;

      const swap = card.querySelector('.swap-btn');
      const sbr = swap.getBoundingClientRect();
      const scr = swap.querySelector('.swap-count').getBoundingClientRect();
      const swapInside = scr.left >= sbr.left && scr.right <= sbr.right && scr.top >= sbr.top && scr.bottom <= sbr.bottom;

      // Probe outward strictly from the control's centre (cx, cy), stopping as soon as ownership ends.
      const probeOutwardFromCentre = (el) => {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        const cx = Math.round(r.left + r.width / 2);
        const cy = Math.round(r.top + r.height / 2);
        const owns = (n) => Boolean(n && (n === el || el.contains(n)));
        const centreOwned = owns(document.elementFromPoint(cx, cy));
        let minX = cx, maxX = cx, minY = cy, maxY = cy;
        if (centreOwned) {
          for (let x = cx - 1; x >= 0; x--) {
            if (owns(document.elementFromPoint(x, cy))) minX = x;
            else break;
          }
          for (let x = cx + 1; x < window.innerWidth; x++) {
            if (owns(document.elementFromPoint(x, cy))) maxX = x;
            else break;
          }
          for (let y = cy - 1; y >= 0; y--) {
            if (owns(document.elementFromPoint(cx, y))) minY = y;
            else break;
          }
          for (let y = cy + 1; y < window.innerHeight; y++) {
            if (owns(document.elementFromPoint(cx, y))) maxY = y;
            else break;
          }
        }
        return {
          centreOwned,
          drawnW: +r.width.toFixed(1),
          drawnH: Math.round(r.height),
          hitW: maxX - minX + 1,
          hitSpanW: maxX - minX,
          hitH: maxY - minY + 1,
          hitSpanH: maxY - minY,
        };
      };

      const metaBadges = [...card.querySelectorAll('.rx-meta-row span.rx-pill.is-meta')];
      const setsRepsHit = probeOutwardFromCentre(metaBadges[0]);
      const rirHit = probeOutwardFromCentre(metaBadges[1]);
      const restEl = card.querySelector('.rx-meta-row .rx-pill.is-rest');
      const restHit = probeOutwardFromCentre(restEl);
      const askHit = probeOutwardFromCentre(card.querySelector('.how-to-btn'));
      const platesEl = card.querySelector('[data-action="jump-plates"]');
      const platesHit = platesEl ? probeOutwardFromCentre(platesEl) : null;
      const noteHit = probeOutwardFromCentre(card.querySelector('[data-action="toggle-ex-note"]'));
      const setHit = probeOutwardFromCentre(card.querySelector('button.set-num-btn'));

      const pv = card.querySelector('.set-row').children[1];
      const was = pv.textContent;
      pv.textContent = widest;
      const pvSw = pv.scrollWidth;
      const pvCw = pv.clientWidth;
      pv.textContent = was;

      return {
        titleFs,
        tagFs,
        metaLines: rowLines(metaRow),
        toolsLines: rowLines(toolsRow),
        metaOver: rowOver(metaRow),
        toolsOver: rowOver(toolsRow),
        swapW: +sbr.width.toFixed(1),
        swapH: +sbr.height.toFixed(1),
        swapInside,
        setsRepsHit,
        rirHit,
        restHit,
        askHit,
        platesHit,
        noteHit,
        setHit,
        pvSw,
        pvCw,
      };
    }, '1022.5×12');

    expect(audit.titleFs, `${w}px title larger than metadata`).toBeGreaterThan(audit.tagFs);
    expect(audit.tagFs, `${w}px 11px text floor`).toBeGreaterThanOrEqual(11);
    expect(audit.metaLines, `${w}px rx-meta-row single line`).toBe(1);
    expect(audit.toolsLines, `${w}px card-tools-row single line`).toBe(1);
    expect(audit.metaOver, `${w}px rx-meta-row overflow`).toBeLessThanOrEqual(1);
    expect(audit.toolsOver, `${w}px card-tools-row overflow`).toBeLessThanOrEqual(1);
    expect(audit.swapW).toBeGreaterThanOrEqual(44);
    expect(audit.swapH).toBeGreaterThanOrEqual(44);
    expect(audit.swapInside).toBe(true);

    // Both plain prescription chips keep 26px drawn height while clearing >= 44x44 outward hit box.
    for (const [lbl, h] of [['sets×reps', audit.setsRepsHit], ['RIR', audit.rirHit]]) {
      expect(h.centreOwned, `${w}px ${lbl} centre owned`).toBe(true);
      expect(h.drawnH, `${w}px ${lbl} drawn 26px height`).toBe(26);
      expect(h.hitSpanW, `${w}px ${lbl} >=44 hit span width`).toBeGreaterThanOrEqual(44);
      expect(h.hitSpanH, `${w}px ${lbl} >=44 hit span height`).toBeGreaterThanOrEqual(44);
    }

    // Set number keeps 26.0px drawn width at 390 (24 at 375, 22 at 320) and 28px drawn height while clearing >= 44x44 outward hit box.
    expect(audit.setHit.centreOwned, `${w}px set-num-btn centre owned`).toBe(true);
    expect(audit.setHit.drawnW, `${w}px set-num-btn drawn width`).toBe(w === 390 ? 26 : (w === 375 ? 24 : 22));
    expect(audit.setHit.drawnH, `${w}px set-num-btn drawn height`).toBe(28);
    expect(audit.setHit.hitSpanW, `${w}px set-num-btn >=44 hit span width`).toBeGreaterThanOrEqual(44);
    expect(audit.setHit.hitSpanH, `${w}px set-num-btn >=44 hit span height`).toBeGreaterThanOrEqual(44);

    const interactiveList = [['rest', audit.restHit], ['ask', audit.askHit], ['note', audit.noteHit]];
    if (audit.platesHit) interactiveList.push(['plates', audit.platesHit]);
    for (const [lbl, h] of interactiveList) {
      expect(h.centreOwned, `${w}px ${lbl} centre owned`).toBe(true);
      expect(h.drawnH, `${w}px ${lbl} compact drawn height`).toBe(28);
      expect(h.hitSpanW, `${w}px ${lbl} >=44 hit span width`).toBeGreaterThanOrEqual(44);
      expect(h.hitSpanH, `${w}px ${lbl} >=44 hit span height`).toBeGreaterThanOrEqual(44);
    }
    expect(audit.pvSw, `${w}px Prev fits 1022.5×12`).toBeLessThanOrEqual(audit.pvCw + 1);
  }

  // Behaviour check: tapping plain prescription chips opens nothing, while tapping set-num-btn cycles set tag.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(120);
  await page.locator('#exercise-deck .exercise-card .rx-meta-row span.rx-pill.is-meta').first().click({ force: true });
  await page.waitForTimeout(80);
  expect(await page.locator('#modal-portal').getAttribute('aria-hidden')).not.toBe('false');
  const setBtn = page.locator('#exercise-deck .exercise-card button.set-num-btn').first();
  const beforeTxt = (await setBtn.innerText()).trim();
  await setBtn.click();
  await page.waitForTimeout(100);
  expect((await setBtn.innerText()).trim()).not.toBe(beforeTxt);
});
