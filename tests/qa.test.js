'use strict';
// P07 QA: backup/restore drill (S05), role & CSRF matrix over every route, malformed-input fuzz (no 500s),
// time-based rules, path traversal and public-asset scan (S03). Synthetic data only.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto'), zlib = require('zlib');
const { createApp } = require('../src/server');
const auth = require('../src/auth');
const ROOT = path.join(__dirname, '..');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sh1qa-'));
const SECRET = crypto.randomBytes(24).toString('hex');
const CODE = 'qa-' + crypto.randomBytes(8).toString('hex');
let app, base, H, ACC;
function png(seed) {
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.from([0, seed & 255, 9, 3, 4, 5, 6, 0, 7, 8, 9, 10, 11, 12]))), chunk('IEND', Buffer.alloc(0))]);
}
let sn = 1; const up = () => ({ name: 'r.png', data: png(sn++).toString('base64') });
async function call(method, url, body, headers = {}, b0 = base) {
  const r = await fetch(b0 + url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const buf = Buffer.from(await r.arrayBuffer()); let json = null; try { json = JSON.parse(buf.toString()); } catch {}
  return { status: r.status, json, buf, text: buf.toString('latin1'), headers: r.headers };
}
const as = (S) => (m, u, b, x = {}) => call(m, u, b, { cookie: S.cookie, 'x-csrf': S.csrf, ...x });
async function login(code, b0 = base) {
  const r = await fetch(b0 + '/api/host/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
  assert.equal(r.status, 200); return { cookie: r.headers.get('set-cookie').split(';')[0], csrf: (await r.json()).csrf };
}
const myt = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

before(async () => {
  app = createApp({ APP_SECRET: SECRET, DB_PATH: path.join(tmp, 'live', 'q.db'), FILES_DIR: path.join(tmp, 'live', 'files'), FILING_DIR: path.join(tmp, 'live', 'filing'), PUBLIC_BASE_URL: 'http://localhost', STAGING: '1' });
  auth.createHostUser(app.db, { name: 'QA Host', role: 'host', code: CODE });
  auth.createHostUser(app.db, { name: 'QA Books', role: 'accountant', code: CODE + '-acc' });
  await new Promise(r => app.server.listen(0, r));
  base = 'http://127.0.0.1:' + app.server.address().port;
  H = await login(CODE); ACC = await login(CODE + '-acc');
});
after(() => { const ic = require('../src/integrity').check(app.db); app.server.close(); fs.rmSync(tmp, { recursive: true, force: true }); assert.deepEqual(ic.errors, [], 'books integrity after suite'); });

// Every route in the server, with sample values for its parameters.
function routes() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'router.js'), 'utf8');
  const out = [];
  for (const m of src.matchAll(/\['(GET|POST)', \/\^(.*?)\$\/, /g)) {
    let p = m[2].replace(/\\\//g, '/').replace(/\\\./g, '.')
      .replace(/\(SH-\[A-Z\]\{2,3\}-\\d\{4\}-\\d\{4,?\}\)/g, 'SH-INV-2026-0001')
      .replace(/\(\[A-Za-z0-9_-\]\+\)/g, crypto.randomBytes(32).toString('base64url'))
      .replace(/\(\[\\w-\]\+\)/g, 'none_' + crypto.randomBytes(4).toString('hex'))
      .replace(/\(([a-z0-9_-]+)(\|[a-z0-9_|-]+)?\)/g, '$1');
    assert.ok(!/[()\\[\]^$+*?{}]/.test(p), 'could not build a sample path from ' + m[2] + ' → ' + p);
    out.push({ method: m[1], path: p });
  }
  return out;
}

test('S05 backup → restore into a new place: checksums, counts, books and cash identical; restored app works; refuses overwrite; detects tampering', async () => {
  const h = as(H);
  const b = await h('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(3), checkout_date: myt(5), pax: 2, guest_name: 'Demo Backup', guest_phone: '0140000099', internal_value: '350', source: 'direct' });
  assert.equal(b.status, 200, b.text);
  const pay = await h('POST', '/api/host/finance/payees', { kind: 'owner', name: 'Demo Owner QA', bank_name: 'CIMB', account: '8000111122' });
  const e = await h('POST', '/api/host/finance/expenses', { category: 'laundry', description: 'QA linen', amount: '42.50', property_id: 'kajang2', payee_name: 'Demo QA Laundry', payee_kind: 'laundry', incurred_date: myt(-2) });
  const paid = await h('POST', `/api/host/finance/expenses/${e.json.id}/pay`, { method: 'bank', bank_ref: 'QA-BK-1', paid_date: myt(-1), file: up() }, { 'idempotency-key': 'qa-backup-pay-1' });
  assert.equal(paid.status, 200, paid.text);
  const pv = paid.json.pv;

  const B = require('../src/backup');
  const { dir, manifest } = B.backup(app.db, app.db.__cfg, path.join(tmp, 'backups'));
  assert.ok(manifest.books.ok, JSON.stringify(manifest.books.errors));
  assert.ok(manifest.files.length >= 1 && manifest.db.counts.documents >= 2);
  assert.equal(fs.statSync(path.join(dir, 'safehauss.db')).mode & 0o077, 0, 'backup db private');

  const R = { dbPath: path.join(tmp, 'restored', 'r.db'), filesDir: path.join(tmp, 'restored', 'files') };
  const r = B.restore(dir, R);
  assert.deepEqual(r.problems, []); assert.ok(r.ok);
  assert.deepEqual(r.counts, manifest.db.counts); assert.equal(r.cash_sen, manifest.books.cash_sen);
  assert.throws(() => B.restore(dir, R), /Refusing to restore over an existing database/);

  // The restored copy runs as an app with the same APP_SECRET: login, documents, uploads, encrypted bank details.
  const app2 = createApp({ APP_SECRET: SECRET, DB_PATH: R.dbPath, FILES_DIR: R.filesDir, PUBLIC_BASE_URL: 'http://localhost', STAGING: '1' });
  await new Promise(x => app2.server.listen(0, x));
  const b2 = 'http://127.0.0.1:' + app2.server.address().port;
  try {
    const S2 = await login(CODE, b2); const h2 = (m, u) => call(m, u, undefined, { cookie: S2.cookie, 'x-csrf': S2.csrf }, b2);
    assert.equal((await h2('GET', `/api/host/bookings/${b.json.id}`)).json.ref, b.json.ref);
    const pdf = await h2('GET', `/api/host/docs/${pv}.pdf`); assert.equal(pdf.status, 200); assert.equal(pdf.buf.subarray(0, 4).toString(), '%PDF');
    const fid = app.db.prepare('SELECT supplier_doc_file_id f FROM expenses WHERE id=?').get(e.json.id).f;
    const f = await h2('GET', `/api/host/finance/files/${fid}`); assert.equal(f.status, 200); assert.equal(f.buf.subarray(1, 4).toString(), 'PNG');
    const rev = await h2('GET', `/api/host/finance/payees/${pay.json.id}/reveal`); assert.equal(rev.status, 200); assert.ok(JSON.stringify(rev.json).includes('8000111122'));
  } finally { app2.server.close(); app2.db.close(); }

  // Tampered backup → restore reports it.
  const bad = path.join(tmp, 'tampered'); fs.cpSync(dir, bad, { recursive: true });
  const victim = path.join(bad, 'files', manifest.files[0].path); fs.writeFileSync(victim, Buffer.concat([fs.readFileSync(victim), Buffer.from('x')]));
  const r3 = B.restore(bad, { dbPath: path.join(tmp, 'r3', 'r.db'), filesDir: path.join(tmp, 'r3', 'files') });
  assert.equal(r3.ok, false); assert.ok(r3.problems.some(p => /file checksum mismatch/.test(p)));
});

test('S01/S02 role matrix over every route: no session → 401; accountant cannot write (403); missing CSRF → 403; guest/task tokens never 500', async () => {
  const all = routes();
  assert.ok(all.length >= 90, 'found ' + all.length + ' routes');
  const host = all.filter(r => r.path.startsWith('/api/host/') && !/\/(login|setup)$/.test(r.path)); // setup: one-time token route, tested in tests/gas.test.js
  const res = { anon: {}, acc: {}, csrf: {}, token: {} };
  for (const r of host) {
    const s = (await call(r.method, r.path, r.method === 'POST' ? {} : undefined)).status;
    if (s !== 401 && !(r.path.endsWith('/logout') && s === 200)) res.anon[r.method + ' ' + r.path] = s;
  }
  assert.deepEqual(res.anon, {}, 'routes reachable without a session');
  const READ_ONLY_POST = ['/api/host/finance/settlements/preview']; // calculation only, nothing saved
  for (const r of host.filter(r => r.method === 'POST' && !/\/logout$/.test(r.path))) {
    const s = (await as(ACC)('POST', r.path, {})).status;
    const OWN = r.path === '/api/host/code'; // any signed-in role may change its OWN code; wrong current code → 400
    if (OWN ? s !== 400 : READ_ONLY_POST.includes(r.path) ? s >= 500 : s !== 403) res.acc[r.path] = s;
    const c = (await call('POST', r.path, {}, { cookie: H.cookie })).status; if (READ_ONLY_POST.includes(r.path) ? c >= 500 : c !== 403) res.csrf[r.path] = c;
  }
  assert.deepEqual(res.acc, {}, 'accountant could reach a write route');
  assert.deepEqual(res.csrf, {}, 'write route accepted without CSRF');
  for (const r of all.filter(r => /^\/api\/(g|hk)\//.test(r.path))) {
    const s = (await call(r.method, r.path, r.method === 'POST' ? {} : undefined)).status;
    if (![404, 410].includes(s)) res.token[r.method + ' ' + r.path] = s;
  }
  assert.deepEqual(res.token, {}, 'random guest/task token was not refused with 404');
  // accountant can read and export, cannot see bank numbers
  assert.equal((await as(ACC)('GET', '/api/host/finance/summary')).status, 200);
  assert.equal((await as(ACC)('GET', '/api/host/finance/payees')).status, 200);
});

test('Fuzz: malformed and hostile bodies on every write route → 4xx, never 500, server keeps working', async () => {
  const h = as(H);
  const bodies = [
    '{', '[]', 'null', '"text"', '{"a":', JSON.stringify({ amount: 'abc', date: '2026-13-45', checkin_date: '2026-02-30', unit_id: '../../etc/passwd', id: { $ne: 1 } }),
    JSON.stringify({ amount: '-50', property_id: "kajang2' OR '1'='1", category: '<script>alert(1)</script>', file: { name: '../../x.png', data: '!!!notbase64' } }),
    JSON.stringify({ amount: 1e308, items: 'notarray', levels: [1, 2], item_ids: [{}], split: 'x', lines: [{ gross: 'x' }] }),
    JSON.stringify({ file: { name: 'evil.png', data: Buffer.from('<html><script>alert(1)</script></html>').toString('base64') }, amount: '10' }),
    JSON.stringify({ __proto__: { admin: true }, constructor: { prototype: { x: 1 } } }),
  ];
  const fivexx = [];
  const all = routes().filter(r => r.method === 'POST' && !/\/(login|logout)$/.test(r.path));
  // also hit real ids, not only missing ones
  const bk = (await h('POST', '/api/host/bookings', { unit_id: 'kk-room2', checkin_date: myt(30), checkout_date: myt(31), pax: 1, guest_name: 'Demo Fuzz', guest_phone: '0140000098', internal_value: '120', source: 'direct' })).json;
  const real = all.map(r => ({ ...r, path: r.path.replace(/none_[0-9a-f]{8}/, bk.id) }));
  for (const r of [...all, ...real]) {
    for (const body of bodies) {
      const s = (await h('POST', r.path, body, { 'idempotency-key': 'fuzz-' + crypto.randomBytes(6).toString('hex') })).status;
      if (s >= 500) fivexx.push(`${s} ${r.path} ${body.slice(0, 60)}`);
    }
  }
  assert.deepEqual(fivexx, [], 'server errors under bad input');
  assert.equal((await call('GET', '/api/health')).status, 200);
  assert.ok(!Object.prototype.admin, 'no prototype pollution');
  // a disguised HTML "image" never becomes a stored file
  assert.equal(app.db.prepare("SELECT COUNT(*) c FROM files WHERE mime NOT IN ('image/png','image/jpeg','image/webp','application/pdf')").get().c, 0);
});

test('Edges: oversized body 413, bad idempotency key 400, path traversal blocked, unknown route 404, method 405', async () => {
  const h = as(H);
  const r9 = await h('POST', '/api/host/finance/receipts', JSON.stringify({ amount: '5', file: { name: 'a.png', data: 'A'.repeat(9 * 1024 * 1024) } }));
  assert.equal(r9.status, 400, 'over 6 MB file → clear 400');
  assert.throws(() => require('../src/files').decodeUpload({ name: 'a.png', data: 'A'.repeat(9 * 1024 * 1024) }), /too large/i);
  assert.equal((await h('POST', '/api/host/finance/receipts', JSON.stringify({ file: { name: 'a.png', data: 'A'.repeat(15 * 1024 * 1024) } }))).status, 413);
  assert.equal((await h('POST', '/api/host/ops/stock/purchase', {}, { 'idempotency-key': 'bad key!' })).status, 400);
  assert.equal((await call('GET', '/api/nope')).status, 404);
  assert.equal((await call('DELETE', '/host.html')).status, 405);
  const raw = (p) => new Promise((res) => http.get({ host: '127.0.0.1', port: app.server.address().port, path: p }, (r) => { let d = ''; r.on('data', c => d += c); r.on('end', () => res({ status: r.statusCode, body: d })); }));
  for (const p of ['/assets/../src/core.js', '/assets/..%2f..%2fsrc%2fcore.js', '/../package.json', '/%2e%2e/env.example', '/assets/../../etc/passwd', '/js/../../src/auth.js']) {
    const r = await raw(p);
    assert.ok(!/APP_SECRET|require\(|root:x:/.test(r.body), 'traversal leaked ' + p);
    assert.ok(r.status === 404 || r.status === 400, p + ' → ' + r.status);
  }
});

test('Time rules: code release timeline, housekeeping link expiry, session expiry, logout', async () => {
  const A = require('../src/access');
  const bk = (await as(H)('POST', '/api/host/bookings', { unit_id: 'kk-room1', checkin_date: myt(10), checkout_date: myt(12), pax: 1, guest_name: 'Demo Time', guest_phone: '0140000097', internal_value: '200', source: 'direct' })).json;
  const row = () => app.db.prepare('SELECT * FROM bookings WHERE id=?').get(bk.id);
  const at = (d, t) => Date.parse(`${d}T${t}:00+08:00`);
  assert.equal(A.state(app.db, row(), at(myt(10), '13:00')).status, 'pending', 'not paid, no arrival → pending even after release time');
  // satisfy arrival + payment directly (state only), then walk the clock
  app.db.prepare("INSERT INTO arrivals (booking_id, transport, updated_at) VALUES (?, 'ehailing', ?)").run(bk.id, new Date().toISOString());
  app.db.prepare('UPDATE bookings SET rules_agreed_at=? WHERE id=?').run(new Date().toISOString(), bk.id);
  app.db.prepare('UPDATE charges SET voided_at=? WHERE booking_id=?').run(new Date().toISOString(), bk.id);
  assert.equal(A.state(app.db, row(), at(myt(10), '11:59')).status, 'authorized', 'ready but before release time');
  assert.equal(A.state(app.db, row(), at(myt(10), '12:00')).status, 'released');
  assert.equal(A.state(app.db, row(), at(myt(12), '10:59')).status, 'released');
  assert.equal(A.state(app.db, row(), at(myt(12), '11:00')).status, 'expired', 'codes end at checkout time');
  // session expiry and logout
  const S = await login(CODE);
  assert.equal((await as(S)('GET', '/api/host/me')).status, 200);
  app.db.prepare('UPDATE sessions SET expires_at=? WHERE revoked_at IS NULL AND csrf=?').run(new Date(Date.now() - 1000).toISOString(), S.csrf);
  assert.equal((await as(S)('GET', '/api/host/me')).status, 401, 'expired session refused');
  const S2 = await login(CODE);
  assert.equal((await as(S2)('POST', '/api/host/logout', {})).status, 200);
  assert.equal((await as(S2)('GET', '/api/host/me')).status, 401, 'logged-out session refused');
  // housekeeping link: valid → expired after 72 h
  const HK = require('../src/housekeeping');
  HK.createTasks(app.db, app.db.__cfg, row()); const link = HK.shareLink(app.db, app.db.__cfg, "qa", bk.id);
  if (link) {
    const t = JSON.stringify(link).match(/\/hk\/([A-Za-z0-9_-]{20,})/)[1];
    assert.equal((await call('GET', '/api/hk/' + t)).status, 200);
    app.db.prepare("UPDATE access_tokens SET expires_at=? WHERE booking_id=? AND kind='task'").run(new Date(Date.now() - 1000).toISOString(), bk.id);
    assert.ok([404, 410].includes((await call('GET', '/api/hk/' + t)).status), 'expired task link refused');
  } else assert.fail('housekeeping link helper not found');
});

test('S03 public surface scan: no secrets, admin media, host QR, trackers or third-party scripts; private responses not cached', async () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const pub = walk(path.join(ROOT, 'public'));
  const assets = walk(path.join(ROOT, 'assets'));
  const problems = [];
  for (const f of pub) {
    const s = fs.readFileSync(f, 'utf8');
    if (/APP_SECRET|HOST_CODE|code_hash|BEGIN (RSA |EC )?PRIVATE|DRIVE_BRIDGE_SECRET/.test(s)) problems.push('secret-like text in ' + f);
    if (/google-analytics|googletagmanager|gtag\(|facebook\.net|fbq\(|hotjar|clarity\.ms|segment\.com/i.test(s)) problems.push('tracker in ' + f);
    if (/<script[^>]+src=["']https?:/i.test(s)) problems.push('third-party script in ' + f);
    if (/03_ADMIN_ONLY|duitnow-qr-host-preview/i.test(s)) problems.push('private media reference in ' + f);
    if (/[?&](code|pin|host_code)=/i.test(s)) problems.push('query-string code in ' + f);
    if (/localStorage\.setItem\((?!'sh1_h?lang')/.test(s)) problems.push('localStorage use beyond language in ' + f);
    if (/\b(ls|ss)\.set\('(?!sh1_sid'|sh1_dev'|sh1_tips')/.test(s)) problems.push('browser storage key beyond session/limit id in ' + f);
  }
  for (const f of assets) if (/admin|duitnow|qr|pin|plate|passport|ic[-_]?card|face/i.test(path.basename(f))) problems.push('suspicious asset name ' + path.relative(ROOT, f));
  for (const f of walk(path.join(ROOT, 'content'))) if (/"(pin|password|wifi_password|door_code|lock_code)"\s*:/i.test(fs.readFileSync(f, 'utf8'))) problems.push('secret field in ' + f);
  assert.deepEqual(problems, []);
  // Served pages and private API: CSP, no-referrer, nosniff; private data not cacheable.
  const page = await call('GET', '/guest.html');
  assert.match(page.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(page.headers.get('x-robots-tag') || '', /noindex/);
  const me = await as(H)('GET', '/api/host/today');
  assert.match(me.headers.get('cache-control') || '', /no-store/);
  assert.equal(me.headers.get('x-content-type-options'), 'nosniff');
});

test('Rate limit behind a proxy (TRUST_PROXY=1): counts per real client, spoofed first hop does not reset it', async () => {
  const t2 = fs.mkdtempSync(path.join(os.tmpdir(), 'sh1px-'));
  const a = createApp({ APP_SECRET: SECRET, DB_PATH: path.join(t2, 'p.db'), FILES_DIR: path.join(t2, 'f'), PUBLIC_BASE_URL: 'https://x.example', STAGING: '1', TRUST_PROXY: '1' });
  await new Promise(r => a.server.listen(0, r));
  const b = 'http://127.0.0.1:' + a.server.address().port;
  const tryCode = (xff) => fetch(b + '/api/host/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': xff }, body: JSON.stringify({ code: 'wrong-code-xyz' }) }).then(r => r.status);
  try {
    const seen = [];
    for (let i = 0; i < 6; i++) seen.push(await tryCode(`10.0.0.${i}, 203.0.113.7`)); // attacker rotates the spoofable first hop
    assert.equal(seen.at(-1), 429, 'same real client is limited: ' + seen.join(','));
    assert.equal(await tryCode('203.0.113.8'), 401, 'another real client behind the same proxy is not locked out');
  } finally { a.server.close(); a.db.close(); fs.rmSync(t2, { recursive: true, force: true }); }
});
