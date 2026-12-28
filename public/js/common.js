// Shared browser helpers (no third-party code).
'use strict';
const SH = window.SH = {};
SH.esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
SH.rm = (sen) => (Number(sen || 0) < 0 ? '−' : '') + 'RM' + (Math.abs(Number(sen || 0)) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
SH.d = (iso, opt = { day: 'numeric', month: 'short' }) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { ...opt, timeZone: 'UTC' });
SH.t = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
SH.nights = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
SH.todayMyt = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
SH.addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
SH.csrf = null;
// Transport. Same-origin Node server by default; when config.js sets SH_CONFIG.api (Google Apps Script
// web app URL) every call is sent there as one POST. Apps Script cannot set cookies, so the host session
// id is kept in this browser's localStorage (like the 12-hour cookie of the Node server: it expires on the
// server only on sign-out or a host code change) and is sent in the request body.
const CFG = window.SH_CONFIG || {};
SH.remote = !!CFG.api;
const store = (S) => ({ get: (k) => { try { return S().getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? S().removeItem(k) : S().setItem(k, v); } catch {} } });
const ss = store(() => sessionStorage), ls = store(() => localStorage);
// Which help tips the host has dismissed (no personal data).
SH.tips = { done: (k) => (ls.get('sh1_tips') || '').split(',').includes(k), dismiss: (k) => { const a = (ls.get('sh1_tips') || '').split(',').filter(Boolean); if (!a.includes(k)) a.push(k); ls.set('sh1_tips', a.join(',')); } };
// Per-tab id used only for the host-code attempt limit (Apps Script cannot see the caller's IP); not stored after the tab closes.
const device = () => { let d = ss.get('sh1_dev'); if (!d) { d = SH.uid(); ss.set('sh1_dev', d); } return d; };
function fail(status, j) { const e = new Error((j && j.error) || (status ? 'Request failed' : 'No connection. Check your internet and try again.')); e.status = status; e.code = j && j.code; e.details = j && j.details; return e; }
async function remote(method, url, body, opt = {}) {
  const [p, q = ''] = url.split('?');
  const h = {}; if (SH.csrf && method !== 'GET') h['x-csrf'] = SH.csrf; if (opt.idem) h['idempotency-key'] = opt.idem;
  const msg = { m: method, p, q, h, b: body ? JSON.stringify(body) : null, sid: p.startsWith('/api/host/') ? ls.get('sh1_sid') : undefined, d: p === '/api/host/login' ? device() : undefined, t: 1 };
  let r;
  try { r = await fetch(CFG.api, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(msg), redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch { throw fail(0); }
  const env = await r.json().catch(() => null);
  if (!env || typeof env.status !== 'number') throw fail(r.ok ? 502 : r.status, { error: 'The server did not answer properly. Please try again.' });
  if (env.session) ls.set('sh1_sid', env.session.clear ? null : env.session.set);
  if (env.status === 401 && env.json && env.json.code === 'no_session') ls.set('sh1_sid', null);
  if (env.status >= 400) throw fail(env.status, env.json);
  return env;
}
SH.api = async (method, url, body, opt = {}) => {
  if (SH.remote) return (await remote(method, url, body, opt)).json;
  const headers = { 'content-type': 'application/json' };
  if (SH.csrf && method !== 'GET') headers['x-csrf'] = SH.csrf;
  if (opt.idem) headers['idempotency-key'] = opt.idem;
  let r;
  try { r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' }); }
  catch { throw fail(0); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status, j);
  return j;
};
// Private files (PDFs, photos, CSV) come through the API, never from a public path.
SH.fetchBlob = async (url) => {
  if (!SH.remote) {
    let r; try { r = await fetch(url, { credentials: 'same-origin' }); } catch { throw fail(0); }
    if (!r.ok) throw fail(r.status, await r.json().catch(() => ({})));
    const cd = r.headers.get('content-disposition') || ''; const m = cd.match(/filename="([^"]+)"/);
    return { blob: await r.blob(), name: m ? m[1] : 'file', download: /^attachment/.test(cd) };
  }
  const env = await remote('GET', url);
  const f = env.file; if (!f) throw fail(404, { error: 'Not found' });
  const bin = atob(f.b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return { blob: new Blob([u8], { type: f.mime }), name: f.name, download: f.disposition === 'attachment' };
};
const blobCache = new Map();
SH.hydrate = (root = document) => {
  root.querySelectorAll('img[data-api-src]:not([data-ld])').forEach(img => {
    img.setAttribute('data-ld', '1');
    const u = img.getAttribute('data-api-src');
    // a busy backend can drop one of several parallel requests: try again twice before giving up
    const get = (n) => SH.fetchBlob(u).catch(e => n > 0 && !(e && e.status === 404) ? new Promise(r => setTimeout(r, 1200 * (3 - n))).then(() => get(n - 1)) : Promise.reject(e));
    const p = blobCache.get(u) || get(2).then(x => URL.createObjectURL(x.blob));
    blobCache.set(u, p);
    img.addEventListener('load', () => img.classList.add('img-ok'), { once: true });
    p.then(src => { img.src = src; }, () => { blobCache.delete(u); img.alt = (img.alt ? img.alt + ' — ' : '') + 'not available'; img.classList.add('img-missing'); });
  });
};
document.addEventListener('click', (ev) => {
  const a = ev.target.closest && ev.target.closest('a[data-api-href]');
  if (!a) return;
  ev.preventDefault();
  if (a.getAttribute('aria-busy') === 'true') return;
  const u = a.getAttribute('data-api-href');
  const w = /\.csv(\?|$)/.test(u) ? null : window.open('', '_blank'); // open now: pop-up blockers allow it only inside the click
  a.setAttribute('aria-busy', 'true');
  SH.fetchBlob(u).then(({ blob, name, download }) => {
    const href = URL.createObjectURL(blob);
    if (w && !download) { w.location.href = href; }
    else { if (w) w.close(); const x = document.createElement('a'); x.href = href; x.download = name; document.body.appendChild(x); x.click(); x.remove(); }
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  }, (e) => { if (w) w.close(); SH.toast(e.message, true); }).finally(() => a.removeAttribute('aria-busy'));
});
new MutationObserver(() => SH.hydrate()).observe(document.documentElement, { childList: true, subtree: true });
SH.toast = (msg, bad) => {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
};
// Run an async action from a button: disables it (no double tap), shows busy, reports errors inline.
SH.busy = async (btn, fn) => {
  if (btn.getAttribute('aria-busy') === 'true') return;
  btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
  try { return await fn(); } finally { btn.removeAttribute('aria-busy'); btn.disabled = false; }
};
SH.copy = async (text) => {
  try { await navigator.clipboard.writeText(text); return true; }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; }
};
SH.uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^A-Za-z0-9_-]/g, '');
SH.icon = (name) => {
  const P = {
    today: '<path d="M4 7h16M7 3v4M17 3v4M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/><path d="m9 14 2 2 4-4"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
    ops: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
    more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', chev: '<path d="m6 9 6 6 6-6"/>', home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
    car: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 16h18v3H3zM7 19v2M17 19v2"/>', key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/>',
    pin: '<path d="M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12Z"/><circle cx="12" cy="9" r="2.5"/>', rules: '<path d="M9 4h10v16H5V8l4-4Z"/><path d="M9 4v4H5M9 13h6M9 17h6"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-6-6-8 8"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01"/>',
    wa: '<path d="M20 12a8 8 0 0 1-11.8 7L4 20l1.1-4A8 8 0 1 1 20 12Z"/>', play: '<path d="M7 4v16l13-8Z" fill="currentColor"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    pay: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m14 6 4 4"/>', right: '<path d="m9 6 6 6-6 6"/>', left: '<path d="m15 6-6 6 6 6"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
};
// Read a chosen file for upload. Large photos are downscaled in the browser (re-encoding also drops
// EXIF/GPS); PDFs are sent as-is. The server checks type and size again.
SH.readFile = async (file, maxSide = 1800) => {
  if (!file) throw new Error('Please choose a file');
  if (file.size > 15 * 1024 * 1024) throw new Error('File is too large');
  if (/^image\/(jpeg|png|webp)$/.test(file.type) && window.createImageBitmap) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
      if (blob) file = blob;
    } catch { /* fall back to the original bytes */ }
  }
  if (file.size > 6 * 1024 * 1024) throw new Error('File is too large (max 6 MB)');
  const buf = new Uint8Array(await file.arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return { name: file.name || 'upload', data: btoa(s) };
};
