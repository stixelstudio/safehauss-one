'use strict';
// P08 go-live, done by the host from the app (owner approval 25 Dec 2026):
// 1) host code + typed "GO LIVE"  2) backup copy of the database  3) optionally clear test data
// 4) mark the database live → STAGING is off from now on (real issuer on documents, no demo labels).
const path = require('path');
const platform = require('./platform');
const { tx, now, HttpError, bad, audit } = require('./core');

// Test data cleared on go-live (children first). Kept: host users, properties, units, settings, access codes,
// receiving details, payees, agreements, monthly bills, stock items, maintenance schedule, audit log.
const CLEAR = ['reviews', 'arrivals', 'visitor_qr', 'time_requests', 'access_tokens', 'deposit_deductions', 'refund_attempts', 'refund_destinations', 'checkouts',
  'inspection_findings', 'housekeeping_tasks', 'allocations', 'payment_proofs', 'charges', 'ota_payout_lines', 'ota_payouts', 'filing_remote', 'filing_log',
  'documents', 'doc_sequences', 'settlements', 'expense_splits', 'assets_register', 'expenses', 'transactions', 'idempotency'];
const KEEP_FILES = ['agreement', 'receiving_qr', 'maintenance'];

function checkCode(db, sess, code) {
  const u = db.prepare('SELECT * FROM host_users WHERE id=? AND active=1').get(sess.userId);
  const A = require('./auth');
  return A.safeEqualHex(A.hashCode(String(code || ''), u.code_salt), u.code_hash);
}
function isLive(db) { const r = db.prepare("SELECT v FROM meta WHERE k='live_at'").get(); return r ? r.v : null; }

function goLive(db, cfg, sess, f) {
  if (isLive(db) || !cfg.staging) throw new HttpError(409, 'SafeHauss is already live', 'live');
  if (String(f.confirm || '').trim().toUpperCase() !== 'GO LIVE') throw bad('Type GO LIVE to confirm');
  if (!checkCode(db, sess, f.code)) throw new HttpError(400, 'Host code is wrong', 'bad_code');
  const stamp = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  // 2) backup first — nothing changes if this fails
  let backup;
  const P = platform.get();
  if (typeof db.export === 'function' && P.backupDb) backup = P.backupDb(db.export(), 'before-go-live-' + stamp);
  else if (cfg.dbPath && cfg.dbPath !== ':memory:') { const file = `${cfg.dbPath}.before-go-live-${stamp}.db`; db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`); backup = path.basename(file); }
  else throw new HttpError(500, 'Could not make a backup — go-live stopped');
  const cleared = {};
  tx(db, () => {
    if (f.clear_test_data) {
      db.prepare('UPDATE stock_log SET booking_id=NULL, expense_id=NULL').run();
      db.prepare('DELETE FROM resource_nights WHERE booking_id IS NOT NULL').run();
      for (const t of CLEAR) cleared[t] = db.prepare(`DELETE FROM ${t}`).run().changes;
      cleared.bookings = db.prepare('DELETE FROM bookings').run().changes;
      cleared.guests = db.prepare('DELETE FROM guests').run().changes;
      cleared.files = db.prepare(`DELETE FROM files WHERE owner_kind NOT IN (${KEEP_FILES.map(() => '?').join(',')})`).run(...KEEP_FILES).changes;
    }
    db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('live_at', ?)").run(now());
    audit(db, sess.actor, 'system.go_live', 'system', null, null, { backup, cleared_test_data: !!f.clear_test_data, cleared });
  });
  cfg.staging = false;
  return { ok: true, live_at: isLive(db), backup, cleared };
}
module.exports = { goLive, isLive, CLEAR };
