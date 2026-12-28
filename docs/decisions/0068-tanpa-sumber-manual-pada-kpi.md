# 0068. Tanpa sumber Manual pada KPI

Status: Diterima (keputusan pemilik, 2026-12-24). Diterapkan di kode 2026-12-24.

Mengganti sebagian [0016](0016-struktur-kerja-divisi-objective-kpi-task.md): sumber realisasi KPI.

## Konteks

KPI bersumber **Manual** menyimpan satu angka setahun yang hanya bisa diubah lewat form KPI. PIC tidak bisa
mengisinya, KPI itu tidak muncul di **Perlu diisi**, dan tidak punya riwayat per periode. Namanya juga
membingungkan, karena realisasi per periode sama-sama diisi manual.

## Keputusan

- Sumber **Manual** dihapus. Sumber realisasi KPI tinggal tiga: **Realisasi per periode** (bawaan), jumlah
  tugas selesai, dan persen tugas selesai.
- KPI yang cukup satu angka setahun memakai realisasi per periode dengan frekuensi tahunan.

- **Impor Excel**: untuk KPI tahunan tanpa angka bulanan, kolom **Aktual** menjadi realisasi tahun itu. Untuk
  KPI bulanan dan triwulanan, **Aktual** tidak diimpor dan barisnya diberi peringatan.

## Konsekuensi

- Aplikasi belum dipakai di production, jadi angka Manual di database pengembangan boleh hilang. KPI-nya
  tetap ada dan menjadi Realisasi per periode.
