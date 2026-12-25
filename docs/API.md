# API (v1, staging)

All JSON. Host routes need the `sh_host` session cookie. Writes also need `X-CSRF: <csrf>` (from login or `/me`), and may send `Idempotency-Key`. Errors look like `{ error, code?, details? }`.

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/api/host/login` `{code}` | anyone | Verify host code; sets cookie; 401 for a wrong code, 429 when rate limited |
| POST | `/api/host/logout` | host | Revoke session |
| GET | `/api/host/me` | host | Name, role, csrf |
| GET | `/api/host/units` | host | Units and source policies (for the form) |
| GET | `/api/host/bookings?from&to&property&q` | host / accountant | List |
| POST | `/api/host/bookings` | host | **Unified create** (see below) → booking, money, share `{link,text,whatsapp}`, invoice serial, flags |
| GET | `/api/host/bookings/:id-or-ref` | host / accountant | Host view (includes internal value) |
| POST | `/api/host/bookings/:id/stay` `{checkin_date, checkout_date, times, unit_id, pax, version}` | host | Edit with conflict check; the link is unchanged |
| POST | `/api/host/bookings/:id/cancel` or `/no_show` | host | Frees nights; access revoked |
| GET | `/api/host/bookings/:id/share` | host | The same link and WhatsApp text every time |
| POST | `/api/host/bookings/:id/link/revoke` or `/reissue` | host | Deliberate rotation |
| POST | `/api/host/blocks` `{unit_id, from_date, to_date, reason}` | host | Maintenance block (locks nights) |
| POST | `/api/host/blocks/:id/release` | host | Release block |
| GET | `/api/host/calendar?from&to&property` | host | Resource × night grid |
| GET | `/api/g/:token` | guest link | Guest projection: booking, payable lines, next action, documents, content, gallery |
| POST | `/api/g/:token/arrival` | guest link | Transport, ETA (or "unsure"), car fields only for a car, rules agreement |
| GET | `/api/health` | anyone | Schema version, staging flag |

**Create booking body:**

```json
{
  "unit_id": "kj-entire|kk-room1|kk-room2|kk-entire",
  "checkin_date": "YYYY-MM-DD",
  "checkout_date": "YYYY-MM-DD",
  "checkin_time": "15:00",
  "checkout_time": "11:00",
  "pax": 2,
  "guest_name": "...",
  "guest_phone": "012-...",
  "guest_email": "optional",
  "internal_value": "350",
  "accommodation_due": "(direct; default = internal_value)",
  "deposit": "100 (default from property)",
  "extras": [{"description": "Early check-in", "amount": "30"}],
  "source": "direct|agoda|airbnb",
  "platform_ref": "optional",
  "remarks": "optional"
}
```

For Agoda or Airbnb, the accommodation charge is never created. The deposit and extras exist only if `source_policies.allow_offplatform = 1` for that property. Booking.com is refused for new bookings.

**Next in P03–P06:**

- payment proof upload and review;
- approve and record (one transaction → OR/DR + one RV);
- secrets release;
- visitor QR upload;
- checkout and refund destination;
- housekeeping task link;
- inspection, deductions and refund confirmation;
- payouts, settlements, expenses, stock and maintenance;
- reports;
- PDF download.

## P03 — Payment Centre, documents, access (added 24 Dec 2026)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/host/proofs` | payment.review | Proofs awaiting review (`under_review`, `duplicate_hold`) with expected open lines |
| POST | `/api/host/proofs/:id/approve` | payment.review | `{amount, bank_ref, received_date, method}` → ONE transaction, allocations (accommodation → extras → deposit → overpayment), OR + DR (guest) + ONE RV (internal). Idempotent (proof state + `Idempotency-Key`); duplicate `bank_ref` → 409 `duplicate_ref` |
| POST | `/api/host/proofs/:id/reject` | payment.review | `{kind: reject\|correction, reason}`; reason shown to guest |
| GET | `/api/host/files/:id` | booking.read | Private file stream (`no-store`) |
| GET | `/api/host/docs/:serial.pdf` | booking.read | English A4 PDF (STAGING-marked on staging) |
| GET/POST | `/api/host/properties/:pid/receiving` | settings.read / ops.write | Bank, holder, account, DuitNow QR (encrypted at rest; audit logs last 4 digits only) |
| GET/POST | `/api/host/properties/:pid/secrets` | ops.write | Access codes (encrypted; values never logged) |
| POST | `/api/host/bookings/:id/access/release\|revoke` | booking.write | Early release needs a reason (audited) |
| POST | `/api/host/bookings/:id/visitor-qr` | booking.write | Kajang only: upload the management-issued Visitor QR |
| POST | `/api/g/:token/proofs` | guest token | `{file, amount, ref?, date?}`; only while something is due; max 10/booking; type sniffed from bytes, JPEG EXIF stripped, max 6 MB |
| GET | `/api/g/:token/file/payqr` | guest token | Host QR, only while amount is due |
| GET | `/api/g/:token/file/visitor-qr` | guest token | Own booking only; not after checkout |
| GET | `/api/g/:token/docs/:serial.pdf` | guest token | Own guest-audience documents only (never RV) |

