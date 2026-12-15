# Admin

## J-W4 — Mengatur masa retensi log audit dan zona waktu organisasi

- **Role:** Admin (`admin@palemo.test`, UI Bahasa Indonesia)
- **Tujuan:** Sebagai admin saya ingin mengatur masa simpan log audit dan zona waktu organisasi sesuai
  kebijakan supaya data audit disimpan selama yang diwajibkan dan tanggal serta waktu tampil benar.
- **Titik awal:** Beranda (Organisasi) › Pengaturan.
- **Langkah:**
  1. Organisasi › Pengaturan › Masa retensi log audit › "Ubah": perpendek satu hari, "Simpan masa
     retensi", baca peringatan "Hapus event audit yang lebih lama dari ‹n› hari?", konfirmasi "Hapus
     event lama".
  2. Zona waktu › "Ubah": pilih "WITA (UTC+8), Indonesia Tengah" (atau WIB bila zona saat ini sudah
     WITA), "Simpan zona waktu", baca peringatan, konfirmasi.
  3. Muat ulang.
  4. Log audit › filter Tipe entitas "Organisasi": buka dua event "Pengaturan organisasi diubah"
     terbaru.
  5. Kembalikan zona waktu dan masa retensi ke nilai semula, muat ulang.
  6. Log audit: buka lagi event perubahan retensi dari langkah 1.
- **Kriteria berhasil:**
  - Dialog konfirmasi menyebut dampaknya: event lama dihapus dan tidak bisa diurungkan; tanggal hari
    ini, tenggat, tampilan mingguan, dan risiko mengikuti zona baru untuk semua orang.
  - Masa retensi dan zona waktu baru tetap tampil setelah muat ulang.
  - Log audit mencatat kedua perubahan oleh Dev Admin dengan nilai sebelum dan sesudah (zona waktu
    lama → baru; retensi ‹n› → ‹n−1›).
  - Waktu event di detail Log audit tampil dalam zona organisasi: berakhiran WITA selama zona WITA,
    lalu event yang sama tampil dengan WIB dan jam satu jam lebih awal setelah zona dikembalikan.
  - Setelah langkah 5 kedua pengaturan kembali ke nilai semula dan tetap setelah muat ulang.
- **Data:** organisasi Palemo Dev (DB salinan). Zona WITA dipilih karena tanggal kalendernya sama
  dengan WIB kecuali pukul 00.00–01.00 WITA, sehingga journey lain yang berjalan bersamaan tidak
  melihat pergantian "hari ini". Karena itu batas "hari ini" tidak bisa diamati langsung; journey
  memeriksa waktu event Log audit yang dirender dalam zona organisasi. Bila langkah di antara 2 dan 4
  gagal, spec tetap menjalankan langkah 5 untuk mengembalikan pengaturan.
- **Ponsel (360×780):** tidak

## J-A1 — Menyiapkan divisi: tim, anggota, supervisor

