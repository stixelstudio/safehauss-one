'use strict';
// Guest projection: the ONLY data a guest token can read. Built from an allow-list, never
// from the booking row, so internal value / OTA gross / fees / payouts cannot leak.
const fs = require('fs');
const path = require('path');
const { ROOT, tokenHash, now, HttpError, bad, tx, audit } = require('./core');
const B = require('./bookings');
const docs = require('./documents');
const P = require('./payments');
const A = require('./access');
const R = require('./refunds');

const CONTENT = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'properties.json'), 'utf8'));
const GALLERY = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'gallery.json'), 'utf8'));
const VIDEOS = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'videos.json'), 'utf8'));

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
  const photos = all.filter(p => ok(p.unit)).map(p => ({ id: p.id, cat: p.cat, unit: p.unit || null, en: p.en, ms: p.ms, src: '/' + p.src, thumb: '/' + p.thumb, w: p.w, h: p.h }));
  const tours = (VIDEOS[propertyId] || []).filter(v => v.kind === 'room-tour' && ok(v.unit))
    .map(v => ({ id: v.id, unit: v.unit, en: v.en, ms: v.ms, poster: v.poster && '/' + v.poster, url: 'https://youtu.be/' + v.id }));
  const cats = ['tour', 'inside', 'building', 'facilities', 'surrounding'].filter(c => c === 'tour' ? tours.length : photos.some(p => p.cat === c));
  return { categories: cats, photos, tours };
}

// Non-sensitive property content safe for anyone holding the booking link.
// Legacy content points at assets/guide/x.jpg; serve the copied web derivative that exists.
function img(rel) {
  if (typeof rel !== 'string' || !/^assets\/(guide|photos)\//.test(rel)) return rel;
  const base = rel.replace(/\.jpg$/, '');
  for (const cand of [base + '-1280.webp', rel]) if (fs.existsSync(path.join(ROOT, cand))) return '/' + cand;
  return null;
}
function mapImgs(v) {
  if (Array.isArray(v)) return v.map(mapImgs);
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = (k === 'img' || k === 'ig') ? img(x) : mapImgs(x); return o; }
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
    homeGuide: pick('homeGuide'), homeTips: pick('homeTips'), aircond: pick('aircond'), facilities: pick('facilities'), facilityNote: pick('facilityNote'),
    checkoutBefore: pick('checkoutBefore'), checkoutRoute: pick('checkoutRoute'), rules: pick('rules'), care: pick('care'), lockTip: pick('lockTip'),
    tutorials: (VIDEOS[propertyId] || []).filter(v => v.kind === 'tutorial').map(v => ({ id: v.id, group: v.group, mode: v.mode, en: v.en, ms: v.ms, poster: v.poster && '/' + v.poster })),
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

function view(db, cfg, tok) {
  const bid = resolve(db, cfg, tok);
  const b = B.row(db, bid);
  const m = B.money(db, bid);
  const arrival = db.prepare('SELECT transport, eta, driver_name, plate, car_model, extra_vehicles FROM arrivals WHERE booking_id=?').get(bid) || null;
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
      credit_sen: m.credit_sen, under_review: proofPending, proofs: P.guestProofs(db, bid),
      // Host receiving details only while something is actually owed.
      receiving: m.due_sen > 0 ? (() => { const r = P.getReceiving(db, cfg, b.property_id); return { bank_name: r.bank_name, holder: r.holder, account: r.account, has_qr: !!r.qr_file_id }; })() : null },
    access: A.guestAccess(db, cfg, b),
    checkout: { items: R.CHECKLIST[b.property_id], done: b.guest_status === 'checked_out', open: b.status === 'confirmed' && todayMyt() >= b.checkin_date && b.guest_status !== 'checked_out' },
    refund: R.guestRefund(db, bid),
    visitor_qr: b.property_id === 'kajang2' && arrival && arrival.transport === 'car' ? { available: !!A.visitorQr(db, bid) } : null,
    arrival, next_action: nextAction(b, m, arrival, proofPending, todayMyt()),
    documents: docs.listForBooking(db, bid, 'guest').map(d => ({ serial: d.serial, type: d.doc_type, status: d.status, date: d.created_at.slice(0, 10) })),
    content: contentFor(b.property_id), gallery: galleryFor(b.property_id, b.unit_id),
    host_whatsapp: cfg.hostWhatsApp || null,
  };
}

function saveArrival(db, cfg, tok, f) {
  const bid = resolve(db, cfg, tok);
  const b = B.row(db, bid);
  if (b.status !== 'confirmed') throw bad('This booking is not active');
  const transport = f.transport;
  if (!['car', 'ehailing', 'other'].includes(transport)) throw bad('Choose how you are arriving');
  // Vehicle details only matter where the guardhouse needs them (Kajang visitor QR). KK: none asked.
  const car = transport === 'car' && b.property_id === 'kajang2';
  const plate = car ? String(f.plate || '').toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 15) : null;
  if (car && !plate) throw bad('Car plate number is needed for the guardhouse');
  const eta = f.eta === 'unsure' || !f.eta ? 'unsure' : (/^([01]\d|2[0-3]):[0-5]\d$/.test(f.eta) ? f.eta : null);
  if (eta === null) throw bad('Arrival time looks invalid');
  if (!f.agree_rules) throw bad('Please agree to the house rules');
  return tx(db, () => {
    db.prepare(`INSERT INTO arrivals (booking_id, transport, eta, driver_name, plate, car_model, extra_vehicles, updated_at) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(booking_id) DO UPDATE SET transport=excluded.transport, eta=excluded.eta, driver_name=excluded.driver_name, plate=excluded.plate,
      car_model=excluded.car_model, extra_vehicles=excluded.extra_vehicles, updated_at=excluded.updated_at`)
      .run(bid, transport, eta, car ? (String(f.driver_name || '').trim().slice(0, 80) || b.guest_name) : null, plate,
        car ? String(f.car_model || '').trim().slice(0, 60) || null : null, car ? Math.max(0, Math.min(3, Number(f.extra_vehicles) || 0)) : 0, now());
    if (!b.rules_agreed_at) db.prepare('UPDATE bookings SET rules_agreed_at=?, rules_version=?, updated_at=? WHERE id=?').run(now(), 'v1', now(), bid);
    audit(db, 'guest:' + b.ref, 'arrival.save', 'booking', bid, null, { transport, eta });
    return view(db, cfg, tok);
  });
}

module.exports = { resolve, view, saveArrival, galleryFor, contentFor };
