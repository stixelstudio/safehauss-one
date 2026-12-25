'use strict';
// P05 acceptance: finance F01–F07, documents D01/D02 (OS/HC/PC/PV/CN), roles.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { createApp } = require('../src/server');
const auth = require('../src/auth');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sh1f-'));
const CODE = 'fin-' + crypto.randomBytes(8).toString('hex');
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
  app = createApp({ APP_SECRET: 'k'.repeat(40), DB_PATH: path.join(tmp, 'f.db'), FILES_DIR: path.join(tmp, 'files'), PUBLIC_BASE_URL: 'http://localhost', STAGING: '1' });
  auth.createHostUser(app.db, { name: 'Finance Host', role: 'host', code: CODE });
  auth.createHostUser(app.db, { name: 'Books', role: 'accountant', code: CODE + '-acct' });
  app.db.prepare("UPDATE source_policies SET allow_offplatform=0 WHERE source IN ('agoda','airbnb')").run(); // these suites test the switch-OFF behaviour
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
const pdfOk = async (serial) => { const r = await host('GET', `/api/host/docs/${serial}.pdf`); assert.equal(r.status, 200, serial); assert.ok(r.text.startsWith('%PDF')); return r; };
const SAMPLES = path.join(__dirname, '..', 'docs', 'samples');

test('F01 Airbnb gross 350 − fee 15 = net 335 → one RV RM335, no double revenue, fee not a bank debit', async () => {
  const b = await ota('airbnb', 'HM-F01', -40);
  const before = (await host('GET', '/api/host/finance/summary?from=2000-01-01&to=2100-01-01')).json;
  assert.ok((await host('GET', '/api/host/finance/payouts')).json.not_in_payout.some(x => x.id === b.id), 'listed as awaiting payout');
  const p = await host('POST', '/api/host/finance/payouts', { platform: 'airbnb', payout_ref: 'G-F01', payout_date: myt(-38), lines: [{ booking_id: b.ref, gross: '350', fee: '15' }] });
  assert.equal(p.status, 200, p.text); assert.equal(p.json.expected_net_sen, 33500); assert.equal(p.json.status, 'expected');
  assert.equal((await host('POST', '/api/host/finance/payouts', { platform: 'airbnb', payout_ref: 'G-F01', lines: [{ gross: '1' }] })).status, 409, 'duplicate payout ref');
  const r = await host('POST', `/api/host/finance/payouts/${p.json.id}/receive`, { amount: '335', bank_ref: 'BANK-F01', received_date: myt(-36) }, { 'idempotency-key': 'idem-f01-x' });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.status, 'received'); assert.match(r.json.rv, /^SH-RV-/);
  const again = await host('POST', `/api/host/finance/payouts/${p.json.id}/receive`, { amount: '335', bank_ref: 'BANK-F01', received_date: myt(-36) }, { 'idempotency-key': 'idem-f01-x' });
  assert.equal(again.json.rv, r.json.rv, 'retry replays');
  const tx = app.db.prepare("SELECT * FROM transactions WHERE link_kind='ota_payout' AND link_id=?").all(p.json.id);
  assert.equal(tx.length, 1); assert.equal(tx[0].amount_sen, 33500); assert.equal(tx[0].direction, 'in');
  assert.equal(app.db.prepare("SELECT COUNT(*) n FROM transactions WHERE direction='out' AND category LIKE '%fee%'").get().n, 0, 'no fake fee cash out');
  const after = (await host('GET', '/api/host/finance/summary?from=2000-01-01&to=2100-01-01')).json;
  assert.equal(after.cash_in_sen - before.cash_in_sen, 33500); assert.equal(after.cash_out_sen, before.cash_out_sen);
  const rep = (await host('GET', `/api/host/finance/report?from=${myt(-60)}&to=${myt(-30)}`)).json;
  assert.equal(rep.revenue.accommodation_gross_sen, 35000, 'revenue once, at gross'); assert.equal(rep.revenue.platform_fees_sen, 1500, 'fee shown as cost');
  const doc = app.db.prepare('SELECT * FROM documents WHERE serial=?').get(r.json.rv);
  assert.equal(doc.audience, 'internal'); assert.equal(JSON.parse(doc.payload_json).total_sen, 33500);
  fs.writeFileSync(path.join(SAMPLES, 'sample-RV-payout-staging.pdf'), (await pdfOk(r.json.rv)).buf);
  const gl = app.db.prepare("SELECT COUNT(*) n FROM documents WHERE booking_id=? AND audience='guest'").get(b.id).n;
  assert.equal(gl, 0, 'no guest document carries the payout');
});

