// Shared driving code for the Atlas checklist suite.
// Nothing here asserts; it only opens screens and reads back what the app painted.
import fs from 'node:fs';
import path from 'node:path';

export const BASE_URL = process.env.ATLAS_BASE_URL || 'http://127.0.0.1:8811';
export const APP_STATE_KEY = 'ppl_ab_recomp_state_v8';
export const VIEWPORT = { width: 390, height: 844 };

/** Boot the app with onboarding already seen, so every test starts on the Train tab. */
let bootSeq = 0;

export async function boot(page, { seed = { onboardingSeen: true } } = {}) {
  const bootKey = `__atlas_boot_seed_${++bootSeq}_${Date.now()}`;
  await page.addInitScript(({ state, key }) => {
    try {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify(state));
      }
    } catch (e) {}
  }, { state: seed, key: bootKey });
  await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(2200);
  await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
  await page.waitForTimeout(150);
}

/** Reload the page cleanly and dismiss the welcome splash just like boot(), without touching the scroll position. */
export async function reloadAndClearSplash(page, waitAfterMs = 650, beforeMs = 350) {
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(beforeMs);
  await page.evaluate(() => {
    const s = document.getElementById('welcome-splash');
    if (s) s.remove();
  });
  if (waitAfterMs > 0) await page.waitForTimeout(waitAfterMs);
}

export async function tab(page, name) {
  await page.click(`[data-action="switch-tab"][data-tab="${name}"]`);
  await page.waitForTimeout(500);
}

export async function toolsPage(page, id) {
  await tab(page, 'tools');
  await page.click(`[data-action="open-tools-page"][data-page="${id}"]`);
  await page.waitForTimeout(700);
}

export async function settingsPage(page, id) {
  await tab(page, 'settings');
  await page.click(`[data-action="open-settings-page"][data-page="${id}"]`);
  await page.waitForTimeout(700);
}

/** Open the Edit Exercise sheet on the first card of the day. */
export async function editSheet(page) {
  const btn = page.locator('.exercise-card [data-action="open-edit-exercise"]').first();
  try {
    await btn.scrollIntoViewIfNeeded({ timeout: 5000 });
    await btn.click({ timeout: 5000 });
  } catch (e) {
    await page.evaluate(() => document.querySelector('.exercise-card [data-action="open-edit-exercise"]').click());
  }
  await page.waitForTimeout(700);
}

export async function addSheet(page) {
  // the CTA sits at the end of a long custom scroll container; dispatch the click on the element itself
  await page.evaluate(() => document.querySelector('[data-action="open-add-exercise"]').click());
  await page.waitForTimeout(700);
}

/** Cardio session sheet with the optional detail fields open. */
export async function cardioSheet(page) {
  await tab(page, 'cardio');
  await page.locator('[data-action="open-cardio-log"]').first().click();
  await page.waitForTimeout(700);
  await page.locator('[data-action="cardio-toggle-details"]').click();
  await page.waitForTimeout(400);
}

/** Close whatever sheet is open, whichever flavour it is. */
export async function closeSheet(page) {
  const portal = page.locator('#modal-portal');
  const open = async () => (await portal.getAttribute('aria-hidden')) === 'false';
  if (!(await open())) return;
  const cancel = page.locator('[data-action="cancel-cardio-session"]');
  if (await cancel.count()) {
    await cancel.click().catch(() => {});
    await page.waitForTimeout(400);
    if (await open()) await cancel.click().catch(() => {});
  } else {
    const close = page.locator('[data-action="close-modal"]');
    if (await close.count()) await close.click().catch(() => {});
  }
  await page.waitForTimeout(400);
  if (await open()) await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}

export const firstSet = (page, field, idx = 0) =>
  page.locator(`.exercise-card[data-slot-id="1"] input[data-input-field="${field}"]`).nth(idx);

/** Clear a field and type into it one character at a time, like a person. */
export async function typeInto(loc, text) {
  await loc.click();
  await loc.press('Control+a').catch(() => {});
  await loc.press('Backspace');
  if (text) await loc.type(text, { delay: 20 });
  await loc.page().waitForTimeout(120);
}

/** Type into whatever the field already holds, keeping the caret where it is. */
export async function typeAppend(loc, text) {
  await loc.click();
  await loc.press('End').catch(() => {});
  await loc.type(text, { delay: 20 });
  await loc.page().waitForTimeout(120);
}

/** Replace the last n characters of a field by selecting them and typing over. */
export async function replaceTail(loc, n, text) {
  await loc.click();
  await loc.press('End');
  for (let i = 0; i < n; i++) await loc.press('Shift+ArrowLeft');
  await loc.type(text, { delay: 20 });
  await loc.page().waitForTimeout(120);
}

export async function blur(page) {
  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  await page.waitForTimeout(300);
}

/**
 * Everything the app painted for one field: its own value, where it sits, and every
 * sentence visible in the same surface (with the field key each sentence belongs to).
 */
export async function readField(loc) {
  return loc.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const scope =
      el.closest('.modal-body') ||
      el.closest('#view-tools') ||
      el.closest('#view-settings') ||
      el.closest('#view-cardio') ||
      el.closest('.exercise-card') ||
      document.body;
    const slots = [...scope.querySelectorAll('[data-num-slot]')].filter((n) => (n.textContent || '').trim());
    const policy = el.getAttribute('data-input-field') || '';
    const key = (policy === 'kg' || policy === 'reps')
      ? `${policy}:${el.getAttribute('data-var-id')}:${el.getAttribute('data-idx')}`
      : (el.id || policy);
    const setRow = el.closest('.set-row');
    const grid = el.closest('.grid-2, .grid-3, .add-ex-rx-grid, .set-row');
    const r = (node) => {
      const b = node.getBoundingClientRect();
      return { top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), left: +b.left.toFixed(1), width: +b.width.toFixed(1) };
    };
    return {
      key,
      value: el.value,
      box: r(el),
      setRow: setRow ? r(setRow) : null,
      grid: grid ? r(grid) : null,
      sentences: slots.map((n) => ({ key: n.getAttribute('data-num-msg'), text: n.textContent.trim(), ...r(n) })),
      mine: slots.filter((n) => n.getAttribute('data-num-msg') === key).map((n) => ({ key: n.getAttribute('data-num-msg'), text: n.textContent.trim(), ...r(n) })),
    };
  });
}

/** Every sentence on screen in a surface, for "nothing printed twice" style checks. */
export async function sentences(page, scopeSelector) {
  return page.evaluate((sel) => {
    const scope = document.querySelector(sel) || document.body;
    return [...scope.querySelectorAll('[data-num-slot]')]
      .filter((n) => (n.textContent || '').trim())
      .map((n) => {
        const b = n.getBoundingClientRect();
        return {
          key: n.getAttribute('data-num-msg'),
          text: n.textContent.trim(),
          top: +b.top.toFixed(1),
          bottom: +b.bottom.toFixed(1),
          left: +b.left.toFixed(1),
          width: +b.width.toFixed(1),
        };
      });
  }, scopeSelector);
}

/** Record which controls a test put an assertion behind, for the coverage report. */
const COVERAGE_FILE = path.join(process.cwd(), 'coverage', 'asserted.jsonl');
export function cover(testInfo, keys) {
  fs.mkdirSync(path.dirname(COVERAGE_FILE), { recursive: true });
  fs.appendFileSync(
    COVERAGE_FILE,
    JSON.stringify({ test: testInfo.title, file: path.basename(testInfo.file), keys }) + '\n'
  );
}
