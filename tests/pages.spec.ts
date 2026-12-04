import { test, expect } from '@playwright/test';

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
      { name: 'Support', path: '/support' },
      { name: 'Contact us', path: '/contact' },
      { name: 'Total Security', path: '/quick-heal-total-security' },
      { name: 'Home users', path: '/home-users' },
      { name: 'Leadership', path: '/executive-leadership' },
    ],
  },
  {
    name: 'QuickHeal Global',
    base: 'https://www.quickheal.com',
    pages: [
      { name: 'Home', path: '/' },
      { name: 'About', path: '/about' },
      { name: 'History and culture', path: '/history-culture' },
      { name: 'Catalog', path: '/catalog-page' },
    ],
  },
  {
    name: 'QuickHeal US',
    base: 'https://us.quickheal.com',
    pages: [
      { name: 'Home', path: '/' },
      { name: 'Leadership', path: '/executive-leadership' },
      { name: 'Multi-device protection', path: '/multi-device-protection' },
    ],
  },
  {
    name: 'Seqrite',
    base: 'https://www.seqrite.com',
    pages: [
      { name: 'Home', path: '/' },
      { name: 'Blog', path: '/blog/' },
    ],
  },
  {
    name: 'Guardian',
    base: 'https://www.quickheal.co.in',
    pages: [{ name: 'Home', path: '/' }, { name: 'Support', path: '/support' }],
  },
  {
    name: 'Foundation',
    base: 'https://www.quickhealfoundation.org',
    pages: [{ name: 'Home', path: '/' }],
  },
  {
    name: 'Academy',
    base: 'https://www.quickheal.co.in',
    pages: [{ name: 'Home', path: '/' }, { name: 'Contact us', path: '/contact' }],
  },
];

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
