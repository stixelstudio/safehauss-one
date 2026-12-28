'use strict';
// Acceptance tests against the real HTTP server + SQLite (temp DB). Run: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');
const auth = require('../src/auth');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sh1-'));
const CODE = 'test-' + require('crypto').randomBytes(8).toString('hex');
let app, base, H;

async function call(method, url, body, headers = {}) {
  const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json, text, headers: r.headers };
}
async function hostLogin(code = CODE, ip) {
  const r = await call('POST', '/api/host/login', { code });
  if (r.status !== 200) return { r };
  return { r, cookie: r.headers.get('set-cookie').split(';')[0], csrf: r.json.csrf };
}
const host = (method, url, body, extra = {}) => call(method, url, body, { cookie: H.cookie, 'x-csrf': H.csrf, ...extra });
const tok = (link) => link.split('/g/')[1];
const D = (n) => new Date(Date.UTC(2027, 0, 1) + n * 86400000).toISOString().slice(0, 10);

before(async () => {
  app = createApp({ APP_SECRET: 'x'.repeat(40), DB_PATH: path.join(tmp, 't.db'), PUBLIC_BASE_URL: 'http://localhost', STAGING: '1' });
  auth.createHostUser(app.db, { name: 'Test Host', role: 'host', code: CODE });
  auth.createHostUser(app.db, { name: 'Accountant', role: 'accountant', code: CODE + '-acc' });
  app.db.prepare("UPDATE source_policies SET allow_offplatform=0 WHERE source IN ('agoda','airbnb')").run(); // these suites test the switch-OFF behaviour
  await new Promise(r => app.server.listen(0, r));
  base = 'http://127.0.0.1:' + app.server.address().port;
  H = await hostLogin();
});
after(() => { const ic = require("../src/integrity").check(app.db); app.server.close(); fs.rmSync(tmp, { recursive: true, force: true }); assert.deepEqual(ic.errors, [], "books integrity after suite"); });

test('S01 wrong code denied, rate limited, no session without code', async () => {
  assert.equal((await call('GET', '/api/host/bookings')).status, 401);
  const bad = await call('POST', '/api/host/login', { code: 'nope-nope-nope' });
  assert.equal(bad.status, 401);
  // separate rate-limit check on a fresh app so we do not lock out the suite
  const a2 = createApp({ APP_SECRET: 'y'.repeat(40), DB_PATH: ':memory:' });
  const { login } = require('../src/auth');
  let last;
  for (let i = 0; i < 6; i++) { try { login(a2.db, a2.cfg, { code: 'wrong-wrong-' + i, ip: '9.9.9.9' }); } catch (e) { last = e; } }
  assert.equal(last.status, 429);
  // CSRF required for mutations
  const noCsrf = await call('POST', '/api/host/bookings', {}, { cookie: H.cookie });
  assert.equal(noCsrf.status, 403);
  // no code in any public file
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  for (const f of walk(path.join(__dirname, '..', 'public'))) assert.ok(!fs.readFileSync(f, 'utf8').includes(CODE), f);
});

let b01;
test('B01 direct Kajang RM350 + RM100 deposit → RM450 due, link + WhatsApp, invoice, no guest QR', async () => {
  const r = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: D(0), checkout_date: D(2), pax: 2,
    guest_name: 'Demo Aina', guest_phone: '012-345 6789', internal_value: '350', source: 'direct' });
  assert.equal(r.status, 200, r.text);
  b01 = r.json;
  assert.equal(b01.money.due_sen, 45000);
  assert.equal(b01.guest.phone, '+60123456789');
  assert.match(b01.share.link, /^http:\/\/localhost\/guest\.html#\/g\/[A-Za-z0-9_-]{43}$/);
  assert.match(b01.share.whatsapp, /^https:\/\/wa\.me\/60123456789\?text=/);
  assert.ok(!/\bqr\b/i.test(b01.share.text.replace(b01.share.link, '')), 'no QR mentioned (random token excluded — it can contain the letters q,r)');
  assert.match(b01.invoice, /^SH-INV-\d{4}-0001$/);
  assert.ok(!b01.share.text.includes(b01.id), 'booking id not in message');
  const g = await call('GET', '/api/g/' + tok(b01.share.link));
  assert.equal(g.status, 200);
  assert.equal(g.json.payment.due_sen, 45000);
  assert.equal(g.json.next_action, 'arrival');
});

