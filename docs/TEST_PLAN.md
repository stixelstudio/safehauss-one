# Acceptance test register (masterlist §20)

**Run:** `npm test` (real HTTP server + temp SQLite).
**Last run:** 24 Dec 2026 — API **51/51 pass** (`npm test`: `api` + `payments` + `refunds` + `finance` + `ops` + `drive` + `qa`; every suite ends with an independent books check); browser **97/97 checks pass** (`tests/ui.e2e.js`, Chromium; `docs/screenshots/ui-results.json`).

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
| F01 | **Pass** (API) | Airbnb gross 350 − fee 15 = net 335 → ONE bank-in RM335 + one RV; revenue counted once at gross, fee shown as cost; no fee cash-out row; guest sees nothing |
| F02 | **Pass** (API) | Aggregated Agoda payout, partial credits allocated line by line; duplicate bank ref 409; short/over → held until a reason is written; lines then balance to the bank |
| F03 | **Pass** (API+UI) | Owner (60% net of fees) and host (RM20 × eligible booking) separate payees/agreements; draft → approve → transfer; OS/HC + PC + PV each; unpaid OTA excluded with reason; overlapping settlement refused |
| F04 | **Pass** (API+UI) | Cleaner, laundry, toiletries (split 2 properties), AC service: own category/property; receipt required before paid; PV only after paid; duplicate warning |
| F05 | **Pass** (API+UI) | Bill unpaid → no PV; cash reimbursement → PV; void only before payment; supplier refund → RV |
| F06 | **Pass** (API+UI) | Housekeeping marks Low/Empty from the task link (own property only, no money) → shopping list → purchase with real receipt restocks + one expense/PV; retry does not buy twice |
| OPS-M | **Pass** (API+UI) | Suggested maintenance schedule (labelled suggestion); done with invoice → bill + next due; unsafe → unit blocked incl. shared KK rooms; block refused over a booked guest; release reopens |
| OPS-T | **Pass** (API+UI) | Standard cleaning/laundry rate → ONE payable cost per turnover on task done (no PV until paid); never charged to guest; cost per turnover report |
| OPS-R | **Pass** (API+UI) | Occupancy per unit (shared resources), deposit ageing, OTA not in payout, maintenance, stock; 5 CSV exports audited; accountant read-only |
| OPS-FIL | **Pass** (API+UI) | Staging filing adapter: masterlist folder plan, `date_serial_property_purpose_amount.pdf`, no PII/account in names, sha256 + 0600, idempotent; labelled NOT Google Drive |
| OPS-DRV | **Pass** (API, mock bridge) | Drive bridge: refused until configured; wrong secret / HTML sign-in page → clear error, nothing marked filed; signed upload under `_STAGING/03 Finance Documents/YYYY/…`, checksum verified, second run uploads nothing; secret never in audit. **Not yet run against real Google Drive** |
| OPS-FOS | **Pass** (API+UI) | Finance OS journal export: every journal balances, unique keys, OTA gross/fee/receivable, deposit = liability, entity UNCONFIRMED, CSV debits = credits; nothing written to any Finance OS |
| F07 | **Pass** (API+UI) | Period report: cash in/out equals ledger; result = gross − fees + adj + retained − expenses − owner − host; CSV export (accountant can export, cannot write or reveal bank) |
| D01 | **Pass** | Unique `SH-XX-YYYY-0001` serials incl. OS/HC/PC/CN; guest downloads own docs only, never RV/PV; payee docs show masked account; samples in `docs/samples/` |
| D02 | **Pass** (API) | Wrong payment reversed: opposite entry, original docs void, credit note to guest, balance due again; once only (409), idempotent replay; same ref reusable after reversal |
| S01 | **Pass** | Wrong code 401; 6th failure 429; CSRF required; host code not in any public file |
| S02 | **Pass** | Guest has no host API; random token 404; accountant write/refund 403; guest token ≠ task token (both 404 cross-use) |
| S03 | **Pass** | Scan of every public page/script/asset/content file: no secrets, host code, trackers, third-party scripts, query-string codes, admin/QR/plate/face media names or secret fields; CSP + no-referrer + noindex + nosniff + no-store checked; path traversal (6 variants) refused |
| S04 | **Pass** (UI) | Booking made on device 1 appears on device 2 (separate browser context, fresh login). Only the EN/BM choice is kept in the browser |
| S05 | **Pass** | `npm run backup` → `npm run restore` into a new place: sha256 of DB + every upload, same record counts, same cash, books check OK; restored app logs in, opens PDFs, uploads and encrypted bank details; overwrite refused; tampered file detected (`docs/screenshots/backup-drill.txt`). Legacy system untouched |
| UX01 | **Pass** | No horizontal scroll host + guest at 1440/1024/768/430/390/375/320 portrait and 844×390 / 1024×768 landscape. axe-core WCAG 2.1 A/AA: 0 issues on 10 screens (host login, Today, Bookings, Calendar, Finance, Ops, New booking; guest EN + BM; housekeeping). axe cannot judge contrast over photos — a manual look is still needed |
| UX02 | Partial | Scripted booking fill+create 0.4 s, arrival save 0.1 s (machine time, not human). Real user timing pending |
| UX03 | N/A (owner) | Owner decided the previous design is not to be used (24 Dec). Brand logo/colours come from the brand assets inventory (P00) |
| QA-BOOKS | **Pass** | `src/integrity.js` re-computes from raw tables after every test suite and on the E2E database: reversal pairs, no duplicate bank ref/idempotency, guest payments fully allocated, no charge overpaid, deposit never negative, deductions ≤ held, unique + gap-free serials, voucher amounts = bank amounts, one RV/PV per bank movement, linked expense/settlement/payout/refund amounts agree. Found and fixed: partial payout RV lines did not add up to its total |
| QA-ROLE | **Pass** | All 95 routes generated from the server: no session → 401 (every host route); accountant → 403 on every write; missing CSRF → 403 on every write; random guest/task tokens → 404 |
| QA-FUZZ | **Pass** | 10 hostile/malformed bodies × every write route (missing and real ids): never 500. Found and fixed: non-object JSON and missing/odd ids caused 500s on 8 routes |
| QA-TIME | **Pass** | Code release: pending (not ready) → authorized (before 12:00) → released 12:00 → expired at checkout; housekeeping link expires; expired/logged-out sessions refused |
| QA-XSS | **Pass** (UI) | Hostile guest name renders as text on host and guest pages; no script runs |
| QA-REAL | Not Run | Review with the actual host and a real guest/housekeeper (masterlist P07) — needs you; measured human task times (UX02) come from that session |
| MIG01 | Blocked | Only after explicit approval (P09) |

No UX score is claimed yet.
