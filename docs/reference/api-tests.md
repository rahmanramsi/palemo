# Tes API

Referensi ini menjelaskan cara tes Go API berjalan: database tes, variabel, object storage tes, dan
cakupan tes keamanan inti. Perintah tes ada di [Panduan kontribusi](../../CONTRIBUTING.md#gerbang-verifikasi-api).

## Database tes

Tes Go hanya mencakup keamanan inti dan berjalan terhadap Postgres 18 sungguhan sebagai role
runtime, sehingga RLS ikut diuji.

- `internal/platform/testdb` membangun database template sekali per set migrasi
  (`palemo_test_tpl_HASH`, sebagai owner). Template dipakai ulang antar-run dan dibangun ulang saat
  migrasi berubah. File dijalankan seperti oleh golang-migrate, termasuk `CREATE INDEX CONCURRENTLY`.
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
variabel berikut diisi (setiap run memakai prefix acak `itest/…` dan menghapus objeknya). `make check-api` di root
mengisinya sendiri dan gagal bila SeaweedFS tidak berjalan.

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

### Sapuan semua operasi

Tes berikut membaca operasi langsung dari `openapi.yaml`, sehingga operasi baru tanpa harapan tertulis membuat tes gagal.

| Tes | Yang diperiksa |
|---|---|
| `TestStaticPermissionMatrixCatalog` | Setiap operasi punya baris di `mxRows`. Tidak memerlukan database. |
| `TestPermissionMatrix` | Hasil setiap operasi untuk sepuluh pelaku, anonim, dan akun nonaktif: status, header, audit, percobaan ulang, dan data yang tidak boleh tampil. Penolakan tidak boleh mengubah database. |
| `TestStaticEveryMutationIsSafeToRepeat` | Setiap mutasi memakai `Idempotency-Key` atau `If-Match`, atau tercantum dengan alasan. |
| `TestControlsOnEveryOperation` | Kelas rate limit, batas body, asal request, dan jawaban saat handler gagal. |
| `TestAChildIsNeverFoundUnderAnotherParent` | Route dengan dua id menolak anak milik induk lain. |

Untuk operasi baru:

1. Tambahkan baris di `internal/server/security_matrix_cases_test.go`. Empat kolom berarti staff, supervisor, manager, dan admin
   divisi itu; pelaku lain harus mendapat `404`. Sepuluh kolom menulis semua pelaku menurut urutan `mxActorNames`.
2. Tambahkan operasi ke satu kelas di `ctRateClasses`, dan ke `ctBodyLimits` bila batas body bukan 64 KiB.
3. Tulis harapan dari kontrak, bukan dari jawaban API saat ini.

### Invarian database

`internal/securitytest/invariants_test.go` membaca katalog Postgres: tabel tanpa RLS, fungsi `SECURITY DEFINER`, hak
`palemo_app`, FK tanpa `tenant_id`, kolom id tanpa FK, trigger append-only, dan view. Setiap pengecualian punya alasan di file
itu. Hak dibandingkan dengan `testdata/privileges.txt`. Setelah meninjau perubahan hak, tulis ulang snapshot:

```sh
UPDATE_PRIVILEGE_SNAPSHOT=1 go test -run TestPrivilegesMatchTheReviewedSnapshot ./internal/securitytest
```

Ancaman yang dijaga setiap tes ada di [Model ancaman](../explanation/threat-model.md).

## Benchmark RLS

`make rls-bench` (`TestRLSOverhead`) membangun baseline tanpa RLS dengan menjalankan
`ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY` sebagai owner di klon database sementara, karena
FORCE juga mengikat owner dan `palemo_app` tidak bisa memakai `row_security=off`. Variannya adalah
`app+RLS`, `app+RLS only`, dan `owner, no RLS`.

