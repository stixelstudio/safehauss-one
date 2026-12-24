'use strict';
// Minimal URLSearchParams (Apps Script V8 has none).
class SP {
  constructor(q = '') {
    this._ = [];
    if (typeof q === 'string') for (const kv of q.replace(/^\?/, '').split('&')) { if (!kv) continue; const i = kv.indexOf('='); const d = (s) => decodeURIComponent(s.replace(/\+/g, ' ')); this._.push(i < 0 ? [d(kv), ''] : [d(kv.slice(0, i)), d(kv.slice(i + 1))]); }
    else if (q && typeof q === 'object') for (const k of Object.keys(q)) this._.push([k, String(q[k])]);
  }
  get(k) { const x = this._.find(p => p[0] === k); return x ? x[1] : null; }
  has(k) { return this._.some(p => p[0] === k); }
  set(k, v) { this._ = this._.filter(p => p[0] !== k); this._.push([k, String(v)]); }
  append(k, v) { this._.push([k, String(v)]); }
  entries() { return this._.map(p => [p[0], p[1]])[Symbol.iterator](); }
  [Symbol.iterator]() { return this.entries(); }
  forEach(f) { this._.forEach(p => f(p[1], p[0], this)); }
  toString() { return this._.map(p => encodeURIComponent(p[0]) + '=' + encodeURIComponent(p[1])).join('&'); }
}
module.exports = { URLSearchParams: SP };
