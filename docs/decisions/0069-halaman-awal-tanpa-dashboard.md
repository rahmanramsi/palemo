# 0069. Halaman awal tanpa dashboard

Status: Diterima (2026-12-24), diganti sebagian oleh
[0081](0081-bilah-samping-daftar-dan-pembaca.md). Diterapkan di kode 2026-12-24.

Bagian yang diganti 0081: bar papan di ponsel dan kelompok menu supervisor. Halaman pertama tiap role tetap.

Mengganti sebagian [0050](0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md) (halaman pertama
supervisor dan urutan menunya), [0056](0056-papan-dan-kartu.md) (tombol **KPI** di bar papan), dan
[0066](0066-kpi-saya-sebagai-lembar-isian.md) (angka di tombol itu).

## Konteks

Supervisor masuk ke **Divisi saya**, yang jarang berubah dari hari ke hari. Isian KPI yang menunggu hanya
terlihat di halaman Tugas. Di ponsel, review dan notifikasi yang menunggu tidak terlihat sebelum menu dibuka,
dan bar papan memakan tiga baris.

## Keputusan

- Tidak ada dashboard. Staff dan **supervisor masuk ke Tugas**, manager ke **Kinerja**, admin ke
  **Organisasi**.
- Jumlah isian KPI yang sudah waktunya tampil sebagai angka di menu **KPI saya**, sama seperti **Antrean
  review**. Tombol **KPI** di bar papan dihapus.
- Di ponsel, tombol menu mendapat **titik** bila ada notifikasi yang belum dibaca, review, atau isian KPI yang
  menunggu. Titik tanpa angka, karena satu hal bisa terhitung di dua tempat.
- Di ponsel, bar papan menjadi **satu baris**: menu, tampilan, cari, **⋯**, dan buat tugas. Filter tetap bisa
  dibuka dan terlihat bila sedang aktif.
- Pemilih divisi mendapat **titik** bila divisi lain milik orang itu punya notifikasi yang belum dibaca, dan
  divisi yang dimaksud ditandai di daftarnya.
- Urutan menu supervisor mengikuti halaman awalnya: **Tugas**, **Antrean review**, **KPI saya**, **Divisi saya**. Kelompok di bawahnya tidak berubah.
- Tidak ada widget dan tidak ada pilihan halaman awal per orang.
