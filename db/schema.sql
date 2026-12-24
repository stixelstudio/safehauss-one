-- SafeHauss V9.1 ONE — schema v1 (new, greenfield). SQLite (node:sqlite), WAL, FK on.
-- Money: INTEGER sen (MYR). Time: ISO-8601 UTC text; display Asia/Kuala_Lumpur.
-- IDs: immutable random text ids (prefix_...); human serials only on documents.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);

-- ---------- properties / units / resources ----------
CREATE TABLE properties (
  id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  tz TEXT NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
  checkin_time TEXT NOT NULL DEFAULT '15:00', checkout_time TEXT NOT NULL DEFAULT '11:00',
  deposit_default_sen INTEGER NOT NULL DEFAULT 10000,
  refund_sla_days INTEGER,                               -- NULL = not confirmed
  owner_payee_id TEXT, host_payee_id TEXT,
  created_at TEXT NOT NULL
);
-- physical lockable things (KK: room1, room2; Kajang: whole unit)
CREATE TABLE resources (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), name TEXT NOT NULL);
-- sellable options; Entire Home maps to BOTH KK resources
CREATE TABLE units (
  id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id),
  name TEXT NOT NULL, max_guests INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE unit_resources (unit_id TEXT NOT NULL REFERENCES units(id), resource_id TEXT NOT NULL REFERENCES resources(id), PRIMARY KEY (unit_id, resource_id));
-- per source charge policy. allow_offplatform=0 => no direct collection for that OTA (production gate)
CREATE TABLE source_policies (
  property_id TEXT NOT NULL REFERENCES properties(id), source TEXT NOT NULL CHECK (source IN ('direct','agoda','airbnb')),
  allow_offplatform INTEGER NOT NULL, deposit_required INTEGER NOT NULL, policy_verified_at TEXT, note TEXT,
  PRIMARY KEY (property_id, source)
);
-- private per-property secrets (Wi-Fi password, mailbox id, bay no.) — encrypted at rest, never in source
CREATE TABLE property_secrets (property_id TEXT NOT NULL REFERENCES properties(id), unit_id TEXT, k TEXT NOT NULL, enc TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (property_id, k, unit_id));

-- ---------- people / auth ----------
CREATE TABLE guests (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone_e164 TEXT NOT NULL, email TEXT, created_at TEXT NOT NULL);
CREATE INDEX guests_phone ON guests(phone_e164);
CREATE TABLE host_users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('host','admin','accountant')),
  code_salt TEXT NOT NULL, code_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE sessions (id_hash TEXT PRIMARY KEY, host_user_id TEXT NOT NULL REFERENCES host_users(id), csrf TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT);
CREATE TABLE login_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, ok INTEGER NOT NULL, at TEXT NOT NULL);
CREATE INDEX login_attempts_ip ON login_attempts(ip, at);

-- ---------- bookings ----------
CREATE TABLE bookings (
  id TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL,            -- ref: human short code (not an auth secret)
  property_id TEXT NOT NULL REFERENCES properties(id), unit_id TEXT NOT NULL REFERENCES units(id),
  guest_id TEXT NOT NULL REFERENCES guests(id),
  checkin_date TEXT NOT NULL, checkout_date TEXT NOT NULL, checkin_time TEXT NOT NULL, checkout_time TEXT NOT NULL,
  pax INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('direct','agoda','airbnb','bookingcom_legacy')),
  platform_ref TEXT, remarks TEXT,
  internal_value_sen INTEGER NOT NULL DEFAULT 0,             -- host-only (OTA gross / internal value)
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('draft','confirmed','cancelled','no_show','completed')),
  guest_status TEXT NOT NULL DEFAULT 'preparing' CHECK (guest_status IN ('preparing','ready','checked_in','checked_out')),
  access_status TEXT NOT NULL DEFAULT 'pending' CHECK (access_status IN ('pending','authorized','released','revoked','expired')),
  inspection_status TEXT NOT NULL DEFAULT 'pending' CHECK (inspection_status IN ('pending','in_progress','passed','issues_found','reviewed')),
  cleaning_status TEXT NOT NULL DEFAULT 'pending' CHECK (cleaning_status IN ('pending','in_progress','completed')),
  refund_status TEXT CHECK (refund_status IN ('awaiting_inspection','awaiting_details','under_review','ready','transferred','failed','zero','disputed')),
  financial_close TEXT NOT NULL DEFAULT 'open' CHECK (financial_close IN ('open','pending','closed')),
  rules_version TEXT, rules_agreed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,                         -- optimistic lock
  created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  CHECK (checkout_date > checkin_date)
);
-- DB-level double-booking guard: one row per (resource, night). Entire Home inserts nights for BOTH rooms.
CREATE TABLE resource_nights (
  resource_id TEXT NOT NULL REFERENCES resources(id), night TEXT NOT NULL,
  booking_id TEXT REFERENCES bookings(id), block_id TEXT,
  PRIMARY KEY (resource_id, night),
  CHECK ((booking_id IS NULL) <> (block_id IS NULL))
);
CREATE TABLE blocks (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, unit_id TEXT NOT NULL, from_date TEXT NOT NULL, to_date TEXT NOT NULL, reason TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL, released_at TEXT);
CREATE TABLE arrivals (
  booking_id TEXT PRIMARY KEY REFERENCES bookings(id), transport TEXT CHECK (transport IN ('car','ehailing','other')),
  eta TEXT, driver_name TEXT, plate TEXT, car_model TEXT, extra_vehicles INTEGER DEFAULT 0, updated_at TEXT NOT NULL
);
-- personal guest link: token stored encrypted (for identical re-send) + hashed (for lookup)
CREATE TABLE access_tokens (
  id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id), kind TEXT NOT NULL CHECK (kind IN ('guest','task')),
  token_hash TEXT UNIQUE NOT NULL, token_enc TEXT NOT NULL, scope TEXT,
  created_at TEXT NOT NULL, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, reason TEXT
);
CREATE TABLE visitor_qr (id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id), file_id TEXT NOT NULL, plate TEXT, valid_from TEXT, valid_to TEXT, uploaded_by TEXT, created_at TEXT NOT NULL);

