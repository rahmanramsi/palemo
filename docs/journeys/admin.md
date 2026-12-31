# Admin

## J-W4 — Mengatur masa retensi log audit dan zona waktu organisasi

- **Role:** Admin (`admin@palemo.test`, UI Bahasa Indonesia)
- **Tujuan:** Sebagai admin saya ingin mengatur masa simpan log audit dan zona waktu organisasi sesuai
  kebijakan supaya data audit disimpan selama yang diwajibkan dan tanggal serta waktu tampil benar.
- **Titik awal:** Beranda › menu akun › Konsol admin › Pengaturan.
- **Langkah:**
  1. Konsol admin › Pengaturan › Masa retensi log audit › "Ubah": perpendek satu hari, "Simpan masa
     retensi", baca peringatan "Hapus event audit yang lebih lama dari ‹n› hari?", konfirmasi "Hapus
     event lama".
  2. Zona waktu › "Ubah": pilih "WITA (UTC+8), Indonesia Tengah" (atau WIB bila zona saat ini sudah
     WITA), "Simpan zona waktu", baca peringatan, konfirmasi.
  3. Muat ulang.
  4. Konsol admin › Log audit › filter Tipe entitas "Organisasi": buka dua event "Pengaturan organisasi diubah"
     terbaru.
  5. Kembalikan zona waktu dan masa retensi ke nilai semula, muat ulang.
  6. Log audit: buka lagi event perubahan retensi dari langkah 1.
- **Kriteria berhasil:**
  - Dialog konfirmasi menyebut dampaknya: event lama dihapus dan tidak bisa diurungkan; tanggal hari
    ini, tenggat, tampilan mingguan, dan tanda Terlambat mengikuti zona baru untuk semua orang.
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

## J-A1 — Menyiapkan divisi: anggota, supervisor, tim, prefix nomor tugas

- **Role:** Admin (`admin@palemo.test`), lalu supervisor baru divisi itu
- **Tujuan:** Sebagai admin saya ingin membuat divisi, menambah anggotanya dengan peran Supervisor atau
  Staff, membuat tim, dan menetapkan prefix nomor tugas supaya divisi siap dipakai.
- **Titik awal:** Beranda › menu akun › Konsol admin › Pengguna.
- **Langkah:**
  1. Pengguna › "Tambah pengguna" dua kali: calon supervisor dan calon staff JRN, Peran organisasi
     "Tidak ada", tanpa divisi.
  2. Divisi › "Buat divisi" "JRN divisi ‹waktu›".
  3. Buka divisi › "Lainnya" › "Ubah prefix nomor tugas": isi prefix unik `A‹angka waktu›`.
  4. Menu "Buka Palemo" › ruang Strategi › Anggota, pilih divisi itu, "Tambah anggota": calon supervisor
     dengan Peran "Supervisor", lalu calon staff dengan Peran "Staff".
  5. Konsol admin › Divisi › divisi itu › Tim › "Buat tim" "JRN tim", buka tim itu, tambah calon staff di Anggota, "Simpan tim".
  6. Muat ulang; buka lagi Strategi › Anggota.
  7. Di halaman divisi buka lagi "Ubah prefix nomor tugas" lalu "Batal"; Divisi › cari divisi itu.
  8. Admin keluar; supervisor baru masuk lewat "Other email".
  9. Tasks › "Create task" dengan judul JRN; muat ulang.
- **Kriteria berhasil:**
  - Divisi baru tampil di daftar Divisi; setelah anggota ditambah, kolom Supervisor di daftar dan
    halaman divisi menampilkan supervisor baru.
  - Tim berisi 1 anggota; Anggota menampilkan kedua orang dengan perannya dan tim calon staff
    ([peta layar](../plans/web-screen-map.md): Strategi › Anggota); semuanya tetap setelah muat ulang.
  - Dialog prefix menampilkan prefix baru setelah muat ulang.
  - Divisi aktif supervisor baru adalah divisi itu, Goals terbuka, dan task yang ia buat tampil di papan dengan nomor
    `‹prefix›-1`, juga setelah muat ulang ([ADR 0054](../decisions/0054-nomor-task-dan-prefix-divisi.md)).
- **Data:** user JRN baru per run (bukan Dev Staff atau Dev Supervisor: anggota tanpa divisi aktif
  tersimpan memakai divisi keanggotaan pertama menurut nama, sehingga divisi JRN akan menjadi divisi
  aktif mereka di journey lain); divisi JRN baru per run (DB salinan). Prefix memakai angka waktu run
  supaya unik di organisasi.
- **Ponsel (360×780):** tidak

## J-A2 — Menjadikan staff supervisor divisi dan memastikan aksesnya ikut berubah

- **Role:** Admin (`admin@palemo.test`), lalu user baru itu sendiri
- **Tujuan:** Sebagai admin saya ingin mengubah peran anggota divisi dari Staff menjadi Supervisor
  supaya aksesnya sesuai tugas barunya, dan perubahan itu tercatat
  ([ADR 0049](../decisions/0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)).
