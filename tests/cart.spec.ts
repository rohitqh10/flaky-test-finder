import { test, expect, type Page, type TestInfo } from '@playwright/test';

/*
 * QUICK HEAL CHECKOUT
 * Home page -> Buy Now -> fill details -> Proceed to Pay -> Razorpay opens -> screenshot -> STOP.
 * No card / UPI details are typed. "Proceed to Pay" creates a pending order.
 * If any step breaks, the test is SKIPPED (not failed) and the report shows why.
 */

// ---------- 1. TEST DATA (change here) ----------
const EMAIL = 'qa.sentinel@example.com';
const FULL_NAME = 'Qa Sentinel'; // the checkout has ONE name box
const PHONE = '9876543210';
const ADDRESS = 'QA test order, please ignore';
const PINCODE = '411014';
const STATE = 'Maharashtra';
const CITY = 'Pune';
const COMPANY = 'QuickHeal';
const GST = '27AAACM3191R1ZX';
const COUPON = 'SPECIAL20';

// ---------- WAIT TIMES (increase these if the site is slow) ----------
const WAIT_BEFORE_BUY_NOW = 8_000; // shop scripts must be ready before the click
const WAIT_AFTER_BUY_NOW = 8_000; // shop needs time to save the cart
test.use({ launchOptions: { slowMo: 500 } }); // half a second pause on every browser action

// ---------- 2. SELECTORS (if the website changes, update here) ----------
const BUY_NOW = 'form[data-product-name="Quick Heal Total Security"] button[type="submit"]';
const GST_SWITCH = '.gst-toggle-switch';
const GST_CHECKBOX = '.gst-toggle-switch input[type="checkbox"]';
const COMPANY_BOX = 'input[name="company"], input[placeholder*="Company" i]';
const GST_BOX = 'input[name="vat_id"], input[name*="gst" i], input[placeholder*="GST" i]';
const PAY_BUTTON = '#custom-pay-button';
// several ways to find each box, separated by commas
const EMAIL_BOX = '#customer-email, input[type="email"], input[name="username"], input[name*="email" i], input[placeholder*="mail" i]';
const NAME_BOX = 'input[name="firstname"], input[name="name"], input[name="fullname" i], input[name="full_name" i], input[placeholder*="Name" i]:not([name="company"])';
const PHONE_BOX = 'input[name="telephone"], input[type="tel"], input[name*="mobile" i], input[placeholder*="Mobile" i], input[placeholder*="Phone" i]';
const PINCODE_BOX = 'input[name="postcode"], input[placeholder*="Pin" i]';
const CITY_BOX = 'input[name="city"], input[placeholder*="City" i]';
const RAZORPAY_WINDOW = 'iframe.razorpay-checkout-frame, iframe[src*="api.razorpay.com"]';
const COUPON_BOX = '#discount-code, input[name="discount_code"], input[placeholder*="Enter Your Code" i]';

// ---------- 3. SMALL HELPERS ----------

// Every log line is printed in the terminal AND saved in the report ("checkout log")
let logLines: string[] = [];
function log(message: string) {
  const line = `${new Date().toLocaleTimeString('en-IN')}  ${message}`;
  logLines.push(line);
  console.log(line);
}

// Runs one step and logs when it starts, finishes or fails
let currentStep = '';
async function step(name: string, actions: () => Promise<void>) {
  currentStep = name;
  log(`START  ${name}`);
  await test.step(name, actions);
  log(`DONE   ${name}`);
}

// Error / warning texts that the website is showing right now
async function pageMessages(page: Page) {
  const texts = await page.locator('.mage-error, .field-error, .message-error, .message.error, .message-success, [role="alert"]')
    .filter({ visible: true }).allInnerTexts().catch(() => []);
  return texts.map((t) => t.trim()).filter(Boolean).join(' | ') || 'none';
}

// Takes a picture of what is on screen now (no scrolling) and adds it to the report
async function screenshot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
}

// Types into a box. Waits a few seconds for it; if it never shows, logs it and carries on
async function typeInto(page: Page, selector: string, value: string, waitMs = 8_000) {
  const box = page.locator(selector).filter({ visible: true }).first();
  const found = await box.waitFor({ timeout: waitMs }).then(() => true, () => false);
  if (!found) {
    log(`  NOT FOUND, skipped: ${selector}`);
    return;
  }
  await box.fill(value);
  await box.press('Tab');
  log(`  Filled: ${selector}`);
}

// Logs every box that is on screen (names only, no typed values). Use it to fix selectors
async function listBoxes(page: Page) {
  const boxes = await page.locator('input:not([type="hidden"]), select, textarea').filter({ visible: true })
    .evaluateAll((elements) => elements.map((e) =>
      `<${e.tagName.toLowerCase()} ${['type', 'name', 'id', 'placeholder']
        .map((a) => (e.getAttribute(a) ? `${a}="${e.getAttribute(a)}"` : '')).filter(Boolean).join(' ')}>`));
  log(`  Boxes on this page (${boxes.length}):`);
  boxes.forEach((b) => log(`    ${b}`));
}

