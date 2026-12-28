'use strict';
// Unified booking: one form, source chosen last, atomic conflict check, persistent guest link.
const crypto = require('crypto');
const { tx, id, token, encrypt, decrypt, tokenHash, toSen, rm, now, isDate, nights, phoneE164, HttpError, bad, audit } = require('./core');
const docs = require('./documents');

const NEW_SOURCES = ['direct', 'agoda', 'airbnb']; // Booking.com excluded for new bookings
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function unitRow(db, unitId) {
  const u = db.prepare('SELECT u.*, p.name AS property_name, p.checkin_time, p.checkout_time, p.deposit_default_sen FROM units u JOIN properties p ON p.id=u.property_id WHERE u.id=? AND u.active=1').get(String(unitId ?? ''));
  if (!u) throw bad('Choose a property / room');
  u.resources = db.prepare('SELECT resource_id FROM unit_resources WHERE unit_id=?').all(unitId).map(r => r.resource_id);
  return u;
}
function policy(db, propertyId, source) {
  return db.prepare('SELECT * FROM source_policies WHERE property_id=? AND source=?').get(propertyId, source);
}
function newRef(db) {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  for (;;) {
    let s = 'SH-'; const b = crypto.randomBytes(6); for (const x of b) s += A[x % A.length];
    if (!db.prepare('SELECT 1 FROM bookings WHERE ref=?').get(s)) return s;
  }
}

// Explain who holds the nights (friendly 409); the PRIMARY KEY on resource_nights is the real guard.
function conflicts(db, resources, from, to, exceptBooking) {
  const ns = nights(from, to);
  if (!ns.length) return [];
  const q = db.prepare(`SELECT rn.resource_id, rn.night, rn.booking_id, rn.block_id, b.ref, bl.reason
    FROM resource_nights rn LEFT JOIN bookings b ON b.id=rn.booking_id LEFT JOIN blocks bl ON bl.id=rn.block_id
    WHERE rn.resource_id=? AND rn.night>=? AND rn.night<? AND (rn.booking_id IS NULL OR rn.booking_id<>?)`);
  return resources.flatMap(r => q.all(r, ns[0], to, exceptBooking || ''));
}
function lockNights(db, resources, from, to, { bookingId = null, blockId = null }) {
  const ins = db.prepare('INSERT INTO resource_nights (resource_id, night, booking_id, block_id) VALUES (?,?,?,?)');
  for (const r of resources) for (const n of nights(from, to)) {
    try { ins.run(r, n, bookingId, blockId); }
    catch (e) {
      if (/UNIQUE|PRIMARY KEY/i.test(e.message)) throw new HttpError(409, 'Dates not available (' + n + ')', 'conflict');
      throw e;
    }
  }
}
function conflictError(list) {
  const first = list[0];
  const who = first.ref ? 'booking ' + first.ref : 'block: ' + (first.reason || 'maintenance');
  const err = new HttpError(409, `Not available: ${first.night} is taken by ${who}`, 'conflict');
  err.details = list.slice(0, 10).map(c => ({ night: c.night, resource: c.resource_id, ref: c.ref || null, block: c.reason || null }));
  return err;
}

function validateStay(u, f) {
  const ci = f.checkin_date, co = f.checkout_date;
  if (!isDate(ci) || !isDate(co)) throw bad('Check-in and check-out dates are required');
  if (co <= ci) throw bad('Check-out must be after check-in');
  if (nights(ci, co).length > 60) throw bad('Stay longer than 60 nights — split it');
  const cit = f.checkin_time || u.checkin_time, cot = f.checkout_time || u.checkout_time;
  if (!TIME.test(cit) || !TIME.test(cot)) throw bad('Times must be HH:MM');
  const pax = Number(f.pax);
  if (!Number.isInteger(pax) || pax < 1) throw bad('Number of guests is required');
  if (pax > u.max_guests) throw bad(`${u.name} fits ${u.max_guests} guests`);
  return { ci, co, cit, cot, pax };
}

