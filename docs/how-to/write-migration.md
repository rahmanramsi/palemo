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
4. Periksa filenya dengan `make migrations-lint`. Aturannya ada di [Aturan lint migrasi](#aturan-lint-migrasi).
5. Buat database sementara dengan `make db-create DB=palemo_migtest`.
6. Jalankan `up`, `down 1`, lalu `up` lagi di database itu. Pakai binary `.bin/migrate` dengan
   `-database` berisi URL database sementara, bukan `make migrate-*` (yang selalu memakai
   `MIGRATE_DATABASE_URL` dari `.env`). `down` yang mencapai baseline selalu gagal; hapus dan buat ulang databasenya.
7. Uji RLS sebagai `palemo_app`.
8. Hapus database sementara.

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

`internal/platform/testdb` menjalankan file seperti ini dengan cara yang sama seperti golang-migrate, jadi tes memakai
indeks yang sama dengan production.

## Aturan lint migrasi

`make migrations-lint` (bagian dari `make check-fast`) memeriksa setiap migrasi setelah baseline:

| Aturan | Yang ditolak |
|---|---|
| `files` | Nomor ganda, nomor yang terlewat, atau pasangan `up`/`down` yang tidak lengkap. |
| `released` | File yang isinya berbeda dari checksum di `db/migrations.sha256`. |
| `timeout` | `SET` tingkat sesi dan perintah transaksi di dalam file. |
| `index` | Indeks biasa pada tabel yang sudah ada, `CONCURRENTLY` yang bercampur pernyataan lain, dan `CONCURRENTLY IF NOT EXISTS`. |
| `destructive` | Hapus tabel, kolom, atau trigger, `TRUNCATE`, `DELETE`, `UPDATE` tanpa `WHERE`, `CASCADE`, `ALTER POLICY` dan `DROP POLICY`, trigger yang dimatikan, ubah tipe, `NOT NULL` langsung, dan constraint tanpa `NOT VALID`. Tabel yang dibuat di migrasi yang sama boleh diisi dan dikosongkan. |
| `tenant-table` | Tabel tenant tanpa RLS `ENABLE` dan `FORCE`, atau policy yang isinya bukan tepat `tenant_id = app_current_tenant_id()`. Policy `AS RESTRICTIVE` dan policy baca atau hapus khusus `palemo_owner` boleh berbeda. |
| `global-table` | Tabel baru tanpa `tenant_id`. |
| `grant` | Grant ke `PUBLIC`. |
| `function` | `SECURITY DEFINER` tanpa `search_path` atau tanpa `REVOKE` dari `PUBLIC`. |
| `dev-login` | Fungsi login dev. |

`destructive`, `global-table`, dan `index` bisa dikecualikan lewat `db/migration-exceptions.json`, dengan `file`, `rule`,
`contains` (potongan pernyataannya), dan `reason`. Pengecualian yang tidak lagi terpakai membuat lint gagal.

Setelah rilis, catat checksum file baru dengan `make migrations-release`. `make migrations-unchanged BASE=REF` memeriksa
bahwa tidak ada file dari `REF` yang diubah atau dihapus.

## Batas waktu

`make migrate-*` dan layanan `migrate` di production memasang `lock_timeout` 30 detik dan `statement_timeout` 15 menit
lewat `PGOPTIONS`. Migrasi yang tidak mendapat lock berhenti dan tidak menahan aplikasi.

## Jalankan backfill lintas tenant

Migrasi yang membaca atau menulis ulang baris semua tenant berjalan sebagai `palemo_owner`, yang tunduk pada
FORCE RLS. Lakukan hal berikut di dalam file migrasi yang sama:

1. Jalankan `ALTER TABLE … NO FORCE ROW LEVEL SECURITY` pada tabel yang disentuh.
2. Jalankan backfill.
3. Kembalikan dengan `ALTER TABLE … FORCE ROW LEVEL SECURITY`.

File itu satu transaksi implisit, sehingga sesi lain tidak pernah melihat keadaan yang
dilonggarkan. Jangan pernah meninggalkan tabel tanpa FORCE.

## Pulihkan migrasi yang gagal

Bila migrasi berhenti dengan status dirty, ikuti
[Pemecahan masalah](troubleshooting.md#migrasi-berhenti-dengan-status-dirty).
