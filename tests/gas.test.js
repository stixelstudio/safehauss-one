'use strict';
// Apps Script backend (GitHub Pages + Apps Script deployment), run in the local emulator (gas/emulator.js):
// a bare V8 context per request with in-memory Drive / Properties / Cache / Lock — like a real execution.
// Requires the built backend: node gas/build.js (run automatically here when missing or stale).
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { createEmulator } = require('../gas/emulator');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist', 'backend');
const CODE = 'gas-test-' + require('crypto').randomBytes(6).toString('hex');
let E, token;
const call = (m, p, body, extra = {}) => E.post({ m, p, b: body ? JSON.stringify(body) : null, ...extra });

before(() => {
  const newest = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((t, e) => Math.max(t, e.isDirectory() ? newest(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).mtimeMs), 0);
  const man = path.join(DIST, 'manifest.json');
  if (!fs.existsSync(man) || fs.statSync(man).mtimeMs < Math.max(newest(path.join(ROOT, 'src')), newest(path.join(ROOT, 'gas')))) execFileSync(process.execPath, [path.join(ROOT, 'gas', 'build.js')], { stdio: 'pipe' });
  E = createEmulator();
});

test('GAS-BUILD bundle is pure ASCII, uses no Node built-ins at run time, every cache chunk fits Apps Script (<100 KB)', () => {
  const m = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
  assert.deepEqual(m.parts.map(p => p.name.split('.')[0]), ['sqljs', 'app']);
  for (const p of m.parts) {
    const s = fs.readFileSync(path.join(DIST, p.name), 'utf8');
    assert.equal(require('crypto').createHash('sha256').update(s).digest('hex'), p.sha256);
    assert.ok(!/[^\x00-\x7f]/.test(s), p.name + ' must be ASCII');
  }
  const app = fs.readFileSync(path.join(DIST, m.parts[1].name), 'utf8');
  assert.ok(!/require\("(fs|http|node:sqlite|child_process)"\)/.test(app), 'no Node built-in left in the bundle');
});

test('GAS-SETUP setup is idempotent, creates DB + secrets in Drive, prints a one-time token; nothing works until claimed', () => {
  const log = E.setup();
  token = (log.match(/SETUP TOKEN \(valid 24 hours\): (\S+)/) || [])[1];
  assert.ok(token && token.length >= 20, log);
  assert.ok(E.props.get('APP_SECRET').length >= 40);
  assert.ok(!E.props.has('SETUP_TOKEN') && E.props.get('SETUP_TOKEN_HASH') !== token, 'only the hash of the token is stored');
  assert.deepEqual(E.triggers.sort(), ['dailyBackup', 'fileDocuments']);
  const tree = E.driveTree().join('\n');
  assert.match(tree, /00 System & Configuration\/\n  App data \(do not edit\)\/\n    uploads\/\n    safehauss-one\.db\.b64/);
  assert.equal(call('GET', '/api/health').json.needs_setup, true);
  assert.equal(call('POST', '/api/host/login', { code: 'whatever-123' }).status, 401);
  // wrong token refused; short code refused (no host created)
  assert.equal(call('POST', '/api/host/setup', { token: 'x'.repeat(24), code: CODE }).status, 401);
  assert.equal(call('POST', '/api/host/setup', { token, code: 'short' }).status, 400);
  assert.equal(call('GET', '/api/health').json.needs_setup, true);
  // claim
  const r = call('POST', '/api/host/setup', { token, name: 'Test Host', code: CODE, demo: true });
  assert.equal(r.status, 200, JSON.stringify(r)); assert.equal(r.json.demo_bookings, 5);
  assert.ok(!E.props.has('SETUP_TOKEN_HASH'), 'token is used up');
  assert.equal(call('POST', '/api/host/setup', { token, code: CODE + 'x' }).status, 409, 'cannot be claimed twice');
  assert.ok(!call('GET', '/api/health').json.needs_setup);
  // running setup again does not create another token or touch the data
  const again = E.setup();
  assert.match(again, /Host already set up/); assert.ok(!E.props.has('SETUP_TOKEN_HASH'));
  assert.deepEqual(E.triggers.sort(), ['dailyBackup', 'fileDocuments'], 'no duplicate triggers');
});

