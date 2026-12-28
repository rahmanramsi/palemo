# 0009. Row-Level Security sebagai lapis kedua isolasi tenant

Status: Diterima

## Konteks

Filter `tenant_id` di aplikasi bisa terlupa di satu query. Kesalahan seperti itu membocorkan data
antar-organisasi.

## Keputusan

- Aplikasi terhubung ke PostgreSQL sebagai role non-owner tanpa `BYPASSRLS`.
- Setiap tabel domain memakai `ENABLE ROW LEVEL SECURITY` dan `FORCE ROW LEVEL SECURITY`.
- Helper transaksi menjalankan `set_config('app.tenant_id', $1, true)` sebelum query tenant.
- Migrasi dijalankan oleh role owner terpisah.

Alternatif: hanya filter `tenant_id` di aplikasi.

## Konsekuensi

- Query yang lupa filter tetap tidak bisa membaca atau menulis data tenant lain.
- Semua baca dan tulis data tenant berjalan di dalam transaksi.
- Tabel `sessions` dan lookup login dikecualikan, karena tenant belum diketahui saat lookup.
- Pemeriksaan unique, PK, dan FK melewati RLS, jadi FK komposit `(tenant_id, id)` tetap diperlukan.
- Penjelasan lengkap ada di [Model keamanan tenant](../explanation/tenant-security-model.md).
