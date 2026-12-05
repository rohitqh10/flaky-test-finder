import { test, expect, type Page, type Frame, type Locator } from '@playwright/test';
import { attachScreenshot } from './helpers';

/**
 * Form validation checks. The form is filled and validated but NEVER submitted:
 *   - no submit button is clicked and Enter is never pressed
 *   - the browser's submit event and form.submit() are blocked
 *   - every non-GET request is aborted once filling starts, so no lead can reach the server
 *
 * Only validation that runs while typing / leaving a field can be checked this way.
 * A rule that the website applies only on Submit is reported as "NOT DETECTED".
 * Set STRICT_VALIDATION=1 to make "NOT DETECTED" fail the test.
 */
const FORMS = [
  { site: 'Academy', name: 'Enquiry form', url: 'https://www.quickhealacademy.com/enquiry-form/' },
  { site: 'Academy', name: 'Contact us form', url: 'https://www.quickhealacademy.com/contact-us/' },
  { site: 'Seqrite', name: 'Contact sales form', url: 'https://www.seqrite.com/contact-sales-person/' },
  { site: 'Seqrite', name: 'EPP Cloud demo form', url: 'https://www.seqrite.com/epp-cloud-demo/' },
  { site: 'Foundation', name: 'Contact us form', url: 'https://www.quickhealfoundation.org/contact-us/' },
];

const STRICT = process.env.STRICT_VALIDATION === '1';

test.use({ serviceWorkers: 'block' });

type Kind = 'email' | 'phone' | 'text' | 'textarea' | 'select' | 'checkbox' | 'radio';
type Field = { el: Locator; label: string; kind: Kind; required: boolean };

const VALID: Record<string, string> = {
  email: 'qa.sentinel@example.com',
  phone: '9876543210',
  text: 'Qa Sentinel',
  textarea: 'Automated validation check. This form is not submitted.',
};

async function blockSubmitEvents(page: Page) {
  await page.addInitScript(() => {
    window.addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, true);
    HTMLFormElement.prototype.submit = function () {};
    HTMLFormElement.prototype.requestSubmit = function () {};
  });
}

async function blockOutgoingData(page: Page) {
  await page.context().route('**/*', (route) => {
    const req = route.request();
    const safeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(req.method());
    const carriesTestData = /sentinel|9876543210/i.test(req.url());
    return safeMethod && !carriesTestData ? route.fallback() : route.abort();
  });
}

const FIELD_SELECTOR =
  'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image])' +
  ':not([type=file]):not([type=search]):not([type=password]), textarea, select';

async function readFields(scope: Locator): Promise<Field[]> {
  const fields: Field[] = [];
  for (const el of await scope.locator(FIELD_SELECTOR).all()) {
    if (!(await el.isVisible()) || !(await el.isEditable().catch(() => true))) continue;
    const info = await el.evaluate((node) => {
      const e = node as HTMLInputElement;
      const label = (e.labels?.[0]?.textContent || e.getAttribute('aria-label') || e.placeholder ||
        (e.tagName === 'SELECT' ? (e as unknown as HTMLSelectElement).options[0]?.text : '') ||
        e.name || e.id || e.type).replace(/\s+/g, ' ').trim().slice(0, 50);
      const hints = `${label} ${e.name} ${e.id} ${e.type} ${e.autocomplete}`.toLowerCase();
      const required = e.required || e.getAttribute('aria-required') === 'true' || label.includes('*') ||
        /(^|[\s-])required|validates-as-required/i.test(`${e.className} ${e.getAttribute('data-validate') ?? ''}`);
      return { tag: e.tagName.toLowerCase(), type: e.type, label, hints, required };
    });
    if (/captcha|leave this field empty|honeypot/.test(info.hints)) continue;
    let kind: Kind = 'text';
    if (info.tag === 'select') kind = 'select';
    else if (info.tag === 'textarea') kind = 'textarea';
    else if (info.type === 'checkbox' || info.type === 'radio') kind = info.type;
    else if (/e-?mail/.test(info.hints)) kind = 'email';
    else if (/phone|mobile|contact.?(no|num)|\btel\b/.test(info.hints)) kind = 'phone';
    fields.push({ el, label: info.label, kind, required: info.required });
  }
  return fields;
}

/** The form (or iframe body) with the most visible fields. */
async function findForm(page: Page): Promise<Field[]> {
  let best: Field[] = [];
  const frames: Frame[] = page.frames();
  for (const frame of frames) {
    if (/recaptcha|doubleclick|youtube|googletagmanager/.test(frame.url())) continue;
    for (const form of await frame.locator('form').all().catch(() => [])) {
      const fields = await readFields(form).catch(() => []);
      if (fields.length > best.length) best = fields;
    }
  }
  if (best.length < 3) {
    for (const frame of frames) {
      const fields = await readFields(frame.locator('body')).catch(() => []);
      if (fields.length >= 3 && fields.length > best.length) best = fields;
    }
  }
  return best;
}

