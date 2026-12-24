# SafeHauss ONE — start here (staging, demo data only)

- **App (host):** https://stixelstudio.github.io/safehauss-one/
- **Guest/housekeeping links:** created inside the app (`…/guest.html#/g/…`, `…/hk.html#/hk/…`).
- **Backend:** Google Apps Script web app + data in Google Drive › SAFEHAUSS_ONE_V9.1. One-time setup: [docs/DEPLOY_PAGES_APPS_SCRIPT.md](docs/DEPLOY_PAGES_APPS_SCRIPT.md).
- **Updates:** push to `main` → GitHub Actions tests, builds and publishes (Pages + backend bundle). No re-pasting in Apps Script.
- **Test checklist:** Google Sheet "SafeHauss ONE — Senarai Semak Ujian (Staging)" in Drive › SAFEHAUSS_ONE_V9.1 › 07 Reports & Audit (also docs/TEST_CHECKLIST.md).
- **Local development:** `npm start` (Node server + SQLite) or `npm run gas:local` (GitHub Pages + Apps Script emulator).

Never enter real guests, bank details or door codes in staging.
