'use strict';
// P03 acceptance: payments, documents, access release, visitor QR, file safety.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { createApp } = require('../src/server');
const auth = require('../src/auth');
const files = require('../src/files');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sh1p-'));
const CODE = 'pay-' + crypto.randomBytes(8).toString('hex');
let app, base, H;

function png(seed = 0) { // valid tiny PNG, distinct per seed
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.from([0, seed & 255, 2, 3, 4, 5, 6, 0, 7, 8, 9, 10, 11, 12]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const up = (buf, name = 'proof.png') => ({ name, data: buf.toString('base64') });
async function call(method, url, body, headers = {}) {
  const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const buf = Buffer.from(await r.arrayBuffer());
  let json; try { json = JSON.parse(buf.toString()); } catch { json = null; }
  return { status: r.status, json, buf, text: buf.toString('latin1'), headers: r.headers };
}
const host = (method, url, body, extra = {}) => call(method, url, body, { cookie: H.cookie, 'x-csrf': H.csrf, ...extra });
const tok = (link) => link.split('/g/')[1];
const myt = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
let n = 0;
async function book(over = {}) {
  n++;
  const r = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(100 + n * 3), checkout_date: myt(101 + n * 3), pax: 2,
    guest_name: 'Demo P' + n, guest_phone: '01200000' + String(n).padStart(2, '0'), internal_value: '350', source: 'direct', ...over });
  assert.equal(r.status, 200, r.text);
  return r.json;
}
const docsOf = (bid) => app.db.prepare('SELECT doc_type, serial, transaction_id, payload_json FROM documents WHERE booking_id=? ORDER BY serial').all(bid);
const txOf = (bid) => app.db.prepare("SELECT * FROM transactions WHERE booking_id=? AND direction='in'").all(bid);
async function proof(t, amount, seed, extra = {}) { return call('POST', `/api/g/${t}/proofs`, { file: up(png(seed)), amount, ref: 'REF' + seed, ...extra }); }
const pending = async (bid) => (await host('GET', '/api/host/proofs')).json.proofs.filter(p => p.booking_id === bid);

before(async () => {
  app = createApp({ APP_SECRET: 'z'.repeat(40), DB_PATH: path.join(tmp, 'p.db'), FILES_DIR: path.join(tmp, 'files'), PUBLIC_BASE_URL: 'http://localhost', STAGING: '1' });
  auth.createHostUser(app.db, { name: 'Pay Host', role: 'host', code: CODE });
  app.db.prepare("UPDATE source_policies SET allow_offplatform=0 WHERE source IN ('agoda','airbnb')").run(); // these suites test the switch-OFF behaviour
  await new Promise(r => app.server.listen(0, r));
  base = 'http://127.0.0.1:' + app.server.address().port;
  const r = await call('POST', '/api/host/login', { code: CODE });
  H = { cookie: r.headers.get('set-cookie').split(';')[0], csrf: r.json.csrf };
  await host('POST', '/api/host/properties/kajang2/receiving', { bank_name: 'DEMO BANK (staging)', holder: 'SAFEHAUSS DEMO', account: '0000 1111 2222', qr: up(png(250), 'qr.png') });
});
after(() => { const ic = require("../src/integrity").check(app.db); app.server.close(); fs.rmSync(tmp, { recursive: true, force: true }); assert.deepEqual(ic.errors, [], "books integrity after suite"); });

test('P01 proof uploaded but unverified → pending, no OR/DR/RV, no money', async () => {
  const b = await book();
  const g0 = await call('GET', '/api/g/' + tok(b.share.link));
  assert.equal(g0.json.payment.receiving.account, '0000 1111 2222');
  assert.equal(g0.json.payment.receiving.has_qr, true);
  assert.equal((await call('GET', `/api/g/${tok(b.share.link)}/file/payqr`)).status, 200);
  await call('POST', `/api/g/${tok(b.share.link)}/arrival`, { transport: 'ehailing', eta: 'unsure', agree_rules: true });
  const r = await proof(tok(b.share.link), '450', 1);
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.payment.due_sen, 45000);
  assert.equal(r.json.payment.under_review, true);
  assert.equal(r.json.next_action, 'payment_review');
  assert.deepEqual(docsOf(b.id).map(d => d.doc_type), ['INV']);
  assert.equal(txOf(b.id).length, 0);
});

