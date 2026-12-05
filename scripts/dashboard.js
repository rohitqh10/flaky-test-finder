#!/usr/bin/env node
/**
 * Builds the professional reports for the pipeline. Plain Node, no dependencies.
 *   node scripts/dashboard.js summary  <reportsDir>            -> markdown for the run Summary page
 *   node scripts/dashboard.js gate     <reportsDir>            -> exit 1 if any test is BROKEN
 *   node scripts/dashboard.js html     <reportsDir> <siteDir>  -> index.html dashboard for GitHub Pages
 *   node scripts/dashboard.js annotate <flaky_report.md>       -> ::warning / ::error annotations
 * <reportsDir> holds one folder per website, each with a flaky_report.md
 */
const fs = require('fs');
const path = require('path');

const [mode, arg1, arg2] = process.argv.slice(2);
const env = process.env;

function parseReport(file) {
  const text = fs.readFileSync(file, 'utf8');
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const c = line.split('|').slice(1, -1).map((s) => s.trim());
    if (c.length < 4 || c[0] === 'Test' || /^-+$/.test(c[0])) continue;
    rows.push({ test: c[0], b1: c[1], b2: c[2], verdict: c[3] });
  }
  const details = [];
  for (const part of text.split(/\n## /).slice(1)) {
    const [title, ...rest] = part.split('\n');
    details.push({ title: title.trim(), body: rest.join('\n').trim() });
  }
  return { rows, details };
}

function collect(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).sort().map((d) => {
    const file = path.join(dir, d, 'flaky_report.md');
    if (!fs.existsSync(file)) return null;
    const { rows, details } = parseReport(file);
    const m = rows[0] && rows[0].test.match(/^\[(.+?)\]/);
    const count = (v) => rows.filter((r) => r.verdict === v).length;
    return {
      dir: d,
      name: m ? m[1] : d.replace(/^flaky-report-/, ''),
      rows, details,
      passed: count('PASSED'), flaky: count('FLAKY'), broken: count('BROKEN'), skipped: count('SKIPPED'),
      total: rows.length,
    };
  }).filter(Boolean);
}

const sum = (sites, k) => sites.reduce((a, s) => a + s[k], 0);
const icon = (s) => (s.broken ? '❌' : s.flaky ? '⚠️' : '✅');
const shortName = (t) => t.replace(/^\[.+?\]\s*/, '').replace(/ loads$/, '');
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

if (mode === 'summary') {
  const sites = collect(arg1);
  const T = { p: sum(sites, 'passed'), f: sum(sites, 'flaky'), b: sum(sites, 'broken'), s: sum(sites, 'skipped'), t: sum(sites, 'total') };
  const verdict = !sites.length ? '❓ No test results found'
    : T.b ? `❌ ${T.b} broken test(s)` : T.f ? `⚠️ ${T.f} flaky test(s)` : '✅ All tests passed';
  const out = [];
  out.push(`# Test report: ${verdict}`, '');
  out.push('| | |', '|---|---|');
  if (env.SCOPE_NAME) out.push(`| Scope | ${env.SCOPE_NAME} |`);
  if (env.GITHUB_SHA) out.push(`| Commit | \`${env.GITHUB_SHA.slice(0, 7)}\` on \`${env.GITHUB_REF_NAME}\` |`);
  if (env.GITHUB_EVENT_NAME) out.push(`| Trigger | ${env.GITHUB_EVENT_NAME} by ${env.GITHUB_ACTOR} |`);
  out.push(`| Time | ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC |`, '');
  out.push('| Website | ✅ Passed | ⚠️ Flaky | ❌ Broken | ⏭️ Skipped | Total | Status |', '|---|--:|--:|--:|--:|--:|:-:|');
  for (const s of sites) out.push(`| ${s.name} | ${s.passed} | ${s.flaky} | ${s.broken} | ${s.skipped} | ${s.total} | ${icon(s)} |`);
  out.push(`| **Total** | **${T.p}** | **${T.f}** | **${T.b}** | **${T.s}** | **${T.t}** | |`, '');
  out.push('A test is **flaky** if it passed in one of the two builds and failed in the other, and **broken** if it failed in both.', '');
  for (const s of sites) {
    out.push(`<details${s.broken || s.flaky ? ' open' : ''}><summary>${icon(s)} ${s.name} (${s.total} tests)</summary>`, '');
    out.push('| Test | Build 1 | Build 2 | Result |', '|---|---|---|---|');
    for (const r of s.rows) out.push(`| ${shortName(r.test)} | ${r.b1} | ${r.b2} | ${r.verdict} |`);
    out.push('');
    for (const d of s.details) out.push(`**${d.title}**`, '', d.body, '');
    out.push('</details>', '');
  }
  console.log(out.join('\n'));
} else if (mode === 'gate') {
  const sites = collect(arg1);
  const broken = sites.flatMap((s) => s.rows.filter((r) => r.verdict === 'BROKEN').map((r) => `${s.name}: ${shortName(r.test)}`));
  if (!sites.length) { console.log('::error title=Quality gate::No test results were found'); process.exit(1); }
  if (broken.length) { console.log(`::error title=Quality gate failed::${broken.length} broken test(s): ${broken.join('; ')}`); process.exit(1); }
  console.log(`Quality gate passed (${sum(sites, 'total')} tests, ${sum(sites, 'flaky')} flaky)`);
} else if (mode === 'annotate') {
  const { rows } = parseReport(arg1);
  const e = (t) => t.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');
  for (const r of rows) {
    if (r.verdict === 'FLAKY') console.log(`::warning title=Flaky test::${e(r.test)} passed in one build and failed in the other (quarantined)`);
    if (r.verdict === 'BROKEN') console.log(`::error title=Broken test::${e(r.test)} failed in both builds`);
  }
} else if (mode === 'html') {
  const sites = collect(arg1);
  const slug = (d) => d.replace(/^flaky-report-/, '');
  const data = {
    generated: new Date().toISOString().replace('T', ' ').slice(0, 19),
    generatedAt: new Date().toISOString(),
    runNumber: env.GITHUB_RUN_NUMBER || '',
    runUrl: env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : '',
    repo: env.GITHUB_REPOSITORY || '', ref: env.GITHUB_REF_NAME || '', sha: env.GITHUB_SHA || '',
    scope: env.SCOPE_NAME || '',
    sites: sites.map((s) => ({
      name: s.name, passed: s.passed, flaky: s.flaky, broken: s.broken, skipped: s.skipped, total: s.total,
      report: fs.existsSync(path.join(arg2, 'playwright-report-' + slug(s.dir))) ? `./playwright-report-${slug(s.dir)}/` : '',
      rows: s.rows, details: s.details,
    })),
  };
  fs.mkdirSync(arg2, { recursive: true });
  fs.writeFileSync(path.join(arg2, 'data.json'), JSON.stringify(data, null, 2));
  fs.copyFileSync(path.join(__dirname, 'dashboard.template.html'), path.join(arg2, 'index.html'));
  console.log('Dashboard written to ' + arg2 + ' (index.html + data.json)');
} else {
  console.error('usage: dashboard.js summary|gate|html|annotate ...');
  process.exit(2);
}
