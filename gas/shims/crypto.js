'use strict';
// node:crypto subset for Google Apps Script, built on audited pure-JS primitives (@noble/*).
// Randomness comes from the platform (Apps Script: java.util.UUID.randomUUID → SecureRandom).
const { sha256 } = require('@noble/hashes/sha256');
const { hmac } = require('@noble/hashes/hmac');
const { scrypt } = require('@noble/hashes/scrypt');
const { gcm } = require('@noble/ciphers/aes');
const { Buffer } = require('buffer');

const u8 = (x, enc) => (typeof x === 'string' ? Buffer.from(x, enc || 'utf8') : x instanceof Uint8Array ? x : Buffer.from(x));
const out = (bytes, enc) => { const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength); return enc ? b.toString(enc) : b; };

function randomBytes(n) {
  const src = globalThis.__SH_RANDOM;
  if (typeof src !== 'function') throw new Error('no secure random source');
  return Buffer.from(src(n));
}
function concat(parts) { const n = parts.reduce((s, p) => s + p.length, 0); const r = new Uint8Array(n); let o = 0; for (const p of parts) { r.set(p, o); o += p.length; } return r; }
function createHash(alg) {
  if (alg !== 'sha256') throw new Error('hash not supported: ' + alg);
  const parts = [];
  return { update(d, enc) { parts.push(u8(d, enc)); return this; }, digest(enc) { return out(sha256(concat(parts)), enc); } };
}
function createHmac(alg, key) {
  if (alg !== 'sha256') throw new Error('hmac not supported: ' + alg);
  const parts = [];
  return { update(d, enc) { parts.push(u8(d, enc)); return this; }, digest(enc) { return out(hmac(sha256, u8(key), concat(parts)), enc); } };
}
function scryptSync(pass, salt, keylen, o = {}) {
  return out(scrypt(u8(pass), u8(salt), { N: o.N || 16384, r: o.r || 8, p: o.p || 1, dkLen: keylen, maxmem: o.maxmem }));
}
function timingSafeEqual(a, b) {
  if (a.length !== b.length) throw new RangeError('Input buffers must have the same byte length');
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0;
}
// AES-256-GCM, buffered (data here is tiny: PINs, account numbers).
function createCipheriv(alg, key, iv) {
  if (alg !== 'aes-256-gcm') throw new Error('cipher not supported: ' + alg);
  const parts = []; let tag = null;
  return {
    update(d, enc) { parts.push(u8(d, enc)); return Buffer.alloc(0); },
    final() { const ct = gcm(u8(key), u8(iv)).encrypt(concat(parts)); tag = ct.slice(ct.length - 16); return out(ct.slice(0, ct.length - 16)); },
    getAuthTag() { return out(tag); },
  };
}
function createDecipheriv(alg, key, iv) {
  if (alg !== 'aes-256-gcm') throw new Error('cipher not supported: ' + alg);
  const parts = []; let tag = null;
  return {
    setAuthTag(t) { tag = u8(t); },
    update(d) { parts.push(u8(d)); return Buffer.alloc(0); },
    final() { return out(gcm(u8(key), u8(iv)).decrypt(concat([...parts, tag]))); },
  };
}
module.exports = { randomBytes, createHash, createHmac, scryptSync, timingSafeEqual, createCipheriv, createDecipheriv };