test('P02 verified RM450 → OR RM350 + DR RM100 + exactly one RV RM450; deposit liability RM100', async () => {
  const b = await book();
  await proof(tok(b.share.link), '450', 2);
  const [p] = await pending(b.id);
  assert.equal(p.claimed_amount_sen, 45000);
  const r = await host('POST', `/api/host/proofs/${p.id}/approve`, { amount: '450', bank_ref: 'MBB-0002', received_date: myt(0) });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.money.due_sen, 0);
  assert.equal(r.json.deposit_held_sen, 10000);
  const d = docsOf(b.id);
  assert.deepEqual(d.map(x => x.doc_type).sort(), ['DR', 'INV', 'OR', 'RV']);
  const pl = Object.fromEntries(d.map(x => [x.doc_type, JSON.parse(x.payload_json)]));
  assert.equal(pl.OR.total_sen, 35000); assert.equal(pl.DR.total_sen, 10000);
  assert.equal(pl.RV.payment.transaction_amount_sen, 45000);
  assert.equal(txOf(b.id).length, 1);
  const g = await call('GET', '/api/g/' + tok(b.share.link));
  assert.equal(g.json.payment.receiving, null, 'no bank details once paid');
  assert.deepEqual(g.json.documents.map(x => x.type).sort(), ['DR', 'INV', 'OR']);
  assert.equal((await call('GET', `/api/g/${tok(b.share.link)}/file/payqr`)).status, 404);
});

test('P03 partial then balance; overpay → credit; duplicate bank ref blocked; duplicate image held; reject shows reason', async () => {
  const b = await book();
  const t = tok(b.share.link);
  await proof(t, '200', 3);
  let [p] = await pending(b.id);
  let r = await host('POST', `/api/host/proofs/${p.id}/approve`, { amount: '200', bank_ref: 'CIMB-03' });
  assert.equal(r.json.money.status, 'partial'); assert.equal(r.json.money.due_sen, 25000); assert.equal(r.json.deposit_held_sen, 0);
  assert.deepEqual(r.json.documents.map(s => s.split('-')[1]).sort(), ['OR', 'RV']);
  // duplicate bank reference
  await proof(t, '250', 4);
  [p] = await pending(b.id);
  const dup = await host('POST', `/api/host/proofs/${p.id}/approve`, { amount: '250', bank_ref: 'CIMB-03' });
  assert.equal(dup.status, 409); assert.equal(dup.json.code, 'duplicate_ref');
  // overpay 300 against 250 due → 50 credit
  r = await host('POST', `/api/host/proofs/${p.id}/approve`, { amount: '300', bank_ref: 'CIMB-04' });
  assert.equal(r.json.money.due_sen, 0); assert.equal(r.json.money.status, 'overpaid'); assert.equal(r.json.money.credit_sen, 5000);
  assert.equal(r.json.deposit_held_sen, 10000);
  assert.equal(txOf(b.id).length, 2);
  // same image re-used for another booking → held, guest just sees "under review"
  const b2 = await book();
  const t2 = tok(b2.share.link);
  await call('POST', `/api/g/${t2}/arrival`, { transport: 'ehailing', eta: 'unsure', agree_rules: true });
  const again = await proof(t2, '450', 4);
  assert.equal(again.json.payment.proofs[0].status, 'under_review');
  const [held] = await pending(b2.id);
  assert.equal(held.status, 'duplicate_hold');
  const rej = await host('POST', `/api/host/proofs/${held.id}/reject`, { kind: 'correction', reason: 'This screenshot was already used. Please send the receipt for your transfer.' });
  assert.equal(rej.status, 200);
  const g2 = await call('GET', '/api/g/' + t2);
  assert.equal(g2.json.payment.proofs[0].status, 'rejected');
  assert.match(g2.json.payment.proofs[0].note, /already used/);
  assert.equal(g2.json.payment.due_sen, 45000);
  assert.equal(g2.json.next_action, 'pay');
  // nothing due → cannot upload
  assert.equal((await proof(t, '10', 9)).status, 400);
});

