'use strict';
// HTTP server (node:http, no framework). Routes: /host, /g/:token, /api/host/*, /api/g/:token/*.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { ROOT, loadConfig, openDb, HttpError, now, tx } = require('./core');
const { ensureSetup } = require('./setup');
const auth = require('./auth');
const B = require('./bookings');
const G = require('./guest');
const T = require('./today');
const P = require('./payments');
const A = require('./access');
const F = require('./files');
const PDF = require('./pdf');
const R = require('./refunds');
const HK = require('./housekeeping');
const FN = require('./finance');
const OPS = require('./ops');

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const SEC_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; frame-src https://www.youtube-nocookie.com; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};
const redact = (u) => u.replace(/\/(g|hk)\/[A-Za-z0-9_-]+/g, '/$1/[token]');

function cookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
function send(res, status, body, headers = {}) {
  const isObj = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, { ...SEC_HEADERS, ...(isObj ? { 'Content-Type': 'application/json; charset=utf-8' } : {}), ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readJson(req, limit = 1 << 20) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    // Over the limit: stop buffering but drain, so the client gets a clean 413 instead of a reset.
    req.on('data', c => { n += c.length; if (n <= limit) chunks.push(c); else chunks.length = 0; });
    req.on('end', () => { if (n > limit) return reject(new HttpError(413, 'File is too large (max 6 MB)')); if (!chunks.length) return resolve({}); let v; try { v = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reject(new HttpError(400, 'Invalid JSON')); } if (!v || typeof v !== 'object' || Array.isArray(v)) return reject(new HttpError(400, 'Expected a JSON object')); resolve(v); });
    req.on('error', reject);
  });
}
function serveFile(res, file, extra = {}) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    const ext = path.extname(file);
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size,
      'Cache-Control': /\.(webp|jpg|png|woff2)$/.test(ext) ? 'public, max-age=604800' : 'no-cache', ...extra });
    fs.createReadStream(file).pipe(res);
  });
}
function safeJoin(base, rel) { const p = path.normalize(path.join(base, rel)); return p.startsWith(base + path.sep) ? p : null; }

