// Guest portal: one page, one Next Action, expandable sections, Gallery. No login.
'use strict';
(() => {
const { esc, rm, icon, api, toast, busy, copy } = SH;
const app = document.getElementById('app');
const token = location.pathname.split('/g/')[1];
let V = null;
let lang = (() => { let s = null; try { s = localStorage.getItem('sh1_lang'); } catch {} return s === 'en' || s === 'ms' ? s : (/^ms\b/i.test(navigator.language || '') ? 'ms' : 'en'); })();
const open = new Set();

const TX = {
  en: { welcome: 'Welcome', checkin: 'Check-in', checkout: 'Check-out', guests: 'Guests', from: 'from', by: 'by', nights: 'nights', night: 'night',
    sec_booking: 'My booking', sec_arrival: 'Arrival details', sec_pay: 'Payment & documents', sec_loc: 'Location & parking', sec_in: 'Self check-in',
    sec_rules: 'House rules', sec_gallery: 'Gallery — explore your stay', sec_home: 'House guide & facilities', sec_out: 'Self checkout & refund', sec_help: 'Help & requests',
    na_arrival: ['Confirm your arrival', 'Two quick questions so your host can get everything ready.', 'Fill in arrival details'],
    na_pay: ['Payment due to your host', 'Pay by transfer, then upload your proof here.', 'See payment'],
    na_payment_review: ['Payment received for review', 'Your host is checking the bank credit. No action needed.', 'View payment'],
    na_wait: ['You are all set', 'Explore the home and read the check-in guide any time before you arrive.', 'View gallery'],
    na_checkin: ['Arrival day', 'Follow the self check-in guide step by step.', 'Open check-in guide'],
    na_stay: ['Enjoy your stay', 'House guide, Wi-Fi and help are here whenever you need them.', 'House guide'],
    na_checkout: ['Checkout day', 'Follow the checkout list before you leave.', 'Checkout list'],
    na_refund_status: ['Thank you for staying', 'Your deposit refund is being processed.', 'See status'],
    na_done: ['Thank you for staying with SafeHauss', 'Your documents remain available here.', 'My documents'],
    na_cancelled: ['This booking was cancelled', 'Contact your host on WhatsApp if this is unexpected.', 'WhatsApp host'],
    na_closed: ['This booking is closed', 'Contact your host on WhatsApp if you need help.', 'WhatsApp host'],
    ref: 'Booking reference', room: 'Room', how: 'How are you arriving?', car: 'Own car', grab: 'Grab / e-hailing', other: 'Other', eta: 'Estimated arrival time',
    unsure: 'Not sure yet', driver: 'Driver name', plate: 'Car plate number', model: 'Car model & colour', extra: 'Extra cars', optional: '(optional)',
    agree: 'I have read and agree to the house rules', readRules: 'Read the house rules', save: 'Save arrival details', saved: 'Saved — thank you!',
    kkcar: 'Sutera Bay has paid parking inside the building (no reserved bay). No car details needed.',
    due: 'Due now', total: 'Total', received: 'Received', deposit_note: 'The deposit is refundable after checkout and inspection.',
    pay_none: 'Nothing to pay your host directly.', pay_platform: 'Your stay is paid through the booking platform.', pay_soon: 'Your host\'s DuitNow QR and bank details appear here (being set up in this staging version).',
    docs: 'My documents', nodocs: 'No documents yet.', maps: 'Google Maps', waze: 'Waze', parking: 'Parking', visitor: 'Visitor QR',
    quick: 'Quick guide', step: 'Step by step', codes: 'Your access codes appear here on check-in day, once your stay is ready.', video: 'Watch video',
    playvid: 'Play video', ytopen: 'Open on YouTube', tours: 'Video tour', cats: { tour: 'Video tour', inside: 'Inside the home', building: 'Building', facilities: 'Facilities', surrounding: 'Around the area' },
    viewall: 'View gallery', photos: 'photos', close: 'Close', prev: 'Previous photo', next: 'Next photo',
    before: 'Before you leave', route: 'Returning the keys', outsoon: 'The checkout form (key photo and refund details) opens on your checkout day.',
    facnote: 'Facilities follow building-management rules.', help: 'Questions, early check-in, late checkout, extra parking or an issue in the home? Message your host.',
    wa: 'WhatsApp host', notfound: 'This link is not active', notfoundP: 'Please message your host on WhatsApp for your personal link.', lang: 'Language', allphotos: 'All' },
  ms: { welcome: 'Selamat datang', checkin: 'Daftar masuk', checkout: 'Daftar keluar', guests: 'Tetamu', from: 'dari', by: 'sebelum', nights: 'malam', night: 'malam',
    sec_booking: 'Tempahan saya', sec_arrival: 'Butiran ketibaan', sec_pay: 'Bayaran & dokumen', sec_loc: 'Lokasi & parking', sec_in: 'Self check-in',
    sec_rules: 'Peraturan rumah', sec_gallery: 'Galeri — terokai penginapan', sec_home: 'Panduan rumah & kemudahan', sec_out: 'Self checkout & refund', sec_help: 'Bantuan & permintaan',
    na_arrival: ['Sahkan ketibaan anda', 'Dua soalan ringkas supaya host boleh sediakan semuanya.', 'Isi butiran ketibaan'],
    na_pay: ['Bayaran kepada host', 'Bayar melalui pindahan, kemudian muat naik bukti di sini.', 'Lihat bayaran'],
    na_payment_review: ['Bayaran sedang disemak', 'Host sedang semak penerimaan bank. Tiada tindakan diperlukan.', 'Lihat bayaran'],
    na_wait: ['Semua sudah siap', 'Terokai rumah dan baca panduan check-in bila-bila masa sebelum tiba.', 'Lihat galeri'],
    na_checkin: ['Hari ketibaan', 'Ikut panduan self check-in langkah demi langkah.', 'Buka panduan check-in'],
    na_stay: ['Selamat menginap', 'Panduan rumah, Wi-Fi dan bantuan ada di sini.', 'Panduan rumah'],
    na_checkout: ['Hari checkout', 'Ikut senarai checkout sebelum keluar.', 'Senarai checkout'],
    na_refund_status: ['Terima kasih kerana menginap', 'Refund deposit anda sedang diproses.', 'Lihat status'],
    na_done: ['Terima kasih kerana menginap di SafeHauss', 'Dokumen anda masih boleh dilihat di sini.', 'Dokumen saya'],
    na_cancelled: ['Tempahan ini telah dibatalkan', 'Hubungi host di WhatsApp jika ini tidak dijangka.', 'WhatsApp host'],
    na_closed: ['Tempahan ini telah ditutup', 'Hubungi host di WhatsApp jika perlu bantuan.', 'WhatsApp host'],
    ref: 'Rujukan tempahan', room: 'Bilik', how: 'Bagaimana anda datang?', car: 'Kereta sendiri', grab: 'Grab / e-hailing', other: 'Lain-lain', eta: 'Anggaran masa tiba',
    unsure: 'Belum pasti', driver: 'Nama pemandu', plate: 'Nombor plat kereta', model: 'Model & warna kereta', extra: 'Kereta tambahan', optional: '(pilihan)',
    agree: 'Saya telah baca dan setuju dengan peraturan rumah', readRules: 'Baca peraturan rumah', save: 'Simpan butiran ketibaan', saved: 'Disimpan — terima kasih!',
    kkcar: 'Sutera Bay ada parking berbayar dalam bangunan (tiada petak khas). Butiran kereta tidak diperlukan.',
    due: 'Perlu dibayar', total: 'Jumlah', received: 'Diterima', deposit_note: 'Deposit akan dipulangkan selepas checkout dan pemeriksaan.',
    pay_none: 'Tiada bayaran terus kepada host.', pay_platform: 'Penginapan anda dibayar melalui platform tempahan.', pay_soon: 'QR DuitNow dan butiran bank host dipaparkan di sini (sedang disediakan dalam versi staging ini).',
    docs: 'Dokumen saya', nodocs: 'Belum ada dokumen.', maps: 'Google Maps', waze: 'Waze', parking: 'Parking', visitor: 'Visitor QR',
    quick: 'Panduan ringkas', step: 'Langkah demi langkah', codes: 'Kod akses anda dipaparkan di sini pada hari check-in, apabila rumah sudah sedia.', video: 'Tonton video',
    playvid: 'Main video', ytopen: 'Buka di YouTube', tours: 'Video lawatan', cats: { tour: 'Video lawatan', inside: 'Dalam rumah', building: 'Bangunan', facilities: 'Kemudahan', surrounding: 'Kawasan sekitar' },
    viewall: 'Lihat galeri', photos: 'gambar', close: 'Tutup', prev: 'Gambar sebelum', next: 'Gambar seterusnya',
    before: 'Sebelum keluar', route: 'Pulangkan kunci', outsoon: 'Borang checkout (gambar kunci dan butiran refund) dibuka pada hari checkout.',
    facnote: 'Kemudahan tertakluk peraturan pengurusan bangunan.', help: 'Soalan, check-in awal, checkout lewat, parking tambahan atau masalah di rumah? Mesej host anda.',
    wa: 'WhatsApp host', notfound: 'Pautan ini tidak aktif', notfoundP: 'Sila mesej host di WhatsApp untuk pautan peribadi anda.', lang: 'Bahasa', allphotos: 'Semua' },
};
Object.assign(TX.en, {
  bank: 'Bank', holder: 'Account name', acct: 'Account number', copy: 'Copy', copied: 'Copied', qr_alt: 'DuitNow QR of your host',
  howpay: 'Transfer the amount due, then upload your receipt below.', upload: 'Upload payment proof', amount: 'Amount transferred (RM)', tref: 'Transfer reference', tdate: 'Transfer date',
  file: 'Receipt screenshot or PDF', send: 'Send proof', sent: 'Proof sent — your host will check the bank credit',
  pst: { under_review: 'Being checked', approved: 'Confirmed', rejected: 'Needs attention' }, proofs: 'Proofs you sent',
  notmoney: 'Your receipt is issued only after the host confirms the money arrived.', dtypes: { INV: 'Invoice', OR: 'Official receipt', DR: 'Deposit receipt' },
  acc_title: 'Your access codes', acc_wait: 'Your codes appear here from {time} on check-in day, once these are done:', acc_auth: 'All set. Your codes appear here from {time}.',
  acc_end: 'Access has ended for this stay.', why: { arrival: 'Arrival details + house rules', payment: 'Payment confirmed by host' }, acc_keep: 'Keep these private. Do not forward screenshots.',
  vq_title: 'Visitor QR for the guardhouse', vq_wait: 'Your host will upload the management Visitor QR for your plate before arrival.', vq_show: 'Show this QR at the guardhouse.',
});
Object.assign(TX.ms, {
  bank: 'Bank', holder: 'Nama akaun', acct: 'Nombor akaun', copy: 'Salin', copied: 'Disalin', qr_alt: 'QR DuitNow host anda',
  howpay: 'Pindahkan jumlah perlu dibayar, kemudian muat naik resit di bawah.', upload: 'Muat naik bukti bayaran', amount: 'Jumlah dipindahkan (RM)', tref: 'Rujukan pindahan', tdate: 'Tarikh pindahan',
  file: 'Tangkapan skrin resit atau PDF', send: 'Hantar bukti', sent: 'Bukti dihantar — host akan semak penerimaan bank',
  pst: { under_review: 'Sedang disemak', approved: 'Disahkan', rejected: 'Perlu tindakan' }, proofs: 'Bukti yang anda hantar',
  notmoney: 'Resit dikeluarkan hanya selepas host sahkan wang sudah diterima.', dtypes: { INV: 'Invois', OR: 'Resit rasmi', DR: 'Resit deposit' },
  acc_title: 'Kod akses anda', acc_wait: 'Kod anda dipaparkan di sini mulai {time} pada hari check-in, selepas perkara ini selesai:', acc_auth: 'Semua sudah sedia. Kod anda dipaparkan di sini mulai {time}.',
  acc_end: 'Akses untuk penginapan ini telah tamat.', why: { arrival: 'Butiran ketibaan + peraturan rumah', payment: 'Bayaran disahkan host' }, acc_keep: 'Rahsiakan kod ini. Jangan kongsi tangkapan skrin.',
  vq_title: 'Visitor QR untuk pondok pengawal', vq_wait: 'Host akan muat naik Visitor QR pengurusan untuk plat anda sebelum ketibaan.', vq_show: 'Tunjukkan QR ini di pondok pengawal.',
});
const T = () => TX[lang];
const gurl = (p) => `/api/g/${encodeURIComponent(token)}/${p}`;
const relTime = (iso) => iso ? new Date(iso).toLocaleString(lang === 'ms' ? 'ms-MY' : 'en-GB', { timeZone: 'Asia/Kuala_Lumpur', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const L = (x) => x == null ? '' : typeof x === 'string' ? x : (x[lang] || x.en || '');
const dfmt = (iso, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(iso + 'T00:00:00Z').toLocaleDateString(lang === 'ms' ? 'ms-MY' : 'en-GB', { ...o, timeZone: 'UTC' });

async function load() {
  try { V = await api('GET', '/api/g/' + encodeURIComponent(token)); render(); }
  catch (e) {
    app.innerHTML = `<div class="g"><div class="g-top"><img src="/assets/brand/safehauss-logo.png" alt="SafeHauss" width="77" height="32"></div>
      <div class="secs"><div class="card stack"><h1>${esc(e.status === 0 ? e.message : T().notfound)}</h1><p>${esc(e.status === 0 ? '' : T().notfoundP)}</p></div></div></div>`;
  }
}

function sec(id, ic, title, body, extra = '') {
  return `<details class="sec" id="s-${id}" ${open.has(id) ? 'open' : ''}><summary><span class="ic">${icon(ic)}</span><span class="grow">${esc(title)}</span>${extra}<span class="chev">${icon('chev')}</span></summary><div class="body">${body}</div></details>`;
}

function render() {
  const b = V.booking, t = T(), c = V.content;
  const n = SH.nights(b.checkin_date, b.checkout_date);
  const na = t['na_' + V.next_action] || t.na_wait;
  const okNa = ['wait', 'stay', 'done', 'payment_review'].includes(V.next_action);
  const target = { arrival: 'arrival', pay: 'pay', payment_review: 'pay', wait: 'gallery', checkin: 'in', stay: 'home', checkout: 'out', refund_status: 'out', done: 'pay' }[V.next_action];
  const wa = V.host_whatsapp ? `https://wa.me/${V.host_whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, ${b.guest_name} here (${b.ref}).`)}` : null;
  app.innerHTML = `<div class="g">
    <header class="g-top"><img src="/assets/brand/safehauss-logo.png" alt="SafeHauss" width="77" height="32">
      <div class="lang" role="group" aria-label="${esc(t.lang)}"><button data-l="en" aria-pressed="${lang === 'en'}">EN</button><button data-l="ms" aria-pressed="${lang === 'ms'}">BM</button></div></header>
    <div class="hero">${c.hero ? `<img src="${esc(c.hero)}" alt="${esc(c.name)}" width="1280" height="720" fetchpriority="high">` : ''}</div>
    <div class="hero-txt"><p class="muted small">${esc(t.welcome)}, <b>${esc(b.guest_name)}</b></p><h1>${esc(c.name)}</h1><p class="muted">${esc(b.unit)} · ${esc(L(c.area))}</p></div>
    <div class="stay"><div><small>${esc(t.checkin)}</small><b>${esc(dfmt(b.checkin_date))}</b><div class="small muted">${esc(t.from)} ${esc(SH.t(b.checkin_time))}</div></div>
      <div><small>${esc(t.checkout)}</small><b>${esc(dfmt(b.checkout_date))}</b><div class="small muted">${esc(t.by)} ${esc(SH.t(b.checkout_time))}</div></div>
      <div><small>${esc(t.guests)}</small><b>${b.pax}</b><div class="small muted">${n} ${esc(n > 1 ? t.nights : t.night)}</div></div></div>
    <section class="next ${okNa ? 'ok' : ''}" aria-live="polite"><h2>${esc(na[0])}</h2><p>${esc(na[1])}${V.next_action === 'pay' ? ` <b>${rm(V.payment.due_sen)}</b>` : ''}</p>
      ${['cancelled', 'closed'].includes(V.next_action) ? (wa ? `<a class="btn btn-primary" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">${esc(na[2])}</a>` : '') : `<button class="btn btn-primary" data-go="${target}">${esc(na[2])}</button>`}</section>
    <div class="secs">
      ${sec('booking', 'home', t.sec_booking, bookingHtml())}
      ${b.status.booking === 'confirmed' ? sec('arrival', 'car', t.sec_arrival, arrivalHtml(), V.arrival ? '<span class="pill ok">✓</span>' : '<span class="pill warn">!</span>') : ''}
      ${sec('pay', 'pay', t.sec_pay, payHtml(), V.payment.due_sen ? `<span class="pill warn">${rm(V.payment.due_sen)}</span>` : '')}
      ${sec('loc', 'pin', t.sec_loc, locHtml())}
      ${sec('in', 'key', t.sec_in, checkinHtml())}
      ${sec('rules', 'rules', t.sec_rules, rulesHtml())}
      ${sec('gallery', 'photo', t.sec_gallery, galleryHtml())}
      ${sec('home', 'info', t.sec_home, homeHtml())}
      ${sec('out', 'out', t.sec_out, outHtml())}
      ${sec('help', 'help', t.sec_help, `<p>${esc(t.help)}</p>${wa ? `<a class="btn btn-wa btn-block" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">${icon('wa')} ${esc(t.wa)}</a>` : ''}`)}
    </div>
    <footer class="g-foot">SafeHauss · ${esc(b.ref)}<br>Please keep this link private.</footer>
    ${wa ? `<a class="btn btn-wa g-wa" href="${esc(wa)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(t.wa)}">${icon('wa')}</a>` : ''}
  </div>`;
  wire();
}

function bookingHtml() {
  const b = V.booking, t = T();
  return `<div class="money-line"><span>${esc(t.ref)}</span><b>${esc(b.ref)}</b></div><div class="money-line"><span>${esc(t.room)}</span><b>${esc(b.unit)}</b></div>
    <div class="money-line"><span>${esc(t.checkin)}</span><b>${esc(dfmt(b.checkin_date, { weekday: 'long', day: 'numeric', month: 'long' }))}, ${esc(SH.t(b.checkin_time))}</b></div>
    <div class="money-line"><span>${esc(t.checkout)}</span><b>${esc(dfmt(b.checkout_date, { weekday: 'long', day: 'numeric', month: 'long' }))}, ${esc(SH.t(b.checkout_time))}</b></div>
    <div class="money-line"><span>${esc(t.guests)}</span><b>${b.pax}</b></div>`;
}

function arrivalHtml() {
  const t = T(), a = V.arrival || {}, kj = V.booking.property_id === 'kajang2';
  const tr = a.transport || '';
  const etaUnsure = a.eta === 'unsure';
  return `<form id="af" class="stack" novalidate>
    <fieldset class="fs"><legend>${esc(t.how)}</legend><div class="seg">
      <label><input type="radio" name="transport" value="car" ${tr === 'car' ? 'checked' : ''}><span>${esc(t.car)}</span></label>
      <label><input type="radio" name="transport" value="ehailing" ${tr === 'ehailing' ? 'checked' : ''}><span>${esc(t.grab)}</span></label>
      <label><input type="radio" name="transport" value="other" ${tr === 'other' ? 'checked' : ''}><span>${esc(t.other)}</span></label></div></fieldset>
    <div id="carf" class="stack ${tr === 'car' ? '' : 'hidden'}">${kj ? `
      <div class="grid2"><label class="f">${esc(t.plate)}<input name="plate" value="${esc(a.plate || '')}" autocapitalize="characters" autocomplete="off"></label>
      <label class="f">${esc(t.model)} <span class="opt">${esc(t.optional)}</span><input name="car_model" value="${esc(a.car_model || '')}"></label></div>
      <div class="grid2"><label class="f">${esc(t.driver)}<input name="driver_name" value="${esc(a.driver_name || V.booking.guest_name)}"></label>
      <label class="f">${esc(t.extra)}<select name="extra_vehicles">${[0, 1, 2, 3].map(x => `<option ${Number(a.extra_vehicles || 0) === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>`
      : `<div class="note info small">${esc(t.kkcar)}</div>`}</div>
    <div class="grid2"><label class="f">${esc(t.eta)}<input type="time" name="eta" value="${etaUnsure ? '' : esc(a.eta || '')}" step="900" ${etaUnsure ? 'disabled' : ''}></label>
      <label class="check"><input type="checkbox" name="unsure" ${etaUnsure ? 'checked' : ''}> ${esc(t.unsure)}</label></div>
    <label class="check"><input type="checkbox" name="agree_rules" ${V.booking.rules_agreed ? 'checked' : ''}> <span>${esc(t.agree)} · <a href="#s-rules" data-go="rules">${esc(t.readRules)}</a></span></label>
    <div class="err hidden" id="aerr" role="alert"></div>
    <button class="btn btn-primary btn-block" type="submit">${esc(t.save)}</button></form>`;
}

function payHtml() {
  const t = T(), p = V.payment, b = V.booking;
  let h = '';
  if (!p.lines.length) h += `<div class="note ok">${esc(b.is_platform ? t.pay_platform : t.pay_none)}</div>`;
  else {
    h += p.lines.map(l => `<div class="money-line"><span>${esc(l.description)}</span><span class="mono">${rm(l.amount_sen)}</span></div>`).join('');
    h += `<div class="money-line total"><span>${esc(t.total)}</span><span class="mono">${rm(p.total_sen)}</span></div>`;
    if (p.received_sen) h += `<div class="money-line"><span>${esc(t.received)}</span><span class="mono">${rm(p.received_sen)}</span></div>`;
    h += `<div class="money-line total"><span>${esc(t.due)}</span><span class="mono">${rm(p.due_sen)}</span></div>`;
    if (p.lines.some(l => l.kind === 'deposit')) h += `<p class="small muted">${esc(t.deposit_note)}</p>`;
    if (b.is_platform) h += `<p class="small muted">${esc(t.pay_platform)}</p>`;
    if (p.due_sen && p.receiving && p.receiving.account) h += payBox(p);
    else if (p.due_sen) h += `<div class="note warn small">${esc(t.pay_soon)}</div>`;
  }
  if (p.proofs && p.proofs.length) h += `<h3 class="mt">${esc(t.proofs)}</h3>` + p.proofs.map(x => `<div class="money-line"><span>${esc(x.created_at)} · ${rm(x.amount_sen)}${x.note ? `<br><span class="small">${esc(x.note)}</span>` : ''}</span>
    <span class="pill ${x.status === 'approved' ? 'ok' : x.status === 'rejected' ? 'bad' : 'warn'}">${esc(t.pst[x.status])}</span></div>`).join('');
  h += `<h3 class="mt">${esc(t.docs)}</h3>` + (V.documents.length ? V.documents.map(d => `<a class="money-line doc" href="${gurl('docs/' + d.serial + '.pdf')}" target="_blank" rel="noopener"><span>${esc(t.dtypes[d.type] || d.type)} <span class="small muted">${esc(d.serial)}</span></span><span class="small">PDF ↗</span></a>`).join('') : `<p class="small muted">${esc(t.nodocs)}</p>`);
  return h;
}
function payBox(p) {
  const t = T(), r = p.receiving;
  const row = (k, v, mono) => `<div class="money-line"><span>${esc(k)}</span><span class="${mono ? 'mono' : ''}"><b>${esc(v)}</b> <button type="button" class="btn btn-soft btn-sm" data-copy="${esc(v.replace(/\s/g, ''))}">${esc(t.copy)}</button></span></div>`;
  return `<div class="card stack paybox"><p>${esc(t.howpay)}</p>
    ${r.has_qr ? `<img class="payqr" src="${gurl('file/payqr')}" alt="${esc(t.qr_alt)}" width="260" height="260">` : ''}
    <div>${row(t.bank, r.bank_name || '')}${row(t.holder, r.holder || '')}${row(t.acct, r.account || '', true)}${row(t.due, (p.due_sen / 100).toFixed(2), true)}</div></div>
    ${p.under_review ? '' : `<form id="pf" class="stack" novalidate><h3>${esc(t.upload)}</h3>
      <label class="f">${esc(t.file)}<input type="file" name="file" accept="image/*,application/pdf" required></label>
      <div class="grid2"><label class="f">${esc(t.amount)}<input name="amount" inputmode="decimal" value="${(p.due_sen / 100).toFixed(2)}" required></label>
      <label class="f">${esc(t.tdate)}<input type="date" name="date" value="${SH.todayMyt()}"></label></div>
      <label class="f">${esc(t.tref)} <span class="opt">${esc(t.optional)}</span><input name="ref" autocomplete="off"></label>
      <div class="err hidden" id="perr" role="alert"></div><button class="btn btn-primary btn-block" type="submit">${esc(t.send)}</button>
      <p class="small muted">${esc(t.notmoney)}</p></form>`}`;
}

function locHtml() {
  const c = V.content, t = T();
  let h = `<p>${esc(c.address || L(c.area))}</p><div class="grid2"><a class="btn btn-line" href="${esc(c.maps)}" target="_blank" rel="noopener noreferrer">${esc(t.maps)}</a>
    <a class="btn btn-line" href="${esc(c.waze)}" target="_blank" rel="noopener noreferrer">${esc(t.waze)}</a></div>`;
  if (c.parking) h += `<h3 class="mt">${esc(t.parking)}</h3><p>${esc(L(c.parking.summary))}</p>${(c.parking.points || []).length ? `<ul class="bullets">${c.parking.points.map(p => `<li>${esc(L(p))}</li>`).join('')}</ul>` : ''}`;
  if (c.visitorPassInfo && (!V.arrival || V.arrival.transport === 'car')) h += `<div class="note info small"><b>${esc(t.visitor)}:</b> ${esc(L(c.visitorPassInfo))}</div>`;
  return `<div class="stack">${h}</div>`;
}

let ciMode = null, ciStep = false;
function videoCard(id, title, poster) {
  return `<div class="tour"><div class="frame" data-yt="${esc(id)}">${poster ? `<img src="${esc(poster)}" alt="" loading="lazy" width="640" height="360">` : ''}
    <button class="play" aria-label="${esc(T().playvid)}: ${esc(title)}"><span>${icon('play')}</span></button></div>
    <div class="row"><b class="grow small">${esc(title)}</b><a class="small" href="https://youtu.be/${esc(id)}" target="_blank" rel="noopener noreferrer">${esc(T().ytopen)}</a></div></div>`;
}
function stepsList(steps) {
  return `<ol class="steps">${steps.map(s => `<li><h3>${esc(L(s.t))}</h3>${s.img || s.ig ? `<img class="guide-img" src="${esc(s.img || s.ig)}" alt="${esc(L(s.t))}" loading="lazy">` : ''}<p>${esc(L(s.d))}</p>
    ${s.video ? videoCard(s.video, L(s.t), (V.content.tutorials.find(v => v.id === s.video) || {}).poster) : ''}</li>`).join('')}</ol>`;
}
function checkinHtml() {
  const c = V.content, t = T(), kj = V.booking.property_id === 'kajang2';
  let h = accessHtml() + visitorHtml();
  if (kj) {
    const mode = ciMode || (V.arrival && V.arrival.transport === 'ehailing' ? 'ehailing' : 'car');
    h += `<div class="tabs" role="group"><button data-ci="car" aria-pressed="${mode === 'car'}">${esc(t.car)}</button><button data-ci="ehailing" aria-pressed="${mode === 'ehailing'}">${esc(t.grab)}</button></div>`;
    if (mode === 'car') {
      h += `<div class="tabs" role="group"><button data-cs="0" aria-pressed="${!ciStep}">${esc(t.quick)}</button><button data-cs="1" aria-pressed="${ciStep}">${esc(t.step)}</button></div>`;
      h += ciStep ? stepsList(c.checkinSteps || []) : stepsList(c.quickSteps || []);
    } else {
      if (c.ehailing) h += `<p>${esc(L(c.ehailing))}</p>`;
      h += stepsList(c.ehailingSteps || []);
    }
    const vids = c.tutorials.filter(v => v.group === 'arrive' && (!v.mode || v.mode === mode || (mode === 'car' && v.id === '8t1aZxwLDYQ')));
    if (vids.length) h += `<h3>${esc(t.video)}</h3><div class="stack">${vids.map(v => videoCard(v.id, L(v), v.poster)).join('')}</div>`;
  } else {
    h += `<ul class="bullets">${(c.checkinSummary || []).map(x => `<li>${esc(L(x))}</li>`).join('')}</ul>`;
    h += `<div class="tabs" role="group"><button data-cs="t" aria-pressed="${ciStep}">${esc(t.step)}</button></div>${ciStep ? stepsList(c.checkinSteps || []) : ''}`;
    if (c.ehailing) h += `<p class="small muted">${esc(L(c.ehailing))}</p>`;
  }
  return `<div class="stack">${h}</div>`;
}
function accessHtml() {
  const t = T(), a = V.access;
  if (!a || V.booking.status.booking !== 'confirmed') return '';
  const time = relTime(a.release_at);
  if (a.status === 'released' && a.items.length) return `<div class="card access stack"><h3>${icon('key')} ${esc(t.acc_title)}</h3>
    ${a.items.map(i => `<div class="code-row"><span>${esc(lang === 'ms' ? i.ms : i.en)}</span><b class="mono code">${esc(i.value)}</b></div>`).join('')}<p class="small muted">${esc(t.acc_keep)}</p></div>`;
  if (a.status === 'expired' || a.status === 'revoked') return `<div class="note small">${esc(t.acc_end)}</div>`;
  if (a.status === 'authorized') return `<div class="note ok small">${esc(t.acc_auth.replace('{time}', time))}</div>`;
  if (a.status === 'pending') return `<div class="note info small">${esc(t.acc_wait.replace('{time}', time))}<ul class="bullets">${a.reasons.map(r => `<li>${esc(t.why[r] || r)}</li>`).join('')}</ul></div>`;
  return `<div class="note info small">${esc(t.codes)}</div>`;
}
function visitorHtml() {
  const t = T(), v = V.visitor_qr;
  if (!v) return '';
  return v.available ? `<div class="card stack"><h3>${esc(t.vq_title)}</h3><img class="payqr" src="${gurl('file/visitor-qr')}" alt="${esc(t.vq_title)}" width="260" height="260"><p class="small muted">${esc(t.vq_show)}</p></div>`
    : `<div class="note info small"><b>${esc(t.vq_title)}:</b> ${esc(t.vq_wait)}</div>`;
}
function rulesHtml() {
  const c = V.content;
  return `<ul class="rules">${(c.rules || []).map(r => `<li>${esc(L(r))}</li>`).join('')}</ul>`;
}
function homeHtml() {
  const c = V.content, t = T();
  const items = [...(c.homeTips || []), ...(c.homeGuide || [])];
  let h = items.length ? `<div class="tips">${items.map(x => `<div><b>${esc(L(x.t))}</b><div class="small">${esc(L(x.d))}</div></div>`).join('')}</div>` : '';
  if (c.lockTip) h += `<div class="note info small">${esc(L(c.lockTip))}</div>`;
  if (c.facilities && c.facilities.length) h += `<h3>${esc(t.cats.facilities)}</h3><div class="tips">${c.facilities.map(f => `<div><b>${esc(L(f.t))}</b> <span class="small muted">${esc(L(f.where))}${f.hours ? ' · ' + esc(L(f.hours)) : ''}</span><div class="small">${esc(L(f.notes))}</div></div>`).join('')}</div><p class="small muted">${esc(L(c.facilityNote) || t.facnote)}</p>`;
  const tut = c.tutorials.filter(v => v.group === 'house' || v.group === 'co-before');
  if (tut.length) h += `<div class="stack">${tut.map(v => videoCard(v.id, L(v), v.poster)).join('')}</div>`;
  return `<div class="stack">${h}</div>`;
}
function outHtml() {
  const c = V.content, t = T();
  let h = `<h3>${esc(t.before)}</h3><ul class="bullets">${(c.checkoutBefore || []).map(x => `<li>${esc(L(x))}</li>`).join('')}</ul>`;
  h += `<h3>${esc(t.route)}</h3><ol class="bullets">${(c.checkoutRoute || []).map(x => `<li>${esc(L(x))}</li>`).join('')}</ol>`;
  const vids = c.tutorials.filter(v => v.group === 'checkout');
  if (vids.length) h += `<div class="stack">${vids.map(v => videoCard(v.id, L(v), v.poster)).join('')}</div>`;
  h += `<div class="note info small">${esc(t.outsoon)}</div>`;
  return `<div class="stack">${h}</div>`;
}

// ---------- Gallery ----------
function galleryHtml() {
  const g = V.gallery, t = T();
  if (!g.photos.length && !g.tours.length) return '';
  const p = g.photos.slice(0, 3);
  let h = `<div class="g-preview">${p.map((x, i) => `<button data-ph="${i}" aria-label="${esc(L(x))}"><img src="${esc(i === 0 ? x.src : x.thumb)}" alt="${esc(L(x))}" loading="lazy">${i === 2 && g.photos.length > 3 ? `<span class="more">+${g.photos.length - 3}</span>` : ''}</button>`).join('')}</div>
    <button class="btn btn-soft btn-block" data-gal="all">${esc(t.viewall)} · ${g.photos.length} ${esc(t.photos)}</button>`;
  if (g.tours.length) h += `<h3>${esc(t.tours)}</h3><div class="stack">${g.tours.map(v => videoCard(v.id, L(v), v.poster)).join('')}</div>`;
  return `<div class="stack">${h}</div>`;
}
function gallerySheet(cat = 'all') {
  const g = V.gallery, t = T();
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  const draw = () => {
    const list = cat === 'all' ? g.photos : g.photos.filter(p => p.cat === cat);
    const cats = ['all', ...g.categories.filter(c => c !== 'tour')];
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="gt"><div class="sheet-head"><h2 id="gt">${esc(t.sec_gallery)}</h2><button class="x" aria-label="${esc(t.close)}">×</button></div>
      <div class="tabs" role="group">${cats.map(c => `<button data-cat="${c}" aria-pressed="${c === cat}">${esc(c === 'all' ? t.allphotos : t.cats[c])}</button>`).join('')}</div>
      <div class="g-grid">${list.map(p => `<button data-i="${g.photos.indexOf(p)}" aria-label="${esc(L(p))}"><img src="${esc(p.thumb)}" alt="${esc(L(p))}" loading="lazy" width="640" height="640"></button>`).join('')}</div>
      ${g.tours.length && (cat === 'all') ? `<h3 class="mt">${esc(t.tours)}</h3><div class="stack">${g.tours.map(v => videoCard(v.id, L(v), v.poster)).join('')}</div>` : ''}</div>`;
    bg.querySelector('.x').onclick = close;
    bg.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { cat = b.dataset.cat; draw(); bg.querySelector(`[data-cat="${cat}"]`).focus(); });
    bg.querySelectorAll('[data-i]').forEach(b => b.onclick = () => lightbox(Number(b.dataset.i), cat === 'all' ? null : cat));
    wireVideos(bg);
  };
  const last = document.activeElement;
  const key = (e) => { if (e.key === 'Escape' && !document.querySelector('.lb')) close(); };
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); last && last.focus && last.focus(); };
  bg.addEventListener('click', e => { if (e.target === bg) close(); });
  document.addEventListener('keydown', key);
  document.body.appendChild(bg); draw(); bg.querySelector('.x').focus();
}
function lightbox(start, cat) {
  const t = T();
  const list = cat ? V.gallery.photos.filter(p => p.cat === cat) : V.gallery.photos;
  let i = Math.max(0, list.indexOf(V.gallery.photos[start]));
  const lb = document.createElement('div'); lb.className = 'lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.setAttribute('aria-label', t.sec_gallery);
  lb.innerHTML = `<div class="lb-top"><span class="grow small" id="lbn"></span><button class="x" aria-label="${esc(t.close)}">×</button></div>
    <div class="lb-stage"><img id="lbi" alt=""><button class="lb-nav lb-prev" aria-label="${esc(t.prev)}">‹</button><button class="lb-nav lb-next" aria-label="${esc(t.next)}">›</button></div>
    <div class="lb-thumbs">${list.map((p, k) => `<button data-k="${k}" aria-label="${k + 1}"><img src="${esc(p.thumb)}" alt="" loading="lazy"></button>`).join('')}</div><div class="lb-cap" id="lbc"></div>`;
  const img = lb.querySelector('#lbi');
  const show = (k) => {
    i = (k + list.length) % list.length; const p = list[i];
    img.src = p.src; img.alt = L(p); img.width = p.w || 1280; img.height = p.h || 960;
    lb.querySelector('#lbc').textContent = L(p); lb.querySelector('#lbn').textContent = `${i + 1} / ${list.length}`;
    lb.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-current', String(Number(b.dataset.k) === i)));
    const cur = lb.querySelector(`[data-k="${i}"]`); cur && cur.scrollIntoView({ block: 'nearest', inline: 'center' });
    [i - 1, i + 1].forEach(n => { const q = list[(n + list.length) % list.length]; if (q) { const pre = new Image(); pre.src = q.src; } });
  };
  const close = () => { lb.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') show(i - 1); else if (e.key === 'ArrowRight') show(i + 1); };
  lb.querySelector('.x').onclick = close;
  lb.querySelector('.lb-prev').onclick = () => show(i - 1);
  lb.querySelector('.lb-next').onclick = () => show(i + 1);
  lb.querySelectorAll('[data-k]').forEach(b => b.onclick = () => show(Number(b.dataset.k)));
  let x0 = null, y0 = null;
  const stage = lb.querySelector('.lb-stage');
  stage.addEventListener('pointerdown', e => { if (e.isPrimary) { x0 = e.clientX; y0 = e.clientY; } });
  stage.addEventListener('pointerup', e => { if (x0 === null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) show(i + (dx < 0 ? 1 : -1)); });
  document.addEventListener('keydown', key);
  document.body.appendChild(lb); show(i); lb.querySelector('.x').focus();
}
function wireVideos(root) {
  root.querySelectorAll('[data-yt] .play').forEach(btn => btn.onclick = () => {
    const fr = btn.closest('[data-yt]'), id = fr.dataset.yt;
    const ifr = document.createElement('iframe');
    ifr.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1`;
    ifr.title = btn.getAttribute('aria-label'); ifr.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; ifr.referrerPolicy = 'no-referrer'; ifr.allowFullscreen = true;
    fr.innerHTML = ''; fr.appendChild(ifr);
  });
}

// ---------- events ----------
function wire() {
  app.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { lang = b.dataset.l; try { localStorage.setItem('sh1_lang', lang); } catch {} document.documentElement.lang = lang === 'ms' ? 'ms' : 'en'; render(); });
  app.querySelectorAll('details.sec').forEach(d => d.addEventListener('toggle', () => { const id = d.id.slice(2); d.open ? open.add(id) : open.delete(id); }));
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = (e) => {
    e.preventDefault(); const id = b.dataset.go; const el = document.getElementById('s-' + id); if (!el) return;
    el.open = true; open.add(id); el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    const f = el.querySelector('input, button.btn'); f && setTimeout(() => f.focus({ preventScroll: true }), 300);
  });
  app.querySelectorAll('[data-ci]').forEach(b => b.onclick = () => { ciMode = b.dataset.ci; rerender('in'); });
  app.querySelectorAll('[data-cs]').forEach(b => b.onclick = () => { ciStep = b.dataset.cs === 't' ? !ciStep : b.dataset.cs === '1'; rerender('in'); });
  app.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => lightbox(Number(b.dataset.ph)));
  app.querySelectorAll('[data-gal]').forEach(b => b.onclick = () => gallerySheet());
  wireVideos(app);
  app.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { if (await copy(b.dataset.copy)) toast(T().copied); });
  const pf = document.getElementById('pf');
  if (pf) pf.onsubmit = (ev) => {
    ev.preventDefault();
    const e = document.getElementById('perr'); e.classList.add('hidden');
    busy(pf.querySelector('[type=submit]'), async () => {
      try {
        const file = await SH.readFile(pf.elements.file.files[0]);
        V = await api('POST', gurl('proofs'), { file, amount: pf.elements.amount.value, date: pf.elements.date.value || undefined, ref: pf.elements.ref.value || undefined });
        open.add('pay'); render(); toast(T().sent);
      } catch (er) { e.textContent = er.message; e.classList.remove('hidden'); }
    });
  };
  const af = document.getElementById('af');
  if (af) {
    const sync = () => {
      const tr = af.elements.transport.value; document.getElementById('carf').classList.toggle('hidden', tr !== 'car');
      af.elements.eta.disabled = af.elements.unsure.checked; if (af.elements.unsure.checked) af.elements.eta.value = '';
    };
    af.addEventListener('change', sync);
    af.onsubmit = (ev) => {
      ev.preventDefault();
      const e = document.getElementById('aerr'); e.classList.add('hidden');
      const fd = new FormData(af);
      const body = { transport: fd.get('transport'), eta: af.elements.unsure.checked ? 'unsure' : fd.get('eta') || 'unsure', plate: fd.get('plate') || undefined,
        car_model: fd.get('car_model') || undefined, driver_name: fd.get('driver_name') || undefined, extra_vehicles: Number(fd.get('extra_vehicles') || 0), agree_rules: !!fd.get('agree_rules') };
      if (!body.transport) { e.textContent = T().how; e.classList.remove('hidden'); return; }
      busy(af.querySelector('[type=submit]'), async () => {
        try { V = await api('POST', `/api/g/${encodeURIComponent(token)}/arrival`, body); open.delete('arrival'); render(); toast(T().saved); window.scrollTo({ top: 0 }); }
        catch (er) { e.textContent = er.message; e.classList.remove('hidden'); }
      });
    };
  }
}
function rerender(keepOpen) { open.add(keepOpen); const y = window.scrollY; render(); window.scrollTo(0, y); }

document.documentElement.lang = lang === 'ms' ? 'ms' : 'en';
load();
})();
