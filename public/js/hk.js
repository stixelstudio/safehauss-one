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
  const cl = V.tasks.cleaning.status === 'completed', la = V.tasks.laundry.status === 'completed', ready = V.readiness.state === 'ready';
  const steps = [['Inspect', 'Periksa', done], ['Clean', 'Kemas', cl], ['Laundry', 'Dobi', la], ['Ready', 'Sedia', ready]], cur = steps.findIndex(x => !x[2]);
  const NOW = [['Check the unit first — before you clean.', 'Periksa unit dahulu — sebelum mengemas.'], ['Clean the unit, then tap Done.', 'Kemas unit, kemudian tekan Selesai.'],
    ['Finish the towels and linen, then tap Done.', 'Siapkan tuala dan cadar, kemudian tekan Selesai.'], ['Waiting for the host to mark the unit ready.', 'Menunggu host tandakan unit sedia.']];
  const now = cur < 0 ? ['All done — thank you!', 'Semua siap — terima kasih!'] : !done ? NOW[0] : !cl ? NOW[1] : !la ? NOW[2] : NOW[3];
  const dot = (i) => `<u class="${steps[i][2] ? 'd' : i === cur ? 'c' : ''}" aria-hidden="true">${steps[i][2] ? '✓' : i + 1}</u>`;
  app.innerHTML = `<div class="g hk">
    <header class="g-top"><img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="77" height="32"><span class="pill">${esc(V.ref)}</span></header>
    <div class="secs">
      <section class="card stack hk-hero"><small class="nx-e">Housekeeping · Pengemasan</small><h1>${esc(V.unit)}</h1><p class="muted">${esc(V.property)}</p><span class="hk-date">🧳 Checkout ${esc(when)}</span>
        <div class="trk" role="img" aria-label="${esc(steps.map(x => x[0] + (x[2] ? ' ✓' : '')).join(', '))}"><div class="trk-l">${steps.map((_, i) => dot(i) + (i < 3 ? `<i class="${steps[i + 1][2] || (steps[i][2] && i + 1 === cur) ? 'd' : ''}"></i>` : '')).join('')}</div>
        <div class="trk-t">${steps.map((x, i) => `<span class="${i === cur ? 'c' : ''}">${esc(x[1])}</span>`).join('')}</div></div>
        <div class="hk-now${cur < 0 ? ' ok' : ''}"><small>${cur < 0 ? 'Done · Siap' : 'Now · Sekarang'}</small><b>${esc(now[1])}</b><span>${esc(now[0])}</span></div></section>
      <section class="card stack hk-step${done ? ' dn' : ' on'}"><div class="row between"><h2><span class="hk-n">${done ? '✓' : 1}</span> Inspection · Pemeriksaan</h2><span class="pill ${done ? 'ok' : 'warn'}">${done ? (insp.result === 'passed' ? 'All OK' : 'Issues sent') : 'To do'}</span></div>
        ${done ? `<p class="small muted">Sent · Dihantar. ${V.findings.length ? V.findings.length + ' issue(s) reported.' : ''}</p>${V.findings.map(f => `<div class="money-line"><span><b>${esc(CAT[f.category] || f.category)}</b><br><span class="small">${esc(f.description)}</span></span><span class="small muted">${f.has_photo ? '📷' : ''}</span></div>`).join('')}`
          : `<p class="small muted">Check BEFORE cleaning. Periksa SEBELUM mengemas.</p>
        <form id="inf" class="stack" novalidate>${V.categories.map(c => `<div class="hk-cat"><div class="row between"><b><span class="hk-ce" aria-hidden="true">${CE[c] || '•'}</span>${esc(CAT[c])}</b>
          <div class="seg seg-sm"><label><input type="radio" name="c_${c}" value="ok" ${issues.has(c) ? '' : 'checked'}><span>OK</span></label><label><input type="radio" name="c_${c}" value="issue" ${issues.has(c) ? 'checked' : ''}><span>Issue · Masalah</span></label></div></div>
          <div class="stack ${issues.has(c) ? '' : 'hidden'}" data-iss="${c}"><label class="f">What did you find? · Apa yang dijumpai?<textarea name="d_${c}" rows="2"></textarea></label>
          <label class="f">Photo (required) · Gambar (wajib)<input type="file" name="p_${c}" accept="image/*" capture="environment"></label></div></div>`).join('')}
          <div class="err hidden" id="inerr" role="alert"></div><button class="btn btn-primary btn-block" type="submit" id="insub">Send inspection · Hantar</button></form>`}
      </section>
      ${['cleaning', 'laundry'].map((k, i) => { const t = V.tasks[k]; return `<section class="card stack hk-step${t.status === 'completed' ? ' dn' : (done && (k === 'cleaning' || cl)) ? ' on' : ''}"><div class="row between"><h2><span class="hk-n">${t.status === 'completed' ? '✓' : i + 2}</span> ${k === 'cleaning' ? '🧹 Cleaning · Mengemas' : '🧺 Laundry / linen · Dobi / cadar'}</h2><span class="pill ${ST[t.status][0]}">${ST[t.status][1]}</span></div>
        ${t.status === 'completed' ? '' : `<div class="grid2">${t.status === 'pending' ? `<button class="btn btn-line" data-t="${k}" data-s="in_progress">Start · Mula</button>` : '<span></span>'}<button class="btn btn-primary" data-t="${k}" data-s="completed">Done · Selesai</button></div>`}</section>`; }).join('')}
      ${V.stock && V.stock.length ? `<section class="card stack"><div class="row between"><h2>4 · Stock check · Semak stok</h2>${V.tasks.stock && V.tasks.stock.status === 'completed' ? '<span class="pill ok">Sent · Dihantar</span>' : '<span class="pill">Optional</span>'}</div>
        <p class="small muted">Mark what is running low. Tanda barang yang hampir habis.</p>
        <form id="stf" class="stack">${V.stock.map(s => `<div class="row between stock-row"><span class="grow">${esc(s.name)}</span><div class="seg seg-sm" role="radiogroup" aria-label="${esc(s.name)}">${[['ok', 'OK'], ['low', 'Low · Sikit'], ['empty', 'Empty · Habis']].map(([k, l]) => `<label><input type="radio" name="${esc(s.id)}" value="${k}" ${s.level === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`).join('')}
        <button class="btn btn-line btn-block" type="submit">Save stock · Simpan stok</button></form></section>` : ''}
      <section class="card hk-ready${V.readiness.state === 'ready' ? ' ok' : ''}"><div class="row between"><b>🏠 Unit</b><span class="pill ${V.readiness.state === 'ready' ? 'ok' : 'warn'}">${V.readiness.state === 'ready' ? 'Ready · Sedia' : 'Not ready · Belum sedia'}</span></div></section>
      <p class="small muted">Do not share this link. It expires ${esc(new Date(V.expires_at).toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}. Jangan kongsi pautan ini.</p>
    </div></div>`;
  wire();
}
function wire() {
  const f = document.getElementById('inf');
  if (f) {
    f.addEventListener('change', (e) => { const m = /^c_(.+)$/.exec(e.target.name || ''); if (!m) return; e.target.value === 'issue' ? issues.add(m[1]) : issues.delete(m[1]); f.querySelector(`[data-iss="${m[1]}"]`).classList.toggle('hidden', e.target.value !== 'issue'); f.querySelector('#insub').textContent = issues.size ? `Send ${issues.size} issue(s) · Hantar` : 'All OK · Semua OK — send'; });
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
