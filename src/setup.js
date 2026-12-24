'use strict';
// Property configuration (real property structure; no guest data). Idempotent.
const { now } = require('./core');

const PROPERTIES = [
  { id: 'kajang2', slug: 'kajang2', name: 'SafeHauss Kajang 2 · Canopy Hills', refund_sla_days: 3,
    resources: [['res-kj', 'Kajang 2 unit']],
    units: [['kj-entire', 'Entire apartment (2BR)', 5, ['res-kj']]] },
  { id: 'suterabay', slug: 'suterabay', name: 'SafeHauss Sutera Bay · Kota Kinabalu', refund_sla_days: null,
    resources: [['res-kk-r1', 'Room 1'], ['res-kk-r2', 'Room 2']],
    units: [['kk-room1', 'Room 1 · Studio', 3, ['res-kk-r1']], ['kk-room2', 'Room 2 · Family apartment', 4, ['res-kk-r2']],
      ['kk-entire', 'Entire Home (Room 1 + Room 2)', 7, ['res-kk-r1', 'res-kk-r2']]] },
];
// Production gate: off-platform collection for OTA bookings is OFF until the owner verifies the
// platform policy and listing terms (sets policy_verified_at). Direct always allowed.
function ensureSetup(db) {
  const t = now();
  for (const p of PROPERTIES) {
    db.prepare('INSERT OR IGNORE INTO properties (id, slug, name, refund_sla_days, created_at) VALUES (?,?,?,?,?)').run(p.id, p.slug, p.name, p.refund_sla_days, t);
    for (const [rid, name] of p.resources) db.prepare('INSERT OR IGNORE INTO resources (id, property_id, name) VALUES (?,?,?)').run(rid, p.id, name);
    for (const [uid, name, max, res] of p.units) {
      db.prepare('INSERT OR IGNORE INTO units (id, property_id, name, max_guests) VALUES (?,?,?,?)').run(uid, p.id, name, max);
      for (const r of res) db.prepare('INSERT OR IGNORE INTO unit_resources (unit_id, resource_id) VALUES (?,?)').run(uid, r);
    }
    db.prepare("INSERT OR IGNORE INTO source_policies (property_id, source, allow_offplatform, deposit_required, note) VALUES (?, 'direct', 1, 1, 'Direct WhatsApp booking')").run(p.id);
    for (const s of ['agoda', 'airbnb']) {
      db.prepare("INSERT OR IGNORE INTO source_policies (property_id, source, allow_offplatform, deposit_required, note) VALUES (?, ?, 0, 0, 'Production gate: verify platform policy before enabling off-platform deposit')").run(p.id, s);
    }
  }
}
module.exports = { ensureSetup, PROPERTIES };