/** Why the page considers this field invalid, or null if it accepts the value. Does not submit. */
async function invalidReason(field: Field): Promise<string | null> {
  return field.el.evaluate((node) => {
    const e = node as HTMLInputElement;
    const shown = (x: Element) => (x as HTMLElement).offsetParent !== null && !!x.textContent?.trim();
    // jQuery Validate (used by many shop and WordPress forms) can validate one field without submitting
    const $ = (window as any).jQuery;
    const validator = $ && e.form ? $.data(e.form, 'validator') : null;
    if (validator && e.name && !validator.element(e)) return 'form script rejected it';
    // error message shown next to the field
    let box: Element | null = e.parentElement;
    for (let i = 0; box && i < 3; i++, box = box.parentElement) {
      if (box.querySelectorAll('input:not([type=hidden]), textarea, select').length > 1) break;
      const msg = Array.from(box.querySelectorAll(
        '[class*="error" i], [class*="invalid" i], [class*="not-valid" i], [role="alert"]',
      )).find((x) => x !== e && shown(x));
      if (msg) return `message "${msg.textContent!.trim().slice(0, 80)}"`;
    }
    if (e.getAttribute('aria-invalid') === 'true') return 'marked aria-invalid';
    if (/(^|[\s_-])(invalid|error|not-valid)($|[\s_-])/i.test(e.className)) return 'marked with an error style';
    if (e.willValidate && !e.validity.valid) return `browser rule: ${e.validationMessage}`;
    return null;
  });
}

async function type(field: Field, value: string) {
  await field.el.fill(value);
  await field.el.press('Tab'); // leaving the field triggers validation
  await field.el.page().waitForTimeout(400);
}

async function fillValid(field: Field): Promise<boolean> {
  if (field.kind === 'checkbox' || field.kind === 'radio') {
    if (field.required) await field.el.check({ force: true });
    return true;
  }
  if (field.kind === 'select') {
    const pick = () => field.el.evaluate((node) => {
      const options = Array.from((node as HTMLSelectElement).options);
      const india = options.find((o) => o.text.trim() === 'India');
      const first = options.find((o) => o.value && !o.disabled && !/select|choose|^-/i.test(o.text));
      return (india ?? first)?.value ?? null;
    });
    const value = await pick();
    if (value === null) return false; // e.g. State/City list that is still empty
    await field.el.selectOption(value);
    await field.el.page().waitForTimeout(800);
    return true;
  }
  // number inputs and date inputs need matching formats
  const inputType = await field.el.getAttribute('type');
  const value = inputType === 'date' ? '2000-01-15' : inputType === 'number' ? '10' : VALID[field.kind];
  await type(field, value);
  return true;
}

for (const f of FORMS) {
  test(`[${f.site}] ${f.name} validation (no submit)`, async ({ page }, testInfo) => {
    test.setTimeout(300_000);   // new
    await blockSubmitEvents(page);
    await page.goto(f.url, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(3_000);
    await blockOutgoingData(page);

    let fields = await findForm(page);
    if (fields.length < 2) {
      // some pages show the fields only after choosing "Individual"
      await page.getByText('Individual', { exact: true }).first().click({ timeout: 5_000 }).catch(() => {});
      await page.waitForTimeout(1_500);
      fields = await findForm(page);
    }
    await attachScreenshot(page, testInfo, '1 - empty form');
    expect(fields.length, `no fillable form found on ${f.url}`).toBeGreaterThanOrEqual(2);

    const lines: string[] = [];
    let detected = 0;
    let missed = 0;
    const record = (label: string, check: string, reason: string | null) => {
      if (reason) { detected++; lines.push(`PASS          ${label}: ${check} -> ${reason}`); }
      else { missed++; lines.push(`NOT DETECTED  ${label}: ${check} -> no error before Submit`); }
    };

    // 1. valid data must be accepted
    for (const field of fields) {
      if (!(await fillValid(field))) { lines.push(`SKIPPED       ${field.label}: no options to choose`); continue; }
      if (field.kind === 'checkbox' || field.kind === 'radio') continue;
      const reason = await invalidReason(field);
      expect.soft(reason, `valid value rejected in "${field.label}"`).toBeNull();
    }
    await attachScreenshot(page, testInfo, '2 - filled with valid data (not submitted)');

    // 2. wrong and missing data should be flagged
    const typed = fields.filter((x) => ['email', 'phone', 'text', 'textarea'].includes(x.kind));
    for (const field of typed) {
      if (field.kind === 'email') {
        await type(field, 'sentinel-wrong-email');
        record(field.label, 'wrong email format', await invalidReason(field));
      }
      if (field.kind === 'phone') {
        await field.el.fill('');
        await field.el.pressSequentially('abcde');
        await field.el.press('Tab');
        await page.waitForTimeout(400);
        const kept = await field.el.inputValue();
        record(field.label, 'letters in phone number', kept === '' ? 'letters cannot be typed' : await invalidReason(field));
      }
      if (field.required) {
        await type(field, '');
        record(field.label, 'required field left empty', await invalidReason(field));
      }
    }
    await attachScreenshot(page, testInfo, '3 - wrong and empty values');

    const summary = [`${f.url}`, `${fields.length} fields, ${detected} checks passed, ${missed} not detected`, ...lines].join('\n');
    await testInfo.attach('validation results', { body: summary, contentType: 'text/plain' });
    console.log(summary);

    if (STRICT) expect.soft(missed, summary).toBe(0);
    // nothing verifiable -> show as SKIPPED, not as a pass
    test.skip(detected === 0 && testInfo.errors.length === 0, 'No validation is visible before Submit, so it cannot be checked');
  });
}
