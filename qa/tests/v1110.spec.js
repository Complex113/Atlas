// 1.11.0 checks: Unified 6-system design tokens, 4px spacing scale, Apple HIG 44x44pt touch targets,
// >=16px input typography floor, WCAG AA contrast tokens, and Ant 24-col + Material 3 adaptive grid.
import { test, expect } from '@playwright/test';
import { boot, tab, toolsPage, settingsPage, editSheet, closeSheet, cover } from './helpers/atlas.js';

test.beforeEach(async ({ page }) => {
  await boot(page);
});

test('[77] :root exposes the unified non-mixed 4px spacing, radius, typography, and contrast tokens', async ({ page }, info) => {
  cover(info, ['view:train']);
  const tokens = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const read = (k) => cs.getPropertyValue(k).trim();
    return {
      sp050: read('--sp-050'),
      sp100: read('--sp-100'),
      sp150: read('--sp-150'),
      sp200: read('--sp-200'),
      sp300: read('--sp-300'),
      sp400: read('--sp-400'),
      sp600: read('--sp-600'),
      sp800: read('--sp-800'),
      radMd: read('--rad-md'),
      radLg: read('--rad-lg'),
      radXl: read('--rad-xl'),
      rad2xl: read('--rad-2xl'),
      rad3xl: read('--rad-3xl'),
      fsCallout: read('--fs-callout'),
      tapMin: read('--tap-min'),
      gridCols: read('--grid-cols'),
    };
  });
  expect(tokens).toEqual({
    sp050: '4px',
    sp100: '8px',
    sp150: '12px',
    sp200: '16px',
    sp300: '24px',
    sp400: '32px',
    sp600: '48px',
    sp800: '64px',
    radMd: '12px',
    radLg: '16px',
    radXl: '20px',
    rad2xl: '24px',
    rad3xl: '28px',
    fsCallout: '16px',
    tapMin: '44px',
    gridCols: '24',
  });
});

test('[78] all interactive controls meet >=44x44pt effective touch area and all inputs use >=16px font', async ({ page }, info) => {
  cover(info, ['view:train', 'view:cardio', 'view:tools', 'view:settings', 'sheet:edit-exercise']);

  async function auditActiveSurface(label) {
    return page.evaluate((surf) => {
      const badTap = [];
      const badFont = [];
      const hitRect = (el) => {
        const r = el.getBoundingClientRect();
        let top = r.top, right = r.right, bottom = r.bottom, left = r.left;
        for (const pseudo of ['::before', '::after']) {
          const ps = getComputedStyle(el, pseudo);
          if (!ps || ps.content === 'none' || ps.content === '' || ps.display === 'none') continue;
          if (ps.position === 'absolute') {
            const it = parseFloat(ps.top);
            const ir = parseFloat(ps.right);
            const ib = parseFloat(ps.bottom);
            const il = parseFloat(ps.left);
            if (!Number.isNaN(it)) top = Math.min(top, r.top + it);
            if (!Number.isNaN(ir)) right = Math.max(right, r.right - ir);
            if (!Number.isNaN(ib)) bottom = Math.max(bottom, r.bottom - ib);
            if (!Number.isNaN(il)) left = Math.min(left, r.left + il);
          }
        }
        return { w: +(right - left).toFixed(1), h: +(bottom - top).toFixed(1) };
      };

      const controls = [...document.querySelectorAll('button, [role="switch"], select')];
      for (const el of controls) {
        if (el.closest('[inert], [aria-hidden="true"], .hidden')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') continue;
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        const hr = hitRect(el);
        if (hr.w < 43.5 || hr.h < 43.5) {
          badTap.push(`${surf}:${el.id || el.getAttribute('data-action') || el.className} (${hr.w}x${hr.h})`);
        }
      }

      const inputs = [...document.querySelectorAll('input:not([type="file"]):not([type="hidden"]), select, textarea')];
      for (const inp of inputs) {
        if (inp.closest('[inert], [aria-hidden="true"], .hidden')) continue;
        const cs = getComputedStyle(inp);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const fs = parseFloat(cs.fontSize);
        if (fs < 16) {
          badFont.push(`${surf}:${inp.id || inp.className} (${fs}px)`);
        }
      }
      return { badTap, badFont };
    }, label);
  }

  for (const [label, go] of [
    ['train', async () => {}],
    ['edit-sheet', async () => { await editSheet(page); }],
    ['cardio', async () => { await closeSheet(page); await tab(page, 'cardio'); }],
    ['tools-stats', async () => { await toolsPage(page, 'stats'); }],
    ['tools-profile', async () => { await toolsPage(page, 'profile'); }],
    ['settings-training', async () => { await settingsPage(page, 'training'); }],
    ['settings-vault', async () => {
      await settingsPage(page, 'vault');
      const snapBtn = page.locator('[data-action="save-snapshot-manual"]');
      if (await snapBtn.count()) {
        await snapBtn.click();
        await page.waitForTimeout(250);
      }
    }],
  ]) {
    await go();
    const res = await auditActiveSurface(label);
    expect(res.badTap, `sub-44pt tap target on ${label}`).toEqual([]);
    expect(res.badFont, `sub-16px input font on ${label}`).toEqual([]);
  }
});

test('[79] Material 3 Window Size Classes & Ant 24-column adaptive dashboard grid activate cleanly at 600, 840, and 1280px', async ({ page }, info) => {
  cover(info, ['view:train', 'view:cardio', 'page:tools:stats']);

  // Medium (600px): Cardio Home pairs Start + Navigation cards side by side (12 + 12 cols)
  await page.setViewportSize({ width: 640, height: 900 });
  await tab(page, 'cardio');
  const cardioMed = await page.evaluate(() => {
    const a = document.getElementById('cardio-start-card').getBoundingClientRect();
    const b = document.getElementById('cardio-home-nav-card').getBoundingClientRect();
    return { sameRow: Math.abs(a.top - b.top) < 4, bRightOfA: b.left > a.right, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
  expect(cardioMed.sameRow).toBe(true);
  expect(cardioMed.bRightOfA).toBe(true);
  expect(cardioMed.overflow).toBeLessThanOrEqual(0);

  // Expanded (960px): Train splits into 9-col left command rail + 15-col right exercise deck
  await page.setViewportSize({ width: 960, height: 900 });
  await tab(page, 'train');
  const trainExp = await page.evaluate(() => {
    const cmd = document.querySelector('#view-train .train-command-stack').getBoundingClientRect();
    const deck = document.getElementById('exercise-deck').getBoundingClientRect();
    const cols = getComputedStyle(document.getElementById('view-train')).gridTemplateColumns.split(' ').length;
    return { cols, deckRightOfCmd: deck.left >= cmd.right + 16, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
  expect(trainExp.cols).toBe(24);
  expect(trainExp.deckRightOfCmd).toBe(true);
  expect(trainExp.overflow).toBeLessThanOrEqual(0);

  // Large (1280px): Exercise deck arranges cards 2-up inside the 16-column right workspace
  await page.setViewportSize({ width: 1280, height: 900 });
  const trainLg = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#exercise-deck .exercise-card')].slice(0, 2).map((c) => c.getBoundingClientRect());
    return { twoUp: cards.length === 2 && Math.abs(cards[0].top - cards[1].top) < 4 && cards[1].left > cards[0].right, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
  expect(trainLg.twoUp).toBe(true);
  expect(trainLg.overflow).toBeLessThanOrEqual(0);
});
