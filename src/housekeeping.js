'use strict';
// Housekeeping: a time-limited task link per turnover. Inspection is separate from cleaning and laundry.
// The link never shows guest contact, bank details, amounts, prices or commissions, and cannot deduct.
const { tx, id, token, now, encrypt, decrypt, tokenHash, HttpError, bad, audit } = require('./core');
const files = require('./files');

const CATS = ['keys', 'appliances', 'damage', 'smoking_stains', 'kitchen_rubbish', 'linen_towels', 'other'];
const LINK_HOURS = 72;

function createTasks(db, cfg, b) {
  if (db.prepare('SELECT 1 FROM housekeeping_tasks WHERE booking_id=?').get(b.id)) return;
  const hasStock = db.prepare('SELECT 1 FROM stock_items WHERE property_id=? AND archived_at IS NULL').get(b.property_id);
  for (const kind of ['inspection', 'cleaning', 'laundry', ...(hasStock ? ['stock'] : [])])
    db.prepare('INSERT INTO housekeeping_tasks (id, booking_id, property_id, unit_id, kind, status, created_at) VALUES (?,?,?,?,?,?,?)').run(id('hkt'), b.id, b.property_id, b.unit_id, kind, 'pending', now());
  issueLink(db, cfg, b.id);
}
function issueLink(db, cfg, bookingId) {
  const tok = token();
  db.prepare("UPDATE access_tokens SET revoked_at=?, reason='reissued' WHERE booking_id=? AND kind='task' AND revoked_at IS NULL").run(now(), bookingId);
  db.prepare("INSERT INTO access_tokens (id, booking_id, kind, token_hash, token_enc, scope, created_at, expires_at) VALUES (?,?,'task',?,?,'housekeeping',?,?)")
    .run(id('tok'), bookingId, tokenHash(cfg.appSecret, tok), encrypt(cfg.appSecret, tok), now(), new Date(Date.now() + LINK_HOURS * 3600e3).toISOString());
  return tok;
}
function activeLink(db, cfg, bookingId) {
  const r = db.prepare("SELECT token_enc, expires_at FROM access_tokens WHERE booking_id=? AND kind='task' AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1").get(bookingId);
  if (!r || r.expires_at <= now()) return null;
  return { link: `${cfg.publicBaseUrl}/hk.html#/hk/${decrypt(cfg.appSecret, r.token_enc)}`, expires_at: r.expires_at };
}
function shareLink(db, cfg, actor, bookingId, renew) {
  return tx(db, () => {
    if (!db.prepare('SELECT 1 FROM housekeeping_tasks WHERE booking_id=?').get(bookingId)) throw bad('Housekeeping starts after checkout');
    let l = renew ? null : activeLink(db, cfg, bookingId);
    if (!l) { issueLink(db, cfg, bookingId); l = activeLink(db, cfg, bookingId); audit(db, actor, 'hk.link', 'booking', bookingId); }
    const b = db.prepare('SELECT b.ref, u.name unit, p.name property, b.checkout_date FROM bookings b JOIN units u ON u.id=b.unit_id JOIN properties p ON p.id=b.property_id WHERE b.id=?').get(bookingId);
    const WA = require('../public/js/wa.js'), o = { property: b.property, unit: b.unit, checkout_date: b.checkout_date, link: l.link };
    const text = WA.housekeeping(o, 'en'), text_ms = WA.housekeeping(o, 'ms');
    return { ...l, text, whatsapp: 'https://wa.me/?text=' + encodeURIComponent(text), text_ms, whatsapp_ms: 'https://wa.me/?text=' + encodeURIComponent(text_ms) };
  });
}

