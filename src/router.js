'use strict';
// Transport-agnostic API router. The same routes run behind the Node HTTP server (src/server.js)
// and inside Google Apps Script (gas/entry.js). Handlers are synchronous except where the platform
// itself is async (Node PDF rendering, Drive bridge over HTTP); `then_` keeps both shapes working.
//
// Request:  { method, path, query: URLSearchParams, headers (lower-case), raw: string|null, ip, sid, wantsToken }
// Response: { status, json } | { status, file: { mime, buf, name, disposition } } | plus `session` (set/clear)
const { openDb, HttpError, now, tx, audit, sha256 } = require('./core');
const { ensureSetup } = require('./setup');
const auth = require('./auth');
const B = require('./bookings');
const G = require('./guest');
const T = require('./today');
const P = require('./payments');
const A = require('./access');
const F = require('./files');
const PDF = require('./pdf');
// Document register for the host: every PDF the system issued (RV, PV, receipts, invoices, statements), newest first.
const DOC_GROUP = { RV: 'rv', PV: 'pv', INV: 'guest', OR: 'guest', DR: 'guest', RF: 'guest', DS: 'guest', CN: 'guest', OS: 'payee', HC: 'payee', PC: 'payee' };
function docRegister(db, q) {
  const filed = new Set(db.prepare("SELECT document_id d FROM filing_remote WHERE adapter='drive' UNION SELECT document_id FROM filing_log").all().map(r => r.d));
  const rows = db.prepare('SELECT d.id, d.serial, d.doc_type, d.audience, d.status, d.staging, d.created_at, d.payload_json, b.ref booking_ref FROM documents d LEFT JOIN bookings b ON b.id=d.booking_id ORDER BY d.created_at DESC, d.serial DESC LIMIT 2000').all();
  const month = /^\d{4}-\d{2}$/.test(q.month || '') ? q.month : null, type = DOC_GROUP[String(q.type || '').toUpperCase()] ? String(q.type).toUpperCase() : null;
  const group = ['rv', 'pv', 'guest', 'payee'].includes(q.group) ? q.group : null, text = String(q.q || '').trim().toLowerCase().slice(0, 60);
  const out = [];
  for (const r of rows) {
    if (month && !r.created_at.startsWith(month)) continue;
    if (type && r.doc_type !== type) continue;
    if (group && DOC_GROUP[r.doc_type] !== group) continue;
    let p = {}; try { p = JSON.parse(r.payload_json); } catch { /* keep empty */ }
    const lines = p.lines || p.allocations || [];
    const amount = p.total_sen ?? (p.payment && p.payment.transaction_amount_sen) ?? lines.reduce((s, l) => s + (l.amount_sen || 0), 0);
    const party = (p.guest && p.guest.name) || (p.to && p.to.name) || '';
    const about = p.title_note || (lines[0] && lines[0].description) || '';
    const row = { serial: r.serial, doc_type: r.doc_type, title: r.doc_type === 'HC' && p.slip ? 'Host Allowance Slip' : (PDF.TITLES[r.doc_type] || r.doc_type), audience: r.audience, status: r.status, staging: !!r.staging, created_at: r.created_at,
      amount_sen: amount, party, about: String(about).slice(0, 90), booking_ref: r.booking_ref || p.booking_ref || null, filed: filed.has(r.id) };
    if (text && ![row.serial, row.party, row.about, row.booking_ref || '', row.title].some(x => String(x).toLowerCase().includes(text))) continue;
    out.push(row); if (out.length >= 300) break;
  }
  return out;
}
const R = require('./refunds');
const HK = require('./housekeeping');
const FN = require('./finance');
const OPS = require('./ops');

