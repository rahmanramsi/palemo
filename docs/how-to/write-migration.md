# Tulis migrasi

Langkah menulis dan menguji migrasi PostgreSQL baru di `apps/api/db/migrations`. Konvensi skema, RLS,
dan grant ada di [Konvensi database](../reference/db-conventions.md). Perintah `make migrate-*` ada
di [README database](../../apps/api/db/README.md#menjalankan-migrasi).

## Tulis dan uji migrasi baru

1. Pakai nomor berikutnya dan tulis `up` dan `down`. `down` menghapus dengan urutan terbalik dan
   tidak meninggalkan objek.
2. Untuk tabel tenant baru, sertakan semua hal berikut:
   - `tenant_id`, `UNIQUE (tenant_id, id)`, dan FK komposit;
   - RLS `ENABLE` + `FORCE` + policy `tenant_isolation`;
   - grant eksplisit ke `palemo_app`, tidak pernah ke `PUBLIC`;
   - indeks untuk tenant, FK, dan filter status atau tanggal.
3. Cabut `EXECUTE` dari `PUBLIC` untuk fungsi baru. Fungsi `SECURITY DEFINER` wajib memasang
   `search_path`.
4. Sebagai `palemo_owner`, buat database sementara: `CREATE DATABASE palemo_v2_migtest`.
5. Jalankan `up`, `down -all`, lalu `up` lagi di database itu. Pakai binary `.bin/migrate` dengan
   `-database` berisi URL database sementara, bukan `make migrate-*` (yang selalu memakai
   `MIGRATE_DATABASE_URL` dari `.env`).
6. Uji RLS sebagai `palemo_app`.
7. Hapus database sementara.

Jangan mengubah migrasi yang sudah diterapkan di lingkungan bersama; tambahkan migrasi baru.

## Tambahkan indeks pada tabel yang sudah ada

`CREATE INDEX` biasa boleh dipakai di migrasi yang membuat tabelnya, karena tabel itu masih kosong.
Indeks yang ditambahkan ke tabel yang sudah ada wajib memakai `CREATE INDEX CONCURRENTLY` di file
migrasi sendiri yang hanya berisi pernyataan itu, dengan `DROP INDEX CONCURRENTLY IF EXISTS` di
down.

Alasannya: golang-migrate menjalankan setiap file sebagai satu exec multi-pernyataan, sedangkan
`CONCURRENTLY` tidak bisa berjalan di dalam blok transaksi dan tidak boleh dicampur dengan
pernyataan lain.

Bila gagal, indeks tertinggal dalam keadaan `INVALID`. Hapus dengan
`DROP INDEX CONCURRENTLY IF EXISTS ...` sebelum mencoba lagi.

Keterbatasan yang diketahui: beberapa migrasi (mis. `000006` dan `000018`) membuat indeks pada tabel
yang sudah ada dengan `CREATE INDEX` biasa, karena `internal/platform/testdb` menerapkan setiap file
sebagai satu transaksi implisit dan menolak file `CONCURRENTLY`. Pengecualian ini hanya berlaku
sebelum deploy produksi pertama. Sebelum deploy itu, `testdb` perlu diubah agar bisa menjalankan
file `CONCURRENTLY` di luar transaksi.

## Jalankan backfill lintas tenant

Migrasi yang membaca atau menulis ulang baris semua tenant (mis. `000024` yang memecah
`divisions.mission` menjadi `division_missions`) berjalan sebagai `palemo_owner`, yang tunduk pada
FORCE RLS. Lakukan hal berikut di dalam file migrasi yang sama:

1. Jalankan `ALTER TABLE … NO FORCE ROW LEVEL SECURITY` pada tabel yang disentuh.
2. Jalankan backfill.
3. Kembalikan dengan `ALTER TABLE … FORCE ROW LEVEL SECURITY`.

File itu satu transaksi implisit, sehingga sesi lain tidak pernah melihat keadaan yang
dilonggarkan. Jangan pernah meninggalkan tabel tanpa FORCE.

## Pulihkan migrasi yang gagal

Bila migrasi berhenti dengan status dirty, ikuti
[Pemecahan masalah](troubleshooting.md#migrasi-berhenti-dengan-status-dirty).
