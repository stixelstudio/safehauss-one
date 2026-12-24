#!/usr/bin/env node
'use strict';
// Usage: node scripts/verify-books.js [db-path]   — independent re-check of the books (read-only).
const { DatabaseSync } = require('node:sqlite');
const file = process.argv[2] || process.env.DB_PATH;
if (!file) { console.error('Usage: node scripts/verify-books.js <db-path>'); process.exit(2); }
const r = require('../src/integrity').check(new DatabaseSync(file, { readOnly: true }));
console.log(r.ok ? `Books OK — ${JSON.stringify(r.checked)}, cash RM${(r.cash_sen / 100).toFixed(2)}` : 'PROBLEMS:\n' + r.errors.map(e => `  ${e.code}: ${e.msg}`).join('\n'));
process.exit(r.ok ? 0 : 1);