- **Titik awal:** Beranda › menu akun › Konsol admin › Pengguna.
- **Langkah:**
  1. "Tambah pengguna" `jrn-a2-‹waktu›-‹proyek›@palemo.test`, nama "JRN user A2 ‹waktu› ‹proyek›",
     Peran organisasi "Tidak ada", Staff di Operations.
  2. "Buka Palemo" › Strategi › Anggota › Operations › menu baris user itu › "Jadikan Supervisor".
  3. Muat ulang.
  4. Admin keluar; user baru masuk lewat "Other email"; muat ulang; buka menu akun.
  5. User keluar; admin masuk.
  6. Pengguna › cari user itu › menu baris › "Buka aktivitas" › detail event "Peran anggota divisi diubah"
     terbaru.
- **Kriteria berhasil:**
  - Anggota Operations menampilkan user itu dengan peran Supervisor, juga setelah muat ulang.
  - User baru masuk ke beranda Tasks dengan divisi aktif Operations, juga setelah muat ulang; menunya
    memuat Review queue di ruang Work serta Performance dan Workload di ruang Strategy
    ([ADR 0086](../decisions/0086-rel-dan-ruang.md)); menu akun
    menulis email dan peran "Supervisor".
  - Log audit yang dibuka dari "Buka aktivitas" menampilkan filter Pengguna dengan nama user itu, dan
    mencatat "Peran anggota divisi diubah" oleh Dev Admin dengan Peran sebelum `staff` dan sesudah
    `supervisor`, nama user itu, dan tautan ke divisi Operations.
- **Data:** user JRN baru per run dan per proyek. Daftar Log audit tetap tidak menampilkan nama atau email
  user target (data pribadi); "Buka aktivitas" memfilter event tentang dan oleh user itu di backend.
  Peran organisasi (Admin, Manager) diubah lewat "Ubah peran" di Pengguna dan belum punya journey.
- **Ponsel (360×780):** ya; menu Supervisor dan menu akun ada di bilah samping lewat "Open navigation".

## J-A6 — Menyiapkan karyawan baru sampai siap ditugasi

- **Role:** Admin (`admin@palemo.test`), user baru, lalu Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin menambah karyawan baru sebagai anggota divisi dan tim supaya ia
  bisa langsung masuk dan ditugasi oleh supervisor divisinya.
- **Titik awal:** Beranda › menu akun › Konsol admin › Pengguna.
- **Langkah:**
  1. "Tambah pengguna" `jrn-a6-‹waktu›-‹proyek›@palemo.test`, nama "JRN user A6 ‹waktu› ‹proyek›",
     Peran organisasi "Tidak ada", Staff di Operations, Tim "Ops Team".
  2. Divisi › Operations › Tim › "Ops Team": periksa Anggota tim, "Batal".
  3. "Buka Palemo" › Strategi › Anggota Operations, muat ulang.
  4. Admin keluar; user baru masuk lewat "Other email", buka Goals, lalu keluar.
  5. Supervisor masuk › Tasks › "Create task": judul JRN, PIC = user baru saja, buat.
  6. Muat ulang task.
- **Kriteria berhasil:**
  - Tim "Ops Team" berisi user baru.
  - Anggota Operations menampilkan user baru dengan peran Staff dan tim "Ops Team" setelah muat ulang.
  - User baru masuk ke berandanya (Tasks) dengan divisi aktif Operations, dan Goals terbuka.
  - User baru muncul sebagai pilihan PIC bagi supervisor Operations; task terbuka dengan PIC
    user baru, juga setelah muat ulang.
- **Data:** user JRN baru per run; tim seed "Ops Team" di Operations (anggota JRN bertambah per run);
  task lepas JRN di Operations.
- **Ponsel (360×780):** tidak

## J-A7 — Menonaktifkan user yang keluar dari organisasi

- **Role:** Admin (`admin@palemo.test`), dan user JRN yang dinonaktifkan
- **Tujuan:** Sebagai admin saya ingin mengeluarkan user dari semua perangkat dan menonaktifkannya
  supaya orang yang sudah keluar tidak bisa lagi masuk ke Palemo.
- **Titik awal:** Beranda › menu akun › Konsol admin › Pengguna.
- **Langkah:**
  1. "Tambah pengguna" `jrn-a7-‹waktu›-‹proyek›@palemo.test`, Peran organisasi "Tidak ada", Staff
     di Operations; admin keluar.
  2. User JRN masuk sekali lewat "Other email" (beranda Tasks), lalu keluar.
  3. Admin masuk › Pengguna › cari user › menu baris › "Keluarkan pengguna dari semua perangkat",
     konfirmasi.
  4. Menu baris › "Nonaktifkan pengguna", baca dampaknya, konfirmasi.
  5. Muat ulang.
  6. Menu baris user itu › "Buka aktivitas".
  7. Admin keluar; masukkan email user JRN di "Other email".
