'use strict';
// Access codes (mailbox, door, Wi-Fi password, parking bay) are stored encrypted and released to the
// guest only by policy: arrival + house rules done, nothing owed, and from the release time on
// check-in day (default 12:00 MYT) until check-out time. Host can release early (audited).
// Hiding a code after checkout does NOT change the physical lock: rotate real codes operationally.
const { tx, now, encrypt, decrypt, HttpError, bad, audit } = require('./core');
const B = require('./bookings');
const files = require('./files');

const KEYS = {
  kajang2: [
    { k: 'mailbox_id', en: 'Mailbox number', ms: 'Nombor peti surat' },
    { k: 'mailbox_pin', en: 'Mailbox PIN', ms: 'PIN peti surat' },
    { k: 'door_pin', en: 'Door PIN', ms: 'PIN pintu' },
    { k: 'parking_bay', en: 'Your parking bay (Level 5)', ms: 'Petak parking anda (Tingkat 5)' },
    { k: 'wifi_name', en: 'Wi-Fi name', ms: 'Nama Wi-Fi' },
    { k: 'wifi_password', en: 'Wi-Fi password', ms: 'Kata laluan Wi-Fi' },
  ],
  // One mailbox PIN for Room 1, Room 2 and Entire Home; the rooms use manual keys inside the mailbox.
  suterabay: [
    { k: 'mailbox_id', en: 'Mailbox number', ms: 'Nombor peti surat' },
    { k: 'mailbox_pin', en: 'Mailbox PIN', ms: 'PIN peti surat' },
  ],
};
const UNIT_SCOPE = { 'kk-room1': ['kk-room1'], 'kk-room2': ['kk-room2'], 'kk-entire': ['kk-room1', 'kk-room2'] };

function listSecrets(db, cfg, propertyId) {
  const defs = KEYS[propertyId] || [];
  const rows = db.prepare("SELECT k, unit_id, enc, updated_at FROM property_secrets WHERE property_id=? AND k<>'receiving'").all(propertyId);
  const val = (k, u) => { const r = rows.find(x => x.k === k && x.unit_id === (u || '')) || (!u && rows.find(x => x.k === k)); return r ? decrypt(cfg.appSecret, r.enc) : ''; };
  const out = [];
  for (const d of defs) {
    const units = d.perUnit ? ['kk-room1', 'kk-room2'] : [''];
    for (const u of units) out.push({ k: d.k, unit_id: u, label: d.en + (u ? ' · ' + (u === 'kk-room1' ? 'Room 1' : 'Room 2') : ''), value: val(d.k, u) });
  }
  return out;
}
function setSecrets(db, cfg, actor, propertyId, items) {
  const defs = KEYS[propertyId];
  if (!defs) throw bad('Unknown property');
  if (!Array.isArray(items)) throw bad('items required');
  return tx(db, () => {
    for (const it of items) {
      const d = defs.find(x => x.k === it.k);
      if (!d) throw bad('Unknown code: ' + it.k);
      const u = d.perUnit ? String(it.unit_id || '') : '';
      if (d.perUnit && !['kk-room1', 'kk-room2'].includes(u)) throw bad('Room required for ' + it.k);
      const v = String(it.value ?? '').trim().slice(0, 120);
      if (!d.perUnit) db.prepare("DELETE FROM property_secrets WHERE property_id=? AND k=? AND unit_id<>''").run(propertyId, it.k); // older per-room copies
      if (!v) db.prepare('DELETE FROM property_secrets WHERE property_id=? AND k=? AND unit_id=?').run(propertyId, it.k, u);
      else db.prepare(`INSERT INTO property_secrets (property_id, unit_id, k, enc, updated_at) VALUES (?,?,?,?,?)
        ON CONFLICT(property_id, k, unit_id) DO UPDATE SET enc=excluded.enc, updated_at=excluded.updated_at`).run(propertyId, u, it.k, encrypt(cfg.appSecret, v), now());
      audit(db, actor, 'secret.update', 'property', propertyId, null, { k: it.k, unit: u, set: !!v }); // never log the value
    }
    return listSecrets(db, cfg, propertyId);
  });
}

// MYT wall-clock → epoch ms
const EARLY_OPEN = '05:00'; // host-released codes show from this time on check-in day
const myt = (date, time) => Date.parse(`${date}T${time}:00+08:00`);