test('F02 aggregated payout, partial receipt, over/under difference → hold until explained, no fake match', async () => {
  const b1 = await ota('agoda', 'AG-F02a', -50), b2 = await ota('agoda', 'AG-F02b', -49);
  assert.equal((await host('POST', '/api/host/finance/payouts', { platform: 'airbnb', payout_ref: 'X', lines: [{ booking_id: b1.ref, gross: '100' }] })).status, 400, 'platform mismatch');
  const p = (await host('POST', '/api/host/finance/payouts', { platform: 'agoda', payout_ref: 'AGP-F02', lines: [{ booking_id: b1.ref, gross: '300', fee: '45' }, { booking_id: b2.ref, gross: '200', fee: '30' }] })).json;
  assert.equal(p.expected_net_sen, 42500);
  assert.equal((await host('POST', '/api/host/finance/payouts', { platform: 'agoda', payout_ref: 'AGP-dup', lines: [{ booking_id: b1.ref, gross: '300' }] })).status, 409, 'booking already in a payout');
  let r = await host('POST', `/api/host/finance/payouts/${p.id}/receive`, { amount: '255', bank_ref: 'BK-F02-1' });
  assert.equal(r.json.status, 'partial');
  const al = app.db.prepare("SELECT a.booking_id, a.amount_sen FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE t.link_id=? AND a.target='ota_receivable'").all(p.id);
  assert.deepEqual(al.map(x => ({ ...x })), [{ booking_id: b1.id, amount_sen: 25500 }], 'first line settled');
  assert.equal((await host('POST', `/api/host/finance/payouts/${p.id}/receive`, { amount: '160', bank_ref: 'BK-F02-1' })).status, 409, 'duplicate bank ref');
  r = await host('POST', `/api/host/finance/payouts/${p.id}/receive`, { amount: '160', bank_ref: 'BK-F02-2' });
  assert.equal(r.json.status, 'partial'); assert.equal(r.json.difference_sen, -1000);
  assert.equal((await host('GET', '/api/host/finance/summary')).json.ota_holds >= 1, true);
  assert.equal((await host('POST', `/api/host/finance/payouts/${p.id}/resolve`, {})).status, 400, 'reason required');
  r = await host('POST', `/api/host/finance/payouts/${p.id}/resolve`, { reason: 'Agoda statement: RM10 adjustment for late-checkout dispute' });
  assert.equal(r.json.status, 'reconciled'); assert.equal(r.json.expected_net_sen, 41500);
  const net = r.json.lines.reduce((s, l) => s + l.net_sen, 0); assert.equal(net, 41500, 'lines balance to bank');
  // Over-payment → unmatched hold
  const b3 = await ota('airbnb', 'HM-F02c', -48);
  const p3 = (await host('POST', '/api/host/finance/payouts', { platform: 'airbnb', payout_ref: 'G-F02c', lines: [{ booking_id: b3.ref, gross: '200', fee: '6' }] })).json;
  r = await host('POST', `/api/host/finance/payouts/${p3.id}/receive`, { amount: '200', bank_ref: 'BK-F02-3' });
  assert.equal(r.json.status, 'unmatched'); assert.ok(r.json.hold_reason);
});

