"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.compare = compare;
/**
 * Flaky Test Finder (TypeScript)
 *  1. Runs the Playwright tests twice (Build 1, Build 2)
 *  2. Compares results: pass/fail = FLAKY, fail/fail = BROKEN
 *  3. Asks Groq AI why a flaky test failed (optional, needs GROQ_API_KEY)
 *  4. Quarantines flaky tests (auto with --auto, otherwise asks you)
 *
 *  node flaky-finder.js                         -> runs everything
 *  node flaky-finder.js --compare a.json b.json -> only compares 2 existing result files
 *  PW_ARGS="tests/pages.spec.ts" node flaky-finder.js  -> run only some test files
 */
const child_process_1 = require("child_process");
const fs = __importStar(require("fs"));
const readline = __importStar(require("readline"));
const AUTO = process.argv.includes('--auto');
const extraArgs = (process.env.PW_ARGS ?? '').split(' ').filter(Boolean); // e.g. PW_ARGS="tests/pages.spec.ts"
if (process.env.PW_GREP)
    extraArgs.push('--grep', process.env.PW_GREP); // e.g. PW_GREP='\[Seqrite\]' = run only one website
const GROQ_MODEL = 'llama-3.3-70b-versatile'; // if outdated, pick a current one at console.groq.com
// ---------- 1. RUN TESTS ----------
function runBuild(id) {
    const file = `build${id}.json`;
    console.log(`\n=== Running Build ${id} ===`);
    // Run Playwright's CLI directly with this same Node: no shell, no npx, no extra windows
    const cli = require.resolve('@playwright/test/cli');
    (0, child_process_1.spawnSync)(process.execPath, [cli, 'test', ...extraArgs], {
        cwd: process.cwd(),
        stdio: 'inherit',
        windowsHide: true,
        env: { ...process.env, BUILD_ID: String(id), PLAYWRIGHT_JSON_OUTPUT_NAME: file, NODE_OPTIONS: '--no-warnings' },
    });
    if (!fs.existsSync(file)) {
        console.error(`\nNo ${file} was created. Playwright could not start (see errors above).`);
        process.exit(2);
    }
    return parseResults(file);
}
function parseResults(file) {
    const out = {};
    const json = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const walk = (suite) => {
        for (const spec of suite.specs ?? []) {
            const results = spec.tests?.[0]?.results ?? [];
            const last = results[results.length - 1];
            const raw = last?.status ?? 'skipped';
            const status = raw === 'passed' ? 'passed' : raw === 'skipped' ? 'skipped' : 'failed';
            const error = (last?.error?.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').slice(0, 500);
            out[spec.title] = { status, error };
        }
        (suite.suites ?? []).forEach(walk);
    };
    (json.suites ?? []).forEach(walk);
    return out;
}
// ---------- 2. COMPARE ----------
function compare(b1, b2) {
    const rows = [];
    const flaky = [];
    const broken = [];
    for (const name of Object.keys(b1)) {
        const s1 = b1[name].status;
        const s2 = b2[name]?.status ?? 'missing';
        let verdict;
        if (s1 === 'passed' && s2 === 'passed')
            verdict = 'PASSED';
        else if (s1 === 'failed' && s2 === 'failed') {
            verdict = 'BROKEN';
            broken.push(name);
        }
        else if (s1 === s2)
            verdict = s1.toUpperCase();
        // passed once and skipped once is not flaky (checkout and form checks skip instead of failing)
        else if ((s1 === 'skipped' || s2 === 'skipped') && s1 !== 'failed' && s2 !== 'failed')
            verdict = 'SKIPPED';
        else {
            verdict = 'FLAKY';
            flaky.push(name);
        }
        rows.push([name, s1, s2, verdict]);
    }
    return { rows, flaky, broken };
}
// ---------- 3. ASK AI WHY ----------
async function askAI(name, error) {
    const key = process.env.GROQ_API_KEY;
    if (!key)
        return '(No GROQ_API_KEY set, so no AI analysis. Likely a timing or network issue: check waits.)';
    const prompt = `A Playwright test named '${name}' passed in one run and failed in another with this error:\n${error}\n\n` +
        'In 2 short sentences: what is the most likely cause of the flakiness ' +
        '(timing, data, network, locator, environment) and how to fix it?';
    try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: GROQ_MODEL, messages: [{ role: 'user', content: prompt }] }),
        });
        if (!res.ok)
            return `(AI call failed: HTTP ${res.status})`;
        const data = await res.json();
        return data.choices[0].message.content.trim();
    }
    catch (e) {
        return `(AI call failed: ${e})`;
    }
}
// ---------- 4. QUARANTINE ----------
function quarantine(names) {
    const existing = fs.existsSync('quarantine.json')
        ? JSON.parse(fs.readFileSync('quarantine.json', 'utf-8'))
        : [];
    const all = Array.from(new Set([...existing, ...names])).sort();
    fs.writeFileSync('quarantine.json', JSON.stringify(all, null, 2));
    console.log(`Quarantined: ${names.join(', ')}  (saved in quarantine.json)`);
}
function ask(question) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) => rl.question(question, (a) => { rl.close(); resolve(a); }));
}
// ---------- PRETTY OUTPUT ----------
const useColor = !!process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
const COLORS = { PASSED: '32', FLAKY: '33', BROKEN: '31', SKIPPED: '90' };
const SHORT = { passed: 'pass', failed: 'FAIL', skipped: 'skip', missing: 'n/a' };
function printTable(rows) {
    const W = { site: 18, test: 48, b: 9, v: 8 };
    const fit = (t, n) => (t.length > n ? t.slice(0, n - 1) + '~' : t.padEnd(n));
    const bar = (ch) => ch.repeat(W.site + W.test + W.b * 2 + W.v);
    console.log('\n' + bar('='));
    console.log(fit('SITE', W.site) + fit('TEST', W.test) + fit('BUILD 1', W.b) + fit('BUILD 2', W.b) + 'RESULT');
    console.log(bar('-'));
    let lastSite = '';
    for (const [name, s1, s2, verdict] of rows) {
        const m = name.match(/^\[(.+?)\]\s*(.*)$/);
        const site = m ? m[1] : '';
        const test = (m ? m[2] : name).replace(/ loads$/, '');
        const siteCol = site === lastSite ? '' : site;
        if (site !== lastSite && lastSite !== '')
            console.log('');
        lastSite = site;
        const shade = (st, t) => (st === 'failed' ? c('31', t) : st === 'passed' ? t : c('90', t));
        console.log(fit(siteCol, W.site) + fit(test, W.test - 2) + '  ' +
            shade(s1, fit(SHORT[s1] ?? s1, W.b)) + shade(s2, fit(SHORT[s2] ?? s2, W.b)) +
            c(COLORS[verdict] ?? '0', verdict));
    }
    console.log(bar('='));
}
// ---------- MAIN ----------
async function main() {
    let b1, b2;
    const ci = process.argv.indexOf('--compare');
    if (ci !== -1) {
        b1 = parseResults(process.argv[ci + 1]);
        b2 = parseResults(process.argv[ci + 2]);
    }
    else {
        b1 = runBuild(1);
        b2 = runBuild(2);
    }
    const { rows, flaky, broken } = compare(b1, b2);
    printTable(rows);
    const passed = rows.filter((r) => r[3] === 'PASSED').length;
    const skipped = rows.filter((r) => r[3] === 'SKIPPED').length;
    console.log(`\nSummary: ${c('32', passed + ' passed')} | ${c('33', flaky.length + ' flaky')} | ` +
        `${c('31', broken.length + ' broken')} | ${c('90', skipped + ' skipped')}   (total ${rows.length})`);
    const report = ['# Flaky Test Report', '', '| Test | Build 1 | Build 2 | Verdict |', '|---|---|---|---|',
        ...rows.map(([n, a, b, v]) => `| ${n} | ${a} | ${b} | ${v} |`)];
    const toQuarantine = [];
    for (const name of flaky) {
        const error = b1[name].error || b2[name].error;
        const why = await askAI(name, error);
        console.log(`\nFLAKY: ${name}\n  Error: ${error.slice(0, 150)}\n  AI says: ${why}`);
        report.push('', `## Flaky: ${name}`, `- Error: \`${error.slice(0, 200)}\``, `- AI analysis: ${why}`);
        if (AUTO || (await ask(`Quarantine '${name}'? (y/n): `)).trim().toLowerCase() === 'y') {
            toQuarantine.push(name);
        }
    }
    if (toQuarantine.length)
        quarantine(toQuarantine);
    if (broken.length)
        console.log(`\nBROKEN (fails every time, real bug or bad test): ${broken.join(', ')}`);
    fs.writeFileSync('flaky_report.md', report.join('\n'));
    console.log('\nReport saved: flaky_report.md');
    process.exit(broken.length ? 1 : 0);
}
main();
