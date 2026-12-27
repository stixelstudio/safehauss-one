'use strict';
// Guest rating after checkout (P1): stars, quick tags, optional comment, consent to quote on the SafeHauss site.
// Low ratings (1–3) become a host card on Today until the host marks them handled.
// Only reviews the guest allowed AND the host switched on may ever be shown publicly (short name only).
const { tx, id, now, bad, HttpError, audit } = require('./core');
const B = require('./bookings');

const GOOD = ['clean', 'comfy', 'wifi', 'checkin', 'host', 'location', 'value'];
const FIX = ['cleanliness', 'bathroom', 'noise', 'wifi_fix', 'parking', 'aircond', 'instructions'];
const TAGS = new Set([...GOOD, ...FIX]);

const shortName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); if (!p.length) return 'Guest'; return p[0] + (p[1] ? ' ' + p[1][0].toUpperCase() + '.' : ''); };
const row = (db, bid) => db.prepare('SELECT * FROM reviews WHERE booking_id=?').get(bid);
const pub = (r) => !r ? null : { stars: r.stars, tags: JSON.parse(r.tags || '[]'), comment: r.comment || '', consent: !!r.consent, created_at: r.created_at };

// Guest view: may rate once checked out; may change it while the host has not published it.
function forGuest(db, b) {
  const r = row(db, b.id);
  return { open: b.guest_status === 'checked_out' && !(r && r.show_on_site), mine: pub(r) };
}

function submit(db, bid, f, actor) {
  const b = B.row(db, bid);
  if (b.guest_status !== 'checked_out') throw bad('Available after checkout');
  const stars = Number(f.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw bad('Choose 1 to 5 stars');
  const tags = [...new Set((Array.isArray(f.tags) ? f.tags : []).map(String))].filter(t => TAGS.has(t)).slice(0, 7);
  const comment = String(f.comment || '').trim().slice(0, 600);
  const consent = f.consent ? 1 : 0;
  return tx(db, () => {
    const prev = row(db, bid);
    if (prev && prev.show_on_site) throw new HttpError(409, 'This rating is already shown on the site — please WhatsApp your host to change it', 'state');
    if (prev) db.prepare('UPDATE reviews SET stars=?, tags=?, comment=?, consent=?, handled_at=CASE WHEN ?<=3 THEN NULL ELSE handled_at END, updated_at=? WHERE id=?')
      .run(stars, JSON.stringify(tags), comment || null, consent, stars, now(), prev.id);
    else db.prepare('INSERT INTO reviews (id, booking_id, stars, tags, comment, consent, show_on_site, created_at, updated_at) VALUES (?,?,?,?,?,?,0,?,?)')
      .run(id('rev'), bid, stars, JSON.stringify(tags), comment || null, consent, now(), now());
    audit(db, actor, prev ? 'review.update' : 'review.create', 'booking', bid, null, { stars, tags, consent: !!consent });
    return pub(row(db, bid));
  });
}

const LIST = `SELECT r.*, b.ref, b.property_id, b.unit_id, b.checkin_date, b.checkout_date, b.source, u.name unit, p.name property, g.name guest, g.phone_e164 phone
  FROM reviews r JOIN bookings b ON b.id=r.booking_id JOIN units u ON u.id=b.unit_id JOIN properties p ON p.id=b.property_id JOIN guests g ON g.id=b.guest_id`;
const hostRow = (r) => ({ id: r.id, booking: { id: r.booking_id, ref: r.ref, property_id: r.property_id, property: r.property, unit: r.unit, checkin_date: r.checkin_date, checkout_date: r.checkout_date, source: r.source },
  guest: r.guest, phone: r.phone, short_name: shortName(r.guest), stars: r.stars, tags: JSON.parse(r.tags || '[]'), comment: r.comment || '', consent: !!r.consent,
  show_on_site: !!r.show_on_site, handled: !!r.handled_at, created_at: r.created_at });

// Host: all ratings, average per property and the most picked tags.
function list(db) {
  const rows = db.prepare(LIST + ' ORDER BY r.created_at DESC').all().map(hostRow);
  const props = {};
  for (const r of rows) {
    const p = props[r.booking.property_id] || (props[r.booking.property_id] = { property_id: r.booking.property_id, property: r.booking.property, count: 0, sum: 0, tags: {} });
    p.count++; p.sum += r.stars; for (const t of r.tags) p.tags[t] = (p.tags[t] || 0) + 1;
  }
  const summary = Object.values(props).map(p => ({ property_id: p.property_id, property: p.property, count: p.count, average: Math.round(p.sum / p.count * 10) / 10,
    top_tags: Object.entries(p.tags).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([tag, n]) => ({ tag, n })) }));
  return { summary, reviews: rows, tags: { good: GOOD, fix: FIX } };
}
// Low ratings the host has not handled yet (Today cards).
function lowOpen(db) { return db.prepare(LIST + ' WHERE r.stars<=3 AND r.handled_at IS NULL ORDER BY r.created_at').all().map(hostRow); }

function update(db, actor, rid, f) {
  const r = db.prepare('SELECT * FROM reviews WHERE id=?').get(rid);
  if (!r) throw new HttpError(404, 'Review not found');
  tx(db, () => {
    if (f.show_on_site !== undefined) {
      if (f.show_on_site && !r.consent) throw bad('The guest did not allow this review to be shown');
      db.prepare('UPDATE reviews SET show_on_site=?, updated_at=? WHERE id=?').run(f.show_on_site ? 1 : 0, now(), rid);
    }
    if (f.handled) db.prepare('UPDATE reviews SET handled_at=COALESCE(handled_at, ?) WHERE id=?').run(now(), rid);
    audit(db, actor, 'review.host_update', 'booking', r.booking_id, null, { show_on_site: f.show_on_site, handled: !!f.handled });
  });
  return list(db);
}

module.exports = { GOOD, FIX, shortName, forGuest, submit, list, lowOpen, update };