test('P04 concurrent approvals / double click / retry → exactly one transaction and one document group', async () => {
  const b = await book();
  await proof(tok(b.share.link), '450', 5);
  const [p] = await pending(b.id);
  const rs = await Promise.all([1, 2, 3, 4].map(i => host('POST', `/api/host/proofs/${p.id}/approve`, { amount: '450', bank_ref: 'RHB-05' }, i < 3 ? { 'idempotency-key': 'same-key-0005' } : {})));
  assert.ok(rs.every(r => r.status === 200), rs.map(r => r.status).join());
  assert.equal(txOf(b.id).length, 1);
  assert.equal(docsOf(b.id).filter(d => d.doc_type === 'RV').length, 1);
  assert.equal(docsOf(b.id).filter(d => d.doc_type === 'OR').length, 1);
  assert.equal(new Set(rs.map(r => r.json.transaction_id)).size, 1);
});

test('B02/P OTA guest (policy ON for test) gets DR only; no internal value in any guest doc', async () => {
  app.db.prepare("UPDATE source_policies SET allow_offplatform=1 WHERE property_id='kajang2' AND source='airbnb'").run();
  const b = await book({ source: 'airbnb', internal_value: '350', platform_ref: 'HM-SECRET' });
  app.db.prepare("UPDATE source_policies SET allow_offplatform=0 WHERE property_id='kajang2' AND source='airbnb'").run();
  await proof(tok(b.share.link), '100', 6);
  const [p] = await pending(b.id);
  await host('POST', `/api/host/proofs/${p.id}/approve`, { amount: '100', bank_ref: 'MBB-06' });
  const g = await call('GET', '/api/g/' + tok(b.share.link));
  assert.deepEqual(g.json.documents.map(d => d.type).sort(), ['DR', 'INV']);
  for (const d of g.json.documents) {
    const pdf = await call('GET', `/api/g/${tok(b.share.link)}/docs/${d.serial}.pdf`);
    assert.equal(pdf.status, 200);
    assert.ok(pdf.buf.slice(0, 5).toString() === '%PDF-');
  }
  for (const d of docsOf(b.id).filter(x => x.doc_type !== 'RV')) assert.ok(!/35000|HM-SECRET|internal_value/.test(d.payload_json), d.doc_type);
});

test('D01 PDFs: unique serials, guest can download own guest docs only, never RV or another booking', async () => {
  const all = app.db.prepare('SELECT serial FROM documents').all().map(r => r.serial);
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.every(s => /^SH-(INV|OR|DR|RV)-\d{4}-\d{4}$/.test(s)));
  const [a, b] = [await book(), await book()];
  await proof(tok(a.share.link), '450', 7);
  const [p] = await pending(a.id);
  await host('POST', `/api/host/proofs/${p.id}/approve`, { amount: '450', bank_ref: 'PBB-07' });
  const rv = docsOf(a.id).find(d => d.doc_type === 'RV').serial;
  const dr = docsOf(a.id).find(d => d.doc_type === 'DR').serial;
  assert.equal((await call('GET', `/api/g/${tok(a.share.link)}/docs/${rv}.pdf`)).status, 404, 'RV is internal');
  assert.equal((await call('GET', `/api/g/${tok(b.share.link)}/docs/${dr}.pdf`)).status, 404, 'other booking');
  const h = await host('GET', `/api/host/docs/${rv}.pdf`);
  assert.equal(h.status, 200); assert.equal(h.headers.get('content-type'), 'application/pdf');
  const g = await call('GET', `/api/g/${tok(a.share.link)}/docs/${dr}.pdf`);
  fs.mkdirSync(path.join(__dirname, '..', 'docs', 'samples'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'samples', 'sample-DR-staging.pdf'), g.buf);
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'samples', 'sample-RV-staging.pdf'), h.buf);
  const or = docsOf(a.id).find(d => d.doc_type === 'OR').serial, inv = docsOf(a.id).find(d => d.doc_type === 'INV').serial;
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'samples', 'sample-OR-staging.pdf'), (await host('GET', `/api/host/docs/${or}.pdf`)).buf);
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'samples', 'sample-INV-staging.pdf'), (await host('GET', `/api/host/docs/${inv}.pdf`)).buf);
});

