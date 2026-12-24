// Host portal: code login · Today · Bookings · Calendar · Finance · More. One-form booking.
'use strict';
(() => {
const { esc, rm, d, t, api, toast, busy, copy, icon, uid } = SH;
const app = document.getElementById('app');
const S = { user: null, units: [], policies: [], staging: true };
const NAV = [['today', 'Today', 'today'], ['bookings', 'Bookings', 'list'], ['calendar', 'Calendar', 'cal'], ['finance', 'Finance', 'money'], ['more', 'More', 'more']];
const SRC = { direct: 'Direct', agoda: 'Agoda', airbnb: 'Airbnb', bookingcom_legacy: 'Booking.com (old)' };
const unitShort = { 'kj-entire': 'Kajang 2', 'kk-room1': 'KK Room 1', 'kk-room2': 'KK Room 2', 'kk-entire': 'KK Entire Home' };

// ---------- boot / login ----------
async function boot() {
  try { const h = await api('GET', '/api/health'); S.staging = h.staging; } catch {}
  try { const me = await api('GET', '/api/host/me'); SH.csrf = me.csrf; S.user = me.user; await loadUnits(); route(); }
  catch (e) { if (e.status === 401) loginView(); else app.innerHTML = `<div class="login"><div class="card err">${esc(e.message)}</div></div>`; }
}
async function loadUnits() { const u = await api('GET', '/api/host/units'); S.units = u.units; S.policies = u.policies; }
function loginView(msg) {
  app.innerHTML = `${S.staging ? '<div class="staging">STAGING · demo data only</div>' : ''}
  <main class="login"><form class="card stack" id="lf" autocomplete="off">
    <img src="/assets/brand/safehauss-logo.png" alt="SafeHauss" width="180" height="75">
    <h1>Host access</h1>
    <label class="f">Host code<input id="code" type="password" inputmode="text" autocomplete="current-password" required autofocus></label>
    <div id="lerr" class="err ${msg ? '' : 'hidden'}" role="alert">${esc(msg || '')}</div>
    <button class="btn btn-primary btn-block" type="submit">Enter</button>
    <p class="small muted">Codes are checked on the server. Never share your code.</p>
  </form></main>`;
  document.getElementById('lf').onsubmit = (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector('button');
    busy(btn, async () => {
      try { const r = await api('POST', '/api/host/login', { code: document.getElementById('code').value }); SH.csrf = r.csrf; S.user = r.user; await loadUnits(); location.hash = '#today'; route(); }
      catch (e) { const el = document.getElementById('lerr'); el.textContent = e.message; el.classList.remove('hidden'); document.getElementById('code').select(); }
    });
  };
}

// ---------- shell ----------
function shell(active, title, body, actions = '') {
  const nav = NAV.map(([id, label, ic]) => `<a href="#${id}" ${id === active ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`).join('');
  app.innerHTML = `${S.staging ? '<div class="staging">STAGING · demo data only · no real payments or messages</div>' : ''}
  <div class="shell">
    <aside class="side"><img src="/assets/brand/safehauss-logo.png" alt="SafeHauss" width="150" height="62"><nav class="nav">${nav}</nav>
      <div class="grow"></div><button class="btn btn-primary" data-act="new">${icon('plus')} New booking</button></aside>
    <main class="main"><div class="topbar"><img class="mobile-logo" src="/assets/brand/safehauss-mark.png" alt="" width="18" height="30"><h1 class="grow">${title}</h1>${actions}</div><div id="view">${body}</div></main>
  </div>
  <nav class="bottom-nav" aria-label="Main">${nav}</nav>
  <button class="btn btn-primary fab" data-act="new" aria-label="New booking">${icon('plus')} New</button>`;
  app.querySelectorAll('[data-act="new"]').forEach(b => b.onclick = () => bookingForm());
}
function route() {
  if (!S.user) return loginView();
  const r = (location.hash || '#today').slice(1).split('?')[0];
  ({ today: todayView, bookings: bookingsView, calendar: calendarView, finance: financeView, more: moreView }[r] || todayView)();
}
window.addEventListener('hashchange', route);
const handle401 = (e) => { if (e.status === 401) { S.user = null; loginView('Session ended — enter your code again'); return true; } return false; };

// ---------- Today / Action Centre ----------
function bkRow(b, sub) {
  const pay = b.money && b.money.due_sen > 0 ? `<span class="pill warn">${rm(b.money.due_sen)} due</span>` : '';
  return `<button class="bk" data-bk="${esc(b.id)}"><div class="date"><small>${esc(d(b.checkin_date, { month: 'short' }))}</small><b>${esc(d(b.checkin_date, { day: 'numeric' }))}</b></div>
    <div class="grow"><div class="who">${esc(b.guest)}</div><div class="small muted">${esc(unitShort[b.unit_id] || b.unit)} · ${SH.nights(b.checkin_date, b.checkout_date)}n · ${b.pax} pax · <span class="src">${esc(SRC[b.source] || b.source)}</span>${sub ? ' · ' + esc(sub) : ''}</div>
    <div class="needs">${pay}<span class="pill">${esc(b.ref)}</span></div></div></button>`;
}
async function todayView() {
  shell('today', 'Today', '<div class="empty">Loading…</div>');
  let T;
  try { T = await api('GET', '/api/host/today'); } catch (e) { if (!handle401(e)) document.getElementById('view').innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  const act = T.actions.map(a => a.kind === 'proof' ? proofCard(a.proof) : `<div class="card action ${a.priority === 1 ? 'p1' : ''}"><div class="action-body"><div class="grow"><b>${esc(a.booking.guest)}</b> <span class="muted small">· ${esc(unitShort[a.booking.unit_id] || a.booking.unit)} · in ${esc(d(a.booking.checkin_date))}</span>
      <div class="needs">${a.needs.map(n => `<span class="pill ${n.kind === 'payment_due' ? 'warn' : 'info'}">${esc(n.kind === 'payment_due' ? 'Payment due ' + rm(n.amount_sen) : n.label)}</span>`).join('')}</div>
      <div class="small muted">${esc(a.hint)}</div></div>
      <div class="action-btns"><button class="btn btn-soft btn-sm" data-share="${esc(a.booking.id)}">${icon('wa')} Send link</button><button class="btn btn-line btn-sm" data-bk="${esc(a.booking.id)}">Open</button></div></div></div>`).join('')
    || '<div class="card empty">Nothing needs you right now.</div>';
  const list = (arr, sub) => arr.length ? `<div class="list">${arr.map(b => bkRow(b, sub(b))).join('')}</div>` : '<div class="empty small">None</div>';
  document.getElementById('view').innerHTML = `
    <div class="kpis"><div class="kpi"><b>${T.arrivals.length}</b><span>Arriving today</span></div><div class="kpi"><b>${T.departures.length}</b><span>Leaving today</span></div>
      <div class="kpi"><b>${T.staying.length}</b><span>Staying</span></div><div class="kpi"><b>${T.actions.length}</b><span>Need action</span></div></div>
    <div class="cols"><section><div class="section-title"><h2>Action Centre</h2></div><div class="list">${act}</div></section>
      <section class="stack"><div><h2>Arriving · ${esc(d(T.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</h2>${list(T.arrivals, b => 'from ' + t(b.checkin_time))}</div>
        <div><h2>Leaving</h2>${list(T.departures, b => 'by ' + t(b.checkout_time))}</div>
        <div><h2>Staying</h2>${list(T.staying, b => 'out ' + d(b.checkout_date))}</div>
        <div><h2>Next 14 days</h2>${list(T.upcoming, () => '')}</div></section></div>`;
  wireRows();
}
function proofCard(p) {
  return `<div class="card action p0"><div class="action-body"><div class="grow"><b>${esc(p.guest)}</b> <span class="muted small">· ${esc(unitShort[p.unit_id] || p.unit)} · in ${esc(d(p.checkin_date))}</span>
    <div class="needs"><span class="pill warn">Proof ${rm(p.claimed_amount_sen)} to check</span>${p.status === 'duplicate_hold' ? '<span class="pill bad">Same image used before</span>' : ''}</div>
    <div class="small muted">Check your bank app for the credit, then approve.</div></div>
    <div class="action-btns"><button class="btn btn-primary btn-sm" data-proof="${esc(p.id)}">Review</button><button class="btn btn-line btn-sm" data-bk="${esc(p.booking_id)}">Open</button></div></div></div>`;
}
function wireRows(root = document) {
  root.querySelectorAll('[data-proof]').forEach(b => b.onclick = () => reviewProof(b.dataset.proof));
  root.querySelectorAll('[data-bk]').forEach(b => b.onclick = () => bookingDetail(b.dataset.bk));
  root.querySelectorAll('[data-share]').forEach(b => b.onclick = () => shareSheet(b.dataset.share));
}

// ---------- Bookings ----------
async function bookingsView() {
  shell('bookings', 'Bookings', `<div class="row"><label class="grow"><span class="sr">Search</span><input id="q" type="search" placeholder="Search name, phone or ref"></label>
    <select id="pf" aria-label="Property"><option value="">All properties</option><option value="kajang2">Kajang 2</option><option value="suterabay">Sutera Bay KK</option></select></div>
    <div class="tabs" role="group" aria-label="Range"><button aria-pressed="true" data-r="up">Upcoming</button><button aria-pressed="false" data-r="past">Past</button><button aria-pressed="false" data-r="all">All</button></div>
    <div id="bl" class="list"><div class="empty">Loading…</div></div>`);
  let range = 'up';
  const load = async () => {
    const q = document.getElementById('q').value.trim(), p = document.getElementById('pf').value, today = SH.todayMyt();
    const qs = new URLSearchParams({ ...(q && { q }), ...(p && { property: p }), ...(range === 'up' && { from: today }), ...(range === 'past' && { to: today }) });
    try {
      const r = await api('GET', '/api/host/bookings?' + qs);
      let rows = r.bookings; if (range === 'past') rows = rows.filter(b => b.checkout_date <= today).reverse();
      document.getElementById('bl').innerHTML = rows.length ? rows.map(b => bkRow(b, b.status !== 'confirmed' ? b.status.replace('_', '-') : '')).join('') : '<div class="card empty">No bookings found.</div>';
      wireRows(document.getElementById('bl'));
    } catch (e) { if (!handle401(e)) toast(e.message, true); }
  };
  let tm; document.getElementById('q').oninput = () => { clearTimeout(tm); tm = setTimeout(load, 250); };
  document.getElementById('pf').onchange = load;
  document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { range = b.dataset.r; document.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); load(); });
  load();
}

// ---------- Calendar ----------
async function calendarView() {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const m = params.get('m') || SH.todayMyt().slice(0, 7);
  const prop = params.get('p') || '';
  const from = m + '-01';
  const y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7));
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const to = SH.addDays(from, days);
  const prevM = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7), nextM = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  const label = new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  shell('calendar', 'Calendar', '<div class="empty">Loading…</div>', `<button class="btn btn-line btn-sm" id="blk">Block dates</button>`);
  document.getElementById('blk').onclick = blockForm;
  let C; try { C = await api('GET', `/api/host/calendar?from=${from}&to=${to}${prop ? '&property=' + prop : ''}`); } catch (e) { if (!handle401(e)) toast(e.message, true); return; }
  const dates = Array.from({ length: days }, (_, i) => SH.addDays(from, i)), today = SH.todayMyt();
  const cell = {}; C.nights.forEach(n => { cell[n.resource_id + '|' + n.night] = n; });
  const head = dates.map(x => { const wd = new Date(x + 'T00:00:00Z').getUTCDay(); return `<th class="${x === today ? 'today' : ''}" scope="col">${'SMTWTFS'[wd]}<br>${Number(x.slice(8))}</th>`; }).join('');
  const rows = C.resources.map(r => `<tr><th class="res" scope="row">${esc(r.property_id === 'kajang2' ? 'Kajang 2' : 'KK ' + r.name)}</th>${dates.map(x => {
    const n = cell[r.id + '|' + x]; const we = [5, 6].includes(new Date(x + 'T00:00:00Z').getUTCDay());
    if (!n) return `<td class="${x === today ? 'today' : ''} ${we ? 'we' : ''}"></td>`;
    if (n.block) return `<td class="${x === today ? 'today' : ''}"><span class="occ blk" title="${esc(n.block)}">✕</span></td>`;
    const prev = cell[r.id + '|' + SH.addDays(x, -1)]; const start = !prev || prev.booking_id !== n.booking_id;
    return `<td class="${x === today ? 'today' : ''}"><button class="occ ${n.source === 'direct' ? 'direct' : ''}" data-bk="${esc(n.booking_id)}" title="${esc(n.guest + ' · ' + n.ref + ' · ' + n.unit)}">${start ? esc(n.guest.replace(/^Demo /, '').slice(0, 6)) : ''}</button></td>`;
  }).join('')}</tr>`).join('');
  document.getElementById('view').innerHTML = `<div class="row"><a class="btn btn-line btn-sm" href="#calendar?m=${prevM}${prop ? '&p=' + prop : ''}" aria-label="Previous month">‹</a>
    <h2 class="grow">${esc(label)}</h2><a class="btn btn-line btn-sm" href="#calendar?m=${nextM}${prop ? '&p=' + prop : ''}" aria-label="Next month">›</a>
    <select id="cp" aria-label="Property"><option value="">All</option><option value="kajang2" ${prop === 'kajang2' ? 'selected' : ''}>Kajang 2</option><option value="suterabay" ${prop === 'suterabay' ? 'selected' : ''}>Sutera Bay KK</option></select></div>
    <div class="cal-wrap" tabindex="0" aria-label="Availability grid"><table class="cal"><thead><tr><th class="res">Room</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="legend"><span><i class="lg-d"></i>Direct</span><span><i class="lg-o"></i>Agoda / Airbnb</span><span><i class="lg-b"></i>Blocked</span><span>KK Entire Home fills both rooms</span></div>`;
  document.getElementById('cp').onchange = (e) => { location.hash = `#calendar?m=${m}${e.target.value ? '&p=' + e.target.value : ''}`; };
  wireRows(document.getElementById('view'));
}

