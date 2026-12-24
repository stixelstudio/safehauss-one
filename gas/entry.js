'use strict';
// Apps Script entry. gas/Code.gs (the small loader the owner pastes once) evaluates this bundle and calls
// SH_APP.handle / setup / backup. One request = one script lock: load DB from Drive → route → save if changed.
const platform = require('../src/platform');
const PG = require('./platform-gas');
const { loadConfig, openDb, sha256, now } = require('../src/core');
const { createRouter } = require('../src/router');

const G = globalThis;
const DEFAULTS = { PUBLIC_BASE_URL: 'https://stixelstudio.github.io/safehauss-one', STAGING: '1' };

// Secure randomness for the crypto shim: java.util.UUID.randomUUID (SecureRandom) hashed into bytes.
let ctr = 0;
G.__SH_RANDOM = (n) => {
  const { sha256: h } = require('@noble/hashes/sha256');
  const out = new Uint8Array(n); let o = 0;
  while (o < n) { const blk = h(new TextEncoderLite().encode(G.Utilities.getUuid() + G.Utilities.getUuid() + (ctr++) + Date.now())); out.set(blk.slice(0, Math.min(32, n - o)), o); o += 32; }
  return out;
};
class TextEncoderLite { encode(s) { return new Uint8Array(Buffer.from(String(s), 'utf8')); } }
G.__SH_HTML_TO_PDF = (html, name) => Buffer.from(PG.toU8(G.Utilities.newBlob(html, 'text/html', name.replace(/\.pdf$/, '.html')).getAs('application/pdf').getBytes()));

function props() { return G.PropertiesService.getScriptProperties(); }
function config(p) {
  if (!p.APP_SECRET) throw Object.assign(new Error('Not set up yet: run setup() in the Apps Script editor'), { status: 503, code: 'not_setup' });
  const cfg = loadConfig({ APP_SECRET: p.APP_SECRET, STAGING: p.STAGING || DEFAULTS.STAGING, PUBLIC_BASE_URL: p.PUBLIC_BASE_URL || DEFAULTS.PUBLIC_BASE_URL,
    LEGAL_ENTITY: p.LEGAL_ENTITY || '', HOST_WHATSAPP: p.HOST_WHATSAPP || '', DB_PATH: 'drive', FILES_DIR: 'drive', FILING_DIR: 'drive' });
  cfg.secureCookies = true;
  if (p.SETUP_TOKEN_HASH) { cfg.setupTokenHash = p.SETUP_TOKEN_HASH; cfg.setupTokenExpires = p.SETUP_TOKEN_EXPIRES || null; cfg.onSetupDone = () => { props().deleteProperty('SETUP_TOKEN_HASH'); props().deleteProperty('SETUP_TOKEN_EXPIRES'); }; }
  return cfg;
}
function withDb(fn) {
  const lock = G.LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw Object.assign(new Error('The system is busy — please try again in a moment'), { status: 503, code: 'busy' });
  try {
    const p = props().getProperties();
    const P = PG.create(G, p);
    platform.use(P);
    const cfg = config(p);
    const db0 = P.loadDatabase(P.readDb());
    const db = openDb('drive');
    const res = fn(db, cfg, P, p);
    const changed = db0._sql.exec('SELECT total_changes()')[0].values[0][0] > 0 || db0.__created;
    if (changed) P.writeDb(db0.export());
    return res;
  } finally { lock.releaseLock(); }
}

