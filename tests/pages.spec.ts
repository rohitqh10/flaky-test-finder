import { test, expect } from '@playwright/test';
import { attachScreenshot } from './helpers';

/**
 * Smoke checks: every page of every website must load.
 * Test titles MUST start with "[Site name]" because ci.yml selects a website with --grep.
 *
 * >>> Edit the SITES list below: change URLs, add or remove pages. <<<
 * Tip: open each URL in your browser first. If it shows a 404 there, it will fail here too.
 */
type Page = { name: string; path: string };
type Site = { name: string; base: string; pages: Page[] };

const SITES: Site[] = [
  {
    name: 'QuickHeal India',
    base: 'https://www.quickheal.co.in',
    pages: [
      { name: 'Home', path: '/' },
      { name: 'Product renew', path: '/quick-heal-product-renew' },
      { name: 'Offline Updates', path: '/quick-heal-antivirus-updates-download' },
      { name: 'Installer', path: '/installer' },
    ],
  },
  {
    name: 'QuickHeal Global',
    base: 'https://www.quickheal.com',
    pages: [{ name: 'Home', path: '/' }],
  },
  {
    name: 'QuickHeal US',
    base: 'https://us.quickheal.com',
    pages: [{ name: 'Home', path: '/' }],
  },
  {
    name: 'Seqrite',
    base: 'https://www.seqrite.com',
    pages: [
      { name: 'Home', path: '/' },
      { name: 'Contact sales', path: '/contact-sales-person/' },
      { name: 'EPP Cloud demo', path: '/epp-cloud-demo/' },
      { name: 'Product installer', path: '/seqrite-product-installer/' },
    ],
  },
  {
    name: 'Guardian',
    base: 'https://www.guardianav.co.in',
    pages: [
      { name: 'Home', path: '/' },
      { name: 'Renew', path: '/renew' },
      { name: 'Setup', path: '/setup' },
      { name: 'Update', path: '/update' },
    ],
  },
  {
    name: 'Foundation',
    base: 'https://www.quickhealfoundation.org',
    pages: [
      { name: 'Home', path: '/' },
      { name: 'Contact us', path: '/contact-us/' },
    ],
  },
  {
    name: 'Academy',
    base: 'https://www.quickhealacademy.com',
    pages: [
      { name: 'Home', path: '/' },
      { name: 'Enquiry form', path: '/enquiry-form/' },
      { name: 'Contact us', path: '/contact-us/' },
    ],
  },
];

// screenshot of every checked page (pass or fail) -> visible in the Playwright HTML report
test.afterEach(async ({ page }, testInfo) => {
  await attachScreenshot(page, testInfo, 'page screenshot');
});

for (const site of SITES) {
  for (const p of site.pages) {
    test(`[${site.name}] ${p.name} loads`, async ({ page }) => {
      const url = site.base + p.path;
      const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
      expect(response, `no response from server for ${url}`).not.toBeNull();
      expect(response!.status(), `HTTP status for ${url} (final URL: ${page.url()})`).toBeLessThan(400);
      await expect(page.locator('body')).toBeVisible();
      await expect(page).toHaveTitle(/.+/);
    });
  }
}
