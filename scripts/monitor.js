#!/usr/bin/env node
/**
 * Keeps checking all pages from your PC until you press Ctrl+C.
 *   npm run monitor                      -> waits 60 seconds between rounds
 *   node scripts/monitor.js 30           -> waits 30 seconds (minimum 10)
 * A round never starts before the previous one has finished.
 * Reports with screenshots: monitor-reports/<time>/index.html (last 20 kept)
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const wait = Math.max(10, Number(process.argv[2]) || 60);
const root = 'monitor-reports';
const cli = require.resolve('@playwright/test/cli');

function round() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dir = path.join(root, stamp);
  const result = spawnSync(process.execPath, [cli, 'test', 'tests/pages.spec.ts'], {
    stdio: 'inherit',
    env: { ...process.env, REPORT_DIR: dir, PLAYWRIGHT_JSON_OUTPUT_NAME: path.join(root, 'last.json') },
  });
  if (result.signal) process.exit(0);
  console.log(`\n${result.status === 0 ? 'ALL PAGES OK' : 'PROBLEM FOUND'} - report: ${dir}/index.html`);
  const old = fs.readdirSync(root).filter((n) => /^\d{4}-/.test(n)).sort().slice(0, -20);
  for (const n of old) fs.rmSync(path.join(root, n), { recursive: true, force: true });
  console.log(`Next check in ${wait}s (Ctrl+C to stop)`);
  setTimeout(round, wait * 1000);
}
round();
