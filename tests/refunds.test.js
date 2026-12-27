'use strict';
// P04 acceptance: checkout (A03), refund destination + housekeeping (H01–H05), deposit refund maths (R01–R06).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { createApp } = require('../src/server');
const auth = require('../src/auth');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sh1r-'));
const CODE = 'ref-' + crypto.randomBytes(8).toString('hex');
let app, base, H;
function png(seed = 0) {
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.from([0, seed & 255, (seed >> 8) & 255, 3, 4, 5, 6, 0, 7, 8, 9, 10, 11, 12]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
let seedN = 1000;
const up = () => ({ name: 'p.png', data: png(seedN++).toString('base64') });
async function call(method, url, body, headers = {}) {
  const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const buf = Buffer.from(await r.arrayBuffer());
  let json; try { json = JSON.parse(buf.toString()); } catch { json = null; }
  return { status: r.status, json, buf, text: buf.toString('latin1') };
}
const host = (m, u, b, x = {}) => call(m, u, b, { cookie: H.cookie, 'x-csrf': H.csrf, ...x });
const tok = (l) => l.split('/g/')[1];
const myt = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
const ALL = { aircond_off: true, lights_off: true, rubbish: true, towels: true, sheets: true, dishes: true, belongings: true, windows_doors: true, key_returned: true };
const BANK = { kind: 'bank', bank_name: 'Maybank', holder: 'Demo Guest', account: '1122 3344 5566' };
let n = 0;
const docsOf = (bid) => app.db.prepare('SELECT doc_type, serial, audience, payload_json FROM documents WHERE booking_id=? ORDER BY serial').all(bid);
const txOut = (bid) => app.db.prepare("SELECT * FROM transactions WHERE booking_id=? AND direction='out'").all(bid);

// A paid, in-stay direct booking (deposit RM100 held) ready for checkout.
async function stay(over = {}, paid = '450') {
  n++;
  const r = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(-n * 3 - 2), checkout_date: myt(-n * 3), pax: 2, guest_name: 'Demo R' + n,
    guest_phone: '01300000' + String(n).padStart(2, '0'), internal_value: '350', source: 'direct', ...over });
  assert.equal(r.status, 200, r.text);
  const t = tok(r.json.share.link);
  await call('POST', `/api/g/${t}/arrival`, { transport: 'ehailing', eta: 'unsure', agree_rules: true });
  if (paid) {
    await call('POST', `/api/g/${t}/proofs`, { file: up(), amount: paid });
    const p = (await host('GET', '/api/host/proofs')).json.proofs.find(x => x.booking_id === r.json.id);
    const a = await host('POST', `/api/host/proofs/${p.id}/approve`, { amount: paid, bank_ref: 'IN-' + n });
    assert.equal(a.status, 200, a.text);
  }
  return { id: r.json.id, t };
}
const hkTok = (bid) => { const v = app.db.prepare("SELECT token_enc FROM access_tokens WHERE booking_id=? AND kind='task' AND revoked_at IS NULL").get(bid); return require('../src/core').decrypt('k'.repeat(40), v.token_enc); };
const hk = (bid, p, body) => call(body ? 'POST' : 'GET', `/api/hk/${hkTok(bid)}${p}`, body);

