#!/usr/bin/env node
/**
 * Builds the professional reports for the pipeline. Plain Node, no dependencies.
 *   node scripts/dashboard.js summary  <reportsDir>            -> markdown for the run Summary page
 *   node scripts/dashboard.js gate     <reportsDir>            -> exit 1 if any test is BROKEN
 *   node scripts/dashboard.js html     <reportsDir> <siteDir>  -> index.html dashboard for GitHub Pages
 *   node scripts/dashboard.js annotate <flaky_report.md>       -> ::warning / ::error annotations
 *   node scripts/dashboard.js notify   <reportsDir>            -> JSON payload for the Activepieces webhook (Gmail alert)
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
} else if (mode === 'notify') {
  const sites = collect(arg1);
  const pick = (v) => sites.flatMap((s) => s.rows.filter((r) => r.verdict === v).map((r) => ({ site: s.name, test: shortName(r.test) })));
  const broken = pick('BROKEN'), flaky = pick('FLAKY');
  const totals = { passed: sum(sites, 'passed'), flaky: sum(sites, 'flaky'), broken: sum(sites, 'broken'), skipped: sum(sites, 'skipped'), total: sum(sites, 'total') };
  const status = !sites.length ? 'ERROR' : broken.length ? 'FAILED' : flaky.length ? 'FLAKY' : 'PASSED';
  const [owner, repoName] = (env.GITHUB_REPOSITORY || '/').split('/');
  const runUrl = env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : '';
  const dashboardUrl = owner ? `https://${owner}.github.io/${repoName}/` : '';
  const scope = env.SCOPE_NAME || '';
  const subject = status === 'ERROR' ? `\u274C QA Sentinel: pipeline error, no results (${scope})`
    : status === 'PASSED' ? `\u2705 QA Sentinel: all ${totals.total - totals.skipped} tests passed (${scope})`
    : status === 'FLAKY' ? `\u26A0\uFE0F QA Sentinel: ${flaky.length} flaky test(s), none broken (${scope})`
    : `\u274C QA Sentinel: ${broken.length} broken test(s), ${flaky.length} flaky (${scope})`;
  const lines = [`Status: ${status}`, `Scope: ${scope}`, `Branch: ${env.GITHUB_REF_NAME || ''}  Commit: ${(env.GITHUB_SHA || '').slice(0, 7)}  Run #${env.GITHUB_RUN_NUMBER || ''}`,
    `Totals: ${totals.passed} passed, ${totals.flaky} flaky, ${totals.broken} broken, ${totals.skipped} skipped (of ${totals.total})`, ''];
  if (status === 'ERROR') lines.push('The tests could not run or no report was produced. Open the run log.', '');
  if (broken.length) lines.push('BROKEN (failed in both builds):', ...broken.map((b) => `  - [${b.site}] ${b.test}`), '');
  if (flaky.length) lines.push('FLAKY (passed once, failed once):', ...flaky.map((b) => `  - [${b.site}] ${b.test}`), '');
  lines.push(`Run: ${runUrl}`, `Dashboard: ${dashboardUrl}`);
  const sitesData = sites.map((s) => ({
    name: s.name, passed: s.passed, flaky: s.flaky, broken: s.broken, skipped: s.skipped, total: s.total,
    problems: s.rows.filter((r) => r.verdict === 'BROKEN' || r.verdict === 'FLAKY').map((r) => ({ test: shortName(r.test), verdict: r.verdict })),
  })).sort((a, b) => (b.broken - a.broken) || (b.flaky - a.flaky) || a.name.localeCompare(b.name));
  // ---- email in the same look as the dashboard (inline styles + tables, so Gmail renders it) ----
  const C = { bg: '#060f24', card: '#0e2048', hero: '#0f2658', tile: '#07142f', line: '#1d3466', fg: '#eaf0ff', mut: '#8da2cf', acc: '#ff6b1a', cy: '#22d3ee', good: '#2ee59d', warn: '#ffb020', bad: '#ff4d5e' };
  const F = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;";
  const run = totals.total - totals.skipped;
  const pct = run ? Math.round((100 * totals.passed) / run) : 0;
  const st = status === 'PASSED' ? 'good' : status === 'FLAKY' ? 'warn' : 'bad';
  const head = status === 'ERROR' ? 'Pipeline error: no results'
    : broken.length ? `${broken.length} test${broken.length > 1 ? 's are' : ' is'} failing`
    : flaky.length ? `${flaky.length} flaky test${flaky.length > 1 ? 's' : ''} under watch` : 'Every website is healthy';
  const seg = (p, f, b, t) => {
    const w = (n) => (t ? Math.round((100 * n) / t) : 0);
    const cells = [[p, C.good], [f, C.warn], [b, C.bad]].filter(([n]) => n > 0 && w(n) > 0)
      .map(([n, c]) => `<td width="${w(n)}%" height="8" bgcolor="${c}" style="background:${c};font-size:0;line-height:0">&nbsp;</td>`).join('');
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-radius:8px;overflow:hidden"><tr>${cells || `<td height="8" bgcolor="${C.line}" style="background:${C.line};font-size:0;line-height:0">&nbsp;</td>`}</tr></table>`;
  };
  const tile = (n, l, c) => `<td align="center" width="20%" style="padding:3px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="${C.tile}" style="background:${C.tile};border:1px solid ${C.line};border-radius:12px;padding:12px 2px;${F}"><div style="font-size:24px;font-weight:800;color:${c}">${n}</div><div style="font-size:11px;color:${C.mut}">${l}</div></td></tr></table></td>`;
  const card = (s) => {
    const k = s.broken ? 'bad' : s.flaky ? 'warn' : 'good';
    const lab = { bad: 'Broken', warn: 'Flaky', good: 'Healthy' }[k];
    const probs = s.problems.map((p) => `<tr><td style="padding:7px 0;border-top:1px solid ${C.line};font-size:13px;color:${C.fg};${F}">${esc(p.test)}</td><td align="right" style="padding:7px 0;border-top:1px solid ${C.line};font-size:11px;font-weight:700;color:${p.verdict === 'BROKEN' ? C.bad : C.warn};${F}">${p.verdict}</td></tr>`).join('');
    return `<tr><td style="padding:6px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${C.card}" style="background:${C.card};border:1px solid ${C.line};border-top:3px solid ${C[k]};border-radius:14px;padding:16px 18px;${F}">` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:16px;font-weight:700;color:${C.fg};${F}">${esc(s.name)}</td><td align="right"><span style="background:${C[k]};color:#04121f;font-size:11px;font-weight:700;padding:3px 10px;border-radius:99px;${F}">${lab}</span></td></tr></table>` +
      `<div style="height:10px;line-height:10px">&nbsp;</div>${seg(s.passed, s.flaky, s.broken, s.total)}` +
      `<div style="font-size:12px;color:${C.mut};padding-top:8px;${F}">${s.passed}/${s.total} passed &middot; ${s.flaky} flaky &middot; ${s.broken} broken</div>` +
      (probs ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px">${probs}</table>` : '') +
      `</td></tr></table></td></tr>`;
  };
  const btn = (href, text, solid) => `<td style="padding:0 8px 8px 0"><a href="${esc(href)}" style="display:inline-block;${F}font-size:14px;font-weight:700;text-decoration:none;border-radius:99px;padding:12px 22px;${solid ? `background:${C.acc};color:#ffffff;border:1px solid ${C.acc}` : `background:transparent;color:${C.cy};border:1px solid ${C.cy}`}">${text}</a></td>`;
  const meta = [scope, `${env.GITHUB_REF_NAME || ''} @ ${(env.GITHUB_SHA || '').slice(0, 7)}`, env.GITHUB_RUN_NUMBER ? `run #${env.GITHUB_RUN_NUMBER}` : '', env.GITHUB_ACTOR ? `by ${env.GITHUB_ACTOR}` : ''].filter((x) => x.trim() && x.trim() !== '@').join(' &middot; ');
  const bodyHtml = `<!doctype html><html><body style="margin:0;padding:0;background:${C.bg}" bgcolor="${C.bg}">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(subject)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.bg}" style="background:${C.bg}"><tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px">` +
    // header
    `<tr><td style="padding:0 0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>` +
    `<td width="48" valign="middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="${C.acc}" style="background:${C.acc};border-radius:12px;width:40px;height:40px;color:#ffffff;font-size:17px;font-weight:800;${F}">QA</td></tr></table></td>` +
    `<td valign="middle" style="${F}"><div style="font-size:19px;font-weight:800;color:${C.fg}">Rohit QA Sentinel</div><div style="font-size:11px;letter-spacing:2px;color:${C.mut}">AUTOMATED WEBSITE QA</div></td>` +
    `<td align="right" valign="middle"><span style="background:${C[st]};color:#04121f;font-size:12px;font-weight:800;padding:5px 14px;border-radius:99px;${F}">${status}</span></td></tr></table></td></tr>` +
    // hero
    `<tr><td bgcolor="${C.hero}" style="background:${C.hero};border:1px solid ${C.line};border-radius:18px;padding:24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>` +
    `<td width="130" valign="middle" align="center" style="${F}"><div style="font-size:50px;font-weight:800;line-height:1;color:${C[st]}">${status === 'ERROR' ? '--' : pct + '%'}</div><div style="font-size:12px;color:${C.mut};padding-top:4px">pass rate</div></td>` +
    `<td valign="middle" style="padding-left:18px;${F}"><div style="font-size:22px;font-weight:800;line-height:1.2;color:${C.fg}">${esc(head)}</div><div style="font-size:12px;color:${C.mut};padding-top:6px">${meta}</div></td></tr></table>` +
    `<div style="height:16px;line-height:16px">&nbsp;</div>${seg(totals.passed, totals.flaky, totals.broken, totals.total)}</td></tr>` +
    `<tr><td style="height:12px;line-height:12px">&nbsp;</td></tr>` +
    // tiles
    `<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${tile(totals.total, 'Tests', C.fg)}${tile(totals.passed, 'Passed', C.good)}${tile(totals.flaky, 'Flaky', C.warn)}${tile(totals.broken, 'Broken', C.bad)}${tile(totals.skipped, 'Skipped', C.mut)}</tr></table></td></tr>` +
    (status === 'ERROR' ? `<tr><td style="padding:14px 4px;font-size:14px;color:${C.fg};${F}">The tests could not run or no report was produced. Open the run log on GitHub to see why.</td></tr>` : '') +
    `<tr><td style="padding:18px 0 4px;font-size:11px;letter-spacing:2px;color:${C.cy};${F}">WEBSITES</td></tr>` +
    sitesData.map(card).join('') +
    // buttons
    `<tr><td style="padding:16px 0 4px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${btn(runUrl, 'Open run on GitHub', true)}${btn(dashboardUrl, 'Open dashboard', false)}</tr></table></td></tr>` +
    `<tr><td style="padding:14px 0 0;font-size:12px;color:${C.mut};${F}">Each test runs twice. Flaky = passed once, failed once. Broken = failed both times.<br>Sent by Rohit QA Sentinel via Activepieces &middot; ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC</td></tr>` +
    `</table></td></tr></table></body></html>`;
  console.log(JSON.stringify({ status, subject, body: lines.join('\n'), bodyHtml, scope, repo: env.GITHUB_REPOSITORY || '', branch: env.GITHUB_REF_NAME || '',
    commit: (env.GITHUB_SHA || '').slice(0, 7), runNumber: env.GITHUB_RUN_NUMBER || '', actor: env.GITHUB_ACTOR || '', event: env.GITHUB_EVENT_NAME || '',
    runUrl, dashboardUrl, totals, broken, flaky, sites: sitesData }, null, 2));
} else {
  console.error('usage: dashboard.js summary|gate|html|annotate|notify ...');
  process.exit(2);
}