function resolve(db, cfg, tok) {
  if (typeof tok !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(tok)) throw new HttpError(404, 'Task link not found');
  const t = db.prepare("SELECT * FROM access_tokens WHERE token_hash=? AND kind='task'").get(tokenHash(cfg.appSecret, tok));
  if (!t || t.revoked_at) throw new HttpError(404, 'This task link is no longer active. Ask the host for a new one.');
  if (t.expires_at && t.expires_at <= now()) throw new HttpError(410, 'This task link has expired. Ask the host for a new one.');
  return t;
}
const tasks = (db, bookingId) => Object.fromEntries(db.prepare('SELECT kind, status, completed_at, result FROM housekeeping_tasks WHERE booking_id=?').all(bookingId).map(t => [t.kind, t]));

// Unit readiness: inspection reviewed/passed AND cleaning AND laundry done AND no active block.
function readiness(db, bookingId) {
  const b = db.prepare('SELECT unit_id, inspection_status, cleaning_status, checkout_date FROM bookings WHERE id=?').get(bookingId);
  const t = tasks(db, bookingId);
  if (!t.inspection) return { state: 'occupied', missing: [] };
  const missing = [];
  if (!['passed', 'reviewed'].includes(b.inspection_status)) missing.push(b.inspection_status === 'issues_found' ? 'issues_review' : 'inspection');
  if (t.cleaning.status !== 'completed') missing.push('cleaning');
  if (t.laundry.status !== 'completed') missing.push('laundry');
  const blocked = db.prepare(`SELECT 1 FROM blocks k WHERE k.released_at IS NULL AND k.from_date<=? AND k.to_date>? AND k.unit_id IN
    (SELECT ur2.unit_id FROM unit_resources ur1 JOIN unit_resources ur2 ON ur1.resource_id=ur2.resource_id WHERE ur1.unit_id=?)`).get(b.checkout_date, b.checkout_date, b.unit_id);
  if (blocked) missing.push('blocked');
  return { state: missing.length === 0 ? 'ready' : blocked ? 'blocked' : t.cleaning.status === 'in_progress' ? 'cleaning' : 'dirty', missing };
}

// What the housekeeper sees. No guest name/phone, no money.
function view(db, cfg, tok) {
  const t = resolve(db, cfg, tok);
  const b = db.prepare(`SELECT b.id, b.ref, b.property_id, b.checkout_date, b.checkout_time, b.inspection_status, u.name unit, p.name property
    FROM bookings b JOIN units u ON u.id=b.unit_id JOIN properties p ON p.id=b.property_id WHERE b.id=?`).get(t.booking_id);
  const findings = db.prepare('SELECT f.category, f.description, f.evidence_file_id IS NOT NULL has_photo, f.created_at FROM inspection_findings f JOIN housekeeping_tasks k ON k.id=f.task_id WHERE k.booking_id=? ORDER BY f.created_at').all(b.id);
  const co = db.prepare('SELECT key_photo_file_id IS NOT NULL key_photo, submitted_at FROM checkouts WHERE booking_id=?').get(b.id);
  return { ref: b.ref, property: b.property, property_id: b.property_id, unit: b.unit, checkout_date: b.checkout_date, checkout_time: b.checkout_time,
    checked_out_at: co && co.submitted_at, inspection_status: b.inspection_status, tasks: tasks(db, b.id), findings: findings.map(f => ({ ...f, has_photo: !!f.has_photo })),
    categories: CATS, readiness: readiness(db, b.id), expires_at: t.expires_at,
    stock: db.prepare("SELECT id, name, category, level FROM stock_items WHERE property_id=? AND archived_at IS NULL ORDER BY category, sort, name").all(b.property_id) };
}

