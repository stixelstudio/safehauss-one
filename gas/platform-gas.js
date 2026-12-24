'use strict';
// Apps Script platform: Google Drive for storage, sql.js (SQLite in memory) for the database.
// The database file lives in SAFEHAUSS_ONE_V9.1/00 System & Configuration/App data (do not edit)/ as base64 text;
// every write request loads it, runs inside one script lock, and saves it back (Drive keeps revisions).
const crypto = require('crypto');
const sqlite = require('./shims/sqlite');

const APP_DIR = 'App data (do not edit)';
const SYS = '00 System & Configuration';
const ALLOWED_TOP = ['00 System & Configuration', '01 Properties & Agreements', '02 Booking Records', '03 Finance Documents', '04 Housekeeping & Inspection',
  '05 Maintenance & Assets', '06 Guest Guides & Media', '07 Reports & Audit', '99 Backups & Previous Versions', '_STAGING (demo documents only)'];
const SAFE_PART = /^[\w &().,'-]{1,80}$/;
const SAFE_NAME = /^[\w.&()-]{5,160}\.pdf$/;

// Java byte[] (signed) <-> Uint8Array
const toU8 = (bytes) => { const u = new Uint8Array(bytes.length); for (let i = 0; i < bytes.length; i++) u[i] = bytes[i] & 255; return u; };
const toJava = (u8) => { const a = new Array(u8.length); for (let i = 0; i < u8.length; i++) a[i] = u8[i] > 127 ? u8[i] - 256 : u8[i]; return a; };

function create(G, props) {
  const root = () => G.DriveApp.getFolderById(props.ROOT_FOLDER_ID);
  function sub(parent, name, make = true) {
    const it = parent.getFoldersByName(name);
    if (it.hasNext()) return it.next();
    return make ? parent.createFolder(name) : null;
  }
  const appDir = () => sub(sub(root(), SYS), APP_DIR);
  let current = null; // the request's database (sql.js wrapper)
  const P = {
    name: 'apps-script',
    toU8, toJava,
    // ---- database ----
    loadDatabase(bytes) { current = sqlite.wrap(globalThis.__SQLJS, bytes && bytes.length ? bytes : null); return current; },
    openDatabase() { if (!current) throw new Error('database not loaded'); return current; },
    schemaSql() { return require('../db/schema.sql'); },
    dbFile(make) {
      if (props.DB_FILE_ID) return G.DriveApp.getFileById(props.DB_FILE_ID);
      if (!make) return null;
      const f = appDir().createFile('safehauss-one.db.b64', '', 'text/plain');
      f.setDescription('SafeHauss ONE database (SQLite, base64). Do not edit, move or share. Restore from 99 Backups if needed.');
      return f;
    },
    readDb() { const f = P.dbFile(false); if (!f) return null; const s = f.getBlob().getDataAsString(); return s ? new Uint8Array(Buffer.from(s, 'base64')) : null; },
    writeDb(u8) { P.dbFile(false).setContent(Buffer.from(u8).toString('base64')); },
    // ---- private uploads ----
    blobPut(cfg, key, buf, mime) {
      const dir = sub(appDir(), 'uploads');
      const f = dir.createFile(G.Utilities.newBlob(toJava(buf), mime || 'application/octet-stream', key));
      return 'drive:' + f.getId();
    },
    blobGet(cfg, key) {
      const m = /^drive:([\w-]{10,})$/.exec(key || ''); if (!m) return null;
      try { return Buffer.from(toU8(G.DriveApp.getFileById(m[1]).getBlob().getBytes())); } catch (e) { return null; }
    },
    assetExists(rel) { return !!require('./build/assets-index.json')[rel]; },
    // ---- filing (documents into the masterlist folder plan) ----
    driveRootName() { return root().getName(); },
    drivePut(pathParts, name, buf) {
      if (!Array.isArray(pathParts) || !pathParts.length || !ALLOWED_TOP.includes(pathParts[0]) || !pathParts.every(p => SAFE_PART.test(p))) throw Object.assign(new Error('path not allowed'), { code: 'bad_path' });
      if (!SAFE_NAME.test(name)) throw Object.assign(new Error('file name not allowed'), { code: 'bad_name' });
      let dir = root(); for (const p of pathParts) dir = sub(dir, p);
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      const it = dir.getFilesByName(name);
      while (it.hasNext()) { const f = it.next(); if (f.getDescription() === 'sha256:' + sha) return { id: f.getId(), existing: true }; }
      const f = dir.createFile(G.Utilities.newBlob(toJava(buf), 'application/pdf', name));
      f.setDescription('sha256:' + sha);
      return { id: f.getId(), existing: false };
    },
    // ---- backups ----
    backupDb(u8, stamp) {
      const dir = sub(sub(root(), '99 Backups & Previous Versions'), 'App database');
      const f = dir.createFile(G.Utilities.newBlob(toJava(u8), 'application/octet-stream', `safehauss-one-${stamp}.db`));
      const all = []; const it = dir.getFiles(); while (it.hasNext()) all.push(it.next());
      all.sort((a, b) => (a.getName() < b.getName() ? 1 : -1));
      for (const old of all.slice(30)) old.setTrashed(true); // keep the latest 30
      return f.getName();
    },
    ensureAppDirs() { sub(appDir(), 'uploads'); return appDir().getId(); },
  };
  return P;
}
module.exports = { create, toU8, toJava, ALLOWED_TOP };
