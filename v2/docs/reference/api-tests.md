# Tes API

Referensi ini menjelaskan cara tes Go API berjalan: database tes, variabel, object storage tes, dan
cakupan tes keamanan inti. Perintah tes ada di [Panduan kontribusi](../../CONTRIBUTING.md#gerbang-verifikasi-api).

## Database tes

Tes Go hanya mencakup keamanan inti dan berjalan terhadap Postgres 18 sungguhan sebagai role
runtime, sehingga RLS ikut diuji.

- `internal/platform/testdb` membangun database template sekali per set migrasi
  (`palemo_test_tpl_HASH`, sebagai owner). Template dipakai ulang antar-run dan dibangun ulang saat
  migrasi berubah.
- Setiap tes mendapat klon `CREATE DATABASE … TEMPLATE …` sendiri yang dihapus di `t.Cleanup`,
  sehingga tes aman untuk `t.Parallel()`.
- Port `5432` ditolak.

| Variabel | Default |
|---|---|
| `TEST_DB_OWNER_URL` | `MIGRATE_DATABASE_URL` dari `.env` (atau `.env.example`), dengan nama database diganti. |
| `TEST_DB_APP_URL` | `DATABASE_URL` dari `.env` (atau `.env.example`), dengan nama database diganti. |
| `TEST_DB_SKIP_UNAVAILABLE` | `1` melewati tes DB bila Postgres tidak terjangkau. Default: tes gagal. |

`testdb` membaca URL default hanya dari `.env` atau `.env.example`, tidak pernah dari variabel
proses `MIGRATE_DATABASE_URL` atau `DATABASE_URL`. Shell yang sedang menunjuk database lain tidak
bisa mengalihkan tes. Untuk menimpa URL, pakai `TEST_DB_OWNER_URL` dan `TEST_DB_APP_URL`.

## Object storage tes

Tes dokumen knowledge memakai server S3 tiruan di dalam proses (`internal/objectstore/objectstoretest`,
`gofakes3` di belakang `httptest`) yang diakses dengan klien S3 yang sama dengan produksi, jadi
protokol S3 sungguhan ikut diuji. Tes integrasi melawan SeaweedFS compose dilewati kecuali
variabel berikut diisi (setiap run memakai prefix acak `itest/…` dan menghapus objeknya):

```sh
set -a; . ./.env; set +a
PALEMO_TEST_OBJECT_STORE_ENDPOINT=$PALEMO_OBJECT_STORE_ENDPOINT \
PALEMO_TEST_OBJECT_STORE_BUCKET=$PALEMO_OBJECT_STORE_BUCKET \
PALEMO_TEST_OBJECT_STORE_ACCESS_KEY=$PALEMO_OBJECT_STORE_ACCESS_KEY \
PALEMO_TEST_OBJECT_STORE_SECRET_KEY=$PALEMO_OBJECT_STORE_SECRET_KEY \
  go test -count=1 -run SeaweedFS ./internal/objectstore/ ./internal/server/
```

## Cakupan tes keamanan inti

Tes keamanan inti mencakup hal berikut:

- Role runtime tidak punya hak istimewa.
- Setiap tabel tenant punya RLS aktif, dipaksa, dan punya policy (`sessions` dikecualikan).
- Baca, ubah, hapus, dan sisip lintas tenant diblokir RLS, bahkan dengan filter yang salah atau
  tidak ada.
- FK komposit menolak induk milik tenant lain.
- CHECK satu induk untuk task; `audit_events` append-only.
- `app.tenant_id` tidak bocor antarkoneksi pool; rollback `InTenantTx`.
- Setiap policy permisif yang berlaku untuk role aplikasi memfilter tenant. Policy yang tidak
  memfilter tenant hanya boleh ada di daftar `ownerOnlyPolicies`: policy yang sudah direview, tidak
  berlaku untuk `palemo_app`, dan hanya untuk `SELECT` atau `DELETE` (baca dan purge). Menambah
  entri ke daftar ini memerlukan review keamanan. Entri yang sudah tidak ada membuat tes gagal.
- HTTP: `/livez`, `/readyz` (`503` saat berhenti), problem+json dengan `request_id` dan
  `no-store`, tanpa header CORS, `413`, `403` lintas origin, deadline handler menjadi
  `503 timeout`, pemetaan SQLSTATE timeout tanpa teks SQL, dan penolakan member JSON yang tidak
  dikenal.

## Benchmark RLS

`make rls-bench` (`TestRLSOverhead`) membangun baseline tanpa RLS dengan menjalankan
`ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY` sebagai owner di klon database sementara, karena
FORCE juga mengikat owner dan `palemo_app` tidak bisa memakai `row_security=off`. Variannya adalah
`app+RLS`, `app+RLS only`, dan `owner, no RLS`.

