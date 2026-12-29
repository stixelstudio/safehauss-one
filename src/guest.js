'use strict';
// Guest projection: the ONLY data a guest token can read. Built from an allow-list, never
// from the booking row, so internal value / OTA gross / fees / payouts cannot leak.
const { tokenHash, now, HttpError, bad, tx, audit } = require('./core');
const B = require('./bookings');
const docs = require('./documents');
const P = require('./payments');
const A = require('./access');
const R = require('./refunds');

const CONTENT = require('../content/properties.json');
const GALLERY = require('../content/gallery.json');
const VIDEOS = require('../content/videos.json');

function resolve(db, cfg, tok) {
  if (typeof tok !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(tok)) throw new HttpError(404, 'Link not found');
  const t = db.prepare("SELECT * FROM access_tokens WHERE token_hash=? AND kind='guest'").get(tokenHash(cfg.appSecret, tok));
  if (!t || t.revoked_at) throw new HttpError(404, 'This link is no longer active. Please WhatsApp your host for a new one.');
  if (t.expires_at && t.expires_at <= now()) throw new HttpError(410, 'This link has expired.');
  return t.booking_id;
}

// Gallery for the booked unit only. Entire Home → both rooms. Shared ('' unit) photos always.
function galleryFor(propertyId, unitId) {
  const all = GALLERY[propertyId] || [];
  const ok = (u) => !u || u === unitId || unitId === 'kk-entire' || unitId === 'kj-entire';
  const photos = all.filter(p => ok(p.unit)).map(p => ({ id: p.id, cat: p.cat, unit: p.unit || null, en: p.en, ms: p.ms, src: p.src, thumb: p.thumb, w: p.w, h: p.h }));
  const tours = (VIDEOS[propertyId] || []).filter(v => v.kind === 'room-tour' && ok(v.unit))
    .map(v => ({ id: v.id, unit: v.unit, en: v.en, ms: v.ms, poster: v.poster || null, url: 'https://youtu.be/' + v.id }));
  const cats = ['tour', 'inside', 'building', 'facilities', 'surrounding'].filter(c => c === 'tour' ? tours.length : photos.some(p => p.cat === c));
  return { categories: cats, photos, tours };
}

// Non-sensitive property content safe for anyone holding the booking link.
// Legacy content points at assets/guide/x.jpg; serve the copied web derivative that exists.
function img(rel) {
  if (typeof rel !== 'string' || !/^assets\/(guide|photos)\//.test(rel)) return rel;
  const base = rel.replace(/\.jpg$/, '');
  for (const cand of [base + '-1280.webp', rel]) if (require('./platform').get().assetExists(cand)) return cand;
  return null;
}
function mapImgs(v) {
  if (Array.isArray(v)) return v.map(mapImgs);
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = (k === 'img' || k === 'ig') ? (Array.isArray(x) ? x.map(img).filter(Boolean) : img(x)) : mapImgs(x); return o; }
  return v;
}
function contentFor(propertyId) {
  return mapImgs(rawContent(propertyId));
}
function rawContent(propertyId) {
  const c = CONTENT[propertyId];
  const pick = (k) => c[k] === undefined ? null : c[k];
  return {
    name: c.name, area: c.area, hero: img(c.hero), highlights: pick('highlights'), checkIn: c.checkIn, checkOut: c.checkOut, address: pick('address'), maps: c.maps, waze: c.waze,
    checkinSummary: pick('checkinSummary'), quickSteps: pick('quickSteps'), checkinSteps: pick('checkinSteps'),
    ehailing: pick('ehailing'), ehailingSteps: pick('ehailingSteps'), parking: pick('parking'), visitorPassInfo: pick('visitorPassInfo'),
    homeGuide: pick('homeGuide'), homeTips: pick('homeTips'), aircond: pick('aircond'), facilities: pick('facilities'), facilityNote: pick('facilityNote'), charges: pick('charges'), chargesNote: pick('chargesNote'),
    checkoutBefore: pick('checkoutBefore'), checkoutRoute: pick('checkoutRoute'), checkoutMust: pick('checkoutMust'), refuse: pick('refuse'), rules: pick('rules'), care: pick('care'), howto: pick('howto'), lockTip: pick('lockTip'),
    cards: c.units ? Object.fromEntries(Object.entries(c.units).filter(([, u]) => u.card).map(([k, u]) => [c.id + '-' + k, { card: u.card, label: u.label }])) : null,
    tutorials: (VIDEOS[propertyId] || []).filter(v => v.kind === 'tutorial').map(v => ({ id: v.id, group: v.group, mode: v.mode, en: v.en, ms: v.ms, poster: v.poster || null })),
  };
}

