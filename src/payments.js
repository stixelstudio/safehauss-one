'use strict';
// Payment Centre. Proof upload ≠ money. Host approves once after checking the real bank credit:
// ONE transaction (money in) → allocations to charges → OR (rent/extras) + DR (deposit) for the guest
// and exactly ONE RV internally. Retries/double-clicks return the same result.
const { tx, id, now, toSen, encrypt, decrypt, HttpError, bad, audit, isDate } = require('./core');
const B = require('./bookings');
const docs = require('./documents');
const files = require('./files');

// ---------- host receiving details (per property; encrypted at rest) ----------
function getReceiving(db, cfg, propertyId) {
  const r = db.prepare("SELECT enc FROM property_secrets WHERE property_id=? AND k='receiving' AND unit_id=''").get(propertyId);
  const v = r ? JSON.parse(decrypt(cfg.appSecret, r.enc)) : {};
  return { bank_name: v.bank_name || null, holder: v.holder || null, account: v.account || null, qr_file_id: v.qr_file_id || null, verified_by: v.verified_by || null, verified_at: v.verified_at || null };
}
function setReceiving(db, cfg, actor, propertyId, f) {
  if (!db.prepare('SELECT 1 FROM properties WHERE id=?').get(propertyId)) throw bad('Unknown property');
  return tx(db, () => {
    const cur = getReceiving(db, cfg, propertyId);
    const next = { ...cur };
    for (const k of ['bank_name', 'holder', 'account']) if (f[k] !== undefined) next[k] = String(f[k]).trim().slice(0, 80) || null;
    if (next.account && !/^[0-9 -]{6,24}$/.test(next.account)) throw bad('Account number: digits only');
    if (f.qr) next.qr_file_id = files.store(db, cfg, { upload: f.qr, ownerKind: 'receiving_qr', ownerId: propertyId, visibility: 'internal' }).id;
    if (f.remove_qr) next.qr_file_id = null;
    next.verified_by = actor; next.verified_at = now(); // admin confirms this is the genuine receiving account
    db.prepare(`INSERT INTO property_secrets (property_id, unit_id, k, enc, updated_at) VALUES (?, '', 'receiving', ?, ?)
      ON CONFLICT(property_id, k, unit_id) DO UPDATE SET enc=excluded.enc, updated_at=excluded.updated_at`).run(propertyId, encrypt(cfg.appSecret, JSON.stringify(next)), now());
    audit(db, actor, 'receiving.update', 'property', propertyId, null, { bank_name: next.bank_name, holder: next.holder, account_last4: (next.account || '').slice(-4), qr: !!next.qr_file_id });
    return getReceiving(db, cfg, propertyId);
  });
}

const actorName = (db, a) => { const r = db.prepare('SELECT name FROM host_users WHERE id=?').get(String(a).replace(/^host:/, '')); return r ? r.name : a; };
// ---------- ledger helpers ----------
const RANK = { accommodation: 1, extra: 2, deposit: 3 };
function openCharges(db, bookingId) {
  return db.prepare(`SELECT c.id, c.kind, c.description, c.amount_sen,
      c.amount_sen - COALESCE((SELECT SUM(a.amount_sen) FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.charge_id=c.id AND t.reversed_by IS NULL), 0) AS open_sen
    FROM charges c WHERE c.booking_id=? AND c.voided_at IS NULL ORDER BY c.created_at`).all(bookingId)
    .sort((a, b) => RANK[a.kind] - RANK[b.kind]);
}
// Default allocation: accommodation → extras → deposit; anything above is an overpayment credit.
function planAllocation(db, bookingId, amount) {
  let left = amount; const out = [];
  for (const c of openCharges(db, bookingId)) {
    if (left <= 0) break;
    const take = Math.min(left, c.open_sen);
    if (take > 0) { out.push({ target: c.kind, charge_id: c.id, description: c.description, amount_sen: take }); left -= take; }
  }
  if (left > 0) out.push({ target: 'overpayment', charge_id: null, description: 'Overpayment (credit)', amount_sen: left });
  return out;
}
function depositHeld(db, bookingId) {
  return db.prepare(`SELECT COALESCE(SUM(CASE WHEN t.direction='in' THEN a.amount_sen ELSE -a.amount_sen END),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id
    WHERE a.booking_id=? AND a.target IN ('deposit','deposit_refund') AND t.reversed_by IS NULL`).get(bookingId).s;
}

