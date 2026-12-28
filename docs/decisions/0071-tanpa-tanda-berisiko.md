# 0071. Tanpa tanda Berisiko

Status: Diterima (keputusan pemilik, 2026-12-26). Diterapkan 2026-12-26 (migrasi `000090`).

Mengganti sebagian [0021](0021-satu-aturan-risiko-bawaan.md) (status `at_risk`),
[0065](0065-halaman-divisi-berpusat-pada-misi.md) (jumlah berisiko di misi), dan
[0067](0067-nilai-akhir-divisi-dengan-proyek.md) (KPI berisiko di **Perlu perhatian**).

## Konteks

Tanda **Berisiko** membandingkan capaian dengan bagian waktu yang sudah lewat. Pemilik produk tidak
memahami artinya, dan objective bisa ditandai berisiko padahal KPI-nya tidak, karena pembandingnya berbeda.

## Keputusan

- Status Berisiko dihapus dari KPI, objective, misi, dan proyek: lencana, jumlah, filter, daftar, bantuan,
  dan API. Tidak ada kata pengganti.
- **Terlambat** tetap: tanggal selesai atau akhir tahun sudah lewat dan target belum tercapai.
- Capaian, nilai akhir, dan aturan isian KPI tidak berubah.
- Tulisan **Sesuai rencana** dan kolom **Risiko** juga dihapus (keputusan pemilik, 2026-12-26; diterapkan
  2026-12-26 di web, tanpa perubahan API atau migrasi). Tanpa Berisiko, tulisan itu tampil di semua yang
  terukur, juga yang capaiannya rendah. Yang tersisa hanya tanda **Terlambat** di samping nama.