test('F03 owner and host paid separately with their own formula → OS / HC + PC + PV each', async () => {
  const owner = (await host('POST', '/api/host/finance/payees', { kind: 'owner', name: 'Demo Owner Sdn', bank_name: 'CIMB', account: '8001234567' })).json.id;
  const hostp = (await host('POST', '/api/host/finance/payees', { kind: 'host', name: 'Demo Co-host', account: '7009876543' })).json.id;
  assert.ok(!JSON.stringify((await host('GET', '/api/host/finance/payees')).json).includes('8001234567'), 'account masked in lists');
  assert.equal((await host('POST', '/api/host/finance/agreements', { payee_id: hostp, property_id: 'kajang2', basis: 'owner_share', pct: 10, base: 'gross', effective_from: '2026-01-01' })).status, 400, 'basis must match payee type');
  const ao = (await host('POST', '/api/host/finance/agreements', { payee_id: owner, property_id: 'kajang2', basis: 'owner_share', pct: 60, base: 'net_of_platform_fees', effective_from: '2026-01-01', file: up() })).json.id;
  assert.equal((await host('POST', '/api/host/finance/agreements', { payee_id: owner, property_id: 'kajang2', basis: 'owner_fixed_monthly', amount: '1000', effective_from: '2026-06-01' })).status, 409, 'overlapping owner agreement');
  const ah = (await host('POST', '/api/host/finance/agreements', { payee_id: hostp, property_id: 'kajang2', basis: 'host_per_booking', amount: '20', effective_from: '2026-01-01' })).json.id;
  // Period that holds F01 (Airbnb, received) and F02 bookings (Agoda, reconciled) + one unpaid Airbnb not in payout
  const from = myt(-60), to = myt(-30);
  await ota('airbnb', 'HM-F03-unpaid', -45);
  const prev = (await host('POST', '/api/host/finance/settlements/preview', { agreement_id: ao, period_from: from, period_to: to })).json;
  assert.ok(prev.bookings.some(b => !b.eligible && /payout/.test(b.note)), 'unpaid OTA excluded with a reason');
  const gross = prev.totals.gross_sen, fees = prev.totals.platform_fees_sen;
  assert.equal(prev.amount_sen, Math.round((gross - fees) * 0.6));
  assert.ok(prev.notes.some(x => /deposits are excluded/i.test(x)));
  const so = (await host('POST', '/api/host/finance/settlements', { agreement_id: ao, period_from: from, period_to: to })).json;
  assert.equal(so.status, 'draft');
  assert.equal((await host('POST', '/api/host/finance/settlements', { agreement_id: ao, period_from: from, period_to: to })).status, 409, 'no double settlement');
  assert.equal((await host('POST', `/api/host/finance/settlements/${so.id}/pay`, { bank_ref: 'OWN-1' })).status, 409, 'approve before paying');
  await host('POST', `/api/host/finance/settlements/${so.id}/approve`, {});
  const po = await host('POST', `/api/host/finance/settlements/${so.id}/pay`, { bank_ref: 'OWN-1', paid_date: myt(-25) }, { 'idempotency-key': 'idem-f03o-x' });
  assert.equal(po.status, 200, po.text);
  const types = po.json.documents.map(d => d.doc_type).sort(); assert.deepEqual(types, ['OS', 'PC', 'PV']);
  const sh = (await host('POST', '/api/host/finance/settlements', { agreement_id: ah, period_from: from, period_to: to })).json;
  assert.equal(sh.amount_sen, 2000 * sh.calc.totals.eligible);
  await host('POST', `/api/host/finance/settlements/${sh.id}/approve`, {});
  const ph = await host('POST', `/api/host/finance/settlements/${sh.id}/pay`, { bank_ref: 'HOST-1', paid_date: myt(-25) });
  assert.deepEqual(ph.json.documents.map(d => d.doc_type).sort(), ['HC', 'PC', 'PV']);
  const outs = app.db.prepare("SELECT category, amount_sen, payee_id FROM transactions WHERE link_kind='settlement'").all();
  assert.equal(outs.length, 2, 'one bank transfer per payment event');
  assert.deepEqual(outs.map(o => o.category).sort(), ['host_commission', 'owner_payment']);
  const os_ = po.json.documents.find(d => d.doc_type === 'OS').serial, hc = ph.json.documents.find(d => d.doc_type === 'HC').serial;
  const osPdf = await pdfOk(os_); fs.writeFileSync(path.join(SAMPLES, 'sample-OS-staging.pdf'), osPdf.buf);
  fs.writeFileSync(path.join(SAMPLES, 'sample-HC-staging.pdf'), (await pdfOk(hc)).buf);
  fs.writeFileSync(path.join(SAMPLES, 'sample-PC-staging.pdf'), (await pdfOk(po.json.documents.find(d => d.doc_type === 'PC').serial)).buf);
  assert.ok(!osPdf.text.includes('8001234567'), 'no full account in payee document');
  // host allowance: what is left after platform fees, property costs and the owner's share → Host Allowance Slip
  const alw = (await host('POST', '/api/host/finance/payees', { kind: 'host', name: 'Demo Allowance Host', account: '7001112223' })).json.id;
  const ar = (await host('POST', '/api/host/finance/agreements', { payee_id: alw, property_id: 'kajang2', basis: 'host_residual', effective_from: '2026-01-01' }));
  assert.equal(ar.status, 200, ar.text);
  const pr = (await host('POST', '/api/host/finance/settlements/preview', { agreement_id: ar.json.id, period_from: from, period_to: to })).json;
  assert.equal(pr.amount_sen, Math.max(0, pr.totals.gross_sen - pr.totals.platform_fees_sen - pr.totals.operating_costs_sen - so.amount_sen), 'allowance = income − fees − costs − owner share');
  assert.ok(pr.slip.owner.some(o => o.amount_sen === so.amount_sen && /Demo Owner Sdn/.test(o.description)));
  const sa = (await host('POST', '/api/host/finance/settlements', { agreement_id: ar.json.id, period_from: from, period_to: to })).json;
  await host('POST', `/api/host/finance/settlements/${sa.id}/approve`, {});
  const pa = await host('POST', `/api/host/finance/settlements/${sa.id}/pay`, { bank_ref: 'ALW-1', paid_date: myt(-25) });
  assert.equal(pa.status, 200, pa.text);
  const slipDoc = pa.json.documents.find(d => d.doc_type === 'HC').serial;
  const slipP = JSON.parse(app.db.prepare('SELECT payload_json j FROM documents WHERE serial=?').get(slipDoc).j);
  assert.ok(slipP.slip.residual && slipP.slip.income.length && slipP.slip.deductions.some(d => /Owner share/.test(d.description)));
  assert.equal((await host('GET', '/api/host/finance/documents?q=' + slipDoc)).json.documents[0].title, 'Host Allowance Slip');
  fs.writeFileSync(path.join(SAMPLES, 'sample-HC-allowance-staging.pdf'), (await pdfOk(slipDoc)).buf);
  const rv = await host('GET', `/api/host/finance/payees/${owner}/reveal`);
  assert.equal(rv.json.account, '8001234567');
  assert.ok(app.db.prepare("SELECT 1 FROM audit_log WHERE action='payee.reveal'").get(), 'reveal audited');
});

