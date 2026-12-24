#!/usr/bin/env node
'use strict';
// Usage: node scripts/restore.js <backup-dir> <new-db-path> <new-files-dir>
// Restores into NEW locations only and verifies the copy. Never overwrites a live database.
const [dir, dbPath, filesDir] = process.argv.slice(2);
if (!dir || !dbPath || !filesDir) { console.error('Usage: node scripts/restore.js <backup-dir> <new-db-path> <new-files-dir>'); process.exit(2); }
try {
  const r = require('../src/backup').restore(dir, { dbPath, filesDir });
  console.log(r.ok ? `Restore verified: ${JSON.stringify(r.counts)}, ${r.files} files, cash RM${(r.cash_sen / 100).toFixed(2)}` : 'Restore has problems:\n  ' + r.problems.join('\n  '));
  process.exit(r.ok ? 0 : 1);
} catch (e) { console.error('Restore refused: ' + e.message); process.exit(1); }
