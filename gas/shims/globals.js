// Globals that Node has and Apps Script lacks; injected into every bundled module by esbuild.
import { Buffer as B } from 'buffer/index.js';
import { URLSearchParams as U } from './url.js';
// The `buffer` polyfill predates base64url; add it the way Node does it.
if (!B.__b64url) {
  const toStr = B.prototype.toString;
  B.prototype.toString = function (enc, start, end) {
    if (enc === 'base64url') return toStr.call(this, 'base64', start, end).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return toStr.call(this, enc, start, end);
  };
  const from = B.from;
  B.from = function (v, enc, len) {
    if (typeof v === 'string' && enc === 'base64url') { const s = v.replace(/-/g, '+').replace(/_/g, '/'); return from.call(B, s + '==='.slice((s.length + 3) % 4), 'base64'); }
    return from.call(B, v, enc, len);
  };
  const isEnc = B.isEncoding;
  B.isEncoding = (e) => e === 'base64url' || isEnc(e);
  B.__b64url = true;
}
export const Buffer = B;
export const URLSearchParams = typeof globalThis.URLSearchParams === 'function' ? globalThis.URLSearchParams : U;
export const process = globalThis.process || { env: {}, cwd: () => '/', platform: 'apps-script', version: 'v0' };
