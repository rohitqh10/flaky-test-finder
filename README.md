# Rohit QA Sentinel (Playwright + TypeScript)

![CI/CD](https://github.com/rohitqh10/flaky-test-finder/actions/workflows/ci.yml/badge.svg)

Runs Playwright tests twice, finds tests that pass once and fail once (flaky),
optionally asks Groq AI why, and quarantines them (`quarantine.json`).
Results are published as a live dashboard on GitHub Pages.

## Run on your PC
```
npm install
npx playwright install chromium
npm run finder
```
Optional (PowerShell, never commit these):
```
$env:GROQ_API_KEY="..."   # AI explanation
$env:RENEW_KEY="..."      # enables the renew test
```

## Files
- `tests/forms.spec.ts` - form validation on Academy, Seqrite and Foundation (**never submits**)
- `tests/cart.spec.ts` - QuickHeal India only: home page Buy Now, fill checkout, Proceed to Pay, screenshot Razorpay, stop.
  Never fails the run (shows as skipped with the step where it stopped)
- `tests/pages.spec.ts` - list of websites and pages (edit `SITES` to add pages)
  - QuickHeal India: Home, Product renew, Offline renewal, Installer
  - QuickHeal Global / US: Home
  - Seqrite: Home, Contact sales, EPP Cloud demo, Product installer
  - Guardian: Home, Renew, Setup, Update
  - Foundation: Home, Contact us | Academy: Home, Enquiry form, Contact us
- `flaky-finder.ts` / `.js` - runs 2 builds, compares, quarantines
- `scripts/dashboard.js` + `scripts/dashboard.template.html` - report, quality gate, dashboard
- `.github/workflows/ci.yml` - pipeline

## One-time GitHub setup for the dashboard
1. Repo **Settings > Pages > Build and deployment > Source: GitHub Actions**
2. Repo **Settings > Secrets and variables > Actions**
   - Secrets: `GROQ_API_KEY`, `RENEW_KEY`
   - Variables tab: add `DEPLOY_PAGES` = `true`
3. Push to `main` (or Actions > CI/CD > Run workflow).
4. Dashboard URL: https://rohitqh10.github.io/flaky-test-finder/

The dashboard checks for new results every 30 seconds, and **Refresh now** fetches the newest data immediately (with a visible status). It shows the exact time (with seconds) the last test run finished.
The daily scheduled run and manual `full` runs include checkout and renew tests.
Push, pull request and manual `smoke` runs cover pages, form validation and cart/checkout.

## Checkout
Every run that includes the cart test (push, pull request, daily, manual, local) clicks "Proceed to Pay".
This creates a **pending order** on the live shop; `npm run finder` runs twice, so 2 per run. No payment details are entered.
If the test could not finish it is under **Skipped** in the report.
Stop before creating an order (PowerShell): `$env:CHECKOUT_OPEN_GATEWAY="false"`.
Turn it back on: `Remove-Item Env:CHECKOUT_OPEN_GATEWAY`.
Customer details and selectors are at the top of `tests/cart.spec.ts`.
Debug one step at a time: `npx playwright test tests/cart.spec.ts --debug`.

## Screenshots
Open the Playwright report (`npx playwright show-report`, or the dashboard link) and click a test.
Page, form and cart tests attach screenshots whether they pass or fail.
Build 1 is saved separately (`playwright-report-build1/`, artifact `build1-report-<site>`).

## Form checks
Only validation shown before Submit can be checked. Anything else is listed as `NOT DETECTED` in the
test's "validation results" attachment; if nothing can be checked the test shows as skipped.
Set `STRICT_VALIDATION=1` to fail on `NOT DETECTED`.

## Frequent checks
- **GitHub, every 5 minutes** (the shortest GitHub allows; runs can be late or dropped):
  add repository variable `MONITOR` = `true`. Remove it to stop. On a private repo this uses many Actions minutes.
- **Your PC, every few seconds or minutes:** `npm run monitor` (60s pause) or `node scripts/monitor.js 30`.