// Build the list of charges payable DIRECTLY to the host. OTA accommodation is never a guest charge.
function planCharges(db, u, f) {
  const source = f.source;
  if (!NEW_SOURCES.includes(source)) throw bad(source === 'bookingcom' ? 'Booking.com is not accepted for new bookings' : 'Choose the booking source (Direct, Agoda or Airbnb)');
  const pol = policy(db, u.property_id, source);
  const internal = toSen(f.internal_value);
  const deposit = f.deposit === undefined || f.deposit === null || f.deposit === '' ? u.deposit_default_sen : toSen(f.deposit);
  const extras = (Array.isArray(f.extras) ? f.extras : []).filter(x => x && (x.description || x.amount)).map(x => {
    if (!String(x.description || '').trim()) throw bad('Each extra needs a description');
    return { description: String(x.description).trim().slice(0, 120), amount_sen: toSen(x.amount) };
  }).filter(x => x.amount_sen > 0);
  const flags = [];
  const charges = [];
  if (source === 'direct') {
    const acc = f.accommodation_due === undefined || f.accommodation_due === '' ? internal : toSen(f.accommodation_due);
    if (acc > 0) charges.push({ kind: 'accommodation', description: 'Accommodation', amount_sen: acc });
    if (deposit > 0) charges.push({ kind: 'deposit', description: 'Refundable security deposit', amount_sen: deposit });
    extras.forEach(x => charges.push({ kind: 'extra', ...x }));
  } else {
    if (!pol.allow_offplatform) {
      if (deposit > 0 && f.deposit !== undefined && f.deposit !== '' && toSen(f.deposit) > 0) flags.push('offplatform_disabled_deposit_dropped');
      if (extras.length) throw new HttpError(422, `Direct charges are disabled for ${source} bookings until the platform policy is verified (production gate)`, 'offplatform_disabled');
      if (!flags.includes('offplatform_disabled_deposit_dropped')) flags.push('offplatform_disabled');
    } else {
      if (deposit > 0) charges.push({ kind: 'deposit', description: 'Refundable security deposit', amount_sen: deposit });
      extras.forEach(x => charges.push({ kind: 'extra', ...x }));
    }
  }
  return { internal, charges, flags, source };
}

function guestLink(cfg, tok) { return `${cfg.publicBaseUrl}/guest.html#/g/${tok}`; }
function fmtDate(d) { return new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); }
function fmtTime(t) { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }
// No payment data, codes or passwords in the message — only the personal link. Owner-approved copy (EN / BM).
const WA = require('../public/js/wa.js');
function whatsappText(b, link, lang = 'en') {
  return WA.booking({ name: b.guest_name, property: b.property_name, unit: b.unit_name, checkin_date: b.checkin_date, checkout_date: b.checkout_date,
    checkin_time: b.checkin_time, checkout_time: b.checkout_time, link }, lang);
}
function waUrl(phone, text) { if (!phone) return null; return `https://wa.me/${phone.replace(/^\+/, '')}?text=${encodeURIComponent(text)}`; }

function issueGuestToken(db, cfg, bookingId) {
  const t = token();
  db.prepare('INSERT INTO access_tokens (id, booking_id, kind, token_hash, token_enc, created_at) VALUES (?,?,?,?,?,?)')
    .run(id('tok'), bookingId, 'guest', tokenHash(cfg.appSecret, t), encrypt(cfg.appSecret, t), now());
  return t;
}
function activeGuestToken(db, cfg, bookingId) {
  const r = db.prepare("SELECT token_enc FROM access_tokens WHERE booking_id=? AND kind='guest' AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1").get(bookingId);
  return r ? decrypt(cfg.appSecret, r.token_enc) : null;
}

