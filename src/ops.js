'use strict';
// P06 Operations: stock (OK/Low/Empty) + shopping list, maintenance schedule (+ unit block when unsafe),
// housekeeping rates → payable cost per turnover, operations reports, document filing adapter, Finance OS export.
// Suggested lists/intervals are PROPOSALS (masterlist §14.3) — the owner adjusts them; nothing is approved policy.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tx, id, now, toSen, HttpError, bad, audit, isDate, flow } = require('./core');
const files = require('./files');
const FN = require('./finance');

const STOCK_CATS = { toiletries: 'Guest toiletries', kitchen: 'Kitchen consumables', cleaning_fragrance: 'Cleaning / fragrance', linen: 'Linen & towels', other: 'Other' };
const LEVELS = ['ok', 'low', 'empty'];
const SUGGESTED_STOCK = [
  ['toiletries', 'Shampoo / body wash'], ['toiletries', 'Hand soap'], ['toiletries', 'Toilet paper'], ['toiletries', 'Tissue box'], ['toiletries', 'Toothbrush kit'],
  ['kitchen', 'Dishwashing liquid'], ['kitchen', 'Sponge'], ['kitchen', 'Garbage bags'], ['kitchen', 'Kitchen towel'], ['kitchen', 'Drinking water'],
  ['cleaning_fragrance', 'Floor cleaner'], ['cleaning_fragrance', 'Air freshener / diffuser refill'], ['cleaning_fragrance', 'Sanitiser'], ['cleaning_fragrance', 'Laundry detergent'],
  ['linen', 'Spare bedsheet set'], ['linen', 'Spare towels'], ['linen', 'Pillowcases'],
];
// [title, category, every_days, blocks_unit_if_overdue]
const SUGGESTED_MAINT = [
  ['Aircond servicing', 'maintenance', 120, 0], ['Deep clean', 'housekeeping', 60, 0], ['Pest control', 'maintenance', 120, 0],
  ['Smart-lock battery check', 'maintenance', 30, 0], ['Plumbing & leak check', 'maintenance', 30, 0], ['Appliance check (fridge, washer, water heater)', 'maintenance', 30, 0],
];
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const propOk = (db, pid) => { pid = String(pid ?? ''); if (!db.prepare('SELECT 1 FROM properties WHERE id=?').get(pid)) throw bad('Choose the property'); return pid; };

// ---------------- stock ----------------
function stock(db, propertyId) {
  const rows = db.prepare(`SELECT s.*, (SELECT MAX(created_at) FROM stock_log l WHERE l.item_id=s.id) last_change FROM stock_items s WHERE s.archived_at IS NULL ${propertyId ? 'AND s.property_id=?' : ''} ORDER BY s.property_id, s.category, s.sort, s.name`).all(...(propertyId ? [propertyId] : []));
  return rows.map(r => ({ ...r, category_label: STOCK_CATS[r.category] || r.category }));
}
function shoppingList(db, propertyId) { return stock(db, propertyId).filter(s => s.level !== 'ok'); }
function addStock(db, actor, f) {
  const pid = propOk(db, f.property_id);
  const items = Array.isArray(f.items) ? f.items : [{ name: f.name, category: f.category }];
  return tx(db, () => {
    const out = [];
    for (const it of items) {
      const name = String(it.name || '').trim(); if (name.length < 2) throw bad('Item name is required');
      if (!STOCK_CATS[it.category]) throw bad('Choose a stock category');
      if (db.prepare('SELECT 1 FROM stock_items WHERE property_id=? AND lower(name)=lower(?) AND archived_at IS NULL').get(pid, name)) continue;
      const sid = id('stk');
      db.prepare('INSERT INTO stock_items (id, property_id, name, category, level, updated_at, updated_by) VALUES (?,?,?,?,?,?,?)').run(sid, pid, name.slice(0, 80), it.category, 'ok', now(), actor);
      out.push(sid);
    }
    audit(db, actor, 'stock.add', 'property', pid, null, { added: out.length });
    return { added: out.length, items: stock(db, pid) };
  });
}
function addSuggestedStock(db, actor, pid) { return addStock(db, actor, { property_id: pid, items: SUGGESTED_STOCK.map(([category, name]) => ({ category, name })) }); }
function archiveStock(db, actor, sid) {
  const n = db.prepare('UPDATE stock_items SET archived_at=? WHERE id=? AND archived_at IS NULL').run(now(), sid).changes;
  if (!n) throw new HttpError(404, 'Item not found');
  audit(db, actor, 'stock.archive', 'stock_item', sid); return { ok: true };
}
// levels: { itemId: 'ok'|'low'|'empty' }. Restricted to one property (housekeeping link passes its own).
function setLevels(db, actor, propertyId, levels, bookingId = null) {
  if (!levels || typeof levels !== 'object') throw bad('No stock levels sent');
  return tx(db, () => {
    let changed = 0;
    for (const [sid, level] of Object.entries(levels)) {
      if (!LEVELS.includes(level)) throw bad('Level must be OK, Low or Empty');
      const it = db.prepare('SELECT * FROM stock_items WHERE id=? AND archived_at IS NULL').get(sid);
      if (!it || (propertyId && it.property_id !== propertyId)) throw bad('Unknown stock item');
      if (it.level === level) continue;
      db.prepare('UPDATE stock_items SET level=?, updated_at=?, updated_by=? WHERE id=?').run(level, now(), actor, sid);
      db.prepare('INSERT INTO stock_log (id, item_id, level, actor, booking_id, created_at) VALUES (?,?,?,?,?,?)').run(id('slg'), sid, level, actor, bookingId, now());
      changed++;
    }
    if (bookingId) {
      const t = db.prepare("SELECT id FROM housekeeping_tasks WHERE booking_id=? AND kind='stock'").get(bookingId);
      if (t) db.prepare("UPDATE housekeeping_tasks SET status='completed', completed_at=? WHERE id=?").run(now(), t.id);
    }
    audit(db, actor, 'stock.levels', 'property', propertyId, null, { changed, booking: bookingId });
    return { changed };
  });
}
// Replenishment: one real purchase (one receipt) restocks several items → one expense (+ PV if already paid).
function purchase(db, cfg, actor, f) {
  const ids = Array.isArray(f.item_ids) ? f.item_ids : [];
  if (!ids.length) throw bad('Choose the items you bought');
  if (!f.file) throw bad('Upload the actual shopping receipt');
  return tx(db, () => {
    const items = ids.map(i => db.prepare('SELECT * FROM stock_items WHERE id=? AND archived_at IS NULL').get(i));
    if (items.some(x => !x)) throw bad('Unknown stock item');
    const props = [...new Set(items.map(x => x.property_id))];
    const cats = [...new Set(items.map(x => x.category))];
    const category = f.category || (cats.length === 1 ? { linen: 'equipment', other: 'other' }[cats[0]] || cats[0] : 'other');
    const desc = String(f.description || '').trim() || 'Restock: ' + items.map(x => x.name).join(', ').slice(0, 170);
    const e = FN.createExpense(db, cfg, actor, {
      category, description: desc, amount: f.amount, incurred_date: f.bought_date || today(), file: f.file, payee_name: f.shop || undefined, payee_kind: 'supplier',
      ...(props.length === 1 ? { property_id: props[0] } : { split: f.split }), pay: f.paid ? { method: f.method, bank_ref: f.bank_ref, paid_date: f.bought_date || today() } : undefined, confirm_duplicate: true,
    });
    db.prepare("UPDATE expenses SET source='stock' WHERE id=?").run(e.id);
    for (const it of items) {
      db.prepare("UPDATE stock_items SET level='ok', updated_at=?, updated_by=? WHERE id=?").run(now(), actor, it.id);
      db.prepare("INSERT INTO stock_log (id, item_id, level, actor, expense_id, note, created_at) VALUES (?,?,'ok',?,?,?,?)").run(id('slg'), it.id, actor, e.id, 'restocked', now());
    }
    audit(db, actor, 'stock.purchase', 'expense', e.id, null, { items: ids.length });
    return { expense: FN.expense(db, e.id), restocked: ids.length };
  });
}