test('B02 Airbnb internal RM350: guest never sees internal value (policy verified, deposit allowed)', async () => {
  app.db.prepare("UPDATE source_policies SET allow_offplatform=1, policy_verified_at='2026-12-24' WHERE property_id='kajang2' AND source='airbnb'").run();
  const r = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: D(10), checkout_date: D(12), pax: 2,
    guest_name: 'Demo Alex', guest_phone: '+44 7700 900123', internal_value: '350', deposit: '100', source: 'airbnb', platform_ref: 'HM-DEMO1' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.money.due_sen, 10000);
  assert.equal(r.json.internal_value_sen, 35000); // host can see it
  const g = await call('GET', '/api/g/' + tok(r.json.share.link));
  assert.equal(g.json.payment.due_sen, 10000);
  const raw = g.text;
  for (const leak of ['35000', '"350', 'internal', 'HM-DEMO1', 'platform_ref', 'commission', 'payout']) assert.ok(!raw.includes(leak), 'leak: ' + leak);
  assert.equal(g.json.payment.lines.length, 1);
  assert.equal(g.json.payment.lines[0].kind, 'deposit');
  app.db.prepare("UPDATE source_policies SET allow_offplatform=0, policy_verified_at=NULL WHERE property_id='kajang2' AND source='airbnb'").run();
});

test('B03 Agoda with off-platform disabled → RM0, payment skipped, extras refused', async () => {
  const r = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: D(20), checkout_date: D(21), pax: 1,
    guest_name: 'Demo Ben', guest_phone: '0198765432', internal_value: '200', source: 'agoda' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.money.due_sen, 0);
  assert.equal(r.json.money.status, 'not_required');
  assert.ok(r.json.flags.includes('offplatform_disabled'));
  assert.equal(r.json.invoice, null);
  const x = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: D(22), checkout_date: D(23), pax: 1,
    guest_name: 'Demo Ben', guest_phone: '0198765432', source: 'agoda', extras: [{ description: 'Late checkout', amount: '30' }] });
  assert.equal(x.status, 422);
  const bc = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: D(24), checkout_date: D(25), pax: 1, guest_name: 'X Y', guest_phone: '0123333333', source: 'bookingcom' });
  assert.equal(bc.status, 400);
  assert.match(bc.json.error, /Booking\.com/);
});

test('B05 KK dual key: Room1 vs Entire Home conflict, Room2 separately OK, concurrent creates → exactly one', async () => {
  const mk = (unit, ci, co, name) => host('POST', '/api/host/bookings', { unit_id: unit, checkin_date: ci, checkout_date: co, pax: 2, guest_name: name, guest_phone: '0111111111', internal_value: '200', source: 'direct' });
  assert.equal((await mk('kk-room1', D(0), D(3), 'Demo Hana')).status, 200);
  const e = await mk('kk-entire', D(2), D(4), 'Demo Ent');
  assert.equal(e.status, 409);
  assert.equal(e.json.code, 'conflict');
  assert.equal((await mk('kk-room2', D(0), D(3), 'Demo Rm2')).status, 200);
  // adjacent: checkout day == next checkin day is allowed
  assert.equal((await mk('kk-room1', D(3), D(5), 'Demo Next')).status, 200);
  // concurrent: 5 parallel Entire Home requests for same free nights → exactly 1 succeeds
  const rs = await Promise.all([1, 2, 3, 4, 5].map(i => mk('kk-entire', D(40), D(42), 'Demo Race ' + i)));
  assert.equal(rs.filter(r => r.status === 200).length, 1);
  assert.equal(rs.filter(r => r.status === 409).length, 4);
});

