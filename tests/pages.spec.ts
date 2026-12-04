import { test, expect } from '@playwright/test';

/**
 * Smoke checks: every page of every website must load.
 * Test titles MUST start with "[Site name]" because ci.yml selects a website with --grep.
 *
 * >>> Edit the SITES list below: change URLs, add or remove pages. <<<
 */
type Page = { name: string; path: string };
type Site = { name: string; base: string; pages: Page[] };

// Helper so every site gets the same extra pages. Add or remove paths freely.
const common: Page[] = [
  { name: 'Home', path: '/' },
  { name: 'About us', path: '/about-us/' },
  { name: 'Contact us', path: '/contact-us/' },
  { name: 'Blog', path: '/blog/' },
];

const SITES: Site[] = [
  { name: 'QuickHeal India',  base: 'https://www.quickheal.co.in', pages: [...common, { name: 'Total Security', path: '/total-security/' }, { name: 'Support', path: '/support/' }] },
  { name: 'QuickHeal Global', base: 'https://www.quickheal.com',   pages: [...common, { name: 'Products', path: '/products/' }] },
  { name: 'QuickHeal US',     base: 'https://www.quickheal.com',   pages: [...common, { name: 'Products', path: '/products/' }] },
  { name: 'Seqrite',          base: 'https://www.seqrite.com',     pages: [...common, { name: 'Endpoint Security', path: '/endpoint-security/' }, { name: 'Products', path: '/products/' }, { name: 'Partners', path: '/partners/' }] },
  { name: 'Guardian',         base: 'https://www.quickheal.co.in', pages: [{ name: 'Home', path: '/' }, { name: 'Support', path: '/support/' }] },
  { name: 'Foundation',       base: 'https://www.quickhealfoundation.org', pages: [{ name: 'Home', path: '/' }, { name: 'About us', path: '/about-us/' }, { name: 'Contact us', path: '/contact-us/' }] },
  { name: 'Academy',          base: 'https://www.quickheal.co.in', pages: [{ name: 'Home', path: '/' }, { name: 'Contact us', path: '/contact-us/' }] },
];

for (const site of SITES) {
  for (const p of site.pages) {
    test(`[${site.name}] ${p.name} loads`, async ({ page }) => {
      const response = await page.goto(site.base + p.path, { waitUntil: 'domcontentloaded' });
      expect(response, 'no response from server').not.toBeNull();
      expect(response!.status(), `HTTP status for ${site.base + p.path}`).toBeLessThan(400);
      await expect(page.locator('body')).toBeVisible();
      await expect(page).toHaveTitle(/.+/);
    });
  }
}
