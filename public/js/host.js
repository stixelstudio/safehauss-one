// Host portal: code login · Today · Bookings · Calendar · Finance · More. One-form booking.
'use strict';
(() => {
const { esc, rm, d, t, toast, busy, copy, icon, uid } = SH;
// Speed: every screen shows its last copy at once (kept in memory only, never on disk), then refreshes
// quietly and redraws only if something changed. Any save clears the copies so nothing stale is shown after it.
const CACHE = new Map(); let inflight = 0;
const loadingBar = () => document.body.classList.toggle('loading', inflight > 0);
async function api(method, url, body, opt) {
  if (method !== 'GET') CACHE.clear();
  inflight++; loadingBar();
  try { const j = await SH.api(method, url, body, opt); if (method === 'GET') CACHE.set(url, { j, at: Date.now() }); return j; }
  finally { inflight--; loadingBar(); }
}
async function cget(url) {
  S.urls.add(url);
  const c = CACHE.get(url);
  if (!c) return api('GET', url);
  if (S.fresh.has(url)) S.fresh.delete(url); // just fetched for this redraw
  else recheck([url]); // shown at once; newer data redraws the screen if it changed
  return c.j;
}
// Ask the server again for what this screen shows; redraw only if something changed (keeps typing and scroll).
function recheck(urls = [...S.urls]) {
  const g = S.gen;
  urls.forEach(u => { const old = CACHE.get(u); api('GET', u).then(j => { if (g === S.gen && (!old || JSON.stringify(j) !== JSON.stringify(old.j))) { S.fresh.add(u); rerender(); } }).catch(() => {}); });
}
// Guests and housekeeping change things from their own phones: look again when the app comes back to the
// front, and every minute while it is open.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.user) recheck(); });
setInterval(() => { if (document.visibilityState === 'visible' && S.user && !inflight && !document.querySelector('.sheet-bg')) recheck(); }, 60000);
const LOADING = '<div class="skel-list" aria-busy="true" aria-label="Loading"><div class="skel"></div><div class="skel"></div><div class="skel short"></div></div>';
// One-line guide per screen; "Got it" hides it on this device.
const hint = (k, html) => SH.tips.done(k) ? '' : `<div class="hint" data-hint="${k}">${icon('info')}<div class="grow">${html}</div><button class="btn btn-sm btn-soft" data-hint-x="${k}">Got it</button></div>`;
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-hint-x]'); if (!b) return; SH.tips.dismiss(b.dataset.hintX); const h = b.closest('.hint'); if (h) h.remove(); });
const app = document.getElementById('app');
const S = { user: null, units: [], policies: [], staging: true, gen: 0, urls: new Set(), fresh: new Set() }; // gen: ignore late responses from a view the user already left
const NAV = [['today', 'Today', 'today'], ['bookings', 'Bookings', 'list'], ['calendar', 'Calendar', 'cal'], ['finance', 'Finance', 'money'], ['ops', 'Ops', 'ops'], ['more', 'More', 'more']];
const SRC = { direct: 'Direct', agoda: 'Agoda', airbnb: 'Airbnb', bookingcom_legacy: 'Booking.com (old)' };
const unitShort = { 'kj-entire': 'Kajang 2', 'kk-room1': 'KK Room 1', 'kk-room2': 'KK Room 2', 'kk-entire': 'KK Entire Home' };

// ---------- boot / login ----------
async function boot() {
  let h = null;
  try { h = await api('GET', '/api/health'); S.staging = h.staging; } catch (e) {
    if (e.status === 0 || e.status === 404 || e.status >= 500) { app.innerHTML = `<main class="login"><div class="card stack"><h1>Server not reachable</h1><p>${esc(e.message)}</p><p class="small muted">If this is a new setup, the Apps Script web app may not be deployed or connected yet (see the setup guide).</p></div></main>`; return; }
  }
  if (h && h.needs_setup) return setupView();
  try { const me = await api('GET', '/api/host/me'); SH.csrf = me.csrf; S.user = me.user; await loadUnits(); route(); }
  catch (e) { if (e.status === 401) loginView(); else app.innerHTML = `<div class="login"><div class="card err">${esc(e.message)}</div></div>`; }
}
async function loadUnits() { const u = await api('GET', '/api/host/units'); S.units = u.units; S.policies = u.policies; S.otaDep = u.ota_missing_deposit || []; }
function loginView(msg) {
  app.innerHTML = `${S.staging ? '<div class="staging">STAGING · demo data only</div>' : ''}
  <main class="login"><form class="card stack" id="lf" autocomplete="off">
    <div class="lg-top"><img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="180" height="75">${SHL.seg()}</div>
    <div class="lg-h"><span class="lg-ic" aria-hidden="true">🔐</span><div><h1>Host access</h1><p class="small muted">Bookings, payments and refunds in one place.</p></div></div>
    <label class="f">Host code<span class="lg-pw"><input id="code" type="password" inputmode="text" autocomplete="current-password" required autofocus><button type="button" class="lg-eye" id="lgeye" aria-label="Show code" aria-pressed="false">👁</button></span></label>
    <div id="lerr" class="err ${msg ? '' : 'hidden'}" role="alert">${esc(msg || '')}</div>
    <button class="btn btn-primary btn-block lg-go" type="submit">Enter</button>
    <p class="small muted lg-note">🛡️ Codes are checked on the server. Never share your code.</p>
  </form></main>`;
  SHL.wire(app);
  document.getElementById('lgeye').onclick = (e) => { const i = document.getElementById('code'), show = i.type === 'password'; i.type = show ? 'text' : 'password'; e.currentTarget.setAttribute('aria-pressed', String(show)); e.currentTarget.setAttribute('aria-label', show ? 'Hide code' : 'Show code'); i.focus(); };
  document.getElementById('lf').onsubmit = (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector('[type=submit]');
    busy(btn, async () => {
      try { const r = await api('POST', '/api/host/login', { code: document.getElementById('code').value }); SH.csrf = r.csrf; S.user = r.user; await loadUnits(); location.hash = '#today'; route(); }
      catch (e) { const el = document.getElementById('lerr'); el.textContent = e.message; el.classList.remove('hidden'); document.getElementById('code').select(); }
    });
  };
}

// First run on Apps Script: no host user yet. The one-time setup token is shown only in the
// Apps Script editor log after running setup(), so nobody else can claim the system first.
function setupView() {
  app.innerHTML = `<div class="staging">STAGING · first-time setup</div>
  <main class="login"><form class="card stack" id="sf" autocomplete="off">
    <img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="180" height="75">
    <h1>First-time setup</h1>
    <p class="small muted">Copy the setup token from the Apps Script log (after running <b>setup</b>), then choose your host code.</p>
    <label class="f">Setup token<input name="token" required autocomplete="off" spellcheck="false"></label>
    <label class="f">Your name<input name="name" required maxlength="60" value="Host"></label>
    <label class="f">New host code (min 8 characters)<input name="code" type="password" minlength="8" required autocomplete="new-password"></label>
    <label class="f">Type the host code again<input name="code2" type="password" minlength="8" required autocomplete="new-password"></label>
    <label class="check"><input type="checkbox" name="demo" checked> Add demo bookings for testing (staging only)</label>
    <div id="serr" class="err hidden" role="alert"></div>
    <button class="btn btn-primary btn-block" type="submit">Save and continue</button>
  </form></main>`;
  const f = document.getElementById('sf');
  f.onsubmit = (ev) => {
    ev.preventDefault();
    const x = Object.fromEntries(new FormData(f)); const err = document.getElementById('serr');
    if (x.code !== x.code2) { err.textContent = 'The two host codes are different'; err.classList.remove('hidden'); return; }
    busy(f.querySelector('button'), async () => {
      try { await api('POST', '/api/host/setup', { token: x.token.trim(), name: x.name, code: x.code, demo: !!x.demo }); toast('Saved — sign in with your new host code'); loginView(); }
      catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
    });
  };
}

// ---------- shell ----------
function shell(active, title, body, actions = '') {
  const nav = NAV.map(([id, label, ic]) => `<a href="#${id}" ${id === active ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`).join('');
  app.innerHTML = `${S.staging ? '<div class="staging">STAGING · demo data only · no real payments or messages</div>' : ''}
  <div class="shell">
    <aside class="side"><img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="150" height="62"><nav class="nav">${nav}</nav>
      <div class="grow"></div><button class="btn btn-primary" data-act="new">${icon('plus')} New booking</button></aside>
    <main class="main"><div class="topbar"><img class="mobile-logo" src="assets/brand/safehauss-mark.png" alt="" width="18" height="30"><div class="grow tb"><span class="tb-e">${esc(d(SH.todayMyt(), { weekday: 'long', day: 'numeric', month: 'short' }))}</span><h1>${title}</h1></div>${actions}${active !== 'bookings' ? `<button type="button" class="btn btn-line btn-sm tb-find" data-act="find" aria-label="Find a booking">${icon('search')}</button>` : ''}${['today', 'bookings', 'calendar'].includes(active) ? `<button class="btn btn-primary btn-sm fab" data-act="new">${icon('plus')} New booking</button>` : ''}</div><div id="view">${body}</div></main>
  </div>
  <nav class="bottom-nav" aria-label="Main">${nav}</nav>
`;
  app.querySelectorAll('[data-act="new"]').forEach(b => b.onclick = () => bookingForm());
  app.querySelectorAll('[data-act="find"]').forEach(b => b.onclick = () => { BK.focus = true; location.hash = '#bookings'; });
  const on = app.querySelector('.tabs [aria-pressed="true"]'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
}
function route() {
  if (!S.user) return loginView();
  document.querySelectorAll('.sheet-bg').forEach(x => x.remove()); // navigating away closes any open sheet
  S.gen++;
  const r = (location.hash || '#today').slice(1).split('?')[0];
  S.urls = new Set();
  S.view = { today: todayView, bookings: bookingsView, calendar: calendarView, finance: financeView, ops: opsView, more: moreView }[r] || todayView;
  S.view();
}
// Redraw the current screen with newer data, keeping the scroll position. Waits while a sheet is open.
function rerender() {
  if (!S.user || !S.view) return;
  if (document.querySelector('.sheet-bg')) { S.dirty = true; return; }
  const a = document.activeElement; if (a && a.closest && a.closest('#view') && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return; // never redraw under the host's typing; the next check catches up
  const y = window.scrollY; S.gen++; S.urls = new Set(); S.view(); requestAnimationFrame(() => window.scrollTo(0, y));
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });
const handle401 = (e) => { if (e.status === 401) { S.user = null; loginView('Session ended — enter your code again'); return true; } return false; };

// ---------- Today / Action Centre ----------
// One status per booking, same colours everywhere: 🔴 your move · 🟠 waiting for guest · 🟢 all set
const TIER = { host: ['bad', 'Your move'], guest: ['warn', 'Waiting for guest'], ok: ['ok', 'All set'] };
const tierChip = (k) => TIER[k] ? `<span class="tier tier-${k}"><i aria-hidden="true"></i>${TIER[k][1]}</span>` : '';
function bkRow(b, sub) {
  const pay = b.money && b.money.due_sen > 0 ? `<span class="pill warn">${rm(b.money.due_sen)} due</span>` : '';
  return `<button class="bk ${b.tier ? 'bk-' + b.tier : ''}" data-bk="${esc(b.id)}"><div class="date"><small>${esc(d(b.checkin_date, { month: 'short' }))}</small><b>${esc(d(b.checkin_date, { day: 'numeric' }))}</b></div>
    <div class="grow"><div class="who">${esc(b.guest)}</div><div class="small muted">${esc(unitShort[b.unit_id] || b.unit)} · ${SH.nights(b.checkin_date, b.checkout_date)}n · ${b.pax} pax · <span class="src">${esc(SRC[b.source] || b.source)}</span>${sub ? ' · ' + esc(sub) : ''}</div>
    <div class="needs">${tierChip(b.tier)}${pay}<span class="pill">${esc(b.ref)}</span></div></div><span class="go" aria-hidden="true">${icon('right')}</span></button>`;
}
// Morning summary: the day at a glance, and the same as text to copy or send to a helper (you pick the chat).
function daySummary(T, mine) {
  const ms = window.SHL && SHL.lang === 'ms';
  const owe = T.actions.filter(a => a.needs).flatMap(a => a.needs.filter(n => n.kind === 'payment_due').map(n => ({ guest: a.booking.guest, amt: n.amount_sen })));
  const cleanIds = new Set([...T.departures.map(b => b.id), ...T.actions.filter(a => a.kind === 'turnover' && ['cleaning', 'inspection'].includes(a.step)).map(a => a.booking.id)]);
  const due = owe.reduce((x, o) => x + o.amt, 0);
  const u = (b) => unitShort[b.unit_id] || b.unit;
  const L = ms ? { h: 'Ringkasan', in: 'Masuk', out: 'Keluar', stay: 'Menginap', clean: 'Perlu dibersihkan', owe: 'Belum bayar', you: 'Tindakan saya', none: 'tiada', from: 'dari', by: 'sebelum' }
    : { h: 'Summary', in: 'Arriving', out: 'Leaving', stay: 'Staying', clean: 'To clean', owe: 'Still owed', you: 'My actions', none: 'none', from: 'from', by: 'by' };
  const lines = [`🏡 SafeHauss · ${L.h} ${d(T.date, { weekday: 'short', day: 'numeric', month: 'short' })}`, '',
    `🔑 ${L.in} (${T.arrivals.length})${T.arrivals.length ? '' : ': ' + L.none}`, ...T.arrivals.map(b => `   • ${b.guest} · ${u(b)} · ${L.from} ${t(b.checkin_time)} · ${b.pax} pax`),
    `🧳 ${L.out} (${T.departures.length})${T.departures.length ? '' : ': ' + L.none}`, ...T.departures.map(b => `   • ${b.guest} · ${u(b)} · ${L.by} ${t(b.checkout_time)}`),
    `🛏️ ${L.stay}: ${T.staying.length}`, `🧹 ${L.clean}: ${cleanIds.size}`,
    `💳 ${L.owe}: ${due ? rm(due) + ` (${owe.length})` : L.none}`, `🔴 ${L.you}: ${mine.length}`];
  return { clean: cleanIds.size, due, text: lines.join('\n') };
}
async function todayView() {
  shell('today', 'Today', LOADING);
  let T; const g = S.gen;
  try { T = await cget('/api/host/today'); if (g !== S.gen) return; } catch (e) { if (!handle401(e)) document.getElementById('view').innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  S.treq = {}; T.actions.forEach(a => { if (a.kind === 'time_req') S.treq[a.req.id] = a.req; });
  const card = (a) => a.kind === 'proof' ? proofCard(a.proof) : a.kind === 'time_req' ? timeCard(a.req) : a.kind === 'review' ? reviewCard(a.review) : a.kind === 'turnover' ? turnCard(a) : `<div class="card action ${a.tier === 'host' ? 'p0' : a.priority === 1 ? 'p1' : ''}"><div class="action-body"><div class="grow"><b>${esc(a.booking.guest)}</b> <span class="muted small">· ${esc(unitShort[a.booking.unit_id] || a.booking.unit)} · in ${esc(d(a.booking.checkin_date))}</span>
      <div class="needs">${a.needs.map(n => `<span class="pill ${n.kind === 'payment_due' ? 'warn' : 'info'}">${esc(n.kind === 'payment_due' ? 'Payment due ' + rm(n.amount_sen) : n.label)}</span>`).join('')}</div>
      <div class="small muted">${esc(a.hint)}</div></div>
      <div class="action-btns">${a.primary === 'open' ? `<button class="btn btn-primary btn-sm" data-bk="${esc(a.booking.id)}">Upload form</button>` : `<button class="btn btn-primary btn-sm" data-share="${esc(a.booking.id)}">${icon('wa')} Remind guest</button><button class="btn btn-line btn-sm" data-bk="${esc(a.booking.id)}">Open</button>`}</div></div></div>`;
  const mine = T.actions.filter(a => a.tier === 'host'), theirs = T.actions.filter(a => a.tier !== 'host');
  const okCount = [...T.arrivals, ...T.departures, ...T.staying, ...T.upcoming].filter((b, i, all) => b.tier === 'ok' && all.findIndex(x => x.id === b.id) === i).length;
  const act = `<div class="tgroup tg-host"><h3>${tierChip('host')} <span class="tg-n">${mine.length}</span></h3>${mine.map(card).join('') || '<div class="card empty small">Nothing for you to do right now. 🎉</div>'}${opsNote(T.ops)}</div>
    <div class="tgroup tg-guest"><h3>${tierChip('guest')} <span class="tg-n">${theirs.length}</span></h3><p class="small muted">The guest has to do these. Remind them only if their arrival is close.</p>${theirs.map(card).join('') || '<div class="card empty small">No one to chase.</div>'}</div>
    <div class="tgroup tg-ok"><h3>${tierChip('ok')} <span class="tg-n">${okCount}</span></h3><p class="small muted">Booked, paid and ready — see the lists.</p></div>`;
  const list = (arr, sub) => arr.length ? `<div class="list">${arr.map(b => bkRow(b, sub(b))).join('')}</div>` : '<div class="empty small">None</div>';
  const ds = daySummary(T, mine);
  document.getElementById('view').innerHTML = `${hint('today', '<b>Start here every day.</b> <b>🔴 Your move</b> is your job now; <b>🟠 Waiting for guest</b> is theirs (tap <b>Remind guest</b> if needed); <b>🟢 All set</b> needs nothing. Tap any booking to see or edit it.')}
    <div class="card daysum"><div class="row between"><h2 class="ds-h">${new Date(Date.now() + 8 * 3600e3).getUTCHours() < 12 ? '☀️ Good morning' : new Date(Date.now() + 8 * 3600e3).getUTCHours() < 18 ? '🌤️ Good afternoon' : '🌙 Good evening'}</h2><span class="small muted">${esc(d(T.date, { weekday: 'long', day: 'numeric', month: 'short' }))}</span></div>
    <div class="kpis"><div class="kpi"><b>${T.arrivals.length}</b><span>Arriving today</span><i aria-hidden="true">🔑</i></div><div class="kpi"><b>${T.departures.length}</b><span>Leaving today</span><i aria-hidden="true">🧳</i></div>
      <div class="kpi"><b>${T.staying.length}</b><span>Staying</span><i aria-hidden="true">🛏️</i></div><div class="kpi kpi-host"><b>${mine.length}</b><span>Your move</span><i aria-hidden="true">🔴</i></div>
      <div class="kpi"><b>${ds.clean}</b><span>To clean</span><i aria-hidden="true">🧹</i></div><div class="kpi ${ds.due ? 'kpi-due' : ''}"><b>${ds.due ? rm(ds.due).replace(/\.00$/, '') : '—'}</b><span>Still owed</span><i aria-hidden="true">💳</i></div></div>
    <div class="ds-btns"><button class="btn btn-soft btn-sm" id="ds-copy">📋 Copy summary</button><a class="btn btn-wa btn-sm" id="ds-wa" target="_blank" rel="noopener noreferrer" href="#">${icon('wa')} WhatsApp</a></div></div>
    <div class="cols"><section><div class="section-title"><h2>Action Centre</h2></div><div class="list">${act}</div></section>
      <section class="stack"><div><h2>Arriving · ${esc(d(T.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</h2>${list(T.arrivals, b => 'from ' + t(b.checkin_time))}</div>
        <div><h2>Leaving</h2>${list(T.departures, b => 'by ' + t(b.checkout_time))}</div>
        <div><h2>Staying</h2>${list(T.staying, b => 'out ' + d(b.checkout_date))}</div>
        <div><h2>Next 14 days</h2>${list(T.upcoming, () => '')}</div></section></div>`;
  document.getElementById('ds-wa').href = 'https://wa.me/?text=' + encodeURIComponent(ds.text);
  document.getElementById('ds-copy').onclick = async () => toast(await copy(ds.text) ? 'Copied' : 'Copy failed');
  wireRows();
}
function opsNote(o) {
  if (!o) return '';
  const bits = [o.maintenance_overdue && `${o.maintenance_overdue} maintenance overdue`, o.maintenance_due_soon && `${o.maintenance_due_soon} due this week`, o.stock_empty && `${o.stock_empty} stock empty`, o.stock_low && `${o.stock_low} stock low`].filter(Boolean);
  return bits.length ? `<a class="card action ${o.maintenance_overdue || o.stock_empty ? 'p1' : ''}" href="#ops"><div class="action-body"><div class="grow"><b>Operations</b><div class="needs">${bits.map(x => `<span class="pill warn">${esc(x)}</span>`).join('')}</div></div><span class="btn btn-line btn-sm">Open</span></div></a>` : '';
}
function proofCard(p) {
  return `<div class="card action p0"><div class="action-body"><div class="grow"><b>${esc(p.guest)}</b> <span class="muted small">· ${esc(unitShort[p.unit_id] || p.unit)} · in ${esc(d(p.checkin_date))}</span>
    <div class="needs"><span class="pill warn">Proof ${rm(p.claimed_amount_sen)} to check</span>${p.status === 'duplicate_hold' ? '<span class="pill bad">Same image used before</span>' : ''}</div>
    <div class="small muted">Check your bank app for the credit, then approve.</div></div>
    <div class="action-btns"><button class="btn btn-primary btn-sm" data-proof="${esc(p.id)}">Review</button><button class="btn btn-line btn-sm" data-bk="${esc(p.booking_id)}">Open</button></div></div></div>`;
}
// ---------- early check-in / late checkout requests ----------
const TR_KIND = { early_checkin: 'Early check-in', late_checkout: 'Late checkout' };
function timeCard(r) {
  const b = r.booking, day = r.kind === 'early_checkin' ? b.checkin_date : b.checkout_date;
  const clash = r.clash ? (r.kind === 'early_checkin' ? `Previous guest ${r.clash.ref} checks out ${t(r.clash.time)} that day` : `Next guest ${r.clash.ref} checks in ${t(r.clash.time)} that day`) : 'No other guest that day';
  return `<div class="card action p0"><div class="action-body"><div class="grow"><b>${esc(b.guest)}</b> <span class="muted small">· ${esc(unitShort[b.unit_id] || b.unit)} · ${esc(d(day))}</span>
    <div class="needs"><span class="pill warn">${esc(TR_KIND[r.kind])} ${esc(t(r.time))}${r.fee_sen ? ' · ' + rm(r.fee_sen) : r.kind === 'late_checkout' ? ' · free' : ''}</span><span class="pill ${r.clash ? 'bad' : 'ok'}">${esc(clash)}</span></div>
    <div class="small muted">Approve or decline here, then reply to the guest on WhatsApp.</div></div>
    <div class="action-btns"><button class="btn btn-primary btn-sm" data-treq="${esc(r.id)}">Answer</button><button class="btn btn-line btn-sm" data-bk="${esc(b.id)}">Open</button></div></div></div>`;
}
// ---------- Guest ratings (P1) ----------
const RV_TAG = { clean: 'Clean', comfy: 'Comfy', wifi: 'Fast Wi-Fi', checkin: 'Easy check-in', host: 'Host replied fast', location: 'Location', value: 'Good value',
  cleanliness: 'Cleanliness', bathroom: 'Bathroom', noise: 'Noise', wifi_fix: 'Wi-Fi', parking: 'Parking', aircond: 'Aircond', instructions: 'Unclear instructions' };
const starTxt = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const rvWa = (r) => r.phone ? `https://wa.me/${String(r.phone).replace(/\D/g, '')}?text=${encodeURIComponent(`Hi ${String(r.guest).split(' ')[0]}, thank you for your feedback on your stay (${r.booking.ref}). We are sorry it was not perfect — could you tell us a bit more so we can fix it?`)}` : null;
function reviewCard(r) {
  const wa = rvWa(r);
  return `<div class="card action p0"><div class="action-body"><div class="grow"><b>${esc(r.guest)}</b> <span class="muted small">· ${esc(r.booking.unit)} · out ${esc(d(r.booking.checkout_date))}</span>
    <div class="needs"><span class="pill bad">Low rating ${starTxt(r.stars)}</span>${r.tags.map(k => `<span class="pill">${esc(RV_TAG[k] || k)}</span>`).join('')}</div>
    ${r.comment ? `<div class="small rv-cm">“${esc(r.comment)}”</div>` : ''}<div class="small muted">Contact the guest and fix it, then mark it handled.</div></div>
    <div class="action-btns">${wa ? `<a class="btn btn-wa btn-sm" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">${icon('wa')} WhatsApp</a>` : ''}<button class="btn btn-line btn-sm" data-rvh="${esc(r.id)}">Mark handled</button></div></div></div>`;
}
async function reviewsSheet() {
  let L; try { L = await api('GET', '/api/host/reviews'); } catch (e) { return toast(e.message, true); }
  const body = () => `<div class="stack" id="rvl">
    ${L.summary.length ? `<div class="grid2">${L.summary.map(p => `<div class="card rv-sum"><small>${esc(p.property)}</small><b>★ ${p.average.toFixed(1)}</b><span class="small muted">${p.count} rating${p.count > 1 ? 's' : ''}</span>
      <div class="small">${p.top_tags.map(x => `<span>${esc(RV_TAG[x.tag] || x.tag)}</span> ×${x.n}`).join(' · ')}</div></div>`).join('')}</div>` : '<p class="muted">No ratings yet. Guests can rate their stay after they check out.</p>'}
    ${L.reviews.map(r => `<div class="card stack rv-item"><div class="row between"><b class="rv-st ${r.stars <= 3 ? 'low' : ''}">${starTxt(r.stars)}</b><span class="small muted">${esc(d(r.created_at.slice(0, 10)))}</span></div>
      <div><b>${esc(r.guest)}</b> <span class="small muted">· shown as “${esc(r.short_name)}” · ${esc(r.booking.unit)} · ${esc(r.booking.ref)}</span></div>
      ${r.tags.length ? `<div class="needs">${r.tags.map(k => `<span class="pill ${['clean', 'comfy', 'wifi', 'checkin', 'host', 'location', 'value'].includes(k) ? 'ok' : 'bad'}">${esc(RV_TAG[k] || k)}</span>`).join('')}</div>` : ''}
      ${r.comment ? `<p class="rv-cm">“${esc(r.comment)}”</p>` : ''}
      ${r.consent ? `<label class="money-line swl"><span>Show on the SafeHauss site</span><span class="sw"><input type="checkbox" role="switch" data-rvs="${esc(r.id)}" ${r.show_on_site ? 'checked' : ''}><i aria-hidden="true"></i><b>${r.show_on_site ? 'ON' : 'OFF'}</b></span></label>`
        : '<p class="small muted">The guest did not allow this review to be shown publicly.</p>'}
      ${r.stars <= 3 && !r.handled ? `<button class="btn btn-line btn-sm" data-rvh="${esc(r.id)}">Mark handled</button>` : ''}</div>`).join('')}</div>`;
  const sh = sheet('⭐ Guest ratings', body());
  const wire = () => {
    sh.el.querySelectorAll('[data-rvs]').forEach(cb => cb.onchange = async () => { try { L = await api('POST', '/api/host/reviews/' + cb.dataset.rvs, { show_on_site: cb.checked }); toast(cb.checked ? 'Shown on the site' : 'Hidden from the site'); redraw(); } catch (e) { cb.checked = !cb.checked; toast(e.message, true); } });
    sh.el.querySelectorAll('[data-rvh]').forEach(b => b.onclick = () => busy(b, async () => { try { L = await api('POST', '/api/host/reviews/' + b.dataset.rvh, { handled: true }); toast('Marked handled'); redraw(); refresh(); } catch (e) { toast(e.message, true); } }));
  };
  const redraw = () => { sh.el.querySelector('#rvl').outerHTML = body(); wire(); };
  wire();
}
async function timeSheet(rid) {
  if (!(S.treq || {})[rid]) { try { const p = await api('GET', '/api/host/time-requests'); S.treq = Object.fromEntries(p.requests.map(x => [x.id, x])); } catch (e) { return toast(e.message, true); } }
  const r = S.treq[rid]; if (!r) { toast('Already answered'); return refresh(); }
  const b = r.booking, late = r.kind === 'late_checkout', day = late ? b.checkout_date : b.checkin_date;
  const std = late ? r.standard.checkout : r.standard.checkin;
  const sh = sheet(`${TR_KIND[r.kind]} · ${b.guest}`, `<form id="trf" class="stack">
    <div class="money-line"><span>Asked for</span><b>${esc(t(r.time))} · ${esc(d(day, { weekday: 'short', day: 'numeric', month: 'short' }))}</b></div>
    <div class="money-line"><span>Standard</span><b>${esc(t(std))}</b></div>
    ${r.clash ? `<div class="note warn small">${esc(late ? `Next guest ${r.clash.ref} checks in ${t(r.clash.time)} the same day — check cleaning time first.` : `Previous guest ${r.clash.ref} checks out ${t(r.clash.time)} the same day — approve only if cleaning will be done.`)}</div>` : '<div class="note ok small">No other guest that day.</div>'}
    ${late ? `<label class="f">Late fee (RM)<input name="fee" inputmode="decimal" value="${(r.fee_sen / 100).toFixed(0)}"><span class="small muted">Suggested from the nightly rate. 12:00 is free. ${r.fee_via === 'platform' ? '<b>OTA booking:</b> collect it through the platform (no direct charge is added).' : 'Added to the guest\'s payment once you approve.'}</span></label>` : ''}
    <label class="f">Note to guest <span class="opt">(optional)</span><input name="note" maxlength="200" placeholder="${late ? 'e.g. Please leave by 2pm, cleaner arrives' : 'e.g. Cleaning finishes at 1pm'}"></label>
    <div class="err hidden" id="trerr" role="alert"></div>
    <div class="grid2"><button class="btn btn-line" type="button" data-dec="decline">Decline</button><button class="btn btn-primary" type="button" data-dec="approve">Approve</button></div></form>`);
  const f = sh.el.querySelector('#trf');
  f.querySelectorAll('[data-dec]').forEach(btn => btn.onclick = () => busy(btn, async () => {
    const dec = btn.dataset.dec;
    try {
      await api('POST', '/api/host/time-requests/' + rid, { decision: dec, fee: late ? f.fee.value : undefined, note: f.note.value });
      const fee = late && dec === 'approve' ? Number(f.fee.value || 0) : 0;
      const tw = (lang) => window.SHWA.timeAnswer({ name: b.guest, kind: r.kind, approved: dec === 'approve', day, time: r.time, std_time: std, fee_sen: Math.round(fee * 100), fee_via: r.fee_via, note: f.note.value }, lang);
      const ph = String(r.phone || '').replace(/\D/g, '');
      const body = f.parentElement; body.innerHTML = `<div class="stack"><div class="note ok">${dec === 'approve' ? 'Approved — the guest link shows it now.' : 'Declined — the guest link shows it now.'}</div>
        ${ph ? `<div class="grid2"><a class="btn btn-wa" href="https://wa.me/${esc(ph)}?text=${esc(encodeURIComponent(tw('en')))}" target="_blank" rel="noopener noreferrer">${icon('wa')} Reply (English)</a><a class="btn btn-wa" href="https://wa.me/${esc(ph)}?text=${esc(encodeURIComponent(tw('ms')))}" target="_blank" rel="noopener noreferrer">${icon('wa')} Balas (BM)</a></div>` : ''}
        <p class="small muted">WhatsApp opens with the message ready; you press send yourself.</p><button class="btn btn-line btn-block" type="button" data-close>Done</button></div>`;
      body.querySelector('[data-close]').onclick = () => sh.close();
      delete S.treq[rid]; refresh();
    } catch (e) { const el = f.querySelector('#trerr'); if (el) { el.textContent = e.message; el.classList.remove('hidden'); } else toast(e.message, true); }
  }));
}
function turnCard(a) {
  const btn = { hk: ['Housekeeping link', 'hk'], decide: ['Inspect & refund', 'decide'], transfer: ['Transfer', 'bk'], verify: ['Verify', 'bk'], resend: ['Remind guest', 'share'] }[a.primary];
  return `<div class="card action ${a.priority === 1 ? 'p1' : ''}"><div class="action-body"><div class="grow"><b>${esc(a.booking.guest)}</b> <span class="muted small">· ${esc(unitShort[a.booking.unit_id] || a.booking.unit)} · out ${esc(d(a.booking.checkout_date))}</span>
    <div class="needs"><span class="pill ${a.priority === 1 ? 'warn' : 'info'}">${esc(a.label)}${a.amount_sen != null ? ' · ' + rm(a.amount_sen) : ''}</span></div><div class="small muted">${esc(a.hint)}</div></div>
    <div class="action-btns"><button class="btn btn-primary btn-sm" data-${btn[1]}="${esc(a.booking.id)}">${esc(btn[0])}</button>${btn[1] !== 'bk' ? `<button class="btn btn-line btn-sm" data-bk="${esc(a.booking.id)}">Open</button>` : ''}</div></div></div>`;
}
function wireRows(root = document) {
  root.querySelectorAll('[data-hk]').forEach(b => b.onclick = () => hkSheet(b.dataset.hk));
  root.querySelectorAll('[data-decide]').forEach(b => b.onclick = () => decideSheet(b.dataset.decide));
  root.querySelectorAll('[data-proof]').forEach(b => b.onclick = () => reviewProof(b.dataset.proof));
  root.querySelectorAll('[data-treq]').forEach(b => b.onclick = () => timeSheet(b.dataset.treq));
  root.querySelectorAll('[data-rvh]').forEach(b => b.onclick = () => busy(b, async () => { try { await api('POST', '/api/host/reviews/' + b.dataset.rvh, { handled: true }); toast('Marked handled'); refresh(); } catch (e) { toast(e.message, true); } }));
  root.querySelectorAll('[data-bk]').forEach(b => b.onclick = () => bookingDetail(b.dataset.bk));
  root.querySelectorAll('[data-share]').forEach(b => b.onclick = () => shareSheet(b.dataset.share));
}

// ---------- Bookings ----------
const BK = { q: '', p: '', range: 'up', focus: false }; // kept when the screen redraws with newer data
async function bookingsView() {
  shell('bookings', 'Bookings', `${hint('bookings', 'Tap a booking to open it: change dates or room, send the guest link again, or cancel.')}<div class="row"><label class="grow bk-q"><span class="sr">Search</span>${icon('search')}<input id="q" type="search" placeholder="Search name, phone or ref" value="${esc(BK.q)}" autocomplete="off" enterkeyhint="search"></label>
    <select id="pf" aria-label="Property"><option value="">All properties</option><option value="kajang2" ${BK.p === 'kajang2' ? 'selected' : ''}>Kajang 2</option><option value="suterabay" ${BK.p === 'suterabay' ? 'selected' : ''}>Sutera Bay KK</option></select></div>
    <div class="tabs bk-tabs" role="group" aria-label="Range">${[['up', 'Upcoming'], ['past', 'Past'], ['all', 'All']].map(([k, l]) => `<button aria-pressed="${BK.range === k}" data-r="${k}">${l}</button>`).join('')}</div>
    <p class="small muted bk-sn" id="bsn" role="status" hidden></p>
    <div id="bl" class="list">${LOADING}</div>`);
  if (BK.focus) { BK.focus = false; const qi = document.getElementById('q'); qi.focus(); qi.select(); }
  const g = S.gen;
  const load = async () => {
    if (g !== S.gen) return;
    BK.q = document.getElementById('q').value; BK.p = document.getElementById('pf').value;
    const raw = BK.q.trim(), p = BK.p, today = SH.todayMyt();
    // A phone typed as 012-345 6789 or +60 12… is stored as 6012…: search on the digits after 60 / 0.
    const q = /^[+\d\s()-]{6,}$/.test(raw) ? raw.replace(/\D/g, '').replace(/^(60|0)/, '') : raw;
    const range = q ? 'all' : BK.range; // a search looks through every date
    const qs = new URLSearchParams({ ...(q && { q }), ...(p && { property: p }), ...(range === 'up' && { from: today }), ...(range === 'past' && { to: today }) });
    try {
      const r = await cget('/api/host/bookings?' + qs);
      if (g !== S.gen) return;
      let rows = r.bookings; if (range === 'past') rows = rows.filter(b => b.checkout_date <= today).reverse();
      if (q) rows = rows.slice().sort((a, b) => b.checkin_date.localeCompare(a.checkin_date));
      const info = document.getElementById('bsn'); if (info) { info.hidden = !q; info.textContent = q ? (rows.length === 1 ? '1 booking found · all dates' : `${rows.length} bookings found · all dates`) : ''; }
      document.querySelector('.bk-tabs').classList.toggle('off', !!q);
      document.getElementById('bl').innerHTML = rows.length ? rows.map(b => bkRow(b, b.status !== 'confirmed' ? b.status.replace('_', '-') : '')).join('') : `<div class="card empty">${q ? 'No booking matches this name, phone or code.' : 'No bookings found.'}</div>`;
      wireRows(document.getElementById('bl'));
    } catch (e) { if (!handle401(e)) toast(e.message, true); }
  };
  let tm; document.getElementById('q').oninput = () => { clearTimeout(tm); tm = setTimeout(load, 250); };
  document.getElementById('pf').onchange = load;
  document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { BK.range = b.dataset.r; document.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); load(); });
  load();
}

// ---------- Calendar: one full month on one screen (week rows, a lane per room, stays as pills) ----------
const RES_UNIT = { 'res-kj': 'kj-entire', 'res-kk-r1': 'kk-room1', 'res-kk-r2': 'kk-room2' };
const RES_LABEL = { 'res-kj': 'Kajang 2', 'res-kk-r1': 'KK Room 1', 'res-kk-r2': 'KK Room 2' };
const RES_TAG = { 'res-kj': 'K2', 'res-kk-r1': 'R1', 'res-kk-r2': 'R2' };
const WHOLE = { 'kk-entire': ['EH', 'KK Entire Home'] }; // a whole-home booking holds both rooms: show it once, with its own tag
const monday = (x) => SH.addDays(x, -((new Date(x + 'T00:00:00Z').getUTCDay() + 6) % 7));
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
async function calendarView() {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const prop = params.get('p') || '', today = SH.todayMyt();
  const m = (params.get('m') || (params.get('s') || today).slice(0, 7));
  const first = m + '-01', y = +m.slice(0, 4), mo = +m.slice(5, 7);
  const last = SH.addDays(new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 10), -1);
  const gridStart = monday(first), weeks = Math.ceil((dayDiff(gridStart, last) + 1) / 7);
  const gridEnd = SH.addDays(gridStart, weeks * 7);
  const prevM = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7), nextM = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  const go = (mm, p = prop) => `#calendar?m=${mm}${p ? '&p=' + p : ''}`;
  const label = d(first, { month: 'long', year: 'numeric' });
  const chips = [['', 'All homestays'], ['kajang2', 'Kajang 2'], ['suterabay', 'Sutera Bay KK']]
    .map(([v, l]) => `<a class="chip" href="${go(m, v)}" ${prop === v ? 'aria-current="true"' : ''}>${l}</a>`).join('');
  shell('calendar', 'Calendar', `${hint('calendar', 'Tap a stay to open it. Tap a day to add a booking on that date. Swipe left or right for another month.')}
    <div class="chips" role="group" aria-label="Homestay">${chips}</div>
    <div class="cal-nav"><a class="btn btn-line btn-sm" href="${go(prevM)}" aria-label="Previous month">${icon('left')}</a><h2 class="grow">${esc(label)}</h2>
      ${today.slice(0, 7) === m ? '' : `<a class="btn btn-soft btn-sm" href="${go(today.slice(0, 7))}">Today</a>`}
      <a class="btn btn-line btn-sm" href="${go(nextM)}" aria-label="Next month">${icon('right')}</a></div>
    <div id="calv">${LOADING}</div>`, `<button class="btn btn-line btn-sm" id="blk">Block dates</button>`);
  document.getElementById('blk').onclick = blockForm;
  let C; const g = S.gen;
  try { C = await cget(`/api/host/calendar?from=${SH.addDays(gridStart, -1)}&to=${SH.addDays(gridEnd, 1)}${prop ? '&property=' + prop : ''}`); } catch (e) { if (!handle401(e)) toast(e.message, true); return; }
  if (g !== S.gen) return;
  const res = C.resources, lanes = res.length, multi = lanes > 1;
  // stays per room: consecutive nights of the same booking (or block) → check-in .. check-out
  const stays = res.map(r => {
    const nights = C.nights.filter(x => x.resource_id === r.id).sort((a, b) => a.night < b.night ? -1 : 1), out = [];
    nights.forEach(x => { const k = x.booking_id || 'blk:' + x.block, prev = out[out.length - 1];
      if (prev && prev.k === k && SH.addDays(prev.lastNight, 1) === x.night) prev.lastNight = x.night; else out.push({ k, x, ci: x.night, lastNight: x.night }); });
    return out.map(o => ({ ...o, co: SH.addDays(o.lastNight, 1) }));
  });
  const seen = new Set();
  stays.forEach((list, li) => { stays[li] = list.filter(st => { if (!WHOLE[st.x.unit_id]) return true; const k = st.k + '|' + st.ci; if (seen.has(k)) return false; seen.add(k); return true; }); });
  let html = `<div class="cm-wd">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => `<div>${w[0]}<span>${w.slice(1)}</span></div>`).join('')}</div>`;
  for (let w = 0; w < weeks; w++) {
    const ws = SH.addDays(gridStart, w * 7);
    let cells = '', pills = '';
    for (let i = 0; i < 7; i++) {
      const x = SH.addDays(ws, i), out = x.slice(0, 7) !== m;
      cells += `<button class="md ${out ? 'out' : ''} ${x < today ? 'past' : ''} ${x === today ? 'today' : ''}" data-col="${2 * i + 1}" data-span="2" data-new="${x}" aria-label="Add booking on ${esc(d(x, { weekday: 'long', day: 'numeric', month: 'long' }))}"><b>${+x.slice(8)}</b></button>`;
    }
    const items = [];
    stays.forEach((list, li) => list.forEach(st => {
      const iC = dayDiff(ws, st.ci), iO = dayDiff(ws, st.co);
      if (iO < 0 || iC > 6) return;
      const start = iC < 0 ? 1 : 2 * iC + 2, end = iO > 6 ? 15 : 2 * iO + 2;
      if (end > start) items.push({ st, li, start, end, l: iC < 0, r: iO > 6 });
    }));
    // pack stays into as few lines as the week needs (quiet weeks stay short)
    const laneEnd = [];
    items.sort((a, b) => a.start - b.start || a.li - b.li).forEach(it => {
      let k = laneEnd.findIndex(e => e <= it.start); if (k < 0) { k = laneEnd.length; laneEnd.push(0); } laneEnd[k] = it.end;
      const st = it.st, w = WHOLE[st.x.unit_id], tag = multi || w ? `<i class="${w ? 'eh' : ''}">${w ? w[0] : RES_TAG[res[it.li].id] || ''}</i>` : '';
      const cls = `${it.l ? 'l' : ''} ${it.r ? 'r' : ''}`, pos = `data-col="${it.start}" data-span="${it.end - it.start}" data-row="${k + 2}"`;
      if (st.x.block) pills += `<button class="mp blk ${cls}" ${pos} data-blk="${esc(st.x.block)}">${tag}Blocked</button>`;
      else pills += `<button class="mp ${st.x.source === 'direct' ? 'direct' : 'ota'} ${cls}" ${pos} data-bk="${esc(st.x.booking_id)}" title="${esc(st.x.guest + ' · ' + st.x.ref + ' · ' + (w ? w[1] : RES_LABEL[res[it.li].id] || ''))}">${tag}<span>${esc(st.x.guest.replace(/^Demo /, ''))}</span></button>`;
    });
    html += `<div class="cm-wk" data-l="${Math.max(1, laneEnd.length)}">${cells}${pills}</div>`;
  }
  const v = document.getElementById('calv');
  v.innerHTML = `<div class="calm" data-lanes="${lanes}">${html}</div>
    <div class="legend">${multi ? res.map(r => `<span><b class="tag">${RES_TAG[r.id]}</b>${esc(RES_LABEL[r.id] || r.name)}</span>`).join('') : ''}${res.some(r => r.property_id === 'suterabay') ? '<span><b class="tag eh">EH</b>KK Entire Home (Room 1 + Room 2)</span>' : ''}<span><i class="lg-d"></i>Direct</span><span><i class="lg-o"></i>Agoda / Airbnb</span><span><i class="lg-b"></i>Blocked</span></div>`;
  // positions through the DOM (the page's security policy blocks inline style attributes)
  const box = v.querySelector('.calm');
  v.querySelectorAll('.cm-wk').forEach(wk => wk.style.setProperty('--l', wk.dataset.l));
  v.querySelectorAll('[data-col]').forEach(el => { el.style.gridColumn = `${el.dataset.col} / span ${el.dataset.span}`; if (el.dataset.row) el.style.gridRow = el.dataset.row; });
  wireRows(v);
  const oneUnit = !multi && res[0] ? RES_UNIT[res[0].id] : undefined;
  v.querySelectorAll('[data-new]').forEach(b => b.onclick = () => bookingForm({ unit: oneUnit, date: b.dataset.new }));
  v.querySelectorAll('[data-blk]').forEach(b => b.onclick = () => toast('Blocked: ' + b.dataset.blk));
  let sx = null, sy = 0;
  box.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  box.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 40) location.hash = go(dx < 0 ? nextM : prevM); }, { passive: true });
}

