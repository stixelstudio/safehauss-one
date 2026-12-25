'use strict';
// Local stand-in for "GitHub Pages + Apps Script": serves public/ + assets/ like GitHub Pages and answers
// POST /exec with the Apps Script emulator running the built backend (dist/backend). For tests and demos.
// Usage: [HOST_CODE=...] PORT=8798 [SEED_OUT=seed.txt] [PDF_HTML_DIR=dir] node scripts/gas-local.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createEmulator } = require('../gas/emulator');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8798);
const emu = createEmulator({ pdfHtmlDir: process.env.PDF_HTML_DIR || null });
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function boot() {
  emu.props.set('PUBLIC_BASE_URL', `http://localhost:${PORT}`); // links point at this local server
  const log = emu.setup();
  const tok = (log.match(/SETUP TOKEN \(valid 24 hours\): (\S+)/) || [])[1];
  if (!tok) throw new Error('no setup token:\n' + log);
  const code = process.env.HOST_CODE || require('crypto').randomBytes(9).toString('base64url');
  if (!process.env.HOST_CODE) console.log('Host code (local emulator only):', code);
  const r = emu.post({ m: 'POST', p: '/api/host/setup', b: JSON.stringify({ token: tok, name: 'Demo Host', code, demo: process.env.SEED_DEMO !== '0' }) });
  if (r.status !== 200) throw new Error('setup failed: ' + JSON.stringify(r));
  const L = emu.post({ m: 'POST', p: '/api/host/login', b: JSON.stringify({ code }), d: 'gaslocal1' });
  const sid = L.session.set; const csrf = L.json.csrf;
  const list = emu.post({ m: 'GET', p: '/api/host/bookings', sid }).json.bookings;
  const lines = list.map(b => { const s = emu.post({ m: 'GET', p: `/api/host/bookings/${b.id}/share`, sid }).json; return `${b.ref.padEnd(10)} ${b.unit_id.padEnd(10)} ${b.checkin_date} → ${b.checkout_date} ${b.source.padEnd(7)} ${s.link}`; });
  emu.post({ m: 'POST', p: '/api/host/logout', sid, h: { 'x-csrf': csrf } });
  if (process.env.SEED_OUT) fs.writeFileSync(process.env.SEED_OUT, lines.join('\n') + '\n');
  return lines;
}
function serveStatic(req, res, p) {
  let f;
  if (p === '/' || p === '/host') f = path.join(ROOT, 'public', 'host.html');
  else if (p.startsWith('/assets/')) f = path.join(ROOT, p);
  else f = path.join(ROOT, 'public', p);
  f = path.normalize(f);
  if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(f).pipe(res);
}
const server = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/js/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(`window.SH_CONFIG = { api: location.origin + '/exec' };`); }
  if (p === '/exec') {
    if (req.method !== 'POST') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(emu.get())); }
    const ch = []; req.on('data', c => ch.push(c)); req.on('end', () => {
      let out;
      try { out = emu.post(JSON.parse(Buffer.concat(ch).toString('utf8'))); }
      catch (e) { out = { status: 400, json: { error: 'Invalid request' } }; }
      // Apps Script answers 200 with our JSON envelope; the real status is inside.
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
      const errs = emu.logs.filter(l => l.startsWith('ERROR')); if (errs.length) { console.error(errs.join('\n')); emu.logs.length = 0; }
    });
    return;
  }
  serveStatic(req, res, p);
});
const lines = boot();
server.listen(PORT, () => { console.log(`GitHub Pages + Apps Script emulator on http://localhost:${PORT}`); console.log(lines.join('\n')); });
