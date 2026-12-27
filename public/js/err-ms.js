/* SafeHauss ONE — server messages in Bahasa Malaysia.
   The server answers in English. The guest page (BM chosen) and the host app
   (BM chosen) pass error messages through SH.errMs, which returns the BM text
   when there is one and the English message unchanged otherwise. */
'use strict';
(() => {
  const D = new Map(Object.entries({
    // ---- guest
    'Link not found': 'Pautan tidak dijumpai',
    'This link is no longer active. Please WhatsApp your host for a new one.': 'Pautan ini tidak lagi aktif. Sila WhatsApp host untuk pautan baru.',
    'This link has expired.': 'Pautan ini sudah tamat tempoh.',
    'This booking is not active': 'Tempahan ini tidak aktif', 'Booking is not active': 'Tempahan tidak aktif',
    'Checkout opens on your check-in day': 'Checkout dibuka pada hari check-in anda',
    'Please confirm every item on the checklist': 'Sila sahkan setiap perkara dalam senarai',
    'Add a photo of the key/card in the mailbox, or tell us why you cannot': 'Tambah gambar kunci/kad dalam peti surat, atau beritahu kenapa tidak boleh',
    'Please agree to the house rules': 'Sila setuju dengan peraturan rumah', 'Choose how you are arriving': 'Pilih cara anda datang',
    'Add your car details': 'Isi butiran kereta anda', 'The same plate number is entered twice': 'Nombor plat yang sama dimasukkan dua kali',
    'Choose an arrival time from 10:00 AM': 'Pilih masa tiba dari 10:00 pagi', 'Choose one of the listed times': 'Pilih salah satu masa yang disenaraikan',
    'This request was already answered': 'Permintaan ini sudah dijawab',
    'Please choose a file': 'Sila pilih fail', 'File is empty': 'Fail kosong', 'File is too large (max 6 MB)': 'Fail terlalu besar (maks 6 MB)',
    'Please upload a photo (JPG, PNG, WebP) or a PDF': 'Sila muat naik gambar (JPG, PNG, WebP) atau PDF',
    'Too many uploads — please WhatsApp your host': 'Terlalu banyak muat naik — sila WhatsApp host',
    'Nothing is due right now': 'Tiada bayaran perlu dibuat sekarang', 'Amount is required': 'Jumlah diperlukan', 'invalid amount': 'Jumlah tidak sah',
    'Bank reference is required': 'Rujukan bank diperlukan', 'Payment reference is required': 'Rujukan bayaran diperlukan',
    'This bank reference is already recorded — possible duplicate': 'Rujukan bank ini sudah direkod — mungkin pendua',
    'This bank reference is already recorded — possible duplicate payment': 'Rujukan bank ini sudah direkod — mungkin bayaran pendua',
    'Choose bank transfer or DuitNow QR': 'Pilih pindahan bank atau QR DuitNow', 'Choose your bank': 'Pilih bank anda',
    'Account holder name is required': 'Nama pemegang akaun diperlukan', 'Account number: digits only': 'Nombor akaun: nombor sahaja',
    'Account number should be 6–20 digits': 'Nombor akaun mesti 6–20 digit', 'Upload your own DuitNow QR (to receive money)': 'Muat naik QR DuitNow anda sendiri (untuk terima wang)',
    'This refund is already completed — please WhatsApp your host': 'Refund ini sudah selesai — sila WhatsApp host',
    'Refund already transferred': 'Refund sudah dipindahkan', 'Tell the host what you would like reviewed': 'Beritahu host apa yang anda mahu disemak',
    'Early check-in is not available — another guest checks out that day': 'Daftar masuk awal tidak tersedia — ada tetamu lain checkout pada hari itu',
    'Late checkout is not available — another guest checks in that day': 'Daftar keluar lewat tidak tersedia — ada tetamu lain check-in pada hari itu',
    'Available after checkout': 'Tersedia selepas checkout', 'Not available': 'Tidak tersedia', 'Not found': 'Tidak dijumpai',
    'Security check failed — reload the page': 'Semakan keselamatan gagal — muat semula halaman',
    'Too many attempts. Try again in 15 minutes.': 'Terlalu banyak cubaan. Cuba lagi dalam 15 minit.',
    'No connection. Check your internet and try again.': 'Tiada sambungan. Semak internet anda dan cuba lagi.', 'Request failed': 'Permintaan gagal', 'File is too large': 'Fail terlalu besar',
    // ---- host
    'Host code is wrong': 'Kod host salah', 'Wrong host code': 'Kod host salah', 'Current host code is wrong': 'Kod host semasa salah',
    'Please enter your host code': 'Sila masukkan kod host anda', 'Host code must be at least 8 characters': 'Kod host mesti sekurang-kurangnya 8 aksara',
    'Host code is too easy to guess': 'Kod host terlalu mudah diteka', 'Host session required': 'Sila log masuk semula',
    'Guest name is required': 'Nama tetamu diperlukan', 'WhatsApp number looks invalid': 'Nombor WhatsApp nampak tidak sah', 'Email looks invalid': 'E-mel nampak tidak sah',
    'Check-in and check-out dates are required': 'Tarikh check-in dan check-out diperlukan', 'Check-out must be after check-in': 'Check-out mesti selepas check-in',
    'Number of guests is required': 'Bilangan tetamu diperlukan', 'Choose a property / room': 'Pilih homestay / bilik', 'Stay longer than 60 nights — split it': 'Penginapan lebih 60 malam — pecahkan',
    'Only confirmed bookings can be changed': 'Hanya tempahan yang disahkan boleh diubah', 'This booking was changed elsewhere — reload and try again': 'Tempahan ini diubah di tempat lain — muat semula dan cuba lagi',
    'Booking not found': 'Tempahan tidak dijumpai', 'Each extra needs a description': 'Setiap caj tambahan perlukan keterangan', 'Fee looks invalid': 'Caj nampak tidak sah',
    'Times must be HH:MM': 'Masa mesti dalam format HH:MM', 'Reason is required': 'Sebab diperlukan', 'Tell the guest why (shown to them)': 'Beritahu tetamu sebabnya (dipaparkan kepada mereka)',
    'Enter the amount actually received in the bank': 'Masukkan jumlah sebenar yang diterima dalam bank', 'Bank reference is required (from your bank app)': 'Rujukan bank diperlukan (dari app bank anda)',
    'This proof was already ': 'Bukti ini sudah ', 'Proof not found': 'Bukti tidak dijumpai',
    'The overnight parking form applies to Kajang 2 only': 'Borang parking overnight hanya untuk Kajang 2',
    'Guest has not checked out yet': 'Tetamu belum checkout', 'Housekeeping starts after checkout': 'Housekeeping bermula selepas checkout',
    'Inspection is not done yet — send the housekeeping link or inspect yourself first': 'Pemeriksaan belum siap — hantar link housekeeping atau periksa sendiri dahulu',
    'Host already reviewed this inspection': 'Host sudah menyemak pemeriksaan ini', 'Choose "All OK" or add at least one issue': 'Pilih "Semua OK" atau tambah sekurang-kurangnya satu isu',
    'Either "All OK" or issues — not both': 'Sama ada "Semua OK" atau isu — bukan kedua-duanya', 'No refund details from the guest yet': 'Belum ada butiran refund dari tetamu',
    'Nothing to refund': 'Tiada apa untuk direfund', 'No transfer is pending': 'Tiada pindahan yang menunggu', 'Already transferred': 'Sudah dipindahkan',
    'Refund already transferred — decision is final': 'Refund sudah dipindahkan — keputusan muktamad', 'Bank reference of the transfer is required': 'Rujukan bank bagi pindahan diperlukan',
    'Transfer date looks invalid': 'Tarikh pindahan nampak tidak sah', 'What happened? (e.g. account name mismatch, transfer rejected)': 'Apa berlaku? (cth. nama akaun tidak sepadan, pindahan ditolak)',
    'Block needs a valid date range': 'Sekatan perlukan julat tarikh yang sah', 'Block reason is required': 'Sebab sekatan diperlukan',
    'Upload the actual receipt or invoice before marking paid': 'Muat naik resit atau invois sebenar sebelum tanda dibayar', 'Describe what was bought or paid for': 'Terangkan apa yang dibeli atau dibayar',
    'Choose a category': 'Pilih kategori', 'Choose the property (or split across properties)': 'Pilih homestay (atau bahagi antara homestay)', 'Split parts must add up to the total': 'Bahagian mesti sama dengan jumlah',
    'Payee name is required': 'Nama penerima diperlukan', 'Choose the payee': 'Pilih penerima', 'Choose the agreement': 'Pilih perjanjian',
    'Attach the bank transfer slip (receipt) for this withdrawal': 'Lampirkan slip pindahan bank (resit) untuk pengeluaran ini',
    'Upload the actual shopping receipt': 'Muat naik resit belian sebenar', 'Choose the items you bought': 'Pilih item yang anda beli',
    'Type GO LIVE to confirm': 'Taip GO LIVE untuk sahkan', 'SafeHauss is already live': 'SafeHauss sudah live', 'Could not make a backup — go-live stopped': 'Backup tidak dapat dibuat — go live dihentikan',
    'The CSV has no rows — keep the header line and add one booking per line': 'CSV tiada baris — kekalkan baris tajuk dan tambah satu tempahan setiap baris',
    'Up to 500 bookings per file': 'Maksimum 500 tempahan setiap fail',
    'Google Drive bridge is not set up yet': 'Sambungan Google Drive belum disediakan',
  }));
  const P = [
    [/^Not available: (.+) is taken by (.+)$/, 'Tidak tersedia: $1 sudah diambil oleh $2'],
    [/^Dates not available \((.*)\)$/, 'Tarikh tidak tersedia ($1)'],
    [/^(.+) fits (\d+) guests$/, '$1 muat $2 tetamu sahaja'],
    [/^Car (\d+): (.+) is required$/, 'Kereta $1: $2 diperlukan'],
    [/^Booking is already (.+)$/, 'Tempahan sudah $1'],
    [/^Deduction (\d+): reason is required$/, 'Potongan $1: sebab diperlukan'],
    [/^Deduction (\d+): amount must be more than RM0$/, 'Potongan $1: jumlah mesti lebih RM0'],
    [/^Deduction (\d+): attach the inspection photo or upload evidence$/, 'Potongan $1: lampirkan gambar pemeriksaan atau muat naik bukti'],
    [/^Deductions \((RM[\d.]+)\) exceed the deposit held \((RM[\d.]+)\)\..*$/, 'Potongan ($1) melebihi deposit yang dipegang ($2). Refund tidak boleh negatif — urus lebihan sebagai tuntutan berasingan.'],
    [/^Line (\d+): (.+)$/, (m, n, r) => `Baris ${n}: ${tr(r)}`],
  ];
  function tr(msg) {
    const s = String(msg || ''); if (!s) return s;
    if (D.has(s)) return D.get(s);
    for (const [re, f] of P) if (re.test(s)) return s.replace(re, f);
    return s;
  }
  window.SH = window.SH || {};
  window.SH.errMs = tr;
})();
