'use strict';
// P06 acceptance: stock + shopping (F06), maintenance + unit block, turnover cost, ops reports, filing adapter, Finance OS export.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { createApp } = require('../src/server');
const auth = require('../src/auth');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sh1o-'));
const CODE = 'ops-' + crypto.randomBytes(8).toString('hex');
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
  app = createApp({ APP_SECRET: 'k'.repeat(40), DB_PATH: path.join(tmp, 'o.db'), FILES_DIR: path.join(tmp, 'files'), PUBLIC_BASE_URL: 'http://localhost', STAGING: '1', FILING_DIR: path.join(tmp, 'filing') });
  auth.createHostUser(app.db, { name: 'Finance Host', role: 'host', code: CODE });
  auth.createHostUser(app.db, { name: 'Books', role: 'accountant', code: CODE + '-acct' });
  await new Promise(r => app.server.listen(0, r));
  base = 'http://127.0.0.1:' + app.server.address().port;
  const login = async (code) => { const r = await fetch(base + '/api/host/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) }); return { cookie: r.headers.get('set-cookie').split(';')[0], csrf: (await r.json()).csrf }; };
  H = await login(CODE); ACC = await login(CODE + '-acct');
});
after(() => { const ic = require("../src/integrity").check(app.db); app.server.close(); fs.rmSync(tmp, { recursive: true, force: true }); assert.deepEqual(ic.errors, [], "books integrity after suite"); });
let ACC;
const acct = (m, u, b) => call(m, u, b, { cookie: ACC.cookie, 'x-csrf': ACC.csrf });
const ota = async (platform, ref, inDays) => {
  n++;
  const r = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(inDays - 1), checkout_date: myt(inDays), pax: 2, guest_name: 'Demo O' + n, guest_phone: '01400000' + String(n).padStart(2, '0'), internal_value: '350', source: platform, platform_ref: ref });
  assert.equal(r.status, 200, r.text); return r.json;
};

// A direct paid stay that has checked out (deposit RM100), with housekeeping link.
async function turnover(n0) {
  const s = await stay();
  const r = await call('POST', `/api/g/${s.t}/checkout`, { checklist: ALL, key_photo: up(), refund: BANK });
  assert.equal(r.status, 200, r.text);
  return s;
}

