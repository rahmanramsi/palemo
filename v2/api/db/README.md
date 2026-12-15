# Database Palemo v2

Palemo v2 memakai PostgreSQL 18 dengan database `palemo_v2`. Folder ini berisi migrasi skema dan
query sqlc.

## Ringkasan

- Migrasi ada di `db/migrations` dalam format golang-migrate v4.20.1:
  `NNNNNN_nama.up.sql` dan `NNNNNN_nama.down.sql`.
- Setiap tabel tenant dilindungi RLS yang dipaksa (`FORCE`), sehingga role owner pun tunduk
  pada isolasi tenant.
- Aplikasi terhubung sebagai role non-owner `palemo_app` dan memasang tenant per transaksi.
- Database lokal berjalan di port `55432`. Port `5432` adalah database aplikasi Laravel di root
  repo dan tidak boleh dipakai.

## Role

| Role | Fungsi | Catatan |
|---|---|---|
| `palemo_owner` | Menjalankan migrasi dan memiliki semua tabel serta fungsi | Tetap tunduk pada RLS (`FORCE ROW LEVEL SECURITY`). |
| `palemo_app` | Koneksi runtime aplikasi | Bukan owner, `NOBYPASSRLS`, dan hanya punya grant yang ditulis di setiap migrasi. Tidak ada grant ke `PUBLIC`. |

## Menjalankan migrasi

Jalankan perintah berikut dari `v2/api`. Target `make` memakai `MIGRATE_DATABASE_URL` (role
`palemo_owner`) dari `.env`, atau dari `.env.example` bila `.env` tidak ada.

1. Bangun CLI migrate yang dipin:

   ```sh
   make tools
   ```

2. Terapkan semua migrasi yang belum berjalan:

   ```sh
   make migrate-up
   ```

Perintah lain:

| Perintah | Fungsi |
|---|---|
| `make migrate-down N=JUMLAH` | Membatalkan `JUMLAH` migrasi terakhir (default 1). |
| `make migrate-version` | Menampilkan versi migrasi dan status dirty. |
| `make migrate-force V=VERSI` | Menandai `VERSI` sebagai versi saat ini setelah perbaikan manual. Tidak menjalankan SQL. |

Bila migrasi berhenti dengan status dirty, lihat
[Pemecahan masalah](../../docs/how-to/troubleshooting.md#migrasi-berhenti-dengan-status-dirty).

## Dokumen terkait

- [Konvensi database](../../docs/reference/db-conventions.md): daftar migrasi, konvensi skema,
  idiom SQL, grant, RLS, fungsi SQL cermin aturan Go, dan data append-only.
- [Tulis migrasi](../../docs/how-to/write-migration.md): langkah, indeks, dan backfill.
- [Siapkan object storage dokumen Knowledge](../../docs/how-to/object-storage.md): tabel versi dokumen dan
  urutan migrasi `000036`/`000037`.
- [Kode yang dihasilkan dan toolchain](../../docs/reference/api-codegen-and-toolchain.md): aturan
  tenant sqlc.
