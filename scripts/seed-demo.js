'use strict';
// Demo/staging seed ONLY. Synthetic guests (named "Demo …"), no real people, no real money.
// Host code: from HOST_CODE env, otherwise a random one is generated and printed ONCE here.
const crypto = require('crypto');
const { loadConfig, openDb } = require('../src/core');
const { ensureSetup } = require('../src/setup');
const auth = require('../src/auth');

const cfg = loadConfig();
if (!cfg.staging) { console.error('Refusing to seed demo data when STAGING=0'); process.exit(1); }
const db = openDb(cfg.dbPath);
ensureSetup(db);

if (!db.prepare('SELECT 1 FROM host_users').get()) {
  const code = process.env.HOST_CODE || crypto.randomBytes(9).toString('base64url');
  auth.createHostUser(db, { name: 'Demo Host', role: 'admin', code });
  console.log('\nHost code (shown once, store it safely):', process.env.HOST_CODE ? '[from HOST_CODE]' : code, '\n');
}
require('../src/demo').seedDemo(db, cfg, (l) => console.log(l));
