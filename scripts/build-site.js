'use strict';
// Assembles the GitHub Pages site: app pages (public/), web assets, and the Apps Script backend bundle.
// Usage: node scripts/build-site.js [outDir=_site]   (run node gas/build.js first)
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '_site'));
const BLOCK = /admin|duitnow|passport|ic[-_]?card|plate|face|\.db$|\.env/i; // never published, even if added by mistake

function copyDir(from, to) {
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (BLOCK.test(e.name)) { console.warn('skipped (blocked name):', path.relative(ROOT, a)); continue; }
    if (e.isDirectory()) { fs.mkdirSync(b, { recursive: true }); copyDir(a, b); } else fs.copyFileSync(a, b);
  }
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
copyDir(path.join(ROOT, 'public'), OUT);
for (const d of ['brand', 'fonts', 'guide', 'photos', 'video']) { fs.mkdirSync(path.join(OUT, 'assets', d), { recursive: true }); copyDir(path.join(ROOT, 'assets', d), path.join(OUT, 'assets', d)); }
const backend = path.join(ROOT, 'dist', 'backend');
if (!fs.existsSync(path.join(backend, 'manifest.json'))) throw new Error('Run node gas/build.js first');
fs.mkdirSync(path.join(OUT, 'backend'), { recursive: true }); copyDir(backend, path.join(OUT, 'backend'));
fs.copyFileSync(path.join(OUT, 'host.html'), path.join(OUT, 'index.html'));
fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
const count = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0);
console.log('site →', path.relative(ROOT, OUT), count(OUT), 'files');