before(async () => {
  app = createApp({ APP_SECRET: 'k'.repeat(40), DB_PATH: path.join(tmp, 'r.db'), FILES_DIR: path.join(tmp, 'files'), PUBLIC_BASE_URL: 'http://localhost', STAGING: '1' });
  auth.createHostUser(app.db, { name: 'Refund Host', role: 'host', code: CODE });
  auth.createHostUser(app.db, { name: 'Books', role: 'accountant', code: CODE + '-acct' });
  app.db.prepare("UPDATE source_policies SET allow_offplatform=0 WHERE source IN ('agoda','airbnb')").run(); // these suites test the switch-OFF behaviour
  await new Promise(r => app.server.listen(0, r));
  base = 'http://127.0.0.1:' + app.server.address().port;
  const r2 = await fetch(base + '/api/host/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: CODE }) });
  H = { cookie: r2.headers.get('set-cookie').split(';')[0], csrf: (await r2.json()).csrf };
  await host('POST', '/api/host/properties/kajang2/secrets', { items: [{ k: 'door_pin', value: '123987' }] });
});
after(() => { const ic = require("../src/integrity").check(app.db); app.server.close(); fs.rmSync(tmp, { recursive: true, force: true }); assert.deepEqual(ic.errors, [], "books integrity after suite"); });

test('A03 checkout with key photo → checked out, codes revoked, link kept for docs/refund, housekeeping created', async () => {
  const s = await stay();
  let g = await call('GET', '/api/g/' + s.t);
  assert.equal(g.json.checkout.open, true);
  assert.equal((await call('POST', `/api/g/${s.t}/checkout`, { checklist: { ...ALL, dishes: false }, key_photo: up() })).status, 400, 'every item must be confirmed');
  assert.equal((await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL })).status, 400, 'photo or reason required');
  const r = await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.booking.status.guest, 'checked_out');
  assert.equal(r.json.access.status, 'revoked'); assert.equal(r.json.access.items.length, 0);
  assert.ok(!r.text.includes('123987'));
  assert.equal(r.json.refund.status, 'awaiting_inspection');
  assert.equal(r.json.refund.destination.account_masked, '•••• 5566');
  assert.ok(!r.text.includes('112233445566'), 'full account never in guest view');
  assert.equal(r.json.documents.length >= 3, true, 'documents still available');
  const again = await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up() });
  assert.equal(again.status, 200, 'second submit is harmless');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM housekeeping_tasks WHERE booking_id=?').get(s.id).n, 3);
});

test('H01/H04 housekeeping link: no guest name/phone/bank/amounts; findings need photo; cannot deduct', async () => {
  const s = await stay();
  await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  const v = await hk(s.id, '');
  assert.equal(v.status, 200);
  for (const leak of ['Demo R', '0130000', 'Maybank', '5566', 'Demo Guest', '45000', '10000', 'amount', 'internal']) assert.ok(!v.text.includes(leak), 'leak: ' + leak);
  assert.equal((await hk(s.id, '/inspection', { findings: [{ category: 'appliances', description: 'Aircond left on' }] })).status, 400, 'photo required');
  const ok = await hk(s.id, '/inspection', { findings: [{ category: 'appliances', description: 'Aircond left running in bedroom', photo: up() }, { category: 'kitchen_rubbish', description: 'Dishes not washed', photo: up() }] });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.inspection_status, 'issues_found');
  assert.equal((await hk(s.id, '/inspection', { all_ok: true })).status, 409, 'cannot overwrite');
  // no deduction route on the task link
  assert.equal((await call('POST', `/api/hk/${hkTok(s.id)}/refund/decide`, { deductions: [] })).status, 404);
  // the guest token cannot reach housekeeping and vice versa
  assert.equal((await call('GET', '/api/g/' + hkTok(s.id))).status, 404);
  assert.equal((await call('GET', '/api/hk/' + s.t)).status, 404);
});

test('H05 inspection passed, cleaning pending → refund may proceed; unit not ready until cleaning + laundry', async () => {
  const s = await stay();
  await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  await hk(s.id, '/inspection', { all_ok: true });
  const d = await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [] });
  assert.equal(d.status, 200, d.text);
  let b = (await host('GET', '/api/host/bookings/' + s.id)).json;
  assert.equal(b.housekeeping.readiness.state, 'dirty');
  assert.deepEqual(b.housekeeping.readiness.missing, ['cleaning', 'laundry']);
  assert.equal(b.status.refund, 'under_review', 'recipient still to verify — but not waiting on cleaning');
  await hk(s.id, '/task/cleaning', { status: 'completed' });
  await hk(s.id, '/task/laundry', { status: 'completed' });
  b = (await host('GET', '/api/host/bookings/' + s.id)).json;
  assert.equal(b.housekeeping.readiness.state, 'ready');
});

