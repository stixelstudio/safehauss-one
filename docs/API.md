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