test('F04 cleaner + linen + consumables + AC service → own category/property, real receipt, PV once paid', async () => {
  const items = [
    { category: 'housekeeping', description: 'Turnover clean', amount: '60', property_id: 'kajang2', payee_name: 'Demo Cleaner', payee_kind: 'cleaner' },
    { category: 'laundry', description: 'Bedsheets + towels', amount: '35', property_id: 'kajang2', payee_name: 'Demo Laundry', payee_kind: 'laundry' },
    { category: 'toiletries', description: 'Shampoo, soap, tissue', amount: '48.50', split: [{ property_id: 'kajang2', amount: '24.25' }, { property_id: 'suterabay', amount: '24.25' }] },
    { category: 'maintenance', description: 'Aircond servicing (2 units)', amount: '160', property_id: 'suterabay', payee_name: 'Demo Aircond', payee_kind: 'supplier' },
  ];
  assert.equal((await host('POST', '/api/host/finance/expenses', { ...items[2], split: [{ property_id: 'kajang2', amount: '20' }, { property_id: 'suterabay', amount: '20' }] })).status, 400, 'split must add up');
  const ids = [];
  for (const it of items) { const r = await host('POST', '/api/host/finance/expenses', { ...it, incurred_date: myt(-20) }); assert.equal(r.status, 200, r.text); assert.equal(r.json.status, 'payable'); assert.equal(r.json.pv, null); ids.push(r.json.id); }
  assert.equal((await host('POST', `/api/host/finance/expenses/${ids[0]}/pay`, { method: 'bank', bank_ref: 'EXP-1' })).status, 400, 'receipt required before paid');
  for (const [i, id_] of ids.entries()) {
    const r = await host('POST', `/api/host/finance/expenses/${id_}/pay`, { method: 'bank', bank_ref: 'EXP-' + i, paid_date: myt(-19), file: up() }, { 'idempotency-key': 'idem-f04-x' + i });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.status, 'paid'); assert.match(r.json.pv, /^SH-PV-/);
  }
  const again = await host('POST', `/api/host/finance/expenses/${ids[0]}/pay`, { method: 'bank', bank_ref: 'EXP-0', file: up() });
  assert.equal(again.json.pv, app.db.prepare("SELECT d.serial FROM expenses e JOIN documents d ON d.transaction_id=e.transaction_id AND d.doc_type='PV' WHERE e.id=?").get(ids[0]).serial, 'paying twice is a no-op');
  assert.equal(app.db.prepare("SELECT COUNT(*) n FROM transactions WHERE link_kind='expense'").get().n, 4);
  const kk = (await host('GET', '/api/host/finance/expenses?property=suterabay')).json.expenses.map(e => e.category).sort();
  assert.deepEqual(kk, ['maintenance', 'toiletries']);
  const rep = (await host('GET', `/api/host/finance/report?from=${myt(-21)}&to=${myt(-18)}&property=kajang2`)).json;
  assert.equal(rep.expenses.find(e => e.category === 'toiletries').amount_sen, 2425, 'split share only');
  const pv = app.db.prepare("SELECT d.serial FROM expenses e JOIN documents d ON d.transaction_id=e.transaction_id AND d.doc_type='PV' WHERE e.id=?").get(ids[2]).serial;
  fs.writeFileSync(path.join(SAMPLES, 'sample-PV-expense-staging.pdf'), (await pdfOk(pv)).buf);
  assert.equal((await host('POST', '/api/host/finance/expenses', { ...items[0], incurred_date: myt(-20), payee_id: app.db.prepare("SELECT id FROM payees WHERE name='Demo Cleaner'").get().id, payee_name: undefined })).status, 409, 'possible duplicate flagged');
});

test('F05 payable not yet paid has no PV; reimbursement; supplier refund in; void', async () => {
  const e = (await host('POST', '/api/host/finance/expenses', { category: 'transport', description: 'Runner petrol + toll (reimburse co-host)', amount: '22.40', property_id: 'kajang2', incurred_date: myt(-5), file: up() })).json;
  assert.equal(e.status, 'payable'); assert.equal(app.db.prepare("SELECT COUNT(*) n FROM documents WHERE transaction_id IS NULL AND doc_type='PV'").get().n, 0);
  const sum = (await host('GET', '/api/host/finance/summary')).json; assert.ok(sum.payables_count >= 1);
  const paid = await host('POST', `/api/host/finance/expenses/${e.id}/pay`, { method: 'cash', paid_date: myt(-4) });
  assert.equal(paid.status, 200, paid.text); assert.ok(paid.json.pv);
  const v = (await host('POST', '/api/host/finance/expenses', { category: 'other', description: 'Wrong entry', amount: '5', property_id: 'suterabay', incurred_date: myt(-5) })).json;
  assert.equal((await host('POST', `/api/host/finance/expenses/${v.id}/void`, {})).status, 400);
  assert.equal((await host('POST', `/api/host/finance/expenses/${v.id}/void`, { reason: 'typo' })).json.status, 'void');
  assert.equal((await host('POST', `/api/host/finance/expenses/${e.id}/void`, { reason: 'x' })).status, 409, 'paid cannot be voided');
  const sr = await host('POST', '/api/host/finance/receipts', { category: 'supplier_refund', description: 'Refund for faulty kettle', amount: '39', bank_ref: 'SUPREF-1', property_id: 'suterabay', from_name: 'Demo Store' });
  assert.equal(sr.status, 200, sr.text); assert.match(sr.json.rv, /^SH-RV-/);
});

