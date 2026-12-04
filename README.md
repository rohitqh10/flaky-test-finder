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
- `tests/pages.spec.ts` - list of websites and pages (edit `SITES` to add pages)
  - QuickHeal India: Home, Product renew, Offline renewal, Installer
  - QuickHeal Global / US: Home
  - Seqrite: Home, Contact sales, EPP Cloud demo, Product installer
  - Guardian: Home, Renew, Setup, Update
  - Foundation: Home | Academy: Home, Enquiry form, Contact us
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
Scheduled runs (daily) and manual `full` runs include checkout and renew tests.