// ---------- Finance / More (later phases, honest placeholders) ----------
function financeView() {
  shell('finance', 'Finance', `<div class="card stack"><p><b>Money In / Money Out, payouts, owner &amp; host settlements, expenses and documents</b> arrive in phase P05.</p>
    <p class="muted small">Booking charges and invoices are already recorded with each booking. Nothing here is simulated as paid.</p></div>`);
}
function moreView() {
  const pol = S.policies.map(p => `<div class="money-line"><span>${esc(p.property_id === 'kajang2' ? 'Kajang 2' : 'Sutera Bay KK')} · ${esc(SRC[p.source])}</span>
    <span class="pill ${p.allow_offplatform ? 'ok' : 'warn'}">${p.allow_offplatform ? 'Direct charges allowed' : 'Off-platform OFF'}</span></div>`).join('');
  shell('more', 'More', `<div class="cols"><div class="card stack"><h2>Signed in</h2><p>${esc(S.user.name)} · <span class="pill">${esc(S.user.role)}</span></p>
    <button class="btn btn-line" id="lo">Log out</button></div>
    <div class="card stack"><h2>Charges by source</h2><p class="small muted">Agoda / Airbnb stay OFF until the platform policy is verified (owner decision, 24 Dec 2026).</p>${pol}</div>
    <div class="card stack"><h2>Properties</h2>${S.units.map(u => `<div class="money-line"><span>${esc(u.property)} · ${esc(u.name)}</span><span class="muted small">max ${u.max_guests}</span></div>`).join('')}</div>
    <div class="card stack"><h2>Payment details shown to guests</h2><p class="small muted">Shown only to guests with an amount due. ${S.staging ? '<b>Staging:</b> use DEMO details and a DEMO QR image only.' : ''}</p>
      <button class="btn btn-line" data-recv="kajang2">Kajang 2</button><button class="btn btn-line" data-recv="suterabay">Sutera Bay KK</button></div>
    <div class="card stack"><h2>Access codes</h2><p class="small muted">Stored encrypted. Released to the guest only when arrival + rules are done, nothing is owed, and from 12:00 PM on check-in day. Changing a code here does not change the physical lock.</p>
      <button class="btn btn-line" data-sec="kajang2">Kajang 2</button><button class="btn btn-line" data-sec="suterabay">Sutera Bay KK</button></div>
    <div class="card"><h2>Coming next</h2><p class="small muted">Stock, maintenance, owners &amp; hosts, housekeeping links and reports (P04–P06).</p></div></div>`);
  document.querySelectorAll('[data-recv]').forEach(b => b.onclick = () => receivingForm(b.dataset.recv));
  document.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => secretsForm(b.dataset.sec));
  document.getElementById('lo').onclick = async () => { await api('POST', '/api/host/logout').catch(() => {}); S.user = null; SH.csrf = null; loginView(); };
}