function nextAction(b, m, arrival, proofPending, todayMyt) {
  if (b.status === 'cancelled') return 'cancelled';
  if (b.status === 'no_show') return 'closed';
  if (b.guest_status === 'checked_out') return b.refund_status === 'awaiting_details' ? 'refund_details' : b.refund_status && !['transferred', 'zero'].includes(b.refund_status) ? 'refund_status' : 'done';
  if (!arrival || !b.rules_agreed_at) return 'arrival';
  if (m.due_sen > 0) return proofPending ? 'payment_review' : 'pay';
  if (todayMyt < b.checkin_date) return 'wait';
  if (b.guest_status === 'checked_in' || todayMyt >= b.checkout_date) return todayMyt >= b.checkout_date ? 'checkout' : 'stay';
  return 'checkin';
}
const todayMyt = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

// Every car is registered (plate, model, colour, driver): management needs it for the guardhouse and overnight parking.
function arrivalRow(db, bid) {
  const a = db.prepare('SELECT transport, eta, driver_name, plate, car_model, extra_vehicles, vehicles FROM arrivals WHERE booking_id=?').get(bid);
  if (!a) return null;
  let v = []; try { v = JSON.parse(a.vehicles || '[]'); } catch { v = []; }
  if (!v.length && a.plate) v = [{ plate: a.plate, model: a.car_model || '', colour: '', driver: a.driver_name || '' }];
  const { vehicles, ...rest } = a;
  return { ...rest, vehicles: a.transport === 'car' ? v : [] };
}
// Direct guests may pay a booking deposit first to lock the dates; the rest is due before check-in.
function payPlan(b, m) {
  if (b.source !== 'direct' || m.due_sen <= 0) return null;
  const dep = m.charges.filter(c => c.kind === 'deposit').reduce((s, c) => s + c.amount_sen, 0);
  const lock = Math.min(dep || 10000, m.due_sen);
  return { lock_sen: m.received_sen === 0 && lock < m.due_sen ? lock : null, full_sen: m.due_sen, balance_by: b.checkin_date };
}

function view(db, cfg, tok) {
  const bid = resolve(db, cfg, tok);
  const b = B.row(db, bid);
  const m = B.money(db, bid);
  const arrival = arrivalRow(db, bid);
  const proofPending = !!db.prepare("SELECT 1 FROM payment_proofs WHERE booking_id=? AND status IN ('under_review','duplicate_hold')").get(bid);
  return {
    booking: {
      ref: b.ref, property_id: b.property_id, property: b.property_name, unit_id: b.unit_id, unit: b.unit_name,
      checkin_date: b.checkin_date, checkout_date: b.checkout_date, checkin_time: b.checkin_time, checkout_time: b.checkout_time, pax: b.pax,
      guest_name: b.guest_name, is_platform: b.source !== 'direct',
      status: { booking: b.status, guest: b.guest_status, payment: m.status, access: b.access_status, refund: b.refund_status },
      rules_agreed: !!b.rules_agreed_at,
    },
    // Only what is payable to the host directly. No internal value, no OTA gross/fee/payout.
    payment: { lines: m.charges.map(c => ({ kind: c.kind, description: c.description, amount_sen: c.amount_sen })), total_sen: m.total_sen, received_sen: m.received_sen, due_sen: m.due_sen,
      credit_sen: m.credit_sen, under_review: proofPending, plan: payPlan(b, m), proofs: P.guestProofs(db, bid),
      // Host receiving details only while something is actually owed.
      receiving: m.due_sen > 0 ? (() => { const r = P.getReceiving(db, cfg, b.property_id); return { bank_name: r.bank_name, holder: r.holder, account: r.account, has_qr: !!r.qr_file_id }; })() : null },
    access: A.guestAccess(db, cfg, b),
    checkout: { items: R.CHECKLIST[b.property_id], done: b.guest_status === 'checked_out', open: b.status === 'confirmed' && todayMyt() >= b.checkin_date && b.guest_status !== 'checked_out' },
    refund: R.guestRefund(db, bid),
    visitor_qr: b.property_id === 'kajang2' && arrival && arrival.transport === 'car' ? (() => { const v = A.visitorQr(db, bid); const f = v && db.prepare('SELECT mime FROM files WHERE id=?').get(v.file_id); return { available: !!v, pdf: !!(f && /pdf/.test(f.mime)) }; })() : null,
    times: require('./times').guestTimes(db, b),
    review: require('./reviews').forGuest(db, b),
    arrival, next_action: nextAction(b, m, arrival, proofPending, todayMyt()),
    documents: docs.listForBooking(db, bid, 'guest').map(d => ({ serial: d.serial, type: d.doc_type, status: d.status, date: d.created_at.slice(0, 10), at: d.created_at })),
    content: contentFor(b.property_id), gallery: galleryFor(b.property_id, b.unit_id),
    host_whatsapp: cfg.hostWhatsApp || null,
  };
}