// ---------------- maintenance ----------------
function maintRow(db, m) {
  const t = today();
  const last = db.prepare('SELECT l.*, e.amount_sen FROM maintenance_log l LEFT JOIN expenses e ON e.id=l.expense_id WHERE l.maintenance_id=? ORDER BY l.done_date DESC, l.created_at DESC LIMIT 5').all(m.id);
  const block = m.block_id ? db.prepare('SELECT id, from_date, to_date, reason, released_at FROM blocks WHERE id=?').get(m.block_id) : null;
  const state = !m.next_due ? 'unscheduled' : m.next_due < t ? 'overdue' : m.next_due <= addDays(t, 7) ? 'due_soon' : 'ok';
  return { ...m, state, history: last, block: block && !block.released_at ? block : null };
}
function maintenance(db, propertyId) {
  return db.prepare(`SELECT * FROM maintenance WHERE archived_at IS NULL ${propertyId ? 'AND property_id=?' : ''} ORDER BY COALESCE(next_due,'9999'), title`).all(...(propertyId ? [propertyId] : [])).map(m => maintRow(db, m));
}
function addMaintenance(db, actor, f) {
  const pid = propOk(db, f.property_id);
  const title = String(f.title || '').trim(); if (title.length < 3) throw bad('Task name is required');
  const every = f.every_days ? Number(f.every_days) : null;
  if (every !== null && !(Number.isInteger(every) && every >= 1 && every <= 730)) throw bad('Repeat every 1–730 days');
  if (f.unit_id && !db.prepare('SELECT 1 FROM units WHERE id=? AND property_id=?').get(f.unit_id, pid)) throw bad('Unit does not belong to this property');
  const last = f.last_done && isDate(f.last_done) ? f.last_done : null;
  const next = f.next_due && isDate(f.next_due) ? f.next_due : last && every ? addDays(last, every) : every ? today() : null;
  return tx(db, () => {
    const mid = id('mnt');
    db.prepare('INSERT INTO maintenance (id, property_id, unit_id, title, every_days, last_done, next_due, blocks_unit, category, note, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(mid, pid, f.unit_id || null, title.slice(0, 120), every, last, next, f.blocks_unit ? 1 : 0, f.category === 'housekeeping' ? 'housekeeping' : 'maintenance', f.note || null, now());
    audit(db, actor, 'maint.add', 'maintenance', mid, null, { title, every, next });
    return maintRow(db, db.prepare('SELECT * FROM maintenance WHERE id=?').get(mid));
  });
}
function addSuggestedMaintenance(db, actor, pid) {
  propOk(db, pid);
  let added = 0;
  for (const [title, category, every] of SUGGESTED_MAINT) {
    if (db.prepare('SELECT 1 FROM maintenance WHERE property_id=? AND title=? AND archived_at IS NULL').get(pid, title)) continue;
    addMaintenance(db, actor, { property_id: pid, title, category, every_days: every, note: 'Suggested interval — adjust to your schedule' }); added++;
  }
  return { added, items: maintenance(db, pid) };
}
// Done: service date, optional cost (→ expense, payable or paid, real invoice), next due recalculated.
function doneMaintenance(db, cfg, actor, mid, f) {
  const date = f.done_date && isDate(f.done_date) ? f.done_date : today();
  return tx(db, () => {
    const m = db.prepare('SELECT * FROM maintenance WHERE id=? AND archived_at IS NULL').get(mid); if (!m) throw new HttpError(404, 'Task not found');
    let exp = null, fileId = null;
    if (f.amount && toSen(f.amount) > 0) {
      if (!f.file) throw bad('Upload the invoice / receipt for the cost');
      exp = FN.createExpense(db, cfg, actor, { category: m.category === 'housekeeping' ? 'housekeeping' : 'maintenance', description: m.title + (f.vendor ? ' — ' + f.vendor : ''), amount: f.amount, incurred_date: date,
        property_id: m.property_id, payee_name: f.vendor || undefined, payee_kind: 'supplier', file: f.file, pay: f.paid ? { method: f.method, bank_ref: f.bank_ref, paid_date: date } : undefined, confirm_duplicate: true });
      db.prepare("UPDATE expenses SET source='maintenance' WHERE id=?").run(exp.id);
    } else if (f.file) fileId = files.store(db, cfg, { upload: f.file, ownerKind: 'maintenance', ownerId: mid, visibility: 'internal' }).id;
    const next = f.next_due && isDate(f.next_due) ? f.next_due : m.every_days ? addDays(date, m.every_days) : null;
    db.prepare('INSERT INTO maintenance_log (id, maintenance_id, done_date, note, expense_id, file_id, actor, created_at) VALUES (?,?,?,?,?,?,?,?)').run(id('mlg'), mid, date, f.note || null, exp ? exp.id : null, fileId, actor, now());
    db.prepare('UPDATE maintenance SET last_done=?, next_due=? WHERE id=?').run(date, next, mid);
    audit(db, actor, 'maint.done', 'maintenance', mid, { next: m.next_due }, { done: date, next, expense: exp && exp.id });
    return { item: maintRow(db, db.prepare('SELECT * FROM maintenance WHERE id=?').get(mid)), expense: exp };
  });
}
// Unsafe / not ready: block the unit (shared resources included) until released. Refuses if a guest is booked.
function blockForMaintenance(db, actor, mid, f) {
  const m = db.prepare('SELECT * FROM maintenance WHERE id=? AND archived_at IS NULL').get(mid); if (!m) throw new HttpError(404, 'Task not found');
  if (m.block_id && !db.prepare('SELECT released_at FROM blocks WHERE id=?').get(m.block_id).released_at) throw new HttpError(409, 'Unit is already blocked for this task', 'state');
  const unit = f.unit_id || m.unit_id || (db.prepare("SELECT id FROM units WHERE property_id=? ORDER BY CASE WHEN id LIKE '%entire' THEN 0 ELSE 1 END LIMIT 1").get(m.property_id) || {}).id;
  const from = f.from_date && isDate(f.from_date) ? f.from_date : today(), to = f.to_date && isDate(f.to_date) ? f.to_date : addDays(from, 1);
  const reason = 'Maintenance: ' + m.title + (f.reason ? ' — ' + String(f.reason).trim() : '');
  const blk = require('./bookings').createBlock(db, actor, { unit_id: unit, from_date: from, to_date: to, reason });
  db.prepare('UPDATE maintenance SET block_id=? WHERE id=?').run(blk.id, mid);
  return maintRow(db, db.prepare('SELECT * FROM maintenance WHERE id=?').get(mid));
}
function releaseMaintenanceBlock(db, actor, mid) {
  const m = db.prepare('SELECT * FROM maintenance WHERE id=?').get(mid); if (!m || !m.block_id) throw new HttpError(404, 'No block');
  require('./bookings').releaseBlock(db, actor, m.block_id);
  return maintRow(db, db.prepare('SELECT * FROM maintenance WHERE id=?').get(mid));
}
function archiveMaintenance(db, actor, mid) {
  const n = db.prepare('UPDATE maintenance SET archived_at=? WHERE id=? AND archived_at IS NULL').run(now(), mid).changes;
  if (!n) throw new HttpError(404, 'Task not found'); audit(db, actor, 'maint.archive', 'maintenance', mid); return { ok: true };
}

// ---------------- housekeeping rates → planned cost per turnover ----------------
function rates(db) { return db.prepare('SELECT r.*, p.name payee FROM hk_rates r LEFT JOIN payees p ON p.id=r.payee_id ORDER BY property_id, kind').all(); }
function setRate(db, actor, f) {
  const pid = propOk(db, f.property_id);
  if (!['cleaning', 'laundry'].includes(f.kind)) throw bad('Rate is for cleaning or laundry');
  return tx(db, () => {
    if (f.amount === '' || f.amount == null || toSen(f.amount) === 0) { db.prepare('DELETE FROM hk_rates WHERE property_id=? AND kind=?').run(pid, f.kind); audit(db, actor, 'hk.rate.clear', 'property', pid, null, { kind: f.kind }); return { rates: rates(db) }; }
    const amt = toSen(f.amount);
    if (f.payee_id && !db.prepare('SELECT 1 FROM payees WHERE id=?').get(f.payee_id)) throw bad('Unknown payee');
    db.prepare(`INSERT INTO hk_rates (property_id, kind, amount_sen, payee_id, updated_by, updated_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT(property_id, kind) DO UPDATE SET amount_sen=excluded.amount_sen, payee_id=excluded.payee_id, updated_by=excluded.updated_by, updated_at=excluded.updated_at`).run(pid, f.kind, amt, f.payee_id || null, actor, now());
    audit(db, actor, 'hk.rate.set', 'property', pid, null, { kind: f.kind, amount: amt });
    return { rates: rates(db) };
  });
}
// Called when a cleaning/laundry task is completed. Creates a PAYABLE cost once per turnover (task done ≠ paid).
function accrueTurnoverCost(db, cfg, bookingId, kind) {
  const b = db.prepare('SELECT id, ref, property_id FROM bookings WHERE id=?').get(bookingId);
  const r = db.prepare('SELECT * FROM hk_rates WHERE property_id=? AND kind=?').get(b.property_id, kind);
  if (!r) return null;
  if (db.prepare("SELECT 1 FROM expenses WHERE booking_id=? AND source=? AND status<>'void'").get(bookingId, 'turnover_' + kind)) return null;
  const e = FN.createExpense(db, cfg, 'system:hk-rate', { category: kind === 'cleaning' ? 'housekeeping' : 'laundry', description: `${kind === 'cleaning' ? 'Turnover cleaning' : 'Laundry'} — ${b.ref} (standard rate)`,
    amount: (r.amount_sen / 100).toFixed(2), incurred_date: today(), property_id: b.property_id, payee_id: r.payee_id || undefined, confirm_duplicate: true });
  db.prepare('UPDATE expenses SET booking_id=?, source=? WHERE id=?').run(bookingId, 'turnover_' + kind, e.id);
  return e.id;
}

// ---------------- past stays: costs and details entered after the stay ----------------
// For stays that ended before SafeHauss tracked them (imported past orders) or whose costs were never keyed in.
// Cleaning/laundry use the same expense category + booking link as the automatic rate-based cost, so reports treat them alike.
const STAY_COST = { cleaning: { category: 'housekeeping', label: 'Turnover cleaning' }, laundry: { category: 'laundry', label: 'Laundry' }, other: { category: null, label: 'Stay expense' } };
function pastStays(db, { property, month, missing } = {}) {
  const t = today();
  const args = [t];
  let sql = `SELECT b.id, b.ref, b.property_id, b.unit_id, u.name unit, b.checkin_date, b.checkout_date, b.pax, b.source, b.platform_ref, b.internal_value_sen value_sen, b.version,
      g.name guest, g.phone_e164 phone,
      EXISTS (SELECT 1 FROM housekeeping_tasks k WHERE k.booking_id=b.id AND k.kind='laundry' AND k.result='deferred') laundry_deferred
    FROM bookings b JOIN units u ON u.id=b.unit_id JOIN guests g ON g.id=b.guest_id
    WHERE b.status IN ('confirmed','completed') AND b.checkout_date<=?`;
  if (property) { sql += ' AND b.property_id=?'; args.push(property); }
  if (month) { if (!/^\d{4}-\d{2}$/.test(month)) throw bad('Choose a valid month'); sql += ' AND substr(b.checkout_date,1,7)=?'; args.push(month); }
  sql += ' ORDER BY b.checkout_date DESC, b.ref LIMIT 400';
  const costQ = db.prepare(`SELECT id, category, description, amount_sen, incurred_date, status, source FROM expenses WHERE booking_id=? AND status<>'void' ORDER BY created_at`);
  const rows = db.prepare(sql).all(...args).map(b => {
    const costs = costQ.all(b.id).map(e => ({ ...e, kind: e.category === 'housekeeping' ? 'cleaning' : e.category === 'laundry' ? 'laundry' : 'other' }));
    const sum = (k) => costs.filter(e => e.kind === k).reduce((s, e) => s + e.amount_sen, 0);
    const r = { ...b, laundry_deferred: !!b.laundry_deferred, costs, cleaning_sen: sum('cleaning'), laundry_sen: sum('laundry'), other_sen: sum('other') };
    // A WhatsApp number is optional for old stays (platforms hide it after checkout): counted, but it never blocks 'complete'.
    r.missing = [!r.cleaning_sen && 'cleaning', !r.laundry_sen && !r.laundry_deferred && 'laundry', !r.value_sen && 'value'].filter(Boolean);
    return r;
  });
  const list = missing ? rows.filter(r => r.missing.length) : rows;
  const count = (k) => rows.filter(r => r.missing.includes(k)).length;
  return { stays: list, total: rows.length, complete: rows.filter(r => !r.missing.length).length,
    missing: { cleaning: count('cleaning'), laundry: count('laundry'), value: count('value'), phone: rows.filter(r => !r.phone).length }, categories: Object.fromEntries(FN.EXPENSE_CATS.filter(k => !['housekeeping', 'laundry'].includes(k)).map(k => [k, FN.OUT_CATS[k]])) };
}
function addStayCost(db, cfg, actor, bookingId, f) {
  const b = db.prepare('SELECT id, ref, property_id, checkout_date, status FROM bookings WHERE id=? OR ref=?').get(bookingId, bookingId);
  if (!b) throw new HttpError(404, 'Booking not found');
  if (!['confirmed', 'completed'].includes(b.status)) throw bad('This booking was cancelled');
  const k = STAY_COST[f.kind]; if (!k) throw bad('Choose cleaning, laundry or other');
  const category = k.category || (FN.EXPENSE_CATS.includes(f.category) ? f.category : 'other');
  const date = f.date ? (isDate(f.date) ? f.date : (() => { throw bad('Choose a valid date'); })()) : b.checkout_date;
  const extra = String(f.description || '').trim().slice(0, 120);
  return tx(db, () => {
    const e = FN.createExpense(db, cfg, actor, { category, description: `${extra || k.label} — ${b.ref}`, amount: f.amount, incurred_date: date, property_id: b.property_id,
      payee_name: f.payee_name ? String(f.payee_name).trim().slice(0, 80) : undefined, payee_kind: f.kind === 'laundry' ? 'laundry' : f.kind === 'cleaning' ? 'cleaner' : 'supplier',
      note: 'Entered after the stay', confirm_duplicate: true });
    const first = f.kind !== 'other' && !db.prepare("SELECT 1 FROM expenses WHERE booking_id=? AND source=? AND status<>'void'").get(b.id, 'turnover_' + f.kind);
    db.prepare('UPDATE expenses SET booking_id=?, source=? WHERE id=?').run(b.id, first ? 'turnover_' + f.kind : 'stay_' + f.kind, e.id);
    audit(db, actor, 'stay.cost_add', 'booking', b.id, null, { kind: f.kind, expense: e.id, amount_sen: e.amount_sen });
    return { ok: true, expense_id: e.id };
  });
}
// Fill a booking value that was never recorded (e.g. an imported OTA order without an amount). Only from zero, only after the stay.
function setStayValue(db, actor, bookingId, f) {
  const amount = toSen(f.value); if (!(amount > 0)) throw bad('Enter the booking value');
  return tx(db, () => {
    const b = db.prepare('SELECT id, internal_value_sen, checkout_date FROM bookings WHERE id=?').get(bookingId);
    if (!b) throw new HttpError(404, 'Booking not found');
    if (b.checkout_date > today()) throw bad('Only for stays that have ended');
    if (b.internal_value_sen) throw new HttpError(409, 'This booking already has a value. Change it from the booking instead.', 'state');
    db.prepare('UPDATE bookings SET internal_value_sen=?, version=version+1, updated_at=? WHERE id=?').run(amount, now(), b.id);
    audit(db, actor, 'stay.value_set', 'booking', b.id, { value_sen: 0 }, { value_sen: amount }, f.reason || 'Filled after the stay');
    return { ok: true };
  });
}

// ---------------- reports ----------------
function nightsBetween(a, b) { return Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 86400e3)); }
function opsReport(db, { from, to, property } = {}) {
  if (!isDate(from) || !isDate(to) || to < from) throw bad('Choose a valid period');
  const end = addDays(to, 1), periodNights = nightsBetween(from, end);
  const units = db.prepare(`SELECT u.id, u.name, u.property_id FROM units u ${property ? 'WHERE u.property_id=?' : ''} ORDER BY u.property_id, u.id`).all(...(property ? [property] : []));
  // Per unit: a night counts as booked/blocked when ANY resource of the unit is taken (KK Entire fills Room 1 + Room 2 and vice versa).
  const occupancy = units.map(u => {
    const res = db.prepare('SELECT resource_id FROM unit_resources WHERE unit_id=?').all(u.id).map(r => r.resource_id);
    const ph = res.map(() => '?').join(',');
    const nightsOf = (col) => db.prepare(`SELECT COUNT(DISTINCT night) n FROM resource_nights WHERE resource_id IN (${ph}) AND ${col} IS NOT NULL AND night>=? AND night<?`).get(...res, from, end).n;
    const booked = nightsOf('booking_id');
    const blocked = db.prepare(`SELECT COUNT(DISTINCT night) n FROM resource_nights WHERE resource_id IN (${ph}) AND block_id IS NOT NULL AND night>=? AND night<? AND night NOT IN (SELECT night FROM resource_nights WHERE resource_id IN (${ph}) AND booking_id IS NOT NULL)`).get(...res, from, end, ...res).n;
    const bk = db.prepare(`SELECT source FROM bookings WHERE unit_id=? AND status IN ('confirmed','completed') AND checkin_date<? AND checkout_date>?`).all(u.id, end, from);
    const bySource = {}; for (const b of bk) bySource[b.source] = (bySource[b.source] || 0) + 1;
    return { unit_id: u.id, unit: u.name, property_id: u.property_id, bookings: bk.length, nights_booked: booked, nights_blocked: blocked, nights_in_period: periodNights, occupancy_pct: Math.round(1000 * booked / periodNights) / 10, by_source: bySource };
  });
  // Turnover cost: expenses linked to a booking (rate-based) + extraordinary ones (category housekeeping/laundry) by checkout in period
  const turn = db.prepare(`SELECT b.id, b.ref, b.property_id, b.checkout_date,
      COALESCE((SELECT SUM(amount_sen) FROM expenses e WHERE e.booking_id=b.id AND e.status<>'void' AND e.category='housekeeping'),0) cleaning_sen,
      COALESCE((SELECT SUM(amount_sen) FROM expenses e WHERE e.booking_id=b.id AND e.status<>'void' AND e.category='laundry'),0) laundry_sen,
      COALESCE((SELECT SUM(amount_sen) FROM expenses e WHERE e.booking_id=b.id AND e.status='payable'),0) unpaid_sen
    FROM bookings b WHERE b.checkout_date BETWEEN ? AND ? AND EXISTS (SELECT 1 FROM housekeeping_tasks k WHERE k.booking_id=b.id) ${property ? 'AND b.property_id=?' : ''} ORDER BY b.checkout_date`).all(from, to, ...(property ? [property] : []));
  const monthCat = db.prepare(`SELECT substr(incurred_date,1,7) month, category, SUM(amount_sen) s FROM expenses WHERE status<>'void' AND incurred_date BETWEEN ? AND ? AND category IN ('housekeeping','laundry','toiletries','kitchen','cleaning_fragrance','maintenance') ${property ? 'AND (property_id=? OR EXISTS (SELECT 1 FROM expense_splits x WHERE x.expense_id=expenses.id AND x.property_id=?))' : ''} GROUP BY 1,2 ORDER BY 1`).all(from, to, ...(property ? [property, property] : []));
  // Deposit held & ageing (days since checkout)
  const R = require('./refunds');
  const t = today();
  const deposits = db.prepare(`SELECT b.id, b.ref, b.property_id, b.checkout_date, b.refund_status FROM bookings b ${property ? 'WHERE b.property_id=?' : ''}`).all(...(property ? [property] : []))
    .map(b => ({ ...b, held_sen: R.position(db, b.id).liability_sen })).filter(b => b.held_sen > 0)
    .map(b => { const age = b.checkout_date <= t ? nightsBetween(b.checkout_date, t) : null; return { ref: b.ref, property_id: b.property_id, checkout_date: b.checkout_date, refund_status: b.refund_status, held_sen: b.held_sen, days_since_checkout: age, bucket: age === null ? 'in stay / upcoming' : age <= 3 ? '0–3 days' : age <= 7 ? '4–7 days' : 'over 7 days' }; });
  const otaOpen = FN.otaExpected(db).filter(b => !property || b.property_id === property).map(b => ({ ref: b.ref, source: b.source, checkout_date: b.checkout_date, overdue: b.checkout_date < addDays(t, -14) }));
  return { period: { from, to }, property: property || null, occupancy, turnovers: turn, turnover_avg_sen: turn.length ? Math.round(turn.reduce((s, x) => s + x.cleaning_sen + x.laundry_sen, 0) / turn.length) : 0,
    ops_cost_by_month: monthCat, deposits_held: deposits, ota_not_in_payout: otaOpen, maintenance: maintenance(db, property).map(m => ({ title: m.title, property_id: m.property_id, next_due: m.next_due, state: m.state, blocked: !!m.block })),
    shopping_list: shoppingList(db, property).map(s => ({ name: s.name, property_id: s.property_id, level: s.level })),
    notes: ['Occupancy = nights taken ÷ nights in period, per unit. A night counts when any part of the unit is booked (KK Entire home and its rooms share resources).', 'Turnover cost = cleaning + laundry costs linked to the booking (rate-based or extraordinary). Normal turnover costs are never charged to the guest.', 'Deposit ageing counts days since the scheduled checkout date.'] };
}
function csv(rows, cols) {
  const q = (v) => v == null ? '' : typeof v === 'number' ? String(v) : '"' + String(v).replace(/"/g, '""') + '"';
  return [cols.map(c => q(c[0])).join(','), ...rows.map(r => cols.map(c => q(typeof c[1] === 'function' ? c[1](r) : r[c[1]])).join(','))].join('\r\n') + '\r\n';
}
const m2 = (sen) => (sen / 100).toFixed(2);
function opsCsv(r, section) {
  switch (section) {
    case 'occupancy': return csv(r.occupancy, [['Unit', 'unit'], ['Property', 'property_id'], ['Bookings', 'bookings'], ['Nights booked', 'nights_booked'], ['Nights blocked', 'nights_blocked'], ['Nights in period', 'nights_in_period'], ['Occupancy %', 'occupancy_pct']]);
    case 'turnovers': return csv(r.turnovers, [['Booking', 'ref'], ['Property', 'property_id'], ['Checkout', 'checkout_date'], ['Cleaning MYR', x => m2(x.cleaning_sen)], ['Laundry MYR', x => m2(x.laundry_sen)], ['Unpaid MYR', x => m2(x.unpaid_sen)]]);
    case 'deposits': return csv(r.deposits_held, [['Booking', 'ref'], ['Property', 'property_id'], ['Checkout', 'checkout_date'], ['Refund status', 'refund_status'], ['Held MYR', x => m2(x.held_sen)], ['Days since checkout', 'days_since_checkout'], ['Bucket', 'bucket']]);
    case 'stock': return csv(r.shopping_list, [['Item', 'name'], ['Property', 'property_id'], ['Level', 'level']]);
    case 'maintenance': return csv(r.maintenance, [['Task', 'title'], ['Property', 'property_id'], ['Next due', 'next_due'], ['State', 'state'], ['Unit blocked', x => x.blocked ? 'yes' : 'no']]);
    default: throw bad('Unknown report section');
  }
}

// ---------------- document filing adapter ----------------
// Default adapter = local private staging folder (NOT Google Drive). Folder plan and file names follow masterlist §18.
// No full bank account or personal data in file names. A real Drive adapter needs an approved folder + credentials (not built).
const FOLDER = { INV: 'Invoices & Receipts', OR: 'Invoices & Receipts', DR: 'Invoices & Receipts', CN: 'Invoices & Receipts', RV: 'RV', PV: 'PV', RF: 'Refunds & Settlements', DS: 'Refunds & Settlements', OS: 'Refunds & Settlements', HC: 'Refunds & Settlements', PC: 'Refunds & Settlements' };
const PROP_TAG = { kajang2: 'Kajang2', suterabay: 'SuteraBayKK' };
const PURPOSE = { INV: 'Invoice', OR: 'OfficialReceipt', DR: 'DepositReceipt', RV: 'ReceiptVoucher', PV: 'PaymentVoucher', RF: 'GuestRefund', DS: 'DepositSettlement', OS: 'OwnerSettlement', HC: 'HostCommission', PC: 'PaymentConfirmation', CN: 'CreditNote' };
function fileName(db, d) {
  const p = JSON.parse(d.payload_json);
  const prop = d.booking_id ? (db.prepare('SELECT property_id FROM bookings WHERE id=?').get(d.booking_id) || {}).property_id
    : d.transaction_id ? (db.prepare('SELECT property_id FROM transactions WHERE id=?').get(d.transaction_id) || {}).property_id : null;
  const purpose = d.doc_type === 'PV' && p.title_note ? String(p.title_note).replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').map(w => w[0].toUpperCase() + w.slice(1)).join('').slice(0, 28) : PURPOSE[d.doc_type];
  const txAmt = d.transaction_id ? (db.prepare('SELECT amount_sen FROM transactions WHERE id=?').get(d.transaction_id) || {}).amount_sen : null;
  const total = p.total_sen != null ? p.total_sen : (p.payment && p.payment.transaction_amount_sen) || txAmt || 0; // guest-payment RV carries allocations, not total_sen
  const amt = 'RM' + (Math.abs(total) / 100).toFixed(2);
  const date = d.created_at.slice(0, 10).replace(/-/g, '');
  return `${date}_${d.serial}_${PROP_TAG[prop] || 'Shared'}_${purpose}_${amt}${d.status === 'void' ? '_VOID' : ''}.pdf`;
}
function folderFor(d) { return path.join('03 Finance Documents', d.created_at.slice(0, 4), FOLDER[d.doc_type] || 'Other'); }
const STAGING_TOP = '_STAGING (demo documents only)';
// Two adapters: 'local-staging' (private server folder) always; 'drive' when the Drive bridge is configured.
// Staging documents go under _STAGING (demo documents only)/… in Drive so demo PDFs never mix with real finance folders.
function fileDocuments(db, cfg, actor, { limit = 500, adapter } = {}) { return flow(function* () {
  const D = require('./drive');
  const useDrive = adapter ? adapter === 'drive' : D.configured(cfg);
  if (useDrive && !D.configured(cfg)) throw new HttpError(409, 'Google Drive bridge is not set up yet — see docs/DRIVE_SETUP.md', 'not_configured');
  const PDF = require('./pdf');
  const done = [], failed = [];
  if (!useDrive) {
    const root = cfg.filingDir || path.join(path.dirname(cfg.filesDir), 'filing');
    const docs = db.prepare('SELECT d.* FROM documents d LEFT JOIN filing_log f ON f.document_id=d.id WHERE f.id IS NULL ORDER BY d.created_at LIMIT ?').all(limit);
    for (const d of docs) {
      const rel = path.join(folderFor(d), fileName(db, d));
      const buf = yield PDF.toBuffer(d);
      const abs = path.join(root, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true, mode: 0o700 });
      fs.writeFileSync(abs, buf, { mode: 0o600 });
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      db.prepare('INSERT INTO filing_log (id, document_id, adapter, path, sha256, bytes, created_at) VALUES (?,?,?,?,?,?,?)').run(id('fil'), d.id, 'local-staging', rel.split(path.sep).join('/'), sha, buf.length, now());
      done.push({ serial: d.serial, path: rel.split(path.sep).join('/') });
    }
    if (done.length) audit(db, actor, 'filing.run', 'documents', null, null, { adapter: 'local-staging', count: done.length });
    return { adapter: 'local-staging', note: 'Saved to the server\'s private staging folder — NOT Google Drive. Set up the Drive bridge to file into SAFEHAUSS_ONE_V9.1.', filed: done, total_filed: db.prepare('SELECT COUNT(*) n FROM filing_log').get().n };
  }
  const docs = db.prepare("SELECT d.* FROM documents d WHERE NOT EXISTS (SELECT 1 FROM filing_remote f WHERE f.document_id=d.id AND f.adapter='drive') ORDER BY d.created_at LIMIT ?").all(limit);
  for (const d of docs) {
    const parts = folderFor(d).split(path.sep);
    const remotePath = d.staging ? [STAGING_TOP, ...parts] : parts;
    const name = fileName(db, d);
    const buf = yield PDF.toBuffer(d);
    try {
      const r = yield D.put(cfg, { path: remotePath, name, buf });
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      db.prepare('INSERT OR IGNORE INTO filing_remote (id, document_id, adapter, remote_id, path, sha256, bytes, created_at) VALUES (?,?,?,?,?,?,?,?)').run(id('fir'), d.id, 'drive', r.id, [...remotePath, name].join('/'), sha, buf.length, now());
      done.push({ serial: d.serial, path: [...remotePath, name].join('/'), drive_id: r.id, existing: !!r.existing });
    } catch (e) {
      failed.push({ serial: d.serial, error: e.message });
      if (['unreachable', 'bad_response', 'bad_signature', 'bridge_not_configured', 'stale'].includes(e.code)) break; // stop early: every next file would fail the same way
    }
  }
  audit(db, actor, 'filing.run', 'documents', null, null, { adapter: 'drive', filed: done.length, failed: failed.length });
  return { adapter: 'drive', note: failed.length ? `${done.length} filed to Google Drive, ${failed.length} not filed — they stay pending and are retried next run.` : `Filed to Google Drive (SAFEHAUSS_ONE_V9.1)${cfg.staging ? ' under ' + STAGING_TOP : ''}.`,
    filed: done, failed, total_filed: db.prepare("SELECT COUNT(*) n FROM filing_remote WHERE adapter='drive'").get().n };
}); }
function filingStatus(db, cfg) {
  const drive = !!(cfg && require('./drive').configured(cfg));
  return { adapter: drive ? 'drive' : 'local-staging', live_drive: drive, staging_subfolder: drive && cfg.staging ? STAGING_TOP : null,
    filed: drive ? db.prepare("SELECT COUNT(*) n FROM filing_remote WHERE adapter='drive'").get().n : db.prepare('SELECT COUNT(*) n FROM filing_log').get().n,
    pending: drive ? db.prepare("SELECT COUNT(*) n FROM documents d WHERE NOT EXISTS (SELECT 1 FROM filing_remote f WHERE f.document_id=d.id AND f.adapter='drive')").get().n
      : db.prepare('SELECT COUNT(*) n FROM documents d WHERE NOT EXISTS (SELECT 1 FROM filing_log f WHERE f.document_id=d.id)').get().n,
    recent: drive ? db.prepare("SELECT f.path, f.sha256, f.bytes, f.created_at, f.remote_id, d.serial FROM filing_remote f JOIN documents d ON d.id=f.document_id WHERE f.adapter='drive' ORDER BY f.created_at DESC LIMIT 20").all()
      : db.prepare('SELECT f.path, f.sha256, f.bytes, f.created_at, d.serial FROM filing_log f JOIN documents d ON d.id=f.document_id ORDER BY f.created_at DESC LIMIT 20').all() };
}

