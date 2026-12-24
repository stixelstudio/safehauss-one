'use strict';
// P07 / S05: verified backup and restore. A backup is a folder with a consistent SQLite snapshot (VACUUM INTO,
// safe while the app runs), every private upload, and a manifest with sha256 checksums and record counts.
// Restore writes into a NEW, empty location only (never over a live database), then proves the copy:
// checksums, SQLite integrity_check, the same record counts and an independent books check.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const TABLES = ['bookings', 'guests', 'charges', 'transactions', 'allocations', 'documents', 'payment_proofs', 'refund_attempts', 'expenses', 'settlements', 'ota_payouts', 'files', 'audit_log', 'stock_items', 'maintenance', 'access_tokens', 'payees'];
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const counts = (db) => Object.fromEntries(TABLES.map(t => [t, db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c]));
function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out); else if (e.isFile()) out.push(path.relative(base, p));
  }
  return out.sort();
}

function backup(db, cfg, outRoot) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(outRoot, 'safehauss-one-backup-' + stamp);
  if (fs.existsSync(dir)) throw new Error('Backup folder already exists: ' + dir);
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true, mode: 0o700 });
  const dbFile = path.join(dir, 'safehauss.db');
  db.exec(`VACUUM INTO '${dbFile.replace(/'/g, "''")}'`);
  fs.chmodSync(dbFile, 0o600);
  const files = [];
  for (const rel of walk(cfg.filesDir)) {
    const buf = fs.readFileSync(path.join(cfg.filesDir, rel));
    const dest = path.join(dir, 'files', rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
    fs.writeFileSync(dest, buf, { mode: 0o600 });
    files.push({ path: rel.split(path.sep).join('/'), bytes: buf.length, sha256: sha(buf) });
  }
  const snap = new DatabaseSync(dbFile, { readOnly: true });
  const manifest = {
    kind: 'safehauss-one-backup', version: 1, created_at: new Date().toISOString(), staging: !!cfg.staging,
    schema_version: Number((snap.prepare("SELECT v FROM meta WHERE k='schema_version'").get() || {}).v || 0),
    db: { file: 'safehauss.db', sha256: sha(fs.readFileSync(dbFile)), counts: counts(snap) },
    files, books: require('./integrity').check(snap),
    note: 'Bank details inside are encrypted with APP_SECRET: keep the same APP_SECRET to read them after restore. Store this folder privately.',
  };
  snap.close();
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  return { dir, manifest };
}

function restore(backupDir, { dbPath, filesDir }) {
  const problems = [];
  const manifest = JSON.parse(fs.readFileSync(path.join(backupDir, 'manifest.json'), 'utf8'));
  if (manifest.kind !== 'safehauss-one-backup') throw new Error('Not a SafeHauss ONE backup');
  if (fs.existsSync(dbPath)) throw new Error('Refusing to restore over an existing database: ' + dbPath);
  if (fs.existsSync(filesDir) && fs.readdirSync(filesDir).length) throw new Error('Refusing to restore into a non-empty files folder: ' + filesDir);
  const src = fs.readFileSync(path.join(backupDir, manifest.db.file));
  if (sha(src) !== manifest.db.sha256) problems.push('database checksum does not match the manifest');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(dbPath, src, { mode: 0o600 });
  fs.mkdirSync(filesDir, { recursive: true, mode: 0o700 });
  for (const f of manifest.files) {
    const buf = fs.readFileSync(path.join(backupDir, 'files', f.path));
    if (buf.length !== f.bytes || sha(buf) !== f.sha256) { problems.push('file checksum mismatch: ' + f.path); continue; }
    const dest = path.join(filesDir, f.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
    fs.writeFileSync(dest, buf, { mode: 0o600 });
  }
  const db = new DatabaseSync(dbPath);
  const ic = db.prepare('PRAGMA integrity_check').get();
  if (Object.values(ic)[0] !== 'ok') problems.push('SQLite integrity_check: ' + Object.values(ic)[0]);
  const now = counts(db);
  for (const [t, c] of Object.entries(manifest.db.counts)) if (now[t] !== c) problems.push(`${t}: ${now[t]} rows, backup had ${c}`);
  // Every file the database points to must be present after restore.
  for (const f of db.prepare('SELECT storage_key FROM files').all()) if (!fs.existsSync(path.join(filesDir, f.storage_key))) problems.push('missing upload: ' + f.storage_key);
  const books = require('./integrity').check(db);
  if (!books.ok) problems.push(...books.errors.map(e => 'books: ' + e.code + ' ' + e.msg));
  if (books.cash_sen !== manifest.books.cash_sen) problems.push(`cash position ${books.cash_sen} ≠ backup ${manifest.books.cash_sen}`);
  db.close();
  return { ok: problems.length === 0, problems, counts: now, cash_sen: books.cash_sen, files: manifest.files.length };
}

module.exports = { backup, restore };
