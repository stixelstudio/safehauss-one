'use strict';
// Host Today / Action Centre: who arrives, leaves, stays + action cards with the primary action inline.
const B = require('./bookings');
const P = require('./payments');
const A = require('./access');
const R = require('./refunds');
const HK = require('./housekeeping');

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
    if (v.checkin_date > addDays(d, 7) || v.checkout_date <= d || v.status.guest === 'checked_out') continue;
    const soon = v.checkin_date <= addDays(d, 1);
    // the host's own job (parking form) and what the guest still owes are separate cards: different person, different button
    const vq = v.property_id === 'kajang2' && v.arrival && v.arrival.transport === 'car' && !v.visitor_qr && v.checkin_date <= addDays(d, 3);
    if (vq) actions.push({ priority: 1, tier: 'host', booking: slim(v), needs: [{ kind: 'visitor_qr', label: 'Upload overnight parking form' }], hint: 'Register the car with management, then upload the approved form.', primary: 'open' });
    const needs = [];
    if (!hasArrival.get(v.id)) needs.push({ kind: 'arrival_missing', label: 'Arrival details not filled' });
    if (v.money.due_sen > 0) needs.push({ kind: 'payment_due', label: 'Payment due', amount_sen: v.money.due_sen });
    if (!needs.length) continue;
    actions.push({ priority: soon ? 1 : 2, tier: 'guest', booking: slim(v), needs, hint: soon ? 'Arrives soon — remind the guest on WhatsApp.' : 'Waiting for the guest — remind them if needed.', primary: 'resend' });
  }
  // After checkout: inspection → decision → verify recipient → transfer. One card per booking, primary step only.
  const open = db.prepare(`SELECT id FROM bookings WHERE guest_status='checked_out' AND COALESCE(remarks,'') NOT LIKE '[Imported past order]%' AND (financial_close<>'closed' OR inspection_status IN ('pending','in_progress','issues_found') OR cleaning_status<>'completed') ORDER BY checkout_date`).all();
  const STEP = {
    inspection: ['Waiting for housekeeping inspection', 'Send the housekeeping link, or inspect yourself.', 'hk'],
    decide: ['Inspect & refund', 'Inspection done — choose All good or deductions.', 'decide'],
    awaiting_details: ['Waiting for guest refund details', 'Guest gives bank/QR in their link. Re-send it if needed.', 'resend'],
    under_review: ['Verify refund recipient', 'Check the name in your bank app before transferring.', 'verify'],
    ready: ['Transfer refund', 'Transfer in your bank app, then confirm with the reference.', 'transfer'],
    failed: ['Refund transfer failed', 'Check details with the guest, then retry.', 'transfer'],
    disputed: ['Guest asked for a review', 'Read their message and decide again.', 'decide'],
    cleaning: ['Unit not ready', 'Cleaning or laundry still pending.', 'hk'],
  };
  for (const r of open) {
    const v = B.hostView(db, cfg, r.id);
    const p = R.position(db, r.id);
    let step = null;
    if (['pending', 'in_progress'].includes(v.status.inspection)) step = 'inspection';
    else if (v.status.refund === 'awaiting_inspection' || v.status.refund === 'disputed') step = v.status.refund === 'disputed' ? 'disputed' : 'decide';
    else if (STEP[v.status.refund]) step = v.status.refund;
    else if (v.status.inspection === 'issues_found' && !p.received_sen) step = 'decide';
    else if (HK.readiness(db, r.id).state !== 'ready') step = 'cleaning';
    if (!step) continue;
    const [label, hint, primary] = STEP[step];
    actions.push({ priority: ['ready', 'failed', 'under_review', 'decide', 'disputed'].includes(step) ? 1 : 2, tier: step === 'awaiting_details' ? 'guest' : 'host', kind: 'turnover', step, label, hint, primary,
      amount_sen: step === 'ready' || step === 'failed' ? p.refund_due_sen : step === 'decide' ? p.received_sen - p.refunded_sen : null,
      booking: { ...slim(v), checkin_date: v.checkout_date } });
  }
  for (const rv of require('./reviews').lowOpen(db)) actions.push({ priority: 1, tier: 'host', kind: 'review', review: rv, booking: { id: rv.booking.id, ref: rv.booking.ref, guest: rv.guest, phone: rv.phone, unit: rv.booking.unit, checkin_date: rv.booking.checkout_date } });
  for (const r of require('./times').pending(db)) actions.unshift({ priority: 0, tier: 'host', kind: 'time_req', req: r, booking: { ...r.booking, checkin_date: r.booking.checkin_date } });
  const proofs = P.pendingProofs(db);
  for (const pr of proofs) actions.unshift({ priority: 0, tier: 'host', kind: 'proof', proof: pr, booking: { id: pr.booking_id, ref: pr.ref, guest: pr.guest, unit: pr.unit, unit_id: pr.unit_id, checkin_date: pr.checkin_date } });
  actions.sort((a, b) => (a.tier === b.tier ? 0 : a.tier === 'host' ? -1 : 1) || a.priority - b.priority || a.booking.checkin_date.localeCompare(b.booking.checkin_date));
  const tiers = tierMap(actions);
  for (const list of [arrivals, departures, staying, upcoming]) for (const b of list) b.tier = tiers[b.id] || 'ok';
  return { date: d, arrivals, departures, staying, upcoming, actions, ops: require('./ops').alerts(db) };
}
// One status per booking, the same colours on every screen: host = your move, guest = waiting for the guest, ok = all set.
function tierMap(actions) {
  const m = {};
  for (const a of actions) { const id = a.booking && a.booking.id; if (!id) continue; if (a.tier === 'host' || !m[id]) m[id] = a.tier; }
  return m;
}
function tiers(db, cfg) { return tierMap(today(db, cfg).actions); }
function addDays(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
module.exports = { today, tiers };
