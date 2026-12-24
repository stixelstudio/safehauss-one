'use strict';
// English A4 PDFs rendered from the document register payload (text-based, not screenshots).
// Staging documents carry a visible STAGING mark and a mock issuer; no fake signatures, never "paid"
// unless a verified transaction exists (the payload only exists after one).
const path = require('path');
const PDFDocument = require('pdfkit');
const { ROOT } = require('./core');

const C = { ink: '#2B231E', ink2: '#5C4F48', ink3: '#6F625B', mocha: '#2F2620', accent: '#604B3E', sand: '#F1E9DF', sand50: '#F8F4EE', line: '#EEE7DF', gold: '#C9A36B', warn: '#7A5608', warnBg: '#FDF4DC', ok: '#2D6650' };
const TITLES = { INV: 'Invoice', OR: 'Official Receipt', DR: 'Deposit Receipt', RV: 'Receipt Voucher (internal)', PV: 'Payment Voucher (internal)', RF: 'Refund Receipt', DS: 'Deposit Settlement Statement', OS: 'Owner Settlement Statement', HC: 'Host Commission Statement', PC: 'Payment Confirmation', CN: 'Credit Note' };
const rm = (sen) => (sen < 0 ? '- ' : '') + 'RM ' + (Math.abs(sen) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (s) => { if (!s) return ''; const [d, t] = String(s).split(' '); const x = new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); return t ? `${x}, ${t}` : x; };

