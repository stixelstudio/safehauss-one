'use strict';
// Node HTTP adapter (node:http, no framework) for local dev and tests. API routes live in src/router.js.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { ROOT, loadConfig, HttpError, now } = require('./core');
const { createRouter } = require('./router');

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const SEC_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; frame-src https://www.youtube-nocookie.com; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};
const redact = (u) => u.replace(/\/(g|hk)\/[A-Za-z0-9_-]+/g, '/$1/[token]');

function cookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
function send(res, status, body, headers = {}) {
  const isObj = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, { ...SEC_HEADERS, ...(isObj ? { 'Content-Type': 'application/json; charset=utf-8' } : {}), ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function serveFile(res, file, extra = {}) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    const ext = path.extname(file);
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size,
      'Cache-Control': /\.(webp|jpg|png|woff2)$/.test(ext) ? 'public, max-age=604800' : 'no-cache', ...extra });
    fs.createReadStream(file).pipe(res);
  });
}
function safeJoin(base, rel) { const p = path.normalize(path.join(base, rel)); return p.startsWith(base + path.sep) ? p : null; }

function createApp(cfgOver = {}) {
  const cfg = loadConfig(cfgOver);
  const router = createRouter(cfg);
  const { db } = router;
  // Behind a trusted proxy use the LAST X-Forwarded-For hop (added by the proxy); earlier hops are client-supplied and spoofable.
  const ipOf = (req) => (cfg.trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean).pop() : '') || req.socket.remoteAddress || '?';
  const MAX_BODY = 32 << 20; // per-route limits are enforced by the router

  function readRaw(req) {
    return new Promise((resolve, reject) => {
      let n = 0; const chunks = [];
      // Over the limit: stop buffering but drain, so the client gets a clean 413 instead of a reset.
      req.on('data', c => { n += c.length; if (n <= MAX_BODY) chunks.push(c); else chunks.length = 0; });
      req.on('end', () => n > MAX_BODY ? reject(new HttpError(413, 'File is too large (max 6 MB)')) : resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }
  function reply(req, res, out) {
    if (out.error) console.error(now(), req.method, redact(req.url), out.error);
    if (out.file) {
      const f = out.file;
      res.writeHead(out.status, { ...SEC_HEADERS, 'Content-Type': f.mime, 'Content-Length': f.buf.length, 'Cache-Control': 'private, no-store',
        'Content-Disposition': `${f.disposition}; filename="${f.name}"`, 'X-Content-Type-Options': 'nosniff' });
      return res.end(f.buf);
    }
    const h = { 'Cache-Control': 'no-store' };
    if (out.session) h['Set-Cookie'] = out.session.clear ? 'sh_host=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'
      : `sh_host=${out.session.set}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${out.session.maxAge}${cfg.secureCookies ? '; Secure' : ''}`;
    send(res, out.status, out.json, h);
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    try {
      if (p.startsWith('/api/')) {
        const raw = req.method === 'POST' ? await readRaw(req) : null;
        const out = await router.handle({ method: req.method, path: p, query: url.searchParams, headers: req.headers, raw, ip: ipOf(req), sid: cookies(req).sh_host });
        return reply(req, res, out);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      if (p === '/' || p === '/host' || p === '/host/') return serveFile(res, path.join(ROOT, 'public', 'host.html'), { 'Cache-Control': 'no-store' });
      if (/^\/(guest|hk)\.html$/.test(p)) return serveFile(res, path.join(ROOT, 'public', p.slice(1)), { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
      if (p.startsWith('/assets/')) { const f = safeJoin(path.join(ROOT, 'assets'), p.slice(8)); return f ? serveFile(res, f) : send(res, 404, 'Not found'); }
      const f = safeJoin(path.join(ROOT, 'public'), p.slice(1));
      return f ? serveFile(res, f) : send(res, 404, 'Not found');
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(now(), req.method, redact(req.url), e);
      send(res, status, { error: status === 500 ? 'Something went wrong. Please try again.' : e.message, code: e.code, details: e.details }, { 'Cache-Control': 'no-store' });
    }
  });
  return { server, db, cfg, router };
}

if (require.main === module) {
  const { server, cfg } = createApp();
  server.listen(cfg.port, () => console.log(`SafeHauss ONE ${cfg.staging ? '[STAGING]' : ''} on ${cfg.publicBaseUrl} (port ${cfg.port})`));
}
module.exports = { createApp };