test('F06 stock: suggested list, housekeeping marks Low/Empty (own property only) → shopping list → purchase with receipt restocks + expense', async () => {
  const a = await host('POST', '/api/host/ops/stock', { suggested: true, property_id: 'kajang2' });
  assert.equal(a.status, 200, a.text); assert.ok(a.json.added >= 10);
  assert.equal((await host('POST', '/api/host/ops/stock', { suggested: true, property_id: 'kajang2' })).json.added, 0, 'no duplicates');
  await host('POST', '/api/host/ops/stock', { property_id: 'suterabay', name: 'KK hand soap', category: 'toiletries' });
  const s = await turnover();
  const v = (await hk(s.id, '')).json;
  assert.ok(v.stock.length >= 10 && v.stock.every(x => !('property_id' in x) || x.property_id === 'kajang2'));
  assert.ok(!JSON.stringify(v).includes('KK hand soap'), 'other property stock not shown');
  const tp = v.stock.find(x => x.name === 'Toilet paper'), soap = v.stock.find(x => x.name === 'Dishwashing liquid');
  const kk = (await host('GET', '/api/host/ops?property=suterabay')).json.stock[0];
  assert.equal((await hk(s.id, '/stock', { levels: { [kk.id]: 'empty' } })).status, 400, 'housekeeping cannot touch another property');
  assert.equal((await hk(s.id, '/stock', { levels: { [tp.id]: 'bogus' } })).status, 400);
  const r = await hk(s.id, '/stock', { levels: { [tp.id]: 'empty', [soap.id]: 'low' } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.tasks.stock.status, 'completed');
  assert.ok(!/RM\d|Demo R|1122/.test(r.text), 'no money/guest data on task link');
  const shop = (await host('GET', '/api/host/ops?property=kajang2')).json.shopping;
  assert.deepEqual(shop.map(x => x.name).sort(), ['Dishwashing liquid', 'Toilet paper']);
  assert.equal((await host('POST', '/api/host/ops/stock/purchase', { item_ids: shop.map(x => x.id), amount: '28.90' })).status, 400, 'receipt required');
  assert.equal((await acct('POST', '/api/host/ops/stock/purchase', { item_ids: shop.map(x => x.id), amount: '28.90', file: up() })).status, 403, 'accountant cannot buy');
  const p = await host('POST', '/api/host/ops/stock/purchase', { item_ids: shop.map(x => x.id), amount: '28.90', shop: 'Demo Mart', file: up(), paid: true, method: 'card', bank_ref: 'CARD-STK-1' }, { 'idempotency-key': 'idem-stock-purchase-1' });
  assert.equal(p.status, 200, p.text); assert.equal(p.json.restocked, 2); assert.equal(p.json.expense.status, 'paid'); assert.match(p.json.expense.pv, /^SH-PV-/);
  assert.equal(p.json.expense.category, 'other', 'mixed categories → other (host may set category)');
  assert.equal((await host('GET', '/api/host/ops?property=kajang2')).json.shopping.length, 0, 'restocked');
  const again = await host('POST', '/api/host/ops/stock/purchase', { item_ids: shop.map(x => x.id), amount: '28.90', file: up(), paid: true, method: 'card', bank_ref: 'CARD-STK-1' }, { 'idempotency-key': 'idem-stock-purchase-1' });
  assert.equal(again.json.expense.id, p.json.expense.id, 'retry does not buy twice');
  assert.equal(app.db.prepare("SELECT COUNT(*) n FROM expenses WHERE source='stock'").get().n, 1);
});

test('Turnover rates: cleaning/laundry done → ONE payable cost per turnover (no PV), never charged to guest', async () => {
  const cl = (await host('POST', '/api/host/finance/payees', { kind: 'cleaner', name: 'Demo Cleaner Co' })).json.id;
  assert.equal((await host('POST', '/api/host/ops/rates', { property_id: 'kajang2', kind: 'cleaning', amount: '60', payee_id: cl })).status, 200);
  await host('POST', '/api/host/ops/rates', { property_id: 'kajang2', kind: 'laundry', amount: '35' });
  assert.equal((await acct('POST', '/api/host/ops/rates', { property_id: 'kajang2', kind: 'laundry', amount: '1' })).status, 403);
  const s = await turnover();
  await hk(s.id, '/task/cleaning', { status: 'completed' });
  await hk(s.id, '/task/cleaning', { status: 'completed' });
  await hk(s.id, '/task/laundry', { status: 'completed' });
  const ex = app.db.prepare('SELECT category, amount_sen, status, payee_id FROM expenses WHERE booking_id=? ORDER BY category').all(s.id).map(x => ({ ...x }));
  assert.deepEqual(ex, [{ category: 'housekeeping', amount_sen: 6000, status: 'payable', payee_id: cl }, { category: 'laundry', amount_sen: 3500, status: 'payable', payee_id: null }]);
  assert.equal(app.db.prepare("SELECT COUNT(*) n FROM documents d JOIN expenses e ON e.transaction_id=d.transaction_id WHERE e.booking_id=?").get(s.id).n, 0, 'no PV until paid');
  const g = (await call('GET', '/api/g/' + s.t)).json;
  assert.ok(!JSON.stringify(g).includes('60.00') && !JSON.stringify(g.refund || {}).includes('housekeeping'), 'guest refund untouched');
  const rep = (await host('GET', `/api/host/ops/report?from=${myt(-60)}&to=${myt(5)}&property=kajang2`)).json;
  const row = rep.turnovers.find(x => x.ref === app.db.prepare('SELECT ref FROM bookings WHERE id=?').get(s.id).ref);
  assert.equal(row.cleaning_sen + row.laundry_sen, 9500); assert.equal(row.unpaid_sen, 9500);
});

test('Laundry left for the next batch: task done (unit can be ready), no laundry bill, cleaning bill still recorded', async () => {
  const s = await turnover();
  assert.equal((await hk(s.id, '/task/cleaning', { status: 'completed', deferred: true })).status, 400, 'only laundry can be deferred');
  await hk(s.id, '/task/cleaning', { status: 'completed' });
  const r = await hk(s.id, '/task/laundry', { status: 'completed', deferred: true });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.tasks.laundry.status, 'completed'); assert.equal(r.json.tasks.laundry.result, 'deferred');
  const cats = app.db.prepare("SELECT category FROM expenses WHERE booking_id=? AND status<>'void'").all(s.id).map(x => x.category);
  assert.ok(cats.includes('housekeeping') && !cats.includes('laundry'), 'no laundry bill for a deferred wash: ' + cats);
  assert.ok(app.db.prepare("SELECT 1 FROM audit_log WHERE action='hk.laundry.deferred' AND entity_id=?").get(s.id), 'audited');
});

