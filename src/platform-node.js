'use strict';
// Node platform: local disk + node:sqlite.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.resolve(__dirname, '..');

module.exports = {
  name: 'node',
  openDatabase(file) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    return db;
  },
  schemaSql() { return fs.readFileSync(path.join(ROOT, 'db', 'schema.sql'), 'utf8'); },
  blobPut(cfg, key, buf) { fs.mkdirSync(cfg.filesDir, { recursive: true }); fs.writeFileSync(path.join(cfg.filesDir, key), buf, { mode: 0o600 }); return key; },
  blobGet(cfg, key) { const p = path.join(cfg.filesDir, key); return fs.existsSync(p) ? fs.readFileSync(p) : null; },
  assetExists(rel) { return fs.existsSync(path.join(ROOT, rel)); },
};