test('R01 RM100 no damage → full refund RM100; RF + DS + PV only after confirmed transfer', async () => {
  const s = await stay();
  await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  assert.equal((await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [] })).status, 409, 'inspection first');
  await hk(s.id, '/inspection', { all_ok: true });
  await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [] });
  assert.equal((await host('POST', `/api/host/bookings/${s.id}/refund/confirm`, { bank_ref: 'X1' })).status, 409, 'verify recipient first');
  assert.deepEqual(docsOf(s.id).map(d => d.doc_type).filter(t => ['RF', 'DS', 'PV'].includes(t)), [], 'no docs before transfer');
  const rev = await host('GET', `/api/host/bookings/${s.id}/refund/reveal`);
  assert.equal(rev.json.account, '112233445566');
  assert.ok(app.db.prepare("SELECT 1 FROM audit_log WHERE action='refund_dest.reveal' AND entity_id=?").get(s.id));
  await host('POST', `/api/host/bookings/${s.id}/refund/verify`, {});
  const c = await host('POST', `/api/host/bookings/${s.id}/refund/confirm`, { bank_ref: 'MBB-OUT-1' });
  assert.equal(c.status, 200, c.text);
  assert.equal(c.json.status, 'transferred');
  assert.equal(txOut(s.id).length, 1); assert.equal(txOut(s.id)[0].amount_sen, 10000);
  const d = docsOf(s.id);
  assert.deepEqual(d.map(x => x.doc_type).filter(t => ['RF', 'DS', 'PV'].includes(t)).sort(), ['DS', 'PF'.replace('F', 'V'), 'RF'].sort());
  const rf = JSON.parse(d.find(x => x.doc_type === 'RF').payload_json);
  assert.equal(rf.total_sen, 10000); assert.equal(rf.transfer.recipient.account_masked, '•••• 5566');
  for (const x of d.filter(x => x.audience === 'guest')) assert.ok(!x.payload_json.includes('112233445566'), 'no full account in guest docs');
  const g = await call('GET', '/api/g/' + s.t);
  assert.equal(g.json.refund.status, 'transferred'); assert.equal(g.json.next_action, 'done');
  assert.equal((await host('GET', '/api/host/bookings/' + s.id)).json.status.financial_close, 'closed');
});

test('R02 RM100 − RM10 aircond − RM10 dishes = RM80 refund; DS itemised with evidence; PV RM80', async () => {
  const s = await stay();
  await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up() });
  let g = await call('GET', '/api/g/' + s.t);
  assert.equal(g.json.refund.status, 'awaiting_inspection');
  await hk(s.id, '/inspection', { findings: [{ category: 'appliances', description: 'Aircond left running', photo: up() }, { category: 'kitchen_rubbish', description: 'Dishes left unwashed', photo: up() }] });
  const b = (await host('GET', '/api/host/bookings/' + s.id)).json;
  assert.equal(b.refund.findings.length, 2);
  assert.equal((await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [{ reason: 'Aircond left on', amount: '10' }] })).status, 400, 'evidence required');
  const dec = await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [
    { reason: 'Aircond left running after checkout', amount: '10', finding_id: b.refund.findings[0].id },
    { reason: 'Dishes left unwashed', amount: '10', finding_id: b.refund.findings[1].id }] });
  assert.equal(dec.status, 200, dec.text);
  assert.equal(dec.json.position.refund_due_sen, 8000);
  assert.equal(dec.json.status, 'awaiting_details', 'no bank details yet');
  g = await call('GET', '/api/g/' + s.t);
  assert.equal(g.json.next_action, 'refund_details');
  assert.deepEqual(g.json.refund.deductions.map(d => d.amount_sen), [1000, 1000]);
  assert.equal((await call('GET', `/api/g/${s.t}/evidence/${g.json.refund.deductions[0].evidence}`)).status, 200, 'guest sees deduction evidence');
  const ownKey = app.db.prepare('SELECT key_photo_file_id f FROM checkouts WHERE booking_id=?').get(s.id).f;
  assert.equal((await call('GET', `/api/g/${s.t}/evidence/${ownKey}`)).status, 404, 'only deduction evidence');
  // guest adds own DuitNow QR later
  await call('POST', `/api/g/${s.t}/refund-destination`, { kind: 'duitnow_qr', holder: 'Demo R', qr: up() });
  await host('POST', `/api/host/bookings/${s.id}/refund/verify`, {});
  const c = await host('POST', `/api/host/bookings/${s.id}/refund/confirm`, { bank_ref: 'DN-OUT-2' });
  assert.equal(c.status, 200, c.text);
  assert.equal(txOut(s.id)[0].amount_sen, 8000);
  const ds = JSON.parse(docsOf(s.id).find(x => x.doc_type === 'DS').payload_json);
  assert.deepEqual(ds.lines.map(l => l.amount_sen), [10000, -1000, -1000]);
  assert.equal(ds.total_sen, 8000); assert.equal(ds.retained_sen, 2000);
  assert.equal(JSON.parse(docsOf(s.id).find(x => x.doc_type === 'PV').payload_json).total_sen, 8000);
});

