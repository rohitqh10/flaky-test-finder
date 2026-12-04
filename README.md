# Flaky Test Finder (Playwright + TypeScript)

![CI/CD](https://github.com/rohitqh10/flaky-test-finder/actions/workflows/ci.yml/badge.svg)

Runs Playwright tests twice, finds tests that pass once and fail once (flaky),
optionally asks Groq AI why, and quarantines them (`quarantine.json`).

## Run on your PC
```
npm install
npm run finder
```
Optional (PowerShell, never commit these):
```
$env:GROQ_API_KEY="..."   # AI explanation
$env:RENEW_KEY="..."      # enables the renew test
```

## CI/CD pipeline (GitHub Actions)
Plan -> Build and quality checks -> Test (one job per website) -> Report and quality gate -> Deploy dashboard

- Secrets: `GROQ_API_KEY`, `RENEW_KEY`
- Variable `DEPLOY_PAGES=true` publishes the dashboard to GitHub Pages (optional)
- Scheduled runs (daily) and manual `full` runs include checkout and renew tests
