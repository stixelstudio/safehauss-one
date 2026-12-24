// Minimal synchronous thenable used ONLY while sql.js initialises (Apps Script handlers cannot await).
var SyncPromise = function (ex) { var self = this; self.s = 0; self.v = undefined; self.cbs = [];
  var settle = function (st, v) { if (self.s) return; if (st === 1 && v && typeof v.then === 'function') { try { v.then(function (x) { settle(1, x); }, function (e) { settle(2, e); }); } catch (e) { settle(2, e); } return; } self.s = st; self.v = v; var c = self.cbs; self.cbs = []; c.forEach(function (f) { f(); }); };
  try { ex(function (v) { settle(1, v); }, function (e) { settle(2, e); }); } catch (e) { settle(2, e); } };
SyncPromise.prototype.then = function (ok, bad) { var self = this; return new SyncPromise(function (res, rej) { var run = function () { try { if (self.s === 1) res(ok ? ok(self.v) : self.v); else if (bad) res(bad(self.v)); else rej(self.v); } catch (e) { rej(e); } }; if (self.s) run(); else self.cbs.push(run); }); };
SyncPromise.prototype.catch = function (f) { return this.then(null, f); };
SyncPromise.prototype.finally = function (f) { return this.then(function (v) { f(); return v; }, function (e) { f(); throw e; }); };
SyncPromise.resolve = function (v) { return new SyncPromise(function (r) { r(v); }); };
SyncPromise.reject = function (e) { return new SyncPromise(function (_, r) { r(e); }); };
SyncPromise.all = function (a) { return new SyncPromise(function (res, rej) { var out = [], n = a.length; if (!n) return res(out); a.forEach(function (p, i) { SyncPromise.resolve(p).then(function (v) { out[i] = v; if (--n === 0) res(out); }, rej); }); }); };
