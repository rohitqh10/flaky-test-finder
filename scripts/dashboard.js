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
  out.push(`| Time | ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC |`, '');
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
  const T = { p: sum(sites, 'passed'), f: sum(sites, 'flaky'), b: sum(sites, 'broken'), s: sum(sites, 'skipped'), t: sum(sites, 'total') };
  const status = T.b ? ['Failing', 'bad'] : T.f ? ['Flaky tests found', 'warn'] : ['All passed', 'good'];
  const rowsHtml = sites.map((s) => {
    const link = fs.existsSync(path.join(arg2, 'playwright-report-' + s.dir.replace(/^flaky-report-/, ''))) ? `<a href="./playwright-report-${s.dir.replace(/^flaky-report-/, '')}/">Open report</a>` : '';
    const tests = s.rows.map((r) => `<tr class="${r.verdict.toLowerCase()}"><td>${esc(shortName(r.test))}</td><td>${r.b1}</td><td>${r.b2}</td><td>${r.verdict}</td></tr>`).join('');
    return `<section><h2>${icon(s)} ${esc(s.name)} <small>${s.passed}/${s.total} passed ${link}</small></h2>
<table><tr><th>Test</th><th>Build 1</th><th>Build 2</th><th>Result</th></tr>${tests}</table></section>`;
  }).join('\n');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Quality dashboard</title><style>
:root{--bg:#fff;--fg:#1b1f24;--mut:#667085;--line:#e4e7ec;--good:#067647;--warn:#b54708;--bad:#b42318}
@media(prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--mut:#9aa4b2;--line:#30363d;--good:#3fb950;--warn:#d29922;--bad:#f85149}}
body{margin:0;padding:24px;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;max-width:980px;margin:auto}
h1{margin:0 0 4px}.mut{color:var(--mut)}.cards{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}
.card{border:1px solid var(--line);border-radius:10px;padding:12px 18px;min-width:110px}.card b{display:block;font-size:26px}
.good{color:var(--good)}.warn{color:var(--warn)}.bad{color:var(--bad)}
table{border-collapse:collapse;width:100%;margin:8px 0 24px}td,th{border-bottom:1px solid var(--line);padding:6px 10px;text-align:left}
tr.flaky td:last-child{color:var(--warn);font-weight:600}tr.broken td:last-child{color:var(--bad);font-weight:600}tr.passed td:last-child{color:var(--good)}
small{font-weight:400;color:var(--mut);font-size:13px;margin-left:8px}a{color:inherit}
</style></head><body>
<h1>Quality dashboard</h1>
<div class="mut">${esc(env.GITHUB_REPOSITORY || '')} &middot; ${esc(env.GITHUB_REF_NAME || '')} &middot; ${(env.GITHUB_SHA || '').slice(0, 7)} &middot; ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC</div>
<div class="cards"><div class="card ${status[1]}"><b>${status[0]}</b>status</div><div class="card"><b>${T.t}</b>tests</div>
<div class="card good"><b>${T.p}</b>passed</div><div class="card warn"><b>${T.f}</b>flaky</div><div class="card bad"><b>${T.b}</b>broken</div><div class="card"><b>${T.s}</b>skipped</div></div>
${rowsHtml}
<p class="mut">Flaky = passed in one of two builds and failed in the other. Broken = failed in both.</p>
</body></html>`;
  fs.mkdirSync(arg2, { recursive: true });
  fs.writeFileSync(path.join(arg2, 'index.html'), html);
  console.log('Dashboard written to ' + path.join(arg2, 'index.html'));
} else {
  console.error('usage: dashboard.js summary|gate|html|annotate ...');
  process.exit(2);
}
