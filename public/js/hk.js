// Housekeeping task link: inspection (All OK or issues with photo) → cleaning → laundry.
// One language at a time (BM by default, EN on tap). Shows no guest contact, bank details or money.
'use strict';
(() => {
const { esc, api, toast, busy } = SH;
const app = document.getElementById('app');
window.addEventListener('hashchange', () => location.reload()); // another link opened in the same tab
const token = (location.pathname + location.hash).split('/hk/')[1] || '';
const url = (p = '') => `/api/hk/${encodeURIComponent(token)}${p}`;
let lang = (() => { let s = null; try { s = localStorage.getItem('sh1_lang'); } catch {} return s === 'en' ? 'en' : 'ms'; })();

const TX = {
  ms: {
    eyebrow: 'Pengemasan', step: 'Langkah {n} daripada 3', done: 'Siap', checkout: 'Checkout',
    seg: ['Periksa', 'Kemas', 'Dobi', 'Sedia'],
    cat: { keys: 'Kunci / kad', appliances: 'Aircond & perkakas', damage: 'Barang rosak / hilang', smoking_stains: 'Merokok / kesan kotoran', kitchen_rubbish: 'Dapur / sampah', linen_towels: 'Tuala / cadar', other: 'Lain-lain' },
    st: { pending: 'Belum mula', in_progress: 'Sedang buat', completed: 'Selesai' },
    h_insp: ['Periksa unit dahulu', 'Periksa sebelum mengemas.'],
    h_clean0: ['Masa untuk mengemas', 'Mula kemas unit.'], h_clean1: ['Sedang mengemas…', 'Tekan Selesai bila siap.'],
    h_laun0: ['Siapkan tuala dan cadar', 'Seterusnya: dobi.'], h_laun1: ['Sedang urus dobi…', 'Tekan Selesai bila siap.'],
    h_ready: ['Unit sedia — terima kasih!', 'Semua siap. Unit sudah sedia.'], h_end: ['Kerja anda siap — terima kasih!', 'Menunggu host tandakan unit sedia.'],
    insp_t: 'Pemeriksaan', insp_p: 'Tekan <b>Masalah</b> jika ada yang tak kena dan ambil gambar. Selebihnya biar OK.',
    ok: 'OK', issue: 'Masalah', all_ok: 'Semua OK', n_issue: '{n} masalah', what: 'Apa yang dijumpai?', photo: 'Gambar (wajib)',
    send_ok: 'Semua OK — hantar', send_n: 'Hantar {n} masalah', photo_req: 'Gambar diperlukan: {c}',
    clean_t: 'Mengemas', clean_p: 'Kemas seluruh unit. Tekan Selesai bila siap.', laun_t: 'Dobi / cadar', laun_p: 'Tukar dan urus tuala serta cadar. Tekan Selesai bila siap.',
    start: 'Mula', finish: 'Selesai', end_t: 'Semua langkah siap', end_p: 'Terima kasih! Anda boleh tutup halaman ini.',
    tl_t: 'Perjalanan kerja', tl: ['Pemeriksaan', 'Mengemas', 'Dobi', 'Unit'], res_ok: 'Semua OK', res_iss: '{n} masalah dihantar',
    ready: 'Sedia', not_ready: 'Belum sedia',
    stock_t: 'Semak stok', stock_p: 'Tekan barang untuk tukar paras: Cukup → Sikit → Habis.', stock_sent: 'Dihantar', optional: 'Pilihan', lvl: { ok: 'Cukup', low: 'Sikit', empty: 'Habis' }, stock_save: 'Simpan stok',
    sc: { toiletries: 'Kelengkapan tetamu', kitchen: 'Dapur', cleaning_fragrance: 'Pembersihan / wangian', linen: 'Linen & tuala', other: 'Lain-lain' },
    all_full: 'Semua cukup', buy_t: 'Perlu dibeli', buy_none: 'Tiada apa perlu dibeli 👍', unsaved: 'Belum disimpan', stock_save_n: 'Simpan stok · {n} perlu dibeli', sum: '{a} cukup · {b} sikit · {c} habis',
    skip: 'Langkau basuh — gabung batch seterusnya', skip_p: 'Tuala dan cadar disimpan untuk dibasuh bersama batch seterusnya. Unit masih boleh jadi sedia.', skip_yes: 'Ya, langkau basuh', cancel: 'Batal', st_def: 'Dilangkau · batch seterusnya',
    sent: 'Pemeriksaan dihantar', saved: 'Stok disimpan', foot: 'Jangan kongsi pautan ini. Tamat {t}.', lang: 'Bahasa',
  },
  en: {
    eyebrow: 'Housekeeping', step: 'Step {n} of 3', done: 'Done', checkout: 'Checkout',
    seg: ['Inspect', 'Clean', 'Laundry', 'Ready'],
    cat: { keys: 'Keys / card', appliances: 'Aircond & appliances', damage: 'Damaged / missing items', smoking_stains: 'Smoking / stains', kitchen_rubbish: 'Kitchen / rubbish', linen_towels: 'Towels / linen', other: 'Other' },
    st: { pending: 'Not started', in_progress: 'In progress', completed: 'Done' },
    h_insp: ['Check the unit first', 'Inspect before you clean.'],
    h_clean0: ['Time to clean', 'Start cleaning the unit.'], h_clean1: ['Cleaning…', 'Tap Done when finished.'],
    h_laun0: ['Towels and linen next', 'Next: laundry.'], h_laun1: ['Laundry in progress…', 'Tap Done when finished.'],
    h_ready: ['Unit ready — thank you!', 'All done. The unit is ready.'], h_end: ['Your work is done — thank you!', 'Waiting for the host to mark the unit ready.'],
    insp_t: 'Inspection', insp_p: 'Tap <b>Issue</b> only where something is wrong and take a photo. Leave the rest as OK.',
    ok: 'OK', issue: 'Issue', all_ok: 'All OK', n_issue: '{n} issue(s)', what: 'What did you find?', photo: 'Photo (required)',
    send_ok: 'All OK — send', send_n: 'Send {n} issue(s)', photo_req: 'Photo required: {c}',
    clean_t: 'Cleaning', clean_p: 'Clean the whole unit, then tap Done.', laun_t: 'Laundry / linen', laun_p: 'Sort the towels and linen, then tap Done.',
    start: 'Start', finish: 'Done', end_t: 'All steps done', end_p: 'Thank you! You can close this page.',
    tl_t: 'Progress', tl: ['Inspection', 'Cleaning', 'Laundry', 'Unit'], res_ok: 'All OK', res_iss: 'Issues sent · {n}',
    ready: 'Ready', not_ready: 'Not ready',
    stock_t: 'Stock check', stock_p: 'Tap an item to change it: Enough → Low → Out.', stock_sent: 'Sent', optional: 'Optional', lvl: { ok: 'Enough', low: 'Low', empty: 'Out' }, stock_save: 'Save stock',
    sc: { toiletries: 'Guest toiletries', kitchen: 'Kitchen', cleaning_fragrance: 'Cleaning / fragrance', linen: 'Linen & towels', other: 'Other' },
    all_full: 'All enough', buy_t: 'To buy', buy_none: 'Nothing to buy 👍', unsaved: 'Not saved', stock_save_n: 'Save stock · {n} to buy', sum: '{a} enough · {b} low · {c} out',
    skip: 'Skip wash — add to next batch', skip_p: 'Towels and linen are kept to wash with the next batch. The unit can still be ready.', skip_yes: 'Yes, skip the wash', cancel: 'Cancel', st_def: 'Skipped · next batch',
    sent: 'Inspection sent', saved: 'Stock saved', foot: 'Do not share this link. It expires {t}.', lang: 'Language',
  },
};
const T = () => TX[lang];
const CE = { keys: '🔑', appliances: '❄️', damage: '🧩', smoking_stains: '🚭', kitchen_rubbish: '🗑️', linen_towels: '🛏️', other: '➕' };
const STC = { pending: '', in_progress: 'info', completed: 'ok' };
const SCE = { toiletries: '🧴', kitchen: '🍽️', cleaning_fragrance: '🧽', linen: '🛏️', other: '📦' };
const LV = ['ok', 'low', 'empty'];
let V = null;
const issues = new Set();
const notes = {}, files = {}; // kept across re-renders (language switch)
let lvl = {}; // stock levels picked but not saved yet (kept across re-renders)
let skipAsk = false;

async function load() {
  try { V = await api('GET', url()); render(); }
  catch (e) { app.innerHTML = `<div class="g"><div class="g-top"><img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="77" height="32"></div><div class="secs"><div class="card"><h1>${esc(e.message)}</h1></div></div></div>`; }
}
function render() {
  const t = T(), insp = V.tasks.inspection, done = insp.status === 'completed';
  document.documentElement.lang = lang === 'ms' ? 'ms' : 'en';
  const when = new Date(V.checkout_date + 'T00:00:00Z').toLocaleDateString(lang === 'ms' ? 'ms-MY' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const cl = V.tasks.cleaning, la = V.tasks.laundry, ready = V.readiness.state === 'ready';
  const steps = [done, cl.status === 'completed', la.status === 'completed', ready];
  const cur = steps.indexOf(false), stage = !done ? 'insp' : cl.status !== 'completed' ? 'cleaning' : la.status !== 'completed' ? 'laundry' : 'end';
  // Big status card, like a delivery tracker: one picture, one line, a 4-part bar.
  const h = stage === 'insp' ? ['🔍', ...t.h_insp, t.step.replace('{n}', 1)]
    : stage === 'cleaning' ? ['🧹', ...(cl.status === 'in_progress' ? t.h_clean1 : t.h_clean0), t.step.replace('{n}', 2)]
    : stage === 'laundry' ? ['🧺', ...(la.status === 'in_progress' ? t.h_laun1 : t.h_laun0), t.step.replace('{n}', 3)]
    : ready ? ['🏠', ...t.h_ready, t.done] : ['✅', ...t.h_end, t.done];
  const seg = `<div class="hkx-seg" role="img" aria-label="${esc(t.seg.map((x, i) => x + (steps[i] ? ' ✓' : '')).join(', '))}">${t.seg.map((x, i) => `<div class="${steps[i] ? 'd' : i === cur ? 'c' : ''}"><i></i><span>${esc(x)}</span></div>`).join('')}</div>`;
  const nIss = issues.size, cats = V.categories || [];
  const sendTxt = () => nIss ? t.send_n.replace('{n}', nIss) : t.send_ok;
  const sheet = stage === 'insp' ? `<form id="inf" class="card stack hkx-card" novalidate>
      <div class="row between"><h3>🔍 ${esc(t.insp_t)}</h3><span class="pill ${nIss ? 'warn' : 'ok'}" id="incount">${esc(nIss ? t.n_issue.replace('{n}', nIss) : t.all_ok)}</span></div>
      <p class="small muted">${t.insp_p}</p>
      ${cats.map(c => `<div class="hk-cat${issues.has(c) ? ' bad' : ''}" data-cat="${c}"><div class="hkx-row"><span class="hk-ce" aria-hidden="true">${CE[c] || '•'}</span><b>${esc(t.cat[c] || c)}</b>
        <div class="seg seg-sm hkx-tg"><label><input type="radio" name="c_${c}" value="ok" ${issues.has(c) ? '' : 'checked'}><span>✓ ${esc(t.ok)}</span></label><label><input type="radio" name="c_${c}" value="issue" ${issues.has(c) ? 'checked' : ''}><span>⚠ ${esc(t.issue)}</span></label></div></div>
        <div class="stack ${issues.has(c) ? '' : 'hidden'}" data-iss="${c}"><label class="f">${esc(t.what)}<textarea name="d_${c}" rows="2">${esc(notes[c] || '')}</textarea></label>
        <label class="f hkx-cam">📷 ${esc(t.photo)}<input type="file" name="p_${c}" accept="image/*" capture="environment"></label></div></div>`).join('')}
      <div class="err hidden" id="inerr" role="alert"></div>
      <div class="hkx-bar"><button class="btn btn-primary btn-block" type="submit" id="insub">${esc(sendTxt())}</button></div></form>`
    : stage === 'cleaning' || stage === 'laundry' ? (() => { const k = stage, tk = V.tasks[k]; return `<section class="card stack hkx-card hkx-task">
      <div class="row between"><h3>${k === 'cleaning' ? '🧹 ' + esc(t.clean_t) : '🧺 ' + esc(t.laun_t)}</h3><span class="pill ${STC[tk.status]}">${esc(t.st[tk.status])}</span></div>
      <p class="small muted">${esc(k === 'cleaning' ? t.clean_p : t.laun_p)}</p>
      ${k === 'laundry' ? (skipAsk ? `<div class="hkx-skc" id="skc" role="group"><p class="small">♻️ ${esc(t.skip_p)}</p><div class="grid2"><button type="button" class="btn btn-line" id="skno">${esc(t.cancel)}</button><button type="button" class="btn btn-primary" id="skyes">${esc(t.skip_yes)}</button></div></div>`
        : `<button type="button" class="hkx-skip" id="skip">♻️ ${esc(t.skip)}</button>`) : ''}
      <div class="hkx-bar grid2">${tk.status === 'pending' ? `<button class="btn btn-line" data-t="${k}" data-s="in_progress">${esc(t.start)}</button>` : '<span></span>'}<button class="btn btn-primary" data-t="${k}" data-s="completed">${esc(t.finish)}</button></div></section>`; })()
    : `<section class="card stack hkx-card hkx-end"><div class="tick-big sm" aria-hidden="true"><b>✓</b></div><h3>${esc(t.end_t)}</h3><p class="small muted">${esc(t.end_p)}</p></section>`;
  // Timeline: what is done (with result), what is now, what is next.
  const res = done ? (insp.result === 'passed' ? t.res_ok : t.res_iss.replace('{n}', V.findings.length)) : t.st[insp.status] || '';
  const tl = [['🔍', res, done && V.findings.length ? V.findings.map(f => `<div class="hkx-f"><b>${esc(t.cat[f.category] || f.category)}</b> ${f.has_photo ? '📷' : ''}<br><span class="small">${esc(f.description)}</span></div>`).join('') : ''],
    ['🧹', t.st[cl.status], ''], ['🧺', la.result === 'deferred' ? t.st_def : t.st[la.status], ''], ['🏠', ready ? t.ready : t.not_ready, '']];
  const timeline = `<section class="card hkx-tl"><h3>${esc(t.tl_t)}</h3><ol>${tl.map((x, i) => `<li class="${steps[i] ? 'd' : i === cur ? 'c' : ''}"><u aria-hidden="true">${steps[i] ? '✓' : i + 1}</u><div><b>${x[0]} ${esc(t.tl[i])}</b><span class="small muted">${esc(x[1] || '')}</span>${x[2]}</div></li>`).join('')}</ol></section>`;
  const exp = new Date(V.expires_at).toLocaleString(lang === 'ms' ? 'ms-MY' : 'en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  app.innerHTML = `<div class="g hk hkx">
    <header class="g-top"><img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="77" height="32"><div class="hkx-tr"><span class="pill">${esc(V.ref)}</span>
      <div class="lang" role="group" aria-label="${esc(t.lang)}"><button type="button" data-l="ms" aria-pressed="${lang === 'ms'}">BM</button><button type="button" data-l="en" aria-pressed="${lang === 'en'}">EN</button></div></div></header>
    <div class="secs">
      <section class="hkx-hero${stage === 'end' ? ' ok' : ''}"><div class="hkx-u"><small>${esc(t.eyebrow)}</small><b>${esc(V.unit)}</b><span>${esc(V.property)} · 🧳 ${esc(t.checkout)} ${esc(when)}</span></div>
        <div class="hkx-st"><span class="hkx-pic" aria-hidden="true">${h[0]}</span><div><small>${esc(h[3])}</small><h2>${esc(h[1])}</h2><p>${esc(h[2])}</p></div></div>${seg}</section>
      ${sheet}
      ${timeline}
      ${V.stock && V.stock.length ? stockCard(t) : ''}
      <p class="small muted">${esc(t.foot.replace('{t}', exp))}</p>
    </div></div>`;
  wire();
}
// Stock check: grouped by category, a level gauge per item (tap the item to cycle Enough → Low → Out),
// a live "to buy" list and a dirty marker. Saves the same ok / low / empty levels as before.
const lvOf = (s) => lvl[s.id] || s.level;
function stockSum(t) {
  const n = { ok: 0, low: 0, empty: 0 }; V.stock.forEach(s => n[lvOf(s)]++);
  const buy = V.stock.filter(s => lvOf(s) !== 'ok'), dirty = V.stock.some(s => lvl[s.id] && lvl[s.id] !== s.level);
  return { n, buy, dirty, txt: t.sum.replace('{a}', n.ok).replace('{b}', n.low).replace('{c}', n.empty) };
}
function stockCard(t) {
  const groups = []; V.stock.forEach(s => { let g = groups.find(x => x.c === s.category); if (!g) groups.push(g = { c: s.category, items: [] }); g.items.push(s); });
  const S = stockSum(t), sent = V.tasks.stock && V.tasks.stock.status === 'completed';
  return `<section class="card stack hkx-stk"><div class="row between"><h3>📦 ${esc(t.stock_t)}</h3><span class="pill ${S.dirty ? 'warn' : sent ? 'ok' : ''}" id="stpill">${esc(S.dirty ? t.unsaved : sent ? t.stock_sent : t.optional)}</span></div>
    <p class="small muted">${esc(t.stock_p)}</p>
    <div class="stk-top"><div class="stk-meter" aria-hidden="true" id="stmeter">${LV.map(k => `<i class="m-${k}"></i>`).join('')}</div><span class="small" id="stsum">${esc(S.txt)}</span>
      <button type="button" class="btn btn-line btn-sm" id="stall">✓ ${esc(t.all_full)}</button></div>
    <form id="stf" class="stack">${groups.map(g => `<div class="stk-g"><h4>${SCE[g.c] || '📦'} ${esc(t.sc[g.c] || g.c)}</h4>
      ${g.items.map(s => { const v = lvOf(s); return `<div class="stock-row stk-it lv-${v}" data-sid="${esc(s.id)}"><button type="button" class="stk-name" data-cy="${esc(s.id)}"><span class="stk-g3" aria-hidden="true"><i></i><i></i><i></i></span><span class="grow"><b>${esc(s.name)}</b><small>${esc(t.lvl[v])}</small></span></button>
        <div class="seg seg-sm stk-seg" role="radiogroup" aria-label="${esc(s.name)}">${LV.map(k => `<label class="k-${k}"><input type="radio" name="${esc(s.id)}" value="${k}" ${v === k ? 'checked' : ''}><span>${esc(t.lvl[k])}</span></label>`).join('')}</div></div>`; }).join('')}</div>`).join('')}
      <div class="stk-buy" id="stbuy">${buyHtml(t, S)}</div>
      <div class="hkx-bar"><button class="btn ${S.dirty ? 'btn-primary' : 'btn-line'} btn-block" type="submit" id="stsave">${esc(S.buy.length ? t.stock_save_n.replace('{n}', S.buy.length) : t.stock_save)}</button></div></form></section>`;
}
const buyHtml = (t, S) => `<b>🛒 ${esc(t.buy_t)}</b>${S.buy.length ? `<ul>${S.buy.map(s => `<li class="lv-${lvOf(s)}">${esc(s.name)} <span>${esc(t.lvl[lvOf(s)])}</span></li>`).join('')}</ul>` : `<p class="small muted">${esc(t.buy_none)}</p>`}`;
function stockRefresh() {
  const t = T(), S = stockSum(t), sf = document.getElementById('stf'); if (!sf) return;
  sf.querySelectorAll('.stk-it').forEach(r => { const s = V.stock.find(x => x.id === r.dataset.sid), v = lvOf(s);
    r.className = 'stock-row stk-it lv-' + v; r.querySelector('small').textContent = t.lvl[v];
    const inp = r.querySelector(`input[value="${v}"]`); if (inp && !inp.checked) inp.checked = true; });
  document.getElementById('stmeter').querySelectorAll('i').forEach((i, k) => { i.style.flex = String(S.n[LV[k]]); });
  document.getElementById('stsum').textContent = S.txt;
  document.getElementById('stbuy').innerHTML = buyHtml(t, S);
  const pill = document.getElementById('stpill'), sent = V.tasks.stock && V.tasks.stock.status === 'completed';
  pill.textContent = S.dirty ? t.unsaved : sent ? t.stock_sent : t.optional; pill.className = 'pill ' + (S.dirty ? 'warn' : sent ? 'ok' : '');
  const b = document.getElementById('stsave'); b.textContent = S.buy.length ? t.stock_save_n.replace('{n}', S.buy.length) : t.stock_save; b.className = `btn ${S.dirty ? 'btn-primary' : 'btn-line'} btn-block`;
}
function wire() {
  const t = T();
  app.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { lang = b.dataset.l; try { localStorage.setItem('sh1_lang', lang); } catch {} render(); });
  const f = document.getElementById('inf');
  if (f) {
    // put back the photos picked before a language switch (where the browser allows it)
    for (const c of Object.keys(files)) { const inp = f.elements['p_' + c]; if (!inp || !files[c]) continue; try { const dt = new DataTransfer(); dt.items.add(files[c]); inp.files = dt.files; } catch {} }
    f.addEventListener('input', (e) => { const m = /^d_(.+)$/.exec(e.target.name || ''); if (m) notes[m[1]] = e.target.value; });
    f.addEventListener('change', (e) => {
      const p = /^p_(.+)$/.exec(e.target.name || ''); if (p) { files[p[1]] = e.target.files[0] || null; return; }
      const m = /^c_(.+)$/.exec(e.target.name || ''); if (!m) return;
      e.target.value === 'issue' ? issues.add(m[1]) : issues.delete(m[1]);
      f.querySelector(`[data-iss="${m[1]}"]`).classList.toggle('hidden', e.target.value !== 'issue');
      f.querySelector('#insub').textContent = issues.size ? t.send_n.replace('{n}', issues.size) : t.send_ok;
      const cnt = f.querySelector('#incount'); if (cnt) { cnt.textContent = issues.size ? t.n_issue.replace('{n}', issues.size) : t.all_ok; cnt.className = 'pill ' + (issues.size ? 'warn' : 'ok'); }
      const row = f.querySelector(`[data-cat="${m[1]}"]`); if (row) row.classList.toggle('bad', e.target.value === 'issue');
    });
    f.onsubmit = (ev) => { ev.preventDefault(); const er = document.getElementById('inerr'); er.classList.add('hidden');
      busy(f.querySelector('[type=submit]'), async () => {
        try {
          const findings = [];
          for (const c of issues) {
            const file = f.elements['p_' + c].files[0];
            if (!file) throw new Error(t.photo_req.replace('{c}', t.cat[c] || c));
            findings.push({ category: c, description: f.elements['d_' + c].value, photo: await SH.readFile(file, 1600) });
          }
          V = await api('POST', url('/inspection'), findings.length ? { findings } : { all_ok: true });
          render(); toast(T().sent);
        } catch (e) { er.textContent = e.message; er.classList.remove('hidden'); }
      }); };
  }
  const sf = document.getElementById('stf');
  if (sf) {
    sf.addEventListener('change', (e) => { if (e.target.type === 'radio') { lvl[e.target.name] = e.target.value; stockRefresh(); } });
    sf.querySelectorAll('[data-cy]').forEach(b => b.onclick = () => { const s = V.stock.find(x => x.id === b.dataset.cy); lvl[s.id] = LV[(LV.indexOf(lvOf(s)) + 1) % 3]; stockRefresh();
      const r = b.closest('.stk-it'); r.classList.remove('pop'); void r.offsetWidth; r.classList.add('pop'); });
    document.getElementById('stall').onclick = () => { V.stock.forEach(s => { lvl[s.id] = 'ok'; }); stockRefresh(); };
    stockRefresh();
    sf.onsubmit = (ev) => { ev.preventDefault(); busy(sf.querySelector('[type=submit]'), async () => {
      const levels = {}; V.stock.forEach(s => { levels[s.id] = lvOf(s); });
      try { V = await api('POST', url('/stock'), { levels }); lvl = {}; render(); toast(T().saved); } catch (e) { toast(e.message, true); } }); };
  }
  const sk = document.getElementById('skip'); if (sk) sk.onclick = () => { skipAsk = true; render(); const y = document.getElementById('skyes'); if (y) y.focus(); };
  const sn = document.getElementById('skno'); if (sn) sn.onclick = () => { skipAsk = false; render(); };
  const sy = document.getElementById('skyes'); if (sy) sy.onclick = () => busy(sy, async () => { try { V = await api('POST', url('/task/laundry'), { status: 'completed', deferred: true }); skipAsk = false; render(); } catch (e) { toast(e.message, true); } });
  app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => busy(b, async () => { try { V = await api('POST', url('/task/' + b.dataset.t), { status: b.dataset.s }); render(); } catch (e) { toast(e.message, true); } }));
}
load();
})();
