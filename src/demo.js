'use strict';
// Demo/staging seed ONLY. Synthetic guests (named "Demo …"), no real people, no real money,
// made-up bank details and access codes. Shared by scripts/seed-demo.js (Node) and the Apps Script setup.
const B = require('./bookings');
const P = require('./payments');
const A = require('./access');

function seedDemo(db, cfg, log = () => {}) {
  if (!cfg.staging) throw new Error('Refusing to seed demo data when STAGING=0');
  const day = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
  const demo = [
    { unit_id: 'kj-entire', checkin_date: day(0), checkout_date: day(2), pax: 3, guest_name: 'Demo Aina', guest_phone: '0100000001', internal_value: '350', source: 'direct' },
    { unit_id: 'kk-room1', checkin_date: day(1), checkout_date: day(3), pax: 2, guest_name: 'Demo Hana', guest_phone: '0100000002', internal_value: '180', source: 'direct' },
    { unit_id: 'kk-room2', checkin_date: day(1), checkout_date: day(4), pax: 3, guest_name: 'Demo Alex', guest_phone: '+447700900003', internal_value: '420', source: 'airbnb', platform_ref: 'DEMO-HM1' },
    { unit_id: 'kk-entire', checkin_date: day(6), checkout_date: day(8), pax: 6, guest_name: 'Demo Farid', guest_phone: '0100000004', internal_value: '600', source: 'agoda', platform_ref: 'DEMO-AG1' },
    { unit_id: 'kj-entire', checkin_date: day(5), checkout_date: day(7), pax: 4, guest_name: 'Demo Mei', guest_phone: '0100000005', internal_value: '360', source: 'direct', extras: [{ description: 'Early check-in 1 PM', amount: '30' }] },
  ];
  const made = [];
  for (const f of demo) {
    try { const r = B.create(db, cfg, 'seed', f); made.push(r); log(r.ref.padEnd(10) + ' ' + f.unit_id.padEnd(10) + ' ' + f.checkin_date + ' → ' + f.checkout_date + ' ' + f.source.padEnd(7) + ' ' + r.share.link); }
    catch (e) { log('skip ' + f.guest_name + ' - ' + e.message); }
  }
  for (const pid of ['kajang2', 'suterabay']) P.setReceiving(db, cfg, 'seed', pid, { bank_name: 'DEMO BANK (staging)', holder: 'SAFEHAUSS DEMO ACCOUNT', account: '0000 0000 0000' });
  A.setSecrets(db, cfg, 'seed', 'kajang2', [{ k: 'mailbox_id', value: 'DEMO-00' }, { k: 'mailbox_pin', value: '0000' }, { k: 'door_pin', value: '000000' }, { k: 'parking_bay', value: 'DEMO-5-00' }, { k: 'wifi_name', value: 'DEMO-WIFI' }, { k: 'wifi_password', value: 'demo-password' }]);
  A.setSecrets(db, cfg, 'seed', 'suterabay', [{ k: 'mailbox_pin', unit_id: 'kk-room1', value: '1111' }, { k: 'mailbox_pin', unit_id: 'kk-room2', value: '2222' }]);
  log('Demo bank details + demo access codes set (staging).');
  return made;
}
module.exports = { seedDemo };
