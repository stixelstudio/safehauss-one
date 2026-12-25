'use strict';
// Host access code authentication (no Google sign-in, no account signup).
// scrypt (salted, slow) + per-IP and global rate limiting + hashed server sessions + CSRF token.
const crypto = require('crypto');
const { now, id, sha256, HttpError, audit } = require('./core');

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAIL_PER_IP = 5;
const MAX_FAIL_GLOBAL = 30;

function hashCode(code, salt) {
  return crypto.scryptSync(String(code).normalize('NFKC'), Buffer.from(salt, 'hex'), 32, SCRYPT).toString('hex');
}
function validateNewCode(code) {
  const s = String(code || '');
  if (s.length < 8) throw new HttpError(400, 'Host code must be at least 8 characters');
  if (/^(\d)\1+$/.test(s) || /^(0123|1234|abcd)/i.test(s)) throw new HttpError(400, 'Host code is too easy to guess');
}
function createHostUser(db, { name, role = 'host', code }) {
  validateNewCode(code);
  const salt = crypto.randomBytes(16).toString('hex');
  const hid = id('hu');
  db.prepare('INSERT INTO host_users (id, name, role, code_salt, code_hash, created_at) VALUES (?,?,?,?,?,?)')
    .run(hid, name, role, salt, hashCode(code, salt), now());
  return hid;
}

// Change the signed-in host's own code: current code required; every other session is signed out.
function changeCode(db, sess, sid, { current, code }) {
  const u = db.prepare('SELECT * FROM host_users WHERE id=? AND active=1').get(sess.userId);
  const h = Buffer.from(hashCode(String(current || ''), u.code_salt), 'hex');
  if (!crypto.timingSafeEqual(h, Buffer.from(u.code_hash, 'hex'))) throw new HttpError(400, 'Current host code is wrong', 'bad_code');
  validateNewCode(code);
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('UPDATE host_users SET code_salt=?, code_hash=? WHERE id=?').run(salt, hashCode(code, salt), u.id);
  db.prepare('UPDATE sessions SET revoked_at=? WHERE host_user_id=? AND id_hash<>? AND revoked_at IS NULL').run(now(), u.id, sha256(sid));
  audit(db, sess.actor, 'host_code.change', 'host_user', u.id);
  return { ok: true };
}

function login(db, cfg, { code, ip }) {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const ipFails = db.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND ok=0 AND at>?').get(ip, since).n;
  const allFails = db.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ok=0 AND at>?').get(since).n;
  if (ipFails >= MAX_FAIL_PER_IP || allFails >= MAX_FAIL_GLOBAL) {
    throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.', 'rate_limited');
  }
  const users = db.prepare('SELECT * FROM host_users WHERE active=1').all();
  let match = null;
  const input = String(code || '');
  for (const u of users) { // constant work per user; compare hashes in constant time
    const h = Buffer.from(hashCode(input, u.code_salt), 'hex');
    if (crypto.timingSafeEqual(h, Buffer.from(u.code_hash, 'hex')) && !match) match = u;
  }
  if (!users.length) hashCode(input, '00'.repeat(16)); // keep timing similar when no users
  db.prepare('INSERT INTO login_attempts (ip, ok, at) VALUES (?,?,?)').run(ip, match ? 1 : 0, now());
  if (!match) throw new HttpError(401, 'Wrong host code', 'bad_code');
  const sid = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(18).toString('base64url');
  const exp = new Date(Date.now() + cfg.sessionHours * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (id_hash, host_user_id, csrf, created_at, expires_at) VALUES (?,?,?,?,?)').run(sha256(sid), match.id, csrf, now(), exp);
  audit(db, 'host:' + match.id, 'login', 'session', null);
  return { sid, csrf, user: { id: match.id, name: match.name, role: match.role }, expiresAt: exp };
}

function session(db, sid) {
  if (!sid) return null;
  const s = db.prepare(`SELECT s.*, u.name, u.role, u.active FROM sessions s JOIN host_users u ON u.id=s.host_user_id
    WHERE s.id_hash=? AND s.revoked_at IS NULL`).get(sha256(sid));
  if (!s || !s.active || s.expires_at <= now()) return null;
  return { userId: s.host_user_id, name: s.name, role: s.role, csrf: s.csrf, actor: 'host:' + s.host_user_id };
}
function logout(db, sid) { if (sid) db.prepare('UPDATE sessions SET revoked_at=? WHERE id_hash=?').run(now(), sha256(sid)); }

// Role permission matrix (server side). Guest & housekeeping use scoped tokens, not roles.
const PERMS = {
  host: ['booking.read', 'booking.write', 'payment.review', 'refund.decide', 'refund.confirm', 'finance.read', 'finance.write', 'ops.write', 'settings.read'],
  admin: ['*'],
  accountant: ['booking.read', 'finance.read', 'reports.export'],
};
function can(sess, perm) { const p = PERMS[sess.role] || []; return p.includes('*') || p.includes(perm); }
function requirePerm(sess, perm) { if (!sess) throw new HttpError(401, 'Host session required'); if (!can(sess, perm)) throw new HttpError(403, 'Not allowed for role ' + sess.role); }

function safeEqualHex(a, b) { const x = Buffer.from(String(a), 'hex'), y = Buffer.from(String(b), 'hex'); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); }
module.exports = { hashCode, changeCode, safeEqualHex, createHostUser, login, session, logout, can, requirePerm, PERMS, validateNewCode };