function render(doc, issuer = {}) {
  const p = JSON.parse(doc.payload_json);
  const staging = !!doc.staging;
  const pdf = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `${TITLES[doc.doc_type]} ${doc.serial}`, Author: 'SafeHauss', Subject: doc.serial } });
  const W = pdf.page.width - 100;
  // header
  pdf.image(path.join(ROOT, 'assets/brand/safehauss-logo.png'), 50, 42, { height: 44 });
  pdf.font('Helvetica-Bold').fontSize(18).fillColor(C.mocha).text(TITLES[doc.doc_type], 50, 46, { width: W, align: 'right' });
  pdf.font('Helvetica').fontSize(10).fillColor(C.ink2).text(doc.serial, { width: W, align: 'right' })
    .text('Issued ' + fmtDate(doc.created_at.slice(0, 10)), { width: W, align: 'right' });
  if (doc.status === 'void') pdf.fillColor('#9A3329').font('Helvetica-Bold').text('VOID', { width: W, align: 'right' });
  let y = 104;
  pdf.moveTo(50, y).lineTo(50 + W, y).lineWidth(1.5).strokeColor(C.gold).stroke();
  y += 10;
  if (staging) {
    pdf.rect(50, y, W, 22).fill(C.warnBg);
    pdf.fillColor(C.warn).font('Helvetica-Bold').fontSize(9).text('STAGING DOCUMENT — demo data, mock issuer. Not a valid receipt, invoice or tax document.', 58, y + 7, { width: W - 16 });
    y += 30;
  }
  // issuer / recipient
  const iss = staging ? { name: 'SafeHauss (staging — issuer details not configured)', lines: ['Registration and address to be confirmed'] } : issuer;
  pdf.fillColor(C.ink3).font('Helvetica-Bold').fontSize(8).text('FROM', 50, y).text(p.guest ? (doc.audience === 'internal' ? 'BOOKING' : 'TO') : (doc.doc_type === 'RV' ? 'RECEIVED FROM' : 'PAID TO'), 50 + W / 2, y);
  pdf.fillColor(C.ink).font('Helvetica-Bold').fontSize(10).text(iss.name, 50, y + 12, { width: W / 2 - 10 });
  pdf.font('Helvetica').fontSize(9).fillColor(C.ink2).text((iss.lines || []).join('\n'), { width: W / 2 - 10 });
  pdf.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(p.guest ? p.guest.name : (p.to ? p.to.name : ''), 50 + W / 2, y + 12, { width: W / 2 });
  pdf.font('Helvetica').fontSize(9).fillColor(C.ink2).text((p.guest ? [p.guest.phone, 'Booking ' + (p.booking_ref || '')]
    : [p.title_note, p.property, p.period ? `Period ${fmtDate(p.period.from)} – ${fmtDate(p.period.to)}` : null]).filter(Boolean).join('\n'), { width: W / 2 });
  y += 62;
  // stay box
  if (p.stay) {
    pdf.roundedRect(50, y, W, 46, 8).fill(C.sand50);
    const col = (x, label, val) => { pdf.fillColor(C.ink3).font('Helvetica-Bold').fontSize(7.5).text(label.toUpperCase(), x, y + 9); pdf.fillColor(C.ink).font('Helvetica').fontSize(9.5).text(val, x, y + 21, { width: W / 3 - 14 }); };
    col(60, 'Property', `${p.property}\n`.trim()); col(60 + W / 3, 'Check-in', fmtDate(p.stay.checkin)); col(60 + 2 * W / 3, 'Check-out', fmtDate(p.stay.checkout));
    y += 54;
    pdf.fillColor(C.ink2).fontSize(9).text(`${p.unit} · ${p.stay.pax} guest${p.stay.pax > 1 ? 's' : ''}`, 60, y);
    y += 20;
  }
  if (p.formula) {
    pdf.roundedRect(50, y, W, 40, 8).fill(C.sand50);
    pdf.fillColor(C.ink3).font('Helvetica-Bold').fontSize(7.5).text('AGREEMENT & CALCULATION', 60, y + 8);
    pdf.fillColor(C.ink).font('Helvetica').fontSize(9.5).text(`${p.agreement || ''} · ${p.formula}`, 60, y + 20, { width: W - 20 });
    y += 50;
  }
  // lines
  const lines = p.lines || (p.allocations || []).map(a => ({ description: `${a.description} [${a.target}]`, amount_sen: a.amount_sen }));
  pdf.rect(50, y, W, 22).fill(C.mocha);
  pdf.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9).text('Description', 60, y + 7).text('Amount (MYR)', 50, y + 7, { width: W - 10, align: 'right' });
  y += 26;
  pdf.font('Helvetica').fontSize(10).fillColor(C.ink);
  for (const l of lines) {
    const h = Math.max(20, pdf.heightOfString(l.description, { width: W - 140 }) + 8);
    pdf.text(l.description + (l.liability ? '  (refundable)' : ''), 60, y + 4, { width: W - 140 }).text(rm(l.amount_sen), 50, y + 4, { width: W - 10, align: 'right' });
    y += h; pdf.moveTo(50, y).lineTo(50 + W, y).lineWidth(.5).strokeColor(C.line).stroke();
  }
  const total = p.total_sen ?? (p.payment && p.payment.transaction_amount_sen) ?? lines.reduce((s, l) => s + l.amount_sen, 0);
  y += 8;
  const TOTAL = { INV: 'Total payable', RF: 'Total refunded', PV: 'Total paid out', OS: 'Settlement amount payable', HC: 'Commission payable', PC: 'Amount paid', CN: 'Total credited', DS: p.transfer ? 'Refunded to guest' : 'Refund due' };
  if (doc.doc_type === 'DS' && p.retained_sen != null) { pdf.font('Helvetica').fontSize(9.5).fillColor(C.ink2).text('Total retained (deductions)', 60, y).text(rm(p.retained_sen), 50, y, { width: W - 10, align: 'right' }); y += 18; pdf.fillColor(C.ink); }
  pdf.font('Helvetica-Bold').fontSize(11).text(TOTAL[doc.doc_type] || 'Total received', 60, y).text(rm(total), 50, y, { width: W - 10, align: 'right' });
  y += 20;
  if (p.balance_due_sen != null) { pdf.font('Helvetica').fontSize(9.5).fillColor(C.ink2).text('Balance still due', 60, y).text(rm(p.balance_due_sen), 50, y, { width: W - 10, align: 'right' }); y += 16; }
  if (p.credit_sen) { pdf.font('Helvetica').fontSize(9.5).fillColor(C.ink2).text('Overpayment held as credit', 60, y).text(rm(p.credit_sen), 50, y, { width: W - 10, align: 'right' }); y += 16; }
  // payment block (receipts only exist after verified credit)
  if (p.payment) {
    y += 10;
    pdf.roundedRect(50, y, W, 50, 8).lineWidth(1).strokeColor(C.ok).stroke();
    pdf.fillColor(C.ok).font('Helvetica-Bold').fontSize(9).text('PAYMENT VERIFIED BY HOST AGAINST BANK CREDIT', 60, y + 9);
    pdf.fillColor(C.ink).font('Helvetica').fontSize(9.5).text(`Method: ${p.payment.method === 'duitnow' ? 'DuitNow QR' : 'Bank transfer'}   ·   Reference: ${p.payment.bank_ref}   ·   Received: ${fmtDate(p.payment.received_date)}`, 60, y + 25, { width: W - 20 });
    if (doc.doc_type === 'RV') pdf.text(`Bank credit (one transaction): ${rm(p.payment.transaction_amount_sen)}   ·   Source: ${p.source}   ·   Verified by: ${p.payment.verified_by}`, 60, y + 37, { width: W - 20 });
    y += 60;
  }
  if (p.transfer) {
    y += 10;
    const r = p.transfer.recipient || {};
    pdf.roundedRect(50, y, W, 50, 8).lineWidth(1).strokeColor(C.ok).stroke();
    pdf.fillColor(C.ok).font('Helvetica-Bold').fontSize(9).text('TRANSFER CONFIRMED BY HOST (manual bank transfer)', 60, y + 9);
    pdf.fillColor(C.ink).font('Helvetica').fontSize(9.5).text(`Method: ${p.transfer.method === 'duitnow' ? 'DuitNow QR' : 'Bank transfer'}   ·   Reference: ${p.transfer.bank_ref}   ·   Date: ${fmtDate(p.transfer.transferred_date)}`, 60, y + 25, { width: W - 20 })
      .text(`Recipient: ${r.holder || ''}${r.bank_name ? ' · ' + r.bank_name : ''}${r.account_masked ? ' · ' + r.account_masked : ''}${r.kind === 'duitnow_qr' ? ' · own DuitNow QR' : ''}`, 60, y + 37, { width: W - 20 });
    y += 60;
  }
  if (doc.doc_type === 'INV') { y += 6; pdf.fillColor(C.ink2).font('Helvetica').fontSize(9).text('Payment: transfer to the account shown in your SafeHauss guest link, then upload your proof there. Your receipt is issued once the host confirms the bank credit.', 50, y, { width: W }); y += 30; }
  if (p.note) { y += 4; pdf.fillColor(C.ink2).font('Helvetica').fontSize(9).text(p.note, 50, y, { width: W }); }
  // footer
  pdf.fillColor(C.ink3).fontSize(8).text(`${doc.serial} · Generated by SafeHauss ONE · Computer-generated, no signature required.${doc.audience === 'internal' ? ' INTERNAL — not for guests.' : ''}`, 50, pdf.page.height - 62, { width: W, align: 'center' });
  return pdf;
}
function toBuffer(doc, issuer) {
  return new Promise((resolve, reject) => { const pdf = render(doc, issuer); const ch = []; pdf.on('data', c => ch.push(c)); pdf.on('end', () => resolve(Buffer.concat(ch))); pdf.on('error', reject); pdf.end(); });
}
module.exports = { render, toBuffer, TITLES };
