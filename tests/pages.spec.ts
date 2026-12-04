import { test, expect } from '@playwright/test';

/**
 * Smoke checks: every page of every website must load.
 * Test titles MUST start with "[Site name]" because ci.yml selects a website with --grep.
 *
 * >>> Edit the SITES list below: change URLs, add or remove pages. <<<
 */
type Page = { name: string; path: string };
type Site = { name: string; base: string; pages: Page[] };

const SITES: Site[] = [
  { name: 'QuickHeal India',  base: 'https://www.quickheal.co.in', pages: [{ name: 'Home', path: '/' }] },
  { name: 'QuickHeal Global', base: 'https://www.quickheal.com',   pages: [{ name: 'Home', path: '/' }] },
  { name: 'QuickHeal US',     base: 'https://www.quickheal.com',   pages: [{ name: 'Home', path: '/' }] },
  { name: 'Seqrite',          base: 'https://www.seqrite.com',     pages: [{ name: 'Home', path: '/' }] },
  { name: 'Guardian',         base: 'https://www.quickheal.co.in', pages: [{ name: 'Home', path: '/' }] },
  { name: 'Foundation',       base: 'https://www.quickhealfoundation.org', pages: [{ name: 'Home', path: '/' }] },
  { name: 'Academy',          base: 'https://www.quickheal.co.in', pages: [{ name: 'Home', path: '/' }] },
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
