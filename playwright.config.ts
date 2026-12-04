import { defineConfig, devices } from '@playwright/test';

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: isCI ? 2 : undefined,
  retries: 0, // the flaky finder compares two separate builds, so Playwright must not retry
  forbidOnly: isCI,
  // json -> read by flaky-finder.js (file name comes from PLAYWRIGHT_JSON_OUTPUT_NAME)
  // html -> uploaded to GitHub as "playwright-report-<site>"
  reporter: [['list'], ['json'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