-- ---------- charges / money ----------
CREATE TABLE charges (                                        -- what the guest owes the HOST directly
  id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id),
  kind TEXT NOT NULL CHECK (kind IN ('accommodation','deposit','extra')), description TEXT NOT NULL,
  amount_sen INTEGER NOT NULL CHECK (amount_sen >= 0), due_date TEXT, voided_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE payment_proofs (
  id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id), file_id TEXT,
  claimed_amount_sen INTEGER NOT NULL, claimed_ref TEXT, claimed_date TEXT,
  status TEXT NOT NULL DEFAULT 'under_review' CHECK (status IN ('under_review','approved','rejected','duplicate_hold')),
  review_note TEXT, reviewed_by TEXT, reviewed_at TEXT, created_at TEXT NOT NULL
);
-- one row per real cash movement (bank credit/debit or configured cash)
CREATE TABLE transactions (
  id TEXT PRIMARY KEY, direction TEXT NOT NULL CHECK (direction IN ('in','out')),
  category TEXT NOT NULL, property_id TEXT, booking_id TEXT, payee_id TEXT,
  amount_sen INTEGER NOT NULL CHECK (amount_sen > 0), method TEXT NOT NULL, bank_ref TEXT, txn_date TEXT NOT NULL,
  proof_id TEXT, idem_key TEXT UNIQUE, voucher_doc_id TEXT, reversed_by TEXT, note TEXT,
  created_by TEXT, created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX txn_bank_ref ON transactions(direction, method, bank_ref) WHERE bank_ref IS NOT NULL AND reversed_by IS NULL;
CREATE TABLE allocations (                                    -- splits a transaction to charges / liabilities
  id TEXT PRIMARY KEY, transaction_id TEXT NOT NULL REFERENCES transactions(id),
  target TEXT NOT NULL CHECK (target IN ('accommodation','deposit','extra','overpayment','ota_receivable','deposit_refund','expense','owner','host_commission','other')),
  charge_id TEXT, booking_id TEXT, amount_sen INTEGER NOT NULL, created_at TEXT NOT NULL
);
-- deposit settlement lines (retentions); refund itself is a transaction out
CREATE TABLE deposit_deductions (
  id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id), finding_id TEXT,
  reason TEXT NOT NULL, amount_sen INTEGER NOT NULL CHECK (amount_sen > 0), evidence_file_id TEXT, rules_version TEXT,
  approved_by TEXT, approved_at TEXT, voided_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE refund_destinations (
  id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id),
  kind TEXT NOT NULL CHECK (kind IN ('bank','duitnow_qr')), bank_name TEXT, holder TEXT NOT NULL,
  account_enc TEXT, account_last4 TEXT, qr_file_id TEXT,
  verified_by TEXT, verified_at TEXT, superseded_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE refund_attempts (
  id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id), destination_id TEXT NOT NULL REFERENCES refund_destinations(id),
  amount_sen INTEGER NOT NULL CHECK (amount_sen > 0), status TEXT NOT NULL CHECK (status IN ('pending','transferred','failed')),
  bank_ref TEXT, proof_file_id TEXT, transaction_id TEXT, confirmed_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

-- ---------- checkout / housekeeping ----------
CREATE TABLE checkouts (booking_id TEXT PRIMARY KEY REFERENCES bookings(id), checklist_json TEXT NOT NULL, key_photo_file_id TEXT, exception_note TEXT, submitted_at TEXT NOT NULL, by_host TEXT);
CREATE TABLE housekeeping_tasks (
  id TEXT PRIMARY KEY, booking_id TEXT REFERENCES bookings(id), property_id TEXT NOT NULL, unit_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('inspection','cleaning','laundry','stock')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed')),
  assignee_payee_id TEXT, due_at TEXT, completed_at TEXT, result TEXT, created_at TEXT NOT NULL
);
CREATE TABLE inspection_findings (
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES housekeeping_tasks(id), category TEXT NOT NULL,
  description TEXT NOT NULL, evidence_file_id TEXT, actor TEXT NOT NULL, created_at TEXT NOT NULL
);

-- ---------- finance ----------
CREATE TABLE payees (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('owner','host','cleaner','laundry','supplier','platform','other')), name TEXT NOT NULL, bank_enc TEXT, contact TEXT, created_at TEXT NOT NULL);
CREATE TABLE agreements (id TEXT PRIMARY KEY, payee_id TEXT NOT NULL REFERENCES payees(id), property_id TEXT NOT NULL, basis TEXT NOT NULL, params_json TEXT NOT NULL, effective_from TEXT NOT NULL, effective_to TEXT, file_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE ota_payouts (
  id TEXT PRIMARY KEY, platform TEXT NOT NULL CHECK (platform IN ('airbnb','agoda')), payout_ref TEXT NOT NULL,
  payout_date TEXT, expected_net_sen INTEGER NOT NULL, received_sen INTEGER, received_date TEXT, bank_ref TEXT,
  status TEXT NOT NULL CHECK (status IN ('expected','partial','received','unmatched','reconciled')),
  transaction_id TEXT, statement_file_id TEXT, note TEXT, created_at TEXT NOT NULL, UNIQUE(platform, payout_ref)
);
CREATE TABLE ota_payout_lines (id TEXT PRIMARY KEY, payout_id TEXT NOT NULL REFERENCES ota_payouts(id), booking_id TEXT REFERENCES bookings(id), gross_sen INTEGER NOT NULL, fee_sen INTEGER NOT NULL, adjust_sen INTEGER NOT NULL DEFAULT 0, net_sen INTEGER NOT NULL, CHECK (net_sen = gross_sen - fee_sen + adjust_sen));
CREATE TABLE settlements (id TEXT PRIMARY KEY, payee_id TEXT NOT NULL REFERENCES payees(id), kind TEXT NOT NULL CHECK (kind IN ('owner','host_commission')), period_from TEXT NOT NULL, period_to TEXT NOT NULL, calc_json TEXT NOT NULL, amount_sen INTEGER NOT NULL, status TEXT NOT NULL CHECK (status IN ('draft','approved','paid','void')), transaction_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE expenses (
  id TEXT PRIMARY KEY, property_id TEXT, category TEXT NOT NULL, payee_id TEXT, description TEXT NOT NULL,
  amount_sen INTEGER NOT NULL CHECK (amount_sen > 0), incurred_date TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('payable','paid','void')),
  is_asset INTEGER NOT NULL DEFAULT 0, supplier_doc_file_id TEXT, transaction_id TEXT, created_by TEXT, created_at TEXT NOT NULL
);
CREATE TABLE stock_items (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, level TEXT NOT NULL CHECK (level IN ('ok','low','empty')), updated_at TEXT NOT NULL);
CREATE TABLE maintenance (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, unit_id TEXT, title TEXT NOT NULL, every_days INTEGER, last_done TEXT, next_due TEXT, blocks_unit INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE assets_register (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, name TEXT NOT NULL, class TEXT, purchase_date TEXT, cost_sen INTEGER, expense_id TEXT, note TEXT, created_at TEXT NOT NULL);

-- ---------- documents ----------
CREATE TABLE doc_sequences (doc_type TEXT NOT NULL, year INTEGER NOT NULL, last INTEGER NOT NULL, PRIMARY KEY (doc_type, year));
CREATE TABLE documents (
  id TEXT PRIMARY KEY, serial TEXT UNIQUE NOT NULL,           -- SH-INV-2026-0001
  doc_type TEXT NOT NULL CHECK (doc_type IN ('INV','OR','DR','RV','PV','RF','DS','OS','HC','PC','CN','BR','MR')),
  audience TEXT NOT NULL CHECK (audience IN ('guest','internal','payee')),
  booking_id TEXT, transaction_id TEXT, settlement_id TEXT, payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('issued','void')), voided_by TEXT, file_id TEXT, staging INTEGER NOT NULL,
  idem_key TEXT UNIQUE, created_at TEXT NOT NULL
);

-- ---------- files / audit / idempotency ----------
CREATE TABLE files (id TEXT PRIMARY KEY, owner_kind TEXT NOT NULL, owner_id TEXT, mime TEXT NOT NULL, bytes INTEGER NOT NULL, sha256 TEXT NOT NULL, storage_key TEXT NOT NULL, visibility TEXT NOT NULL CHECK (visibility IN ('guest_own','internal','task')), created_at TEXT NOT NULL);
CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT, before_json TEXT, after_json TEXT, reason TEXT);
CREATE TABLE idempotency (key TEXT PRIMARY KEY, scope TEXT NOT NULL, response_json TEXT NOT NULL, created_at TEXT NOT NULL);
