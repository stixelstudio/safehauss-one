'use strict';
// Demo/staging seed ONLY. Synthetic guests (named "Demo …"), no real people, no real money.
// Host code: from HOST_CODE env, otherwise a random one is generated and printed ONCE here.
const crypto = require('crypto');
const { loadConfig, openDb } = require('../src/core');
const { ensureSetup } = require('../src/setup');
const auth = require('../src/auth');
const B = require('../src/bookings');

const cfg = loadConfig();
if (!cfg.staging) { console.error('Refusing to seed demo data when STAGING=0'); process.exit(1); }
const db = openDb(cfg.dbPath);
ensureSetup(db);

if (!db.prepare('SELECT 1 FROM host_users').get()) {
  const code = process.env.HOST_CODE || crypto.randomBytes(9).toString('base64url');
  auth.createHostUser(db, { name: 'Demo Host', role: 'admin', code });
  console.log('\nHost code (shown once, store it safely):', process.env.HOST_CODE ? '[from HOST_CODE]' : code, '\n');
}
const day = (n) => { const d = new Date(Date.now() + 8 * 3600e3 + n * 86400e3); return d.toISOString().slice(0, 10); };
const demo = [
  { unit_id: 'kj-entire', checkin_date: day(0), checkout_date: day(2), pax: 3, guest_name: 'Demo Aina', guest_phone: '0100000001', internal_value: '350', source: 'direct' },
  { unit_id: 'kk-room1', checkin_date: day(1), checkout_date: day(3), pax: 2, guest_name: 'Demo Hana', guest_phone: '0100000002', internal_value: '180', source: 'direct' },
  { unit_id: 'kk-room2', checkin_date: day(1), checkout_date: day(4), pax: 3, guest_name: 'Demo Alex', guest_phone: '+447700900003', internal_value: '420', source: 'airbnb', platform_ref: 'DEMO-HM1' },
  { unit_id: 'kk-entire', checkin_date: day(6), checkout_date: day(8), pax: 6, guest_name: 'Demo Farid', guest_phone: '0100000004', internal_value: '600', source: 'agoda', platform_ref: 'DEMO-AG1' },
  { unit_id: 'kj-entire', checkin_date: day(5), checkout_date: day(7), pax: 4, guest_name: 'Demo Mei', guest_phone: '0100000005', internal_value: '360', source: 'direct', extras: [{ description: 'Early check-in 1 PM', amount: '30' }] },
];
for (const f of demo) {
  try { const r = B.create(db, cfg, 'seed', f); console.log(r.ref.padEnd(10), f.unit_id.padEnd(10), f.checkin_date, '→', f.checkout_date, f.source.padEnd(7), r.share.link); }
  catch (e) { console.log('skip', f.guest_name, '-', e.message); }
}
// DEMO receiving details + made-up access codes (staging only; never real values).
const P = require('../src/payments');
const A = require('../src/access');
for (const pid of ['kajang2', 'suterabay']) P.setReceiving(db, cfg, 'seed', pid, { bank_name: 'DEMO BANK (staging)', holder: 'SAFEHAUSS DEMO ACCOUNT', account: '0000 0000 0000' });
A.setSecrets(db, cfg, 'seed', 'kajang2', [{ k: 'mailbox_id', value: 'DEMO-00' }, { k: 'mailbox_pin', value: '0000' }, { k: 'door_pin', value: '000000' }, { k: 'parking_bay', value: 'DEMO-5-00' }, { k: 'wifi_name', value: 'DEMO-WIFI' }, { k: 'wifi_password', value: 'demo-password' }]);
A.setSecrets(db, cfg, 'seed', 'suterabay', [{ k: 'mailbox_pin', unit_id: 'kk-room1', value: '1111' }, { k: 'mailbox_pin', unit_id: 'kk-room2', value: '2222' }]);
console.log('Demo bank details + demo access codes set (staging).');
