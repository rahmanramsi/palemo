# 0072. Tahun terbawa di halaman KPI

Status: Diterima (2026-12-26). Sudah diterapkan di kode.

Halaman **Divisi** kini **Tujuan divisi** dan **Peta** di **Tujuan** ([0088](0088-ruang-strategi.md)). Aturannya sama.

## Konteks

Kinerja, Divisi, dan KPI saya punya pilihan tahun sendiri-sendiri. Tahun yang dipilih di satu halaman kembali
ke tahun berjalan begitu halaman lain dibuka.

## Keputusan

- Tahun yang dipilih di **Kinerja**, **Divisi** (Objective, KPI, Peta), atau **KPI saya** berlaku juga di dua
  halaman lainnya.
- Tugas, Proyek, Kotak masuk, Antrean review, Beban kerja, dan Pengetahuan tidak ikut, supaya pekerjaan yang
  belum selesai dari tahun lain tidak hilang dari pandangan.
- Pemilih tahun tetap di kanan atas halaman KPI. Tidak ada kontrol baru di menu.
- Saat aplikasi dibuka lagi, tahunnya kembali ke tahun berjalan.
- Bagian **Perlu diisi** di KPI saya tetap tampil walau tahun lain sedang dipilih.

## Penerapan

- Tahun yang sedang tampil di halaman KPI terakhir adalah tahun yang terbawa. Tahun di tautan (`?year=`)
  selalu menang, dan **Back** mengembalikan tahun halaman itu.
- Halaman detail objective dan KPI memakai tahunnya sendiri dan tidak mengubah tahun yang terbawa. Tautan
  dari detail ke divisinya membuka tahun objective itu.
- Tahun disimpan di memori tab, jadi hilang saat aplikasi dibuka lagi, saat keluar, dan saat berganti akun.
  Memuat ulang halaman KPI mempertahankan tahunnya karena ada di URL.