function createApp(cfgOver = {}) {
  const cfg = loadConfig(cfgOver);
  const db = openDb(cfg.dbPath);
  ensureSetup(db);
  db.__cfg = cfg; // for modules that issue documents from deep inside a task (housekeeping rate → expense)
  // Behind a trusted proxy use the LAST X-Forwarded-For hop (added by the proxy); earlier hops are client-supplied and spoofable.
  const ipOf = (req) => (cfg.trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean).pop() : '') || req.socket.remoteAddress || '?';

  function hostSession(req, { mutate }) {
    const s = auth.session(db, cookies(req).sh_host);
    if (!s) throw new HttpError(401, 'Please enter your host code', 'no_session');
    if (mutate && req.headers['x-csrf'] !== s.csrf) throw new HttpError(403, 'Security check failed — reload the page', 'csrf');
    return s;
  }
  // Idempotency for host POSTs: same key → same response, no double effect.
  const audit_ = (s, action, after) => require('./core').audit(db, s.actor, action, 'report', null, null, after);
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

  const routes = [
    // ---- host auth ----
    ['POST', /^\/api\/host\/login$/, async (req, res) => {
      const body = await readJson(req, 4096);
      const r = auth.login(db, cfg, { code: body.code, ip: ipOf(req) });
      const cookie = `sh_host=${r.sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${cfg.sessionHours * 3600}${cfg.secureCookies ? '; Secure' : ''}`;
      return send(res, 200, { user: r.user, csrf: r.csrf, expiresAt: r.expiresAt }, { 'Set-Cookie': cookie, 'Cache-Control': 'no-store' });
    }],
    ['POST', /^\/api\/host\/logout$/, async (req, res) => {
      auth.logout(db, cookies(req).sh_host);
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'sh_host=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }],
    ['GET', /^\/api\/host\/me$/, async (req) => { const s = hostSession(req, { mutate: false }); return { user: { name: s.name, role: s.role }, csrf: s.csrf }; }],
    ['GET', /^\/api\/host\/units$/, async (req) => {
      hostSession(req, { mutate: false });
      return { units: db.prepare('SELECT u.id, u.name, u.max_guests, u.property_id, p.name property, p.checkin_time, p.checkout_time, p.deposit_default_sen FROM units u JOIN properties p ON p.id=u.property_id WHERE u.active=1 ORDER BY p.id, u.id').all(),
        policies: db.prepare('SELECT property_id, source, allow_offplatform, policy_verified_at FROM source_policies').all() };
    }],
    ['GET', /^\/api\/host\/today$/, async (req, res, m, url) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      return T.today(db, cfg, Object.fromEntries(url.searchParams));
    }],
    // ---- bookings ----
    ['GET', /^\/api\/host\/bookings$/, async (req, res, m, url) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      return { bookings: B.list(db, Object.fromEntries(url.searchParams)) };
    }],
    ['POST', /^\/api\/host\/bookings$/, async (req) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write');
      const body = await readJson(req);
      return idem(req, 'booking.create', () => B.create(db, cfg, s.actor, body));
    }],
    ['GET', /^\/api\/host\/bookings\/([\w-]+)$/, async (req, res, m) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      return B.hostView(db, cfg, m[1]);
    }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/stay$/, async (req, res, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write');
      return B.updateStay(db, cfg, s.actor, m[1], await readJson(req));
    }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/(cancel|no_show)$/, async (req, res, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write');
      return B.setStatus(db, cfg, s.actor, m[1], m[2] === 'cancel' ? 'cancelled' : 'no_show', await readJson(req));
    }],
    ['GET', /^\/api\/host\/bookings\/([\w-]+)\/share$/, async (req, res, m) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      return B.share(db, cfg, B.row(db, m[1]).id);
    }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/link\/(revoke|reissue)$/, async (req, res, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write');
      const body = await readJson(req);
      return m[2] === 'revoke' ? B.revokeLink(db, cfg, s.actor, m[1], body.reason) : B.reissueLink(db, cfg, s.actor, m[1], body.reason);
    }],
    ['POST', /^\/api\/host\/blocks$/, async (req) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); return B.createBlock(db, s.actor, await readJson(req)); }],
    ['POST', /^\/api\/host\/blocks\/([\w-]+)\/release$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); return B.releaseBlock(db, s.actor, m[1]); }],
    ['GET', /^\/api\/host\/calendar$/, async (req, res, m, url) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      return B.calendar(db, Object.fromEntries(url.searchParams));
    }],
    // ---- guest (token scoped) ----
    ['GET', /^\/api\/g\/([A-Za-z0-9_-]+)$/, async (req, res, m) => G.view(db, cfg, m[1])],
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/arrival$/, async (req, res, m) => G.saveArrival(db, cfg, m[1], await readJson(req, 16384))],
    // ---- payments (host) ----
    ['GET', /^\/api\/host\/proofs$/, async (req) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'payment.review'); return { proofs: P.pendingProofs(db) }; }],
    ['POST', /^\/api\/host\/proofs\/([\w-]+)\/approve$/, async (req, res, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'payment.review');
      const body = await readJson(req);
      return idem(req, 'proof.approve', () => P.approve(db, cfg, s.actor, m[1], body));
    }],
    ['POST', /^\/api\/host\/proofs\/([\w-]+)\/reject$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'payment.review'); return P.reject(db, s.actor, m[1], await readJson(req)); }],
    ['GET', /^\/api\/host\/files\/([\w-]+)$/, async (req, res, m) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      const f = F.get(db, m[1]); if (!f) throw new HttpError(404, 'Not found');
      F.send(res, cfg, f, SEC_HEADERS);
    }],
    ['GET', /^\/api\/host\/docs\/(SH-[A-Z]{2,3}-\d{4}-\d{4})\.pdf$/, async (req, res, m) => {
      const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'booking.read');
      const d = db.prepare('SELECT * FROM documents WHERE serial=?').get(m[1]); if (!d) throw new HttpError(404, 'Not found');
      const buf = await PDF.toBuffer(d);
      res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': 'application/pdf', 'Content-Length': buf.length, 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="${d.serial}.pdf"` }); res.end(buf);
    }],
    ['GET', /^\/api\/host\/properties\/(kajang2|suterabay)\/receiving$/, async (req, res, m) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'settings.read'); return P.getReceiving(db, cfg, m[1]); }],
    ['POST', /^\/api\/host\/properties\/(kajang2|suterabay)\/receiving$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return P.setReceiving(db, cfg, s.actor, m[1], await readJson(req, 9 << 20)); }],
    ['GET', /^\/api\/host\/properties\/(kajang2|suterabay)\/secrets$/, async (req, res, m) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'ops.write'); return { items: A.listSecrets(db, cfg, m[1]) }; }],
    ['POST', /^\/api\/host\/properties\/(kajang2|suterabay)\/secrets$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return { items: A.setSecrets(db, cfg, s.actor, m[1], (await readJson(req)).items) }; }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/access\/(release|revoke)$/, async (req, res, m) => {
      const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); const body = await readJson(req);
      return m[2] === 'release' ? A.override(db, s.actor, m[1], body.reason) : A.revoke(db, s.actor, m[1], body.reason);
    }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/visitor-qr$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); return A.setVisitorQr(db, cfg, s.actor, m[1], await readJson(req, 9 << 20)); }],
    // ---- payments / files (guest, token scoped) ----
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/proofs$/, async (req, res, m) => { const bid = G.resolve(db, cfg, m[1]); P.submitProof(db, cfg, bid, await readJson(req, 9 << 20)); return G.view(db, cfg, m[1]); }],
    ['GET', /^\/api\/g\/([A-Za-z0-9_-]+)\/file\/(payqr|visitor-qr)$/, async (req, res, m) => {
      const bid = G.resolve(db, cfg, m[1]); const b = B.row(db, bid);
      let fid = null;
      if (m[2] === 'payqr') { if (B.money(db, bid).due_sen > 0) fid = P.getReceiving(db, cfg, b.property_id).qr_file_id; }
      else { const st = A.state(db, b); const v = A.visitorQr(db, bid); if (v && !['revoked', 'expired'].includes(st.status)) fid = v.file_id; }
      const f = F.get(db, fid); if (!f) throw new HttpError(404, 'Not available');
      F.send(res, cfg, f, SEC_HEADERS);
    }],
    ['GET', /^\/api\/g\/([A-Za-z0-9_-]+)\/docs\/(SH-[A-Z]{2,3}-\d{4}-\d{4})\.pdf$/, async (req, res, m) => {
      const bid = G.resolve(db, cfg, m[1]);
      const d = db.prepare("SELECT * FROM documents WHERE serial=? AND booking_id=? AND audience='guest'").get(m[2], bid);
      if (!d) throw new HttpError(404, 'Not found');
      const buf = await PDF.toBuffer(d);
      res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': 'application/pdf', 'Content-Length': buf.length, 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="${d.serial}.pdf"` }); res.end(buf);
    }],
    // ---- checkout / refund (guest) ----
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/checkout$/, async (req, res, m) => { const bid = G.resolve(db, cfg, m[1]); const b = B.row(db, bid); R.checkout(db, cfg, bid, await readJson(req, 14 << 20), 'guest:' + b.ref); return G.view(db, cfg, m[1]); }],
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/refund-destination$/, async (req, res, m) => {
      const bid = G.resolve(db, cfg, m[1]); const b = B.row(db, bid); const body = await readJson(req, 9 << 20);
      if (db.prepare("SELECT 1 FROM refund_attempts WHERE booking_id=? AND status='transferred'").get(bid)) throw new HttpError(409, 'Refund already transferred', 'state');
      tx(db, () => { R.saveDestination(db, cfg, bid, body, 'guest:' + b.ref); R.refreshStatus(db, bid); });
      return G.view(db, cfg, m[1]);
    }],
    ['POST', /^\/api\/g\/([A-Za-z0-9_-]+)\/refund\/review$/, async (req, res, m) => { const bid = G.resolve(db, cfg, m[1]); R.dispute(db, bid, (await readJson(req)).message); return G.view(db, cfg, m[1]); }],
    ['GET', /^\/api\/g\/([A-Za-z0-9_-]+)\/evidence\/([\w-]+)$/, async (req, res, m) => {
      const bid = G.resolve(db, cfg, m[1]);
      // Only photos that support an approved deduction on this booking.
      const ok = db.prepare('SELECT 1 FROM deposit_deductions WHERE booking_id=? AND evidence_file_id=? AND voided_at IS NULL').get(bid, m[2]);
      const f = ok && F.get(db, m[2]); if (!f) throw new HttpError(404, 'Not found');
      F.send(res, cfg, f, SEC_HEADERS);
    }],
    // ---- checkout / refund (host) ----
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/checkout$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'booking.write'); const body = await readJson(req); return R.checkout(db, cfg, m[1], { exception_note: body.reason }, s.actor); }],
    ['GET', /^\/api\/host\/bookings\/([\w-]+)\/refund\/reveal$/, async (req, res, m) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'refund.confirm'); return R.revealDestination(db, cfg, s.actor, m[1]) || {}; }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/refund\/decide$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'refund.decide'); const body = await readJson(req, 14 << 20); return idem(req, 'refund.decide', () => R.decide(db, cfg, s.actor, m[1], body)); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/refund\/verify$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'refund.confirm'); return R.verifyDestination(db, s.actor, m[1]); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/refund\/confirm$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'refund.confirm'); const body = await readJson(req, 9 << 20); return idem(req, 'refund.confirm', () => R.confirmTransfer(db, cfg, s.actor, m[1], body)); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/refund\/fail$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'refund.confirm'); return R.markFailed(db, s.actor, m[1], await readJson(req)); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/hk-link$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return HK.shareLink(db, cfg, s.actor, B.row(db, m[1]).id, !!(await readJson(req)).renew); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/inspection$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return HK.inspect(db, cfg, m[1], await readJson(req, 14 << 20), s.actor); }],
    ['POST', /^\/api\/host\/bookings\/([\w-]+)\/task\/(cleaning|laundry)$/, async (req, res, m) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'ops.write'); return HK.setTask(db, m[1], m[2], (await readJson(req)).status, s.actor); }],
    // ---- housekeeping task link (no host login; scoped to one turnover) ----
    ['GET', /^\/api\/hk\/([A-Za-z0-9_-]+)$/, async (req, res, m) => HK.view(db, cfg, m[1])],
    ['POST', /^\/api\/hk\/([A-Za-z0-9_-]+)\/inspection$/, async (req, res, m) => { const t = HK.resolve(db, cfg, m[1]); HK.inspect(db, cfg, t.booking_id, await readJson(req, 30 << 20), 'housekeeping:' + t.id); return HK.view(db, cfg, m[1]); }],
    ['POST', /^\/api\/hk\/([A-Za-z0-9_-]+)\/task\/(cleaning|laundry)$/, async (req, res, m) => { const t = HK.resolve(db, cfg, m[1]); HK.setTask(db, t.booking_id, m[2], (await readJson(req)).status, 'housekeeping:' + t.id); return HK.view(db, cfg, m[1]); }],
    // ---- finance (P05) ----
    ...(() => {
      const rd = (perm) => (req) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, perm); return s; };
      const wr = (req) => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, 'finance.write'); return s; };
      const q = (url) => ({ from: url.searchParams.get('from') || undefined, to: url.searchParams.get('to') || undefined, property: url.searchParams.get('property') || undefined, status: url.searchParams.get('status') || undefined });
      const R_ = rd('finance.read');
      return [
        ['GET', /^\/api\/host\/finance\/summary$/, async (req, res, m, url) => { R_(req); return FN.summary(db, q(url)); }],
        ['GET', /^\/api\/host\/finance\/meta$/, async (req) => { R_(req); return { out_categories: FN.OUT_CATS, expense_categories: FN.EXPENSE_CATS, in_categories: FN.IN_CATS, bases: FN.BASES, payee_kinds: FN.PAYEE_KINDS, properties: db.prepare('SELECT id, name FROM properties ORDER BY name').all() }; }],
        ['GET', /^\/api\/host\/finance\/ledger$/, async (req, res, m, url) => { R_(req); return { rows: FN.ledger(db, q(url)), duplicates: FN.duplicates(db) }; }],
        ['POST', /^\/api\/host\/finance\/reconcile$/, async (req) => { const s = wr(req); const b = await readJson(req); return FN.reconcile(db, s.actor, b.ids, b.on !== false); }],
        ['POST', /^\/api\/host\/finance\/transactions\/([\w-]+)\/reverse$/, async (req, res, m) => { const s = wr(req); const b = await readJson(req); return idem(req, 'txn.reverse', () => FN.reverse(db, cfg, s.actor, m[1], b.reason)); }],
        ['GET', /^\/api\/host\/finance\/payees$/, async (req) => { R_(req); return { payees: FN.listPayees(db), agreements: FN.listAgreements(db) }; }],
        ['POST', /^\/api\/host\/finance\/payees$/, async (req) => { const s = wr(req); return FN.savePayee(db, cfg, s.actor, await readJson(req)); }],
        ['GET', /^\/api\/host\/finance\/payees\/([\w-]+)\/reveal$/, async (req, res, m) => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, 'finance.write'); return FN.revealPayee(db, cfg, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/finance\/agreements$/, async (req) => { const s = wr(req); return FN.saveAgreement(db, cfg, s.actor, await readJson(req, 14 << 20)); }],
        ['POST', /^\/api\/host\/finance\/agreements\/([\w-]+)\/end$/, async (req, res, m) => { const s = wr(req); return FN.endAgreement(db, s.actor, m[1], (await readJson(req)).effective_to); }],
        ['GET', /^\/api\/host\/finance\/payouts$/, async (req) => { R_(req); return { payouts: FN.listPayouts(db), not_in_payout: FN.otaExpected(db) }; }],
        ['POST', /^\/api\/host\/finance\/payouts$/, async (req) => { const s = wr(req); return FN.createPayout(db, cfg, s.actor, await readJson(req, 14 << 20)); }],
        ['POST', /^\/api\/host\/finance\/payouts\/([\w-]+)\/receive$/, async (req, res, m) => { const s = wr(req); const b = await readJson(req); return idem(req, 'payout.receive', () => FN.receivePayout(db, cfg, s.actor, m[1], b)); }],
        ['POST', /^\/api\/host\/finance\/payouts\/([\w-]+)\/resolve$/, async (req, res, m) => { const s = wr(req); return FN.resolvePayout(db, s.actor, m[1], await readJson(req)); }],
        ['GET', /^\/api\/host\/finance\/expenses$/, async (req, res, m, url) => { R_(req); return { expenses: FN.listExpenses(db, q(url)) }; }],
        ['POST', /^\/api\/host\/finance\/expenses$/, async (req) => { const s = wr(req); const b = await readJson(req, 14 << 20); return idem(req, 'expense.create', () => FN.createExpense(db, cfg, s.actor, b)); }],
        ['POST', /^\/api\/host\/finance\/expenses\/([\w-]+)\/pay$/, async (req, res, m) => { const s = wr(req); const b = await readJson(req, 14 << 20); return idem(req, 'expense.pay', () => FN.payExpense(db, cfg, s.actor, m[1], b)); }],
        ['POST', /^\/api\/host\/finance\/expenses\/([\w-]+)\/void$/, async (req, res, m) => { const s = wr(req); return FN.voidExpense(db, s.actor, m[1], (await readJson(req)).reason); }],
        ['GET', /^\/api\/host\/finance\/files\/([\w-]+)$/, async (req, res, m) => { R_(req); const f = F.get(db, m[1]); if (!f || f.visibility !== 'internal') throw new HttpError(404, 'Not found'); F.send(res, cfg, f, SEC_HEADERS); }],
        ['POST', /^\/api\/host\/finance\/receipts$/, async (req) => { const s = wr(req); const b = await readJson(req, 14 << 20); return idem(req, 'receipt.other', () => FN.receiveOther(db, cfg, s.actor, b)); }],
        ['GET', /^\/api\/host\/finance\/settlements$/, async (req) => { R_(req); return { settlements: FN.listSettlements(db) }; }],
        ['POST', /^\/api\/host\/finance\/settlements\/preview$/, async (req) => { R_(req); return FN.calcSettlement(db, await readJson(req)); }],
        ['POST', /^\/api\/host\/finance\/settlements$/, async (req) => { const s = wr(req); return FN.createSettlement(db, s.actor, await readJson(req)); }],
        ['POST', /^\/api\/host\/finance\/settlements\/([\w-]+)\/approve$/, async (req, res, m) => { const s = wr(req); return FN.approveSettlement(db, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/finance\/settlements\/([\w-]+)\/pay$/, async (req, res, m) => { const s = wr(req); const b = await readJson(req, 9 << 20); return idem(req, 'settlement.pay', () => FN.paySettlement(db, cfg, s.actor, m[1], b)); }],
        ['POST', /^\/api\/host\/finance\/settlements\/([\w-]+)\/void$/, async (req, res, m) => { const s = wr(req); return FN.voidSettlement(db, s.actor, m[1], (await readJson(req)).reason); }],
        ['GET', /^\/api\/host\/finance\/report$/, async (req, res, m, url) => { rd('finance.read')(req); return FN.report(db, q(url)); }],
        ['GET', /^\/api\/host\/finance\/report\.csv$/, async (req, res, m, url) => { const s = rd('reports.export')(req); const r = FN.report(db, q(url)); audit_(s, 'report.export', r.period);
          const body = '\ufeff' + FN.reportCsv(r); res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="safehauss-report-${r.period.from}-${r.period.to}.csv"` }); res.end(body); }],
        ['GET', /^\/api\/host\/finance\/documents$/, async (req) => { R_(req); return { documents: db.prepare("SELECT serial, doc_type, audience, status, booking_id, settlement_id, created_at FROM documents ORDER BY created_at DESC LIMIT 300").all() }; }],
      ];
    })(),
    // ---- operations (P06) ----
    ...(() => {
      const rd = (req, perm = 'booking.read') => { const s = hostSession(req, { mutate: false }); auth.requirePerm(s, perm); return s; };
      const wr = (req, perm = 'ops.write') => { const s = hostSession(req, { mutate: true }); auth.requirePerm(s, perm); return s; };
      const prop = (url) => url.searchParams.get('property') || undefined;
      const per = (url) => ({ from: url.searchParams.get('from'), to: url.searchParams.get('to'), property: prop(url) });
      return [
        ['GET', /^\/api\/host\/ops$/, async (req, res, m, url) => { rd(req); return { stock: OPS.stock(db, prop(url)), shopping: OPS.shoppingList(db, prop(url)), maintenance: OPS.maintenance(db, prop(url)), rates: OPS.rates(db), alerts: OPS.alerts(db), stock_categories: OPS.STOCK_CATS }; }],
        ['POST', /^\/api\/host\/ops\/stock$/, async (req) => { const s = wr(req); const b = await readJson(req); return b.suggested ? OPS.addSuggestedStock(db, s.actor, b.property_id) : OPS.addStock(db, s.actor, b); }],
        ['POST', /^\/api\/host\/ops\/stock\/levels$/, async (req) => { const s = wr(req); const b = await readJson(req); return OPS.setLevels(db, s.actor, null, b.levels); }],
        ['POST', /^\/api\/host\/ops\/stock\/purchase$/, async (req) => { const s = wr(req, 'finance.write'); const b = await readJson(req, 14 << 20); return idem(req, 'stock.purchase', () => OPS.purchase(db, cfg, s.actor, b)); }],
        ['POST', /^\/api\/host\/ops\/stock\/([\w-]+)\/archive$/, async (req, res, m) => { const s = wr(req); return OPS.archiveStock(db, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/ops\/maintenance$/, async (req) => { const s = wr(req); const b = await readJson(req); return b.suggested ? OPS.addSuggestedMaintenance(db, s.actor, b.property_id) : OPS.addMaintenance(db, s.actor, b); }],
        ['POST', /^\/api\/host\/ops\/maintenance\/([\w-]+)\/done$/, async (req, res, m) => { const s = wr(req); const b = await readJson(req, 14 << 20); if (b.amount) auth.requirePerm(s, 'finance.write'); return idem(req, 'maint.done', () => OPS.doneMaintenance(db, cfg, s.actor, m[1], b)); }],
        ['POST', /^\/api\/host\/ops\/maintenance\/([\w-]+)\/block$/, async (req, res, m) => { const s = wr(req, 'booking.write'); return OPS.blockForMaintenance(db, s.actor, m[1], await readJson(req)); }],
        ['POST', /^\/api\/host\/ops\/maintenance\/([\w-]+)\/release$/, async (req, res, m) => { const s = wr(req, 'booking.write'); return OPS.releaseMaintenanceBlock(db, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/ops\/maintenance\/([\w-]+)\/archive$/, async (req, res, m) => { const s = wr(req); return OPS.archiveMaintenance(db, s.actor, m[1]); }],
        ['POST', /^\/api\/host\/ops\/rates$/, async (req) => { const s = wr(req, 'finance.write'); return OPS.setRate(db, s.actor, await readJson(req)); }],
        ['GET', /^\/api\/host\/ops\/report$/, async (req, res, m, url) => { rd(req, 'finance.read'); return OPS.opsReport(db, per(url)); }],
        ['GET', /^\/api\/host\/ops\/report\/(occupancy|turnovers|deposits|stock|maintenance)\.csv$/, async (req, res, m, url) => { const s = rd(req, 'reports.export'); const r = OPS.opsReport(db, per(url)); audit_(s, 'report.export', { section: m[1], ...r.period });
          const body = '\ufeff' + OPS.opsCsv(r, m[1]); res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="safehauss-${m[1]}-${r.period.from}-${r.period.to}.csv"` }); res.end(body); }],
        ['GET', /^\/api\/host\/ops\/filing$/, async (req) => { rd(req, 'finance.read'); return OPS.filingStatus(db, cfg); }],
        ['POST', /^\/api\/host\/ops\/filing\/run$/, async (req) => { const s = wr(req, 'finance.write'); const b = await readJson(req); return OPS.fileDocuments(db, cfg, s.actor, { adapter: b.adapter }); }],
        ['POST', /^\/api\/host\/ops\/filing\/ping$/, async (req) => { wr(req, 'finance.write'); const D = require('./drive'); if (!D.configured(cfg)) throw new HttpError(409, 'Google Drive bridge is not set up yet', 'not_configured'); try { return await D.ping(cfg); } catch (e) { throw new HttpError(502, e.message, e.code); } }],
        ['GET', /^\/api\/host\/ops\/finance-os\.(json|csv)$/, async (req, res, m, url) => { const s = rd(req, 'reports.export'); const x = OPS.journals(db, cfg, per(url)); audit_(s, 'financeos.export', { ...x.period, ok: x.validation.ok, count: x.validation.count });
          if (m[1] === 'json') return x;
          const body = '\ufeff' + OPS.journalsCsv(x); res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="safehauss-journals-${x.period.from}-${x.period.to}.csv"` }); res.end(body); }],
        // housekeeping link: stock check for this property only
        ['POST', /^\/api\/hk\/([A-Za-z0-9_-]+)\/stock$/, async (req, res, m) => { const t = HK.resolve(db, cfg, m[1]); const b = db.prepare('SELECT property_id FROM bookings WHERE id=?').get(t.booking_id); OPS.setLevels(db, 'housekeeping:' + t.id, b.property_id, (await readJson(req)).levels, t.booking_id); return HK.view(db, cfg, m[1]); }],
      ];
    })(),
    ['GET', /^\/api\/health$/, async () => ({ ok: true, schema: db.prepare("SELECT v FROM meta WHERE k='schema_version'").get().v, staging: cfg.staging })],
  ];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    try {
      if (p.startsWith('/api/')) {
        for (const [method, re, fn] of routes) {
          const m = p.match(re);
          if (m && req.method === method) {
            const out = await fn(req, res, m, url);
            if (out !== undefined && !res.headersSent) send(res, 200, out, { 'Cache-Control': 'no-store' });
            return;
          }
        }
        throw new HttpError(404, 'Not found');
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      if (p === '/' || p === '/host' || p === '/host/') return serveFile(res, path.join(ROOT, 'public', 'host.html'), { 'Cache-Control': 'no-store' });
      if (/^\/g\/[A-Za-z0-9_-]+$/.test(p)) return serveFile(res, path.join(ROOT, 'public', 'guest.html'), { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
      if (/^\/hk\/[A-Za-z0-9_-]+$/.test(p)) return serveFile(res, path.join(ROOT, 'public', 'hk.html'), { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
      if (p.startsWith('/assets/')) { const f = safeJoin(path.join(ROOT, 'assets'), p.slice(8)); return f ? serveFile(res, f) : send(res, 404, 'Not found'); }
      const f = safeJoin(path.join(ROOT, 'public'), p.slice(1));
      return f ? serveFile(res, f) : send(res, 404, 'Not found');
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(now(), req.method, redact(req.url), e);
      send(res, status, { error: status === 500 ? 'Something went wrong. Please try again.' : e.message, code: e.code, details: e.details }, { 'Cache-Control': 'no-store' });
    }
  });
  return { server, db, cfg };
}

if (require.main === module) {
  const { server, cfg } = createApp();
  server.listen(cfg.port, () => console.log(`SafeHauss ONE ${cfg.staging ? '[STAGING]' : ''} on ${cfg.publicBaseUrl} (port ${cfg.port})`));
}
module.exports = { createApp };