// ---------- Finance Centre (P05) ----------
const FTABS = [['overview', 'Overview'], ['payouts', 'Platform payouts'], ['expenses', 'Money out'], ['settle', 'Owner & host'], ['ledger', 'Bank ledger'], ['docs', 'Documents']];
const PSTAT = { expected: ['Expected', 'info'], partial: ['Partly received', 'warn'], received: ['Received', 'ok'], unmatched: ['Difference — check', 'bad'], reconciled: ['Reconciled', 'ok'] };
const ESTAT = { payable: ['To pay', 'warn'], paid: ['Paid', 'ok'], void: ['Void', ''] };
const SSTAT = { draft: ['Draft', 'info'], approved: ['Approved — to pay', 'warn'], paid: ['Paid', 'ok'], void: ['Void', ''] };
const propShort = (id) => id === 'kajang2' ? 'Kajang 2' : id === 'suterabay' ? 'Sutera Bay KK' : id ? id : 'Split';
const monthStart = () => SH.todayMyt().slice(0, 8) + '01';
const F = { tab: 'overview', from: null, to: null, property: '', meta: null };
const fq = () => `from=${F.from}&to=${F.to}${F.property ? '&property=' + F.property : ''}`;
const canWrite = () => S.user && S.user.role !== 'accountant';
const pill = ([l, c]) => `<span class="pill ${c}">${esc(l)}</span>`;
const docLink = (s) => `<a class="pill info" href="#" data-api-href="/api/host/docs/${esc(s)}.pdf" target="_blank" rel="noopener">${esc(s)}</a>`;
async function financeView() {
  S.gen++; S.urls = new Set(); // section tabs redraw this view directly: drop answers meant for the previous tab
  F.from = F.from || monthStart(); F.to = F.to || SH.todayMyt();
  const tabs = `<div class="tabs" role="toolbar" aria-label="Finance sections">${FTABS.map(([k, l]) => `<button data-ft="${k}" aria-pressed="${F.tab === k}">${l}</button>`).join('')}</div>`;
  const filt = `<form id="ff" class="row wrap gap fin-filter"><label class="f">From<input type="date" name="from" value="${F.from}"></label><label class="f">To<input type="date" name="to" value="${F.to}"></label>
    <label class="f">Property<select name="property"><option value="">All</option><option value="kajang2" ${F.property === 'kajang2' ? 'selected' : ''}>Kajang 2</option><option value="suterabay" ${F.property === 'suterabay' ? 'selected' : ''}>Sutera Bay KK</option></select></label></form>`;
  shell('finance', 'Finance', `${hint('finance', 'Money in is recorded when you approve a payment. Use <b>Money out</b> for bills you pay (cleaner, laundry, repairs).')}${tabs}${['overview', 'expenses', 'ledger'].includes(F.tab) ? filt : ''}<div id="fv">${LOADING}</div>`,
    canWrite() ? `<button class="btn btn-primary btn-sm" data-fa="expense">${icon('plus')} Money out</button>` : '');
  document.querySelectorAll('[data-ft]').forEach(b => b.onclick = () => { F.tab = b.dataset.ft; financeView(); });
  const ff = document.getElementById('ff'); if (ff) ff.onchange = () => { const x = Object.fromEntries(new FormData(ff)); F.from = x.from; F.to = x.to; F.property = x.property; financeView(); };
  wireFa(app);
  const g = S.gen;
  try {
    if (!F.meta) F.meta = await cget('/api/host/finance/meta');
    const html = await ({ overview: finOverview, payouts: finPayouts, expenses: finExpenses, settle: finSettle, ledger: finLedger, docs: finDocs }[F.tab])();
    if (g !== S.gen) return;
    const v = document.getElementById('fv'); v.innerHTML = html; wireFa(v); wireFin(v);
  } catch (e) { if (g === S.gen && !handle401(e)) document.getElementById('fv').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
function wireFa(root) {
  root.querySelectorAll('[data-fa]').forEach(b => b.onclick = () => ({ expense: expenseForm, payout: payoutForm, receipt: receiptForm, payee: payeeForm, agreement: agreementForm, settle: settlementForm, bill: newBillForm }[b.dataset.fa])());
}
async function finOverview() {
  const s = await cget('/api/host/finance/summary?' + fq());
  const k = (label, v, cls = '') => `<div class="kpi ${cls}"><span>${label}</span><b class="mono">${rm(v)}</b></div>`;
  const alerts = [
    s.ota_holds ? `<div class="note warn small">${s.ota_holds} platform payout(s) don't match the bank — explain the difference in <b>Platform payouts</b>.</div>` : '',
    s.ota_not_in_payout ? `<div class="note info small">${s.ota_not_in_payout} Airbnb/Agoda booking(s) not yet in any payout record.</div>` : '',
    s.payables_count ? `<div class="note info small">${s.payables_count} bill(s) to pay · ${rm(s.payables_sen)}</div>` : '',
    s.unreconciled ? `<div class="note info small">${s.unreconciled} bank line(s) in this period not ticked against the bank statement yet.</div>` : ''].join('');
  return `<div class="kpis">${k('Cash in', s.cash_in_sen)}${k('Cash out', s.cash_out_sen)}${k('Net cash movement', s.net_cash_sen)}${k('Deposits held (owed to guests)', s.deposit_liability_sen)}</div>
    <div class="kpis">${k('Guests still owe', s.guest_outstanding_sen)}${k('Platform payouts expected', s.ota_expected_sen)}${k('Platform received (open)', s.ota_received_sen)}${k('Bills to pay', s.payables_sen)}</div>
    <p class="small muted">Net cash movement is <b>not profit</b>. Deposits held are owed back to guests.</p>
    <div class="stack">${alerts}</div>
    ${canWrite() ? `<div class="card stack"><h2>Quick actions</h2><div class="row wrap gap">
      <button class="btn btn-soft" data-fa="payout">Platform payout</button><button class="btn btn-soft" data-fa="expense">Money out / bill</button>
      <button class="btn btn-soft" data-fa="receipt">Other money in</button><button class="btn btn-soft" data-fa="settle">Owner / host settlement</button></div></div>` : ''}
    <div class="card stack"><h2>Report</h2><p class="small muted">Management view for ${esc(d(F.from))} – ${esc(d(F.to))}. The accountant must review classification before it is used for tax.</p>
      <div class="row wrap gap"><button class="btn btn-line" id="rpt">Show report</button><a class="btn btn-line" href="#" data-api-href="/api/host/finance/report.csv?${fq()}">Download CSV</a></div><div id="rptv"></div></div>`;
}
async function finPayouts() {
  const r = await cget('/api/host/finance/payouts');
  const list = r.payouts.map(p => `<div class="card stack"><div class="row between"><b>${esc(SRC[p.platform])} · ${esc(p.payout_ref)}</b>${pill(PSTAT[p.status])}</div>
    <div class="small muted">${p.lines.map(l => `${esc(l.ref || 'Adjustment')}: gross ${rm(l.gross_sen)} − fee ${rm(l.fee_sen)}${l.adjust_sen ? ' ± ' + rm(l.adjust_sen) : ''} = ${rm(l.net_sen)}`).join('<br>')}</div>
    <div class="money-line"><span>Expected net</span><span class="mono">${rm(p.expected_net_sen)}</span></div><div class="money-line"><span>Received in bank</span><span class="mono">${rm(p.received_sen || 0)}</span></div>
    ${p.hold_reason ? `<div class="note warn small">${esc(p.hold_reason)}</div>` : ''}${p.resolved_note ? `<div class="small muted">Difference explained: ${esc(p.resolved_note)}</div>` : ''}
    ${canWrite() ? `<div class="row wrap gap">${['expected', 'partial'].includes(p.status) ? `<button class="btn btn-primary btn-sm" data-precv="${esc(p.id)}">Record bank credit</button>` : ''}${['partial', 'unmatched'].includes(p.status) && p.received_sen ? `<button class="btn btn-line btn-sm" data-pres="${esc(p.id)}" data-diff="${p.difference_sen}">Explain difference</button>` : ''}</div>` : ''}</div>`).join('');
  const waiting = r.not_in_payout.map(b => `<div class="money-line"><span>${esc(b.ref)} · ${esc(SRC[b.source])} · out ${esc(d(b.checkout_date))}</span><span class="small muted">${esc(propShort(b.property_id))}</span></div>`).join('');
  S.notInPayout = r.not_in_payout;
  return `${canWrite() ? '<button class="btn btn-primary" data-fa="payout">+ Record platform payout</button>' : ''}
    <p class="small muted">Enter the payout from the Airbnb/Agoda statement (gross, fee, net per booking), then record the actual bank credit. Fees withheld by the platform are not a bank payment. No platform API is connected.</p>
    ${waiting ? `<div class="card stack"><h2>Not in a payout yet</h2>${waiting}</div>` : ''}${list || '<div class="empty">No payouts recorded.</div>'}`;
}
async function finExpenses() {
  const [r, rb] = await Promise.all([cget('/api/host/finance/expenses?' + fq()), cget('/api/host/finance/recurring')]);
  const mo = (m) => new Date(m + '-01T00:00:00Z').toLocaleDateString(SHL.loc, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const bills = rb.bills.filter(b => b.active).map(b => `<div class="money-line"><span><b>${esc(b.description)}</b><br><span class="small muted">${esc(propShort(b.property_id))} · ${b.varies ? 'amount changes monthly' : rm(b.amount_sen) + ' / month'}</span></span>
    <span class="row wrap gap">${b.due.length ? b.due.map(m => canWrite() ? `<button class="btn btn-line btn-sm" data-bill="${esc(b.id)}" data-m="${m}" data-v="${b.varies ? 1 : ''}" data-desc="${esc(b.description)}" data-amt="${b.amount_sen || ''}">+ ${esc(mo(m))}</button>` : `<span class="pill warn">${esc(mo(m))} due</span>`).join('') : '<span class="pill ok">Up to date</span>'}</span></div>`).join('');
  const billCard = `<div class="card stack"><div class="row between"><h2>Monthly bills</h2>${canWrite() ? '<button class="btn btn-line btn-sm" data-fa="bill">+ Bill</button>' : ''}</div>
    <p class="small muted">Tap a month to add that bill as money out (then <b>Mark paid</b> with the receipt). Each bill can only be added once per month.</p>${bills || '<div class="empty">No monthly bills.</div>'}</div>`;
  const rows = r.expenses.map(e => `<div class="card stack"><div class="row between"><b>${esc(e.description)}</b>${pill(ESTAT[e.status])}</div>
    <div class="small muted">${esc(e.category_label)} · ${esc(e.splits.length ? e.splits.map(s => propShort(s.property_id) + ' ' + rm(s.amount_sen)).join(' + ') : propShort(e.property_id))} · ${esc(d(e.incurred_date))}${e.payee ? ' · ' + esc(e.payee) : ''}${e.is_asset ? ' · asset?' : ''}</div>
    <div class="row between"><span class="mono">${rm(e.amount_sen)}</span><span class="row gap">${e.supplier_doc_file_id ? `<a class="pill" href="#" data-api-href="/api/host/finance/files/${esc(e.supplier_doc_file_id)}" target="_blank" rel="noopener">Receipt</a>` : '<span class="pill warn">No receipt</span>'}${e.pv ? docLink(e.pv) : ''}
    ${canWrite() && e.status === 'payable' ? `<button class="btn btn-primary btn-sm" data-epay="${esc(e.id)}" data-hasdoc="${e.supplier_doc_file_id ? 1 : ''}">Mark paid</button><button class="btn btn-line btn-sm" data-evoid="${esc(e.id)}">Void</button>` : ''}</span></div></div>`).join('');
  const tot = r.expenses.filter(e => e.status !== 'void').reduce((s, e) => s + e.amount_sen, 0);
  return billCard + `${canWrite() ? '<div class="row wrap gap"><button class="btn btn-primary" data-fa="expense">+ Money out / bill</button><button class="btn btn-line" data-fa="receipt">+ Other money in</button></div>' : ''}
    <div class="money-line total"><span>Total in period (excl. void)</span><span class="mono">${rm(tot)}</span></div>${rows || '<div class="empty">No expenses in this period.</div>'}`;
}
async function finSettle() {
  const [p, s, wl] = await Promise.all([cget('/api/host/finance/payees'), cget('/api/host/finance/settlements'), cget('/api/host/finance/owner-wallets')]);
  S.payees = p.payees; S.agreements = p.agreements;
  const wallets = wl.wallets.map(w => `<div class="wallet"><div class="row between"><div><b>${esc(w.payee)}</b><div class="small muted">${esc(w.property)} · ${esc(w.label)}</div></div>
      <div class="w-amt"><small>${w.owed_sen < 0 ? 'Owner owes (costs more than stays)' : 'Owed since ' + esc(d(w.since))}</small><b class="mono">${rm(w.owed_sen)}</b><span class="small muted">${w.note ? esc(w.note) : `${w.stays} stay(s)${w.nights ? ' · ' + w.nights + ' night(s)' : ''}`}</span></div></div>
    <div class="row between wrap gap"><span class="small muted">Paid so far ${rm(w.paid_total_sen)}${w.history[0] ? ` · last transfer ${esc(d(w.history[0].paid_date))} (${rm(w.history[0].amount_sen)})` : ''}</span>
      ${canWrite() && w.owed_sen > 0 ? `<button class="btn btn-primary btn-sm" data-wtr="${esc(w.agreement_id)}" data-amt="${w.owed_sen}" data-who="${esc(w.payee)}" data-since="${esc(w.since)}">Withdraw (transferred)</button>` : ''}</div>
    ${w.deductions.length ? `<details class="small"><summary>Stays ${rm(w.earned_sen)} − bills &amp; upkeep ${rm(w.earned_sen - w.owed_sen)}</summary>${w.deductions.map(x => `<div class="money-line"><span>${esc(x.description)}</span><span class="mono">−${rm(x.amount_sen)}</span></div>`).join('')}</details>` : ''}
    ${w.history.length ? `<details class="small"><summary>Transfer history</summary>${w.history.map(h => `<div class="money-line"><span>${esc(d(h.paid_date))} · ${esc(d(h.period_from))} – ${esc(d(h.period_to))}</span><span class="mono">${rm(h.amount_sen)}</span></div>`).join('')}</details>` : ''}</div>`).join('');
  const setupCard = canWrite() ? `<details class="card stack" ${wl.wallets.length ? '' : 'open'}><summary><b>Quick setup — owners &amp; host</b> <span class="small muted">(agreed terms, one tap)</span></summary>
    <p class="small muted">Creates the payees and the 4 agreements: Kajang 2 owner RM100/night · Sutera Bay owner Room 1 RM100, Room 2 RM200, Entire RM280 per night · host RM20 commission per night + cleaning per stay (Kajang 2 RM20; KK Room 1 RM20, Room 2 RM30, Entire RM50) + RM20 laundry only when washed. Bills and upkeep are taken from the owner share. Safe to run again — nothing is created twice.</p>
    <form id="qsf" class="stack"><div class="grid2"><label class="f">Kajang 2 owner name<input name="kajang_owner" required></label><label class="f">Sutera Bay owner name<input name="kk_owner" required></label></div>
    <label class="f">Host name (cleaning, laundry, commission)<input name="host" required></label>
    <div class="grid2"><label class="f">Kajang 2 — start counting from<input type="date" name="from_kajang" value="2026-12-01" required></label><label class="f">Sutera Bay — start counting from<input type="date" name="from_kk" value="2026-12-01" required></label></div>
    <p class="small muted">Choose the first day that has <b>not</b> been paid to the owner yet (stays before it are not counted).</p>
    <button class="btn btn-primary">Create owners, host &amp; agreements</button></form></details>` : '';
  const walletCard = setupCard + `<div class="card stack"><h2>Wallets</h2><p class="small muted">Each owner's share (and the host's pay) builds up here after every stay. Bills and upkeep for the property (maintenance fee, Indah Water / electricity, aircond service, repairs) are taken from the share. Withdraw any time you need: after you transfer, tap <b>Withdraw (transferred)</b> and attach the bank slip — the wallet goes back to zero (a bill added later is taken at the next withdrawal) and an Owner Settlement, Payment Confirmation and PV are saved with the slip. No owner bank number is needed.</p>${wallets || '<div class="empty">Use Quick setup above to start the wallets.</div>'}</div>`;
  const ags = p.agreements.map(a => `<div class="money-line"><span><b>${esc(a.payee)}</b> · ${esc(propShort(a.property_id))}<br><span class="small muted">${esc(a.label)} · ${a.basis === 'host_components' ? rm(a.params.commission_sen || 0) + '/night + cleaning ' + Object.entries(a.params.cleaning || {}).map(([u, v]) => esc(unitShort[u] || u) + ' ' + rm(v)).join(' · ') + ' + laundry ' + rm(a.params.laundry_sen || 0) + '/wash' : a.basis === 'host_residual' ? 'balance after owner & costs' : a.basis === 'owner_per_night' ? (a.params.unit_rates ? Object.entries(a.params.unit_rates).map(([u, v]) => esc(unitShort[u] || u) + ' ' + rm(v)).join(' · ') : rm(a.params.amount_sen)) + '/night' + (a.params.cleaning_sen ? ' − ' + rm(a.params.cleaning_sen) + ' cleaning/booking' : '') : a.params.amount_sen ? rm(a.params.amount_sen) : a.params.pct + '% of ' + esc(String(a.params.base || '').replace(/_/g, ' '))} · from ${esc(d(a.effective_from))}${a.effective_to ? ' to ' + esc(d(a.effective_to)) : ''}</span></span>${a.file_id ? `<a class="pill" href="#" data-api-href="/api/host/finance/files/${esc(a.file_id)}" target="_blank" rel="noopener">Agreement</a>` : '<span class="pill warn">No signed copy</span>'}</div>`).join('');
  const st = s.settlements.map(x => `<div class="card stack"><div class="row between"><b>${esc(x.payee)} · ${esc(x.kind === 'owner' ? 'Owner settlement' : 'Host commission')}</b>${pill(SSTAT[x.status])}</div>
    <div class="small muted">${esc(propShort(x.property_id))} · ${esc(d(x.period_from))} – ${esc(d(x.period_to))} · ${esc(x.calc.formula)} · ${x.calc.totals.eligible} booking(s), ${x.calc.totals.excluded} excluded</div>
    <div class="row between"><span class="mono">${rm(x.amount_sen)}</span><span class="row wrap gap">${x.documents.map(dd => docLink(dd.serial)).join('')}
    ${canWrite() && x.status === 'draft' ? `<button class="btn btn-primary btn-sm" data-sapp="${esc(x.id)}">Approve</button>` : ''}${canWrite() && x.status === 'approved' ? `<button class="btn btn-primary btn-sm" data-spay="${esc(x.id)}" data-amt="${x.amount_sen}" data-who="${esc(x.payee)}">Confirm transfer</button>` : ''}
    ${canWrite() && ['draft', 'approved'].includes(x.status) ? `<button class="btn btn-line btn-sm" data-svoid="${esc(x.id)}">Void</button>` : ''}</span></div></div>`).join('');
  return walletCard + `<div class="card stack"><div class="row between"><h2>Payees &amp; agreements</h2>${canWrite() ? '<span class="row gap"><button class="btn btn-line btn-sm" data-fa="payee">+ Payee</button><button class="btn btn-line btn-sm" data-fa="agreement">+ Agreement</button></span>' : ''}</div>
    <p class="small muted">Owner and host are separate payees with separate agreements. SafeHauss assumes no rates — enter the signed terms.</p>${ags || '<div class="empty">No agreements yet.</div>'}</div>
    ${canWrite() ? '<button class="btn btn-primary" data-fa="settle">+ New settlement</button>' : ''}${st || '<div class="empty">No settlements yet.</div>'}`;
}
async function finLedger() {
  const r = await cget('/api/host/finance/ledger?' + fq());
  const rows = r.rows.map(t => `<label class="ledger-row ${t.reversed_by ? 'muted' : ''}">${canWrite() ? `<input type="checkbox" value="${esc(t.id)}" ${t.reconciled_at ? 'checked' : ''} aria-label="Matched with bank statement">` : ''}
    <span class="grow"><b>${esc(d(t.txn_date))}</b> · ${esc(t.category.replace(/_/g, ' '))}${t.booking_ref ? ' · ' + esc(t.booking_ref) : ''}${t.payee ? ' · ' + esc(t.payee) : ''}<br><span class="small muted">${esc(t.method)}${t.bank_ref ? ' · ref ' + esc(t.bank_ref) : ''}${t.voucher ? ' · ' + esc(t.voucher) : ''}${t.reversed_by ? ' · REVERSED' : ''}${t.note && t.category === 'reversal' ? ' · ' + esc(t.note) : ''}</span></span>
    <span class="mono ${t.direction === 'in' ? 'in' : 'out'}">${t.direction === 'in' ? '+' : '−'}${rm(t.amount_sen)}</span>${canWrite() && !t.reversed_by && !['reversal', 'deposit_refund'].includes(t.category) ? `<button type="button" class="btn btn-line btn-sm" data-rev="${esc(t.id)}">Reverse</button>` : ''}</label>`).join('');
  const dup = r.duplicates.length ? `<div class="note warn small">${r.duplicates.length} possible duplicate(s): same amount, date and direction with different references. Check against the bank statement.</div>` : '';
  return `${dup}<p class="small muted">Tick each line once you see it on the bank statement. Reverse only a wrong record — it adds an opposite entry, voids its documents and issues a credit note; nothing is deleted.</p>
    ${canWrite() && rows ? '<button class="btn btn-line btn-sm" id="rec">Save ticks</button>' : ''}<div class="card ledger">${rows || '<div class="empty">No bank movements in this period.</div>'}</div>`;
}
// Document register: every RV, PV, receipt, invoice and statement the system issued — kept here for the host.
const DOCG = [['', 'All'], ['rv', 'RV · money in'], ['pv', 'PV · money out'], ['guest', 'Guest receipts & invoices'], ['payee', 'Owner & host statements']];
F.doc = F.doc || { group: '', month: '', q: '' };
async function docRows() {
  const qs = new URLSearchParams(Object.entries(F.doc).filter(([, v]) => v)).toString();
  const r = await cget('/api/host/finance/documents' + (qs ? '?' + qs : ''));
  const list = r.documents;
  const sum = (t) => list.filter(x => x.doc_type === t && x.status !== 'void').reduce((s, x) => s + x.amount_sen, 0);
  const head = `<div class="dsum"><div><small>RV · money in</small><b>${list.filter(x => x.doc_type === 'RV').length}</b><span class="mono">${rm(sum('RV'))}</span></div>
    <div><small>PV · money out</small><b>${list.filter(x => x.doc_type === 'PV').length}</b><span class="mono">${rm(sum('PV'))}</span></div>
    <div><small>All documents</small><b>${list.length}</b><span class="small muted">${F.doc.month ? esc(F.doc.month) : 'all months'}</span></div></div>`;
  const row = (x) => `<div class="drow${x.status === 'void' ? ' void' : ''}">
    <span class="dt dt-${esc(x.doc_type.toLowerCase())}">${esc(x.doc_type)}</span>
    <div class="dmid"><b>${esc(x.title)}</b> <span class="small muted mono">${esc(x.serial)}</span>
      <div class="small">${esc(x.party || '—')}${x.about ? ' · ' + esc(x.about) : ''}</div>
      <div class="small muted">${esc(d(x.created_at.slice(0, 10)))}${x.booking_ref ? ' · ' + esc(x.booking_ref) : ''}${x.filed ? ' · ✓ saved to Drive' : ''}${x.status === 'void' ? ' · <b class="bad-t">VOID</b>' : ''}</div></div>
    <div class="dend"><span class="mono">${rm(x.amount_sen)}</span><a class="btn btn-line btn-sm" href="#" data-api-href="/api/host/docs/${esc(x.serial)}.pdf" target="_blank" rel="noopener">Open PDF</a></div></div>`;
  return head + (list.length ? `<div class="dlist">${list.map(row).join('')}</div>` : '<div class="empty">No documents match.</div>')
    + (list.some(x => x.staging) ? '<p class="small muted">Documents marked STAGING are demo samples until the issuer details are approved.</p>' : '');
}
async function finDocs() {
  return `<div class="card stack"><h2>Documents</h2>
    <p class="small muted">Every Receipt Voucher (RV), Payment Voucher (PV), receipt, invoice and statement is kept here. RV is made when money comes in, PV when money goes out. Open any one as a PDF to download or print.</p>
    <div class="chips" id="docg">${DOCG.map(([k, l]) => `<button class="chip${F.doc.group === k ? ' on' : ''}" data-dg="${k}">${esc(l)}</button>`).join('')}</div>
    <div class="docbar"><label class="small">Month <input type="month" id="docm" value="${esc(F.doc.month)}"></label>
      <input type="search" id="docq" placeholder="Search serial, name, booking…" value="${esc(F.doc.q)}">
      ${canWrite() ? '<button class="btn btn-line btn-sm" id="docfile">Save all to Google Drive now</button>' : ''}</div>
    <div id="docl">${await docRows()}</div></div>`;
}
function wireDocs(v) {
  const box = v.querySelector('#docl'); if (!box) return;
  const reload = async () => { box.classList.add('loading'); try { box.innerHTML = await docRows(); } catch (e) { toast(e.message, true); } box.classList.remove('loading'); };
  v.querySelectorAll('[data-dg]').forEach(b => b.onclick = () => { F.doc.group = b.dataset.dg; v.querySelectorAll('[data-dg]').forEach(x => x.classList.toggle('on', x === b)); reload(); });
  const m = v.querySelector('#docm'); m.onchange = () => { F.doc.month = m.value; reload(); };
  const q = v.querySelector('#docq'); let t; q.oninput = () => { clearTimeout(t); t = setTimeout(() => { F.doc.q = q.value.trim(); reload(); }, 350); };
  const fb = v.querySelector('#docfile'); if (fb) fb.onclick = () => busy(fb, async () => { try { const r = await api('POST', '/api/host/ops/filing/run'); toast(r.adapter === 'drive' ? `${r.filed.length} saved to Google Drive${r.failed && r.failed.length ? `, ${r.failed.length} will retry` : ''}` : r.note); reload(); } catch (e) { toast(e.message, true); } });
}
function wireFin(v) {
  wireDocs(v);
  const on = (sel, fn) => v.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
  const rpt = v.querySelector('#rpt'); if (rpt) rpt.onclick = () => busy(rpt, async () => {
    const r = await cget('/api/host/finance/report?' + fq());
    const L = (l, x, cls = '') => `<div class="money-line ${cls}"><span>${esc(l)}</span><span class="mono">${rm(x)}</span></div>`;
    v.querySelector('#rptv').innerHTML = `<div class="stack">${L('Accommodation (gross)', r.revenue.accommodation_gross_sen)}${L('Platform fees withheld', -r.revenue.platform_fees_sen)}${r.revenue.payout_adjustments_sen ? L('Payout adjustments', r.revenue.payout_adjustments_sen) : ''}${L('Deposit retained (deductions)', r.revenue.deposit_retained_sen)}
      ${r.expenses.map(e => L(e.label, -e.amount_sen)).join('')}${L('Owner settlements', -r.owner_sen)}${L('Host commission', -r.host_commission_sen)}${L('Result before tax (management view)', r.result_before_tax_sen, 'total')}
      ${L('Deposits held (liability)', r.deposit_liability_sen)}<ul class="small muted">${r.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>`;
  });
  on('[data-precv]', b => payoutReceiveForm(b.dataset.precv));
  on('[data-pres]', b => reasonForm('Explain payout difference', `Difference ${rm(+b.dataset.diff)} between the bank and the statement. Write what the platform statement says.`, 'Save explanation', (reason) => api('POST', `/api/host/finance/payouts/${b.dataset.pres}/resolve`, { reason })));
  on('[data-epay]', b => payForm(b.dataset.epay, !!b.dataset.hasdoc));
  on('[data-bill]', b => billForm(b.dataset.bill, b.dataset.m, !!b.dataset.v, b.dataset.desc, b.dataset.amt));
  on('[data-evoid]', b => reasonForm('Void expense', 'Only for a wrong entry that was never paid.', 'Void', (reason) => api('POST', `/api/host/finance/expenses/${b.dataset.evoid}/void`, { reason })));
  on('[data-sapp]', b => busy(b, async () => { try { await api('POST', `/api/host/finance/settlements/${b.dataset.sapp}/approve`); toast('Approved'); financeView(); } catch (e) { toast(e.message, true); } }));
  on('[data-spay]', b => settlePayForm(b.dataset.spay, +b.dataset.amt, b.dataset.who));
  const qs = v.querySelector('#qsf'); if (qs) qs.onsubmit = async (e) => { e.preventDefault(); const btn = qs.querySelector('button'); btn.disabled = true;
    try { const r = await api('POST', '/api/host/finance/quick-setup', val(qs)); toast(r.created.length ? `Created ${r.created.length} agreement(s)` : 'Already set up — nothing new'); financeView(); }
    catch (err) { toast(err.message); btn.disabled = false; } };
  on('[data-wtr]', b => ownerTransferForm(b.dataset.wtr, +b.dataset.amt, b.dataset.who, b.dataset.since));
  on('[data-svoid]', b => reasonForm('Void settlement', 'The calculation stays in history.', 'Void', (reason) => api('POST', `/api/host/finance/settlements/${b.dataset.svoid}/void`, { reason })));
  on('[data-rev]', b => reasonForm('Reverse bank record', 'Adds an opposite entry, voids its documents and gives the guest/payee a credit note. Use only for a record that is wrong.', 'Reverse record', (reason) => api('POST', `/api/host/finance/transactions/${b.dataset.rev}/reverse`, { reason }, { idem: uid() })));
  const rec = v.querySelector('#rec'); if (rec) rec.onclick = () => busy(rec, async () => {
    const all = [...v.querySelectorAll('.ledger input[type=checkbox]')];
    try { await api('POST', '/api/host/finance/reconcile', { ids: all.filter(x => x.checked).map(x => x.value), on: true }).catch(e => { if (e.status !== 400) throw e; });
      const off = all.filter(x => !x.checked).map(x => x.value); if (off.length) await api('POST', '/api/host/finance/reconcile', { ids: off, on: false });
      toast('Bank ticks saved'); } catch (e) { toast(e.message, true); }
  });
}
// --- finance forms ---
function formSheet(title, body, submitLabel, collect, done) {
  const sh = sheet(title, `<form class="stack" id="fxf" novalidate>${body}<div class="err hidden" id="fxe" role="alert"></div><button class="btn btn-primary" type="submit">${submitLabel}</button></form>`);
  const f = sh.el.querySelector('#fxf');
  f.onsubmit = (ev) => { ev.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    try { const r = await collect(f); sh.close(); done ? done(r) : toast('Saved'); financeView(); }
    catch (e) { const er = f.querySelector('#fxe'); er.textContent = e.message; er.classList.remove('hidden'); }
  }); };
  return { sh, f };
}
const val = (f) => Object.fromEntries(new FormData(f));
const fileOf = async (f, name) => { const x = f.querySelector(`[name=${name}]`); return x && x.files[0] ? SH.readFile(x.files[0], 1800) : undefined; };
function reasonForm(title, hint, label, fn) {
  formSheet(title, `<p class="small muted">${esc(hint)}</p><label class="f">Reason<textarea name="reason" rows="3" required></textarea></label>`, label, async (f) => fn(val(f).reason), (r) => toast(r && r.credit_note ? 'Reversed · credit note ' + r.credit_note : 'Done'));
}
const propSelect = (name = 'property_id', withSplit) => `<label class="f">Property<select name="${name}">${F.meta.properties.map(p => `<option value="${esc(p.id)}">${esc(propShort(p.id))}</option>`).join('')}${withSplit ? '<option value="split">Split across properties</option>' : ''}</select></label>`;
const methodSel = `<label class="f">Paid by<select name="method"><option value="bank">Bank transfer</option><option value="duitnow">DuitNow</option><option value="card">Card</option><option value="ewallet">E-wallet</option><option value="cash">Cash</option></select></label>`;
function expenseForm() {
  const payees = (S.payees || []).filter(p => !['owner', 'host'].includes(p.kind));
  const { f } = formSheet('Money out / bill', `<label class="f">Category<select name="category">${F.meta.expense_categories.map(k => `<option value="${k}">${esc(F.meta.out_categories[k])}</option>`).join('')}</select></label>
    <p class="small muted">Owner payments and host commission go through <b>Owner &amp; host</b> settlements. A guest refund goes through the booking.</p>
    <label class="f">What was it?<input name="description" required placeholder="e.g. Bedsheets + towels laundry"></label>
    <div class="grid2"><label class="f">Amount (RM)<input name="amount" inputmode="decimal" required></label><label class="f">Date<input type="date" name="incurred_date" value="${SH.todayMyt()}"></label></div>
    ${propSelect('property_id', true)}<div id="splitv" class="grid2 hidden">${F.meta.properties.map(p => `<label class="f">${esc(propShort(p.id))} (RM)<input name="split_${esc(p.id)}" inputmode="decimal"></label>`).join('')}</div>
    <label class="f">Paid to<input name="payee_name" list="pyl" placeholder="Supplier, cleaner, shop…"></label><datalist id="pyl">${payees.map(p => `<option value="${esc(p.name)}">`).join('')}</datalist>
    <label class="f">Receipt / invoice (photo or PDF)<input type="file" name="file" accept="image/*,application/pdf"></label>
    <label class="check"><input type="checkbox" name="is_asset"> Equipment that may be an asset (accountant to review)</label>
    <label class="check"><input type="checkbox" name="paid_now" checked> Already paid</label>
    <div id="paidv" class="grid2">${methodSel}<label class="f">Reference<input name="bank_ref" placeholder="Bank / DuitNow ref"></label></div>`, 'Save', async (f) => {
    const x = val(f); const body = { category: x.category, description: x.description, amount: x.amount, incurred_date: x.incurred_date, is_asset: !!x.is_asset, file: await fileOf(f, 'file') };
    if (x.property_id === 'split') body.split = F.meta.properties.map(p => ({ property_id: p.id, amount: x['split_' + p.id] })).filter(s => s.amount);
    else body.property_id = x.property_id;
    const known = payees.find(p => p.name === x.payee_name); if (known) body.payee_id = known.id; else if (x.payee_name) body.payee_name = x.payee_name;
    if (x.paid_now) body.pay = { method: x.method, bank_ref: x.bank_ref, paid_date: x.incurred_date };
    if (f.dataset.dup) body.confirm_duplicate = true;
    try { return await api('POST', '/api/host/finance/expenses', body, { idem: f.dataset.idem }); }
    catch (e) { if (e.code === 'possible_duplicate') { f.dataset.dup = 1; f.dataset.idem = uid(); f.querySelector('[type=submit]').textContent = 'Save anyway (separate purchase)'; } throw e; }
  }, (r) => toast(r.pv ? 'Saved · ' + r.pv : 'Saved as bill to pay'));
  f.dataset.idem = uid();
  f.querySelector('[name=property_id]').onchange = (e) => f.querySelector('#splitv').classList.toggle('hidden', e.target.value !== 'split');
  f.querySelector('[name=paid_now]').onchange = (e) => f.querySelector('#paidv').classList.toggle('hidden', !e.target.checked);
}
function payForm(id, hasDoc) {
  formSheet('Mark bill paid', `${hasDoc ? '' : '<p class="note warn small">Upload the actual receipt or invoice first.</p><label class="f">Receipt / invoice<input type="file" name="file" accept="image/*,application/pdf" required></label>'}
    <div class="grid2">${methodSel}<label class="f">Reference<input name="bank_ref"></label></div><label class="f">Paid on<input type="date" name="paid_date" value="${SH.todayMyt()}"></label>
    <p class="small muted">A payment voucher (PV) is created only now, after the money has left.</p>`, 'Confirm paid', async (f) => {
    const x = val(f); return api('POST', `/api/host/finance/expenses/${id}/pay`, { method: x.method, bank_ref: x.bank_ref, paid_date: x.paid_date, file: await fileOf(f, 'file') }, { idem: uid() });
  }, (r) => toast('Paid · ' + r.pv));
}
function receiptForm() {
  formSheet('Other money in', `<label class="f">Type<select name="category">${Object.entries(F.meta.in_categories).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
    <p class="small muted">Guest payments are recorded from the booking. Airbnb/Agoda money goes under Platform payouts.</p>
    <label class="f">From<input name="from_name" required></label><label class="f">What for<input name="description" required></label>
    <div class="grid2"><label class="f">Amount (RM)<input name="amount" inputmode="decimal" required></label><label class="f">Received on<input type="date" name="received_date" value="${SH.todayMyt()}"></label></div>
    ${propSelect()}<div class="grid2">${methodSel.replace('Paid by', 'Received by')}<label class="f">Bank reference<input name="bank_ref" required></label></div>
    <label class="f">Proof<input type="file" name="file" accept="image/*,application/pdf"></label>`, 'Record money in', async (f) => {
    const x = val(f); return api('POST', '/api/host/finance/receipts', { ...x, file: await fileOf(f, 'file') }, { idem: uid() });
  }, (r) => toast('Recorded · ' + r.rv));
}
async function payoutForm() {
  if (!S.notInPayout) S.notInPayout = (await cget('/api/host/finance/payouts')).not_in_payout;
  const opts = (p) => S.notInPayout.filter(b => b.source === p).map(b => `<option value="${esc(b.ref)}">${esc(b.ref)} · ${esc(b.guest)} · out ${esc(d(b.checkout_date))}</option>`).join('');
  const line = (p) => `<div class="card stack pl"><select name="booking" aria-label="Booking"><option value="">Choose booking…</option>${opts(p)}</select>
    <div class="grid3"><label class="f">Gross<input name="gross" inputmode="decimal"></label><label class="f">Fee<input name="fee" inputmode="decimal"></label><label class="f">Adj.<input name="adjust" inputmode="decimal" placeholder="0"></label></div></div>`;
  const { f } = formSheet('Platform payout', `<div class="seg" role="radiogroup"><label><input type="radio" name="platform" value="airbnb" checked><span>Airbnb</span></label><label><input type="radio" name="platform" value="agoda"><span>Agoda</span></label></div>
    <div class="grid2"><label class="f">Payout reference<input name="payout_ref" required placeholder="From the statement"></label><label class="f">Payout date<input type="date" name="payout_date" value="${SH.todayMyt()}"></label></div>
    <div id="pls"></div><button type="button" class="btn btn-line btn-sm" id="pla">+ Another booking</button>
    <div class="money-line total"><span>Expected net</span><span class="mono" id="pnet">RM0.00</span></div>
    <label class="f">Platform statement (PDF / screenshot)<input type="file" name="statement" accept="image/*,application/pdf"></label>
    <p class="small muted">Gross − platform fee ± adjustment = net per booking, as shown on the statement. Record the bank credit afterwards.</p>`, 'Save payout', async (f) => {
    const x = val(f);
    const lines = [...f.querySelectorAll('.pl')].map(el => ({ booking_id: el.querySelector('[name=booking]').value, gross: el.querySelector('[name=gross]').value, fee: el.querySelector('[name=fee]').value, adjust: el.querySelector('[name=adjust]').value || 0 })).filter(l => l.booking_id || l.gross);
    return api('POST', '/api/host/finance/payouts', { platform: x.platform, payout_ref: x.payout_ref, payout_date: x.payout_date, lines, statement: await fileOf(f, 'statement') });
  }, () => { S.notInPayout = null; toast('Payout saved — now record the bank credit'); });
  const pls = f.querySelector('#pls'), plat = () => f.querySelector('[name=platform]:checked').value;
  const add = () => pls.insertAdjacentHTML('beforeend', line(plat()));
  const calc = () => { const s = [...f.querySelectorAll('.pl')].reduce((a, el) => a + Math.round(((+el.querySelector('[name=gross]').value || 0) - (+el.querySelector('[name=fee]').value || 0) + (+el.querySelector('[name=adjust]').value || 0)) * 100), 0); f.querySelector('#pnet').textContent = rm(s); };
  f.querySelector('#pla').onclick = add; f.addEventListener('input', calc);
  f.querySelectorAll('[name=platform]').forEach(r => r.onchange = () => { pls.innerHTML = ''; add(); calc(); });
  add();
}
function payoutReceiveForm(id) {
  formSheet('Record bank credit', `<div class="grid2"><label class="f">Amount credited (RM)<input name="amount" inputmode="decimal" required></label><label class="f">Date in bank<input type="date" name="received_date" value="${SH.todayMyt()}"></label></div>
    <label class="f">Bank reference<input name="bank_ref" required></label><p class="small muted">Enter exactly what the bank shows. If it differs from the statement, the payout is held until you explain the difference.</p>`, 'Save bank credit',
    async (f) => api('POST', `/api/host/finance/payouts/${id}/receive`, val(f), { idem: uid() }), (r) => toast(`${PSTAT[r.status][0]} · ${r.rv}`));
}
function payeeForm() {
  formSheet('New payee', `<label class="f">Type<select name="kind">${F.meta.payee_kinds.map(k => `<option value="${k}">${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></label>
    <label class="f">Name (as on bank account)<input name="name" required></label><label class="f">Contact (optional)<input name="contact"></label>
    <div class="grid2"><label class="f">Bank<input name="bank_name"></label><label class="f">Account number<input name="account" inputmode="numeric" autocomplete="off"></label></div>
    <p class="small muted">Account numbers are encrypted and shown masked. Revealing one is logged.</p>`, 'Save payee', async (f) => api('POST', '/api/host/finance/payees', val(f)));
}
async function agreementForm() {
  if (!S.payees) { const p = await cget('/api/host/finance/payees'); S.payees = p.payees; }
  const ps = S.payees.filter(p => ['owner', 'host'].includes(p.kind));
  if (!ps.length) return toast('Add the owner or host as a payee first', true);
  const { f } = formSheet('New agreement', `<label class="f">Payee<select name="payee_id">${ps.map(p => `<option value="${esc(p.id)}" data-k="${p.kind}">${esc(p.name)} (${p.kind})</option>`).join('')}</select></label>${propSelect()}
    <label class="f">Basis<select name="basis">${Object.entries(F.meta.bases).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
    <div class="grid2"><label class="f" id="amtf">Amount (RM)<input name="amount" inputmode="decimal"></label><label class="f hidden" id="pctf">Percentage<input name="pct" inputmode="decimal"></label><label class="f hidden" id="clnf">Cleaning taken from owner per booking (RM)<input name="cleaning" inputmode="decimal" placeholder="0"></label></div>
    <fieldset class="fs hidden" id="dedf"><legend>Take these costs from the owner's share</legend><div class="row wrap gap">${[['building_fees', 'Maintenance fee / JMB / sewerage'], ['utilities', 'Electricity / water / internet'], ['maintenance', 'Aircond service & repairs'], ['equipment', 'Linen / equipment replacement']].map(([k, l]) => `<label class="check"><input type="checkbox" name="dc_${k}" checked> ${l}</label>`).join('')}</div></fieldset>
    <div class="hidden stack" id="hcf"><div class="grid2"><label class="f">Commission per night (RM)<input name="commission" inputmode="decimal" placeholder="20"></label><label class="f">Laundry per wash (RM)<input name="laundry" inputmode="decimal" placeholder="20"></label></div>
      <p class="small muted">Cleaning per checked-out stay, by unit:</p><div class="grid2" id="hcfl"></div></div>
    <div class="hidden stack" id="urf"><p class="small muted">Different rate per unit? Fill in each (leave empty to use the amount above).</p><div class="grid2" id="urfl"></div></div>
    <label class="f hidden" id="basef">Percentage of<select name="base"><option value="gross">Gross accommodation</option><option value="net_of_platform_fees">Net of platform fees</option><option value="net_after_costs">Net after operating costs</option></select></label>
    <div class="grid2"><label class="f">Effective from<input type="date" name="effective_from" required></label><label class="f">Until (optional)<input type="date" name="effective_to"></label></div>
    <label class="f">Signed agreement (PDF / photo)<input type="file" name="file" accept="image/*,application/pdf"></label>
    <p class="note info small hidden" id="residh">Host allowance = booking income − platform fees − property costs − owner share for the same period. Add the owner's agreement for this property first. Each payment gives a <b>Host Allowance Slip</b> PDF.</p>
    <p class="small muted">Refundable deposits are never included. Per-night owner and per-stay host amounts count every checked-out stay; percentage bases count OTA bookings after the payout is received.</p>`, 'Save agreement', async (f) => {
    const x = val(f); const unit_rates = {}, cleaning_rates = {}; for (const k of Object.keys(x)) { if (k.startsWith('ur_')) { if (x[k]) unit_rates[k.slice(3)] = x[k]; delete x[k]; } if (k.startsWith('dc_')) delete x[k]; if (k.startsWith('cl_')) { if (x[k]) cleaning_rates[k.slice(3)] = x[k]; delete x[k]; } }
    const deduct_cats = [...f.querySelectorAll('[name^=dc_]')].filter(i => i.checked).map(i => i.name.slice(3));
    return api('POST', '/api/host/finance/agreements', { ...x, unit_rates, ...(x.basis === 'owner_per_night' ? { deduct_cats } : {}), ...(x.basis === 'host_components' ? { cleaning_rates } : {}), file: await fileOf(f, 'file') });
  });
  const sync = () => { const b = f.querySelector('[name=basis]').value, share = /share/.test(b), resid = b === 'host_residual'; f.querySelector('#pctf').classList.toggle('hidden', !share); f.querySelector('#basef').classList.toggle('hidden', !share); f.querySelector('#amtf').classList.toggle('hidden', share || resid);
    const h = f.querySelector('#residh'); if (h) h.classList.toggle('hidden', !resid); f.querySelector('#clnf').classList.toggle('hidden', b !== 'owner_per_night');
    f.querySelector('#amtf').firstChild.textContent = b === 'owner_per_night' ? 'Owner gets per night (RM)' : b === 'host_per_booking' ? 'Per checked-out stay (RM)' : 'Amount (RM)';
    const pid = f.querySelector('[name=property_id]').value, us = S.units.filter(u => u.property_id === pid);
    f.querySelector('#urf').classList.toggle('hidden', b !== 'owner_per_night' || us.length < 2); f.querySelector('#dedf').classList.toggle('hidden', b !== 'owner_per_night');
    f.querySelector('#hcf').classList.toggle('hidden', b !== 'host_components'); f.querySelector('#amtf').classList.toggle('hidden', b === 'host_components' || b === 'host_residual' || /share/.test(b));
    const hb = f.querySelector('#hcfl'); if (hb.dataset.p !== pid) { hb.dataset.p = pid; hb.innerHTML = us.map(u => `<label class="f">${esc(u.name)}<input name="cl_${esc(u.id)}" inputmode="decimal" placeholder="RM"></label>`).join(''); }
    const box = f.querySelector('#urfl'); if (box.dataset.p !== pid) { box.dataset.p = pid; box.innerHTML = us.map(u => `<label class="f">${esc(u.name)}<input name="ur_${esc(u.id)}" inputmode="decimal" placeholder="RM / night"></label>`).join(''); } };
  f.querySelector('[name=basis]').onchange = sync; f.querySelector('[name=property_id]').onchange = sync; sync();
}
async function settlementForm() {
  if (!S.agreements) { const p = await cget('/api/host/finance/payees'); S.payees = p.payees; S.agreements = p.agreements; }
  if (!S.agreements.length) return toast('Add an owner or host agreement first', true);
  const prevMonth = SH.addDays(monthStart(), -1);
  const { f } = formSheet('New settlement', `<label class="f">Agreement<select name="agreement_id">${S.agreements.map(a => `<option value="${esc(a.id)}">${esc(a.payee)} · ${esc(propShort(a.property_id))} · ${esc(a.label)}</option>`).join('')}</select></label>
    <div class="grid2"><label class="f">Period from<input type="date" name="period_from" value="${prevMonth.slice(0, 8)}01"></label><label class="f">Period to<input type="date" name="period_to" value="${prevMonth}"></label></div>
    <button type="button" class="btn btn-line" id="spv">Show calculation</button><div id="spr"></div>`, 'Save as draft', async (f) => api('POST', '/api/host/finance/settlements', val(f)), () => toast('Draft saved — approve, then transfer'));
  const pv = f.querySelector('#spv'); pv.onclick = () => busy(pv, async () => {
    try { const c = await api('POST', '/api/host/finance/settlements/preview', val(f));
      f.querySelector('#spr').innerHTML = `<div class="stack small">${c.bookings.map(b => `<div class="money-line"><span>${esc(b.ref)} · ${esc(SRC[b.source] || b.source)}${b.nights ? ' · ' + b.nights + ' night(s)' : ''} ${b.eligible ? '' : '<span class="pill warn">' + esc(b.note) + '</span>'}</span><span class="mono">${!b.eligible ? '—' : b.amount_sen != null ? rm(b.amount_sen) : rm(b.gross_sen - b.fee_sen)}</span></div>`).join('') || '<div class="muted">No checkouts in this period.</div>'}
      <div class="money-line"><span>Formula</span><span>${esc(c.formula)}</span></div><div class="money-line total"><span>Amount</span><span class="mono">${rm(c.amount_sen)}</span></div>${c.prior_paid_overlapping_sen ? `<div class="note warn">Already paid for an overlapping period: ${rm(c.prior_paid_overlapping_sen)}</div>` : ''}</div>`;
    } catch (e) { f.querySelector('#spr').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  });
}
function settlePayForm(id, amt, who) {
  formSheet('Confirm transfer', `<div class="money-line total"><span>${esc(who)}</span><span class="mono">${rm(amt)}</span></div>
    <label class="f">Bank reference<input name="bank_ref" required></label><label class="f">Transferred on<input type="date" name="paid_date" value="${SH.todayMyt()}"></label>
    <label class="f">Transfer slip (optional)<input type="file" name="proof" accept="image/*,application/pdf"></label>
    <p class="small muted">Do the transfer in your bank app first. This creates the statement, payment confirmation and one payment voucher.</p>`, 'Confirm transferred',
    async (f) => { const x = val(f); return api('POST', `/api/host/finance/settlements/${id}/pay`, { ...x, proof: await fileOf(f, 'proof') }, { idem: uid() }); },
    (r) => toast('Paid · ' + r.documents.map(x => x.serial).join(', ')));
}
function billForm(rid, m, varies, desc, amt) {
  formSheet('Add monthly bill', `<div class="money-line total"><span>${esc(desc)} · ${esc(m)}</span><span class="mono">${varies ? '' : rm(+amt)}</span></div>
    ${varies ? '<label class="f">This month\'s amount (RM)<input name="amount" inputmode="decimal" required></label>' : '<label class="f">Amount (RM) — change only if this month is different<input name="amount" inputmode="decimal" placeholder="' + (amt / 100).toFixed(2) + '"></label>'}
    <label class="f">Bill / statement (optional)<input type="file" name="file" accept="image/*,application/pdf"></label>`, 'Add bill',
    async (f) => { const x = val(f); return api('POST', `/api/host/finance/recurring/${rid}/post`, { month: m, amount: x.amount, file: await fileOf(f, 'file') }, { idem: uid() }); },
    () => toast('Bill added — mark it paid once you pay'));
}
function newBillForm() {
  formSheet('New monthly bill', `${propSelect()}<label class="f">Bill name<input name="description" required placeholder="e.g. Kajang 2 internet"></label>
    <label class="f">Category<select name="category"><option value="building_fees">Building maintenance fee / JMB / sewerage</option><option value="utilities">Utilities / internet / subscriptions</option><option value="maintenance">Maintenance / service</option><option value="other">Other expense</option></select></label>
    <div class="grid2"><label class="f">Amount per month (RM)<input name="amount" inputmode="decimal" placeholder="Empty if it changes"></label><label class="f">Start month<input type="month" name="start_month" value="${SH.todayMyt().slice(0, 7)}"></label></div>`, 'Save bill',
    (f) => api('POST', '/api/host/finance/recurring', val(f)));
}
function ownerTransferForm(aid, amt, who, since) {
  formSheet('Withdraw from owner wallet', `<div class="money-line total"><span>${esc(who)}</span><span class="mono">${rm(amt)}</span></div>
    <p class="small muted">Owed since ${esc(d(since))}. Covers every stay that has checked out up to the date below (today by default) and every bill or upkeep cost not taken yet.</p>
    <label class="f">Covers stays up to<input type="date" name="period_to" value="${SH.todayMyt()}"></label>
    <label class="f">Transferred on<input type="date" name="paid_date" value="${SH.todayMyt()}"></label>
    <label class="f">Bank reference (optional)<input name="bank_ref" placeholder="From your bank app"></label>
    <label class="f">Bank transfer slip (required)<input type="file" name="proof" accept="image/*,application/pdf" required></label>`, 'Save withdrawal',
    async (f) => { const x = val(f); return api('POST', `/api/host/finance/owner-wallets/${aid}/transfer`, { ...x, proof: await fileOf(f, 'proof') }, { idem: uid() }); },
    (r) => toast(`Saved ${rm(r.amount_sen)} · ` + r.documents.map(x => x.serial).join(', ')));
}

// ---------- Operations (P06) ----------
const OTABS = [['stock', 'Stock & shopping'], ['maint', 'Maintenance'], ['turn', 'Turnover costs'], ['reports', 'Reports'], ['filing', 'Filing & export']];
const LVL = { ok: ['OK', 'ok'], low: ['Low', 'warn'], empty: ['Empty', 'bad'] };
const MST = { overdue: ['Overdue', 'bad'], due_soon: ['Due this week', 'warn'], ok: ['On schedule', 'ok'], unscheduled: ['No date', ''] };
const O = { tab: 'stock', property: 'kajang2', data: null, from: null, to: null };
async function opsView() {
  S.gen++; S.urls = new Set(); // section tabs redraw this view directly: drop answers meant for the previous tab
  O.from = O.from || monthStart(); O.to = O.to || SH.todayMyt();
  const tabs = `<div class="tabs" role="toolbar" aria-label="Operations sections">${OTABS.map(([k, l]) => `<button data-ot="${k}" aria-pressed="${O.tab === k}">${l}</button>`).join('')}</div>`;
  const ps = `<div class="seg seg-sm prop-seg" role="radiogroup" aria-label="Property">${[['kajang2', 'Kajang 2'], ['suterabay', 'Sutera Bay KK']].map(([v, l]) => `<label><input type="radio" name="oprop" value="${v}" ${O.property === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
  shell('ops', 'Operations', `${hint('ops', 'Pick the homestay first, then check stock, repairs and cleaning costs.')}${tabs}${['stock', 'maint'].includes(O.tab) ? ps : ''}<div id="ov">${LOADING}</div>`);
  document.querySelectorAll('[data-ot]').forEach(b => b.onclick = () => { O.tab = b.dataset.ot; opsView(); });
  document.querySelectorAll('[name=oprop]').forEach(r => r.onchange = () => { O.property = r.value; opsView(); });
  const g = S.gen;
  try {
    if (!F.meta) F.meta = await cget('/api/host/finance/meta');
    const html = await ({ stock: opsStock, maint: opsMaint, turn: opsTurn, reports: opsReports, filing: opsFiling }[O.tab])();
    if (g !== S.gen) return;
    const v = document.getElementById('ov'); v.innerHTML = html; wireOps(v);
  } catch (e) { if (g === S.gen && !handle401(e)) document.getElementById('ov').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
async function opsStock() {
  O.data = await cget('/api/host/ops?property=' + O.property);
  const st = O.data.stock;
  if (!st.length) return `<div class="card stack"><p>No stock list for ${esc(propShort(O.property))} yet.</p>${canWrite() ? `<div class="row wrap gap"><button class="btn btn-primary" id="sugst">Add suggested list</button><button class="btn btn-line" id="addst">+ Item</button></div><p class="small muted">Suggested items are a starting point (toiletries, kitchen, cleaning, linen). Remove or add to match your unit.</p>` : ''}</div>`;
  const shop = O.data.shopping;
  const byCat = {}; st.forEach(s => (byCat[s.category_label] = byCat[s.category_label] || []).push(s));
  return `<div class="cols"><section class="stack"><div class="row between"><h2>Stock check</h2>${canWrite() ? '<button class="btn btn-line btn-sm" id="addst">+ Item</button>' : ''}</div>
    <form id="lvf" class="stack">${Object.entries(byCat).map(([c, items]) => `<div class="card stack"><h3>${esc(c)}</h3>${items.map(s => `<div class="row between stock-row"><span class="grow">${esc(s.name)}</span>
      <div class="seg seg-sm" role="radiogroup" aria-label="${esc(s.name)}">${Object.entries(LVL).map(([k, [l]]) => `<label><input type="radio" name="${esc(s.id)}" value="${k}" ${s.level === k ? 'checked' : ''} ${canWrite() ? '' : 'disabled'}><span>${l}</span></label>`).join('')}</div></div>`).join('')}</div>`).join('')}
    ${canWrite() ? '<button class="btn btn-primary" type="submit">Save stock check</button>' : ''}</form>
    <p class="small muted">Housekeeping can also update levels from their task link after each checkout.</p></section>
    <section class="stack"><h2>Shopping list</h2><div class="card stack" id="shop">${shop.length ? `${shop.map(s => `<label class="check"><input type="checkbox" name="buy" value="${esc(s.id)}" checked><span class="grow">${esc(s.name)} <span class="small muted">· ${esc(s.category_label)}</span></span>${pill(LVL[s.level])}</label>`).join('')}
      ${canWrite() ? '<button class="btn btn-primary" id="bought">I bought these…</button>' : ''}<p class="small muted">Stock goes back to OK only after you record the real purchase with its receipt.</p>` : '<div class="note ok small">Nothing to buy — all OK.</div>'}</div></section></div>`;
}
async function opsMaint() {
  O.data = await cget('/api/host/ops?property=' + O.property);
  const m = O.data.maintenance;
  const row = (x) => `<div class="card stack"><div class="row between"><b>${esc(x.title)}</b>${pill(MST[x.state])}</div>
    <div class="small muted">${x.every_days ? `Every ${x.every_days} days` : 'One-off'} · last ${x.last_done ? esc(d(x.last_done)) : '—'} · next ${x.next_due ? esc(d(x.next_due)) : '—'}${x.note ? ' · ' + esc(x.note) : ''}</div>
    ${x.block ? `<div class="note warn small">Unit blocked ${esc(d(x.block.from_date))} – ${esc(d(x.block.to_date))}: ${esc(x.block.reason)}</div>` : ''}
    ${x.history.length ? `<details><summary class="small">History (${x.history.length})</summary><div class="small">${x.history.map(h => `<div>${esc(d(h.done_date))}${h.amount_sen ? ' · ' + rm(h.amount_sen) : ''}${h.note ? ' · ' + esc(h.note) : ''}</div>`).join('')}</div></details>` : ''}
    ${canWrite() ? `<div class="row wrap gap"><button class="btn btn-primary btn-sm" data-mdone="${esc(x.id)}" data-t="${esc(x.title)}">Mark done</button>${x.block ? `<button class="btn btn-line btn-sm" data-mrel="${esc(x.id)}">Unit ready — release block</button>` : `<button class="btn btn-line btn-sm" data-mblk="${esc(x.id)}" data-t="${esc(x.title)}">Unsafe / not ready — block unit</button>`}</div>` : ''}</div>`;
  return `${canWrite() ? `<div class="row wrap gap"><button class="btn btn-primary" id="addm">+ Maintenance task</button>${m.length ? '' : '<button class="btn btn-line" id="sugm">Add suggested schedule</button>'}</div>` : ''}
    <p class="small muted">Intervals are suggestions (e.g. aircond every 3–6 months, pest control 3–6 months, locks and plumbing monthly). Change them to your own schedule.</p>
    ${m.map(row).join('') || '<div class="empty">No maintenance tasks yet.</div>'}`;
}
async function opsTurn() {
  const [o, p] = await Promise.all([cget('/api/host/ops'), cget('/api/host/finance/payees')]);
  S.payees = p.payees;
  const r = await cget(`/api/host/ops/report?from=${O.from}&to=${O.to}`);
  const rate = (pid, kind) => o.rates.find(x => x.property_id === pid && x.kind === kind);
  const cleaners = p.payees.filter(x => ['cleaner', 'laundry', 'supplier', 'other'].includes(x.kind));
  return `<div class="card stack"><h2>Standard rates</h2><p class="small muted">When a cleaning or laundry task is marked done, SafeHauss records a <b>bill to pay</b> at this rate (once per turnover). Done is not paid — pay it under Finance → Money out. Leave empty for no automatic cost.</p>
    <form id="rtf" class="stack">${F.meta.properties.map(pp => `<div class="grid3">${['cleaning', 'laundry'].map(k => { const x = rate(pp.id, k); return `<label class="f">${esc(propShort(pp.id))} · ${k} (RM)<input name="${pp.id}|${k}" inputmode="decimal" value="${x ? (x.amount_sen / 100).toFixed(2) : ''}" ${canWrite() ? '' : 'disabled'}></label>`; }).join('')}
      <label class="f">Paid to<select name="${pp.id}|payee" ${canWrite() ? '' : 'disabled'}><option value="">—</option>${cleaners.map(c => `<option value="${esc(c.id)}" ${(rate(pp.id, 'cleaning') || {}).payee_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label></div>`).join('')}
      ${canWrite() ? '<button class="btn btn-primary" type="submit">Save rates</button>' : ''}</form></div>
    <div class="card stack"><h2>Cost per turnover · ${esc(d(O.from))} – ${esc(d(O.to))}</h2>
      ${r.turnovers.length ? r.turnovers.map(x => `<div class="money-line"><span>${esc(x.ref)} · out ${esc(d(x.checkout_date))}${x.unpaid_sen ? ' <span class="pill warn">unpaid ' + rm(x.unpaid_sen) + '</span>' : ''}</span><span class="mono">${rm(x.cleaning_sen + x.laundry_sen)}</span></div>`).join('') + `<div class="money-line total"><span>Average per turnover</span><span class="mono">${rm(r.turnover_avg_sen)}</span></div>` : '<div class="empty small">No turnovers in this period.</div>'}
      <p class="small muted">Normal cleaning and laundry are never charged to the guest.</p></div>`;
}
async function opsReports() {
  const r = await cget(`/api/host/ops/report?from=${O.from}&to=${O.to}`);
  const q = `from=${O.from}&to=${O.to}`;
  const dl = (sec) => `<a class="btn btn-line btn-sm" href="#" data-api-href="/api/host/ops/report/${sec}.csv?${q}">CSV</a>`;
  return `<form id="orf" class="row wrap gap fin-filter"><label class="f">From<input type="date" name="from" value="${O.from}"></label><label class="f">To<input type="date" name="to" value="${O.to}"></label></form>
    <div class="card stack"><div class="row between"><h2>Occupancy</h2>${dl('occupancy')}</div>${r.occupancy.map(u => `<div class="money-line"><span>${esc(unitShort[u.unit_id] || u.unit)} <span class="small muted">· ${u.bookings} booking(s) · ${u.nights_booked}/${u.nights_in_period} nights${u.nights_blocked ? ' · ' + u.nights_blocked + ' blocked' : ''}</span></span><span class="mono">${u.occupancy_pct}%</span></div>`).join('')}
      <p class="small muted">Kajang Entire and KK rooms share resources: a KK Entire booking also fills Room 1 and Room 2.</p></div>
    <div class="card stack"><div class="row between"><h2>Deposits held &amp; ageing</h2>${dl('deposits')}</div>${r.deposits_held.map(x => `<div class="money-line"><span>${esc(x.ref)} <span class="small muted">· ${esc(x.bucket)}${x.refund_status ? ' · ' + esc(x.refund_status.replace(/_/g, ' ')) : ''}</span></span><span class="mono">${rm(x.held_sen)}</span></div>`).join('') || '<div class="empty small">No deposits held.</div>'}</div>
    <div class="card stack"><div class="row between"><h2>Turnover cost</h2>${dl('turnovers')}</div><div class="money-line"><span>${r.turnovers.length} turnover(s) · average</span><span class="mono">${rm(r.turnover_avg_sen)}</span></div></div>
    <div class="card stack"><div class="row between"><h2>Maintenance</h2>${dl('maintenance')}</div>${r.maintenance.map(x => `<div class="money-line"><span>${esc(x.title)} <span class="small muted">· ${esc(propShort(x.property_id))}</span></span>${pill(MST[x.state])}</div>`).join('') || '<div class="empty small">None</div>'}</div>
    <div class="card stack"><div class="row between"><h2>Stock to buy</h2>${dl('stock')}</div>${r.shopping_list.map(x => `<div class="money-line"><span>${esc(x.name)} <span class="small muted">· ${esc(propShort(x.property_id))}</span></span>${pill(LVL[x.level])}</div>`).join('') || '<div class="empty small">Nothing low or empty.</div>'}</div>
    <div class="card stack"><h2>Airbnb / Agoda not in a payout</h2>${r.ota_not_in_payout.map(x => `<div class="money-line"><span>${esc(x.ref)} · ${esc(SRC[x.source])} · out ${esc(d(x.checkout_date))}</span>${x.overdue ? '<span class="pill warn">over 14 days</span>' : ''}</div>`).join('') || '<div class="empty small">All matched.</div>'}</div>
    <p class="small muted">Money reports (revenue, expenses, owner/host, P&amp;L) are under Finance → Overview → Report.</p>`;
}
async function opsFiling() {
  const f = await cget('/api/host/ops/filing');
  const q = `from=${O.from}&to=${O.to}`;
  return `<div class="card stack"><h2>Document filing</h2>
    ${f.live_drive ? `<div class="note ok small">Connected to <b>Google Drive</b> · SAFEHAUSS_ONE_V9.1${f.staging_subfolder ? ` — demo documents go to <b>${esc(f.staging_subfolder)}</b>` : ''}.</div>`
      : '<div class="note warn small">Google Drive is <b>not connected yet</b>. Documents are saved to a <b>private folder on the server</b> until the Drive bridge is set up (docs/DRIVE_SETUP.md).</div>'}
    <div class="money-line"><span>Filed</span><span class="mono">${f.filed}</span></div><div class="money-line"><span>Waiting to be filed</span><span class="mono">${f.pending}</span></div>
    ${canWrite() ? `<div class="row wrap gap"><button class="btn btn-primary" id="filerun">${f.live_drive ? 'File new documents to Drive' : 'File new documents'}</button>${f.live_drive ? '<button class="btn btn-line" id="fileping">Test Drive connection</button>' : ''}</div>` : ''}
    <p class="small muted">Folder plan: 03 Finance Documents/YYYY/{Invoices &amp; Receipts, RV, PV, Refunds &amp; Settlements}. File names: date_serial_property_purpose_amount.pdf — no bank account or guest name.</p>
    <div class="small">${f.recent.map(x => `<div class="mono-sm">${esc(x.path)}</div>`).join('')}</div></div>
    <div class="card stack"><h2>Finance OS export</h2><p class="small muted">Journal lines (debit/credit) for each bank movement, platform revenue and retained deposit, with transaction, voucher and booking IDs. Account names are a <b>proposal</b> — your accountant confirms the mapping, legal entity and revenue treatment. Nothing is sent anywhere.</p>
      <form id="jof" class="row wrap gap fin-filter"><label class="f">From<input type="date" name="from" value="${O.from}"></label><label class="f">To<input type="date" name="to" value="${O.to}"></label></form>
      <div class="row wrap gap"><button class="btn btn-line" id="jchk">Check journals</button><a class="btn btn-line" id="jcsv" href="#" data-api-href="/api/host/ops/finance-os.csv?${q}">Download CSV</a></div><div id="jres"></div></div>`;
}
function wireOps(v) {
  const $ = (s) => v.querySelector(s);
  const on = (sel, fn) => v.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
  const reload = () => opsView();
  if ($('#sugst')) $('#sugst').onclick = () => busy($('#sugst'), async () => { await api('POST', '/api/host/ops/stock', { suggested: true, property_id: O.property }); toast('Suggested list added'); reload(); });
  if ($('#addst')) $('#addst').onclick = () => opsForm('Add stock item', `<label class="f">Item<input name="name" required></label><label class="f">Category<select name="category">${Object.entries(O.data.stock_categories).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>`,
    'Add', (x) => api('POST', '/api/host/ops/stock', { ...x, property_id: O.property }));
  if ($('#lvf')) $('#lvf').onsubmit = (ev) => { ev.preventDefault(); busy(ev.target.querySelector('[type=submit]'), async () => {
    const levels = {}; ev.target.querySelectorAll('input[type=radio]:checked').forEach(r => { levels[r.name] = r.value; });
    try { const r = await api('POST', '/api/host/ops/stock/levels', { levels }); toast(r.changed ? `Saved · ${r.changed} changed` : 'No changes'); reload(); } catch (e) { toast(e.message, true); } }); };
  if ($('#bought')) $('#bought').onclick = () => {
    const ids = [...v.querySelectorAll('[name=buy]:checked')].map(x => x.value); if (!ids.length) return toast('Tick what you bought', true);
    opsForm(`Record purchase · ${ids.length} item(s)`, `<div class="grid2"><label class="f">Total paid (RM)<input name="amount" inputmode="decimal" required></label><label class="f">Date<input type="date" name="bought_date" value="${SH.todayMyt()}"></label></div>
      <label class="f">Shop<input name="shop" placeholder="e.g. Mydin, Shopee"></label><label class="f">Receipt (photo or PDF)<input type="file" name="file" accept="image/*,application/pdf" required></label>
      <label class="check"><input type="checkbox" name="paid" checked> Already paid</label><div class="grid2">${methodSel}<label class="f">Reference<input name="bank_ref"></label></div>`,
      'Save purchase', async (x, f) => api('POST', '/api/host/ops/stock/purchase', { item_ids: ids, amount: x.amount, bought_date: x.bought_date, shop: x.shop, paid: !!x.paid, method: x.method, bank_ref: x.bank_ref, file: await fileOf(f, 'file') }, { idem: uid() }),
      (r) => toast(`Restocked ${r.restocked} · ${r.expense.pv || 'bill to pay'}`));
  };
  if ($('#sugm')) $('#sugm').onclick = () => busy($('#sugm'), async () => { await api('POST', '/api/host/ops/maintenance', { suggested: true, property_id: O.property }); toast('Suggested schedule added'); reload(); });
  if ($('#addm')) $('#addm').onclick = () => opsForm('Maintenance task', `<label class="f">Task<input name="title" required placeholder="e.g. Aircond servicing"></label>
    <label class="f">Unit<select name="unit_id"><option value="">Whole property</option>${S.units.filter(u => u.property_id === O.property).map(u => `<option value="${esc(u.id)}">${esc(unitShort[u.id] || u.name)}</option>`).join('')}</select></label>
    <div class="grid2"><label class="f">Repeat every (days)<input name="every_days" inputmode="numeric" placeholder="e.g. 120"></label><label class="f">Next due<input type="date" name="next_due"></label></div><label class="f">Note<input name="note"></label>`,
    'Add task', (x) => api('POST', '/api/host/ops/maintenance', { ...x, property_id: O.property }));
  on('[data-mdone]', b => opsForm(`Done · ${b.dataset.t}`, `<label class="f">Service date<input type="date" name="done_date" value="${SH.todayMyt()}"></label><label class="f">Vendor<input name="vendor"></label>
    <div class="grid2"><label class="f">Cost (RM, optional)<input name="amount" inputmode="decimal"></label><label class="f">Invoice / photo<input type="file" name="file" accept="image/*,application/pdf"></label></div>
    <label class="check"><input type="checkbox" name="paid"> Already paid</label><div class="grid2">${methodSel}<label class="f">Reference<input name="bank_ref"></label></div><label class="f">Note<input name="note"></label>
    <p class="small muted">With a cost, a bill is recorded under Money out (PV only once paid). The next due date moves forward by the interval.</p>`, 'Save',
    async (x, f) => api('POST', `/api/host/ops/maintenance/${b.dataset.mdone}/done`, { ...x, paid: !!x.paid, file: await fileOf(f, 'file') }, { idem: uid() }), (r) => toast('Done · next ' + (r.item.next_due ? d(r.item.next_due) : '—'))));
  on('[data-mblk]', b => opsForm(`Block unit · ${b.dataset.t}`, `<p class="small muted">Stops new bookings on these nights (shared rooms included). Existing bookings are never moved — if a guest is booked, you'll see a conflict.</p>
    <div class="grid2"><label class="f">From<input type="date" name="from_date" value="${SH.todayMyt()}"></label><label class="f">Until (checkout-style)<input type="date" name="to_date" value="${SH.addDays(SH.todayMyt(), 1)}"></label></div><label class="f">Reason<input name="reason" required placeholder="e.g. water leak in bathroom"></label>`,
    'Block unit', (x) => api('POST', `/api/host/ops/maintenance/${b.dataset.mblk}/block`, x), () => toast('Unit blocked')));
  on('[data-mrel]', b => busy(b, async () => { try { await api('POST', `/api/host/ops/maintenance/${b.dataset.mrel}/release`); toast('Block released'); reload(); } catch (e) { toast(e.message, true); } }));
  if ($('#rtf')) $('#rtf').onsubmit = (ev) => { ev.preventDefault(); busy(ev.target.querySelector('[type=submit]'), async () => {
    const x = val(ev.target);
    try { for (const p of F.meta.properties) for (const k of ['cleaning', 'laundry']) await api('POST', '/api/host/ops/rates', { property_id: p.id, kind: k, amount: x[`${p.id}|${k}`], payee_id: x[`${p.id}|payee`] || undefined });
      toast('Rates saved'); reload(); } catch (e) { toast(e.message, true); } }); };
  const per = (fm) => fm && (fm.onchange = () => { const x = val(fm); O.from = x.from; O.to = x.to; reload(); });
  per($('#orf')); per($('#jof'));
  if ($('#fileping')) $('#fileping').onclick = () => busy($('#fileping'), async () => { try { const r = await api('POST', '/api/host/ops/filing/ping'); toast(`Drive OK · ${r.root}`); } catch (e) { toast(e.message, true); } });
  if ($('#filerun')) $('#filerun').onclick = () => busy($('#filerun'), async () => { try { const r = await api('POST', '/api/host/ops/filing/run'); toast(r.adapter === 'drive' ? `${r.filed.length} filed to Google Drive${r.failed.length ? ` · ${r.failed.length} failed (retry later)` : ''}` : `Filed ${r.filed.length} document(s) to the staging folder`, !!(r.failed && r.failed.length)); reload(); } catch (e) { toast(e.message, true); } });
  if ($('#jchk')) $('#jchk').onclick = () => busy($('#jchk'), async () => {
    try { const x = await cget(`/api/host/ops/finance-os.json?from=${O.from}&to=${O.to}`);
      $('#jres').innerHTML = `<div class="note ${x.validation.ok ? 'ok' : 'warn'} small">${x.validation.count} journal(s) · ${x.validation.ok ? 'all balance, keys unique' : esc(x.validation.problems.slice(0, 5).join(' · '))}</div><p class="small muted">${esc(x.status)}</p>`;
    } catch (e) { toast(e.message, true); }
  });
}
function opsForm(title, body, label, fn, done) {
  const sh = sheet(title, `<form class="stack" id="opf" novalidate>${body}<div class="err hidden" id="ope" role="alert"></div><button class="btn btn-primary" type="submit">${label}</button></form>`);
  const f = sh.el.querySelector('#opf');
  f.onsubmit = (ev) => { ev.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    try { const r = await fn(val(f), f); sh.close(); done ? done(r) : toast('Saved'); opsView(); }
    catch (e) { const er = f.querySelector('#ope'); er.textContent = e.message; er.classList.remove('hidden'); }
  }); };
}

// ---------- Past stays: costs + missing details entered after the stay ----------
const PS_MISS = { cleaning: '🧹 Cleaning', laundry: '🧺 Laundry', value: '💰 Value', phone: '📞 WhatsApp' };
const psLast = {}; // last amounts typed this session, per unit (memory only)
async function pastSheet() {
  const st = { missing: true, month: '', property: '', open: null };
  let L;
  const sh = sheet('Past stays', '<p class="muted">Loading…</p>');
  const load = async () => {
    const qs = new URLSearchParams({ ...(st.missing ? { missing: '1' } : {}), ...(st.month ? { month: st.month } : {}), ...(st.property ? { property: st.property } : {}) });
    try { L = await api('GET', '/api/host/past-stays?' + qs); } catch (e) { return toast(e.message, true); }
    draw();
  };
  const months = () => { const out = []; const n = new Date(Date.now() + 8 * 3600e3); for (let i = 0; i < 24; i++) { const x = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - i, 1)); out.push(x.toISOString().slice(0, 7)); } return out; };
  const costLine = (b, k) => { const sen = b[k + '_sen']; return sen ? `<span class="ps-c ps-done">${PS_MISS[k]} ${rm(sen)}</span>` : (k === 'laundry' && b.laundry_deferred ? `<span class="ps-c ps-done">${PS_MISS[k]} · next batch</span>` : `<span class="ps-c ps-need">${PS_MISS[k]} · missing</span>`); };
  const form = (b) => {
    const last = psLast[b.unit_id] || {};
    return `<form class="ps-f stack" data-psf="${esc(b.id)}" novalidate>
      <div class="grid2"><label class="f">Cleaning (RM)<input name="cleaning" inputmode="decimal" placeholder="${esc(last.cleaning || '0.00')}"></label>
      <label class="f">Laundry (RM)<input name="laundry" inputmode="decimal" placeholder="${esc(last.laundry || '0.00')}"></label></div>
      ${b.cleaning_sen || b.laundry_sen ? `<p class="small muted" id="psh-${esc(b.id)}">Already recorded: ${[b.cleaning_sen && 'cleaning ' + rm(b.cleaning_sen), b.laundry_sen && 'laundry ' + rm(b.laundry_sen)].filter(Boolean).join(', ')}. A new amount is added on top.</p>` : ''}
      <details class="ps-more"><summary>+ Other expense for this stay</summary><div class="stack">
        <label class="f">Category<select name="o_cat">${Object.entries(L.categories).map(([k, l]) => `<option value="${esc(k)}"${k === 'other' ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <div class="grid2"><label class="f">What for<input name="o_desc" maxlength="120" placeholder="e.g. Toilet paper, repair"></label><label class="f">Amount (RM)<input name="o_amt" inputmode="decimal" placeholder="0.00"></label></div></div></details>
      ${!b.value_sen ? `<label class="f">Booking value (RM)<input name="value" inputmode="decimal" placeholder="Total the guest paid / platform gross"></label>` : ''}
      ${!b.phone ? `<label class="f">Guest WhatsApp (if you have it)<input name="phone" type="tel" inputmode="tel" placeholder="012-345 6789"></label>` : ''}
      <label class="f">Date of cost<input name="date" type="date" value="${esc(b.checkout_date)}" max="${esc(b.checkout_date > SH.todayMyt() ? b.checkout_date : SH.todayMyt())}"></label>
      <p class="err hidden" role="alert"></p>
      <div class="grid2"><button class="btn btn-line" type="button" data-psx>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>
      <p class="small muted">Costs are saved as bills linked to this stay (unpaid until you attach the receipt in Finance).</p></form>`;
  };
  const item = (b) => `<div class="card stack ps-item ${b.missing.length ? '' : 'ps-full'}" data-psi="${esc(b.id)}">
    <div class="row between"><b>${esc(b.guest)}</b><span class="pill">${esc(SRC[b.source] || b.source)}</span></div>
    <div class="small muted">${esc(b.unit)} · ${esc(d(b.checkin_date, { day: 'numeric', month: 'short' }))} → ${esc(d(b.checkout_date, { day: 'numeric', month: 'short', year: 'numeric' }))} · ${esc(b.ref)}${b.value_sen ? ' · ' + rm(b.value_sen) : ''}</div>
    <div class="ps-cs">${costLine(b, 'cleaning')}${costLine(b, 'laundry')}${b.other_sen ? `<span class="ps-c ps-done">🧾 Other ${rm(b.other_sen)}</span>` : ''}${!b.value_sen ? `<span class="ps-c ps-need">${PS_MISS.value} · missing</span>` : ''}${!b.phone ? `<span class="ps-c ps-soft">${PS_MISS.phone} · none</span>` : ''}</div>
    ${st.open === b.id ? form(b) : `<button class="btn ${b.missing.length ? 'btn-primary' : 'btn-line'} btn-sm" type="button" data-pso="${esc(b.id)}">${b.missing.length ? 'Add costs' : 'Add more'}</button>`}</div>`;
  const draw = () => {
    const pct = L.total ? Math.round(100 * L.complete / L.total) : 100;
    sh.el.innerHTML = `<div class="stack ps">
      <div class="card stack ps-sum"><div class="row between"><b>${L.complete} of ${L.total} stays complete</b><span class="small muted">${pct}%</span></div>
        <div class="ps-bar" role="progressbar" aria-label="Stays complete" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i data-w="${pct}"></i></div>
        <div class="ps-cs">${Object.entries(L.missing).filter(([, n]) => n).map(([k, n]) => `<span class="ps-c ${k === 'phone' ? 'ps-soft' : 'ps-need'}">${PS_MISS[k]} · ${n}</span>`).join('') || '<span class="ps-c ps-done">✔ Nothing missing</span>'}</div>
        <p class="small muted">A WhatsApp number is optional for old stays (platforms hide it after checkout).</p></div>
      <div class="ps-flt"><label class="sw-l"><input type="checkbox" id="psm" ${st.missing ? 'checked' : ''}> Missing only</label>
        <select id="psmo" aria-label="Month"><option value="">All months</option>${months().map(m => `<option value="${m}"${st.month === m ? ' selected' : ''}>${esc(d(m + '-01', { month: 'short', year: 'numeric' }))}</option>`).join('')}</select>
        <select id="pspr" aria-label="Property"><option value="">All properties</option><option value="kajang2"${st.property === 'kajang2' ? ' selected' : ''}>Kajang 2</option><option value="suterabay"${st.property === 'suterabay' ? ' selected' : ''}>Sutera Bay KK</option></select></div>
      ${L.stays.length ? L.stays.map(item).join('') : `<p class="muted ps-none">${st.missing ? 'Every past stay here is complete. 🎉' : 'No past stays found.'}</p>`}</div>`;
    const bar = sh.el.querySelector('.ps-bar i'); if (bar) bar.style.width = bar.dataset.w + '%';
    sh.el.querySelector('#psm').onchange = (e) => { st.missing = e.target.checked; st.open = null; load(); };
    sh.el.querySelector('#psmo').onchange = (e) => { st.month = e.target.value; st.open = null; load(); };
    sh.el.querySelector('#pspr').onchange = (e) => { st.property = e.target.value; st.open = null; load(); };
    sh.el.querySelectorAll('[data-pso]').forEach(x => x.onclick = () => { st.open = x.dataset.pso; draw(); const f = sh.el.querySelector('.ps-f input'); if (f) f.focus(); });
    sh.el.querySelectorAll('[data-psx]').forEach(x => x.onclick = () => { st.open = null; draw(); });
    sh.el.querySelectorAll('[data-psf]').forEach(f => f.onsubmit = (e) => { e.preventDefault(); save(f); });
  };
  const save = (f) => busy(f.querySelector('[type=submit]'), async () => {
    const b = L.stays.find(x => x.id === f.dataset.psf); const v = (n) => (f.elements[n] ? f.elements[n].value.trim() : '');
    const err = f.querySelector('.err'); err.classList.add('hidden'); let saved = () => 0;
    const num = (n) => { const x = v(n); if (!x) return null; if (!/^\d+(\.\d{1,2})?$/.test(x.replace(/^RM\s*/i, '')) || Number(x.replace(/^RM\s*/i, '')) <= 0) throw new Error('Amounts: numbers only, e.g. 45 or 45.50'); return x.replace(/^RM\s*/i, ''); };
    try {
      const cl = num('cleaning'), la = num('laundry'), oa = num('o_amt'), val = num('value'), ph = v('phone'), date = v('date') || b.checkout_date;
      if (oa && v('o_desc').length < 2) throw new Error('Say what the other expense was for');
      if (!cl && !la && !oa && !val && !ph) throw new Error('Fill in at least one amount');
      const key = () => uid(); let done = 0;
      const step = async (fn) => { await fn(); done++; };
      saved = () => done;
      if (ph) await step(() => api('POST', `/api/host/bookings/${b.id}/guest`, { guest_name: b.guest, guest_phone: ph, guest_email: '' }));
      if (cl) await step(() => api('POST', `/api/host/bookings/${b.id}/stay-cost`, { kind: 'cleaning', amount: cl, date }, { idem: 'psc' + key() }));
      if (la) await step(() => api('POST', `/api/host/bookings/${b.id}/stay-cost`, { kind: 'laundry', amount: la, date }, { idem: 'psl' + key() }));
      if (oa) await step(() => api('POST', `/api/host/bookings/${b.id}/stay-cost`, { kind: 'other', amount: oa, category: v('o_cat'), description: v('o_desc'), date }, { idem: 'pso' + key() }));
      if (val) await step(() => api('POST', `/api/host/bookings/${b.id}/stay-value`, { value: val }));
      psLast[b.unit_id] = { cleaning: cl || (psLast[b.unit_id] || {}).cleaning, laundry: la || (psLast[b.unit_id] || {}).laundry };
      toast('Saved'); st.open = null; S.dirty = true; await load();
    } catch (e2) {
      // Keep what was typed; only redraw when part of it was already saved (so those amounts are not entered twice).
      if (saved()) { await load().catch(() => {}); const f2 = sh.el.querySelector(`[data-psf="${b.id}"] .err`); if (f2) { f2.textContent = e2.message; toast('The other details were saved'); f2.classList.remove('hidden'); } }
      else { err.textContent = e2.message; err.classList.remove('hidden'); }
    }
  });
  await load();
}

// ---------- More ----------
function moreView() {
  const pol = S.policies.filter(p => p.source !== 'direct').map(p => `<label class="money-line swl"><span>${esc(p.property_id === 'kajang2' ? 'Kajang 2' : 'Sutera Bay KK')} · ${esc(SRC[p.source])}</span>
    <span class="sw"><input type="checkbox" role="switch" data-pol="${esc(p.property_id + '/' + p.source)}" ${p.allow_offplatform ? 'checked' : ''}><i aria-hidden="true"></i><b>${p.allow_offplatform ? 'ON' : 'OFF'}</b></span></label>`).join('');
  shell('more', 'More', `${hint('more', 'Settings: payment details guests see, door codes, and your host code.')}<div class="cols"><div class="card stack"><h2>Signed in</h2><p>${esc(S.user.name)} · <span class="pill">${esc(S.user.role)}</span></p>
    <div class="row between"><span>Language</span>${SHL.seg()}</div>
    <button class="btn btn-line" id="chg">Change host code</button><button class="btn btn-line" id="lo">Log out</button></div>
    <div class="card stack"><h2>Charges by source</h2><p class="small muted"><b>ON:</b> Agoda / Airbnb guests pay the refundable deposit and any extra charges (late checkout, extra car…) in their guest link. The room price is still paid on the platform. <b>OFF:</b> nothing is collected here. Direct bookings always pay here.</p>${pol}
      ${(S.otaDep || []).length ? `<div class="note warn small stack" id="otadep"><b>${S.otaDep.length} Airbnb/Agoda booking${S.otaDep.length > 1 ? 's' : ''} made earlier ${S.otaDep.length > 1 ? 'have' : 'has'} no security deposit yet:</b>
        <span>${S.otaDep.map(b => esc(`${b.guest} · ${b.ref} · in ${d(b.checkin_date)}`)).join('<br>')}</span>
        <button class="btn btn-primary btn-sm" type="button" id="otadep-go">Add ${rm(S.otaDep[0].amount_sen)} deposit to ${S.otaDep.length > 1 ? 'all ' + S.otaDep.length : 'it'}</button>
        <span class="small">Due before check-in. Each guest sees it in their link and gets an updated invoice.</span></div>` : ''}</div>
    <div class="card stack"><h2>🧾 Past stays</h2><p class="small muted">Stays that have ended: add the cleaning, laundry and other costs, plus anything still missing (booking value, WhatsApp number). Fills your reports.</p>
      <button class="btn btn-line" id="psopen">Fill past stays</button></div>
    <div class="card stack"><h2>⭐ Guest ratings</h2><p class="small muted">Stars, what guests liked or want improved, and which reviews may be shown on the SafeHauss site (only with the guest's permission).</p>
      <button class="btn btn-line" id="rvopen">Open ratings</button></div>
    <div class="card stack"><h2>Properties</h2>${S.units.map(u => `<div class="money-line"><span>${esc(u.property)} · ${esc(u.name)}</span><span class="muted small">max ${u.max_guests}</span></div>`).join('')}</div>
    <div class="card stack"><h2>💬 WhatsApp quick replies</h2><p class="small muted">Ready messages for enquiries before a booking exists (rules, deposit, reply OKAY), plus welcome, rules and parking. English or BM. Copy, or open WhatsApp and pick the chat.</p>
      <button class="btn btn-line" data-qr="kajang2">Kajang 2</button><button class="btn btn-line" data-qr="suterabay">Sutera Bay KK</button></div>
    <div class="card stack"><h2>Payment details shown to guests</h2><p class="small muted">Shown only to guests with an amount due. ${S.staging ? '<b>Staging:</b> use DEMO details and a DEMO QR image only.' : ''}</p>
      <button class="btn btn-line" data-recv="kajang2">Kajang 2</button><button class="btn btn-line" data-recv="suterabay">Sutera Bay KK</button></div>
    <div class="card stack"><h2>Access codes</h2><p class="small muted">Stored encrypted. Released to the guest only when arrival + rules are done, nothing is owed, and from 12:00 PM on check-in day. Changing a code here does not change the physical lock.</p>
      <button class="btn btn-line" data-sec="kajang2">Kajang 2</button><button class="btn btn-line" data-sec="suterabay">Sutera Bay KK</button></div>
    <div class="card stack"><h2>Import past bookings</h2><p class="small muted">Key in old orders in a spreadsheet, save as CSV, then upload. Past orders are saved for records and reports only — no payments, deposits or documents are created. Check the preview before importing.</p>
      <a class="btn btn-line" href="csv/past-bookings.csv" download>Download CSV template</a>
      <label class="f">CSV file<input type="file" id="impf" accept=".csv,text/csv"></label><div id="impr" class="stack small"></div>
      <div class="row wrap gap"><button class="btn btn-line" id="imp-pre">Preview</button><button class="btn btn-primary hidden" id="imp-go">Import</button></div></div>
    ${S.staging ? `<div class="card stack golive"><h2>🚀 Go live</h2><p class="small">When your phone tests are done: makes a backup of the database, clears the test data (optional), and turns STAGING off. After this, documents carry <b>Superteam World Sdn. Bhd.</b> and the demo labels are gone. This cannot be undone from the app.</p>
      <button class="btn btn-primary" id="golive">Go live…</button></div>` : '<div class="card"><h2>✅ Live</h2><p class="small muted">SafeHauss ONE is live. Documents carry the real issuer.</p></div>'}</div>`);
  const impFile = async () => { const x = document.getElementById('impf').files[0]; if (!x) throw new Error('Choose the CSV file first'); return x.text(); };
  const impShow = (r) => { document.getElementById('impr').innerHTML = `<div class="note ${r.failed ? 'warn' : 'ok'}">${r.dry_run ? 'Preview' : 'Imported'}: ${r.ok} OK${r.failed ? ` · ${r.failed} with problems (fix and upload again)` : ''}</div>`
    + r.results.map(x => `<div class="money-line"><span>Line ${x.line} · ${esc(x.guest || '')} ${x.dates ? '· ' + esc(x.dates) : ''}</span><span>${x.ok ? (x.ref ? esc(x.ref) : '✔') : '<span class="pill bad">' + esc(x.error) + '</span>'}</span></div>`).join('');
    document.getElementById('imp-go').classList.toggle('hidden', !r.dry_run || !r.ok); };
  const ipre = document.getElementById('imp-pre'), igo = document.getElementById('imp-go');
  ipre.onclick = () => busy(ipre, async () => { try { impShow(await api('POST', '/api/host/bookings/import', { csv: await impFile(), dry_run: true })); } catch (e) { toast(e.message, true); } });
  igo.onclick = () => busy(igo, async () => { try { const r = await api('POST', '/api/host/bookings/import', { csv: await impFile() }); impShow(r); toast(`Imported ${r.ok} booking(s)`); if (r.ok) document.getElementById('impr').insertAdjacentHTML('beforeend', '<button class="btn btn-primary btn-sm" type="button" id="imp-ps">🧾 Add costs for these stays</button>'), document.getElementById('imp-ps').onclick = () => pastSheet(); } catch (e) { toast(e.message, true); } });
  const gl = document.getElementById('golive'); if (gl) gl.onclick = goLiveForm;
  document.getElementById('rvopen').onclick = reviewsSheet;
  document.getElementById('psopen').onclick = () => pastSheet();
  document.querySelectorAll('[data-recv]').forEach(b => b.onclick = () => receivingForm(b.dataset.recv));
  document.querySelectorAll('[data-qr]').forEach(b => b.onclick = () => quickSheet(b.dataset.qr));
  document.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => secretsForm(b.dataset.sec));
  document.getElementById('chg').onclick = codeForm;
  SHL.wire(app);
  const od = document.getElementById('otadep-go');
  if (od) od.onclick = () => busy(od, async () => { try { const r = await api('POST', '/api/host/ota-deposits'); toast(`Deposit added to ${r.added} booking${r.added === 1 ? '' : 's'}`); await loadUnits(); moreView(); } catch (e) { toast(e.message, true); } });
  document.querySelectorAll('[data-pol]').forEach(cb => cb.onchange = async () => {
    try { const r = await api('POST', '/api/host/policies/' + cb.dataset.pol, { allow: cb.checked }); S.policies = r.policies; loadUnits().then(() => moreView()).catch(() => {}); cb.parentElement.querySelector('b').textContent = cb.checked ? 'ON' : 'OFF';
      toast(cb.checked ? 'ON — deposit and extra charges are collected in the guest link' : 'OFF — nothing collected in the guest link'); }
    catch (e) { cb.checked = !cb.checked; toast(e.message, true); }
  });
  document.getElementById('lo').onclick = async () => { await api('POST', '/api/host/logout').catch(() => {}); S.user = null; SH.csrf = null; loginView(); };
}

// WhatsApp Business quick replies (js/wa.js QUICK): generic, no guest details. You pick the chat and press send.
function quickSheet(prop) {
  const items = window.SHWA.QUICK.filter(q => q.prop === prop);
  const body = () => `<div class="stack" id="qrc">${walHtml('q')}${['before', 'after'].map(st => `<p class="small muted"><b>${st === 'before' ? 'Before booking' : 'After confirmation'}</b></p>` + items.filter(q => q.stage === st).map(q => { const text = q.make(WAL);
    return `<details class="acc" data-qk="${esc(q.id)}"><summary><b class="grow">${esc(q.label)}</b><span class="small muted">/${esc(q.id)}${WAL === 'en' ? '-en' : ''}</span>${icon('chev')}</summary><div class="stack"><div class="share-box">${esc(text)}</div>
      <div class="grid2"><a class="btn btn-wa" href="https://wa.me/?text=${esc(encodeURIComponent(text))}" target="_blank" rel="noopener noreferrer">${icon('wa')} WhatsApp</a><button class="btn btn-soft" type="button" data-qc="${esc(q.id)}">Copy message</button></div></div></details>`; }).join('')).join('')}
    <p class="small muted">Reply “OKAY” means the guest agrees to the rules and deposit terms — it is not a payment or a confirmed booking. Airbnb / Agoda: follow the platform’s payment and deposit rules. Parking rates follow building management and may change.</p></div>`;
  const sh = sheet(`Quick replies · ${prop === 'kajang2' ? 'Kajang 2' : 'Sutera Bay'}`, body());
  const wire = () => { const c = sh.el.querySelector('#qrc');
    c.querySelectorAll('[data-qc]').forEach(x => x.onclick = async () => { const q = items.find(i => i.id === x.dataset.qc); toast(await copy(q.make(WAL)) ? 'Copied' : 'Copy failed'); });
    wireWal(c, () => { const open = [...c.querySelectorAll('details[open]')].map(x => x.dataset.qk); c.outerHTML = body(); const n = sh.el.querySelector('#qrc'); open.forEach(k => { const x = n.querySelector(`details[data-qk="${k}"]`); if (x) x.open = true; }); wire(); }); };
  wire();
}
function goLiveForm() {
  formSheet('Go live', `<p class="small">A backup copy of the database is saved first (Drive › 99 Backups &amp; Previous Versions).</p>
    <label class="check"><input type="checkbox" name="clear_test_data" checked> Clear test data — all test bookings, guests, payments, documents, expenses and settlements. Keeps properties, settings, access codes, payment details, owners, host, agreements and monthly bills.</label>
    <label class="f">Your host code<input name="code" type="password" required autocomplete="current-password"></label>
    <label class="f">Type GO LIVE to confirm<input name="confirm" required autocomplete="off"></label>`, 'Go live now',
    (f) => { const x = val(f); return api('POST', '/api/host/go-live', { ...x, clear_test_data: !!x.clear_test_data }); },
    (r) => { S.staging = false; toast('Live! Backup: ' + r.backup); location.reload(); });
}

function codeForm() {
  const sh = sheet('Change host code', `<form id="cf" class="stack">
    <label class="f">Current host code<input name="current" type="password" required autocomplete="current-password"></label>
    <label class="f">New host code (min 8 characters)<input name="code" type="password" minlength="8" required autocomplete="new-password"></label>
    <label class="f">Type the new code again<input name="code2" type="password" minlength="8" required autocomplete="new-password"></label>
    <p class="small muted">Other devices will be signed out. Guests and housekeeping do not use this code.</p>
    <div class="err hidden" id="cerr" role="alert"></div><button class="btn btn-primary" type="submit">Save new code</button></form>`);
  const f = sh.el.querySelector('#cf');
  f.onsubmit = (ev) => { ev.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    const v = { current: f.current.value, code: f.code.value };
    const er = f.querySelector('#cerr');
    if (v.code !== f.code2.value) { er.textContent = 'The two new codes do not match'; er.classList.remove('hidden'); return; }
    try { await api('POST', '/api/host/code', v); sh.close(); toast('Host code changed'); }
    catch (e) { er.textContent = e.message; er.classList.remove('hidden'); }
  }); };
}

// ---------- sheet helper ----------
function sheet(title, html, onClose) {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t"><div class="sheet-head"><h2 id="sh-t">${esc(title)}</h2><button class="x" aria-label="Close">×</button></div><div class="sh-body">${html}</div></div>`;
  const last = document.activeElement;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); if (last && last.focus) last.focus(); onClose && onClose(); if (S.dirty && !document.querySelector('.sheet-bg')) { S.dirty = false; rerender(); } };
  const key = (e) => { if (e.key === 'Escape') close(); };
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  bg.querySelector('.x').onclick = close;
  document.addEventListener('keydown', key);
  document.body.appendChild(bg);
  const f = bg.querySelector('input, select, button:not(.x)'); (f || bg.querySelector('.x')).focus();
  return { el: bg.querySelector('.sh-body'), close, setTitle: (x) => { bg.querySelector('#sh-t').textContent = x; } };
}
const refresh = () => rerender(); // redraw the screen behind; waits until open sheets close

// ---------- New booking: ONE form, source last ----------
function bookingForm(pre = {}) {
  const today = SH.todayMyt(); const ci = pre.date || today;
  const units = S.units;
  const NBS = ['Room & dates', 'Guest & source', 'Price & check'];
  const html = `<form id="bf" class="stack nb" novalidate>
    <div class="nb-head"><span class="nb-n" id="nbn">Step 1 of 3</span><b class="nb-t" id="nbt">${NBS[0]}</b><div class="nb-bar" aria-hidden="true">${NBS.map((x, i) => `<i data-nbb="${i}"></i>`).join('')}</div></div>
    <div class="nb-s stack" data-nbs="0">
    <div class="form-sec"><fieldset class="fs"><legend>Where</legend><div class="seg" role="radiogroup">${units.map((u, i) => `<label><input type="radio" name="unit_id" value="${esc(u.id)}" ${(pre.unit ? u.id === pre.unit : i === 0) ? 'checked' : ''}><span>${esc(unitShort[u.id] || u.name)}</span></label>`).join('')}</div></fieldset></div>
    <div class="form-sec stack"><fieldset class="fs"><legend>When</legend>
      <div class="grid2"><label class="f">Check-in<input type="date" name="checkin_date" value="${ci}" min="${SH.addDays(today, -60)}" required></label>
      <label class="f">Check-out<input type="date" name="checkout_date" value="${SH.addDays(ci, 1)}" required></label>
      <label class="f">Check-in time<input type="time" name="checkin_time" value="15:00" step="900"></label>
      <label class="f">Check-out time<input type="time" name="checkout_time" value="11:00" step="900"></label></div>
      <div class="grid2"><label class="f">Guests<input type="number" name="pax" value="2" min="1" max="7" inputmode="numeric" required></label><div class="small muted" id="nights"></div></div></fieldset></div></div>
    <div class="nb-s stack" data-nbs="1" hidden>
    <div class="form-sec stack"><fieldset class="fs"><legend>Guest</legend>
      <label class="f">Name<input name="guest_name" autocomplete="off" required></label>
      <div class="grid2"><label class="f">WhatsApp<input name="guest_phone" type="tel" inputmode="tel" placeholder="012-345 6789 or +44…" required></label>
      <label class="f">Email <span class="opt">(optional)</span><input name="guest_email" type="email" inputmode="email"></label></div></fieldset></div>
    <div class="form-sec stack"><fieldset class="fs"><legend>Source</legend><div class="seg" role="radiogroup">
      <label><input type="radio" name="source" value="direct" checked><span>Direct</span></label><label><input type="radio" name="source" value="agoda"><span>Agoda</span></label><label><input type="radio" name="source" value="airbnb"><span>Airbnb</span></label></div>
      <label class="f hidden" id="pref">Platform reference <span class="opt">(optional)</span><input name="platform_ref" autocomplete="off"></label>
      <label class="f">Remarks <span class="opt">(internal, optional)</span><input name="remarks" autocomplete="off"></label></fieldset></div>
    </div>
    <div class="nb-s stack" data-nbs="2" hidden>
    <div class="card nb-rev" id="nbrev"></div>
    <div class="form-sec stack"><fieldset class="fs"><legend>Money</legend>
      <div class="grid2"><label class="f">Booking value (RM)<input name="internal_value" inputmode="decimal" placeholder="0.00"></label>
      <label class="f">Refundable deposit (RM)<input name="deposit" inputmode="decimal" value="100"></label></div>
      <div id="extras" class="stack"></div><button type="button" class="btn btn-soft btn-sm" id="addx">${icon('plus')} Add extra charge</button></fieldset></div>
    <div class="card stack" id="sum" aria-live="polite"></div>
    <div id="berr" class="err hidden" role="alert"></div></div>
    <div class="nb-nav"><button type="button" class="btn btn-line" id="nbp">‹ Back</button><button type="button" class="btn btn-primary" id="nbx">Next ›</button><button class="btn btn-primary" type="submit" hidden>Create booking</button></div></form>`;
  const sh = sheet('New booking', html);
  const f = sh.el.querySelector('#bf');
  const idem = 'bk-' + uid();
  const val = (n) => (f.elements[n] && f.elements[n].value || '').trim();
  const sen = (v) => { const s = String(v || '').replace(/,/g, '').trim(); return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : 0; };
  const addExtra = () => {
    const row = document.createElement('div'); row.className = 'extra-row';
    row.innerHTML = `<label class="f">Extra<input data-x="d" placeholder="e.g. Early check-in"></label><label class="f">RM<input data-x="a" inputmode="decimal"></label><button type="button" class="x" aria-label="Remove extra">×</button>`;
    row.querySelector('button').onclick = () => { row.remove(); summary(); };
    row.querySelectorAll('input').forEach(i => i.oninput = summary);
    sh.el.querySelector('#extras').appendChild(row); row.querySelector('input').focus();
  };
  sh.el.querySelector('#addx').onclick = addExtra;
  const extras = () => [...sh.el.querySelectorAll('.extra-row')].map(r => ({ description: r.querySelector('[data-x=d]').value.trim(), amount: r.querySelector('[data-x=a]').value.trim() })).filter(x => x.description || x.amount);
  function summary() {
    const unit = units.find(u => u.id === val('unit_id'));
    const src = f.elements.source.value;
    sh.el.querySelector('#pref').classList.toggle('hidden', src === 'direct');
    f.elements.pax.max = unit.max_guests;
    const n = SH.nights(val('checkin_date'), val('checkout_date'));
    sh.el.querySelector('#nights').textContent = n > 0 ? `${n} night${n > 1 ? 's' : ''} · max ${unit.max_guests} guests` : 'Check-out must be after check-in';
    // Suggested direct rate for Kajang 2 (owner decision 25 Dec 2026): RM180 Sun–Thu nights, RM190 Fri & Sat nights.
    const iv = f.elements.internal_value; iv.placeholder = '0.00';
    if (unit.id === 'kj-entire' && n > 0) { let t = 0; for (let i = 0; i < n; i++) { const wd = new Date(SH.addDays(val('checkin_date'), i) + 'T00:00:00Z').getUTCDay(); t += wd === 5 || wd === 6 ? 190 : 180; } iv.placeholder = `Suggested ${t.toFixed(2)}`; }
    const pol = S.policies.find(p => p.property_id === unit.property_id && p.source === src);
    const lines = [];
    if (src === 'direct') { if (sen(val('internal_value'))) lines.push(['Accommodation', sen(val('internal_value'))]); }
    const allowed = src === 'direct' || (pol && pol.allow_offplatform);
    if (allowed) { if (sen(val('deposit'))) lines.push(['Refundable deposit', sen(val('deposit'))]); extras().forEach(x => sen(x.amount) && lines.push([x.description || 'Extra', sen(x.amount)])); }
    const total = lines.reduce((s, l) => s + l[1], 0);
    const revHtml = `<div class="nb-r"><span>🏠</span><b>${esc(unitShort[unit.id] || unit.name)}</b><button type="button" class="nb-e" data-nbgo="0">Edit</button></div>
      <div class="nb-r"><span>📅</span><b>${n > 0 ? esc(d(val('checkin_date'), { weekday: 'short', day: 'numeric', month: 'short' })) + ' → ' + esc(d(val('checkout_date'), { weekday: 'short', day: 'numeric', month: 'short' })) + ` · ${n}n · ${esc(val('pax'))} pax` : '—'}</b></div>
      <div class="nb-r"><span>👤</span><b>${esc(val('guest_name') || '—')} · ${esc(val('guest_phone') || '—')}</b><button type="button" class="nb-e" data-nbgo="1">Edit</button></div>
      <div class="nb-r"><span>🔗</span><b>${esc(SRC[src] || src)}${src !== 'direct' && val('platform_ref') ? ' · ' + esc(val('platform_ref')) : ''}</b></div>`;
    const rev = sh.el.querySelector('#nbrev'); if (rev._h !== revHtml) { rev.innerHTML = revHtml; rev._h = revHtml; } // redraw only on change, so a tap on Edit is never lost
    sh.el.querySelector('#sum').innerHTML = `<h3>Guest pays host directly</h3>${lines.map(l => `<div class="money-line"><span>${esc(l[0])}</span><span class="mono">${rm(l[1])}</span></div>`).join('')}
      <div class="money-line total"><span>Total</span><span class="mono">${rm(total)}</span></div>
      ${src !== 'direct' ? `<p class="small muted">Room price is paid on ${esc(SRC[src])}${allowed ? '; the guest pays the deposit and any extras here' : ''}. The ${esc(SRC[src])} booking value stays internal — the guest never sees it.</p>` : ''}
      ${!allowed ? `<div class="note warn small">Off-platform charges for ${esc(SRC[src])} are switched OFF in More. Deposit and extras will not be charged; the guest sees RM0.${extras().length ? ' Remove the extra charges to continue.' : ''}</div>` : ''}`;
  }
  f.addEventListener('input', summary); f.addEventListener('change', summary); summary();
  let nb = 0; const nbS = [...f.querySelectorAll('[data-nbs]')];
  const nbGo = (k) => { nb = k; nbS.forEach((x, i) => { x.hidden = i !== k; });
    sh.el.querySelector('#nbn').textContent = `Step ${k + 1} of 3`; sh.el.querySelector('#nbt').textContent = NBS[k];
    f.querySelectorAll('[data-nbb]').forEach((x, i) => x.classList.toggle('on', i <= k));
    sh.el.querySelector('#nbp').hidden = k === 0; sh.el.querySelector('#nbx').hidden = k === 2; f.querySelector('[type=submit]').hidden = k !== 2;
    sh.el.scrollTop = 0; const first = nbS[k].querySelector('input:not([type=radio]):not([type=hidden])'); if (first && k > 0) first.focus({ preventScroll: true }); };
  const nbOk = () => { const bad = [...nbS[nb].querySelectorAll('input[required]')].find(x => !x.checkValidity());
    if (bad) { bad.reportValidity(); bad.focus(); return false; }
    if (nb === 0 && !(SH.nights(val('checkin_date'), val('checkout_date')) > 0)) { f.elements.checkout_date.focus(); toast('Check-out must be after check-in', true); return false; }
    return true; };
  sh.el.querySelector('#nbx').onclick = () => { if (nbOk()) nbGo(nb + 1); };
  sh.el.querySelector('#nbp').onclick = () => nbGo(nb - 1);
  sh.el.querySelector('#nbrev').onclick = (e) => { const x = e.target.closest('[data-nbgo]'); if (x) nbGo(+x.dataset.nbgo); };
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && nb < 2 && e.target.tagName === 'INPUT') { e.preventDefault(); sh.el.querySelector('#nbx').click(); } });
  nbGo(0);
  f.onsubmit = (ev) => {
    ev.preventDefault();
    const err = sh.el.querySelector('#berr'); err.classList.add('hidden');
    const unit = units.find(u => u.id === val('unit_id'));
    const src = f.elements.source.value;
    const pol = S.policies.find(p => p.property_id === unit.property_id && p.source === src);
    const allowed = src === 'direct' || (pol && pol.allow_offplatform);
    const body = { unit_id: val('unit_id'), checkin_date: val('checkin_date'), checkout_date: val('checkout_date'), checkin_time: val('checkin_time'), checkout_time: val('checkout_time'),
      pax: Number(val('pax')), guest_name: val('guest_name'), guest_phone: val('guest_phone'), guest_email: val('guest_email') || undefined,
      internal_value: val('internal_value') || '0', deposit: allowed ? (val('deposit') || '0') : '0', extras: allowed ? extras() : [], source: src,
      platform_ref: src !== 'direct' ? val('platform_ref') || undefined : undefined, remarks: val('remarks') || undefined };
    busy(f.querySelector('[type=submit]'), async () => {
      try {
        const r = await api('POST', '/api/host/bookings', body, { idem });
        sh.setTitle('Booking created');
        sh.el.innerHTML = createdHtml(r);
        wireShare(sh.el, r.share);
        sh.el.querySelector('#done').onclick = () => { sh.close(); refresh(); };
      } catch (e) { if (handle401(e)) { sh.close(); return; } err.textContent = e.message; err.classList.remove('hidden'); err.scrollIntoView({ block: 'nearest' }); if (/available|taken|date/i.test(e.message)) toast('Tap Edit next to the room or dates to change them'); }
    });
  };
}
function createdHtml(r) {
  return `<div class="stack"><div class="note ok"><b>${esc(r.ref)}</b> · ${esc(r.guest.name)} · ${esc(unitShort[r.unit_id] || r.unit)} · ${esc(d(r.checkin_date))} → ${esc(d(r.checkout_date))}
    ${r.money.due_sen ? ` · guest pays ${rm(r.money.due_sen)}` : ' · nothing to pay host'}${r.invoice ? ` · invoice ${esc(r.invoice)}` : ''}</div>
    ${shareHtml(r.share)}<button class="btn btn-line btn-block" id="done">Done</button></div>`;
}
// Manual WhatsApp to the guest (owner-approved copy in js/wa.js), English or Bahasa Malaysia. You press send.
let WAL = 'en';
const walHtml = (id) => `<div class="row between"><span class="small muted">Message language</span><div class="lang" role="group" aria-label="Message language" data-walg="${esc(id)}"><button type="button" data-wal="en" aria-pressed="${WAL === 'en'}">EN</button><button type="button" data-wal="ms" aria-pressed="${WAL === 'ms'}">BM</button></div></div>`;
function wireWal(root, redraw) { root.querySelectorAll('[data-wal]').forEach(x => x.onclick = () => { WAL = x.dataset.wal; redraw(); }); }
function guestMsgs(b) {
  const W = window.SHWA, link = (b.share && b.share.link) || '(stay link)', today = SH.todayMyt(), out = [];
  const dep = (b.money.charges || []).find(c => c.kind === 'deposit');
  const o = { name: b.guest.name, property: b.property, unit: b.unit, property_id: b.property_id, checkin_date: b.checkin_date, checkout_date: b.checkout_date,
    checkin_time: b.checkin_time, checkout_time: b.checkout_time, link, deposit_sen: dep ? dep.amount_sen : 0, deposit: !!dep };
  const live = b.status.booking === 'confirmed' && b.status.guest !== 'checked_out';
  if (live && today <= b.checkin_date) out.push(['rules', '📖 Before accepting — house rules & deposit, ask to reply OKAY', W.agreeFor(o, WAL)]);
  if (live && today <= b.checkin_date && b.money.due_sen === 0) out.push(['conf', '🎉 Reservation confirmed — warm welcome', W.welcomeFor(o, WAL)]);
  if (live) out.push(['hr', '🏡 House rules & deposit (reference)', W.rulesFor(o, WAL)]);
  if (live && today <= b.checkin_date) out.push(['park', b.property_id === 'kajang2' ? '🚗 Parking & vehicle registration' : '🚗 Parking information', W.parkingFor(o, WAL)]);
  if (live && today === b.checkin_date) out.push(['welcome', '☀️ Check-in day welcome', W.welcome(o, WAL)]);
  if (live) out.push(['co', '🧳 Checkout reminder', W.checkout(o, WAL)]);
  const r = b.refund;
  if (r && r.refunded_sen > 0) {
    const last = (r.attempts || []).filter(a => a.status === 'transferred').slice(-1)[0];
    out.push(['rf', '💸 Refund transferred', W.refund({ ...o, refunded_sen: r.refunded_sen, deposit_sen: r.received_sen || (dep ? dep.amount_sen : 0), deductions: r.deductions || [], bank_ref: last && last.bank_ref }, WAL)]);
  }
  return out;
}
// The one message that fits the stay right now (shown first and open); the rest stay one tap away.
function suggestedMsg(b, keys) {
  const today = SH.todayMyt(), days = SH.nights(today, b.checkin_date), has = (k) => keys.includes(k);
  if (b.status.guest === 'checked_out') return has('rf') ? 'rf' : null;
  if (today >= b.checkout_date || (b.status.guest === 'checked_in' && SH.nights(today, b.checkout_date) <= 1)) return has('co') ? 'co' : null;
  if (today <= b.checkin_date && b.money.due_sen > 0) return has('rules') ? 'rules' : null;
  if (today === b.checkin_date) return has('welcome') ? 'welcome' : null;
  if (today < b.checkin_date) { if (days <= 2) return has('park') ? 'park' : null; return has('conf') ? 'conf' : null; }
  return null;
}
function guestMsgHtml(b) {
  const ph = String(b.guest.phone || '').replace(/\D/g, ''); let m = guestMsgs(b);
  if (!m.length) return '';
  const sk = suggestedMsg(b, m.map(x => x[0]));
  if (sk) m = [...m.filter(x => x[0] === sk), ...m.filter(x => x[0] !== sk)];
  return `<div class="card stack" id="gmc"><h3>💬 WhatsApp the guest</h3>${walHtml('g')}${m.map(([k, label, text]) => `<details class="acc ${k === sk ? 'acc-sug' : ''}" data-gmk="${esc(k)}" ${k === sk ? 'open' : ''}><summary><b class="grow">${k === sk ? '<span class="sug">⭐ Suggested now</span>' : ''}${esc(label)}</b>${icon('chev')}</summary><div class="stack">
    <div class="share-box">${esc(text)}</div><div class="grid2">${ph ? `<a class="btn btn-wa" href="https://wa.me/${esc(ph)}?text=${esc(encodeURIComponent(text))}" target="_blank" rel="noopener noreferrer">${icon('wa')} WhatsApp</a>` : '<span></span>'}<button class="btn btn-soft" type="button" data-gmc="${esc(k)}">Copy message</button></div></div></details>`).join('')}
    <p class="small muted">WhatsApp opens with the message ready; you press send yourself.</p></div>`;
}
function wireGuestMsgs(root, b) {
  const card = root.querySelector('#gmc'); if (!card) return;
  card.querySelectorAll('[data-gmc]').forEach(x => x.onclick = async () => { const m = guestMsgs(b).find(g => g[0] === x.dataset.gmc); toast(m && await copy(m[2]) ? 'Copied' : 'Copy failed', !m); });
  wireWal(card, () => redrawWa(root));
}
// One language for every message on the booking screen: redraw both boxes after a switch.
function redrawWa(root) {
  const b = root._b, card = root.querySelector('#gmc'), shc = root.querySelector('#shc');
  if (card && b) { const open = [...card.querySelectorAll('details[open]')].map(x => x.dataset.gmk); card.outerHTML = guestMsgHtml(b);
    const n = root.querySelector('#gmc'); open.forEach(k => { const x = n.querySelector(`details[data-gmk="${k}"]`); if (x) x.open = true; }); wireGuestMsgs(root, b); }
  if (shc && root._s) { shc.outerHTML = shareHtml(root._s); wireShare(root, root._s, true); }
}
const pickLang = (s) => (WAL === 'ms' && s.text_ms ? { text: s.text_ms, whatsapp: s.whatsapp_ms } : { text: s.text, whatsapp: s.whatsapp });
function shareHtml(s) {
  if (!s || !s.link) return '<div class="note warn">Guest link is revoked. Reissue it from the booking.</div>';
  const m = pickLang(s);
  return `<div class="stack" id="shc"><h3>Send to guest</h3>${s.text_ms ? walHtml('s') : ''}<div class="share-box" id="stext">${esc(m.text)}</div>
    <div class="grid2"><a class="btn btn-wa" id="swa" href="${esc(m.whatsapp)}" target="_blank" rel="noopener noreferrer">${icon('wa')} Open WhatsApp</a><button class="btn btn-soft" id="scopy" type="button">Copy message</button></div>
    <button class="btn btn-line btn-block btn-sm" id="slink" type="button">Copy link only</button>
    <p class="small muted">WhatsApp opens with the message ready. Nothing is sent until you press send. Re-sending always uses this same link.</p></div>`;
}
// Save the guest to the phone's contacts: a vCard file. iPhone shows the contact card with "Create New Contact".
function saveContact(b) {
  const e = (x) => String(x || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  // Contact name, easy to find and read: SHCH · Nurziehar Baharum · 26–27 Dec · 3 pax · Airbnb
  const name = String(b.guest.name || 'Guest').trim(), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [, m1, d1] = b.checkin_date.split('-').map(Number), [, m2, d2] = b.checkout_date.split('-').map(Number);
  const dates = m1 === m2 ? `${d1}–${d2} ${M[m2 - 1]}` : `${d1} ${M[m1 - 1]}–${d2} ${M[m2 - 1]}`;
  const KKU = { 'kk-room1': 'Room 1', 'kk-room2': 'Room 2', 'kk-entire': 'Entire' };
  const place = b.property_id === 'kajang2' ? 'SHCH' : `SHKK ${KKU[b.unit_id] || ''}`.trim();
  const label = [place, name, dates, `${b.pax} pax`, SRC[b.source] || b.source].join(' · ');
  const vcf = ['BEGIN:VCARD', 'VERSION:3.0', `N:;${e(label)};;;`, `FN:${e(label)}`, `ORG:SafeHauss guest`, `TEL;TYPE=CELL:${e(b.guest.phone)}`,
    `NOTE:${e(`${name} · ${b.ref}${b.platform_ref ? ' · ' + b.platform_ref : ''} · ${b.unit} · ${b.checkin_date} → ${b.checkout_date}`)}`, 'END:VCARD', ''].join('\r\n');
  const file = label.replace(/–/g, '-').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'guest';
  const url = URL.createObjectURL(new Blob([vcf], { type: 'text/vcard;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = file + '.vcf'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('Contact card opened — tap “Create New Contact” to save');
}
function wireShare(root, s) {
  if (!s || !s.link) return;
  root.querySelector('#scopy').onclick = async () => toast(await copy(pickLang(s).text) ? 'Message copied' : 'Copy failed', false);
  root.querySelector('#slink').onclick = async () => toast(await copy(s.link) ? 'Link copied' : 'Copy failed', false);
  root._s = s; const c = root.querySelector('#shc'); if (c) wireWal(c, () => redrawWa(root));
}
async function shareSheet(id) {
  const sh = sheet('Send link', LOADING);
  try { const s = await api('GET', `/api/host/bookings/${id}/share`); sh.el.innerHTML = shareHtml(s); wireShare(sh.el, s); }
  catch (e) { sh.close(); if (!handle401(e)) toast(e.message, true); }
}

// ---------- Booking detail ----------
const pillCls = { checked_out: 'info', transferred: 'ok', zero: 'ok', awaiting_inspection: 'info', awaiting_details: 'warn', under_review: 'warn', ready: 'warn', failed: 'bad', disputed: 'bad', released: 'ok', authorized: 'info', paid: 'ok', not_required: 'ok', unpaid: 'warn', partial: 'warn', overpaid: 'info', confirmed: 'ok', cancelled: 'bad', no_show: 'bad', revoked: 'bad', pending: '', preparing: '' };
// One plain status for the booking screen: whose turn it is and why (same colours as Today).
// The guest's own page, opened read-only (?preview=1): nothing the host taps there is sent.
const previewLink = (link) => { try { const u = new URL(link, location.href); u.searchParams.set('preview', '1'); return u.toString(); } catch (e) { return link; } };
function bookingStatus(b) {
  const st = b.status, me = [], them = [];
  if (st.booking !== 'confirmed') return `<div class="bstat"><span class="pill ${pillCls[st.booking] || ''}">${esc(st.booking.replace(/_/g, ' '))}</span></div>`;
  if ((b.time_requests || []).some(r => r.status === 'pending')) me.push('answer the time request');
  if ((b.proofs || []).some(p => ['pending', 'under_review', 'duplicate_hold'].includes(p.status))) me.push('check the payment proof');
  if (b.property_id === 'kajang2' && b.arrival && b.arrival.transport === 'car' && !b.visitor_qr && st.guest !== 'checked_out') me.push('upload the overnight parking form');
  if (st.guest === 'checked_out') {
    if (['pending', 'in_progress'].includes(st.inspection)) me.push('get the unit inspected');
    else if (['awaiting_inspection', 'disputed'].includes(st.refund)) me.push('inspect & decide the refund');
    else if (['under_review', 'ready', 'failed'].includes(st.refund)) me.push(st.refund === 'under_review' ? 'verify the refund recipient' : 'transfer the refund');
    if (st.refund === 'awaiting_details') them.push('give refund details');
  } else {
    if (!b.arrival) them.push('fill in arrival details');
    if (b.money.due_sen > 0) them.push('pay ' + rm(b.money.due_sen));
  }
  const k = me.length ? 'host' : them.length ? 'guest' : 'ok';
  const txt = me.length ? 'You need to ' + me.join(', ') + '.' : them.length ? 'Guest still needs to ' + them.join(' and ') + '.' : st.guest === 'checked_out' ? 'Stay closed — nothing left to do.' : st.guest === 'checked_in' ? 'Guest is staying — nothing needed.' : 'Booked, paid and ready.';
  return `<div class="bstat bstat-${k}">${tierChip(k)}<span>${esc(txt)}</span></div>`;
}
async function bookingDetail(id) {
  const sh = sheet('Booking', LOADING);
  let b; try { b = await api('GET', '/api/host/bookings/' + id); } catch (e) { sh.close(); if (!handle401(e)) toast(e.message, true); return; }
  if (!document.body.contains(sh.el)) return; // closed while loading
  const st = b.status;
  const out = st.guest === 'checked_out';
  // the technical states, kept one tap away; refund only matters once the guest has left
  const raw = [['Booking', st.booking], ['Payment', st.payment], ['Guest', st.guest], ['Access', st.access], ...(st.refund && out ? [['Refund', st.refund]] : [])]
    .map(([k, v]) => `<span class="pill ${pillCls[v] || ''}">${k}: ${esc(String(v).replace(/_/g, ' '))}</span>`).join(' ');
  const pills = `${bookingStatus(b)}<details class="more st-more"><summary>Status details</summary><div class="row">${raw}</div></details>`;
  const lines = b.money.charges.map(c => `<div class="money-line"><span>${esc(c.description)}${c.kind === 'deposit' ? ' <span class="pill info">refundable</span>' : ''}</span><span class="mono">${rm(c.amount_sen)}</span></div>`).join('')
    || '<p class="small muted">No charges payable to host.</p>';
  const active = st.booking === 'confirmed';
  const trs = b.time_requests || [], trPend = trs.filter(r => r.status === 'pending');
  const trHtml = trs.length ? `<div class="card stack ${trPend.length ? 'tr-pend' : ''}"><h3>⏰ Check-in / checkout time requests</h3>
      ${trs.map(r => `<div class="money-line"><span>${esc(TR_KIND[r.kind])} <b>${esc(t(r.time))}</b>${r.fee_sen ? ' · ' + rm(r.fee_sen) : ''}${r.collect === 'platform' ? ' (via platform)' : ''}</span>
        ${r.status === 'pending' ? `<button class="btn btn-primary btn-sm" data-treq="${esc(r.id)}">Approve / decline</button>` : `<span class="pill ${r.status === 'approved' ? 'ok' : ''}">${esc(r.status)}</span>`}</div>`).join('')}
      ${trPend.length ? '<p class="small muted">Waiting for your answer. The guest sees it straight away; then reply on WhatsApp.</p>' : ''}</div>` : '';
  // the booking follows the same 4 stages as the guest's link; open on the stage the stay is in now
  const proofWait = (b.proofs || []).some(p => ['pending', 'under_review', 'duplicate_hold'].includes(p.status));
  const formWait = b.property_id === 'kajang2' && b.arrival && b.arrival.transport === 'car' && !b.visitor_qr && st.guest !== 'checked_out' && st.booking === 'confirmed';
  const need = { before: proofWait, arrive: formWait, stay: trPend.length > 0, out: /data-(decide|hk)=|data-rf=/.test(turnSection(b)) && st.guest === 'checked_out' };
  const stg = st.booking !== 'confirmed' || st.guest === 'checked_out' ? 'out' : proofWait ? 'before' : formWait ? 'arrive' : st.guest === 'checked_in' ? 'stay' : SH.todayMyt() >= b.checkin_date ? 'arrive' : 'before';
  const BST = [['before', '1', 'Before'], ['arrive', '2', 'Arrival'], ['stay', '3', 'Stay'], ['out', '4', 'Checkout']];
  const pane = (k, html) => `<div class="bst-p stack" data-bstp="${k}" ${k === stg ? '' : 'hidden'}>${html || '<div class="card empty small">Nothing here for this stay.</div>'}</div>`;
  sh.setTitle(`${b.guest.name} · ${b.ref}`); sh.el.innerHTML = `<div class="stack">
    <div class="bstat-wrap">${pills}</div>
    ${trPend.length ? trHtml : ''}
    <div class="card stack bk-hero"><div class="grid2"><div><div class="small muted">Room</div><b>${esc(b.unit)}</b></div><div><div class="small muted">Source</div><b class="src">${esc(SRC[b.source])}</b>${b.platform_ref ? ' · ' + esc(b.platform_ref) : ''}</div>
      <div><div class="small muted">Check-in</div><b>${esc(d(b.checkin_date, { weekday: 'short', day: 'numeric', month: 'short' }))}</b> ${esc(t(b.checkin_time))}</div>
      <div><div class="small muted">Check-out</div><b>${esc(d(b.checkout_date, { weekday: 'short', day: 'numeric', month: 'short' }))}</b> ${esc(t(b.checkout_time))}</div>
      <div><div class="small muted">Guests</div><b>${b.pax}</b></div><div><div class="small muted">WhatsApp</div>${b.guest.phone ? `<a href="https://wa.me/${esc(b.guest.phone.slice(1))}" target="_blank" rel="noopener noreferrer">${esc(b.guest.phone)}</a>` : '<span class="muted">No number</span>'}</div></div>
      ${b.guest.phone ? `<div class="grid2"><a class="btn btn-wa" href="https://wa.me/${esc(b.guest.phone.replace(/\D/g, ''))}" target="_blank" rel="noopener noreferrer">${icon('wa')} WhatsApp</a><button class="btn btn-line" type="button" id="vcf">👤 Save contact</button></div>` : ''}
      ${b.share && b.share.link ? `<a class="btn btn-line btn-block btn-sm" id="gpv" href="${esc(previewLink(b.share.link))}" target="_blank" rel="noopener noreferrer">👁 See what the guest sees</a>` : ''}
      ${b.remarks ? `<div class="note info small">${esc(b.remarks)}</div>` : ''}</div>
<div class="card"><h3>Payable to host</h3>${lines}<div class="money-line total"><span>Due now</span><span class="mono">${rm(b.money.due_sen)}</span></div>
      <p class="small muted">Booking value (internal${b.source !== 'direct' ? ', hidden from guest' : ''}): ${rm(b.internal_value_sen)}</p></div>
    ${guestMsgHtml(b)}
    <div class="bst" role="tablist" aria-label="Stay stage">${BST.map(([k, n, l], i) => `<button type="button" role="tab" data-bst="${k}" aria-selected="${k === stg}" class="${k === stg ? 'on' : ''}${i < BST.findIndex(x => x[0] === stg) ? ' dn' : ''}"><i>${n}</i>${l}${need[k] ? '<b class="bst-need" aria-label="needs you"></b>' : ''}</button>`).join('')}</div>
    ${pane('before', `${paySection(b)}${active ? `<div class="card stack">${shareHtml(b.share)}</div>` : ''}${active ? `<details class="card acc"><summary>${icon('edit')}<b class="grow">Edit guest name, phone, dates or room</b>${icon('chev')}</summary><form id="ef" class="stack" novalidate>
      <fieldset class="fs stack ef-g"><legend>Guest</legend><label class="f">Name<input name="guest_name" value="${esc(b.guest.name)}" autocomplete="off" required></label>
      <div class="grid2"><label class="f">WhatsApp<input name="guest_phone" type="tel" inputmode="tel" value="${esc(b.guest.phone)}" ${b.guest.phone ? 'required' : 'placeholder="No number"'}></label>
      <label class="f">Email <span class="opt">(optional)</span><input name="guest_email" type="email" inputmode="email" value="${esc(b.guest.email || '')}"></label></div></fieldset>
      <fieldset class="fs stack"><legend>Dates & room</legend>
      <div class="seg">${S.units.filter(u => u.property_id === b.property_id).map(u => `<label><input type="radio" name="unit_id" value="${esc(u.id)}" ${u.id === b.unit_id ? 'checked' : ''}><span>${esc(unitShort[u.id])}</span></label>`).join('')}</div>
      <div class="grid2"><label class="f">Check-in<input type="date" name="checkin_date" value="${b.checkin_date}"></label><label class="f">Check-out<input type="date" name="checkout_date" value="${b.checkout_date}"></label>
      <label class="f">Check-in time<input type="time" name="checkin_time" value="${b.checkin_time}"></label><label class="f">Check-out time<input type="time" name="checkout_time" value="${b.checkout_time}"></label>
      <label class="f">Guests<input type="number" name="pax" value="${b.pax}" min="1"></label></div></fieldset>
      <div class="err hidden" id="eerr" role="alert"></div><button class="btn btn-primary" type="submit">Save changes</button><p class="small muted">The guest link stays the same.</p></form></details>` : ''}`)}
    ${pane('arrive', arrivalSection(b))}
    ${pane('stay', trPend.length ? '' : trHtml)}
    ${pane('out', turnSection(b))}
    ${active ? `<details class="card acc danger-zone"><summary>${icon('more')}<b class="grow">⚠️ Danger zone</b><span class="small muted">cancel, no-show, link</span>${icon('chev')}</summary><div class="stack">
      <p class="small">These change the booking for good. Each one asks you to confirm first.</p>
      <div class="grid2"><button class="btn btn-line" data-x="revoke">Revoke link</button><button class="btn btn-line" data-x="reissue">Issue new link</button></div>
      ${b.status.guest !== 'checked_out' ? '<button class="btn btn-line" data-x="checkout">Check out manually…</button>' : ''}
      <p class="small muted">Revoke only if the link was shared with the wrong person. The old link stops working.</p>
      <hr class="dz-hr"><div class="grid2"><button class="btn btn-danger" data-x="cancel">Cancel booking…</button><button class="btn btn-danger" data-x="no_show">Mark no-show…</button></div>
      <p class="small muted">Cancel and no-show free the dates. You will be asked to type the booking code ${esc(b.ref)} to confirm.</p></div></details>` : ''}
  </div>`;
  sh.el.querySelectorAll('[data-bst]').forEach(x => x.onclick = () => { const k = x.dataset.bst;
    sh.el.querySelectorAll('[data-bst]').forEach(y => { const on = y === x; y.classList.toggle('on', on); y.setAttribute('aria-selected', String(on)); });
    sh.el.querySelectorAll('[data-bstp]').forEach(p => { p.hidden = p.dataset.bstp !== k; }); });
  sh.el._b = b;
  const vb = sh.el.querySelector('#vcf'); if (vb) vb.onclick = () => saveContact(b);
  wireShare(sh.el, b.share);
  wireGuestMsgs(sh.el, b);
  wireTurn(sh, b);
  sh.el.querySelectorAll('[data-proof]').forEach(x => x.onclick = () => { sh.close(); reviewProof(x.dataset.proof); });
  sh.el.querySelectorAll('[data-treq]').forEach(x => x.onclick = () => { sh.close(); timeSheet(x.dataset.treq); });
  sh.el.querySelectorAll('[data-decide]').forEach(x => x.onclick = () => { sh.close(); decideSheet(x.dataset.decide); });
  sh.el.querySelectorAll('[data-hk]').forEach(x => x.onclick = () => hkSheet(x.dataset.hk));
  sh.el.querySelectorAll('[data-acc]').forEach(x => x.onclick = () => {
    const rel = x.dataset.acc === 'release';
    let reason = 'Released by host';
    if (rel) { if (!confirm((b.property_id === 'kajang2' ? 'Release the access codes?\n\nThe guest sees the codes from 5:00 AM on check-in day, once the RM100 deposit is paid and the arrival form (car plate) is filled.' : 'Release the access codes?\n\nThe guest sees the mailbox PIN and codes from 5:00 AM on check-in day, once the RM100 deposit is paid — the arrival form is not needed.'))) return; }
    else { reason = prompt('Hide access codes from the guest — reason:'); if (!reason) return; }
    busy(x, async () => { try { await api('POST', `/api/host/bookings/${b.id}/access/${x.dataset.acc}`, { reason }); toast(rel ? 'Codes released' : 'Codes hidden'); sh.close(); bookingDetail(b.id); } catch (e) { toast(e.message, true); } });
  });
  const vq = sh.el.querySelector('#vqf');
  if (vq) vq.onsubmit = (ev) => { ev.preventDefault(); busy(vq.querySelector('[type=submit]'), async () => {
    try { const file = await SH.readFile(vq.querySelector('input[type=file]').files[0], 1400); await api('POST', `/api/host/bookings/${b.id}/visitor-qr`, { file, plate: b.arrival && b.arrival.plate }); toast('Parking form saved — guest can see it now'); sh.close(); bookingDetail(b.id); refresh(); }
    catch (e) { toast(e.message, true); } }); };
  const ef = sh.el.querySelector('#ef');
  if (ef) ef.onsubmit = (ev) => {
    ev.preventDefault();
    const all = Object.fromEntries(new FormData(ef));
    const gNew = { guest_name: all.guest_name.trim(), guest_phone: all.guest_phone.trim(), guest_email: all.guest_email.trim() };
    const gChanged = gNew.guest_name !== b.guest.name || gNew.guest_phone !== b.guest.phone || gNew.guest_email !== (b.guest.email || '');
    const stay = { unit_id: all.unit_id, checkin_date: all.checkin_date, checkout_date: all.checkout_date, checkin_time: all.checkin_time, checkout_time: all.checkout_time, pax: Number(all.pax) };
    const sChanged = stay.unit_id !== b.unit_id || stay.checkin_date !== b.checkin_date || stay.checkout_date !== b.checkout_date || stay.checkin_time !== b.checkin_time || stay.checkout_time !== b.checkout_time || stay.pax !== b.pax;
    if (!gChanged && !sChanged) { toast('Nothing changed'); return; }
    busy(ef.querySelector('[type=submit]'), async () => {
      try {
        let v = b.version;
        if (gChanged) v = (await api('POST', `/api/host/bookings/${b.id}/guest`, { ...gNew, version: v })).version;
        if (sChanged) await api('POST', `/api/host/bookings/${b.id}/stay`, { ...stay, version: v });
        toast('Booking updated'); sh.close(); bookingDetail(b.id); refresh(); }
      catch (e) { const el = sh.el.querySelector('#eerr'); el.textContent = e.message; el.classList.remove('hidden'); }
    });
  };
  sh.el.querySelectorAll('[data-x]').forEach(btn => btn.onclick = () => {
    const x = btn.dataset.x;
    if (x === 'checkout') {
      const reason = prompt('Manual checkout — reason (recorded), e.g. guest left without submitting:'); if (!reason) return;
      return busy(btn, async () => { try { await api('POST', `/api/host/bookings/${b.id}/checkout`, { reason }); toast('Checked out · housekeeping created'); sh.close(); bookingDetail(b.id); refresh(); } catch (e) { toast(e.message, true); } });
    }
    if (x === 'cancel' || x === 'no_show') {
      const typed = prompt(`${x === 'cancel' ? 'Cancel this booking' : 'Mark as no-show'}? Its dates become free and the guest link stops working.\n\nType the booking code ${b.ref} to confirm:`);
      if (typed === null) return;
      if (typed.trim().toUpperCase() !== b.ref.toUpperCase()) return toast('Code did not match — nothing changed');
      return busy(btn, async () => { try { await api('POST', `/api/host/bookings/${b.id}/${x}`, { version: b.version }); toast(x === 'cancel' ? 'Booking cancelled' : 'Marked as no-show'); sh.close(); refresh(); } catch (e) { toast(e.message, true); } });
    }
    const q = { cancel: 'Cancel this booking? Its dates become free.', no_show: 'Mark as no-show? Its dates become free.', revoke: 'Revoke the guest link? The guest can no longer open it.', reissue: 'Issue a NEW link? The old link stops working.' }[x];
    if (!confirm(q)) return;
    busy(btn, async () => {
      try {
        if (x === 'cancel' || x === 'no_show') await api('POST', `/api/host/bookings/${b.id}/${x}`, { version: b.version });
        else await api('POST', `/api/host/bookings/${b.id}/link/${x}`, { reason: 'host action' });
        toast('Done'); sh.close(); bookingDetail(b.id); refresh();
      } catch (e) { toast(e.message, true); }
    });
  });
}

// ---------- Payments: sections, review, settings ----------
const ACC = { pending: 'Waiting', authorized: 'Ready at release time', released: 'Released', revoked: 'Hidden', expired: 'Ended' };
const WHY = { arrival: 'arrival form + rules', payment: 'payment', time: 'release time' };
const PST = { under_review: ['warn', 'To check'], duplicate_hold: ['bad', 'Same image used before'], approved: ['ok', 'Approved'], rejected: ['bad', 'Rejected'] };
function paySection(b) {
  const proofs = b.proofs.map(p => `<div class="money-line"><span>${esc(p.created_at.slice(0, 10))} · ${rm(p.claimed_amount_sen)}${p.claimed_ref ? ' · ' + esc(p.claimed_ref) : ''} <span class="pill ${PST[p.status][0]}">${PST[p.status][1]}</span>${p.review_note ? `<br><span class="small muted">${esc(p.review_note)}</span>` : ''}</span>
    ${['under_review', 'duplicate_hold'].includes(p.status) ? `<button class="btn btn-primary btn-sm" data-proof="${esc(p.id)}">Review</button>` : `<a class="small" href="#" data-api-href="/api/host/files/${esc(p.file_id)}" target="_blank" rel="noopener">View</a>`}</div>`).join('');
  const docs = b.documents.map(x => `<a class="pill ${x.audience === 'internal' ? '' : 'info'}" href="#" data-api-href="/api/host/docs/${esc(x.serial)}.pdf" target="_blank" rel="noopener">${esc(x.serial)}${x.audience === 'internal' ? ' (internal)' : ''}</a>`).join(' ');
  return `<div class="card stack"><h3>Payments &amp; documents</h3>${proofs || '<p class="small muted">No payment proof uploaded yet.</p>'}
    ${b.money.credit_sen ? `<div class="note info small">Overpayment credit ${rm(b.money.credit_sen)} — settle at refund.</div>` : ''}
    ${b.deposit_held_sen ? `<div class="money-line"><span>Deposit held (refundable)</span><span class="mono">${rm(b.deposit_held_sen)}</span></div>` : ''}
    <div class="row">${docs || '<span class="small muted">No documents yet.</span>'}</div></div>`;
}
function arrivalSection(b) {
  const a = b.arrival, acc = b.access;
  const arr = a ? `<div class="grid2"><div><div class="small muted">Arriving by</div><b>${a.transport === 'car' ? 'Car' : a.transport === 'ehailing' ? 'E-hailing / drop-off' : a.transport === 'other' ? 'Other' : 'Not asked (Sutera Bay)'}</b></div>
      <div><div class="small muted">ETA</div><b>${a.eta === 'unsure' ? 'Not sure yet' : esc(a.eta ? t(a.eta) : '—')}</b></div>
      </div>${a.transport === 'car' && (a.vehicles || []).length ? `<div class="stack">${a.vehicles.map((v, i) => `<div class="money-line"><span><b>Car ${i + 1}</b> · ${esc(v.driver || '')}<br><span class="small muted">${esc([v.model, v.colour].filter(Boolean).join(' · '))}</span></span><b class="mono">${esc(v.plate)}</b></div>`).join('')}</div>` : ''}`
    : '<p class="small muted">Guest has not filled the arrival form yet.</p>';
  const vq = b.property_id === 'kajang2' && a && a.transport === 'car'
    ? `<form id="vqf" class="stack"><div class="small"><b>Overnight visitor parking form</b> ${b.visitor_qr ? '<span class="pill ok">Uploaded</span>' : '<span class="pill warn">Needed</span>'}</div>
        <p class="small muted">Register plate${(a.vehicles || []).length > 1 ? 's' : ''} <b class="mono">${esc((a.vehicles || []).map(v => v.plate).join(', ') || a.plate || '')}</b> with management, then upload the QR they issue. The app never makes its own QR.</p>
        <input type="file" accept="image/*,application/pdf" required aria-label="Overnight parking form (photo or PDF)"><button class="btn btn-line btn-sm" type="submit">${b.visitor_qr ? 'Replace' : 'Upload'} parking form</button></form>` : '';
  const active = b.status.booking === 'confirmed';
  const accHtml = `<div class="money-line"><span>Access codes</span><span class="pill ${acc.status === 'released' ? 'ok' : acc.status === 'pending' ? 'warn' : ''}">${ACC[acc.status]}</span></div>
    ${acc.reasons.length && acc.status !== 'revoked' && acc.status !== 'expired' ? `<p class="small muted">Waiting for: ${acc.reasons.map(r => WHY[r] || r).join(', ')}${acc.release_at ? ' · releases ' + esc(new Date(acc.release_at).toLocaleString(SHL.loc, { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) : ''}</p>` : ''}
    ${active && acc.status !== 'released' && acc.status !== 'expired' ? (acc.host_released ? '<p class="small"><span class="pill ok">Released by you</span> Codes show from 5:00 AM on check-in day.</p>' : '<button class="btn btn-primary btn-sm" data-acc="release">Release codes for check-in day</button><p class="small muted">Shows the codes from 5:00 AM on check-in day. Deposit must be paid' + (b.property_id === 'kajang2' ? ' and the car plate given' : '') + '.</p>') : ''}
    ${active && acc.status === 'released' ? '<button class="btn btn-line btn-sm" data-acc="revoke">Hide codes…</button>' : ''}`;
  return `<div class="card stack"><h3>Arrival &amp; access</h3>${arr}${vq}${accHtml}</div>`;
}
async function reviewProof(pid) {
  const ld = sheet('Check payment', LOADING);
  let list; try { list = (await api('GET', '/api/host/proofs')).proofs; } catch (e) { ld.close(); if (!handle401(e)) toast(e.message, true); return; }
  ld.close();
  const p = list.find(x => x.id === pid); if (!p) { toast('Already reviewed'); return refresh(); }
  const exp = p.expected.map(c => `<div class="money-line"><span>${esc(c.description)}</span><span class="mono">${rm(c.open_sen)}</span></div>`).join('');
  const PVS = ['Look at the proof', 'Check your bank', 'Approve'];
  const sh = sheet(`Check payment · ${p.guest}`, `<div class="stack nb pv">
    <div class="nb-head"><span class="nb-n" id="pvn">Step 1 of 3</span><b class="nb-t" id="pvt">${PVS[0]}</b><div class="nb-bar" aria-hidden="true">${PVS.map((x, i) => `<i data-pvb="${i}"></i>`).join('')}</div></div>
    <div class="stack" data-pvs="0">
      ${p.status === 'duplicate_hold' ? '<div class="note warn small"><b>This exact image was uploaded before.</b> Only approve if the bank shows a separate, new credit.</div>' : ''}
      <div class="proof-view"><img data-api-src="/api/host/files/${esc(p.file_id)}" alt="Payment proof from guest" class="proof-img"><a class="small" href="#" data-api-href="/api/host/files/${esc(p.file_id)}" target="_blank" rel="noopener">Open full size</a></div>
      <div class="card pv-says"><span class="nx-e">Guest says</span><b class="pv-amt">${rm(p.claimed_amount_sen)}</b><div class="small muted">${p.claimed_ref ? 'ref ' + esc(p.claimed_ref) : ''}${p.claimed_ref && p.claimed_date ? ' · ' : ''}${p.claimed_date ? esc(d(p.claimed_date)) : ''}</div>
        <h3 class="mt">Expected</h3>${exp}<div class="money-line total"><span>Due</span><span class="mono">${rm(p.due_sen)}</span></div></div>
      <button type="button" class="pv-no" data-pvgo="x">✋ Not received / wrong?</button></div>
    <form id="apf" class="stack" novalidate>
      <div class="stack" data-pvs="1" hidden>
        <div class="card pv-chk"><span class="nx-e">Before you continue</span><ol class="pv-list"><li>Open your bank app.</li><li>Find this credit: <b>${rm(p.claimed_amount_sen)}</b>${p.claimed_date ? ` · ${esc(d(p.claimed_date))}` : ''}</li><li>Type what actually arrived below. A proof screenshot is not money.</li></ol></div>
        <div class="form-sec stack"><div class="grid2">
          <label class="f">Amount received (RM)<input name="amount" inputmode="decimal" value="${(p.claimed_amount_sen / 100).toFixed(2)}" required pattern="\\d+(\\.\\d{1,2})?"></label>
          <label class="f">Date received<input type="date" name="received_date" value="${SH.todayMyt()}"></label></div>
          <label class="f">Bank reference (from your bank app)<input name="bank_ref" autocomplete="off" required placeholder="e.g. 0123456789"></label>
          <div class="seg"><label><input type="radio" name="method" value="bank" ${p.method !== 'duitnow' ? 'checked' : ''}><span>Bank transfer</span></label><label><input type="radio" name="method" value="duitnow" ${p.method === 'duitnow' ? 'checked' : ''}><span>DuitNow QR</span></label></div></div></div>
      <div class="stack" data-pvs="2" hidden>
        <div class="card pv-sum" id="pvsum"></div>
        <div class="note info small">Approving records the money in, issues the receipt and documents, and the guest sees it straight away.</div>
        <div class="err hidden" id="aperr" role="alert"></div></div>
    </form>
    <div class="stack" data-pvs="x" hidden>
      <form id="rjf" class="stack form-sec"><label class="f">Message to guest<textarea name="reason" rows="3" required placeholder="e.g. We have not received this transfer yet. Please check the account number."></textarea></label>
        <div class="grid2"><button class="btn btn-line" type="submit" data-k="correction">Ask for new proof</button><button class="btn btn-danger" type="submit" data-k="reject">Reject</button></div></form></div>
    <div class="nb-nav"><button type="button" class="btn btn-line" id="pvp">‹ Back</button><button type="button" class="btn btn-primary" id="pvx">Next ›</button><button class="btn btn-primary" type="submit" form="apf" hidden>Approve &amp; record</button></div></div>`);
  const f = sh.el.querySelector('#apf');
  let pv = 0; const pvEl = (k) => sh.el.querySelector(`[data-pvs="${k}"]`);
  const pvGo = (k) => { pv = k; ['0', '1', '2', 'x'].forEach(x => { pvEl(x).hidden = String(k) !== x; });
    const rej = k === 'x';
    sh.el.querySelector('#pvn').textContent = rej ? 'Payment not received' : `Step ${k + 1} of 3`; sh.el.querySelector('#pvt').textContent = rej ? 'Not received / wrong?' : PVS[k];
    sh.el.querySelectorAll('[data-pvb]').forEach((x, i) => x.classList.toggle('on', !rej && i <= k));
    sh.el.querySelector('#pvp').hidden = k === 0; sh.el.querySelector('#pvx').hidden = rej || k === 2; sh.el.querySelector('[form=apf]').hidden = k !== 2;
    if (k === 2) { const got = Math.round(Number(f.amount.value) * 100), diff = got - p.due_sen;
      sh.el.querySelector('#pvsum').innerHTML = `<span class="nx-e">You are approving</span><b class="pv-amt">${rm(got)}</b>
        <div class="money-line"><span>Due</span><span class="mono">${rm(p.due_sen)}</span></div>
        <div class="money-line"><span>Bank reference</span><span class="mono">${esc(f.bank_ref.value.trim())}</span></div>
        <div class="money-line"><span>Date received</span><span>${esc(d(f.received_date.value))}</span></div>
        <div class="money-line"><span>Method</span><span>${f.method.value === 'duitnow' ? 'DuitNow QR' : 'Bank transfer'}</span></div>
        ${diff < 0 ? `<div class="note warn small">${rm(-diff)} will still be owed after this.</div>` : diff > 0 ? `<div class="note warn small">${rm(diff)} more than due. Check the amount.</div>` : '<div class="note ok small">Matches the amount due.</div>'}`; }
    sh.el.scrollTop = 0; };
  sh.el.querySelector('#pvx').onclick = () => { if (pv === 1) { const bad = [...pvEl(1).querySelectorAll('input[required]')].find(x => !x.checkValidity()); if (bad) { bad.reportValidity(); bad.focus(); return; } } pvGo(pv + 1); };
  sh.el.querySelector('#pvp').onclick = () => pvGo(pv === 'x' ? 0 : pv - 1);
  sh.el.querySelector('[data-pvgo="x"]').onclick = () => pvGo('x');
  pvGo(0);
  const key = 'apv-' + p.id;
  f.onsubmit = (ev) => { ev.preventDefault(); busy(sh.el.querySelector('[form=apf]'), async () => {
    try {
      const r = await api('POST', `/api/host/proofs/${p.id}/approve`, Object.fromEntries(new FormData(f)), { idem: key + '-' + (f.bank_ref.value || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 30) });
      sh.close(); toast(`Recorded · ${r.documents.join(', ')}`); bookingDetail(p.booking_id); refresh();
    } catch (e) { pvGo(2); const el = sh.el.querySelector('#aperr'); el.textContent = e.message; el.classList.remove('hidden'); }
  }); };
  const rj = sh.el.querySelector('#rjf');
  rj.querySelectorAll('[data-k]').forEach(btn => btn.onclick = (ev) => { ev.preventDefault(); if (!rj.reason.value.trim()) return rj.reason.focus();
    busy(btn, async () => { try { await api('POST', `/api/host/proofs/${p.id}/reject`, { kind: btn.dataset.k, reason: rj.reason.value }); sh.close(); toast('Guest will see your message'); refresh(); } catch (e) { toast(e.message, true); } }); });
}
async function receivingForm(pid) {
  let r; try { r = await api('GET', `/api/host/properties/${pid}/receiving`); } catch (e) { return toast(e.message, true); }
  const sh = sheet(`Payment details · ${pid === 'kajang2' ? 'Kajang 2' : 'Sutera Bay KK'}`, `<form id="rf" class="stack">
    ${S.staging ? '<div class="note warn small"><b>Staging:</b> enter DEMO details and a DEMO QR only. Never the real account or QR here.</div>' : ''}
    <label class="f">Bank<input name="bank_name" value="${esc(r.bank_name || '')}" required></label>
    <label class="f">Account holder<input name="holder" value="${esc(r.holder || '')}" required></label>
    <label class="f">Account number<input name="account" inputmode="numeric" value="${esc(r.account || '')}" required></label>
    <label class="f">DuitNow QR image ${r.qr_file_id ? '<span class="pill ok">saved</span>' : ''}<input type="file" name="qr" accept="image/*"></label>
    ${r.qr_file_id ? `<img class="proof-img" data-api-src="/api/host/files/${esc(r.qr_file_id)}" alt="Current QR">` : ''}
    <div class="err hidden" id="rerr" role="alert"></div><button class="btn btn-primary" type="submit">Save — I confirm this account is correct</button>
    ${r.verified_at ? `<p class="small muted">Last confirmed ${esc(r.verified_at.slice(0, 10))}</p>` : ''}</form>`);
  const f = sh.el.querySelector('#rf');
  f.onsubmit = (ev) => { ev.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    try { const body = { bank_name: f.bank_name.value, holder: f.holder.value, account: f.account.value };
      if (f.qr.files[0]) body.qr = await SH.readFile(f.qr.files[0], 1200);
      await api('POST', `/api/host/properties/${pid}/receiving`, body); toast('Saved'); sh.close(); }
    catch (e) { const el = sh.el.querySelector('#rerr'); el.textContent = e.message; el.classList.remove('hidden'); } }); };
}
async function secretsForm(pid) {
  let r; try { r = await api('GET', `/api/host/properties/${pid}/secrets`); } catch (e) { return toast(e.message, true); }
  const sh = sheet(`Access codes · ${pid === 'kajang2' ? 'Kajang 2' : 'Sutera Bay KK'}`, `<form id="sf" class="stack">
    ${S.staging ? '<div class="note warn small"><b>Staging:</b> use made-up demo codes only.</div>' : ''}
    ${pid === 'suterabay' ? '<p class="small muted">One mailbox PIN for Room 1, Room 2 and Entire Home. The rooms use manual keys kept in the mailbox.</p>' : ''}
    ${pid === 'suterabay' && !(r.items.find(x => x.k === 'mailbox_id') || {}).value ? '<div class="note warn small">Mailbox number is empty: guests only see the PIN and may not know which mailbox to open.</div>' : ''}
    ${r.items.map((x, i) => `<label class="f">${esc(x.label)}<input name="v${i}" value="${esc(x.value)}" autocomplete="off" spellcheck="false" class="mono"></label>`).join('')}
    <div class="err hidden" id="serr" role="alert"></div><button class="btn btn-primary" type="submit">Save codes</button>
    <p class="small muted">Remember to change the real lock too when you rotate a code.</p></form>`);
  const f = sh.el.querySelector('#sf');
  f.onsubmit = (ev) => { ev.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    try { await api('POST', `/api/host/properties/${pid}/secrets`, { items: r.items.map((x, i) => ({ k: x.k, unit_id: x.unit_id, value: f['v' + i].value })) }); toast('Codes saved'); sh.close(); }
    catch (e) { const el = sh.el.querySelector('#serr'); el.textContent = e.message; el.classList.remove('hidden'); } }); };
}

// ---------- Checkout · housekeeping · refund ----------
const RST = { awaiting_inspection: ['info', 'Waiting for inspection'], awaiting_details: ['warn', 'Waiting for guest details'], under_review: ['warn', 'Verify recipient'], ready: ['warn', 'Ready to transfer'],
  transferred: ['ok', 'Transferred'], failed: ['bad', 'Transfer failed'], zero: ['ok', 'No refund due'], disputed: ['bad', 'Guest asked for review'] };
const HKS = { pending: '', in_progress: 'info', completed: 'ok' };
const CATL = { keys: 'Keys / card', appliances: 'Aircond / appliances', damage: 'Damage / missing', smoking_stains: 'Smoking / stains', kitchen_rubbish: 'Kitchen / rubbish', linen_towels: 'Towels / linen', other: 'Other' };
// Where the refund is: inspection → deductions → guest's refund details → transfer (4 = all done)
const RTS = ['Inspection', 'Deductions', 'Guest details', 'Transfer'];
function refundStep(b) {
  const r = b.refund, hk = b.housekeeping, rs = b.status.refund;
  if (hk && ['pending', 'in_progress'].includes(hk.tasks.inspection.status)) return 0;
  if (!r || ['awaiting_inspection', 'disputed'].includes(rs)) return 1;
  if (['awaiting_details', 'under_review'].includes(rs)) return 2;
  if (['ready', 'failed'].includes(rs)) return 3;
  return 4;
}
const RNOW = ['Get the unit inspected (send the housekeeping link, or inspect it yourself).', 'Decide the refund: full refund, or deductions with evidence.', 'Waiting for the guest to give refund details.', 'Transfer the refund in your bank app, then confirm here.', 'Refund finished.'];
function refundTrack(b) {
  if (!b.refund && !b.housekeeping) return '';
  const k = refundStep(b), rs = b.status.refund;
  const now = k === 2 && rs === 'under_review' ? 'Check the refund name in your bank app, then verify.' : k === 1 && rs === 'disputed' ? 'The guest asked you to review the decision.' : RNOW[k];
  return `<div class="trk rtrk"><div class="trk-l">${RTS.map((x, i) => `${i ? `<i class="${i <= k ? 'd' : ''}"></i>` : ''}<u class="${i < k ? 'd' : i === k ? 'c' : ''}">${i < k ? '✓' : i + 1}</u>`).join('')}</div>
    <div class="trk-t">${RTS.map((x, i) => `<span class="${i === k ? 'c' : ''}">${x}</span>`).join('')}</div></div>
    <div class="rnow ${k === 4 ? 'ok' : ''}"><span class="nx-e">${k === 4 ? 'Done' : 'Now'}</span><b>${now}</b></div>`;
}
function turnSection(b) {
  const r = b.refund, hk = b.housekeeping;
  if (!r && !hk) return '';
  let h = '<div class="card stack"><h3>Checkout &amp; refund</h3>' + refundTrack(b);
  if (r && r.checkout) h += `<p class="small">Checked out ${esc(new Date(r.checkout.submitted_at).toLocaleString(SHL.loc, { timeZone: 'Asia/Kuala_Lumpur', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}${r.checkout.by_host ? ' · manual by host' : ''}
    ${r.checkout.key_photo_file_id ? ` · <a href="#" data-api-href="/api/host/files/${esc(r.checkout.key_photo_file_id)}" target="_blank" rel="noopener">key photo</a>` : ''}${r.checkout.exception_note ? `<br><span class="muted">${esc(r.checkout.exception_note)}</span>` : ''}</p>`;
  if (hk) {
    h += `<div class="row">${['inspection', 'cleaning', 'laundry'].map(k => `<span class="pill ${HKS[hk.tasks[k].status]}">${k}: ${esc(k === 'inspection' && hk.tasks[k].result ? hk.tasks[k].result.replace('_', ' ') : k === 'laundry' && hk.tasks[k].result === 'deferred' ? 'next batch' : hk.tasks[k].status.replace('_', ' '))}</span>`).join('')}
      <span class="pill ${hk.readiness.state === 'ready' ? 'ok' : 'warn'}">unit ${esc(hk.readiness.state)}</span></div>
      <div class="row"><button class="btn btn-line btn-sm" data-hk="${esc(b.id)}">Housekeeping link</button>
      ${hk.tasks.inspection.status !== 'completed' ? '<button class="btn btn-line btn-sm" data-hkx="ok">Inspected myself — all OK</button>' : ''}
      ${hk.tasks.cleaning.status !== 'completed' ? '<button class="btn btn-line btn-sm" data-hkt="cleaning">Cleaning done</button>' : ''}${hk.tasks.laundry.status !== 'completed' ? '<button class="btn btn-line btn-sm" data-hkt="laundry">Laundry done</button>' : ''}</div>`;
  }
  if (r && r.findings.length) h += `<div class="stack">${r.findings.map(f => `<div class="money-line"><span><b>${esc(CATL[f.category] || f.category)}</b> · ${esc(f.description)}</span>${f.evidence_file_id ? `<a class="small" href="#" data-api-href="/api/host/files/${esc(f.evidence_file_id)}" target="_blank" rel="noopener">photo</a>` : ''}</div>`).join('')}</div>`;
  if (r && (r.received_sen || r.credit_sen)) {
    const st = RST[b.status.refund] || ['', b.status.refund || '—'];
    h += `<div class="money-line"><span>Deposit received</span><span class="mono">${rm(r.received_sen)}</span></div>`;
    for (const x of r.deductions) h += `<div class="money-line"><span>− ${esc(x.reason)}</span><span class="mono">${rm(x.amount_sen)}</span></div>`;
    if (r.credit_sen) h += `<div class="money-line"><span>Overpayment to return</span><span class="mono">${rm(r.credit_sen)}</span></div>`;
    if (r.refunded_sen) h += `<div class="money-line"><span>Refunded</span><span class="mono">${rm(r.refunded_sen)}</span></div>`;
    h += `<div class="money-line total"><span>Refund <span class="pill ${st[0]}">${esc(st[1])}</span></span><span class="mono">${r.refund_due_sen == null ? '—' : rm(r.refund_due_sen)}</span></div>`;
    const dd = r.destination;
    h += dd ? `<div class="note small ${dd.verified ? 'ok' : 'warn'}">Refund to <b>${esc(dd.holder)}</b> · ${dd.kind === 'bank' ? esc(dd.bank_name) + ' ' + esc(dd.account_masked) : 'own DuitNow QR'} ${dd.verified ? '· verified' : '· not verified'}
        <div class="row mt"><button class="btn btn-soft btn-sm" data-rf="reveal">Show full details</button>${!dd.verified ? '<button class="btn btn-primary btn-sm" data-rf="verify">Name matches in my bank app</button>' : ''}</div><div id="reveal"></div></div>`
      : '<p class="small muted">Guest has not given refund details yet.</p>';
    const canDecide = ['awaiting_inspection', 'disputed', 'awaiting_details', 'under_review', 'ready', 'failed', 'zero'].includes(b.status.refund) && !['pending', 'in_progress'].includes(b.status.inspection) && !r.attempts.some(a => a.status === 'transferred');
    if (canDecide) h += `<button class="btn ${b.status.refund === 'awaiting_inspection' || b.status.refund === 'disputed' ? 'btn-primary' : 'btn-line'}" data-decide="${esc(b.id)}">${r.decided ? 'Change decision' : 'Inspect & refund'}</button>`;
    if (['ready', 'failed'].includes(b.status.refund)) h += `<form id="tff" class="stack"><b>Transfer ${rm(r.refund_due_sen)} in your bank app, then confirm</b>
      <div class="grid2"><label class="f">Bank reference<input name="bank_ref" required autocomplete="off"></label><label class="f">Date<input type="date" name="transferred_date" value="${SH.todayMyt()}"></label></div>
      <label class="f">Transfer slip (optional)<input type="file" name="proof" accept="image/*,application/pdf"></label>
      <div class="err hidden" id="tferr" role="alert"></div><div class="grid2"><button class="btn btn-primary" type="submit">Confirm refund transferred</button><button class="btn btn-line" type="button" data-rf="fail">Transfer failed…</button></div></form>`;
  }
  return h + '</div>';
}
function wireTurn(sh, b) {
  const el = sh.el, reload = () => { sh.close(); bookingDetail(b.id); refresh(); };
  el.querySelectorAll('[data-hkt]').forEach(x => x.onclick = () => busy(x, async () => { try { await api('POST', `/api/host/bookings/${b.id}/task/${x.dataset.hkt}`, { status: 'completed' }); reload(); } catch (e) { toast(e.message, true); } }));
  el.querySelectorAll('[data-hkx]').forEach(x => x.onclick = () => { if (!confirm('Record that YOU inspected the unit and everything is OK?')) return; busy(x, async () => { try { await api('POST', `/api/host/bookings/${b.id}/inspection`, { all_ok: true }); reload(); } catch (e) { toast(e.message, true); } }); });
  el.querySelectorAll('[data-rf]').forEach(x => x.onclick = () => busy(x, async () => {
    try {
      if (x.dataset.rf === 'reveal') { const r = await api('GET', `/api/host/bookings/${b.id}/refund/reveal`);
        el.querySelector('#reveal').innerHTML = `<div class="mt">${r.account ? `<b class="mono">${esc(r.account)}</b> <button class="btn btn-soft btn-sm" id="cpa">Copy</button>` : ''}${r.qr_file_id ? `<img class="proof-img" data-api-src="/api/host/files/${esc(r.qr_file_id)}" alt="Guest DuitNow QR">` : ''}<p class="small muted">Viewing is recorded.</p></div>`;
        const c = el.querySelector('#cpa'); if (c) c.onclick = async () => { if (await copy(r.account)) toast('Copied'); }; }
      if (x.dataset.rf === 'verify') { await api('POST', `/api/host/bookings/${b.id}/refund/verify`, {}); toast('Recipient verified'); reload(); }
      if (x.dataset.rf === 'fail') { const reason = prompt('What happened? (e.g. name mismatch, transfer rejected)'); if (!reason) return; await api('POST', `/api/host/bookings/${b.id}/refund/fail`, { reason, reverify: confirm('Ask the guest to re-check details (needs verification again)?') }); toast('Marked as failed — no receipt issued'); reload(); }
    } catch (e) { toast(e.message, true); }
  }));
  const tf = el.querySelector('#tff');
  if (tf) tf.onsubmit = (ev) => { ev.preventDefault(); busy(tf.querySelector('[type=submit]'), async () => {
    try { const body = { bank_ref: tf.bank_ref.value, transferred_date: tf.transferred_date.value };
      if (tf.proof.files[0]) body.proof = await SH.readFile(tf.proof.files[0]);
      const r = await api('POST', `/api/host/bookings/${b.id}/refund/confirm`, body, { idem: 'rf-' + b.id + '-' + tf.bank_ref.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 30) });
      toast('Refund recorded · ' + r.documents.join(', ')); reload(); }
    catch (e) { const er = el.querySelector('#tferr'); er.textContent = e.message; er.classList.remove('hidden'); } }); };
}
const hkMsg = (r) => { const ms = WAL === 'ms' && r.text_ms; return `${r.text_ms ? walHtml('h') : ''}<div class="share-box">${esc(ms ? r.text_ms : r.text)}</div><div class="grid2"><a class="btn btn-wa" href="${esc(ms ? r.whatsapp_ms : r.whatsapp)}" target="_blank" rel="noopener noreferrer">${icon('wa')} WhatsApp</a><button class="btn btn-line" id="hkc">Copy message</button></div>`; };
async function hkSheet(id) {
  const ld = sheet('Housekeeping link', LOADING);
  let r; try { r = await api('POST', `/api/host/bookings/${id}/hk-link`, {}); } catch (e) { ld.close(); return toast(e.message, true); }
  ld.close();
  const sh = sheet('Housekeeping link', `<div class="stack"><p class="small muted">Scoped to this unit and turnover; valid until ${esc(new Date(r.expires_at).toLocaleString(SHL.loc, { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}. Shows no guest contact, bank details or amounts.</p>
    <div id="hkm">${hkMsg(r)}</div>
    <a class="small" href="${esc(r.link)}" target="_blank" rel="noopener">Open the task page</a></div>`);
  const wire = () => { const m = sh.el.querySelector('#hkm'); m.querySelector('#hkc').onclick = async () => { if (await copy(WAL === 'ms' && r.text_ms ? r.text_ms : r.text)) toast('Copied'); }; wireWal(m, () => { m.innerHTML = hkMsg(r); wire(); }); };
  wire();
}
const SUGGEST = [['Aircond left running', 10, 20], ['Lights / appliances left on', 5, 10], ['Dishes left unwashed', 10, 20], ['Excess rubbish left', 10, 20], ['Extraordinary cleaning', 20, 50], ['Linen stains', 20, 50], ['Towel missing / damaged', 20, 40], ['Smoking inside', 50, 100], ['Lost key / access card', 0, 0]];
async function decideSheet(id) {
  const ld = sheet('Inspect & refund', LOADING);
  let b; try { b = await api('GET', '/api/host/bookings/' + id); } catch (e) { ld.close(); return toast(e.message, true); }
  ld.close();
  const r = b.refund, held = r.received_sen - r.refunded_sen;
  const fOpts = `<option value="">Evidence: choose inspection photo…</option>${r.findings.filter(f => f.evidence_file_id).map(f => `<option value="${esc(f.id)}">${esc(CATL[f.category] || f.category)} — ${esc(f.description.slice(0, 40))}</option>`).join('')}<option value="upload">Upload another photo</option>`;
  const row = () => `<div class="ded card stack"><div class="grid2"><label class="f">Reason<input name="reason" list="dsug" required></label><label class="f">Amount (RM)<input name="amount" inputmode="decimal" required></label></div>
    <select name="ev" aria-label="Evidence">${fOpts}</select><input type="file" name="evf" accept="image/*" class="hidden" aria-label="Evidence photo"><button type="button" class="btn btn-soft btn-sm" data-rm>Remove</button></div>`;
  const sh = sheet(`Inspect & refund · ${b.guest.name}`, `<div class="stack nb rv">
    <div class="nb-head"><span class="nb-n" id="rvn">Step 1 of 2</span><b class="nb-t" id="rvt">What was found</b><div class="nb-bar nb-bar2" aria-hidden="true"><i data-rvb="0"></i><i data-rvb="1"></i></div></div>
    <div class="stack" data-rvs="0">
      <div class="card rv-held"><span class="nx-e">Deposit held</span><b class="pv-amt">${rm(held)}</b>${r.credit_sen ? `<div class="money-line"><span>Overpayment to return</span><span class="mono">${rm(r.credit_sen)}</span></div>` : ''}</div>
      <div class="card stack"><h3>Inspection</h3>
    ${r.findings.length ? `<div class="stack">${r.findings.map(f => `<div class="row">${f.evidence_file_id ? `<img class="thumb" data-api-src="/api/host/files/${esc(f.evidence_file_id)}" alt="">` : ''}<span class="small"><b>${esc(CATL[f.category] || f.category)}</b> · ${esc(f.description)}</span></div>`).join('')}</div>` : '<div class="note ok small">Inspection: all OK.</div>'}</div>
      <button type="button" class="rv-c rv-ok" data-dk="ok"><span>✅</span><span><b>All good</b><small>Full refund ${rm(held + (r.credit_sen || 0))}</small></span><span aria-hidden="true">›</span></button>
      <button type="button" class="rv-c" data-dk="ded"><span>➖</span><span><b>Deduct for damage or rule breaks</b><small>With a reason, amount and photo</small></span><span aria-hidden="true">›</span></button></div>
    <form id="dcf" class="stack" novalidate data-rvs="1" hidden><datalist id="dsug">${SUGGEST.map(x => `<option value="${esc(x[0])}">${x[1] ? `suggested RM${x[1]}–${x[2]}` : 'actual cost'}</option>`).join('')}</datalist>
      <div id="rows"></div><button type="button" class="btn btn-line btn-sm" id="addr">+ Add deduction</button>
      <p class="small muted">Suggestions are not approved policy. Only charge what the house rules disclose, with evidence. Normal cleaning/laundry is never charged.</p>
      <div class="card rv-tot"><div class="money-line"><span>Deposit held</span><span class="mono">${rm(held + (r.credit_sen || 0))}</span></div><div class="money-line total"><span>Refund to guest</span><span class="mono" id="rtot"></span></div></div>
      <div class="err hidden" id="dcerr" role="alert"></div></form>
    <div class="nb-nav"><button type="button" class="btn btn-line" id="rvp" hidden>‹ Back</button><button class="btn btn-primary" type="submit" form="dcf" id="dcs" hidden></button></div></div>`);
  const f = sh.el.querySelector('#dcf'), rows = f.querySelector('#rows');
  const calc = () => { const ded = [...rows.querySelectorAll('[name=amount]')].reduce((s, i) => s + Math.round((parseFloat(i.value) || 0) * 100), 0);
    const ref = held - ded + (r.credit_sen || 0); f.querySelector('#rtot').textContent = ded > held ? 'More than deposit held!' : rm(ref);
    sh.el.querySelector('#dcs').textContent = rows.children.length ? `Approve deductions · refund ${rm(Math.max(0, ref))}` : `All good — full refund ${rm(held + (r.credit_sen || 0))}`; };
  const add = () => { rows.insertAdjacentHTML('beforeend', row()); const el = rows.lastElementChild;
    el.querySelector('[data-rm]').onclick = () => { el.remove(); calc(); };
    el.querySelector('[name=ev]').onchange = (e) => el.querySelector('[name=evf]').classList.toggle('hidden', e.target.value !== 'upload'); calc(); };
  f.querySelector('#addr').onclick = add;
  f.addEventListener('input', calc); calc();
  const rvGo = (k) => { sh.el.querySelectorAll('[data-rvs]').forEach(x => { x.hidden = x.dataset.rvs !== String(k); });
    sh.el.querySelector('#rvn').textContent = `Step ${k + 1} of 2`; sh.el.querySelector('#rvt').textContent = k ? 'Deductions' : 'What was found';
    sh.el.querySelectorAll('[data-rvb]').forEach((x, i) => x.classList.toggle('on', i <= k));
    sh.el.querySelector('#rvp').hidden = !k; sh.el.querySelector('#dcs').hidden = !k; sh.el.scrollTop = 0; };
  sh.el.querySelector('[data-dk="ok"]').onclick = () => { rows.innerHTML = ''; calc(); rvGo(1); };
  sh.el.querySelector('[data-dk="ded"]').onclick = () => { if (!rows.children.length) add(); rvGo(1); const x = rows.querySelector('input'); if (x) x.focus({ preventScroll: true }); };
  sh.el.querySelector('#rvp').onclick = () => rvGo(0);
  rvGo(0);
  f.onsubmit = (ev) => { ev.preventDefault(); busy(sh.el.querySelector('#dcs'), async () => {
    try {
      const deductions = [];
      for (const el of rows.children) {
        const d = { reason: el.querySelector('[name=reason]').value, amount: el.querySelector('[name=amount]').value };
        const evv = el.querySelector('[name=ev]').value;
        if (evv === 'upload') { const file = el.querySelector('[name=evf]').files[0]; if (file) d.evidence = await SH.readFile(file, 1400); } else if (evv) d.finding_id = evv;
        deductions.push(d);
      }
      const res = await api('POST', `/api/host/bookings/${id}/refund/decide`, { deductions });
      sh.close(); toast(res.status === 'zero' ? 'No refund due — DS issued' : 'Decision saved · refund ' + rm(res.position.refund_due_sen)); bookingDetail(id); refresh();
    } catch (e) { const er = sh.el.querySelector('#dcerr'); er.textContent = e.message; er.classList.remove('hidden'); }
  }); };
}

// ---------- Block dates ----------
function blockForm() {
  const today = SH.todayMyt();
  const sh = sheet('Block dates', `<form id="kf" class="stack"><div class="seg">${S.units.map((u, i) => `<label><input type="radio" name="unit_id" value="${esc(u.id)}" ${i === 0 ? 'checked' : ''}><span>${esc(unitShort[u.id])}</span></label>`).join('')}</div>
    <div class="grid2"><label class="f">From<input type="date" name="from_date" value="${today}"></label><label class="f">Until (not included)<input type="date" name="to_date" value="${SH.addDays(today, 1)}"></label></div>
    <label class="f">Reason<input name="reason" placeholder="e.g. Aircond service" required></label><div class="err hidden" id="kerr" role="alert"></div>
    <button class="btn btn-primary" type="submit">Block</button></form>`);
  const f = sh.el.querySelector('#kf');
  f.onsubmit = (ev) => { ev.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    try { await api('POST', '/api/host/blocks', Object.fromEntries(new FormData(f))); toast('Dates blocked'); sh.close(); refresh(); }
    catch (e) { const el = sh.el.querySelector('#kerr'); el.textContent = e.message; el.classList.remove('hidden'); } }); };
}

boot();
})();
