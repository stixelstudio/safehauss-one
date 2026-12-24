'use strict';
// P06 Drive filing: signed bridge client against a local mock that checks signatures, freshness, nonces and checksums
// the same way integrations/drive-bridge/Code.gs does. No real Google Drive is touched.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const { createApp } = require('../src/server');
const auth = require('../src/auth');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sh1d-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const CODE = 'drv-' + crypto.randomBytes(8).toString('hex');
let app, base, H, bridge, bridgeUrl;
const stored = new Map(); const nonces = new Set(); let mode = 'ok';
const ALLOWED_TOP = ['03 Finance Documents', '_STAGING (demo documents only)'];

before(async () => {
  bridge = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => raw += c); req.on('end', () => {
      const send = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
      if (mode === 'html') { res.setHeader('content-type', 'text/html'); return res.end('<html>Sign in</html>'); }
      const b = JSON.parse(raw);
      const sig = crypto.createHmac('sha256', SECRET).update(b.payload).digest('hex');
      if (sig !== b.sig) return send({ ok: false, error: 'bad_signature' });
      const p = JSON.parse(b.payload);
      if (Math.abs(Date.now() - p.ts) > 300000) return send({ ok: false, error: 'stale' });
      if (nonces.has(p.nonce)) return send({ ok: false, error: 'replay' }); nonces.add(p.nonce);
      if (p.action === 'ping') return send({ ok: true, root: 'SAFEHAUSS_ONE_V9.1' });
      if (!ALLOWED_TOP.includes(p.path[0])) return send({ ok: false, error: 'path_not_allowed' });
      const buf = Buffer.from(p.data, 'base64');
      if (crypto.createHash('sha256').update(buf).digest('hex') !== p.sha256) return send({ ok: false, error: 'checksum_mismatch' });
      const key = [...p.path, p.name].join('/');
      if (stored.has(key)) return send({ ok: true, id: stored.get(key).id, existing: true });
      stored.set(key, { id: 'drv_' + stored.size, buf }); send({ ok: true, id: 'drv_' + (stored.size - 1), existing: false });
    });
  });
  await new Promise(r => bridge.listen(0, r));
  bridgeUrl = 'http://127.0.0.1:' + bridge.address().port + '/exec';
  app = createApp({ APP_SECRET: 'k'.repeat(40), DB_PATH: path.join(tmp, 'd.db'), FILES_DIR: path.join(tmp, 'files'), PUBLIC_BASE_URL: 'http://localhost', STAGING: '1', FILING_DIR: path.join(tmp, 'filing') });
  auth.createHostUser(app.db, { name: 'Host', role: 'host', code: CODE });
  await new Promise(r => app.server.listen(0, r));
  base = 'http://127.0.0.1:' + app.server.address().port;
  const r = await fetch(base + '/api/host/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: CODE }) });
  H = { cookie: r.headers.get('set-cookie').split(';')[0], csrf: (await r.json()).csrf };
});
after(() => { const ic = require("../src/integrity").check(app.db); app.server.close(); bridge.close(); fs.rmSync(tmp, { recursive: true, force: true }); assert.deepEqual(ic.errors, [], "books integrity after suite"); });
async function host(method, url, body) {
  const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', cookie: H.cookie, 'x-csrf': H.csrf }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const myt = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

test('Drive filing: off until configured; signed uploads land under _STAGING in the masterlist plan; idempotent; failures stay pending', async () => {
  // a few real documents: a direct booking paid in full → INV/OR/DR/RV
  const b = (await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(5), checkout_date: myt(6), pax: 2, guest_name: 'Demo Drive', guest_phone: '0140000077', internal_value: '350', source: 'direct' })).json;
  assert.ok(b && b.id && b.invoice, "booking + invoice created");
  const ex = await host('POST', '/api/host/finance/other-income', { amount: '50', category: 'other_income', received_date: myt(0), method: 'bank_transfer', bank_ref: 'DRV1', payer_name: 'Demo Payer', note: 'test' });
  const docCount = app.db.prepare('SELECT COUNT(*) n FROM documents').get().n;
  assert.ok(docCount >= 1, 'documents exist ' + JSON.stringify(ex.json));

  // not configured → honest state and explicit refusal for adapter=drive
  let st = (await host('GET', '/api/host/ops/filing')).json;
  assert.equal(st.live_drive, false);
  assert.equal((await host('POST', '/api/host/ops/filing/run', { adapter: 'drive' })).status, 409);
  assert.equal((await host('POST', '/api/host/ops/filing/ping', {})).status, 409);

  // configure with a WRONG secret → refused by the bridge, nothing recorded, still pending
  app.db.__cfg.driveBridgeUrl = bridgeUrl; app.db.__cfg.driveBridgeSecret = 'x'.repeat(40);
  let r = await host('POST', '/api/host/ops/filing/run', {});
  assert.equal(r.status, 200); assert.equal(r.json.adapter, 'drive'); assert.equal(r.json.filed.length, 0);
  assert.ok(r.json.failed.length >= 1 && /bad_signature/.test(r.json.failed[0].error));
  assert.equal(r.json.failed.length, 1, 'stops after a fatal bridge error');
  assert.equal(stored.size, 0);

  // bridge returns an HTML sign-in page (wrong deployment access) → clear error
  app.db.__cfg.driveBridgeSecret = SECRET; mode = 'html';
  assert.equal((await host('POST', '/api/host/ops/filing/ping', {})).status, 502);
  mode = 'ok';
  assert.equal((await host('POST', '/api/host/ops/filing/ping', {})).json.root, 'SAFEHAUSS_ONE_V9.1');

  st = (await host('GET', '/api/host/ops/filing')).json;
  assert.equal(st.live_drive, true); assert.equal(st.staging_subfolder, '_STAGING (demo documents only)'); assert.equal(st.pending, docCount);
  r = await host('POST', '/api/host/ops/filing/run', {});
  assert.equal(r.status, 200); assert.equal(r.json.failed.length, 0); assert.equal(r.json.filed.length, docCount);
  for (const f of r.json.filed) {
    assert.match(f.path, /^_STAGING \(demo documents only\)\/03 Finance Documents\/\d{4}\/(Invoices & Receipts|RV|PV|Refunds & Settlements)\/\d{8}_SH-[A-Z]{2,3}-\d{4}-\d{4}_[A-Za-z0-9]+_[A-Za-z]+_RM\d+\.\d{2}(_VOID)?\.pdf$/, f.path);
    assert.ok(!/Demo|0140000077/.test(f.path), 'no guest data in path');
    assert.equal(stored.get(f.path).buf.subarray(0, 4).toString(), '%PDF');
  }
  assert.equal(stored.size, docCount);
  assert.equal((await host('POST', '/api/host/ops/filing/run', {})).json.filed.length, 0, 'second run uploads nothing');
  st = (await host('GET', '/api/host/ops/filing')).json;
  assert.equal(st.pending, 0); assert.equal(st.filed, docCount);
  const a = app.db.prepare("SELECT after_json AS detail_json FROM audit_log WHERE action='filing.run' ORDER BY rowid DESC LIMIT 1").get();
  assert.ok(a && !a.detail_json.includes(SECRET), 'audited, secret never logged');
});
