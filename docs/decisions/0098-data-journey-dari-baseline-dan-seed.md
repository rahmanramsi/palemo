# 0098. Data journey dari baseline dan seed

Status: Diterima (2027-01-01). Mengganti [0004](0004-mundurkan-created-at-kpi-salinan-uji.md).

## Konteks

- Database journey adalah salinan database dev. Hasilnya bergantung pada data yang pernah dibuat di satu komputer.
- Database dev itu tidak bisa naik ke baseline ([0095](0095-baseline-migrasi.md)).

## Keputusan

- Database journey dibangun dari migrasi, `devseed`, lalu `journeyseed`. Tidak ada salinan dari database dev.
- `journeyseed` memuat akun, divisi, tugas, review, notifikasi, dan catatan yang disebut spec. Isinya umum, tanpa data
  sungguhan. Perintah ini menolak database selain `palemo_journeys` dan `palemo_journeys_AKHIRAN`, dan menolak
  production.
- Template pool selalu dibuat ulang saat `scripts/pool.sh up`.
- `devseed` mengisi `created_at` KPI dengan awal tahun objective, jadi penyesuaian terpisah tidak diperlukan.

## Konsekuensi

- Setiap komputer mendapat data journey yang sama, dan skrip tidak membaca database atau objek dev.
- Spec yang membutuhkan data baru menambahkannya di `journeyseed`.
- Di awal tahun belum ada periode KPI yang selesai. `journeyseed` mengisi realisasi periode berjalan, tetapi KPI
  terlambat baru ada setelah periode pertama lewat.
