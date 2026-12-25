'use strict';
// Apps Script PDF renderer: the shared layout model (src/pdf-model.js) as HTML, converted by Google's
// built-in HTML→PDF conversion. Tables only (no flex/grid) so the converter lays it out reliably.
const MARK = require('../assets/brand/icon-192.png'); // data: URL (esbuild dataurl loader)
const { model, TITLES, COLORS: C } = require('../src/pdf-model');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function html(doc, issuer) {
  const m = model(doc, issuer);
  const tone = (k) => C.tones[k] || C.tones.info;
  const bn = tone(m.banner.tone);
  const kv = (rows) => rows.map(([k, v]) => `<tr><td class="k">${esc(k)}</td><td class="v">${esc(v)}</td></tr>`).join('');
  const half = Math.ceil(m.details.length / 2);
  let h = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(m.title)} ${esc(m.serial)}</title><style>
  @page{size:A4;margin:16mm 15mm 14mm}
  body{font-family:Helvetica,Arial,sans-serif;color:${C.ink};font-size:9.5pt;margin:0;line-height:1.35}
  table{border-collapse:separate;border-spacing:0;width:100%}td,th{vertical-align:top}
  .hd td{vertical-align:top}.badge{width:46px;height:46px;border-radius:10px;background:${C.cream};border:1px solid ${C.creamLine};text-align:center}
  .badge img{width:40px;height:40px;margin-top:3px}
  .iss{padding-left:12px}.iss b{font-size:12pt;color:${C.ink}}.iss div{color:${C.ink3};font-size:8.5pt}
  .tt{text-align:right}.tt h1{margin:0;font-size:19pt;letter-spacing:.3px;color:${C.ink}}.tt .dt{color:${C.accent};font-weight:bold;font-size:9.5pt}.tt .sr{color:${C.ink3};font-size:9pt}
  .rule{border-top:2px solid ${C.rule};margin:12px 0 14px}
  .banner{border-radius:10px;padding:8px 12px;text-align:center;font-weight:bold;font-size:8.5pt;letter-spacing:1.6px;text-transform:uppercase;margin-bottom:12px}
  .stg{background:${C.tones.stg.bg};border:1px solid ${C.tones.stg.line};color:${C.tones.stg.fg};border-radius:10px;padding:7px 12px;font-size:8.5pt;font-weight:bold;margin-bottom:12px}
  .card{background:${C.cream};border:1px solid ${C.creamLine};border-radius:14px;padding:14px 16px;margin-bottom:16px}
  .lab{color:${C.ink3};font-size:8.5pt}.nm{font-size:12.5pt;font-weight:bold;color:${C.ink};margin:2px 0 3px}.pl{color:${C.ink2};font-size:9pt}
  .k{color:${C.ink3};font-size:8.5pt;padding:1px 10px 1px 0;width:42%}.v{color:${C.ink};font-size:9pt;padding:1px 0}
  h2{color:${C.accent};font-size:9pt;letter-spacing:1.4px;text-transform:uppercase;margin:4px 0 7px}
  .tbl{border:1px solid ${C.creamLine};border-radius:12px;overflow:hidden;margin-bottom:16px}
  .tbl th{background:${C.brownDark};color:#fff;font-size:8.5pt;text-align:left;padding:7px 12px}
  .tbl td{padding:7px 12px;border-top:1px solid ${C.creamLine};font-size:9pt}.tbl tr.z td{background:${C.zebra}}
  .tbl .r{text-align:right;white-space:nowrap}.tbl tr.tot td{background:${C.cream};font-weight:bold}
  .sum td{width:33%;padding:0 8px 0 0}.sl{color:${C.ink3};font-size:7.5pt;text-transform:uppercase;letter-spacing:.6px}.sv{font-size:12.5pt;font-weight:bold;color:${C.ink};margin-top:3px}
  .sv.hi{font-size:16pt;color:${C.accent}}
  .pc{border-radius:14px;padding:12px 16px;margin-bottom:16px}.pc h3{margin:0 0 6px;font-size:8.5pt;letter-spacing:1.4px;text-transform:uppercase}
  .pc .k{width:30%}.pc .pn{font-size:8pt;margin-top:6px}
  .fx{background:${C.cream};border:1px solid ${C.creamLine};border-radius:10px;padding:8px 12px;margin:-6px 0 16px;font-size:8.5pt;color:${C.ink2}}
  .nt b{display:block;font-size:9pt;color:${C.ink}}.nt p{margin:1px 0 10px;color:${C.ink2};font-size:8.5pt}
  .ft{border-top:1px solid ${C.creamLine};margin-top:26px;padding-top:7px;color:${C.ink3};font-size:7.5pt}
  </style></head><body>
  <table class="hd"><tr><td style="width:50px"><div class="badge"><img src="${MARK}"></div></td>
  <td class="iss"><b>${esc(m.issuer.name)}</b>${m.issuer.lines.map(l => `<div>${esc(l)}</div>`).join('')}</td>
  <td class="tt" style="width:48%"><h1${m.title.length > 18 ? ' style="font-size:14pt"' : ''}>${esc(m.title.toUpperCase())}</h1><div class="dt">${esc(m.date)}</div><div class="sr">${esc(m.serial)}</div></td></tr></table>
  <div class="rule"></div>
  <div class="banner" style="background:${bn.bg};border:1px solid ${bn.line};color:${bn.fg}">${esc(m.banner.text)}</div>`;
  if (m.staging) h += `<div class="stg">${esc(m.stagingText.toUpperCase())}</div>`;
  h += `<div class="card"><table><tr><td style="width:50%;padding-right:14px"><div class="lab">${esc(m.party.label)}</div><div class="nm">${esc(m.party.name)}</div>${m.party.lines.map(l => `<div class="pl">${esc(l)}</div>`).join('')}</td>
  <td><div class="lab" style="margin-bottom:3px">Document details</div><table>${kv(m.details.slice(0, half))}${kv(m.details.slice(half))}</table></td></tr></table></div>`;
  for (const s of m.sections) {
    h += `<h2>${esc(s.heading)}</h2><div class="tbl"><table><tr><th>${esc(s.cols[0])}</th><th class="r" style="text-align:right">${esc(s.cols[1])}</th></tr>`;
    h += s.rows.map((r, i) => `<tr class="${i % 2 ? 'z' : ''}"><td>${esc(r[0])}</td><td class="r">${esc(r[1])}</td></tr>`).join('');
    h += `<tr class="tot"><td>${esc(s.total[0])}</td><td class="r">${esc(s.total[1])}</td></tr></table></div>`;
  }
  if (m.formula) h += `<div class="fx"><b>Agreement &amp; calculation:</b> ${esc(m.formula)}</div>`;
  h += `<div class="card"><table class="sum"><tr>${m.summary.map(([k, v], i) => `<td><div class="sl">${esc(k)}</div><div class="sv${i === m.summary.length - 1 ? ' hi' : ''}"${String(v).length > 18 ? ' style="font-size:10pt"' : ''}>${esc(v)}</div></td>`).join('')}</tr></table></div>`;
  if (m.card) {
    const ct = tone(m.card.tone);
    h += `<div class="pc" style="background:${ct.bg};border:1px solid ${ct.line}"><h3 style="color:${ct.fg}">${esc(m.card.heading)}</h3><table>${kv(m.card.rows)}</table>${m.card.note ? `<div class="pn" style="color:${ct.fg}">${esc(m.card.note)}</div>` : ''}</div>`;
  }
  if (m.notes.length) h += `<div class="nt">${m.notes.map(([k, v]) => `<b>${esc(k)}</b><p>${esc(v)}</p>`).join('')}</div>`;
  h += `<div class="ft">${esc(m.footer[0])}<br>${esc(m.footer[1])}</div></body></html>`;
  return h;
}
function toBuffer(doc, issuer) { return globalThis.__SH_HTML_TO_PDF(html(doc, issuer), doc.serial + '.pdf'); }
module.exports = { html, toBuffer, TITLES };