test('Maintenance: suggested schedule, done with invoice → bill + next due; unsafe → unit blocked (shared rooms) → release', async () => {
  const s0 = await host('POST', '/api/host/ops/maintenance', { suggested: true, property_id: 'suterabay' });
  assert.equal(s0.status, 200, s0.text); assert.equal(s0.json.added, 6);
  assert.ok(s0.json.items.every(x => /Suggested/.test(x.note)));
  const ac = s0.json.items.find(x => /Aircond/.test(x.title));
  assert.equal((await host('POST', `/api/host/ops/maintenance/${ac.id}/done`, { done_date: myt(-1), amount: '160' })).status, 400, 'invoice needed for a cost');
  const d1 = await host('POST', `/api/host/ops/maintenance/${ac.id}/done`, { done_date: myt(-1), amount: '160', vendor: 'Demo Aircond', file: up() }, { 'idempotency-key': 'idem-maint-done-1' });
  assert.equal(d1.status, 200, d1.text); assert.equal(d1.json.item.next_due, myt(119)); assert.equal(d1.json.expense.status, 'payable'); assert.equal(d1.json.expense.category, 'maintenance');
  const past = (await host('POST', '/api/host/ops/maintenance', { property_id: 'suterabay', title: 'Water heater check', next_due: myt(-3) })).json;
  assert.equal(past.state, 'overdue');
  assert.ok((await host('GET', '/api/host/today')).json.ops.maintenance_overdue >= 1, 'Today shows overdue');
  // KK Room 1 unsafe → blocks Room 1 and the Entire home
  const leak = (await host('POST', '/api/host/ops/maintenance', { property_id: 'suterabay', unit_id: 'kk-room1', title: 'Bathroom leak repair' })).json;
  const b = await host('POST', `/api/host/ops/maintenance/${leak.id}/block`, { from_date: myt(40), to_date: myt(42), reason: 'water leak' });
  assert.equal(b.status, 200, b.text); assert.ok(b.json.block);
  const tryEntire = await host('POST', '/api/host/bookings', { unit_id: 'kk-entire', checkin_date: myt(40), checkout_date: myt(41), pax: 2, guest_name: 'Demo Blocked', guest_phone: '0170000999', internal_value: '200', source: 'direct' });
  assert.equal(tryEntire.status, 409, 'entire home blocked by room repair');
  assert.equal((await host('POST', `/api/host/ops/maintenance/${leak.id}/block`, {})).status, 409, 'already blocked');
  // block refused when a guest is booked
  const bk = await host('POST', '/api/host/bookings', { unit_id: 'kk-room2', checkin_date: myt(50), checkout_date: myt(51), pax: 1, guest_name: 'Demo KK', guest_phone: '0170000888', internal_value: '120', source: 'direct' });
  assert.equal(bk.status, 200, bk.text);
  const other = (await host('POST', '/api/host/ops/maintenance', { property_id: 'suterabay', unit_id: 'kk-room2', title: 'Lock replacement' })).json;
  assert.equal((await host('POST', `/api/host/ops/maintenance/${other.id}/block`, { from_date: myt(50), to_date: myt(51) })).status, 409, 'never moves a booked guest');
  const rel = await host('POST', `/api/host/ops/maintenance/${leak.id}/release`, {});
  assert.equal(rel.json.block, null);
  assert.equal((await host('POST', '/api/host/bookings', { unit_id: 'kk-entire', checkin_date: myt(40), checkout_date: myt(41), pax: 2, guest_name: 'Demo After', guest_phone: '0170000777', internal_value: '200', source: 'direct' })).status, 200, 'bookable after release');
});

