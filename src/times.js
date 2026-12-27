'use strict';
// Early check-in and late checkout requests.
// - Check-in from 15:00 is standard. Earlier (from 10:00) needs host approval: the previous guest and cleaning come first.
// - Checkout by 11:00 is standard. 12:00 is free but the host must know (approval). 13:00+ carries a late fee.
// The host approves in the system (Today card) and replies to the guest on WhatsApp themselves.
// Fees become a direct charge only where direct charges are allowed (direct bookings, or an OTA source whose
// off-platform policy is switched on). Otherwise the host collects it through the platform.
const { tx, id, now, bad, audit } = require('./core');
const B = require('./bookings');

const EARLY = ['10:00', '11:00', '12:00', '13:00', '14:00'];
const LATE = ['12:00', '13:00', '14:00', '15:00', '16:00'];
const FREE_UNTIL = '12:00';

// Suggested late fee: about 10% of the nightly rate per hour after 12:00, rounded up to RM5.
// Kajang at ~RM170–180 a night → RM20 an hour (13:00 RM20, 14:00 RM40, 15:00 RM60, 16:00 RM80 ≈ half a night).
function hourlyFee(b) {
  const n = Math.max(1, Math.round((Date.parse(b.checkout_date) - Date.parse(b.checkin_date)) / 86400000));
  const nightly = b.internal_value_sen > 0 ? b.internal_value_sen / n : 0;
  if (!nightly) return 2000;
  return Math.min(5000, Math.max(1000, Math.ceil(nightly * 0.10 / 500) * 500));
}
const hoursLate = (t) => Math.max(0, Number(t.slice(0, 2)) - Number(FREE_UNTIL.slice(0, 2)));
function lateFee(b, t) { return hoursLate(t) * hourlyFee(b); }

function standard(db, b) {
  const p = db.prepare('SELECT checkin_time, checkout_time FROM properties WHERE id=?').get(b.property_id);
  return { checkin: p.checkin_time || '15:00', checkout: p.checkout_time || '11:00' };
}
function directChargesAllowed(db, b) {
  if (b.source === 'direct') return true;
  const p = db.prepare('SELECT allow_offplatform FROM source_policies WHERE property_id=? AND source=?').get(b.property_id, b.source);
  return !!(p && p.allow_offplatform);
}
// Another stay on the same room/home that touches the requested time (previous checkout / next check-in that day).
function neighbour(db, b, kind) {
  const day = kind === 'early_checkin' ? b.checkin_date : b.checkout_date;
  const col = kind === 'early_checkin' ? 'checkout_date' : 'checkin_date';
  return db.prepare(`SELECT o.ref, o.${col === 'checkout_date' ? 'checkout_time' : 'checkin_time'} t FROM bookings o
    WHERE o.id<>? AND o.status='confirmed' AND o.${col}=? AND EXISTS (SELECT 1 FROM unit_resources a JOIN unit_resources c ON a.resource_id=c.resource_id WHERE a.unit_id=o.unit_id AND c.unit_id=?)
    LIMIT 1`).get(b.id, day, b.unit_id) || null;
}

function rowsFor(db, bid) {
  return db.prepare("SELECT * FROM time_requests WHERE booking_id=? AND status IN ('pending','approved','declined') ORDER BY created_at DESC").all(bid);
}
const latest = (rows, kind) => rows.find(r => r.kind === kind) || null;
const pub = (r) => r && { kind: r.kind, time: r.req_time, status: r.status, fee_sen: r.fee_sen, collect: r.collect, note: r.note || null };

// What the guest sees: standard times, the choices and the state of their requests.
function guestTimes(db, b) {
  const st = standard(db, b), rows = rowsFor(db, b.id), hf = hourlyFee(b), direct = directChargesAllowed(db, b);
  // Another guest checks out on our check-in day / checks in on our checkout day: no early/late choices
  // (the guest only sees that the unit is taken that day, never who).
  const busyIn = !!neighbour(db, b, 'early_checkin'), busyOut = !!neighbour(db, b, 'late_checkout');
  return {
    checkin: { standard: st.checkin, current: b.checkin_time, busy: busyIn, options: busyIn ? [] : EARLY.filter(t => t < st.checkin), request: pub(latest(rows, 'early_checkin')) },
    checkout: { standard: st.checkout, current: b.checkout_time, free_until: FREE_UNTIL, busy: busyOut,
      options: busyOut ? [] : LATE.filter(t => t > st.checkout).map(t => ({ time: t, fee_sen: lateFee(b, t) })), hourly_sen: hf,
      request: pub(latest(rows, 'late_checkout')) },
    fee_via: direct ? 'host' : 'platform',
    open: b.status === 'confirmed' && b.guest_status !== 'checked_out',
  };
}

