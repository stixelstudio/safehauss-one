// Housekeeping task link: inspection (All OK or issues with photo) → cleaning → laundry. Bilingual labels.
// Shows no guest contact, bank details or money. Cannot deduct or refund.
'use strict';
(() => {
const { esc, api, toast, busy } = SH;
const app = document.getElementById('app');
window.addEventListener('hashchange', () => location.reload()); // another link opened in the same tab
const token = (location.pathname + location.hash).split('/hk/')[1] || '';
const url = (p = '') => `/api/hk/${encodeURIComponent(token)}${p}`;
const CAT = { keys: 'Keys / card · Kunci / kad', appliances: 'Aircond & appliances · Aircond & perkakas', damage: 'Damaged / missing items · Rosak / hilang',
  smoking_stains: 'Smoking / stains · Merokok / kesan kotoran', kitchen_rubbish: 'Kitchen / rubbish · Dapur / sampah', linen_towels: 'Towels / linen · Tuala / cadar', other: 'Other · Lain-lain' };
const CE = { keys: '🔑', appliances: '❄️', damage: '🧩', smoking_stains: '🚭', kitchen_rubbish: '🗑️', linen_towels: '🛏️', other: '➕' };
const ST = { pending: ['', 'Not started · Belum mula'], in_progress: ['info', 'In progress · Sedang buat'], completed: ['ok', 'Done · Selesai'] };
let V = null;
const issues = new Set();

async function load() {
  try { V = await api('GET', url()); render(); }
  catch (e) { app.innerHTML = `<div class="g"><div class="g-top"><img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="77" height="32"></div><div class="secs"><div class="card"><h1>${esc(e.message)}</h1></div></div></div>`; }
}
function render() {
  const insp = V.tasks.inspection, done = insp.status === 'completed';
  const when = new Date(V.checkout_date + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const cl = V.tasks.cleaning, la = V.tasks.laundry, ready = V.readiness.state === 'ready';
  const steps = [['Periksa', 'Inspect', done], ['Kemas', 'Clean', cl.status === 'completed'], ['Dobi', 'Laundry', la.status === 'completed'], ['Sedia', 'Ready', ready]];
  const cur = steps.findIndex(x => !x[2]), stage = !done ? 'insp' : cl.status !== 'completed' ? 'cleaning' : la.status !== 'completed' ? 'laundry' : 'end';
  // Big status card, like a delivery tracker: one picture, one line, a 4-part bar.
  const HERO = { insp: ['🔍', 'Periksa unit dahulu', 'Check the unit before you clean', 'Langkah 1 daripada 3'],
    cleaning: ['🧹', cl.status === 'in_progress' ? 'Sedang mengemas…' : 'Masa untuk mengemas', cl.status === 'in_progress' ? 'Cleaning in progress — tap Done when finished' : 'Start cleaning the unit', 'Langkah 2 daripada 3'],
    laundry: ['🧺', la.status === 'in_progress' ? 'Sedang urus dobi…' : 'Siapkan tuala dan cadar', la.status === 'in_progress' ? 'Laundry in progress — tap Done when finished' : 'Towels and linen next', 'Langkah 3 daripada 3'],
    end: ready ? ['🏠', 'Unit sedia — terima kasih!', 'All done. The unit is ready.', 'Siap'] : ['✅', 'Kerja anda siap — terima kasih!', 'All done. Waiting for the host to mark the unit ready.', 'Siap'] };
  const h = HERO[stage];
  const seg = `<div class="hkx-seg" role="img" aria-label="${esc(steps.map(x => x[1] + (x[2] ? ' ✓' : '')).join(', '))}">${steps.map((x, i) => `<div class="${x[2] ? 'd' : i === cur ? 'c' : ''}"><i></i><span>${esc(x[0])}</span></div>`).join('')}</div>`;
  const nIss = issues.size, cats = V.categories || [];
  const sheet = stage === 'insp' ? `<form id="inf" class="card stack hkx-card" novalidate>
      <div class="row between"><h3>🔍 Pemeriksaan · Inspection</h3><span class="pill ${nIss ? 'warn' : 'ok'}" id="incount">${nIss ? nIss + ' masalah' : 'Semua OK'}</span></div>
      <p class="small muted">Tekan <b>Masalah</b> jika ada yang tak kena, ambil gambar. Selebihnya biar OK. · Tap Issue only where something is wrong.</p>
      ${cats.map(c => `<div class="hk-cat${issues.has(c) ? ' bad' : ''}" data-cat="${c}"><div class="hkx-row"><span class="hk-ce" aria-hidden="true">${CE[c] || '•'}</span><b>${esc(CAT[c])}</b>
        <div class="seg seg-sm hkx-tg"><label><input type="radio" name="c_${c}" value="ok" ${issues.has(c) ? '' : 'checked'}><span>✓ OK</span></label><label><input type="radio" name="c_${c}" value="issue" ${issues.has(c) ? 'checked' : ''}><span>⚠ Issue · Masalah</span></label></div></div>
        <div class="stack ${issues.has(c) ? '' : 'hidden'}" data-iss="${c}"><label class="f">What did you find? · Apa yang dijumpai?<textarea name="d_${c}" rows="2"></textarea></label>
        <label class="f hkx-cam">📷 Photo (required) · Gambar (wajib)<input type="file" name="p_${c}" accept="image/*" capture="environment"></label></div></div>`).join('')}
      <div class="err hidden" id="inerr" role="alert"></div>
      <div class="hkx-bar"><button class="btn btn-primary btn-block" type="submit" id="insub">${nIss ? `Send ${nIss} issue(s) · Hantar` : 'All OK · Semua OK — send'}</button></div></form>`
    : stage === 'cleaning' || stage === 'laundry' ? (() => { const k = stage, t = V.tasks[k]; return `<section class="card stack hkx-card hkx-task">
      <div class="row between"><h3>${k === 'cleaning' ? '🧹 Cleaning · Mengemas' : '🧺 Laundry / linen · Dobi / cadar'}</h3><span class="pill ${ST[t.status][0]}">${ST[t.status][1]}</span></div>
      <p class="small muted">${k === 'cleaning' ? 'Kemas seluruh unit. Tekan Selesai bila siap. · Clean the whole unit, then tap Done.' : 'Tukar dan urus tuala serta cadar. Tekan Selesai bila siap. · Sort the towels and linen, then tap Done.'}</p>
      <div class="hkx-bar grid2">${t.status === 'pending' ? `<button class="btn btn-line" data-t="${k}" data-s="in_progress">Start · Mula</button>` : '<span></span>'}<button class="btn btn-primary" data-t="${k}" data-s="completed">Done · Selesai</button></div></section>`; })()
    : `<section class="card stack hkx-card hkx-end"><div class="tick-big sm" aria-hidden="true"><b>✓</b></div><h3>Semua langkah siap</h3><p class="small muted">Terima kasih! Anda boleh tutup halaman ini. · Thank you, you can close this page.</p></section>`;
  // Timeline: what is done (with result), what is now, what is next.
  const res = done ? (insp.result === 'passed' ? 'All OK · Semua OK' : `Issues sent · ${V.findings.length} masalah dihantar`) : '';
  const tl = [[`🔍 Pemeriksaan · Inspection`, done, res, done && V.findings.length ? V.findings.map(f => `<div class="hkx-f"><b>${esc(CAT[f.category] || f.category)}</b> ${f.has_photo ? '📷' : ''}<br><span class="small">${esc(f.description)}</span></div>`).join('') : ''],
    ['🧹 Mengemas · Cleaning', cl.status === 'completed', ST[cl.status][1], ''], ['🧺 Dobi · Laundry', la.status === 'completed', ST[la.status][1], ''],
    ['🏠 Unit', ready, ready ? 'Ready · Sedia' : 'Not ready · Belum sedia', '']];
  const timeline = `<section class="card hkx-tl"><h3>Perjalanan kerja · Progress</h3><ol>${tl.map((x, i) => `<li class="${x[1] ? 'd' : i === cur ? 'c' : ''}"><u aria-hidden="true">${x[1] ? '✓' : i + 1}</u><div><b>${esc(x[0])}</b><span class="small muted">${esc(x[2] || '')}</span>${x[3]}</div></li>`).join('')}</ol></section>`;
  app.innerHTML = `<div class="g hk hkx">
    <header class="g-top"><img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="77" height="32"><span class="pill">${esc(V.ref)}</span></header>
    <div class="secs">
      <section class="hkx-hero${stage === 'end' ? ' ok' : ''}"><div class="hkx-u"><small>Housekeeping · Pengemasan</small><b>${esc(V.unit)}</b><span>${esc(V.property)} · 🧳 ${esc(when)}</span></div>
        <div class="hkx-st"><span class="hkx-pic" aria-hidden="true">${h[0]}</span><div><small>${esc(h[3])}</small><h2>${esc(h[1])}</h2><p>${esc(h[2])}</p></div></div>${seg}</section>
      ${sheet}
      ${timeline}
      ${V.stock && V.stock.length ? `<section class="card stack"><div class="row between"><h3>📦 Stock check · Semak stok</h3>${V.tasks.stock && V.tasks.stock.status === 'completed' ? '<span class="pill ok">Sent · Dihantar</span>' : '<span class="pill">Optional</span>'}</div>
        <p class="small muted">Mark what is running low. Tanda barang yang hampir habis.</p>
        <form id="stf" class="stack">${V.stock.map(s => `<div class="row between stock-row"><span class="grow">${esc(s.name)}</span><div class="seg seg-sm" role="radiogroup" aria-label="${esc(s.name)}">${[['ok', 'OK'], ['low', 'Low · Sikit'], ['empty', 'Empty · Habis']].map(([k, l]) => `<label><input type="radio" name="${esc(s.id)}" value="${k}" ${s.level === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`).join('')}
        <button class="btn btn-line btn-block" type="submit">Save stock · Simpan stok</button></form></section>` : ''}
      <p class="small muted">Do not share this link. It expires ${esc(new Date(V.expires_at).toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}. Jangan kongsi pautan ini.</p>
    </div></div>`;
  wire();
}
function wire() {
  const f = document.getElementById('inf');
  if (f) {
    f.addEventListener('change', (e) => { const m = /^c_(.+)$/.exec(e.target.name || ''); if (!m) return; e.target.value === 'issue' ? issues.add(m[1]) : issues.delete(m[1]); f.querySelector(`[data-iss="${m[1]}"]`).classList.toggle('hidden', e.target.value !== 'issue'); f.querySelector('#insub').textContent = issues.size ? `Send ${issues.size} issue(s) · Hantar` : 'All OK · Semua OK — send';
      const cnt = f.querySelector('#incount'); if (cnt) { cnt.textContent = issues.size ? issues.size + ' masalah' : 'Semua OK'; cnt.className = 'pill ' + (issues.size ? 'warn' : 'ok'); }
      const row = f.querySelector(`[data-cat="${m[1]}"]`); if (row) row.classList.toggle('bad', e.target.value === 'issue'); });
    f.onsubmit = (ev) => { ev.preventDefault(); const er = document.getElementById('inerr'); er.classList.add('hidden');
      busy(f.querySelector('[type=submit]'), async () => {
        try {
          const findings = [];
          for (const c of issues) {
            const file = f.elements['p_' + c].files[0];
            if (!file) throw new Error(`Photo required: ${CAT[c]}`);
            findings.push({ category: c, description: f.elements['d_' + c].value, photo: await SH.readFile(file, 1600) });
          }
          V = await api('POST', url('/inspection'), findings.length ? { findings } : { all_ok: true });
          render(); toast('Inspection sent · Dihantar');
        } catch (e) { er.textContent = e.message; er.classList.remove('hidden'); }
      }); };
  }
  const sf = document.getElementById('stf');
  if (sf) sf.onsubmit = (ev) => { ev.preventDefault(); busy(sf.querySelector('[type=submit]'), async () => {
    const levels = {}; sf.querySelectorAll('input[type=radio]:checked').forEach(r => { levels[r.name] = r.value; });
    try { V = await api('POST', url('/stock'), { levels }); render(); toast('Stock saved · Disimpan'); } catch (e) { toast(e.message, true); } }); };
  app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => busy(b, async () => { try { V = await api('POST', url('/task/' + b.dataset.t), { status: b.dataset.s }); render(); } catch (e) { toast(e.message, true); } }));
}
load();
})();
