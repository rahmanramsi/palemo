# 0077. Kinerja divisi sekaligus laporan akhir tahun

Status: Diterima (keputusan pemilik, 2026-12-26). Diterapkan di kode.

## Konteks

Laporan akhir tahun ([0075](0075-nilai-akhir-per-orang.md)) semula direncanakan sebagai halaman tersendiri,
padahal isinya hampir sama dengan **Kinerja ‹Divisi›**. Capaian KPI juga sulit dinilai di tengah tahun, karena
KPI yang dijumlahkan diukur terhadap target setahun: 45% di bulan Juni bisa jadi hampir sesuai jadwal.

## Keputusan

- **Kinerja ‹Divisi›** adalah dashboard selama tahun berjalan dan laporan setelah tahun berakhir. Tidak ada
  halaman laporan terpisah.
- Isinya: nilai divisi, capaian KPI, proyek, daftar objective dengan KPI-nya, dan daftar **Orang**.
- Selama tahun berjalan nilainya ditandai sementara, dan halaman menampilkan yang terlambat serta beban kerja.
  Setelah tahun berakhir, halaman menampilkan semua proyek dan hasilnya, tanpa beban kerja dan tugas terlambat.
- **Satu grafik garis**: capaian KPI divisi per bulan dan capaian yang seharusnya menurut jadwal setiap KPI.
  Garis capaian berhenti di bulan terakhir yang terukur.
- Bar capaian di daftar objective memuat garis kecil di posisi seharusnya.
- Orang dan proyek tampil sebagai angka. Tidak ada peringkat, diagram lingkaran, meteran, atau prediksi nilai.
- Jumlah KPI yang perlu diisi tampil di dekat grafik, dan angka grafik tersedia sebagai tabel.
- Akses tidak berubah: manager dan admin semua divisi, supervisor divisinya, staff hanya nilainya sendiri di
  **KPI saya**. Halaman awal setiap role juga tidak berubah.