function state(db, b, nowMs = Date.now()) {
  const prop = db.prepare('SELECT release_time FROM properties WHERE id=?').get(b.property_id);
  // An approved early check-in opens the codes at that time.
  const releaseAt = Math.min(myt(b.checkin_date, prop.release_time || '12:00'), myt(b.checkin_date, b.checkin_time || '15:00'));
  const endAt = myt(b.checkout_date, b.checkout_time);
  if (b.status !== 'confirmed') return { status: 'revoked', reasons: ['booking_' + b.status] };
  if (b.guest_status === 'checked_out' || b.access_status === 'revoked') return { status: 'revoked', reasons: ['checked_out'] };
  if (nowMs >= endAt) return { status: 'expired', reasons: ['after_checkout'] };
  const reasons = [];
  // Host released: from 05:00 on check-in day the codes show. The RM100 deposit (any amount owed) is always needed.
  // Kajang 2 still needs the arrival form (car plate for the guardhouse); Sutera Bay skips it (owner decision 25 Dec 2026).
  const released = !!b.access_override_at;
  const arrival = db.prepare('SELECT 1 FROM arrivals WHERE booking_id=?').get(b.id);
  const needArrival = !released || b.property_id === 'kajang2';
  if (needArrival && (!arrival || !b.rules_agreed_at)) reasons.push('arrival');
  if (B.money(db, b.id).due_sen - require('./times').feeHold(db, b.id) > 0) reasons.push('payment');
  const openAt = released ? myt(b.checkin_date, EARLY_OPEN) : releaseAt;
  if (reasons.length) return { status: 'pending', reasons, release_at: new Date(openAt).toISOString(), host_released: released };
  if (nowMs >= openAt) return { status: 'released', reasons: [], release_at: new Date(openAt).toISOString(), early: released && nowMs < releaseAt, host_released: released };
  return { status: 'authorized', reasons: ['time'], release_at: new Date(openAt).toISOString(), host_released: released };
}

// What the guest actually receives. Values only when released.
function guestAccess(db, cfg, b, lang = 'en') {
  const s = state(db, b);
  const out = { status: s.status, reasons: s.reasons, release_at: s.release_at || null, items: [] };
  if (s.status !== 'released') return out;
  const units = UNIT_SCOPE[b.unit_id] || [''];
  const rows = db.prepare("SELECT k, unit_id, enc FROM property_secrets WHERE property_id=? AND k<>'receiving'").all(b.property_id);
  for (const d of KEYS[b.property_id] || []) {
    for (const u of d.perUnit ? units : ['']) {
      const r = rows.find(x => x.k === d.k && x.unit_id === u) || (!d.perUnit && rows.find(x => x.k === d.k && (x.unit_id === units[0] || !units[0])));
      if (r) out.items.push({ k: d.k, en: d.en + (u && units.length > 1 ? ' · ' + (u === 'kk-room1' ? 'Room 1' : 'Room 2') : ''), ms: d.ms + (u && units.length > 1 ? ' · ' + (u === 'kk-room1' ? 'Room 1' : 'Room 2') : ''), value: decrypt(cfg.appSecret, r.enc) });
    }
  }
  return out;
}

function override(db, actor, bookingId, reason) {
  reason = String(reason || '').trim() || 'Released by host';
  return tx(db, () => {
    const b = B.row(db, bookingId);
    if (b.status !== 'confirmed') throw bad('Booking is not active');
    db.prepare('UPDATE bookings SET access_override_at=?, access_override_by=?, version=version+1, updated_at=? WHERE id=?').run(now(), actor, now(), b.id);
    audit(db, actor, 'access.early_release', 'booking', b.id, null, null, reason);
    return state(db, B.row(db, b.id));
  });
}
function revoke(db, actor, bookingId, reason) {
  return tx(db, () => {
    const b = B.row(db, bookingId);
    db.prepare("UPDATE bookings SET access_status='revoked', access_override_at=NULL, version=version+1, updated_at=? WHERE id=?").run(now(), b.id);
    audit(db, actor, 'access.revoke', 'booking', b.id, null, null, reason || null);
    return state(db, B.row(db, b.id));
  });
}

// Kajang management-approved overnight visitor parking form (real image/PDF uploaded by host). Never generated by the app.
function setVisitorQr(db, cfg, actor, bookingId, f) {
  const b = B.row(db, bookingId);
  if (b.property_id !== 'kajang2') throw bad('The overnight parking form applies to Kajang 2 only');
  return tx(db, () => {
    const file = files.store(db, cfg, { upload: f.file, ownerKind: 'visitor_qr', ownerId: b.id, visibility: 'guest_own' });
    db.prepare('DELETE FROM visitor_qr WHERE booking_id=?').run(b.id);
    db.prepare('INSERT INTO visitor_qr (id, booking_id, file_id, plate, valid_from, valid_to, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run('vqr_' + file.id.slice(5), b.id, file.id, f.plate || null, f.valid_from || b.checkin_date, f.valid_to || b.checkout_date, actor, now());
    audit(db, actor, 'visitor_qr.upload', 'booking', b.id);
    return { ok: true };
  });
}
function visitorQr(db, bookingId) { return db.prepare('SELECT * FROM visitor_qr WHERE booking_id=?').get(bookingId) || null; }

module.exports = { KEYS, listSecrets, setSecrets, state, guestAccess, override, revoke, setVisitorQr, visitorQr };