test('A01 access codes held until arrival + payment + release time; early override audited; expired after checkout', async () => {
  await host('POST', '/api/host/properties/kajang2/secrets', { items: [{ k: 'door_pin', value: '482913' }, { k: 'mailbox_pin', value: '7781' }, { k: 'wifi_password', value: 'demo-wifi-pass' }] });
  // stay that already started (released window) but nothing done yet
  const b = await book({ checkin_date: myt(-1), checkout_date: myt(1) });
  const t = tok(b.share.link);
  let g = await call('GET', '/api/g/' + t);
  assert.equal(g.json.access.status, 'pending');
  assert.deepEqual(g.json.access.reasons.sort(), ['arrival', 'payment']);
  assert.ok(!g.text.includes('482913') && !g.text.includes('demo-wifi-pass'));
  await call('POST', `/api/g/${t}/arrival`, { transport: 'ehailing', eta: 'unsure', agree_rules: true });
  await proof(t, '450', 8);
  const [p] = await pending(b.id);
  await host('POST', `/api/host/proofs/${p.id}/approve`, { amount: '450', bank_ref: 'BIMB-08' });
  g = await call('GET', '/api/g/' + t);
  assert.equal(g.json.access.status, 'released');
  assert.ok(g.json.access.items.some(i => i.value === '482913'));
  // future stay, everything done → authorized but not released until release time; early override releases + audit
  const f = await book({ source: 'agoda', internal_value: '300' });
  const tf = tok(f.share.link);
  await call('POST', `/api/g/${tf}/arrival`, { transport: 'ehailing', eta: '15:00', agree_rules: true });
  g = await call('GET', '/api/g/' + tf);
  assert.equal(g.json.access.status, 'authorized'); assert.equal(g.json.access.items.length, 0);
  await host('POST', `/api/host/bookings/${f.id}/access/release`, { reason: 'Guest arriving early, unit ready' });
  g = await call('GET', '/api/g/' + tf);
  // released by host before check-in day → codes show from 05:00 MYT on check-in day
  assert.equal(g.json.access.status, 'authorized'); assert.equal(g.json.access.items.length, 0);
  assert.equal(g.json.access.release_at, new Date(Date.parse(f.booking ? f.booking.checkin_date : app.db.prepare('SELECT checkin_date d FROM bookings WHERE id=?').get(f.id).d + 'T05:00:00+08:00')).toISOString());
  assert.ok(app.db.prepare("SELECT 1 FROM audit_log WHERE action='access.early_release' AND entity_id=? AND reason LIKE 'Guest arriving%'").get(f.id));
  // check-in today, arrival form NOT filled: host release opens the codes from 05:00 (no reason needed)
  const td = await book({ unit_id: 'kk-room2', source: 'agoda', checkin_date: myt(0), checkout_date: myt(1) });
  const tt = tok(td.share.link);
  assert.equal((await call('GET', '/api/g/' + tt)).json.access.status, 'pending');
  assert.equal((await host('POST', `/api/host/bookings/${td.id}/access/release`, {})).status, 200);
  g = await call('GET', '/api/g/' + tt);
  const mytHour = new Date(Date.now() + 8 * 3600e3).getUTCHours();
  assert.equal(g.json.access.status, mytHour >= 5 ? 'released' : 'authorized', 'host release skips the arrival form');
  assert.ok(app.db.prepare("SELECT 1 FROM audit_log WHERE action='access.early_release' AND entity_id=? AND reason='Released by host'").get(td.id));
  // Kajang 2: host release still waits for the arrival form (car plate for the guardhouse)
  const tkj = await book({ unit_id: 'kj-entire', source: 'agoda', checkin_date: myt(70), checkout_date: myt(71) });
  await host('POST', `/api/host/bookings/${tkj.id}/access/release`, {});
  assert.deepEqual((await call('GET', '/api/g/' + tok(tkj.share.link))).json.access.reasons, ['arrival'], 'Kajang release still needs the arrival form');
  // audit never stores secret values
  assert.ok(!app.db.prepare('SELECT group_concat(after_json) j FROM audit_log').get().j.includes('482913'));
  // past stay → expired
  const old = await book({ checkin_date: myt(-5), checkout_date: myt(-3), source: 'agoda' });
  g = await call('GET', '/api/g/' + tok(old.share.link));
  assert.equal(g.json.access.status, 'expired'); assert.equal(g.json.access.items.length, 0);
  // KK: one mailbox (number + PIN) for Room 1, Room 2 and Entire Home (rooms use manual keys)
  const ks = await host('POST', '/api/host/properties/suterabay/secrets', { items: [{ k: 'mailbox_id', value: 'DEMO-09' }, { k: 'mailbox_pin', value: '1111' }] });
  assert.deepEqual(ks.json.items.map(i => i.k), ['mailbox_id', 'mailbox_pin']);
  const kk = await book({ unit_id: 'kk-room1', checkin_date: myt(-1), checkout_date: myt(2), source: 'agoda' });
  const tk = tok(kk.share.link);
  await call('POST', `/api/g/${tk}/arrival`, { transport: 'ehailing', eta: 'unsure', agree_rules: true });
  g = await call('GET', '/api/g/' + tk);
  assert.deepEqual(g.json.access.items.map(i => i.value), ['DEMO-09', '1111']);
  // the guide names the one card this booking takes
  assert.equal(g.json.content.cards['kk-room1'].card, 'ROOM 1');
  assert.equal(g.json.content.cards['kk-entire'].card, 'MASTER ROOM');
});

