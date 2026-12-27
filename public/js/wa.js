// SafeHauss WhatsApp copywriting (owner-approved master v1.0), English + Bahasa Malaysia.
// One source for the server (booking link, housekeeping link) and the apps (host replies, reminders,
// refund notes, guest → host). Manual only: the app pre-fills WhatsApp; a person presses Send.
// Never put door PINs, access codes or bank details in these messages. WhatsApp bold = *single asterisk*.
(function (root) {
  'use strict';
  const MON = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ms: ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogos', 'Sep', 'Okt', 'Nov', 'Dis'] };
  const DAY = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ms: ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'] };
  const L = (lang) => (lang === 'ms' ? 'ms' : 'en');
  function date(iso, lang) {
    const l = L(lang), [y, m, d] = String(iso || '').split('-').map(Number);
    if (!y) return String(iso || '');
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return `${DAY[l][wd]}, ${d} ${MON[l][m - 1]} ${y}`;
  }
  function time(hhmm, lang) {
    const [h, m] = String(hhmm || '00:00').split(':').map(Number), mm = String(m || 0).padStart(2, '0'), h12 = ((h + 11) % 12) + 1;
    if (L(lang) === 'en') return `${h12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
    return `${h12}:${mm} ${h < 12 ? 'pagi' : h < 14 ? 'tengah hari' : h < 19 ? 'petang' : 'malam'}`;
  }
  const rm = (sen) => 'RM' + (Number(sen || 0) / 100).toFixed(2).replace(/\.00$/, '');
  const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
  const PROP = { kajang2: 'SafeHauss Kajang 2', suterabay: 'SafeHauss Sutera Bay' };
  const join = (a) => a.filter((x) => x !== null && x !== undefined && x !== false).join('\n');
  const place = (o) => [o.property, o.unit].filter(Boolean).join(' · ');

  // o: { name, property, unit, property_id, checkin_date, checkout_date, checkin_time, checkout_time, link, ... }
  const T = {
    // 01 — Booking created + stay link
    booking(o, lang) {
      if (L(lang) === 'ms') return join([`Hai ${first(o.name)}! 👋😊`, '', 'Terima kasih kerana memilih SafeHauss sebagai tempat penginapan anda! 🏡', 'Kami berbesar hati untuk menerima kedatangan anda.', '',
        '📍 *Maklumat Penginapan*', place(o), '', `📅 Daftar Masuk: ${date(o.checkin_date, 'ms')} · Mulai ${time(o.checkin_time, 'ms')}`, `🧳 Daftar Keluar: ${date(o.checkout_date, 'ms')} · Sebelum ${time(o.checkout_time, 'ms')}`, '',
        '🔗 *Pautan Penginapan Anda*', o.link, '', 'Semua maklumat penting ada di sini:', '✅ Isi maklumat ketibaan', '✅ Semak bayaran & deposit', '✅ Peraturan rumah & panduan daftar masuk', '✅ Akses kod pintu pada hari daftar masuk', '',
        '👉 Sila buka pautan di atas dan lengkapkan maklumat ketibaan sebelum daftar masuk.', '', 'Untuk keselamatan, jangan kongsikan pautan ini dengan orang lain.', '',
        'Jika ada sebarang pertanyaan, boleh terus WhatsApp kami ya. Kami sedia membantu! 😊', '', 'Jumpa anda nanti!', 'Pasukan SafeHauss 🏡']);
      return join([`Hi ${first(o.name)}! 👋`, '', 'Welcome to SafeHauss! 🏡', 'Thank you for choosing to stay with us.', '',
        '📍 *Your Stay*', place(o), '', `📅 Check-in: ${date(o.checkin_date, 'en')} · From ${time(o.checkin_time, 'en')}`, `🧳 Check-out: ${date(o.checkout_date, 'en')} · By ${time(o.checkout_time, 'en')}`, '',
        '🔗 *Your Personal Stay Link*', o.link, '', 'Everything you need is here:', '✅ Arrival details', '✅ Payment & deposit', '✅ House rules & check-in guide', '✅ Door access on check-in day', '',
        '👉 Please open your stay link to complete your arrival details before check-in.', '', 'For your security, please keep the link private.', '',
        'Need anything? Just message us — we’re happy to help! 😊', '', 'See you soon!', 'SafeHauss Team 🏡']);
    },
    // 02 — House rules & deposit confirmation (o.deposit_sen)
    houseRules(o, lang) {
      if (L(lang) === 'ms') return join([`Hai ${first(o.name)}! 😊`, '', 'Sebelum kami mengesahkan tempahan anda di SafeHauss, ada satu langkah ringkas yang perlu dilengkapkan. 🏡', '',
        `📍 Penginapan: ${place(o)}`, `📅 Tarikh: ${date(o.checkin_date, 'ms')} – ${date(o.checkout_date, 'ms')}`, '',
        '📖 *Peraturan Rumah*', 'Mohon luangkan sedikit masa untuk membaca peraturan rumah melalui pautan penginapan anda.', '',
        o.deposit_sen ? `💳 *Deposit Keselamatan: ${rm(o.deposit_sen)}*` : null, o.deposit_sen ? 'Deposit akan dipulangkan selepas daftar keluar, tertakluk pada pemeriksaan unit dan pematuhan peraturan rumah.' : null, o.deposit_sen ? '' : null,
        `🔗 ${o.link}`, '', `Jika anda bersetuju dengan peraturan rumah${o.deposit_sen ? ' dan syarat deposit' : ''}, mohon balas *OK* sebagai tanda persetujuan. ✅`, '',
        'Terima kasih atas kerjasama anda. Kami tak sabar nak menyambut kedatangan anda! 😊', '', 'Pasukan SafeHauss 🏡']);
      return join([`Hi ${first(o.name)}! 😊`, '', 'Before we finalise your reservation at SafeHauss, there’s just one little step. 🏡', '',
        `📍 Property: ${place(o)}`, `📅 Stay: ${date(o.checkin_date, 'en')} – ${date(o.checkout_date, 'en')}`, '',
        '📖 *House Rules*', 'Please take a moment to review our house rules in your personal stay link.', '',
        o.deposit_sen ? `💳 *Security Deposit: ${rm(o.deposit_sen)}*` : null, o.deposit_sen ? 'The deposit is refundable after checkout, subject to inspection and our house rules.' : null, o.deposit_sen ? '' : null,
        `🔗 ${o.link}`, '', `If you’re happy with the house rules${o.deposit_sen ? ' and deposit terms' : ''}, please reply *OK* to confirm your agreement. ✅`, '',
        'Thank you! We look forward to welcoming you. 💕']);
    },
    // 03 — Reservation confirmed
    confirmed(o, lang) {
      if (L(lang) === 'ms') return join([`Hai ${first(o.name)}! 👋😊`, '', 'Berita baik! 🎉', '', 'Tempahan anda bersama SafeHauss telah berjaya disahkan! 🏡', '',
        `📍 Penginapan: ${place(o)}`, `📅 Daftar Masuk: ${date(o.checkin_date, 'ms')} · Mulai ${time(o.checkin_time, 'ms')}`, `🧳 Daftar Keluar: ${date(o.checkout_date, 'ms')} · Sebelum ${time(o.checkout_time, 'ms')}`, '',
        '🔗 *Pautan Penginapan Anda*', o.link, '', 'Anda boleh semak maklumat ketibaan, peraturan rumah dan panduan daftar masuk melalui pautan di atas.', '',
        '🔑 Maklumat akses pintu akan tersedia pada hari daftar masuk.', '', 'Jika perlukan apa-apa bantuan sebelum tiba, boleh terus hubungi kami ya!', '', 'Terima kasih dan jumpa anda nanti! 💕', '', 'Pasukan SafeHauss 🏡']);
      return join([`Hi ${first(o.name)}! 👋😊`, '', 'Great news! Your reservation with SafeHauss is now confirmed! 🎉🏡', '',
        `📍 Property: ${place(o)}`, `📅 Check-in: ${date(o.checkin_date, 'en')} · From ${time(o.checkin_time, 'en')}`, `🧳 Check-out: ${date(o.checkout_date, 'en')} · By ${time(o.checkout_time, 'en')}`, '',
        '🔗 *Your Personal Stay Link*', o.link, '', 'You can find your arrival details, house rules and check-in guide inside.', '',
        '🔑 Your door access details will be available on check-in day.', '', 'Need anything before your stay? Feel free to message us anytime!', '', 'See you soon! 💕', 'SafeHauss Team 🏡']);
    },
    // 04 — Check-in day welcome
    welcome(o, lang) {
      if (L(lang) === 'ms') return join([`Selamat pagi, ${first(o.name)}! ☀️😊`, '', 'Hari yang dinantikan dah tiba!', '', 'Kami mengalu-alukan kedatangan anda ke SafeHauss! 🏡', '',
        `📍 Penginapan: ${place(o)}`, `📅 Daftar Masuk: Hari ini, ${date(o.checkin_date, 'ms')}`, `🕒 Masa: Mulai ${time(o.checkin_time, 'ms')}`, '',
        '🔗 *Panduan Daftar Masuk*', o.link, '', 'Dalam pautan ini, anda boleh dapatkan:', '📍 Panduan ketibaan & tempat letak kereta', '🔑 Maklumat akses pintu', '📖 Peraturan rumah & info kemudahan', '',
        'Sila ikuti panduan yang disediakan untuk memudahkan proses daftar masuk.', '', 'Semoga perjalanan anda lancar dan selamat sampai!', '', 'Selamat bercuti & semoga selesa menginap bersama kami! 💕', '', 'Pasukan SafeHauss 🏡']);
      return join([`Good morning, ${first(o.name)}! ☀️😊`, '', 'Today’s the day! We’re excited to welcome you to SafeHauss! 🏡', '',
        `📍 Property: ${place(o)}`, `📅 Check-in: Today, ${date(o.checkin_date, 'en')}`, `🕒 Time: From ${time(o.checkin_time, 'en')}`, '',
        '🔗 *Your Check-in Guide*', o.link, '', 'Inside, you’ll find:', '📍 Arrival & parking instructions', '🔑 Door access details', '📖 House rules & helpful information', '',
        'Please follow the guide for a smooth check-in.', '', 'Have a safe journey & enjoy your stay! 💕', '', 'SafeHauss Team 🏡']);
    },
    // 05 / 06 — Early check-in / late checkout answered. o: { kind: 'late_checkout'|'early_checkin', approved, day, time, std_time, fee_sen, fee_via, note }
    timeAnswer(o, lang) {
      const late = o.kind === 'late_checkout', ms = L(lang) === 'ms';
      const what = ms ? (late ? 'Daftar Keluar Lewat' : 'Daftar Masuk Awal') : (late ? 'Late Checkout' : 'Early Check-in');
      const note = o.note ? ['', `📝 ${o.note}`] : [];
      if (o.approved) {
        const fee = o.fee_sen > 0 ? (ms ? ['', `💳 *Caj Tambahan: ${rm(o.fee_sen)}*`, o.fee_via === 'platform' ? 'Caj ini akan dihantar melalui platform tempahan anda.' : 'Bayaran boleh dibuat melalui pautan penginapan anda.']
          : ['', `💳 *Additional Fee: ${rm(o.fee_sen)}*`, o.fee_via === 'platform' ? 'We’ll send this through your booking platform.' : 'You can make the payment through your personal stay link.']) : [];
        if (ms) return join([`Hai ${first(o.name)}! 😊`, '', 'Berita baik! 🎉', '', `Permintaan anda untuk *${what}* telah diluluskan! ✅`, '', `📅 Tarikh: ${date(o.day, 'ms')}`, `🕒 Masa Baharu: ${time(o.time, 'ms')}`, ...fee, ...note, '',
          'Semoga kelonggaran masa ini dapat memudahkan urusan anda.', '', 'Selamat menikmati penginapan di SafeHauss! 🏡✨']);
        return join([`Hi ${first(o.name)}! 😊`, '', 'Good news! 🎉', '', `Your request for *${what}* has been approved! ✅`, '', `📅 Date: ${date(o.day, 'en')}`, `🕒 New Time: ${time(o.time, 'en')}`, ...fee, ...note, '',
          'Hope this makes your stay a little more comfortable!', '', 'Enjoy your time with SafeHauss! 🏡✨']);
      }
      if (ms) return join([`Hai ${first(o.name)}! 😊`, '', 'Terima kasih kerana menghantar permintaan anda.', '', `Mohon maaf ya, kami tidak dapat memenuhi permintaan *${what}* untuk kali ini. 🙏`, '',
        `📅 Tarikh Dipohon: ${date(o.day, 'ms')}`, `🕒 Masa Dipohon: ${time(o.time, 'ms')}`, '', `Waktu ${late ? 'daftar keluar' : 'daftar masuk'} asal masih kekal pada ${time(o.std_time, 'ms')}.`, ...note, '',
        'Terima kasih atas pemahaman dan kerjasama anda. Kami amat menghargainya! 😊', '', 'Pasukan SafeHauss 🏡']);
      return join([`Hi ${first(o.name)}! 😊`, '', 'Thank you for your request!', '', `We’re sorry, but we won’t be able to arrange your requested *${what}* this time. 🙏`, '',
        `📅 Requested Date: ${date(o.day, 'en')}`, `🕒 Requested Time: ${time(o.time, 'en')}`, '', `Our usual ${late ? 'check-out' : 'check-in'} time will remain at ${time(o.std_time, 'en')}.`, ...note, '',
        'Thank you so much for understanding. We really appreciate it! 🏡', '', 'SafeHauss Team']);
    },
    // 07 / 08 — Checkout reminder (checklist per property). o.deposit: true when a deposit applies.
    checkout(o, lang) {
      const ms = L(lang) === 'ms', kj = o.property_id === 'kajang2', P = PROP[o.property_id] || 'SafeHauss';
      const list = kj ? (ms ? ['🗑️ Ikat sampah basah dan sisa makanan, kemudian buang di Bilik Sampah (Refuse Room) — pintu tengah daripada tiga pintu.', '🛏️ Biarkan cadar di atas katil dan letakkan tuala yang telah digunakan dengan kemas di atas meja ruang tamu.',
        '🍽️ Basuh pinggan mangkuk yang digunakan dan kosongkan peti sejuk.', '💡 Tutup semua lampu, penghawa dingin, kipas, TV dan pemanas air.', '🚪 Pastikan pintu ditutup rapat. Pintu akan terkunci secara automatik.',
        '💬 Jika ada sebarang kerosakan atau kesan kotoran, boleh maklumkan kepada kami sebelum keluar ya. Kami amat menghargai kejujuran anda. 😊']
        : ['🗑️ Tie up food waste & dispose of it in the Refuse Room (middle door of the three).', '🛏️ Leave bedsheets on the beds & place used towels neatly on the living room table.', '🍽️ Wash used dishes & clear the fridge.',
          '💡 Switch off all lights, aircond, fans, TV & water heater.', '🚪 Close the door firmly — it locks automatically.', '💬 If anything is damaged or stained, just let us know before leaving. We appreciate your honesty!'])
        : (ms ? ['🗑️ Ikat semua sampah dan buang di kawasan pembuangan yang dibenarkan. Jangan tinggalkan sampah di koridor.', '🍽️ Basuh pinggan mangkuk yang digunakan dan pastikan sinki bersih.',
          '💡 Tutup semua lampu, penghawa dingin dan peralatan elektrik. Pastikan paip air ditutup dan semua tingkap dirapatkan.', '🔑 Simpan semua kad akses dan kunci sehingga selesai menggunakan lif. Kemudian, pulangkan semuanya ke peti surat (mailbox).']
          : ['🗑️ Tie up all rubbish & dispose of it in the designated area. Please don’t leave anything in the corridor.', '🍽️ Wash used dishes & leave the sink clean.',
            '💡 Switch off lights, aircond & appliances. Make sure all taps are off and windows are closed.', '🔑 Keep all access cards & keys with you until you’ve finished using the lift. Then return everything to the mailbox.']);
      const items = list.flatMap((x, i) => (i ? ['', x] : [x]));
      if (ms) return join([`Hai ${first(o.name)}! 👋😊`, '', kj ? `Semoga anda sekeluarga selesa dan seronok menginap di ${P}! 🏡` : `Semoga anda menikmati penginapan yang selesa di ${P}! 🏡`, '',
        kj ? 'Kami ingin berkongsi sedikit peringatan mesra sebelum anda daftar keluar.' : 'Sedikit peringatan mesra sebelum anda daftar keluar.', '',
        `📅 Tarikh Daftar Keluar: ${date(o.checkout_date, 'ms')}`, `🕚 Masa: Sebelum ${time(o.checkout_time, 'ms')}`, '', '*Perkara Sebelum Daftar Keluar* ✨', '', ...items, '',
        '*Dah Bersedia Nak Daftar Keluar?* ✅', '', `Sila tekan “Check out” melalui pautan penginapan${o.deposit ? ' dan lengkapkan maklumat pemulangan deposit' : ''}.`, '', `🔗 ${o.link}`, '',
        kj ? 'Terima kasih kerana menginap bersama SafeHauss!' : 'Terima kasih kerana memilih SafeHauss!', '', kj ? 'Semoga perjalanan pulang anda selamat! 🚗' : 'Semoga perjalanan anda selamat dan jumpa lagi! ✈️', '', 'Pasukan SafeHauss 🏡']);
      return join([`Hi ${first(o.name)}! 👋😊`, '', kj ? `Hope you’ve had a lovely stay with us at ${P}! 🏡` : `Hope you’ve had a wonderful stay at ${P}! 🏡`, '',
        kj ? 'Just a little reminder that your check-out is coming up.' : 'Here’s a friendly reminder before you head off.', '',
        `📅 Check-out: ${date(o.checkout_date, 'en')}`, `🕚 Time: By ${time(o.checkout_time, 'en')}`, '', '*Before You Leave* ✨', '', ...items, '',
        '*Ready to Check Out?* ✅', '', `Please tap “Check out” in your personal stay link${o.deposit ? ' and complete your deposit refund details' : ''}.`, '', `🔗 ${o.link}`, '',
        kj ? 'Thank you for staying with SafeHauss!' : 'Thank you for choosing SafeHauss!', kj ? 'Have a safe journey home! 🚗' : 'Safe travels & hope to see you again! ✈️', '', 'SafeHauss Team 🏡']);
    },
    // 09 / 10 — Deposit refund transferred. o: { refunded_sen, deposit_sen, deductions: [{reason, amount_sen}], bank_ref }
    refund(o, lang) {
      const ms = L(lang) === 'ms', ded = (o.deductions || []).reduce((a, x) => a + x.amount_sen, 0), ref = o.bank_ref || '—';
      if (!ded) {
        if (ms) return join([`Hai ${first(o.name)}! 👋😊`, '', 'Terima kasih kerana menginap bersama SafeHauss! 🏡', '', 'Berita baik! Deposit keselamatan anda telah berjaya dipindahkan. ✅', '',
          `💰 Jumlah Dipulangkan: ${rm(o.refunded_sen)}`, `🏦 Rujukan Transaksi: ${ref}`, '✅ Potongan: Tiada', '', 'Terima kasih kerana menjaga rumah kami dengan baik sepanjang penginapan. Kami sangat menghargainya! ✨', '',
          'Wang mungkin mengambil sedikit masa untuk dipaparkan dalam akaun anda, bergantung pada pihak bank.', '', '📄 *Resit Pemulangan Deposit*', 'Anda boleh melihat resit melalui pautan penginapan di bahagian Payment.', '', `🔗 ${o.link}`, '',
          '⭐ *Selesa Menginap Bersama Kami?*', 'Kami amat menghargai jika anda dapat berkongsi sedikit ulasan tentang pengalaman menginap di SafeHauss.', '', 'Terima kasih sekali lagi dan semoga berjumpa pada masa akan datang! 😊', '', 'Pasukan SafeHauss 🏡']);
        return join([`Hi ${first(o.name)}! 👋😊`, '', 'Thank you for staying with SafeHauss! 🏡', '', 'Good news! Your security deposit refund has been successfully transferred. ✅', '',
          `💰 Refund Amount: ${rm(o.refunded_sen)}`, `🏦 Bank Reference: ${ref}`, '✅ Deduction: None', '', 'Thank you for taking such good care of our home. We really appreciate it! ✨', '',
          'Depending on your bank, the payment may take some time to appear in your account.', '', '📄 *Refund Receipt*', 'You can view your receipt in your personal stay link under Payment.', '', `🔗 ${o.link}`, '',
          '⭐ *Enjoyed your stay?*', 'We’d truly appreciate a little review about your experience. It means a lot to us!', '', 'Thank you again & hope to welcome you back soon! 😊', '', 'SafeHauss Team 🏡']);
      }
      const why = (o.deductions || []).map((x) => `• ${x.reason} (${rm(x.amount_sen)})`);
      if (ms) return join([`Hai ${first(o.name)}! 👋😊`, '', 'Terima kasih kerana menginap bersama SafeHauss! 🏡', '', 'Kami ingin memaklumkan bahawa baki deposit keselamatan anda telah berjaya dipindahkan. ✅', '',
        `💰 Deposit Asal: ${rm(o.deposit_sen)}`, `🧾 Jumlah Potongan: ${rm(ded)}`, `💳 Jumlah Dipulangkan: ${rm(o.refunded_sen)}`, '', '📝 *Butiran Potongan*', ...why, '',
        'Untuk makluman anda, butiran potongan, gambar sokongan (jika ada) dan resit pemulangan deposit boleh disemak melalui pautan penginapan berikut:', '', `🔗 ${o.link}`, '', `🏦 Rujukan Transaksi: ${ref}`, '',
        'Sekiranya ada sebarang pertanyaan mengenai potongan tersebut, boleh terus hubungi kami ya. Kami sedia memberikan penjelasan. 😊', '', 'Terima kasih atas pemahaman dan kerjasama anda.', '', 'Pasukan SafeHauss 🏡']);
      return join([`Hi ${first(o.name)}! 👋😊`, '', 'Thank you for staying with SafeHauss! 🏡', '', 'Just a quick update — your security deposit refund has been transferred. ✅', '',
        `💰 Original Deposit: ${rm(o.deposit_sen)}`, `🧾 Deduction: ${rm(ded)}`, `💳 Total Refunded: ${rm(o.refunded_sen)}`, '', '📝 *Deduction Details*', ...why, '',
        'For transparency, you can view the details, supporting photos (if applicable) and refund receipt in your personal stay link.', '', `🔗 ${o.link}`, '', `🏦 Bank Reference: ${ref}`, '',
        'If you have any questions about the deduction, feel free to message us. We’re happy to clarify. 😊', '', 'Thank you for your understanding and for choosing SafeHauss.', '', 'SafeHauss Team 🏡']);
    },
    // 12 — Housekeeping (no guest name, contact, bank details or amounts)
    housekeeping(o, lang) {
      if (L(lang) === 'ms') return join(['Hai Team! 👋🧹', '', 'Unit berikut telah tersedia untuk kerja pembersihan.', '', `📍 Penginapan: ${place(o)}`, `📅 Tarikh Tetamu Keluar: ${date(o.checkout_date, 'ms')}`, '',
        '*Senarai Tugasan Hari Ini* 🧽', '', '1️⃣ *Pemeriksaan Unit*', 'Periksa keadaan unit terlebih dahulu. Ambil gambar jika terdapat kerosakan, barang hilang atau kesan kotoran.', '',
        '2️⃣ *Pembersihan*', 'Bersihkan dan kemaskan unit supaya sedia menerima tetamu seterusnya.', '', '3️⃣ *Dobi*', 'Basuh linen atau tuala jika perlu. Tandakan tugasan dobi sebagai selesai hanya selepas cucian siap.', '',
        '🔗 *Pautan Housekeeping*', o.link, '', '⏳ Pautan sah selama 72 jam. Mohon jangan kongsikan dengan pihak lain.', '', 'Terima kasih atas kerjasama team dalam memastikan SafeHauss sentiasa bersih, kemas dan selesa! 🏡']);
      return join(['Hi Team! 👋🧹', '', 'We have a unit ready for housekeeping.', '', `📍 Property: ${place(o)}`, `📅 Guest Check-out: ${date(o.checkout_date, 'en')}`, '',
        '*Today’s Checklist* 🧽', '', '1️⃣ *Inspect* — Check the unit first and take photos if anything is damaged, missing or stained.', '', '2️⃣ *Cleaning* — Clean and prepare the unit for our next guest.', '',
        '3️⃣ *Laundry* — Wash items if needed. Only mark laundry as completed once washing is done.', '', '🔗 *Housekeeping Link*', o.link, '', '⏳ Link valid for 72 hours. Please don’t share it with others.', '',
        'Thank you for keeping SafeHauss clean, fresh & welcoming! 🏡']);
    },
    // 13 — Guest → host
    guestHello(o, lang) {
      if (L(lang) === 'ms') return join(['Hai SafeHauss! 👋😊', '', `Saya ${o.name}, yang menginap di ${PROP[o.property_id] || o.property}.`, '', `🔖 ID Tempahan: ${o.ref}`, '', 'Saya ingin bertanya sedikit mengenai penginapan saya.', '', 'Terima kasih! 🏡']);
      return join(['Hi SafeHauss! 👋😊', '', `I’m ${o.name}, staying at ${PROP[o.property_id] || o.property}.`, '', `🔖 Booking ID: ${o.ref}`, '', 'I would like to ask about my stay. Thank you! 🏡']);
    },
    // 16 — Guest → host, from the Help topics. o: { name, ref, property_id, property, topic }
    guestHelp(o, lang) {
      if (L(lang) === 'ms') return join(['Hai SafeHauss! 👋', '', `Saya ${o.name}, yang menginap di ${PROP[o.property_id] || o.property}.`, `🔖 ID Tempahan: ${o.ref}`, '', `🙋 Saya perlukan bantuan: *${o.topic}*`, '', '', 'Terima kasih! 🏡']);
      return join(['Hi SafeHauss! 👋', '', `I’m ${o.name}, staying at ${PROP[o.property_id] || o.property}.`, `🔖 Booking ID: ${o.ref}`, '', `🙋 I need help with: *${o.topic}*`, '', '', 'Thank you! 🏡']);
    },
    // 17 — Guest → host: book again after a stay. o: { name, ref, property_id, property }
    guestRebook(o, lang) {
      if (L(lang) === 'ms') return join(['Hai SafeHauss! 👋😊', '', `Saya ${o.name}. Saya pernah menginap di ${PROP[o.property_id] || o.property} (🔖 ${o.ref}).`, '', 'Saya ingin tempah lagi. 🏡', '', '📅 Tarikh masuk:', '📅 Tarikh keluar:', '👥 Bilangan tetamu:', '', 'Terima kasih!']);
      return join(['Hi SafeHauss! 👋😊', '', `I’m ${o.name}. I stayed at ${PROP[o.property_id] || o.property} before (🔖 ${o.ref}).`, '', 'I’d like to book again. 🏡', '', '📅 Check-in date:', '📅 Check-out date:', '👥 Number of guests:', '', 'Thank you!']);
    },
    // 14 / 15 — Guest → host time request. o: { kind, day, time, fee_sen }
    guestTime(o, lang) {
      const late = o.kind === 'late_checkout', ms = L(lang) === 'ms';
      const fee = o.fee_sen > 0 ? (ms ? `💳 Caj Tambahan (jika ada): ${rm(o.fee_sen)}` : `💳 Additional Fee (if any): ${rm(o.fee_sen)}`) : null;
      if (ms) return join(['Hai SafeHauss! 👋😊', '', `Saya ${o.name}.`, '', `🔖 ID Tempahan: ${o.ref}`, '', late ? 'Saya ingin memohon untuk daftar keluar lebih lewat, jika dibenarkan. 🕐' : 'Saya ingin memohon untuk daftar masuk lebih awal, jika dibenarkan. 🌅', '',
        `📅 Tarikh: ${date(o.day, 'ms')}`, `🕒 Masa Dipohon: ${time(o.time, 'ms')}`, fee, '', 'Saya juga telah menghantar permintaan melalui aplikasi tetamu.', '', 'Harap permintaan ini dapat dipertimbangkan.', '', 'Terima kasih banyak! 🏡']);
      return join(['Hi SafeHauss! 👋😊', '', `I’m ${o.name}.`, '', `🔖 Booking ID: ${o.ref}`, '', late ? 'I’d like to request a *Late Checkout*, please. 🕐' : 'I’d like to request an *Early Check-in*, please. 🌅', '',
        `📅 Date: ${date(o.day, 'en')}`, `🕒 Preferred Time: ${time(o.time, 'en')}`, fee, '', 'I’ve also submitted my request through the guest app.', '', 'Hope this can be arranged. Thank you so much! 🏡']);
    },
  };
  // ---- WhatsApp Business quick replies (owner-approved master V2.0, EN + BM) ----
  // Generic: no guest name, dates or booking number needed. o (optional): { deposit_sen, link }.
  // deposit_sen === 0 drops the deposit lines (bookings with no deposit); link adds the stay link where it helps.
  const SIGN = 'SafeHauss — Stay Safe, Stay Comfortable.';
  const KJ_RULES = {
    en: ['✅ Keep the apartment clean and tidy.', '🚭 No smoking inside the apartment.', '🛏️ Please take good care of bedsheets, towels, furniture and amenities.', '🍽️ Wash used dishes and clean up food waste.', '🗑️ Dispose of rubbish in the designated area.', '🔇 Keep noise to a minimum and respect our neighbours.', '💡 Switch off lights, fans, air conditioning and electrical appliances when leaving.', '👥 No additional guests without prior approval.', '🕚 Check-out is by 11:00 AM.'],
    ms: ['✅ Pastikan unit sentiasa bersih dan kemas.', '🚭 Dilarang merokok di dalam unit.', '🛏️ Jaga cadar, tuala, perabot dan kelengkapan.', '🍽️ Bersihkan pinggan dan sisa makanan selepas digunakan.', '🗑️ Buang sampah di tempat yang disediakan.', '🔇 Elakkan bunyi bising dan hormati jiran.', '💡 Tutup lampu, kipas, aircond dan peralatan elektrik apabila keluar.', '👥 Tiada tetamu tambahan tanpa kebenaran.', '🕚 Check-out sebelum 11.00 pagi.'],
  };
  const KK_RULES = {
    en: ['✅ Keep the room and all areas you use clean and tidy.', '🚭 No smoking inside the property.', '🛏️ Please take good care of bedsheets, towels, furniture and amenities.', '🍽️ Wash used dishes and clean up food waste.', '🗑️ Dispose of rubbish in the designated area.', '🔇 Keep noise to a minimum and respect our neighbours.', '💡 Switch off lights, fans, air conditioning and electrical appliances when leaving.', '👥 No additional guests without prior approval.', '🕚 Check-out is by 11:00 AM.'],
    ms: ['✅ Jaga kebersihan bilik dan semua ruang yang digunakan.', '🚭 Dilarang merokok di dalam unit.', '🛏️ Jaga cadar, tuala, perabot dan kelengkapan.', '🍽️ Bersihkan pinggan dan sisa makanan selepas digunakan.', '🗑️ Buang sampah di tempat yang disediakan.', '🔇 Elakkan bunyi bising dan hormati jiran.', '💡 Tutup lampu, kipas, aircond dan peralatan elektrik apabila keluar.', '👥 Tiada tetamu tambahan tanpa kebenaran.', '🕚 Check-out sebelum 11.00 pagi.'],
  };
  const PRE_RULES = {
    kj: { en: ['✅ Keep the apartment clean and tidy.', '🚭 No smoking inside the apartment.', '🛏️ Please take good care of the bedsheets, towels, furniture and amenities.', '🍽️ Clean up food waste and wash used dishes.', '🔇 Keep noise to a minimum and respect our neighbours.', '💡 Switch off lights, fans and air conditioning when leaving.', '👥 Additional guests require prior approval.', '🕚 Please follow the check-out time.'],
      ms: ['✅ Jaga kebersihan dan kelengkapan unit.', '🚭 Dilarang merokok di dalam unit.', '🛏️ Jaga cadar, tuala dan perabot dengan baik.', '🍽️ Bersihkan sisa makanan dan pinggan yang digunakan.', '🔇 Elakkan bunyi bising yang mengganggu jiran.', '💡 Tutup lampu, kipas dan aircond apabila keluar.', '👥 Tetamu tambahan perlu mendapat kebenaran.', '🕚 Patuhi waktu check-out yang ditetapkan.'] },
    r1: { en: ['✅ Keep the room clean and tidy.', '🚭 No smoking inside the room.', '🛏️ Please take good care of the bedsheets, towels and furniture.', '🗑️ Dispose of rubbish in the designated area.', '🔇 Keep noise to a minimum and respect our neighbours.', '💡 Switch off lights and air conditioning when leaving.', '👥 Additional guests require prior approval.', '🕚 Please follow the check-out time.'],
      ms: ['✅ Jaga kebersihan bilik dan kelengkapan.', '🚭 Dilarang merokok di dalam bilik.', '🛏️ Jaga cadar, tuala dan perabot.', '🗑️ Buang sampah di tempat yang disediakan.', '🔇 Elakkan bunyi bising yang mengganggu jiran.', '💡 Tutup lampu dan aircond apabila keluar.', '👥 Tetamu tambahan perlu mendapat kebenaran.', '🕚 Patuhi waktu check-out.'] },
    r2: { en: ['✅ Keep the bedroom, living area and amenities clean.', '🚭 No smoking inside the apartment.', '🛏️ Please take good care of the bedsheets, towels and furniture.', '🍽️ Wash used dishes and clean up food waste.', '🗑️ Dispose of rubbish in the designated area.', '🔇 Keep noise to a minimum and respect our neighbours.', '💡 Switch off lights, fans and air conditioning when leaving.', '👥 Additional guests require prior approval.', '🕚 Please follow the check-out time.'],
      ms: ['✅ Jaga kebersihan bilik, ruang tamu dan kelengkapan.', '🚭 Dilarang merokok di dalam unit.', '🛏️ Jaga cadar, tuala dan perabot.', '🍽️ Bersihkan pinggan dan sisa makanan.', '🗑️ Buang sampah di tempat yang disediakan.', '🔇 Elakkan bunyi bising dan hormati jiran.', '💡 Tutup lampu, kipas dan aircond apabila keluar.', '👥 Tetamu tambahan perlu mendapat kebenaran.', '🕚 Patuhi waktu check-out.'] },
    en: { en: ['✅ Keep all rooms and shared spaces clean and tidy.', '🚭 No smoking inside the property.', '🛏️ Please take good care of bedsheets, towels, furniture and amenities.', '🍽️ Wash used dishes and clean up food waste.', '🗑️ Dispose of rubbish in the designated area.', '🔇 Keep noise to a minimum and respect our neighbours.', '💡 Switch off lights, fans and air conditioning when leaving.', '👥 Additional guests require prior approval.', '🕚 Please follow the check-out time.'],
      ms: ['✅ Jaga kebersihan semua ruang dan kelengkapan.', '🚭 Dilarang merokok di dalam unit.', '🛏️ Jaga cadar, tuala dan perabot.', '🍽️ Bersihkan pinggan dan sisa makanan.', '🗑️ Buang sampah di tempat yang disediakan.', '🔇 Elakkan bunyi bising dan hormati jiran.', '💡 Tutup lampu, kipas dan aircond apabila keluar.', '👥 Tetamu tambahan perlu mendapat kebenaran.', '🕚 Patuhi waktu check-out.'] },
  };
  const depAmt = (o) => (o && o.deposit_sen != null ? o.deposit_sen : 10000);
  // Before booking: stay info + rules + deposit + reply OKAY. which: kj | r1 | r2 | en
  function preBook(which, lang, o) {
    const ms = L(lang) === 'ms', kj = which === 'kj', dep = depAmt(o), amt = rm(dep);
    const unitEn = { r1: 'Room 1 — Studio', r2: 'Room 2 — 1 Bedroom', en: 'Entire Home' }[which], unitMs = { r1: 'Room 1 — Studio', r2: 'Room 2 — 1 Bedroom', en: 'Entire Home' }[which];
    const head = kj ? '🤎 *WELCOME TO SAFEHAUSS KAJANG 2!* 🏡' : '🤎 *WELCOME TO SAFEHAUSS SUTERA BAY!* 🏡';
    const rules = PRE_RULES[which][ms ? 'ms' : 'en'];
    const link = o && o.link ? ['', ms ? `🔗 Pautan penginapan anda: ${o.link}` : `🔗 Your stay link: ${o.link}`] : [];
    if (ms) {
      const info = kj ? ['📍 *MAKLUMAT PENGINAPAN*', '🕒 Check-in: Mulai 3.00 petang', '🕚 Check-out: Sebelum 11.00 pagi', '🚗 Parking: Level 5 (Resident Parking)', '🏊 Kemudahan: Level 6 (Kolam Renang, Gim & Surau)', '🌿 Sky Garden: Level 27']
        : which === 'en' ? ['🏡 *MAKLUMAT PENGINAPAN*', '', 'Tempahan Entire Home merangkumi:', '• Room 1 — Studio', '• Room 2 — 1 Bedroom', '', 'Kedua-dua ruang termasuk dalam tempahan anda.', '', '🕒 Check-in: Mulai 3.00 petang', '🕚 Check-out: Sebelum 11.00 pagi', '🚗 Parking: Berbayar mengikut kadar bangunan', '🏊 Kemudahan: Level 6']
        : ['📍 *MAKLUMAT PENGINAPAN*', `🏡 Unit: ${unitMs}`, '🕒 Check-in: Mulai 3.00 petang', '🕚 Check-out: Sebelum 11.00 pagi', '🚗 Parking: Berbayar mengikut kadar bangunan', '🏊 Kemudahan: Level 6'];
      const close = { kj: ['Terima kasih atas kerjasama anda. Kami tak sabar nak menyambut kedatangan anda! 🤎', '', SIGN], r1: ['Terima kasih dan selamat datang ke SafeHauss! 🤎'], r2: ['Terima kasih kerana memilih SafeHauss! 🤎'], en: ['Terima kasih atas kerjasama anda!', '', SIGN + ' 🤎'] }[which];
      return join([head, '', 'Salam sejahtera! 😊', '', kj ? 'Terima kasih kerana berminat untuk menginap di SafeHauss Canopy Hills, Kajang 2.' : `Terima kasih kerana berminat untuk menginap di SafeHauss Sutera Bay — ${which === 'en' ? 'Entire Home' : which === 'r1' ? 'Room 1 (Studio)' : 'Room 2 (1 Bedroom)'}.`, '',
        kj ? 'Sebelum kami teruskan tempahan, berikut ialah beberapa maklumat penting untuk rujukan anda.' : which === 'en' ? null : 'Berikut ialah maklumat penting sebelum kami teruskan tempahan anda.', kj || which !== 'en' ? '' : null,
        ...info, '', kj ? '🏡 *PERATURAN RUMAH*' : '📋 *PERATURAN RUMAH*', ...rules, '',
        dep ? `💰 *DEPOSIT KESELAMATAN: ${amt}*` : null, dep ? '' : null, dep ? `Deposit akan dipulangkan selepas check-out dan pemeriksaan ${which === 'r1' ? 'bilik' : 'unit'}, tertakluk kepada sebarang kerosakan, kehilangan barang atau kos pembersihan tambahan.` : null, dep ? '' : null,
        '💬 *PENGESAHAN PERSETUJUAN*', '', `Jika anda bersetuju dengan peraturan rumah${dep ? ` dan syarat deposit ${amt}` : ''}, sila balas “OKAY” untuk kami teruskan ${kj ? 'proses ' : ''}tempahan. ✅`, ...link, '', ...close]);
    }
    const info = kj ? ['📍 *STAY INFORMATION*', '🕒 Check-in: From 3:00 PM', '🕚 Check-out: By 11:00 AM', '🚗 Parking: Level 5 (Resident Parking)', '🏊 Facilities: Level 6 (Swimming Pool, Gym & Prayer Room)', '🌿 Sky Garden: Level 27']
      : which === 'en' ? ['🏡 *STAY INFORMATION*', '', 'Your Entire Home reservation includes:', '• Room 1 — Studio', '• Room 2 — 1 Bedroom', '', 'Both spaces are included in your reservation.', '', '🕒 Check-in: From 3:00 PM', '🕚 Check-out: By 11:00 AM', '🚗 Parking: Paid parking (building rates apply)', '🏊 Facilities: Level 6']
      : ['📍 *STAY INFORMATION*', `🏡 Unit: ${unitEn}`, '🕒 Check-in: From 3:00 PM', '🕚 Check-out: By 11:00 AM', '🚗 Parking: Paid parking (building rates apply)', '🏊 Facilities: Level 6'];
    const close = { kj: ['Thank you for your cooperation. We look forward to welcoming you! 🤎', '', SIGN], r1: ['Thank you and welcome to SafeHauss! 🤎'], r2: ['Thank you for choosing SafeHauss! 🤎'], en: ['Thank you for your cooperation!', '', SIGN + ' 🤎'] }[which];
    return join([head, '', 'Hello & welcome! 😊', '', kj ? 'Thank you for considering SafeHauss Canopy Hills, Kajang 2 for your stay.' : `Thank you for considering SafeHauss Sutera Bay — ${which === 'en' ? 'Entire Home' : which === 'r1' ? 'Room 1 (Studio)' : 'Room 2 (1 Bedroom)'} for your stay.`, '',
      kj ? 'Before we proceed with your reservation, here are a few important details for your reference.' : which === 'en' ? null : 'Here are a few important details before we proceed with your reservation.', kj || which !== 'en' ? '' : null,
      ...info, '', kj ? '🏡 *HOUSE RULES*' : '📋 *HOUSE RULES*', ...rules, '',
      dep ? `💰 *SECURITY DEPOSIT: ${amt}*` : null, dep ? '' : null, dep ? 'Your deposit is refundable after check-out and inspection, subject to any damage, missing items or additional cleaning charges.' : null, dep ? '' : null,
      '💬 *RESERVATION AGREEMENT*', '', `If you’re happy with our house rules${dep ? ` and the ${amt} security deposit terms` : ''}, simply reply “OKAY” so we can proceed with your reservation. ✅`, ...link, '', ...close]);
  }
  // After confirmation: warm welcome. p: kj | kk
  function welcomeQ(p, lang, o) {
    const ms = L(lang) === 'ms', kj = p === 'kj', link = o && o.link ? ['', `🔗 ${o.link}`] : [];
    if (ms) return join([kj ? '🤎 *WELCOME TO SAFEHAUSS KAJANG 2!* 🏡' : '🤎 *WELCOME TO SAFEHAUSS SUTERA BAY!* 🏡', '', 'Salam sejahtera! 😊', '',
      kj ? 'Terima kasih kerana memilih SafeHauss Canopy Hills, Kajang 2 sebagai tempat penginapan anda.' : 'Terima kasih kerana memilih SafeHauss Sutera Bay, Kota Kinabalu sebagai tempat penginapan anda.', '', '🎉 *Tempahan anda telah disahkan!*', '',
      '📍 *LOKASI*', kj ? 'Canopy Hills, Kajang 2' : 'Sutera Bay, Kota Kinabalu', '', o && o.checkin_date ? `🕒 Check-in: ${date(o.checkin_date, 'ms')} · Mulai ${time(o.checkin_time || '15:00', 'ms')}` : '🕒 Check-in: Mulai 3.00 petang',
      o && o.checkout_date ? `🕚 Check-out: ${date(o.checkout_date, 'ms')} · Sebelum ${time(o.checkout_time || '11:00', 'ms')}` : '🕚 Check-out: Sebelum 11.00 pagi', '',
      kj ? '🏊 *KEMUDAHAN PENGINAPAN*' : '🏊 *KEMUDAHAN*', ...(kj ? ['• Level 6 — Kolam Renang, Gim & Surau', '• Level 27 — Sky Garden'] : ['Level 6 — Kemudahan rekreasi bangunan']), '',
      '📲 *PANDUAN CHECK-IN*', '', kj ? 'Maklumat ketibaan, parking dan akses unit akan diberikan sebelum hari check-in.' : 'Maklumat ketibaan dan akses unit akan diberikan sebelum hari check-in.', ...link, '',
      'Jika ada sebarang pertanyaan atau perlukan bantuan, boleh terus WhatsApp kami ya. 😊', '', 'Semoga anda menikmati penginapan yang selesa dan menyeronokkan bersama SafeHauss!', '', 'Jumpa anda nanti! 🤎']);
    return join([kj ? '🤎 *WELCOME TO SAFEHAUSS KAJANG 2!* 🏡' : '🤎 *WELCOME TO SAFEHAUSS SUTERA BAY!* 🏡', '', 'Hello & welcome! 😊', '',
      kj ? 'Thank you for choosing SafeHauss Canopy Hills, Kajang 2 for your stay.' : 'Thank you for choosing SafeHauss Sutera Bay, Kota Kinabalu for your stay.', '', '🎉 *Your reservation is confirmed!*', '',
      '📍 *LOCATION*', kj ? 'Canopy Hills, Kajang 2' : 'Sutera Bay, Kota Kinabalu', '', o && o.checkin_date ? `🕒 Check-in: ${date(o.checkin_date, 'en')} · From ${time(o.checkin_time || '15:00', 'en')}` : '🕒 Check-in: From 3:00 PM',
      o && o.checkout_date ? `🕚 Check-out: ${date(o.checkout_date, 'en')} · By ${time(o.checkout_time || '11:00', 'en')}` : '🕚 Check-out: By 11:00 AM', '',
      '🏊 *FACILITIES*', ...(kj ? ['• Level 6 — Swimming Pool, Gym & Prayer Room', '• Level 27 — Sky Garden'] : ['Level 6 — Building recreational facilities']), '',
      '📲 *CHECK-IN GUIDE*', '', kj ? 'Your arrival instructions, parking details and unit access information will be shared before check-in.' : 'Your arrival instructions and unit access information will be shared before check-in.', ...link, '',
      'If you have any questions or need assistance, feel free to WhatsApp us anytime. We’re happy to help! 😊', '', 'We hope you have a comfortable and wonderful stay with SafeHauss.', '', 'See you soon! 🤎']);
  }
  // After confirmation: house rules & deposit. p: kj | kk
  function rulesQ(p, lang, o) {
    const ms = L(lang) === 'ms', kj = p === 'kj', dep = depAmt(o), amt = rm(dep), R = (kj ? KJ_RULES : KK_RULES)[ms ? 'ms' : 'en'];
    const title = kj ? 'SAFEHAUSS KAJANG 2' : 'SAFEHAUSS SUTERA BAY';
    if (ms) return join([`🏡 *${title}*`, dep ? '*PERATURAN RUMAH & DEPOSIT*' : '*PERATURAN RUMAH*', '', 'Untuk memastikan penginapan yang selesa dan menyenangkan, mohon kerjasama anda mematuhi beberapa peraturan berikut. 😊', '', '📋 *HOUSE RULES*', '', ...R, '',
      dep ? `💰 *DEPOSIT KESELAMATAN: ${amt}*` : null, dep ? '' : null, dep ? 'Deposit akan dipulangkan selepas check-out dan pemeriksaan unit, sekiranya tiada kerosakan, kehilangan barang atau kos pembersihan tambahan.' : null, dep ? '' : null,
      'Jika terdapat sebarang masalah atau kerosakan semasa menginap, boleh maklumkan kepada kami ya.', '', '🤎 Terima kasih kerana membantu kami memastikan SafeHauss sentiasa bersih, terjaga dan selesa untuk semua tetamu!', '', SIGN]);
    return join([`🏡 *${title}*`, dep ? '*HOUSE RULES & SECURITY DEPOSIT*' : '*HOUSE RULES*', '', 'To help make everyone’s stay comfortable and enjoyable, we kindly ask you to follow a few simple house rules. 😊', '', '📋 *HOUSE RULES*', '', ...R, '',
      dep ? `💰 *SECURITY DEPOSIT: ${amt}*` : null, dep ? '' : null, dep ? 'Your deposit is refundable after check-out and inspection, provided there are no damages, missing items or additional cleaning charges.' : null, dep ? '' : null,
      'If you notice any issues or accidental damage during your stay, please let us know. We’re always happy to assist.', '', '🤎 Thank you for helping us keep SafeHauss clean, well-maintained and comfortable for every guest!', '', SIGN]);
  }
  // After confirmation: parking. p: kj | kk
  function parkingQ(p, lang, o) {
    const ms = L(lang) === 'ms', link = o && o.link ? ['', `🔗 ${o.link}`] : [];
    if (p === 'kj') {
      if (ms) return join(['🚗 *SAFEHAUSS KAJANG 2*', '*PARKING & PENDAFTARAN KENDERAAN*', '', 'Hai! 😊', '', 'Untuk memudahkan urusan kemasukan ke Canopy Hills, mohon bantuan anda untuk berkongsi maklumat kenderaan yang akan digunakan semasa check-in.', '',
        '📝 *MAKLUMAT KENDERAAN*', '', '👤 Nama Pemandu:', '🚘 Nombor Plat:', '🚙 Jenama / Model Kereta:', '🎨 Warna Kereta:', '', '📍 *MAKLUMAT PARKING*', '', '🏢 Lokasi: Canopy Hills, Kajang 2', '🅿️ Resident Parking: Level 5', '',
        'Sila ikuti arahan pengawal keselamatan semasa ketibaan.', '', '🚗 *BAWA LEBIH DARIPADA SATU KERETA?*', '', 'Jika ada kenderaan tambahan, mohon maklumkan lebih awal supaya kami boleh bantu urusan permohonan visitor parking, tertakluk kepada kelulusan pihak pengurusan.', '',
        '📲 Panduan masuk, lokasi parking dan akses unit akan dikongsikan sebelum check-in.', ...link, '', 'Terima kasih atas kerjasama anda!', '', 'Jumpa nanti di SafeHauss! 🤎🏡']);
      return join(['🚗 *SAFEHAUSS KAJANG 2*', '*PARKING & VEHICLE REGISTRATION*', '', 'Hi there! 😊', '', 'To help make your arrival at Canopy Hills smooth and hassle-free, could you please share your vehicle details before check-in?', '',
        '📝 *VEHICLE DETAILS*', '', '👤 Driver’s Name:', '🚘 Vehicle Plate Number:', '🚙 Car Make / Model:', '🎨 Car Colour:', '', '📍 *PARKING INFORMATION*', '', '🏢 Location: Canopy Hills, Kajang 2', '🅿️ Resident Parking: Level 5', '',
        'Please follow the security team’s instructions upon arrival.', '', '🚗 *BRINGING MORE THAN ONE CAR?*', '', 'If you’re arriving with additional vehicles, please let us know in advance so we can assist with visitor parking arrangements, subject to management approval.', '',
        '📲 Your arrival guide, parking directions and unit access details will be shared before check-in.', ...link, '', 'Thank you for your cooperation!', '', 'See you soon at SafeHauss! 🤎🏡']);
    }
    if (ms) return join(['🚗 *SAFEHAUSS SUTERA BAY*', '*MAKLUMAT PARKING*', '', 'Hai! 😊', '', 'Berikut ialah maklumat parking untuk memudahkan urusan ketibaan anda di Sutera Bay, Kota Kinabalu.', '',
      '🅿️ *PARKING BANGUNAN (BERBAYAR)*', '', '• 15 minit pertama — PERCUMA', '• 2 jam pertama — RM2', '• Setiap jam berikutnya — RM1', '', '🚘 *PARKING ALTERNATIF*', '', 'Parking di kawasan shoplot tingkat bawah boleh digunakan, tertakluk kepada peraturan setempat.', '',
      'Jika parking di kawasan ini, sila alihkan kenderaan sebelum waktu operasi kedai dan pastikan tidak menghalang laluan atau premis perniagaan.', '', '📌 *PERINGATAN PENTING*', '',
      '✅ Tidak perlu menghantar maklumat nombor plat kepada SafeHauss.', '✅ Bayaran parking adalah tanggungan tetamu.', '✅ Sila patuhi papan tanda dan arahan pihak pengurusan bangunan.', '',
      '📲 Panduan lokasi dan akses check-in akan dikongsikan sebelum ketibaan anda.', ...link, '', 'Terima kasih atas kerjasama anda!', '', 'Selamat datang ke SafeHauss Sutera Bay! 🤎🏡']);
    return join(['🚗 *SAFEHAUSS SUTERA BAY*', '*PARKING INFORMATION*', '', 'Hi there! 😊', '', 'Here’s some useful parking information to help make your arrival at Sutera Bay, Kota Kinabalu easier.', '',
      '🅿️ *BUILDING PARKING (PAID)*', '', '• First 15 minutes — FREE', '• First 2 hours — RM2', '• Each additional hour — RM1', '', '🚘 *ALTERNATIVE PARKING*', '', 'Parking at the ground-floor shoplot area may be available, subject to local parking rules.', '',
      'If you park here, please move your vehicle before business hours and make sure you’re not blocking any entrances or business premises.', '', '📌 *IMPORTANT REMINDERS*', '',
      '✅ No vehicle registration details are required by SafeHauss.', '✅ Parking fees are the guest’s responsibility.', '✅ Please follow all parking signs and building management instructions.', '',
      '📲 Your location guide and check-in access details will be shared before arrival.', ...link, '', 'Thank you for your cooperation!', '', 'Welcome to SafeHauss Sutera Bay! 🤎🏡']);
  }
  const UNIT_PRE = { 'kj-entire': 'kj', 'kk-room1': 'r1', 'kk-room2': 'r2', 'kk-entire': 'en' };
  // The 10 quick replies, in order. stage: before | after
  const QUICK = [
    { id: 'kajang-confirm', prop: 'kajang2', stage: 'before', label: 'Before booking — rules, deposit & reply OKAY', make: (l, o) => preBook('kj', l, o) },
    { id: 'kajang-welcome', prop: 'kajang2', stage: 'after', label: 'Reservation confirmed — warm welcome', make: (l, o) => welcomeQ('kj', l, o) },
    { id: 'kajang-rules', prop: 'kajang2', stage: 'after', label: 'House rules & deposit', make: (l, o) => rulesQ('kj', l, o) },
    { id: 'kajang-parking', prop: 'kajang2', stage: 'after', label: 'Parking & vehicle registration', make: (l, o) => parkingQ('kj', l, o) },
    { id: 'sutera-room1', prop: 'suterabay', stage: 'before', label: 'Before booking — Room 1 (Studio)', make: (l, o) => preBook('r1', l, o) },
    { id: 'sutera-room2', prop: 'suterabay', stage: 'before', label: 'Before booking — Room 2 (1 Bedroom)', make: (l, o) => preBook('r2', l, o) },
    { id: 'sutera-entire', prop: 'suterabay', stage: 'before', label: 'Before booking — Entire Home', make: (l, o) => preBook('en', l, o) },
    { id: 'sutera-welcome', prop: 'suterabay', stage: 'after', label: 'Reservation confirmed — warm welcome', make: (l, o) => welcomeQ('kk', l, o) },
    { id: 'sutera-rules', prop: 'suterabay', stage: 'after', label: 'House rules & deposit', make: (l, o) => rulesQ('kk', l, o) },
    { id: 'sutera-parking', prop: 'suterabay', stage: 'after', label: 'Parking information', make: (l, o) => parkingQ('kk', l, o) },
  ];
  // Booking-screen versions (filled from the booking): agreement by unit, welcome, rules, parking.
  T.agreeFor = (o, lang) => preBook(UNIT_PRE[o.unit_id] || (o.property_id === 'kajang2' ? 'kj' : 'en'), lang, o);
  T.welcomeFor = (o, lang) => welcomeQ(o.property_id === 'kajang2' ? 'kj' : 'kk', lang, o);
  T.rulesFor = (o, lang) => rulesQ(o.property_id === 'kajang2' ? 'kj' : 'kk', lang, o);
  T.parkingFor = (o, lang) => parkingQ(o.property_id === 'kajang2' ? 'kj' : 'kk', lang, o);
  const api = { ...T, QUICK, date, time };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SHWA = api;
})(typeof self !== 'undefined' ? self : this);