function request(db, bid, kind, time, actor) {
  if (!['early_checkin', 'late_checkout'].includes(kind)) throw bad('Unknown request');
  const b = B.row(db, bid);
  if (b.status !== 'confirmed' || b.guest_status === 'checked_out') throw bad('This booking is not active');
  const st = standard(db, b);
  return tx(db, () => {
    const prev = latest(rowsFor(db, bid), kind);
    if (prev && prev.status === 'approved' && prev.charge_id) db.prepare('UPDATE charges SET voided_at=? WHERE id=? AND voided_at IS NULL').run(now(), prev.charge_id);
    db.prepare("UPDATE time_requests SET status='cancelled', decided_at=? WHERE booking_id=? AND kind=? AND status IN ('pending','approved','declined')").run(now(), bid, kind);
    const col = kind === 'early_checkin' ? 'checkin_time' : 'checkout_time';
    if (time === 'standard') {
      db.prepare(`UPDATE bookings SET ${col}=?, version=version+1, updated_at=? WHERE id=?`).run(kind === 'early_checkin' ? st.checkin : st.checkout, now(), bid);
      audit(db, actor, 'time_request.cancel', 'booking', bid, null, { kind });
      return null;
    }
    if (neighbour(db, b, kind)) throw bad(kind === 'early_checkin' ? 'Early check-in is not available — another guest checks out that day' : 'Late checkout is not available — another guest checks in that day');
    const ok = kind === 'early_checkin' ? EARLY.includes(time) && time < st.checkin : LATE.includes(time) && time > st.checkout;
    if (!ok) throw bad('Choose one of the listed times');
    // While waiting, the booking keeps the standard time.
    db.prepare(`UPDATE bookings SET ${col}=?, version=version+1, updated_at=? WHERE id=?`).run(kind === 'early_checkin' ? st.checkin : st.checkout, now(), bid);
    const fee = kind === 'late_checkout' ? lateFee(b, time) : 0;
    const rid = id('tr');
    db.prepare(`INSERT INTO time_requests (id, booking_id, kind, req_time, fee_sen, status, created_at) VALUES (?,?,?,?,?, 'pending', ?)`).run(rid, bid, kind, time, fee, now());
    audit(db, actor, 'time_request.create', 'booking', bid, null, { kind, time, fee_sen: fee });
    return rid;
  });
}

function decide(db, actor, rid, f) {
  const r = db.prepare('SELECT * FROM time_requests WHERE id=?').get(rid);
  if (!r) throw bad('Request not found');
  if (r.status !== 'pending') throw bad('This request was already answered');
  const b = B.row(db, r.booking_id);
  const approve = f.decision === 'approve';
  if (!approve && f.decision !== 'decline') throw bad('decision must be approve or decline');
  let fee = r.fee_sen;
  if (approve && f.fee !== undefined && f.fee !== '') {
    fee = Math.round(Number(f.fee) * 100);
    if (!Number.isFinite(fee) || fee < 0 || fee > 100000) throw bad('Fee looks invalid');
  }
  return tx(db, () => {
    let chargeId = null, collect = null;
    if (approve) {
      const col = r.kind === 'early_checkin' ? 'checkin_time' : 'checkout_time';
      db.prepare(`UPDATE bookings SET ${col}=?, version=version+1, updated_at=? WHERE id=?`).run(r.req_time, now(), b.id);
      if (fee > 0) {
        if (directChargesAllowed(db, b)) {
          chargeId = id('chg');
          const what = r.kind === 'late_checkout' ? `Late checkout (until ${r.req_time})` : `Early check-in (from ${r.req_time})`;
          db.prepare('INSERT INTO charges (id, booking_id, kind, description, amount_sen, created_at) VALUES (?,?,?,?,?,?)').run(chargeId, b.id, 'extra', what, fee, now());
          collect = 'host';
        } else collect = 'platform';
      }
    }
    db.prepare('UPDATE time_requests SET status=?, fee_sen=?, charge_id=?, collect=?, note=?, decided_at=?, decided_by=? WHERE id=?')
      .run(approve ? 'approved' : 'declined', approve ? fee : r.fee_sen, chargeId, collect, String(f.note || '').trim().slice(0, 200) || null, now(), actor, rid);
    audit(db, actor, 'time_request.' + (approve ? 'approve' : 'decline'), 'booking', b.id, null, { kind: r.kind, time: r.req_time, fee_sen: approve ? fee : 0, collect });
    return { ok: true };
  });
}

// For the host: pending requests (Today) and a booking's history.
function pending(db) {
  return db.prepare(`SELECT r.*, b.ref, b.checkin_date, b.checkout_date, b.unit_id, b.source, u.name unit, g.name guest, g.phone_e164 phone FROM time_requests r
    JOIN bookings b ON b.id=r.booking_id JOIN units u ON u.id=b.unit_id JOIN guests g ON g.id=b.guest_id
    WHERE r.status='pending' AND b.status='confirmed' ORDER BY r.created_at`).all().map(r => {
    const b = B.row(db, r.booking_id);
    const nb = neighbour(db, b, r.kind);
    return { id: r.id, kind: r.kind, time: r.req_time, fee_sen: r.fee_sen, fee_via: directChargesAllowed(db, b) ? 'host' : 'platform',
      booking: { id: r.booking_id, ref: r.ref, guest: r.guest, unit: r.unit, unit_id: r.unit_id, source: r.source, checkin_date: r.checkin_date, checkout_date: r.checkout_date },
      phone: r.phone, clash: nb ? { ref: nb.ref, time: nb.t } : null, standard: standard(db, b) };
  });
}
function forBooking(db, bid) { return rowsFor(db, bid).map(r => ({ id: r.id, ...pub(r) })); }
// Fees for agreed extra time never hold back the codes of a guest who is already set to stay.
function feeHold(db, bid) {
  return db.prepare(`SELECT COALESCE(SUM(c.amount_sen),0) s FROM time_requests r JOIN charges c ON c.id=r.charge_id WHERE r.booking_id=? AND r.status='approved' AND c.voided_at IS NULL`).get(bid).s;
}

module.exports = { EARLY, LATE, FREE_UNTIL, hourlyFee, lateFee, guestTimes, request, decide, pending, forBooking, feeHold };