const ENV_KEYS = ['m', 'p', 'q', 'h', 'b', 'sid', 'd', 't'];
function parseEnvelope(e) {
  const raw = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : null;
  if (raw == null) return null;
  let x; try { x = JSON.parse(raw); } catch { throw Object.assign(new Error('Invalid request'), { status: 400 }); }
  if (!x || typeof x !== 'object' || Object.keys(x).some(k => !ENV_KEYS.includes(k))) throw Object.assign(new Error('Invalid request'), { status: 400 });
  if (!['GET', 'POST'].includes(x.m) || typeof x.p !== 'string' || !/^\/api\/[\w./-]{1,300}$/.test(x.p) || /\.\./.test(x.p)) throw Object.assign(new Error('Not found'), { status: 404 });
  const h = {};
  for (const k of ['x-csrf', 'idempotency-key']) if (x.h && typeof x.h[k] === 'string' && x.h[k].length < 200) h[k] = x.h[k];
  return {
    method: x.m, path: x.p, query: new URLSearchParams(typeof x.q === 'string' ? x.q.slice(0, 2000) : ''), headers: h,
    raw: typeof x.b === 'string' ? x.b : null,
    sid: typeof x.sid === 'string' && /^[A-Za-z0-9_-]{20,80}$/.test(x.sid) ? x.sid : null,
    // Apps Script cannot see the caller's IP: the per-tab id only spreads the login attempt limit; the global limit still applies.
    ip: typeof x.d === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(x.d) ? 'tab:' + x.d : 'tab:?',
  };
}
function handle(e) {
  let req;
  try { req = parseEnvelope(e); } catch (err) { return { status: err.status || 400, json: { error: err.message } }; }
  if (!req) return { status: 200, json: { ok: true, service: 'SafeHauss ONE API', note: 'Open the app from GitHub Pages; this URL only answers the app.' } };
  try {
    return withDb((db, cfg) => {
      const r = createRouter(cfg, db).handle(req);
      if (r && typeof r.then === 'function') throw new Error('async route on Apps Script');
      if (r.error) console.error(now(), req.method, req.path.replace(/\/(g|hk)\/[A-Za-z0-9_-]+/g, '/$1/[token]'), r.error && r.error.stack || r.error);
      const out = { status: r.status, json: r.json };
      if (r.session) out.session = r.session.clear ? { clear: true } : { set: r.session.set };
      if (r.file) out.file = { mime: r.file.mime, name: r.file.name, disposition: r.file.disposition, b64: Buffer.from(r.file.buf).toString('base64') };
      return out;
    });
  } catch (err) {
    if (!err.status) console.error(now(), 'request failed', err && err.stack || err);
    return { status: err.status || 500, json: { error: err.status ? err.message : 'Something went wrong. Please try again.', code: err.code } };
  }
}

// Run once from the editor (and again any time: it is idempotent). Creates the database file and secrets,
// and — while no host exists — a one-time setup token (valid 24 h) to claim the system from the host page.
function setup() {
  const pr = props(); const p = pr.getProperties();
  const msgs = [];
  if (!p.ROOT_FOLDER_ID) throw new Error('ROOT_FOLDER_ID is missing (Code.gs sets it)');
  if (!p.APP_SECRET) { pr.setProperty('APP_SECRET', Buffer.from(G.__SH_RANDOM(36)).toString('base64url')); msgs.push('Created APP_SECRET (kept in Script Properties — never share it).'); }
  const P0 = PG.create(G, pr.getProperties());
  if (!p.DB_FILE_ID) { const f = P0.dbFile(true); pr.setProperty('DB_FILE_ID', f.getId()); msgs.push('Created database file in 00 System & Configuration/App data (do not edit).'); }
  P0.ensureAppDirs();
  let hosts = 0;
  withDb((db) => { hosts = db.prepare('SELECT COUNT(*) n FROM host_users WHERE active=1').get().n; db.__created = true; });
  if (!hosts) {
    const tok = Buffer.from(G.__SH_RANDOM(18)).toString('base64url');
    pr.setProperty('SETUP_TOKEN_HASH', sha256(tok));
    pr.setProperty('SETUP_TOKEN_EXPIRES', new Date(Date.now() + 24 * 3600e3).toISOString());
    msgs.push('No host yet. ONE-TIME SETUP TOKEN (valid 24 hours): ' + tok);
    msgs.push('Open ' + (p.PUBLIC_BASE_URL || DEFAULTS.PUBLIC_BASE_URL) + '/host.html, paste the token and choose your host code.');
  } else msgs.push('Host already set up (' + hosts + ' host user). No token created.');
  msgs.push('Staging mode: ' + ((p.STAGING || DEFAULTS.STAGING) !== '0' ? 'ON (documents marked STAGING)' : 'OFF'));
  return msgs.join('\n');
}
function backup() {
  return withDb((db, cfg, P) => {
    const rep = require('../src/integrity').check(db);
    const stamp = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    const name = P.backupDb(db.export(), stamp);
    return `Backup saved: ${name} · books check ${rep.ok ? 'OK' : 'FAILED: ' + rep.errors.slice(0, 5).join('; ')}`;
  });
}
function fileDocumentsNow() {
  return withDb((db, cfg) => { const r = require('../src/ops').fileDocuments(db, cfg, 'system:scheduler', { limit: 100 }); return `${r.filed.length} filed, ${(r.failed || []).length} failed`; });
}
G.SH_APP = { handle, setup, backup, fileDocumentsNow, version: typeof __SH_VERSION__ !== 'undefined' ? __SH_VERSION__ : 'dev' };
