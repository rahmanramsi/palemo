# Shell dan navigasi

## J-N1 — Kembali ke KPI yang sedang diisi lewat Recently opened setelah memeriksa antrean review

- **Role:** Supervisor (`w2sup-coordsmoke-1796962515@palemo.test`, supervisor Operations); berlaku
  untuk semua role
- **Tujuan:** Sebagai supervisor saya ingin kembali ke KPI yang sedang saya isi setelah sebentar
  memeriksa antrean review supaya pekerjaan yang setengah jalan tidak perlu dicari ulang.
- **Titik awal:** Beranda (Divisi saya).
- **Langkah:**
  1. Buat objective "JRN objective N1 ‹waktu›" di misi "Layanan andal" dengan satu KPI (baseline 0,
     target 100), lalu buka Detail KPI dari daftar KPI objective.
  2. Buka Review queue dari navigasi utama, lalu buka review teratas.
  3. Kembali ke KPI lewat menu akun › "Recently opened".
  4. "Record actual": isi nilai untuk periode yang diusulkan, simpan.
  5. My settings: nyalakan "Open pages bar", kembali ke KPI, lalu tutup tab review di strip
     (desktop).
  6. Muat ulang.
  7. My settings: matikan "Open pages bar".
- **Kriteria berhasil:** tanpa bar, strip tidak tampil dan "Recently opened" berisi paling banyak 6
  halaman; KPI membuka Detail KPI yang sama (h1 nama KPI) dengan nav "My division" tetap aktif; setelah
  muat ulang nilai realisasi tampil di baris periodenya di tabel Periods, tab KPI masih ada di strip,
  dan tab review tidak kembali (desktop); setelah bar dimatikan, strip hilang.
- **Data:** objective dan KPI JRN baru di Operations; review pending yang ada. Memakai akun supervisor
  kedua agar tab "Open pages" tidak terdesak journey lain yang memakai `supervisor@palemo.test`.
- **Ponsel (360×780):** ya

## J-N2 — Keluar dari aplikasi di perangkat bersama

- **Role:** Staff (`staff@palemo.test`); berlaku untuk semua role
- **Tujuan:** Sebagai staff saya ingin keluar dari aplikasi di perangkat bersama supaya orang berikutnya
  tidak bisa membuka akun atau data pekerjaan saya.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Assigned to me", buka kartu task pertama di papan, lalu "Open full page".
  2. Menu akun di bawah sidebar (desktop) / "More › Account" (ponsel) › Sign out.
  3. Muat ulang halaman.
  4. Tekan tombol Back browser (tombol Back mouse).
- **Kriteria berhasil:** setelah Sign out tampil "Sign in" dan "You’re signed out."; setelah muat ulang
  dan setelah Back (alamat halaman berubah) tetap tampil halaman masuk dengan "Sign in as…", tanpa
  navigasi aplikasi, tanpa judul "Tasks", dan tanpa judul task yang tadi dibuka. Penolakan API (401)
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
  1. Menu akun › My settings; periksa Language "English" dan Theme "System".
  2. Language › "Bahasa Indonesia", lalu Tema › "Gelap".
  3. Muat ulang.
  4. Menu akun › Keluar, lalu masuk lagi dengan akun yang sama.
  5. Buka Menu akun › Pengaturan saya.
  6. Kembalikan Tema "Sistem" dan Bahasa "English" (langkah ini selalu dijalankan, juga bila langkah
     sebelumnya gagal).
- **Kriteria berhasil:** setelah memilih bahasa, UI langsung berbahasa Indonesia ("Pengaturan saya",
  "Preferensi"); setelah muat ulang serta setelah keluar dan masuk lagi beranda berjudul "Tugas" dan
  item navigasi "Tugas", navigasi berbahasa Indonesia, tema gelap aktif, dan Pengaturan saya menampilkan Bahasa "Bahasa
  Indonesia" dan Tema "Gelap"; setelah dikembalikan dan dimuat ulang, Language "English" dan Theme
  "System".
- **Data:** akun staff Operations yang tidak dipakai journey lain, agar perubahan preferensi tidak
  mengubah bahasa UI journey yang berjalan bersamaan.
- **Ponsel (360×780):** tidak