test('R03 justified RM100 deduction → zero refund: DS only, no RF, no PV, no transfer', async () => {
  const s = await stay();
  await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up() });
  await hk(s.id, '/inspection', { findings: [{ category: 'smoking_stains', description: 'Smoking inside, strong smell and burn mark on sofa', photo: up() }] });
  const f = (await host('GET', '/api/host/bookings/' + s.id)).json.refund.findings[0];
  const d = await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [{ reason: 'Smoking inside (house rule 3) — deep clean + sofa repair', amount: '100', finding_id: f.id }] });
  assert.equal(d.json.status, 'zero');
  const types = docsOf(s.id).map(x => x.doc_type);
  assert.ok(types.includes('DS') && !types.includes('RF') && !types.includes('PV'));
  assert.equal(txOut(s.id).length, 0);
  const g = await call('GET', '/api/g/' + s.t);
  assert.equal(g.json.refund.status, 'zero'); assert.equal(g.json.refund.needs_details, true);
  assert.equal((await host('POST', `/api/host/bookings/${s.id}/refund/confirm`, { bank_ref: 'NOPE' })).status, 409);
});

test('R04 deductions above held deposit → rejected, no negative refund', async () => {
  const s = await stay();
  await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  await hk(s.id, '/inspection', { findings: [{ category: 'damage', description: 'TV screen cracked', photo: up() }] });
  const f = (await host('GET', '/api/host/bookings/' + s.id)).json.refund.findings[0];
  const r = await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [{ reason: 'TV replacement', amount: '900', finding_id: f.id }] });
  assert.equal(r.status, 422); assert.equal(r.json.code, 'exceeds_deposit');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM deposit_deductions WHERE booking_id=? AND voided_at IS NULL').get(s.id).n, 0);
});

