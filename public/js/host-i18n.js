/* SafeHauss ONE — host app in Bahasa Malaysia.
   The host screens are written in English; with BM chosen, this file swaps the
   visible English text for BM as it appears (exact phrases first, then patterns
   for text that carries a value). Guest data, WhatsApp message bodies (they have
   their own EN/BM switch), amounts, codes and finance document names are left
   as they are. Anything without a translation simply stays English. */
'use strict';
(() => {
  const KEY = 'sh1_hlang';
  let lang = 'en';
  try { lang = localStorage.getItem(KEY) === 'ms' ? 'ms' : 'en'; } catch (e) { /* private mode */ }

  const D = new Map(Object.entries({
    // ---- shell, navigation, login
    'Today': 'Hari ini', 'Bookings': 'Tempahan', 'Calendar': 'Kalendar', 'Finance': 'Kewangan', 'Ops': 'Operasi', 'More': 'Lagi',
    'Main': 'Utama', 'Previous month': 'Bulan sebelum', 'Next month': 'Bulan seterusnya', 'New booking': 'Tempahan baru', 'Loading': 'Memuatkan',
    'STAGING · demo data only · no real payments or messages': 'STAGING · data demo sahaja · tiada bayaran atau mesej sebenar',
    'STAGING · demo data only': 'STAGING · data demo sahaja', 'STAGING · first-time setup': 'STAGING · persediaan kali pertama',
    'Host access': 'Akses host', 'Host code': 'Kod host', 'Enter': 'Masuk', 'Bookings, payments and refunds in one place.': 'Tempahan, bayaran dan refund di satu tempat.', '🛡️ Codes are checked on the server. Never share your code.': '🛡️ Kod disemak di server. Jangan kongsi kod anda.', 'Show code': 'Tunjuk kod', 'Hide code': 'Sembunyi kod',
    'Codes are checked on the server. Never share your code.': 'Kod disemak di server. Jangan kongsi kod anda.',
    'Server not reachable': 'Server tidak dapat dihubungi', 'Session ended — enter your code again': 'Sesi tamat — masukkan kod anda semula',
    'First-time setup': 'Persediaan kali pertama', 'Setup token': 'Token persediaan', 'Your name': 'Nama anda', 'Your host code': 'Kod host anda',
    'Type the host code again': 'Taip kod host sekali lagi', 'The two host codes are different': 'Dua kod host itu tidak sama',
    'Save and continue': 'Simpan dan teruskan', 'Got it': 'Faham',

    // ---- Today
    'Arriving today': 'Tiba hari ini', 'Leaving today': 'Keluar hari ini', 'Staying': 'Menginap', 'Leaving': 'Keluar',
    'Your move': 'Giliran anda', 'Waiting for guest': 'Tunggu tetamu', 'All set': 'Semua beres',
    '🔴 Your move': '🔴 Giliran anda', '🟠 Waiting for guest': '🟠 Tunggu tetamu', '🟢 All set': '🟢 Semua beres',
    'Action Centre': 'Pusat Tindakan', 'Nothing for you to do right now. 🎉': 'Tiada apa perlu anda buat sekarang. 🎉',
    'The guest has to do these. Remind them only if their arrival is close.': 'Ini tugas tetamu. Ingatkan mereka hanya jika tarikh tiba sudah dekat.',
    'No one to chase.': 'Tiada siapa perlu diingatkan.', 'Booked, paid and ready — see the lists.': 'Sudah ditempah, dibayar dan siap — lihat senarai.',
    'Remind guest': 'Ingatkan tetamu', 'Open': 'Buka', 'Upload form': 'Muat naik borang', 'None': 'Tiada', 'Next 14 days': '14 hari akan datang',
    'Start here every day.': 'Mula di sini setiap hari.',
    'is your job now;': 'ialah tugas anda sekarang;', 'is theirs (tap': 'ialah tugas tetamu (tekan', 'if needed);': 'jika perlu);',
    'needs nothing. Tap any booking to see or edit it.': 'tiada apa perlu dibuat. Tekan mana-mana tempahan untuk lihat atau ubah.',
    'Arrival details not filled': 'Butiran ketibaan belum diisi', 'Upload overnight parking form': 'Muat naik borang parking overnight',
    'Arrives soon — remind the guest on WhatsApp.': 'Akan tiba tidak lama lagi — ingatkan tetamu di WhatsApp.',
    'Waiting for the guest — remind them if needed.': 'Menunggu tetamu — ingatkan jika perlu.',
    'Register the car with management, then upload the approved form.': 'Daftar kereta dengan pengurusan, kemudian muat naik borang yang diluluskan.',
    'Waiting for housekeeping inspection': 'Tunggu pemeriksaan housekeeping', 'Send the housekeeping link, or inspect yourself.': 'Hantar link housekeeping, atau periksa sendiri.',
    'Inspect & refund': 'Periksa & refund', 'Inspection done — choose All good or deductions.': 'Pemeriksaan siap — pilih Semua OK atau potongan.',
    'Waiting for guest refund details': 'Tunggu butiran refund tetamu', 'Guest gives bank/QR in their link. Re-send it if needed.': 'Tetamu beri bank/QR dalam link mereka. Hantar semula jika perlu.',
    'Verify refund recipient': 'Sahkan penerima refund', 'Check the name in your bank app before transferring.': 'Semak nama dalam app bank sebelum pindahkan wang.',
    'Transfer refund': 'Pindahkan refund', 'Transfer in your bank app, then confirm with the reference.': 'Pindahkan dalam app bank, kemudian sahkan dengan nombor rujukan.',
    'Refund transfer failed': 'Pindahan refund gagal', 'Check details with the guest, then retry.': 'Semak butiran dengan tetamu, kemudian cuba lagi.',
    'Guest asked for a review': 'Tetamu minta semakan semula', 'Read their message and decide again.': 'Baca mesej mereka dan buat keputusan semula.',
    'Unit not ready': 'Unit belum siap', 'Cleaning or laundry still pending.': 'Pembersihan atau dobi belum siap.',
    'Check payment': 'Semak bayaran', 'Approve / decline': 'Lulus / tolak', 'Answer': 'Jawab', 'Already answered': 'Sudah dijawab',
    'Early check-in': 'Check-in awal', 'Late checkout': 'Checkout lewat', 'Asked for': 'Diminta', 'Guest says': 'Kata tetamu',
    'Approve or decline here, then reply to the guest on WhatsApp.': 'Lulus atau tolak di sini, kemudian balas tetamu di WhatsApp.',
    'Approved — the guest link shows it now.': 'Diluluskan — link tetamu sudah tunjuk sekarang.', 'Declined — the guest link shows it now.': 'Ditolak — link tetamu sudah tunjuk sekarang.',
    'No other guest that day': 'Tiada tetamu lain hari itu', 'No other guest that day.': 'Tiada tetamu lain hari itu.',
    'Note to guest': 'Nota kepada tetamu', 'Guest will see your message': 'Tetamu akan nampak mesej anda',
    'e.g. Cleaning finishes at 1pm': 'cth. Pembersihan siap pukul 1 petang', 'e.g. Please leave by 2pm, cleaner arrives': 'cth. Sila keluar sebelum 2 petang, pembersih akan sampai',
    'Fee': 'Caj', 'Approve': 'Lulus', 'Decline': 'Tolak', 'Approved': 'Diluluskan', 'Declined': 'Ditolak', 'Rejected': 'Ditolak',
    'Quick actions': 'Tindakan pantas', 'Done': 'Siap', 'Mark done': 'Tanda siap', 'Cleaning done': 'Pembersihan siap', 'Laundry done': 'Dobi siap',
    'Housekeeping link': 'Link housekeeping', 'Open the task page': 'Buka halaman tugas',

    // ---- Bookings
    'Search': 'Cari', 'Upcoming': 'Akan datang', 'Past': 'Lepas', 'All': 'Semua', 'No bookings found.': 'Tiada tempahan dijumpai.', 'No booking matches this name, phone or code.': 'Tiada tempahan sepadan dengan nama, telefon atau kod ini.', '1 booking found · all dates': '1 tempahan dijumpai · semua tarikh', 'Find a booking': 'Cari tempahan',
    'Tap a booking to open it: change dates or room, send the guest link again, or cancel.': 'Tekan tempahan untuk buka: tukar tarikh atau bilik, hantar semula link tetamu, atau batal.',
    'All properties': 'Semua homestay',

    // ---- Calendar
    'Tap a stay to open it. Tap a day to add a booking on that date. Swipe left or right for another month.': 'Tekan penginapan untuk buka. Tekan tarikh untuk tambah tempahan pada hari itu. Leret kiri atau kanan untuk bulan lain.',
    'Block dates': 'Sekat tarikh', 'Block': 'Sekat', 'Blocked': 'Disekat', 'Dates blocked': 'Tarikh disekat', 'Block released': 'Sekatan dibuka',
    'Block unit': 'Sekat unit', 'Unit blocked': 'Unit disekat', 'Whole property': 'Seluruh homestay', 'Occupancy': 'Penghunian',
    'Mon': 'Isn', 'Tue': 'Sel', 'Wed': 'Rab', 'Thu': 'Kha', 'Fri': 'Jum', 'Sat': 'Sab', 'Sun': 'Ahd',
    'Jan': 'Jan', 'Feb': 'Feb', 'Mar': 'Mac', 'Apr': 'Apr', 'May': 'Mei', 'Jun': 'Jun', 'Jul': 'Jul', 'Aug': 'Ogo', 'Sep': 'Sep', 'Oct': 'Okt', 'Nov': 'Nov', 'Dec': 'Dis',
    'Kajang Entire and KK rooms share resources: a KK Entire booking also fills Room 1 and Room 2.': 'Tempahan KK Entire Home turut memenuhkan Room 1 dan Room 2.',

    // ---- booking form
    'Create booking': 'Cipta tempahan', 'Booking created': 'Tempahan dicipta', 'Booking updated': 'Tempahan dikemas kini', 'Booking cancelled': 'Tempahan dibatalkan',
    '+ Another booking': '+ Tempahan lain', 'Guest': 'Tetamu', 'Guests': 'Tetamu', 'Name': 'Nama', 'Room': 'Bilik', 'Source': 'Sumber', 'Direct': 'Terus',
    'Check-in': 'Check-in', 'Check-out': 'Check-out', 'Check-in time': 'Masa check-in', 'Check-out time': 'Masa check-out', 'Remarks': 'Catatan',
    'Standard': 'Standard', 'Standard rates': 'Kadar standard', 'Show calculation': 'Tunjuk kiraan', 'OTA booking:': 'Tempahan OTA:',
    'Platform reference': 'Rujukan platform', 'Accommodation': 'Penginapan', 'Refundable deposit': 'Deposit boleh dipulangkan', 'refundable': 'boleh dipulangkan',
    'Entire': 'Seluruh unit', 'Room 1': 'Room 1', 'Room 2': 'Room 2', 'Send link': 'Hantar link', 'Copy': 'Salin', 'Copied': 'Disalin',
    'Copy failed': 'Gagal menyalin', 'Link copied': 'Link disalin', 'Message copied': 'Mesej disalin', 'Copy message': 'Salin mesej', 'Copy link only': 'Salin link sahaja',
    'Open WhatsApp': 'Buka WhatsApp', 'Send to guest': 'Hantar kepada tetamu', '(stay link)': '(link penginapan)',
    'WhatsApp opens with the message ready. Nothing is sent until you press send. Re-sending always uses this same link.': 'WhatsApp dibuka dengan mesej siap. Tiada apa dihantar sehingga anda tekan hantar. Hantar semula sentiasa guna link yang sama.',
    'Guest link is revoked. Reissue it from the booking.': 'Link tetamu sudah dibatalkan. Keluarkan link baru dari tempahan.',
    'Message language': 'Bahasa mesej', 'Message to guest': 'Mesej kepada tetamu',

    // ---- booking detail
    'Booking': 'Tempahan', 'Status details': 'Butiran status', 'Payment': 'Bayaran', 'Access': 'Akses', 'Refund': 'Refund',
    'Payable to host': 'Perlu dibayar kepada host', 'Due now': 'Perlu dibayar sekarang', 'No charges payable to host.': 'Tiada caj perlu dibayar kepada host.',
    ', hidden from guest': ', tidak ditunjuk kepada tetamu', 'Before': 'Sebelum', 'Arrival': 'Ketibaan', 'Stay': 'Menginap', 'Checkout': 'Checkout',
    'Stay stage': 'Peringkat penginapan', 'Nothing here for this stay.': 'Tiada apa di sini untuk penginapan ini.',
    '💬 WhatsApp the guest': '💬 WhatsApp tetamu', '⭐ Suggested now': '⭐ Dicadangkan sekarang', 'WhatsApp opens with the message ready; you press send yourself.': 'WhatsApp dibuka dengan mesej siap; anda tekan hantar sendiri.',
    '👤 Save contact': '👤 Simpan kenalan', 'Contact card opened — tap “Create New Contact” to save': 'Kad kenalan dibuka — tekan “Create New Contact” untuk simpan',
    '📖 Before accepting — house rules & deposit, ask to reply OKAY': '📖 Sebelum terima — peraturan rumah & deposit, minta balas OKAY',
    '🏡 House rules & deposit (reference)': '🏡 Peraturan rumah & deposit (rujukan)', '🚗 Parking & vehicle registration': '🚗 Parking & pendaftaran kenderaan',
    '🚗 Parking information': '🚗 Maklumat parking', '☀️ Check-in day welcome': '☀️ Ucapan alu-aluan hari check-in', '🧳 Checkout reminder': '🧳 Peringatan checkout',
    '🎉 Reservation confirmed — warm welcome': '🎉 Tempahan disahkan — ucapan alu-aluan', '💸 Refund transferred': '💸 Refund sudah dipindahkan',
    '⏰ Check-in / checkout time requests': '⏰ Permintaan masa check-in / checkout',
    'Waiting for your answer. The guest sees it straight away; then reply on WhatsApp.': 'Menunggu jawapan anda. Tetamu nampak terus; kemudian balas di WhatsApp.',
    'Edit guest name, phone, dates or room': 'Ubah nama tetamu, telefon, tarikh atau bilik', 'Dates & room': 'Tarikh & bilik', 'Nothing changed': 'Tiada perubahan',
    'Edit dates, room or guests': 'Ubah tarikh, bilik atau bilangan tetamu', 'Save changes': 'Simpan perubahan', 'The guest link stays the same.': 'Link tetamu kekal sama.',
    '⚠️ Danger zone': '⚠️ Zon bahaya', 'cancel, no-show, link': 'batal, tidak hadir, link',
    'These change the booking for good. Each one asks you to confirm first.': 'Tindakan ini mengubah tempahan secara kekal. Setiap satu minta pengesahan dahulu.',
    'Revoke link': 'Batalkan link', 'Issue new link': 'Keluarkan link baru', 'Check out manually…': 'Checkout secara manual…',
    'Revoke only if the link was shared with the wrong person. The old link stops working.': 'Batalkan hanya jika link dikongsi dengan orang yang salah. Link lama berhenti berfungsi.',
    'Cancel booking…': 'Batal tempahan…', 'Mark no-show…': 'Tanda tidak hadir…', 'Marked as no-show': 'Ditanda tidak hadir',
    'Code did not match — nothing changed': 'Kod tidak sama — tiada apa berubah',
    'Arrival & access': 'Ketibaan & akses', 'Arriving by': 'Datang dengan', 'Car': 'Kereta', 'E-hailing / drop-off': 'E-hailing / hantar sahaja', 'Other': 'Lain-lain',
    'ETA': 'Anggaran tiba', 'Not sure yet': 'Belum pasti', 'Guest has not filled the arrival form yet.': 'Tetamu belum isi borang ketibaan.',
    'Overnight visitor parking form': 'Borang parking pelawat overnight', 'Uploaded': 'Sudah dimuat naik', 'Needed': 'Diperlukan',
    'Upload': 'Muat naik', 'Replace': 'Ganti', 'Parking form saved — guest can see it now': 'Borang parking disimpan — tetamu boleh nampak sekarang',
    'with management, then upload the QR they issue. The app never makes its own QR.': 'dengan pengurusan, kemudian muat naik borang yang mereka keluarkan. App tidak pernah buat borang sendiri.',
    'Access codes': 'Kod akses', 'Waiting': 'Menunggu', 'Ready at release time': 'Siap pada masa dilepaskan', 'Released': 'Dilepaskan', 'Hidden': 'Disembunyikan',
    'arrival form + rules': 'borang ketibaan + peraturan', 'payment': 'bayaran', 'release time': 'masa dilepaskan',
    'Released by you': 'Dilepaskan oleh anda', 'Codes show from 5:00 AM on check-in day.': 'Kod dipaparkan dari 5:00 pagi hari check-in.',
    'Release codes for check-in day': 'Lepaskan kod untuk hari check-in', 'Hide codes…': 'Sembunyikan kod…', 'Codes released': 'Kod dilepaskan', 'Codes hidden': 'Kod disembunyikan',
    'Released by host': 'Dilepaskan oleh host',
    'Payment proofs': 'Bukti bayaran', 'No payment proof uploaded yet.': 'Belum ada bukti bayaran dimuat naik.', 'To check': 'Perlu disemak',
    'Same image used before': 'Gambar sama pernah digunakan', 'Review': 'Semak', 'Already reviewed': 'Sudah disemak', 'Proof': 'Bukti',
    'Check your bank app for the credit, then approve.': 'Semak app bank untuk wang masuk, kemudian luluskan.',
    'Open your bank app first. Approve only what actually arrived. A proof screenshot is not money.': 'Buka app bank dahulu. Luluskan hanya wang yang betul-betul masuk. Screenshot bukti bukan wang.',
    'Only approve if the bank shows a separate, new credit.': 'Luluskan hanya jika bank tunjuk wang masuk baru yang berasingan.',
    'This exact image was uploaded before.': 'Gambar yang sama ini pernah dimuat naik.', 'Received in bank': 'Diterima dalam bank', 'Date in bank': 'Tarikh dalam bank',
    'Bank reference': 'Rujukan bank', 'Not received / wrong?': 'Tidak diterima / salah?', 'Reject': 'Tolak', 'Ask for new proof': 'Minta bukti baru',
    'Open full size': 'Buka saiz penuh', 'Amount': 'Jumlah', 'Amount (RM)': 'Jumlah (RM)', 'Reason': 'Sebab', 'Note': 'Nota', 'Date': 'Tarikh',
    // checkout / inspection / refund
    'Waiting for inspection': 'Tunggu pemeriksaan', 'Waiting for guest details': 'Tunggu butiran tetamu', 'Recipient verified': 'Penerima disahkan',
    'Ready to transfer': 'Sedia untuk dipindahkan', 'Transferred': 'Sudah dipindahkan', 'Transfer failed': 'Pindahan gagal', 'No refund due': 'Tiada refund',
    'Guest has not given refund details yet.': 'Tetamu belum beri butiran refund.', 'Refund to': 'Refund kepada', 'Refund to guest': 'Refund kepada tetamu',
    'Deposit held': 'Deposit dipegang', 'Deposit received': 'Deposit diterima', 'Inspected myself — all OK': 'Saya periksa sendiri — semua OK',
    'Record that YOU inspected the unit and everything is OK?': 'Rekod bahawa ANDA sudah periksa unit dan semuanya OK?', 'Inspection: all OK.': 'Pemeriksaan: semua OK.',
    '+ Add deduction': '+ Tambah potongan', 'More than deposit held!': 'Lebih daripada deposit yang dipegang!', 'Change decision': 'Ubah keputusan',
    'Suggestions are not approved policy. Only charge what the house rules disclose, with evidence. Normal cleaning/laundry is never charged.': 'Cadangan bukan polisi yang diluluskan. Caj hanya apa yang dinyatakan dalam peraturan rumah, dengan bukti. Pembersihan/dobi biasa tidak pernah dicaj.',
    'Evidence: choose inspection photo…': 'Bukti: pilih gambar pemeriksaan…', 'What was it?': 'Apa yang berlaku?',
    'Keys / card': 'Kunci / kad', 'Aircond / appliances': 'Aircond / peralatan', 'Damage / missing': 'Rosak / hilang', 'Smoking / stains': 'Merokok / kotoran',
    'Kitchen / rubbish': 'Dapur / sampah', 'Towels / linen': 'Tuala / cadar', 'Aircond left running': 'Aircond dibiar terpasang', 'Lights / appliances left on': 'Lampu / peralatan dibiar terpasang',
    'Dishes left unwashed': 'Pinggan tidak dibasuh', 'Excess rubbish left': 'Sampah berlebihan ditinggalkan', 'Extraordinary cleaning': 'Pembersihan luar biasa',
    'Linen stains': 'Kotoran pada cadar', 'Lost key / access card': 'Kunci / kad akses hilang', 'Smoking inside': 'Merokok di dalam', 'Towel missing / damaged': 'Tuala hilang / rosak',
    'Verify recipient': 'Sahkan penerima', 'Name matches in my bank app': 'Nama sepadan dalam app bank saya', 'Confirm refund transferred': 'Sahkan refund sudah dipindahkan',
    'Confirm transferred': 'Sahkan sudah dipindahkan', 'Transfer failed…': 'Pindahan gagal…', 'Transferred on': 'Dipindahkan pada', 'Reference': 'Rujukan',
    'What happened? (e.g. name mismatch, transfer rejected)': 'Apa berlaku? (cth. nama tidak sepadan, pindahan ditolak)', 'Marked as failed — no receipt issued': 'Ditanda gagal — tiada resit dikeluarkan',
    'Unit ready — release block': 'Unit siap — buka sekatan', 'Unsafe / not ready — block unit': 'Tidak selamat / belum siap — sekat unit',
    'Checked out · housekeeping created': 'Sudah checkout · tugas housekeeping dicipta', 'Upload another photo': 'Muat naik gambar lain', 'key photo': 'gambar kunci', 'photo': 'gambar',
    'Normal cleaning and laundry are never charged to the guest.': 'Pembersihan dan dobi biasa tidak pernah dicaj kepada tetamu.',
    'No refund due — DS issued': 'Tiada refund — DS dikeluarkan', 'Guest asked for review': 'Tetamu minta semakan semula', 'Overpayment to return': 'Lebihan bayaran untuk dipulangkan',
    'Refunded': 'Sudah direfund', 'Received': 'Diterima', 'Paid': 'Dibayar', 'Due': 'Perlu dibayar', 'Total': 'Jumlah', 'Extra': 'Tambahan',
    'Already paid': 'Sudah dibayar', 'No receipt': 'Tiada resit', 'Receipt': 'Resit', 'View': 'Lihat', 'Open PDF': 'Buka PDF', 'Documents': 'Dokumen',

    // ---- Finance
    'Overview': 'Ringkasan', 'Platform payouts': 'Bayaran platform', 'Money out': 'Wang keluar', 'Owner & host': 'Owner & host', 'Bank ledger': 'Lejar bank',
    'Expected': 'Dijangka', 'Partly received': 'Diterima sebahagian', 'Reconciled': 'Sudah dipadankan', 'Difference — check': 'Ada beza — semak',
    'To pay': 'Perlu dibayar', 'Void': 'Batal', 'Draft': 'Draf', 'Approved — to pay': 'Diluluskan — perlu dibayar', 'From': 'Dari', 'To': 'Hingga',
    'Property': 'Homestay', 'Properties': 'Homestay', 'Month': 'Bulan', 'Money': 'Wang', 'Cash in': 'Wang masuk', 'Cash out': 'Wang keluar',
    'Net cash movement': 'Pergerakan tunai bersih', 'Guests still owe': 'Tetamu masih berhutang', 'Deposits held (owed to guests)': 'Deposit dipegang (hutang kepada tetamu)',
    'Deposits held (liability)': 'Deposit dipegang (liabiliti)', 'Platform payouts expected': 'Bayaran platform dijangka', 'Bills to pay': 'Bil perlu dibayar',
    'Gross accommodation': 'Penginapan kasar', 'Accommodation (gross)': 'Penginapan (kasar)', 'Platform fees withheld': 'Yuran platform ditolak', 'Net of platform fees': 'Bersih selepas yuran platform',
    'Net after operating costs': 'Bersih selepas kos operasi', 'not profit': 'bukan keuntungan', 'No deposits held.': 'Tiada deposit dipegang.',
    '+ Record platform payout': '+ Rekod bayaran platform', 'Record platform payout': 'Rekod bayaran platform', 'Platform payout': 'Bayaran platform', 'Payout date': 'Tarikh bayaran',
    'Payout reference': 'Rujukan bayaran', 'Expected net': 'Bersih dijangka', 'Gross': 'Kasar', 'Payout saved — now record the bank credit': 'Bayaran disimpan — sekarang rekod wang masuk bank',
    'Record bank credit': 'Rekod wang masuk bank', 'Save bank credit': 'Simpan wang masuk bank', 'Explain difference': 'Terangkan beza', 'Explain payout difference': 'Terangkan beza bayaran',
    'Save explanation': 'Simpan penerangan', 'Payout adjustments': 'Pelarasan bayaran', 'Adjustment': 'Pelarasan', 'Adj.': 'Pelarasan', 'No payouts recorded.': 'Tiada bayaran direkodkan.',
    'Not in a payout yet': 'Belum dalam bayaran', 'Airbnb / Agoda not in a payout': 'Airbnb / Agoda belum dalam bayaran', 'All matched.': 'Semua sepadan.',
    'Enter exactly what the bank shows. If it differs from the statement, the payout is held until you explain the difference.': 'Masukkan tepat seperti yang bank tunjuk. Jika berbeza dengan penyata, bayaran ditahan sehingga anda terangkan beza itu.',
    '+ Money out / bill': '+ Wang keluar / bil', 'Money out / bill': 'Wang keluar / bil', 'No expenses in this period.': 'Tiada perbelanjaan dalam tempoh ini.',
    'Category': 'Kategori', 'Vendor': 'Vendor', 'What for': 'Untuk apa', 'Paid by': 'Dibayar dengan', 'Bank transfer': 'Pindahan bank', 'Cash': 'Tunai', 'Card': 'Kad',
    'E-wallet': 'E-wallet', 'Paid on': 'Dibayar pada', 'Paid to': 'Dibayar kepada', 'Receipt / invoice': 'Resit / invois', 'Invoice / photo': 'Invois / gambar',
    'Split across properties': 'Bahagi antara homestay', 'Split': 'Bahagi', 'Save as draft': 'Simpan sebagai draf', 'Saved as bill to pay': 'Disimpan sebagai bil perlu dibayar',
    'Mark paid': 'Tanda dibayar', 'Mark bill paid': 'Tanda bil dibayar', 'Confirm paid': 'Sahkan dibayar', 'Void expense': 'Batalkan perbelanjaan', 'Only for a wrong entry that was never paid.': 'Hanya untuk rekod salah yang tidak pernah dibayar.',
    'Upload the actual receipt or invoice first.': 'Muat naik resit atau invois sebenar dahulu.', 'bill to pay': 'bil perlu dibayar',
    'Building maintenance fee / JMB / sewerage': 'Yuran penyelenggaraan bangunan / JMB / pembetungan', 'Utilities / internet / subscriptions': 'Utiliti / internet / langganan',
    'Maintenance / service': 'Penyelenggaraan / servis', 'Other expense': 'Perbelanjaan lain', 'Turnover cost': 'Kos turnover',
    '+ Other money in': '+ Wang masuk lain', 'Other money in': 'Wang masuk lain', 'Record money in': 'Rekod wang masuk', 'Received by': 'Diterima oleh', 'Received on': 'Diterima pada', 'Date received': 'Tarikh diterima',
    'Guest payments are recorded from the booking. Airbnb/Agoda money goes under Platform payouts.': 'Bayaran tetamu direkod dari tempahan. Wang Airbnb/Agoda masuk di bawah Bayaran platform.',
    'Wallets': 'Dompet', 'Use Quick setup above to start the wallets.': 'Guna Persediaan pantas di atas untuk mula dompet.', 'Owed since ': 'Terhutang sejak ',
    'Owner owes (costs more than stays)': 'Owner berhutang (kos lebih daripada penginapan)', 'Withdraw from owner wallet': 'Keluarkan dari dompet owner', 'Save withdrawal': 'Simpan pengeluaran',
    'Transfer history': 'Sejarah pindahan', 'Transfer': 'Pindahan', 'Confirm transfer': 'Sahkan pindahan', 'Owner settlement': 'Penyelesaian owner', 'Owner / host settlement': 'Penyelesaian owner / host',
    '+ New settlement': '+ Penyelesaian baru', 'New settlement': 'Penyelesaian baru', 'No settlements yet.': 'Belum ada penyelesaian.', 'Void settlement': 'Batalkan penyelesaian',
    'Draft saved — approve, then transfer': 'Draf disimpan — luluskan, kemudian pindahkan', 'Do the transfer in your bank app first. This creates the statement, payment confirmation and one payment voucher.': 'Buat pindahan dalam app bank dahulu. Ini mencipta penyata, pengesahan bayaran dan satu baucar bayaran.',
    '+ Agreement': '+ Perjanjian', 'Agreement': 'Perjanjian', 'New agreement': 'Perjanjian baru', 'Save agreement': 'Simpan perjanjian', 'No agreements yet.': 'Belum ada perjanjian.',
    'Add an owner or host agreement first': 'Tambah perjanjian owner atau host dahulu', 'Add the owner or host as a payee first': 'Tambah owner atau host sebagai penerima dahulu',
    '+ Payee': '+ Penerima', 'Payee': 'Penerima', 'New payee': 'Penerima baru', 'Save payee': 'Simpan penerima', 'Bank': 'Bank', 'Account holder': 'Pemegang akaun',
    'Account number': 'Nombor akaun', 'Account numbers are encrypted and shown masked. Revealing one is logged.': 'Nombor akaun disulitkan dan disembunyikan. Setiap kali dibuka akan direkodkan.',
    'Save — I confirm this account is correct': 'Simpan — saya sahkan akaun ini betul', 'Effective from': 'Berkuat kuasa dari', 'Basis': 'Asas', 'Percentage': 'Peratusan',
    'Percentage of': 'Peratusan daripada', 'Owner gets per night (RM)': 'Owner dapat setiap malam (RM)', 'Per checked-out stay (RM)': 'Setiap penginapan yang checkout (RM)',
    'Host commission': 'Komisen host', 'Take these costs from the owner\'s share': 'Tolak kos ini daripada bahagian owner', 'No signed copy': 'Tiada salinan bertandatangan',
    'Owner and host are separate payees with separate agreements. SafeHauss assumes no rates — enter the signed terms.': 'Owner dan host ialah penerima berasingan dengan perjanjian berasingan. SafeHauss tidak menganggap apa-apa kadar — masukkan terma yang ditandatangani.',
    'Period from': 'Tempoh dari', 'Period to': 'Tempoh hingga', 'Covers stays up to': 'Meliputi penginapan sehingga', 'Formula': 'Formula',
    'Rates saved': 'Kadar disimpan', 'Save rates': 'Simpan kadar', 'Monthly bills': 'Bil bulanan', 'No monthly bills.': 'Tiada bil bulanan.', '+ Bill': '+ Bil',
    'New monthly bill': 'Bil bulanan baru', 'Add monthly bill': 'Tambah bil bulanan', 'Add bill': 'Tambah bil', 'Bill name': 'Nama bil', 'Save bill': 'Simpan bil',
    'amount changes monthly': 'jumlah berubah setiap bulan', 'Bill added — mark it paid once you pay': 'Bil ditambah — tanda dibayar selepas anda bayar', 'Start month': 'Bulan mula',
    'Next due': 'Tarikh akhir seterusnya', 'Overdue': 'Lewat', 'Due this week': 'Perlu dibayar minggu ini', 'On schedule': 'Ikut jadual', 'Ended': 'Tamat',
    'Bank ticks saved': 'Tanda bank disimpan', 'Save ticks': 'Simpan tanda', 'No bank movements in this period.': 'Tiada pergerakan bank dalam tempoh ini.',
    'Check journals': 'Semak jurnal', 'All documents': 'Semua dokumen', 'RV · money in': 'RV · wang masuk', 'PV · money out': 'PV · wang keluar',
    'No documents match.': 'Tiada dokumen sepadan.', 'No documents yet.': 'Belum ada dokumen.', 'Filing & export': 'Simpanan & eksport', 'Document filing': 'Simpanan dokumen',
    'File new documents': 'Simpan dokumen baru', 'File new documents to Drive': 'Simpan dokumen baru ke Drive', 'Save all to Google Drive now': 'Simpan semua ke Google Drive sekarang',
    'Test Drive connection': 'Uji sambungan Drive', 'Waiting to be filed': 'Menunggu untuk disimpan', 'Filed': 'Sudah disimpan', 'not connected yet': 'belum disambung',
    'Download CSV': 'Muat turun CSV', 'Finance OS export': 'Eksport Finance OS', 'Reverse': 'Terbalikkan', 'Reverse record': 'Terbalikkan rekod', 'Reverse bank record': 'Terbalikkan rekod bank',
    'Adds an opposite entry, voids its documents and gives the guest/payee a credit note. Use only for a record that is wrong.': 'Menambah catatan bertentangan, membatalkan dokumennya dan memberi nota kredit kepada tetamu/penerima. Guna hanya untuk rekod yang salah.',
    'Documents marked STAGING are demo samples until the issuer details are approved.': 'Dokumen bertanda STAGING ialah contoh demo sehingga butiran pengeluar diluluskan.',
    'Inspection': 'Pemeriksaan', 'Deductions': 'Potongan', 'Guest details': 'Butiran tetamu', 'Now': 'Sekarang', 
    'Get the unit inspected (send the housekeeping link, or inspect it yourself).': 'Periksa unit (hantar link housekeeping, atau periksa sendiri).',
    'Decide the refund: full refund, or deductions with evidence.': 'Tentukan refund: penuh, atau ada potongan dengan bukti.',
    'Waiting for the guest to give refund details.': 'Menunggu tetamu beri butiran refund.', 'Transfer the refund in your bank app, then confirm here.': 'Pindahkan refund dalam app bank, kemudian sahkan di sini.',
    'Refund finished.': 'Refund selesai.', 'Check the refund name in your bank app, then verify.': 'Semak nama penerima dalam app bank, kemudian sahkan.', 'The guest asked you to review the decision.': 'Tetamu minta anda semak semula keputusan.',
    'Step 1 of 2': 'Langkah 1 daripada 2', 'Step 2 of 2': 'Langkah 2 daripada 2', 'What was found': 'Apa yang dijumpai', 'All good': 'Semua OK',
    'Deduct for damage or rule breaks': 'Potong untuk kerosakan atau langgar peraturan', 'With a reason, amount and photo': 'Dengan sebab, jumlah dan gambar',
    'Find this credit:': 'Cari wang masuk ini:', 'Amount received (RM)': 'Jumlah diterima (RM)', 'Bank reference (from your bank app)': 'Rujukan bank (dari app bank)', 'Method': 'Kaedah',
    'Approve & record': 'Lulus & rekod', 'e.g. We have not received this transfer yet. Please check the account number.': 'cth. Kami belum terima pindahan ini. Sila semak nombor akaun.',
    'Look at the proof': 'Lihat bukti', 'Check your bank': 'Semak bank', '✋ Not received / wrong?': '✋ Tidak diterima / salah?',
    'Payment not received': 'Bayaran tidak diterima', 'Before you continue': 'Sebelum teruskan', 'Open your bank app.': 'Buka app bank anda.',
    'Type what actually arrived below. A proof screenshot is not money.': 'Taip jumlah yang betul-betul masuk di bawah. Screenshot bukti bukan wang.',
    'You are approving': 'Anda meluluskan', 'Matches the amount due.': 'Sama dengan jumlah perlu dibayar.',
    'Approving records the money in, issues the receipt and documents, and the guest sees it straight away.': 'Bila diluluskan, wang masuk direkod, resit dan dokumen dikeluarkan, dan tetamu nampak terus.',
    'Room & dates': 'Bilik & tarikh', 'Guest & source': 'Tetamu & sumber', 'Price & check': 'Harga & semak', 'Step 1 of 3': 'Langkah 1 daripada 3', 'Step 2 of 3': 'Langkah 2 daripada 3', 'Step 3 of 3': 'Langkah 3 daripada 3',
    '‹ Back': '‹ Kembali', 'Next ›': 'Seterusnya ›', 'Edit': 'Ubah', 'Tap Edit next to the room or dates to change them': 'Tekan Ubah di sebelah bilik atau tarikh untuk menukarnya',
    'Viewing is recorded.': 'Setiap paparan direkodkan.', 'Show full details': 'Tunjuk butiran penuh', 'Charges by source': 'Caj ikut sumber', 'Type': 'Jenis', 'When': 'Bila',
    'No date': 'Tiada tarikh', 'all months': 'semua bulan', 'Saved': 'Disimpan', 'saved': 'disimpan', 'Save': 'Simpan', 'Add': 'Tambah', 'Remove': 'Buang',
    'No changes': 'Tiada perubahan', 'Up to date': 'Terkini', 'Import': 'Import', 'Imported': 'Diimport', 'Preview': 'Pratonton', 'Report': 'Laporan', 'Reports': 'Laporan',
    'Show report': 'Tunjuk laporan', 'Task': 'Tugas', 'Item': 'Item', 'Unit': 'Unit', 'Where': 'Di mana', 'Shop': 'Kedai', 'Average per turnover': 'Purata setiap turnover',

    // ---- Ops
    'Operations': 'Operasi', 'Stock & shopping': 'Stok & belian', 'Maintenance': 'Penyelenggaraan', 'Turnover costs': 'Kos turnover',
    'Pick the homestay first, then check stock, repairs and cleaning costs.': 'Pilih homestay dahulu, kemudian semak stok, pembaikan dan kos pembersihan.',
    'OK': 'OK', 'Low': 'Rendah', 'Empty': 'Habis', 'Stock check': 'Semakan stok', 'Save stock check': 'Simpan semakan stok', 'Stock to buy': 'Stok perlu dibeli',
    'Shopping list': 'Senarai belian', 'Nothing low or empty.': 'Tiada yang rendah atau habis.', 'Nothing to buy — all OK.': 'Tiada perlu dibeli — semua OK.',
    'Tick what you bought': 'Tanda apa yang anda beli', 'I bought these…': 'Saya sudah beli ini…', 'Save purchase': 'Simpan belian', 'Save anyway (separate purchase)': 'Simpan juga (belian berasingan)',
    'Stock goes back to OK only after you record the real purchase with its receipt.': 'Stok kembali OK hanya selepas anda rekod belian sebenar dengan resitnya.',
    'Housekeeping can also update levels from their task link after each checkout.': 'Housekeeping juga boleh kemas kini tahap stok dari link tugas mereka selepas setiap checkout.',
    '+ Item': '+ Item', 'Add stock item': 'Tambah item stok', 'Add suggested list': 'Tambah senarai cadangan', 'Suggested list added': 'Senarai cadangan ditambah',
    '+ Maintenance task': '+ Tugas penyelenggaraan', 'Maintenance task': 'Tugas penyelenggaraan', 'Add task': 'Tambah tugas', 'No maintenance tasks yet.': 'Belum ada tugas penyelenggaraan.',
    'Add suggested schedule': 'Tambah jadual cadangan', 'Suggested schedule added': 'Jadual cadangan ditambah', 'Service date': 'Tarikh servis', 'One-off': 'Sekali sahaja',
    'No turnovers in this period.': 'Tiada turnover dalam tempoh ini.', 'No checkouts in this period.': 'Tiada checkout dalam tempoh ini.',
    'Cleaning per checked-out stay, by unit:': 'Pembersihan setiap penginapan yang checkout, ikut unit:', 'actual cost': 'kos sebenar', 'over 14 days': 'lebih 14 hari',
    'When a cleaning or laundry task is marked done, SafeHauss records a': 'Bila tugas pembersihan atau dobi ditanda siap, SafeHauss merekod satu',

    // ---- More / settings
    'Settings: payment details guests see, door codes, and your host code.': 'Tetapan: butiran bayaran yang tetamu nampak, kod pintu, dan kod host anda.',
    'Signed in': 'Log masuk sebagai', 'Change host code': 'Tukar kod host', 'Log out': 'Log keluar', 'Language': 'Bahasa',
    'Current host code': 'Kod host semasa', 'Save new code': 'Simpan kod baru', 'Type the new code again': 'Taip kod baru sekali lagi', 'The two new codes do not match': 'Dua kod baru itu tidak sama',
    'Host code changed': 'Kod host ditukar', 'Saved — sign in with your new host code': 'Disimpan — log masuk dengan kod host baru anda',
    'Other devices will be signed out. Guests and housekeeping do not use this code.': 'Peranti lain akan dilog keluar. Tetamu dan housekeeping tidak guna kod ini.',
    'ON — deposit and extra charges are collected in the guest link': 'ON — deposit dan caj tambahan dikutip dalam link tetamu', 'OFF — nothing collected in the guest link': 'OFF — tiada apa dikutip dalam link tetamu',
    '💬 WhatsApp quick replies': '💬 Balasan pantas WhatsApp', 'Payment details shown to guests': 'Butiran bayaran yang ditunjuk kepada tetamu',
    'Shown only to guests with an amount due.': 'Ditunjuk hanya kepada tetamu yang ada jumlah perlu dibayar.', 'Staging:': 'Staging:',
    'Stored encrypted. Released to the guest only when arrival + rules are done, nothing is owed, and from 12:00 PM on check-in day. Changing a code here does not change the physical lock.': 'Disimpan secara sulit. Dilepaskan kepada tetamu hanya bila borang ketibaan + peraturan siap, tiada hutang, dan dari 12:00 tengah hari hari check-in. Menukar kod di sini tidak menukar kunci sebenar.',
    'Import past bookings': 'Import tempahan lama', 'Download CSV template': 'Muat turun templat CSV', 'CSV file': 'Fail CSV', 'Choose the CSV file first': 'Pilih fail CSV dahulu',
    'Key in old orders in a spreadsheet, save as CSV, then upload. Past orders are saved for records and reports only — no payments, deposits or documents are created. Check the preview before importing.': 'Masukkan tempahan lama dalam spreadsheet, simpan sebagai CSV, kemudian muat naik. Tempahan lama disimpan untuk rekod dan laporan sahaja — tiada bayaran, deposit atau dokumen dicipta. Semak pratonton sebelum import.',
    '🚀 Go live': '🚀 Go live', 'Go live…': 'Go live…', 'Go live now': 'Go live sekarang', 'Type GO LIVE to confirm': 'Taip GO LIVE untuk sahkan', '✅ Live': '✅ Live',
    'SafeHauss ONE is live. Documents carry the real issuer.': 'SafeHauss ONE sudah live. Dokumen membawa nama pengeluar sebenar.',
    'Clear test data — all test bookings, guests, payments, documents, expenses and settlements. Keeps properties, settings, access codes, payment details, owners, host, agreements and monthly bills.': 'Padam data ujian — semua tempahan, tetamu, bayaran, dokumen, perbelanjaan dan penyelesaian ujian. Kekalkan homestay, tetapan, kod akses, butiran bayaran, owner, host, perjanjian dan bil bulanan.',
    'and the demo labels are gone. This cannot be undone from the app.': 'dan label demo hilang. Ini tidak boleh dibatalkan dari app.',
    'Save codes': 'Simpan kod', 'Remember to change the real lock too when you rotate a code.': 'Ingat tukar kunci sebenar juga bila anda tukar kod.',
    'use made-up demo codes only.': 'guna kod demo rekaan sahaja.', 'enter DEMO details and a DEMO QR only. Never the real account or QR here.': 'masukkan butiran DEMO dan QR DEMO sahaja. Jangan sekali-kali akaun atau QR sebenar di sini.',
    'Due before check-in. Each guest sees it in their link and gets an updated invoice.': 'Perlu dibayar sebelum check-in. Setiap tetamu nampak dalam link mereka dan dapat invois terkini.',
    'One mailbox PIN for Room 1, Room 2 and Entire Home. The rooms use manual keys kept in the mailbox.': 'Satu PIN peti surat untuk Room 1, Room 2 dan Entire Home. Bilik guna kunci manual yang disimpan dalam peti surat.',
    'Not asked (Sutera Bay)': 'Tidak ditanya (Sutera Bay)', 'Guest pays host directly': 'Tetamu bayar terus kepada host', 'Connected to': 'Disambung ke',
    'Reply “OKAY” means the guest agrees to the rules and deposit terms — it is not a payment or a confirmed booking. Airbnb / Agoda: follow the platform’s payment and deposit rules. Parking rates follow building management and may change.': 'Balasan “OKAY” bermaksud tetamu setuju dengan peraturan dan terma deposit — ia bukan bayaran atau tempahan yang disahkan. Airbnb / Agoda: ikut peraturan bayaran dan deposit platform. Kadar parking ikut pengurusan bangunan dan boleh berubah.',

    // ---- second pass (found by walking every screen in BM)
    'Search name, phone or ref': 'Cari nama, telefon atau rujukan', 'All homestays': 'Semua homestay', 'Close': 'Tutup',
    'Money in is recorded when you approve a payment. Use': 'Wang masuk direkod bila anda luluskan bayaran. Guna',
    'for bills you pay (cleaner, laundry, repairs).': 'untuk bil yang anda bayar (pembersih, dobi, pembaikan).',
    'Net cash movement is': 'Pergerakan tunai bersih adalah', '. Deposits held are owed back to guests.': '. Deposit yang dipegang perlu dipulangkan kepada tetamu.',
    'Suggested items are a starting point (toiletries, kitchen, cleaning, linen). Remove or add to match your unit.': 'Item cadangan hanya permulaan (kelengkapan mandi, dapur, pembersihan, cadar). Buang atau tambah ikut unit anda.',
    'nothing is collected here. Direct bookings always pay here.': 'tiada apa dikutip di sini. Tempahan terus sentiasa bayar di sini.',
    'Ready messages for enquiries before a booking exists (rules, deposit, reply OKAY), plus welcome, rules and parking. English or BM. Copy, or open WhatsApp and pick the chat.': 'Mesej siap untuk pertanyaan sebelum ada tempahan (peraturan, deposit, balas OKAY), serta alu-aluan, peraturan dan parking. English atau BM. Salin, atau buka WhatsApp dan pilih chat.',
    'use DEMO details and a DEMO QR image only.': 'guna butiran DEMO dan gambar QR DEMO sahaja.',
    'When your phone tests are done: makes a backup of the database, clears the test data (optional), and turns STAGING off. After this, documents carry': 'Bila ujian di telefon sudah siap: buat backup pangkalan data, padam data ujian (pilihan), dan matikan STAGING. Selepas ini, dokumen membawa nama',
    'Refundable security deposit': 'Deposit keselamatan boleh dipulangkan', 'Payments & documents': 'Bayaran & dokumen',
    'Shows the codes from 5:00 AM on check-in day. Deposit must be paid and the car plate given.': 'Kod dipaparkan dari 5:00 pagi hari check-in. Deposit mesti dibayar dan nombor plat kereta diberi.',
    'Shows the codes from 5:00 AM on check-in day. Deposit must be paid.': 'Kod dipaparkan dari 5:00 pagi hari check-in. Deposit mesti dibayar.',
    'Email': 'E-mel', '(optional)': '(pilihan)', '(internal, optional)': '(dalaman, pilihan)', 'Booking value (RM)': 'Nilai tempahan (RM)',
    'Refundable deposit (RM)': 'Deposit boleh dipulangkan (RM)', 'Add extra charge': 'Tambah caj tambahan', 'Choose booking…': 'Pilih tempahan…',
    'Enter the payout from the Airbnb/Agoda statement (gross, fee, net per booking), then record the actual bank credit. Fees withheld by the platform are not a bank payment. No platform API is connected.': 'Masukkan bayaran dari penyata Airbnb/Agoda (kasar, yuran, bersih setiap tempahan), kemudian rekod wang sebenar yang masuk bank. Yuran yang ditolak platform bukan bayaran bank. Tiada API platform disambung.',
    'Platform statement (PDF / screenshot)': 'Penyata platform (PDF / screenshot)', 'Save payout': 'Simpan bayaran', 'From the statement': 'Dari penyata',
    'Gross − platform fee ± adjustment = net per booking, as shown on the statement. Record the bank credit afterwards.': 'Kasar − yuran platform ± pelarasan = bersih setiap tempahan, seperti dalam penyata. Rekod wang masuk bank selepas itu.',
    'Guest toiletries': 'Kelengkapan mandi tetamu', 'Kitchen consumables': 'Barang guna habis dapur', 'Cleaning / fragrance': 'Pembersihan / pewangi', 'Linen & towels': 'Cadar & tuala',
    'New host code (min 8 characters)': 'Kod host baru (min 8 aksara)', 'Before booking': 'Sebelum tempahan', 'After confirmation': 'Selepas pengesahan',
    'Before booking — rules, deposit & reply OKAY': 'Sebelum tempahan — peraturan, deposit & balas OKAY', 'Reservation confirmed — warm welcome': 'Tempahan disahkan — ucapan alu-aluan',
    'House rules & deposit': 'Peraturan rumah & deposit', 'Parking & vehicle registration': 'Parking & pendaftaran kenderaan', 'Parking information': 'Maklumat parking',
    'Before booking — Room 1 (Studio)': 'Sebelum tempahan — Room 1 (Studio)', 'Before booking — Room 2 (1 Bedroom)': 'Sebelum tempahan — Room 2 (1 Bilik)', 'Before booking — Entire Home': 'Sebelum tempahan — Entire Home',
    'DuitNow QR image': 'Gambar QR DuitNow', 'Mailbox number': 'Nombor peti surat', 'Mailbox PIN': 'PIN peti surat', 'Door PIN': 'PIN pintu',
    'Your parking bay (Level 5)': 'Petak parking anda (Aras 5)', 'Wi-Fi name': 'Nama Wi-Fi', 'Wi-Fi password': 'Kata laluan Wi-Fi', 'Go live': 'Go live',
    'A backup copy of the database is saved first (Drive › 99 Backups & Previous Versions).': 'Salinan backup pangkalan data disimpan dahulu (Drive › 99 Backups & Previous Versions).',
    'preparing': 'bersiap', '👁 See what the guest sees': '👁 Lihat paparan tetamu',
    '☀️ Good morning': '☀️ Selamat pagi', '🌤️ Good afternoon': '🌤️ Selamat petang', '🌙 Good evening': '🌙 Selamat malam',
    'To clean': 'Perlu dibersihkan', 'Still owed': 'Belum bayar', '📋 Copy summary': '📋 Salin ringkasan',
    '⭐ Guest ratings': '⭐ Rating tetamu', 'Open ratings': 'Buka rating', 'Mark handled': 'Tanda selesai', 'Marked handled': 'Ditanda selesai',
    "Stars, what guests liked or want improved, and which reviews may be shown on the SafeHauss site (only with the guest's permission).": 'Bintang, apa yang tetamu suka atau mahu diperbaiki, dan ulasan mana boleh dipapar di laman SafeHauss (hanya dengan izin tetamu).',
    'Contact the guest and fix it, then mark it handled.': 'Hubungi tetamu dan baiki, kemudian tanda selesai.',
    'No ratings yet. Guests can rate their stay after they check out.': 'Belum ada rating. Tetamu boleh beri rating selepas checkout.',
    'Show on the SafeHauss site': 'Papar di laman SafeHauss', 'The guest did not allow this review to be shown publicly.': 'Tetamu tidak benarkan ulasan ini dipapar secara umum.',
    'Shown on the site': 'Dipapar di laman', 'Hidden from the site': 'Disembunyikan dari laman',
    'Clean': 'Bersih', 'Comfy': 'Selesa', 'Fast Wi-Fi': 'Wi-Fi laju', 'Easy check-in': 'Check-in mudah', 'Host replied fast': 'Host cepat balas', 'Location': 'Lokasi', 'Good value': 'Berbaloi',
    'Cleanliness': 'Kebersihan', 'Bathroom': 'Bilik air', 'Noise': 'Bising', 'Parking': 'Parking', 'Aircond': 'Aircond', 'Unclear instructions': 'Arahan kurang jelas',
    'Agoda / Airbnb guests pay the refundable deposit and any extra charges (late checkout, extra car…) in their guest link. The room price is still paid on the platform.': 'Tetamu Agoda / Airbnb bayar deposit boleh dipulangkan dan caj tambahan (checkout lewat, kereta tambahan…) dalam link tetamu. Harga bilik masih dibayar di platform.', 'Language / Bahasa': 'Bahasa / Language',
  }));

  // text that carries a value: [pattern, replacement]
  const P = [
    [/^Low rating (★+☆*)$/, 'Rating rendah $1'],
    [/^(\d+) bookings found · all dates$/, '$1 tempahan dijumpai · semua tarikh'],
    [/^Check payment · (.+)$/, 'Semak bayaran · $1'],
    [/^Full refund (RM[\d,.]+)$/, 'Refund penuh $1'],
    [/^Inspect & refund · (.+)$/, 'Periksa & refund · $1'],
    [/^All good — full refund (RM[\d,.]+)$/, 'Semua OK — refund penuh $1'],
    [/^Approve deductions · refund (RM[\d,.]+)$/, 'Luluskan potongan · refund $1'],
    [/^(\d+) ratings?$/, '$1 rating'],
    [/^· shown as “(.+)” · (.+)$/, '· dipapar sebagai “$1” · $2'],
    [/^· (.+) · out (.+)$/, '· $1 · keluar $2'],
    [/^Payment due (RM[\d,.]+)$/, 'Bayaran tertunggak $1'],
    [/^(RM[\d,.]+) due$/, '$1 tertunggak'],
    [/^· in (.+)$/, (m, a) => '· tiba ' + a],
    [/^in (\d+ \w{3})$/, 'tiba $1'],
    [/^from (\d.+)$/, 'dari $1'], [/^by (\d.+)$/, 'sebelum $1'], [/^out (\d.+)$/, 'keluar $1'],
    [/^Arriving · (.+)$/, 'Tiba · $1'],
    [/^You need to (.+)\.$/, (m, a) => 'Anda perlu ' + a.split(', ').map(part).join(', ') + '.'],
    [/^Guest still needs to (.+)\.$/, (m, a) => 'Tetamu masih perlu ' + a.split(' and ').map(part).join(' dan ') + '.'],
    [/^Stay closed — nothing left to do\.$/, 'Penginapan selesai — tiada apa lagi perlu dibuat.'],
    [/^Guest is staying — nothing needed\.$/, 'Tetamu sedang menginap — tiada apa perlu dibuat.'],
    [/^Booked, paid and ready\.$/, 'Sudah ditempah, dibayar dan siap.'],
    [/^(Booking|Payment|Guest|Access|Refund): (.+)$/, (m, k, v) => `${tr1(k)}: ${STATUS[v] || v}`],
    [/^Waiting for: (.+)$/, (m, a) => 'Menunggu: ' + a.replace(/ · releases /, ' · dilepaskan ').split(', ').map(x => { const [h, ...r] = x.split(' · '); return [tr1(h), ...r].join(' · '); }).join(', ')],
    [/^Done · next (.+)$/, 'Siap · seterusnya $1'],
    [/^Recorded · (.+)$/, 'Direkodkan · $1'], [/^Saved · (.+)$/, 'Disimpan · $1'], [/^Paid · (.+)$/, 'Dibayar · $1'],
    [/^Refund recorded · (.+)$/, 'Refund direkodkan · $1'], [/^Decision saved · refund (.+)$/, 'Keputusan disimpan · refund $1'],
    [/^Reversed · credit note (.+)$/, 'Diterbalikkan · nota kredit $1'], [/^Blocked: (.+)$/, 'Disekat: $1'],
    [/^Imported (\d+) booking\(s\)$/, '$1 tempahan diimport'],
    [/^Deposit added to (\d+) bookings?$/, 'Deposit ditambah kepada $1 tempahan'],
    [/^(Preview|Imported): (\d+) OK(?: · (\d+) with problems \(fix and upload again\))?$/, (m, k, a, b) => `${tr1(k)}: ${a} OK${b ? ` · ${b} ada masalah (betulkan dan muat naik semula)` : ''}`],
    [/^Line (\d+) · (.*)$/, 'Baris $1 · $2'],
    [/^max (\d+)$/, 'maks $1'],
    [/^Live! Backup: (.+)$/, 'Live! Backup: $1'],
    [/^Cancel this booking\? Its dates become free and the guest link stops working\.\n\nType the booking code (\S+) to confirm:$/, 'Batal tempahan ini? Tarikhnya menjadi kosong dan link tetamu berhenti berfungsi.\n\nTaip kod tempahan $1 untuk sahkan:'],
    [/^Mark as no-show\? Its dates become free and the guest link stops working\.\n\nType the booking code (\S+) to confirm:$/, 'Tanda tidak hadir? Tarikhnya menjadi kosong dan link tetamu berhenti berfungsi.\n\nTaip kod tempahan $1 untuk sahkan:'],
    [/^Cancel and no-show free the dates\. You will be asked to type the booking code (\S+) to confirm\.$/, 'Batal dan tidak hadir mengosongkan tarikh. Anda akan diminta taip kod tempahan $1 untuk sahkan.'],
    [/^Booking value \(internal(, hidden from guest)?\): (RM[\d,.]+)$/, (m, h, a) => `Nilai tempahan (dalaman${h ? ', tidak ditunjuk kepada tetamu' : ''}): ${a}`],
    [/^Management view for (.+)\. The accountant must review classification before it is used for tax\.$/, 'Paparan pengurusan untuk $1. Akauntan mesti semak klasifikasi sebelum digunakan untuk cukai.'],
    [/^(\d+) Airbnb\/Agoda booking\(s\) not yet in any payout record\.$/, '$1 tempahan Airbnb/Agoda belum ada dalam rekod bayaran.'],
    [/^No stock list for (.+) yet\.$/, 'Belum ada senarai stok untuk $1.'],
    [/^Quick replies · (.+)$/, 'Balasan pantas · $1'], [/^Payment details · (.+)$/, 'Butiran bayaran · $1'], [/^Access codes · (.+)$/, 'Kod akses · $1'],
    [/^Last confirmed (.+)$/, 'Kali terakhir disahkan $1'], [/^Suggested ([\d.]+)$/, 'Dicadangkan $1'], [/^Add booking on (.+)$/, 'Tambah tempahan pada $1'],
    [/^(\d{3}-\d{3} \d{4}) or \+44…$/, '$1 atau +44…'],
  ];
  // anywhere in a line: nights, pax, a few joiners
  const G = [[/\b(\d+)n · (\d+) pax\b/g, '$1 mlm · $2 org'], [/ · in (\d+ \S+)$/, ' · tiba $1'], [/^· from (\d.*)$/, '· dari $1'], [/^· by (\d.*)$/, '· sebelum $1'], [/^· out (\d.*)$/, '· keluar $1'],
    [/^Early check-in (\d.*)$/, 'Check-in awal $1'], [/^Late checkout (\d.*)$/, 'Checkout lewat $1'], [/\bpayment\b(?= ·|,|$)/, 'bayaran']];
  const STATUS = { confirmed: 'disahkan', cancelled: 'dibatalkan', no_show: 'tidak hadir', 'no show': 'tidak hadir', paid: 'dibayar', partial: 'sebahagian', unpaid: 'belum dibayar',
    'not arrived': 'belum tiba', 'checked in': 'sudah check-in', 'checked out': 'sudah checkout', pending: 'menunggu', authorized: 'siap pada masa dilepaskan',
    released: 'dilepaskan', revoked: 'disembunyikan', expired: 'tamat', 'awaiting inspection': 'tunggu pemeriksaan', 'awaiting details': 'tunggu butiran',
    'under review': 'dalam semakan', preparing: 'bersiap', arrived: 'sudah tiba', 'not due': 'tiada', ready: 'sedia', transferred: 'dipindahkan', failed: 'gagal', zero: 'tiada refund', disputed: 'minta semakan', 'not due': 'tiada' };
  const PART = { 'answer the time request': 'jawab permintaan masa', 'check the payment proof': 'semak bukti bayaran', 'upload the overnight parking form': 'muat naik borang parking overnight',
    'get the unit inspected': 'pastikan unit diperiksa', 'inspect & decide the refund': 'periksa & putuskan refund', 'verify the refund recipient': 'sahkan penerima refund',
    'transfer the refund': 'pindahkan refund', 'give refund details': 'beri butiran refund', 'fill in arrival details': 'isi butiran ketibaan' };
  const part = (s) => PART[s] || (s.startsWith('pay ') ? 'bayar ' + s.slice(4) : s);
  const tr1 = (s) => D.get(s) || s;

  function tr(s) {
    if (lang !== 'ms' || !s || !/[A-Za-z]/.test(s)) return s;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = m[2];
    let r = D.get(core);
    if (r === undefined) for (const [re, f] of P) if (re.test(core)) { r = core.replace(re, f); break; }
    if (r === undefined) { let g = core; for (const [re, f] of G) g = g.replace(re, f); if (g !== core) r = g; }
    if (r === undefined && window.SH && SH.errMs) { const e = SH.errMs(core); if (e !== core) r = e; }
    return r === undefined ? s : m[1] + r + m[3];
  }

  const SKIP = 'script,style,textarea,input,code,pre,.share-box,.mono,.who,.src,[data-notr],.seg-lang';
  const ATTRS = ['placeholder', 'aria-label', 'title'];
  const done = new WeakMap();
  function fixText(n) {
    const v = n.nodeValue; if (done.get(n) === v) return;
    const p = n.parentElement; if (!p || p.closest(SKIP)) return;
    const r = tr(v); if (r !== v) n.nodeValue = r; done.set(n, n.nodeValue);
  }
  function fixEl(el) {
    if (el.closest(SKIP) && !el.matches('input,textarea')) return;
    for (const a of ATTRS) { const v = el.getAttribute(a); if (v) { const r = tr(v); if (r !== v) el.setAttribute(a, r); } }
  }
  function walk(root) {
    if (root.nodeType === 3) return fixText(root);
    if (root.nodeType !== 1) return;
    fixEl(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? fixText(n) : fixEl(n);
  }
  let obs;
  function run(ms) {
    obs.disconnect();
    for (const m of ms) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') fixText(m.target);
      else if (m.type === 'attributes') fixEl(m.target);
    }
    obs.takeRecords();
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  // confirm / prompt / alert text is BM too
  const wrap = (fn) => function (msg, ...a) { return fn.call(window, tr(String(msg == null ? '' : msg)), ...a); };
  if (lang === 'ms') {
    window.confirm = wrap(window.confirm); window.prompt = wrap(window.prompt); window.alert = wrap(window.alert);
    // dates in BM (Isn, Dis …)
    if (window.SH && SH.d) SH.d = (iso, opt = { day: 'numeric', month: 'short' }) => new Date(iso + 'T00:00:00Z').toLocaleDateString('ms-MY', { ...opt, timeZone: 'UTC' });
    document.documentElement.lang = 'ms';
    const start = () => { obs = new MutationObserver(run); walk(document.body); obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS }); };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }

  window.SHL = {
    lang, tr, loc: lang === 'ms' ? 'ms-MY' : 'en-GB',
    set(l) { try { localStorage.setItem('sh1_hlang', l === 'ms' ? 'ms' : 'en'); } catch (e) { /* ignore */ } location.reload(); },
    // the EN / BM switch used on the login and More screens
    seg: () => `<div class="lang seg-lang" role="group" aria-label="Language / Bahasa"><button type="button" data-hlang="en" aria-pressed="${lang === 'en'}">EN</button><button type="button" data-hlang="ms" aria-pressed="${lang === 'ms'}">BM</button></div>`,
    wire: (root) => root.querySelectorAll('[data-hlang]').forEach(b => { b.onclick = () => { if (b.dataset.hlang !== lang) window.SHL.set(b.dataset.hlang); }; }),
  };
})();