test('D02 wrong payment reversed → opposite entry, docs voided, credit note, no duplicate ledger', async () => {
  n++;
  const bk = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(10), checkout_date: myt(12), pax: 2, guest_name: 'Demo D02', guest_phone: '0150000222', internal_value: '350', source: 'direct' });
  const t = tok(bk.json.share.link);
  await call('POST', `/api/g/${t}/arrival`, { transport: 'ehailing', eta: 'unsure', agree_rules: true });
  await call('POST', `/api/g/${t}/proofs`, { file: up(), amount: '450' });
  const pr = (await host('GET', '/api/host/proofs')).json.proofs.find(x => x.booking_id === bk.json.id);
  await host('POST', `/api/host/proofs/${pr.id}/approve`, { amount: '450', bank_ref: 'WRONG-1' });
  const txn = app.db.prepare("SELECT * FROM transactions WHERE booking_id=? AND direction='in'").get(bk.json.id);
  assert.equal((await host('POST', `/api/host/finance/transactions/${txn.id}/reverse`, {})).status, 400, 'reason required');
  assert.equal((await acct('POST', `/api/host/finance/transactions/${txn.id}/reverse`, { reason: 'x' })).status, 403, 'accountant cannot reverse');
  const r = await host('POST', `/api/host/finance/transactions/${txn.id}/reverse`, { reason: 'Bank shows the credit never arrived (wrong reference)' }, { 'idempotency-key': 'idem-d02-x' });
  assert.equal(r.status, 200, r.text); assert.ok(r.json.voided.length >= 2); assert.match(r.json.credit_note, /^SH-CN-/);
  assert.equal((await host('POST', `/api/host/finance/transactions/${txn.id}/reverse`, { reason: 'again' }, { 'idempotency-key': 'idem-d02-x' })).json.credit_note, r.json.credit_note, 'replay');
  assert.equal((await host('POST', `/api/host/finance/transactions/${txn.id}/reverse`, { reason: 'again' })).status, 409, 'once only');
  const m = (await host('GET', `/api/host/bookings/${bk.json.id}`)).json;
  assert.ok(JSON.stringify(m).includes('"due_sen":45000') || m.money.due_sen === 45000, 'balance due again');
  const g = (await call('GET', '/api/g/' + t)).json;
  const gd = JSON.stringify(g.documents || g.docs || []);
  assert.ok(gd.includes('SH-CN-'), 'guest receives the credit note');
  fs.writeFileSync(path.join(SAMPLES, 'sample-CN-staging.pdf'), (await pdfOk(r.json.credit_note)).buf);
  // re-approval with the corrected ref works (no duplicate-ref block from the reversed row)
  await call('POST', `/api/g/${t}/proofs`, { file: up(), amount: '450' });
  const pr2 = (await host('GET', '/api/host/proofs')).json.proofs.find(x => x.booking_id === bk.json.id);
  assert.equal((await host('POST', `/api/host/proofs/${pr2.id}/approve`, { amount: '450', bank_ref: 'WRONG-1' })).status, 200, 'same ref usable after reversal');
});

test('F07 period report reconciles: revenue/fees/deposits/cash/expenses, no double counting; CSV export; roles', async () => {
  const from = '2000-01-01', to = '2100-12-31';
  const rep = (await acct('GET', `/api/host/finance/report?from=${from}&to=${to}`)).json;
  const L = app.db.prepare('SELECT direction, amount_sen FROM transactions').all();
  const cin = L.filter(x => x.direction === 'in').reduce((s, x) => s + x.amount_sen, 0), cout = L.filter(x => x.direction === 'out').reduce((s, x) => s + x.amount_sen, 0);
  assert.equal(rep.cash.in_sen, cin); assert.equal(rep.cash.out_sen, cout); assert.equal(rep.cash.net_sen, cin - cout);
  assert.ok(rep.notes.some(x => /accountant/i.test(x)));
  assert.equal(rep.result_before_tax_sen, rep.revenue.accommodation_gross_sen - rep.revenue.platform_fees_sen + rep.revenue.payout_adjustments_sen + rep.revenue.deposit_retained_sen - rep.expenses_total_sen - rep.owner_sen - rep.host_commission_sen);
  const csv = await acct('GET', `/api/host/finance/report.csv?from=${from}&to=${to}`);
  assert.equal(csv.status, 200); assert.match(csv.buf.toString(), /Net cash movement/);
  assert.equal((await acct('POST', '/api/host/finance/expenses', { category: 'other', description: 'x', amount: '1', property_id: 'suterabay' })).status, 403, 'accountant read-only');
  assert.equal((await acct('GET', '/api/host/finance/payees/x/reveal')).status, 403, 'accountant cannot reveal bank');
  // reconciliation mark
  const ids = app.db.prepare('SELECT id FROM transactions LIMIT 3').all().map(x => x.id);
  assert.equal((await host('POST', '/api/host/finance/reconcile', { ids })).json.count, 3);
  const led = (await host('GET', '/api/host/finance/ledger')).json;
  assert.ok(led.rows.filter(r => r.reconciled_at).length >= 3);
  assert.ok(Array.isArray(led.duplicates));
});