test('GAS-FLOW login → booking → guest proof → approve → receipts as PDF → access, persisted across executions', () => {
  const L = call('POST', '/api/host/login', { code: CODE }, { d: 'testtab001' });
  assert.equal(L.status, 200); assert.ok(L.session && L.session.set, 'session id returned in the envelope');
  const sid = L.session.set, csrf = L.json.csrf;
  const host = (m, p, b, h = {}) => call(m, p, b, { sid, h: { 'x-csrf': csrf, ...h } });
  const made = host('POST', '/api/host/bookings', { unit_id: 'kk-room1', checkin_date: '2027-03-01', checkout_date: '2027-03-03', pax: 2, guest_name: 'Demo GAS', guest_phone: '0100000077', internal_value: '200', source: 'direct' });
  assert.equal(made.status, 200, JSON.stringify(made.json));
  const bk = made.json;
  assert.ok(host('GET', '/api/host/bookings').json.bookings.some(b => b.id === bk.id), 'saved: next execution lists it');
  const link = host('GET', `/api/host/bookings/${bk.id}/share`).json.link;
  assert.equal(link, bk.share.link);
  assert.match(link, /^https:\/\/stixelstudio\.github\.io\/safehauss-one\/guest\.html#\/g\/[A-Za-z0-9_-]{43}$/);
  const t = link.split('/g/')[1];
  // without CSRF, writes are refused; without a session, host data is refused
  assert.equal(call('POST', '/api/host/bookings', {}, { sid }).status, 403);
  assert.equal(call('GET', '/api/host/bookings').status, 401);
  // guest uploads a proof (PNG bytes) → stored privately in Drive
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const g = call('POST', `/api/g/${t}/proofs`, { file: { name: 'r.png', data: png }, amount: '300' });
  assert.equal(g.status, 200, JSON.stringify(g.json));
  const proof = host('GET', '/api/host/proofs').json.proofs.find(p => p.booking_id === bk.id);
  const img = host('GET', `/api/host/files/${proof.file_id}`);
  assert.equal(img.status, 200); assert.equal(img.file.mime, 'image/png'); assert.equal(img.file.b64, png);
  assert.match(E.driveTree().join('\n'), /uploads\/\n\s+[0-9a-f]{32}\.png/);
  const ap = host('POST', `/api/host/proofs/${proof.id}/approve`, { bank_ref: 'GAS-REF-1', received_date: '2027-02-01', method: 'bank_transfer', amount: '300' }, { 'idempotency-key': 'gas-approve-0001' });
  assert.equal(ap.status, 200, JSON.stringify(ap.json));
  const again = host('POST', `/api/host/proofs/${proof.id}/approve`, { bank_ref: 'GAS-REF-1', received_date: '2027-02-01', method: 'bank_transfer', amount: '300' }, { 'idempotency-key': 'gas-approve-0001' });
  assert.deepEqual(again.json, ap.json, 'idempotent replay');
  const view = call('GET', `/api/g/${t}`).json;
  const docs = view.documents.map(d => d.serial);
  assert.ok(docs.some(s => /^SH-OR-/.test(s)) && docs.some(s => /^SH-DR-/.test(s)), docs.join(','));
  const pdf = call('GET', `/api/g/${t}/docs/${docs.find(s => /^SH-OR-/.test(s))}.pdf`);
  assert.equal(pdf.status, 200); assert.equal(pdf.file.mime, 'application/pdf');
  assert.equal(Buffer.from(pdf.file.b64, 'base64').slice(0, 5).toString(), '%PDF-');
  // another guest's token sees nothing
  assert.equal(call('GET', '/api/g/' + 'A'.repeat(43)).status, 404);
  // logout clears the session
  const lo = host('POST', '/api/host/logout');
  assert.deepEqual(lo.session, { clear: true });
  assert.equal(call('GET', '/api/host/me', null, { sid }).status, 401);
});

test('GAS-FILING documents go into the Drive folder plan under _STAGING; re-run files nothing twice; backup + books check', () => {
  const L = call('POST', '/api/host/login', { code: CODE }, { d: 'testtab002' });
  const sid = L.session.set, csrf = L.json.csrf;
  const st = call('GET', '/api/host/ops/filing', null, { sid }).json;
  assert.equal(st.live_drive, true); assert.equal(st.staging_subfolder, '_STAGING (demo documents only)');
  const ping = call('POST', '/api/host/ops/filing/ping', null, { sid, h: { 'x-csrf': csrf } });
  assert.deepEqual(ping.json, { ok: true, root: 'SAFEHAUSS_ONE_V9.1' });
  const r1 = call('POST', '/api/host/ops/filing/run', {}, { sid, h: { 'x-csrf': csrf } }).json;
  assert.ok(r1.filed.length >= 3 && !r1.failed.length, JSON.stringify(r1).slice(0, 300));
  assert.ok(r1.filed.every(f => f.path.startsWith('_STAGING (demo documents only)/03 Finance Documents/')), r1.filed[0].path);
  const r2 = call('POST', '/api/host/ops/filing/run', {}, { sid, h: { 'x-csrf': csrf } }).json;
  assert.equal(r2.filed.length, 0);
  const tree = E.driveTree().join('\n');
  assert.match(tree, /_STAGING \(demo documents only\)\/\n  03 Finance Documents\/\n    20\d\d\//);
  assert.ok(!/^03 Finance Documents\//m.test(tree), 'nothing filed outside _STAGING while staging');
  E.logs.length = 0; E.run('dailyBackup');
  assert.match(E.logs.join('\n'), /Backup saved: safehauss-one-\d{8}-\d{4}\.db · books check OK/);
  assert.match(E.driveTree().join('\n'), /99 Backups & Previous Versions\/\n  App database\/\n    safehauss-one-/);
  // the backup is a real SQLite file
  const bk = [...E.items.values()].find(x => x.kind === 'file' && /^safehauss-one-.*\.db$/.test(x.name));
  assert.equal(Buffer.from(bk.u8).slice(0, 15).toString(), 'SQLite format 3');
});

test('GAS-ENVELOPE hostile requests: bad JSON, unknown fields, path tricks, huge bodies, lock busy → clean 4xx/503, never 500', () => {
  const raw = (s) => JSON.parse(E.run('doPost', { postData: { contents: s } }).getContent());
  assert.equal(raw('not json').status, 400);
  assert.equal(raw(JSON.stringify({ m: 'GET', p: '/api/health', evil: 1 })).status, 400);
  assert.equal(raw(JSON.stringify({ m: 'DELETE', p: '/api/health' })).status, 404);
  assert.equal(raw(JSON.stringify({ m: 'GET', p: '/api/../etc/passwd' })).status, 404);
  assert.equal(raw(JSON.stringify({ m: 'GET', p: '/elsewhere' })).status, 404);
  assert.equal(raw(JSON.stringify({ m: 'POST', p: '/api/host/login', b: JSON.stringify({ code: 'x'.repeat(10000) }) })).status, 413);
  assert.equal(raw(JSON.stringify({ m: 'POST', p: '/api/host/login', b: '[1,2]' })).status, 400);
  assert.equal(E.get().json.service, 'SafeHauss ONE API');
  // lock held by another execution → 503 busy, not a corrupted write
  E.holdLock(true);
  assert.equal(call('GET', '/api/health').status, 503);
  E.holdLock(false);
  assert.equal(call('GET', '/api/health').status, 200);
  assert.ok(!E.logs.some(l => /^ERROR/.test(l)), E.logs.filter(l => /^ERROR/.test(l)).join('\n'));
});

test('GAS-LOADER Code.gs caches the backend in <100 KB chunks and refuses a tampered part', () => {
  const fetches = []; const e2 = createEmulator({ fetchLog: fetches });
  e2.setup(); const n1 = fetches.length;
  e2.post({ m: 'GET', p: '/api/health' });
  assert.equal(fetches.length, n1, 'second execution loads from cache, not GitHub');
  for (const v of e2.cache.values()) assert.ok(v.length <= 100 * 1024);
  // tamper: a part whose bytes do not match the manifest sha256 is refused
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gasd-'));
  for (const f of fs.readdirSync(DIST)) fs.copyFileSync(path.join(DIST, f), path.join(tmp, f));
  const man = JSON.parse(fs.readFileSync(path.join(tmp, 'manifest.json'), 'utf8'));
  fs.appendFileSync(path.join(tmp, man.parts[1].name), '\nglobalThis.PWNED=1;');
  const e3 = createEmulator({ distDir: tmp });
  assert.throws(() => e3.setup(), /Checksum mismatch/);
});

test('GAS-CODE host changes own code: current code required, min 8, old code stops working, other devices signed out', () => {
  const a = call('POST', '/api/host/login', { code: CODE }, { d: 'tabA00001' });
  const b = call('POST', '/api/host/login', { code: CODE }, { d: 'tabB00001' });
  const chg = (body) => call('POST', '/api/host/code', body, { sid: a.session.set, h: { 'x-csrf': a.json.csrf } });
  assert.equal(call('POST', '/api/host/code', { current: CODE, code: 'NEWCODE1' }, { sid: a.session.set }).status, 403, 'CSRF required');
  assert.equal(call('POST', '/api/host/code', { current: CODE, code: 'NEWCODE1' }).status, 401, 'session required');
  assert.equal(chg({ current: 'not-the-code', code: 'NEWCODE1' }).status, 400);
  assert.equal(chg({ current: CODE, code: 'SEVEN77' }).status, 400, '7 characters refused');
  assert.equal(chg({ current: CODE, code: 'NEWCODE1' }).status, 200);
  assert.equal(call('GET', '/api/host/me', null, { sid: a.session.set }).status, 200, 'this device stays signed in');
  assert.equal(call('GET', '/api/host/me', null, { sid: b.session.set }).status, 401, 'other device signed out');
  assert.equal(call('POST', '/api/host/login', { code: CODE }, { d: 'tabC00001' }).status, 401, 'old code refused');
  assert.equal(call('POST', '/api/host/login', { code: 'NEWCODE1' }, { d: 'tabC00001' }).status, 200);
});

test('GAS-DBCACHE database is read from the script cache; a restore of the Drive file is picked up at once', () => {
  const f = E.items.get(E.props.get('DB_FILE_ID'));
  const before = { u8: f.u8, updated: f.updated };
  assert.equal(call('GET', '/api/health').status, 200);
  const meta = JSON.parse(E.cache.get('sh1db_meta'));
  assert.equal(meta.stamp, String(f.updated), 'cache stamped with the Drive file version');
  // read path uses the cache: break the Drive blob reader for one request
  const blobCalls = []; const orig = f.u8;
  Object.defineProperty(f, 'u8', { configurable: true, get() { blobCalls.push(1); return orig; }, set(v) { Object.defineProperty(f, 'u8', { value: v, writable: true, configurable: true }); } });
  assert.equal(call('GET', '/api/health').status, 200);
  assert.equal(blobCalls.length, 0, 'no Drive download when the cache is current');
  Object.defineProperty(f, 'u8', { value: orig, writable: true, configurable: true });
  // restore an older copy straight into Drive (as from 99 Backups): the next request must see it, not the cache
  const n0 = (db) => db;
  f.u8 = before.u8; f.updated = Date.now() + 5000;
  assert.equal(call('GET', '/api/health').status, 200);
  assert.notEqual(JSON.parse(E.cache.get('sh1db_meta')).stamp, meta.stamp, 'cache refreshed from the restored Drive file');
  void n0;
});

test('GAS-GOLIVE go-live from the app on Apps Script: backup copy in Drive, test data cleared, STAGING off in the next execution', () => {
  let a = call('POST', '/api/host/login', { code: CODE }, { d: 'tabG00001' });
  if (a.status !== 200) a = call('POST', '/api/host/login', { code: 'NEWCODE1' }, { d: 'tabG00002' });
  assert.equal(a.status, 200);
  const code = a.status === 200 && call('POST', '/api/host/login', { code: CODE }, { d: 'tabG00003' }).status === 200 ? CODE : 'NEWCODE1';
  assert.equal(call('GET', '/api/health').json.staging, true);
  const r = call('POST', '/api/host/go-live', { code, confirm: 'GO LIVE', clear_test_data: true }, { sid: a.session.set, h: { 'x-csrf': a.json.csrf } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.match(r.json.backup, /before-go-live/);
  assert.equal(call('GET', '/api/health').json.staging, false, 'next execution reads live from the database');
});