// ---------- sheet helper ----------
function sheet(title, html, onClose) {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t"><div class="sheet-head"><h2 id="sh-t">${esc(title)}</h2><button class="x" aria-label="Close">×</button></div><div class="sh-body">${html}</div></div>`;
  const last = document.activeElement;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); if (last && last.focus) last.focus(); onClose && onClose(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  bg.querySelector('.x').onclick = close;
  document.addEventListener('keydown', key);
  document.body.appendChild(bg);
  const f = bg.querySelector('input, select, button:not(.x)'); (f || bg.querySelector('.x')).focus();
  return { el: bg.querySelector('.sh-body'), close, setTitle: (x) => { bg.querySelector('#sh-t').textContent = x; } };
}
const refresh = () => route();

// ---------- New booking: ONE form, source last ----------
function bookingForm() {
  const today = SH.todayMyt();
  const units = S.units;
  const html = `<form id="bf" class="stack" novalidate>
    <div class="form-sec"><fieldset class="fs"><legend>Where</legend><div class="seg" role="radiogroup">${units.map((u, i) => `<label><input type="radio" name="unit_id" value="${esc(u.id)}" ${i === 0 ? 'checked' : ''}><span>${esc(unitShort[u.id] || u.name)}</span></label>`).join('')}</div></fieldset></div>
    <div class="form-sec stack"><fieldset class="fs"><legend>When</legend>
      <div class="grid2"><label class="f">Check-in<input type="date" name="checkin_date" value="${today}" min="${SH.addDays(today, -60)}" required></label>
      <label class="f">Check-out<input type="date" name="checkout_date" value="${SH.addDays(today, 1)}" required></label>
      <label class="f">Check-in time<input type="time" name="checkin_time" value="15:00" step="900"></label>
      <label class="f">Check-out time<input type="time" name="checkout_time" value="11:00" step="900"></label></div>
      <div class="grid2"><label class="f">Guests<input type="number" name="pax" value="2" min="1" max="7" inputmode="numeric" required></label><div class="small muted" id="nights"></div></div></fieldset></div>
    <div class="form-sec stack"><fieldset class="fs"><legend>Guest</legend>
      <label class="f">Name<input name="guest_name" autocomplete="off" required></label>
      <div class="grid2"><label class="f">WhatsApp<input name="guest_phone" type="tel" inputmode="tel" placeholder="012-345 6789 or +44…" required></label>
      <label class="f">Email <span class="opt">(optional)</span><input name="guest_email" type="email" inputmode="email"></label></div></fieldset></div>
    <div class="form-sec stack"><fieldset class="fs"><legend>Money</legend>
      <div class="grid2"><label class="f">Booking value (RM)<input name="internal_value" inputmode="decimal" placeholder="0.00"></label>
      <label class="f">Refundable deposit (RM)<input name="deposit" inputmode="decimal" value="100"></label></div>
      <div id="extras" class="stack"></div><button type="button" class="btn btn-soft btn-sm" id="addx">${icon('plus')} Add extra charge</button></fieldset></div>
    <div class="form-sec stack"><fieldset class="fs"><legend>Source</legend><div class="seg" role="radiogroup">
      <label><input type="radio" name="source" value="direct" checked><span>Direct</span></label><label><input type="radio" name="source" value="agoda"><span>Agoda</span></label><label><input type="radio" name="source" value="airbnb"><span>Airbnb</span></label></div>
      <label class="f hidden" id="pref">Platform reference <span class="opt">(optional)</span><input name="platform_ref" autocomplete="off"></label>
      <label class="f">Remarks <span class="opt">(internal, optional)</span><input name="remarks" autocomplete="off"></label></fieldset></div>
    <div class="card stack" id="sum" aria-live="polite"></div>
    <div id="berr" class="err hidden" role="alert"></div>
    <button class="btn btn-primary btn-block" type="submit">Create booking</button></form>`;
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
    const pol = S.policies.find(p => p.property_id === unit.property_id && p.source === src);
    const lines = [];
    if (src === 'direct') { if (sen(val('internal_value'))) lines.push(['Accommodation', sen(val('internal_value'))]); }
    const allowed = src === 'direct' || (pol && pol.allow_offplatform);
    if (allowed) { if (sen(val('deposit'))) lines.push(['Refundable deposit', sen(val('deposit'))]); extras().forEach(x => sen(x.amount) && lines.push([x.description || 'Extra', sen(x.amount)])); }
    const total = lines.reduce((s, l) => s + l[1], 0);
    sh.el.querySelector('#sum').innerHTML = `<h3>Guest pays host directly</h3>${lines.map(l => `<div class="money-line"><span>${esc(l[0])}</span><span class="mono">${rm(l[1])}</span></div>`).join('')}
      <div class="money-line total"><span>Total</span><span class="mono">${rm(total)}</span></div>
      ${src !== 'direct' ? `<p class="small muted">The ${esc(SRC[src])} booking value stays internal. The guest never sees it.</p>` : ''}
      ${!allowed ? `<div class="note warn small">Off-platform charges for ${esc(SRC[src])} are OFF (policy not verified). Deposit and extras will not be charged; the guest sees RM0.${extras().length ? ' Remove the extra charges to continue.' : ''}</div>` : ''}`;
  }
  f.addEventListener('input', summary); f.addEventListener('change', summary); summary();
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
      } catch (e) { if (handle401(e)) { sh.close(); return; } err.textContent = e.message; err.classList.remove('hidden'); err.scrollIntoView({ block: 'nearest' }); }
    });
  };
}
function createdHtml(r) {
  return `<div class="stack"><div class="note ok"><b>${esc(r.ref)}</b> · ${esc(r.guest.name)} · ${esc(unitShort[r.unit_id] || r.unit)} · ${esc(d(r.checkin_date))} → ${esc(d(r.checkout_date))}
    ${r.money.due_sen ? ` · guest pays ${rm(r.money.due_sen)}` : ' · nothing to pay host'}${r.invoice ? ` · invoice ${esc(r.invoice)}` : ''}</div>
    ${shareHtml(r.share)}<button class="btn btn-line btn-block" id="done">Done</button></div>`;
}
function shareHtml(s) {
  if (!s || !s.link) return '<div class="note warn">Guest link is revoked. Reissue it from the booking.</div>';
  return `<h3>Send to guest</h3><div class="share-box" id="stext">${esc(s.text)}</div>
    <div class="grid2"><a class="btn btn-wa" id="swa" href="${esc(s.whatsapp)}" target="_blank" rel="noopener noreferrer">${icon('wa')} Open WhatsApp</a><button class="btn btn-soft" id="scopy" type="button">Copy message</button></div>
    <button class="btn btn-line btn-block btn-sm" id="slink" type="button">Copy link only</button>
    <p class="small muted">WhatsApp opens with the message ready. Nothing is sent until you press send. Re-sending always uses this same link.</p>`;
}
function wireShare(root, s) {
  if (!s || !s.link) return;
  root.querySelector('#scopy').onclick = async () => toast(await copy(s.text) ? 'Message copied' : 'Copy failed', false);
  root.querySelector('#slink').onclick = async () => toast(await copy(s.link) ? 'Link copied' : 'Copy failed', false);
}
async function shareSheet(id) {
  try { const s = await api('GET', `/api/host/bookings/${id}/share`); const sh = sheet('Send link', shareHtml(s)); wireShare(sh.el, s); }
  catch (e) { if (!handle401(e)) toast(e.message, true); }
}