test('A02 Kajang visitor QR: real upload, own booking only, car only, never for KK', async () => {
  const b = await book(), o = await book();
  const t = tok(b.share.link);
  await call('POST', `/api/g/${t}/arrival`, { transport: 'car', vehicles: [{ plate: 'WXY 1234', model: 'Myvi', colour: 'White', driver: 'Demo' }], eta: '16:00', agree_rules: true });
  let g = await call('GET', '/api/g/' + t);
  assert.deepEqual(g.json.visitor_qr, { available: false, pdf: false });
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/visitor-qr`, { file: up(png(77), 'vqr.png') })).status, 200);
  g = await call('GET', '/api/g/' + t);
  assert.deepEqual(g.json.visitor_qr, { available: true, pdf: false });
  assert.equal((await call('GET', `/api/g/${t}/file/visitor-qr`)).status, 200);
  assert.equal((await call('GET', `/api/g/${tok(o.share.link)}/file/visitor-qr`)).status, 404);
  const kk = await book({ unit_id: 'kk-room2' });
  assert.equal((await host('POST', `/api/host/bookings/${kk.id}/visitor-qr`, { file: up(png(78)) })).status, 400);
});

test('Uploads: type sniffed from bytes, EXIF stripped, size limit, private storage', async () => {
  const b = await book();
  const t = tok(b.share.link);
  const fake = await call('POST', `/api/g/${t}/proofs`, { file: { name: 'x.jpg', data: Buffer.from('<html>not an image</html>').toString('base64') }, amount: '450' });
  assert.equal(fake.status, 400);
  const exif = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from([0xff, 0xe1, 0x00, 0x11]), Buffer.from('Exif\0\0GPS-LAT-3'), Buffer.from([0xff, 0xda, 0x00, 0x02, 1, 2, 3, 0xff, 0xd9])]);
  const s = files.stripJpegMeta(exif);
  assert.ok(!s.includes(Buffer.from('GPS')) && s.slice(0, 2).equals(Buffer.from([0xff, 0xd8])));
  const big = await call('POST', `/api/g/${t}/proofs`, { file: { name: 'b.png', data: Buffer.concat([png(1), Buffer.alloc(7 * 1024 * 1024)]).toString('base64') }, amount: '450' });
  assert.ok([400, 413].includes(big.status));
  assert.equal((await call('GET', '/files/anything')).status, 404);
  assert.equal((await call('GET', '/api/host/files/' + app.db.prepare('SELECT id FROM files LIMIT 1').get().id)).status, 401);
});

test('T01 early check-in / late checkout requests: host approves, fees by rate, OTA via platform, access follows times', async () => {
  const b = await book({ checkin_date: myt(60), checkout_date: myt(62), internal_value: '350' }); // RM175 a night → RM20/hr
  const t = tok(b.share.link);
  let g = await call('GET', '/api/g/' + t);
  assert.deepEqual(g.json.times.checkin.options, ['10:00', '11:00', '12:00', '13:00', '14:00']);
  assert.deepEqual(g.json.times.checkout.options.map(o => [o.time, o.fee_sen]), [['12:00', 0], ['13:00', 2000], ['14:00', 4000], ['15:00', 6000], ['16:00', 8000]]);
  assert.equal(g.json.times.fee_via, 'host');
  assert.equal((await call('POST', `/api/g/${t}/time-request`, { kind: 'late_checkout', time: '18:00' })).status, 400);
  g = await call('POST', `/api/g/${t}/time-request`, { kind: 'late_checkout', time: '14:00' });
  assert.equal(g.json.times.checkout.request.status, 'pending'); assert.equal(g.json.booking.checkout_time, '11:00');
  g = await call('POST', `/api/g/${t}/time-request`, { kind: 'early_checkin', time: '10:00' });
  const today = (await host('GET', '/api/host/today')).json;
  const reqs = today.actions.filter(a => a.kind === 'time_req' && a.booking.id === b.id);
  assert.equal(reqs.length, 2);
  const late = reqs.find(a => a.req.kind === 'late_checkout').req, early = reqs.find(a => a.req.kind === 'early_checkin').req;
  assert.equal(late.fee_sen, 4000); assert.ok(late.phone);
  assert.equal((await host('POST', '/api/host/time-requests/' + early.id, { decision: 'decline', note: 'Cleaning until 2pm' })).status, 200);
  assert.equal((await host('POST', '/api/host/time-requests/' + late.id, { decision: 'approve', fee: '30' })).status, 200);
  assert.equal((await host('POST', '/api/host/time-requests/' + late.id, { decision: 'approve' })).status, 400, 'answered once');
  g = await call('GET', '/api/g/' + t);
  assert.equal(g.json.booking.checkout_time, '14:00'); assert.equal(g.json.booking.checkin_time, '15:00');
  assert.equal(g.json.times.checkin.request.status, 'declined'); assert.equal(g.json.times.checkin.request.note, 'Cleaning until 2pm');
  assert.ok(g.json.payment.lines.some(l => l.description === 'Late checkout (until 14:00)' && l.amount_sen === 3000));
  // Going back to the standard time voids the fee and restores 11:00
  g = await call('POST', `/api/g/${t}/time-request`, { kind: 'late_checkout', time: 'standard' });
  assert.equal(g.json.booking.checkout_time, '11:00'); assert.ok(!g.json.payment.lines.some(l => /Late checkout/.test(l.description)));
  // With the owner switch ON (the default), an OTA late fee is charged in the web app
  assert.equal((await host('POST', '/api/host/policies/kajang2/agoda', { allow: true })).status, 200);
  const a = await book({ source: 'agoda', checkin_date: myt(40), checkout_date: myt(42) });
  g = await call('POST', `/api/g/${tok(a.share.link)}/time-request`, { kind: 'late_checkout', time: '13:00' });
  assert.equal(g.json.times.fee_via, 'host');
  assert.ok(g.json.payment.lines.some(l => l.kind === 'deposit'), 'OTA deposit collected in the web app');
  // Switch OFF → OTA fees go through the platform, never as a direct charge
  assert.equal((await host('POST', '/api/host/policies/kajang2/airbnb', { allow: false })).status, 200);
  const o = await book({ source: 'airbnb', checkin_date: myt(30), checkout_date: myt(32) });
  const ot = tok(o.share.link);
  g = await call('POST', `/api/g/${ot}/time-request`, { kind: 'late_checkout', time: '15:00' });
  assert.equal(g.json.times.fee_via, 'platform');
  const or = (await host('GET', '/api/host/today')).json.actions.find(a => a.kind === 'time_req' && a.booking.id === o.id).req;
  await host('POST', '/api/host/time-requests/' + or.id, { decision: 'approve' });
  g = await call('GET', '/api/g/' + ot);
  assert.equal(g.json.booking.checkout_time, '15:00'); assert.equal(g.json.times.checkout.request.collect, 'platform');
  assert.equal(g.json.payment.lines.length, 0);
  const pol = await host('POST', '/api/host/policies/kajang2/agoda', { allow: false });
  assert.ok(!pol.json.policies.find(p => p.property_id === 'kajang2' && p.source === 'agoda').allow_offplatform);
});

test('T03 another guest on the turnover day → no early check-in / late checkout, only a note', async () => {
  const a = await book({ checkin_date: myt(80), checkout_date: myt(82) });
  const nx = await book({ checkin_date: myt(82), checkout_date: myt(84) }); // checks in on a's checkout day
  let g = await call('GET', '/api/g/' + tok(a.share.link));
  assert.equal(g.json.times.checkout.busy, true); assert.deepEqual(g.json.times.checkout.options, []);
  assert.equal(g.json.times.checkin.busy, false); assert.ok(g.json.times.checkin.options.length > 0);
  assert.ok(!JSON.stringify(g.json.times).includes(nx.ref), 'the other guest is never named');
  const r = await call('POST', `/api/g/${tok(a.share.link)}/time-request`, { kind: 'late_checkout', time: '13:00' });
  assert.equal(r.status, 400); assert.match(r.json.error, /Late checkout is not available/);
  g = await call('GET', '/api/g/' + tok(nx.share.link));
  assert.equal(g.json.times.checkin.busy, true); assert.deepEqual(g.json.times.checkin.options, []);
  assert.equal((await call('POST', `/api/g/${tok(nx.share.link)}/time-request`, { kind: 'early_checkin', time: '12:00' })).status, 400);
});

test('T02 Agoda/Airbnb booked while deposits were OFF → host adds the RM100 deposit before check-in, once', async () => {
  assert.equal((await host('POST', '/api/host/policies/suterabay/airbnb', { allow: false })).status, 200);
  const o = await book({ unit_id: 'kk-room1', source: 'airbnb', checkin_date: myt(70), checkout_date: myt(72) });
  assert.equal((await call('GET', '/api/g/' + tok(o.share.link))).json.payment.due_sen, 0);
  await host('POST', '/api/host/policies/suterabay/airbnb', { allow: true });
  let u = (await host('GET', '/api/host/units')).json;
  assert.ok(u.ota_missing_deposit.some(b => b.id === o.id));
  const r = await host('POST', '/api/host/ota-deposits');
  assert.ok(r.json.bookings.includes(o.booking ? o.booking.ref : app.db.prepare('SELECT ref FROM bookings WHERE id=?').get(o.id).ref));
  const g = (await call('GET', '/api/g/' + tok(o.share.link))).json;
  assert.equal(g.payment.due_sen, 10000); assert.ok(g.payment.lines.some(l => l.kind === 'deposit'));
  assert.ok(docsOf(o.id).some(d => d.doc_type === 'INV'), 'updated invoice issued');
  u = (await host('GET', '/api/host/units')).json;
  assert.ok(!u.ota_missing_deposit.some(b => b.id === o.id), 'not added twice');
  await host('POST', '/api/host/policies/suterabay/airbnb', { allow: false });
});

test('T03 Sutera Bay arrival asks no transport; arrival time 10:00 AM at the earliest; host lists pending time requests', async () => {
  const k = await book({ unit_id: 'kk-room2', source: 'direct', checkin_date: myt(80), checkout_date: myt(82), internal_value: '200' });
  const t = tok(k.share.link);
  assert.equal((await call('POST', `/api/g/${t}/arrival`, { eta: '09:30', agree_rules: true })).status, 400);
  const ok = await call('POST', `/api/g/${t}/arrival`, { eta: '10:00', agree_rules: true });
  assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.arrival.transport, null); assert.equal(ok.json.arrival.eta, '10:00');
  const kj = await book({ checkin_date: myt(84), checkout_date: myt(85) });
  assert.equal((await call('POST', `/api/g/${tok(kj.share.link)}/arrival`, { eta: '12:00', agree_rules: true })).status, 400, 'Kajang still asks how you arrive');
  await call('POST', `/api/g/${t}/time-request`, { kind: 'early_checkin', time: '12:00' });
  const p = await host('GET', '/api/host/time-requests');
  assert.ok(p.json.requests.some(r => r.booking.id === k.id && r.kind === 'early_checkin' && r.time === '12:00'));
});

test('IMPORT past bookings from the CSV template: preview first, then import; no charges, past stays checked out; bad rows reported', async () => {
  const fs2 = require('fs');
  let csv = fs2.readFileSync(require('path').join(__dirname, '../public/csv/past-bookings.csv'), 'utf8');
  const d = (n) => myt(n), dm = (n) => { const [y, m, dd] = myt(n).split('-'); return `${dd}/${m}/${y}`; };
  csv = ['unit,checkin_date,checkout_date,guest_name,guest_phone,pax,source,booking_value_rm,platform_ref,remarks',
    `kj-entire,${d(-500)},${d(-498)},Demo Past One,0100000091,4,direct,360,,"Paid in old system, cash"`,
    `kk-room2,${dm(-490)},${dm(-489)},Demo Past Two,+60100000092,2,agoda,206,AG-X1,`,
    `kk-room1,${d(-480)},${d(-479)},Demo Past Three,0100000093,9,direct,100,,too many guests`].join('\n');
  const pre = await host('POST', '/api/host/bookings/import', { csv, dry_run: true });
  assert.equal(pre.status, 200, pre.text); assert.equal(pre.json.ok, 2); assert.equal(pre.json.failed, 1);
  assert.match(pre.json.results[2].error, /fits/);
  assert.equal(app.db.prepare("SELECT COUNT(*) n FROM bookings WHERE remarks LIKE '[Imported%'").get().n, 0, 'preview saves nothing');
  const r = await host('POST', '/api/host/bookings/import', { csv });
  assert.equal(r.json.ok, 2);
  const rows = app.db.prepare("SELECT b.*, (SELECT COUNT(*) FROM charges c WHERE c.booking_id=b.id) nc FROM bookings b WHERE remarks LIKE '[Imported%'").all();
  assert.equal(rows.length, 2); assert.ok(rows.every(b => b.nc === 0 && b.guest_status === 'checked_out'));
  assert.equal(rows.find(b => b.source === 'direct').internal_value_sen, 36000);
  assert.equal((await host('POST', '/api/host/bookings/import', { csv: 'foo,bar\n1,2' })).status, 400);
});

test('GO-LIVE needs host code + typed GO LIVE; backs up first, clears test data, keeps settings/owners/bills; STAGING off after', async () => {
  const fs2 = require('fs'), path2 = require('path');
  assert.equal((await call('GET', '/api/health')).json.staging, true);
  assert.equal((await host('POST', '/api/host/go-live', { code: CODE, confirm: 'go' })).status, 400, 'must type GO LIVE');
  assert.equal((await host('POST', '/api/host/go-live', { code: 'wrong-code-123', confirm: 'GO LIVE' })).status, 400, 'host code checked');
  const before = app.db.prepare('SELECT COUNT(*) n FROM bookings').get().n; assert.ok(before > 0);
  const r = await host('POST', '/api/host/go-live', { code: CODE, confirm: 'GO LIVE', clear_test_data: true });
  assert.equal(r.status, 200, r.text);
  assert.ok(fs2.readdirSync(tmp).some(f => f.includes('before-go-live')), 'backup file written');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM bookings').get().n, 0);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM documents').get().n, 0);
  assert.ok(app.db.prepare('SELECT COUNT(*) n FROM recurring_costs').get().n >= 4, 'monthly bills kept');
  assert.ok(app.db.prepare('SELECT COUNT(*) n FROM units').get().n >= 4);
  assert.equal((await call('GET', '/api/health')).json.staging, false, 'STAGING off');
  assert.equal((await host('POST', '/api/host/go-live', { code: CODE, confirm: 'GO LIVE' })).status, 409, 'only once');
  // a new booking after go-live works and its documents are not staging
  const b = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(30), checkout_date: myt(31), pax: 2, guest_name: 'Demo Live', guest_phone: '0100000099', internal_value: '180', source: 'direct' });
  assert.equal(b.status, 200, b.text);
  const doc = app.db.prepare('SELECT staging FROM documents WHERE booking_id=?').get(b.json.id);
  if (doc) assert.equal(doc.staging, 0);
});