function create(db, cfg, actor, f) {
  const u = unitRow(db, f.unit_id);
  const stay = validateStay(u, f);
  const name = String(f.guest_name || '').trim();
  if (name.length < 2) throw bad('Guest name is required');
  // A past order imported from a platform may have no phone (Airbnb hides it after checkout): stored as ''.
  const phone = f.allow_no_phone && !String(f.guest_phone || '').trim() ? '' : phoneE164(f.guest_phone);
  const email = f.guest_email ? String(f.guest_email).trim() : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Email looks invalid');
  const plan = planCharges(db, u, f);

  return tx(db, () => {
    const c = conflicts(db, u.resources, stay.ci, stay.co);
    if (c.length) throw conflictError(c);
    const t = now();
    let guest = db.prepare('SELECT * FROM guests WHERE phone_e164=? AND name=?').get(phone, name);
    if (!guest) {
      guest = { id: id('gst') };
      db.prepare('INSERT INTO guests (id, name, phone_e164, email, created_at) VALUES (?,?,?,?,?)').run(guest.id, name, phone, email, t);
    } else if (email && !guest.email) db.prepare('UPDATE guests SET email=? WHERE id=?').run(email, guest.id);
    const bid = id('bk');
    const ref = newRef(db);
    db.prepare(`INSERT INTO bookings (id, ref, property_id, unit_id, guest_id, checkin_date, checkout_date, checkin_time, checkout_time, pax, source,
      platform_ref, remarks, internal_value_sen, status, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(bid, ref, u.property_id, u.id, guest.id, stay.ci, stay.co, stay.cit, stay.cot, stay.pax, plan.source,
        f.platform_ref ? String(f.platform_ref).trim().slice(0, 60) : null, f.remarks ? String(f.remarks).slice(0, 500) : null,
        plan.internal, 'confirmed', actor, t, t);
    lockNights(db, u.resources, stay.ci, stay.co, { bookingId: bid });
    const insC = db.prepare('INSERT INTO charges (id, booking_id, kind, description, amount_sen, created_at) VALUES (?,?,?,?,?,?)');
    for (const ch of plan.charges) insC.run(id('chg'), bid, ch.kind, ch.description, ch.amount_sen, t);
    const hasDeposit = plan.charges.some(c => c.kind === 'deposit');
    db.prepare('UPDATE bookings SET refund_status=? WHERE id=?').run(hasDeposit ? 'awaiting_inspection' : null, bid);
    const tok = issueGuestToken(db, cfg, bid);
    let invoice = null;
    if (plan.charges.length) invoice = docs.issueInvoice(db, cfg, bid, actor);
    audit(db, actor, 'booking.create', 'booking', bid, null, { ref, unit: u.id, ci: stay.ci, co: stay.co, source: plan.source, flags: plan.flags });
    const out = hostView(db, cfg, bid);
    return { ...out, flags: plan.flags, invoice: invoice && invoice.serial };
  });
}

function share(db, cfg, bookingId) {
  const b = row(db, bookingId);
  const tok = activeGuestToken(db, cfg, bookingId);
  if (!tok) return { link: null, text: null, whatsapp: null, text_ms: null, whatsapp_ms: null, note: 'Link revoked — reissue to share again' };
  const link = guestLink(cfg, tok);
  const text = whatsappText(b, link, 'en'), text_ms = whatsappText(b, link, 'ms');
  return { link, text, whatsapp: waUrl(b.guest_phone, text), text_ms, whatsapp_ms: waUrl(b.guest_phone, text_ms) };
}

function row(db, bookingId) {
  const b = db.prepare(`SELECT b.*, g.name guest_name, g.phone_e164 guest_phone, g.email guest_email, u.name unit_name, p.name property_name
    FROM bookings b JOIN guests g ON g.id=b.guest_id JOIN units u ON u.id=b.unit_id JOIN properties p ON p.id=b.property_id WHERE b.id=? OR b.ref=?`).get(bookingId, bookingId);
  if (!b) throw new HttpError(404, 'Booking not found');
  return b;
}

// Money position for a booking, from ledger allocations (never from proofs).
function money(db, bookingId) {
  const charges = db.prepare('SELECT id, kind, description, amount_sen FROM charges WHERE booking_id=? AND voided_at IS NULL ORDER BY created_at').all(bookingId);
  // Money in minus money returned (an overpayment returned at refund time reduces the credit).
  const paid = db.prepare(`SELECT a.target, COALESCE(SUM(CASE WHEN t.direction='in' THEN a.amount_sen ELSE -a.amount_sen END),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id
    WHERE a.booking_id=? AND t.reversed_by IS NULL AND a.target IN ('accommodation','deposit','extra','overpayment') GROUP BY a.target`).all(bookingId);
  const by = Object.fromEntries(paid.map(p => [p.target, p.s]));
  const total = charges.reduce((s, c) => s + c.amount_sen, 0);
  const received = ['accommodation', 'deposit', 'extra'].reduce((s, k) => s + (by[k] || 0), 0);
  const credit = by.overpayment || 0;
  const due = Math.max(0, total - received);
  const status = total === 0 ? 'not_required' : due === 0 ? (credit > 0 ? 'overpaid' : 'paid') : received > 0 ? 'partial' : 'unpaid';
  return { charges, total_sen: total, received_sen: received, credit_sen: credit, due_sen: due, status };
}

function hostView(db, cfg, bookingId) {
  const b = row(db, bookingId);
  const m = money(db, b.id);
  const hasToken = !!db.prepare("SELECT 1 FROM access_tokens WHERE booking_id=? AND kind='guest' AND revoked_at IS NULL").get(b.id);
  return {
    id: b.id, ref: b.ref, property_id: b.property_id, property: b.property_name, unit_id: b.unit_id, unit: b.unit_name,
    guest: { name: b.guest_name, phone: b.guest_phone, email: b.guest_email },
    checkin_date: b.checkin_date, checkout_date: b.checkout_date, checkin_time: b.checkin_time, checkout_time: b.checkout_time,
    pax: b.pax, source: b.source, platform_ref: b.platform_ref, remarks: b.remarks,
    internal_value_sen: b.internal_value_sen,
    status: { booking: b.status, guest: b.guest_status, payment: m.status, access: b.access_status, refund: b.refund_status,
      inspection: b.inspection_status, cleaning: b.cleaning_status, financial_close: b.financial_close },
    money: m, link_active: hasToken, version: b.version, share: hasToken ? share(db, cfg, b.id) : null,
    arrival: require('./guest').arrivalRow(db, b.id), time_requests: require('./times').forBooking(db, b.id),
    proofs: db.prepare('SELECT id, claimed_amount_sen, claimed_ref, claimed_date, status, review_note, file_id, created_at FROM payment_proofs WHERE booking_id=? ORDER BY created_at DESC').all(b.id),
    documents: db.prepare('SELECT serial, doc_type, audience, status, created_at FROM documents WHERE booking_id=? ORDER BY created_at').all(b.id),
    access: require('./access').state(db, b), access_override_at: b.access_override_at,
    visitor_qr: !!db.prepare('SELECT 1 FROM visitor_qr WHERE booking_id=?').get(b.id),
    deposit_held_sen: require('./payments').depositHeld(db, b.id),
    refund: b.guest_status === 'checked_out' || db.prepare('SELECT 1 FROM refund_destinations WHERE booking_id=?').get(b.id) ? require('./refunds').hostRefund(db, b.id) : null,
    housekeeping: require('./housekeeping').hostSummary(db, cfg, b.id),
  };
}

function list(db, { from, to, property, q } = {}) {
  let sql = `SELECT b.id, b.ref, b.property_id, b.unit_id, u.name unit, g.name guest, b.checkin_date, b.checkout_date, b.checkin_time, b.checkout_time,
    b.pax, b.source, b.status, b.guest_status FROM bookings b JOIN guests g ON g.id=b.guest_id JOIN units u ON u.id=b.unit_id WHERE 1=1`;
  const a = [];
  if (from) { sql += ' AND b.checkout_date>=?'; a.push(from); }
  if (to) { sql += ' AND b.checkin_date<=?'; a.push(to); }
  if (property) { sql += ' AND b.property_id=?'; a.push(property); }
  if (q) { sql += ' AND (g.name LIKE ? OR b.ref LIKE ? OR g.phone_e164 LIKE ?)'; a.push('%' + q + '%', '%' + q + '%', '%' + q + '%'); }
  return db.prepare(sql + ' ORDER BY b.checkin_date, b.checkin_time').all(...a);
}

function checkVersion(b, f) { if (f.version !== undefined && Number(f.version) !== b.version) throw new HttpError(409, 'This booking was changed elsewhere — reload and try again', 'stale'); }

function updateStay(db, cfg, actor, bookingId, f) {
  return tx(db, () => {
    const b = row(db, bookingId);
    checkVersion(b, f);
    if (b.status !== 'confirmed') throw bad('Only confirmed bookings can be changed');
    const u = unitRow(db, f.unit_id || b.unit_id);
    const stay = validateStay(u, { checkin_date: f.checkin_date || b.checkin_date, checkout_date: f.checkout_date || b.checkout_date,
      checkin_time: f.checkin_time || b.checkin_time, checkout_time: f.checkout_time || b.checkout_time, pax: f.pax ?? b.pax });
    db.prepare('DELETE FROM resource_nights WHERE booking_id=?').run(b.id);
    const c = conflicts(db, u.resources, stay.ci, stay.co, b.id);
    if (c.length) throw conflictError(c);
    lockNights(db, u.resources, stay.ci, stay.co, { bookingId: b.id });
    db.prepare(`UPDATE bookings SET unit_id=?, checkin_date=?, checkout_date=?, checkin_time=?, checkout_time=?, pax=?, version=version+1, updated_at=? WHERE id=?`)
      .run(u.id, stay.ci, stay.co, stay.cit, stay.cot, stay.pax, now(), b.id);
    audit(db, actor, 'booking.update_stay', 'booking', b.id, { unit: b.unit_id, ci: b.checkin_date, co: b.checkout_date, pax: b.pax }, { unit: u.id, ci: stay.ci, co: stay.co, pax: stay.pax }, f.reason);
    return hostView(db, cfg, b.id);
  });
}

// Fix the guest's name, WhatsApp number or email on one booking (e.g. a typo at booking time).
// A guest record shared with other bookings is left as it is: this booking gets its own copy.
function updateGuest(db, cfg, actor, bookingId, f) {
  const name = String(f.guest_name || '').trim();
  if (name.length < 2) throw bad('Guest name is required');
  // Blank stays blank only for a past order that never had a number (imported); otherwise a number is required.
  let phone = String(f.guest_phone || '').trim() ? phoneE164(f.guest_phone) : null;
  const email = f.guest_email ? String(f.guest_email).trim() : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Email looks invalid');
  return tx(db, () => {
    const b = row(db, bookingId);
    checkVersion(b, f);
    const g = db.prepare('SELECT * FROM guests WHERE id=?').get(b.guest_id);
    if (phone === null) { if (g.phone_e164) phoneE164(''); phone = ''; }
    if (g.name === name && g.phone_e164 === phone && (g.email || null) === email) return hostView(db, cfg, b.id);
    const shared = db.prepare('SELECT COUNT(*) n FROM bookings WHERE guest_id=? AND id<>?').get(g.id, b.id).n > 0;
    if (shared) {
      const gid = id('gst');
      db.prepare('INSERT INTO guests (id, name, phone_e164, email, created_at) VALUES (?,?,?,?,?)').run(gid, name, phone, email, now());
      db.prepare('UPDATE bookings SET guest_id=? WHERE id=?').run(gid, b.id);
    } else db.prepare('UPDATE guests SET name=?, phone_e164=?, email=? WHERE id=?').run(name, phone, email, g.id);
    db.prepare('UPDATE bookings SET version=version+1, updated_at=? WHERE id=?').run(now(), b.id);
    audit(db, actor, 'booking.update_guest', 'booking', b.id, { name: g.name, phone: g.phone_e164, email: g.email || null }, { name, phone, email }, f.reason);
    return hostView(db, cfg, b.id);
  });
}

function setStatus(db, cfg, actor, bookingId, status, f = {}) {
  if (!['cancelled', 'no_show'].includes(status)) throw bad('Unsupported status');
  return tx(db, () => {
    const b = row(db, bookingId);
    checkVersion(b, f);
    if (b.status !== 'confirmed') throw bad('Booking is already ' + b.status);
    db.prepare('DELETE FROM resource_nights WHERE booking_id=?').run(b.id);
    db.prepare('UPDATE bookings SET status=?, access_status=?, version=version+1, updated_at=? WHERE id=?').run(status, 'revoked', now(), b.id);
    audit(db, actor, 'booking.' + status, 'booking', b.id, { status: b.status }, { status }, f.reason);
    return hostView(db, cfg, b.id);
  });
}

// Deliberate revoke → old link stops working. Reissue → new link. Normal resend never rotates.
function revokeLink(db, cfg, actor, bookingId, reason) {
  return tx(db, () => {
    const b = row(db, bookingId);
    const n = db.prepare("UPDATE access_tokens SET revoked_at=?, revoked_by=?, reason=? WHERE booking_id=? AND kind='guest' AND revoked_at IS NULL").run(now(), actor, reason || null, b.id).changes;
    audit(db, actor, 'link.revoke', 'booking', b.id, null, { revoked: n }, reason);
    return { revoked: n };
  });
}
function reissueLink(db, cfg, actor, bookingId, reason) {
  return tx(db, () => {
    const b = row(db, bookingId);
    db.prepare("UPDATE access_tokens SET revoked_at=?, revoked_by=?, reason=? WHERE booking_id=? AND kind='guest' AND revoked_at IS NULL").run(now(), actor, reason || 'reissue', b.id);
    issueGuestToken(db, cfg, b.id);
    audit(db, actor, 'link.reissue', 'booking', b.id, null, null, reason);
    return share(db, cfg, b.id);
  });
}

function createBlock(db, actor, f) {
  const u = unitRow(db, f.unit_id);
  if (!isDate(f.from_date) || !isDate(f.to_date) || f.to_date <= f.from_date) throw bad('Block needs a valid date range');
  const reason = String(f.reason || '').trim();
  if (!reason) throw bad('Block reason is required');
  return tx(db, () => {
    const c = conflicts(db, u.resources, f.from_date, f.to_date);
    if (c.length) throw conflictError(c);
    const bid = id('blk');
    db.prepare('INSERT INTO blocks (id, property_id, unit_id, from_date, to_date, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)').run(bid, u.property_id, u.id, f.from_date, f.to_date, reason, actor, now());
    lockNights(db, u.resources, f.from_date, f.to_date, { blockId: bid });
    audit(db, actor, 'block.create', 'block', bid, null, { unit: u.id, from: f.from_date, to: f.to_date, reason });
    return { id: bid };
  });
}
function releaseBlock(db, actor, blockId) {
  return tx(db, () => {
    const n = db.prepare('UPDATE blocks SET released_at=? WHERE id=? AND released_at IS NULL').run(now(), blockId).changes;
    if (!n) throw new HttpError(404, 'Block not found');
    db.prepare('DELETE FROM resource_nights WHERE block_id=?').run(blockId);
    audit(db, actor, 'block.release', 'block', blockId);
    return { released: true };
  });
}

// Calendar grid: per resource per night who holds it.
function calendar(db, { from, to, property }) {
  if (!isDate(from) || !isDate(to)) throw bad('from/to required');
  const rows = db.prepare(`SELECT rn.resource_id, r.name resource, r.property_id, rn.night, b.ref, b.id booking_id, b.unit_id, u.name unit, g.name guest, b.source, bl.reason block
    FROM resource_nights rn JOIN resources r ON r.id=rn.resource_id LEFT JOIN bookings b ON b.id=rn.booking_id LEFT JOIN units u ON u.id=b.unit_id
    LEFT JOIN guests g ON g.id=b.guest_id LEFT JOIN blocks bl ON bl.id=rn.block_id
    WHERE rn.night>=? AND rn.night<? ${property ? 'AND r.property_id=?' : ''} ORDER BY rn.night`).all(...[from, to, property].filter(Boolean));
  const resources = db.prepare(`SELECT id, name, property_id FROM resources ${property ? 'WHERE property_id=?' : ''} ORDER BY property_id, id`).all(...(property ? [property] : []));
  return { from, to, resources, nights: rows };
}

// Agoda/Airbnb bookings made while deposits were OFF: add the property's refundable deposit (RM100) before check-in.
function otaMissingDeposit(db) {
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  return db.prepare(`SELECT b.id, b.ref, b.source, b.checkin_date, g.name guest, p.deposit_default_sen amount_sen FROM bookings b
    JOIN guests g ON g.id=b.guest_id JOIN properties p ON p.id=b.property_id
    JOIN source_policies sp ON sp.property_id=b.property_id AND sp.source=b.source AND sp.allow_offplatform=1
    WHERE b.source IN ('agoda','airbnb') AND b.status='confirmed' AND b.guest_status IN ('preparing','ready') AND b.checkin_date>=?
      AND NOT EXISTS (SELECT 1 FROM charges c WHERE c.booking_id=b.id AND c.kind='deposit' AND c.voided_at IS NULL)
    ORDER BY b.checkin_date`).all(today);
}
function addOtaDeposits(db, cfg, actor) {
  const list = otaMissingDeposit(db);
  return tx(db, () => {
    for (const b of list) {
      if (!(b.amount_sen > 0)) continue;
      db.prepare('INSERT INTO charges (id, booking_id, kind, description, amount_sen, due_date, created_at) VALUES (?,?,?,?,?,?,?)').run(id('chg'), b.id, 'deposit', 'Refundable security deposit', b.amount_sen, b.checkin_date, now());
      db.prepare('UPDATE bookings SET version=version+1, updated_at=? WHERE id=?').run(now(), b.id);
      audit(db, actor, 'deposit.backfill', 'booking', b.id, null, { amount_sen: b.amount_sen, source: b.source });
      docs.issueInvoice(db, cfg, b.id, actor);
    }
    return { added: list.length, bookings: list.map(b => b.ref) };
  });
}
// ---------------- past bookings from CSV (manual migration) ----------------
// Columns: unit, checkin_date, checkout_date, guest_name, guest_phone, pax, source, booking_value_rm, platform_ref, remarks
// guest_phone may be empty for a stay that has already ended (platforms hide past guests' numbers).
// Past orders carry no money in SafeHauss ONE (it was handled in the old system): no charges, no deposit, no documents.
const IMPORT_COLS = ['unit', 'checkin_date', 'checkout_date', 'guest_name', 'guest_phone', 'pax', 'source', 'booking_value_rm', 'platform_ref', 'remarks'];
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const t = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}
const dmy = (v) => { v = String(v || '').trim(); const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v; };
function importCsv(db, cfg, actor, f) {
  const rows = parseCsv(f.csv); if (rows.length < 2) throw bad('The CSV has no rows — keep the header line and add one booking per line');
  const head = rows[0].map(h => h.trim().toLowerCase());
  const miss = IMPORT_COLS.slice(0, 7).filter(c => !head.includes(c)); if (miss.length) throw bad('Missing column(s): ' + miss.join(', ') + ' — use the template');
  if (rows.length > 501) throw bad('Up to 500 bookings per file');
  const results = []; let ok = 0;
  const run = () => {
    for (let i = 1; i < rows.length; i++) {
      const r = Object.fromEntries(head.map((h, k) => [h, String(rows[i][k] || '').trim()]));
      const src = r.source.toLowerCase();
      try {
        const sp = db.prepare('SAVEPOINT imp'); sp.run();
        try {
          const ended = dmy(r.checkout_date) <= new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
          const b = create(db, cfg, actor, { allow_no_phone: ended, unit_id: r.unit, checkin_date: dmy(r.checkin_date), checkout_date: dmy(r.checkout_date), guest_name: r.guest_name, guest_phone: r.guest_phone, pax: r.pax,
            source: src, internal_value: r.booking_value_rm || '0', platform_amount: r.booking_value_rm || '0', accommodation_due: '0', deposit: '0', platform_ref: r.platform_ref, remarks: ('[Imported past order] ' + (r.remarks || '')).trim() });
          db.prepare('DELETE FROM charges WHERE booking_id=?').run(b.id);
          const past = dmy(r.checkout_date) < new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
          db.prepare('UPDATE bookings SET refund_status=NULL, guest_status=CASE WHEN ? THEN \'checked_out\' ELSE guest_status END WHERE id=?').run(past ? 1 : 0, b.id);
          // A stay that already ended is history: nothing to inspect, clean, release or settle (keeps it off the Today list).
          if (past) db.prepare("UPDATE bookings SET inspection_status='reviewed', cleaning_status='completed', access_status='expired', financial_close='closed' WHERE id=?").run(b.id);
          if (f.dry_run) db.prepare('ROLLBACK TO imp').run();
          db.prepare('RELEASE imp').run();
          results.push({ line: i + 1, ok: true, ref: f.dry_run ? null : b.ref, guest: r.guest_name, dates: `${dmy(r.checkin_date)} → ${dmy(r.checkout_date)}` }); ok++;
        } catch (e) { db.prepare('ROLLBACK TO imp').run(); db.prepare('RELEASE imp').run(); throw e; }
      } catch (e) { results.push({ line: i + 1, ok: false, guest: r.guest_name, error: e.message }); }
    }
  };
  tx(db, run);
  if (!f.dry_run && ok) audit(db, actor, 'booking.import', 'booking', null, null, { rows: rows.length - 1, imported: ok });
  return { dry_run: !!f.dry_run, total: rows.length - 1, ok, failed: rows.length - 1 - ok, results };
}

module.exports = { importCsv, IMPORT_COLS, otaMissingDeposit, addOtaDeposits, create, share, hostView, list, money, row, updateStay, updateGuest, setStatus, revokeLink, reissueLink, createBlock, releaseBlock, calendar, NEW_SOURCES, activeGuestToken, fmtDate, fmtTime };
