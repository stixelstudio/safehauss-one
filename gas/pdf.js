'use strict';
// Apps Script PDF renderer: same content as src/pdf.js (pdfkit), laid out as HTML and converted by
// Google's built-in HTML→PDF conversion. Staging documents carry the same STAGING mark and mock issuer.
const LOGO = require('../assets/brand/safehauss-logo.png'); // data: URL (esbuild dataurl loader)
const { TITLES } = require('./pdf-titles');

const rm = (sen) => (sen < 0 ? '- ' : '') + 'RM ' + (Math.abs(sen) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (s) => { if (!s) return ''; const [d, t] = String(s).split(' '); const x = new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); return t ? `${x}, ${t}` : x; };
const br = (a) => a.filter(Boolean).map(esc).join('<br>');

function html(doc, issuer = {}) {
  const p = JSON.parse(doc.payload_json);
  const staging = !!doc.staging;
  const iss = staging ? { name: 'SafeHauss (staging — issuer details not configured)', lines: ['Registration and address to be confirmed'] } : issuer;
  const lines = p.lines || (p.allocations || []).map(a => ({ description: `${a.description} [${a.target}]`, amount_sen: a.amount_sen }));
  const total = p.total_sen ?? (p.payment && p.payment.transaction_amount_sen) ?? lines.reduce((s, l) => s + l.amount_sen, 0);
  const TOTAL = { INV: 'Total payable', RF: 'Total refunded', PV: 'Total paid out', OS: 'Settlement amount payable', HC: 'Commission payable', PC: 'Amount paid', CN: 'Total credited', DS: p.transfer ? 'Refunded to guest' : 'Refund due' };
  const right = p.guest ? (doc.audience === 'internal' ? 'BOOKING' : 'TO') : (doc.doc_type === 'RV' ? 'RECEIVED FROM' : 'PAID TO');
  const toName = p.guest ? p.guest.name : (p.to ? p.to.name : '');
  const toLines = p.guest ? [p.guest.phone, 'Booking ' + (p.booking_ref || '')] : [p.title_note, p.property, p.period ? `Period ${fmtDate(p.period.from)} – ${fmtDate(p.period.to)}` : null];
  const row = (label, val, cls = '') => `<tr class="${cls}"><td>${esc(label)}</td><td class="r">${esc(val)}</td></tr>`;
  let h = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(TITLES[doc.doc_type])} ${esc(doc.serial)}</title><style>
  body{font-family:Helvetica,Arial,sans-serif;color:#2B231E;font-size:10pt;margin:0}
  .hd{width:100%;border-bottom:2px solid #C9A36B;padding-bottom:8px}.hd td{vertical-align:top}
  h1{font-size:18pt;color:#2F2620;margin:0;text-align:right}.r{text-align:right}.mut{color:#5C4F48;font-size:9pt}
  .stg{background:#FDF4DC;color:#7A5608;font-weight:bold;font-size:9pt;padding:6px 8px;margin:10px 0}
  .lab{color:#6F625B;font-weight:bold;font-size:7.5pt;text-transform:uppercase}
  .box{background:#F8F4EE;border-radius:8px;padding:8px 10px;margin:10px 0}
  table.ln{width:100%;border-collapse:collapse;margin-top:10px}table.ln th{background:#2F2620;color:#fff;font-size:9pt;text-align:left;padding:6px 10px}
  table.ln td{padding:6px 10px;border-bottom:1px solid #EEE7DF}table.ln th.r{text-align:right}
  table.tt{width:100%;margin-top:6px}table.tt td{padding:3px 10px}.tot td{font-weight:bold;font-size:11pt}
  .ok{border:1px solid #2D6650;border-radius:8px;padding:8px 10px;margin:12px 0}.ok b{color:#2D6650;font-size:9pt}
  .ft{margin-top:28px;color:#6F625B;font-size:8pt;text-align:center}.void{color:#9A3329;font-weight:bold}
  </style></head><body>
  <table class="hd"><tr><td><img src="${LOGO}" height="44"></td><td class="r"><h1>${esc(TITLES[doc.doc_type])}</h1>
  <div class="mut">${esc(doc.serial)}<br>Issued ${esc(fmtDate(doc.created_at.slice(0, 10)))}</div>${doc.status === 'void' ? '<div class="void">VOID</div>' : ''}</td></tr></table>`;
  if (staging) h += '<div class="stg">STAGING DOCUMENT — demo data, mock issuer. Not a valid receipt, invoice or tax document.</div>';
  h += `<table style="width:100%;margin-top:10px"><tr><td style="width:50%;vertical-align:top"><div class="lab">FROM</div><b>${esc(iss.name)}</b><div class="mut">${br(iss.lines || [])}</div></td>
  <td style="vertical-align:top"><div class="lab">${right}</div><b>${esc(toName)}</b><div class="mut">${br(toLines)}</div></td></tr></table>`;
  if (p.stay) h += `<div class="box"><table style="width:100%"><tr><td><div class="lab">Property</div>${esc(p.property)}</td><td><div class="lab">Check-in</div>${esc(fmtDate(p.stay.checkin))}</td><td><div class="lab">Check-out</div>${esc(fmtDate(p.stay.checkout))}</td></tr></table></div>
  <div class="mut">${esc(p.unit)} · ${esc(p.stay.pax)} guest${p.stay.pax > 1 ? 's' : ''}</div>`;
  if (p.formula) h += `<div class="box"><div class="lab">Agreement &amp; calculation</div>${esc(p.agreement || '')} · ${esc(p.formula)}</div>`;
  h += `<table class="ln"><tr><th>Description</th><th class="r">Amount (MYR)</th></tr>${lines.map(l => `<tr><td>${esc(l.description + (l.liability ? '  (refundable)' : ''))}</td><td class="r">${esc(rm(l.amount_sen))}</td></tr>`).join('')}</table><table class="tt">`;
  if (doc.doc_type === 'DS' && p.retained_sen != null) h += row('Total retained (deductions)', rm(p.retained_sen), 'mut');
  h += row(TOTAL[doc.doc_type] || 'Total received', rm(total), 'tot');
  if (p.balance_due_sen != null) h += row('Balance still due', rm(p.balance_due_sen), 'mut');
  if (p.credit_sen) h += row('Overpayment held as credit', rm(p.credit_sen), 'mut');
  h += '</table>';
  if (p.payment) h += `<div class="ok"><b>PAYMENT VERIFIED BY HOST AGAINST BANK CREDIT</b><br>Method: ${p.payment.method === 'duitnow' ? 'DuitNow QR' : 'Bank transfer'} · Reference: ${esc(p.payment.bank_ref)} · Received: ${esc(fmtDate(p.payment.received_date))}${doc.doc_type === 'RV' ? `<br>Bank credit (one transaction): ${esc(rm(p.payment.transaction_amount_sen))} · Source: ${esc(p.source)} · Verified by: ${esc(p.payment.verified_by)}` : ''}</div>`;
  if (p.transfer) { const r = p.transfer.recipient || {}; h += `<div class="ok"><b>TRANSFER CONFIRMED BY HOST (manual bank transfer)</b><br>Method: ${p.transfer.method === 'duitnow' ? 'DuitNow QR' : 'Bank transfer'} · Reference: ${esc(p.transfer.bank_ref)} · Date: ${esc(fmtDate(p.transfer.transferred_date))}<br>Recipient: ${esc(r.holder || '')}${r.bank_name ? ' · ' + esc(r.bank_name) : ''}${r.account_masked ? ' · ' + esc(r.account_masked) : ''}${r.kind === 'duitnow_qr' ? ' · own DuitNow QR' : ''}</div>`; }
  if (doc.doc_type === 'INV') h += '<p class="mut">Payment: transfer to the account shown in your SafeHauss guest link, then upload your proof there. Your receipt is issued once the host confirms the bank credit.</p>';
  if (p.note) h += `<p class="mut">${esc(p.note)}</p>`;
  h += `<div class="ft">${esc(doc.serial)} · Generated by SafeHauss ONE · Computer-generated, no signature required.${doc.audience === 'internal' ? ' INTERNAL — not for guests.' : ''}</div></body></html>`;
  return h;
}
function toBuffer(doc, issuer) { return globalThis.__SH_HTML_TO_PDF(html(doc, issuer), doc.serial + '.pdf'); }
module.exports = { html, toBuffer, TITLES };