// ---------- Booking detail ----------
const pillCls = { released: 'ok', authorized: 'info', paid: 'ok', not_required: 'ok', unpaid: 'warn', partial: 'warn', overpaid: 'info', confirmed: 'ok', cancelled: 'bad', no_show: 'bad', revoked: 'bad', pending: '', preparing: '' };
async function bookingDetail(id) {
  let b; try { b = await api('GET', '/api/host/bookings/' + id); } catch (e) { if (!handle401(e)) toast(e.message, true); return; }
  const st = b.status;
  const pills = [['Booking', st.booking], ['Payment', st.payment], ['Guest', st.guest], ['Access', st.access], ...(st.refund ? [['Refund', st.refund]] : [])]
    .map(([k, v]) => `<span class="pill ${pillCls[v] || ''}">${k}: ${esc(String(v).replace(/_/g, ' '))}</span>`).join(' ');
  const lines = b.money.charges.map(c => `<div class="money-line"><span>${esc(c.description)}${c.kind === 'deposit' ? ' <span class="pill info">refundable</span>' : ''}</span><span class="mono">${rm(c.amount_sen)}</span></div>`).join('')
    || '<p class="small muted">No charges payable to host.</p>';
  const active = st.booking === 'confirmed';
  const sh = sheet(`${b.guest.name} · ${b.ref}`, `<div class="stack">
    <div class="row">${pills}</div>
    <div class="card stack"><div class="grid2"><div><div class="small muted">Room</div><b>${esc(b.unit)}</b></div><div><div class="small muted">Source</div><b class="src">${esc(SRC[b.source])}</b>${b.platform_ref ? ' · ' + esc(b.platform_ref) : ''}</div>
      <div><div class="small muted">Check-in</div><b>${esc(d(b.checkin_date, { weekday: 'short', day: 'numeric', month: 'short' }))}</b> ${esc(t(b.checkin_time))}</div>
      <div><div class="small muted">Check-out</div><b>${esc(d(b.checkout_date, { weekday: 'short', day: 'numeric', month: 'short' }))}</b> ${esc(t(b.checkout_time))}</div>
      <div><div class="small muted">Guests</div><b>${b.pax}</b></div><div><div class="small muted">WhatsApp</div><a href="https://wa.me/${esc(b.guest.phone.slice(1))}" target="_blank" rel="noopener noreferrer">${esc(b.guest.phone)}</a></div></div>
      ${b.remarks ? `<div class="note info small">${esc(b.remarks)}</div>` : ''}</div>
    <div class="card"><h3>Payable to host</h3>${lines}<div class="money-line total"><span>Due now</span><span class="mono">${rm(b.money.due_sen)}</span></div>
      <p class="small muted">Booking value (internal${b.source !== 'direct' ? ', hidden from guest' : ''}): ${rm(b.internal_value_sen)}</p></div>
    ${paySection(b)}
    ${arrivalSection(b)}
    ${active ? `<div class="card stack">${shareHtml(b.share)}</div>` : ''}
    ${active ? `<details class="card"><summary><b>Change dates / room</b></summary><form id="ef" class="stack" novalidate>
      <div class="seg">${S.units.filter(u => u.property_id === b.property_id).map(u => `<label><input type="radio" name="unit_id" value="${esc(u.id)}" ${u.id === b.unit_id ? 'checked' : ''}><span>${esc(unitShort[u.id])}</span></label>`).join('')}</div>
      <div class="grid2"><label class="f">Check-in<input type="date" name="checkin_date" value="${b.checkin_date}"></label><label class="f">Check-out<input type="date" name="checkout_date" value="${b.checkout_date}"></label>
      <label class="f">Check-in time<input type="time" name="checkin_time" value="${b.checkin_time}"></label><label class="f">Check-out time<input type="time" name="checkout_time" value="${b.checkout_time}"></label>
      <label class="f">Guests<input type="number" name="pax" value="${b.pax}" min="1"></label></div>
      <div class="err hidden" id="eerr" role="alert"></div><button class="btn btn-primary" type="submit">Save changes</button><p class="small muted">The guest link stays the same.</p></form></details>
    <details class="card"><summary><b>More actions</b></summary><div class="stack">
      <div class="grid2"><button class="btn btn-danger" data-x="cancel">Cancel booking</button><button class="btn btn-danger" data-x="no_show">Mark no-show</button></div>
      <div class="grid2"><button class="btn btn-line" data-x="revoke">Revoke link</button><button class="btn btn-line" data-x="reissue">Issue new link</button></div>
      <p class="small muted">Revoke only if the link was shared with the wrong person. The old link stops working.</p></div></details>` : ''}
  </div>`);
  wireShare(sh.el, b.share);
  sh.el.querySelectorAll('[data-proof]').forEach(x => x.onclick = () => { sh.close(); reviewProof(x.dataset.proof); });
  sh.el.querySelectorAll('[data-acc]').forEach(x => x.onclick = () => {
    const rel = x.dataset.acc === 'release';
    const reason = prompt(rel ? 'Release access codes early — reason (recorded):' : 'Hide access codes from the guest — reason:');
    if (!reason) return;
    busy(x, async () => { try { await api('POST', `/api/host/bookings/${b.id}/access/${x.dataset.acc}`, { reason }); toast(rel ? 'Codes released' : 'Codes hidden'); sh.close(); bookingDetail(b.id); } catch (e) { toast(e.message, true); } });
  });
  const vq = sh.el.querySelector('#vqf');
  if (vq) vq.onsubmit = (ev) => { ev.preventDefault(); busy(vq.querySelector('[type=submit]'), async () => {
    try { const file = await SH.readFile(vq.querySelector('input[type=file]').files[0], 1400); await api('POST', `/api/host/bookings/${b.id}/visitor-qr`, { file, plate: b.arrival && b.arrival.plate }); toast('Visitor QR saved — guest can see it now'); sh.close(); bookingDetail(b.id); refresh(); }
    catch (e) { toast(e.message, true); } }); };
  const ef = sh.el.querySelector('#ef');
  if (ef) ef.onsubmit = (ev) => {
    ev.preventDefault();
    const body = Object.fromEntries(new FormData(ef)); body.pax = Number(body.pax); body.version = b.version;
    busy(ef.querySelector('[type=submit]'), async () => {
      try { await api('POST', `/api/host/bookings/${b.id}/stay`, body); toast('Booking updated'); sh.close(); bookingDetail(b.id); refresh(); }
      catch (e) { const el = sh.el.querySelector('#eerr'); el.textContent = e.message; el.classList.remove('hidden'); }
    });
  };
  sh.el.querySelectorAll('[data-x]').forEach(btn => btn.onclick = () => {
    const x = btn.dataset.x;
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
    ${['under_review', 'duplicate_hold'].includes(p.status) ? `<button class="btn btn-primary btn-sm" data-proof="${esc(p.id)}">Review</button>` : `<a class="small" href="/api/host/files/${esc(p.file_id)}" target="_blank" rel="noopener">View</a>`}</div>`).join('');
  const docs = b.documents.map(x => `<a class="pill ${x.audience === 'internal' ? '' : 'info'}" href="/api/host/docs/${esc(x.serial)}.pdf" target="_blank" rel="noopener">${esc(x.serial)}${x.audience === 'internal' ? ' (internal)' : ''}</a>`).join(' ');
  return `<div class="card stack"><h3>Payments &amp; documents</h3>${proofs || '<p class="small muted">No payment proof uploaded yet.</p>'}
    ${b.money.credit_sen ? `<div class="note info small">Overpayment credit ${rm(b.money.credit_sen)} — settle at refund.</div>` : ''}
    ${b.deposit_held_sen ? `<div class="money-line"><span>Deposit held (refundable)</span><span class="mono">${rm(b.deposit_held_sen)}</span></div>` : ''}
    <div class="row">${docs || '<span class="small muted">No documents yet.</span>'}</div></div>`;
}
function arrivalSection(b) {
  const a = b.arrival, acc = b.access;
  const arr = a ? `<div class="grid2"><div><div class="small muted">Arriving by</div><b>${a.transport === 'car' ? 'Car' : a.transport === 'ehailing' ? 'E-hailing / drop-off' : 'Other'}</b></div>
      <div><div class="small muted">ETA</div><b>${a.eta === 'unsure' ? 'Not sure yet' : esc(a.eta ? t(a.eta) : '—')}</b></div>
      ${a.transport === 'car' ? `<div><div class="small muted">Plate</div><b class="mono">${esc(a.plate || '—')}</b></div><div><div class="small muted">Driver · car</div><b>${esc(a.driver_name || '')}</b> ${esc(a.car_model || '')}</div>` : ''}</div>`
    : '<p class="small muted">Guest has not filled the arrival form yet.</p>';
  const vq = b.property_id === 'kajang2' && a && a.transport === 'car'
    ? `<form id="vqf" class="stack"><div class="small"><b>Management Visitor QR</b> ${b.visitor_qr ? '<span class="pill ok">Uploaded</span>' : '<span class="pill warn">Needed</span>'}</div>
        <p class="small muted">Register plate <b class="mono">${esc(a.plate || '')}</b> with management, then upload the QR they issue. The app never makes its own QR.</p>
        <input type="file" accept="image/*,application/pdf" required aria-label="Visitor QR image"><button class="btn btn-line btn-sm" type="submit">${b.visitor_qr ? 'Replace' : 'Upload'} Visitor QR</button></form>` : '';
  const active = b.status.booking === 'confirmed';
  const accHtml = `<div class="money-line"><span>Access codes</span><span class="pill ${acc.status === 'released' ? 'ok' : acc.status === 'pending' ? 'warn' : ''}">${ACC[acc.status]}</span></div>
    ${acc.reasons.length && acc.status !== 'revoked' && acc.status !== 'expired' ? `<p class="small muted">Waiting for: ${acc.reasons.map(r => WHY[r] || r).join(', ')}${acc.release_at ? ' · releases ' + esc(new Date(acc.release_at).toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) : ''}</p>` : ''}
    ${active && acc.status !== 'released' && acc.status !== 'expired' ? '<button class="btn btn-line btn-sm" data-acc="release">Release early…</button>' : ''}
    ${active && acc.status === 'released' ? '<button class="btn btn-line btn-sm" data-acc="revoke">Hide codes…</button>' : ''}`;
  return `<div class="card stack"><h3>Arrival &amp; access</h3>${arr}${vq}${accHtml}</div>`;
}
async function reviewProof(pid) {
  let list; try { list = (await api('GET', '/api/host/proofs')).proofs; } catch (e) { if (!handle401(e)) toast(e.message, true); return; }
  const p = list.find(x => x.id === pid); if (!p) { toast('Already reviewed'); return refresh(); }
  const exp = p.expected.map(c => `<div class="money-line"><span>${esc(c.description)}</span><span class="mono">${rm(c.open_sen)}</span></div>`).join('');
  const sh = sheet(`Check payment · ${p.guest}`, `<div class="stack">
    ${p.status === 'duplicate_hold' ? '<div class="note warn small"><b>This exact image was uploaded before.</b> Only approve if the bank shows a separate, new credit.</div>' : ''}
    <div class="proof-view"><img src="/api/host/files/${esc(p.file_id)}" alt="Payment proof from guest" class="proof-img"><a class="small" href="/api/host/files/${esc(p.file_id)}" target="_blank" rel="noopener">Open full size</a></div>
    <div class="card"><div class="small muted">Guest says</div><b>${rm(p.claimed_amount_sen)}</b>${p.claimed_ref ? ' · ref ' + esc(p.claimed_ref) : ''}${p.claimed_date ? ' · ' + esc(d(p.claimed_date)) : ''}
      <h3 class="mt">Expected</h3>${exp}<div class="money-line total"><span>Due</span><span class="mono">${rm(p.due_sen)}</span></div></div>
    <div class="note info small">Open your bank app first. Approve only what actually arrived. A proof screenshot is not money.</div>
    <form id="apf" class="stack" novalidate><div class="grid2">
      <label class="f">Amount received (RM)<input name="amount" inputmode="decimal" value="${(p.claimed_amount_sen / 100).toFixed(2)}" required></label>
      <label class="f">Date received<input type="date" name="received_date" value="${SH.todayMyt()}"></label></div>
      <label class="f">Bank reference (from your bank app)<input name="bank_ref" autocomplete="off" required placeholder="e.g. 0123456789"></label>
      <div class="seg"><label><input type="radio" name="method" value="bank" ${p.method !== 'duitnow' ? 'checked' : ''}><span>Bank transfer</span></label><label><input type="radio" name="method" value="duitnow" ${p.method === 'duitnow' ? 'checked' : ''}><span>DuitNow QR</span></label></div>
      <div class="err hidden" id="aperr" role="alert"></div>
      <button class="btn btn-primary" type="submit">Approve &amp; record</button></form>
    <details class="card"><summary><b>Not received / wrong?</b></summary><form id="rjf" class="stack"><label class="f">Message to guest<textarea name="reason" rows="2" required placeholder="e.g. We have not received this transfer yet. Please check the account number."></textarea></label>
      <div class="grid2"><button class="btn btn-line" type="submit" data-k="correction">Ask for new proof</button><button class="btn btn-danger" type="submit" data-k="reject">Reject</button></div></form></details></div>`);
  const f = sh.el.querySelector('#apf'), key = 'apv-' + p.id;
  f.onsubmit = (ev) => { ev.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    try {
      const r = await api('POST', `/api/host/proofs/${p.id}/approve`, Object.fromEntries(new FormData(f)), { idem: key + '-' + (f.bank_ref.value || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 30) });
      sh.close(); toast(`Recorded · ${r.documents.join(', ')}`); bookingDetail(p.booking_id); refresh();
    } catch (e) { const el = sh.el.querySelector('#aperr'); el.textContent = e.message; el.classList.remove('hidden'); }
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
    ${r.qr_file_id ? `<img class="proof-img" src="/api/host/files/${esc(r.qr_file_id)}" alt="Current QR">` : ''}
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
    ${r.items.map((x, i) => `<label class="f">${esc(x.label)}<input name="v${i}" value="${esc(x.value)}" autocomplete="off" spellcheck="false" class="mono"></label>`).join('')}
    <div class="err hidden" id="serr" role="alert"></div><button class="btn btn-primary" type="submit">Save codes</button>
    <p class="small muted">Remember to change the real lock too when you rotate a code.</p></form>`);
  const f = sh.el.querySelector('#sf');
  f.onsubmit = (ev) => { ev.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    try { await api('POST', `/api/host/properties/${pid}/secrets`, { items: r.items.map((x, i) => ({ k: x.k, unit_id: x.unit_id, value: f['v' + i].value })) }); toast('Codes saved'); sh.close(); }
    catch (e) { const el = sh.el.querySelector('#serr'); el.textContent = e.message; el.classList.remove('hidden'); } }); };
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
