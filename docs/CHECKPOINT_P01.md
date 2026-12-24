# Master Checkpoint — P00 + P01 (24 Dec 2026)

## What works now (really runs)
- A new Node and SQLite backend is running. Tests: 12 pass, 0 fail (`npm test`).
- Host code login with scrypt, rate limiting, HttpOnly sessions, CSRF protection and roles.
- One booking form, with the source chosen last:
  - Direct, Agoda or Airbnb; Booking.com is refused.
  - Direct bookings get charges; OTA bookings follow the source policy.
  - Creating a booking produces an INV serial.
- KK dual-key night locking is guaranteed by the database and was tested with concurrent requests.
- Editing a booking is protected by a version check; cancel, no-show, maintenance blocks and the calendar grid all work.
- The personal guest link stays the same on re-send, and can be revoked or reissued.
  - The prefilled WhatsApp message contains no QR and no secrets.
- The guest projection leaks no OTA internals. It includes arrival details, house rules and a room-correct gallery.
- Brand assets and real photos are copied with SHA-256 checksums (248 rows), and the missing items are recorded.

## Simulated / not yet built
- No UI pages yet (`public/host.html` and `public/guest.html` are placeholders). Next is P02 UI.
- Not yet built: payments, PDFs, checkout and refund, housekeeping, finance (P03–P06).

## Files
- `src/*`, `db/schema.sql`, `content/*`, `assets/*`, `scripts/*`, `tests/api.test.js`
- `docs/P00_SOURCE_BRAND_INVENTORY.md`, `ASSET_MANIFEST.csv`, `ARCHITECTURE.md`, `API.md`, `PERMISSIONS.md`, `FLOWCHARTS.md` (+ `diagrams/*.svg`), `TEST_PLAN.md`

## Blocking decisions (owner)
1. Staging host: Render, Railway, Fly.io or a VPS (it needs a Node process and a disk).
2. Whether Airbnb/Agoda off-platform deposits are allowed (per source). The default is OFF.

## Next prompt
"Continue P02 UI: host Today/Bookings/Calendar plus the one-form booking, and the guest portal with arrival, house rules and Gallery lightbox; take screenshots at 320–1440."