function saveArrival(db, cfg, tok, f) {
  const bid = resolve(db, cfg, tok);
  const b = B.row(db, bid);
  if (b.status !== 'confirmed') throw bad('This booking is not active');
  // Sutera Bay: no transport question (directions + parking info only).
  const transport = b.property_id === 'suterabay' && !f.transport ? null : f.transport;
  if (transport !== null && !['car', 'ehailing', 'other'].includes(transport)) throw bad('Choose how you are arriving');
  // Kajang: every car is registered with management (guardhouse + overnight parking), so each needs all four details.
  // Sutera Bay: paid public parking, no car details asked.
  const car = transport === 'car' && b.property_id === 'kajang2';
  let vehicles = [];
  if (car) {
    const list = Array.isArray(f.vehicles) ? f.vehicles.slice(0, 4) : [];
    if (!list.length) throw bad('Add your car details');
    const clean = (x, n) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, n);
    vehicles = list.map((v, i) => {
      const o = { plate: clean(v && v.plate, 15).toUpperCase(), model: clean(v && v.model, 40), colour: clean(v && v.colour, 20), driver: clean(v && v.driver, 80) };
      for (const [k, label] of [['plate', 'plate number'], ['model', 'model'], ['colour', 'colour'], ['driver', 'driver name']]) if (!o[k]) throw bad(`Car ${i + 1}: ${label} is required`);
      return o;
    });
    const plates = vehicles.map(v => v.plate.replace(/\s/g, ''));
    if (new Set(plates).size !== plates.length) throw bad('The same plate number is entered twice');
  }
  // Arrival time from the list: 10:00 AM at the earliest.
  const eta = f.eta === 'unsure' || !f.eta ? 'unsure' : (/^([01]\d|2[0-3]):[0-5]\d$/.test(f.eta) && f.eta >= '10:00' ? f.eta : null);
  if (eta === null) throw bad('Choose an arrival time from 10:00 AM');
  if (!f.agree_rules) throw bad('Please agree to the house rules');
  const v0 = vehicles[0];
  return tx(db, () => {
    db.prepare(`INSERT INTO arrivals (booking_id, transport, eta, driver_name, plate, car_model, extra_vehicles, vehicles, updated_at) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(booking_id) DO UPDATE SET transport=excluded.transport, eta=excluded.eta, driver_name=excluded.driver_name, plate=excluded.plate,
      car_model=excluded.car_model, extra_vehicles=excluded.extra_vehicles, vehicles=excluded.vehicles, updated_at=excluded.updated_at`)
      .run(bid, transport, eta, v0 ? v0.driver : null, v0 ? v0.plate : null, v0 ? `${v0.model} · ${v0.colour}` : null,
        Math.max(0, vehicles.length - 1), car ? JSON.stringify(vehicles) : null, now());
    if (!b.rules_agreed_at) db.prepare('UPDATE bookings SET rules_agreed_at=?, rules_version=?, updated_at=? WHERE id=?').run(now(), 'v1', now(), bid);
    audit(db, 'guest:' + b.ref, 'arrival.save', 'booking', bid, null, { transport, eta, cars: vehicles.length });
    return view(db, cfg, tok);
  });
}

module.exports = { resolve, view, saveArrival, galleryFor, contentFor, arrivalRow };
