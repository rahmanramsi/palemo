# Database Palemo

Palemo memakai PostgreSQL 18. Database lokal bernama `palemo_dev`, dan database production `palemo_v2`. Folder ini berisi migrasi skema dan
query sqlc.

## Ringkasan

- Migrasi ada di `db/migrations` dalam format golang-migrate v4.20.1:
  `NNNNNN_nama.up.sql` dan `NNNNNN_nama.down.sql`. `000101_baseline` membuat seluruh skema awal dan tidak bisa
  dibatalkan ([0095](../../../docs/decisions/0095-baseline-migrasi.md)).
- Setiap tabel tenant dilindungi RLS yang dipaksa (`FORCE`), sehingga role owner pun tunduk
  pada isolasi tenant.
- Aplikasi terhubung sebagai role non-owner `palemo_app` dan memasang tenant per transaksi.
- Database lokal berjalan di port `55432`.

## Role

| Role | Fungsi | Catatan |
|---|---|---|
| `palemo_owner` | Menjalankan migrasi dan memiliki semua tabel serta fungsi | Tetap tunduk pada RLS (`FORCE ROW LEVEL SECURITY`). |
| `palemo_app` | Koneksi runtime aplikasi | Bukan owner, `NOBYPASSRLS`, dan hanya punya grant yang ditulis di migrasi. Tidak ada grant ke `PUBLIC`. |

## Menjalankan migrasi

Jalankan perintah berikut dari `api`. Target `make` memakai `MIGRATE_DATABASE_URL` (role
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
| `make db-create DB=NAMA` | Membuat database kosong dengan pemilik dan hak yang benar. Menolak nama yang sudah ada. |
| `make migrations-lint` | Memeriksa aturan migrasi. |
| `make migrations-release` | Mencatat checksum migrasi yang dirilis. |
| `make migrate-version` | Menampilkan versi migrasi dan status dirty. |
| `make migrate-force V=VERSI` | Menandai `VERSI` sebagai versi saat ini setelah perbaikan manual. Tidak menjalankan SQL. |

Bila migrasi berhenti dengan status dirty, lihat
[Pemecahan masalah](../../../docs/how-to/troubleshooting.md#migrasi-berhenti-dengan-status-dirty).

## Membandingkan skema

Skrip berikut bekerja di satu container PostgreSQL (`PG_CONTAINER`):

| Skrip | Fungsi |
|---|---|
| `scripts/db-schema-compare.sh A B` | Membandingkan `pg_dump` dan katalog: kolom, constraint, indeks, policy, fungsi, trigger, hak, dan pemilik. Keluar `0` bila sama dan `1` bila berbeda. |
| `scripts/db-schema-compare-red.sh DATABASE` | Membuktikan pembandingnya: 18 perubahan kecil pada salinan `DATABASE` harus terdeteksi semua. |
| `scripts/db-baseline-prove.sh COMMIT` | Membangun rantai migrasi dari `COMMIT`, lalu membandingkannya dengan skema dari `db/migrations`. |
| `scripts/db-baseline.sh DATABASE FILE` | Menghasilkan baseline baru dari database yang sudah dimigrasi. |

Database hasil `pg_restore` menyimpan sebagian ekspresi dengan tanda kurung berbeda. Untuk membandingkannya, pulihkan
kedua skema ke database sementara lebih dulu.

## Dokumen terkait

- [Konvensi database](../../../docs/reference/db-conventions.md): isi skema awal, konvensi skema,
  idiom SQL, grant, RLS, fungsi SQL cermin aturan Go, dan data append-only.
- [Tulis migrasi](../../../docs/how-to/write-migration.md): langkah, indeks, dan backfill.
- [Siapkan object storage dokumen Knowledge](../../../docs/how-to/object-storage.md): tabel versi dokumen dan
  pembersih objek.
- [Kode yang dihasilkan dan toolchain](../../../docs/reference/api-codegen-and-toolchain.md): aturan
  tenant sqlc.
