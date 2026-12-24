# SafeHauss ONE — start here (staging test, demo data only)

When this codespace starts, the app starts **by itself**:
- **Host code:** open `data/HOST_CODE.txt` in the file list. It is created once, private to this codespace, and never in git.
- **Links:** open `data/STAGING_LINKS.md`. The host app is at `https://<this-codespace>-8790.app.github.dev/host`. The **Ports** tab also shows the link.
- **Port 8790** is set to **Public** automatically, so guest links open on a phone. If a phone asks for a GitHub login, go to the Ports tab, right-click 8790, then choose Port Visibility › Public.
- **Restart the app:** `bash scripts/staging-start.sh --background`. The server log is `data/server.log`.
- **Test checklist:** the Google Sheet "SafeHauss ONE — Senarai Semak Ujian (Staging)" in Drive › SAFEHAUSS_ONE_V9.1 › 07 Reports & Audit.
- **Keep data before deleting the codespace:** `npm run backup -- backups`.

Never enter real guests, bank details or door codes here.
