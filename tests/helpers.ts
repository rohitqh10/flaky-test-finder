import type { Page, TestInfo } from '@playwright/test';

/** Attaches a full-page screenshot to the Playwright HTML report. Never fails the test. */
export async function attachScreenshot(page: Page, testInfo: TestInfo, name: string) {
  if (page.isClosed() || page.url() === 'about:blank') return;
  try {
    // scroll through the page first so lazy-loaded images appear in the screenshot
    await page.evaluate(async () => {
      for (let y = 0; y < Math.min(document.body.scrollHeight, 15000); y += 700) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 80));
      }
      window.scrollTo(0, 0);
    });
    const body = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 60, timeout: 15_000 });
    await testInfo.attach(name, { body, contentType: 'image/jpeg' });
  } catch (e) {
    testInfo.annotations.push({ type: 'screenshot', description: `could not capture "${name}": ${String(e).slice(0, 150)}` });
  }
}
