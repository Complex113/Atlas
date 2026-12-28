// Before the suite runs, walk the whole app once and write down every control that
// exists: inputs, switches, sheets and screens. The coverage report compares that
// universe against the assertions the suite actually made.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { boot, tab, toolsPage, settingsPage, editSheet, addSheet, cardioSheet, closeSheet } from './tests/helpers/atlas.js';

const OUT_DIR = path.join(process.cwd(), 'coverage');
const OUT_FILE = path.join(OUT_DIR, 'universe.json');

const TOOLS_PAGES = ['stats', 'plate', 'orm', 'intervals', 'pace', 'hrzones', 'profile'];
const SETTINGS_PAGES = ['account', 'appearance', 'training', 'coach', 'features', 'feedback', 'vault', 'whatsnew'];

export default async function globalSetup() {
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const universe = new Map();

  const add = (item) => { if (!universe.has(item.id)) universe.set(item.id, item); };

  // Everything visible in the current DOM, labelled by the screen it was found on.
  const harvest = async (screen) => {
    const found = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('input, select, textarea')) {
        const id = el.id || '';
        const policy = el.getAttribute('data-input-field') || '';
        if (!id && !policy) continue;
        out.push({
          id: policy && policy !== id ? `input:${policy}` : `input:${id}`,
          kind: 'input',
          label: el.getAttribute('aria-label') || el.getAttribute('placeholder') || id || policy,
        });
      }
      for (const el of document.querySelectorAll('[role="switch"], [aria-checked]')) {
        const feat = el.getAttribute('data-feat') || el.getAttribute('data-toggle') || el.id;
        if (!feat) continue;
        out.push({ id: `switch:${feat}`, kind: 'switch', label: el.getAttribute('aria-label') || feat });
      }
      return out;
    });
    for (const f of found) add({ ...f, screen });
  };

  try {
    await boot(page);
    await harvest('train');

    await editSheet(page);
    await harvest('sheet:edit-exercise');
    await closeSheet(page);

    await addSheet(page);
    await harvest('sheet:add-exercise');
    await closeSheet(page);

    await cardioSheet(page);
    await harvest('sheet:cardio-log');
    await closeSheet(page);

    await tab(page, 'cardio');
    await harvest('view:cardio');
    await tab(page, 'train');

    for (const p of TOOLS_PAGES) {
      try { await toolsPage(page, p); await harvest(`tools:${p}`); } catch (e) { /* screen not reachable with this state */ }
    }
    for (const p of SETTINGS_PAGES) {
      try { await settingsPage(page, p); await harvest(`settings:${p}`); } catch (e) { /* ditto */ }
    }

    // Screens and sheets are controls too: each one is a place a regression can hide.
    for (const p of TOOLS_PAGES) add({ id: `page:tools:${p}`, kind: 'screen', label: `Tools > ${p}`, screen: 'tools' });
    for (const p of SETTINGS_PAGES) add({ id: `page:settings:${p}`, kind: 'screen', label: `Settings > ${p}`, screen: 'settings' });
    for (const t of ['train', 'cardio', 'tools', 'settings']) add({ id: `view:${t}`, kind: 'screen', label: `Tab ${t}`, screen: 'shell' });
    for (const s of ['edit-exercise', 'add-exercise', 'cardio-log']) add({ id: `sheet:${s}`, kind: 'sheet', label: `Sheet ${s}`, screen: 'sheets' });
    add({ id: 'flow:onboarding', kind: 'flow', label: 'First-run onboarding', screen: 'onboarding' });
    add({ id: 'flow:coach-drawer', kind: 'flow', label: 'Atlas coach drawer', screen: 'shell' });
    add({ id: 'flow:interval-timer', kind: 'flow', label: 'Interval timer run', screen: 'tools:intervals' });
    add({ id: 'flow:set-check', kind: 'flow', label: 'Save a session', screen: 'train' });
    add({ id: 'console:clean', kind: 'console', label: 'No console or page errors', screen: 'shell' });
  } finally {
    await browser.close();
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify([...universe.values()], null, 2));
  process.stdout.write(`atlas-qa: enumerated ${universe.size} controls -> ${OUT_FILE}\n`);
}
