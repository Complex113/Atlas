// The exercise card's control block: the three prescription chips on line 1,
// the action pills on line 2. It is two drawn lines by design, so a spec asserts
// the composition itself rather than the absence of wrapping inside a row.
import { expect } from '@playwright/test';

// Two controls belong to the same drawn line when their vertical centres sit within
// half a 26px pill of each other; anything further apart is a separate line.
const LINE_TOLERANCE_PX = 14;

/** Read the block's drawn lines and each row's horizontal overflow for one card. */
export async function controlBlockLines(page, cardSelector = '#exercise-deck .exercise-card') {
  return page.evaluate(({ sel, tol }) => {
    const card = document.querySelector(sel);
    if (!card) return null;
    const chipRow = card.querySelector('.rx-row.rx-meta-row');
    const toolsRow = card.querySelector('.rx-row.card-tools-row');
    const chips = chipRow ? [...chipRow.children] : [];
    const tools = toolsRow ? [...toolsRow.children] : [];
    const centre = (el) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };
    const name = (el) => el.getAttribute('data-action') || (el.textContent || '').trim();

    const items = [...chips, ...tools].map((el) => ({ el, c: centre(el) }));
    const sorted = [...items].sort((a, b) => a.c - b.c);
    const lines = [];
    for (const item of sorted) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(item.c - last.c) <= tol) {
        last.members.push(item);
        last.c = last.members.reduce((sum, m) => sum + m.c, 0) / last.members.length;
      } else {
        lines.push({ c: item.c, members: [item] });
      }
    }
    const lineOf = (el) => lines.findIndex((l) => l.members.some((m) => m.el === el)) + 1;

    return {
      lineCount: lines.length,
      lineSizes: lines.map((l) => l.members.length),
      chips: chips.map((el) => ({ name: name(el), line: lineOf(el) })),
      tools: tools.map((el) => ({ name: name(el), line: lineOf(el) })),
      chipOverflow: chipRow ? chipRow.scrollWidth - chipRow.clientWidth : 0,
      toolsOverflow: toolsRow ? toolsRow.scrollWidth - toolsRow.clientWidth : 0,
    };
  }, { sel: cardSelector, tol: LINE_TOLERANCE_PX });
}

/**
 * The block is exactly two lines: the three prescription chips on line 1, Ask Atlas
 * and + Note (with Plates when the card carries it) on line 2, nothing alone on a
 * third line, and neither row overflowing horizontally.
 */
export function expectControlBlockTwoLines(geom, label) {
  expect(geom, `${label} control block present`).toBeTruthy();
  expect(geom.lineCount, `${label} control block line count`).toBe(2);
  expect(geom.chips.length, `${label} prescription chip count`).toBe(3);
  expect(geom.chips.map((c) => c.line), `${label} three prescription chips on line 1`).toEqual([1, 1, 1]);
  expect(geom.tools.length, `${label} action pill count`).toBeGreaterThanOrEqual(2);
  expect(geom.tools.map((t) => t.line), `${label} action pills all on line 2`).toEqual(geom.tools.map(() => 2));
  const names = geom.tools.map((t) => t.name);
  expect(names, `${label} Ask Atlas on line 2`).toContain('ask-how-to');
  expect(names, `${label} + Note on line 2`).toContain('toggle-ex-note');
  expect(geom.chipOverflow, `${label} prescription row overflow`).toBeLessThanOrEqual(1);
  expect(geom.toolsOverflow, `${label} action row overflow`).toBeLessThanOrEqual(1);
}
