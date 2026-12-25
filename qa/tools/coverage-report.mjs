// Standalone coverage report: compares the controls the app has (universe.json, written by
// global-setup) with the controls the tests assert on (asserted.jsonl, written by cover()).
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(process.cwd(), 'coverage');
const read = (f, d) => (fs.existsSync(path.join(dir, f)) ? JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) : d);
const universe = read('universe.json', []);
const asserted = new Set(
  fs.existsSync(path.join(dir, 'asserted.jsonl'))
    ? fs.readFileSync(path.join(dir, 'asserted.jsonl'), 'utf8').split('\n').filter(Boolean)
        .flatMap((l) => { try { return JSON.parse(l).keys || []; } catch (e) { return []; } })
    : []
);
const covered = universe.filter((u) => asserted.has(u.id));
const gaps = universe.filter((u) => !asserted.has(u.id));
const stale = [...asserted].filter((k) => !universe.some((u) => u.id === k));
const byKind = {};
for (const u of universe) {
  byKind[u.kind] = byKind[u.kind] || { total: 0, covered: 0 };
  byKind[u.kind].total++;
  if (asserted.has(u.id)) byKind[u.kind].covered++;
}
const md = [
  '# Atlas checklist coverage', '',
  `- Controls in the app: **${universe.length}**`,
  `- With at least one assertion: **${covered.length}**`,
  `- With none: **${gaps.length}**`, '',
  ...Object.entries(byKind).map(([k, c]) => `- ${k}: ${c.covered}/${c.total}`), '',
  gaps.length ? '## Gaps\n\n' + gaps.map((g) => `- \`${g.id}\` ${g.label} _(${g.screen})_`).join('\n') : '## Gaps\n\nNone.', '',
  stale.length ? '## Assertions naming controls the app no longer has\n\n' + stale.map((s) => `- ${s}`).join('\n') : '',
].join('\n');
fs.writeFileSync(path.join(dir, 'coverage.md'), md);
fs.writeFileSync(path.join(dir, 'coverage.json'), JSON.stringify({ summary: { total: universe.length, covered: covered.length, gaps: gaps.length, by_kind: byKind }, gaps, stale_assertions: stale }, null, 2));
process.stdout.write(`coverage: ${covered.length}/${universe.length} asserted, ${gaps.length} gaps\n`);