test('Ops report: occupancy (shared resources), deposit ageing, CSV export audited; accountant read-only', async () => {
  const from = myt(-60), to = myt(60);
  const r = await acct('GET', `/api/host/ops/report?from=${from}&to=${to}`);
  assert.equal(r.status, 200, r.text);
  const kj = r.json.occupancy.find(u => u.unit_id === 'kj-entire');
  assert.ok(kj.nights_booked > 0 && kj.occupancy_pct > 0 && kj.occupancy_pct <= 100);
  const r2 = r.json.occupancy.find(u => u.unit_id === 'kk-room2');
  assert.ok(r2.nights_booked >= 2, 'room 2 counts its own booking + the KK Entire booking (shared resource)');
  assert.ok(r.json.deposits_held.every(x => x.held_sen > 0 && x.bucket));
  for (const sec of ['occupancy', 'turnovers', 'deposits', 'stock', 'maintenance']) {
    const c = await acct('GET', `/api/host/ops/report/${sec}.csv?from=${from}&to=${to}`);
    assert.equal(c.status, 200, sec); assert.ok(c.buf.toString().split('\n').length >= 2);
  }
  assert.ok(app.db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='report.export'").get().n >= 5);
  assert.equal((await acct('POST', '/api/host/ops/maintenance', { property_id: 'kajang2', title: 'x x x' })).status, 403);
  assert.equal((await host('GET', `/api/host/ops/report?from=${to}&to=${from}`)).status, 400, 'bad period');
});

test('Filing adapter (staging folder): folder plan + safe file names, checksums, idempotent; honest about not being Drive', async () => {
  const st0 = (await host('GET', '/api/host/ops/filing')).json;
  assert.equal(st0.live_drive, false); assert.ok(st0.pending > 0);
  const r = await host('POST', '/api/host/ops/filing/run', {});
  assert.equal(r.status, 200, r.text); assert.match(r.json.note, /NOT Google Drive/);
  assert.equal(r.json.filed.length, st0.pending);
  for (const f of r.json.filed) {
    assert.match(f.path, /^03 Finance Documents\/\d{4}\/(Invoices & Receipts|RV|PV|Refunds & Settlements)\/\d{8}_SH-[A-Z]{2,3}-\d{4}-\d{4}_(Kajang2|SuteraBayKK|Shared)_[A-Za-z]+_RM\d+\.\d{2}(_VOID)?\.pdf$/, f.path);
    assert.ok(!/_RM0\.00/.test(f.path), 'real amount in name: ' + f.path);
    assert.ok(!/Demo|1122|9012|\+60|01\d{7}/.test(f.path), 'no guest name / account / phone in file name');
    const abs = path.join(tmp, 'filing', f.path);
    const buf = fs.readFileSync(abs); assert.ok(buf.subarray(0, 4).toString() === '%PDF');
    const row = app.db.prepare('SELECT sha256 FROM filing_log WHERE path=?').get(f.path);
    assert.equal(row.sha256, crypto.createHash('sha256').update(buf).digest('hex'));
    assert.equal(fs.statSync(abs).mode & 0o077, 0, 'private file mode');
  }
  assert.equal((await host('POST', '/api/host/ops/filing/run', {})).json.filed.length, 0, 'second run files nothing new');
  assert.ok(r.json.filed.some(f => /\/RV\/.*_ReceiptVoucher_RM450\.00\.pdf$/.test(f.path)), 'guest payment RV filed under RV');
});

test('Finance OS export: every journal balances, unique keys, proposed mapping + UNCONFIRMED entity; deposits are liabilities; CSV', async () => {
  // OTA payout so platform revenue/fee journals exist
  app.db.prepare("UPDATE source_policies SET allow_offplatform=0 WHERE source='airbnb'").run();
  const ob = (await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(-80), checkout_date: myt(-79), pax: 2, guest_name: 'Demo OTA', guest_phone: '0190000111', internal_value: '350', source: 'airbnb', platform_ref: 'HM-OPS1' })).json;
  const po = (await host('POST', '/api/host/finance/payouts', { platform: 'airbnb', payout_ref: 'G-OPS1', lines: [{ booking_id: ob.ref, gross: '350', fee: '15' }] })).json;
  await host('POST', `/api/host/finance/payouts/${po.id}/receive`, { amount: '335', bank_ref: 'BK-OPS1', received_date: myt(-1) });
  const x = (await acct('GET', `/api/host/ops/finance-os.json?from=${myt(-100)}&to=${myt(5)}`)).json;
  assert.equal(x.validation.ok, true, JSON.stringify(x.validation.problems));
  assert.equal(x.legal_entity, 'UNCONFIRMED'); assert.match(x.status, /accountant/);
  assert.ok(x.journals.every(j => j.balanced));
  const ota = x.journals.find(j => j.journal_key.startsWith('OTA:') && j.booking_ref === ob.ref);
  assert.deepEqual(ota.lines.map(l => [l.account.slice(0, 4), l.debit_sen, l.credit_sen]), [['1100', 33500, 0], ['5000', 1500, 0], ['4000', 0, 35000]]);
  const bankIn = x.journals.find(j => j.bank_ref === 'BK-OPS1');
  assert.deepEqual(bankIn.lines.map(l => [l.account.slice(0, 4), l.debit_sen, l.credit_sen]), [['1000', 33500, 0], ['1100', 0, 33500]], 'payout settles receivable, no second revenue');
  const guestPay = x.journals.find(j => j.lines.some(l => l.account.startsWith('2100') && l.credit_sen === 10000));
  assert.ok(guestPay, 'deposit received → liability, not income');
  const c = await acct('GET', `/api/host/ops/finance-os.csv?from=${myt(-100)}&to=${myt(5)}`);
  assert.equal(c.status, 200); assert.match(c.buf.toString(), /"journal_key","date","financial_period","legal_entity"/);
  const parse = (line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]);
  const rows = c.buf.toString().replace(/^\ufeff/, '').trim().split('\r\n').slice(1).map(parse);
  const dr = rows.reduce((s, r) => s + Number(r[7]), 0), cr = rows.reduce((s, r) => s + Number(r[8]), 0);
  assert.ok(rows.length > 5 && !Number.isNaN(dr));
  assert.equal(Math.round(dr * 100), Math.round(cr * 100), 'CSV debits = credits');
});