test('DOCS host document register lists RV and PV with amount, party and filters; staff without finance access refused', async () => {
  const all = (await host('GET', '/api/host/finance/documents')).json.documents;
  assert.ok(all.some(x => x.doc_type === 'RV') && all.some(x => x.doc_type === 'PV'), 'RV and PV kept');
  for (const x of all) { assert.ok(x.serial && x.title && typeof x.amount_sen === 'number', JSON.stringify(x)); assert.ok(!('payload_json' in x)); }
  const rv = (await host('GET', '/api/host/finance/documents?group=rv')).json.documents;
  assert.ok(rv.length && rv.every(x => x.doc_type === 'RV'));
  const pv = (await host('GET', '/api/host/finance/documents?type=PV')).json.documents;
  assert.ok(pv.length && pv.every(x => x.doc_type === 'PV'));
  const one = (await host('GET', '/api/host/finance/documents?q=' + encodeURIComponent(pv[0].serial))).json.documents;
  assert.deepEqual(one.map(x => x.serial), [pv[0].serial]);
  assert.equal((await host('GET', '/api/host/finance/documents?month=1999-01')).json.documents.length, 0);
  assert.equal((await call('GET', '/api/host/finance/documents')).status, 401);
});


test('WALLET owner paid per night (less cleaning) builds up in a wallet; month-end transfer recorded in one step, no owner account needed', async () => {
  const ow = (await host('POST', '/api/host/finance/payees', { kind: 'owner', name: 'Demo KK Owner' })).json.id;
  assert.ok(ow, 'owner payee without a bank account');
  const ag = await host('POST', '/api/host/finance/agreements', { payee_id: ow, property_id: 'suterabay', basis: 'owner_per_night', amount: '120', cleaning: '20', deduct_cats: [], effective_from: myt(-200) });
  assert.equal(ag.status, 200, ag.text);
  // two finished stays at Sutera Bay: 2 nights + 1 night; one future stay that must not count yet
  const mk = async (ci, co, unit) => { n++; const r = await host('POST', '/api/host/bookings', { unit_id: unit, checkin_date: myt(ci), checkout_date: myt(co), pax: 2, guest_name: 'Demo W' + n, guest_phone: '01500000' + String(n).padStart(2, '0'), source: 'agoda', platform_amount: '300' }); assert.equal(r.status, 200, r.text); return r.json; };
  await mk(-150, -148, 'kk-room1'); await mk(-140, -139, 'kk-room2'); await mk(40, 41, 'kk-room1');
  let w = (await host('GET', '/api/host/finance/owner-wallets')).json.wallets.find(x => x.agreement_id === ag.json.id);
  assert.equal(w.owed_sen, (2 * 12000 - 2000) + (12000 - 2000), '3 nights × RM120 − RM20 cleaning × 2 stays');
  assert.equal(w.nights, 3); assert.equal(w.stays, 2);
  assert.equal((await host('POST', `/api/host/finance/owner-wallets/${ag.json.id}/transfer`, { paid_date: myt(0) })).status, 400, 'withdrawal needs the transfer slip');
  const tr = await host('POST', `/api/host/finance/owner-wallets/${ag.json.id}/transfer`, { paid_date: myt(0), proof: up() }, { 'idempotency-key': 'idem-wallet-1' });
  assert.equal(tr.status, 200, tr.text);
  assert.equal(tr.json.amount_sen, 32000); assert.equal(tr.json.status, 'paid');
  assert.deepEqual(tr.json.documents.map(x => x.doc_type).sort(), ['OS', 'PC', 'PV']);
  w = (await host('GET', '/api/host/finance/owner-wallets')).json.wallets.find(x => x.agreement_id === ag.json.id);
  assert.equal(w.owed_sen, 0, 'wallet empty after the transfer'); assert.equal(w.paid_total_sen, 32000); assert.equal(w.history.length, 1);
  assert.equal((await host('POST', `/api/host/finance/owner-wallets/${ag.json.id}/transfer`, { proof: up() })).status, 400, 'nothing left to settle');
  fs.writeFileSync(path.join(SAMPLES, 'sample-OS-per-night-staging.pdf'), (await pdfOk(tr.json.documents.find(x => x.doc_type === 'OS').serial)).buf);
});

