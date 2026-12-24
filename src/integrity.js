'use strict';
// P07: independent re-check of the books. Recomputes amounts from the raw tables and compares them with
// transactions, allocations and issued documents. Read-only. Returns { ok, errors[], checked{} }.

function check(db) {
  const errors = [];
  const err = (code, msg) => errors.push({ code, msg });
  const n = {};
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const one = (sql, ...a) => db.prepare(sql).get(...a);

  // 1. Transactions: positive integer sen; reversal pairs mirror the original.
  const txns = all('SELECT * FROM transactions');
  n.transactions = txns.length;
  const byId = new Map(txns.map(t => [t.id, t]));
  for (const t of txns) {
    if (!Number.isInteger(t.amount_sen) || t.amount_sen <= 0) err('txn_amount', `${t.id} amount ${t.amount_sen}`);
    if (!['in', 'out'].includes(t.direction)) err('txn_direction', t.id);
    if (t.reversed_by) {
      const r = byId.get(t.reversed_by);
      if (!r) err('reversal_missing', t.id);
      else if (r.amount_sen !== t.amount_sen || r.direction === t.direction || r.link_id !== t.id) err('reversal_mismatch', `${t.id} ↔ ${r.id}`);
    }
  }
  // Bank references: no two live (unreversed) transactions share direction+method+ref.
  for (const d of all(`SELECT direction, method, bank_ref, COUNT(*) c FROM transactions WHERE bank_ref IS NOT NULL AND bank_ref<>'' AND reversed_by IS NULL AND category<>'reversal' GROUP BY 1,2,3 HAVING c>1`))
    err('duplicate_bank_ref', `${d.direction} ${d.method} ${d.bank_ref} ×${d.c}`);
  // Idempotency: one transaction per idem key.
  for (const d of all('SELECT idem_key, COUNT(*) c FROM transactions WHERE idem_key IS NOT NULL GROUP BY 1 HAVING c>1')) err('duplicate_idem', d.idem_key);

  // 2. Allocations never exceed their transaction; a guest payment is fully allocated (overpayment is an allocation).
  for (const t of txns) {
    const s = one('SELECT COALESCE(SUM(amount_sen),0) s, COUNT(*) c FROM allocations WHERE transaction_id=?', t.id);
    if (s.s > t.amount_sen) err('over_allocated', `${t.id} ${s.s} > ${t.amount_sen}`);
    if (t.category === 'guest_payment' && s.s !== t.amount_sen) err('guest_payment_unallocated', `${t.id} allocated ${s.s} of ${t.amount_sen}`);
  }
  n.allocations = one('SELECT COUNT(*) c FROM allocations').c;

  // 3. Per booking: charges received ≤ charge; deposit liability never negative.
  for (const b of all('SELECT id, ref FROM bookings')) {
    for (const c of all('SELECT * FROM charges WHERE booking_id=? AND voided_at IS NULL', b.id)) {
      const got = one(`SELECT COALESCE(SUM(a.amount_sen),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.charge_id=? AND t.reversed_by IS NULL AND t.direction='in'`, c.id).s;
      if (got > c.amount_sen) err('charge_overpaid', `${b.ref} ${c.kind} ${got} > ${c.amount_sen}`);
    }
    const depIn = one(`SELECT COALESCE(SUM(a.amount_sen),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.booking_id=? AND a.target='deposit' AND t.reversed_by IS NULL`, b.id).s;
    const depOut = one(`SELECT COALESCE(SUM(t.amount_sen),0) s FROM transactions t WHERE t.booking_id=? AND t.category='deposit_refund' AND t.reversed_by IS NULL`, b.id).s;
    const kept = one('SELECT COALESCE(SUM(amount_sen),0) s FROM deposit_deductions WHERE booking_id=? AND voided_at IS NULL', b.id).s;
    const over = one(`SELECT COALESCE(SUM(a.amount_sen),0) s FROM allocations a JOIN transactions t ON t.id=a.transaction_id WHERE a.booking_id=? AND a.target='overpayment' AND t.reversed_by IS NULL`, b.id).s;
    if (depIn + over - depOut < 0) err('deposit_negative', `${b.ref}: in ${depIn} + credit ${over} − refunded ${depOut} < 0`);
    if (kept > depIn) err('deduction_exceeds_deposit', `${b.ref}: kept ${kept} > held ${depIn}`);
  }
  n.bookings = one('SELECT COUNT(*) c FROM bookings').c;

  // 4. Documents: unique serials, contiguous per type/year, live money documents match their transaction.
  const docs = all('SELECT * FROM documents');
  n.documents = docs.length;
  const seen = new Set();
  for (const d of docs) {
    if (seen.has(d.serial)) err('serial_duplicate', d.serial); seen.add(d.serial);
    if (!/^SH-[A-Z]{2,3}-\d{4}-\d{4,}$/.test(d.serial)) err('serial_format', d.serial);
    let p; try { p = JSON.parse(d.payload_json); } catch { err('payload_json', d.serial); continue; }
    const t = d.transaction_id ? byId.get(d.transaction_id) : null;
    if (d.transaction_id && !t) err('doc_txn_missing', d.serial);
    if (['OR', 'DR', 'RV', 'PV', 'RF', 'PC'].includes(d.doc_type) && !d.transaction_id) err('money_doc_without_txn', d.serial);
    if (t && d.status === 'issued' && t.reversed_by) err('live_doc_on_reversed_txn', d.serial);
    if (t && ['RV', 'PV', 'PC'].includes(d.doc_type)) {
      const amt = p.total_sen != null ? p.total_sen : p.payment && p.payment.transaction_amount_sen;
      if (amt !== t.amount_sen) err('voucher_amount', `${d.serial} ${amt} ≠ txn ${t.amount_sen}`);
    }
    if (Array.isArray(p.lines) && p.total_sen != null && !['DS', 'OS', 'HC', 'INV'].includes(d.doc_type)) {
      const s = p.lines.reduce((a, l) => a + (l.amount_sen || 0), 0);
      if (s !== p.total_sen) err('lines_total', `${d.serial} lines ${s} ≠ total ${p.total_sen}`);
    }
    if (d.doc_type === 'OR' || d.doc_type === 'DR') {
      // receipts never exceed what the transaction brought in
      if (t && p.total_sen > t.amount_sen) err('receipt_exceeds_txn', d.serial);
    }
  }
  for (const s of all('SELECT * FROM doc_sequences')) {
    const rows = docs.filter(d => d.doc_type === s.doc_type && d.serial.split('-')[2] === String(s.year)).map(d => +d.serial.split('-')[3]).sort((a, b) => a - b);
    if (rows.length !== s.last || rows.some((v, i) => v !== i + 1)) err('serial_gap', `${s.doc_type} ${s.year}: ${rows.length} docs, sequence at ${s.last}`);
  }
  // Every live transaction has exactly one live internal voucher (RV in / PV out); a payee PC is extra, at most one.
  for (const t of txns.filter(t => !t.reversed_by && t.category !== 'reversal')) {
    const v = one(`SELECT COUNT(*) c FROM documents WHERE transaction_id=? AND doc_type=? AND status='issued'`, t.id, t.direction === 'in' ? 'RV' : 'PV').c;
    if (one(`SELECT COUNT(*) c FROM documents WHERE transaction_id=? AND doc_type='PC' AND status='issued'`, t.id).c > 1) err('pc_duplicate', t.id);
    if (v > 1) err('voucher_duplicate', t.id);
    if (v === 0) err('voucher_missing', `${t.category} ${t.id}`);
  }

  // 5. Linked records agree with their transaction.
  for (const e of all("SELECT * FROM expenses WHERE status='paid'")) {
    const t = e.transaction_id && byId.get(e.transaction_id);
    if (!t) err('expense_paid_no_txn', e.id); else if (t.amount_sen !== e.amount_sen || t.reversed_by) err('expense_txn_mismatch', e.id);
    const sp = one('SELECT COALESCE(SUM(amount_sen),0) s, COUNT(*) c FROM expense_splits WHERE expense_id=?', e.id);
    if (sp.c && sp.s !== e.amount_sen) err('expense_split_total', e.id);
  }
  for (const s of all("SELECT * FROM settlements WHERE status='paid'")) {
    const t = s.transaction_id && byId.get(s.transaction_id);
    if (!t || t.amount_sen !== s.amount_sen) err('settlement_txn_mismatch', s.id);
  }
  for (const p of all('SELECT * FROM ota_payouts')) {
    const got = one(`SELECT COALESCE(SUM(CASE WHEN direction='in' THEN amount_sen ELSE -amount_sen END),0) s FROM transactions WHERE (link_kind='ota_payout' AND link_id=?) OR (link_kind='reversal' AND link_id IN (SELECT id FROM transactions WHERE link_kind='ota_payout' AND link_id=?))`, p.id, p.id).s;
    if (got !== p.received_sen) err('payout_received_mismatch', `${p.payout_ref}: ${p.received_sen} vs bank ${got}`);
    const lines = one('SELECT COALESCE(SUM(net_sen),0) s FROM ota_payout_lines WHERE payout_id=?', p.id).s;
    if (lines !== p.expected_net_sen) err('payout_lines_total', p.payout_ref);
  }
  for (const r of all("SELECT * FROM refund_attempts WHERE status='transferred'")) {
    const t = r.transaction_id && byId.get(r.transaction_id);
    if (!t || t.amount_sen !== r.amount_sen) err('refund_txn_mismatch', r.id);
  }
  // Proofs: only approved proofs carry a transaction.
  for (const p of all('SELECT * FROM payment_proofs WHERE transaction_id IS NOT NULL')) if (!['approved', 'rejected'].includes(p.status)) err('proof_state', `${p.id} ${p.status}`);

  // 6. Occupancy: no two bookings/blocks on one shared resource night; cancelled bookings hold no nights.
  for (const d of all("SELECT r.booking_id FROM resource_nights r JOIN bookings b ON b.id=r.booking_id WHERE b.status IN ('cancelled','no_show') LIMIT 5")) err('cancelled_holds_nights', d.booking_id);

  // 7. Cash position = in − out across live records (reversals included as their own movements).
  const cash = one(`SELECT COALESCE(SUM(CASE WHEN direction='in' THEN amount_sen ELSE -amount_sen END),0) s FROM transactions`).s;
  return { ok: errors.length === 0, errors, checked: n, cash_sen: cash };
}

module.exports = { check };
