import { defineConfig } from '@playwright/test';

// list + json are needed by flaky-finder; html (CI only) is the report published by the pipeline
const reporters: any[] = [['list'], ['json']];
if (process.env.CI) reporters.push(['html', { open: 'never' }]);

export default defineConfig({
  testDir: './tests',
  retries: 0,            // IMPORTANT: no retries, otherwise flaky tests get hidden
  timeout: 60_000,
  reporter: reporters,
  use: {
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    // On your PC: use the Google Chrome already installed (no browser download needed).
    // On GitHub (CI=true): use Playwright's own Chromium.
    channel: process.env.CI ? undefined : 'chrome',
  },
});
