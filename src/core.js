'use strict';
// Core: config, DB, crypto helpers, money/time utilities, audit.
const path = require('path');
const crypto = require('crypto');
const platform = require('./platform');

const ROOT = path.resolve(__dirname, '..');
const ENV = () => (typeof process !== 'undefined' && process.env) || {};

function loadConfig(over = {}) {
  const env = { ...ENV(), ...over };
  const appSecret = env.APP_SECRET;
  if (!appSecret || appSecret.length < 32) throw new Error('APP_SECRET (>=32 chars) is required — see env.example');
  return {
    port: Number(env.PORT || 8787),
    dbPath: env.DB_PATH || path.join(ROOT, 'data', 'safehauss-one.db'),
    filesDir: env.FILES_DIR || path.join(ROOT, 'data', 'files'),
    publicBaseUrl: (env.PUBLIC_BASE_URL || 'http://localhost:8787').replace(/\/$/, ''),
    appSecret,
    staging: env.STAGING !== '0',               // documents labelled STAGING unless explicitly production
    secureCookies: (env.PUBLIC_BASE_URL || '').startsWith('https://'),
    sessionHours: Number(env.SESSION_HOURS || 87600), // ~10 years: host stays signed in until Log out or a code change (owner decision)
    hostWhatsApp: env.HOST_WHATSAPP || '60177699017', // SafeHauss business WhatsApp (guests' help button)
    filingDir: env.FILING_DIR || path.join(ROOT, 'data', 'filing'),   // private staging filing folder (not Google Drive)
    legalEntity: env.LEGAL_ENTITY || '',
    driveBridgeUrl: env.DRIVE_BRIDGE_URL || '',                        // Apps Script web app URL (integrations/drive-bridge)
    driveBridgeSecret: env.DRIVE_BRIDGE_SECRET || '',                  // shared HMAC secret (>= 32 chars), never logged
    trustProxy: env.TRUST_PROXY === '1',                               // behind a reverse proxy (Codespaces, Render…): read the client IP it appends
  };
}

