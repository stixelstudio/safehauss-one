'use strict';
// Checkout, refund destination, deposit position, deduction decision and refund transfer confirmation.
//
// Deposit maths (all integer sen, from the ledger, never from screenshots):
//   received  = verified deposit allocations in
//   refunded  = confirmed deposit refunds out
//   retained  = approved deductions (not voided)
//   liability = received - refunded - retained           (never < 0)
//   refund    = liability + overpayment credit still held (paid out together)
// Approval, transfer and financial close are separate steps. Zero refund → DS only (no RF, no PV).
const { tx, id, now, toSen, encrypt, decrypt, HttpError, bad, audit, isDate } = require('./core');
const B = require('./bookings');
const docs = require('./documents');
const files = require('./files');

const CHECKLIST = {
  kajang2: ['rubbish', 'towels', 'sheets', 'dishes', 'aircond_off', 'lights_off', 'belongings', 'windows_doors', 'key_returned'],
  suterabay: ['aircond_off', 'lights_off', 'rubbish', 'dishes', 'belongings', 'windows_doors', 'key_returned'],
};
const BANKS = ['Maybank', 'CIMB', 'Public Bank', 'RHB', 'Hong Leong', 'AmBank', 'Bank Islam', 'BSN', 'Bank Rakyat', 'Affin', 'Alliance', 'OCBC', 'UOB', 'HSBC', 'Standard Chartered', 'Agrobank', 'GXBank', 'Touch \'n Go eWallet', 'Other'];

// ---------- position ----------
function position(db, bookingId) {
  const sum = (sql) => db.prepare(sql).get(bookingId).s;
  const received = sum(`SELECT COALESCE(SUM(a.amount_sen),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.booking_id=? AND a.target='deposit' AND t.direction='in' AND t.reversed_by IS NULL`);
  const refunded = sum(`SELECT COALESCE(SUM(a.amount_sen),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.booking_id=? AND a.target='deposit_refund' AND t.direction='out' AND t.reversed_by IS NULL`);
  const creditIn = sum(`SELECT COALESCE(SUM(a.amount_sen),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.booking_id=? AND a.target='overpayment' AND t.direction='in' AND t.reversed_by IS NULL`);
  const creditOut = sum(`SELECT COALESCE(SUM(a.amount_sen),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.booking_id=? AND a.target='overpayment' AND t.direction='out' AND t.reversed_by IS NULL`);
  const deductions = db.prepare('SELECT id, finding_id, reason, amount_sen, evidence_file_id, approved_by, approved_at FROM deposit_deductions WHERE booking_id=? AND voided_at IS NULL ORDER BY created_at').all(bookingId);
  const retained = deductions.reduce((s, d) => s + d.amount_sen, 0);
  const liability = Math.max(0, received - refunded - retained);
  const credit = Math.max(0, creditIn - creditOut);
  const hasDepositCharge = !!db.prepare("SELECT 1 FROM charges WHERE booking_id=? AND kind='deposit' AND voided_at IS NULL").get(bookingId);
  const decided = !!db.prepare("SELECT 1 FROM audit_log WHERE entity='booking' AND entity_id=? AND action='refund.decide'").get(bookingId);
  const status = !hasDepositCharge && !received ? 'not_required' : !received ? 'pending'
    : (refunded + retained) === 0 ? 'held' : liability === 0 ? 'settled' : 'partially_settled';
  return { received_sen: received, refunded_sen: refunded, retained_sen: retained, liability_sen: liability, credit_sen: credit,
    refund_due_sen: decided ? liability + credit : null, deductions, deposit_status: status, decided };
}