test('R05 recipient changed after verify → re-verify; failed transfer → no RF/PV, safe retry; dispute', async () => {
  const s = await stay();
  await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  await hk(s.id, '/inspection', { all_ok: true });
  await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [] });
  await host('POST', `/api/host/bookings/${s.id}/refund/verify`, {});
  assert.equal((await host('GET', '/api/host/bookings/' + s.id)).json.status.refund, 'ready');
  await call('POST', `/api/g/${s.t}/refund-destination`, { kind: 'bank', bank_name: 'CIMB', holder: 'Someone Else', account: '7000111222' });
  assert.equal((await host('GET', '/api/host/bookings/' + s.id)).json.status.refund, 'under_review', 'change → re-verify');
  assert.equal((await host('POST', `/api/host/bookings/${s.id}/refund/confirm`, { bank_ref: 'EARLY' })).status, 409);
  assert.ok(app.db.prepare("SELECT 1 FROM audit_log WHERE action='refund_dest.change' AND entity_id=?").get(s.id));
  await host('POST', `/api/host/bookings/${s.id}/refund/verify`, {});
  const f = await host('POST', `/api/host/bookings/${s.id}/refund/fail`, { reason: 'Name mismatch at bank' });
  assert.equal(f.json.status, 'failed');
  assert.ok(!docsOf(s.id).some(x => ['RF', 'PV'].includes(x.doc_type)));
  assert.equal(txOut(s.id).length, 0);
  const g = await call('GET', '/api/g/' + s.t);
  assert.equal(g.json.refund.status, 'failed');
  const ok = await host('POST', `/api/host/bookings/${s.id}/refund/confirm`, { bank_ref: 'RETRY-OK' });
  assert.equal(ok.json.status, 'transferred');
  // dispute after transfer refused; dispute before decision works
  assert.equal((await call('POST', `/api/g/${s.t}/refund/review`, { message: 'Please check' })).status, 400);
  const s2 = await stay();
  await call('POST', `/api/g/${s2.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  await hk(s2.id, '/inspection', { findings: [{ category: 'other', description: 'Wall marks', photo: up() }] });
  const f2 = (await host('GET', '/api/host/bookings/' + s2.id)).json.refund.findings[0];
  await host('POST', `/api/host/bookings/${s2.id}/refund/decide`, { deductions: [{ reason: 'Wall marks', amount: '30', finding_id: f2.id }] });
  const dsp = await call('POST', `/api/g/${s2.t}/refund/review`, { message: 'Those marks were there when I arrived' });
  assert.equal(dsp.json.refund.status, 'disputed');
  assert.equal((await host('POST', `/api/host/bookings/${s2.id}/refund/confirm`, { bank_ref: 'X' })).status, 409, 'disputed → decide again first');
  const re = await host('POST', `/api/host/bookings/${s2.id}/refund/decide`, { deductions: [] });
  assert.equal(re.json.position.refund_due_sen, 10000);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM deposit_deductions WHERE booking_id=? AND voided_at IS NOT NULL').get(s2.id).n, 1, 'old decision kept as history');
});

test('R06 duplicate / concurrent confirm → one transfer; overpayment returned with deposit; liability never negative', async () => {
  const s = await stay({}, '500'); // RM50 overpayment
  await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  await hk(s.id, '/inspection', { all_ok: true });
  const d = await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [] });
  assert.equal(d.json.position.refund_due_sen, 15000, 'RM100 deposit + RM50 credit');
  await host('POST', `/api/host/bookings/${s.id}/refund/verify`, {});
  const rs = await Promise.all([1, 2, 3, 4].map(i => host('POST', `/api/host/bookings/${s.id}/refund/confirm`, { bank_ref: 'DUP-' + i }, i < 3 ? { 'idempotency-key': 'refund-key-0001' } : {})));
  assert.ok(rs.every(r => r.status === 200), rs.map(r => r.text).join());
  assert.equal(txOut(s.id).length, 1); assert.equal(txOut(s.id)[0].amount_sen, 15000);
  assert.equal(docsOf(s.id).filter(x => x.doc_type === 'PV').length, 1);
  const pos = require('../src/refunds').position(app.db, s.id);
  assert.equal(pos.liability_sen, 0); assert.equal(pos.credit_sen, 0); assert.equal(pos.deposit_status, 'settled');
  assert.equal((await host('POST', `/api/host/bookings/${s.id}/refund/decide`, { deductions: [] })).status, 409, 'final after transfer');
  const m = (await host('GET', '/api/host/bookings/' + s.id)).json.money;
  assert.equal(m.credit_sen, 0, 'credit cleared after return');
});

test('H02/H03 own QR only (host QR refused); no deposit → no refund section; missing details still checks out; manual checkout audited; roles', async () => {
  // host receiving QR must not be accepted as the guest's refund QR
  const hostQr = up();
  await host('POST', '/api/host/properties/kajang2/receiving', { bank_name: 'DEMO', holder: 'DEMO', account: '000000', qr: hostQr });
  const s = await stay();
  const bad = await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: { kind: 'duitnow_qr', holder: 'Demo', qr: hostQr } });
  assert.equal(bad.status, 400); assert.match(bad.json.error, /OWN DuitNow/);
  // OTA booking, no deposit → refund null, checkout OK
  const o = await stay({ source: 'agoda' }, null);
  const r = await call('POST', `/api/g/${o.t}/checkout`, { checklist: ALL, exception_note: 'Mailbox jammed, left key with guard' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.refund, null); assert.equal(r.json.next_action, 'done');
  // manual checkout by host for a no-checkout guest
  const m = await stay();
  assert.equal((await host('POST', `/api/host/bookings/${m.id}/checkout`, {})).status, 400, 'reason needed');
  assert.equal((await host('POST', `/api/host/bookings/${m.id}/checkout`, { reason: 'Guest left without submitting; keys found in mailbox' })).status, 200);
  assert.ok(app.db.prepare("SELECT 1 FROM audit_log WHERE action='checkout.manual' AND entity_id=?").get(m.id));
  assert.equal((await call('GET', '/api/g/' + m.t)).json.refund.status, 'awaiting_inspection');
  // accountant cannot decide or confirm refunds
  const a = await fetch(base + '/api/host/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: CODE + '-acct' }) });
  const A = { cookie: a.headers.get('set-cookie').split(';')[0], 'x-csrf': (await a.json()).csrf };
  assert.equal((await call('POST', `/api/host/bookings/${m.id}/refund/decide`, { deductions: [] }, A)).status, 403);
  assert.equal((await call('GET', `/api/host/bookings/${m.id}/refund/reveal`, null, A)).status, 403);
  // PDF of a DS renders
  const ds = app.db.prepare("SELECT serial FROM documents WHERE doc_type='DS' LIMIT 1").get();
  const pdf = await host('GET', `/api/host/docs/${ds.serial}.pdf`);
  assert.equal(pdf.status, 200); assert.equal(pdf.buf.slice(0, 5).toString(), '%PDF-');
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'samples', 'sample-DS-staging.pdf'), pdf.buf);
  for (const t of ['RF', 'PV']) { const x = app.db.prepare('SELECT serial FROM documents WHERE doc_type=? LIMIT 1').get(t); fs.writeFileSync(path.join(__dirname, '..', 'docs', 'samples', `sample-${t}-staging.pdf`), (await host('GET', `/api/host/docs/${x.serial}.pdf`)).buf); }
});

test('RV01 rating after checkout: guest rates, low rating → Today card, host shows only consented reviews', async () => {
  const s = await stay();
  assert.equal((await call('POST', `/api/g/${s.t}/review`, { stars: 5 })).status, 400, 'only after checkout');
  let g = await call('GET', '/api/g/' + s.t);
  assert.equal(g.json.review.open, false);
  await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  g = await call('GET', '/api/g/' + s.t);
  assert.equal(g.json.review.open, true); assert.equal(g.json.review.mine, null);
  assert.equal((await call('POST', `/api/g/${s.t}/review`, { stars: 6 })).status, 400);
  g = await call('POST', `/api/g/${s.t}/review`, { stars: 2, tags: ['bathroom', 'wifi_fix', 'nonsense'], comment: 'Hot water not working', consent: false });
  assert.equal(g.status, 200, g.text);
  assert.deepEqual(g.json.review.mine.tags, ['bathroom', 'wifi_fix']);
  let today = (await host('GET', '/api/host/today')).json;
  const card = today.actions.find(a => a.kind === 'review' && a.booking.id === s.id);
  assert.ok(card && card.tier === 'host' && card.review.stars === 2);
  let L = (await host('GET', '/api/host/reviews')).json;
  const rv = L.reviews.find(r => r.booking.id === s.id);
  assert.match(rv.short_name, /^Demo R\.$/);
  assert.equal((await host('POST', '/api/host/reviews/' + rv.id, { show_on_site: true })).status, 400, 'no consent → never shown');
  // guest changes their mind: 5 stars with consent → card leaves Today once handled; host may show it
  g = await call('POST', `/api/g/${s.t}/review`, { stars: 5, tags: ['clean', 'comfy'], comment: 'Lovely stay', consent: true });
  assert.equal(g.json.review.mine.stars, 5);
  assert.equal((await host('POST', '/api/host/reviews/' + rv.id, { handled: true })).status, 200);
  today = (await host('GET', '/api/host/today')).json;
  assert.ok(!today.actions.some(a => a.kind === 'review' && a.booking.id === s.id));
  L = (await host('POST', '/api/host/reviews/' + rv.id, { show_on_site: true })).json;
  assert.equal(L.reviews.find(r => r.id === rv.id).show_on_site, true);
  assert.ok(L.summary.find(p => p.property_id === 'kajang2').count >= 1);
  g = await call('GET', '/api/g/' + s.t);
  assert.equal(g.json.review.open, false, 'shown on the site → guest can no longer change it');
  assert.equal((await call('POST', `/api/g/${s.t}/review`, { stars: 1 })).status, 409);
});