const SESSION = Symbol('session');
const isThen = (v) => v && typeof v.then === 'function';
function then_(v, ok, fail) {
  if (isThen(v)) return v.then(ok, fail);
  return ok(v);
}
const BODY_TOO_LARGE = 'File is too large (max 6 MB)';
function byteLen(s) { let n = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); n += c < 0x80 ? 1 : c < 0x800 ? 2 : (c >= 0xd800 && c < 0xdc00) ? (i++, 4) : 3; } return n; }
function parseBody(raw, limit = 1 << 20) {
  if (raw == null || raw === '') return {};
  if (raw.length > limit || byteLen(raw) > limit) throw new HttpError(413, BODY_TOO_LARGE);
  let v; try { v = JSON.parse(raw); } catch { throw new HttpError(400, 'Invalid JSON'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'Expected a JSON object');
  return v;
}

function createRouter(cfg, dbIn) {
  const db = dbIn || openDb(cfg.dbPath);
  ensureSetup(db);
  if (require('./golive').isLive(db)) cfg.staging = false; // went live from the app (P08) — overrides the STAGING setting
  db.__cfg = cfg; // for modules that issue documents from deep inside a task (housekeeping rate → expense)

  function hostSession(req, { mutate }) {
    const s = auth.session(db, req.sid);
    if (!s) throw new HttpError(401, 'Please enter your host code', 'no_session');
    if (mutate && req.headers['x-csrf'] !== s.csrf) throw new HttpError(403, 'Security check failed — reload the page', 'csrf');
    return s;
  }
  const ipOf = (req) => req.ip || '?';
  // Idempotency for host POSTs: same key → same response, no double effect.
  const audit_ = (s, action, after) => audit(db, s.actor, action, 'report', null, null, after);
  function idem(req, scope, fn) {
    const k = req.headers['idempotency-key'];
    if (!k) return fn();
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(k)) throw new HttpError(400, 'Bad Idempotency-Key');
    const ex = db.prepare('SELECT response_json FROM idempotency WHERE key=? AND scope=?').get(k, scope);
    if (ex) return JSON.parse(ex.response_json);
    const out = fn();
    db.prepare('INSERT OR IGNORE INTO idempotency (key, scope, response_json, created_at) VALUES (?,?,?,?)').run(k, scope, JSON.stringify(out), now());
    return out;
  }
  const fileOut = (f) => {
    const buf = F.read(cfg, f);
    if (!buf) throw new HttpError(404, 'Not found');
    return { file: { mime: f.mime, buf, name: f.id + (F.EXT[f.mime] || ''), disposition: 'inline' } };
  };
  const pdfOut = (d) => then_(PDF.toBuffer(d), (buf) => ({ file: { mime: 'application/pdf', buf, name: d.serial + '.pdf', disposition: 'inline' } }));
  const csvOut = (name, body) => ({ file: { mime: 'text/csv; charset=utf-8', buf: Buffer.from(body, 'utf8'), name, disposition: 'attachment' } });

  const routes = [
    // ---- host auth ----
    ['POST', /^\/api\/host\/login$/, (req) => {
      const body = req.json(4096);
      const r = auth.login(db, cfg, { code: body.code, ip: ipOf(req) });
      return { [SESSION]: { set: r.sid, maxAge: cfg.sessionHours * 3600 }, body: { user: r.user, csrf: r.csrf, expiresAt: r.expiresAt, ...(req.wantsToken ? { sid: r.sid } : {}) } };
    }],
    ['POST', /^\/api\/host\/logout$/, (req) => {
      auth.logout(db, req.sid);
      return { [SESSION]: { clear: true }, body: { ok: true } };
    }],
    ['POST', /^\/api\/host\/code$/, (req) => {
      const s = hostSession(req, { mutate: true });
      return tx(db, () => auth.changeCode(db, s, req.sid, req.json(4096)));
    }],
    ['GET', /^\/api\/host\/me$/, (req) => { const s = hostSession(req, { mutate: false }); return { user: { name: s.name, role: s.role }, csrf: s.csrf }; }],
    ['GET', /^\/api\/host\/units$/, (req) => {
      hostSession(req, { mutate: false });
      return { units: db.prepare('SELECT u.id, u.name, u.max_guests, u.property_id, p.name property, p.checkin_time, p.checkout_time, p.deposit_default_sen FROM units u JOIN properties p ON p.id=u.property_id WHERE u.active=1 ORDER BY p.id, u.id').all(),
        policies: db.prepare('SELECT property_id, source, allow_offplatform, policy_verified_at FROM source_policies').all(), ota_missing_deposit: B.otaMissingDeposit(db) };
    }],
    ['POST', /^\/api\/host\/ota-deposits$/, (req) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'finance.write'); return B.addOtaDeposits(db, cfg, s.actor); }],
    // Owner switch: let Agoda/Airbnb guests pay the deposit and extra charges here (accommodation stays on the platform).
    ['POST', /^\/api\/host\/policies\/(kajang2|suterabay)\/(agoda|airbnb)$/, (req, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'finance.write');
      const on = req.json().allow === true ? 1 : 0;
      db.prepare('UPDATE source_policies SET allow_offplatform=?, deposit_required=?, policy_verified_at=? WHERE property_id=? AND source=?').run(on, on, on ? new Date().toISOString() : null, m[1], m[2]);
      require('./core').audit(db, s.actor, 'policy.offplatform', 'source_policy', m[1] + ':' + m[2], null, { allow: !!on });
      return { policies: db.prepare('SELECT property_id, source, allow_offplatform, policy_verified_at FROM source_policies').all() };
    }],
    ['GET', /^\/api\/host\/today$/, (req, m, url) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      return T.today(db, cfg, Object.fromEntries(url.searchParams));
    }],
    // ---- bookings ----
    ['GET', /^\/api\/host\/bookings$/, (req, m, url) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      const tiers = T.tiers(db, cfg), today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
      return { bookings: B.list(db, Object.fromEntries(url.searchParams)).map(b => ({ ...b, tier: b.status !== 'confirmed' ? null : tiers[b.id] || (b.checkout_date < today ? null : 'ok') })) };
    }],
    ['POST', /^\/api\/host\/bookings$/, (req) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write');
      const body = req.json();
      return idem(req, 'booking.create', () => B.create(db, cfg, s.actor, body));
    }],
    ['GET', /^\/api\/host\/bookings\/([\w-]+)$/, (req, m) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      return B.hostView(db, cfg, m[1]);
    }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/stay$/, (req, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write');
      return B.updateStay(db, cfg, s.actor, m[1], req.json());
    }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/guest$/, (req, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write');
      return B.updateGuest(db, cfg, s.actor, m[1], req.json());
    }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/(cancel|no_show)$/, (req, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write');
      return B.setStatus(db, cfg, s.actor, m[1], m[2] === 'cancel' ? 'cancelled' : 'no_show', req.json());
    }],
    ['GET', /^\/api\/host\/bookings\/([\w-]+)\/share$/, (req, m) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      return B.share(db, cfg, B.row(db, m[1]).id);
    }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/link\/(revoke|reissue)$/, (req, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write');
      const body = req.json();
      return m[2] === 'revoke' ? B.revokeLink(db, cfg, s.actor, m[1], body.reason) : B.reissueLink(db, cfg, s.actor, m[1], body.reason);
    }],
    ['POST', /^\/api\/host\/blocks$/, (req) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); return B.createBlock(db, s.actor, req.json()); }],
    ['POST', /^\/api\/host\/blocks\/([\w-]+)\/release$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); return B.releaseBlock(db, s.actor, m[1]); }],
    ['GET', /^\/api\/host\/calendar$/, (req, m, url) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      return B.calendar(db, Object.fromEntries(url.searchParams));
    }],
    // ---- guest (token scoped) ----
    ['GET', /^\/api\/g\/([A-Za-z0-9_-]+)$/, (req, m) => G.view(db, cfg, m[1])],
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/time-request$/, (req, m) => { const bid = G.resolve(db, cfg, m[1]); const b = B.row(db, bid); const f = req.json(); require('./times').request(db, bid, f.kind, String(f.time || ''), 'guest:' + b.ref); return G.view(db, cfg, m[1]); }],
    ['GET', /^\/api\/host\/time-requests$/, (req) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read'); return { requests: require('./times').pending(db) }; }],
    ['POST', /^\/api\/host\/time-requests\/([\w-]+)$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return require('./times').decide(db, s.actor, m[1], req.json()); }],
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/arrival$/, (req, m) => G.saveArrival(db, cfg, m[1], req.json(16384))],
    // ---- payments (host) ----
    ['GET', /^\/api\/host\/proofs$/, (req) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'payment.review'); return { proofs: P.pendingProofs(db) }; }],
    ['POST', /^\/api\/host\/proofs\/([\w-]+)\/approve$/, (req, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'payment.review');
      const body = req.json();
      return idem(req, 'proof.approve', () => P.approve(db, cfg, s.actor, m[1], body));
    }],
    ['POST', /^\/api\/host\/proofs\/([\w-]+)\/reject$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'payment.review'); return P.reject(db, s.actor, m[1], req.json()); }],
    ['GET', /^\/api\/host\/files\/([\w-]+)$/, (req, m) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      const f = F.get(db, m[1]); if (!f) throw new HttpError(404, 'Not found');
      return fileOut(f);
    }],
    ['GET', /^\/api\/host\/docs\/(SH-[A-Z]{2,3}-\d{4}-\d{4})\.pdf$/, (req, m) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      const d = db.prepare('SELECT * FROM documents WHERE serial=?').get(m[1]); if (!d) throw new HttpError(404, 'Not found');
      return pdfOut(d);
    }],
    ['GET', /^\/api\/host\/properties\/(kajang2|suterabay)\/receiving$/, (req, m) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'settings.read'); return P.getReceiving(db, cfg, m[1]); }],
    ['POST', /^\/api\/host\/properties\/(kajang2|suterabay)\/receiving$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return P.setReceiving(db, cfg, s.actor, m[1], req.json(9 << 20)); }],
    ['GET', /^\/api\/host\/properties\/(kajang2|suterabay)\/secrets$/, (req, m) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'ops.write'); return { items: A.listSecrets(db, cfg, m[1]) }; }],
    ['POST', /^\/api\/host\/properties\/(kajang2|suterabay)\/secrets$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return { items: A.setSecrets(db, cfg, s.actor, m[1], req.json().items) }; }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/access\/(release|revoke)$/, (req, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); const body = req.json();
      return m[2] === 'release' ? A.override(db, s.actor, m[1], body.reason) : A.revoke(db, s.actor, m[1], body.reason);
    }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/visitor-qr$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); return A.setVisitorQr(db, cfg, s.actor, m[1], req.json(9 << 20)); }],
    // ---- payments / files (guest, token scoped) ----
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/proofs$/, (req, m) => { const bid = G.resolve(db, cfg, m[1]); P.submitProof(db, cfg, bid, req.json(9 << 20)); return G.view(db, cfg, m[1]); }],
    ['GET', /^\/api\/g\/([A-Za-z0-9_-]+)\/file\/(payqr|visitor-qr)$/, (req, m) => {
      const bid = G.resolve(db, cfg, m[1]); const b = B.row(db, bid);
      let fid = null;
      if (m[2] === 'payqr') { if (B.money(db, bid).due_sen > 0) fid = P.getReceiving(db, cfg, b.property_id).qr_file_id; }
      else { const st = A.state(db, b); const v = A.visitorQr(db, bid); if (v && !['revoked', 'expired'].includes(st.status)) fid = v.file_id; }
      const f = F.get(db, fid); if (!f) throw new HttpError(404, 'Not available');
      return fileOut(f);
    }],
    ['GET', /^\/api\/g\/([A-Za-z0-9_-]+)\/docs\/(SH-[A-Z]{2,3}-\d{4}-\d{4})\.pdf$/, (req, m) => {
      const bid = G.resolve(db, cfg, m[1]);
      const d = db.prepare("SELECT * FROM documents WHERE serial=? AND booking_id=? AND audience='guest'").get(m[2], bid);
      if (!d) throw new HttpError(404, 'Not found');
      return pdfOut(d);
    }],
    // ---- checkout / refund (guest) ----
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/checkout$/, (req, m) => { const bid = G.resolve(db, cfg, m[1]); const b = B.row(db, bid); R.checkout(db, cfg, bid, req.json(14 << 20), 'guest:' + b.ref); return G.view(db, cfg, m[1]); }],
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/refund-destination$/, (req, m) => {
      const bid = G.resolve(db, cfg, m[1]); const b = B.row(db, bid); const body = req.json(9 << 20);
      if (db.prepare("SELECT 1 FROM refund_attempts WHERE booking_id=? AND status='transferred'").get(bid)) throw new HttpError(409, 'Refund already transferred', 'state');
      tx(db, () => { R.saveDestination(db, cfg, bid, body, 'guest:' + b.ref); R.refreshStatus(db, bid); });
      return G.view(db, cfg, m[1]);
    }],
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/review$/, (req, m) => { const bid = G.resolve(db, cfg, m[1]); const b = B.row(db, bid); require('./reviews').submit(db, bid, req.json(16384), 'guest:' + b.ref); return G.view(db, cfg, m[1]); }],
    ['GET', /^\/api\/host\/reviews$/, (req) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read'); return require('./reviews').list(db); }],
    ['POST', /^\/api\/host\/reviews\/([\w-]+)$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); return require('./reviews').update(db, s.actor, m[1], req.json()); }],
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/refund\/review$/, (req, m) => { const bid = G.resolve(db, cfg, m[1]); R.dispute(db, bid, req.json().message); return G.view(db, cfg, m[1]); }],
    ['GET', /^\/api\/g\/([A-Za-z0-9_-]+)\/evidence\/([\w-]+)$/, (req, m) => {
      const bid = G.resolve(db, cfg, m[1]);
      // Only photos that support an approved deduction on this booking.
      const ok = db.prepare('SELECT 1 FROM deposit_deductions WHERE booking_id=? AND evidence_file_id=? AND voided_at IS NULL').get(bid, m[2]);
      const f = ok && F.get(db, m[2]); if (!f) throw new HttpError(404, 'Not found');
      return fileOut(f);
    }],
    // ---- checkout / refund (host) ----
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/checkout$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); const body = req.json(); return R.checkout(db, cfg, m[1], { exception_note: body.reason }, s.actor); }],
    ['GET', /^\/api\/host\/bookings\/([\w-]+)\/refund\/reveal$/, (req, m) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'refund.confirm'); return R.revealDestination(db, cfg, s.actor, m[1]) || {}; }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/refund\/decide$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'refund.decide'); const body = req.json(14 << 20); return idem(req, 'refund.decide', () => R.decide(db, cfg, s.actor, m[1], body)); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/refund\/verify$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'refund.confirm'); return R.verifyDestination(db, s.actor, m[1]); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/refund\/confirm$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'refund.confirm'); const body = req.json(9 << 20); return idem(req, 'refund.confirm', () => R.confirmTransfer(db, cfg, s.actor, m[1], body)); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/refund\/fail$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'refund.confirm'); return R.markFailed(db, s.actor, m[1], req.json()); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/hk-link$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return HK.shareLink(db, cfg, s.actor, B.row(db, m[1]).id, !!req.json().renew); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/inspection$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return HK.inspect(db, cfg, m[1], req.json(14 << 20), s.actor); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/task\/(cleaning|laundry)$/, (req, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); const j = req.json(); return HK.setTask(db, m[1], m[2], j.status, s.actor, { deferred: j.deferred === true }); }],
    // ---- housekeeping task link (no host login; scoped to one turnover) ----
    ['GET', /^\/api\/hk\/([A-Za-z0-9_-]+)$/, (req, m) => HK.view(db, cfg, m[1])],
    ['POST', /^\/api\/hk\/([A-Za-z0-9_-]+)\/inspection$/, (req, m) => { const t = HK.resolve(db, cfg, m[1]); HK.inspect(db, cfg, t.booking_id, req.json(30 << 20), 'housekeeping:' + t.id); return HK.view(db, cfg, m[1]); }],
    ['POST', /^\/api\/hk\/([A-Za-z0-9_-]+)\/task\/(cleaning|laundry)$/, (req, m) => { const t = HK.resolve(db, cfg, m[1]); const j = req.json(); HK.setTask(db, t.booking_id, m[2], j.status, 'housekeeping:' + t.id, { deferred: j.deferred === true }); return HK.view(db, cfg, m[1]); }],
    // ---- finance (P05) ----
    ...(() => {
      const rd = (perm) => (req) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, perm); return s; };
      const wr = (req) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'finance.write'); return s; };
      const q = (url) => ({ from: url.searchParams.get('from') || undefined, to: url.searchParams.get('to') || undefined, property: url.searchParams.get('property') || undefined, status: url.searchParams.get('status') || undefined });
      const R_ = rd('finance.read');
      return [
        ['GET', /^\/api\/host\/finance\/summary$/, (req, m, url) => { R_(req); return FN.summary(db, q(url)); }],
        ['GET', /^\/api\/host\/finance\/meta$/, (req) => { R_(req); return { out_categories: FN.OUT_CATS, expense_categories: FN.EXPENSE_CATS, in_categories: FN.IN_CATS, bases: FN.BASES, payee_kinds: FN.PAYEE_KINDS, properties: db.prepare('SELECT id, name FROM properties ORDER BY name').all() }; }],
        ['GET', /^\/api\/host\/finance\/ledger$/, (req, m, url) => { R_(req); return { rows: FN.ledger(db, q(url)), duplicates: FN.duplicates(db) }; }],
        ['POST', /^\/api\/host\/finance\/reconcile$/, (req) => { const s = wr(req); const b = req.json(); return FN.reconcile(db, s.actor, b.ids, b.on !== false); }],
        ['POST', /^\/api\/host\/finance\/transactions\/([\w-]+)\/reverse$/, (req, m) => { const s = wr(req); const b = req.json(); return idem(req, 'txn.reverse', () => FN.reverse(db, cfg, s.actor, m[1], b.reason)); }],
        ['GET', /^\/api\/host\/finance\/payees$/, (req) => { R_(req); return { payees: FN.listPayees(db), agreements: FN.listAgreements(db) }; }],
        ['POST', /^\/api\/host\/finance\/payees$/, (req) => { const s = wr(req); return FN.savePayee(db, cfg, s.actor, req.json()); }],
        ['GET', /^\/api\/host\/finance\/payees\/([\w-]+)\/reveal$/, (req, m) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'finance.write'); return FN.revealPayee(db, cfg, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/finance\/agreements$/, (req) => { const s = wr(req); return FN.saveAgreement(db, cfg, s.actor, req.json(14 << 20)); }],
        ['POST', /^\/api\/host\/finance\/agreements\/([\w-]+)\/end$/, (req, m) => { const s = wr(req); return FN.endAgreement(db, s.actor, m[1], req.json().effective_to); }],
        ['GET', /^\/api\/host\/finance\/payouts$/, (req) => { R_(req); return { payouts: FN.listPayouts(db), not_in_payout: FN.otaExpected(db) }; }],
        ['POST', /^\/api\/host\/finance\/payouts$/, (req) => { const s = wr(req); return FN.createPayout(db, cfg, s.actor, req.json(14 << 20)); }],
        ['POST', /^\/api\/host\/finance\/payouts\/([\w-]+)\/receive$/, (req, m) => { const s = wr(req); const b = req.json(); return idem(req, 'payout.receive', () => FN.receivePayout(db, cfg, s.actor, m[1], b)); }],
        ['POST', /^\/api\/host\/finance\/payouts\/([\w-]+)\/resolve$/, (req, m) => { const s = wr(req); return FN.resolvePayout(db, s.actor, m[1], req.json()); }],
        ['GET', /^\/api\/host\/finance\/expenses$/, (req, m, url) => { R_(req); return { expenses: FN.listExpenses(db, q(url)) }; }],
        ['POST', /^\/api\/host\/finance\/expenses$/, (req) => { const s = wr(req); const b = req.json(14 << 20); return idem(req, 'expense.create', () => FN.createExpense(db, cfg, s.actor, b)); }],
        ['POST', /^\/api\/host\/finance\/expenses\/([\w-]+)\/pay$/, (req, m) => { const s = wr(req); const b = req.json(14 << 20); return idem(req, 'expense.pay', () => FN.payExpense(db, cfg, s.actor, m[1], b)); }],
        ['POST', /^\/api\/host\/finance\/expenses\/([\w-]+)\/void$/, (req, m) => { const s = wr(req); return FN.voidExpense(db, s.actor, m[1], req.json().reason); }],
        ['GET', /^\/api\/host\/finance\/files\/([\w-]+)$/, (req, m) => { R_(req); const f = F.get(db, m[1]); if (!f || f.visibility !== 'internal') throw new HttpError(404, 'Not found'); return fileOut(f); }],
        ['POST', /^\/api\/host\/finance\/receipts$/, (req) => { const s = wr(req); const b = req.json(14 << 20); return idem(req, 'receipt.other', () => FN.receiveOther(db, cfg, s.actor, b)); }],
        ['POST', /^\/api\/host\/go-live$/, (req) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'finance.write'); return require('./golive').goLive(db, cfg, s, req.json()); }],
        ['GET', /^\/api\/host\/past-stays$/, (req, m, url) => { R_(req); const g = (k) => url.searchParams.get(k) || undefined; return OPS.pastStays(db, { property: g('property'), month: g('month'), missing: g('missing') === '1' }); }],
        ['POST', /^\/api\/host\/bookings\/([\w-]+)\/stay-cost$/, (req, m) => { const s = wr(req); const b = req.json(); return idem(req, 'stay.cost', () => OPS.addStayCost(db, cfg, s.actor, m[1], b)); }],
        ['POST', /^\/api\/host\/bookings\/([\w-]+)\/stay-value$/, (req, m) => { const s = wr(req); return OPS.setStayValue(db, s.actor, m[1], req.json()); }],
        ['POST', /^\/api\/host\/bookings\/import$/, (req) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); return B.importCsv(db, cfg, s.actor, req.json(4 << 20)); }],
        ['POST', /^\/api\/host\/finance\/quick-setup$/, (req) => { const s = wr(req); return FN.quickSetup(db, cfg, s.actor, req.json()); }],
        ['GET', /^\/api\/host\/finance\/recurring$/, (req) => { R_(req); return { bills: FN.listRecurring(db) }; }],
        ['POST', /^\/api\/host\/finance\/recurring$/, (req) => { const s = wr(req); return FN.saveRecurring(db, s.actor, req.json()); }],
        ['POST', /^\/api\/host\/finance\/recurring\/([\w-]+)\/post$/, (req, m) => { const s = wr(req); const b = req.json(14 << 20); return idem(req, 'recurring.post', () => FN.postRecurring(db, cfg, s.actor, m[1], b)); }],
        ['GET', /^\/api\/host\/finance\/owner-wallets$/, (req) => { R_(req); return { wallets: FN.ownerWallets(db) }; }],
        ['POST', /^\/api\/host\/finance\/owner-wallets\/([\w-]+)\/transfer$/, (req, m) => { const s = wr(req); const b = req.json(9 << 20); return idem(req, 'owner.transfer', () => FN.ownerTransfer(db, cfg, s.actor, m[1], b)); }],
        ['GET', /^\/api\/host\/finance\/settlements$/, (req) => { R_(req); return { settlements: FN.listSettlements(db) }; }],
        ['POST', /^\/api\/host\/finance\/settlements\/preview$/, (req) => { R_(req); return FN.calcSettlement(db, req.json()); }],
        ['POST', /^\/api\/host\/finance\/settlements$/, (req) => { const s = wr(req); return FN.createSettlement(db, s.actor, req.json()); }],
        ['POST', /^\/api\/host\/finance\/settlements\/([\w-]+)\/approve$/, (req, m) => { const s = wr(req); return FN.approveSettlement(db, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/finance\/settlements\/([\w-]+)\/pay$/, (req, m) => { const s = wr(req); const b = req.json(9 << 20); return idem(req, 'settlement.pay', () => FN.paySettlement(db, cfg, s.actor, m[1], b)); }],
        ['POST', /^\/api\/host\/finance\/settlements\/([\w-]+)\/void$/, (req, m) => { const s = wr(req); return FN.voidSettlement(db, s.actor, m[1], req.json().reason); }],
        ['GET', /^\/api\/host\/finance\/report$/, (req, m, url) => { rd('finance.read')(req); return FN.report(db, q(url)); }],
        ['GET', /^\/api\/host\/finance\/report\.csv$/, (req, m, url) => { const s = rd('reports.export')(req); const r = FN.report(db, q(url)); audit_(s, 'report.export', r.period);
          return csvOut(`safehauss-report-${r.period.from}-${r.period.to}.csv`, '\ufeff' + FN.reportCsv(r)); }],
        ['GET', /^\/api\/host\/finance\/documents$/, (req) => { R_(req); return { documents: docRegister(db, Object.fromEntries(req.query || [])) }; }],
      ];
    })(),
    // ---- operations (P06) ----
    ...(() => {
      const rd = (req, perm = 'booking.read') => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, perm); return s; };
      const wr = (req, perm = 'ops.write') => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, perm); return s; };
      const prop = (url) => url.searchParams.get('property') || undefined;
      const per = (url) => ({ from: url.searchParams.get('from'), to: url.searchParams.get('to'), property: prop(url) });
      return [
        ['GET', /^\/api\/host\/ops$/, (req, m, url) => { rd(req); return { stock: OPS.stock(db, prop(url)), shopping: OPS.shoppingList(db, prop(url)), maintenance: OPS.maintenance(db, prop(url)), rates: OPS.rates(db), alerts: OPS.alerts(db), stock_categories: OPS.STOCK_CATS }; }],
        ['POST', /^\/api\/host\/ops\/stock$/, (req) => { const s = wr(req); const b = req.json(); return b.suggested ? OPS.addSuggestedStock(db, s.actor, b.property_id) : OPS.addStock(db, s.actor, b); }],
        ['POST', /^\/api\/host\/ops\/stock\/levels$/, (req) => { const s = wr(req); const b = req.json(); return OPS.setLevels(db, s.actor, null, b.levels); }],
        ['POST', /^\/api\/host\/ops\/stock\/purchase$/, (req) => { const s = wr(req, 'finance.write'); const b = req.json(14 << 20); return idem(req, 'stock.purchase', () => OPS.purchase(db, cfg, s.actor, b)); }],
        ['POST', /^\/api\/host\/ops\/stock\/([\w-]+)\/archive$/, (req, m) => { const s = wr(req); return OPS.archiveStock(db, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/ops\/maintenance$/, (req) => { const s = wr(req); const b = req.json(); return b.suggested ? OPS.addSuggestedMaintenance(db, s.actor, b.property_id) : OPS.addMaintenance(db, s.actor, b); }],
        ['POST', /^\/api\/host\/ops\/maintenance\/([\w-]+)\/done$/, (req, m) => { const s = wr(req); const b = req.json(14 << 20); if (b.amount) auth.requirePerm(s, 'finance.write'); return idem(req, 'maint.done', () => OPS.doneMaintenance(db, cfg, s.actor, m[1], b)); }],
        ['POST', /^\/api\/host\/ops\/maintenance\/([\w-]+)\/block$/, (req, m) => { const s = wr(req, 'booking.write'); return OPS.blockForMaintenance(db, s.actor, m[1], req.json()); }],
        ['POST', /^\/api\/host\/ops\/maintenance\/([\w-]+)\/release$/, (req, m) => { const s = wr(req, 'booking.write'); return OPS.releaseMaintenanceBlock(db, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/ops\/maintenance\/([\w-]+)\/archive$/, (req, m) => { const s = wr(req); return OPS.archiveMaintenance(db, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/ops\/rates$/, (req) => { const s = wr(req, 'finance.write'); return OPS.setRate(db, s.actor, req.json()); }],
        ['GET', /^\/api\/host\/ops\/report$/, (req, m, url) => { rd(req, 'finance.read'); return OPS.opsReport(db, per(url)); }],
        ['GET', /^\/api\/host\/ops\/report\/(occupancy|turnovers|deposits|stock|maintenance)\.csv$/, (req, m, url) => { const s = rd(req, 'reports.export'); const r = OPS.opsReport(db, per(url)); audit_(s, 'report.export', { section: m[1], ...r.period });
          return csvOut(`safehauss-${m[1]}-${r.period.from}-${r.period.to}.csv`, '\ufeff' + OPS.opsCsv(r, m[1])); }],
        ['GET', /^\/api\/host\/ops\/filing$/, (req) => { rd(req, 'finance.read'); return OPS.filingStatus(db, cfg); }],
        ['POST', /^\/api\/host\/ops\/filing\/run$/, (req) => { const s = wr(req, 'finance.write'); const b = req.json(); return OPS.fileDocuments(db, cfg, s.actor, { adapter: b.adapter }); }],
        ['POST', /^\/api\/host\/ops\/filing\/ping$/, (req) => { wr(req, 'finance.write'); const D = require('./drive'); if (!D.configured(cfg)) throw new HttpError(409, 'Google Drive bridge is not set up yet', 'not_configured'); return then_(D.ping(cfg), (x) => x, (e) => { throw new HttpError(502, e.message, e.code); }); }],
        ['GET', /^\/api\/host\/ops\/finance-os\.(json|csv)$/, (req, m, url) => { const s = rd(req, 'reports.export'); const x = OPS.journals(db, cfg, per(url)); audit_(s, 'financeos.export', { ...x.period, ok: x.validation.ok, count: x.validation.count });
          if (m[1] === 'json') return x;
          return csvOut(`safehauss-journals-${x.period.from}-${x.period.to}.csv`, '\ufeff' + OPS.journalsCsv(x)); }],
        // housekeeping link: stock check for this property only
        ['POST', /^\/api\/hk\/([A-Za-z0-9_-]+)\/stock$/, (req, m) => { const t = HK.resolve(db, cfg, m[1]); const b = db.prepare('SELECT property_id FROM bookings WHERE id=?').get(t.booking_id); OPS.setLevels(db, 'housekeeping:' + t.id, b.property_id, req.json().levels, t.booking_id); return HK.view(db, cfg, m[1]); }],
      ];
    })(),
    ['GET', /^\/api\/health$/, () => ({ ok: true, schema: db.prepare("SELECT v FROM meta WHERE k='schema_version'").get().v, staging: cfg.staging,
      ...(cfg.setupTokenHash && !db.prepare('SELECT 1 FROM host_users WHERE active=1').get() ? { needs_setup: true } : {}) })],
    // First-time setup (Apps Script): claim the empty system with the one-time token from the owner's script log.
    ['POST', /^\/api\/host\/setup$/, (req) => {
      const body = req.json(4096);
      if (!cfg.setupTokenHash || db.prepare('SELECT 1 FROM host_users WHERE active=1').get()) throw new HttpError(409, 'Setup is already done — sign in with your host code', 'setup_done');
      if (cfg.setupTokenExpires && now() > cfg.setupTokenExpires) throw new HttpError(410, 'Setup token expired — run setup again in Apps Script', 'setup_expired');
      const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      if (db.prepare("SELECT COUNT(*) n FROM login_attempts WHERE ip='setup' AND ok=0 AND at>?").get(since).n >= 10) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.', 'rate_limited');
      const okTok = typeof body.token === 'string' && auth.safeEqualHex(sha256(body.token), cfg.setupTokenHash);
      db.prepare('INSERT INTO login_attempts (ip, ok, at) VALUES (?,?,?)').run('setup', okTok ? 1 : 0, now());
      if (!okTok) throw new HttpError(401, 'Setup token is not correct', 'bad_token');
      const name = String(body.name || 'Host').trim().slice(0, 60) || 'Host';
      const r = tx(db, () => {
        const hid = auth.createHostUser(db, { name, role: 'admin', code: body.code });
        audit(db, 'host:' + hid, 'setup', 'host_user', hid);
        return body.demo && cfg.staging ? require('./demo').seedDemo(db, cfg).length : 0;
      });
      if (cfg.onSetupDone) cfg.onSetupDone();
      return { ok: true, demo_bookings: r };
    }],
  ];

  function handle(req) {
    req.headers = req.headers || {};
    req.json = (limit) => parseBody(req.raw, limit);
    const p = req.path;
    const done = (out) => {
      if (out && out.file) return { status: 200, file: out.file };
      if (out && out[SESSION]) return { status: 200, json: out.body, session: out[SESSION] };
      return { status: 200, json: out === undefined ? {} : out };
    };
    const fail = (e) => {
      const status = e instanceof HttpError ? e.status : 500;
      return { status, json: { error: status === 500 ? 'Something went wrong. Please try again.' : e.message, code: e.code, details: e.details }, error: status === 500 ? e : undefined };
    };
    try {
      for (const [method, re, fn] of routes) {
        const m = p.match(re);
        if (m && req.method === method) {
          const out = fn(req, m, { searchParams: req.query || new URLSearchParams() });
          return isThen(out) ? out.then(done, fail) : done(out);
        }
      }
      throw new HttpError(404, 'Not found');
    } catch (e) { return fail(e); }
  }
  return { handle, db, cfg, routes };
}
module.exports = { createRouter, parseBody, then_ };
