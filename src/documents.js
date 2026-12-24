'use strict';
// Document register: unique serial per type per year (SH-INV-2026-0001), idempotent issue,
// void instead of delete. PDF rendering (pdfkit, A4 English) is added in P03 on top of payload_json.
const { id, now, HttpError } = require('./core');

function nextSerial(db, type, year) {
  db.prepare('INSERT INTO doc_sequences (doc_type, year, last) VALUES (?,?,0) ON CONFLICT(doc_type, year) DO NOTHING').run(type, year);
  db.prepare('UPDATE doc_sequences SET last=last+1 WHERE doc_type=? AND year=?').run(type, year);
  const n = db.prepare('SELECT last FROM doc_sequences WHERE doc_type=? AND year=?').get(type, year).last;
  return `SH-${type}-${year}-${String(n).padStart(4, '0')}`;
}

// Must be called inside a transaction.
function issue(db, cfg, { type, audience, booking_id = null, transaction_id = null, settlement_id = null, payload, idem }) {
  if (idem) {
    const ex = db.prepare('SELECT * FROM documents WHERE idem_key=?').get(idem);
    if (ex) return ex;
  }
  const year = Number(new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric' }));
  const serial = nextSerial(db, type, year);
  const doc = { id: id('doc'), serial, doc_type: type, audience, booking_id, transaction_id, settlement_id,
    payload_json: JSON.stringify({ ...payload, staging: cfg.staging }), status: 'issued', staging: cfg.staging ? 1 : 0, idem_key: idem || null, created_at: now() };
  db.prepare(`INSERT INTO documents (id, serial, doc_type, audience, booking_id, transaction_id, settlement_id, payload_json, status, staging, idem_key, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(doc.id, doc.serial, doc.doc_type, doc.audience, doc.booking_id, doc.transaction_id, doc.settlement_id, doc.payload_json, doc.status, doc.staging, doc.idem_key, doc.created_at);
  return doc;
}

// Invoice of charges payable directly to the host. Never contains OTA internal value.
function issueInvoice(db, cfg, bookingId, actor) {
  const b = db.prepare(`SELECT b.ref, b.checkin_date, b.checkout_date, b.checkin_time, b.checkout_time, b.pax, g.name, g.phone_e164, u.name unit, p.name property
    FROM bookings b JOIN guests g ON g.id=b.guest_id JOIN units u ON u.id=b.unit_id JOIN properties p ON p.id=b.property_id WHERE b.id=?`).get(bookingId);
  if (!b) throw new HttpError(404, 'Booking not found');
  const lines = db.prepare('SELECT id, kind, description, amount_sen FROM charges WHERE booking_id=? AND voided_at IS NULL ORDER BY created_at').all(bookingId);
  const version = db.prepare("SELECT COUNT(*) n FROM documents WHERE booking_id=? AND doc_type='INV'").get(bookingId).n + 1;
  return issue(db, cfg, { type: 'INV', audience: 'guest', booking_id: bookingId, idem: `INV:${bookingId}:${version}`,
    payload: { booking_ref: b.ref, guest: { name: b.name, phone: b.phone_e164 }, property: b.property, unit: b.unit,
      stay: { checkin: b.checkin_date + ' ' + b.checkin_time, checkout: b.checkout_date + ' ' + b.checkout_time, pax: b.pax },
      lines: lines.map(l => ({ kind: l.kind, description: l.description, amount_sen: l.amount_sen, liability: l.kind === 'deposit' })),
      total_sen: lines.reduce((s, l) => s + l.amount_sen, 0), issued_by: actor } });
}

function listForBooking(db, bookingId, audience) {
  return db.prepare(`SELECT id, serial, doc_type, status, created_at FROM documents WHERE booking_id=? ${audience ? 'AND audience=?' : ''} ORDER BY created_at`).all(...[bookingId, audience].filter(Boolean));
}

module.exports = { issue, issueInvoice, listForBooking, nextSerial };
