# 0008. Akses database dengan pgx dan sqlc

Status: Diterima

## Konteks

Setiap query data tenant wajib memfilter `tenant_id`. Query juga harus bisa direview untuk JSONB,
`tsvector`, dan pola N+1. ORM menyembunyikan query yang sebenarnya dijalankan.

## Keputusan

- Driver PostgreSQL adalah `pgx/v5` versi v5.12.0 atau lebih baru. Versi itu memperbaiki dua celah
  keamanan berat.
- Query ditulis sebagai SQL dan dikompilasi dengan `sqlc` v1.31 atau lebih baru
  (`sql_package: pgx/v5`).
- Aturan `sqlc vet` menegakkan `tenant_id` di setiap query.
- Relasi antartabel tenant memakai FK komposit `(tenant_id, id)`.

Alternatif yang tidak dipakai: gorm, ent, dan sqlx.

## Konsekuensi

- Query terlihat di `apps/api/db/queries` dan bisa direview.
- Aturan tenant sqlc dijelaskan di
  [Kode yang dihasilkan dan toolchain API](../reference/api-codegen-and-toolchain.md).