// ---------- DB ----------
function openDb(file) {
  const P = platform.get();
  const db = P.openDatabase(file);
  db.exec('PRAGMA foreign_keys = ON;');
  const has = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='meta'").get();
  if (!has) {
    db.exec(P.schemaSql());
    db.prepare('INSERT INTO meta (k, v) VALUES (?, ?)').run('schema_version', '1');
  }
  migrate(db);
  return db;
}
// Forward-only migrations. Each runs once, in order, inside a transaction.
const MIGRATIONS = [
  [2, `ALTER TABLE bookings ADD COLUMN access_override_at TEXT;
       ALTER TABLE bookings ADD COLUMN access_override_by TEXT;
       ALTER TABLE properties ADD COLUMN release_time TEXT NOT NULL DEFAULT '12:00';
       ALTER TABLE payment_proofs ADD COLUMN method TEXT;
       ALTER TABLE payment_proofs ADD COLUMN transaction_id TEXT;
       CREATE INDEX IF NOT EXISTS proofs_booking ON payment_proofs(booking_id, status);
       CREATE INDEX IF NOT EXISTS alloc_booking ON allocations(booking_id);
       CREATE INDEX IF NOT EXISTS alloc_charge ON allocations(charge_id);`],
  [3, `ALTER TABLE transactions ADD COLUMN link_kind TEXT;
       ALTER TABLE transactions ADD COLUMN link_id TEXT;
       ALTER TABLE transactions ADD COLUMN reconciled_at TEXT;
       ALTER TABLE transactions ADD COLUMN reconciled_by TEXT;
       ALTER TABLE payees ADD COLUMN bank_last4 TEXT;
       ALTER TABLE payees ADD COLUMN archived_at TEXT;
       ALTER TABLE expenses ADD COLUMN note TEXT;
       ALTER TABLE expenses ADD COLUMN void_reason TEXT;
       ALTER TABLE ota_payouts ADD COLUMN hold_reason TEXT;
       ALTER TABLE ota_payouts ADD COLUMN resolved_note TEXT;
       ALTER TABLE settlements ADD COLUMN property_id TEXT;
       ALTER TABLE settlements ADD COLUMN agreement_id TEXT;
       ALTER TABLE settlements ADD COLUMN approved_by TEXT;
       CREATE TABLE expense_splits (expense_id TEXT NOT NULL REFERENCES expenses(id), property_id TEXT NOT NULL, amount_sen INTEGER NOT NULL CHECK (amount_sen > 0), PRIMARY KEY (expense_id, property_id));
       CREATE INDEX IF NOT EXISTS txn_link ON transactions(link_kind, link_id);
       CREATE INDEX IF NOT EXISTS txn_date ON transactions(txn_date);
       CREATE INDEX IF NOT EXISTS payout_lines_booking ON ota_payout_lines(booking_id);`],
  [4, `ALTER TABLE stock_items ADD COLUMN note TEXT;
       ALTER TABLE stock_items ADD COLUMN archived_at TEXT;
       ALTER TABLE stock_items ADD COLUMN updated_by TEXT;
       ALTER TABLE stock_items ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
       CREATE TABLE stock_log (id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES stock_items(id), level TEXT NOT NULL, actor TEXT, booking_id TEXT, expense_id TEXT, note TEXT, created_at TEXT NOT NULL);
       ALTER TABLE maintenance ADD COLUMN category TEXT;
       ALTER TABLE maintenance ADD COLUMN note TEXT;
       ALTER TABLE maintenance ADD COLUMN archived_at TEXT;
       ALTER TABLE maintenance ADD COLUMN block_id TEXT;
       CREATE TABLE maintenance_log (id TEXT PRIMARY KEY, maintenance_id TEXT NOT NULL REFERENCES maintenance(id), done_date TEXT NOT NULL, note TEXT, expense_id TEXT, file_id TEXT, actor TEXT, created_at TEXT NOT NULL);
       CREATE TABLE hk_rates (property_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('cleaning','laundry')), amount_sen INTEGER NOT NULL CHECK (amount_sen > 0), payee_id TEXT, updated_by TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (property_id, kind));
       ALTER TABLE expenses ADD COLUMN booking_id TEXT;
       ALTER TABLE expenses ADD COLUMN source TEXT;
       CREATE TABLE filing_log (id TEXT PRIMARY KEY, document_id TEXT NOT NULL UNIQUE, adapter TEXT NOT NULL, path TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, created_at TEXT NOT NULL);
       CREATE INDEX IF NOT EXISTS stock_prop ON stock_items(property_id);
       CREATE INDEX IF NOT EXISTS exp_booking ON expenses(booking_id);`],
  [5, `CREATE TABLE filing_remote (id TEXT PRIMARY KEY, document_id TEXT NOT NULL, adapter TEXT NOT NULL, remote_id TEXT NOT NULL, path TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, created_at TEXT NOT NULL, UNIQUE(document_id, adapter));`],
  [6, `ALTER TABLE arrivals ADD COLUMN vehicles TEXT;`],
  [7, `CREATE TABLE IF NOT EXISTS time_requests (
         id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id),
         kind TEXT NOT NULL CHECK (kind IN ('early_checkin','late_checkout')), req_time TEXT NOT NULL,
         fee_sen INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined','cancelled')),
         charge_id TEXT, collect TEXT, note TEXT, created_at TEXT NOT NULL, decided_at TEXT, decided_by TEXT);
       CREATE INDEX IF NOT EXISTS time_requests_booking ON time_requests(booking_id);`],
  // Owner decision 25 Dec 2026: Agoda/Airbnb guests pay the deposit and extra charges in the web app; the room price stays on the platform.
  [8, `UPDATE source_policies SET allow_offplatform=1, deposit_required=1, policy_verified_at='2026-12-25', note='Owner decision: deposit + extra charges collected in the web app' WHERE source IN ('agoda','airbnb');`],
  [9, `CREATE TABLE IF NOT EXISTS recurring_costs (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, amount_sen INTEGER, start_month TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
       ALTER TABLE expenses ADD COLUMN recurring_key TEXT;
       CREATE UNIQUE INDEX IF NOT EXISTS exp_recurring ON expenses(recurring_key) WHERE recurring_key IS NOT NULL;
       -- Monthly bills given by the owner (25 Dec 2026). SafeHauss pays them. Start month can be changed in Finance › Money out.
       INSERT OR IGNORE INTO recurring_costs (id, property_id, category, description, amount_sen, start_month, active, created_at) VALUES
         ('rcc_kj_maint', 'kajang2', 'building_fees', 'Kajang 2 maintenance fee', 16500, '2026-12', 1, '2026-12-25 00:00:00'),
         ('rcc_kj_iwk', 'kajang2', 'building_fees', 'Kajang 2 Indah Water (sewerage)', 1600, '2026-12', 1, '2026-12-25 00:00:00'),
         ('rcc_kk_jmb', 'suterabay', 'building_fees', 'Sutera Bay maintenance fee (JMB)', 67300, '2026-12', 1, '2026-12-25 00:00:00'),
         ('rcc_kk_elec', 'suterabay', 'utilities', 'Sutera Bay electricity', NULL, '2026-12', 1, '2026-12-25 00:00:00');`],
  // P1: guest ratings after checkout (stars, quick tags, comment, consent to quote; host decides what is shown)
  [10, `CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id), stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
         tags TEXT NOT NULL DEFAULT '[]', comment TEXT, consent INTEGER NOT NULL DEFAULT 0, show_on_site INTEGER NOT NULL DEFAULT 0, handled_at TEXT,
         created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`],
];
function migrate(db) {
  const cur = Number(db.prepare("SELECT v FROM meta WHERE k='schema_version'").get().v);
  for (const [v, sql] of MIGRATIONS) {
    if (v <= cur) continue;
    db.exec('BEGIN IMMEDIATE');
    try { db.exec(sql); db.prepare("UPDATE meta SET v=? WHERE k='schema_version'").run(String(v)); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
}
// Serialised write transaction (BEGIN IMMEDIATE takes the write lock up front).
function tx(db, fn) {
  if (db.__txDepth) return fn(); // nested call joins the outer transaction
  db.__txDepth = 1;
  try { return tx0(db, fn); } finally { db.__txDepth = 0; }
}
function tx0(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}

// ---------- ids / crypto ----------
const id = (prefix) => prefix + '_' + crypto.randomBytes(9).toString('base64url');
const token = () => crypto.randomBytes(32).toString('base64url'); // 256-bit bearer token
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
function key(secret, label) { return crypto.createHash('sha256').update(label + ':' + secret).digest(); }
function encrypt(secret, plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(secret, 'enc'), iv);
  const out = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), out].map(b => b.toString('base64url')).join('.');
}
function decrypt(secret, blob) {
  const [iv, tag, data] = blob.split('.').map(s => Buffer.from(s, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(secret, 'enc'), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}
// Token lookup hash is keyed, so a leaked DB alone cannot be used to forge lookups.
const tokenHash = (secret, t) => crypto.createHmac('sha256', key(secret, 'tok')).update(t).digest('hex');

// ---------- money / time ----------
function toSen(v) {
  if (v === '' || v == null) return 0;
  if (typeof v === 'number') { if (!Number.isFinite(v) || v < 0) throw bad('invalid amount'); return Math.round(v * 100); }
  const s = String(v).replace(/^RM\s*/i, '').replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw bad('invalid amount: ' + v);
  const [a, b = ''] = s.split('.');
  return Number(a) * 100 + Number((b + '00').slice(0, 2));
}
const rm = (sen) => 'RM' + (sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const now = () => new Date().toISOString();
function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')); }
function nights(from, to) {
  const out = []; let d = new Date(from + 'T00:00:00Z'); const end = new Date(to + 'T00:00:00Z');
  while (d < end) { out.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 86400000); }
  return out;
}
// Malaysian numbers -> E.164 (+60...). Other countries must start with +.
function phoneE164(raw) {
  let s = String(raw || '').replace(/[\s\-().]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  else if (s.startsWith('00')) s = s.slice(2);
  else if (s.startsWith('0')) s = '60' + s.slice(1);
  if (!/^\d{8,15}$/.test(s)) throw bad('WhatsApp number looks invalid');
  return '+' + s;
}

// ---------- errors / audit ----------
class HttpError extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }
const bad = (m, code) => new HttpError(400, m, code);
function audit(db, actor, action, entity, entityId, before, after, reason) {
  db.prepare('INSERT INTO audit_log (at, actor, action, entity, entity_id, before_json, after_json, reason) VALUES (?,?,?,?,?,?,?,?)')
    .run(now(), actor, action, entity, entityId || null, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, reason || null);
}

// Run a generator that yields values or promises: stays synchronous when nothing it yields is a promise
// (Apps Script, where handlers cannot await), becomes a promise otherwise (Node PDF rendering, HTTP).
function flow(gen) {
  const it = gen();
  const step = (input, isErr) => {
    for (;;) {
      const r = isErr ? it.throw(input) : it.next(input);
      if (r.done) return r.value;
      if (r.value && typeof r.value.then === 'function') return r.value.then((v) => step(v, false), (e) => step(e, true));
      input = r.value; isErr = false;
    }
  };
  return step(undefined, false);
}

module.exports = { flow, ROOT, loadConfig, openDb, tx, id, token, sha256, encrypt, decrypt, tokenHash, toSen, rm, now, isDate, nights, phoneE164, HttpError, bad, audit };