test('B06g fix guest name and phone; a shared guest record is copied, not changed', async () => {
  const mk = (ci, co) => host('POST', '/api/host/bookings', { unit_id: 'kk-room2', checkin_date: D(ci), checkout_date: D(co), pax: 1, guest_name: 'Demo Typpo', guest_phone: '0100000061', source: 'direct' });
  const a = (await mk(60, 61)).json, b = (await mk(62, 63)).json;
  assert.equal(a.guest.name, 'Demo Typpo');
  const r = await host('POST', `/api/host/bookings/${a.id}/guest`, { guest_name: 'Demo Typo', guest_phone: '010-000 0062', guest_email: '', version: a.version });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.guest.name, 'Demo Typo'); assert.equal(r.json.guest.phone, '+60100000062'); assert.equal(r.json.version, a.version + 1);
  assert.equal(r.json.share.link, a.share.link, 'guest link unchanged');
  const other = await host('GET', `/api/host/bookings/${b.id}`);
  assert.equal(other.json.guest.name, 'Demo Typpo', 'the other booking keeps its guest');
  const stale = await host('POST', `/api/host/bookings/${a.id}/guest`, { guest_name: 'Demo X', guest_phone: '0100000062', version: a.version });
  assert.equal(stale.status, 409);
  const badName = await host('POST', `/api/host/bookings/${a.id}/guest`, { guest_name: 'X', guest_phone: '0100000062', version: r.json.version });
  assert.equal(badName.status, 400);
  const acc = await hostLogin(CODE + '-acc');
  const denied = await call('POST', `/api/host/bookings/${a.id}/guest`, { guest_name: 'Demo Y', guest_phone: '0100000062', version: r.json.version }, { cookie: acc.cookie, 'x-csrf': acc.csrf });
  assert.equal(denied.status, 403, 'accountant cannot edit bookings');
});

test('B06 edit dates keeps token; block prevents booking; cancel frees nights', async () => {
  const link = b01.share.link;
  const ed = await host('POST', `/api/host/bookings/${b01.id}/stay`, { checkin_date: D(1), checkout_date: D(3), version: b01.version });
  assert.equal(ed.status, 200, ed.text);
  assert.equal(ed.json.share.link, link);
  const stale = await host('POST', `/api/host/bookings/${b01.id}/stay`, { checkin_date: D(1), checkout_date: D(4), version: b01.version });
  assert.equal(stale.status, 409); assert.equal(stale.json.code, 'stale');
  const blk = await host('POST', '/api/host/blocks', { unit_id: 'kj-entire', from_date: D(30), to_date: D(32), reason: 'Aircond service' });
  assert.equal(blk.status, 200);
  const nb = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: D(31), checkout_date: D(33), pax: 1, guest_name: 'Demo Blk', guest_phone: '0122222222', source: 'direct' });
  assert.equal(nb.status, 409); assert.match(nb.json.error, /Aircond service/);
  const c = await host('POST', `/api/host/bookings/${b01.id}/cancel`, { reason: 'test' });
  assert.equal(c.json.status.booking, 'cancelled');
  const again = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: D(1), checkout_date: D(3), pax: 1, guest_name: 'Demo After', guest_phone: '0122222223', source: 'direct' });
  assert.equal(again.status, 200);
  const g = await call('GET', '/api/g/' + tok(link));
  assert.equal(g.json.next_action, 'cancelled');
});

test('B07 resend returns the same link; revoke denies old; reissue gives a new one', async () => {
  const r = await host('POST', '/api/host/bookings', { unit_id: 'kk-room2', checkin_date: D(50), checkout_date: D(52), pax: 2, guest_name: 'Demo Link', guest_phone: '0133333333', source: 'direct', internal_value: '180' });
  const s1 = await host('GET', `/api/host/bookings/${r.json.id}/share`);
  const s2 = await host('GET', `/api/host/bookings/${r.json.ref}/share`);
  assert.equal(s1.json.link, r.json.share.link); assert.equal(s2.json.link, r.json.share.link);
  await host('POST', `/api/host/bookings/${r.json.id}/link/revoke`, { reason: 'leaked' });
  assert.equal((await call('GET', '/api/g/' + tok(r.json.share.link))).status, 404);
  const re = await host('POST', `/api/host/bookings/${r.json.id}/link/reissue`, {});
  assert.notEqual(re.json.link, r.json.share.link);
  assert.equal((await call('GET', '/api/g/' + tok(re.json.link))).status, 200);
});

test('S02 guest cannot read host API or another booking; accountant cannot write', async () => {
  assert.equal((await call('GET', '/api/host/bookings')).status, 401);
  assert.equal((await call('GET', '/api/g/' + 'A'.repeat(43))).status, 404);
  const acc = await hostLogin(CODE + '-acc');
  const w = await call('POST', '/api/host/bookings', { unit_id: 'kj-entire' }, { cookie: acc.cookie, 'x-csrf': acc.csrf });
  assert.equal(w.status, 403);
  assert.equal((await call('GET', '/api/host/bookings', null, { cookie: acc.cookie })).status, 200);
});