// ---------- refund destination ----------
const mask = (acct) => acct ? '•••• ' + acct.slice(-4) : null;
function currentDest(db, bookingId) {
  return db.prepare('SELECT * FROM refund_destinations WHERE booking_id=? AND superseded_at IS NULL ORDER BY created_at DESC LIMIT 1').get(bookingId) || null;
}
function publicDest(d) {
  if (!d) return null;
  return { id: d.id, kind: d.kind, bank_name: d.bank_name, holder: d.holder, account_masked: d.kind === 'bank' ? mask(d.account_last4) : null, has_qr: !!d.qr_file_id, verified: !!d.verified_at, created_at: d.created_at };
}
function saveDestination(db, cfg, bookingId, f, actor) {
  if (!f || !['bank', 'duitnow_qr'].includes(f.kind)) throw bad('Choose bank transfer or DuitNow QR');
  const holder = String(f.holder || '').trim();
  if (holder.length < 2) throw bad('Account holder name is required');
  let bank = null, acctEnc = null, last4 = null, qr = null;
  if (f.kind === 'bank') {
    bank = String(f.bank_name || '').trim().slice(0, 60);
    if (!bank) throw bad('Choose your bank');
    const acct = String(f.account || '').replace(/[\s-]/g, '');
    if (!/^\d{6,20}$/.test(acct)) throw bad('Account number should be 6–20 digits');
    acctEnc = encrypt(cfg.appSecret, acct); last4 = acct.slice(-4);
  } else {
    if (!f.qr) throw bad('Upload your own DuitNow QR (to receive money)');
    qr = files.store(db, cfg, { upload: f.qr, ownerKind: 'refund_qr', ownerId: bookingId, visibility: 'internal' }).id;
    // Must not be the host's own receiving QR.
    const host = db.prepare("SELECT 1 FROM files a JOIN files b ON a.sha256=b.sha256 WHERE a.id=? AND b.owner_kind='receiving_qr'").get(qr);
    if (host) throw bad('That is the host\'s payment QR. Please upload your OWN DuitNow QR that receives money.');
  }
  const prev = currentDest(db, bookingId);
  if (prev && prev.kind === f.kind && prev.holder === holder && prev.bank_name === bank && prev.account_last4 === last4 && f.kind === 'bank' && decrypt(cfg.appSecret, prev.account_enc) === decrypt(cfg.appSecret, acctEnc)) return prev; // unchanged
  if (prev) db.prepare('UPDATE refund_destinations SET superseded_at=? WHERE id=?').run(now(), prev.id);
  const did = id('rdst');
  db.prepare('INSERT INTO refund_destinations (id, booking_id, kind, bank_name, holder, account_enc, account_last4, qr_file_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(did, bookingId, f.kind, bank, holder, acctEnc, last4, qr, now());
  audit(db, actor, prev ? 'refund_dest.change' : 'refund_dest.add', 'booking', bookingId, prev ? { kind: prev.kind, last4: prev.account_last4, verified: !!prev.verified_at } : null, { kind: f.kind, last4, holder });
  return currentDest(db, bookingId);
}

// Recompute refund_status from facts (single place).
function refreshStatus(db, bookingId) {
  const b = db.prepare('SELECT * FROM bookings WHERE id=?').get(bookingId);
  if (b.guest_status !== 'checked_out') return b.refund_status;
  const p = position(db, bookingId);
  const lastAttempt = db.prepare('SELECT status FROM refund_attempts WHERE booking_id=? ORDER BY created_at DESC LIMIT 1').get(bookingId);
  let s;
  if (!p.received_sen && !p.credit_sen && !p.refunded_sen) s = null;
  else if (b.refund_status === 'disputed' && !p.refunded_sen) s = 'disputed';
  else if (!p.decided) s = 'awaiting_inspection';
  else if (p.refund_due_sen === 0) s = lastAttempt && db.prepare("SELECT 1 FROM refund_attempts WHERE booking_id=? AND status='transferred'").get(bookingId) ? 'transferred' : 'zero';
  else {
    const d = currentDest(db, bookingId);
    if (!d) s = 'awaiting_details';
    else if (!d.verified_at) s = 'under_review';
    else s = lastAttempt && lastAttempt.status === 'failed' ? 'failed' : 'ready';
  }
  const close = s === null || s === 'zero' || s === 'transferred' ? 'closed' : 'pending';
  db.prepare('UPDATE bookings SET refund_status=?, financial_close=?, updated_at=? WHERE id=?').run(s, close, now(), bookingId);
  return s;
}

// ---------- checkout ----------
function checkout(db, cfg, bookingId, f, actor) {
  return tx(db, () => {
    const b = B.row(db, bookingId);
    if (b.status !== 'confirmed') throw bad('This booking is not active');
    if (b.guest_status === 'checked_out') return { already: true };
    const byHost = actor.startsWith('host:');
    const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    if (!byHost && today < b.checkin_date) throw bad('Checkout opens on your check-in day');
    const items = CHECKLIST[b.property_id];
    const ck = f.checklist || {};
    if (!byHost && items.some(k => ck[k] !== true)) throw bad('Please confirm every item on the checklist');
    let photo = null;
    if (f.key_photo) photo = files.store(db, cfg, { upload: f.key_photo, ownerKind: 'key_photo', ownerId: b.id, visibility: 'guest_own' }).id;
    const note = String(f.exception_note || '').trim().slice(0, 300) || null;
    if (!photo && !note) throw bad(byHost ? 'Reason is required for a manual checkout' : 'Add a photo of the key/card in the mailbox, or tell us why you cannot');
    db.prepare('INSERT INTO checkouts (booking_id, checklist_json, key_photo_file_id, exception_note, submitted_at, by_host) VALUES (?,?,?,?,?,?)')
      .run(b.id, JSON.stringify(ck), photo, note, now(), byHost ? actor : null);
    if (f.refund) saveDestination(db, cfg, b.id, f.refund, actor);
    // Physical access ends; the guest link stays for documents and refund.
    db.prepare("UPDATE bookings SET guest_status='checked_out', access_status='revoked', version=version+1, updated_at=? WHERE id=?").run(now(), b.id);
    require('./housekeeping').createTasks(db, cfg, b);
    audit(db, actor, byHost ? 'checkout.manual' : 'checkout.submit', 'booking', b.id, null, { photo: !!photo, refund_dest: !!f.refund }, note);
    refreshStatus(db, b.id);
    return { ok: true };
  });
}

// ---------- host: decide deductions ----------
function decide(db, cfg, actor, bookingId, f) {
  const rows = Array.isArray(f.deductions) ? f.deductions : [];
  return tx(db, () => {
    const b = B.row(db, bookingId);
    if (b.guest_status !== 'checked_out') throw bad('Guest has not checked out yet');
    if (!['passed', 'issues_found', 'reviewed'].includes(b.inspection_status)) throw new HttpError(409, 'Inspection is not done yet — send the housekeeping link or inspect yourself first', 'inspection');
    if (db.prepare("SELECT 1 FROM refund_attempts WHERE booking_id=? AND status='transferred'").get(b.id)) throw new HttpError(409, 'Refund already transferred — decision is final', 'state');
    const p0 = position(db, b.id);
    const available = p0.received_sen - p0.refunded_sen;
    const clean = rows.map((r, i) => {
      const amount = toSen(r.amount);
      const reason = String(r.reason || '').trim();
      if (!reason) throw bad(`Deduction ${i + 1}: reason is required`);
      if (amount <= 0) throw bad(`Deduction ${i + 1}: amount must be more than RM0`);
      let evidence = null, finding = null;
      if (r.finding_id) {
        const fnd = db.prepare('SELECT f.* FROM inspection_findings f JOIN housekeeping_tasks t ON t.id=f.task_id WHERE f.id=? AND t.booking_id=?').get(r.finding_id, b.id);
        if (!fnd) throw bad(`Deduction ${i + 1}: finding not found for this booking`);
        finding = fnd.id; evidence = fnd.evidence_file_id;
      }
      if (r.evidence) evidence = files.store(db, cfg, { upload: r.evidence, ownerKind: 'deduction_evidence', ownerId: b.id, visibility: 'guest_own' }).id;
      if (!evidence) throw bad(`Deduction ${i + 1}: attach the inspection photo or upload evidence`);
      return { reason: reason.slice(0, 200), amount, evidence, finding };
    });
    const total = clean.reduce((s, r) => s + r.amount, 0);
    if (total > available) throw new HttpError(422, `Deductions (RM${(total / 100).toFixed(2)}) exceed the deposit held (RM${(available / 100).toFixed(2)}). A refund cannot go negative — handle the excess as a separate claim.`, 'exceeds_deposit');
    // Re-deciding before transfer replaces the previous decision (history kept via voided_at + audit).
    db.prepare('UPDATE deposit_deductions SET voided_at=? WHERE booking_id=? AND voided_at IS NULL').run(now(), b.id);
    const ins = db.prepare('INSERT INTO deposit_deductions (id, booking_id, finding_id, reason, amount_sen, evidence_file_id, rules_version, approved_by, approved_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
    for (const r of clean) ins.run(id('ded'), b.id, r.finding, r.reason, r.amount, r.evidence, b.rules_version, actor, now(), now());
    db.prepare("UPDATE bookings SET inspection_status='reviewed', refund_status=CASE WHEN refund_status='disputed' THEN NULL ELSE refund_status END, version=version+1, updated_at=? WHERE id=?").run(now(), b.id);
    audit(db, actor, 'refund.decide', 'booking', b.id, null, { deductions: clean.map(r => [r.reason, r.amount]), available }, f.note || null);
    const st = refreshStatus(db, b.id);
    const p = position(db, b.id);
    if (st === 'zero') issueDS(db, cfg, b.id, null, actor);
    return { status: st, position: p };
  });
}

function verifyDestination(db, actor, bookingId) {
  return tx(db, () => {
    const d = currentDest(db, bookingId);
    if (!d) throw bad('No refund details from the guest yet');
    db.prepare('UPDATE refund_destinations SET verified_by=?, verified_at=? WHERE id=?').run(actor, now(), d.id);
    audit(db, actor, 'refund_dest.verify', 'booking', bookingId, null, { dest: d.id, kind: d.kind, last4: d.account_last4 });
    return { status: refreshStatus(db, bookingId) };
  });
}

// Host-only full details (audited every time).
function revealDestination(db, cfg, actor, bookingId) {
  const d = currentDest(db, bookingId);
  if (!d) return null;
  audit(db, actor, 'refund_dest.reveal', 'booking', bookingId, null, { dest: d.id });
  return { ...publicDest(d), account: d.account_enc ? decrypt(cfg.appSecret, d.account_enc) : null, qr_file_id: d.qr_file_id };
}

// ---------- host: confirm the manual bank transfer ----------
function confirmTransfer(db, cfg, actor, bookingId, f) {
  const bankRef = String(f.bank_ref || '').trim().slice(0, 60);
  if (!bankRef) throw bad('Bank reference of your transfer is required');
  const date = f.transferred_date || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  if (!isDate(date)) throw bad('Transfer date looks invalid');
  return tx(db, () => {
    const b = B.row(db, bookingId);
    const done = db.prepare("SELECT * FROM refund_attempts WHERE booking_id=? AND status='transferred'").get(b.id);
    if (done) return { replay: true, status: b.refund_status, transaction_id: done.transaction_id, documents: docSerials(db, done.transaction_id) };
    const st = refreshStatus(db, b.id);
    if (!['ready', 'failed'].includes(st)) throw new HttpError(409, { awaiting_inspection: 'Decide deductions first', awaiting_details: 'Waiting for the guest\'s refund details', under_review: 'Verify the recipient first (name matches in your bank app)', zero: 'Nothing to refund', disputed: 'Guest asked for a review — decide again first' }[st] || 'Refund is not ready', 'state');
    const p = position(db, b.id);
    const amount = p.refund_due_sen;
    if (amount <= 0) throw new HttpError(409, 'Nothing to refund', 'state');
    const d = currentDest(db, b.id);
    const proof = f.proof ? files.store(db, cfg, { upload: f.proof, ownerKind: 'refund_proof', ownerId: b.id, visibility: 'internal' }).id : null;
    const tid = id('txn');
    db.prepare(`INSERT INTO transactions (id, direction, category, property_id, booking_id, amount_sen, method, bank_ref, txn_date, idem_key, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(tid, 'out', 'deposit_refund', b.property_id, b.id, amount, d.kind === 'bank' ? 'bank' : 'duitnow', bankRef, date, 'refund:' + b.id + ':' + p.refunded_sen, actor, now());
    const insA = db.prepare('INSERT INTO allocations (id, transaction_id, target, booking_id, amount_sen, created_at) VALUES (?,?,?,?,?,?)');
    if (p.liability_sen) insA.run(id('alc'), tid, 'deposit_refund', b.id, p.liability_sen, now());
    if (p.credit_sen) insA.run(id('alc'), tid, 'overpayment', b.id, p.credit_sen, now());
    db.prepare('INSERT INTO refund_attempts (id, booking_id, destination_id, amount_sen, status, bank_ref, proof_file_id, transaction_id, confirmed_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(id('rfa'), b.id, d.id, amount, 'transferred', bankRef, proof, tid, actor, now(), now());
    const recipient = { kind: d.kind, bank_name: d.bank_name, holder: d.holder, account_masked: mask(d.account_last4) };
    const base = basePayload(b, actor, db);
    const transfer = { method: d.kind === 'bank' ? 'bank' : 'duitnow', bank_ref: bankRef, transferred_date: date, recipient, confirmed_by: base.actor_name };
    docs.issue(db, cfg, { type: 'RF', audience: 'guest', booking_id: b.id, transaction_id: tid, idem: 'RF:' + tid,
      payload: { ...base.p, lines: [...(p.liability_sen ? [{ description: 'Refund of security deposit', amount_sen: p.liability_sen }] : []), ...(p.credit_sen ? [{ description: 'Return of overpayment', amount_sen: p.credit_sen }] : [])], total_sen: amount, transfer } });
    issueDS(db, cfg, b.id, tid, actor, transfer);
    docs.issue(db, cfg, { type: 'PV', audience: 'internal', booking_id: b.id, transaction_id: tid, idem: 'PV:' + tid,
      payload: { ...base.p, lines: [{ description: `Deposit refund paid to ${d.holder}`, amount_sen: amount }], total_sen: amount, transfer, source: b.source } });
    db.prepare('UPDATE transactions SET voucher_doc_id=(SELECT id FROM documents WHERE idem_key=?) WHERE id=?').run('PV:' + tid, tid);
    audit(db, actor, 'refund.transferred', 'booking', b.id, null, { amount, bankRef, tid });
    const s2 = refreshStatus(db, b.id);
    return { replay: false, status: s2, transaction_id: tid, documents: docSerials(db, tid) };
  });
}
function markFailed(db, actor, bookingId, f) {
  const reason = String(f.reason || '').trim();
  if (!reason) throw bad('What happened? (e.g. account name mismatch, transfer rejected)');
  return tx(db, () => {
    const b = B.row(db, bookingId);
    if (db.prepare("SELECT 1 FROM refund_attempts WHERE booking_id=? AND status='transferred'").get(b.id)) throw new HttpError(409, 'Already transferred', 'state');
    const st = refreshStatus(db, b.id);
    if (!['ready', 'failed'].includes(st)) throw new HttpError(409, 'No transfer is pending', 'state');
    const d = currentDest(db, b.id);
    db.prepare('INSERT INTO refund_attempts (id, booking_id, destination_id, amount_sen, status, created_at, updated_at, confirmed_by) VALUES (?,?,?,?,?,?,?,?)')
      .run(id('rfa'), b.id, d.id, position(db, b.id).refund_due_sen, 'failed', now(), now(), actor);
    if (f.reverify) db.prepare('UPDATE refund_destinations SET verified_at=NULL, verified_by=NULL WHERE id=?').run(d.id);
    audit(db, actor, 'refund.failed', 'booking', b.id, null, null, reason);
    return { status: refreshStatus(db, b.id) };
  });
}
function dispute(db, bookingId, message) {
  const msg = String(message || '').trim();
  if (!msg) throw bad('Tell the host what you would like reviewed');
  return tx(db, () => {
    const b = B.row(db, bookingId);
    if (b.guest_status !== 'checked_out') throw bad('Available after checkout');
    if (db.prepare("SELECT 1 FROM refund_attempts WHERE booking_id=? AND status='transferred'").get(b.id)) throw bad('This refund is already completed — please WhatsApp your host');
    db.prepare("UPDATE bookings SET refund_status='disputed', updated_at=? WHERE id=?").run(now(), b.id);
    audit(db, 'guest:' + b.ref, 'refund.dispute', 'booking', b.id, null, null, msg.slice(0, 500));
    return { ok: true };
  });
}

// ---------- documents ----------
function basePayload(b, actor, db) {
  const n = db.prepare('SELECT name FROM host_users WHERE id=?').get(String(actor).replace(/^host:/, ''));
  return { actor_name: n ? n.name : actor, p: { booking_ref: b.ref, guest: { name: b.guest_name, phone: b.guest_phone }, property: b.property_name, unit: b.unit_name,
    stay: { checkin: b.checkin_date + ' ' + b.checkin_time, checkout: b.checkout_date + ' ' + b.checkout_time, pax: b.pax } } };
}
function issueDS(db, cfg, bookingId, tid, actor, transfer) {
  const b = B.row(db, bookingId);
  const p = position(db, bookingId);
  const base = basePayload(b, actor, db);
  const lines = [{ description: 'Security deposit received', amount_sen: p.received_sen }];
  for (const d of p.deductions) lines.push({ description: 'Deduction: ' + d.reason + (d.evidence_file_id ? ' (photo evidence on file)' : ''), amount_sen: -d.amount_sen });
  if (p.credit_sen || (transfer && db.prepare("SELECT 1 FROM allocations WHERE transaction_id=? AND target='overpayment'").get(tid))) {
    const c = p.credit_sen || db.prepare("SELECT amount_sen s FROM allocations WHERE transaction_id=? AND target='overpayment'").get(tid).s;
    lines.push({ description: 'Overpayment returned', amount_sen: c });
  }
  const refund = transfer ? db.prepare('SELECT amount_sen FROM transactions WHERE id=?').get(tid).amount_sen : 0;
  return docs.issue(db, cfg, { type: 'DS', audience: 'guest', booking_id: bookingId, transaction_id: tid, idem: 'DS:' + bookingId + ':' + (tid || 'zero'),
    payload: { ...base.p, lines, total_sen: refund, retained_sen: p.retained_sen, transfer: transfer || null,
      note: refund ? 'Refund transferred to the recipient shown (masked). Deductions are itemised above with the reason; supporting photos are available in your SafeHauss link.'
        : 'No refund is due: the deposit was fully applied to the itemised deductions above. No transfer was made. You may ask the host to review via your SafeHauss link.' } });
}
const docSerials = (db, tid) => db.prepare('SELECT serial FROM documents WHERE transaction_id=? ORDER BY doc_type').all(tid).map(r => r.serial);

// ---------- views ----------
function guestRefund(db, bookingId) {
  const b = db.prepare('SELECT guest_status, refund_status, property_id FROM bookings WHERE id=?').get(bookingId);
  const p = position(db, bookingId);
  if (p.deposit_status === 'not_required' && !p.credit_sen) return null;
  return { status: b.refund_status, received_sen: p.received_sen, credit_sen: p.credit_sen, refund_due_sen: p.refund_due_sen,
    refunded_sen: p.refunded_sen, transferred_sen: db.prepare("SELECT COALESCE(SUM(amount_sen),0) s FROM refund_attempts WHERE booking_id=? AND status='transferred'").get(bookingId).s, deposit_status: p.deposit_status,
    deductions: p.deductions.map(d => ({ reason: d.reason, amount_sen: d.amount_sen, evidence: d.evidence_file_id || null })),
    destination: publicDest(currentDest(db, bookingId)), banks: BANKS, needs_details: p.received_sen + p.credit_sen > 0 };
}
function hostRefund(db, bookingId) {
  const p = position(db, bookingId);
  const findings = db.prepare(`SELECT f.id, f.category, f.description, f.evidence_file_id, f.actor, f.created_at FROM inspection_findings f JOIN housekeeping_tasks t ON t.id=f.task_id WHERE t.booking_id=? ORDER BY f.created_at`).all(bookingId);
  const attempts = db.prepare('SELECT amount_sen, status, bank_ref, created_at FROM refund_attempts WHERE booking_id=? ORDER BY created_at').all(bookingId);
  const co = db.prepare('SELECT checklist_json, key_photo_file_id, exception_note, submitted_at, by_host FROM checkouts WHERE booking_id=?').get(bookingId);
  return { ...p, destination: publicDest(currentDest(db, bookingId)), findings, attempts, checkout: co ? { ...co, checklist: JSON.parse(co.checklist_json), checklist_json: undefined } : null };
}

module.exports = { CHECKLIST, BANKS, position, saveDestination, currentDest, publicDest, refreshStatus, checkout, decide, verifyDestination, revealDestination, confirmTransfer, markFailed, dispute, guestRefund, hostRefund };