Access release policy: arrival form + rules agreed, nothing owed, and from `properties.release_time` (default 12:00 MYT) on check-in day until check-out time. Revoked/expired → no values returned.

## P04 — Checkout, housekeeping, deposit refund (added 24 Dec 2026)

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/api/g/:token/checkout` | guest token | `{checklist{…all true}, key_photo \| exception_note, refund?}`. Records departure even without refund details; revokes access codes; keeps link for docs/refund; creates inspection + cleaning + laundry tasks and a 72 h housekeeping link |
| POST | `/api/g/:token/refund-destination` | guest token | `{kind: bank, bank_name, holder, account}` or `{kind: duitnow_qr, holder, qr}`. Own QR only (host QR refused). A change after verification needs re-verification (audited) |
| POST | `/api/g/:token/refund/review` | guest token | Guest asks for a review of deductions (before transfer) |
| GET | `/api/g/:token/evidence/:fileId` | guest token | Only photos attached to an approved deduction on that booking |
| POST | `/api/host/bookings/:id/checkout` | booking.write | Manual checkout, reason required (audited) |
| POST | `/api/host/bookings/:id/hk-link` | ops.write | Housekeeping link + WhatsApp text (`renew` to rotate) |
| POST | `/api/host/bookings/:id/inspection` · `/task/(cleaning\|laundry)` | ops.write | Host inspects directly (actor recorded; host may skip a photo with a reason) |
| POST | `/api/host/bookings/:id/refund/decide` | refund.decide | `{deductions:[{reason, amount, finding_id \| evidence}]}` — evidence required; total ≤ deposit held (422 `exceeds_deposit`); zero refund → DS only |
| GET | `/api/host/bookings/:id/refund/reveal` | refund.confirm | Full account / guest QR (every view audited) |
| POST | `/api/host/bookings/:id/refund/verify` | refund.confirm | Host confirms recipient name in bank app |
| POST | `/api/host/bookings/:id/refund/confirm` | refund.confirm | `{bank_ref, transferred_date, proof?}` → ONE out transaction, RF + DS (guest) + PV (internal). Idempotent; once only |
| POST | `/api/host/bookings/:id/refund/fail` | refund.confirm | Failed transfer: no RF/PV; optional `reverify` |
| GET | `/api/hk/:token` · POST `/inspection` · `/task/:kind` | task link | No guest contact, bank or amounts; cannot deduct |

Refund status: `awaiting_inspection → (decide) → awaiting_details | under_review (verify) | ready → transferred`, or `zero`, `failed`, `disputed`. Unit is "ready" only when inspection passed/reviewed AND cleaning AND laundry are done AND no active block.

## P05 — Finance Centre (added 24 Dec 2026)

All under `/api/host/finance`. Read = `finance.read` (host, admin, accountant). Write = `finance.write` (host, admin). Money is entered as RM strings, stored in sen.

| Method | Path | Notes |
|---|---|---|
| GET | `/summary?from&to&property` | Cash in/out, net cash (not profit), deposit liability, guest outstanding, OTA expected/received/holds, payables, unreconciled count |
| GET | `/meta` | Categories (money out / money in), agreement bases, payee kinds, properties |
| GET | `/ledger?from&to&property` | Every bank movement with voucher, payee, booking, reconciled flag; `duplicates` = same amount/date/direction |
| POST | `/reconcile` | `{ids, on}` tick lines seen on the bank statement |
| POST | `/transactions/:id/reverse` | `{reason}` → opposite entry, documents void, CN for guest/payee docs; linked expense/settlement/payout re-opened. Idempotent. Refund reversal not supported |
| GET/POST | `/payees` | `{kind, name, bank_name?, account?}` account encrypted, list shows `•••• last4` |
| GET | `/payees/:id/reveal` | finance.write only; audited |
| POST | `/agreements` · `/agreements/:id/end` | Owner: fixed monthly or % share; host: per completed booking, fixed monthly, or %. % base = gross / net of platform fees / net after operating costs. Overlap → 409. Optional signed copy |
| GET/POST | `/payouts` | `{platform, payout_ref, lines:[{booking_id\|ref, gross, fee, adjust}]}` expected net = Σ(gross − fee + adj); duplicate ref or booking already in a payout → 409 |
| POST | `/payouts/:id/receive` | `{amount, bank_ref, received_date}` → ONE bank-in transaction + RV; allocates to OTA receivable line by line; status expected/partial/received/unmatched |
| POST | `/payouts/:id/resolve` | `{reason}` records the difference as an adjustment line → reconciled |
| GET/POST | `/expenses` | `{category, description, amount, incurred_date, property_id \| split[], payee_id \| payee_name, file?, is_asset?, pay?}` → payable; possible duplicate → 409 `possible_duplicate` (resend with `confirm_duplicate`) |
| POST | `/expenses/:id/pay` | `{method, bank_ref, paid_date, file?}` receipt required → bank-out + PV |
| POST | `/expenses/:id/void` | `{reason}` only while unpaid |
| POST | `/receipts` | Other money in (supplier refund, other) → RV |
| GET | `/settlements` · POST `/settlements/preview` | Preview shows each booking (eligible or why excluded), totals, formula, amount |
| POST | `/settlements` → `/:id/approve` → `/:id/pay` | Draft → approved → `{bank_ref, paid_date, proof?}` → bank-out + OS (owner) or HC (host) + PC to payee + PV internal. `/:id/void` before payment |
| GET | `/report?from&to&property` · `/report.csv` | Management report (accountant to review); CSV needs `reports.export` and is audited |
| GET | `/documents` · `/files/:id` | Document list; internal receipts / agreements |

## P06 — Operations (added 24 Dec 2026)

Under `/api/host/ops`. Read = `booking.read` (reports: `finance.read`), write = `ops.write`; purchases, rates and costs also need `finance.write`; unit blocks need `booking.write`; CSV/journal exports need `reports.export` (audited).

| Method | Path | Notes |
|---|---|---|
| GET | `?property=` | Stock, shopping list (Low/Empty), maintenance, turnover rates, alerts |
| POST | `/stock` | `{property_id, name, category}` or `{items:[…]}` or `{suggested:true, property_id}` (proposed starter list; duplicates skipped) |
| POST | `/stock/levels` | `{levels:{itemId: ok\|low\|empty}}` (logged) |
| POST | `/stock/purchase` | `{item_ids, amount, file (receipt, required), shop?, paid?, method?, bank_ref?}` → ONE expense (+ PV if paid), items back to OK. Idempotent |
| POST | `/stock/:id/archive` | Remove item from the list (history kept) |
| POST | `/maintenance` | `{property_id, title, unit_id?, every_days?, next_due?, last_done?, note?}` or `{suggested:true, property_id}` |
| POST | `/maintenance/:id/done` | `{done_date, vendor?, amount?, file?, paid?, …}` → cost becomes an expense (invoice required); next due = done + interval |
| POST | `/maintenance/:id/block` · `/release` | Blocks the unit (shared resources included) with reason; 409 if a guest is booked; release reopens |
| POST | `/rates` | `{property_id, kind: cleaning\|laundry, amount, payee_id?}`; empty amount clears. Task done → one payable cost per turnover |
| GET | `/report?from&to&property` | Occupancy, turnover cost, ops cost by month, deposits held + ageing, OTA not in payout, maintenance, shopping list |
| GET | `/report/(occupancy\|turnovers\|deposits\|stock\|maintenance).csv` | CSV exports |
| GET | `/filing` · POST `/filing/run` `{adapter?}` | Files new PDFs: to Google Drive `SAFEHAUSS_ONE_V9.1` when the Drive bridge is configured (staging docs under `_STAGING`), else to the private server folder. Failures stay pending |
| POST | `/filing/ping` | Test the Drive bridge (409 if not configured, 502 if unreachable/refused) |
| GET | `/finance-os.json` · `.csv` `?from&to` | Draft journal export with validation (balanced, unique keys). Account mapping is a proposal |
| POST | `/api/hk/:token/stock` | Housekeeping stock check for that booking's property only |

## P08 — Owner/host wallets, monthly bills, import, go-live (added 25 Dec 2026)
| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/api/host/finance/owner-wallets` | finance.read | Owner and host wallets: owed since last withdrawal, stays/nights, bills & upkeep taken, history |
| POST | `/api/host/finance/owner-wallets/:agreement/transfer` | finance.write | Withdraw (transferred) any time: `{period_to?, paid_date?, bank_ref?, proof}` — slip required. Creates settlement → approve → pay (OS/HC + PC + PV) in one transaction |
| POST | `/api/host/finance/quick-setup` | finance.write | `{kajang_owner, kk_owner, host, from_kajang, from_kk}` — payees + 4 agreements with the agreed terms; idempotent |
| GET | `/api/host/finance/recurring` | finance.read | Monthly bills with the months still due |
| POST | `/api/host/finance/recurring` | finance.write | Add/edit a monthly bill `{property_id, category, description, amount?, start_month}` (empty amount = varies) |
| POST | `/api/host/finance/recurring/:id/post` | finance.write | Add the bill for a month as a payable expense `{month, amount?, file?}` — once per bill per month |
| POST | `/api/host/bookings/import` | booking.write | Past bookings from CSV `{csv, dry_run?}` — no charges, deposits or documents; past stays marked checked out |
| POST | `/api/host/go-live` | finance.write | `{code, confirm:'GO LIVE', clear_test_data}` — backup first, optional test-data clear, STAGING off for good |

Agreement bases added: `owner_per_night` (RM/night, optional rate per unit, cleaning per booking, bills & upkeep categories taken from the share once each),
`host_components` (commission per night + cleaning per checked-out stay by unit + laundry only when the laundry task is completed), `host_residual`.
