# Acceptance test register (masterlist §20)

**Run:** `npm test` (real HTTP server + temp SQLite).
**Last run:** 24 Dec 2026, **12 automated tests, 12 pass** (`tests/api.test.js`).

**Status values:**
- **Pass** = automated test passes now.
- **Partial** = backend part passes; UI or later-phase part still to do.
- **Not Run** = feature is not built yet.
- **Blocked** = waiting on an owner decision or asset.

| ID | Status | Evidence / note |
|---|---|---|
| B01 | **Pass** (API) | RM450 due, E.164 phone, 256-bit link, wa.me text without QR or booking id, SH-INV-YYYY-0001 |
| B02 | **Pass** (API) | Raw guest JSON has no 35000 / internal / platform ref / commission / payout; only a deposit line |
| B03 | **Pass** (API) | Agoda with gate off → RM0, `not_required`, no INV; extras → 422; Booking.com refused |
| B04 | **Pass** (API) | Car needs a plate; e-hailing drops car fields; driver defaults to the guest; rules time recorded |
| B05 | **Pass** | Room1 vs Entire → 409; Room2 OK; back-to-back OK; 5 parallel Entire → exactly 1 |
| B06 | **Pass** (API) | Date edit keeps the link; stale version → 409; maintenance block → 409 with reason; cancel frees nights. No-show endpoint exists, but no test yet |
| B07 | **Pass** | Re-send gives the same link (by id and by ref); revoke → 404; reissue → new working link |
| G01 | Not Run | Guest UI (P02 next) |
| G02 | **Pass** (API) | Room1 → only `Memg7IbnD4U` and no Room2 photos; Room2 → `h_rmujLgfPs`; Entire → both, labelled; every file exists |
| G03 | **Pass** (API) | Kajang: no tour category, ≥50 real photos, no admin, secret or wifi fields |
| G04 | Not Run | Lightbox UI (P02) |
| G05–G06 | Not Run | Guides UI + secret release (P02/P03) |
| A01–A03 | Not Run | P03/P04 |
| P01–P04 | Not Run | P03 (schema has unique bank-ref + idempotency in place) |
| H01–H05 | Not Run | P04 |
| R01–R06 | Not Run | P04 |
| F01–F07 | Not Run | P05/P06 |
| D01–D02 | Partial | INV serial + idempotent issue done; PDFs in P03 |
| S01 | **Pass** | Wrong code 401; 6th failure 429; CSRF required; host code not in any public file |
| S02 | **Pass** (partial) | Guest has no host API; random token 404; accountant write 403. Housekeeping part in P04 |
| S03 | Partial | CSP, no-referrer, no-store and noindex headers tested; full asset scan in P07 |
| S04 | Pass by design | Server DB persistence (no localStorage); two-device UI check in P07 |
| S05 | Not Run | Backup/restore drill (P07). The legacy system is untouched (nothing written) |
| UX01–UX03 | Not Run | Screenshots 320–1440 in P02/P07 |
| MIG01 | Blocked | Only after explicit approval (P09) |

No UX score is claimed yet.
