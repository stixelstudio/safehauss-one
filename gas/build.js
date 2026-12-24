'use strict';
// Builds the Apps Script backend into dist/backend/ (served by GitHub Pages next to the app):
//   sqljs.<hash>.js  SQLite compiled to JS (sql.js asm build), patched to initialise synchronously
//   app.<hash>.js    src/ + gas/ bundled with esbuild (Node built-ins replaced by gas/shims)
//   manifest.json    part names + sha256, read by gas/Code.gs (cached 5 min)
// Usage: node gas/build.js [outDir]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'dist', 'backend'));
const SHIMS = path.join(__dirname, 'shims');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// The emscripten loader is async (await/Promise) even for the asm.js build, where nothing really waits.
// Apps Script handlers cannot await, so the three async steps are rewritten to run straight through.
// Names are minified and differ per build, so the patterns capture them; each must match exactly once.
function patchSqlJs(src) {
  const one = (re, fn) => { const m = src.match(new RegExp(re.source, 'g')); if (!m || m.length !== 1) throw new Error('sql.js patch: pattern matched ' + (m ? m.length : 0) + ' times (sql.js version changed?): ' + re); src = src.replace(re, fn); };
  // the asm.js build is the only one Apps Script can run (no WebAssembly there): silence its deprecation notice
  one(/if \(typeof console !== "undefined" && typeof console\.warn === "function"\) \{\s*console\.warn\(\s*"sql\.js: the asm\.js build is deprecated[^;]*;\s*\}/, () => '');
  const inst = (src.match(/function (\w+)\(a\)\{return\{then:function\(b\)\{b\(\{instance:new/) || [])[1];
  if (!inst) throw new Error('sql.js patch: synchronous instantiate function not found');
  one(/async function (\w+)\(\)\{(\w+)\(\);var a=\w+\.setStatus;a&&\(a\("Running\.\.\."\),await new Promise\(b=>setTimeout\(b,1\)\),setTimeout\(a,1,""\)\);/, (_, f, pre) => `function ${f}(){${pre}();`);
  one(/\(async function\(\)\{function a\(c\)\{c=(\w+)=c\.exports;/, (_, v) => `(function(){function a(c){c=${v}=c.exports;`);
  one(/return function\(c\)\{return a\(c\.instance\)\}\(await \w+\(b\)\)\}\)\(\)\.then\(\(\)=>(\w+)\(\)\);/, (_, run) => `var __r;${inst}(b).then(function(x){__r=x});return function(c){return a(c.instance)}(__r)})(),${run}();`);
  return src;
}
function buildSqlJs() {
  const lib = fs.readFileSync(require.resolve('sql.js/dist/sql-asm-memory-growth.js'), 'utf8');
  return [
    '/* sql.js (MIT) - SQLite compiled to JavaScript, patched for synchronous start on Apps Script */',
    '(function(){',
    'if (typeof globalThis.TextDecoder === "undefined" || typeof globalThis.TextEncoder === "undefined") { (function(){', fs.readFileSync(path.join(SHIMS, 'text-codec.js'), 'utf8'),
    'if (typeof globalThis.TextDecoder === "undefined") globalThis.TextDecoder = TextDecoder; if (typeof globalThis.TextEncoder === "undefined") globalThis.TextEncoder = TextEncoder; })(); }',
    'if (!globalThis.crypto) globalThis.crypto = { getRandomValues: function (a) { var b = globalThis.__SH_RANDOM(a.length); for (var i = 0; i < a.length; i++) a[i] = b[i]; return a; } };',
    fs.readFileSync(path.join(SHIMS, 'sync-promise.js'), 'utf8'),
    'globalThis.__SQLJS = (function (Promise, module, exports, define) {', patchSqlJs(lib), ';',
    'var out, err; initSqlJs().then(function (S) { out = S; }, function (e) { err = e; }); if (err) throw err; if (!out) throw new Error("sql.js did not start synchronously"); return out;',
    '})(SyncPromise, undefined, undefined, undefined);',
    '})();',
  ].join('\n');
}
function assetsIndex() {
  const idx = {};
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else idx[path.relative(ROOT, p).split(path.sep).join('/')] = 1; } };
  for (const d of ['assets/guide', 'assets/photos']) if (fs.existsSync(path.join(ROOT, d))) walk(path.join(ROOT, d));
  fs.mkdirSync(path.join(__dirname, 'build'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'build', 'assets-index.json'), JSON.stringify(idx));
}
async function buildApp(version) {
  const map = { crypto: path.join(SHIMS, 'crypto.js'), fs: path.join(SHIMS, 'fs.js'), path: require.resolve('path-browserify'), 'node:sqlite': path.join(SHIMS, 'empty.js'), pdfkit: path.join(SHIMS, 'empty.js') };
  const swap = { platform: { filter: /^(crypto|fs|path|node:sqlite|pdfkit)$/ } };
  const r = await esbuild.build({
    entryPoints: [path.join(__dirname, 'entry.js')], bundle: true, write: false, format: 'iife', platform: 'neutral', target: 'es2018', charset: 'ascii',
    mainFields: ['main', 'module'], minifyWhitespace: true, minifySyntax: true, legalComments: 'inline',
    inject: [path.join(SHIMS, 'globals.js')], loader: { '.png': 'dataurl', '.sql': 'text', '.json': 'json' },
    define: { __dirname: '"/app/src"', __SH_VERSION__: JSON.stringify(version) },
    plugins: [{ name: 'apps-script', setup(b) {
      b.onResolve(swap.platform, (a) => ({ path: map[a.path] }));
      b.onResolve({ filter: /^\.\/(pdf|drive|platform-node)$/ }, (a) => {
        if (!a.importer.startsWith(path.join(ROOT, 'src'))) return undefined;
        const to = { './pdf': path.join(__dirname, 'pdf.js'), './drive': path.join(__dirname, 'drive.js'), './platform-node': path.join(SHIMS, 'empty.js') }[a.path];
        return { path: to };
      });
    } }],
    logLevel: 'warning',
  });
  return r.outputFiles[0].text;
}
(async () => {
  assetsIndex();
  const sqljs = buildSqlJs();
  const version = new Date().toISOString().slice(0, 16) + 'Z';
  const app = await buildApp(version);
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/^(sqljs|app)\.[0-9a-f]+\.js$/.test(f)) fs.unlinkSync(path.join(OUT, f));
  const parts = [['sqljs', sqljs], ['app', app]].map(([n, s]) => { const h = sha(s); const name = `${n}.${h.slice(0, 16)}.js`; fs.writeFileSync(path.join(OUT, name), s); return { name, sha256: h, bytes: Buffer.byteLength(s) }; });
  for (const p of parts) if (/[^\x00-\x7f]/.test(fs.readFileSync(path.join(OUT, p.name), 'utf8'))) throw new Error(p.name + ' is not pure ASCII');
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ app: 'safehauss-one', version, parts }, null, 1));
  console.log('backend built →', path.relative(ROOT, OUT), parts.map(p => `${p.name} ${(p.bytes / 1024).toFixed(0)} KB`).join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