test('G02 KK gallery: Room 1 sees only Room 1 tour/photos; Entire Home sees both, labelled', async () => {
  const mk = async (unit, n) => (await host('POST', '/api/host/bookings', { unit_id: unit, checkin_date: D(60 + n * 3), checkout_date: D(61 + n * 3), pax: 1, guest_name: 'Demo G' + n, guest_phone: '0144444444', source: 'direct' })).json;
  const r1 = await mk('kk-room1', 0), ent = await mk('kk-entire', 1), r2 = await mk('kk-room2', 2);
  const g1 = (await call('GET', '/api/g/' + tok(r1.share.link))).json.gallery;
  assert.deepEqual(g1.tours.map(t => t.id), ['Memg7IbnD4U']);
  assert.ok(g1.photos.every(p => p.unit !== 'kk-room2'));
  const g2 = (await call('GET', '/api/g/' + tok(r2.share.link))).json.gallery;
  assert.deepEqual(g2.tours.map(t => t.id), ['h_rmujLgfPs']);
  const ge = (await call('GET', '/api/g/' + tok(ent.share.link))).json.gallery;
  assert.deepEqual(ge.tours.map(t => t.id).sort(), ['Memg7IbnD4U', 'h_rmujLgfPs'].sort());
  assert.ok(ge.tours.every(t => /Room [12]/.test(t.en)));
  for (const p of ge.photos) assert.ok(fs.existsSync(path.join(__dirname, '..', p.src)), 'missing file ' + p.src);
});

test('G03 Kajang gallery: real photos, no tour category, no admin-only media, no secret slots', async () => {
  const r = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: D(80), checkout_date: D(81), pax: 1, guest_name: 'Demo K', guest_phone: '0155555555', source: 'direct' });
  const g = (await call('GET', '/api/g/' + tok(r.json.share.link)));
  assert.equal(g.json.gallery.tours.length, 0);
  assert.ok(!g.json.gallery.categories.includes('tour'));
  assert.ok(g.json.gallery.photos.length >= 50);
  assert.ok(!/ADMIN_ONLY|mailbox_pin|door_pin|"secret"|wifi/i.test(g.text));
});

test('B04 arrival: every car needs plate, model, colour and driver; e-hailing ignores car fields; rules agreement recorded', async () => {
  const r = await host('POST', '/api/host/bookings', { unit_id: 'kj-entire', checkin_date: D(90), checkout_date: D(91), pax: 1, guest_name: 'Demo Arr', guest_phone: '0166666666', source: 'agoda' });
  const t = tok(r.json.share.link);
  assert.equal((await call('POST', `/api/g/${t}/arrival`, { transport: 'car', eta: '16:00', agree_rules: true })).status, 400);
  const ok = await call('POST', `/api/g/${t}/arrival`, { transport: 'ehailing', eta: 'unsure', plate: 'WXX 1', agree_rules: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.arrival.plate, null);
  assert.equal(ok.json.booking.rules_agreed, true);
  assert.notEqual(ok.json.next_action, 'arrival');
  const v1 = { plate: 'wxx 1234', model: 'Myvi', colour: 'White', driver: 'Demo Arr' };
  assert.equal((await call('POST', `/api/g/${t}/arrival`, { transport: 'car', eta: '16:30', vehicles: [{ ...v1, colour: '' }], agree_rules: true })).status, 400, 'colour is required');
  assert.equal((await call('POST', `/api/g/${t}/arrival`, { transport: 'car', eta: '16:30', vehicles: [v1, { ...v1, driver: 'B' }], agree_rules: true })).status, 400, 'duplicate plate');
  const car = await call('POST', `/api/g/${t}/arrival`, { transport: 'car', eta: '16:30', vehicles: [v1, { plate: 'vab 9', model: 'Axia', colour: 'Red', driver: 'Demo Two' }], agree_rules: true });
  assert.equal(car.status, 200);
  assert.equal(car.json.arrival.plate, 'WXX 1234');
  assert.equal(car.json.arrival.vehicles.length, 2);
  assert.equal(car.json.arrival.vehicles[1].plate, 'VAB 9');
  assert.equal(car.json.arrival.extra_vehicles, 1);
});

test('Security headers + token not cacheable', async () => {
  const r = await call('GET', '/api/g/' + 'A'.repeat(43));
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});
