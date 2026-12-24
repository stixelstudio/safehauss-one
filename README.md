# SafeHauss ONE (V9.1) — staging

**One booking. One link. One journey.**

This is a new, separate system. The legacy SafeHauss site, Sheet and Apps Script are not touched. Only the brand (logo, colours, font) and the verified property content and real photos were copied, read-only. Those copies are listed in `docs/ASSET_MANIFEST.csv` with SHA-256.

## Run locally

Requires Node.js 22.5 or newer. There is no `npm install` yet: there are no dependencies.

```bash
cp env.example .env        # set APP_SECRET (32+ chars)
export $(grep -v '^#' .env | xargs)
npm run seed:demo          # prints the host code ONCE + demo guest links
npm start                  # http://localhost:8787/host
npm test                   # acceptance tests
```

## Layout

| Path | What |
|---|---|
| `src/core.js` | Config, DB, crypto, money and time helpers, audit |
| `src/auth.js` | Host code (scrypt), rate limit, sessions, roles |
| `src/bookings.js` | Unified booking, dual-key night locks, link, blocks, calendar |
| `src/guest.js` | Guest projection (allow-list), arrival, gallery |
| `src/documents.js` | Serial numbering and document register |
| `src/server.js` | HTTP routes and security headers |
| `db/schema.sql` | Full schema, P02–P06 |
| `content/` | Property content, gallery and videos (data from the legacy site; secrets removed) |
| `assets/` | Logo, fonts, real photos and guide photos (original derivatives) |
| `docs/` | P00 inventory, architecture, API, permissions, flowcharts and ERD, test plan, checkpoints |

## Safety

- **Staging:** `STAGING=1` labels documents as staging.
- **Demo data:** demo guests are named "Demo …", and no real money or messages are used.
- **WhatsApp:** messages open only as a prefilled `wa.me` link. Nothing is sent automatically.
- **OTA deposits:** off-platform collection for Agoda and Airbnb is **off** until the platform policy is verified (see `source_policies`).