test('WALLET-UNIT Sutera Bay owner rate per unit (Room 1 RM100, Room 2 RM200, Entire RM280) and host RM60 per checked-out stay', async () => {
  const ow = (await host('POST', '/api/host/finance/payees', { kind: 'owner', name: 'Demo KK Owner 2' })).json.id;
  const hp = (await host('POST', '/api/host/finance/payees', { kind: 'host', name: 'Demo KK Host' })).json.id;
  const from = myt(-120);
  const ag = await host('POST', '/api/host/finance/agreements', { payee_id: ow, property_id: 'suterabay', basis: 'owner_per_night', amount: '100', unit_rates: { 'kk-room1': '100', 'kk-room2': '200', 'kk-entire': '280' }, effective_from: from });
  assert.equal(ag.status, 200, ag.text);
  const ha = await host('POST', '/api/host/finance/agreements', { payee_id: hp, property_id: 'suterabay', basis: 'host_per_booking', amount: '60', effective_from: from });
  assert.equal(ha.status, 200, ha.text);
  const mk = async (ci, co, unit) => { n++; const r = await host('POST', '/api/host/bookings', { unit_id: unit, checkin_date: myt(ci), checkout_date: myt(co), pax: 2, guest_name: 'Demo U' + n, guest_phone: '01600000' + String(n).padStart(2, '0'), source: 'airbnb', platform_amount: '400' }); assert.equal(r.status, 200, r.text); };
  await mk(-100, -99, 'kk-room1'); await mk(-100, -98, 'kk-room2'); await mk(-90, -89, 'kk-entire');
  const pv = await host('POST', '/api/host/finance/settlements/preview', { agreement_id: ag.json.id, period_from: myt(-110), period_to: myt(-80) });
  assert.equal(pv.status, 200, pv.text); assert.equal(pv.json.amount_sen, 10000 + 2 * 20000 + 28000, 'per-unit nightly rates');
  const hv = await host('POST', '/api/host/finance/settlements/preview', { agreement_id: ha.json.id, period_from: myt(-110), period_to: myt(-80) });
  assert.equal(hv.status, 200, hv.text); assert.equal(hv.json.amount_sen, 3 * 6000, 'host RM60 × 3 stays, no platform payout needed');
});

test('BILLS monthly bills: seeded Kajang/Sutera Bay templates show as due; add once per month; varying bill asks for the amount', async () => {
  let b = (await host('GET', '/api/host/finance/recurring')).json.bills;
  const kj = b.find(x => x.id === 'rcc_kj_maint'), el = b.find(x => x.id === 'rcc_kk_elec');
  assert.equal(kj.amount_sen, 16500); assert.ok(kj.due.length >= 1); assert.equal(el.varies, true);
  const m = kj.due[0];
  const r = await host('POST', '/api/host/finance/recurring/rcc_kj_maint/post', { month: m });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.amount_sen, 16500); assert.equal(r.json.status, 'payable');
  assert.equal((await host('POST', '/api/host/finance/recurring/rcc_kj_maint/post', { month: m })).status, 409, 'once per month');
  assert.equal((await host('POST', '/api/host/finance/recurring/rcc_kk_elec/post', { month: m })).status, 400, 'electricity needs the amount');
  assert.equal((await host('POST', '/api/host/finance/recurring/rcc_kk_elec/post', { month: m, amount: '215.40' })).json.amount_sen, 21540);
  b = (await host('GET', '/api/host/finance/recurring')).json.bills;
  assert.ok(!b.find(x => x.id === 'rcc_kj_maint').due.includes(m));
  const add = await host('POST', '/api/host/finance/recurring', { property_id: 'kajang2', category: 'utilities', description: 'Kajang 2 internet', amount: '99' });
  assert.equal(add.status, 200, add.text);
});

test('WALLET-DEDUCT owner share less bills and upkeep (maintenance fee, electricity, aircond service); cleaning supplies not taken', async () => {
  const ow = (await host('POST', '/api/host/finance/payees', { kind: 'owner', name: 'Demo KJ Owner' })).json.id;
  const from = myt(-300), to = myt(-260);
  const ag = await host('POST', '/api/host/finance/agreements', { payee_id: ow, property_id: 'kajang2', basis: 'owner_per_night', amount: '120', cleaning: '20', effective_from: from });
  assert.equal(ag.status, 200, ag.text);
  n++; const b = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(-290), checkout_date: myt(-287), pax: 2, guest_name: 'Demo D' + n, guest_phone: '01700000' + String(n).padStart(2, '0'), source: 'airbnb', platform_amount: '600' });
  assert.equal(b.status, 200, b.text);
  const ex = async (category, amount, description) => { const r = await host('POST', '/api/host/finance/expenses', { property_id: 'kajang2', category, description, amount, incurred_date: myt(-280), confirm_duplicate: true }); assert.equal(r.status, 200, r.text); };
  await ex('building_fees', '165', 'Demo maintenance fee'); await ex('building_fees', '16', 'Demo Indah Water'); await ex('maintenance', '90', 'Demo aircond service');
  await ex('toiletries', '30', 'Demo toiletries (not owner cost)');
  const pv = await host('POST', '/api/host/finance/settlements/preview', { agreement_id: ag.json.id, period_from: from, period_to: to });
  assert.equal(pv.status, 200, pv.text);
  assert.equal(pv.json.amount_sen, 3 * 12000 - 2000 - (16500 + 1600 + 9000), '3 nights × 120 − 20 cleaning − bills & upkeep');
  assert.equal(pv.json.owner_deductions.length, 3);
  const st = await host('POST', '/api/host/finance/settlements', { agreement_id: ag.json.id, period_from: from, period_to: to });
  assert.equal(st.status, 200, st.text);
});

