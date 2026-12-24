# P01 — Architecture (SafeHauss V9.1 ONE)

## Stack and why

| Layer | Choice | Why |
|---|---|---|
| Runtime | Node.js ≥ 22.5, `node:http`, no framework | One small dependency-free server that is easy to host anywhere and easy to audit |
| Database | SQLite via built-in `node:sqlite`, WAL, foreign keys | Real ACID transactions (unlike Sheets), a single file that is easy to back up, and DB-level uniqueness for double-booking and duplicate payments. The data layer is plain SQL, so it can later move to Postgres if more than one server is needed |
| UI | Vanilla HTML/CSS/JS, mobile-first, legacy brand tokens | No build step; a fast first paint on phones; strict CSP (`script-src 'self'`) |
| PDF | `pdfkit` (pure JS), English A4 (P03) | Text-based PDFs that machines can read; no headless browser needed on the server |
| Files | Private directory adapter, served only through checks (P03) | No public links. P06 added a staging filing adapter (private folder); a real Google Drive adapter needs an approved folder + credentials |
| Tests | `node:test` + real HTTP + temp DB; Playwright screenshots (P07) | Repeatable acceptance IDs from §20 |

**Why not Apps Script + Sheets:** it offers no transactions or row locks across sheets, has quotas, and cannot enforce uniqueness (double booking, duplicate RV). The masterlist prefers a transactional store.

## Key safety mechanisms

- **Double booking:** table `resource_nights` has `PRIMARY KEY(resource_id, night)`. KK Entire Home writes nights for **both** `res-kk-r1` and `res-kk-r2`. Two concurrent requests cannot both commit (tested: 5 in parallel → exactly 1). The checkout day is not a night, so back-to-back stays are allowed.
- **Writes:** every write runs in `BEGIN IMMEDIATE` (a serialised writer).
- **Stale edits:** the `version` column gives optimistic locking (409 `stale`).
- **Retries:** an `Idempotency-Key` header stores the first response and replays it.
- **Money:**
  - Stored as integer sen.
  - Charges (what the guest owes) are kept apart from transactions (real cash) and allocations.
  - A proof upload never changes money.
  - A partial unique index on `transactions(bank_ref)` blocks duplicate posting.
- **Guest link:**
  - A 256-bit random token.
  - Lookup is by HMAC hash.
  - It is also stored AES-256-GCM encrypted, so a normal re-send gives the same link.
  - Revoke or reissue is deliberate and audited.
  - The booking ID is never used for authorisation.
- **Guest projection:** built from an allow-list. It has no `internal_value`, no platform ref, no fees or payouts (test B02 greps the raw JSON).
- **Host code:**
  - scrypt (N=2^15), per-user salt, constant-time compare.
  - Rate limits: 5 failures per IP and 30 globally per 15 minutes.
  - Server session: HttpOnly, SameSite=Strict cookie (Secure on HTTPS), CSRF header on writes, 12-hour expiry.
  - Roles: host, admin, accountant.
- **Headers:**
  - CSP (self only; YouTube via `youtube-nocookie` frames).
  - `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
  - `no-store` on the API and guest pages; `noindex` on guest pages.
  - Tokens are redacted from logs.
- **Secrets:** Wi-Fi passwords, mailbox ID/PIN, bay numbers and the door PIN live only in `property_secrets` (encrypted), are released by policy (P03), and are never kept in source, content JSON or tests.

## Deployment (staging; not production)

**Current staging: GitHub Pages + Google Apps Script** (no server to rent). See docs/DEPLOY_PAGES_APPS_SCRIPT.md.

```
Phone / laptop ──HTTPS──▶ GitHub Pages (host.html, guest.html, hk.html, assets, backend bundle)
      │  one POST per action (text/plain JSON envelope; no cookies)
      ▼
Apps Script web app (gas/Code.gs, pasted once) ── loads backend/manifest.json + parts from Pages (sha256-checked, cached)
      │  script lock → load SQLite file from Drive → src/router.js (same code as Node) → save if changed
      ▼
Google Drive › SAFEHAUSS_ONE_V9.1 (database, private uploads, filed PDFs, daily backups)
```

- **Same business code.** `src/router.js` is transport-agnostic; `src/platform.js` is the only seam. Node: disk + `node:sqlite` (`src/platform-node.js`). Apps Script: Drive + sql.js (`gas/platform-gas.js`).
- **Bundle.** `gas/build.js` replaces Node built-ins with `gas/shims/` (crypto on audited `@noble/*` with SecureRandom from `Utilities.getUuid`; `Buffer`; `URLSearchParams`). sql.js (SQLite compiled to JS) is patched to start synchronously, because Apps Script handlers cannot await.
- **PDF.** Rendered as HTML (`gas/pdf.js`) and converted by Apps Script's HTML→PDF.
- **Sessions.** Apps Script cannot set cookies. The session id comes back in the response envelope and is kept in localStorage. It stays valid until sign-out or a host code change (owner decision) and is cleared on sign-out. CSRF is still required for writes.
- **Rate limit.** No client IP is available, so failures are counted per tab id, and the global limit still applies.
- **Tests.** `tests/gas.test.js` runs the built bundle in `gas/emulator.js`: a bare V8 context per request, with in-memory Drive, Properties, Cache and Lock. `scripts/gas-local.js` serves Pages plus the emulator, so `tests/ui.e2e.js` runs unchanged against it.

**Alternative: a Node host with a persistent disk** (Render, Railway, Fly.io with a volume, or a VPS with Caddy):

1. Set `APP_SECRET`, `PUBLIC_BASE_URL` (https) and `STAGING=1`.
2. Run `npm run seed:demo` once.
3. Run `npm start`.

**Backup:** `npm run backup -- <folder>` writes a consistent DB snapshot (safe while running), every upload and a checksum manifest. `npm run restore -- <backup> <new-db> <new-files-dir>` restores into NEW locations only and proves the copy (checksums, counts, cash, books check). `npm run verify:books -- <db>` re-checks the books at any time. See docs/BACKUP_RESTORE.md.

## Phases status

| Phase | Status |
|---|---|
| P00 | ✅ Inventory, manifest and missing register |
| P01 | ✅ Architecture, schema, API core, permissions, flowcharts, tests running |
| P02 | ✅ Host Today/Bookings/Calendar + one-form booking; guest portal + Gallery (see CHECKPOINT_P02) |
| P03 | ✅ | Payment Centre, OR/DR/RV PDFs, access release, Visitor QR (CHECKPOINT_P03) |
| P04 | ✅ | Checkout, housekeeping link, inspection, deductions, refund RF/DS/PV (CHECKPOINT_P04) |
| P05 | ✅ | Finance Centre: payouts, money out, owner/host settlements, reversal + CN, ledger, report (CHECKPOINT_P05) |
| P06 | ✅ | Operations: stock + shopping, maintenance + unit block, turnover rates/cost, ops reports, filing adapter (staging), Finance OS export (CHECKPOINT_P06) |
| P07 | ✅ | QA: books integrity checker, backup/restore drill, role/CSRF matrix, fuzz, time rules, public scan, axe a11y, XSS, two devices (CHECKPOINT_P07) |
| P08 | ⏳ |
| P09 | 🔒 Only with your explicit approval |