- **Role:** Admin (`admin@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin membuat divisi, menetapkan supervisor, membuat tim, dan menambah
  anggota supaya divisi siap dipakai.
- **Titik awal:** Beranda (Organisasi).
- **Langkah:**
  1. "Buat divisi" "JRN divisi ‹waktu›".
  2. Buka divisi › "Ubah supervisor": Dev Supervisor.
  3. Tim › buat tim "JRN tim", tambah anggota Dev Staff.
  4. Anggota divisi.
- **Kriteria berhasil:** divisi tampil di daftar Organisasi; header menampilkan supervisor; tim berisi
  Dev Staff; Anggota menampilkan Dev Staff dengan tim; tetap setelah muat ulang.
- **Data:** divisi JRN baru (diarsipkan di J-A5 atau dibiarkan; DB salinan).
- **Ponsel (360×780):** tidak

## J-A2 — Mengubah role user dan memastikan aksesnya ikut berubah

- **Role:** Admin (`admin@palemo.test`), lalu user baru itu sendiri
- **Tujuan:** Sebagai admin saya ingin mengubah role user supaya aksesnya sesuai tugas barunya, dan
  perubahan itu tercatat.
- **Titik awal:** Beranda › User.
- **Langkah:**
  1. "Tambah user" `jrn-a2-‹waktu›-‹proyek›@palemo.test`, nama "JRN user A2 ‹waktu›", role Staff.
  2. Cari user itu › menu baris › "Ubah role": Supervisor; baca bahwa user akan dikeluarkan dari semua
     perangkat; "Simpan role".
  3. Muat ulang.
  4. Menu baris user itu › "Aktivitas": Log audit terfilter ke user itu › detail event "User diubah"
     terbaru.
  5. Admin keluar; user baru masuk lewat "Other email".
- **Kriteria berhasil:**
  - User tampil dengan role Supervisor setelah muat ulang.
  - Log audit yang dibuka dari "Aktivitas" menampilkan filter User dengan nama user itu, dan mencatat
    event "User diubah" oleh Dev Admin dengan Role sebelum `staff` dan sesudah `supervisor`.
  - User baru masuk ke beranda Supervisor "My division" dan melihat menu khusus supervisor (Overview,
    Workload), juga setelah muat ulang; menu akun menulis role "Supervisor".
- **Data:** user JRN baru per run dan per proyek. Daftar Log audit tetap tidak menampilkan nama atau email
  user target (data pribadi); "Aktivitas" memfilter event tentang dan oleh user itu di backend.
- **Ponsel (360×780):** ya

## J-A6 — Menyiapkan karyawan baru sampai siap ditugasi

- **Role:** Admin (`admin@palemo.test`), user baru, lalu Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin menambah karyawan baru dan menempatkannya di tim divisi supaya
  ia bisa langsung masuk dan ditugasi oleh supervisor divisinya.
- **Titik awal:** Beranda › User.
- **Langkah:**
  1. "Tambah user" `jrn-a6-‹waktu›-‹proyek›@palemo.test`, nama "JRN user A6 ‹waktu›", role Staff.
  2. Organisasi › Operations › Tim › "Ops Team": tambahkan user itu di Anggota, "Simpan tim".
  3. Anggota Operations, muat ulang.
  4. Admin keluar; user baru masuk lewat "Other email", buka My division, lalu keluar.
  5. Supervisor masuk › My work › "Create task": judul JRN, PIC = user baru saja, buat.
  6. Muat ulang task.
- **Kriteria berhasil:**
  - Anggota Operations menampilkan user baru dengan tim "Ops Team" dan role Staff setelah muat ulang.
  - User baru masuk ke berandanya (My work), dan My division menampilkan Operations.
  - User baru muncul sebagai pilihan PIC bagi supervisor Operations; task terbuka dengan PIC
    user baru, juga setelah muat ulang.
- **Data:** user JRN baru per run; tim seed "Ops Team" di Operations (anggota JRN bertambah per run);
  task lepas JRN di Operations.
- **Ponsel (360×780):** tidak

## J-A7 — Menonaktifkan user yang keluar dari organisasi

- **Role:** Admin (`admin@palemo.test`), dan user JRN yang dinonaktifkan
- **Tujuan:** Sebagai admin saya ingin mengeluarkan user dari semua perangkat dan menonaktifkannya
  supaya orang yang sudah keluar tidak bisa lagi masuk ke Palemo.
- **Titik awal:** Beranda › User.
- **Langkah:**
  1. "Tambah user" `jrn-a7-‹waktu›-‹proyek›@palemo.test` (Staff); admin keluar.
  2. User JRN masuk sekali lewat "Other email", lalu keluar.
  3. Admin masuk › User › cari user › menu baris › "Keluarkan user dari semua perangkat", konfirmasi.
  4. Menu baris › "Nonaktifkan user", baca dampaknya, konfirmasi.
  5. Muat ulang.
  6. Menu baris user itu › "Aktivitas".
  7. Admin keluar; masukkan email user JRN di "Other email".
- **Kriteria berhasil:**
  - Dialog nonaktifkan menyebut bahwa user dikeluarkan dan tidak bisa masuk sampai diaktifkan lagi.
  - Setelah muat ulang user tampil "Nonaktif" dan menu barisnya menawarkan "Aktifkan user".
  - Log audit yang dibuka dari "Aktivitas" menampilkan filter User dengan nama user itu, dan mencatat
    "User diubah" oleh Dev Admin dengan Status sebelum Aktif dan sesudah Nonaktif, serta event "Sesi
    diakhiri" oleh Dev Admin.
  - Masuk dengan email user itu ditolak dengan pesan "Masukkan email user yang aktif"; halaman masuk
    tetap tampil tanpa navigasi aplikasi.
- **Data:** user JRN baru per run. Uji memakai satu browser, jadi sesi user sudah berakhir saat ia
  keluar di langkah 2; pencabutan sesi yang masih terbuka di perangkat lain tidak diamati langsung.
- **Ponsel (360×780):** tidak

## J-A3 — Menelusuri jejak perubahan di Log audit

- **Role:** Admin (`admin@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin menemukan siapa mengubah apa dan kapan supaya perubahan bisa
  dipertanggungjawabkan.
- **Titik awal:** Beranda › Log audit.
- **Langkah:**
  1. Buka Log audit.
  2. Filter jenis entitas (mis. divisi/user) dan pelaku.
  3. Klik baris event.
  4. Di panel event: "Semua event entitas ini".
- **Kriteria berhasil:** daftar tersaring langsung (tanpa tombol Terapkan); baris tanpa ID entitas;
  panel event menampilkan pelaku, waktu, entitas, ID entitas dengan tombol salin, sebelum/sesudah tanpa
  data sensitif; filter entitas tampil sebagai chip (bukan field ID) dan setiap event yang dibuka punya
  ID entitas yang sama.
- **Data:** event audit yang ada (termasuk dari journey JRN bila dijalankan sesudahnya).
- **Ponsel (360×780):** ya

## J-A5 — Mengarsipkan dan memulihkan divisi

- **Role:** Admin (`admin@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin mengarsipkan divisi yang tidak dipakai dan memulihkannya bila perlu
  supaya daftar tetap bersih tanpa kehilangan data.
- **Titik awal:** Beranda (Organisasi).
- **Langkah:**
  1. Buat divisi "JRN arsip ‹waktu›" (atau pakai dari J-A1).
  2. Aksi baris › "Arsipkan", baca dampak, konfirmasi.
  3. Filter Status "Diarsipkan", buka divisi (baca saja).
  4. "Pulihkan".
- **Kriteria berhasil:** setelah arsip divisi hilang dari filter Aktif dan tampil di Diarsipkan dengan
  status "Diarsipkan", tanpa aksi ubah; setelah Pulihkan kembali di Aktif; tetap setelah muat ulang.
- **Data:** divisi JRN baru (bukan Operations/BD).
- **Ponsel (360×780):** tidak

## J-A8 — Mengatur integrasi Ecopa sebagai pemilik platform

- **Role:** Platform owner (`platform-owner@palemo.test`, Admin · Platform admin, UI Inggris)
- **Tujuan:** Sebagai pemilik platform saya ingin mengatur integrasi Ecopa supaya karyawan bisa masuk
  lewat Ecopa dan akun mereka tersinkron.
- **Titik awal:** Beranda (Organization) › sidebar Installation.
- **Langkah:**
  1. Sidebar Installation › "Ecopa integration" › Configuration: baca status integrasi.
  2. Bila API token berstatus "Set", hapus dulu agar mulai dari "Not set".
  3. API token › "Edit": isi token uji `JRN-fake-token-‹waktu›`, "Save token".
  4. Muat ulang; buka Account sync.
  5. Configuration › "Delete API token", baca dampaknya, konfirmasi; muat ulang.
- **Kriteria berhasil:**
  - Status menampilkan Integration, Registration, dan Webhook URL.
  - Setelah disimpan API token berstatus "Set" dan nilainya tidak pernah tampil lagi, juga setelah muat
    ulang.
  - Account sync menampilkan "Sync accounts now" yang aktif dan jadwal "Daily", tanpa alasan "sync
    tidak tersedia".
  - Setelah dihapus token kembali "Not set" setelah muat ulang.
- **Data:** konfigurasi Ecopa salinan uji. Menyimpan token hanya mengenkripsi dan menyimpannya, tanpa
  memanggil Ecopa; spec selalu menghapus token uji di akhir. "Sync accounts now" tidak ditekan karena
  akan memanggil Ecopa.
- **Belum teruji:** layar "Set up organization" (`/onboarding/workspace`). Menurut rencana web, layar
  itu hanya untuk pemilik organisasi Ecopa yang masuk pertama kali lewat SSO Ecopa, saat organisasinya
  belum ada di Palemo; platform owner memang tidak punya tautan ke sana. Lingkungan uji tidak punya
  IdP Ecopa, sehingga alur masuk pertama kali itu belum bisa direkam.
- **Ponsel (360×780):** tidak
