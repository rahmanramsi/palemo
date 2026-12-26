# Shell dan navigasi

## J-N1 — Kembali ke KPI yang sedang diisi lewat Recently opened setelah memeriksa antrean review

- **Role:** Supervisor (`w2sup-coordsmoke-1796962515@palemo.test`, supervisor Operations); berlaku
  untuk semua role
- **Tujuan:** Sebagai supervisor saya ingin kembali ke KPI yang sedang saya isi setelah sebentar
  memeriksa antrean review supaya pekerjaan yang setengah jalan tidak perlu dicari ulang.
- **Titik awal:** Beranda (Tasks) › My division.
- **Langkah:**
  1. "Add objective" "JRN objective N1 ‹waktu›" di misi "Layanan andal", buka objective itu, tambah satu KPI
     (baseline 0, target 100), lalu buka Detail KPI dari daftar KPI objective.
  2. Buka Review queue dari navigasi utama, lalu buka task teratas untuk diperiksa.
  3. Kembali ke KPI lewat menu akun di rail (ponsel: di laci Navigation lewat "Open navigation") ›
     "Recently opened".
  4. "Record actual": isi nilai untuk periode yang diusulkan, simpan.
  5. Muat ulang, lalu buka lagi menu akun › "Recently opened".
- **Kriteria berhasil:** task dari antrean terbuka dengan bagian "Decision"; "Recently opened" berisi
  paling banyak 6 halaman; KPI membuka Detail KPI yang sama (h1 nama KPI) dengan item "My division" di
  rail tetap aktif; setelah muat ulang nilai realisasi tampil di baris periodenya di tabel Periods, dan
  "Recently opened" memuat task yang tadi diperiksa tanpa KPI yang sedang dibuka.
- **Data:** objective dan KPI JRN baru di Operations; review pending yang ada. "Recently opened"
  tersimpan di browser per user dan divisi aktif. Memakai akun supervisor kedua.
- **Ponsel (360×780):** ya

## J-N2 — Keluar dari aplikasi di perangkat bersama

- **Role:** Staff (`staff@palemo.test`); berlaku untuk semua role
- **Tujuan:** Sebagai staff saya ingin keluar dari aplikasi di perangkat bersama supaya orang berikutnya
  tidak bisa membuka akun atau data pekerjaan saya.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. View "Assigned to me", buka kartu task pertama di papan.
  2. Menu akun di bawah rail (desktop) / di laci Navigation lewat "Open navigation" (ponsel) › Sign out.
  3. Muat ulang halaman.
  4. Tekan tombol Back browser (tombol Back mouse).
- **Kriteria berhasil:** setelah Sign out tampil "Sign in" dan "You’re signed out."; setelah muat ulang
  dan setelah Back (alamat halaman berubah) tetap tampil halaman masuk dengan "Sign in as…", tanpa
  navigasi aplikasi (rail, laci, tombol "Open navigation", menu akun), tanpa judul "Tasks", dan tanpa
  judul task yang tadi dibuka. Penolakan API (401)
  diperiksa dari sisi user: tidak ada data aplikasi yang tampil.
- **Data:** task staff yang sudah ada di Operations (hanya dibaca).
- **Ponsel (360×780):** ya

## J-N3 — Mengubah bahasa dan tema di Pengaturan saya

- **Role:** Staff Operations (`uxf.ar@sub.domain.example`, masuk lewat "Other email"); berlaku untuk
  semua role
- **Tujuan:** Sebagai staff saya ingin memilih bahasa dan tema tampilan sendiri supaya aplikasi nyaman
  dibaca di setiap sesi.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Menu akun di rail › My settings; periksa Language "English" dan Theme "System".
  2. Language › "Bahasa Indonesia", lalu Tema › "Gelap".
  3. Muat ulang.
  4. Menu akun › Keluar, lalu masuk lagi dengan akun yang sama.
  5. Buka Menu akun › Pengaturan saya.
  6. Kembalikan Tema "Sistem" dan Bahasa "English" (langkah ini selalu dijalankan, juga bila langkah
     sebelumnya gagal).
- **Kriteria berhasil:** setelah memilih bahasa, UI langsung berbahasa Indonesia ("Pengaturan saya",
  "Preferensi"); setelah muat ulang serta setelah keluar dan masuk lagi beranda berjudul "Tugas" dan
  item rail "Tugas", navigasi berbahasa Indonesia, tema gelap aktif, dan Pengaturan saya menampilkan Bahasa "Bahasa
  Indonesia" dan Tema "Gelap"; setelah dikembalikan dan dimuat ulang, Language "English" dan Theme
  "System".
- **Data:** akun staff Operations yang tidak dipakai journey lain, agar perubahan preferensi tidak
  mengubah bahasa UI journey yang berjalan bersamaan.
- **Ponsel (360×780):** tidak

## J-N4 — Berpindah divisi aktif lewat pemilih divisi di rail

- **Role:** Supervisor (`supervisor@palemo.test`, supervisor Operations dan staff Finance); berlaku
  untuk setiap user dengan keanggotaan di beberapa divisi
- **Tujuan:** Sebagai anggota dua divisi saya ingin berpindah divisi aktif supaya Tasks, My KPIs, dan
  Inbox hanya menampilkan pekerjaan divisi yang sedang saya kerjakan
  ([0049](../decisions/0049-divisi-sebagai-workspace-dengan-role-per-workspace.md#aplikasi-web),
  [0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md#divisi-aktif)).
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Buka "Switch division" di rail (di ponsel lewat "Open navigation"); buka Tasks ("All tasks"), My
     KPIs, dan Inbox.
  2. "Switch division" › "Finance"; buka lagi Tasks, My KPIs, dan Inbox.
  3. Muat ulang.
  4. "Switch division" › "Operations"; buka lagi Tasks, My KPIs, dan Inbox.
- **Kriteria berhasil:** pemilih menampilkan "Operations" terpilih dan "Finance" sebagai pilihan; dengan
  Operations aktif Tasks berisi kartu `OPE-n`, My KPIs memuat "Laporan audit internal selesai", dan
  Inbox memuat baris `OPE-n`; dengan Finance aktif ketiganya tidak memuat task `OPE-n` maupun KPI
  Operations; setelah muat ulang "Finance" tetap terpilih dan Tasks tetap tanpa kartu `OPE-n`; setelah
  kembali ke Operations isi Operations tampil lagi.
- **Data:** keanggotaan seed `supervisor@palemo.test` di Operations (supervisor) dan Finance (staff) dari
  devseed. Journey mengembalikan divisi aktif ke Operations, karena divisi aktif tersimpan di server
  dan dipakai journey supervisor lain.
- **Ponsel (360×780):** ya