test('QUICK-SETUP owners + host with agreed terms in one tap; host pay = RM20/night + cleaning by unit + RM20 laundry only when washed; host wallet', async () => {
  const body = { kajang_owner: 'Demo Owner KJ', kk_owner: 'Demo Owner KK', host: 'Demo Host Q', from_kajang: myt(-400), from_kk: myt(-400) };
  const r = await host('POST', '/api/host/finance/quick-setup', body);
  assert.equal(r.status, 200, r.text); assert.equal(r.json.created.length, 4);
  assert.equal((await host('POST', '/api/host/finance/quick-setup', body)).json.created.length, 0, 'nothing created twice');
  const ags = (await host('GET', '/api/host/finance/payees')).json.agreements;
  const hk = ags.find(a => a.payee === 'Demo Host Q' && a.property_id === 'suterabay');
  assert.equal(hk.basis, 'host_components'); assert.equal(hk.params.cleaning['kk-room2'], 3000);
  // two KK stays: Room 2 for 2 nights (laundry washed), Entire Home 1 night (no laundry)
  const mk = async (ci, co, unit) => { n++; const b = await host('POST', '/api/host/bookings', { unit_id: unit, checkin_date: myt(ci), checkout_date: myt(co), pax: 2, guest_name: 'Demo Q' + n, guest_phone: '01800000' + String(n).padStart(2, '0'), source: 'agoda', platform_amount: '500' }); assert.equal(b.status, 200, b.text); return b.json.id; };
  const b1 = await mk(-380, -378, 'kk-room2'); await mk(-370, -369, 'kk-entire');
  const t = app.db.prepare("SELECT id FROM housekeeping_tasks WHERE booking_id=? AND kind='laundry'").get(b1);
  if (t) app.db.prepare("UPDATE housekeeping_tasks SET status='completed' WHERE id=?").run(t.id);
  else app.db.prepare("INSERT INTO housekeeping_tasks (id, booking_id, property_id, unit_id, kind, status, created_at) VALUES ('hk_q1', ?, 'suterabay', 'kk-room2', 'laundry', 'completed', datetime('now'))").run(b1);
  const pv = await host('POST', '/api/host/finance/settlements/preview', { agreement_id: hk.id, period_from: myt(-390), period_to: myt(-360) });
  assert.equal(pv.status, 200, pv.text);
  assert.equal(pv.json.amount_sen, (3 * 2000) + (3000 + 5000) + 2000, 'commission 3 nights + cleaning R2 & Entire + one laundry');
  const ko = ags.find(a => a.payee === 'Demo Owner KK');
  const ov = await host('POST', '/api/host/finance/settlements/preview', { agreement_id: ko.id, period_from: myt(-390), period_to: myt(-360) });
  assert.equal(ov.json.amount_sen, 2 * 20000 + 28000, 'owner Room 2 × 2 nights + Entire × 1');
  const w = (await host('GET', '/api/host/finance/owner-wallets')).json.wallets;
  assert.ok(w.some(x => x.kind === 'host' && x.payee === 'Demo Host Q'), 'host has a wallet too');
});

test('WALLET-ANYTIME withdraw whenever needed; a bill added after a withdrawal (dated inside the paid period) is taken at the next one, never twice', async () => {
  const ow = (await host('POST', '/api/host/finance/payees', { kind: 'owner', name: 'Demo Owner AT' })).json.id;
  const ag = await host('POST', '/api/host/finance/agreements', { payee_id: ow, property_id: 'kajang2', basis: 'owner_per_night', amount: '100', effective_from: myt(-600) });
  assert.equal(ag.status, 200, ag.text);
  const st = async (ci, co) => { n++; const b = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: myt(ci), checkout_date: myt(co), pax: 2, guest_name: 'Demo AT' + n, guest_phone: '01900000' + String(n).padStart(2, '0'), source: 'airbnb', platform_amount: '400' }); assert.equal(b.status, 200, b.text); };
  const ex = async (amount, date) => { const r = await host('POST', '/api/host/finance/expenses', { property_id: 'kajang2', category: 'maintenance', description: 'Demo aircond ' + amount, amount, incurred_date: myt(date), confirm_duplicate: true }); assert.equal(r.status, 200, r.text); };
  const pv = (to) => host('POST', '/api/host/finance/settlements/preview', { agreement_id: ag.json.id, period_from: myt(-600), period_to: myt(to) });
  await st(-590, -588); await ex('50', -589);
  const first = await pv(-585);
  assert.equal(first.json.amount_sen, 2 * 10000 - 5000);
  const s1 = await host('POST', '/api/host/finance/settlements', { agreement_id: ag.json.id, period_from: myt(-600), period_to: myt(-585) });
  assert.equal(s1.status, 200, s1.text);
  await ex('30', -587); // bill keyed in late, dated inside the first period
  await st(-580, -579);
  const second = await host('POST', '/api/host/finance/settlements/preview', { agreement_id: ag.json.id, period_from: myt(-584), period_to: myt(-575) });
  assert.equal(second.json.amount_sen, 10000 - 3000, 'late bill taken now; the first bill not again');
});