test('PAST-STAYS: import past order without phone, list what is missing, add cleaning/laundry/other + value, phone stays optional', async () => {
  const d = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
  const csv = ['unit,checkin_date,checkout_date,guest_name,guest_phone,pax,source,booking_value_rm,platform_ref,remarks',
    `kk-room1,${d(-700)},${d(-698)},Demo Nophone Past,,2,airbnb,0,HMDEMO0001,old stay`,
    `kk-room2,${d(-690)},${d(-689)},Demo Future Nophone,,2,airbnb,100,HMDEMO0002,`,
    `kk-room2,${d(40)},${d(41)},Demo Upcoming Nophone,,2,direct,100,,`].join('\n');
  const r = await host('POST', '/api/host/bookings/import', { csv });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.ok, 2, JSON.stringify(r.json.results));
  assert.match(r.json.results[2].error, /WhatsApp/, 'an upcoming stay still needs a number');
  const b = app.db.prepare("SELECT b.*, g.phone_e164 phone FROM bookings b JOIN guests g ON g.id=b.guest_id WHERE b.platform_ref='HMDEMO0001'").get();
  assert.equal(b.phone, '');
  assert.deepEqual([b.inspection_status, b.cleaning_status, b.financial_close, b.access_status], ['reviewed', 'completed', 'closed', 'expired'], 'a past order is history');
  const td = await host('GET', '/api/host/today'); assert.equal(td.status, 200); assert.ok(!JSON.stringify(td.json).includes(b.ref), 'not on the Today list');
  let L = (await host('GET', '/api/host/past-stays?missing=1')).json;
  let s = L.stays.find(x => x.id === b.id);
  assert.deepEqual(s.missing, ['cleaning', 'laundry', 'value']); assert.ok(L.missing.phone >= 1);
  assert.ok(L.categories.toiletries && !L.categories.housekeeping);
  const v = await host('GET', '/api/host/bookings/' + b.id); assert.equal(v.status, 200); assert.equal(v.json.guest.phone, '');
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/stay-cost`, { kind: 'cleaning', amount: '55' })).status, 200);
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/stay-cost`, { kind: 'laundry', amount: '18.50' })).status, 200);
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/stay-cost`, { kind: 'other', amount: '9', category: 'toiletries', description: 'Toilet paper' })).status, 200);
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/stay-cost`, { kind: 'bogus', amount: '9' })).status, 400);
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/stay-value`, { value: '240' })).status, 200);
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/stay-value`, { value: '300' })).status, 409, 'only fills a zero value');
  const ex = app.db.prepare("SELECT category, source, amount_sen, incurred_date, status FROM expenses WHERE booking_id=? ORDER BY created_at").all(b.id);
  assert.deepEqual(ex.map(e => [e.category, e.source, e.amount_sen]), [['housekeeping', 'turnover_cleaning', 5500], ['laundry', 'turnover_laundry', 1850], ['toiletries', 'stay_other', 900]]);
  assert.ok(ex.every(e => e.incurred_date === b.checkout_date && e.status === 'payable'));
  L = (await host('GET', '/api/host/past-stays')).json; s = L.stays.find(x => x.id === b.id);
  assert.deepEqual(s.missing, []); assert.equal(s.value_sen, 24000); assert.equal(s.other_sen, 900);
  assert.ok(!(await host('GET', '/api/host/past-stays?missing=1')).json.stays.some(x => x.id === b.id), 'complete (number optional) drops out of the missing list');
  // Editing the guest keeps a blank number blank; a booking that has a number cannot lose it.
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/guest`, { guest_name: 'Demo Nophone Past', guest_phone: '' })).status, 200);
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/guest`, { guest_name: 'Demo Nophone Past', guest_phone: '0100000098' })).status, 200);
  assert.equal((await host('POST', `/api/host/bookings/${b.id}/guest`, { guest_name: 'Demo Nophone Past', guest_phone: '' })).status, 400);
  assert.equal((await host('GET', '/api/host/past-stays?month=bad')).status, 400);
});
