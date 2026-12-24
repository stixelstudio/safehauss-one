#!/usr/bin/env node
'use strict';
// Usage: node scripts/backup.js <backup-folder>     (uses DB_PATH / FILES_DIR from the environment)
const path = require('path');
const { loadConfig, openDb } = require('../src/core');
const out = process.argv[2];
if (!out) { console.error('Usage: node scripts/backup.js <backup-folder>'); process.exit(2); }
const cfg = loadConfig(process.env);
const db = openDb(cfg.dbPath);
const { dir, manifest } = require('../src/backup').backup(db, cfg, path.resolve(out));
console.log(`Backup written: ${dir}\n  records: ${JSON.stringify(manifest.db.counts)}\n  files: ${manifest.files.length}\n  books check: ${manifest.books.ok ? 'OK' : 'PROBLEMS: ' + manifest.books.errors.length}`);
