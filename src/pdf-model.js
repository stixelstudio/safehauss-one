'use strict';
// One layout model for every finance PDF (invoice, receipts, vouchers, statements, credit notes).
// Both renderers draw this same model: src/pdf.js (pdfkit, local server) and gas/pdf.js (HTML → PDF on Apps Script).
// Design: rounded cards on white, SafeHauss cream + light brown. English only (finance documents).
const TITLES = { INV: 'Invoice', OR: 'Official Receipt', DR: 'Deposit Receipt', RV: 'Receipt Voucher', PV: 'Payment Voucher', RF: 'Refund Receipt', DS: 'Deposit Settlement', OS: 'Owner Settlement Statement', HC: 'Host Commission Statement', PC: 'Payment Confirmation', CN: 'Credit Note' };
const COLORS = {
  ink: '#2E2520', ink2: '#5F524A', ink3: '#8A7D74', brown: '#8D7166', brownDark: '#5E4A40', accent: '#7A5340',
  cream: '#F8F2EA', creamLine: '#EADFD2', zebra: '#FBF8F4', rule: '#5E4A40', white: '#FFFFFF',
  tones: {
    due: { bg: '#FDF3DF', line: '#EBCF95', fg: '#7A5608' }, ok: { bg: '#EEF6F0', line: '#B9D9C4', fg: '#2D6650' },
    info: { bg: '#F4EEE7', line: '#DCCBB9', fg: '#5E4A40' }, internal: { bg: '#F1EEEA', line: '#D5CCC3', fg: '#4A403A' },
    void: { bg: '#FBEAE7', line: '#E7B9B1', fg: '#9A3329' }, stg: { bg: '#FFF7E0', line: '#EBCF95', fg: '#7A5608' },
  },
};
// Issuer confirmed by the owner (25 Dec 2026). Used on production documents only; staging keeps the mock issuer.
const ISSUER = { name: 'Superteam World Sdn. Bhd.', lines: ['Reg. 1496875-D · TIN C 202301002956 · trading as SafeHauss', 'A-01, 28, Jalan BBLS 2, Bandar Baru Lembah Selatan, 43800 Dengkil, Selangor', 'safehauss@gmail.com · WhatsApp +60 17-769 9017'] };
const ISSUER_STAGING = { name: 'SafeHauss (staging)', lines: ['Issuer details not configured — demo document', 'Registration and address to be confirmed'] };

const num = (sen) => (sen < 0 ? '- ' : '') + (Math.abs(sen) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rm = (sen) => (sen < 0 ? '- RM ' : 'RM ') + num(Math.abs(sen));
const dShort = (s) => { if (!s) return ''; const [d, t] = String(s).split(' '); const x = new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); return t ? `${x}, ${t12(t)}` : x; };
const t12 = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const METHOD = (m) => (m === 'duitnow' ? 'DuitNow QR' : m === 'cash' ? 'Cash' : 'Bank transfer');

