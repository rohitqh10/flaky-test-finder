import { defineConfig, devices } from '@playwright/test';

const isCI = !!process.env.CI;
// Build 1 gets its own folder so Build 2 does not overwrite its screenshots
const reportDir = process.env.REPORT_DIR ?? (process.env.BUILD_ID === '1' ? 'playwright-report-build1' : 'playwright-report');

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
  // (json is added only when a file name is given, otherwise it floods the terminal)
  reporter: [
    ['list'],
    ...(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME ? ([['json']] as const) : []),
    ['html', { open: 'never', outputFolder: reportDir }],
  ],
  use: {
    ...devices['Desktop Chrome'],
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});