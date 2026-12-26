// Server messages in BM: every phrase in public/js/err-ms.js must still exist in the server (or common.js),
// so a reworded server message is noticed instead of silently showing English.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const file = fs.readFileSync(path.join(root, 'public/js/err-ms.js'), 'utf8');

test('E-ms: BM error phrases match real server messages', () => {
  const src = fs.readdirSync(path.join(root, 'src')).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(root, 'src', f), 'utf8')).join('\n')
    + fs.readFileSync(path.join(root, 'public/js/common.js'), 'utf8');
  const block = file.slice(file.indexOf('new Map(Object.entries({'), file.indexOf('}));'));
  const keys = [...block.matchAll(/^\s*'((?:[^'\\]|\\.)+)':/gm), ...block.matchAll(/,\s*'((?:[^'\\]|\\.)+)':/g)].map(m => m[1].replace(/\\'/g, "'"));
  assert.ok(keys.length > 80, 'phrases found: ' + keys.length);
  const missing = keys.filter(k => !src.includes(k));
  assert.deepStrictEqual(missing, []);
});

test('E-ms: translation and fallback', () => {
  const win = {}; vm.runInNewContext(file, { window: win });
  const tr = win.SH.errMs;
  assert.strictEqual(tr('Please confirm every item on the checklist'), 'Sila sahkan setiap perkara dalam senarai');
  assert.match(tr('Not available: 2026-12-26 is taken by SH-ABC123'), /^Tidak tersedia: 2026-12-26/);
  assert.match(tr('Car 2: plate is required'), /^Kereta 2/);
  assert.strictEqual(tr('Some brand new message'), 'Some brand new message');
});
