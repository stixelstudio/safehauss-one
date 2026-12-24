# Pasang SafeHauss ONE — GitHub Pages + Google Apps Script (staging)

Bahagian yang **automatik** (tiada tindakan anda):
- Setiap kali repo `stixelstudio/safehauss-one` dikemas kini, GitHub Actions akan:
  1. menjalankan semua ujian;
  2. membina backend;
  3. menerbitkan laman dan backend ke **https://stixelstudio.github.io/safehauss-one/**.
- Apps Script mengambil backend baharu dari GitHub Pages dalam masa ±5 minit. Anda **tidak perlu** tampal kod lagi.
- Semua data disimpan dalam Google Drive anda, folder **SAFEHAUSS_ONE_V9.1**:

| Apa | Di mana |
|---|---|
| Pangkalan data + gambar/bukti/QR (peribadi) | `00 System & Configuration/App data (do not edit)/` |
| PDF resit/baucar (staging) | `_STAGING (demo documents only)/03 Finance Documents/<tahun>/…` (difailkan setiap jam) |
| Sandaran harian (30 terkini) | `99 Backups & Previous Versions/App database/` |
| Senarai semak ujian (Google Sheet) | `07 Reports & Audit/` |

Rahsia (`APP_SECRET`, hash token persediaan) disimpan dalam **Script Properties** sahaja, bukan dalam GitHub atau Drive.

## Langkah manual (sekali sahaja, ±10 minit)

**0. Hidupkan GitHub Pages (sekali)**
- Buka https://github.com/stixelstudio/safehauss-one/settings/pages
- Di bawah **Build and deployment › Source**, pilih **GitHub Actions**. Tiada butang Save; pilihan disimpan terus.
- Beritahu Claude, dan Claude akan jalankan semula deploy. Atau buat sendiri: tab **Actions** › run terakhir › **Re-run all jobs**.
- Tunggu sehingga https://stixelstudio.github.io/safehauss-one/backend/manifest.json boleh dibuka (±2 minit). Langkah 2 memerlukannya.

**1. Cipta projek Apps Script baharu**
- Buka https://script.new (log masuk akaun Google yang sama dengan Drive SAFEHAUSS_ONE_V9.1).
- Namakan projek: `SafeHauss ONE`.
- Padam semua kod contoh dalam `Code.gs`.
- Tampal **keseluruhan** isi fail `Code.gs` dari Drive › SAFEHAUSS_ONE_V9.1 › 00 System & Configuration › `SafeHauss ONE - Code.gs (Apps Script loader).txt`. Fail yang sama ada juga di repo: `gas/Code.gs`.
- Tekan **Save** (ikon disket).

**2. Jalankan `setup` dan beri kebenaran**
- Di bar atas, pilih fungsi **setup**, kemudian tekan **Run**.
- Google akan meminta kebenaran: pilih akaun anda › **Advanced** › **Go to SafeHauss ONE (unsafe)** › **Allow**.
  - Amaran "unsafe" muncul kerana skrip ini skrip anda sendiri yang belum disemak Google.
  - Kebenaran yang diminta: Drive, sambungan luar (untuk memuat backend dari GitHub Pages) dan trigger berjadual.
- Buka **Execution log**. Salin baris **ONE-TIME SETUP TOKEN**. Token ini sah selama 24 jam; jika tamat, jalankan `setup` sekali lagi.

**3. Deploy sebagai Web app**
- Tekan **Deploy › New deployment**. Pada ikon gear, pilih **Web app**.
- Isikan:
  - Description: `SafeHauss ONE API`
  - Execute as: **Me**
  - Who has access: **Anyone**
- Tekan **Deploy**, kemudian salin **Web app URL** (berakhir dengan `/exec`).
- Hantar URL itu kepada Claude. URL ini bukan kata laluan; semua permintaan tetap disemak dengan kod host dan token pautan.

**4. Tuntut sistem (selepas Claude memasukkan URL dan GitHub selesai deploy, ±2 minit)**
- Buka https://stixelstudio.github.io/safehauss-one/
- Skrin **First-time setup** akan muncul. Isikan:
  - **Setup token**: token dari langkah 2.
  - **Nama**.
  - **Kod host baharu**: sekurang-kurangnya 8 aksara, ditaip dua kali.
- Biarkan "Add demo bookings" ditanda jika mahu data demo.
- Tekan **Save and continue**, kemudian log masuk dengan kod host anda.

Selesai. Mulakan ujian ikut Google Sheet senarai semak (folder `07 Reports & Audit`).

## Jika ada masalah
- **"Server not reachable"**: URL `/exec` belum dimasukkan, atau GitHub masih deploy. Tunggu 2–3 minit dan muat semula.
- **"Not set up yet: run setup()"**: jalankan `setup` dalam Apps Script.
- **"Checksum mismatch"**: GitHub Pages masih mengemas kini. Cuba lagi selepas beberapa minit.
- **Lihat ralat**: dalam Apps Script, buka **Executions** di menu kiri.
- **Pulihkan data**:
  - Drive menyimpan versi lama fail pangkalan data: klik kanan › **Manage versions**.
  - Sandaran harian juga ada dalam `99 Backups & Previous Versions/App database/`.
- **Jangan** edit, pindah atau kongsi folder `App data (do not edit)`.

## Had yang perlu diketahui
- **Kelajuan:** setiap tindakan mengambil ±1–3 saat, kerana Apps Script memuat backend dan pangkalan data untuk setiap permintaan.
- **Satu permintaan pada satu masa:** penulisan diproses berturut-turut (script lock), jadi tiada data bertindih. Jika sistem sibuk lebih 30 saat, akan keluar mesej "busy — try again".
- **Sesi host:** disimpan dalam pelayar (localStorage), kekal log masuk sehingga anda tekan Log out atau tukar kod host.
- **Had cubaan kod salah:** Apps Script tidak dapat melihat alamat IP, jadi had dikira bagi setiap tab, dan had global 30 cubaan setiap 15 minit tetap terpakai.
- **PDF:** dijana oleh penukar HTML→PDF Google. Rupanya hampir sama dengan versi Node, tetapi belum disahkan pada akaun sebenar sehingga anda menguji.