// ---------- guest: submit proof ----------
function submitProof(db, cfg, bookingId, f) {
  const b = B.row(db, bookingId);
  if (b.status !== 'confirmed') throw bad('This booking is not active');
  const m = B.money(db, b.id);
  if (m.due_sen <= 0) throw bad('Nothing is due right now');
  const amount = toSen(f.amount);
  if (amount <= 0) throw bad('Enter the amount you transferred');
  if (f.date && !isDate(f.date)) throw bad('Transfer date looks invalid');
  const n = db.prepare('SELECT COUNT(*) n FROM payment_proofs WHERE booking_id=?').get(b.id).n;
  if (n >= 10) throw new HttpError(429, 'Too many uploads — please WhatsApp your host');
  return tx(db, () => {
    const file = files.store(db, cfg, { upload: f.file, ownerKind: 'payment_proof', ownerId: b.id, visibility: 'guest_own' });
    // Same image already submitted (this or another booking)? Hold for host review instead of trusting it.
    const dup = db.prepare(`SELECT p.id FROM payment_proofs p JOIN files fl ON fl.id=p.file_id WHERE fl.sha256=? AND p.id IS NOT NULL AND fl.id<>?`).get(file.sha256, file.id);
    const pid = id('prf');
    db.prepare(`INSERT INTO payment_proofs (id, booking_id, file_id, claimed_amount_sen, claimed_ref, claimed_date, method, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(pid, b.id, file.id, amount, f.ref ? String(f.ref).trim().slice(0, 60) : null, f.date || null, f.method === 'duitnow' ? 'duitnow' : 'bank', dup ? 'duplicate_hold' : 'under_review', now());
    audit(db, 'guest:' + b.ref, 'proof.submit', 'payment_proof', pid, null, { amount, dup: !!dup });
    return { id: pid, status: dup ? 'duplicate_hold' : 'under_review' };
  });
}

// ---------- host: review ----------
function pendingProofs(db) {
  return db.prepare(`SELECT p.*, b.ref, b.id booking_id, g.name guest, u.name unit, b.unit_id, b.checkin_date, b.source FROM payment_proofs p
    JOIN bookings b ON b.id=p.booking_id JOIN guests g ON g.id=b.guest_id JOIN units u ON u.id=b.unit_id
    WHERE p.status IN ('under_review','duplicate_hold') ORDER BY p.created_at`).all().map(p => {
    const m = B.money(db, p.booking_id);
    return { id: p.id, booking_id: p.booking_id, ref: p.ref, guest: p.guest, unit: p.unit, unit_id: p.unit_id, checkin_date: p.checkin_date,
      claimed_amount_sen: p.claimed_amount_sen, claimed_ref: p.claimed_ref, claimed_date: p.claimed_date, method: p.method, status: p.status,
      file_id: p.file_id, created_at: p.created_at, due_sen: m.due_sen, expected: openCharges(db, p.booking_id).filter(c => c.open_sen > 0).map(c => ({ description: c.description, open_sen: c.open_sen, kind: c.kind })) };
  });
}

function approve(db, cfg, actor, proofId, f) {
  const amount = toSen(f.amount);
  if (amount <= 0) throw bad('Enter the amount actually received in the bank');
  const bankRef = String(f.bank_ref || '').trim().slice(0, 60);
  if (!bankRef) throw bad('Bank reference is required (from your bank app)');
  const date = f.received_date || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  if (!isDate(date)) throw bad('Received date looks invalid');
  return tx(db, () => {
    const p = db.prepare('SELECT * FROM payment_proofs WHERE id=?').get(proofId);
    if (!p) throw new HttpError(404, 'Proof not found');
    if (p.status === 'approved') return result(db, p.booking_id, p.transaction_id, true); // idempotent replay
    if (!['under_review', 'duplicate_hold'].includes(p.status)) throw new HttpError(409, 'This proof was already ' + p.status.replace('_', ' '), 'state');
    const b = B.row(db, p.booking_id);
    const method = f.method || p.method || 'bank';
    if (db.prepare("SELECT 1 FROM transactions WHERE direction='in' AND method=? AND bank_ref=? AND reversed_by IS NULL").get(method, bankRef)) {
      throw new HttpError(409, 'This bank reference is already recorded — possible duplicate payment', 'duplicate_ref');
    }
    const tid = id('txn');
    db.prepare(`INSERT INTO transactions (id, direction, category, property_id, booking_id, amount_sen, method, bank_ref, txn_date, proof_id, idem_key, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(tid, 'in', 'guest_payment', b.property_id, b.id, amount, method, bankRef, date, p.id, 'approve:' + p.id, actor, now());
    const plan = planAllocation(db, b.id, amount);
    const insA = db.prepare('INSERT INTO allocations (id, transaction_id, target, charge_id, booking_id, amount_sen, created_at) VALUES (?,?,?,?,?,?,?)');
    for (const a of plan) insA.run(id('alc'), tid, a.target, a.charge_id, b.id, a.amount_sen, now());
    db.prepare('UPDATE payment_proofs SET status=?, reviewed_by=?, reviewed_at=?, transaction_id=? WHERE id=?').run('approved', actor, now(), tid, p.id);
    // Close any other open proofs for the same booking that this payment already covers? No — leave for host to decide.
    const base = { booking_ref: b.ref, guest: { name: b.guest_name, phone: b.guest_phone }, property: b.property_name, unit: b.unit_name,
      stay: { checkin: b.checkin_date + ' ' + b.checkin_time, checkout: b.checkout_date + ' ' + b.checkout_time, pax: b.pax },
      payment: { method, bank_ref: bankRef, received_date: date, verified_by: actorName(db, actor), transaction_amount_sen: amount } };
    const orLines = plan.filter(a => a.target === 'accommodation' || a.target === 'extra');
    const drLines = plan.filter(a => a.target === 'deposit');
    const credit = plan.filter(a => a.target === 'overpayment');
    const after = B.money(db, b.id);
    const out = {};
    if (orLines.length) out.OR = docs.issue(db, cfg, { type: 'OR', audience: 'guest', booking_id: b.id, transaction_id: tid, idem: 'OR:' + tid,
      payload: { ...base, lines: orLines.map(l => ({ description: l.description, amount_sen: l.amount_sen })), total_sen: orLines.reduce((s, l) => s + l.amount_sen, 0), balance_due_sen: after.due_sen } }).serial;
    if (drLines.length) out.DR = docs.issue(db, cfg, { type: 'DR', audience: 'guest', booking_id: b.id, transaction_id: tid, idem: 'DR:' + tid,
      payload: { ...base, lines: drLines.map(l => ({ description: 'Refundable security deposit', amount_sen: l.amount_sen })), total_sen: drLines.reduce((s, l) => s + l.amount_sen, 0),
        note: 'Held as a refundable deposit (liability). Refunded after checkout and inspection, less any itemised, evidence-based deductions.' } }).serial;
    out.RV = docs.issue(db, cfg, { type: 'RV', audience: 'internal', booking_id: b.id, transaction_id: tid, idem: 'RV:' + tid,
      payload: { ...base, allocations: plan.map(a => ({ target: a.target, description: a.description, amount_sen: a.amount_sen })), credit_sen: credit.reduce((s, l) => s + l.amount_sen, 0), source: b.source } }).serial;
    db.prepare('UPDATE transactions SET voucher_doc_id=(SELECT id FROM documents WHERE serial=?) WHERE id=?').run(out.RV, tid);
    audit(db, actor, 'payment.approve', 'transaction', tid, null, { booking: b.ref, amount, bankRef, plan: plan.map(a => [a.target, a.amount_sen]), docs: out });
    return result(db, b.id, tid, false);
  });
}
function result(db, bookingId, tid, replay) {
  const d = db.prepare('SELECT serial, doc_type FROM documents WHERE transaction_id=? ORDER BY doc_type').all(tid);
  return { transaction_id: tid, replay, documents: d.map(x => x.serial), money: B.money(db, bookingId), deposit_held_sen: depositHeld(db, bookingId) };
}

function reject(db, actor, proofId, f) {
  const kind = f.kind === 'correction' ? 'correction' : 'reject';
  const note = String(f.reason || '').trim();
  if (!note) throw bad('Tell the guest why (shown to them)');
  return tx(db, () => {
    const p = db.prepare('SELECT * FROM payment_proofs WHERE id=?').get(proofId);
    if (!p) throw new HttpError(404, 'Proof not found');
    if (!['under_review', 'duplicate_hold'].includes(p.status)) throw new HttpError(409, 'This proof was already ' + p.status.replace('_', ' '), 'state');
    db.prepare('UPDATE payment_proofs SET status=?, review_note=?, reviewed_by=?, reviewed_at=? WHERE id=?').run('rejected', (kind === 'correction' ? 'Please send a corrected proof: ' : '') + note.slice(0, 300), actor, now(), p.id);
    audit(db, actor, 'payment.' + kind, 'payment_proof', p.id, null, null, note);
    return { ok: true };
  });
}

function guestProofs(db, bookingId) {
  return db.prepare('SELECT claimed_amount_sen amount_sen, claimed_ref ref, status, review_note note, created_at FROM payment_proofs WHERE booking_id=? ORDER BY created_at DESC').all(bookingId)
    .map(p => ({ ...p, status: p.status === 'duplicate_hold' ? 'under_review' : p.status, created_at: p.created_at.slice(0, 10), at: p.created_at }));
}

module.exports = { getReceiving, setReceiving, submitProof, pendingProofs, approve, reject, guestProofs, planAllocation, depositHeld, openCharges };
