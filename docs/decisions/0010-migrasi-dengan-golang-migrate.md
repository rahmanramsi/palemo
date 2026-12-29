# 0010. Migrasi dengan golang-migrate

Status: Diterima

## Konteks

Skema v2 berubah sering selama pengembangan. Tim membutuhkan migrasi up dan down yang eksplisit dan
mendukung RLS.

## Keputusan

- Migrasi memakai `golang-migrate` v4.20 atau lebih baru. File migrasi ada di `apps/api/db/migrations`.
- `CREATE INDEX CONCURRENTLY` ditulis di file migrasi terpisah.
- Prosedur memulihkan status dirty didokumentasikan.

Alternatif: goose, setara dan dipakai bila migrasi data perlu ditulis di Go. Atlas Community tidak
cocok karena tidak punya `migrate down` dan tidak mendukung RLS.

## Konsekuensi

- Tim memakai tool yang sudah dikenal.
- Langkah menulis migrasi ada di [Tulis migrasi](../how-to/write-migration.md) dan konvensinya di
  [Konvensi database](../reference/db-conventions.md).
