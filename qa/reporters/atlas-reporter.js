// Prints one line per checklist item and writes the coverage report.
// The item number is the leading [n] in each test title, so the log reads like the checklist.
import fs from 'node:fs';
import path from 'node:path';

const COVERAGE_DIR = path.join(process.cwd(), 'coverage');

function itemOf(title) {
  const m = /^\[(\d+)\]/.exec(title);
  return m ? Number(m[1]) : null;
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
}

export default class AtlasReporter {
  constructor() {
    this.rows = [];
  }

  onTestEnd(test, result) {
    this.rows.push({
      item: itemOf(test.title),
      title: test.title.replace(/^\[\d+\]\s*/, ''),
      status: result.status,
      duration: result.duration,
      error: result.error ? (result.error.message || String(result.error)).split('\n').slice(0, 6).join('\n') : '',
      annotations: test.annotations.map((a) => a.description).filter(Boolean),
    });
  }

  async onEnd(result) {
    const rows = this.rows.sort((a, b) => (a.item ?? 999) - (b.item ?? 999));
    const pass = rows.filter((r) => r.status === 'passed').length;
    const fail = rows.filter((r) => r.status !== 'passed').length;

    const lines = [];
    lines.push('');
    lines.push('ATLAS CHECKLIST');
    lines.push('===============');
    for (const r of rows) {
      const tag = r.status === 'passed' ? 'PASS' : 'FAIL';
      const label = r.item ? `[${String(r.item).padStart(2, ' ')}]` : '[--]';
      lines.push(`${tag}  ${label} ${r.title}  (${(r.duration / 1000).toFixed(1)}s)`);
      if (r.error) lines.push(`      ${r.error.replace(/\n/g, '\n      ')}`);
    }
    lines.push('');
    lines.push(`${pass} passed, ${fail} failed, ${rows.length} checks`);

    // ---- coverage: what the app has vs what the suite asserts
    const universeFile = path.join(COVERAGE_DIR, 'universe.json');
    const universe = fs.existsSync(universeFile) ? JSON.parse(fs.readFileSync(universeFile, 'utf8')) : [];
    const asserted = new Set(readJsonl(path.join(COVERAGE_DIR, 'asserted.jsonl')).flatMap((r) => r.keys || []));
    const covered = universe.filter((u) => asserted.has(u.id));
    const gaps = universe.filter((u) => !asserted.has(u.id));
    const stale = [...asserted].filter((k) => !universe.some((u) => u.id === k));

    const byKind = {};
    for (const u of universe) {
      byKind[u.kind] = byKind[u.kind] || { total: 0, covered: 0 };
      byKind[u.kind].total++;
      if (asserted.has(u.id)) byKind[u.kind].covered++;
    }

    lines.push('');
    lines.push('COVERAGE');
    lines.push('--------');
    lines.push(`${covered.length} of ${universe.length} controls have at least one assertion behind them, ${gaps.length} have none.`);
    for (const [kind, c] of Object.entries(byKind)) lines.push(`  ${kind}: ${c.covered}/${c.total}`);
    if (gaps.length) {
      lines.push('');
      lines.push('Unasserted controls:');
      for (const g of gaps) lines.push(`  - ${g.id}  (${g.label}) [${g.screen}]`);
    }
    if (stale.length) {
      lines.push('');
      lines.push('Assertions naming controls the app no longer has (rename or removal):');
      for (const s of stale) lines.push(`  - ${s}`);
    }

    const text = lines.join('\n');
    process.stdout.write(text + '\n');

    fs.mkdirSync(COVERAGE_DIR, { recursive: true });
    fs.writeFileSync(path.join(COVERAGE_DIR, 'coverage.json'), JSON.stringify({
      generated_at: new Date().toISOString(),
      summary: { total: universe.length, covered: covered.length, gaps: gaps.length, by_kind: byKind },
      results: rows,
      gaps,
      stale_assertions: stale,
    }, null, 2));
    fs.writeFileSync(path.join(COVERAGE_DIR, 'coverage.md'), [
      '# Atlas checklist coverage',
      '',
      `- Controls in the app: **${universe.length}**`,
      `- With at least one assertion: **${covered.length}**`,
      `- With none: **${gaps.length}**`,
      '',
      ...Object.entries(byKind).map(([k, c]) => `- ${k}: ${c.covered}/${c.total}`),
      '',
      gaps.length ? '## Gaps\n\n' + gaps.map((g) => `- \`${g.id}\` ${g.label} _(${g.screen})_`).join('\n') : '## Gaps\n\nNone.',
      '',
    ].join('\n'));

    if (process.env.GITHUB_STEP_SUMMARY) {
      const md = [
        '## Atlas checklist',
        '',
        `**${pass} passed, ${fail} failed** of ${rows.length} checks`,
        '',
        '| Item | Check | Result |',
        '| --- | --- | --- |',
        ...rows.map((r) => `| ${r.item ?? '-'} | ${r.title.replace(/\|/g, '\\|')} | ${r.status === 'passed' ? 'pass' : '**FAIL**'} |`),
        '',
        `**Coverage:** ${covered.length}/${universe.length} controls asserted, ${gaps.length} with none.`,
        '',
      ].join('\n');
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
    }
  }
}