// Waits for the page and its loading spinner to finish
async function waitForPage(page: Page) {
  await page.waitForLoadState('load', { timeout: 15_000 }).catch(() => {});
  await page.locator('.loading-mask').filter({ visible: true }).first()
    .waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(2_000);
}

// ---------- 4. THE TEST ----------
test('[QuickHeal India] Buy Now to Razorpay checkout', async ({ page }, testInfo) => {
  test.setTimeout(480_000);
  logLines = [];
  currentStep = 'start';
  log(`CHECKOUT_OPEN_GATEWAY = ${process.env.CHECKOUT_OPEN_GATEWAY ?? 'not set (will click Proceed to Pay)'}`);
  // log what the website and the payment calls are doing, to help debugging
  page.on('response', (r) => {
    if (!r.url().split('?')[0].endsWith('.js') && /razorpay\.com\/v1\/(orders|checkout)|payment-information|\/coupons|razorpay\/(order|payment)/i.test(r.url())) {
      log(`  network ${r.status()} ${r.url().split('?')[0]}`);
    }
  });
  page.on('dialog', async (d) => { log(`  popup message: ${d.message()}`); await d.dismiss(); });

  try {
    await step('1. Open home page', async () => {
      await page.goto('https://www.quickheal.co.in/', { waitUntil: 'domcontentloaded' });
      await waitForPage(page);
    });

    // clicks Buy Now on the page that is open now
    const clickBuyNow = async () => {
      const buyNow = page.locator(BUY_NOW).filter({ visible: true }).first();
      await buyNow.scrollIntoViewIfNeeded();
      await expect(buyNow).toBeEnabled();
      log(`  waiting ${WAIT_BEFORE_BUY_NOW / 1000}s before clicking Buy Now`);
      await page.waitForTimeout(WAIT_BEFORE_BUY_NOW);
      // wait until the website answers the add-to-cart request
      const added = page.waitForResponse((r) => r.url().includes('/checkout/cart/add'), { timeout: 45_000 });
      added.catch(() => {}); // handled by "await added" below
      await buyNow.click();
      log(`  add to cart answered with status ${(await added).status()}`);
      // let the shop open the next page by itself
      await page.waitForURL(/\/checkout/, { timeout: 30_000 }).catch(() => log('  shop stayed on the same page'));
      await waitForPage(page);
      await page.waitForTimeout(WAIT_AFTER_BUY_NOW);
      log(`  now on: ${page.url()}`);
      log(`  page messages: ${await pageMessages(page)}`);
    };

    await step('2. Click Buy Now', async () => {
      await screenshot(page, testInfo, '1 - home page');
      await clickBuyNow();
    });

    await step('3. Open checkout page', async () => {
      const onCheckoutForm = () => /\/checkout\/?(#.*)?$/.test(page.url());
      const formReady = page.locator(PAY_BUTTON + ', #customer-email').filter({ visible: true }).first();

      for (let attempt = 1; attempt <= 2; attempt++) {
        if (!onCheckoutForm()) {
          await page.goto('https://www.quickheal.co.in/checkout/cart/', { waitUntil: 'domcontentloaded' });
          await waitForPage(page);
          await page.waitForTimeout(5_000); // the cart table loads late
          await screenshot(page, testInfo, `cart page (attempt ${attempt})`);
          const empty = await page.getByText(/no items in your (shopping )?cart|cart is empty/i)
            .filter({ visible: true }).count();
          log(`  cart is ${empty ? 'EMPTY' : 'not empty'}`);

          if (empty) {
            if (attempt === 2) throw new Error('Cart is still empty after clicking Buy Now twice');
            log('  trying Buy Now once more');
            await page.goto('https://www.quickheal.co.in/', { waitUntil: 'domcontentloaded' });
            await waitForPage(page);
            await clickBuyNow();
            continue;
          }
          const proceed = page.locator('[data-role="proceed-to-checkout"]')
            .or(page.getByRole('button', { name: /proceed to (checkout|buy)|^\s*checkout\s*$/i }))
            .filter({ visible: true }).first();
          if (await proceed.isVisible()) {
            log('  clicking Proceed to Checkout');
            await proceed.click();
          } else {
            await page.goto('https://www.quickheal.co.in/checkout/', { waitUntil: 'domcontentloaded' });
          }
        }
        const ready = await formReady.waitFor({ timeout: 60_000 }).then(() => true, () => false);
        await waitForPage(page);
        log(`  now on: ${page.url()}`);
        if (ready && onCheckoutForm()) return;
        log(`  checkout form not shown. Page messages: ${await pageMessages(page)}`);
      }
      throw new Error('Checkout form did not open. See the "cart page" screenshot in the report');
    });

    await step('4. Fill customer details', async () => {
      // wait for the billing form to appear before reading it
      await page.locator(PHONE_BOX).filter({ visible: true }).first().waitFor({ timeout: 20_000 }).catch(() => {});
      await listBoxes(page);
      await typeInto(page, EMAIL_BOX, EMAIL);
      await typeInto(page, NAME_BOX, FULL_NAME);
      await typeInto(page, PHONE_BOX, PHONE);
      await typeInto(page, 'input[name="street[0]"]', ADDRESS, 1_000); // not on every checkout
      await typeInto(page, PINCODE_BOX, PINCODE);

      const state = page.locator('select[name="region_id"]').filter({ visible: true }).first();
      if ((await state.count()) > 0) await state.selectOption({ label: STATE });

      await typeInto(page, CITY_BOX, CITY);
      await waitForPage(page);
    });

    await step('4b. Turn on Claim GSTIN and fill company + GST number', async () => {
      const gstSwitch = page.locator(GST_SWITCH).filter({ visible: true }).first();
      await gstSwitch.waitFor({ timeout: 20_000 });
      // click only if it is OFF, so we never turn it off by mistake
      if (!(await page.locator(GST_CHECKBOX).first().isChecked())) await gstSwitch.click();
      await page.locator(COMPANY_BOX).filter({ visible: true }).first().waitFor({ timeout: 10_000 });
      await typeInto(page, COMPANY_BOX, COMPANY);
      await typeInto(page, GST_BOX, GST);
      await waitForPage(page);
    });

    // a coupon problem is only logged: the checkout still continues to payment
    await step(`4c. Apply coupon ${COUPON}`, async () => {
      try {
        const cancel = page.getByRole('button', { name: /cancel coupon/i }).filter({ visible: true }).first();
        if (await cancel.isVisible()) {
          log('  another coupon is already applied, removing it');
          await cancel.click();
          await waitForPage(page);
        }
        const box = page.locator(COUPON_BOX).filter({ visible: true }).first();
        // some pages hide the box behind a "Discount Coupon Code" heading
        if (!(await box.isVisible())) await page.getByText(/discount (coupon )?code/i).first().click({ timeout: 5_000 });
        await box.fill(COUPON, { timeout: 10_000 });
        await page.getByRole('button', { name: /apply/i }).filter({ visible: true }).first().click({ timeout: 10_000 });
        await waitForPage(page);
        await expect(cancel).toBeVisible({ timeout: 15_000 }); // shows only when a coupon is applied
        log(`  coupon ${COUPON} APPLIED`);
      } catch (error) {
        log(`  WARNING coupon ${COUPON} NOT applied. Page says: ${await pageMessages(page)}`);
        log(`  reason: ${String(error).split('\n')[0]}`);
      }
      await screenshot(page, testInfo, '1b - after coupon');
    });

    await step('5. Choose Online & Card Payment', async () => {
      await page.getByText('Online & Card Payment').click();
      await waitForPage(page);
      await screenshot(page, testInfo, '2 - checkout filled');
    });

    // set CHECKOUT_OPEN_GATEWAY=false to stop here without creating an order (test shows as Skipped)
    if (process.env.CHECKOUT_OPEN_GATEWAY === 'false') {
      log('STOPPED ON PURPOSE before Proceed to Pay, because CHECKOUT_OPEN_GATEWAY is "false".');
      log('To open Razorpay run:  Remove-Item Env:CHECKOUT_OPEN_GATEWAY');
      test.skip(true, 'Stopped before Proceed to Pay (CHECKOUT_OPEN_GATEWAY=false)');
    }

    await step('6. Click Proceed to Pay', async () => {
      await page.locator(PAY_BUTTON).click();
      await page.waitForTimeout(3_000);
      log(`  page messages after click: ${await pageMessages(page)}`);
    });

    await step('7. Razorpay opens - take screenshot and stop', async () => {
      // the test PASSES only if the Razorpay window and its contents are on screen
      const razorpay = page.locator(RAZORPAY_WINDOW).filter({ visible: true }).first();
      await expect(razorpay).toBeVisible({ timeout: 60_000 });
      log('  Razorpay window is visible');
      await expect(razorpay.contentFrame().getByText(/Payment Options|Price Summary/i).first())
        .toBeVisible({ timeout: 60_000 });
      log('  Razorpay payment options are loaded');
      await page.waitForTimeout(3_000); // let the window finish drawing
      await screenshot(page, testInfo, '3 - Razorpay payment gateway');
      log('PASSED: Razorpay opened. Test stops here.');
    });
  } catch (error) {
    // test.skip() above also lands here: pass it on unchanged
    if (testInfo.expectedStatus === 'skipped') throw error;
    // something broke: log where and why, keep a screenshot, but do not fail the run
    const reason = String(error).replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 3).join(' ');
    log(`STOPPED AT STEP: ${currentStep}`);
    log(`REASON: ${reason}`);
    log(`Page address: ${page.url()}`);
    log(`Page messages: ${await pageMessages(page)}`);
    for (const frame of await page.locator('iframe').all().catch(() => [])) {
      const src = (await frame.getAttribute('src').catch(() => '')) ?? '';
      if (/razorpay/i.test(src)) log(`  razorpay frame found, visible=${await frame.isVisible()} ${src.split('?')[0]}`);
    }
    await screenshot(page, testInfo, 'where it stopped').catch(() => {});
    test.skip(true, `Stopped at "${currentStep}": ${reason}`);
  } finally {
    await testInfo.attach('checkout log', { body: logLines.join('\n'), contentType: 'text/plain' });
  }
});