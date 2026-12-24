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
