# 0004. Mundurkan `created_at` KPI pada salinan uji journey

Status: Diganti oleh [0098](0098-data-journey-dari-baseline-dan-seed.md)

## Konteks

Periode KPI sebelum KPI dibuat tidak dihitung terlambat. `created_at` KPI seed di `palemo_v2` adalah
waktu seed dijalankan, jadi periode sebelum waktu itu tidak bisa terlambat realisasinya. Journey yang
memeriksa realisasi terlambat butuh KPI seed yang periodenya sudah lewat.

## Keputusan

Setelah restore, `scripts/reset-db.sh` memundurkan `created_at` setiap KPI di salinan uji ke 1 Januari
tahun objective-nya, dalam zona waktu tenant. Perubahan hanya berlaku bila tanggal itu sudah lewat dan
`created_at` lebih baru darinya.

## Konsekuensi

- KPI seed di salinan uji bisa terlambat realisasinya, sehingga journey bisa memeriksa status itu.
- Database `palemo_v2` tidak berubah; hanya salinan `palemo_v2_journeys` dan template pool yang
  disesuaikan.
- Salinan uji berbeda dari `palemo_v2` pada kolom `created_at` KPI.
