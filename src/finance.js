'use strict';
// Finance Centre: payees & agreements, OTA payouts, expenses (money out), other receipts (money in),
// owner / host settlements, reversals, bank reconciliation and period reports.
//
// Principles: one bank movement = one transaction row = one voucher (RV in / PV out).
// Platform fees withheld from a payout are NOT bank cash out. Deposits are liabilities, not income.
// A PV exists only after money actually left the bank. Nothing here assumes rates: agreements are entered by the owner.
const { tx, id, now, toSen, encrypt, decrypt, HttpError, bad, audit, isDate } = require('./core');
const docs = require('./documents');
const files = require('./files');

const OUT_CATS = {
  owner_payment: 'Property owner payment', host_commission: 'Host / operator commission', housekeeping: 'Housekeeping / turnover cleaning',
  laundry: 'Laundry / linen', toiletries: 'Guest toiletries', kitchen: 'Kitchen consumables', cleaning_fragrance: 'Cleaning supplies / fragrance',
  maintenance: 'Maintenance / service', building_fees: 'Building maintenance fee / JMB / sewerage', utilities: 'Utilities / internet / subscriptions', equipment: 'Linen / equipment replacement',
  transport: 'Transport / logistics', marketing_admin: 'Marketing / admin', other: 'Other expense',
};
const EXPENSE_CATS = Object.keys(OUT_CATS).filter(k => !['owner_payment', 'host_commission'].includes(k));
const IN_CATS = { supplier_refund: 'Supplier refund', other_receipt: 'Other receipt' };
const PAYEE_KINDS = ['owner', 'host', 'cleaner', 'laundry', 'supplier', 'other'];
const BASES = {
  owner_per_night: 'Owner — RM per night stayed (less cleaning per booking)', host_components: 'Host — commission per night + cleaning per stay + laundry when washed', owner_fixed_monthly: 'Owner — fixed rental per month', owner_share: 'Owner — % share of revenue',
  host_per_booking: 'Host — fixed per completed booking', host_fixed_monthly: 'Host — fixed per month', host_share: 'Host — % of revenue', host_residual: 'Host — allowance: balance after owner share & costs',
};
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const actorName = (db, a) => { const r = db.prepare('SELECT name FROM host_users WHERE id=?').get(String(a).replace(/^host:/, '')); return r ? r.name : a; };
const propName = (db, pid) => pid ? (db.prepare('SELECT name FROM properties WHERE id=?').get(pid) || {}).name || pid : 'Shared (split)';
const methodOk = (m) => ['bank', 'duitnow', 'cash', 'card', 'ewallet'].includes(m) ? m : 'bank';
function needDate(d, label) { if (!isDate(d)) throw bad(`${label} is required (YYYY-MM-DD)`); return d; }
function dupRef(db, direction, method, ref) {
  if (ref && db.prepare('SELECT 1 FROM transactions WHERE direction=? AND method=? AND bank_ref=? AND reversed_by IS NULL').get(direction, method, ref))
    throw new HttpError(409, 'This bank reference is already recorded — possible duplicate', 'duplicate_ref');
}
function insertTxn(db, t) {
  const tid = id('txn');
  db.prepare(`INSERT INTO transactions (id, direction, category, property_id, booking_id, payee_id, amount_sen, method, bank_ref, txn_date, idem_key, note, link_kind, link_id, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(tid, t.direction, t.category, t.property_id || null, t.booking_id || null, t.payee_id || null, t.amount_sen, methodOk(t.method), t.bank_ref || null,
    t.date, t.idem || null, t.note || null, t.link_kind || null, t.link_id || null, t.actor, now());
  return tid;
}
const setVoucher = (db, tid, serial) => db.prepare('UPDATE transactions SET voucher_doc_id=(SELECT id FROM documents WHERE serial=?) WHERE id=?').run(serial, tid);

// ---------------- payees & agreements ----------------
function listPayees(db) {
  return db.prepare('SELECT id, kind, name, contact, bank_last4, created_at FROM payees WHERE archived_at IS NULL ORDER BY kind, name').all().map(p => ({ ...p, bank_masked: p.bank_last4 ? '•••• ' + p.bank_last4 : null }));
}
function savePayee(db, cfg, actor, f) {
  const kind = f.kind; if (!PAYEE_KINDS.includes(kind)) throw bad('Choose the payee type');
  const name = String(f.name || '').trim(); if (name.length < 2) throw bad('Payee name is required');
  return tx(db, () => {
    let bankEnc = null, last4 = null;
    if (f.account) {
      const acct = String(f.account).replace(/[\s-]/g, '');
      if (!/^\d{6,20}$/.test(acct)) throw bad('Account number should be 6–20 digits');
      bankEnc = encrypt(cfg.appSecret, JSON.stringify({ bank_name: String(f.bank_name || '').trim(), holder: String(f.holder || name).trim(), account: acct })); last4 = acct.slice(-4);
    }
    if (f.id) {
      const cur = db.prepare('SELECT * FROM payees WHERE id=?').get(f.id); if (!cur) throw new HttpError(404, 'Payee not found');
      db.prepare('UPDATE payees SET kind=?, name=?, contact=?, bank_enc=COALESCE(?, bank_enc), bank_last4=COALESCE(?, bank_last4) WHERE id=?').run(kind, name, f.contact || null, bankEnc, last4, f.id);
      audit(db, actor, 'payee.update', 'payee', f.id, { name: cur.name, last4: cur.bank_last4 }, { name, last4: last4 || cur.bank_last4 });
      return { id: f.id };
    }
    const pid = id('pye');
    db.prepare('INSERT INTO payees (id, kind, name, bank_enc, bank_last4, contact, created_at) VALUES (?,?,?,?,?,?,?)').run(pid, kind, name, bankEnc, last4, f.contact || null, now());
    audit(db, actor, 'payee.add', 'payee', pid, null, { kind, name, last4 });
    return { id: pid };
  });
}
function revealPayee(db, cfg, actor, pid) {
  const p = db.prepare('SELECT bank_enc FROM payees WHERE id=?').get(pid); if (!p) throw new HttpError(404, 'Payee not found');
  audit(db, actor, 'payee.reveal', 'payee', pid);
  return p.bank_enc ? JSON.parse(decrypt(cfg.appSecret, p.bank_enc)) : {};
}
function listAgreements(db) {
  return db.prepare('SELECT a.*, p.name payee, p.kind payee_kind FROM agreements a JOIN payees p ON p.id=a.payee_id ORDER BY a.property_id, p.name').all()
    .map(a => ({ ...a, params: JSON.parse(a.params_json), params_json: undefined, label: BASES[a.basis] }));
}
function saveAgreement(db, cfg, actor, f) {
  const payee = db.prepare('SELECT * FROM payees WHERE id=?').get(String(f.payee_id ?? '')); if (!payee) throw bad('Choose the payee');
  if (!db.prepare('SELECT 1 FROM properties WHERE id=?').get(f.property_id)) throw bad('Choose the property');
  if (!BASES[f.basis]) throw bad('Choose the agreement basis');
  if (f.basis.startsWith('owner') && payee.kind !== 'owner') throw bad('Owner agreements are for owner payees');
  if (f.basis.startsWith('host') && payee.kind !== 'host') throw bad('Host agreements are for host payees');
  const params = {};
  if (/fixed|per_booking|per_night/.test(f.basis)) { params.amount_sen = toSen(f.amount); if (params.amount_sen <= 0) throw bad('Amount is required'); }
  if (f.basis === 'owner_per_night') {
    params.cleaning_sen = f.cleaning ? toSen(f.cleaning) : 0; if (params.cleaning_sen < 0 || params.cleaning_sen >= params.amount_sen) throw bad('Cleaning must be less than the nightly amount');
    // optional different rate per unit (e.g. Sutera Bay Room 1 / Room 2 / Entire Home)
    const ur = {}; for (const [u, v] of Object.entries(f.unit_rates || {})) { if (v === '' || v == null) continue;
      if (!db.prepare('SELECT 1 FROM units WHERE id=? AND property_id=?').get(u, f.property_id)) throw bad('Unknown unit ' + u);
      const sen = toSen(v); if (sen <= 0) throw bad('Unit rate must be more than 0'); ur[u] = sen; }
    if (Object.keys(ur).length) params.unit_rates = ur;
    if (Array.isArray(f.deduct_cats)) { if (f.deduct_cats.some(c => !EXPENSE_CATS.includes(c))) throw bad('Unknown cost category'); params.deduct_cats = f.deduct_cats; }
  }
  if (f.basis === 'host_components') {
    params.commission_sen = f.commission ? toSen(f.commission) : 0;
    params.laundry_sen = f.laundry ? toSen(f.laundry) : 0;
    const cl = {}; for (const [u, v] of Object.entries(f.cleaning_rates || {})) { if (v === '' || v == null) continue;
      if (!db.prepare('SELECT 1 FROM units WHERE id=? AND property_id=?').get(u, f.property_id)) throw bad('Unknown unit ' + u);
      const sen = toSen(v); if (sen < 0) throw bad('Cleaning must be 0 or more'); cl[u] = sen; }
    params.cleaning = cl;
    if (params.commission_sen < 0 || params.laundry_sen < 0) throw bad('Amounts must be 0 or more');
    if (!params.commission_sen && !params.laundry_sen && !Object.values(cl).some(Boolean)) throw bad('Enter at least one amount');
  }
  if (/share/.test(f.basis)) {
    params.pct = Number(f.pct); if (!(params.pct > 0 && params.pct <= 100)) throw bad('Percentage must be between 0 and 100');
    params.base = ['gross', 'net_of_platform_fees', 'net_after_costs'].includes(f.base) ? f.base : null; if (!params.base) throw bad('Choose what the percentage is applied to');
  }
  const from = needDate(f.effective_from, 'Effective from');
  if (f.effective_to && (!isDate(f.effective_to) || f.effective_to < from)) throw bad('Effective-to must be after effective-from');
  return tx(db, () => {
    const kindPrefix = f.basis.split('_')[0];
    const overlap = db.prepare(`SELECT 1 FROM agreements WHERE payee_id=? AND property_id=? AND basis LIKE ? AND effective_from<=COALESCE(?, '9999-12-31') AND COALESCE(effective_to,'9999-12-31')>=?`)
      .get(f.payee_id, f.property_id, kindPrefix + '%', f.effective_to || null, from);
    if (overlap) throw new HttpError(409, 'This payee already has an agreement for this property in that period — end it first', 'overlap');
    const file = f.file ? files.store(db, cfg, { upload: f.file, ownerKind: 'agreement', ownerId: f.payee_id, visibility: 'internal' }).id : null;
    const aid = id('agr');
    db.prepare('INSERT INTO agreements (id, payee_id, property_id, basis, params_json, effective_from, effective_to, file_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(aid, f.payee_id, f.property_id, f.basis, JSON.stringify(params), from, f.effective_to || null, file, now());
    audit(db, actor, 'agreement.add', 'agreement', aid, null, { basis: f.basis, params, from, to: f.effective_to });
    return { id: aid };
  });
}
function endAgreement(db, actor, aid, to) {
  needDate(to, 'End date');
  const a = db.prepare('SELECT * FROM agreements WHERE id=?').get(aid); if (!a) throw new HttpError(404, 'Agreement not found');
  if (to < a.effective_from) throw bad('End date is before the start');
  db.prepare('UPDATE agreements SET effective_to=? WHERE id=?').run(to, aid);
  audit(db, actor, 'agreement.end', 'agreement', aid, { to: a.effective_to }, { to });
  return { ok: true };
}

// ---------------- OTA payouts ----------------
// Expected payout: lines per booking with gross / fee / adjustment → net. Receipt: actual bank credit.
function createPayout(db, cfg, actor, f) {
  if (!['airbnb', 'agoda'].includes(f.platform)) throw bad('Platform must be Airbnb or Agoda');
  const ref = String(f.payout_ref || '').trim(); if (!ref) throw bad('Payout reference is required (from the platform statement)');
  const lines = Array.isArray(f.lines) ? f.lines : []; if (!lines.length) throw bad('Add at least one booking line');
  return tx(db, () => {
    if (db.prepare('SELECT 1 FROM ota_payouts WHERE platform=? AND payout_ref=?').get(f.platform, ref)) throw new HttpError(409, 'This payout reference already exists', 'duplicate_payout');
    const clean = lines.map((l, i) => {
      const b = l.booking_id ? db.prepare('SELECT id, source, ref FROM bookings WHERE id=? OR ref=?').get(l.booking_id, l.booking_id) : null;
      if (l.booking_id && !b) throw bad(`Line ${i + 1}: booking not found`);
      if (b && b.source !== f.platform) throw bad(`Line ${i + 1}: ${b.ref} is not a ${f.platform} booking`);
      const gross = toSen(l.gross), fee = toSen(l.fee || 0), adj = Math.round(Number(l.adjust || 0) * 100);
      if (gross <= 0) throw bad(`Line ${i + 1}: gross is required`);
      if (fee < 0 || fee > gross) throw bad(`Line ${i + 1}: fee looks wrong`);
      if (b && db.prepare('SELECT 1 FROM ota_payout_lines l JOIN ota_payouts p ON p.id=l.payout_id WHERE l.booking_id=?').get(b.id)) throw new HttpError(409, `Line ${i + 1}: ${b.ref} is already in another payout`, 'duplicate_line');
      return { booking_id: b ? b.id : null, gross, fee, adj, net: gross - fee + adj };
    });
    const expected = clean.reduce((s, l) => s + l.net, 0);
    const file = f.statement ? files.store(db, cfg, { upload: f.statement, ownerKind: 'payout_statement', ownerId: ref, visibility: 'internal' }).id : null;
    const pid = id('pay');
    db.prepare('INSERT INTO ota_payouts (id, platform, payout_ref, payout_date, expected_net_sen, received_sen, status, statement_file_id, note, created_at) VALUES (?,?,?,?,?,0,?,?,?,?)')
      .run(pid, f.platform, ref, f.payout_date || null, expected, 'expected', file, f.note || null, now());
    const ins = db.prepare('INSERT INTO ota_payout_lines (id, payout_id, booking_id, gross_sen, fee_sen, adjust_sen, net_sen) VALUES (?,?,?,?,?,?,?)');
    for (const l of clean) ins.run(id('pln'), pid, l.booking_id, l.gross, l.fee, l.adj, l.net);
    audit(db, actor, 'payout.expect', 'ota_payout', pid, null, { platform: f.platform, ref, expected, lines: clean.length });
    return payout(db, pid);
  });
}
function receivePayout(db, cfg, actor, pid, f) {
  const amount = toSen(f.amount); if (amount <= 0) throw bad('Enter the amount actually credited by the bank');
  const bankRef = String(f.bank_ref || '').trim(); if (!bankRef) throw bad('Bank reference is required');
  const date = needDate(f.received_date || today(), 'Received date');
  return tx(db, () => {
    const p = db.prepare('SELECT * FROM ota_payouts WHERE id=?').get(pid); if (!p) throw new HttpError(404, 'Payout not found');
    if (['received', 'reconciled'].includes(p.status)) throw new HttpError(409, 'This payout is already fully received', 'state');
    dupRef(db, 'in', 'bank', bankRef);
    const tid = insertTxn(db, { direction: 'in', category: 'ota_payout', amount_sen: amount, method: 'bank', bank_ref: bankRef, date, link_kind: 'ota_payout', link_id: p.id, idem: 'payout:' + p.id + ':' + bankRef, actor, note: p.platform + ' ' + p.payout_ref });
    // Settles the OTA receivable (not new revenue). Allocate in line order against what is still open.
    let left = amount;
    const lines = db.prepare('SELECT * FROM ota_payout_lines WHERE payout_id=? ORDER BY rowid').all(p.id);
    const got = (lid) => db.prepare(`SELECT COALESCE(SUM(a.amount_sen),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.target='ota_receivable' AND a.charge_id=? AND t.reversed_by IS NULL`).get(lid).s;
    for (const l of lines) {
      const open = l.net_sen - got(l.id); if (open <= 0 || left <= 0) continue;
      const take = Math.min(open, left);
      db.prepare('INSERT INTO allocations (id, transaction_id, target, charge_id, booking_id, amount_sen, created_at) VALUES (?,?,?,?,?,?,?)').run(id('alc'), tid, 'ota_receivable', l.id, l.booking_id, take, now());
      left -= take;
    }
    if (left > 0) db.prepare('INSERT INTO allocations (id, transaction_id, target, amount_sen, created_at) VALUES (?,?,?,?,?)').run(id('alc'), tid, 'other', left, now());
    const received = p.received_sen + amount;
    const status = received === p.expected_net_sen ? 'received' : received < p.expected_net_sen ? 'partial' : 'unmatched';
    const hold = status === 'unmatched' ? `Bank credit RM${(received / 100).toFixed(2)} is more than expected RM${(p.expected_net_sen / 100).toFixed(2)}` : null;
    db.prepare('UPDATE ota_payouts SET received_sen=?, received_date=?, bank_ref=COALESCE(bank_ref, ?), status=?, transaction_id=COALESCE(transaction_id, ?), hold_reason=? WHERE id=?')
      .run(received, date, bankRef, status, tid, hold, p.id);
    const rv = docs.issue(db, cfg, { type: 'RV', audience: 'internal', transaction_id: tid, idem: 'RV:' + tid, payload: {
      to: { name: p.platform === 'airbnb' ? 'Airbnb payout' : 'Agoda payout' }, title_note: `Platform payout ${p.payout_ref}`,
      // Each line = the part of THIS bank credit applied to that booking (lines always add up to the total).
      lines: [...lines.map(l => ({ l, a: db.prepare('SELECT COALESCE(SUM(amount_sen),0) s FROM allocations WHERE transaction_id=? AND charge_id=?').get(tid, l.id).s })).filter(x => x.a > 0).map(({ l, a }) => ({
        description: `${l.booking_id ? (db.prepare('SELECT ref FROM bookings WHERE id=?').get(l.booking_id) || {}).ref : 'Unlinked'} — gross RM${(l.gross_sen / 100).toFixed(2)}, platform fee RM${(l.fee_sen / 100).toFixed(2)}${l.adjust_sen ? ', adj RM' + (l.adjust_sen / 100).toFixed(2) : ''}, net RM${(l.net_sen / 100).toFixed(2)}${a < l.net_sen ? ' (part received)' : ''}`, amount_sen: a })),
        ...(left > 0 ? [{ description: 'Received above the expected payout — held for review', amount_sen: left }] : [])],
      total_sen: amount, payment: { method: 'bank', bank_ref: bankRef, received_date: date, verified_by: actorName(db, actor), transaction_amount_sen: amount },
      note: `Bank credit of RM${(amount / 100).toFixed(2)} settles the platform receivable. Platform fees were withheld by the platform and are not a separate bank payment.${status !== 'received' ? ' Status: ' + status.toUpperCase() + ' — expected RM' + (p.expected_net_sen / 100).toFixed(2) + '.' : ''}` } });
    setVoucher(db, tid, rv.serial);
    audit(db, actor, 'payout.receive', 'ota_payout', p.id, null, { amount, bankRef, status });
    return { ...payout(db, p.id), rv: rv.serial };
  });
}
// Difference between expected and received → explicit adjustment with a reason, never a silent match.
function resolvePayout(db, actor, pid, f) {
  const note = String(f.reason || '').trim(); if (!note) throw bad('Explain the difference (e.g. platform adjustment, currency rounding, resolution centre)');
  return tx(db, () => {
    const p = db.prepare('SELECT * FROM ota_payouts WHERE id=?').get(pid); if (!p) throw new HttpError(404, 'Payout not found');
    if (!['partial', 'unmatched'].includes(p.status)) throw new HttpError(409, 'Nothing to resolve', 'state');
    if (!p.received_sen) throw new HttpError(409, 'No bank credit recorded yet', 'state');
    const diff = p.received_sen - p.expected_net_sen;
    // Record the adjustment on an unlinked line so gross - fee + adj = what the bank actually paid.
    db.prepare('INSERT INTO ota_payout_lines (id, payout_id, booking_id, gross_sen, fee_sen, adjust_sen, net_sen) VALUES (?,?,?,?,?,?,?)').run(id('pln'), p.id, null, 0, 0, diff, diff);
    db.prepare("UPDATE ota_payouts SET expected_net_sen=?, status='reconciled', resolved_note=?, hold_reason=NULL WHERE id=?").run(p.received_sen, note, p.id);
    audit(db, actor, 'payout.resolve', 'ota_payout', p.id, { expected: p.expected_net_sen }, { received: p.received_sen, diff }, note);
    return payout(db, p.id);
  });
}
function payout(db, pid) {
  const p = db.prepare('SELECT * FROM ota_payouts WHERE id=?').get(pid);
  const lines = db.prepare('SELECT l.*, b.ref FROM ota_payout_lines l LEFT JOIN bookings b ON b.id=l.booking_id WHERE l.payout_id=? ORDER BY l.rowid').all(pid);
  return { ...p, lines, gross_sen: lines.reduce((s, l) => s + l.gross_sen, 0), fee_sen: lines.reduce((s, l) => s + l.fee_sen, 0), difference_sen: (p.received_sen || 0) - p.expected_net_sen };
}
function listPayouts(db) { return db.prepare('SELECT id FROM ota_payouts ORDER BY created_at DESC').all().map(r => payout(db, r.id)); }
// OTA bookings that have checked out (or stay ended) but are in no payout yet.
function otaExpected(db) {
  return db.prepare(`SELECT b.id, b.ref, b.source, b.property_id, b.checkout_date, g.name guest, b.internal_value_sen FROM bookings b JOIN guests g ON g.id=b.guest_id
    WHERE b.source IN ('airbnb','agoda') AND b.status IN ('confirmed','completed') AND NOT EXISTS (SELECT 1 FROM ota_payout_lines l WHERE l.booking_id=b.id) ORDER BY b.checkout_date`).all();
}

// ---------------- monthly bills (recurring costs) ----------------
// A template per bill (e.g. Kajang 2 maintenance RM165, Indah Water RM16; Sutera Bay JMB RM673, electricity varies).
// Each month that has no expense yet shows as due; adding it creates a normal payable expense (one per bill per month).
const ym = (d) => d.slice(0, 7);
const nextMonth = (m) => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; };
function saveRecurring(db, actor, f) {
  if (!EXPENSE_CATS.includes(f.category)) throw bad('Choose a category');
  if (!db.prepare('SELECT 1 FROM properties WHERE id=?').get(f.property_id)) throw bad('Choose the property');
  const desc = String(f.description || '').trim(); if (desc.length < 2) throw bad('Name the bill');
  const amount = f.amount === '' || f.amount == null ? null : toSen(f.amount); if (amount !== null && amount <= 0) throw bad('Amount must be more than 0, or leave it empty if it changes every month');
  const start = String(f.start_month || ym(today())); if (!/^\d{4}-\d{2}$/.test(start)) throw bad('Start month is YYYY-MM');
  return tx(db, () => {
    if (f.id) {
      if (!db.prepare('SELECT 1 FROM recurring_costs WHERE id=?').get(f.id)) throw new HttpError(404, 'Bill not found');
      db.prepare('UPDATE recurring_costs SET property_id=?, category=?, description=?, amount_sen=?, start_month=?, active=? WHERE id=?').run(f.property_id, f.category, desc, amount, start, f.active === false ? 0 : 1, f.id);
      audit(db, actor, 'recurring.update', 'recurring', f.id, null, { desc, amount, active: f.active !== false }); return { id: f.id };
    }
    const rid = id('rcc');
    db.prepare('INSERT INTO recurring_costs (id, property_id, category, description, amount_sen, start_month, active, created_at) VALUES (?,?,?,?,?,?,1,?)').run(rid, f.property_id, f.category, desc, amount, start, now());
    audit(db, actor, 'recurring.add', 'recurring', rid, null, { desc, amount, start }); return { id: rid };
  });
}
function listRecurring(db) {
  const cur = ym(today());
  return db.prepare('SELECT * FROM recurring_costs ORDER BY active DESC, property_id, description').all().map(r => {
    const due = [];
    if (r.active) for (let m = r.start_month; m <= cur; m = nextMonth(m)) if (!db.prepare('SELECT 1 FROM expenses WHERE recurring_key=?').get(r.id + ':' + m)) due.push(m);
    return { ...r, category_label: OUT_CATS[r.category], varies: r.amount_sen == null, due };
  });
}
function postRecurring(db, cfg, actor, rid, f) {
  const r = db.prepare('SELECT * FROM recurring_costs WHERE id=?').get(rid); if (!r) throw new HttpError(404, 'Bill not found');
  const m = String(f.month || ym(today())); if (!/^\d{4}-\d{2}$/.test(m) || m < r.start_month || m > ym(today())) throw bad('Choose a month from ' + r.start_month + ' to this month');
  const amount = f.amount != null && f.amount !== '' ? toSen(f.amount) : r.amount_sen; if (!amount || amount <= 0) throw bad('Enter this month\'s bill amount');
  return tx(db, () => {
    if (db.prepare('SELECT 1 FROM expenses WHERE recurring_key=?').get(rid + ':' + m)) throw new HttpError(409, 'This bill is already added for ' + m, 'duplicate');
    const e = createExpense(db, cfg, actor, { property_id: r.property_id, category: r.category, description: `${r.description} · ${m}`, amount: amount / 100, incurred_date: m + '-01', confirm_duplicate: true, file: f.file, pay: f.pay });
    db.prepare('UPDATE expenses SET recurring_key=? WHERE id=?').run(rid + ':' + m, e.id);
    return e;
  });
}

// ---------------- expenses (money out) ----------------
function createExpense(db, cfg, actor, f) {
  if (!EXPENSE_CATS.includes(f.category)) throw bad('Choose a category');
  const desc = String(f.description || '').trim(); if (desc.length < 2) throw bad('Describe what was bought or paid for');
  const amount = toSen(f.amount); if (amount <= 0) throw bad('Amount is required');
  const date = needDate(f.incurred_date || today(), 'Date');
  let splits = null;
  if (Array.isArray(f.split) && f.split.length) {
    splits = f.split.map(x => ({ property_id: x.property_id, amount_sen: toSen(x.amount) }));
    if (splits.some(x => !db.prepare('SELECT 1 FROM properties WHERE id=?').get(x.property_id) || x.amount_sen <= 0)) throw bad('Split: choose property and amount for each part');
    if (splits.reduce((s, x) => s + x.amount_sen, 0) !== amount) throw bad('Split parts must add up to the total');
  } else if (!db.prepare('SELECT 1 FROM properties WHERE id=?').get(f.property_id)) throw bad('Choose the property (or split across properties)');
  return tx(db, () => {
    let payee = f.payee_id || null;
    if (!payee && f.payee_name) payee = savePayee(db, cfg, actor, { kind: f.payee_kind || 'supplier', name: f.payee_name }).id;
    if (!f.confirm_duplicate) {
      const dup = db.prepare("SELECT id FROM expenses WHERE status<>'void' AND amount_sen=? AND incurred_date=? AND category=? AND COALESCE(payee_id,'')=COALESCE(?, '')").get(amount, date, f.category, payee);
      if (dup) throw new HttpError(409, 'An expense with the same amount, date, category and payee already exists. Save anyway only if it is a separate purchase.', 'possible_duplicate');
    }
    const doc = f.file ? files.store(db, cfg, { upload: f.file, ownerKind: 'supplier_doc', ownerId: null, visibility: 'internal' }).id : null;
    const eid = id('exp');
    db.prepare(`INSERT INTO expenses (id, property_id, category, payee_id, description, amount_sen, incurred_date, status, is_asset, supplier_doc_file_id, note, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,'payable',?,?,?,?,?)`).run(eid, splits ? null : f.property_id, f.category, payee, desc.slice(0, 200), amount, date, f.is_asset ? 1 : 0, doc, f.note || null, actor, now());
    if (splits) for (const x of splits) db.prepare('INSERT INTO expense_splits (expense_id, property_id, amount_sen) VALUES (?,?,?)').run(eid, x.property_id, x.amount_sen);
    if (f.is_asset) db.prepare('INSERT INTO assets_register (id, property_id, name, class, purchase_date, cost_sen, expense_id, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(id('ast'), splits ? splits[0].property_id : f.property_id, desc.slice(0, 120), f.asset_class || null, date, amount, eid, 'Flagged for accountant review (depreciation policy not set)', now());
    audit(db, actor, 'expense.add', 'expense', eid, null, { category: f.category, amount, date, split: !!splits });
    if (f.pay) payExpense(db, cfg, actor, eid, f.pay, true);
    return expense(db, eid);
  });
}
function payExpense(db, cfg, actor, eid, f, inTx) {
  const run = () => {
    const e = db.prepare('SELECT * FROM expenses WHERE id=?').get(eid); if (!e) throw new HttpError(404, 'Expense not found');
    if (e.status === 'paid') return expense(db, eid);
    if (e.status === 'void') throw new HttpError(409, 'Expense is void', 'state');
    const method = methodOk(f.method), ref = String(f.bank_ref || '').trim();
    if (method !== 'cash' && !ref) throw bad('Payment reference is required');
    const date = needDate(f.paid_date || today(), 'Paid date');
    let doc = e.supplier_doc_file_id;
    if (f.file) { doc = files.store(db, cfg, { upload: f.file, ownerKind: 'supplier_doc', ownerId: eid, visibility: 'internal' }).id; db.prepare('UPDATE expenses SET supplier_doc_file_id=? WHERE id=?').run(doc, eid); }
    if (!doc) throw bad('Upload the actual receipt or invoice before marking paid');
    if (ref) dupRef(db, 'out', method, ref);
    const tid = insertTxn(db, { direction: 'out', category: e.category, property_id: e.property_id, payee_id: e.payee_id, amount_sen: e.amount_sen, method, bank_ref: ref || null, date, link_kind: 'expense', link_id: e.id, idem: 'expense:' + e.id + ':' + db.prepare("SELECT COUNT(*) n FROM transactions WHERE link_kind='expense' AND link_id=?").get(e.id).n, actor });
    db.prepare('INSERT INTO allocations (id, transaction_id, target, amount_sen, created_at) VALUES (?,?,?,?,?)').run(id('alc'), tid, 'expense', e.amount_sen, now());
    db.prepare("UPDATE expenses SET status='paid', transaction_id=? WHERE id=?").run(tid, e.id);
    const payee = e.payee_id ? db.prepare('SELECT name FROM payees WHERE id=?').get(e.payee_id) : null;
    const splits = db.prepare('SELECT property_id, amount_sen FROM expense_splits WHERE expense_id=?').all(e.id);
    const pv = docs.issue(db, cfg, { type: 'PV', audience: 'internal', transaction_id: tid, idem: 'PV:' + tid, payload: {
      to: { name: payee ? payee.name : 'Supplier (not named)' }, title_note: OUT_CATS[e.category],
      lines: splits.length ? splits.map(x => ({ description: `${e.description} — ${propName(db, x.property_id)}`, amount_sen: x.amount_sen })) : [{ description: `${e.description} — ${propName(db, e.property_id)}`, amount_sen: e.amount_sen }],
      total_sen: e.amount_sen, transfer: { method, bank_ref: ref || '(cash)', transferred_date: date, recipient: { holder: payee ? payee.name : '' }, confirmed_by: actorName(db, actor) },
      note: 'Supporting supplier receipt/invoice is attached in SafeHauss (original document, not regenerated).' + (e.is_asset ? ' Flagged as possible capital asset — accountant to review.' : '') } });
    setVoucher(db, tid, pv.serial);
    audit(db, actor, 'expense.pay', 'expense', e.id, null, { tid, ref, pv: pv.serial });
    return expense(db, eid);
  };
  return inTx ? run() : tx(db, run);
}
function voidExpense(db, actor, eid, reason) {
  if (!String(reason || '').trim()) throw bad('Reason is required');
  return tx(db, () => {
    const e = db.prepare('SELECT * FROM expenses WHERE id=?').get(eid); if (!e) throw new HttpError(404, 'Expense not found');
    if (e.status === 'paid') throw new HttpError(409, 'Already paid — reverse the payment instead', 'state');
    db.prepare("UPDATE expenses SET status='void', void_reason=? WHERE id=?").run(reason, eid);
    audit(db, actor, 'expense.void', 'expense', eid, null, null, reason);
    return expense(db, eid);
  });
}
function expense(db, eid) {
  const e = db.prepare('SELECT e.*, p.name payee FROM expenses e LEFT JOIN payees p ON p.id=e.payee_id WHERE e.id=?').get(eid);
  const pv = e.transaction_id ? db.prepare('SELECT serial FROM documents WHERE transaction_id=? AND doc_type=\'PV\'').get(e.transaction_id) : null;
  return { ...e, category_label: OUT_CATS[e.category], splits: db.prepare('SELECT property_id, amount_sen FROM expense_splits WHERE expense_id=?').all(eid), pv: pv ? pv.serial : null };
}
function listExpenses(db, { from, to, property, status } = {}) {
  let sql = 'SELECT id FROM expenses e WHERE 1=1'; const a = [];
  if (from) { sql += ' AND incurred_date>=?'; a.push(from); }
  if (to) { sql += ' AND incurred_date<=?'; a.push(to); }
  if (status) { sql += ' AND status=?'; a.push(status); }
  if (property) { sql += ' AND (property_id=? OR EXISTS (SELECT 1 FROM expense_splits s WHERE s.expense_id=e.id AND s.property_id=?))'; a.push(property, property); }
  return db.prepare(sql + ' ORDER BY incurred_date DESC, created_at DESC').all(...a).map(r => expense(db, r.id));
}

// ---------------- other money in (supplier refund etc.) ----------------
function receiveOther(db, cfg, actor, f) {
  if (!IN_CATS[f.category]) throw bad('Choose a category');
  const amount = toSen(f.amount); if (amount <= 0) throw bad('Amount is required');
  const ref = String(f.bank_ref || '').trim(); if (!ref) throw bad('Bank reference is required');
  const date = needDate(f.received_date || today(), 'Received date');
  const desc = String(f.description || '').trim(); if (!desc) throw bad('Description is required');
  return tx(db, () => {
    dupRef(db, 'in', methodOk(f.method), ref);
    const proof = f.file ? files.store(db, cfg, { upload: f.file, ownerKind: 'receipt_proof', ownerId: null, visibility: 'internal' }).id : null;
    const tid = insertTxn(db, { direction: 'in', category: f.category, property_id: f.property_id || null, payee_id: f.payee_id || null, amount_sen: amount, method: f.method, bank_ref: ref, date, note: desc, link_kind: proof ? 'file' : null, link_id: proof, actor });
    db.prepare('INSERT INTO allocations (id, transaction_id, target, amount_sen, created_at) VALUES (?,?,?,?,?)').run(id('alc'), tid, 'other', amount, now());
    const rv = docs.issue(db, cfg, { type: 'RV', audience: 'internal', transaction_id: tid, idem: 'RV:' + tid, payload: {
      to: { name: f.from_name || IN_CATS[f.category] }, title_note: IN_CATS[f.category], lines: [{ description: desc, amount_sen: amount }], total_sen: amount,
      payment: { method: methodOk(f.method), bank_ref: ref, received_date: date, verified_by: actorName(db, actor), transaction_amount_sen: amount } } });
    setVoucher(db, tid, rv.serial);
    audit(db, actor, 'receipt.other', 'transaction', tid, null, { amount, ref, category: f.category });
    return { transaction_id: tid, rv: rv.serial };
  });
}

// ---------------- owner / host settlements ----------------
// Revenue per booking (refundable deposits excluded):
//   Direct: verified accommodation + extras received.   OTA: gross from the payout line (needs a payout); fee from the line.
function bookingRevenue(db, propertyId, from, to) {
  const rows = db.prepare(`SELECT b.id, b.ref, b.source, b.checkout_date, b.status FROM bookings b WHERE b.property_id=? AND b.checkout_date BETWEEN ? AND ? AND b.status IN ('confirmed','completed') ORDER BY b.checkout_date`).all(propertyId, from, to);
  return rows.map(b => {
    if (b.source === 'direct') {
      const g = db.prepare(`SELECT COALESCE(SUM(CASE WHEN t.direction='in' THEN a.amount_sen ELSE -a.amount_sen END),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.booking_id=? AND a.target IN ('accommodation','extra') AND t.reversed_by IS NULL`).get(b.id).s;
      const retained = db.prepare('SELECT COALESCE(SUM(amount_sen),0) s FROM deposit_deductions WHERE booking_id=? AND voided_at IS NULL').get(b.id).s;
      return { ref: b.ref, source: b.source, checkout: b.checkout_date, gross_sen: g, fee_sen: 0, retained_deposit_sen: retained, eligible: g > 0, note: g > 0 ? null : 'no verified payment' };
    }
    const l = db.prepare(`SELECT COALESCE(SUM(l.gross_sen),0) g, COALESCE(SUM(l.fee_sen),0) f, COALESCE(SUM(l.adjust_sen),0) a, MAX(p.status) st FROM ota_payout_lines l JOIN ota_payouts p ON p.id=l.payout_id WHERE l.booking_id=?`).get(b.id);
    const paid = l.st && ['received', 'reconciled'].includes(l.st);
    return { ref: b.ref, source: b.source, checkout: b.checkout_date, gross_sen: paid ? l.g : 0, fee_sen: paid ? l.f : 0, adjust_sen: paid ? l.a : 0, retained_deposit_sen: 0, eligible: !!paid, note: paid ? null : 'awaiting platform payout' };
  });
}
function costs(db, propertyId, from, to) {
  // Paid/payable operating expenses for the property in the period (owner/host payments excluded).
  const direct = db.prepare(`SELECT COALESCE(SUM(amount_sen),0) s FROM expenses WHERE status<>'void' AND property_id=? AND incurred_date BETWEEN ? AND ?`).get(propertyId, from, to).s;
  const split = db.prepare(`SELECT COALESCE(SUM(s.amount_sen),0) s FROM expense_splits s JOIN expenses e ON e.id=s.expense_id WHERE e.status<>'void' AND s.property_id=? AND e.incurred_date BETWEEN ? AND ?`).get(propertyId, from, to).s;
  return direct + split;
}
// Expense categories taken from the owner's share by default (owner decision 25 Dec 2026: maintenance fee,
// Indah Water / electricity, aircond service and other repairs). Turnover cleaning and laundry are not included.
const OWNER_DEDUCT_DEFAULT = ['building_fees', 'utilities', 'maintenance', 'equipment'];
// Withdrawals can happen any time, so a cost is taken once: every cost of the property dated from the agreement start up to
// the withdrawal date that no earlier (non-void) settlement of the same agreement has taken yet — a bill added after a
// withdrawal is taken at the next one even if its date falls inside the earlier period.
function ownerCostLines(db, propertyId, from, to, cats, agreementId) {
  if (!cats.length) return [];
  const ph = cats.map(() => '?').join(',');
  const taken = new Set();
  if (agreementId) for (const r of db.prepare("SELECT calc_json FROM settlements WHERE agreement_id=? AND status<>'void'").all(agreementId))
    for (const x of (JSON.parse(r.calc_json).owner_deductions || [])) if (x.key) taken.add(x.key);
  const direct = db.prepare(`SELECT id, description, category, incurred_date, amount_sen FROM expenses WHERE status<>'void' AND property_id=? AND incurred_date BETWEEN ? AND ? AND category IN (${ph}) ORDER BY incurred_date`).all(propertyId, from, to, ...cats).map(r => ({ ...r, key: r.id }));
  const split = db.prepare(`SELECT e.id, e.description, e.category, e.incurred_date, s.amount_sen FROM expense_splits s JOIN expenses e ON e.id=s.expense_id WHERE e.status<>'void' AND s.property_id=? AND e.incurred_date BETWEEN ? AND ? AND e.category IN (${ph}) ORDER BY e.incurred_date`).all(propertyId, from, to, ...cats).map(r => ({ ...r, key: r.id + ':' + propertyId }));
  return [...direct, ...split].filter(r => !taken.has(r.key)).sort((a, b) => a.incurred_date.localeCompare(b.incurred_date))
    .map(r => ({ key: r.key, description: `${r.description} · ${r.incurred_date}`, category: r.category, amount_sen: r.amount_sen }));
}
function costLines(db, propertyId, from, to) {
  // Same expenses as costs(), grouped by category — shown as deductions on the host allowance slip.
  const rows = db.prepare(`SELECT category, SUM(a) s FROM (
      SELECT category, amount_sen a FROM expenses WHERE status<>'void' AND property_id=? AND incurred_date BETWEEN ? AND ?
      UNION ALL SELECT e.category, s.amount_sen FROM expense_splits s JOIN expenses e ON e.id=s.expense_id WHERE e.status<>'void' AND s.property_id=? AND e.incurred_date BETWEEN ? AND ?)
    GROUP BY category ORDER BY s DESC`).all(propertyId, from, to, propertyId, from, to);
  return rows.map(r => ({ description: OUT_CATS[r.category] || r.category, amount_sen: r.s }));
}
// Owner share for the same property and period (for the host allowance): an existing owner settlement for exactly
// this period wins; otherwise each owner agreement covering the period is calculated the same way.
function ownerShare(db, propertyId, from, to) {
  const ags = db.prepare("SELECT a.id, p.name payee FROM agreements a JOIN payees p ON p.id=a.payee_id WHERE a.property_id=? AND a.basis LIKE 'owner%' AND a.effective_from<=? AND COALESCE(a.effective_to,'9999-12-31')>=?").all(propertyId, to, from);
  return ags.map(a => {
    const st = db.prepare("SELECT amount_sen FROM settlements WHERE agreement_id=? AND status<>'void' AND period_from=? AND period_to=?").get(a.id, from, to);
    if (st) return { description: `Owner share — ${a.payee}`, amount_sen: st.amount_sen };
    try { return { description: `Owner share — ${a.payee}`, amount_sen: calcSettlement(db, { agreement_id: a.id, period_from: from, period_to: to }).amount_sen }; }
    catch (e) { throw bad(`Owner share for ${a.payee} cannot be worked out for this period (${e.message}). Make the owner settlement first.`); }
  });
}
const monthsIn = (from, to) => { const [y1, m1] = from.split('-').map(Number), [y2, m2] = to.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1) + 1; };
function calcSettlement(db, f) {
  const a = db.prepare('SELECT a.*, p.name payee, p.kind FROM agreements a JOIN payees p ON p.id=a.payee_id WHERE a.id=?').get(String(f.agreement_id ?? ''));
  if (!a) throw bad('Choose the agreement');
  const from = needDate(f.period_from, 'Period from'), to = needDate(f.period_to, 'Period to');
  if (to < from) throw bad('Period end is before start');
  if (from < a.effective_from || (a.effective_to && to > a.effective_to)) throw bad('Period is outside the agreement dates');
  const p = JSON.parse(a.params_json);
  const rows = bookingRevenue(db, a.property_id, from, to);
  const elig = rows.filter(r => r.eligible);
  const gross = elig.reduce((s, r) => s + r.gross_sen, 0), fees = elig.reduce((s, r) => s + r.fee_sen, 0) - elig.reduce((s, r) => s + (r.adjust_sen || 0), 0);
  const opCosts = costs(db, a.property_id, from, to);
  const baseVal = { gross, net_of_platform_fees: gross - fees, net_after_costs: gross - fees - opCosts }[p.base];
  const months = monthsIn(from, to);
  let amount, formula, slipOwner = [], perNight = null, ownerDeduct = [];
  switch (a.basis) {
    case 'owner_fixed_monthly': case 'host_fixed_monthly':
      if (from.slice(8) !== '01' || new Date(Date.parse(to) + 86400e3).getUTCDate() !== 1) throw bad('Monthly agreements settle whole calendar months (1st to last day)');
      amount = p.amount_sen * months; formula = `RM${(p.amount_sen / 100).toFixed(2)} × ${months} month(s)`; break;
    case 'owner_per_night': {
      // Every stay that has checked out in the period counts — platform payout not needed (the owner rate is fixed per night).
      const stays = db.prepare(`SELECT ref, source, unit_id, checkin_date, checkout_date FROM bookings WHERE property_id=? AND checkout_date BETWEEN ? AND ? AND (checkout_date<=? OR guest_status='checked_out') AND status IN ('confirmed','completed') ORDER BY checkout_date`).all(a.property_id, from, to, today());
      const cl = p.cleaning_sen || 0;
      perNight = stays.map(b => { const n = Math.round((Date.parse(b.checkout_date) - Date.parse(b.checkin_date)) / 864e5); const rate = (p.unit_rates && p.unit_rates[b.unit_id]) || p.amount_sen; const amt = Math.max(0, n * rate - cl);
        return { ref: b.ref, source: b.source, unit_id: b.unit_id, checkout: b.checkout_date, nights: n, eligible: true, amount_sen: amt,
          desc: `${b.ref} · ${(db.prepare('SELECT name FROM units WHERE id=?').get(b.unit_id) || {}).name || b.unit_id} · ${n} night${n > 1 ? 's' : ''} × RM${(rate / 100).toFixed(2)}${cl ? ` - cleaning RM${(cl / 100).toFixed(2)}` : ''} · out ${b.checkout_date}` }; });
      amount = perNight.reduce((x, r) => x + r.amount_sen, 0);
      const nights = perNight.reduce((x, r) => x + r.nights, 0);
      formula = `${nights} night(s) × ${p.unit_rates ? 'unit rate' : 'RM' + (p.amount_sen / 100).toFixed(2)}${cl ? ` - cleaning RM${(cl / 100).toFixed(2)} × ${perNight.length} booking(s)` : ''}`;
      // Owner pays the property's bills and upkeep: SafeHauss pays them, then takes them from the owner's share.
      ownerDeduct = ownerCostLines(db, a.property_id, a.effective_from, to, p.deduct_cats || OWNER_DEDUCT_DEFAULT, a.id);
      const dsum = ownerDeduct.reduce((x, r) => x + r.amount_sen, 0);
      if (dsum) { formula += ` - bills & upkeep RM${(dsum / 100).toFixed(2)}`; amount -= dsum; }
      break;
    }
    case 'host_residual': {
      const owner = ownerShare(db, a.property_id, from, to), ownerSum = owner.reduce((x, o) => x + o.amount_sen, 0);
      amount = Math.max(0, gross - fees - opCosts - ownerSum);
      formula = `Revenue RM${(gross / 100).toFixed(2)} - platform fees RM${(fees / 100).toFixed(2)} - costs RM${(opCosts / 100).toFixed(2)} - owner share RM${(ownerSum / 100).toFixed(2)}`;
      slipOwner = owner; break;
    }
    case 'host_components': {
      // Commission for every night stayed + cleaning per checked-out stay (rate by unit) + laundry only when the laundry task was done.
      const stays = db.prepare(`SELECT b.id, b.ref, b.source, b.unit_id, b.checkin_date, b.checkout_date, u.name unit FROM bookings b JOIN units u ON u.id=b.unit_id WHERE b.property_id=? AND b.checkout_date BETWEEN ? AND ? AND (b.checkout_date<=? OR b.guest_status='checked_out') AND b.status IN ('confirmed','completed') ORDER BY b.checkout_date`).all(a.property_id, from, to, today());
      const r2 = (x) => 'RM' + (x / 100).toFixed(2);
      let cm = 0, cn = 0, ln = 0, nights = 0, washes = 0;
      perNight = stays.map(b => {
        const n = Math.round((Date.parse(b.checkout_date) - Date.parse(b.checkin_date)) / 864e5); nights += n;
        const c1 = n * (p.commission_sen || 0), c2 = (p.cleaning || {})[b.unit_id] || 0;
        const washed = !!db.prepare("SELECT 1 FROM housekeeping_tasks WHERE booking_id=? AND kind='laundry' AND status='completed'").get(b.id);
        const c3 = washed ? (p.laundry_sen || 0) : 0; if (washed) washes++;
        cm += c1; cn += c2; ln += c3;
        const parts = [c1 ? `commission ${n} night${n > 1 ? 's' : ''} ${r2(c1)}` : '', c2 ? `cleaning ${r2(c2)}` : '', c3 ? `laundry ${r2(c3)}` : (p.laundry_sen ? 'no laundry' : '')].filter(Boolean).join(' + ');
        return { ref: b.ref, source: b.source, unit_id: b.unit_id, checkout: b.checkout_date, nights: n, eligible: true, amount_sen: c1 + c2 + c3, desc: `${b.ref} · ${b.unit} · ${parts} · out ${b.checkout_date}` };
      });
      amount = cm + cn + ln;
      formula = `Commission ${nights} night(s) ${r2(cm)} + cleaning ${stays.length} stay(s) ${r2(cn)} + laundry ${washes} wash(es) ${r2(ln)}`;
      break;
    }
    case 'host_per_booking': {
      // Host is paid for each stay that has checked out (the cleaning and linen are done) — platform payout not needed.
      const stays = db.prepare(`SELECT b.ref, b.source, b.checkout_date, u.name unit FROM bookings b JOIN units u ON u.id=b.unit_id WHERE b.property_id=? AND b.checkout_date BETWEEN ? AND ? AND (b.checkout_date<=? OR b.guest_status='checked_out') AND b.status IN ('confirmed','completed') ORDER BY b.checkout_date`).all(a.property_id, from, to, today());
      perNight = stays.map(b => ({ ref: b.ref, source: b.source, checkout: b.checkout_date, eligible: true, amount_sen: p.amount_sen, desc: `${b.ref} · ${b.unit} · out ${b.checkout_date}` }));
      amount = p.amount_sen * stays.length; formula = `RM${(p.amount_sen / 100).toFixed(2)} × ${stays.length} checked-out stay(s)`; break;
    }
    default: amount = Math.max(0, Math.round(baseVal * p.pct / 100)); formula = `${p.pct}% × ${p.base.replace(/_/g, ' ')} RM${(baseVal / 100).toFixed(2)}`;
  }
  const prior = db.prepare("SELECT COALESCE(SUM(amount_sen),0) s FROM settlements WHERE agreement_id=? AND status='paid' AND period_from<=? AND period_to>=?").get(a.id, to, from).s;
  return { agreement: { id: a.id, basis: a.basis, label: BASES[a.basis], params: p, payee: a.payee, payee_id: a.payee_id, property_id: a.property_id },
    period: { from, to, months }, bookings: perNight || rows, owner_deductions: ownerDeduct, totals: { gross_sen: gross, platform_fees_sen: fees, operating_costs_sen: opCosts, base_sen: baseVal ?? null, eligible: perNight ? perNight.length : elig.length, excluded: perNight ? 0 : rows.length - elig.length },
    formula, amount_sen: amount, prior_paid_overlapping_sen: prior,
    ...(a.basis.startsWith('host') ? { slip: { costs: costLines(db, a.property_id, from, to), owner: slipOwner } } : {}),
    notes: ['owner_per_night', 'host_per_booking', 'host_components'].includes(a.basis) ? [a.basis === 'host_components' ? 'Commission counts every night stayed; cleaning counts every checked-out stay at the rate for the unit; laundry counts only stays where the laundry was washed.' : a.basis === 'host_per_booking' ? 'Counts every stay that has checked out in the period, at the agreed amount per stay.' : 'Counts every stay that has checked out in the period, at the agreed rate per night, less the agreed cleaning amount per booking, less the property bills and upkeep (maintenance fee, utilities, aircond service and repairs) paid by SafeHauss.', 'Agreement terms were entered by the owner; SafeHauss assumes no rates.']
      : ['Refundable deposits are excluded.', 'OTA bookings count only after the platform payout is received.', 'Agreement terms were entered by the owner; SafeHauss assumes no rates.'] };
}
// ---------------- quick setup (terms confirmed by the owner, 25 Dec 2026) ----------------
// Names are typed in the app (kept out of the public code). Re-running reuses payees with the same name and
// skips an agreement that already exists for the same payee, property and basis.
const QUICK_TERMS = [
  { who: 'kajang_owner', kind: 'owner', property_id: 'kajang2', basis: 'owner_per_night', amount: '100', cleaning: '0', from: 'from_kajang' },
  { who: 'host', kind: 'host', property_id: 'kajang2', basis: 'host_components', commission: '20', laundry: '20', cleaning_rates: { 'kj-entire': '20' }, from: 'from_kajang' },
  { who: 'kk_owner', kind: 'owner', property_id: 'suterabay', basis: 'owner_per_night', amount: '100', cleaning: '0', unit_rates: { 'kk-room1': '100', 'kk-room2': '200', 'kk-entire': '280' }, from: 'from_kk' },
  { who: 'host', kind: 'host', property_id: 'suterabay', basis: 'host_components', commission: '20', laundry: '20', cleaning_rates: { 'kk-room1': '20', 'kk-room2': '30', 'kk-entire': '50' }, from: 'from_kk' },
];
function quickSetup(db, cfg, actor, f) {
  return tx(db, () => {
    const made = [];
    const payee = (kind, name) => { name = String(name || '').trim(); if (name.length < 2) throw bad('Type the ' + (kind === 'host' ? 'host' : 'owner') + ' name');
      const cur = db.prepare('SELECT id FROM payees WHERE kind=? AND lower(name)=lower(?) AND archived_at IS NULL').get(kind, name);
      return cur ? cur.id : savePayee(db, cfg, actor, { kind, name }).id; };
    for (const t of QUICK_TERMS) {
      const pid = payee(t.kind, f[t.who]);
      if (db.prepare('SELECT 1 FROM agreements WHERE payee_id=? AND property_id=? AND basis=? AND (effective_to IS NULL OR effective_to>=?)').get(pid, t.property_id, t.basis, today())) continue;
      const { who, kind, from, ...terms } = t;
      saveAgreement(db, cfg, actor, { ...terms, payee_id: pid, effective_from: needDate(f[from], 'Start date') });
      made.push(`${t.property_id} · ${t.basis}`);
    }
    return { created: made };
  });
}

// ---------------- owner wallets ----------------
// What each owner has earned since the last recorded transfer (live), plus the transfer history.
const addDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
function ownerWallets(db) {
  const ags = db.prepare("SELECT a.*, p.name payee, pr.name property FROM agreements a JOIN payees p ON p.id=a.payee_id JOIN properties pr ON pr.id=a.property_id WHERE (a.basis LIKE 'owner%' OR a.basis='host_components') AND (a.effective_to IS NULL OR a.effective_to>=?) ORDER BY a.basis LIKE 'owner%' DESC, pr.name").all(today());
  return ags.map(a => {
    const last = db.prepare("SELECT MAX(period_to) t FROM settlements WHERE agreement_id=? AND status<>'void'").get(a.id).t;
    const from = last ? addDay(last, 1) : a.effective_from, to = today();
    let owed = 0, nights = 0, stays = 0, note = null, deductions = [], earned = 0;
    if (from <= to) {
      if (a.basis === 'owner_fixed_monthly') {
        const end = new Date(Date.parse(to.slice(0, 7) + '-01T00:00:00Z') - 864e5).toISOString().slice(0, 10); // last full month
        if (end >= from && from.slice(8) === '01') { const c = calcSettlement(db, { agreement_id: a.id, period_from: from, period_to: end }); owed = c.amount_sen; note = `Up to ${end} (whole months)`; }
        else note = 'Fixed rent is counted per whole month';
      } else { const c = calcSettlement(db, { agreement_id: a.id, period_from: from, period_to: to }); owed = c.amount_sen; stays = c.totals.eligible; nights = (c.bookings || []).reduce((x, r) => x + (r.nights || 0), 0);
        deductions = c.owner_deductions || []; earned = owed + deductions.reduce((x, r) => x + r.amount_sen, 0); }
    }
    const history = db.prepare("SELECT s.period_from, s.period_to, s.amount_sen, t.txn_date paid_date, t.bank_ref FROM settlements s LEFT JOIN transactions t ON t.id=s.transaction_id WHERE s.agreement_id=? AND s.status='paid' ORDER BY s.period_to DESC LIMIT 24").all(a.id);
    return { agreement_id: a.id, kind: a.basis.startsWith('owner') ? 'owner' : 'host', basis: a.basis, label: BASES[a.basis], payee: a.payee, payee_id: a.payee_id, property_id: a.property_id, property: a.property,
      since: from, until: to, owed_sen: owed, earned_sen: earned, deductions, stays, nights, note, paid_total_sen: history.reduce((x, h) => x + h.amount_sen, 0), history };
  });
}
// One step at month end: settle everything up to `period_to`, approve and record the bank transfer (OS + PC + PV).
function ownerTransfer(db, cfg, actor, aid, f) {
  if (!f.proof) throw bad('Attach the bank transfer slip (receipt) for this withdrawal');
  const w = ownerWallets(db).find(x => x.agreement_id === aid); if (!w) throw new HttpError(404, 'Owner agreement not found');
  const to = needDate(f.period_to || today(), 'Up to date');
  if (to < w.since) throw bad('Nothing to settle before ' + w.since);
  return tx(db, () => { // all or nothing
    const st = createSettlement(db, actor, { agreement_id: aid, period_from: w.since, period_to: to });
    approveSettlement(db, actor, st.id);
    const ref = String(f.bank_ref || '').trim() || `OWNER-${(f.paid_date || today()).replace(/-/g, '')}-${st.id.slice(-4).toUpperCase()}`;
    return paySettlement(db, cfg, actor, st.id, { bank_ref: ref, paid_date: f.paid_date || today(), proof: f.proof });
  });
}
function createSettlement(db, actor, f) {
  return tx(db, () => {
    const c = calcSettlement(db, f);
    const overlap = db.prepare("SELECT 1 FROM settlements WHERE agreement_id=? AND status<>'void' AND period_from<=? AND period_to>=?").get(c.agreement.id, c.period.to, c.period.from);
    if (overlap) throw new HttpError(409, 'A settlement for this agreement already covers part of this period — void it first', 'overlap');
    if (c.amount_sen <= 0) throw bad('Nothing payable for this period');
    const sid = id('stl');
    db.prepare(`INSERT INTO settlements (id, payee_id, kind, period_from, period_to, calc_json, amount_sen, status, property_id, agreement_id, created_at) VALUES (?,?,?,?,?,?,?,'draft',?,?,?)`)
      .run(sid, c.agreement.payee_id, c.agreement.basis.startsWith('owner') ? 'owner' : 'host_commission', c.period.from, c.period.to, JSON.stringify(c), c.amount_sen, c.agreement.property_id, c.agreement.id, now());
    audit(db, actor, 'settlement.draft', 'settlement', sid, null, { amount: c.amount_sen, formula: c.formula });
    return settlement(db, sid);
  });
}
function approveSettlement(db, actor, sid) {
  return tx(db, () => {
    const s = db.prepare('SELECT * FROM settlements WHERE id=?').get(sid); if (!s) throw new HttpError(404, 'Settlement not found');
    if (s.status !== 'draft') throw new HttpError(409, 'Only a draft can be approved', 'state');
    db.prepare("UPDATE settlements SET status='approved', approved_by=? WHERE id=?").run(actor, sid);
    audit(db, actor, 'settlement.approve', 'settlement', sid);
    return settlement(db, sid);
  });
}
function paySettlement(db, cfg, actor, sid, f) {
  const ref = String(f.bank_ref || '').trim(); if (!ref) throw bad('Bank reference of the transfer is required');
  const date = needDate(f.paid_date || today(), 'Paid date');
  return tx(db, () => {
    const s = db.prepare('SELECT * FROM settlements WHERE id=?').get(sid); if (!s) throw new HttpError(404, 'Settlement not found');
    if (s.status === 'paid') return settlement(db, sid);
    if (s.status !== 'approved') throw new HttpError(409, 'Approve the settlement first', 'state');
    dupRef(db, 'out', 'bank', ref);
    const c = JSON.parse(s.calc_json);
    const payee = db.prepare('SELECT * FROM payees WHERE id=?').get(s.payee_id);
    const cat = s.kind === 'owner' ? 'owner_payment' : 'host_commission';
    const proof = f.proof ? files.store(db, cfg, { upload: f.proof, ownerKind: 'settlement_proof', ownerId: sid, visibility: 'internal' }).id : null;
    const tid = insertTxn(db, { direction: 'out', category: cat, property_id: s.property_id, payee_id: s.payee_id, amount_sen: s.amount_sen, method: 'bank', bank_ref: ref, date, link_kind: 'settlement', link_id: sid, idem: 'settlement:' + sid + ':' + db.prepare("SELECT COUNT(*) n FROM transactions WHERE link_kind='settlement' AND link_id=?").get(sid).n, actor, note: proof });
    db.prepare('INSERT INTO allocations (id, transaction_id, target, amount_sen, created_at) VALUES (?,?,?,?,?)').run(id('alc'), tid, s.kind === 'owner' ? 'owner' : 'host_commission', s.amount_sen, now());
    db.prepare("UPDATE settlements SET status='paid', transaction_id=? WHERE id=?").run(tid, sid);
    const to = { name: payee.name };
    const transfer = { method: 'bank', bank_ref: ref, transferred_date: date, recipient: { holder: payee.name, account_masked: payee.bank_last4 ? '•••• ' + payee.bank_last4 : null }, confirmed_by: actorName(db, actor) };
    const lines = ['owner_per_night', 'host_per_booking', 'host_components'].includes(c.agreement.basis) ? [...c.bookings.map(r => ({ description: r.desc, amount_sen: r.amount_sen })), ...(c.owner_deductions || []).map(r => ({ description: 'Less: ' + r.description, amount_sen: -r.amount_sen }))] : [...c.bookings.map(r => ({ description: `${r.ref} · ${r.source} · out ${r.checkout}${r.eligible ? ` · gross RM${(r.gross_sen / 100).toFixed(2)}${r.fee_sen ? ', platform fee RM' + (r.fee_sen / 100).toFixed(2) : ''}` : ' · excluded: ' + r.note}`, amount_sen: r.eligible ? r.gross_sen - r.fee_sen : 0, info: true }))];
    if (c.totals.base_sen != null) lines.push({ description: `Basis — ${c.agreement.params.base.replace(/_/g, ' ')}${c.totals.operating_costs_sen && c.agreement.params.base === 'net_after_costs' ? ` (operating costs RM${(c.totals.operating_costs_sen / 100).toFixed(2)} deducted)` : ''}`, amount_sen: c.totals.base_sen });
    if (!['owner_per_night', 'host_per_booking', 'host_components'].includes(c.agreement.basis)) lines.push({ description: `${s.kind === 'owner' ? 'Owner amount' : 'Commission'}: ${c.formula}`, amount_sen: s.amount_sen });
    const stmtType = s.kind === 'owner' ? 'OS' : 'HC';
    const base = { to, property: propName(db, s.property_id), period: c.period, formula: c.formula, agreement: c.agreement.label, totals: c.totals,
      ...(s.kind !== 'owner' && !['host_per_booking', 'host_components'].includes(c.agreement.basis) ? { slip: {
        income: c.bookings.filter(r => r.eligible).map(r => ({ description: `${r.ref} · ${r.source} · checkout ${r.checkout}`, amount_sen: r.gross_sen })),
        deductions: [...(c.totals.platform_fees_sen ? [{ description: 'Platform fees (Airbnb / Agoda)', amount_sen: c.totals.platform_fees_sen }] : []), ...((c.slip && c.slip.costs) || []), ...((c.slip && c.slip.owner) || [])],
        residual: c.agreement.basis === 'host_residual', bookings: c.totals.eligible, excluded: c.totals.excluded,
        paid_to: transfer.recipient } } : {}) };
    const st = docs.issue(db, cfg, { type: stmtType, audience: 'payee', settlement_id: sid, transaction_id: tid, idem: stmtType + ':' + tid, payload: { ...base, lines, total_sen: s.amount_sen, note: c.notes.join(' ') } });
    const pc = docs.issue(db, cfg, { type: 'PC', audience: 'payee', settlement_id: sid, transaction_id: tid, idem: 'PC:' + tid, payload: { to, title_note: `${s.kind === 'owner' ? 'Owner settlement' : 'Host commission'} ${c.period.from} to ${c.period.to}`, lines: [{ description: `Payment for ${st.serial}`, amount_sen: s.amount_sen }], total_sen: s.amount_sen, transfer } });
    const pv = docs.issue(db, cfg, { type: 'PV', audience: 'internal', settlement_id: sid, transaction_id: tid, idem: 'PV:' + tid, payload: { to, title_note: OUT_CATS[cat], lines: [{ description: `${st.serial} — ${c.formula}`, amount_sen: s.amount_sen }], total_sen: s.amount_sen, transfer } });
    setVoucher(db, tid, pv.serial);
    audit(db, actor, 'settlement.pay', 'settlement', sid, null, { tid, ref, docs: [st.serial, pc.serial, pv.serial] });
    return settlement(db, sid);
  });
}
function voidSettlement(db, actor, sid, reason) {
  if (!String(reason || '').trim()) throw bad('Reason is required');
  return tx(db, () => {
    const s = db.prepare('SELECT * FROM settlements WHERE id=?').get(sid); if (!s) throw new HttpError(404, 'Settlement not found');
    if (s.status === 'paid') throw new HttpError(409, 'Already paid — reverse the payment instead', 'state');
    db.prepare("UPDATE settlements SET status='void' WHERE id=?").run(sid);
    audit(db, actor, 'settlement.void', 'settlement', sid, null, null, reason);
    return settlement(db, sid);
  });
}
function settlement(db, sid) {
  const s = db.prepare('SELECT s.*, p.name payee FROM settlements s JOIN payees p ON p.id=s.payee_id WHERE s.id=?').get(sid);
  return { ...s, calc: JSON.parse(s.calc_json), calc_json: undefined, documents: db.prepare('SELECT serial, doc_type, audience, status FROM documents WHERE settlement_id=? ORDER BY doc_type').all(sid) };
}
function listSettlements(db) { return db.prepare('SELECT id FROM settlements ORDER BY created_at DESC').all().map(r => settlement(db, r.id)); }

// ---------------- reversal (correction) ----------------
// Reverses a wrong bank record: opposite transaction, original excluded from balances, documents voided, CN for guest docs.
function reverse(db, cfg, actor, tid, reason) {
  const why = String(reason || '').trim(); if (!why) throw bad('Reason is required');
  return tx(db, () => {
    const t = db.prepare('SELECT * FROM transactions WHERE id=?').get(tid); if (!t) throw new HttpError(404, 'Transaction not found');
    if (t.reversed_by) throw new HttpError(409, 'Already reversed', 'state');
    if (t.category === 'reversal') throw new HttpError(409, 'A reversal cannot be reversed — record a new transaction', 'state');
    if (t.category === 'guest_payment' && t.booking_id) {
      const later = db.prepare("SELECT 1 FROM refund_attempts WHERE booking_id=? AND status='transferred'").get(t.booking_id);
      if (later) throw new HttpError(409, 'The deposit for this booking was already refunded — reverse the refund first', 'state');
    }
    if (t.category === 'deposit_refund') throw new HttpError(409, 'Refund reversal is not supported in this version — contact the guest and record a new payment', 'state');
    const rid = insertTxn(db, { direction: t.direction === 'in' ? 'out' : 'in', category: 'reversal', property_id: t.property_id, booking_id: t.booking_id, payee_id: t.payee_id, amount_sen: t.amount_sen, method: t.method, bank_ref: null, date: today(), link_kind: 'reversal', link_id: t.id, actor, note: why });
    db.prepare('UPDATE transactions SET reversed_by=? WHERE id=?').run(rid, t.id);
    const voided = db.prepare("SELECT * FROM documents WHERE transaction_id=? AND status='issued'").all(t.id);
    db.prepare("UPDATE documents SET status='void', voided_by=? WHERE transaction_id=? AND status='issued'").run(rid, t.id);
    const guestDocs = voided.filter(d => d.audience !== 'internal');
    let cn = null;
    if (guestDocs.length) {
      const p0 = JSON.parse(guestDocs[0].payload_json);
      cn = docs.issue(db, cfg, { type: 'CN', audience: guestDocs[0].audience, booking_id: t.booking_id, transaction_id: rid, idem: 'CN:' + rid, payload: {
        ...(p0.guest ? { booking_ref: p0.booking_ref, guest: p0.guest, property: p0.property, unit: p0.unit, stay: p0.stay } : { to: p0.to }),
        lines: guestDocs.map(d => ({ description: `Cancels ${d.serial}`, amount_sen: -JSON.parse(d.payload_json).total_sen })), total_sen: -t.amount_sen, note: 'Correction: ' + why } }).serial;
    }
    if (t.link_kind === 'expense') db.prepare("UPDATE expenses SET status='payable', transaction_id=NULL WHERE id=?").run(t.link_id);
    if (t.link_kind === 'settlement') db.prepare("UPDATE settlements SET status='approved', transaction_id=NULL WHERE id=?").run(t.link_id);
    if (t.link_kind === 'ota_payout') {
      const p = db.prepare('SELECT * FROM ota_payouts WHERE id=?').get(t.link_id);
      const rec = p.received_sen - t.amount_sen;
      db.prepare('UPDATE ota_payouts SET received_sen=?, status=? WHERE id=?').run(rec, rec === 0 ? 'expected' : rec < p.expected_net_sen ? 'partial' : rec === p.expected_net_sen ? 'received' : 'unmatched', p.id);
    }
    if (t.proof_id) db.prepare("UPDATE payment_proofs SET status='rejected', review_note=? WHERE id=?").run('Payment record reversed by host: ' + why, t.proof_id);
    audit(db, actor, 'transaction.reverse', 'transaction', t.id, null, { reversal: rid, voided: voided.map(d => d.serial), cn }, why);
    return { reversal_id: rid, voided: voided.map(d => d.serial), credit_note: cn };
  });
}

// ---------------- ledger, reconciliation, reports ----------------
function ledger(db, { from, to, property } = {}) {
  let sql = `SELECT t.*, d.serial voucher, p.name payee, b.ref booking_ref FROM transactions t LEFT JOIN documents d ON d.id=t.voucher_doc_id LEFT JOIN payees p ON p.id=t.payee_id LEFT JOIN bookings b ON b.id=t.booking_id WHERE 1=1`;
  const a = [];
  if (from) { sql += ' AND t.txn_date>=?'; a.push(from); }
  if (to) { sql += ' AND t.txn_date<=?'; a.push(to); }
  if (property) { sql += ` AND (t.property_id=? OR (t.link_kind='expense' AND EXISTS (SELECT 1 FROM expense_splits s WHERE s.expense_id=t.link_id AND s.property_id=?)))`; a.push(property, property); }
  return db.prepare(sql + ' ORDER BY t.txn_date DESC, t.created_at DESC').all(...a);
}
function reconcile(db, actor, tids, on) {
  if (!Array.isArray(tids) || !tids.length) throw bad('Choose transactions');
  return tx(db, () => {
    const st = db.prepare(`UPDATE transactions SET reconciled_at=${on ? '?' : 'NULL'}, reconciled_by=${on ? '?' : 'NULL'} WHERE id=?`);
    for (const t of tids) on ? st.run(now(), actor, t) : st.run(t);
    audit(db, actor, on ? 'bank.reconcile' : 'bank.unreconcile', 'transaction', null, null, { tids });
    return { ok: true, count: tids.length };
  });
}
// Possible duplicates: same direction + amount + date (different refs), not reversed.
function duplicates(db) {
  return db.prepare(`SELECT a.id a_id, b.id b_id, a.amount_sen, a.txn_date, a.direction, a.bank_ref a_ref, b.bank_ref b_ref FROM transactions a JOIN transactions b ON a.id<b.id
    AND a.direction=b.direction AND a.amount_sen=b.amount_sen AND a.txn_date=b.txn_date AND a.category<>'reversal' AND b.category<>'reversal' WHERE a.reversed_by IS NULL AND b.reversed_by IS NULL ORDER BY a.txn_date DESC LIMIT 50`).all();
}
function summary(db, { from, to, property } = {}) {
  from = from || today().slice(0, 8) + '01'; to = to || today();
  const T = ledger(db, { from, to, property });
  const cashIn = T.filter(t => t.direction === 'in').reduce((s, t) => s + t.amount_sen, 0);
  const cashOut = T.filter(t => t.direction === 'out').reduce((s, t) => s + t.amount_sen, 0);
  const pf = property ? ' AND b.property_id=?' : '';
  const pa = property ? [property] : [];
  // Deposit liability held right now (all time): received - refunded - retained.
  const liab = db.prepare(`SELECT b.id FROM bookings b WHERE 1=1${pf}`).all(...pa).reduce((s, r) => s + require('./refunds').position(db, r.id).liability_sen, 0);
  const outstanding = db.prepare(`SELECT b.id FROM bookings b WHERE b.status='confirmed'${pf}`).all(...pa).reduce((s, r) => s + require('./bookings').money(db, r.id).due_sen, 0);
  const payouts = db.prepare("SELECT COALESCE(SUM(expected_net_sen),0) e, COALESCE(SUM(received_sen),0) r FROM ota_payouts WHERE status IN ('expected','partial','unmatched')").get();
  const holds = db.prepare("SELECT COUNT(*) n FROM ota_payouts WHERE status IN ('partial','unmatched')").get().n;
  const payable = db.prepare(`SELECT COALESCE(SUM(amount_sen),0) s, COUNT(*) n FROM expenses WHERE status='payable'${property ? ' AND (property_id=? OR EXISTS (SELECT 1 FROM expense_splits s WHERE s.expense_id=expenses.id AND s.property_id=?))' : ''}`).get(...(property ? [property, property] : []));
  const unrec = T.filter(t => !t.reconciled_at && t.category !== 'reversal').length;
  return { period: { from, to }, property: property || null, cash_in_sen: cashIn, cash_out_sen: cashOut, net_cash_sen: cashIn - cashOut, deposit_liability_sen: liab,
    guest_outstanding_sen: outstanding, ota_expected_sen: payouts.e, ota_received_sen: payouts.r, ota_holds: holds, ota_not_in_payout: otaExpected(db).length,
    payables_sen: payable.s, payables_count: payable.n, unreconciled: unrec, note: 'Net cash movement is not profit.' };
}
// Management report (accountant to review classification). Revenue by checkout date; cash by bank date.
function report(db, { from, to, property } = {}) {
  from = needDate(from, 'From'); to = needDate(to, 'To');
  const props = property ? [property] : db.prepare('SELECT id FROM properties').all().map(r => r.id);
  let gross = 0, fees = 0, adj = 0, retained = 0;
  const per = props.map(pid => {
    const rows = bookingRevenue(db, pid, from, to).filter(r => r.eligible);
    const g = rows.reduce((s, r) => s + r.gross_sen, 0), f = rows.reduce((s, r) => s + r.fee_sen, 0), a = rows.reduce((s, r) => s + (r.adjust_sen || 0), 0), dr = rows.reduce((s, r) => s + r.retained_deposit_sen, 0);
    gross += g; fees += f; adj += a; retained += dr;
    return { property_id: pid, bookings: rows.length, gross_sen: g, platform_fees_sen: f, payout_adjust_sen: a, deposit_retained_sen: dr };
  });
  const exp = {};
  const expRows = db.prepare(`SELECT category, property_id, amount_sen, id FROM expenses WHERE status<>'void' AND incurred_date BETWEEN ? AND ?`).all(from, to);
  for (const e of expRows) {
    const parts = e.property_id ? [{ property_id: e.property_id, amount_sen: e.amount_sen }] : db.prepare('SELECT property_id, amount_sen FROM expense_splits WHERE expense_id=?').all(e.id);
    for (const p of parts) if (props.includes(p.property_id)) exp[e.category] = (exp[e.category] || 0) + p.amount_sen;
  }
  const stl = db.prepare(`SELECT kind, COALESCE(SUM(amount_sen),0) s FROM settlements WHERE status IN ('approved','paid') AND period_from>=? AND period_to<=? ${property ? 'AND property_id=?' : ''} GROUP BY kind`).all(from, to, ...(property ? [property] : []));
  const owner = (stl.find(x => x.kind === 'owner') || {}).s || 0, host = (stl.find(x => x.kind === 'host_commission') || {}).s || 0;
  const expTotal = Object.values(exp).reduce((s, v) => s + v, 0);
  const s = summary(db, { from, to, property });
  return { period: { from, to }, property: property || null, by_property: per,
    revenue: { accommodation_gross_sen: gross, platform_fees_sen: fees, payout_adjustments_sen: adj, deposit_retained_sen: retained },
    expenses: Object.entries(exp).map(([k, v]) => ({ category: k, label: OUT_CATS[k], amount_sen: v })), expenses_total_sen: expTotal,
    owner_sen: owner, host_commission_sen: host,
    result_before_tax_sen: gross - fees + adj + retained - expTotal - owner - host,
    cash: { in_sen: s.cash_in_sen, out_sen: s.cash_out_sen, net_sen: s.net_cash_sen }, deposit_liability_sen: s.deposit_liability_sen,
    notes: ['Management view only — classification, revenue timing and deposit treatment to be reviewed by the accountant.', 'Revenue counted by checkout date; OTA revenue only after the payout is received (gross, fee shown separately — fees are not a bank payment).', 'Refundable deposits are liabilities; only retained deductions count as income.', 'Expenses on accrual (incurred date) incl. payables.'] };
}
function reportCsv(r) {
  const L = [['SafeHauss management report', r.period.from + ' to ' + r.period.to, r.property || 'All properties'], [],
    ['Line', 'MYR'], ['Accommodation gross', r.revenue.accommodation_gross_sen / 100], ['Platform fees (withheld)', -r.revenue.platform_fees_sen / 100], ['Payout adjustments', r.revenue.payout_adjustments_sen / 100],
    ['Deposit retained (deductions)', r.revenue.deposit_retained_sen / 100], ...r.expenses.map(e => [e.label, -e.amount_sen / 100]), ['Owner settlements', -r.owner_sen / 100], ['Host commission', -r.host_commission_sen / 100],
    ['Result before tax (management view)', r.result_before_tax_sen / 100], [], ['Cash in', r.cash.in_sen / 100], ['Cash out', -r.cash.out_sen / 100], ['Net cash movement', r.cash.net_sen / 100], ['Deposit liability held', r.deposit_liability_sen / 100], [], ...r.notes.map(n => [n])];
  return L.map(row => row.map(c => typeof c === 'number' ? c.toFixed(2) : '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n') + '\r\n';
}

module.exports = { quickSetup, OWNER_DEDUCT_DEFAULT, saveRecurring, listRecurring, postRecurring, ownerWallets, ownerTransfer, OUT_CATS, EXPENSE_CATS, IN_CATS, BASES, PAYEE_KINDS, listPayees, savePayee, revealPayee, listAgreements, saveAgreement, endAgreement,
  createPayout, receivePayout, resolvePayout, payout, listPayouts, otaExpected, createExpense, payExpense, voidExpense, expense, listExpenses, receiveOther,
  bookingRevenue, calcSettlement, createSettlement, approveSettlement, paySettlement, voidSettlement, settlement, listSettlements, reverse, ledger, reconcile, duplicates, summary, report, reportCsv };
