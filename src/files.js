'use strict';
// Private file store (local disk adapter). Files are never served from a public path:
// every download goes through a route that checks who is asking.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { id, now, bad } = require('./core');

const MAX_BYTES = 6 * 1024 * 1024;
const TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };

// Decide type from the bytes, not from the name or the client's claim.
function sniff(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (b.length > 5 && b.slice(0, 5).toString() === '%PDF-') return 'application/pdf';
  return null;
}
// Remove APP1 (EXIF/XMP: GPS, device) and comment segments from JPEG; pixels untouched.
function stripJpegMeta(b) {
  const out = [b.slice(0, 2)];
  let i = 2;
  while (i < b.length - 1) {
    if (b[i] !== 0xff) return b; // unexpected — keep original rather than corrupt
    const m = b[i + 1];
    if (m === 0xda) { out.push(b.slice(i)); return Buffer.concat(out); } // start of scan: rest is image data
    const len = b.readUInt16BE(i + 2);
    if (!(m === 0xe1 || m === 0xfe)) out.push(b.slice(i, i + 2 + len));
    i += 2 + len;
  }
  return b;
}

function decodeUpload(f) {
  if (!f || typeof f.data !== 'string') throw bad('Please choose a file');
  const b64 = f.data.replace(/^data:[^;]+;base64,/, '');
  if (b64.length > Math.ceil(MAX_BYTES / 3) * 4 + 8) throw bad('File is too large (max 6 MB)');
  let buf = Buffer.from(b64, 'base64');
  if (!buf.length) throw bad('File is empty');
  if (buf.length > MAX_BYTES) throw bad('File is too large (max 6 MB)');
  const mime = sniff(buf);
  if (!mime) throw bad('Please upload a photo (JPG, PNG, WebP) or a PDF');
  if (mime === 'image/jpeg') buf = stripJpegMeta(buf);
  return { buf, mime };
}

function store(db, cfg, { upload, ownerKind, ownerId, visibility }) {
  const { buf, mime } = decodeUpload(upload);
  const fid = id('file');
  const key = crypto.randomBytes(16).toString('hex') + TYPES[mime];
  fs.mkdirSync(cfg.filesDir, { recursive: true });
  fs.writeFileSync(path.join(cfg.filesDir, key), buf, { mode: 0o600 });
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  db.prepare('INSERT INTO files (id, owner_kind, owner_id, mime, bytes, sha256, storage_key, visibility, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(fid, ownerKind, ownerId || null, mime, buf.length, sha, key, visibility, now());
  return { id: fid, sha256: sha, mime, bytes: buf.length };
}
function get(db, fid) { return fid ? db.prepare('SELECT * FROM files WHERE id=?').get(fid) : null; }
function send(res, cfg, f, headers) {
  const p = path.join(cfg.filesDir, f.storage_key);
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { ...headers, 'Content-Type': f.mime, 'Content-Length': f.bytes, 'Cache-Control': 'private, no-store',
    'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(p).pipe(res);
}
module.exports = { store, get, send, sniff, stripJpegMeta, decodeUpload, MAX_BYTES };