- **Kriteria berhasil:**
  - Dialog nonaktifkan menyebut bahwa user dikeluarkan dan tidak bisa masuk sampai diaktifkan lagi.
  - Setelah muat ulang user tampil "Nonaktif" dan menu barisnya menawarkan "Aktifkan pengguna".
  - Log audit yang dibuka dari "Buka aktivitas" menampilkan filter User dengan nama user itu, dan mencatat
    "Pengguna diubah" oleh Dev Admin dengan Status sebelum Aktif dan sesudah Nonaktif, serta event "Sesi
    diakhiri" oleh Dev Admin.
  - Masuk dengan email user itu ditolak dengan pesan "Masukkan email pengguna yang aktif"; halaman masuk
    tetap tampil tanpa navigasi aplikasi.
- **Data:** user JRN baru per run. Uji memakai satu browser, jadi sesi user sudah berakhir saat ia
  keluar di langkah 2; pencabutan sesi yang masih terbuka di perangkat lain tidak diamati langsung.
- **Ponsel (360×780):** tidak

## J-A3 — Menelusuri jejak perubahan di Log audit

- **Role:** Admin (`admin@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin menemukan siapa mengubah apa dan kapan supaya perubahan bisa
  dipertanggungjawabkan.
- **Titik awal:** Beranda › menu akun › Konsol admin › Log audit.
- **Langkah:**
  1. Buka Log audit.
  2. Filter "Tipe entitas" (mis. Divisi) dan "Orang".
  3. Klik baris event terbaru yang bukan event pembuatan ("… ditambahkan" atau "… dibuat" tidak punya nilai sebelum).
  4. Di dialog peristiwa: "Semua peristiwa entitas ini".
- **Kriteria berhasil:** daftar tersaring langsung (tanpa tombol Terapkan); baris tanpa ID entitas;
  dialog peristiwa menampilkan orang, waktu, entitas, ID entitas dengan tombol salin, sebelum/sesudah tanpa
  data sensitif; filter entitas tampil sebagai chip (bukan field ID) dan setiap event yang dibuka punya
  ID entitas yang sama.
- **Data:** event audit yang ada (termasuk dari journey JRN bila dijalankan sesudahnya).
- **Ponsel (360×780):** ya; bilah samping dibuka lewat "Buka navigasi", filter di balik tombol
  "Filter".

## J-A5 — Mengarsipkan dan memulihkan divisi

- **Role:** Admin (`admin@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin mengarsipkan divisi yang tidak dipakai dan memulihkannya bila perlu
  supaya daftar tetap bersih tanpa kehilangan data.
- **Titik awal:** Beranda › menu akun › Konsol admin › Divisi.
- **Langkah:**
  1. "Buat divisi" "JRN arsip ‹waktu›".
  2. Aksi baris › "Arsipkan divisi", baca dampak, konfirmasi.
  3. Tab "Diarsipkan"; buka divisi (baca saja).
  4. Konsol admin › Divisi › tab "Diarsipkan" › "Pulihkan" di baris divisi.
  5. Tab "Aktif"; muat ulang.
- **Kriteria berhasil:**
  - Dialog arsip menyebut nama divisi dan dampaknya: disembunyikan dari Kinerja, daftar, dan pilihan;
    data tetap disimpan; bisa dipulihkan.
  - Setelah arsip divisi hilang dari tab Aktif dan tampil di Diarsipkan dengan aksi "Pulihkan",
    tanpa menu aksi ubah.
  - Baris terarsip membuka halaman divisi itu dengan status "Diarsipkan" dan "Pulihkan" di atas isi,
    tanpa aksi ubah ([peta layar](../plans/web-screen-map.md): Konsol admin › Divisi).
  - Setelah Pulihkan divisi kembali di Aktif dan hilang dari Diarsipkan; tetap setelah muat ulang.
- **Data:** divisi JRN baru tanpa anggota (bukan Operations/BD).
- **Ponsel (360×780):** tidak

## J-A8 — Mengatur integrasi Ecopa sebagai pemilik platform

- **Role:** Platform owner (`platform-owner@palemo.test`, Admin · Platform admin, UI Inggris)
- **Tujuan:** Sebagai pemilik platform saya ingin mengatur integrasi Ecopa supaya karyawan bisa masuk
  lewat Ecopa dan akun mereka tersinkron.
- **Titik awal:** Beranda › menu akun › Admin console › Ecopa.
- **Langkah:**
  1. Ecopa › tab Configuration: baca status integrasi.
  2. Bila API token berstatus "Set", hapus dulu agar mulai dari "Not set".
  3. API token › "Set API token": isi token uji `JRN-fake-token-‹waktu›`, "Save token".
  4. Muat ulang; buka tab Account sync.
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
