# Flaky Test Finder (Playwright + TypeScript)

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

## CI/CD (GitHub Actions)
`.github/workflows/ci.yml` runs: Build -> Test -> Deploy report.
Secrets: `GROQ_API_KEY`, `RENEW_KEY`. Variable: `DEPLOY_PAGES=true` (optional, publishes the report to GitHub Pages).