function model(doc, issuer) {
  const p = JSON.parse(doc.payload_json);
  const t = doc.doc_type, staging = !!doc.staging, internal = doc.audience === 'internal';
  const iss = staging ? ISSUER_STAGING : (issuer && issuer.name ? issuer : ISSUER);
  const issued = dShort(doc.created_at.slice(0, 10));
  const lines = p.lines || (p.allocations || []).map(a => ({ description: `${a.description} (${a.target})`, amount_sen: a.amount_sen }));
  const total = p.total_sen ?? (p.payment && p.payment.transaction_amount_sen) ?? lines.reduce((s, l) => s + l.amount_sen, 0);
  const TOTAL = { INV: 'Total payable', OR: 'Total received', DR: 'Deposit received', RV: 'Total received', RF: 'Total refunded', PV: 'Total paid out', OS: 'Settlement amount payable', HC: 'Commission payable', PC: 'Amount paid', CN: 'Total credited', DS: p.transfer ? 'Refunded to guest' : 'Refund due' };
  const m = { stagingText: 'Staging · demo data, mock issuer · not a valid receipt, invoice or tax document', title: TITLES[t], serial: doc.serial, date: issued, void: doc.status === 'void', staging, issuer: iss, internal, sections: [], notes: [] };

  // status banner
  const checkin = p.stay && p.stay.checkin ? dShort(p.stay.checkin.split(' ')[0]) : null;
  const B = {
    INV: [checkin ? `Invoice · payment due by ${checkin} (check-in)` : 'Invoice · payment due', 'due'],
    OR: ['Official receipt · payment received', 'ok'], DR: ['Deposit receipt · refundable deposit held', 'ok'],
    RV: ['Receipt voucher · internal record', 'internal'], PV: ['Payment voucher · internal record', 'internal'],
    RF: ['Refund receipt · refund transferred', 'ok'], DS: [p.transfer ? 'Deposit settlement · refund transferred' : 'Deposit settlement · no transfer made', p.transfer ? 'ok' : 'info'],
    OS: [p.period ? `Statement · ${dShort(p.period.from)} to ${dShort(p.period.to)}` : 'Statement', 'info'],
    HC: [p.period ? `Statement · ${dShort(p.period.from)} to ${dShort(p.period.to)}` : 'Statement', 'info'],
    PC: ['Payment confirmation · paid', 'ok'], CN: ['Credit note · correction', 'info'],
  }[t] || [TITLES[t], 'info'];
  m.banner = m.void ? { text: 'Void · this document has been cancelled', tone: 'void' } : { text: B[0], tone: B[1] };

  // who + document details
  if (p.guest) {
    const label = { INV: 'Billed to', OR: 'Received from', DR: 'Received from', RF: 'Refund to', DS: 'Prepared for', CN: 'Issued to' }[t] || 'Booking guest';
    m.party = { label, name: p.guest.name, lines: [p.guest.phone, p.property, p.unit].filter(Boolean) };
    m.details = [['Issue date', issued], ['Booking', p.booking_ref]];
    if (p.stay) m.details.push(['Check-in', dShort(p.stay.checkin)], ['Check-out', dShort(p.stay.checkout)], ['Guests', `${p.stay.pax} guest${p.stay.pax > 1 ? 's' : ''}`]);
  } else {
    const label = { RV: 'Received from', PV: 'Paid to', OS: 'Prepared for', HC: 'Prepared for', PC: 'Paid to', CN: 'Issued to' }[t] || 'To';
    m.party = { label, name: (p.to && p.to.name) || '', lines: [p.title_note, p.property].filter(Boolean) };
    m.details = [['Issue date', issued]];
    if (p.period) m.details.push(['Period', `${dShort(p.period.from)} – ${dShort(p.period.to)}`]);
    if (p.agreement) m.details.push(['Agreement', p.agreement]);
  }
  if (p.payment) m.details.push(['Payment date', dShort(p.payment.received_date)], ['Method', METHOD(p.payment.method)]);
  if (p.transfer) m.details.push(['Transfer date', dShort(p.transfer.transferred_date)], ['Method', METHOD(p.transfer.method)]);

  // line items
  m.sections.push({ heading: 'Details', cols: ['Description', 'Amount (RM)'],
    rows: lines.map(l => [l.description + (l.liability && !/refundable/i.test(l.description) ? ' (refundable)' : ''), num(l.amount_sen)]),
    total: [TOTAL[t] || 'Total', num(total)] });
  // Host allowance slip (payslip-style): income − deductions = net allowance
  if (t === 'HC' && p.slip) {
    const sl = p.slip, inc = sl.income.reduce((x, l) => x + l.amount_sen, 0), ded = sl.deductions.reduce((x, l) => x + l.amount_sen, 0);
    m.title = 'Host Allowance Slip';
    if (!m.void) m.banner = { text: `Allowance slip · ${p.period ? dShort(p.period.from) + ' to ' + dShort(p.period.to) : ''}`, tone: 'info' };
    m.party.label = 'Host';
    m.details = [['Issue date', issued], ['Period', p.period ? `${dShort(p.period.from)} – ${dShort(p.period.to)}` : '—'], ['Property', p.property || '—'], ['Bookings counted', `${sl.bookings}${sl.excluded ? ` (${sl.excluded} not yet counted)` : ''}`], ['Agreement', p.agreement || '—']];
    m.sections = [
      { heading: 'Income', cols: ['Booking', 'Amount (RM)'], rows: sl.income.map(l => [l.description, num(l.amount_sen)]), total: ['Gross income', num(inc)] },
      { heading: 'Deductions', cols: ['Description', 'Amount (RM)'], rows: sl.deductions.length ? sl.deductions.map(l => [l.description, num(l.amount_sen)]) : [['No deductions this period', num(0)]], total: ['Total deductions', num(ded)] },
    ];
    if (!sl.residual) m.sections.push({ heading: 'Allowance calculation', cols: ['Agreement', 'Amount (RM)'], rows: [[p.formula, num(total)]], total: ['Net allowance', num(total)] });
    m.summary = [['Gross income', rm(inc)], ['Total deductions', rm(ded)], ['Net allowance', rm(total)]];
    const r = sl.paid_to || {};
    m.card = { heading: 'Paid to', tone: 'ok', rows: [['Name', r.holder || p.to && p.to.name || '—'], ...(r.account_masked ? [['Account', r.account_masked]] : []), ['Method', 'Bank transfer']], note: 'The transfer is recorded in SafeHauss with its own Payment Voucher (PV) and Payment Confirmation.' };
    m.notes = [['How this is worked out', sl.residual ? 'Net allowance = booking income - platform fees - property costs - owner share for the same period. Refundable deposits are not income.' : 'Net allowance follows the agreement shown above. Deductions are listed for reference.']];
    if (p.note) m.notes.push(['Note', p.note]);
    m.footer = [staging ? `${iss.name} · ${m.serial}` : `Superteam World Sdn. Bhd. (1496875-D) · TIN C 202301002956 · ${m.serial}`, 'Computer generated by SafeHauss ONE. No signature is required. Allowance statement — not an employment payslip.'];
    return m;
  }
  if (p.formula) m.formula = `${p.agreement ? p.agreement + ' · ' : ''}${p.formula}`;

  // summary card: three figures, the last one highlighted
  const dep = lines.filter(l => l.liability).reduce((s, l) => s + l.amount_sen, 0);
  if (t === 'INV') m.summary = [['Room & extras', rm(total - dep)], ['Refundable deposit', rm(dep)], ['Total payable', rm(total)]];
  else if (t === 'OR') m.summary = [['Payment date', dShort(p.payment.received_date)], ['Balance still due', rm(p.balance_due_sen || 0)], ['Total received', rm(total)]];
  else if (t === 'DR') m.summary = [['Payment date', dShort(p.payment.received_date)], ['Method', METHOD(p.payment.method)], ['Deposit held', rm(total)]];
  else if (t === 'RV') m.summary = [['Date received', p.payment ? dShort(p.payment.received_date) : issued], [p.credit_sen ? 'Held as credit' : 'Method', p.credit_sen ? rm(p.credit_sen) : (p.payment ? METHOD(p.payment.method) : '—')], ['Total received', rm(total)]];
  else if (t === 'DS') m.summary = [['Deposit received', rm((lines[0] || {}).amount_sen || 0)], ['Deductions', rm(p.retained_sen || 0)], [TOTAL.DS, rm(total)]];
  else if (t === 'OS' || t === 'HC') m.summary = [['Property', p.property || '—'], ['Period', p.period ? `${dShort(p.period.from)} – ${dShort(p.period.to)}` : '—'], [TOTAL[t], rm(total)]];
  else if (p.transfer) m.summary = [['Transfer date', dShort(p.transfer.transferred_date)], ['Method', METHOD(p.transfer.method)], [TOTAL[t] || 'Total', rm(total)]];
  else m.summary = [['Issue date', issued], ['Document', m.serial], [TOTAL[t] || 'Total', rm(total)]];

  // payment / transfer card
  if (p.payment) {
    const rows = [['Method', METHOD(p.payment.method)], ['Bank reference', p.payment.bank_ref], ['Received on', dShort(p.payment.received_date)]];
    if (t === 'RV') rows.push(['Bank credit (one transaction)', rm(p.payment.transaction_amount_sen)], ['Source', p.source || '—'], ['Verified by', p.payment.verified_by]);
    m.card = { heading: 'Payment verified', tone: 'ok', rows, note: 'Checked by the host against the bank credit before this document was issued.' };
  } else if (p.transfer) {
    const r = p.transfer.recipient || {};
    const rows = [['Method', METHOD(p.transfer.method)], ['Bank reference', p.transfer.bank_ref], ['Transfer date', dShort(p.transfer.transferred_date)], ['Recipient', r.holder || '—']];
    if (r.bank_name) rows.push(['Bank', r.bank_name]);
    if (r.account_masked) rows.push(['Account', r.account_masked]);
    if (r.kind === 'duitnow_qr') rows.push(['Paid to', "Recipient's own DuitNow QR"]);
    m.card = { heading: 'Transfer confirmed', tone: 'ok', rows, note: 'Manual bank transfer confirmed by the host.' };
  } else if (t === 'INV') {
    m.card = { heading: 'How to pay', tone: 'info', rows: [['Pay through', 'Your SafeHauss guest link'], ['Options', 'Bank transfer or DuitNow QR'], ['Reference', p.booking_ref || doc.serial], ['After paying', 'Upload your transfer slip in the link']],
      note: 'Your official receipt is issued once the host confirms the bank credit.' };
  }
  if (p.note) m.notes.push(['Note', p.note]);
  if (t === 'INV') m.notes.push(['Terms', 'The refundable deposit is returned after checkout and inspection, less any itemised, evidence-based deductions.']);
  m.footer = [staging ? `${iss.name} · ${m.serial}` : `Superteam World Sdn. Bhd. (1496875-D) · TIN C 202301002956 · ${m.serial}`, `Computer generated by SafeHauss ONE. No signature is required.${internal ? ' Internal record — not for guests.' : ''}`];
  return m;
}
module.exports = { model, TITLES, COLORS, rm, num };
