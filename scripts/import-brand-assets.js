#!/usr/bin/env node
// P00 — READ-ONLY import of brand identity + verified property content from the
// legacy SafeHauss repository into this NEW project.
//
// * The legacy repo is only READ. Nothing is written back to it.
// * Only data (content + media files) is copied. No legacy code/logic is reused.
// * Sensitive keys (PINs, door codes, unit numbers, Wi-Fi passwords) are not in the
//   legacy public content; secret slots are dropped and re-modelled as private
//   per-booking/per-property secrets in the new DB.
//
// Usage: node scripts/import-brand-assets.js /path/to/legacy/safehauss
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');

const SRC = path.resolve(process.argv[2] || '/home/user/safehauss');
const OUT = path.resolve(__dirname, '..');
const A = (...p) => path.join(OUT, 'assets', ...p);

function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function dims(file) {
  const b = fs.readFileSync(file);
  if (b.slice(1, 4).toString() === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') {
    const fmt = b.slice(12, 16).toString();
    if (fmt === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (fmt === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
    if (fmt === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  }
  if (b[0] === 0xff && b[1] === 0xd8) { // JPEG SOF scan
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  return [null, null];
}
function copy(rel, destRel) {
  const from = path.join(SRC, rel), to = A(destRel);
  if (!fs.existsSync(from)) return null;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  return to;
}

// ---- load legacy content as DATA in a sandbox (no legacy code runs in the app) ----
const ctx = { window: {}, SH: {}, console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(SRC, 'js/data.js'), 'utf8'), ctx, { filename: 'legacy-data.js' });
const LP = ctx.SH.PROPS;
if (!LP || !LP.kj || !LP.kk) throw new Error('legacy content not found');

const manifest = [];
const missing = [];
function rec(o) { manifest.push(o); }

// ---- brand ----
const brand = [
  ['assets/brand/safehauss-logo.png', 'brand/safehauss-logo.png', 'logo', 'Primary wordmark (mocha)'],
  ['assets/brand/safehauss-logo-light.png', 'brand/safehauss-logo-light.png', 'logo', 'Wordmark for dark backgrounds'],
  ['assets/brand/safehauss-mark.png', 'brand/safehauss-mark.png', 'logo', 'House mark only'],
  ['assets/brand/icon-192.png', 'brand/icon-192.png', 'icon', 'App icon 192'],
  ['assets/brand/icon-512.png', 'brand/icon-512.png', 'icon', 'App icon 512'],
  ['assets/fonts/PlusJakartaSans-latin.woff2', 'fonts/PlusJakartaSans-latin.woff2', 'font', 'Plus Jakarta Sans (latin, variable)'],
  ['assets/fonts/PlusJakartaSans-latin-ext.woff2', 'fonts/PlusJakartaSans-latin-ext.woff2', 'font', 'Plus Jakarta Sans (latin-ext)'],
  ['assets/fonts/OFL.txt', 'fonts/OFL.txt', 'licence', 'SIL Open Font Licence'],
];
for (const [rel, dest, type, cap] of brand) {
  const f = copy(rel, dest);
  if (!f) { missing.push({ item: rel, why: 'not found in legacy repo' }); continue; }
  const [w, h] = type === 'font' || type === 'licence' ? [null, null] : dims(f);
  rec({ asset_id: 'BR-' + path.basename(dest).replace(/\W+/g, '-'), source: 'github:stixelstudio/safehauss/' + rel, path: 'assets/' + dest,
    property_id: '', unit_id: '', type, category: 'brand', caption_en: cap, caption_ms: cap, sha256: sha256(f), width: w, height: h,
    visibility: 'public', approval: 'approved-legacy-public', note: 'Copied byte-for-byte; no re-draw' });
}

// ---- gallery photos (legacy public site, already redacted) ----
const CAT = { unit: 'inside', fac: 'facilities', bld: 'building', near: 'surrounding' };
const props = { kj: 'kajang2', kk: 'suterabay' };
const gallery = {};
for (const k of ['kj', 'kk']) {
  gallery[props[k]] = [];
  for (const g of LP[k].gallery) {
    const [file, en, ms, unit, cat] = g;
    const base = file.replace(/\.jpg$/, '');
    const isGuide = base.startsWith('../guide/');
    const srcDir = isGuide ? 'assets/guide/' : 'assets/photos/';
    const name = path.basename(base);
    const d = {};
    for (const sz of ['640', '1280']) {
      const f = copy(srcDir + name + '-' + sz + '.webp', 'photos/' + name + '-' + sz + '.webp');
      if (f) d[sz] = f;
    }
    if (!d['1280'] && isGuide) { // guide photos may only exist as jpg
      const f = copy(srcDir + name + '.jpg', 'photos/' + name + '.jpg');
      if (f) d.jpg = f;
    }
    const main = d['1280'] || d.jpg;
    if (!main) { missing.push({ item: file, why: 'gallery file referenced but no derivative found' }); continue; }
    const [w, h] = dims(main);
    const unitId = k === 'kj' ? 'kj-entire' : unit === 'room1' ? 'kk-room1' : unit === 'room2' ? 'kk-room2' : '';
    const id = 'PH-' + name;
    gallery[props[k]].push({ id, unit: unitId, cat: CAT[cat] || cat, en, ms,
      src: 'assets/photos/' + path.basename(main), thumb: d['640'] ? 'assets/photos/' + name + '-640.webp' : 'assets/photos/' + path.basename(main), w, h });
    rec({ asset_id: id, source: 'github:stixelstudio/safehauss/' + srcDir + name + ' (-640/-1280.webp)', path: 'assets/photos/' + path.basename(main),
      property_id: props[k], unit_id: unitId, type: 'photo', category: CAT[cat] || cat, caption_en: en, caption_ms: ms, sha256: sha256(main),
      width: w, height: h, visibility: 'guest', approval: 'legacy-public-redacted; owner re-confirm', note: 'Derivatives copied as-is (no crop/regenerate)' });
  }
}

// ---- videos (YouTube, existing) ----
const videos = {};
for (const k of ['kj', 'kk']) {
  videos[props[k]] = LP[k].videos.map(v => {
    const unit = k === 'kk' ? (/Room 1/.test(v.t.en) ? 'kk-room1' : /Room 2/.test(v.t.en) ? 'kk-room2' : '') : 'kj-entire';
    const kind = k === 'kk' ? 'room-tour' : 'tutorial';
    const poster = copy('assets/video/' + v.id + '.webp', 'video/' + v.id + '.webp');
    rec({ asset_id: 'VD-' + v.id, source: 'https://youtu.be/' + v.id, path: poster ? 'assets/video/' + v.id + '.webp' : '', property_id: props[k], unit_id: unit,
      type: 'video', category: kind, caption_en: v.t.en, caption_ms: v.t.ms, sha256: poster ? sha256(poster) : '', width: null, height: null,
      visibility: 'guest', approval: 'existing channel video; link not re-tested', note: kind === 'room-tour' ? 'Gallery: Video Tour' : 'Guides only (not Gallery)' });
    return { id: v.id, no: v.no, group: v.g, mode: v.mode || null, unit, kind, en: v.t.en, ms: v.t.ms, poster: poster ? 'assets/video/' + v.id + '.webp' : null };
  });
}

// ---- guide photos used by check-in/out tutorials (copy referenced only) ----
const guideRefs = new Set();
JSON.stringify([LP.kj, LP.kk], (key, val) => { if (typeof val === 'string' && val.startsWith('assets/guide/')) guideRefs.add(val); return val; });
for (const ref of guideRefs) {
  const name = path.basename(ref).replace(/\.jpg$/, '');
  let main = null;
  for (const sz of ['640', '1280']) { const f = copy('assets/guide/' + name + '-' + sz + '.webp', 'guide/' + name + '-' + sz + '.webp'); if (sz === '1280' && f) main = f; }
  if (!main) main = copy('assets/guide/' + name + '.jpg', 'guide/' + name + '.jpg');
  if (!main) { missing.push({ item: ref, why: 'guide image referenced but not found' }); continue; }
  const [w, h] = dims(main);
  rec({ asset_id: 'GD-' + name, source: 'github:stixelstudio/safehauss/' + ref, path: 'assets/guide/' + path.basename(main),
    property_id: name.startsWith('kk') ? 'suterabay' : 'kajang2', unit_id: '', type: 'photo', category: 'guide', caption_en: '', caption_ms: '',
    sha256: sha256(main), width: w, height: h, visibility: 'guest', approval: 'legacy-public-redacted; verify against PHOTO_CHECKLIST', note: 'Tutorial use only' });
}

// ---- property content (data only; secret slots dropped) ----
function strip(o) {
  if (Array.isArray(o)) return o.map(strip);
  if (o && typeof o === 'object') {
    const r = {};
    for (const [k, v] of Object.entries(o)) {
      if (k === 'secret') continue;           // secret slot names -> modelled privately
      if (k === 'wifi') continue;             // Wi-Fi moved to private property secrets (authorized window)
      r[k] = strip(v);
    }
    return r;
  }
  return o;
}
const content = {};
for (const k of ['kj', 'kk']) {
  const p = strip(JSON.parse(JSON.stringify(LP[k])));
  delete p.gallery; delete p.videos;
  content[props[k]] = p;
}
fs.writeFileSync(path.join(OUT, 'content', 'properties.json'), JSON.stringify(content, null, 1));
fs.writeFileSync(path.join(OUT, 'content', 'gallery.json'), JSON.stringify(gallery, null, 1));
fs.writeFileSync(path.join(OUT, 'content', 'videos.json'), JSON.stringify(videos, null, 1));

const cols = ['asset_id', 'source', 'path', 'property_id', 'unit_id', 'type', 'category', 'caption_en', 'caption_ms', 'sha256', 'width', 'height', 'visibility', 'approval', 'note'];
const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
fs.writeFileSync(path.join(OUT, 'docs', 'ASSET_MANIFEST.csv'), [cols.join(','), ...manifest.map(r => cols.map(c => esc(r[c])).join(','))].join('\n') + '\n');
if (missing.length) console.log('missing:', JSON.stringify(missing));

const by = {}; manifest.forEach(r => { const key = r.property_id + '/' + r.type + '/' + r.category; by[key] = (by[key] || 0) + 1; });
console.log('manifest rows', manifest.length, 'missing', missing.length);
console.log(by);