// Inspection: all OK, or findings each with category + description + photo (host may skip the photo with a reason).
function inspect(db, cfg, bookingId, f, actor) {
  const isHost = actor.startsWith('host:');
  return tx(db, () => {
    const b = db.prepare('SELECT * FROM bookings WHERE id=?').get(bookingId);
    const task = db.prepare("SELECT * FROM housekeeping_tasks WHERE booking_id=? AND kind='inspection'").get(bookingId);
    if (!task) throw bad('No inspection task for this booking');
    if (['reviewed'].includes(b.inspection_status)) throw new HttpError(409, 'Host already reviewed this inspection', 'state');
    if (task.status === 'completed' && !isHost) throw new HttpError(409, 'Inspection already submitted. Ask the host if something changed.', 'state');
    const items = Array.isArray(f.findings) ? f.findings : [];
    if (!f.all_ok && !items.length) throw bad('Choose "All OK" or add at least one issue');
    if (f.all_ok && items.length) throw bad('Either "All OK" or issues — not both');
    for (const [i, it] of items.entries()) {
      if (!CATS.includes(it.category)) throw bad(`Issue ${i + 1}: choose a category`);
      const desc = String(it.description || '').trim();
      if (desc.length < 3) throw bad(`Issue ${i + 1}: describe what you found`);
      let ev = null;
      if (it.photo) ev = files.store(db, cfg, { upload: it.photo, ownerKind: 'inspection', ownerId: bookingId, visibility: 'task' }).id;
      else if (!(isHost && String(it.no_photo_reason || '').trim())) throw bad(`Issue ${i + 1}: a photo is required`);
      db.prepare('INSERT INTO inspection_findings (id, task_id, category, description, evidence_file_id, actor, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(id('fnd'), task.id, it.category, desc.slice(0, 400), ev, actor, now());
    }
    const result = f.all_ok ? 'passed' : 'issues_found';
    db.prepare('UPDATE housekeeping_tasks SET status=?, completed_at=?, result=? WHERE id=?').run('completed', now(), result, task.id);
    db.prepare('UPDATE bookings SET inspection_status=?, version=version+1, updated_at=? WHERE id=?').run(result, now(), bookingId);
    audit(db, actor, 'inspection.submit', 'booking', bookingId, null, { result, findings: items.length }, items.map(x => x.no_photo_reason).filter(Boolean).join('; ') || null);
    require('./refunds').refreshStatus(db, bookingId);
    return { result };
  });
}
// opts.deferred (laundry only): linen goes with the next batch — the task counts as done (unit can be
// ready), result = 'deferred', and no laundry cost is recorded for this turnover.
function setTask(db, bookingId, kind, status, actor, opts = {}) {
  if (!['cleaning', 'laundry'].includes(kind)) throw bad('Unknown task');
  if (!['in_progress', 'completed'].includes(status)) throw bad('Unknown status');
  const deferred = !!opts.deferred;
  if (deferred && (kind !== 'laundry' || status !== 'completed')) throw bad('Only laundry can be left for the next batch');
  return tx(db, () => {
    const t = db.prepare('SELECT * FROM housekeeping_tasks WHERE booking_id=? AND kind=?').get(bookingId, kind);
    if (!t) throw bad('No task');
    db.prepare('UPDATE housekeeping_tasks SET status=?, completed_at=?, result=? WHERE id=?').run(status, status === 'completed' ? now() : null, deferred ? 'deferred' : null, t.id);
    if (kind === 'cleaning') db.prepare('UPDATE bookings SET cleaning_status=?, updated_at=? WHERE id=?').run(status, now(), bookingId);
    audit(db, actor, deferred ? 'hk.laundry.deferred' : `hk.${kind}.${status}`, 'booking', bookingId);
    // Task done ≠ paid: with a configured rate, a PAYABLE turnover cost is recorded once (not for a deferred wash).
    if (status === 'completed' && !deferred) require('./ops').accrueTurnoverCost(db, db.__cfg, bookingId, kind);
    return { ok: true };
  });
}
function hostSummary(db, cfg, bookingId) {
  if (!db.prepare('SELECT 1 FROM housekeeping_tasks WHERE booking_id=?').get(bookingId)) return null;
  return { tasks: tasks(db, bookingId), readiness: readiness(db, bookingId), link: activeLink(db, cfg, bookingId) };
}

module.exports = { CATS, createTasks, shareLink, resolve, view, inspect, setTask, readiness, hostSummary, activeLink };
