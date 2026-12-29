// Guest portal: one page, one Next Action, expandable sections, Gallery. No login.
'use strict';
(() => {
const { esc, rm, icon, toast, busy, copy } = SH;
// ?preview=1 — the host looking at the guest's page: everything shows, nothing is sent or changed.
const PREVIEW = new URLSearchParams(location.search).has('preview');
// server messages come in English; with BM chosen they are shown in BM (SH.errMs)
const api = (method, url, body, opt) => (PREVIEW && method !== 'GET' ? Promise.reject(new Error(T().pv_blocked)) : SH.api(method, url, body, opt))
  .catch(e => { if (lang === 'ms' && e && e.message && SH.errMs) e.message = SH.errMs(e.message); throw e; });
const app = document.getElementById('app');
window.addEventListener('hashchange', () => location.reload()); // another link opened in the same tab
const token = (location.pathname + location.hash).split('/g/')[1] || '';
let V = null;
let lang = (() => { let s = null; try { s = localStorage.getItem('sh1_lang'); } catch {} return s === 'en' || s === 'ms' ? s : (/^ms\b/i.test(navigator.language || '') ? 'ms' : 'en'); })();
const open = new Set();

const TX = {
  en: { pv_banner: 'Host preview — this is what your guest sees. Read only: buttons here send nothing.', pv_blocked: 'Preview only — nothing was sent.', welcome: 'Welcome', checkin: 'Check-in', checkout: 'Check-out', guests: 'Guests', from: 'from', by: 'by', nights: 'nights', night: 'night',
    lk_access: 'Door PIN & Wi-Fi — locked', lk_out: 'Checkout form — locked', lk_open_at: 'Opens {time}', lk_after: 'Opens once these are done', lk_short: 'PIN opens {time} · see what is needed', lk_pay_wait: 'Payment — your host is checking it', lk_out_need: 'Check in first',
    ps_wait: 'Your host is checking your payment', ps_wait_p: 'This turns to ✓ by itself once confirmed — no need to send it again or message us.', ps_sent: 'You sent {rm} on {date}',
    ps_ok: 'Payment confirmed', ps_ok_p: 'Thank you! Your receipts are in My documents below.', ps_bad: 'Your receipt needs another look', ps_bad_p: 'Your host could not match this receipt to the bank credit.', ps_bad_s: 'Please upload the correct receipt below, or WhatsApp your host.',
    td_count: '{n} of {m} done', td_st_done: 'done', td_st_todo: 'to do', td_st_wait: 'waiting for host', td_st_lock: 'not open yet',
    td_arrival: 'Arrival details', td_arrival_s: 'How you are coming, time and car', td_rules: 'Agree to the house rules', td_rules_s: 'Tick the box in arrival details',
    td_pay: 'Pay {rm}', td_pay_s: 'DuitNow QR or bank transfer, then upload the receipt', td_pay_wait: 'Receipt received — your host is checking it', td_paid: 'Payment complete',
    td_form: 'Overnight parking form', td_form_wait: 'Your host adds it here before you arrive', td_form_ok: 'Ready — show it to the guard',
    td_access: 'Door PIN & Wi-Fi', td_access_ok: 'Ready in the check-in guide', td_access_s: 'Opens once the steps above are done', td_opens: 'Opens {time}',
    td_checkin: 'Check in', td_checkin_s: 'Follow the step-by-step guide', td_out: 'Self checkout', td_out_by: 'By {time}',
    td_dest: 'Refund account details', td_dest_s: 'Tell us where to send your deposit', td_refund: 'Deposit refund', td_refund_wait: 'Your host is inspecting and will transfer it', td_refund_ok: 'Deposit refunded',
    stg_nav: 'Your stay, step by step', stg_before: 'Before', stg_arrive: 'Arrival', stg_stay: 'Stay', stg_out: 'Checkout', stg_of: 'Stage {n} of 4', stg_next: 'Next',
    stg_before_h: 'Before you arrive', stg_before_p: 'Your booking, arrival details, payment and house rules.', stg_arrive_h: 'Arrival day', stg_arrive_p: 'Find the place, park, and check in step by step.', stg_stay_h: 'During your stay', stg_stay_p: 'Wi-Fi, how to use things in the home, and photos.', stg_out_h: 'Checkout', stg_out_p: 'Check out step by step and get your deposit back.',
    bar_nav: 'Quick menu', bar_home: 'Home', bar_in: 'Check-in', bar_guide: 'Guide', bar_help: 'Help',
    hint_booking: 'Dates, guests & booking code', hint_arrival: 'Tell us when you arrive', hint_time: 'Early check-in or late checkout', hint_pay: 'Deposit, receipts & invoices', hint_loc: 'Map, directions & where to park', hint_in: 'Step-by-step guide & door access', hint_rules: 'Do’s & don’ts, charges', hint_gallery: 'Photos of every space', hint_home: 'Wi-Fi, aircond, kitchen & how-tos', hint_out: 'Checkout steps & deposit refund', hint_help: 'WhatsApp your host', secs_tip: 'Tap a card to open it. Follow them in order, 1 → last.', lb_swipe: 'Swipe ← → for the next photo', wa_note: 'Opens WhatsApp with your name and booking code ready — just press send.', wa_fab: 'Help',
    sec_booking: 'My booking', sec_arrival: 'Arrival details', sec_pay: 'Payment & documents', sec_loc: 'Location & parking', sec_in: 'Self check-in',
    sec_rules: 'House rules', sec_gallery: 'Gallery — explore your stay', sec_home: 'House guide & facilities', sec_out: 'Self checkout & refund', sec_help: 'Help & requests',
    na_arrival: ['Confirm your arrival', 'Two quick questions so your host can get everything ready.', 'Fill in arrival details'],
    na_pay: ['Payment due to your host', 'Pay by transfer, then upload your proof here.', 'See payment'],
    na_payment_review: ['Payment received for review', 'Your host is checking the bank credit. No action needed.', 'View payment'],
    na_wait: ['You are all set', 'Explore the home and read the check-in guide any time before you arrive.', 'View gallery'],
    na_checkin: ['Arrival day', 'Follow the self check-in guide step by step.', 'Open check-in guide'],
    na_stay: ['Enjoy your stay', 'House guide, Wi-Fi and help are here whenever you need them.', 'House guide'],
    na_checkout: ['Checkout day', 'Follow the checkout list before you leave.', 'Checkout list'], co_today: 'Checkout · today · by {time}', pay_btn: 'Pay {rm}', chg_acc: 'Accommodation', chg_dep: 'Refundable security deposit', bank_other: 'Other',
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
    docs: 'My documents', nodocs: 'No documents yet.', maps: 'Google Maps', waze: 'Waze', parking: 'Parking', visitor: 'Overnight parking form',
    quick: 'Quick guide', step: 'Step by step', codes: 'Your access codes appear here on check-in day, once your stay is ready.', video: 'Watch video',
    playvid: 'Play video', ytopen: 'Open on YouTube', tours: 'Video tour', cats: { tour: 'Video tour', inside: 'Inside the home', building: 'Building', facilities: 'Facilities', surrounding: 'Around the area' },
    viewall: 'View gallery', photos: 'photos', close: 'Close', prev: 'Previous photo', next: 'Next photo',
    before: 'Before you leave', route: 'Returning the keys', outsoon: 'The checkout form (key photo and refund details) opens on your checkout day.',
    facnote: 'Facilities follow building-management rules.', help: 'Questions, early check-in, late checkout, extra parking or an issue in the home? Message your host.',
    wa: 'WhatsApp host', notfound: 'This link is not active', notfoundP: 'Please message your host on WhatsApp for your personal link.', lang: 'Language', allphotos: 'All' },
  ms: { pv_banner: 'Pratonton host — ini paparan yang tetamu nampak. Baca sahaja: butang di sini tidak menghantar apa-apa.', pv_blocked: 'Pratonton sahaja — tiada apa dihantar.', welcome: 'Selamat datang', checkin: 'Daftar masuk', checkout: 'Daftar keluar', guests: 'Tetamu', from: 'dari', by: 'sebelum', nights: 'malam', night: 'malam',
    lk_access: 'PIN pintu & Wi-Fi — terkunci', lk_out: 'Borang checkout — terkunci', lk_open_at: 'Dibuka {time}', lk_after: 'Dibuka selepas perkara ini selesai', lk_short: 'PIN dibuka {time} · lihat apa perlu', lk_pay_wait: 'Bayaran — host sedang semak', lk_out_need: 'Check-in dahulu',
    ps_wait: 'Host sedang semak bayaran anda', ps_wait_p: 'Status ini bertukar ✓ sendiri bila disahkan — tak perlu hantar semula atau mesej kami.', ps_sent: 'Anda hantar {rm} pada {date}',
    ps_ok: 'Bayaran disahkan', ps_ok_p: 'Terima kasih! Resit ada dalam Dokumen saya di bawah.', ps_bad: 'Resit anda perlu disemak semula', ps_bad_p: 'Host tidak dapat padankan resit ini dengan duit masuk bank.', ps_bad_s: 'Sila upload resit yang betul di bawah, atau WhatsApp host.',
    td_count: '{n} daripada {m} siap', td_st_done: 'siap', td_st_todo: 'perlu buat', td_st_wait: 'menunggu host', td_st_lock: 'belum dibuka',
    td_arrival: 'Butiran ketibaan', td_arrival_s: 'Cara datang, masa dan kereta', td_rules: 'Setuju peraturan rumah', td_rules_s: 'Tick kotak dalam butiran ketibaan',
    td_pay: 'Bayar {rm}', td_pay_s: 'DuitNow QR atau transfer bank, kemudian upload resit', td_pay_wait: 'Resit diterima — host sedang semak', td_paid: 'Bayaran selesai',
    td_form: 'Borang parking overnight', td_form_wait: 'Host akan letak di sini sebelum anda tiba', td_form_ok: 'Sedia — tunjuk kepada guard',
    td_access: 'PIN pintu & Wi-Fi', td_access_ok: 'Sedia dalam panduan check-in', td_access_s: 'Dibuka selepas langkah di atas selesai', td_opens: 'Dibuka {time}',
    td_checkin: 'Check-in', td_checkin_s: 'Ikut panduan langkah demi langkah', td_out: 'Self checkout', td_out_by: 'Sebelum {time}',
    td_dest: 'Butiran akaun refund', td_dest_s: 'Beritahu ke mana deposit dihantar', td_refund: 'Refund deposit', td_refund_wait: 'Host sedang periksa dan akan transfer', td_refund_ok: 'Deposit sudah direfund',
    stg_nav: 'Penginapan anda, langkah demi langkah', stg_before: 'Sebelum', stg_arrive: 'Tiba', stg_stay: 'Menginap', stg_out: 'Checkout', stg_of: 'Peringkat {n} daripada 4', stg_next: 'Seterusnya',
    stg_before_h: 'Sebelum tiba', stg_before_p: 'Tempahan, butiran ketibaan, bayaran dan peraturan rumah.', stg_arrive_h: 'Hari tiba', stg_arrive_p: 'Cari lokasi, parking, dan check-in langkah demi langkah.', stg_stay_h: 'Semasa menginap', stg_stay_p: 'Wi-Fi, cara guna barang di rumah, dan gambar.', stg_out_h: 'Checkout', stg_out_p: 'Checkout langkah demi langkah dan dapatkan deposit semula.',
    bar_nav: 'Menu pantas', bar_home: 'Utama', bar_in: 'Check-in', bar_guide: 'Panduan', bar_help: 'Bantuan',
    hint_booking: 'Tarikh, tetamu & kod tempahan', hint_arrival: 'Beritahu bila anda tiba', hint_time: 'Check-in awal atau checkout lewat', hint_pay: 'Deposit, resit & invois', hint_loc: 'Peta, arah & tempat parking', hint_in: 'Panduan langkah demi langkah & akses pintu', hint_rules: 'Apa boleh & tak boleh, caj', hint_gallery: 'Gambar setiap ruang', hint_home: 'Wi-Fi, aircond, dapur & cara guna', hint_out: 'Langkah checkout & refund deposit', hint_help: 'WhatsApp host anda', secs_tip: 'Tekan kad untuk buka. Ikut turutan nombor, 1 → akhir.', lb_swipe: 'Leret ← → untuk gambar seterusnya', wa_note: 'WhatsApp akan terbuka dengan nama dan kod tempahan anda — tekan hantar sahaja.', wa_fab: 'Bantuan',
    sec_booking: 'Tempahan saya', sec_arrival: 'Butiran ketibaan', sec_pay: 'Bayaran & dokumen', sec_loc: 'Lokasi & parking', sec_in: 'Self check-in',
    sec_rules: 'Peraturan rumah', sec_gallery: 'Galeri — terokai penginapan', sec_home: 'Panduan rumah & kemudahan', sec_out: 'Self checkout & refund', sec_help: 'Bantuan & permintaan',
    na_arrival: ['Sahkan ketibaan anda', 'Dua soalan ringkas supaya host boleh sediakan semuanya.', 'Isi butiran ketibaan'],
    na_pay: ['Bayaran kepada host', 'Bayar melalui pindahan, kemudian muat naik bukti di sini.', 'Lihat bayaran'],
    na_payment_review: ['Bayaran sedang disemak', 'Host sedang semak penerimaan bank. Tiada tindakan diperlukan.', 'Lihat bayaran'],
    na_wait: ['Semua sudah siap', 'Terokai rumah dan baca panduan check-in bila-bila masa sebelum tiba.', 'Lihat galeri'],
    na_checkin: ['Hari ketibaan', 'Ikut panduan self check-in langkah demi langkah.', 'Buka panduan check-in'],
    na_stay: ['Selamat menginap', 'Panduan rumah, Wi-Fi dan bantuan ada di sini.', 'Panduan rumah'],
    na_checkout: ['Hari checkout', 'Ikut senarai checkout sebelum keluar.', 'Senarai checkout'], co_today: 'Daftar keluar · hari ini · sebelum {time}', pay_btn: 'Bayar {rm}', chg_acc: 'Penginapan', chg_dep: 'Deposit keselamatan (dikembalikan)', bank_other: 'Lain-lain',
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
    docs: 'Dokumen saya', nodocs: 'Belum ada dokumen.', maps: 'Google Maps', waze: 'Waze', parking: 'Parking', visitor: 'Borang parking overnight',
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
  notmoney: 'Your receipt is issued only after the host confirms the money arrived.', dtypes: { INV: 'Invoice', OR: 'Official receipt', DR: 'Deposit receipt', RF: 'Refund receipt', DS: 'Deposit statement', CN: 'Credit note' },
  docs_flow: '🧾 Invoice: from booking · 💳 Receipt: after the host confirms your payment · 💸 Refund receipt + deposit statement: after the refund is sent',
  acc_title: 'Your access codes', acc_wait: 'Your codes appear here from {time} on check-in day, once these are done:', acc_auth: 'All set. Your codes appear here from {time}.',
  acc_end: 'Access has ended for this stay.', why: { arrival: 'Arrival details + house rules', payment: 'Payment confirmed by host' }, acc_keep: 'Keep these private. Do not forward screenshots.',
  vq_title: 'Overnight Visitor Parking Form', vq_wait: 'Your host will add the approved parking form for your car here before arrival (also sent on WhatsApp).', vq_show: 'Show this form to the guard the first time you drive in. Keep it on your dashboard if the guard asks.', vq_open: 'Open full form', vq_loading: 'Loading the form…', vq_err: 'The form could not be shown here. Tap Open full form below, or WhatsApp your host.',
});
Object.assign(TX.ms, {
  bank: 'Bank', holder: 'Nama akaun', acct: 'Nombor akaun', copy: 'Salin', copied: 'Disalin', qr_alt: 'QR DuitNow host anda',
  howpay: 'Pindahkan jumlah perlu dibayar, kemudian muat naik resit di bawah.', upload: 'Muat naik bukti bayaran', amount: 'Jumlah dipindahkan (RM)', tref: 'Rujukan pindahan', tdate: 'Tarikh pindahan',
  file: 'Tangkapan skrin resit atau PDF', send: 'Hantar bukti', sent: 'Bukti dihantar — host akan semak penerimaan bank',
  pst: { under_review: 'Sedang disemak', approved: 'Disahkan', rejected: 'Perlu tindakan' }, proofs: 'Bukti yang anda hantar',
  notmoney: 'Resit dikeluarkan hanya selepas host sahkan wang sudah diterima.', dtypes: { INV: 'Invois', OR: 'Resit rasmi', DR: 'Resit deposit', RF: 'Resit refund', DS: 'Penyata deposit', CN: 'Nota kredit' },
  docs_flow: '🧾 Invois: sejak tempahan · 💳 Resit: selepas host sahkan bayaran · 💸 Resit refund + penyata deposit: selepas refund dihantar',
  acc_title: 'Kod akses anda', acc_wait: 'Kod anda dipaparkan di sini mulai {time} pada hari check-in, selepas perkara ini selesai:', acc_auth: 'Semua sudah sedia. Kod anda dipaparkan di sini mulai {time}.',
  acc_end: 'Akses untuk penginapan ini telah tamat.', why: { arrival: 'Butiran ketibaan + peraturan rumah', payment: 'Bayaran disahkan host' }, acc_keep: 'Rahsiakan kod ini. Jangan kongsi tangkapan skrin.',
  vq_title: 'Borang Parking Pelawat Overnight', vq_wait: 'Host akan letak borang parking yang diluluskan untuk kereta anda di sini sebelum ketibaan (juga dihantar melalui WhatsApp).', vq_show: 'Tunjuk borang ini kepada guard kali pertama anda masuk. Letak di dashboard kereta jika guard minta.', vq_open: 'Buka borang penuh', vq_loading: 'Memuatkan borang…', vq_err: 'Borang tidak dapat dipaparkan di sini. Tekan Buka borang penuh di bawah, atau WhatsApp host.',
});
Object.assign(TX.en, {
  na_refund_details: ['Where should we send your refund?', 'Add your bank account or your own DuitNow QR.', 'Add refund details'],
  ck: { aircond_off: 'Aircond switched off', lights_off: 'Lights, fans & appliances off', rubbish: 'Rubbish & leftover food thrown away', dishes: 'Dishes washed', belongings: 'All my belongings collected', windows_doors: 'Windows closed, main door locked', key_returned: 'Key/card returned to the mailbox', car_down: 'My car is out of the car park' },
  ck_title: 'Checkout — confirm before you go', ck_photo: 'Photo of the key/card inside the mailbox', ck_photo_tip: 'Show only the key/card — not the PIN pad.', ck_nophoto: 'I can\'t upload a photo', ck_note: 'What happened? (e.g. mailbox jammed, key left with guard)',
  co_next: 'Next', co_s1: 'Before you go', co_s2: 'Key photo', co_s3: 'Refund details', co_s4: 'Check & submit',
  co_need_all: 'Please confirm every item on the checklist', co_need_photo: 'Add a photo of the key/card in the mailbox, or tell us why you cannot',
  co_sum_ck: '{n} of {m} items confirmed', co_sum_photo: 'Key photo added', co_sum_nophoto: 'No photo — reason given', co_sum_rf: 'Refund to: {x}', co_sum_rf_later: 'Refund details: add later',
  hp_title: 'Need help?', hp_sub: 'Pick a topic. WhatsApp opens with your message ready — you press send.', hp_open: 'Get help', hp_nowa: 'Please contact your host using the number in your booking confirmation.',
  hp_t: { access: 'Can’t get in / code not working', wifi: 'Wi-Fi', parking: 'Parking', time: 'Early check-in / late checkout', issue: 'Problem in the home', pay: 'Payment or deposit', other: 'Something else' },
  ck_submit: 'Submit checkout', ck_done: 'Checked out — thank you! Access codes are now closed.', ck_open: 'The checkout form opens on your check-in day.',
  rf_title: 'Refund destination', rf_why: 'Your RM deposit is refunded here after the unit is inspected.', rf_bank: 'Bank transfer', rf_qr: 'My DuitNow QR', rf_bankname: 'Bank', rf_holder: 'Account holder name', rf_acct: 'Account number',
  rf_qrfile: 'Your OWN DuitNow QR (that receives money)', rf_later: 'You can add this later — your checkout still counts.', rf_save: 'Save refund details', rf_saved: 'Refund details saved', rf_change: 'Change details',
  rs_title: 'Deposit refund', rs: { awaiting_inspection: 'Waiting for unit inspection', awaiting_details: 'We need your refund details', under_review: 'Host is checking your details', ready: 'Refund being transferred', transferred: 'Refunded', failed: 'Transfer did not go through — host will contact you', zero: 'No refund due', disputed: 'Review requested — host will reply' },
  rt: ['Inspected', 'Your details', 'Checked', 'Transferred'], rt_now: 'Now', rt_done: 'Done', rt_held: 'Deposit held', rt_due: 'To be refunded', rt_paid: 'Refunded to you',
  rt_n0: 'Your host is inspecting the unit. The result will show here.', rt_n0d: 'Your host is inspecting the unit. Meanwhile, add your refund details below.',
  rt_n1: 'Add your refund details below so your host can send your deposit.', rt_n2: 'Your host is checking your refund details.', rt_n3: 'Your refund is being transferred.',
  rt_ok: 'Refund transferred. The refund receipt and deposit statement are in My documents.', rt_zero: 'No refund is due — see the deductions below.', rt_docs: 'My documents', rt_why: 'How it was worked out',
  hg: { room: 'Room', kitchen: 'Kitchen', door: 'Door & rubbish', fac: 'Facilities', vid: 'Videos' }, hg_pick: 'Pick a topic', rt_tabs: { rules: 'Rules', care: 'Look after it', fees: 'Charges' },
  rs_received: 'Deposit received', rs_ded: 'Deductions', rs_refund: 'Refund', rs_credit: 'Overpayment returned', rs_photo: 'Photo', rs_review: 'Ask the host to review', rs_reviewmsg: 'What should the host check?', rs_send: 'Send', rs_dest: 'Refund to',
});
Object.assign(TX.ms, {
  na_refund_details: ['Ke mana refund anda?', 'Masukkan akaun bank atau QR DuitNow anda sendiri.', 'Isi butiran refund'],
  ck: { aircond_off: 'Aircond sudah ditutup', lights_off: 'Lampu, kipas & perkakas ditutup', rubbish: 'Sampah & sisa makanan dibuang', dishes: 'Pinggan mangkuk dibasuh', belongings: 'Semua barang saya sudah diambil', windows_doors: 'Tingkap ditutup, pintu utama dikunci', key_returned: 'Kunci/kad dipulangkan ke peti surat', car_down: 'Kereta saya sudah keluar dari parking' },
  ck_title: 'Checkout — sahkan sebelum keluar', ck_photo: 'Gambar kunci/kad di dalam peti surat', ck_photo_tip: 'Tunjuk kunci/kad sahaja — bukan papan PIN.', ck_nophoto: 'Saya tidak dapat muat naik gambar', ck_note: 'Apa yang berlaku? (cth. peti surat tersekat, kunci diberi kepada pengawal)',
  co_next: 'Seterusnya', co_s1: 'Sebelum keluar', co_s2: 'Gambar kunci', co_s3: 'Butiran refund', co_s4: 'Semak & hantar',
  co_need_all: 'Sila sahkan setiap perkara dalam senarai', co_need_photo: 'Tambah gambar kunci/kad dalam peti surat (photo), atau beritahu kenapa tidak boleh',
  co_sum_ck: '{n} daripada {m} perkara disahkan', co_sum_photo: 'Gambar kunci ditambah', co_sum_nophoto: 'Tiada gambar — sebab diberi', co_sum_rf: 'Refund ke: {x}', co_sum_rf_later: 'Butiran refund: isi kemudian',
  hp_title: 'Perlukan bantuan?', hp_sub: 'Pilih topik. WhatsApp dibuka dengan mesej siap — anda tekan hantar.', hp_open: 'Dapatkan bantuan', hp_nowa: 'Sila hubungi host melalui nombor dalam pengesahan tempahan anda.',
  hp_t: { access: 'Tak boleh masuk / kod tak berfungsi', wifi: 'Wi-Fi', parking: 'Parking', time: 'Check-in awal / checkout lewat', issue: 'Masalah di dalam rumah', pay: 'Bayaran atau deposit', other: 'Lain-lain' },
  ck_submit: 'Hantar checkout', ck_done: 'Sudah checkout — terima kasih! Kod akses kini ditutup.', ck_open: 'Borang checkout dibuka pada hari check-in anda.',
  rf_title: 'Destinasi refund', rf_why: 'Deposit anda dipulangkan ke sini selepas unit diperiksa.', rf_bank: 'Pindahan bank', rf_qr: 'QR DuitNow saya', rf_bankname: 'Bank', rf_holder: 'Nama pemegang akaun', rf_acct: 'Nombor akaun',
  rf_qrfile: 'QR DuitNow ANDA SENDIRI (untuk terima wang)', rf_later: 'Boleh isi kemudian — checkout anda tetap direkod.', rf_save: 'Simpan butiran refund', rf_saved: 'Butiran refund disimpan', rf_change: 'Tukar butiran',
  rs_title: 'Refund deposit', rs: { awaiting_inspection: 'Menunggu pemeriksaan unit', awaiting_details: 'Kami perlukan butiran refund anda', under_review: 'Host sedang semak butiran anda', ready: 'Refund sedang dipindahkan', transferred: 'Sudah direfund', failed: 'Pindahan tidak berjaya — host akan hubungi anda', zero: 'Tiada refund', disputed: 'Semakan diminta — host akan balas' },
  rt: ['Diperiksa', 'Butiran anda', 'Disemak', 'Dipindahkan'], rt_now: 'Sekarang', rt_done: 'Siap', rt_held: 'Deposit dipegang', rt_due: 'Akan dipulangkan', rt_paid: 'Sudah dipulangkan kepada anda',
  rt_n0: 'Host sedang periksa unit. Keputusan akan dipaparkan di sini.', rt_n0d: 'Host sedang periksa unit. Sementara itu, isi butiran refund di bawah.',
  rt_n1: 'Isi butiran refund di bawah supaya host boleh pindahkan deposit anda.', rt_n2: 'Host sedang semak butiran refund anda.', rt_n3: 'Refund anda sedang dipindahkan.',
  rt_ok: 'Refund sudah dipindahkan. Resit refund dan penyata deposit ada dalam Dokumen saya.', rt_zero: 'Tiada refund — lihat potongan di bawah.', rt_docs: 'Dokumen saya', rt_why: 'Cara ia dikira',
  hg: { room: 'Bilik', kitchen: 'Dapur', door: 'Pintu & sampah', fac: 'Kemudahan', vid: 'Video' }, hg_pick: 'Pilih topik', rt_tabs: { rules: 'Peraturan', care: 'Jaga rumah', fees: 'Caj' },
  rs_received: 'Deposit diterima', rs_ded: 'Potongan', rs_refund: 'Refund', rs_credit: 'Lebihan bayaran dipulangkan', rs_photo: 'Gambar', rs_review: 'Minta host semak semula', rs_reviewmsg: 'Apa yang perlu host semak?', rs_send: 'Hantar', rs_dest: 'Refund ke',
});
Object.assign(TX.en, {
  na_arrival: ['Confirm your arrival', 'Tell us how you are coming and register your car(s) for the guardhouse.', 'Fill in arrival details'],
  na_pay: ['Payment due to your host', 'Pay by DuitNow QR or bank transfer, then upload your receipt here.', 'See payment'],
  cd_in: 'Check-in in', cd_out: 'Checkout in', cd_d: 'days', cd_h: 'hrs', cd_m: 'min', cd_s: 'sec',
  ar_one: 'One car', ar_one_d: 'I drive my own car', ar_multi: '2 or more cars', ar_multi_d: 'Each car is registered', ar_grab_d: 'Dropped off at the lobby', ar_other: 'No car', ar_other_d: 'Walking, bus or others',
  ar_kk_d: 'Paid parking in the building', eta_tip: 'A rough time is fine — it helps your host get the home ready.',
  car_reg1: 'Register your car', car_regn: 'Register every car', car_why: 'All four details are required: building management registers every car for guardhouse entry and overnight parking.',
  car_count: 'How many cars?', car_n: 'Car {n}', model_only: 'Car model', colour: 'Colour', colour_ph: 'e.g. White', driver_ph: 'Full name',
  car_extra_note: 'Extra cars need overnight Visitor parking — your host registers them with management. Please send this at least 3 days before arrival.',
  car_missing: 'Please fill in every car detail: plate number, car model, colour and driver name.', agree_need: 'Please tick to agree to the house rules.',
  due_left: 'Balance to pay', paid_all: 'Fully paid', pay_ota: 'Your stay is paid through the booking platform. Only the refundable security deposit is paid here.',
  pp_choose: 'Choose how much to pay now', pp_lock: 'Deposit only', pp_lock_d: 'Locks your dates. The balance {bal} must be paid before check-in ({date}).', pp_full: 'Full payment', pp_full_d: 'Everything settled now — nothing more to pay before check-in.',
  pp_balance: 'Balance {bal} must be paid before check-in ({date}). Access codes open only when it is fully paid.',
  tm_sum: '{n} change(s) to send', tm_fee: 'late fee', tm_nochange: 'Tap a time to change it, then send.',
  kk_way: 'Getting there', kk_park_h: 'Parking in the building (paid)', kk_pub_h: 'Free public parking downstairs',
  kk_pub: 'You can also park at the public bays below the building. Weekends and public holidays are usually fine. On weekdays during office hours (about 8 AM–5 PM) DBKK officers may issue fines — use the building parking or move your car before office hours.',
  eta_pick: 'Choose a time', eta_need: 'Please choose your arrival time.', eta_early: 'Arriving before {std}? Ask for early check-in under "Check-in & checkout time" — your host confirms it first.',
  sec_time: 'Check-in & checkout time', tm_wait_pill: 'Waiting', tm_in_h: 'Check-in time', tm_out_h: 'Checkout time',
  tm_busy_in: 'Early check-in is not available for this stay — another guest checks out on your check-in day. Check-in is from {std}.',
  tm_busy_out: 'Late checkout is not available for this stay — another guest checks in on your checkout day. Please check out by {std}.',
  tm_in_d: 'Standard check-in is from {std}. Need to come earlier (from 10:00 AM)? Ask here — your host confirms first, because the previous guest and cleaning come first.',
  tm_out_d: 'Standard checkout is by {std}. {free} is free if you tell your host first. From 1:00 PM there is a late fee of {hr} an hour.',
  tm_ask: 'Ask host', tm_std: 'Standard', tm_free: 'Free', tm_send: 'Send to host', tm_pick: 'Choose a time first',
  tm_pending: 'Request for {time} sent — waiting for your host.', tm_pending_in: 'Until your host approves, check-in stays from {std}.', tm_pending_out: 'Until your host approves, checkout stays by {std}.',
  tm_ok_in: 'Approved: check-in from {time}', tm_ok_out: 'Approved: checkout by {time}', tm_no: '{time} is not available this time.',
  tm_fee_host: 'Late fee {fee} — added to Payment below.', tm_fee_platform: 'Late fee {fee} — your host will send it through the booking platform.',
  tm_via_platform: 'Any late fee is paid through your booking platform; your host sends the request there.',
  tm_wa: 'Also tell your host on WhatsApp', tm_sent: 'Request sent to your host', tm_std_saved: 'Back to the standard time', tm_closed: 'Times can no longer be changed for this stay.',
  code_lock: 'Your PIN appears right here from {time}, once your stay is ready.', after_note: 'Your stay has ended, so the check-in guide and access codes are closed. Your deposit refund and receipts stay here.',
  wz_back: 'Back', wz_jump: 'Jump to a step', wz_next: 'Next step', wz_finish: 'Done', wz_again: 'Start again', wz_complete: 'All steps done', wz_done: 'All steps done — you are ready. Tap any step again with Back if you need it.',
  qr_none: 'DuitNow QR is not available yet for this booking.', qr_none_bank: 'Please use Bank transfer for now — tap it above.', qr_none_wa: 'Please WhatsApp your host for payment details.',
  pm_choose: 'Choose how to pay', pm_qr: 'DuitNow QR', pm_bank: 'Bank transfer', qr_scan: 'Scan with your banking app and pay', qr_tip: 'Tip: screenshot this QR, then open it from your banking app’s “Scan QR” gallery.',
  amount_now: 'Amount to pay', upload: 'Upload your receipt', file_tip: 'Tap to choose a screenshot or PDF', file_need: 'Please choose your receipt file first.',
  swipe: 'Swipe the photos → tap one to enlarge', step_n: 'Step', stepof: 'Step {n} of {m}', vid_step: 'Watch this step on video', vid_full: 'Not sure? Watch the full video',
  vid_top: 'Full video first:', vid_top_d: 'watch it once, then follow the photo steps below.', overview: 'Overview',
  how_power: 'Power — which setting?', how_foods: 'Reheating guide', how_rules: 'Microwave rules — strictly', care_h: 'Please look after the home', care_ex: 'Real examples — please don’t leave the home like this', charges_h: 'Damage & penalty charges', rules_key: 'Most important', rules_all: 'Also please',
  must_title: 'Must do before you leave', must_sub: 'These are checked at every inspection. Missing ones may be deducted from your deposit.',
  refuse_title: 'Where to throw rubbish (Refuse Room)', refuse_vid: 'Watch: way to the Refuse Room', full_list: 'Full checkout list',
});
Object.assign(TX.en.ck, { rubbish: 'Wet/food waste and ALL rubbish thrown in the Refuse Room — no full bins left', towels: 'Used towels folded on the living-room table (not in the bathroom, not wet)', sheets: 'Sheets left on the bed; any stain or damage already reported to the host' });
Object.assign(TX.ms, {
  na_arrival: ['Sahkan ketibaan anda', 'Beritahu cara anda datang dan daftar kereta untuk pondok pengawal.', 'Isi butiran ketibaan'],
  na_pay: ['Bayaran kepada host', 'Bayar dengan QR DuitNow atau pindahan bank, kemudian muat naik resit di sini.', 'Lihat bayaran'],
  cd_in: 'Check-in dalam', cd_out: 'Checkout dalam', cd_d: 'hari', cd_h: 'jam', cd_m: 'min', cd_s: 'saat',
  ar_one: 'Satu kereta', ar_one_d: 'Saya pandu kereta sendiri', ar_multi: '2 kereta atau lebih', ar_multi_d: 'Setiap kereta didaftar', ar_grab_d: 'Turun di lobi', ar_other: 'Tiada kereta', ar_other_d: 'Jalan kaki, bas atau lain-lain',
  ar_kk_d: 'Parking berbayar dalam bangunan', eta_tip: 'Anggaran masa pun cukup — membantu host sediakan rumah.',
  car_reg1: 'Daftar kereta anda', car_regn: 'Daftar setiap kereta', car_why: 'Keempat-empat butiran wajib: pengurusan bangunan mendaftar setiap kereta untuk masuk pondok pengawal dan parking bermalam.',
  car_count: 'Berapa kereta?', car_n: 'Kereta {n}', model_only: 'Model kereta', colour: 'Warna', colour_ph: 'cth. Putih', driver_ph: 'Nama penuh',
  car_extra_note: 'Kereta tambahan perlukan parking Visitor bermalam — host akan daftar dengan pengurusan. Sila hantar sekurang-kurangnya 3 hari sebelum tiba.',
  car_missing: 'Sila isi semua butiran kereta: nombor plat, model, warna dan nama pemandu.', agree_need: 'Sila tanda untuk bersetuju dengan peraturan rumah.',
  due_left: 'Baki perlu dibayar', paid_all: 'Sudah dibayar penuh', pay_ota: 'Penginapan anda dibayar melalui platform tempahan. Hanya deposit keselamatan (dipulangkan) dibayar di sini.',
  pp_choose: 'Pilih jumlah bayaran sekarang', pp_lock: 'Deposit sahaja', pp_lock_d: 'Kunci tarikh anda. Baki {bal} wajib dibayar sebelum check-in ({date}).', pp_full: 'Bayaran penuh', pp_full_d: 'Semua selesai sekarang — tiada bayaran lagi sebelum check-in.',
  pp_balance: 'Baki {bal} wajib dibayar sebelum check-in ({date}). Kod akses hanya dibuka selepas bayaran penuh.',
  tm_sum: '{n} perubahan untuk dihantar', tm_fee: 'caj lewat', tm_nochange: 'Tekan masa untuk ubah, kemudian hantar.',
  kk_way: 'Cara ke sana', kk_park_h: 'Parking dalam bangunan (berbayar)', kk_pub_h: 'Parking awam percuma di bawah',
  kk_pub: 'Anda juga boleh parking di petak awam di bawah bangunan. Hujung minggu dan cuti umum biasanya OK. Hari bekerja waktu pejabat (lebih kurang 8 pagi–5 petang) pegawai DBKK mungkin mengeluarkan saman — guna parking bangunan atau alihkan kereta sebelum waktu pejabat.',
  eta_pick: 'Pilih masa', eta_need: 'Sila pilih masa tiba anda.', eta_early: 'Tiba sebelum {std}? Mohon early check-in di bahagian "Masa check-in & checkout" — host sahkan dulu.',
  sec_time: 'Masa check-in & checkout', tm_wait_pill: 'Menunggu', tm_in_h: 'Masa check-in', tm_out_h: 'Masa checkout',
  tm_busy_in: 'Daftar masuk awal tidak tersedia untuk penginapan ini — ada tetamu lain checkout pada hari check-in anda. Check-in mulai {std}.',
  tm_busy_out: 'Daftar keluar lewat tidak tersedia untuk penginapan ini — ada tetamu lain check-in pada hari checkout anda. Sila checkout sebelum {std}.',
  tm_in_d: 'Check-in biasa mulai {std}. Nak datang lebih awal (seawal 10:00 pagi)? Mohon di sini — host perlu sahkan dulu kerana tetamu sebelum dan pembersihan didahulukan.',
  tm_out_d: 'Checkout biasa sebelum {std}. {free} percuma jika beritahu host dulu. Mulai 1:00 petang ada caj lewat {hr} sejam.',
  tm_ask: 'Mohon host', tm_std: 'Biasa', tm_free: 'Percuma', tm_send: 'Hantar kepada host', tm_pick: 'Pilih masa dahulu',
  tm_pending: 'Permohonan {time} dihantar — menunggu host.', tm_pending_in: 'Sehingga host luluskan, check-in kekal mulai {std}.', tm_pending_out: 'Sehingga host luluskan, checkout kekal sebelum {std}.',
  tm_ok_in: 'Diluluskan: check-in mulai {time}', tm_ok_out: 'Diluluskan: checkout sebelum {time}', tm_no: '{time} tidak dapat diberi kali ini.',
  tm_fee_host: 'Caj lewat {fee} — ditambah di bahagian Bayaran.', tm_fee_platform: 'Caj lewat {fee} — host akan hantar melalui platform tempahan.',
  tm_via_platform: 'Caj lewat dibayar melalui platform tempahan anda; host akan hantar permintaan di sana.',
  tm_wa: 'Beritahu host di WhatsApp juga', tm_sent: 'Permohonan dihantar kepada host', tm_std_saved: 'Kembali ke masa biasa', tm_closed: 'Masa tidak boleh diubah lagi untuk penginapan ini.',
  code_lock: 'PIN anda dipaparkan di sini mulai {time}, apabila penginapan sudah sedia.', after_note: 'Penginapan anda sudah tamat, jadi panduan check-in dan kod akses telah ditutup. Refund deposit dan resit anda kekal di sini.',
  wz_back: 'Kembali', wz_jump: 'Lompat ke langkah', wz_next: 'Langkah seterusnya', wz_finish: 'Selesai', wz_again: 'Mula semula', wz_complete: 'Semua langkah selesai', wz_done: 'Semua langkah selesai — anda sudah sedia. Tekan Kembali jika perlu lihat semula.',
  qr_none: 'QR DuitNow belum tersedia untuk tempahan ini.', qr_none_bank: 'Sila guna Pindahan bank buat masa ini — tekan di atas.', qr_none_wa: 'Sila WhatsApp host untuk butiran bayaran.',
  pm_choose: 'Pilih cara bayaran', pm_qr: 'QR DuitNow', pm_bank: 'Pindahan bank', qr_scan: 'Imbas dengan aplikasi bank dan bayar', qr_tip: 'Tip: ambil tangkapan skrin QR ini, kemudian buka dari galeri “Scan QR” dalam aplikasi bank.',
  amount_now: 'Jumlah perlu dibayar', upload: 'Muat naik resit anda', file_tip: 'Tekan untuk pilih tangkapan skrin atau PDF', file_need: 'Sila pilih fail resit dahulu.',
  swipe: 'Leret gambar → tekan untuk besarkan', step_n: 'Langkah', stepof: 'Langkah {n} daripada {m}', vid_step: 'Tonton langkah ini dalam video', vid_full: 'Kurang faham? Tonton video penuh',
  vid_top: 'Tonton video penuh dulu:', vid_top_d: 'sekali sahaja, kemudian ikut langkah bergambar di bawah.', overview: 'Ringkasan',
  how_power: 'Kuasa — tetapan mana?', how_foods: 'Panduan memanaskan makanan', how_rules: 'Peraturan microwave — wajib', care_h: 'Sila jaga rumah', care_ex: 'Contoh sebenar — sila jangan tinggalkan rumah begini', charges_h: 'Caj kerosakan & penalti', rules_key: 'Paling penting', rules_all: 'Juga sila',
  must_title: 'Wajib buat sebelum keluar', must_sub: 'Semua ini diperiksa setiap kali. Yang tertinggal boleh dipotong daripada deposit.',
  refuse_title: 'Tempat buang sampah (Bilik Sampah)', refuse_vid: 'Tonton: jalan ke Bilik Sampah', full_list: 'Senarai checkout penuh',
});
Object.assign(TX.ms.ck, { rubbish: 'Sampah basah/makanan dan SEMUA sampah dibuang ke Bilik Sampah — tiada tong penuh', towels: 'Tuala terpakai dilipat atas meja ruang tamu (bukan dalam bilik air, tidak basah)', sheets: 'Cadar ditinggal atas katil; sebarang kotoran atau kerosakan sudah dilapor kepada host' });
// Arrival-day ("Today") card strings
Object.assign(TX.en, { tdy_e: 'Today · {date}', tdy_h: 'Arrival day — welcome!', tdy_p: 'Everything you need today, in order.',
  tdy_from: 'Check-in from {time}', tdy_in: 'in', tdy_open: 'You can check in now', tdy_eta: 'You said you arrive around {time}',
  tdy_s1: 'Get there', tdy_s2: 'Park', tdy_s2_p: 'Where to park and the way in.', tdy_s2_b: 'Parking guide',
  tdy_s3: 'Get in', tdy_s3_ok: 'Your codes are ready — follow the self check-in steps.', tdy_s3_b: 'Open self check-in', tdy_s3_wait: 'Your codes appear here {time}.',
  tdy_s3_need: 'Your codes appear here once the steps above are done.', tdy_s3_lock: 'Check-in guide', tdy_form: 'Overnight parking form ready — show it to the guard.',
  tdy_s4: 'Need help?', tdy_s4_p: 'Lost, early or late? Message your host.', tdy_wa: 'WhatsApp host' });
Object.assign(TX.ms, { tdy_e: 'Hari ini · {date}', tdy_h: 'Hari ketibaan — selamat datang!', tdy_p: 'Semua yang anda perlukan hari ini, ikut urutan.',
  tdy_from: 'Check-in dari {time}', tdy_in: 'dalam', tdy_open: 'Anda sudah boleh check-in', tdy_eta: 'Anggaran anda tiba sekitar {time}',
  tdy_s1: 'Pergi ke lokasi', tdy_s2: 'Parking', tdy_s2_p: 'Tempat parking dan jalan masuk.', tdy_s2_b: 'Panduan parking',
  tdy_s3: 'Masuk unit', tdy_s3_ok: 'Kod anda sudah sedia — ikut langkah self check-in.', tdy_s3_b: 'Buka self check-in', tdy_s3_wait: 'Kod anda dipaparkan di sini {time}.',
  tdy_s3_need: 'Kod dipaparkan di sini selepas langkah di atas selesai.', tdy_s3_lock: 'Panduan check-in', tdy_form: 'Borang parking overnight sedia — tunjuk kepada pengawal.',
  tdy_s4: 'Perlu bantuan?', tdy_s4_p: 'Sesat, awal atau lewat? Mesej host anda.', tdy_wa: 'WhatsApp host' });
const T = () => TX[lang];
// P1 — after checkout: done screen → rating → thanks; result sheets
const RVX = {
  en: { done_h: 'Checkout complete!', done_p: 'Thank you for staying at {p}, {n}. Safe travels! 🚗', d_stay: 'Stay', d_guests: 'Guests', d_dep: 'Deposit refund',
    d_dep_wait: 'waiting for the unit check', d_dep_tip: 'Usually within 24 hours. You will be notified.', d_dep_none: 'No deposit for this stay',
    rate_btn: '⭐ Rate your stay (15 sec)', later: 'Later', q: 'How was your stay?', scale: '1 = disappointed, 5 = excellent!',
    lab: ['', 'Very disappointed 😞', 'Not good 😔', 'Okay 🙂', 'Good 😊', 'Excellent! 😍'], best: 'What did you like most?', fixq: 'What can we improve?',
    tg: { clean: '✨ Clean', comfy: '🛋️ Comfy', wifi: '📶 Fast Wi-Fi', checkin: '🔑 Easy check-in', host: '💬 Quick replies', location: '📍 Location', value: '💰 Good value',
      cleanliness: '🧹 Cleanliness', bathroom: '🚿 Bathroom', noise: '🔊 Noise', wifi_fix: '📶 Wi-Fi', parking: '🅿️ Parking', aircond: '❄️ Aircond', instructions: '📖 Unclear instructions' },
    cm: 'Anything else? (optional)', consent: 'You may show my review on the SafeHauss site (short name only, e.g. “{s}”)',
    low_note: 'Your host will read this and contact you. Thank you for telling us.', send: 'Send rating', skip: 'Skip', star_need: 'Tap a star first',
    thx_h: 'Thank you, {n}!', thx_p: 'Your rating helps us do better.', past: 'Past stay', receipt: '🧾 Receipts', again: '🔁 Book again', close: 'Close',
    dep_proc: 'Deposit refund: being processed — we will tell you when it is transferred.', dep_done: 'Deposit refund: transferred ✓',
    share: 'Enjoyed your stay? Share it on {x} 🌐', past_rate: '⭐ Rate your stay', your_rating: 'Your rating', edit: 'Change',
    ok: 'OK', retry: 'Try again', wa: 'WhatsApp host', fail_h: 'Could not send',
    proof_h: 'Payment proof sent', proof_p: 'Your host will check the bank credit. You will see it here once confirmed.',
    rf_h: 'Refund details sent', rf_p: 'Your host will check them before transferring your deposit.',
    arr_h: 'Arrival details saved', arr_p: 'Thank you! Your host now knows when and how you are arriving.',
    ci_h: 'Check-in in 3 steps', ci_s: 'Only what you need at the door.', ci_go: 'Start check-in', ci_done: 'Done ✓',
    ci1t: 'Your keys', ci1: 'Access codes & card', ci1s: 'Codes open on check-in day.',
    ci2t: 'QR & parking', ci2: 'Enter & park', ci2s: 'Show the form at the guard house, park at VISITOR.',
    ci2kt: 'Overview', ci2k: 'Before you go up', ci2ks: 'A quick look at the way in.',
    ci3t: 'To the unit', ci3: 'Follow these steps', ci3s: 'From the car park to your door. Tap a photo to zoom.',
    kc_h: 'Your access card', kc_in: 'The mailbox has 3 cards. Take ONLY the card labelled {card}, with its keys. Leave {others} inside.', kc_out: 'Put the {card} card and ALL its keys back in the mailbox.',
    kc_yours: '← your card', kc_mbx: 'Your mailbox', kc_mbx_none: 'Same number as your unit (Tower A · Level 10)',
    kc_s1: 'Open mailbox {mb} with the PIN above.', kc_s1n: 'Open your mailbox with the PIN above.', kc_s2: 'Inside the box there are 3 cards. Choose THIS card:',
    kc_take: 'TAKE', kc_leave: 'Do not take', kc_s3: 'Take ONE card only, with its keys. Do not take two. Close the mailbox again.', kc_mb: 'Open the mailbox', kc_cd: 'Which card to take',
    ci_ready: 'ready', ci_k1: 'Carry the card: Parking L5, L8, Facilities L6, Rooftop L27', ci_k2: 'Always lock the door', ci_k3: 'Checkout: car down first (L5 → L1), then card to the Block B mailbox', ci_k4: 'Watch children at the pool & playground', ci_full: 'Read the full poster', ci_rd: 'Read more', ci_gn: 'Next photo', ci_gall: 'All steps seen', ci_att: 'ATTENTION · read before you go up', ci_xv: 'Watch: after taking the key from the Block B mailbox, move your car from Visitor parking to Resident parking Level 5', ci_zoom: 'Tap: step-by-step photos', tut_h: 'Watch first', tut_steps: 'Photo steps', tut_more: 'More videos', wz_photo: 'Entrance to look for', ci_later: 'opens on check-in day', ci_steps: '{n} photo steps', ci_vid: 'Watch the full video', ci_more: 'Access card = your key (read)',
    wz_step: 'Step {n} of {m}', wz_next: 'Next', wz_back: 'Back', wz_need: 'Please complete this step first',
    aq1t: 'Your car', aq1: 'Which car are you bringing?', aq1s: 'For the guard house. You can change it later.',
    aq2t: 'Map & directions', aq2: 'How to get here', aq2s: 'Save it now, open it when you drive.',
    aq3t: 'QR & house rules', aq3: 'Before you arrive', aq3s: 'Your overnight parking form appears here, then agree to the house rules.',
    kq1t: 'Directions', kq2t: 'Arrival time', kq2: 'When will you arrive?', kq2s: 'So your host knows when to expect you.', kq3t: 'House rules', kq3: 'House rules', kq3s: 'Please read and agree before you arrive.',
    pq1t: 'Amount', pq2t: 'How to pay', pq3t: 'Upload receipt',
    wz_guard: 'At the guard house', wz_guard_s: 'Show your visitor QR / give the guest name', wz_park_s: 'Follow the parking guide in the app', aq3q: 'QR to enter', aq3qs: 'Appears here once your host adds it.', wz_key_t: 'Remember: access card', wz_key_s: 'Collect it from the mailbox. Keep it with you for your whole stay.',
    tr: ['Booked', 'Arrival', 'Paid', 'Check-in', 'Checkout'], my_h: '📌 My info (tap to read again)',
    my_car: 'Car', my_nocar: 'No car', my_map: 'Map & directions', my_qr: 'Visitor QR / parking', my_qr_ok: 'ready', my_qr_wait: 'waiting', my_pay: 'Payment & receipts', my_paid: 'fully paid', my_due: '{rm} to pay', my_codes: 'Access codes', my_rules: 'House rules', my_todo: 'not yet',
    kb_h: 'Carry your access card everywhere', kb_p: 'Without it the lifts and facilities cannot be used',
    ap_tag: 'SAFEHAUSS KAJANG 2 · MUST READ', ap_h: 'Access card = your key 💳', ap_sub: 'For a smooth stay',
    ap1: 'Carry your access card everywhere', ap1_p: 'Without the card you cannot go up or down to:', ap_floors: ['Car park Level 5', 'Level 8', 'Facilities L6', 'Rooftop L27'],
    ap2: 'Always lock the door', ap2_p: 'Every time you go out and before you sleep.',
    ap3: 'Checkout: car goes down FIRST', ap3_p1: 'Tap the card and drive down from Level 5 → Level 1', ap3_p2: 'Only then put the card in the Block B mailbox',
    ap4: 'Watch your children at the pool & playground', ap4_p: 'Never leave children unattended. Any incident is your own responsibility.',
    ap_foot: 'Lost the card? WhatsApp the host right away · Thank you for caring for our home 🤍',
    rp_h: 'House rules 🏡', rp_sub: 'Short and easy to follow. Thank you!', rg_no: '🚫 NOT ALLOWED', rg_time: '🕒 TIME & GUESTS', rg_care: '🧹 LOOK AFTER THE HOME', rg_safe: '🛡️ SAFETY',
    kco_h: 'Card & car — follow this order 👇', kco_p: 'Kajang 2: the access card is needed to drive the car down. Keep it until step 3.',
    kco1: 'Pack, take your things & lock the door', kco1_p: 'Lights, aircond and TV off. Make sure the main door is locked.',
    kco2: 'Drive your car down from the car park', kco2_p: 'Tap your access card to go down.', kco2_tag: '💳 Access card REQUIRED', lv5: 'Level 5', lv1: 'Level 1',
    kco3: 'Put the card in the Block B mailbox', kco3_p: 'Only after your car is down at Level 1.',
    kco_warn: 'Do not put the card in the mailbox before your car is at Level 1', kco_warn_p: 'Without the card the car cannot come down from Level 5.',
    kck_car: 'My car is down at Level 1', kck_key: 'Access card is in the Block B mailbox', kco_s: 'Card & car',
    pc_wait: 'Your payment proof ({rm}) is with your host to check. You will see the result here.', pc_bad: 'Your payment proof needs another look — please check Payment.', pc_left: '{rm} still to pay', cf_ref: 'Booking code', cf_in: 'Check-in', cf_left: 'Arriving', cf_days: 'in {n} days', cf_tom: 'tomorrow', cf_today: 'today',
    conf_h: 'Booking confirmed!', conf_p1: 'Payment received — thank you!', conf_p: 'Payment received — you are all set. Explore the home and read the check-in guide any time before you arrive.', help_btn: 'Need help?',
    upd_h: 'Updates', upd_next: 'Next', upd_all: 'See all updates',
    ev: { INV: '🧾 Invoice issued', OR: '✅ Payment confirmed — receipt ready', DR: '🛡️ Deposit received', PC: '✅ Payment confirmed', RF: '💸 Deposit refund transferred', DS: '📄 Deposit settlement ready', CN: '🧾 Credit note issued',
      proof: '📤 You sent a payment proof ({rm})', proof_ok: '📤 Payment proof sent ({rm}) · accepted', proof_bad: '📤 Payment proof sent ({rm}) · needs attention ⚠️', codes: '🔑 Access codes ready', codes_at: '🔑 Access codes open {d}', out: '🧳 You checked out', rated: '⭐ You rated your stay {s}' },
    pc_total: 'Total', pc_paid: 'Paid', pc_due: 'To pay now', pc_done: 'Fully paid ✓',
    swipe: 'SWIPE TO CHECK OUT', swipe_hint: 'Slide the button to the right to send (or press Enter).' },
  ms: { done_h: 'Checkout selesai!', done_p: 'Terima kasih menginap di {p}, {n}. Selamat jalan! 🚗', d_stay: 'Penginapan', d_guests: 'Tetamu', d_dep: 'Refund deposit',
    d_dep_wait: 'menunggu pemeriksaan unit', d_dep_tip: 'Biasanya dalam 24 jam. Anda akan dapat notis.', d_dep_none: 'Tiada deposit untuk penginapan ini',
    rate_btn: '⭐ Beri rating (15 saat)', later: 'Nanti dulu', q: 'Macam mana penginapan anda?', scale: '1 = kecewa, 5 = terbaik!',
    lab: ['', 'Sangat kecewa 😞', 'Maaf, kurang memuaskan 😔', 'Okay 🙂', 'Bagus 😊', 'Terbaik! 😍'], best: 'Apa yang paling best?', fixq: 'Apa yang boleh kami perbaiki?',
    tg: { clean: '✨ Bersih', comfy: '🛋️ Selesa', wifi: '📶 Wi-Fi laju', checkin: '🔑 Check-in mudah', host: '💬 Host cepat balas', location: '📍 Lokasi', value: '💰 Berbaloi',
      cleanliness: '🧹 Kebersihan', bathroom: '🚿 Bilik air', noise: '🔊 Bising', wifi_fix: '📶 Wi-Fi', parking: '🅿️ Parking', aircond: '❄️ Aircond', instructions: '📖 Arahan kurang jelas' },
    cm: 'Ada lagi? (pilihan)', consent: 'Boleh guna ulasan saya di laman SafeHauss (nama pendek sahaja, cth. “{s}”)',
    low_note: 'Host akan baca dan hubungi anda. Terima kasih kerana beritahu kami.', send: 'Hantar rating', skip: 'Langkau', star_need: 'Tekan bintang dahulu',
    thx_h: 'Terima kasih, {n}!', thx_p: 'Rating anda membantu kami jadi lebih baik.', past: 'Penginapan lepas', receipt: '🧾 Resit', again: '🔁 Tempah lagi', close: 'Tutup',
    dep_proc: 'Refund deposit: sedang diproses — kami maklumkan bila dipindahkan.', dep_done: 'Refund deposit: sudah dipindahkan ✓',
    share: 'Suka penginapan ini? Kongsi di {x} 🌐', past_rate: '⭐ Beri rating', your_rating: 'Rating anda', edit: 'Ubah',
    ok: 'OK', retry: 'Cuba lagi', wa: 'WhatsApp host', fail_h: 'Tidak dapat dihantar',
    proof_h: 'Bukti bayaran dihantar', proof_p: 'Host akan semak penerimaan bank. Anda akan nampak di sini bila disahkan.',
    rf_h: 'Butiran refund dihantar', rf_p: 'Host akan semak sebelum memindahkan deposit anda.',
    arr_h: 'Butiran ketibaan disimpan', arr_p: 'Terima kasih! Host kini tahu bila dan bagaimana anda datang.',
    ci_h: 'Check-in dalam 3 langkah', ci_s: 'Hanya yang perlu di pintu.', ci_go: 'Mula check-in', ci_done: 'Selesai ✓',
    ci1t: 'Kunci anda', ci1: 'Kod akses & kad', ci1s: 'Kod dibuka pada hari check-in.',
    ci2t: 'QR & parking', ci2: 'Masuk & parking', ci2s: 'Tunjuk borang di pondok pengawal, parking di VISITOR.',
    ci2kt: 'Ringkasan', ci2k: 'Sebelum naik', ci2ks: 'Gambaran ringkas jalan masuk.',
    ci3t: 'Ke unit', ci3: 'Ikut langkah ini', ci3s: 'Dari parking ke pintu rumah. Tekan gambar untuk besarkan.',
    kc_h: 'Kad akses anda', kc_in: 'Dalam mailbox ada 3 kad. Ambil kad berlabel {card} SAHAJA, berserta kuncinya. Tinggalkan {others} di dalam.', kc_out: 'Masukkan semula kad {card} dan SEMUA kuncinya ke dalam mailbox.',
    kc_yours: '← kad anda', kc_mbx: 'Mailbox anda', kc_mbx_none: 'Nombor sama dengan nombor unit anda (Tower A · Tingkat 10)',
    kc_s1: 'Buka mailbox {mb} dengan PIN di atas.', kc_s1n: 'Buka mailbox anda dengan PIN di atas.', kc_s2: 'Dalam kotak ada 3 kad. Sila pilih kad INI:',
    kc_take: 'AMBIL', kc_leave: 'Jangan ambil', kc_s3: 'Ambil SATU kad sahaja, berserta kuncinya. Jangan ambil dua. Tutup semula mailbox.', kc_mb: 'Cara buka mailbox', kc_cd: 'Kad mana perlu diambil',
    ci_ready: 'sedia', ci_k1: 'Bawa kad: Parking Tingkat 5, 8, Fasiliti L6, Rooftop L27', ci_k2: 'Sentiasa kunci pintu', ci_k3: 'Checkout: kereta turun dulu (Tingkat 5 → 1), baru kad ke peti surat Blok B', ci_k4: 'Awasi anak di kolam & taman permainan', ci_full: 'Baca poster penuh', ci_rd: 'Baca lagi', ci_gn: 'Gambar seterusnya', ci_gall: 'Semua langkah dilihat', ci_att: 'PERHATIAN · baca sebelum naik', ci_xv: 'Tonton: selepas ambil kunci di peti surat Blok B, alih kereta dari parking Visitor ke parking Resident Tingkat 5', ci_zoom: 'Tekan: gambar langkah demi langkah', tut_h: 'Tonton dulu', tut_steps: 'Langkah bergambar', tut_more: 'Video lain', wz_photo: 'Pintu masuk yang dicari', ci_later: 'dibuka pada hari check-in', ci_steps: '{n} langkah bergambar', ci_vid: 'Tonton video penuh', ci_more: 'Kad akses = kunci anda (baca)',
    wz_step: 'Langkah {n} daripada {m}', wz_next: 'Seterusnya', wz_back: 'Balik', wz_need: 'Sila lengkapkan langkah ini dahulu',
    aq1t: 'Kereta anda', aq1: 'Kereta yang anda bawa?', aq1s: 'Untuk pondok pengawal. Boleh ubah kemudian.',
    aq2t: 'Peta & arah', aq2: 'Cara ke rumah', aq2s: 'Simpan sekarang, buka bila memandu.',
    aq3t: 'QR & peraturan', aq3: 'Sebelum anda tiba', aq3s: 'Borang parking bermalam anda muncul di sini, kemudian setuju peraturan rumah.',
    kq1t: 'Arah', kq2t: 'Masa tiba', kq2: 'Bila anda sampai?', kq2s: 'Supaya host tahu bila menjangka anda.', kq3t: 'Peraturan', kq3: 'Peraturan rumah', kq3s: 'Sila baca dan setuju sebelum tiba.',
    pq1t: 'Jumlah', pq2t: 'Cara bayar', pq3t: 'Muat naik resit',
    wz_guard: 'Di pondok pengawal', wz_guard_s: 'Tunjuk QR pelawat / sebut nama tetamu', wz_park_s: 'Ikut panduan parking dalam app', aq3q: 'QR untuk masuk', aq3qs: 'Muncul di sini bila host sudah letak.', wz_key_t: 'Ingat: kad akses', wz_key_s: 'Ambil dari peti surat. Simpan bersama anda sepanjang menginap.',
    tr: ['Tempah', 'Ketibaan', 'Bayar', 'Check-in', 'Checkout'], my_h: '📌 Info saya (tekan untuk baca semula)',
    my_car: 'Kereta', my_nocar: 'Tiada kereta', my_map: 'Peta & arah', my_qr: 'QR pelawat / parking', my_qr_ok: 'sedia', my_qr_wait: 'menunggu', my_pay: 'Bayaran & resit', my_paid: 'dibayar penuh', my_due: '{rm} perlu dibayar', my_codes: 'Kod akses', my_rules: 'Peraturan rumah', my_todo: 'belum',
    kb_h: 'Bawa kad akses ke mana-mana', kb_p: 'Tanpa kad, lif dan fasiliti tidak boleh diguna',
    ap_tag: 'SAFEHAUSS KAJANG 2 · WAJIB BACA', ap_h: 'Kad akses = kunci anda 💳', ap_sub: 'Untuk penginapan yang lancar',
    ap1: 'Bawa kad akses ke mana-mana', ap1_p: 'Tanpa kad, anda tidak dapat naik atau turun:', ap_floors: ['Parking Tingkat 5', 'Tingkat 8', 'Fasiliti L6', 'Rooftop L27'],
    ap2: 'Sentiasa kunci pintu', ap2_p: 'Setiap kali keluar rumah dan sebelum tidur.',
    ap3: 'Checkout: kereta turun DULU', ap3_p1: 'Imbas kad, turunkan kereta dari Tingkat 5 → Tingkat 1', ap3_p2: 'Baru letak kad dalam peti surat Blok B',
    ap4: 'Awasi anak di kolam & taman permainan', ap4_p: 'Jangan tinggalkan kanak-kanak tanpa pengawasan. Sebarang kejadian adalah tanggungjawab sendiri.',
    ap_foot: 'Kad hilang? WhatsApp host segera · Terima kasih kerana menjaga rumah kami 🤍',
    rp_h: 'Peraturan rumah 🏡', rp_sub: 'Ringkas, mudah diikut. Terima kasih!', rg_no: '🚫 DILARANG', rg_time: '🕒 MASA & TETAMU', rg_care: '🧹 JAGA RUMAH', rg_safe: '🛡️ KESELAMATAN',
    kco_h: 'Kad & kereta — ikut urutan ini 👇', kco_p: 'Kajang 2: kad akses diperlukan untuk turunkan kereta. Simpan kad sehingga langkah 3.',
    kco1: 'Kemas, bawa barang & kunci pintu', kco1_p: 'Tutup lampu, aircond & TV. Pastikan pintu utama berkunci.',
    kco2: 'Turunkan kereta dari parking', kco2_p: 'Imbas kad akses untuk turun.', kco2_tag: '💳 WAJIB guna kad akses', lv5: 'Tingkat 5', lv1: 'Tingkat 1',
    kco3: 'Letak kad dalam peti surat Blok B', kco3_p: 'Hanya selepas kereta sudah di Tingkat 1.',
    kco_warn: 'Jangan letak kad dalam peti surat sebelum kereta di Tingkat 1', kco_warn_p: 'Tanpa kad, kereta tidak dapat turun dari Tingkat 5.',
    kck_car: 'Kereta sudah di Tingkat 1', kck_key: 'Kad akses dalam peti surat Blok B', kco_s: 'Kad & kereta',
    pc_wait: 'Bukti bayaran anda ({rm}) sedang disemak host. Keputusan akan dipaparkan di sini.', pc_bad: 'Bukti bayaran anda perlu disemak semula — sila lihat Bayaran.', pc_left: '{rm} masih perlu dibayar', cf_ref: 'Kod tempahan', cf_in: 'Daftar masuk', cf_left: 'Ketibaan', cf_days: 'lagi {n} hari', cf_tom: 'esok', cf_today: 'hari ini',
    conf_h: 'Tempahan disahkan!', conf_p1: 'Bayaran diterima — terima kasih!', conf_p: 'Bayaran diterima — semua sudah siap. Terokai rumah dan baca panduan check-in bila-bila masa sebelum tiba.', help_btn: 'Perlu bantuan?',
    upd_h: 'Kemas kini', upd_next: 'Seterusnya', upd_all: 'Lihat semua kemas kini',
    ev: { INV: '🧾 Invois dikeluarkan', OR: '✅ Bayaran disahkan — resit sedia', DR: '🛡️ Deposit diterima', PC: '✅ Bayaran disahkan', RF: '💸 Refund deposit dipindahkan', DS: '📄 Penyata deposit sedia', CN: '🧾 Nota kredit dikeluarkan',
      proof: '📤 Anda hantar bukti bayaran ({rm})', proof_ok: '📤 Bukti bayaran dihantar ({rm}) · diterima', proof_bad: '📤 Bukti bayaran dihantar ({rm}) · perlu tindakan ⚠️', codes: '🔑 Kod akses sedia', codes_at: '🔑 Kod akses dibuka {d}', out: '🧳 Anda sudah checkout', rated: '⭐ Anda beri rating {s}' },
    pc_total: 'Jumlah', pc_paid: 'Dibayar', pc_due: 'Perlu dibayar', pc_done: 'Dibayar penuh ✓',
    swipe: 'LERET UNTUK CHECKOUT', swipe_hint: 'Leret butang ke kanan untuk hantar (atau tekan Enter).' },
};
const RT = () => RVX[lang];
const GOODT = ['clean', 'comfy', 'wifi', 'checkin', 'host', 'location', 'value'], FIXT = ['cleanliness', 'bathroom', 'noise', 'wifi_fix', 'parking', 'aircond', 'instructions'];
const shortName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length ? p[0] + (p[1] ? ' ' + p[1][0].toUpperCase() + '.' : '') : 'Guest'; };
const waLink = (msg) => V.host_whatsapp ? `https://wa.me/${V.host_whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}` : null;
const thumb = () => { const p = (V.gallery && V.gallery.photos || [])[0]; return p ? p.thumb : (V.content && V.content.hero) || ''; };
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

// Full-screen layer for the after-checkout flow (its own focus, Escape closes).
function flowLayer() {
  let el = document.getElementById('flow');
  if (el) return el;
  el = document.createElement('div'); el.id = 'flow'; el.className = 'flow'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  const key = (e) => { if (e.key === 'Escape') closeFlow(); };
  el._key = key; document.addEventListener('keydown', key); document.body.appendChild(el); document.body.classList.add('flow-open');
  return el;
}
function closeFlow() { const el = document.getElementById('flow'); if (!el) return; document.removeEventListener('keydown', el._key); el.remove(); document.body.classList.remove('flow-open'); render(); }
function depLine() {
  const r = V.refund, t = RT();
  if (!r || !r.received_sen) return t.d_dep_none;
  return r.status === 'transferred' ? t.dep_done : `${rm(r.received_sen)} · ${t.d_dep_wait}`;
}
function flowDone() {
  closeFocus(); const t = RT(), b = V.booking, n = SH.nights(b.checkin_date, b.checkout_date), el = flowLayer();
  el.innerHTML = `<div class="fl-in"><div class="confetti" aria-hidden="true">${'<i></i>'.repeat(10)}</div>
    <div class="fl-body center"><div class="tick-big" aria-hidden="true"><b>✓</b></div><h2 id="fl-h">${esc(t.done_h)}</h2>
    <p class="muted">${esc(t.done_p.replace('{p}', b.property).replace('{n}', SH.first ? SH.first(b.guest_name) : b.guest_name.split(' ')[0]))}</p>
    <div class="fl-sum"><div><small>${esc(t.d_stay)}</small><b>${n} ${esc(n > 1 ? T().nights : T().night)}</b></div><div><small>${esc(t.d_guests)}</small><b>${b.pax}</b></div>
      <div class="w"><small>${esc(t.d_dep)}</small><b>${esc(depLine())}</b>${V.refund && V.refund.received_sen && V.refund.status !== 'transferred' ? `<span class="small muted">${esc(t.d_dep_tip)}</span>` : ''}</div></div></div>
    <div class="fl-foot">${V.review && V.review.open ? `<button class="btn btn-primary btn-block" data-fl="rate">${esc(t.rate_btn)}</button><button class="btn btn-link btn-block" data-fl="close">${esc(t.later)}</button>`
      : `<button class="btn btn-primary btn-block" data-fl="close">${esc(t.close)}</button>`}</div></div>`;
  el.setAttribute('aria-labelledby', 'fl-h'); wireFlow(el); el.querySelector('.fl-foot .btn').focus();
}
function flowRate() {
  const t = RT(), b = V.booking, el = flowLayer(), mine = V.review && V.review.mine;
  let sel = mine ? mine.stars : 0; const tags = new Set(mine ? mine.tags : []);
  const draw = () => {
    const good = sel >= 4, list = good ? GOODT : FIXT;
    el.innerHTML = `<form class="fl-in" id="rvform" novalidate><div class="fl-body"><div class="card rv-card">
      <div class="rv-hd">${thumb() ? `<img src="${esc(thumb())}" alt="" width="54" height="54">` : ''}<div><b>${esc(b.property)} · ${esc(b.unit)}</b><span>${esc(dfmt(b.checkin_date))} – ${esc(dfmt(b.checkout_date))} · ${esc(b.ref)}</span></div></div>
      <h2 class="rv-q" id="fl-h">${esc(t.q)}</h2><p class="small muted center">${esc(t.scale)}</p>
      <div class="rv-stars" role="radiogroup" aria-label="${esc(t.q)}">${[1, 2, 3, 4, 5].map(i => `<button type="button" role="radio" aria-checked="${sel === i}" aria-label="${i} / 5" data-star="${i}" class="${i <= sel ? 'on' : ''}">★</button>`).join('')}</div>
      ${sel ? `<p class="rv-lab ${good ? '' : 'low'}">${esc(t.lab[sel])}</p><p class="rv-sub">${esc(good ? t.best : t.fixq)}</p>
        <div class="rv-chips">${list.map(k => `<button type="button" class="rv-chip ${tags.has(k) ? (good ? 'on' : 'onl') : ''}" aria-pressed="${tags.has(k)}" data-tag="${k}">${esc(t.tg[k])}</button>`).join('')}</div>
        <label class="f">${esc(t.cm)}<textarea name="comment" rows="2" maxlength="600">${esc(el._cm != null ? el._cm : (mine ? mine.comment : ''))}</textarea></label>
        ${good ? `<label class="check"><input type="checkbox" name="consent" ${(el._cs != null ? el._cs : (mine && mine.consent)) ? 'checked' : ''}> <span>${esc(t.consent.replace('{s}', shortName(b.guest_name)))}</span></label>`
          : `<div class="note warn small">${esc(t.low_note)}</div>`}` : ''}
      <div class="err hidden" id="rverr" role="alert"></div></div></div>
      <div class="fl-foot"><button class="btn btn-primary btn-block" type="submit">${esc(t.send)}</button><button type="button" class="btn btn-link btn-block" data-fl="close">${esc(t.skip)}</button></div></form>`;
    el.setAttribute('aria-labelledby', 'fl-h'); wireFlow(el);
    const f = el.querySelector('#rvform');
    const keep = () => { el._cm = f.elements.comment ? f.elements.comment.value : el._cm; el._cs = f.elements.consent ? f.elements.consent.checked : el._cs; };
    f.querySelectorAll('[data-star]').forEach(s => s.onclick = () => { keep(); const v = Number(s.dataset.star); if ((v >= 4) !== (sel >= 4)) tags.clear(); sel = v; draw(); el.querySelector(`[data-star="${v}"]`).focus(); });
    f.querySelectorAll('[data-tag]').forEach(c => c.onclick = () => { keep(); tags.has(c.dataset.tag) ? tags.delete(c.dataset.tag) : tags.add(c.dataset.tag); draw(); el.querySelector(`[data-tag="${c.dataset.tag}"]`).focus(); });
    f.onsubmit = (ev) => { ev.preventDefault(); const e = f.querySelector('#rverr'); e.classList.add('hidden');
      if (!sel) { e.textContent = t.star_need; e.classList.remove('hidden'); return; }
      busy(f.querySelector('[type=submit]'), async () => {
        try { V = await api('POST', gurl('review'), { stars: sel, tags: [...tags].filter(k => (sel >= 4 ? GOODT : FIXT).includes(k)), comment: f.elements.comment ? f.elements.comment.value : '', consent: !!(f.elements.consent && f.elements.consent.checked) }); flowThanks(); }
        catch (er) { e.textContent = er.message; e.classList.remove('hidden'); }
      }); };
  };
  el._cm = null; el._cs = null; draw(); (el.querySelector('[data-star].on') || el.querySelector('[data-star]')).focus();
}
function pastCardHtml(inFlow) {
  const t = RT(), b = V.booking, mine = V.review && V.review.mine;
  const again = waLink(window.SHWA.guestRebook({ name: b.guest_name, ref: b.ref, property_id: b.property_id, property: b.property }, lang));
  return `<div class="card past-card">${thumb() ? `<img src="${esc(thumb())}" alt="${esc(b.property)}" width="640" height="360" loading="lazy">` : ''}
    <div class="row between"><b class="pc-name">${esc(b.property)}</b>${mine ? `<span class="pc-stars" aria-label="${mine.stars} / 5">${stars(mine.stars)}</span>` : ''}</div>
    <p class="small muted">${esc(dfmt(b.checkin_date))} – ${esc(dfmt(b.checkout_date))} · ${b.pax} ${esc(T().guests.toLowerCase())} · ${esc(t.past)}</p>
    ${!inFlow && V.review && V.review.open ? `<button type="button" class="btn btn-primary btn-block" data-fl-open="rate">${esc(mine ? `${t.your_rating}: ${stars(mine.stars)} · ${t.edit}` : t.past_rate)}</button>` : ''}
    <div class="pc-btns"><button type="button" class="btn btn-line" data-fl-receipt>${esc(t.receipt)}</button>${again ? `<a class="btn btn-wa" href="${esc(again)}" target="_blank" rel="noopener noreferrer">${esc(t.again)}</a>` : ''}</div></div>`;
}
function flowThanks() {
  const t = RT(), b = V.booking, el = flowLayer(), r = V.refund;
  const share = V.content && V.content.review_link ? `<p class="small muted center">${esc(t.share.replace('{x}', V.content.review_link.label || 'Google'))} <a href="${esc(V.content.review_link.url)}" target="_blank" rel="noopener noreferrer">↗</a></p>` : '';
  el.innerHTML = `<div class="fl-in"><div class="fl-body"><div class="center thx-ic" aria-hidden="true">🙏</div><h2 class="center" id="fl-h">${esc(t.thx_h.replace('{n}', b.guest_name.split(' ')[0]))}</h2>
    <p class="small muted center">${esc(t.thx_p)}</p>${pastCardHtml(true)}
    ${r && r.received_sen ? `<div class="note ${r.status === 'transferred' ? 'ok' : 'info'} small">💸 ${esc(r.status === 'transferred' ? t.dep_done : t.dep_proc)}</div>` : ''}${share}</div>
    <div class="fl-foot"><button class="btn btn-soft btn-block" data-fl="close">${esc(t.close)}</button></div></div>`;
  el.setAttribute('aria-labelledby', 'fl-h'); wireFlow(el); el.querySelector('#fl-h').setAttribute('tabindex', '-1'); el.querySelector('#fl-h').focus();
}
function wireFlow(el) {
  el.querySelectorAll('[data-fl]').forEach(x => x.onclick = () => x.dataset.fl === 'rate' ? flowRate() : closeFlow());
  el.querySelectorAll('[data-fl-receipt]').forEach(x => x.onclick = () => { closeFlow(); showSec('pay'); });
}
// Result sheet: ✓ success (one button) or ✕ failure (Try again + WhatsApp host).
function resultSheet(o) {
  const t = RT(), b = V.booking, bg = document.createElement('div'); bg.className = 'sheet-bg';
  const wa = waLink(window.SHWA.guestHello({ name: b.guest_name, ref: b.ref, property_id: b.property_id, property: b.property }, lang));
  bg.innerHTML = o.ok ? `<div class="res-pop" role="alertdialog" aria-modal="true" aria-labelledby="res-h" aria-describedby="res-p"><div class="tick-big sm" aria-hidden="true"><b>✓</b></div>
      <h2 id="res-h">${esc(o.title)}</h2><p id="res-p" class="small muted">${esc(o.text)}</p><button class="btn btn-primary btn-block" data-res="ok">${esc(t.ok)}</button></div>`
    : `<div class="sheet res-sheet" role="alertdialog" aria-modal="true" aria-labelledby="res-h" aria-describedby="res-p"><div class="row res-row"><div class="tick-big sm bad" aria-hidden="true"><b>✕</b></div>
      <div class="grow"><h2 id="res-h">${esc(o.title || t.fail_h)}</h2><p id="res-p" class="small muted">${esc(o.text)}</p></div></div>
      <div class="pc-btns">${wa ? `<a class="btn btn-line" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">${esc(t.wa)}</a>` : ''}<button class="btn btn-primary" data-res="retry">${esc(t.retry)}</button></div></div>`;
  const last = document.activeElement;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); last && last.focus && last.focus(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  bg.querySelectorAll('[data-res]').forEach(x => x.onclick = () => { close(); if (x.dataset.res === 'retry' && o.retry) o.retry(); if (x.dataset.res === 'ok') closeFocus(); });
  bg.addEventListener('click', e => { if (e.target === bg) close(); });
  document.addEventListener('keydown', key); document.body.appendChild(bg); bg.querySelector('[data-res]').focus();
}
// ---------- P3: trip tracker, "my info", access card band and posters ----------
const isKj = () => V.booking.property_id === 'kajang2';
function trackSteps() {
  const b = V.booking, p = V.payment, g = b.status.guest;
  // same order as the next-step card: arrival details first, then payment
  return [true, !!V.arrival && !!b.rules_agreed, !p.due_sen, g === 'checked_in' || g === 'checked_out', g === 'checked_out'];
}
function trackerHtml() {
  if (['cancelled', 'closed'].includes(V.next_action)) return '';
  const t = RT(), st = trackSteps(), cur = st.indexOf(false);
  const dot = (i) => `<u class="${st[i] ? 'd' : i === cur ? 'c' : ''}" aria-hidden="true">${st[i] ? '✓' : i + 1}</u>`;
  return `<div class="trk" role="img" aria-label="${esc(t.tr.map((x, i) => `${x}${st[i] ? ' ✓' : ''}`).join(', '))}"><div class="trk-l">${t.tr.map((_, i) => dot(i) + (i < 4 ? `<i class="${st[i + 1] || (st[i] && i + 1 === cur) ? 'd' : ''}"></i>` : '')).join('')}</div>
    <div class="trk-t">${t.tr.map((x, i) => `<span class="${i === cur ? 'c' : ''}">${esc(x)}</span>`).join('')}</div></div>`;
}
// Charge names are stored in English; show them in the guest's language.
function chgName(l) { const t = T(); return l.kind === 'accommodation' || l.description === 'Accommodation' ? t.chg_acc : l.kind === 'deposit' || l.description === 'Refundable security deposit' ? t.chg_dep : l.description; }
function myInfoHtml() {
  const b = V.booking, t = RT(), p = V.payment, a = V.arrival, ac = V.access || {};
  if (b.status.booking !== 'confirmed' || b.status.guest === 'checked_out') return '';
  const row = (ic, label, val, go, ok) => `<button type="button" class="my-r" data-go="${go}"><span class="my-i" aria-hidden="true">${ic}</span><span class="my-t"><b>${esc(label)}</b>${val ? ` · ${esc(val)}` : ''}</span><span class="my-s ${ok ? 'ok' : ''}" aria-hidden="true">${ok ? '✓ ' : ''}›</span></button>`;
  const car = a ? ((a.vehicles || [])[0] || {}).plate || (a.transport === 'car' ? '' : t.my_nocar) : t.my_todo;
  let h = '';
  if (isKj()) h += row('🚗', t.my_car, car, 'arrival', !!a);
  h += row('🗺️', t.my_map, 'Waze / Google Maps', isKj() ? 'loc' : 'arrival', false);
  const started = SH.todayMyt() >= b.checkin_date;
  if (V.visitor_qr && b.status.guest !== 'checked_in' && SH.todayMyt() < b.checkout_date) h += row('🅿️', t.my_qr, V.visitor_qr.available ? t.my_qr_ok : t.my_qr_wait, 'in', V.visitor_qr.available);
  if (p.total_sen > 0) h += row('💳', t.my_pay, p.due_sen ? t.my_due.replace('{rm}', rm(p.due_sen)) : t.my_paid, 'pay', !p.due_sen);
  h += row('🔑', t.my_codes, '', 'in', ac.status === 'released');
  h += row('📋', t.my_rules, '', 'rules', !!b.rules_agreed);
  return `<div class="secs"><div class="my"><h3>${esc(t.my_h)}</h3>${h}</div>${isKj() && started ? keyBandHtml() : ''}</div>`;
}
function keyBandHtml() { const t = RT(); return `<div class="keyb"><span class="kb-i" aria-hidden="true">💳</span><div><b>${esc(t.kb_h)}</b><span>${esc(t.kb_p)}</span></div></div>`; }
function accessPosterHtml() {
  if (!isKj()) return '';
  const t = RT();
  const rule = (ic, h, body, hot) => `<div class="pr-r ${hot ? 'hot' : ''}"><span class="pr-n" aria-hidden="true">${ic}</span><div><b>${esc(h)}</b>${body}</div></div>`;
  return `<div class="poster"><div class="pt pt-key"><span class="card3" aria-hidden="true"></span><small>${esc(t.ap_tag)}</small><h3>${esc(t.ap_h)}</h3><p>${esc(t.ap_sub)}</p></div><div class="pb">
    ${rule('💳', t.ap1, `<span>${esc(t.ap1_p)}</span><div class="floors">${t.ap_floors.map(f => `<i>${esc(f)}</i>`).join('')}</div>`, true)}
    ${rule('🔒', t.ap2, `<span>${esc(t.ap2_p)}</span>`)}
    ${rule('🚗', t.ap3, `<span>① ${esc(t.ap3_p1)}<br>② ${esc(t.ap3_p2)}</span>`, true)}
    ${rule('👀', t.ap4, `<span>${esc(t.ap4_p)}</span>`)}
  </div><div class="pf">${esc(t.ap_foot)}</div></div>`;
}
function kjCheckoutStep() {
  const t = RT();
  const vs = (n, h, p, extra, hot) => `<div class="vs ${hot ? 'hot' : ''}"><span class="vs-n" aria-hidden="true">${n}</span><div class="vs-b"><b>${h}</b><span>${esc(p)}</span>${extra || ''}</div></div>`;
  return `<p class="small muted">${esc(t.kco_p)}</p><div class="vt">
    ${vs(1, '🧳 ' + esc(t.kco1), t.kco1_p)}
    ${vs(2, '🚗 ' + esc(t.kco2), t.kco2_p, `<div class="fl"><i>${esc(t.lv5)}</i><em aria-hidden="true">→</em><i>${esc(t.lv1)}</i></div><span class="tag2">${esc(t.kco2_tag)}</span>`, true)}
    ${vs(3, '📬 ' + esc(t.kco3), t.kco3_p)}</div>
    <div class="note warn small"><b>⚠️ ${esc(t.kco_warn)}</b><br>${esc(t.kco_warn_p)}</div>
    <label class="check"><input type="checkbox" name="ck_car_down"> <span>${esc(t.kck_car)}</span></label>
    <label class="check"><input type="checkbox" name="ck_key_returned"> <span>${esc(t.kck_key)}</span></label>`;
}
// "Booking confirmed" card: replaces the plain next-action card once everything is paid and the stay has not begun.
// Payment status on the main card, so a guest who sent proof knows it is being checked.
function payChip() {
  const t = RT(), pr = (V.payment && V.payment.proofs) || [], last = pr[pr.length - 1];
  if (V.booking.status.guest === 'checked_out' || ['cancelled', 'closed'].includes(V.next_action)) return '';
  const wait = pr.filter(p => ['under_review', 'duplicate_hold'].includes(p.status));
  if (wait.length) return `<button type="button" class="pchip wait" data-go="pay"><span aria-hidden="true">⏳</span><span>${esc(t.pc_wait.replace('{rm}', rm(wait.reduce((a, p) => a + (p.amount_sen || 0), 0))))}</span></button>`;
  if (V.payment.due_sen > 0 && last && last.status === 'rejected') return `<button type="button" class="pchip bad" data-go="pay"><span aria-hidden="true">⚠️</span><span>${esc(t.pc_bad)}</span></button>`;
  if (V.payment.due_sen > 0 && V.next_action !== 'pay') return `<button type="button" class="pchip due" data-go="pay"><span aria-hidden="true">💳</span><span>${esc(t.pc_left.replace('{rm}', rm(V.payment.due_sen)))}</span></button>`;
  return '';
}
function cfFacts() {
  const t = RT(), b = V.booking, d = Math.round((Date.parse(b.checkin_date) - Date.parse(SH.todayMyt())) / 864e5);
  const left = d <= 0 ? t.cf_today : d === 1 ? t.cf_tom : t.cf_days.replace('{n}', d);
  return `<div class="cf-facts"><div><small>${esc(t.cf_ref)}</small><b class="mono">${esc(b.ref)}</b></div><div><small>${esc(t.cf_in)}</small><b>${esc(SH.t(b.checkin_time))}</b></div><div><small>${esc(t.cf_left)}</small><b>${esc(left)}</b></div></div>`;
}
function confirmedHtml(na, target) {
  const t = RT(), b = V.booking, n = SH.nights(b.checkin_date, b.checkout_date), wait = V.next_action === 'wait';
  return `<section class="next ok confirmed" aria-live="polite"><div class="cf-top"><div class="tick-big sm" aria-hidden="true"><b>✓</b></div><div><h2>${esc(t.conf_h)}</h2><p>${esc(wait ? t.conf_p : t.conf_p1)}</p></div></div>${trackerHtml()}
    <div class="cf-stay">${thumb() ? `<img src="${esc(thumb())}" alt="" width="64" height="64">` : ''}<div><b>${esc(b.unit)}</b><span>${esc(dfmt(b.checkin_date))} – ${esc(dfmt(b.checkout_date))} · ${n} ${esc(n > 1 ? T().nights : T().night)} · ${b.pax} ${esc(T().guests.toLowerCase())}</span></div></div>${cfFacts()}
    ${wait ? '' : `<p class="cf-next"><b>${esc(na[0])}</b> ${esc(na[1])}</p>`}<div class="pc-btns"><button class="btn btn-primary" data-go="${target}">${esc(na[2])}</button><button type="button" class="btn btn-line" data-help>${esc(t.help_btn)}</button></div>${todoHtml()}</section>`;
}
// What happened so far, newest first, from documents, proofs, access and checkout (all already in the view).
function updates() {
  const t = RT().ev, b = V.booking, ev = [];
  for (const d of V.documents || []) if (t[d.type] && d.status !== 'void') ev.push({ at: d.at || d.date, txt: t[d.type] });
  for (const p of (V.payment && V.payment.proofs) || []) ev.push({ at: p.at || p.created_at, txt: (p.status === 'approved' ? t.proof_ok : p.status === 'rejected' ? t.proof_bad : t.proof).replace('{rm}', rm(p.amount_sen)) });
  const a = V.access;
  if (a && a.status === 'released') ev.push({ at: a.release_at || b.checkin_date, txt: t.codes });
  else if (a && a.status === 'authorized' && a.release_at) ev.push({ at: '9999', txt: t.codes_at.replace('{d}', `${dfmt(a.release_at.slice(0, 10))}, ${new Date(a.release_at).toLocaleTimeString(lang === 'ms' ? 'ms-MY' : 'en-GB', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' })}`), soon: true });
  if (b.status.guest === 'checked_out') ev.push({ at: b.checkout_date + 'T23:59', txt: t.out });
  if (V.review && V.review.mine) ev.push({ at: V.review.mine.created_at, txt: t.rated.replace('{s}', stars(V.review.mine.stars)) });
  return ev.sort((x, y) => String(y.at || '').localeCompare(String(x.at || '')));
}
function updatesHtml() {
  const ev = updates(); if (!ev.length) return '';
  const row = (e) => `<li class="${e.soon ? 'soon' : ''}"><span class="u-d">${esc(e.soon ? RT().upd_next : dfmt(String(e.at).slice(0, 10), { day: 'numeric', month: 'short' }))}</span><span>${esc(e.txt)}</span></li>`;
  return `<div class="secs"><div class="card upd"><h3>🔔 ${esc(RT().upd_h)}</h3><ul class="u-list">${ev.slice(0, 3).map(row).join('')}</ul>
    ${ev.length > 3 ? `<details><summary class="small">${esc(RT().upd_all)} (${ev.length})</summary><ul class="u-list">${ev.slice(3).map(row).join('')}</ul></details>` : ''}</div></div>`;
}
// Network/server trouble → failure sheet with retry; a message about the form itself stays next to the form.
const netFail = (er) => !er.status || er.status >= 500;
// Swipe-to-confirm: drag the knob to the end. A keyboard/assistive "click" (no pointer) also confirms.
function wireSwipe(btn, form) {
  if (!btn) return;
  const k = btn.querySelector('.sw-k'); let x0 = null, dx = 0, max = 0, done = false;
  const set = (v) => { k.style.transform = `translateX(${v}px)`; btn.style.setProperty('--sw', String(max ? v / max : 0)); };
  btn.addEventListener('pointerdown', (e) => { if (btn.getAttribute('aria-busy') === 'true') return; x0 = e.clientX; max = btn.clientWidth - k.offsetWidth - 12; done = false; btn.setPointerCapture(e.pointerId); k.classList.add('drag'); });
  btn.addEventListener('pointermove', (e) => { if (x0 == null) return; dx = Math.max(0, Math.min(max, e.clientX - x0)); set(dx); });
  const end = () => { if (x0 == null) return; x0 = null; k.classList.remove('drag'); if (dx >= max * 0.9) { done = true; set(max); form.requestSubmit(); } else set(0); dx = 0; };
  btn.addEventListener('pointerup', end); btn.addEventListener('pointercancel', end);
  btn.addEventListener('click', (e) => { if (e.detail !== 0 && !done) { e.preventDefault(); k.classList.add('nudge'); setTimeout(() => k.classList.remove('nudge'), 500); } done = false; });
  btn._reset = () => set(0);
}
const gurl = (p) => `/api/g/${encodeURIComponent(token)}/${p}`;
const relTime = (iso) => iso ? new Date(iso).toLocaleString(lang === 'ms' ? 'ms-MY' : 'en-GB', { timeZone: 'Asia/Kuala_Lumpur', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const L0 = (x) => x == null ? '' : typeof x === 'string' ? x : (x[lang] || x.en || '');
// Guide text may say {unit}: the mailbox number (same as the unit number), shown only once access is released.
const unitNo = () => { const a = V && V.access; const i = a && a.status === 'released' && (a.items || []).find(x => x.k === 'mailbox_id'); return i ? i.value : ''; };
const L = (x) => { const v = L0(x); return v.includes('{unit}') ? v.replace(/\{unit\}/g, unitNo() || (lang === 'ms' ? 'nombor sama dengan mailbox' : 'same number as the mailbox')) : v; };
const dfmt = (iso, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(iso + 'T00:00:00Z').toLocaleDateString(lang === 'ms' ? 'ms-MY' : 'en-GB', { ...o, timeZone: 'UTC' });

async function load() {
  try { V = await api('GET', '/api/g/' + encodeURIComponent(token)); render(); }
  catch (e) {
    app.innerHTML = `<div class="g"><div class="g-top"><img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="77" height="32"></div>
      <div class="secs"><div class="card stack"><h1>${esc(e.status === 0 ? e.message : T().notfound)}</h1><p>${esc(e.status === 0 ? '' : T().notfoundP)}</p></div></div></div>`;
  }
}

// A section is an always-visible card inside its stage page (nothing to tap open).
function sec(id, ic, title, body, extra = '') {
  return `<section class="sec" id="s-${id}" aria-labelledby="h-${id}"><div class="sec-h"><span class="ic">${icon(ic)}</span><h3 class="grow" id="h-${id}">${esc(title)}</h3>${extra}</div><div class="body">${body}</div></section>`;
}
// ---------- the stay as 4 stages, left → right ----------
const STAGES = ['before', 'arrive', 'stay', 'out'];
let stage = null, autoStageWas = null;
function autoStage() {
  const b = V.booking, na = V.next_action, today = SH.todayMyt();
  if (b.status.guest === 'checked_out' || ['checkout', 'refund_details', 'refund_status', 'done', 'cancelled', 'closed'].includes(na)) return 'out';
  if (na === 'stay') return 'stay';
  if (na === 'checkin' || (na === 'wait' && today >= b.checkin_date)) return 'arrive';
  return 'before';
}
function stageDone(k) {
  const b = V.booking, g = b.status.guest;
  if (k === 'before') return b.status.booking === 'confirmed' && !!V.arrival && b.rules_agreed && !V.payment.due_sen;
  if (k === 'arrive') return g === 'checked_in' || g === 'checked_out';
  if (k === 'stay') return g === 'checked_out';
  return g === 'checked_out' && (!b.status.refund || ['transferred', 'zero'].includes(b.status.refund));
}
function stagesHtml(pages) {
  const t = T(), cur = stage, ci = STAGES.indexOf(cur);
  const bar = `<nav class="stg" aria-label="${esc(t.stg_nav)}"><div class="stg-line"><i data-w="${ci}"></i></div><div class="stg-tabs" role="tablist">${STAGES.map((k, i) => {
    const done = stageDone(k), on = k === cur;
    const need = !done && k === autoStage() && todoItems(k).some(x => x.st === 'todo');
    return `<button type="button" role="tab" class="stg-t ${on ? 'on' : ''} ${done ? 'done' : ''} ${need ? 'need' : ''}" id="tab-${k}" aria-selected="${on}" aria-controls="st-${k}" data-stg="${k}"><span class="stg-dot">${done ? '✓' : i + 1}${need ? `<i class="stg-need" aria-label="${esc(t.td_st_todo)}"></i>` : ''}</span><span class="stg-l">${esc(t['stg_' + k])}</span></button>`;
  }).join('')}</div></nav>`;
  const body = STAGES.map((k, i) => `<div class="stg-p" role="tabpanel" id="st-${k}" aria-labelledby="tab-${k}" ${k === cur ? '' : 'hidden'}>
    <div class="stg-head"><small>${esc(t.stg_of.replace('{n}', i + 1))}</small><h2>${esc(t['stg_' + k + '_h'])}</h2><p class="muted">${esc(t['stg_' + k + '_p'])}</p></div>
    <div class="secs">${pages[k] || `<div class="note info small">${esc(t.after_note)}</div>`}</div>
    <div class="stg-nav">${i ? `<button type="button" class="btn btn-line" data-stg="${STAGES[i - 1]}">‹ ${esc(t['stg_' + STAGES[i - 1]])}</button>` : '<span></span>'}${i < 3 ? `<button type="button" class="btn btn-primary" data-stg="${STAGES[i + 1]}">${esc(t.stg_next)}: ${esc(t['stg_' + STAGES[i + 1]])} ›</button>` : ''}</div></div>`).join('');
  return bar + `<div class="stg-pages">${body}</div>`;
}
function setStage(k, { dir = 0, scroll = true } = {}) {
  if (!STAGES.includes(k)) return;
  const from = STAGES.indexOf(stage); stage = k;
  document.querySelectorAll('.stg-p').forEach(p => { const on = p.id === 'st-' + k; p.hidden = !on; p.classList.remove('in-l', 'in-r'); if (on && (dir || from !== STAGES.indexOf(k))) p.classList.add((dir || (STAGES.indexOf(k) - from)) > 0 ? 'in-r' : 'in-l'); });
  document.querySelectorAll('.stg-t').forEach(b => { const on = b.dataset.stg === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  const ln = document.querySelector('.stg-line i'); if (ln) ln.setAttribute('data-w', String(STAGES.indexOf(k)));
  if (scroll) { const nav = document.querySelector('.stg'); if (nav) window.scrollTo({ top: nav.getBoundingClientRect().top + window.scrollY - 64, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
}
// open the stage holding a section and bring the section into view
function showSec(id) {
  const el = document.getElementById('s-' + id); if (!el) return null;
  const p = el.closest('.stg-p'); if (p) setStage(p.id.slice(3), { scroll: false });
  el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  return el;
}
// P3: the big tasks (arrival, payment, checkout) open full screen, one task at a time, with ✕ back to home.
const FOCUS = new Set(['arrival', 'pay', 'out', 'in']);
let focusId = null, focusLast = null;
function applyFocus() {
  document.querySelectorAll('.sec.focus').forEach(x => { x.classList.remove('focus'); x.removeAttribute('role'); x.removeAttribute('aria-modal'); x.querySelectorAll('.fx, .sec-h > .wz-top, .sec-h > .wz-back, .sec-h > .wz-bar').forEach(n => n.remove()); const h = x.querySelector('.sec-h'); h && h.classList.remove('wz-head'); });
  const el = focusId && document.getElementById('s-' + focusId);
  document.body.classList.toggle('focus-on', !!el);
  if (!el) { focusId = null; return null; }
  const p = el.closest('.stg-p'); if (p) { p.hidden = false; }
  el.classList.add('focus'); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  const h = el.querySelector('.sec-h'); const x = document.createElement('button');
  x.type = 'button'; x.className = 'fx'; x.setAttribute('aria-label', T().close); x.textContent = '✕'; x.onclick = () => closeFocus();
  h.prepend(x);
  el.querySelectorAll('.wz').forEach(wzDraw);
  el.querySelectorAll('#cof').forEach(f => f._draw && f._draw());
  return el;
}
function openFocus(id, step) {
  if (!document.getElementById('s-' + id)) return null;
  focusLast = document.activeElement; focusId = id; Object.keys(FWZ).forEach(k => delete FWZ[k]);
  if (step) { const w = document.querySelector('#s-' + id + ' .wz'); if (w) FWZ[w.id || 'wz'] = Number(step) || 0; }
  const el = applyFocus(); el.scrollTop = 0;
  // arrival: start on "one car" so the plate form shows first (like the mockup); other choices sit below
  if (id === 'arrival') { const r = el.querySelector('#af [name=mode][value=one]'); if (r && !el.querySelector('#af [name=mode]:checked')) { r.checked = true; r.onchange && r.onchange(); el.querySelectorAll('.wz').forEach(wzDraw); } }
  try { history.pushState({ shFocus: id }, '', location.href); } catch (_) { /* no history in some webviews */ }
  setTimeout(() => { const f = el.querySelector('.fx'); f && f.focus({ preventScroll: true }); }, 50);
  return el;
}
function closeFocus(fromPop) {
  if (!focusId) return;
  focusId = null; applyFocus();
  if (stage) setStage(stage, { scroll: false });
  if (!fromPop && history.state && history.state.shFocus) { try { history.back(); } catch (_) { /* ignore */ } }
  focusLast && focusLast.focus && focusLast.focus({ preventScroll: true });
}
// step-by-step inside a full-screen task: one [data-ws] group at a time, with a bar and Back / Next
const FWZ = {};
function wzSteps(c) { return [...new Set([...c.querySelectorAll('[data-ws]')].filter(x => x.closest('.wz') === c).map(x => Number(x.dataset.ws)))].sort((a, b) => a - b); }
function wzDraw(c) {
  const steps = wzSteps(c); if (!steps.length) return;
  const key = c.id || 'wz'; const i = Math.min(FWZ[key] || 0, steps.length - 1); FWZ[key] = i;
  c.querySelectorAll('[data-ws]').forEach(x => x.classList.toggle('wz-on', Number(x.dataset.ws) === steps[i]));
  c.classList.toggle('wz-last', i === steps.length - 1);
  const tEl = c.querySelector(`[data-ws="${steps[i]}"][data-wt]`);
  focusHead(c.closest('.sec'), i, steps.length, tEl ? tEl.dataset.wt : '', () => wzMove(c, -1));
  let nav = c.querySelector(':scope > .wz-nav');
  if (!nav) {
    nav = document.createElement('div'); nav.className = 'wz-nav';
    nav.innerHTML = `<button type="button" class="btn btn-primary btn-block" data-wzn>${esc(RT().wz_next)}</button>`;
    c.append(nav);
    nav.querySelector('[data-wzn]').onclick = () => wzMove(c, 1);
  }
  nav.hidden = i === steps.length - 1;
}
// Full-screen header for any step flow: ✕ · Step n of m / name · Back, bar under it.
function focusHead(sec, i, n, name, back) {
  const head = sec && sec.classList.contains('focus') && sec.querySelector('.sec-h'); if (!head) return;
  let top = head.querySelector('.wz-top');
  if (!top) {
    top = document.createElement('div'); top.className = 'wz-top'; head.append(top); head.classList.add('wz-head');
    const b = document.createElement('button'); b.type = 'button'; b.className = 'wz-back'; b.textContent = '‹ ' + RT().wz_back; head.append(b);
    const bar = document.createElement('div'); bar.className = 'wz-bar'; head.append(bar);
  }
  head.querySelector('.wz-back').onclick = back;
  top.innerHTML = `<small>${esc(RT().wz_step.replace('{n}', i + 1).replace('{m}', n))}</small><b>${esc(name)}</b>`;
  head.querySelector('.wz-bar').innerHTML = Array.from({ length: n }, (_, k) => `<i class="${k <= i ? 'd' : ''}"></i>`).join('');
  head.querySelector('.wz-back').hidden = i === 0;
}
function wzMove(c, d) {
  const steps = wzSteps(c), key = c.id || 'wz', i = FWZ[key] || 0;
  if (d > 0) {
    const cur = [...c.querySelectorAll(`[data-ws="${steps[i]}"]`)];
    const fields = cur.flatMap(x => [...x.querySelectorAll('input, select, textarea')]).filter(f => f.offsetParent !== null || f.type === 'radio');
    const radios = [...new Set(fields.filter(f => f.type === 'radio').map(f => f.name))];
    const missR = radios.find(n => !fields.some(f => f.name === n && f.checked));
    const miss = missR ? fields.find(f => f.name === missR) : fields.find(f => f.required && f.type !== 'radio' && f.type !== 'file' && f.offsetParent !== null && !String(f.value).trim());
    if (miss) { toast(RT().wz_need, true); miss.focus && miss.focus(); return; }
  }
  FWZ[key] = Math.max(0, Math.min(steps.length - 1, i + d)); wzDraw(c);
  const sec = c.closest('.sec.focus'); if (sec) sec.scrollTop = 0;
}
window.addEventListener('popstate', () => { if (focusId) closeFocus(true); });
// capture phase: look before a sheet / photo / video layer closes itself on the same key
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && focusId && !document.querySelector('.sheet-bg, .res-bg, #flow, .lb')) closeFocus(); }, true);
window.SHG = { show: showSec, stage: (k) => setStage(k), focus: (id, step) => openFocus(id, step), unfocus: () => closeFocus() };

// ---------- "what to do now": a short checklist for the guest's current stage ----------
function todoItems(k) {
  const b = V.booking, t = T(), p = V.payment, g = b.status.guest, a = V.access || {}, today = SH.todayMyt();
  const kj = b.property_id === 'kajang2', items = [];
  const it = (key, st, label, sub, go) => items.push({ key, st, label, sub, go });
  if (k === 'before') {
    if (b.status.booking === 'confirmed') it('arrival', V.arrival ? 'done' : 'todo', t.td_arrival, V.arrival ? '' : t.td_arrival_s, 'arrival');
    it('rules', b.rules_agreed ? 'done' : 'todo', t.td_rules, b.rules_agreed ? '' : t.td_rules_s, 'arrival');
    if (p.total_sen > 0) it('pay', !p.due_sen ? 'done' : p.under_review ? 'wait' : 'todo', !p.due_sen ? t.td_paid : t.td_pay.replace('{rm}', rm(p.due_sen)), p.due_sen ? (p.under_review ? t.td_pay_wait : t.td_pay_s) : '', 'pay');
    if (V.visitor_qr) it('form', V.visitor_qr.available ? 'done' : 'wait', t.td_form, V.visitor_qr.available ? t.td_form_ok : t.td_form_wait, 'in');
  } else if (k === 'arrive' || k === 'stay') {
    if (V.visitor_qr) it('form', V.visitor_qr.available ? 'done' : 'wait', t.td_form, V.visitor_qr.available ? t.td_form_ok : t.td_form_wait, 'in');
    it('access', a.status === 'released' ? 'done' : ['expired', 'revoked'].includes(a.status) ? 'done' : 'lock', t.td_access, a.status === 'released' ? t.td_access_ok : a.release_at ? t.td_opens.replace('{time}', relTime(a.release_at)) : t.td_access_s, 'in');
    const inDone = g === 'checked_in' || g === 'checked_out', inOpen = a.status === 'released' && today >= b.checkin_date;
    it('checkin', inDone ? 'done' : inOpen ? 'todo' : 'lock', t.td_checkin, inDone ? '' : inOpen ? t.td_checkin_s : today < b.checkin_date ? t.td_opens.replace('{time}', `${dfmt(b.checkin_date)}, ${SH.t(b.checkin_time)}`) : t.td_access_s, 'in');
    if (k === 'stay') it('out', 'lock', t.td_out, t.td_out_by.replace('{time}', `${dfmt(b.checkout_date)}, ${SH.t(b.checkout_time)}`), 'out');
  } else {
    const r = b.status.refund;
    it('out', g === 'checked_out' ? 'done' : g === 'checked_in' ? 'todo' : 'lock', t.td_out, g === 'checked_out' ? '' : t.td_out_by.replace('{time}', `${dfmt(b.checkout_date)}, ${SH.t(b.checkout_time)}`), 'out');
    if (r) {
      if (r !== 'zero') it('dest', r === 'awaiting_details' ? 'todo' : 'done', t.td_dest, r === 'awaiting_details' ? t.td_dest_s : '', 'out');
      it('refund', ['transferred', 'zero'].includes(r) ? 'done' : 'wait', ['transferred', 'zero'].includes(r) ? t.td_refund_ok : t.td_refund, ['transferred', 'zero'].includes(r) ? '' : t.td_refund_wait, 'out');
    }
  }
  return items;
}
function todoHtml() {
  if (['cancelled', 'closed'].includes(V.next_action)) return '';
  const t = T(), k = autoStage(), items = todoItems(k);
  if (!items.length) return '';
  const done = items.filter(i => i.st === 'done').length;
  const mark = { done: '✓', todo: '', wait: '⏳', lock: '🔒' };
  return `<div class="todo"><div class="todo-h"><b>${esc(t['stg_' + k + '_h'])}</b><span>${esc(t.td_count.replace('{n}', done).replace('{m}', items.length))}</span></div>
    <div class="todo-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${items.length}" aria-valuenow="${done}" aria-label="${esc(t.td_count.replace('{n}', done).replace('{m}', items.length))}"><i data-p="${Math.round(done / items.length * 4)}"></i></div>
    <ul class="todo-l">${items.map(i => `<li class="td-${i.st}"><button type="button" data-go="${i.go}"><span class="td-m" aria-hidden="true">${mark[i.st]}</span><span class="td-t"><b>${esc(i.label)}</b>${i.sub ? `<small>${esc(i.sub)}</small>` : ''}</span><span class="sr-only">${esc(t['td_st_' + i.st])}</span>${i.st === 'todo' ? icon('right') : ''}</button></li>`).join('')}</ul></div>`;
}

// Arrival day: one focused card instead of the usual next-step card — time, what is still open,
// then Get there → Park → Get in → Help, each with its one button.
// 'full': nothing left to do → the Today card replaces the next-step card; 'below': a task is still open →
// the next-step card stays on top (it drives that task) and the Today card follows it.
function todayMode() {
  const b = V.booking, g = b.status.guest;
  if (!(b.status.booking === 'confirmed' && SH.todayMyt() === b.checkin_date && g !== 'checked_in' && g !== 'checked_out' && !['cancelled', 'closed'].includes(V.next_action))) return '';
  return accessConds().some(x => !x.ok) ? 'below' : 'full';
}
function todayHtml(wa) {
  const t = T(), b = V.booking, c = V.content, a = V.access || {}, p = V.payment, ar = V.arrival;
  const at = atMyt(b.checkin_date, b.checkin_time), open = Date.now() >= at;
  const conds = accessConds().filter(x => !x.ok);
  const time = `<div class="tdy-time"><div class="tdy-tc${open ? ' ok' : ''}"><span aria-hidden="true">${open ? '✓' : '🕒'}</span><div><b>${esc(open ? t.tdy_open : t.tdy_from.replace('{time}', SH.t(b.checkin_time)))}</b>
      ${open ? '' : `<small data-cd="${at}">${esc(t.tdy_in)} <b data-u="h">0</b>${esc(t.cd_h)} <b data-u="m">00</b>${esc(t.cd_m)}</small>`}</div></div>
    ${ar && ar.eta && ar.eta !== 'unsure' ? `<p class="small tdy-eta">🚗 ${esc(t.tdy_eta.replace('{time}', SH.t(ar.eta)))}</p>` : ''}</div>`;
  const released = a.status === 'released';
  const s3 = released ? t.tdy_s3_ok : conds.length ? t.tdy_s3_need : a.release_at ? t.tdy_s3_wait.replace('{time}', relTime(a.release_at)) : t.tdy_s3_need;
  const pkSum = c.parking ? L(c.parking.summary) : '';
  const step = (n, ic, h, body, st = '') => `<li class="tdy-s ${st}"><u aria-hidden="true">${n}</u><div><b><span aria-hidden="true">${ic}</span> ${esc(h)}</b>${body}</div></li>`;
  return `<section class="tdy" id="today" aria-labelledby="tdy-h"><small class="tdy-e">☀️ ${esc(t.tdy_e.replace('{date}', dfmt(b.checkin_date, { weekday: 'long', day: 'numeric', month: 'short' })))}</small>
    <h2 id="tdy-h">${esc(t.tdy_h)}</h2><p class="tdy-p">${esc(t.tdy_p)}</p>${time}
    <ol class="tdy-l">
      ${step(1, '🗺️', t.tdy_s1, `<small>${esc(c.address || L(c.area))}</small><div class="grid2"><a class="btn btn-primary btn-sm" href="${esc(c.maps)}" target="_blank" rel="noopener noreferrer">${esc(t.maps)}</a><a class="btn btn-line btn-sm" href="${esc(c.waze)}" target="_blank" rel="noopener noreferrer">${esc(t.waze)}</a></div>`)}
      ${step(2, '🅿️', t.tdy_s2, `<small>${esc(pkSum || t.tdy_s2_p)}</small>${V.visitor_qr && V.visitor_qr.available ? `<small class="tdy-ok">✓ ${esc(t.tdy_form)}</small>` : ''}<button type="button" class="btn btn-line btn-sm" data-go="loc">${esc(t.tdy_s2_b)}</button>`)}
      ${step(3, '🔑', t.tdy_s3, `<small>${esc(s3)}</small><button type="button" class="btn ${released ? 'btn-primary' : 'btn-line'} btn-sm" data-go="in">${esc(released ? t.tdy_s3_b : t.tdy_s3_lock)}</button>`, released ? 'go' : 'lock')}
      ${wa ? step(4, '💬', t.tdy_s4, `<small>${esc(t.tdy_s4_p)}</small><a class="btn btn-wa btn-sm" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">${icon('wa')} ${esc(t.tdy_wa)}</a>`) : ''}
    </ol></section>`;
}
function render() {
  const b = V.booking, t = T(), c = V.content;
  const n = SH.nights(b.checkin_date, b.checkout_date);
  const nxa = V.next_action;
  const na = nxa === 'pay' && V.payment.due_sen > 0 ? [...(t.na_pay || t.na_wait)].map((x, i) => i === 2 ? t.pay_btn.replace('{rm}', rm(V.payment.due_sen)) : x) : (t['na_' + nxa] || t.na_wait);
  const okNa = ['wait', 'stay', 'done', 'payment_review'].includes(V.next_action);
  const after = b.status.guest === 'checked_out' || ['cancelled', 'closed'].includes(V.next_action); // stay over: guides and codes are gone, refund + receipts stay
  const target = { arrival: 'arrival', pay: 'pay', payment_review: 'pay', wait: 'gallery', checkin: 'in', stay: 'home', checkout: 'out', refund_status: 'out', refund_details: 'out', done: 'pay' }[nxa];
  const wa = V.host_whatsapp ? `https://wa.me/${V.host_whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(window.SHWA.guestHello({ name: b.guest_name, ref: b.ref, property_id: b.property_id, property: b.property }, lang))}` : null;
  const today = SH.todayMyt(), early = today < b.checkin_date;
  const timeSec = V.times && V.times.open && !after ? sec('time', 'clock', t.sec_time, timesHtml(), timesPill()) : '';
  const pages = {
    before: `${sec('booking', 'home', t.sec_booking, bookingHtml())}
      ${b.status.booking === 'confirmed' && !(V.arrival && b.rules_agreed && (b.status.guest === 'checked_in' || today >= b.checkout_date)) ? sec('arrival', 'car', t.sec_arrival, arrivalHtml(), V.arrival ? '<span class="pill ok">✓</span>' : '<span class="pill warn">!</span>') : ''}
      ${sec('pay', 'pay', t.sec_pay, payHtml(), V.payment.due_sen ? `<span class="pill warn">${rm(V.payment.due_sen)}</span>` : '')}
      ${after ? '' : sec('rules', 'rules', t.sec_rules, rulesHtml())}${early ? timeSec : ''}`,
    arrive: after ? '' : `${sec('in', 'key', t.sec_in, checkinHtml())}${sec('loc', 'pin', t.sec_loc, locHtml())}`,
    stay: after ? '' : `${sec('home', 'info', t.sec_home, homeHtml())}${early ? '' : timeSec}${sec('gallery', 'photo', t.sec_gallery, galleryHtml())}`,
    out: sec('out', 'out', t.sec_out, outHtml()),
  };
  const auto = autoStage(); if (!stage || auto !== autoStageWas) stage = auto; autoStageWas = auto;
  app.innerHTML = `${PREVIEW ? `<div class="pv-bar" role="status">👁 ${esc(t.pv_banner)}</div>` : ''}<div class="g has-bar">
    <header class="g-top"><img src="assets/brand/safehauss-logo.png" alt="SafeHauss" width="77" height="32">
      <div class="lang" role="group" aria-label="${esc(t.lang)}"><button data-l="en" aria-pressed="${lang === 'en'}">EN</button><button data-l="ms" aria-pressed="${lang === 'ms'}">BM</button></div></header>
    <div class="hero">${c.hero ? `<img src="${esc(c.hero)}" alt="${esc(c.name)}" width="1280" height="720" fetchpriority="high">` : ''}</div>
    <div class="hero-txt"><p class="muted small">${esc(t.welcome)}, <b>${esc(b.guest_name)}</b></p><h1>${esc(c.name)}</h1><p class="muted">${esc(b.unit)} · ${esc(L(c.area))}</p></div>
    <div class="stay"><div class="st-in"><small><span aria-hidden="true">🔑</span> ${esc(t.checkin)}</small><b>${esc(dfmt(b.checkin_date))}</b><div class="st-t">${esc(t.from)} <strong>${esc(SH.t(b.checkin_time))}</strong></div></div>
      <div class="st-out"><small><span aria-hidden="true">🧳</span> ${esc(t.checkout)}</small><b>${esc(dfmt(b.checkout_date))}</b><div class="st-t">${esc(t.by)} <strong>${esc(SH.t(b.checkout_time))}</strong></div></div>
      <div class="st-pax"><small><span aria-hidden="true">👥</span> ${esc(t.guests)}</small><b>${b.pax}</b><div class="st-t">🌙 ${n} ${esc(n > 1 ? t.nights : t.night)}</div></div></div>
    ${cdHtml() && !todayMode() ? `<div class="hero-cd">${cdHtml()}</div>` : ''}
    ${todayMode() === 'full' ? todayHtml(wa) : ['wait', 'arrival', 'checkin'].includes(V.next_action) && V.payment.total_sen > 0 && !V.payment.due_sen && b.status.guest !== 'checked_out' && V.booking.checkin_date > SH.todayMyt() ? confirmedHtml(na, target) : `<section class="next ${okNa ? 'ok' : ''}" aria-live="polite">${after ? '' : `<small class="nx-e">${nxa === 'checkout' ? esc(t.co_today.replace('{time}', SH.t(b.checkout_time))) : `${esc(t.checkin)} · ${esc(dfmt(b.checkin_date))} · ${esc(SH.t(b.checkin_time))}`}</small>`}<h2>${esc(na[0])}</h2><p>${esc(na[1])}${nxa === 'pay' && !/\d/.test(na[2]) ? ` <b>${rm(V.payment.due_sen)}</b>` : ''}</p>${trackerHtml()}${payChip()}
      ${['cancelled', 'closed'].includes(V.next_action) ? (wa ? `<a class="btn btn-primary" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">${esc(na[2])}</a>` : '') : `<button class="btn btn-primary" data-go="${target}">${esc(na[2])}</button>`}${todoHtml()}</section>`}
    ${todayMode() === 'below' ? todayHtml(wa) : ''}
    ${myInfoHtml()}
    ${updatesHtml()}
    ${after && b.status.guest === 'checked_out' ? `<div class="secs">${pastCardHtml(false)}<div class="note info small">${esc(t.after_note)}</div></div>` : ''}
    ${stagesHtml(pages)}
    <section class="sec help-card" id="s-help" aria-labelledby="h-help"><div class="sec-h"><span class="ic">${icon('help')}</span><h3 class="grow" id="h-help">${esc(t.sec_help)}</h3></div><div class="body"><p>${esc(t.help)}</p><button type="button" class="btn btn-wa btn-block" data-help>${icon('wa')} ${esc(t.hp_open)}</button></div></section>
    <footer class="g-foot">SafeHauss · ${esc(b.ref)}<br>Please keep this link private.</footer>
    <nav class="gbar" aria-label="${esc(t.bar_nav)}"><button type="button" data-bar="home">${icon('home')}<span>${esc(t.bar_home)}</span></button><button type="button" data-bar="in">${icon('key')}<span>${esc(t.bar_in)}</span></button><button type="button" data-bar="guide">${icon('info')}<span>${esc(t.bar_guide)}</span></button><button type="button" data-bar="help" class="gbar-help">${icon('wa')}<span>${esc(t.bar_help)}</span></button></nav>
  </div>`;
  wire(); tick(); if (focusId) applyFocus();
}

function bookingHtml() {
  const b = V.booking, t = T();
  return `<div class="money-line"><span>${esc(t.ref)}</span><b>${esc(b.ref)}</b></div><div class="money-line"><span>${esc(t.room)}</span><b>${esc(b.unit)}</b></div>
    <div class="money-line"><span>${esc(t.checkin)}</span><b>${esc(dfmt(b.checkin_date, { weekday: 'long', day: 'numeric', month: 'long' }))}, ${esc(SH.t(b.checkin_time))}</b></div>
    <div class="money-line"><span>${esc(t.checkout)}</span><b>${esc(dfmt(b.checkout_date, { weekday: 'long', day: 'numeric', month: 'long' }))}, ${esc(SH.t(b.checkout_time))}</b></div>
    <div class="money-line"><span>${esc(t.guests)}</span><b>${b.pax}</b></div>`;
}

// ---------- check-in / checkout time: standard, or ask the host ----------
function timesPill() {
  const x = V.times, r = [x.checkin.request, x.checkout.request].filter(Boolean);
  if (r.some(q => q.status === 'pending')) return `<span class="pill warn">${esc(T().tm_wait_pill)}</span>`;
  if (r.some(q => q.status === 'approved')) return '<span class="pill ok">✓</span>';
  return '';
}
function timesHtml() {
  const t = T(), x = V.times, b = V.booking, now = Date.now();
  const ciOpen = b.status.guest !== 'checked_in' && now < atMyt(b.checkin_date, x.checkin.standard);
  const coOpen = now < atMyt(b.checkout_date, b.checkout_time);
  const st = (q, kind) => {
    if (!q) return '';
    const tm = SH.t(q.time);
    if (q.status === 'pending') return `<div class="note warn small tm-st"><b>⏳ ${esc(t.tm_pending.replace('{time}', tm))}</b><br>${esc(kind === 'in' ? t.tm_pending_in.replace('{std}', SH.t(x.checkin.standard)) : t.tm_pending_out.replace('{std}', SH.t(x.checkout.standard)))}</div>${waReq(q, kind)}`;
    if (q.status === 'approved') return `<div class="note ok small tm-st"><b>✅ ${esc((kind === 'in' ? t.tm_ok_in : t.tm_ok_out).replace('{time}', tm))}</b>${q.fee_sen ? `<br>${esc(q.collect === 'platform' ? t.tm_fee_platform.replace('{fee}', rm(q.fee_sen)) : t.tm_fee_host.replace('{fee}', rm(q.fee_sen)))}` : ''}</div>`;
    if (q.status === 'declined') return `<div class="note small tm-st"><b>${esc(t.tm_no.replace('{time}', tm))}</b>${q.note ? `<br>${esc(q.note)}` : ''}</div>`;
    return '';
  };
  const chip = (name, val, top, sub, checked, tone) => `<label class="tchip ${tone || ''}"><input type="radio" name="${name}" value="${esc(val)}" ${checked ? 'checked' : ''}><span><b>${esc(top)}</b><small>${esc(sub)}</small></span></label>`;
  const ciReq = x.checkin.request && x.checkin.request.status !== 'declined' ? x.checkin.request.time : null;
  const coReq = x.checkout.request && x.checkout.request.status !== 'declined' ? x.checkout.request.time : null;
  const ci = ciOpen && x.checkin.options.length ? `<fieldset class="tm" data-tm="early_checkin" data-cur="${esc(ciReq || 'standard')}">
      <legend class="ar-h">🔑 ${esc(t.tm_in_h)}</legend><p class="small muted">${esc(t.tm_in_d.replace('{std}', SH.t(x.checkin.standard)))}</p>
      <div class="tgrid">${x.checkin.options.map(o => chip('ci', o, SH.t(o), t.tm_ask, ciReq === o, 'ask')).join('')}${chip('ci', 'standard', SH.t(x.checkin.standard), t.tm_std, !ciReq, 'std')}</div>
      ${st(x.checkin.request, 'in')}</fieldset>` : '';
  const fee = (o) => o.fee_sen ? '+' + rm(o.fee_sen) : t.tm_free;
  const co = coOpen && x.checkout.options.length ? `<fieldset class="tm" data-tm="late_checkout" data-cur="${esc(coReq || 'standard')}">
      <legend class="ar-h">🧳 ${esc(t.tm_out_h)}</legend><p class="small muted">${esc(t.tm_out_d.replace('{std}', SH.t(x.checkout.standard)).replace('{free}', SH.t(x.checkout.free_until)).replace('{hr}', rm(x.checkout.hourly_sen)))}</p>
      <div class="tgrid">${chip('co', 'standard', SH.t(x.checkout.standard), t.tm_std, !coReq, 'std')}${x.checkout.options.map(o => chip('co', o.time, SH.t(o.time), fee(o), coReq === o.time, o.fee_sen ? 'fee' : 'free')).join('')}</div>
      ${x.fee_via === 'platform' ? `<p class="small muted">${esc(t.tm_via_platform)}</p>` : ''}
      ${st(x.checkout.request, 'out')}</fieldset>` : '';
  const busy = (h, txt, q, kind) => `<fieldset class="tm tm-busy"><legend class="ar-h">${h}</legend><div class="note warn small">🚫 ${esc(txt)}</div>${q && q.status === 'approved' ? st(q, kind) : ''}</fieldset>`;
  const ciB = !ci && ciOpen && x.checkin.busy ? busy('🔑 ' + esc(t.tm_in_h), t.tm_busy_in.replace('{std}', SH.t(x.checkin.standard)), x.checkin.request, 'in') : '';
  const coB = !co && coOpen && x.checkout.busy ? busy('🧳 ' + esc(t.tm_out_h), t.tm_busy_out.replace('{std}', SH.t(x.checkout.standard)), x.checkout.request, 'out') : '';
  if (!ci && !co) return ciB || coB ? `<div class="stack">${ciB}${coB}</div>` : `<p class="muted">${esc(t.tm_closed)}</p>`;
  return `<form id="tmf" class="stack">${ciB}${ci}${coB}${co}<p class="small muted" id="tmsum"></p><button class="btn btn-primary btn-block" type="submit">${esc(t.tm_send)}</button></form>`;
}
function waReq(q, kind) {
  if (!V.host_whatsapp) return '';
  const b = V.booking, d = kind === 'in' ? b.checkin_date : b.checkout_date;
  const msg = window.SHWA.guestTime({ name: b.guest_name, ref: b.ref, kind: kind === 'in' ? 'early_checkin' : 'late_checkout', day: d, time: q.time, fee_sen: q.fee_sen }, lang);
  return `<a class="btn btn-wa btn-block" href="https://wa.me/${esc(V.host_whatsapp.replace(/\D/g, ''))}?text=${esc(encodeURIComponent(msg))}" target="_blank" rel="noopener noreferrer">${icon('wa')} ${esc(T().tm_wa)}</a>`;
}

// ---------- countdown (check-in, then checkout) ----------
const atMyt = (date, time) => Date.parse(`${date}T${String(time || '00:00').slice(0, 5)}:00+08:00`);
function cdTarget() {
  const b = V.booking;
  if (b.status.booking !== 'confirmed' || b.status.guest === 'checked_out') return null;
  const ci = atMyt(b.checkin_date, b.checkin_time), co = atMyt(b.checkout_date, b.checkout_time), n = Date.now();
  if (n < ci) return { kind: 'in', at: ci, date: b.checkin_date, time: b.checkin_time };
  if (n < co) return { kind: 'out', at: co, date: b.checkout_date, time: b.checkout_time };
  return null;
}
function cdHtml(only) {
  const t = T(), c = cdTarget();
  if (!c || (only && c.kind !== only)) return '';
  const u = (k, l) => `<div><b data-u="${k}">0</b><small>${esc(l)}</small></div>`;
  return `<div class="cd cd-${c.kind}" data-cd="${c.at}" role="timer"><div class="cd-l">${icon(c.kind === 'in' ? 'key' : 'out')}<span>${esc(c.kind === 'in' ? t.cd_in : t.cd_out)}</span></div>
    <div class="cd-n">${u('d', t.cd_d)}${u('h', t.cd_h)}${u('m', t.cd_m)}${u('s', t.cd_s)}</div>
    <div class="small cd-w">${esc(dfmt(c.date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(c.kind === 'in' ? t.from : t.by)} ${esc(SH.t(c.time))}</div></div>`;
}
function tick() {
  document.querySelectorAll('[data-cd]').forEach(el => {
    let s = Math.max(0, Math.floor((Number(el.dataset.cd) - Date.now()) / 1000));
    if (s === 0 && !el.dataset.done) { el.dataset.done = '1'; setTimeout(load, 1500); }
    const v = { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
    el.querySelectorAll('[data-u]').forEach(b => { const x = String(v[b.dataset.u]); const txt = b.dataset.u === 'd' ? x : x.padStart(2, '0'); if (b.textContent !== txt) b.textContent = txt; });
  });
}
setInterval(tick, 1000);

// ---------- arrival: choose how first, then every car in full ----------
let arrMode = null, carDraft = null;
function arrModeNow() { if (V.booking.property_id !== 'kajang2') return 'kk'; const a = V.arrival; return arrMode || (a ? (a.transport === 'car' ? ((a.vehicles || []).length > 1 ? 'multi' : 'one') : a.transport) : ''); }
// Arrival times to choose from: 10:00 AM at the earliest, every 30 minutes until 11:30 PM.
const ETAS = Array.from({ length: 28 }, (_, i) => `${String(10 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
function etaHtml(a) {
  const t = T(), cur = a.eta && a.eta !== 'unsure' ? a.eta : '';
  const opts = ETAS.map(v => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(SH.t(v))}</option>`).join('');
  return `<section class="ar-step" data-after><h3 class="ar-h">${esc(t.eta)}</h3>
    <select name="eta" class="eta-sel" aria-label="${esc(t.eta)}"><option value="" ${!a.eta ? 'selected' : ''} disabled>${esc(t.eta_pick)}</option>${opts}<option value="unsure" ${a.eta === 'unsure' ? 'selected' : ''}>${esc(t.unsure)}</option></select>
    <p class="small muted" data-eta-tip>${esc(t.eta_tip)}</p></section>`;
}
function kkWayHtml() {
  const t = T(), c = V.content, pk = c.parking || {};
  return `<section class="ar-step"><h3 class="ar-h">${esc(t.kk_way)}</h3>
    <div class="grid2">${c.maps ? `<a class="btn btn-primary" href="${esc(c.maps)}" target="_blank" rel="noopener noreferrer">${icon('pin')} Google Maps</a>` : ''}${c.waze ? `<a class="btn btn-line" href="${esc(c.waze)}" target="_blank" rel="noopener noreferrer">Waze</a>` : ''}</div>
    <div class="paybox stack"><b>🅿️ ${esc(t.kk_park_h)}</b><span class="small">${esc(L(pk.summary || {}))}</span>
      ${(pk.rates || []).length ? `<div class="rates">${pk.rates.map(r => `<div class="money-line"><span>${esc(L(r))}</span><b>${esc(typeof r.v === 'string' ? r.v : L(r.v))}</b></div>`).join('')}</div>` : ''}</div>
    <div class="note warn small"><b>🚗 ${esc(t.kk_pub_h)}</b><br>${esc(t.kk_pub)}</div></section>`;
}
function arrivalHtml() {
  const t = T(), a = V.arrival || {}, kj = V.booking.property_id === 'kajang2', mode = arrModeNow();
  const agree = `<section class="ar-step ${mode ? '' : 'hidden'}" data-after><h3 class="ar-h">${esc(t.sec_rules)}</h3>
      <label class="check agree"><input type="checkbox" name="agree_rules" ${V.booking.rules_agreed ? 'checked' : ''}> <span>${esc(t.agree)} · <a href="#s-rules" data-go="rules">${esc(t.readRules)}</a></span></label></section>
    <div class="err hidden" id="aerr" role="alert"></div>
    <button class="btn btn-primary btn-block ${mode ? '' : 'hidden'}" type="submit" data-after>${esc(t.save)}</button>`;
  const R = RT(), q = (h, sub) => `<div class="wz-qh"><h2 class="wz-q">${esc(h)}</h2><p class="wz-qs">${esc(sub)}</p></div>`;
  if (!kj) return `<form id="af" class="ar wz" novalidate><div data-ws="0" data-wt="${esc(R.kq1t)}">${q(R.aq2, R.aq2s)}${kkWayHtml()}</div>
    <div data-ws="1" data-wt="${esc(R.kq2t)}">${q(R.kq2, R.kq2s)}${etaHtml(a)}</div><div data-ws="2" data-wt="${esc(R.kq3t)}">${q(R.kq3, R.kq3s)}${agree}</div></form>`;
  const opts = [['one', '🚗', t.ar_one, t.ar_one_d], ['multi', '🚗🚙', t.ar_multi, t.ar_multi_d], ['ehailing', '🚕', t.grab, t.ar_grab_d], ['other', '🚶', t.ar_other, t.ar_other_d]];
  const c = V.content, pk = c.parking || {}, vq = V.visitor_qr;
  return `<form id="af" class="ar wz" novalidate>
    <div data-ws="0" data-wt="${esc(R.aq1t)}">${q(R.aq1, R.aq1s)}
    <section class="ar-step"><h3 class="ar-h">${esc(t.how)}</h3>
      <div class="opt-grid" role="radiogroup" aria-label="${esc(t.how)}">${opts.map(([v, e, l, d]) => `<label class="opt"><input type="radio" name="mode" value="${v}" ${mode === v ? 'checked' : ''}>
        <span><i aria-hidden="true">${e}</i><b>${esc(l)}</b><small>${esc(d)}</small></span></label>`).join('')}</div></section>
    <div id="cars">${carsHtml(mode)}</div></div>
    <div data-ws="1" data-wt="${esc(R.aq2t)}">${q(R.aq2, R.aq2s)}
      ${(() => { const s0 = (c.checkinSteps || [])[0], im = s0 && (s0.img || s0.ig); return im ? `<figure class="wz-only wz-photo"><img src="${esc(im)}" alt="${esc(L(s0.t) || R.wz_photo)}" width="1280" height="960" loading="lazy"><figcaption>📍 ${esc(R.wz_photo)} · ${esc(c.name)}</figcaption></figure>` : ''; })()}
      <div class="wz-only grid2">${c.maps ? `<a class="btn btn-line" href="${esc(c.maps)}" target="_blank" rel="noopener noreferrer">🗺️ ${esc(t.maps)}</a>` : ''}${c.waze ? `<a class="btn btn-line" href="${esc(c.waze)}" target="_blank" rel="noopener noreferrer">🚘 ${esc(t.waze)}</a>` : ''}</div>
      <div class="wz-only wz-rows"><div class="my-r"><span class="my-i" aria-hidden="true">🛂</span><span class="my-t"><b>${esc(R.wz_guard)}</b><br><span class="small muted">${esc(R.wz_guard_s)}</span></span></div>
      <div class="my-r"><span class="my-i" aria-hidden="true">🅿️</span><span class="my-t"><b>${esc(t.parking)}</b><br><span class="small muted">${esc(pk.summary ? L(pk.summary) : R.wz_park_s)}</span></span></div></div>
      ${etaHtml(a).replace('class="ar-step"', `class="ar-step ${mode ? '' : 'hidden'}"`)}</div>
    <div data-ws="2" data-wt="${esc(R.aq3t)}">${q(R.aq3q, R.aq3qs)}
      ${vq && vq.available && !vq.pdf ? `<div class="wz-only wz-qr"><img class="vform" data-api-src="${gurl('file/visitor-qr')}" alt="${esc(t.td_form)}" width="600" height="848"></div>` : ''}
      <div class="wz-only my-r"><span class="my-i" aria-hidden="true">📝</span><span class="my-t"><b>${esc(t.td_form)}</b><br><span class="small muted">${esc(vq && vq.available ? t.td_form_ok : t.td_form_wait)}</span></span>${vq && vq.available ? '<span class="my-ok" aria-hidden="true">✓</span>' : ''}</div>
      <div class="wz-only"><div class="keyb"><span class="kb-i" aria-hidden="true">💳</span><div><b>${esc(R.wz_key_t)}</b><span>${esc(R.wz_key_s)}</span></div></div></div>
    ${agree}</div></form>`;
}
function carsHtml(mode) {
  const t = T(), kj = V.booking.property_id === 'kajang2';
  if (mode !== 'one' && mode !== 'multi') return '';
  if (!kj) return `<div class="note info small">${esc(t.kkcar)}</div>`;
  const saved = (V.arrival && V.arrival.vehicles) || [];
  const list = carDraft || saved;
  const n = mode === 'one' ? 1 : Math.min(4, Math.max(2, list.length));
  const cars = Array.from({ length: n }, (_, i) => list[i] || (i === 0 ? { driver: V.booking.guest_name } : {}));
  const f = (k, label, v, ph, extra = '') => `<label class="f">${esc(label)} <em class="req" aria-hidden="true">*</em><input name="${k}" value="${esc(v || '')}" placeholder="${esc(ph)}" required aria-required="true" autocomplete="off" ${extra}></label>`;
  return `<section class="ar-step"><h3 class="ar-h">${esc(mode === 'one' ? t.car_reg1 : t.car_regn)}</h3>
    <p class="small muted">${esc(t.car_why)}</p>
    ${mode === 'multi' ? `<div class="ncar" role="group" aria-label="${esc(t.car_count)}"><span class="small"><b>${esc(t.car_count)}</b></span>${[2, 3, 4].map(k => `<button type="button" data-ncar="${k}" aria-pressed="${k === n}">${k}</button>`).join('')}</div>` : ''}
    ${cars.map((c, i) => `<fieldset class="car" data-car="${i}"><legend><span aria-hidden="true">🚗</span> ${esc(t.car_n.replace('{n}', i + 1))}</legend>
      <div class="grid2">${f('plate', t.plate, c.plate, 'WXY 1234', 'autocapitalize="characters"')}${f('driver', t.driver, c.driver, t.driver_ph, 'autocomplete="name"')}
      ${f('model', t.model_only, c.model, 'Perodua Myvi')}${f('colour', t.colour, c.colour, t.colour_ph)}</div></fieldset>`).join('')}
    ${mode === 'multi' ? `<div class="note warn small">${esc(t.car_extra_note)}</div>` : ''}</section>`;
}
function readCars(form) { return [...form.querySelectorAll('[data-car]')].map(fs => Object.fromEntries(['plate', 'model', 'colour', 'driver'].map(k => [k, fs.querySelector(`[name="${k}"]`).value.trim()]))); }

// ---------- payment: amount (direct only) → method (QR or bank) → upload receipt ----------
let payPick = null, payMethod = null;
function payHtml() {
  const t = T(), p = V.payment, b = V.booking;
  let h = '';
  if (!p.lines.length) h += `<div class="note ok">${esc(b.is_platform ? t.pay_platform : t.pay_none)}</div>`;
  else {
    const n = SH.nights(b.checkin_date, b.checkout_date);
    const wz = !!(p.due_sen && p.receiving && !p.under_review);
    if (wz) h += `<div data-ws="0" data-wt="${esc(RT().pq1t)}">`;
    h += payStatus(p) + `<div class="bill pay-card"><div class="rv-hd">${thumb() ? `<img src="${esc(thumb())}" alt="" width="54" height="54">` : ''}<div><b>${esc(b.unit)}</b><span>${esc(dfmt(b.checkin_date))} – ${esc(dfmt(b.checkout_date))} · ${n} ${esc(n > 1 ? t.nights : t.night)} · ${b.pax} ${esc(t.guests.toLowerCase())}</span></div></div>${p.lines.map(l => `<div class="money-line"><span>${esc(chgName(l))}</span><span class="mono">${rm(l.amount_sen)}</span></div>`).join('')}
      <div class="money-line total"><span>${esc(t.total)}</span><span class="mono">${rm(p.total_sen)}</span></div>
      ${p.received_sen ? `<div class="money-line"><span>${esc(t.received)}</span><span class="mono">− ${rm(p.received_sen)}</span></div>` : ''}
      <div class="pc-due ${p.due_sen ? '' : 'ok'}"><span>${esc(p.due_sen ? RT().pc_due : RT().pc_done)}</span><b class="mono">${rm(p.due_sen)}</b></div></div>`;
    if (p.lines.some(l => l.kind === 'deposit')) h += `<p class="small muted">${esc(t.deposit_note)}</p>`;
    if (wz) h += '</div>';
    if (b.is_platform && p.due_sen) h += `<div class="note info small">${esc(t.pay_ota)}</div>`;
    if (p.under_review) { /* the status card at the top says it all */ }
    else if (p.due_sen && p.receiving) h += payFlow(p);
    else if (p.due_sen) h += `<div class="note warn small">${esc(t.pay_soon)}</div>`;
  }
  if (p.proofs && p.proofs.length) h += `<h3 class="mt">${esc(t.proofs)}</h3>` + p.proofs.map(x => `<div class="money-line"><span>${esc(x.created_at)} · ${rm(x.amount_sen)}${x.note ? `<br><span class="small">${esc(x.note)}</span>` : ''}</span>
    <span class="pill ${x.status === 'approved' ? 'ok' : x.status === 'rejected' ? 'bad' : 'warn'}">${esc(t.pst[x.status])}</span></div>`).join('');
  h += `<h3 class="mt">${esc(t.docs)}</h3><p class="small muted">${esc(t.docs_flow)}</p>` + (V.documents.length ? V.documents.map(d => `<a class="money-line doc" href="#" data-api-href="${gurl('docs/' + d.serial + '.pdf')}" target="_blank" rel="noopener"><span>${esc(t.dtypes[d.type] || d.type)} <span class="small muted">${esc(d.serial)}</span></span><span class="small">PDF ↗</span></a>`).join('') : `<p class="small muted">${esc(t.nodocs)}</p>`);
  return `<div class="stack ${p.due_sen && p.receiving && !p.under_review ? 'wz' : ''}" id="paywz">${h}</div>`;
}
function payAmount() { const p = V.payment, pl = p.plan; return payPick === 'lock' && pl && pl.lock_sen ? pl.lock_sen : p.due_sen; }
function payFlow(p) {
  const t = T(), r = p.receiving, pl = p.plan, by = pl ? dfmt(pl.balance_by, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  if (!payPick) payPick = pl && pl.lock_sen ? 'lock' : 'full';
  if (!payMethod || (payMethod === 'bank' && !r.account)) payMethod = r.has_qr || !r.account ? 'qr' : 'bank';
  const amt = payAmount();
  let n = 0; const step = (title) => `<h3 class="ar-h"><span class="num">${++n}</span>${esc(title)}</h3>`;
  let h = '';
  if (pl && pl.lock_sen) {
    const card = (v, title, money, d) => `<label class="opt wide"><input type="radio" name="plan" value="${v}" ${payPick === v ? 'checked' : ''}><span><b>${esc(title)} <span class="mono">${rm(money)}</span></b><small>${esc(d)}</small></span></label>`;
    h += `<section class="pay-step" data-ws="0">${step(t.pp_choose)}<div class="opt-grid one">
      ${card('lock', t.pp_lock, pl.lock_sen, t.pp_lock_d.replace('{bal}', rm(pl.full_sen - pl.lock_sen)).replace('{date}', by))}
      ${card('full', t.pp_full, pl.full_sen, t.pp_full_d)}</div></section>`;
  } else if (pl && V.payment.received_sen > 0) h += `<div class="note warn small">${esc(t.pp_balance.replace('{bal}', rm(pl.full_sen)).replace('{date}', by))}</div>`;
  const methods = [['qr', t.pm_qr], r.account && ['bank', t.pm_bank]].filter(Boolean);
  h += `<section class="pay-step" data-ws="1" data-wt="${esc(RT().pq2t)}">${step(t.pm_choose)}
    ${methods.length > 1 ? `<div class="seg" role="radiogroup">${methods.map(([v, l]) => `<label><input type="radio" name="pm" value="${v}" ${payMethod === v ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>` : ''}
    ${r.has_qr ? `<div class="paybox ${payMethod === 'qr' ? '' : 'hidden'}" data-pm="qr"><img class="payqr" data-api-src="${gurl('file/payqr')}" alt="${esc(t.qr_alt)}" width="260" height="260">
      <p class="center"><b>${esc(t.qr_scan)}</b> <b class="mono" data-amt>${rm(amt)}</b></p><p class="small muted center">${esc(t.qr_tip)}</p></div>`
      : `<div class="paybox ${payMethod === 'qr' ? '' : 'hidden'}" data-pm="qr"><div class="qr-none"><span aria-hidden="true">🔳</span><p><b>${esc(t.qr_none)}</b><br><span class="small">${esc(r.account ? t.qr_none_bank : t.qr_none_wa)}</span></p></div></div>`}
    ${r.account ? `<div class="paybox ${payMethod === 'bank' ? '' : 'hidden'}" data-pm="bank">${payRow(t.bank, r.bank_name || '')}${payRow(t.holder, r.holder || '')}${payRow(t.acct, r.account || '', true)}
      <div class="pr"><span>${esc(t.amount_now)}</span><b class="mono" data-amt>${rm(amt)}</b><button type="button" class="btn btn-soft btn-sm" data-copy-amt>${esc(t.copy)}</button></div></div>` : ''}</section>
    <form id="pf" class="pay-step stack" novalidate data-ws="2" data-wt="${esc(RT().pq3t)}">${step(t.upload)}
      <label class="drop"><input type="file" name="file" accept="image/*,application/pdf" required><span class="drop-i" aria-hidden="true">📎</span><span class="drop-t"><b>${esc(t.file)}</b><small data-fname>${esc(t.file_tip)}</small></span></label>
      <div class="grid2"><label class="f">${esc(t.amount)}<input name="amount" inputmode="decimal" value="${(amt / 100).toFixed(2)}" required></label>
      <label class="f">${esc(t.tdate)}<input type="date" name="date" value="${SH.todayMyt()}"></label></div>
      <label class="f">${esc(t.tref)} <span class="opt">${esc(t.optional)}</span><input name="ref" autocomplete="off"></label>
      <div class="err hidden" id="perr" role="alert"></div><button class="btn btn-primary btn-block" type="submit">${esc(t.send)}</button>
      <p class="small muted">${esc(t.notmoney)}</p></form>`;
  return h;
}
function payRow(k, v, mono) { return `<div class="pr"><span>${esc(k)}</span><b class="${mono ? 'mono' : ''}">${esc(v)}</b><button type="button" class="btn btn-soft btn-sm" data-copy="${esc(v.replace(/\s/g, ''))}">${esc(T().copy)}</button></div>`; }

// ---------- location ----------
function locHtml() {
  const c = V.content, t = T(), pk = c.parking;
  let h = `<div class="loc"><div class="loc-a"><span class="loc-i" aria-hidden="true">📍</span><div><b>${esc(c.name)}</b><div class="small muted">${esc(c.address || L(c.area))}</div></div></div>
    <div class="grid2"><a class="btn btn-primary" href="${esc(c.maps)}" target="_blank" rel="noopener noreferrer">🗺️ ${esc(t.maps)}</a><a class="btn btn-line" href="${esc(c.waze)}" target="_blank" rel="noopener noreferrer">🚘 ${esc(t.waze)}</a></div></div>`;
  if (pk) {
    h += `<div class="park"><div class="park-h"><span aria-hidden="true">🅿️</span><b>${esc(t.parking)}</b></div><p class="park-s">${esc(L(pk.summary))}</p>
      ${(pk.rates || []).length ? `<div class="rates">${pk.rates.map(r => `<div><span>${esc(L(r))}</span><b>${esc(L(r.v))}</b></div>`).join('')}</div>` : ''}</div>`;
    if ((pk.points || []).length) h += `<ul class="ticks boxed">${pk.points.map(p => `<li>${esc(L(p))}</li>`).join('')}</ul>`;
    if ((pk.route || []).length) h += `<p class="small muted swipe">${esc(t.swipe)}</p>${strip(pk.route)}`;
  }
  if (c.visitorPassInfo && (!V.arrival || V.arrival.transport === 'car')) h += `<div class="note info small"><b>${esc(t.visitor)}:</b> ${esc(L(c.visitorPassInfo))}</div>`;
  return `<div class="stack">${h}</div>`;
}

// ---------- step-by-step guides (photos, photo route, video for every step) ----------
const thumbOf = (src) => String(src || '').replace(/-1280\.webp$/, '-640.webp');
function strip(route) {
  return `<div class="strip" role="list">${route.map(r => `<button type="button" role="listitem" class="sp ${r.bad ? 'bad' : ''}" data-zoom="${esc(r.img)}" data-cap="${esc(L(r.t))}">
    <img src="${esc(thumbOf(r.img))}" alt="" loading="lazy" width="640" height="480"><span class="sp-n">${r.bad ? '✕' : esc(r.n == null ? '' : String(r.n))}</span><span class="sp-t">${esc(L(r.t))}</span></button>`).join('')}</div>`;
}
// Step-by-step guide as a pager: one step at a time, left → right, Next / Back, progress bar on top.
const WZ = {}, WZD = {};
function stepCards(steps, fullVid, key = 'g') {
  const t = T(), m = steps.length;
  if (!m) return '';
  const cur = Math.min(WZ[key] || 0, m - 1), done = !!WZD[key];
  return `<div class="wiz ${done ? 'done' : ''}" data-wiz="${esc(key)}" data-n="${m}">
    <div class="wiz-top"><div class="wiz-bar" role="progressbar" aria-valuemin="1" aria-valuemax="${m}" aria-valuenow="${cur + 1}"><i></i></div>
      <span class="wiz-c small"></span>
      ${m >= 5 ? `<div class="wiz-jump" role="group" aria-label="${esc(t.wz_jump)}">${steps.map((s, i) => `<button type="button" data-wj="${i}" class="${i === cur ? 'on' : ''}" aria-label="${esc(t.step_n)} ${i + 1}: ${esc(L(s.t) || '')}" ${i === cur ? 'aria-current="step"' : ''}>${i + 1}</button>`).join('')}</div>` : ''}</div>
    <ol class="gsteps wiz-track">${steps.map((s, i) => {
    const title = L(s.t) || `${t.step_n} ${i + 1}`, main = s.img || s.ig, vid = s.video || fullVid;
    return `<li class="gstep ${i === cur ? 'on' : ''}" data-i="${i}" aria-hidden="${i !== cur}"><div class="gs-h"><span class="num">${i + 1}</span><div><small>${esc(t.stepof.replace('{n}', i + 1).replace('{m}', m))}</small><h3>${esc(title)}</h3></div></div>
      ${main ? `<button type="button" class="gs-img" data-zoom="${esc(main)}" data-cap="${esc(title)}"><img src="${esc(main)}" alt="${esc(title)}" loading="${Math.abs(i - cur) <= 1 ? 'eager' : 'lazy'}" width="1280" height="960"></button>` : ''}
      ${stepCodes(s)}${cardTag(s)}
      ${(() => { const b = L(s.d) || (s.en || s.ms ? L(s) : ''); return sameText(b, title) ? '' : stepText(b); })()}
      ${(s.route || []).length ? `<p class="small muted swipe">${esc(t.swipe)}</p>${strip(s.route)}` : ''}
      ${vid ? `<button type="button" class="btn btn-soft btn-sm vbtn" data-vid="${esc(vid)}" data-vt="${esc(title)}">${icon('play')} ${esc(s.video ? t.vid_step : t.vid_full)}</button>` : ''}</li>`;
  }).join('')}</ol>
    <div class="wiz-done note ok">${esc(t.wz_done)}</div>
    <div class="wiz-nav"><button type="button" class="btn btn-line" data-wprev>‹ ${esc(t.wz_back)}</button><button type="button" class="btn btn-primary" data-wnext></button></div></div>`;
}
// The same steps as one scrolling list of photo cards (check-in full screen): no pager inside a step.
function stepList(steps, fullVid) {
  const t = T(); if (!steps.length) return '';
  return `<div class="gcar" data-gcar><div class="gcar-top"><span class="gcar-c" aria-live="polite">1 / ${steps.length}</span><div class="gcar-bar" aria-hidden="true"><i></i></div></div><ol class="gsteps glist">${steps.map((s, i) => {
    const title = L(s.t) || `${t.step_n} ${i + 1}`, main = s.img || s.ig || ((s.route || [])[0] || {}).img, vid = s.video || fullVid;
    return `<li class="gstep" data-i="${i}"><div class="gs-h"><span class="num">${i + 1}</span><div><h3>${esc(title)}</h3></div></div>
      ${main ? `<button type="button" class="gs-img" data-zoom="${esc(main)}" data-cap="${esc(title)}"><img src="${esc(main)}" alt="${esc(title)}" loading="${i < 2 ? 'eager' : 'lazy'}" width="1280" height="960"><span class="gs-zoom">🔍 ${esc(RT().ci_zoom)}</span></button>` : ''}
      ${stepCodes(s)}${cardTag(s)}${(() => {
        const txt = L(s.d) || (s.en || s.ms ? L(s) : ''), parts = String(txt).split(/(?<=[.!?])\s+(?=[A-Z0-9(“"])/).map(x => x.trim()).filter(Boolean);
        const rest = parts.slice(1).join(' '), hasMore = rest || (s.route || []).length || vid;
        return `${parts[0] && !sameText(parts[0], title) ? stepText(parts[0]) : ''}${hasMore ? `<details class="gs-more"><summary>${esc(RT().ci_rd)}</summary>${rest ? stepText(rest) : ''}
          ${(s.route || []).length ? strip(s.route) : ''}
          ${vid ? `<button type="button" class="btn btn-soft btn-sm vbtn" data-vid="${esc(vid)}" data-vt="${esc(title)}">${icon('play')} ${esc(s.video ? t.vid_step : t.vid_full)}</button>` : ''}</details>` : ''}`;
      })()}</li>`;
  }).join('')}</ol><div class="gcar-nav"><button type="button" class="gcar-b" data-gp aria-label="${esc(t.wz_back)}">‹</button><button type="button" class="gcar-b gcar-n" data-gn>${esc(RT().ci_gn)} ›</button></div></div>`;
}
// A step whose text only repeats its title shows the title once.
const sameText = (a, b) => { const n = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); return !!n(a) && n(a) === n(b); };
// Long step text reads as short lines: one instruction per line, directions (LEFT, RIGHT, B1…) in bold.
function stepText(txt) {
  const parts = String(txt || '').split(/(?<=[.!?])\s+(?=[A-Z0-9(“"])/).map(x => x.trim()).filter(Boolean);
  const bold = (x) => esc(x).replace(/\b([A-Z][A-Z0-9]{2,}|L\d+|B\d+)\b/g, '<b>$1</b>');
  return parts.length > 1 ? `<ul class="sdl">${parts.map(x => `<li>${bold(x)}</li>`).join('')}</ul>` : `<p>${bold(txt)}</p>`;
}
// The codes a step needs, shown big right inside that step (only while access is released).
const STEP_CODES = [[/mail ?room|mailbox/i, /^mailbox_/], [/smart door|door pin|smart lock/i, /^door_pin$/], [/find your bay|your bay ·/i, /^parking_bay$/]];
function stepCodes(s) {
  const t = T(), a = V.access, txt = (s.t && s.t.en) || '' ;
  const hit = STEP_CODES.find(([re]) => re.test(txt) || re.test((s.d && s.d.en) || s.en || '') && /PIN/i.test((s.d && s.d.en) || s.en || ''));
  if (!hit || !a || V.booking.status.guest === 'checked_out') return '';
  const items = (a.items || []).filter(i => hit[1].test(i.k));
  if (a.status === 'released' && items.length) return `<div class="codebig">${items.map(i => `<div class="cb"><span>${esc(lang === 'ms' ? i.ms : i.en)}</span><b class="mono">${esc(i.value)}</b><button type="button" class="btn btn-soft btn-sm" data-copy="${esc(i.value)}">${esc(t.copy)}</button></div>`).join('')}<p class="small">${esc(t.acc_keep)}</p></div>`;
  if (a.status === 'expired' || a.status === 'revoked') return '';
  return `<button type="button" class="codelock" data-go="in-lock"><span aria-hidden="true">🔒</span><span>${esc(a.release_at ? t.lk_short.replace('{time}', relTime(a.release_at)) : t.lk_after)}</span>${icon('right')}</button>`;
}
function wireWiz(root) {
  root.querySelectorAll('[data-wiz]').forEach(w => {
    const key = w.dataset.wiz, n = Number(w.dataset.n), t = T();
    const items = [...w.querySelectorAll('.gstep')], bar = w.querySelector('.wiz-bar'), nx = w.querySelector('[data-wnext]'), pv = w.querySelector('[data-wprev]');
    const draw = (dir) => {
      const i = Math.min(WZ[key] || 0, n - 1), done = !!WZD[key];
      items.forEach((li, k) => { li.classList.toggle('on', k === i); li.setAttribute('aria-hidden', String(k !== i)); li.classList.remove('in-l', 'in-r'); });
      if (dir) items[i].classList.add(dir > 0 ? 'in-r' : 'in-l');
      [i + 1].forEach(k => items[k] && items[k].querySelectorAll('img[loading=lazy]').forEach(im => { im.loading = 'eager'; }));
      bar.querySelector('i').style.width = (done ? 100 : ((i + 1) / n) * 100) + '%';
      bar.setAttribute('aria-valuenow', String(i + 1));
      w.querySelector('.wiz-c').textContent = done ? t.wz_complete : t.stepof.replace('{n}', i + 1).replace('{m}', n);
      w.querySelectorAll('[data-wj]').forEach(b => { const k = Number(b.dataset.wj); b.classList.toggle('on', k === i && !done); b.classList.toggle('past', k < i || done);
        if (k === i) { b.setAttribute('aria-current', 'step'); const row = b.parentElement; row.scrollLeft = b.offsetLeft - row.clientWidth / 2 + b.clientWidth / 2; } else b.removeAttribute('aria-current'); });
      w.classList.toggle('done', done);
      pv.disabled = i === 0;
      nx.textContent = i === n - 1 ? (done ? t.wz_again : t.wz_finish + ' ✓') : t.wz_next + ' ›';
    };
    const go = (d) => {
      const i = WZ[key] || 0;
      if (d > 0 && i === n - 1) { if (WZD[key]) { WZD[key] = false; WZ[key] = 0; draw(-1); } else { WZD[key] = true; draw(); } }
      else { const j = Math.max(0, Math.min(n - 1, i + d)); if (j === i) return; WZ[key] = j; draw(d); }
      const y = w.getBoundingClientRect().top + window.scrollY - 76;
      if (w.getBoundingClientRect().top < 60) window.scrollTo({ top: y, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    nx.onclick = () => go(1); pv.onclick = () => go(-1);
    w.querySelectorAll('[data-wj]').forEach(b => { b.onclick = () => w._goto(Number(b.dataset.wj)); });
    w._goto = (j) => { const i = WZ[key] || 0; if (j === i && !WZD[key]) return; WZD[key] = false; WZ[key] = j; draw(j > i ? 1 : -1); };
    let sx = null, sy = 0;
    const track = w.querySelector('.wiz-track');
    track.addEventListener('touchstart', (e) => { if (e.target.closest('.strip')) { sx = null; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    track.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 60 && Math.abs(dy) < 50) go(dx < 0 ? 1 : -1); }, { passive: true });
    draw();
  });
}
// a step without its own title: the first photo's caption, else the first sentence
function shortTitle(x) {
  if (x.route && x.route[0] && x.route[0].t) return x.route[0].t;
  const o = {}; for (const k of ['en', 'ms']) { const v = String(x[k] || ''); const m = v.match(/^(.{8,70}?[.?!:—])\s/); o[k] = (m ? m[1] : v.slice(0, 60)).replace(/[.:—]$/, '').trim(); }
  return o;
}
function fullVideo(mode, group = 'arrive') {
  const v = V.content.tutorials.filter(x => x.group === group && (!x.mode || x.mode === 'all' || x.mode === mode));
  return v[0] || null;
}
// Video + photo steps for one flow, with a Car / Grab switch that only shows / hides (nothing re-renders).
function tutBlock(group, mode, steps, cls = '', stepsMode = '') {
  const t = T(), R = RT(), c = V.content;
  const vids = (m) => c.tutorials.filter(v => v.group === group && (!v.mode || v.mode === 'all' || v.mode === m));
  const modes = ['car', 'ehailing'].filter(m => vids(m).length);
  if (!modes.length && !steps.length) return '';
  const pane = (m) => { const v = vids(m); return v.length ? `<div class="tut-p" data-tm="${m}" ${m === mode || modes.length < 2 ? '' : 'hidden'}>${videoCard(v[0].id, L(v[0]), v[0].poster)}
    ${v.length > 1 ? `<p class="small muted">${esc(R.tut_more)}</p><div class="stack">${v.slice(1).map(x => videoCard(x.id, L(x), x.poster)).join('')}</div>` : ''}
    ${stepsMode === m && steps.length ? `<h3 class="tut-h">📸 ${esc(R.tut_steps)}</h3>${stepList(steps, null)}` : ''}</div>` : ''; };
  return `<div class="tut ${cls}"><h3 class="tut-h">🎬 ${esc(R.tut_h)}</h3>
    ${modes.length > 1 ? `<div class="seg big" role="group" aria-label="${esc(t.how)}">${modes.map(m => `<button type="button" data-tseg="${m}" aria-pressed="${m === mode}">${m === 'car' ? '🚗 ' + esc(t.car) : '🚕 ' + esc(t.grab)}</button>`).join('')}</div>` : ''}
    ${modes.map(pane).join('')}
    ${!stepsMode && steps.length ? `<h3 class="tut-h">📸 ${esc(R.tut_steps)}</h3>${stepList(steps, null)}` : ''}</div>`;
}
// Sutera Bay: the one card this booking takes (its own label), with the mailbox and card photos.
function myCard() { const c = V.content.cards || {}; return c[V.booking.unit_id] || null; }
function kkCardHtml(where = 'in') {
  const c = V.content, R = RT(), my = myCard();
  if (!my) return '';
  const st = c.checkinSteps || [], mb = st.find(s => s.img && /mailbox/i.test((s.t || {}).en || '')), cd = st.find(s => s.card && s.img);
  const ph = (s, cap) => s ? `<figure class="kc-f"><button type="button" class="gs-img" data-zoom="${esc(s.img)}" data-cap="${esc(cap)}"><img src="${esc(s.img)}" alt="${esc(cap)}" loading="lazy" width="1280" height="960"><span class="gs-zoom">🔍 ${esc(R.ci_zoom)}</span></button><figcaption>${esc(cap)}</figcaption></figure>` : '';
  if (where === 'out') return `<div class="kcard stack"><p class="kc-k">${esc(R.kc_h)}</p><div class="kc-tag"><span aria-hidden="true">🏷️</span><b>${esc(my.card)}</b><small>${esc(L(my.label))}</small></div>
    <p class="small">${esc(R.kc_out.replace('{card}', my.card))}</p></div>`;
  const a = V.access, rel = a && a.status === 'released', mbi = rel && (a.items || []).find(i => i.k === 'mailbox_id'), mbv = mbi && mbi.value;
  const all = Object.values(c.cards);
  return `<div class="kcard stack">
    ${rel ? `<div class="kc-mb"><span>📬 ${esc(R.kc_mbx)}</span>${mbv ? `<b class="mono">${esc(mbv)}</b>` : `<small>${esc(R.kc_mbx_none)}</small>`}</div>` : ''}
    <ol class="kc-steps">
      <li>${esc(mbv ? R.kc_s1.replace('{mb}', mbv) : R.kc_s1n)}</li>
      <li>${esc(R.kc_s2)}
        <ul class="kc-pick">${all.map(x => { const me = x.card === my.card; return `<li class="${me ? 'kc-me' : 'kc-no'}"><span class="kc-ic" aria-hidden="true">${me ? '✅' : '✕'}</span><b>${esc(x.card)}</b><small>${esc(me ? R.kc_take : R.kc_leave)}</small></li>`; }).join('')}</ul></li>
      <li><b>${esc(R.kc_s3)}</b></li>
    </ol>
    <div class="kc-ph2">${ph(mb, R.kc_mb)}${ph(cd, R.kc_cd)}</div></div>`;
}
const cardTag = (s) => { const my = s.card && myCard(); return my ? `<div class="kc-tag sm"><span aria-hidden="true">🏷️</span><b>${esc(my.card)}</b><small>${esc(RT().kc_yours)}</small></div>` : ''; };
function checkinHtml() {
  // Dashboard: one small card (3 steps + Start). Full screen: one step at a time, like the arrival flow.
  const c = V.content, t = T(), R = RT(), kj = V.booking.property_id === 'kajang2', a = V.access, vq = V.visitor_qr;
  const q = (h, sub) => `<div class="wz-qh"><h2 class="wz-q">${esc(h)}</h2><p class="wz-qs">${esc(sub)}</p></div>`;
  const mode = kj ? (ciMode || (V.arrival && V.arrival.transport === 'ehailing' ? 'ehailing' : 'car')) : 'all';
  const steps = kj ? (mode === 'car' ? (c.checkinSteps || []) : (c.ehailingSteps || [])) : (c.checkinSteps || []);
  const fv = fullVideo(mode);
  const keysOk = a && a.status === 'released';
  const row = (n, ic, label, val, ok) => `<button type="button" class="my-r" data-go="in" data-step="${n}"><span class="my-i" aria-hidden="true">${ic}</span><span class="my-t"><b>${esc(label)}</b>${val ? ` · <span class="muted">${esc(val)}</span>` : ''}</span><span class="my-s">${ok ? '✓' : ''} ›</span></button>`;
  const card = `<div class="ci-card stack"><div><h3 class="ci-h">${esc(R.ci_h)}</h3><p class="small muted">${esc(R.ci_s)}</p></div>
    <div class="stack ci-rows">${row(0, '🔑', R.ci1t, keysOk ? R.ci_ready : R.ci_later, keysOk)}
    ${kj ? row(1, '🅿️', R.ci2t, vq && vq.available ? R.ci_ready : t.td_form_wait, vq && vq.available) : row(1, '🧭', R.ci2kt, '', false)}
    ${row(2, '🚶', R.ci3t, R.ci_steps.replace('{n}', steps.length), false)}</div>
    <button type="button" class="btn btn-primary btn-block" data-go="in" data-step="0">${esc(R.ci_go)} ›</button></div>`;
  let w = `<div data-ws="0" data-wt="${esc(R.ci1t)}">${q(R.ci1, R.ci1s)}${accessHtml()}
    ${kj ? `<p class="ci-att" role="note">⚠️ ${esc(R.ci_att)}</p>${accessPosterHtml()}` : kkCardHtml('in')}</div>`;
  if (kj) w += `<div data-ws="1" data-wt="${esc(R.ci2t)}">${q(R.ci2, R.ci2s)}${visitorHtml() || `<div class="note info small">${esc(t.td_form_wait)}</div>`}
    ${mode === 'ehailing' && c.ehailing ? `<div class="note info small">${esc(L(c.ehailing))}</div>` : ''}</div>`;
  else w += `<div data-ws="1" data-wt="${esc(R.ci2kt)}">${q(R.ci2k, R.ci2ks)}${(c.checkinSummary || []).length ? `<ul class="ticks boxed">${c.checkinSummary.map(x => `<li>${esc(L(x))}</li>`).join('')}</ul>` : ''}
    ${c.ehailing ? `<p class="small muted">${esc(L(c.ehailing))}</p>` : ''}</div>`;
  const extra = kj && mode === 'car' ? c.tutorials.filter(v => v.group === 'arrive' && v.mode === 'car' && (!fv || v.id !== fv.id)) : [];
  w += `<div data-ws="2" data-wt="${esc(R.ci3t)}">${q(R.ci3, R.ci3s)}
    ${kj ? `<div class="seg big" role="group" aria-label="${esc(t.how)}"><button type="button" data-ci="car" aria-pressed="${mode === 'car'}">🚗 ${esc(t.car)}</button><button type="button" data-ci="ehailing" aria-pressed="${mode === 'ehailing'}">🚕 ${esc(t.grab)}</button></div>` : ''}
    ${fv ? `<h3 class="tut-h">🎬 ${esc(R.tut_h)}</h3>${videoCard(fv.id, L(fv), fv.poster)}` : ''}
    ${extra.map((v, k) => `<div class="vbig-w"><button type="button" class="vbig" data-vx aria-expanded="false" aria-controls="vx${k}"><span class="vbig-i" aria-hidden="true">☰</span><span class="grow"><b>${esc(L(v))}</b>${kj ? `<small>${esc(R.ci_xv)}</small>` : ''}</span><span class="vbig-c" aria-hidden="true">⌄</span></button><div class="vbig-p" id="vx${k}" hidden>${videoCard(v.id, L(v), v.poster)}</div></div>`).join('')}
    ${steps.length ? `<h3 class="tut-h">📸 ${esc(R.tut_steps)}</h3>` : ''}${stepList(steps, fv && fv.id)}

    <button type="button" class="btn btn-primary btn-block ci-done" data-ci-done>${esc(R.ci_done)}</button></div>`;
  return `${card}<div class="wz ci-wz" id="inwz">${w}</div>`;
}
// The one way to get help: pick a topic → WhatsApp opens with the message ready (the guest presses send).
// Early check-in / late checkout goes to the in-app request when it is open, so the host sees it with the booking.
function helpSheet() {
  const t = T(), b = V.booking, ph = (V.host_whatsapp || '').replace(/\D/g, '');
  const timeOpen = !!document.getElementById('s-time');
  const msg = (k) => window.SHWA.guestHelp({ name: b.guest_name, ref: b.ref, property_id: b.property_id, property: b.property, topic: t.hp_t[k] }, lang);
  const E = { access: '🔑', wifi: '📶', parking: '🚗', time: '🕐', issue: '🛠️', pay: '💳', other: '💬' };
  const keys = ['access', 'wifi', 'parking', 'time', 'issue', 'pay', 'other'];
  const row = (k) => (k === 'time' && timeOpen) ? `<button type="button" class="hp-t" data-hp-time><span aria-hidden="true">${E[k]}</span><b>${esc(t.hp_t[k])}</b>${icon('right')}</button>`
    : `<a class="hp-t" href="https://wa.me/${esc(ph)}?text=${esc(encodeURIComponent(msg(k)))}" target="_blank" rel="noopener noreferrer" data-hp="${k}"><span aria-hidden="true">${E[k]}</span><b>${esc(t.hp_t[k])}</b>${icon('wa')}</a>`;
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="hp-h"><div class="sheet-head"><h2 id="hp-h">${esc(t.hp_title)}</h2><button class="x" aria-label="${esc(t.close)}">×</button></div>
    <div class="stack hp">${ph ? `<p class="small muted">${esc(t.hp_sub)}</p><div class="hp-list">${keys.map(row).join('')}</div>` : `<p>${esc(t.hp_nowa)}</p>`}</div></div>`;
  const last = document.activeElement;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); last && last.focus && last.focus(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  bg.querySelector('.x').onclick = close; bg.addEventListener('click', e => { if (e.target === bg) close(); });
  const tb = bg.querySelector('[data-hp-time]'); if (tb) tb.onclick = () => { close(); showSec('time'); };
  document.addEventListener('keydown', key); document.body.appendChild(bg); bg.querySelector('.x').focus();
}
function videoSheet(id, title) {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-head"><h2>${esc(title)}</h2><button class="x" aria-label="${esc(T().close)}">×</button></div>
    <div class="vframe"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1" title="${esc(title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="no-referrer" allowfullscreen></iframe></div>
    <a class="btn btn-soft btn-sm yt-open" href="https://youtu.be/${esc(id)}" target="_blank" rel="noopener noreferrer">${icon('play')} ${esc(T().ytopen)}</a></div>`;
  const last = document.activeElement;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); last && last.focus && last.focus(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  bg.querySelector('.x').onclick = close; bg.addEventListener('click', e => { if (e.target === bg) close(); });
  document.addEventListener('keydown', key); document.body.appendChild(bg); bg.querySelector('.x').focus();
}
// Full-screen photo viewer. Opens on the tapped photo; swipe or ‹ › to the next one in the same group.
// In a step-by-step guide the group is every photo of every step, so the guest can walk the whole route full screen;
// closing it leaves the guide on the step of the last photo seen.
function zoomFrom(btn) {
  const t = T(), wiz = btn.closest('[data-wiz]');
  const list = btn.closest('.glist');
  const root = wiz || list || btn.closest('.care-pics, .strip, .how, .gs-list, .sec') || btn.parentElement;
  const seen = new Set(); // in a photo list: every step's photos in order, each photo once
  const els = [...root.querySelectorAll('[data-zoom]')].filter(el => { if (!list) return true; if (el !== btn && seen.has(el.dataset.zoom)) return false; seen.add(el.dataset.zoom); return true; });
  const nSteps = list ? list.querySelectorAll(':scope > .gstep').length : 0;
  const items = els.map(el => { const li = el.closest('.gstep'); return { src: el.dataset.zoom, cap: el.dataset.cap || '', step: li ? Number(li.dataset.i) : null, title: li ? (li.querySelector('h3') || {}).textContent || '' : '' }; });
  let i = Math.max(0, els.indexOf(btn));
  const lb = document.createElement('div'); lb.className = 'lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.setAttribute('aria-label', items[i].cap || t.close);
  const multi = items.length > 1;
  lb.innerHTML = `<div class="lb-top"><span class="grow small lb-n" id="lbn"></span><button class="x" aria-label="${esc(t.close)}">×</button></div>
    ${multi ? '<div class="lb-prog" aria-hidden="true"><i></i></div>' : ''}
    <div class="lb-stage"><img id="lbi" alt="">${multi ? `<button class="lb-nav lb-prev" aria-label="${esc(t.prev)}">‹</button><button class="lb-nav lb-next" aria-label="${esc(t.next)}">›</button>` : ''}</div>
    <div class="lb-cap"><b id="lbs" class="lb-step"></b><span id="lbc"></span>${multi ? `<span class="lb-hint">${esc(t.lb_swipe)}</span>
      <div class="lb-btns"><button type="button" class="btn btn-line" data-lbp>‹ ${esc(T().wz_back)}</button><button type="button" class="btn btn-primary" data-lbn>${esc(RT().wz_next)} ›</button></div>` : ''}</div>`;
  const img = lb.querySelector('#lbi');
  const show = (k) => {
    i = (k + items.length) % items.length; const p = items[i];
    img.src = p.src; img.alt = p.cap;
    lb.querySelector('#lbc').textContent = p.cap;
    lb.querySelector('#lbs').textContent = p.step != null ? `${nSteps ? RT().wz_step.replace('{n}', p.step + 1).replace('{m}', nSteps) : t.step_n + ' ' + (p.step + 1)} · ${p.title}` : '';
    const pg = lb.querySelector('.lb-prog i'); if (pg) pg.style.width = ((i + 1) / items.length * 100) + '%';
    const nb = lb.querySelector('[data-lbn]'); if (nb) nb.textContent = i === items.length - 1 ? '✓ ' + T().close : RT().wz_next + ' ›';
    lb.querySelector('#lbn').textContent = multi ? `${i + 1} / ${items.length}` : '';
    [i - 1, i + 1].forEach(n => { const q = items[(n + items.length) % items.length]; if (q) { const pre = new Image(); pre.src = q.src; } });
  };
  const close = () => { lb.remove(); document.removeEventListener('keydown', key); if (wiz && wiz._goto && items[i].step != null) wiz._goto(items[i].step); btn.focus && btn.focus({ preventScroll: true }); };
  const key = (e) => { if (e.key === 'Escape') close(); else if (multi && e.key === 'ArrowLeft') show(i - 1); else if (multi && e.key === 'ArrowRight') show(i + 1); };
  lb.querySelector('.x').onclick = close;
  if (multi) { lb.querySelector('.lb-prev').onclick = () => show(i - 1); lb.querySelector('.lb-next').onclick = () => show(i + 1);
    lb.querySelector('[data-lbp]').onclick = () => show(i - 1); lb.querySelector('[data-lbn]').onclick = () => (i === items.length - 1 ? close() : show(i + 1)); }
  const stage = lb.querySelector('.lb-stage');
  let x0 = null, y0 = null;
  stage.addEventListener('pointerdown', e => { if (e.isPrimary) { x0 = e.clientX; y0 = e.clientY; } });
  stage.addEventListener('pointerup', e => { if (x0 === null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (multi && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) show(i + (dx < 0 ? 1 : -1));
    else if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && e.target === stage) close(); });
  document.addEventListener('keydown', key); document.body.appendChild(lb); show(i); lb.querySelector('.x').focus();
}

let ciMode = null;
function videoCard(id, title, poster) {
  return `<div class="tour"><div class="frame" data-yt="${esc(id)}">${poster ? `<img src="${esc(poster)}" alt="" loading="lazy" width="640" height="360">` : ''}
    <button class="play" aria-label="${esc(T().playvid)}: ${esc(title)}"><span>${icon('play')}</span></button></div>
    <div class="row"><b class="grow small">${esc(title)}</b><a class="btn btn-soft btn-sm yt-open" href="https://youtu.be/${esc(id)}" target="_blank" rel="noopener noreferrer">${icon('play')} ${esc(T().ytopen)}</a></div></div>`;
}
// A locked thing, shown the same way everywhere: what it is, when it opens, what is still needed (tap to go there).
function lockCard(title, when, conds = [], id = '') {
  const t = T();
  return `<div class="lockc" role="status"${id ? ` id="s-${id}"` : ''}><div class="lk-h"><span class="lk-i" aria-hidden="true">🔒</span><div><b>${esc(title)}</b><small>${esc(when)}</small></div></div>
    ${conds.length ? `<ul class="lk-l">${conds.map(c => `<li class="${c.ok ? 'ok' : ''}">${c.ok ? `<span class="lk-m" aria-hidden="true">✓</span><span>${esc(c.label)}</span><span class="sr-only">${esc(t.td_st_done)}</span>`
      : `<button type="button" data-go="${c.go}"><span class="lk-m" aria-hidden="true"></span><span>${esc(c.label)}</span><span class="sr-only">${esc(t.td_st_todo)}</span>${icon('right')}</button>`}</li>`).join('')}</ul>` : ''}</div>`;
}
function accessConds() {
  const t = T(), b = V.booking, p = V.payment;
  const c = [{ ok: !!V.arrival && b.rules_agreed, label: t.why.arrival, go: 'arrival' }];
  if (p.total_sen > 0) c.push({ ok: !p.due_sen, label: p.under_review ? t.lk_pay_wait : t.why.payment, go: 'pay' });
  return c;
}
// One big, calm payment status, so the guest never has to ask "did you get it?"
function payStatus(p) {
  const t = T(), last = (p.proofs || [])[0];
  if (p.under_review) return `<div class="paystat wait" role="status"><span class="ps-i" aria-hidden="true">⏳</span><div><b>${esc(t.ps_wait)}</b><p>${esc(t.ps_wait_p)}</p>${last ? `<small>${esc(t.ps_sent.replace('{rm}', rm(last.amount_sen)).replace('{date}', dfmt(last.created_at)))}</small>` : ''}</div></div>`;
  if (!p.due_sen && p.received_sen) return `<div class="paystat ok" role="status"><span class="ps-i" aria-hidden="true">✓</span><div><b>${esc(t.ps_ok)}</b><p>${esc(t.ps_ok_p)}</p></div></div>`;
  if (p.due_sen && last && last.status === 'rejected') return `<div class="paystat bad" role="status"><span class="ps-i" aria-hidden="true">!</span><div><b>${esc(t.ps_bad)}</b><p>${esc(last.note || t.ps_bad_p)}</p><small>${esc(t.ps_bad_s)}</small></div></div>`;
  return '';
}

function accessHtml() {
  const t = T(), a = V.access;
  if (!a || V.booking.status.booking !== 'confirmed') return '';
  const time = relTime(a.release_at);
  if (a.status === 'released' && a.items.length) return `<div class="card access stack"><h3>${icon('key')} ${esc(t.acc_title)}</h3>
    ${a.items.map(i => `<div class="code-row"><span>${esc(lang === 'ms' ? i.ms : i.en)}</span><b class="mono code">${esc(i.value)}</b></div>`).join('')}<p class="small muted">${esc(t.acc_keep)}</p></div>`;
  if (a.status === 'expired' || a.status === 'revoked') return `<div class="note small">${esc(t.acc_end)}</div>`;
  if (a.status === 'authorized') return lockCard(t.lk_access, t.lk_open_at.replace('{time}', time), accessConds(), 'in-lock');
  if (a.status === 'pending') return lockCard(t.lk_access, a.release_at ? t.lk_open_at.replace('{time}', time) : t.lk_after, accessConds(), 'in-lock');
  return lockCard(t.lk_access, t.lk_after, accessConds(), 'in-lock');
}
function visitorHtml() {
  const t = T(), v = V.visitor_qr;
  if (!v) return '';
  return v.available ? `<div class="card stack"><h3>${esc(t.vq_title)}</h3>${v.pdf ? '' : `<div class="vform-box"><img class="vform" data-api-src="${gurl('file/visitor-qr')}" alt="${esc(t.vq_title)}" width="600" height="848"><span class="vf-load">${esc(t.vq_loading)}</span><span class="vf-err">${esc(t.vq_err)}</span></div>`}<p class="small muted">${esc(t.vq_show)}</p><a class="btn btn-line btn-block" href="#" data-api-href="${gurl('file/visitor-qr')}" target="_blank" rel="noopener">${esc(t.vq_open)}</a></div>`
    : `<div class="note info small"><b>${esc(t.vq_title)}:</b> ${esc(t.vq_wait)}</div>`;
}
// Emoji for each guide / facility item, from its title first, then its icon name.
const TIP_E = [[/aircond|air-cond/i, '❄️'], [/airflow|fan/i, '🌬️'], [/coway|dispenser|penapis/i, '🚰'], [/water heater|pemanas/i, '🚿'], [/smart door|lock|kunci pintu/i, '🔐'],
  [/rubbish|sampah/i, '🗑️'], [/fridge|microwave|peti sejuk/i, '🧊'], [/iron|hair|seterika/i, '👔'], [/cup|cutlery|knife|knives|cawan/i, '🍴'], [/kitchenette|kitchen|dapur/i, '🍳'],
  [/housekeeping-only|housekeeping only/i, '🚫'], [/delivery|parcel/i, '📦'], [/pool|kolam/i, '🏊'], [/playground|taman permainan/i, '🛝'], [/surau|prayer/i, '🕌'],
  [/garden|taman/i, '🌿'], [/wi-?fi/i, '📶'], [/card|key|kad/i, '🔑'], [/your space|ruang anda/i, '🏠'], [/gym/i, '🏋️'], [/door|pintu/i, '🚪']];
const IC_E = { sun: '☀️', info: 'ℹ️', cook: '🍳', key: '🔑', bulb: '💡', trash: '🗑️', home: '🏠', lock: '🔒', pool: '🏊', kid: '🛝', moon: '🕌', wifi: '📶', door: '🚪', car: '🚗', tv: '📺', bath: '🛁', users: '👥', view: '🌇' };
const tipE = (x) => { const s = (x.t && (x.t.en + ' ' + (x.t.ms || ''))) || ''; const hit = TIP_E.find(([re]) => re.test(s)); return hit ? hit[1] : (IC_E[x.ic] || '✨'); };
const HG_E = { kitchen: ['🚰', '🧊', '🍴', '🍳'], door: ['🔐', '🗑️', '🚫', '📦', '🚪', '🔒'] };
const HG_IC = { room: '🛏️', kitchen: '🍳', door: '🚪', fac: '🏢', vid: '▶️' };
const hgTabs = {};
// Topic tabs: one pane at a time; the pick survives re-renders.
function topicTabs(id, list) {
  const keys = list.filter(x => x.html);
  if (!keys.length) return '';
  if (keys.length === 1) return keys[0].html;
  const on = keys.some(x => x.k === hgTabs[id]) ? hgTabs[id] : keys[0].k;
  return `<div class="stack hg" data-hgid="${id}"><p class="small muted hg-l">${esc(T().hg_pick)}</p><div class="hg-tabs" role="tablist">${keys.map(x => `<button type="button" role="tab" class="hg-t${x.k === on ? ' on' : ''}" data-hg="${x.k}" aria-selected="${x.k === on}"><span aria-hidden="true">${x.ic}</span><b>${esc(x.label)}</b>${x.n != null ? `<small>${x.n}</small>` : ''}</button>`).join('')}</div>
    ${keys.map(x => `<div class="stack hg-p" role="tabpanel" data-hgp="${x.k}" ${x.k === on ? '' : 'hidden'}>${x.html}</div>`).join('')}</div>`;
}
function homeHtml() {
  const c = V.content, t = T();
  // Short tips first, unless the full house guide already covers the same item (no repeats).
  const guide = c.homeGuide || [], gt = guide.map(g => L(g.t).toLowerCase());
  const ge = new Set(guide.map(tipE).filter(e => ['🔐', '🗑️', '🚿', '🚰', '❄️'].includes(e)));
  const tips = (c.homeTips || []).filter(x => !gt.some(g => g.startsWith(L(x.t).toLowerCase())) && !ge.has(tipE(x)));
  const items = [...tips, ...guide];
  const card = (x, extra = '') => `<div class="tip"><span class="tip-e" aria-hidden="true">${tipE(x)}</span><div><b>${esc(L(x.t))}</b>${extra}<div class="small">${esc(L(x.d || x.notes || ''))}</div></div></div>`;
  const grpOf = (x) => { const e = tipE(x); return HG_E.kitchen.includes(e) ? 'kitchen' : HG_E.door.includes(e) ? 'door' : 'room'; };
  const tiles = (arr) => arr.length ? `<div class="tips">${arr.map(x => card(x)).join('')}</div>` : '';
  const tut = c.tutorials.filter(v => v.group === 'house' || v.group === 'co-before');
  // One topic at a time: Room · Kitchen · Door & rubbish · Facilities · Videos
  const panes = {
    room: tiles(items.filter(x => grpOf(x) === 'room')),
    kitchen: tiles(items.filter(x => grpOf(x) === 'kitchen')) + howtoHtml(),
    door: tiles(items.filter(x => grpOf(x) === 'door')) + (c.lockTip ? `<div class="note info small">🔐 ${esc(L(c.lockTip))}</div>` : ''),
    fac: (c.facilities || []).length ? `<div class="tips">${c.facilities.map(f => card(f, `<div class="tip-meta">${f.where ? `<span>📍 ${esc(L(f.where))}</span>` : ''}${f.hours ? `<span>🕘 ${esc(L(f.hours))}</span>` : ''}</div>`)).join('')}</div>` : '',
    vid: tut.length ? `<div class="stack">${tut.map(v => videoCard(v.id, L(v), v.poster)).join('')}</div>` : '',
  };
  const n = { room: items.filter(x => grpOf(x) === 'room').length, kitchen: items.filter(x => grpOf(x) === 'kitchen').length + (c.howto || []).length, door: items.filter(x => grpOf(x) === 'door').length, fac: (c.facilities || []).length, vid: tut.length };
  return topicTabs('home', Object.keys(panes).map(k => ({ k, ic: HG_IC[k], label: t.hg[k], n: n[k], html: panes[k] })));
}
const RULE_E = { nosmoke: '🚭', paw: '🐾', party: '🔇', ban: '🚫', moon: '🌙', bulb: '💡', trash: '🗑️', bed: '🛏️', bath: '🚿', broom: '🧹', alert: '⚠️', sofa: '🛋️', users: '👥', kid: '🧒', clock: '⏰', cook: '🍳', key: '🔑', door: '🚪' };
const RULE_KEY = new Set(['nosmoke', 'trash', 'bath', 'alert', 'users', 'clock']);
// Care section: what matters most, with real "don't leave it like this" photos (tap to zoom).
function careHtml() {
  const t = T(), c = V.content.care;
  if (!c || !(c.items || []).length) return '';
  const pics = (x) => { const imgs = (x.img || []).filter(Boolean); return imgs.length ? `<div class="care-pics">${imgs.map(src => `<button type="button" class="cp ${x.lock ? 'lock' : x.good ? 'ok' : 'bad'}" data-zoom="${esc(src)}" data-cap="${esc(L(x.t))}">
    <img src="${esc(thumbOf(src))}" alt="" loading="lazy" width="640" height="480"><span class="cp-n" aria-hidden="true">${x.lock ? '🔒' : x.good ? '✓' : '✕'}</span></button>`).join('')}</div>` : ''; };
  return `<h3 class="rh">🏠 ${esc(t.care_h)}</h3>${c.intro ? `<p class="small">${esc(L(c.intro))}</p>` : ''}
    ${(c.items || []).some(x => (x.img || []).length) ? `<p class="small"><b>✕ ${esc(t.care_ex)}</b></p>` : ''}
    <div class="care">${c.items.map(x => `<div class="care-i ${x.lock ? 'lock' : ''}"><div class="tip"><span class="tip-e" aria-hidden="true">${x.lock ? '🔒' : (RULE_E[x.ic] || '•')}</span><div><b>${esc(L(x.t))}</b><div class="small">${esc(L(x.d))}</div></div></div>${pics(x)}</div>`).join('')}</div>
    ${c.deposit ? `<div class="note warn small">⚠️ ${esc(L(c.deposit))}</div>` : ''}`;
}
// Step-by-step how-tos (stove, microwave): steps with photos, settings tables, strict rules.
function howtoHtml() {
  const t = T(), list = V.content.howto || [];
  const rows = (a) => `<div class="howt">${a.map(r => `<div><span class="he" aria-hidden="true">${r.e}</span><div><b class="hv">${esc(L(r.v))}</b><span>${esc(L(r.t))}</span></div></div>`).join('')}</div>`;
  return list.map(h => `<details class="how"><summary><span aria-hidden="true">${h.e}</span> ${esc(L(h.t))}</summary><div class="stack">
    ${h.intro ? `<p class="small">${esc(L(h.intro))}</p>` : ''}
    ${h.img ? `<button type="button" class="gs-img" data-zoom="${esc(h.img)}" data-cap="${esc(L(h.t))}"><img src="${esc(h.img)}" alt="${esc(L(h.t))}" loading="lazy" width="1280" height="960"></button>` : ''}
    ${(h.steps || []).length ? stepCards(h.steps, null, 'how-' + h.id) : ''}
    ${(h.notes || []).map(n => `<div class="note warn small">⚠️ ${esc(L(n))}</div>`).join('')}
    ${(h.power || []).length ? `<h3 class="rh">⚡ ${esc(t.how_power)}</h3>${rows(h.power)}` : ''}
    ${(h.foods || []).length ? `<h3 class="rh">🍽️ ${esc(t.how_foods)}</h3>${rows(h.foods)}${h.foodsNote ? `<p class="small muted">${esc(L(h.foodsNote))}</p>` : ''}` : ''}
    ${(h.rules || []).length ? `<h3 class="rh">🚫 ${esc(t.how_rules)}</h3><ul class="rules2">${h.rules.map(r => `<li class="key"><span class="re" aria-hidden="true">⚠️</span><span>${esc(L(r))}</span></li>`).join('')}</ul>` : ''}
  </div></details>`).join('');
}
const RG = { no: ['nosmoke', 'paw', 'party', 'ban'], time: ['moon', 'users', 'clock'], safe: ['kid', 'alert', 'key', 'door'] };
function rulesPosterHtml() {
  const t = RT(), rules = V.content.rules || []; if (!rules.length) return '';
  const inG = (g) => rules.filter(r => RG[g].includes(r.ic)), care = rules.filter(r => !Object.values(RG).flat().includes(r.ic));
  const tile = (r, cls) => `<div class="${cls}"><b aria-hidden="true">${RULE_E[r.ic] || '•'}</b><span>${esc(L(r))}</span></div>`;
  const list = (arr) => `<div class="rp-l">${arr.map(r => `<div class="${RULE_KEY.has(r.ic) ? 'hot' : ''}"><b aria-hidden="true">${RULE_E[r.ic] || '•'}</b><span>${esc(L(r))}</span></div>`).join('')}</div>`;
  const grp = (h, body) => `<div class="rp-g"><h4>${esc(h)}</h4>${body}</div>`;
  const safe = inG('safe');
  return `<div class="poster rp"><div class="pt pt-rules"><small>${esc(V.content.name || '').toUpperCase()}</small><h3>${esc(t.rp_h)}</h3><p>${esc(t.rp_sub)}</p></div>
    ${inG('no').length ? grp(t.rg_no, `<div class="rp-no">${inG('no').map(r => tile(r, '')).join('')}</div>`) : ''}
    ${inG('time').length ? grp(t.rg_time, `<div class="rp-tm">${inG('time').map(r => tile(r, '')).join('')}</div>`) : ''}
    ${care.length ? grp(t.rg_care, list(care)) : ''}
    ${grp(t.rg_safe, (isKj() ? `<div class="rp-l"><div class="hot"><b aria-hidden="true">💳</b><span>${esc(t.ap1)} · ${esc(t.ap2)}</span></div></div>` : '') + (safe.length ? list(safe) : ''))}
  </div>`;
}
function rulesHtml() {
  const t = T(), c = V.content;
  if ((c.rules || []).length) return topicTabs('rules', [
    { k: 'rules', ic: '📋', label: t.rt_tabs.rules, html: accessPosterHtml() + rulesPosterHtml() },
    { k: 'care', ic: '🏠', label: t.rt_tabs.care, html: careHtml() },
    { k: 'fees', ic: '⚠️', label: t.rt_tabs.fees, html: chargesHtml() }]);
  return rulesListHtml();
}
function chargesHtml() {
  const t = T();
  return (V.content.charges || []).length ? `<h3 class="rh">⚠️ ${esc(t.charges_h)}</h3><div class="chg">${V.content.charges.map(c => `<div><span aria-hidden="true">${c.e}</span><span>${esc(L(c))}</span><b>${esc(L(c.v))}</b></div>`).join('')}</div>${V.content.chargesNote ? `<p class="small muted">${esc(L(V.content.chargesNote))}</p>` : ''}` : '';
}
function rulesListHtml() {
  const t = T(), rules = V.content.rules || [];
  const li = (r) => `<li class="${RULE_KEY.has(r.ic) ? 'key' : ''}"><span class="re" aria-hidden="true">${RULE_E[r.ic] || '•'}</span><span>${esc(L(r))}</span></li>`;
  const key = rules.filter(r => RULE_KEY.has(r.ic)), rest = rules.filter(r => !RULE_KEY.has(r.ic));
  return `<div class="stack">${key.length ? `<h3 class="rh">⭐ ${esc(t.rules_key)}</h3><ul class="rules2">${key.map(li).join('')}</ul>` : ''}
    ${rest.length ? `<h3 class="rh">${esc(t.rules_all)}</h3><ul class="rules2">${rest.map(li).join('')}</ul>` : ''}
    ${careHtml()}
    ${(V.content.charges || []).length ? `<h3 class="rh">⚠️ ${esc(t.charges_h)}</h3><div class="chg">${V.content.charges.map(c => `<div><span aria-hidden="true">${c.e}</span><span>${esc(L(c))}</span><b>${esc(L(c.v))}</b></div>`).join('')}</div>${V.content.chargesNote ? `<p class="small muted">${esc(L(V.content.chargesNote))}</p>` : ''}` : ''}</div>`;
}
function outHtml() {
  const c = V.content, t = T(), co = V.checkout, b = V.booking;
  let h = '';
  if (co.done) return `<div class="stack"><div class="note ok">${esc(t.ck_done)}</div>${refundCard()}</div>`; // stay over: only the refund matters now
  else {
    const cd = cdHtml('out');
    h += cd || (b.status.booking === 'confirmed' ? `<div class="when"><span aria-hidden="true">⏰</span><span>${esc(t.checkout)}: <b>${esc(dfmt(b.checkout_date, { weekday: 'long', day: 'numeric', month: 'long' }))}</b> · ${esc(t.by)} ${esc(SH.t(b.checkout_time))}</span></div>` : '');
  }
  if ((c.checkoutMust || []).length) h += `<div class="must"><h3>⭐ ${esc(t.must_title)}</h3><p class="small">${esc(t.must_sub)}</p>
    <ol class="must-list">${c.checkoutMust.map(m => `<li><span class="re" aria-hidden="true">${m.e}</span><span>${esc(L(m))}</span></li>`).join('')}</ol></div>`;
  if (c.refuse) {
    const rv = c.tutorials.find(v => v.id === c.refuse.video);
    h += `<div class="card stack"><h3>🗑️ ${esc(t.refuse_title)}</h3><p>${esc(L(c.refuse.d))}</p>${(c.refuse.route || []).length ? `<p class="small muted swipe">${esc(t.swipe)}</p>${strip(c.refuse.route)}` : ''}
      ${rv ? `<button type="button" class="btn btn-soft btn-sm vbtn" data-vid="${esc(rv.id)}" data-vt="${esc(L(rv))}">${icon('play')} ${esc(t.refuse_vid)}</button>` : ''}</div>`;
  }
  if ((c.checkoutBefore || []).length) h += `<details class="more"><summary>${esc(t.full_list)} (${c.checkoutBefore.length})</summary><ul class="ticks">${c.checkoutBefore.map(x => `<li>${esc(L(x))}</li>`).join('')}</ul></details>`;
  const ov = c.tutorials.find(v => v.group === 'checkout');
  if ((c.checkoutRoute || []).length) h += `<h3 class="rh">🔑 ${esc(t.route)}</h3>${ov ? `<div class="fullvid">${videoCard(ov.id, L(ov), ov.poster)}</div>` : ''}${stepCards(c.checkoutRoute.map(x => ({ t: shortTitle(x), d: x, route: x.route, ig: x.ig, card: x.card })), ov && ov.id, 'out')}`;
  const more = c.tutorials.filter(v => v.group === 'checkout' && (!ov || v.id !== ov.id));
  if (more.length) h += `<div class="stack">${more.map(v => videoCard(v.id, L(v), v.poster)).join('')}</div>`;
  if (!co.done) {
    if (co.open) h += checkoutForm();
    else if (b.status.booking === 'confirmed') h += lockCard(t.lk_out, t.lk_open_at.replace('{time}', dfmt(b.checkin_date)), [{ ok: b.status.guest === 'checked_in', label: t.lk_out_need, go: 'in' }]);
  }
  return `<div class="stack">${h}</div>`;
}
function destForm(prefix) {
  const t = T(), r = V.refund;
  return `<fieldset class="fs stack" id="${prefix}rf"><legend>${esc(t.rf_title)}</legend><p class="small muted">${esc(t.rf_why)}</p>
    <div class="seg"><label><input type="radio" name="rkind" value="bank" checked><span>${esc(t.rf_bank)}</span></label><label><input type="radio" name="rkind" value="duitnow_qr"><span>${esc(t.rf_qr)}</span></label></div>
    <div data-rk="bank" class="stack"><label class="f">${esc(t.rf_bankname)}<select name="bank_name"><option value=""></option>${r.banks.map(b => `<option value="${esc(b)}">${esc(b === 'Other' ? T().bank_other : b)}</option>`).join('')}</select></label>
      <label class="f">${esc(t.rf_acct)}<input name="account" inputmode="numeric" autocomplete="off"></label></div>
    <div data-rk="duitnow_qr" class="stack hidden"><label class="f">${esc(t.rf_qrfile)}<input type="file" name="rqr" accept="image/*"></label></div>
    <label class="f">${esc(t.rf_holder)}<input name="holder" autocomplete="name" value="${esc(V.booking.guest_name)}"></label></fieldset>`;
}
function readDest(form) {
  const kind = form.elements.rkind.value;
  return (async () => kind === 'bank'
    ? { kind, bank_name: form.elements.bank_name.value, account: form.elements.account.value, holder: form.elements.holder.value }
    : { kind, holder: form.elements.holder.value, qr: form.elements.rqr.files[0] ? await SH.readFile(form.elements.rqr.files[0], 1400) : null })();
}
function checkoutForm() {
  const t = T(), r = V.refund;
  const askRefund = r && r.needs_details && !r.destination;
  // one thing per screen: checklist → key photo → (refund details) → check & submit
  const kj = isKj(), first = V.checkout.items.filter(k => !(kj && ['car_down', 'key_returned'].includes(k)));
  const steps = [[t.co_s1, `<div class="stack">${first.map(k => `<label class="check"><input type="checkbox" name="ck_${k}"> <span>${esc(t.ck[k])}</span></label>`).join('')}</div>`],
    [t.co_s2, `<label class="f">${esc(t.ck_photo)}<input type="file" name="key_photo" accept="image/*" capture="environment"></label><p class="small muted">${esc(t.ck_photo_tip)}</p>
    <label class="check"><input type="checkbox" name="nophoto"> <span>${esc(t.ck_nophoto)}</span></label>
    <label class="f hidden" id="conote">${esc(t.ck_note)}<textarea name="exception_note" rows="2"></textarea></label>`]];
  if (kj && V.checkout.items.includes('key_returned')) steps.splice(1, 1, [RT().kco_s, tutBlock('checkout', V.arrival && V.arrival.transport === 'ehailing' ? 'ehailing' : 'car', (V.content.checkoutRoute || []).map(x => ({ t: shortTitle(x), d: x, route: x.route, ig: x.ig, card: x.card })), 'wz-only', 'car') + kjCheckoutStep() + `<div class="co-ph stack"><b>📸 ${esc(t.co_s2)}</b>${steps[1][1]}</div>`, 'kj']);
  if (askRefund) steps.push([t.co_s3, destForm('co') + `<p class="small muted">${esc(t.rf_later)}</p>`]);
  steps.push([t.co_s4, '<ul class="ticks" id="cosum"></ul>']);
  return `<form id="cof" class="card stack cowiz" novalidate data-n="${steps.length}"><h3>${esc(t.ck_title)}</h3>
    <div class="wiz-top"><div class="wiz-bar" role="progressbar" aria-valuemin="1" aria-valuemax="${steps.length}" aria-valuenow="1"><i></i></div><span class="wiz-c small"></span></div>
    ${steps.map(([h, body, kind], i) => `<div class="costep stack" data-cs="${i}" data-ck="${kind || (i === 0 ? 'list' : body.includes('key_photo') ? 'photo' : '')}" ${i ? 'hidden' : ''}><h4><span class="cs-n">${i + 1}. </span>${esc(h)}</h4>${body}</div>`).join('')}
    <div class="err hidden" id="coerr" role="alert"></div>
    <button class="swipe" type="submit" hidden aria-describedby="swhint"><span class="sw-k" aria-hidden="true">»</span><span class="sw-t">${esc(RT().swipe)}</span></button>
    <p class="small muted center sw-hint" id="swhint" hidden>${esc(RT().swipe_hint)}</p>
    <div class="wiz-nav"><button type="button" class="btn btn-line" data-cprev>‹ ${esc(t.wz_back)}</button><button type="button" class="btn btn-primary" data-cnext>${esc(t.co_next)}</button></div></form>`;
}
function refundCard() {
  const t = T(), r = V.refund;
  if (!r) return '';
  const st = r.status || 'awaiting_inspection', dd = r.destination, fin = ['transferred', 'zero'].includes(st);
  const done = [st !== 'awaiting_inspection', !!dd || !r.needs_details || fin, ['ready', 'transferred', 'zero'].includes(st), fin], cur = done.indexOf(false);
  const amt = st === 'transferred' ? [t.rt_paid, r.transferred_sen] : r.refund_due_sen != null ? [t.rt_due, r.refund_due_sen] : [t.rt_held, r.received_sen];
  const now = st === 'failed' ? t.rs.failed : st === 'disputed' ? t.rs.disputed : st === 'zero' ? t.rt_zero : st === 'transferred' ? t.rt_ok : [dd || !r.needs_details ? t.rt_n0 : t.rt_n0d, t.rt_n1, t.rt_n2, t.rt_n3][cur];
  const dot = (i) => `<u class="${done[i] ? 'd' : i === cur ? 'c' : ''}" aria-hidden="true">${done[i] ? '✓' : i + 1}</u>`;
  let h = `<div class="card stack rfc${st === 'transferred' ? ' paid' : ''}" id="rcard"><div class="rf-hero"><div class="row between"><span class="nx-e">${esc(t.rs_title)}</span><span class="pill ${st === 'transferred' ? 'ok' : ['failed', 'disputed', 'awaiting_details'].includes(st) ? 'warn' : 'info'}">${esc(t.rs[st] || st)}</span></div>
    <small>${esc(amt[0])}</small><b class="mono">${rm(amt[1])}</b></div>
    <div class="trk rf-trk" role="img" aria-label="${esc(t.rt.map((x, i) => `${x}${done[i] ? ' ✓' : ''}`).join(', '))}"><div class="trk-l">${t.rt.map((_, i) => dot(i) + (i < 3 ? `<i class="${done[i + 1] || (done[i] && i + 1 === cur) ? 'd' : ''}"></i>` : '')).join('')}</div>
    <div class="trk-t">${t.rt.map((x, i) => `<span class="${i === cur ? 'c' : ''}">${esc(x)}</span>`).join('')}</div></div>
    <div class="rf-now${fin ? ' ok' : ['failed', 'disputed'].includes(st) ? ' warn' : ''}"><small>${esc(fin ? t.rt_done : t.rt_now)}</small><p>${esc(now)}</p>${st === 'transferred' ? `<button type="button" class="btn btn-soft btn-sm" data-go="pay">🧾 ${esc(t.rt_docs)}</button>` : ''}</div>`;
  h += `<div class="rf-money">`;
  h += `<div class="money-line"><span>${esc(t.rs_received)}</span><span class="mono">${rm(r.received_sen)}</span></div>`;
  for (const d of r.deductions) h += `<div class="money-line"><span>${esc(d.reason)}${d.evidence ? ` · <a href="#" data-api-href="${gurl('evidence/' + d.evidence)}" target="_blank" rel="noopener">${esc(t.rs_photo)}</a>` : ''}</span><span class="mono">− ${rm(d.amount_sen)}</span></div>`;
  if (r.credit_sen) h += `<div class="money-line"><span>${esc(t.rs_credit)}</span><span class="mono">${rm(r.credit_sen)}</span></div>`;
  if (r.refund_due_sen != null || r.transferred_sen) h += `<div class="money-line total"><span>${esc(t.rs_refund)}</span><span class="mono">${rm(st === 'transferred' ? r.transferred_sen : r.refund_due_sen)}</span></div>`;
  h += `</div>`;
  if (dd) h += `<p class="small">${esc(t.rs_dest)}: <b>${esc(dd.holder)}</b> · ${dd.kind === 'bank' ? esc(dd.bank_name) + ' ' + esc(dd.account_masked) : 'DuitNow QR'}</p>`;
  const canEdit = st !== 'transferred' && st !== 'zero' && r.needs_details;
  if (canEdit && (!dd || st === 'failed')) h += `<form id="rdf" class="stack" novalidate>${destForm('rd')}<div class="err hidden" id="rderr" role="alert"></div><button class="btn btn-primary btn-block" type="submit">${esc(t.rf_save)}</button></form>`;
  else if (canEdit) h += `<details><summary class="small">${esc(t.rf_change)}</summary><form id="rdf" class="stack" novalidate>${destForm('rd')}<div class="err hidden" id="rderr" role="alert"></div><button class="btn btn-line btn-block" type="submit">${esc(t.rf_save)}</button></form></details>`;
  if (r.deductions.length && !['transferred', 'disputed'].includes(st)) h += `<details><summary class="small">${esc(t.rs_review)}</summary><form id="rvf" class="stack"><label class="f">${esc(t.rs_reviewmsg)}<textarea name="message" rows="2" required></textarea></label><button class="btn btn-line" type="submit">${esc(t.rs_send)}</button></form></details>`;
  return h + '</div>';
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
  app.querySelectorAll('[data-hg]').forEach(b => b.onclick = () => { const root = b.closest('.hg'), k = b.dataset.hg; hgTabs[root.dataset.hgid] = k;
    root.querySelectorAll('[data-hg]').forEach(x => { const y = x === b; x.classList.toggle('on', y); x.setAttribute('aria-selected', String(y)); });
    root.querySelectorAll('[data-hgp]').forEach(p => { p.hidden = p.dataset.hgp !== k; }); });
  app.querySelectorAll('[data-fl-open]').forEach(x => x.onclick = () => flowRate());
  app.querySelectorAll('[data-fl-receipt]').forEach(x => x.onclick = () => showSec('pay'));
  app.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { lang = b.dataset.l; try { localStorage.setItem('sh1_lang', lang); } catch {} document.documentElement.lang = lang === 'ms' ? 'ms' : 'en'; render(); });
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = (e) => {
    e.preventDefault(); const id = b.dataset.go; const el = FOCUS.has(id) && !b.closest('.sec.focus') ? openFocus(id, b.dataset.step) : showSec(id); if (!el) return;
    const f = el.querySelector('input, button.btn'); f && setTimeout(() => f.focus({ preventScroll: true }), 300);
  });
  app.querySelectorAll('[data-ci]').forEach(b => b.onclick = () => { ciMode = b.dataset.ci; rerender('in'); });
  app.querySelectorAll('[data-ci-done]').forEach(b => b.onclick = () => closeFocus());
  app.querySelectorAll('[data-gcar]').forEach(box => {
    const list = box.querySelector('.glist'), cards = [...list.children], m = cards.length, t = T();
    const at = () => Math.round(list.scrollLeft / Math.max(1, list.clientWidth));
    const draw = () => { const i = Math.min(m - 1, at());
      box.querySelector('.gcar-c').textContent = `${i + 1} / ${m}`; list.style.height = cards[i].offsetHeight ? cards[i].offsetHeight + 'px' : ''; box.querySelector('.gcar-bar i').style.width = ((i + 1) / m * 100) + '%';
      box.querySelector('[data-gp]').disabled = i === 0;
      const gn = box.querySelector('[data-gn]'); gn.disabled = i === m - 1; gn.textContent = i === m - 1 ? '✓ ' + RT().ci_gall : RT().ci_gn + ' ›'; };
    const go = (d) => { const i = at(); if (d > 0 && i === m - 1) return; list.scrollTo({ left: (i + d) * list.clientWidth, behavior: 'smooth' }); };
    box.querySelector('[data-gp]').onclick = () => go(-1); box.querySelector('[data-gn]').onclick = () => go(1);
    let tm; list.addEventListener('scroll', () => { clearTimeout(tm); tm = setTimeout(draw, 60); }, { passive: true }); draw();
  });
  app.querySelectorAll('[data-tseg]').forEach(b => b.onclick = () => { const box = b.closest('.tut');
    box.querySelectorAll('[data-tseg]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    box.querySelectorAll('.tut-p').forEach(x => { x.hidden = x.dataset.tm !== b.dataset.tseg; }); });
  wireWiz(app);
  app.querySelectorAll('[data-stg]').forEach(b => b.onclick = () => setStage(b.dataset.stg));
  app.querySelectorAll('[data-bar]').forEach(b => b.onclick = () => { const k = b.dataset.bar;
    if (k === 'help') return helpSheet();
    if (k === 'home') { setStage(autoStage(), { scroll: false }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    else showSec(k === 'in' ? (V.booking.status.guest === 'checked_out' ? 'out' : document.getElementById('s-in') ? 'in' : 'out') : k === 'guide' ? (document.getElementById('s-home') ? 'home' : 'pay') : 'help'); });
  app.querySelectorAll('[data-help]').forEach(b => { b.onclick = helpSheet; });
  // swipe between stages, but never when the finger starts on something that scrolls or swipes on its own
  const pg = app.querySelector('.stg-pages');
  if (pg) { let sx = null, sy = 0;
    pg.addEventListener('touchstart', (e) => { const el = e.target; if (el.closest('.strip, .wiz, .care-pics, .gal, .lb, input, textarea, select, iframe, .tm-chips, [data-noswipe]')) { sx = null; return; }
      for (let n = el; n && n !== pg; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 4 && getComputedStyle(n).overflowX !== 'visible') { sx = null; return; }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    pg.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 45) { const i = STAGES.indexOf(stage) + (dx < 0 ? 1 : -1); if (i >= 0 && i < 4) setStage(STAGES[i], { dir: dx < 0 ? 1 : -1 }); } }, { passive: true }); }
  app.querySelectorAll('[data-vx]').forEach(b => b.onclick = () => { const p = b.nextElementSibling, open = p.hidden; p.hidden = !open; b.setAttribute('aria-expanded', String(open)); });
  app.querySelectorAll('[data-vid]').forEach(b => b.onclick = () => videoSheet(b.dataset.vid, b.dataset.vt || ''));
  app.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => zoomFrom(b));
  app.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => lightbox(Number(b.dataset.ph)));
  app.querySelectorAll('[data-gal]').forEach(b => b.onclick = () => gallerySheet());
  wireVideos(app);
  app.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { if (await copy(b.dataset.copy)) toast(T().copied); });
  const setAmt = () => { const a = payAmount(); app.querySelectorAll('[data-amt]').forEach(x => { x.textContent = rm(a); }); const i = document.querySelector('#pf [name=amount]'); if (i) i.value = (a / 100).toFixed(2); };
  app.querySelectorAll('[name=plan]').forEach(r => r.onchange = () => { payPick = r.value; setAmt(); });
  app.querySelectorAll('[name=pm]').forEach(r => r.onchange = () => { payMethod = r.value; app.querySelectorAll('[data-pm]').forEach(x => x.classList.toggle('hidden', x.dataset.pm !== payMethod)); });
  app.querySelectorAll('[data-copy-amt]').forEach(b => b.onclick = async () => { if (await copy((payAmount() / 100).toFixed(2))) toast(T().copied); });
  const pf = document.getElementById('pf');
  if (pf) pf.elements.file.onchange = () => { const f = pf.elements.file.files[0]; const n = pf.querySelector('[data-fname]'); n.textContent = f ? f.name : T().file_tip; pf.querySelector('.drop').classList.toggle('has', !!f); };
  if (pf) pf.onsubmit = (ev) => {
    ev.preventDefault();
    const e = document.getElementById('perr'); e.classList.add('hidden');
    busy(pf.querySelector('[type=submit]'), async () => {
      try {
        if (!pf.elements.file.files[0]) throw new Error(T().file_need);
        const file = await SH.readFile(pf.elements.file.files[0]);
        V = await api('POST', gurl('proofs'), { file, amount: pf.elements.amount.value, date: pf.elements.date.value || undefined, ref: pf.elements.ref.value || undefined, method: payMethod === 'qr' ? 'duitnow' : 'bank' });
        open.add('pay'); render(); resultSheet({ ok: true, title: RT().proof_h, text: RT().proof_p });
      } catch (er) { if (netFail(er)) resultSheet({ ok: false, text: er.message, retry: () => pf.requestSubmit() }); else { e.textContent = er.message; e.classList.remove('hidden'); } }
    });
  };
  app.querySelectorAll('[name=rkind]').forEach(rb => rb.onchange = () => { const fs = rb.closest('fieldset'); fs.querySelectorAll('[data-rk]').forEach(x => x.classList.toggle('hidden', x.dataset.rk !== rb.value)); });
  const cof = document.getElementById('cof');
  if (cof) {
    cof.elements.nophoto.onchange = () => document.getElementById('conote').classList.toggle('hidden', !cof.elements.nophoto.checked);
    const n = Number(cof.dataset.n), err = document.getElementById('coerr'), t = T();
    let ci = 0;
    const check = (i) => {
      const kind = cof.querySelector(`[data-cs="${i}"]`).dataset.ck;
      if ((kind === 'list' || kind === 'kj') && [...cof.querySelectorAll(`[data-cs="${i}"] input[name^=ck_]`)].some(x => !x.checked)) return t.co_need_all;
      if ((kind === 'photo' || cof.querySelector(`[data-cs="${i}"] [name=key_photo]`)) && !cof.elements.key_photo.files[0] && !(cof.elements.nophoto.checked && cof.elements.exception_note.value.trim())) return t.co_need_photo;
      return '';
    };
    const summary = () => {
      const ok = V.checkout.items.filter(k => cof.elements['ck_' + k].checked).length, li = [t.co_sum_ck.replace('{n}', ok).replace('{m}', V.checkout.items.length),
        cof.elements.key_photo.files[0] ? t.co_sum_photo : t.co_sum_nophoto];
      if (cof.elements.rkind) { const k = cof.elements.rkind.value, acct = (cof.elements.account.value || '').replace(/\D/g, '');
        li.push((k === 'bank' && acct) ? t.co_sum_rf.replace('{x}', `${cof.elements.bank_name.value} •••• ${acct.slice(-4)}`) : (k === 'duitnow_qr' && cof.elements.rqr.files[0]) ? t.co_sum_rf.replace('{x}', 'DuitNow QR') : t.co_sum_rf_later); }
      document.getElementById('cosum').innerHTML = li.map(x => `<li>${esc(x)}</li>`).join('');
    };
    const draw = () => {
      cof.querySelectorAll('[data-cs]').forEach(x => { x.hidden = Number(x.dataset.cs) !== ci; });
      cof.querySelector('.wiz-bar i').style.width = ((ci + 1) / n * 100) + '%'; cof.querySelector('.wiz-bar').setAttribute('aria-valuenow', String(ci + 1));
      cof.querySelector('.wiz-c').textContent = t.stepof.replace('{n}', ci + 1).replace('{m}', n);
      cof.querySelector('[data-cprev]').disabled = ci === 0;
      cof.querySelector('[data-cnext]').hidden = ci === n - 1; cof.querySelector('[type=submit]').hidden = ci !== n - 1; cof.querySelector('.sw-hint').hidden = ci !== n - 1;
      if (ci === n - 1) summary();
      const h4 = cof.querySelector(`[data-cs="${ci}"] > h4`);
      focusHead(cof.closest('.sec'), ci, n, h4 ? h4.textContent.replace(/^\d+\.\s*/, '') : '', () => move(-1));
    };
    cof._draw = () => draw();
    const move = (d) => { err.classList.add('hidden');
      if (d > 0) { const m = check(ci); if (m) { err.textContent = m; err.classList.remove('hidden'); return; } }
      ci = Math.max(0, Math.min(n - 1, ci + d)); draw();
      if (cof.getBoundingClientRect().top < 60) window.scrollTo({ top: cof.getBoundingClientRect().top + window.scrollY - 76 });
    };
    cof.querySelector('[data-cnext]').onclick = () => move(1); cof.querySelector('[data-cprev]').onclick = () => move(-1);
    wireSwipe(cof.querySelector('.swipe'), cof);
    draw();
    cof.onsubmit = (ev) => { ev.preventDefault(); const e = document.getElementById('coerr'); e.classList.add('hidden');
      busy(cof.querySelector('[type=submit]'), async () => {
        try {
          const checklist = Object.fromEntries(V.checkout.items.map(k => [k, cof.elements['ck_' + k].checked])); if (cof.elements.ck_car_down) checklist.car_down = cof.elements.ck_car_down.checked;
          const body = { checklist, exception_note: cof.elements.nophoto.checked ? cof.elements.exception_note.value : undefined };
          if (cof.elements.key_photo.files[0]) body.key_photo = await SH.readFile(cof.elements.key_photo.files[0], 1400);
          if (cof.elements.rkind) { const d = await readDest(cof); if ((d.kind === 'bank' && d.account) || (d.kind === 'duitnow_qr' && d.qr)) body.refund = d; }
          V = await api('POST', gurl('checkout'), body); open.add('out'); render(); window.scrollTo({ top: 0 }); flowDone();
        } catch (er) { const sw = cof.querySelector('.swipe'); if (sw && sw._reset) sw._reset();
          if (netFail(er)) resultSheet({ ok: false, text: er.message, retry: () => cof.requestSubmit() }); else { e.textContent = er.message; e.classList.remove('hidden'); } }
      }); };
  }
  const rdf = document.getElementById('rdf');
  if (rdf) rdf.onsubmit = (ev) => { ev.preventDefault(); const e = document.getElementById('rderr'); e.classList.add('hidden');
    busy(rdf.querySelector('[type=submit]'), async () => { try { V = await api('POST', gurl('refund-destination'), await readDest(rdf)); open.add('out'); rerender('out'); resultSheet({ ok: true, title: RT().rf_h, text: RT().rf_p }); } catch (er) { if (netFail(er)) return resultSheet({ ok: false, text: er.message, retry: () => rdf.requestSubmit() }); e.textContent = er.message; e.classList.remove('hidden'); } }); };
  const rvf = document.getElementById('rvf');
  const tmf = document.getElementById('tmf');
  if (tmf) {
    const picks = () => [...tmf.querySelectorAll('fieldset[data-tm]')].map(fs => ({ kind: fs.dataset.tm, cur: fs.dataset.cur, time: (fs.querySelector('input:checked') || {}).value || fs.dataset.cur }));
    const sum = () => { const ch = picks().filter(p => p.time !== p.cur); const fees = ch.filter(p => p.kind === 'late_checkout' && p.time !== 'standard').map(p => (V.times.checkout.options.find(o => o.time === p.time) || {}).fee_sen || 0).reduce((a, b) => a + b, 0);
      tmf.querySelector('#tmsum').textContent = ch.length ? T().tm_sum.replace('{n}', ch.length) + (fees ? ' · ' + T().tm_fee + ' ' + rm(fees) : '') : T().tm_nochange; };
    tmf.addEventListener('change', sum); sum();
    tmf.onsubmit = (ev) => { ev.preventDefault();
      const ch = picks().filter(p => p.time !== p.cur);
      if (!ch.length) return toast(T().tm_nochange);
      busy(tmf.querySelector('[type=submit]'), async () => { try {
        for (const p of ch) V = await api('POST', gurl('time-request'), { kind: p.kind, time: p.time });
        open.add('time'); rerender('time'); toast(ch.every(p => p.time === 'standard') ? T().tm_std_saved : T().tm_sent);
      } catch (er) { toast(er.message, true); } }); };
  }
  if (rvf) rvf.onsubmit = (ev) => { ev.preventDefault(); busy(rvf.querySelector('[type=submit]'), async () => { try { V = await api('POST', gurl('refund/review'), { message: rvf.elements.message.value }); rerender('out'); } catch (er) { toast(er.message, true); } }); };
  const af = document.getElementById('af');
  if (af) {
    const after = () => af.querySelectorAll('[data-after]').forEach(x => x.classList.toggle('hidden', !arrModeNow()));
    const drawCars = () => { if (af.querySelector('[data-car]')) carDraft = readCars(af); document.getElementById('cars').innerHTML = carsHtml(arrModeNow()); wireCars(); after(); };
    const wireCars = () => af.querySelectorAll('[data-ncar]').forEach(b => b.onclick = () => {
      const cur = readCars(af), k = Number(b.dataset.ncar);
      carDraft = Array.from({ length: k }, (_, i) => cur[i] || {}); document.getElementById('cars').innerHTML = carsHtml('multi'); wireCars();
    });
    wireCars();
    af.querySelectorAll('[name=mode]').forEach(r => r.onchange = () => { arrMode = r.value; drawCars(); });
    const etaTip = () => { const v = af.elements.eta.value, std = (V.times && V.times.checkin.standard) || V.booking.checkin_time, tip = af.querySelector('[data-eta-tip]');
      const early = /^\d/.test(v) && v < std; tip.textContent = early ? T().eta_early.replace('{std}', SH.t(std)) : T().eta_tip; tip.classList.toggle('eta-warn', early); };
    af.elements.eta.onchange = etaTip; etaTip();
    af.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid')) e.target.removeAttribute('aria-invalid'); });
    af.onsubmit = (ev) => {
      ev.preventDefault();
      const t = T(), e = document.getElementById('aerr'); e.classList.add('hidden');
      const fail = (msg, el) => { e.textContent = msg; e.classList.remove('hidden'); (el || e).focus && (el || e).focus(); };
      const mode = arrModeNow();
      if (!mode) return fail(t.how);
      const cars = af.querySelector('[data-car]') ? readCars(af) : [];
      const empty = [...af.querySelectorAll('[data-car] input')].filter(i => !i.value.trim());
      empty.forEach(i => i.setAttribute('aria-invalid', 'true'));
      if (empty.length) return fail(t.car_missing, empty[0]);
      if (!af.elements.agree_rules.checked) return fail(t.agree_need, af.elements.agree_rules);
      if (!af.elements.eta.value) return fail(t.eta_need, af.elements.eta);
      const body = { transport: mode === 'kk' ? undefined : mode === 'one' || mode === 'multi' ? 'car' : mode, vehicles: cars.length ? cars : undefined,
        eta: af.elements.eta.value, agree_rules: true };
      busy(af.querySelector('[type=submit]'), async () => {
        try { V = await api('POST', `/api/g/${encodeURIComponent(token)}/arrival`, body); arrMode = null; carDraft = null; open.delete('arrival'); render(); window.scrollTo({ top: 0 }); resultSheet({ ok: true, title: RT().arr_h, text: RT().arr_p }); }
        catch (er) { fail(er.message); }
      });
    };
  }
}
function rerender(keepOpen) { open.add(keepOpen); const y = window.scrollY; render(); window.scrollTo(0, y); }

document.documentElement.lang = lang === 'ms' ? 'ms' : 'en';
load();
})();
