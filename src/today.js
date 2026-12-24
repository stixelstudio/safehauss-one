'use strict';
// Host Today / Action Centre: who arrives, leaves, stays + action cards with the primary action inline.
const B = require('./bookings');
const P = require('./payments');
const A = require('./access');

const todayMyt = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

function today(db, cfg, { date } = {}) {
  const d = date || todayMyt();
  const rows = db.prepare(`SELECT b.id FROM bookings b WHERE b.status='confirmed' AND b.checkout_date>=? AND b.checkin_date<=date(?, '+14 days') ORDER BY b.checkin_date, b.checkin_time`).all(d, d);
  const views = rows.map(r => B.hostView(db, cfg, r.id));
  const slim = (v) => ({ id: v.id, ref: v.ref, property_id: v.property_id, unit_id: v.unit_id, unit: v.unit, guest: v.guest.name, phone: v.guest.phone, checkin_date: v.checkin_date,
    checkout_date: v.checkout_date, checkin_time: v.checkin_time, checkout_time: v.checkout_time, pax: v.pax, source: v.source, status: v.status, money: { due_sen: v.money.due_sen, total_sen: v.money.total_sen }, version: v.version });
  const arrivals = views.filter(v => v.checkin_date === d).map(slim);
  const departures = views.filter(v => v.checkout_date === d).map(slim);
  const staying = views.filter(v => v.checkin_date < d && v.checkout_date > d).map(slim);
  const upcoming = views.filter(v => v.checkin_date > d).map(slim);
  // One card per booking listing everything it still needs (no duplicate cards).
  const actions = [];
  const hasArrival = db.prepare('SELECT 1 FROM arrivals WHERE booking_id=?');
  for (const v of views) {
    if (v.checkin_date > addDays(d, 7) || v.checkout_date <= d) continue;
    const needs = [];
    const vq = v.property_id === 'kajang2' && v.arrival && v.arrival.transport === 'car' && !v.visitor_qr && v.checkin_date <= addDays(d, 3);
    if (vq) needs.push({ kind: 'visitor_qr', label: 'Upload management Visitor QR' });
    if (!hasArrival.get(v.id)) needs.push({ kind: 'arrival_missing', label: 'Arrival details not filled' });
    if (v.money.due_sen > 0) needs.push({ kind: 'payment_due', label: 'Payment due', amount_sen: v.money.due_sen });
    if (!needs.length) continue;
    const soon = v.checkin_date <= addDays(d, 1);
    actions.push({ priority: soon ? 1 : 2, booking: slim(v), needs, hint: 'Waiting for the guest — re-send the same link if needed', primary: 'resend' });
  }
  const proofs = P.pendingProofs(db);
  for (const pr of proofs) actions.unshift({ priority: 0, kind: 'proof', proof: pr, booking: { id: pr.booking_id, ref: pr.ref, guest: pr.guest, unit: pr.unit, unit_id: pr.unit_id, checkin_date: pr.checkin_date } });
  actions.sort((a, b) => a.priority - b.priority || a.booking.checkin_date.localeCompare(b.booking.checkin_date));
  return { date: d, arrivals, departures, staying, upcoming, actions };
}
function addDays(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
module.exports = { today };
