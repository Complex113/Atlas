// Side-by-side stills and a clip for the warm-up drop.
// mode=today : freeze today's build at 50% travel (body max-height half way)
// mode=b     : freeze variant B at 50% travel (clip cut half way) and record a clip
// Usage: ATLAS_BASE_URL=... node probe-warmup-still.mjs --mode today|b --out /downloads/x.png [--video /downloads/x.webm]
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const BASE = process.env.ATLAS_BASE_URL || 'http://127.0.0.1:8811';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const MODE = arg('mode', 'today');
const OUT = arg('out', '/tmp/still.png');
const VIDEO = arg('video', '');

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  ...(VIDEO ? { recordVideo: { dir: '/tmp/wu-video', size: { width: 390, height: 844 } } } : {}),
});
const page = await ctx.newPage();
await page.addInitScript(() => {
  try {
    if (!sessionStorage.getItem('__p7')) {
      sessionStorage.setItem('__p7', '1');
      localStorage.setItem('ppl_ab_recomp_state_v8', JSON.stringify({ onboardingSeen: true, activeCycle: 'upperLower' }));
    }
  } catch (e) {}
});
await page.goto(`${BASE}/index.html`, { waitUntil: 'load' });
await page.waitForTimeout(2400);
await page.evaluate(() => { const s = document.getElementById('welcome-splash'); if (s) s.remove(); });
await page.waitForTimeout(600);

if (MODE === 'today') {
  const info = await page.evaluate(() => {
    const box = document.getElementById('warmup-box');
    const body = box.querySelector('.warmup-box-body');
    const head = box.querySelector('.warmup-box-head');
    body.style.transition = 'none';
    body.style.maxHeight = 'none';
    const open = Math.ceil(body.getBoundingClientRect().height);
    // half of the travel, with the header margin half way too, exactly as the transition would paint it
    body.style.maxHeight = Math.ceil(open / 2) + 'px';
    head.style.transition = 'none';
    head.style.marginBottom = '5px';
    return { open, half: Math.ceil(open / 2) };
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: OUT });
  console.log(JSON.stringify({ mode: MODE, info, out: OUT }));
} else {
  await page.evaluate(() => {
    const slot = document.getElementById('warmup-box-slot');
    const box = document.getElementById('warmup-box');
    const body = box.querySelector('.warmup-box-body');
    const head = box.querySelector('.warmup-box-head');
    const deck = document.getElementById('exercise-deck');
    const svg = box.querySelector('.warmup-box-toggle svg');
    body.style.transition = 'none';
    body.style.maxHeight = 'none';
    body.style.opacity = '1';
    box.classList.remove('is-collapsed');
    head.style.marginBottom = '10px';
    const cs = getComputedStyle(box);
    const openH = Math.ceil(box.getBoundingClientRect().height);
    const collapsedH = Math.ceil(head.getBoundingClientRect().height + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom));
    const delta = openH - collapsedH;
    const mb = parseFloat(cs.marginBottom) || 0;
    box.style.height = openH + 'px';
    // the card's own margin-bottom still has to separate it from the deck
    slot.style.height = (openH + mb) + 'px';
    box.style.willChange = 'clip-path';
    deck.style.willChange = 'transform';
    const apply = (p) => {
      const cut = Math.round(delta * (1 - p));
      box.style.clipPath = `inset(0px 0px ${cut}px 0px round 0px 0px 20px 20px)`;
      deck.style.transform = `translateY(${-cut}px)`;
      svg.style.transform = `rotate(${-90 * (1 - p)}deg)`;
    };
    window.__applyB = apply;
    window.__toggleB = () => {
      const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
      window.__bOpen = !window.__bOpen;
      const p = window.__bOpen ? 1 : 0;
      box.style.transition = `clip-path 0.34s ${ease}`;
      deck.style.transition = `transform 0.34s ${ease}`;
      svg.style.transition = `transform 0.3s ${ease}`;
      apply(p);
    };
    apply(0);
  });
  if (VIDEO) {
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => window.__toggleB());
      await page.waitForTimeout(1100);
      await page.evaluate(() => window.__toggleB());
      await page.waitForTimeout(1100);
    }
    const v = page.video();
    await ctx.close();
    await browser.close();
    const p = await v.path();
    fs.copyFileSync(p, VIDEO);
    console.log(JSON.stringify({ mode: MODE, video: VIDEO }));
  } else {
    await page.evaluate(() => window.__applyB(0.5));
    await page.waitForTimeout(250);
    await page.screenshot({ path: OUT });
    console.log(JSON.stringify({ mode: MODE, out: OUT }));
    await ctx.close();
    await browser.close();
  }
}