// ---------------- Finance OS export (interface only, no write) ----------------
// Journal lines with PROPOSED account classification — accountant must confirm mapping, entity, recognition and FYE.
const ACC = {
  bank: '1000 Bank', ota_recv: '1100 Platform receivable', dep_liab: '2100 Guest deposits held', guest_credit: '2110 Guest credit / overpayment', owner_pay: '2200 Owner payable',
  rev_acc: '4000 Accommodation revenue', rev_extra: '4010 Additional services revenue', rev_ret: '4020 Deposit deductions retained', other_inc: '4900 Other income',
  fee: '5000 Platform fees', host: '5100 Host commission', exp: (c) => '6' + String(Object.keys(FN.OUT_CATS).indexOf(c) + 10).padStart(3, '0') + ' ' + (FN.OUT_CATS[c] || c),
};
function journals(db, cfg, { from, to } = {}) {
  if (!isDate(from) || !isDate(to)) throw bad('Choose a period');
  const J = [];
  const push = (key, date, t, desc, lines, refs = {}) => J.push({ journal_key: key, date, financial_period: date.slice(0, 7), legal_entity: cfg.legalEntity || 'UNCONFIRMED', brand: 'SafeHauss', currency: 'MYR', description: desc, ...refs, lines });
  const L = (account, debit, credit, property) => ({ account, debit_sen: debit, credit_sen: credit, property_id: property || null });
  const tx_ = db.prepare(`SELECT t.*, d.serial voucher, b.ref booking_ref FROM transactions t LEFT JOIN documents d ON d.id=t.voucher_doc_id LEFT JOIN bookings b ON b.id=t.booking_id WHERE t.txn_date BETWEEN ? AND ? ORDER BY t.txn_date, t.created_at`).all(from, to);
  const mapAlloc = { accommodation: ACC.rev_acc, extra: ACC.rev_extra, deposit: ACC.dep_liab, overpayment: ACC.guest_credit, deposit_refund: ACC.dep_liab, ota_receivable: ACC.ota_recv, other: ACC.other_inc, owner: ACC.owner_pay, host_commission: ACC.host };
  for (const t of tx_) {
    const al = db.prepare('SELECT target, amount_sen FROM allocations WHERE transaction_id=?').all(t.id);
    const refs = { transaction_id: t.id, voucher: t.voucher, booking_ref: t.booking_ref, bank_ref: t.bank_ref, method: t.method };
    let lines;
    if (t.category === 'reversal') {
      const o = J.find(j => j.transaction_id === t.link_id);
      lines = o ? o.lines.map(l => ({ ...l, debit_sen: l.credit_sen, credit_sen: l.debit_sen })) : [L(t.direction === 'in' ? ACC.bank : 'SUSPENSE', t.direction === 'in' ? t.amount_sen : 0, t.direction === 'in' ? 0 : t.amount_sen, t.property_id), L('SUSPENSE', t.direction === 'in' ? 0 : t.amount_sen, t.direction === 'in' ? t.amount_sen : 0, t.property_id)];
      if (!o) refs.warning = 'Original transaction outside period — reversal posted to SUSPENSE';
    } else if (t.direction === 'in') {
      lines = [L(ACC.bank, t.amount_sen, 0, t.property_id), ...al.map(a => L(mapAlloc[a.target] || ACC.other_inc, 0, a.amount_sen, t.property_id))];
    } else if (t.link_kind === 'expense') {
      const e = db.prepare('SELECT category FROM expenses WHERE id=?').get(t.link_id);
      lines = [L(ACC.exp(e.category), t.amount_sen, 0, t.property_id), L(ACC.bank, 0, t.amount_sen, t.property_id)];
    } else {
      lines = [...al.map(a => L(mapAlloc[a.target] || 'SUSPENSE', a.amount_sen, 0, t.property_id)), L(ACC.bank, 0, t.amount_sen, t.property_id)];
    }
    push('TXN:' + t.id, t.txn_date, t, `${t.category.replace(/_/g, ' ')}${t.booking_ref ? ' ' + t.booking_ref : ''}`, lines, refs);
  }
  // Non-cash: OTA revenue recognised when the payout line is received (gross, fee, receivable).
  const lines = db.prepare(`SELECT l.*, p.platform, p.payout_ref, p.received_date, b.ref, b.property_id FROM ota_payout_lines l JOIN ota_payouts p ON p.id=l.payout_id LEFT JOIN bookings b ON b.id=l.booking_id
    WHERE p.status IN ('received','reconciled','partial','unmatched') AND p.received_date BETWEEN ? AND ?`).all(from, to);
  for (const l of lines) {
    const jl = [];
    if (l.gross_sen) jl.push(L(ACC.ota_recv, l.gross_sen - l.fee_sen, 0, l.property_id), L(ACC.fee, l.fee_sen, 0, l.property_id), L(ACC.rev_acc, 0, l.gross_sen, l.property_id));
    if (l.adjust_sen) jl.push(L(ACC.ota_recv, l.adjust_sen > 0 ? l.adjust_sen : 0, l.adjust_sen < 0 ? -l.adjust_sen : 0, l.property_id), L(ACC.rev_acc, l.adjust_sen < 0 ? -l.adjust_sen : 0, l.adjust_sen > 0 ? l.adjust_sen : 0, l.property_id));
    if (jl.length) push('OTA:' + l.id, l.received_date, null, `${l.platform} payout ${l.payout_ref}${l.ref ? ' · ' + l.ref : ' · adjustment'}`, jl, { booking_ref: l.ref || null, non_cash: true });
  }
  // Non-cash: retained deposit (liability → income) when the decision is made.
  const ded = db.prepare(`SELECT d.*, b.ref, b.property_id FROM deposit_deductions d JOIN bookings b ON b.id=d.booking_id WHERE d.voided_at IS NULL AND substr(d.created_at,1,10) BETWEEN ? AND ?`).all(from, to);
  for (const d of ded) push('DED:' + d.id, d.created_at.slice(0, 10), null, `Deposit deduction ${d.ref}: ${d.reason}`, [L(ACC.dep_liab, d.amount_sen, 0, d.property_id), L(ACC.rev_ret, 0, d.amount_sen, d.property_id)], { booking_ref: d.ref, non_cash: true });
  // Validation: every journal balances; keys unique.
  const keys = new Set(); const problems = [];
  for (const j of J) {
    const dr = j.lines.reduce((s, l) => s + l.debit_sen, 0), cr = j.lines.reduce((s, l) => s + l.credit_sen, 0);
    j.balanced = dr === cr; if (!j.balanced) problems.push(`${j.journal_key} does not balance (Dr ${dr} / Cr ${cr})`);
    if (keys.has(j.journal_key)) problems.push('Duplicate key ' + j.journal_key); keys.add(j.journal_key);
    if (j.lines.some(l => l.account === 'SUSPENSE')) problems.push(`${j.journal_key} uses SUSPENSE — review`);
  }
  return { format: 'safehauss.finance-os.v0', period: { from, to }, generated_at: now(), legal_entity: cfg.legalEntity || 'UNCONFIRMED', status: 'DRAFT — account mapping proposed, to be confirmed by the accountant. Not written to any Finance OS.',
    journals: J, validation: { ok: problems.length === 0, problems, count: J.length } };
}
function journalsCsv(x) {
  const rows = [];
  for (const j of x.journals) for (const l of j.lines) rows.push({ key: j.journal_key, date: j.date, period: j.financial_period, entity: j.legal_entity, brand: j.brand, property: l.property_id, account: l.account, debit: m2(l.debit_sen), credit: m2(l.credit_sen), currency: j.currency, desc: j.description, voucher: j.voucher || '', booking: j.booking_ref || '', bank_ref: j.bank_ref || '', txn: j.transaction_id || '', non_cash: j.non_cash ? 'yes' : '' });
  return csv(rows, [['journal_key', 'key'], ['date', 'date'], ['financial_period', 'period'], ['legal_entity', 'entity'], ['brand', 'brand'], ['property', 'property'], ['account', 'account'], ['debit', 'debit'], ['credit', 'credit'], ['currency', 'currency'], ['description', 'desc'], ['voucher', 'voucher'], ['booking_ref', 'booking'], ['bank_ref', 'bank_ref'], ['transaction_id', 'txn'], ['non_cash', 'non_cash']]);
}

