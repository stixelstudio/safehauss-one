'use strict';
// English A4 PDFs rendered from the document register payload (text-based, not screenshots).
// Layout comes from src/pdf-model.js (shared with the Apps Script renderer, gas/pdf.js): rounded cards,
// SafeHauss cream + light brown. Staging documents carry a visible STAGING mark and a mock issuer;
// no fake signatures, never "paid" unless a verified transaction exists (the payload only exists after one).
const path = require('path');
const PDFDocument = require('pdfkit');
const { ROOT } = require('./core');
const { model, TITLES, COLORS: C } = require('./pdf-model');

const X = 42, R = 10; // page margin, card radius

function render(doc, issuer) {
  const m = model(doc, issuer);
  const pdf = new PDFDocument({ size: 'A4', margin: X, bufferPages: true, info: { Title: `${m.title} ${m.serial}`, Author: 'SafeHauss', Subject: m.serial } });
  const W = pdf.page.width - 2 * X, BOTTOM = pdf.page.height - 70;
  const tone = (k) => C.tones[k] || C.tones.info;
  const H = (s, w, size = 9, font = 'Helvetica') => pdf.font(font).fontSize(size).heightOfString(String(s), { width: w });
  let y = 40;
  const room = (need) => { if (y + need > BOTTOM) { pdf.addPage(); y = 44; } };

  // header: badge + issuer | title, date, serial
  pdf.roundedRect(X, y, 46, 46, 10).fillAndStroke(C.cream, C.creamLine);
  pdf.image(path.join(ROOT, 'assets/brand/icon-192.png'), X + 3, y + 3, { width: 40 });
  pdf.fillColor(C.ink).font('Helvetica-Bold').fontSize(12).text(m.issuer.name, X + 58, y + 2, { width: W * 0.58 - 58 });
  pdf.fillColor(C.ink3).font('Helvetica').fontSize(8.5);
  pdf.fontSize(8); for (const l of m.issuer.lines) pdf.text(l, X + 58, pdf.y, { width: W * 0.58 - 58 });
  const issBottom = pdf.y;
  const TX = X + W * 0.6, TW = W * 0.4, ts = m.title.length > 18 ? 14 : 19;
  pdf.fillColor(C.ink).font('Helvetica-Bold').fontSize(ts).text(m.title.toUpperCase(), TX, y + (19 - ts) / 2, { width: TW, align: 'right' });
  pdf.fillColor(C.accent).fontSize(9.5).text(m.date, TX, pdf.y + 1, { width: TW, align: 'right' });
  pdf.fillColor(C.ink3).font('Helvetica').fontSize(9).text(m.serial, TX, pdf.y, { width: TW, align: 'right' });
  y = Math.max(pdf.y, issBottom, y + 50) + 10;
  pdf.moveTo(X, y).lineTo(X + W, y).lineWidth(2).strokeColor(C.rule).stroke();
  y += 14;

  // status banner (+ staging mark)
  const pill = (text, t, h = 26, cs = 1.4) => {
    const c = tone(t);
    pdf.roundedRect(X, y, W, h, R).lineWidth(1).fillAndStroke(c.bg, c.line);
    pdf.fillColor(c.fg).font('Helvetica-Bold').fontSize(8.5).text(text.toUpperCase(), X + 12, y + (h - 9) / 2, { width: W - 24, align: 'center', characterSpacing: cs, lineBreak: false });
    y += h + 10;
  };
  pill(m.banner.text, m.banner.tone);
  if (m.staging) pill(m.stagingText, 'stg', 24, .5);

  // party + document details card
  {
    const half = Math.ceil(m.details.length / 2), cw = W / 2 - 24;
    const kvH = m.details.length * 13.5;
    const leftH = 14 + H(m.party.name, cw, 12.5, 'Helvetica-Bold') + m.party.lines.reduce((s, l) => s + H(l, cw, 9), 0);
    const h = Math.max(leftH, 14 + kvH) + 28;
    room(h);
    pdf.roundedRect(X, y, W, h, 14).lineWidth(1).fillAndStroke(C.cream, C.creamLine);
    let ly = y + 14;
    pdf.fillColor(C.ink3).font('Helvetica').fontSize(8.5).text(m.party.label, X + 16, ly); ly += 13;
    pdf.fillColor(C.ink).font('Helvetica-Bold').fontSize(12.5).text(m.party.name, X + 16, ly, { width: cw }); ly = pdf.y + 2;
    pdf.fillColor(C.ink2).font('Helvetica').fontSize(9);
    for (const l of m.party.lines) { pdf.text(l, X + 16, ly, { width: cw }); ly = pdf.y; }
    const rx = X + W / 2 + 8; let ry = y + 14;
    pdf.fillColor(C.ink3).fontSize(8.5).text('Document details', rx, ry); ry += 14;
    for (const [k, v] of [...m.details.slice(0, half), ...m.details.slice(half)]) {
      pdf.fillColor(C.ink3).fontSize(8.5).text(k, rx, ry, { width: 88 });
      pdf.fillColor(C.ink).fontSize(9).text(String(v), rx + 90, ry, { width: W / 2 - 112, lineBreak: false, ellipsis: true });
      ry += 13.5;
    }
    y += h + 18;
  }

  // line-item tables: rounded, dark brown header, zebra rows, total row
  const AMT = 110;
  for (const s of m.sections) {
    room(60);
    pdf.fillColor(C.accent).font('Helvetica-Bold').fontSize(9).text(s.heading.toUpperCase(), X, y, { characterSpacing: 1.4 }); y += 16;
    const rows = [...s.rows.map(r => ({ r })), { r: s.total, tot: true }];
    let i = 0;
    while (i < rows.length) {
      // draw as many rows as fit on this page inside one rounded box
      const top = y; const hh = 24; let yy = top + hh; const drawn = [];
      while (i < rows.length) {
        const rh = Math.max(24, H(rows[i].r[0], W - AMT - 36, 9, rows[i].tot ? 'Helvetica-Bold' : 'Helvetica') + 12);
        if (yy + rh > BOTTOM && drawn.length) break;
        drawn.push({ ...rows[i], y: yy, h: rh, z: i % 2 === 1 }); yy += rh; i++;
      }
      pdf.save(); pdf.roundedRect(X, top, W, yy - top, 12).clip();
      pdf.rect(X, top, W, yy - top).fill(C.white);
      pdf.rect(X, top, W, hh).fill(C.brownDark);
      for (const d of drawn) if (d.tot || d.z) pdf.rect(X, d.y, W, d.h).fill(d.tot ? C.cream : C.zebra);
      pdf.restore();
      pdf.fillColor(C.white).font('Helvetica-Bold').fontSize(8.5).text(s.cols[0], X + 12, top + 8).text(s.cols[1], X, top + 8, { width: W - 12, align: 'right' });
      for (const d of drawn) {
        pdf.moveTo(X, d.y).lineTo(X + W, d.y).lineWidth(.6).strokeColor(C.creamLine).stroke();
        pdf.fillColor(C.ink).font(d.tot ? 'Helvetica-Bold' : 'Helvetica').fontSize(9)
          .text(d.r[0], X + 12, d.y + 6, { width: W - AMT - 36 }).text(d.r[1], X + W - AMT - 12, d.y + 6, { width: AMT, align: 'right' });
      }
      pdf.roundedRect(X, top, W, yy - top, 12).lineWidth(1).strokeColor(C.creamLine).stroke();
      y = yy + 16;
      if (i < rows.length) { pdf.addPage(); y = 44; }
    }
  }
  if (m.formula) {
    const h = H(m.formula, W - 24, 8.5) + 16; room(h);
    pdf.roundedRect(X, y - 4, W, h, R).lineWidth(1).fillAndStroke(C.cream, C.creamLine);
    pdf.fillColor(C.ink2).font('Helvetica').fontSize(8.5).text('Agreement & calculation: ' + m.formula, X + 12, y + 4, { width: W - 24 });
    y += h + 12;
  }

  // summary card
  room(70);
  pdf.roundedRect(X, y, W, 62, 14).lineWidth(1).fillAndStroke(C.cream, C.creamLine);
  m.summary.forEach(([k, v], i) => {
    const cx = X + 16 + i * (W - 32) / 3, hi = i === m.summary.length - 1;
    pdf.fillColor(C.ink3).font('Helvetica').fontSize(7.5).text(String(k).toUpperCase(), cx, y + 14, { width: (W - 32) / 3 - 8, characterSpacing: .5 });
    const cw = (W - 32) / 3 - 8; let fs = hi ? 16 : 12.5;
    pdf.font('Helvetica-Bold'); while (fs > 8 && pdf.fontSize(fs).widthOfString(String(v)) > cw) fs -= .5;
    pdf.fillColor(hi ? C.accent : C.ink).fontSize(fs).text(String(v), cx, y + 28 + ((hi ? 16 : 12.5) - fs) / 2, { width: cw, lineBreak: false });
  });
  y += 62 + 18;

  // payment / transfer / how-to-pay card
  if (m.card) {
    const c = tone(m.card.tone);
    const h = 30 + m.card.rows.length * 14 + (m.card.note ? 16 : 0) + 6; room(h);
    pdf.roundedRect(X, y, W, h, 14).lineWidth(1).fillAndStroke(c.bg, c.line);
    pdf.fillColor(c.fg).font('Helvetica-Bold').fontSize(8.5).text(m.card.heading.toUpperCase(), X + 16, y + 12, { characterSpacing: 1.4 });
    let ry = y + 30;
    for (const [k, v] of m.card.rows) {
      pdf.fillColor(C.ink3).font('Helvetica').fontSize(8.5).text(k, X + 16, ry, { width: 150 });
      pdf.fillColor(C.ink).fontSize(9).text(String(v), X + 170, ry, { width: W - 190, lineBreak: false, ellipsis: true });
      ry += 14;
    }
    if (m.card.note) pdf.fillColor(c.fg).fontSize(8).text(m.card.note, X + 16, ry + 4, { width: W - 32 });
    y += h + 18;
  }
  for (const [k, v] of m.notes) {
    const h = 14 + H(v, W, 8.5); room(h);
    pdf.fillColor(C.ink).font('Helvetica-Bold').fontSize(9).text(k, X, y);
    pdf.fillColor(C.ink2).font('Helvetica').fontSize(8.5).text(v, X, y + 13, { width: W });
    y = pdf.y + 10;
  }

  // footer on every page
  const range = pdf.bufferedPageRange();
  for (let p = range.start; p < range.start + range.count; p++) {
    pdf.switchToPage(p);
    pdf.page.margins.bottom = 0; // footer sits below the text area; don't let it spill onto a new page
    const fy = pdf.page.height - 56;
    pdf.moveTo(X, fy).lineTo(X + W, fy).lineWidth(.6).strokeColor(C.creamLine).stroke();
    pdf.fillColor(C.ink3).font('Helvetica').fontSize(7.5).text(m.footer[0], X, fy + 7, { width: W - 80, lineBreak: false })
      .text(m.footer[1], X, fy + 18, { width: W - 80, lineBreak: false })
      .text(`Page ${p - range.start + 1} of ${range.count}`, X, fy + 18, { width: W, align: 'right', lineBreak: false });
  }
  return pdf;
}
function toBuffer(doc, issuer) {
  return new Promise((resolve, reject) => { const pdf = render(doc, issuer); const ch = []; pdf.on('data', c => ch.push(c)); pdf.on('end', () => resolve(Buffer.concat(ch))); pdf.on('error', reject); pdf.end(); });
}
module.exports = { render, toBuffer, TITLES };
