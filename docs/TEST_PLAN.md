# Acceptance test register (masterlist §20)

**Run:** `npm test` (real HTTP server + temp SQLite).
**Last run:** 24 Dec 2026 — API **31/31 pass** (`npm test`: `api` + `payments` + `refunds`); browser **58/58 checks pass** (`tests/ui.e2e.js`, Chromium; `docs/screenshots/ui-results.json`).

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
| B04 | **Pass** (API+UI) | Car needs a plate; e-hailing drops car fields; driver defaults to the guest; rules time recorded |
| B05 | **Pass** | Room1 vs Entire → 409; Room2 OK; back-to-back OK; 5 parallel Entire → exactly 1 |
| B06 | **Pass** (API) | Date edit keeps the link; stale version → 409; maintenance block → 409 with reason; cancel frees nights. No-show endpoint exists, but no test yet |
| B07 | **Pass** | Re-send gives the same link (by id and by ref); revoke → 404; reissue → new working link |
| G01 | **Pass** | No login; next action = arrival; EN/BM toggle (screenshots guest-top-*) |
| G02 | **Pass** (API) | Room1 → only `Memg7IbnD4U` and no Room2 photos; Room2 → `h_rmujLgfPs`; Entire → both, labelled; every file exists |
| G03 | **Pass** (API) | Kajang: no tour category, ≥50 real photos, no admin, secret or wifi fields |
| G04 | **Pass** (partial) | Keyboard →, swipe, Esc, thumbnails; no iframe until Play. Slow-network throttling not yet run; YouTube host blocked in sandbox so embed playback itself not verified |
| G05 | Partial | Guides readable any time; no codes in content. Secret release = P03 |
| G06 | **Pass** (UI) | Kajang car/e-hailing quick + step guides, KK steps; all guide photos load. Verification holds (M2–M7) still open |
| A01 | **Pass** (API+UI) | Codes hidden until arrival + rules + paid + 12:00 MYT; early release needs reason (audited); expired after checkout; KK Room 1 sees only Room 1 PIN; audit never stores code values |
| A02 | **Pass** (API+UI) | Kajang Visitor QR = real uploaded image (no generated QR), own booking only, car only, refused for KK |
| A03 | **Pass** (API+UI) | Checklist + key photo (or reason); codes revoked; link kept for docs/refund; re-submit harmless |
| P01 | **Pass** (API+UI) | Proof ≠ money: under review, no OR/DR/RV, no transaction |
| P02 | **Pass** (API+UI) | RM450 → OR RM350 + DR RM100 + one RV RM450; deposit held RM100; bank details/QR hidden once paid |
| P03 | **Pass** (API) | Partial → balance; overpay → credit; duplicate bank ref 409; same image re-used → held; correction reason shown to guest |
| P04 | **Pass** (API) | 4 concurrent approvals (2 same key) → 1 transaction, 1 OR, 1 RV |
| H01 | **Pass** (API+UI) | Task created at checkout; housekeeping page has no guest name/phone/bank/amounts; account masked to guest |
| H02 | **Pass** (API) | Guest's own DuitNow QR accepted; host's QR refused; host verifies payee; QR private |
| H03 | **Pass** (API) | Missing details → checkout still recorded, `awaiting_details` later; no deposit → no refund section |
| H04 | **Pass** (API+UI) | All OK or issues with category + description + photo; no deduction route on task link; cannot overwrite |
| H05 | **Pass** (API+UI) | Inspection passed → refund proceeds while cleaning pending; unit ready only after cleaning + laundry |
| R01 | **Pass** (API+UI) | RM100 no damage → RM100; RF + DS + PV only after confirmed transfer; no full account in guest docs |
| R02 | **Pass** (API+UI) | RM100 − RM10 − RM10 = RM80; DS itemised; evidence visible to guest; PV RM80 |
| R03 | **Pass** (API) | RM100 justified → zero: DS only, no RF/PV/transfer |
| R04 | **Pass** (API) | Deductions > held → 422, nothing saved |
| R05 | **Pass** (API) | Changed recipient → re-verify; failed transfer → no docs, retry OK; dispute → re-decide (history kept) |
| R06 | **Pass** (API) | 4 concurrent confirms → 1 transfer, 1 PV; overpayment returned with deposit; liability 0, credit 0 |
| F01–F07 | Not Run | P05/P06 |
| D01 | **Pass** | Unique `SH-XX-YYYY-0001` serials; guest downloads own INV/OR/DR only, never RV or another booking; samples in `docs/samples/` |
| D02 | Partial | Void/credit-note flow in P05 |
| S01 | **Pass** | Wrong code 401; 6th failure 429; CSRF required; host code not in any public file |
| S02 | **Pass** | Guest has no host API; random token 404; accountant write/refund 403; guest token ≠ task token (both 404 cross-use) |
| S03 | Partial | CSP, no-referrer, no-store and noindex headers tested; full asset scan in P07 |
| S04 | Pass by design | Server DB persistence (no localStorage); two-device UI check in P07 |
| S05 | Not Run | Backup/restore drill (P07). The legacy system is untouched (nothing written) |
| UX01 | **Pass** (portrait) | No horizontal scroll host + guest at 1440/1024/768/390/375/320; landscape + 430 not yet |
| UX02 | Partial | Scripted booking fill+create 0.4 s, arrival save 0.1 s (machine time, not human). Real user timing pending |
| UX03 | Not Run | Side-by-side with legacy in P07 |
| MIG01 | Blocked | Only after explicit approval (P09) |

No UX score is claimed yet.