// ---------------- dashboard bits for Today ----------------
function alerts(db) {
  const t = today();
  return {
    maintenance_overdue: db.prepare('SELECT COUNT(*) n FROM maintenance WHERE archived_at IS NULL AND next_due < ?').get(t).n,
    maintenance_due_soon: db.prepare('SELECT COUNT(*) n FROM maintenance WHERE archived_at IS NULL AND next_due BETWEEN ? AND ?').get(t, addDays(t, 7)).n,
    stock_low: db.prepare("SELECT COUNT(*) n FROM stock_items WHERE archived_at IS NULL AND level='low'").get().n,
    stock_empty: db.prepare("SELECT COUNT(*) n FROM stock_items WHERE archived_at IS NULL AND level='empty'").get().n,
  };
}

module.exports = { STOCK_CATS, LEVELS, SUGGESTED_STOCK, SUGGESTED_MAINT, stock, shoppingList, addStock, addSuggestedStock, archiveStock, setLevels, purchase,
  maintenance, addMaintenance, addSuggestedMaintenance, doneMaintenance, blockForMaintenance, releaseMaintenanceBlock, archiveMaintenance,
  rates, setRate, accrueTurnoverCost, pastStays, addStayCost, setStayValue, opsReport, opsCsv, fileName, fileDocuments, filingStatus, journals, journalsCsv, alerts };
