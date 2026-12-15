# Palemo v2 API

API Palemo v2 ditulis dalam Go dan melayani kontrak [`openapi.yaml`](openapi.yaml), aplikasi web,
dan editor knowledge dari satu origin. Dokumen ini menjelaskan cara menjalankan, mengonfigurasi,
dan memverifikasi API.

Dokumen terkait:

- [Rencana API](PLAN.md): keputusan arsitektur, standar API, dan model data.
- [Database](db/README.md): role, RLS, konvensi skema, dan migrasi.
- [Integrasi Ecopa](ECOPA.md): SSO, webhook, onboarding, dan rekonsiliasi.
- [Praktik Go](research/go-best-practices.md): latar belakang teknis.
- Standar keamanan dan performa: `specs/05-security-performance-standards.md` di root repo.

## Ringkasan

- Go 1.27, pgx v5, PostgreSQL 18 dengan Row-Level Security, sqlc, dan oapi-codegen.
- Setiap data tenant dibaca dan ditulis di dalam transaksi tenant; tenant dan aktor selalu diambil
  dari sesi, tidak pernah dari klien.
- Error memakai problem+json (RFC 9457) dengan `request_id`.
- Login produksi lewat Ecopa, penyedia identitas (OIDC) organisasi: Ecopa menentukan organisasi
  user, dan setiap organisasi Ecopa terhubung ke satu tenant Palemo. Login dev hanya ada di build
  dengan tag `devlogin` dan hanya aktif bila `APP_ENV=development`.

## Prasyarat

- Go: versi di `go.mod` (`toolchain go1.27.5`) diunduh otomatis bila `GOTOOLCHAIN=auto`.
- Docker dengan Compose, untuk Postgres, SeaweedFS, dan Keycloak lokal.
- `make` dan `curl`.
- File `.env` di folder ini. Bila tidak ada, target `make` memakai `.env.example`.

## Mulai cepat

Jalankan langkah berikut dari `v2/api`:

1. Jalankan Postgres 18 di `127.0.0.1:55432` (compose project `palemo_v2`):

   ```sh
   make db-up
   ```

   Port `5432` adalah database aplikasi lama (aplikasi Laravel di root repo). Jangan pernah memakainya.

   Jalankan juga object storage untuk dokumen knowledge (SeaweedFS, API S3 di `127.0.0.1:58333`):

   ```sh
   docker compose up -d seaweedfs
   ```

   Lihat [Object storage dokumen knowledge](#object-storage-dokumen-knowledge).

2. Pasang tool yang dipin (golangci-lint dan CLI migrate ke `.bin/`):

   ```sh
   make tools
   ```

3. Terapkan migrasi sebagai `palemo_owner`:

   ```sh
   make migrate-up
   ```

4. Opsional: isi data dev:

   ```sh
   make seed-dev
   ```

   Seed ini idempoten. Isinya tenant "Palemo Dev", divisi "Operations" (disupervisi
   `supervisor@palemo.test`; `staff@palemo.test` anggota tim "Ops Team"), KPI realisasi Operations,
   dan user `admin@`, `manager@`, `supervisor@`, serta `staff@palemo.test`.

5. Jalankan API:

   ```sh
   make run
   ```

6. Periksa bahwa API hidup dan siap:

   ```sh
   curl -i http://127.0.0.1:8081/livez
   curl -i http://127.0.0.1:8081/readyz
   ```

   `/livez` membalas `200 {"status":"ok"}` selama proses berjalan, tanpa menyentuh database.
   `/readyz` membalas `200` bila database menjawab ping, dan `503` bila database mati atau API
   sedang berhenti.

### Masuk dengan login dev

`make run` membangun API dengan tag `devlogin`. Login dev hanya aktif bila
`APP_ENV=development`:

```sh
curl -i -X POST http://127.0.0.1:8081/api/v1/auth/dev-login \
  -H 'Origin: http://127.0.0.1:8081' -H 'Content-Type: application/json' \
  -d '{"email":"admin@palemo.test"}'
curl -i http://127.0.0.1:8081/api/v1/me -H 'Cookie: palemo_session_dev=TOKEN'
```

Ganti `TOKEN` dengan nilai cookie dari header `Set-Cookie` di respons login. Respons login juga
berisi `Me`.

- Nama cookie `palemo_session_dev` berlaku bila `PALEMO_PUBLIC_ORIGIN` berskema `http` di
  development, seperti di `.env.example`. Dengan origin `https`, nama cookie-nya
  `__Host-palemo_session`. Lihat [Cookie lokal untuk Safari dan WebKit](#cookie-lokal-untuk-safari-dan-webkit).
- `make build` (produksi) tidak memakai tag `devlogin`: binary hanya berisi stub yang membalas
  `404` untuk `POST /api/v1/auth/dev-login`.
- Email yang tidak dikenal, dinonaktifkan, atau ambigu mendapat `422` yang sama
  (`errors[0].code = login_failed`).
- Login dibatasi 10 percobaan per menit per IP.

## Konfigurasi

Konfigurasi dibaca sekali di `main`, divalidasi, dan API langsung berhenti bila ada nilai yang
salah. Rahasia tidak pernah dicatat di log; `DATABASE_URL` ditampilkan dengan password tersamar.

| Variabel | Default | Keterangan |
|---|---|---|
| `APP_ENV` | wajib | `development`, `test`, atau `production`. |
| `HTTP_ADDR` | `127.0.0.1:8081` | Alamat listen. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, atau `error`. |
| `DATABASE_URL` | wajib | Koneksi runtime sebagai `palemo_app` (bukan owner, `NOBYPASSRLS`). API menolak start sebagai superuser atau role `BYPASSRLS`. |
| `MIGRATE_DATABASE_URL` | — | Koneksi `palemo_owner`. Hanya dipakai target migrasi dan tes, tidak pernah oleh API. |
| `TRUSTED_ORIGINS` | kosong | Daftar `scheme://host[:port]` dipisah koma yang diizinkan `http.CrossOriginProtection`, mis. server dev Vite. Di produksi hanya `https`. |
| `TRUSTED_PROXY_CIDRS` | kosong | Daftar CIDR atau IP reverse proxy yang header `X-Forwarded-For`, `X-Forwarded-Proto` (untuk HSTS), dan `X-Request-Id`-nya dipercaya. Bila kosong, IP klien adalah peer TCP dan `X-Request-Id` selalu dibuat baru. |
| `DB_MAX_CONNS` | `10` | 1–200. |
| `DB_STATEMENT_TIMEOUT` | `5s` | Dikirim sebagai RuntimeParams pool, lapisan kedua setelah `ALTER ROLE palemo_app SET …` di `deploy/postgres`. |
| `DB_LOCK_TIMEOUT` | `2s` | Harus lebih kecil dari `DB_STATEMENT_TIMEOUT`. |
| `DB_TRANSACTION_TIMEOUT` | `15s` | Harus sama dengan atau lebih besar dari `DB_STATEMENT_TIMEOUT`. |
| `DB_IDLE_IN_TX_TIMEOUT` | `30s` | |
| `DB_CONNECT_TIMEOUT` | `5s` | |
| `HTTP_HANDLER_TIMEOUT` | `10s` | Deadline konteks per request, harus lebih kecil dari `HTTP_WRITE_TIMEOUT`. Route mahal mendapat 20 detik lewat `server.Options.RouteTimeouts` di `cmd/api/main.go`: `GET /dashboard/overview`, `GET /dashboard/divisions/{division_id}`, `GET /dashboard/workload`, dan `GET /dashboard/durations`. |
| `HTTP_MAX_BODY_BYTES` | `1048576` | Batas global (webhook Ecopa memakai sampai 1 MiB). Setiap operasi `/api/v1` dibatasi 64 KiB (`413 payload_too_large`), kecuali `createTask` 512 KiB, `createProjectTemplate`/`updateProjectTemplate` 256 KiB, `createKnowledge`/`updateKnowledge` 192 KiB, `reportClientError` 16 KiB, dan `recordEvent` 4 KiB (`internal/api/handlers/telemetry.go`). |
| `HTTP_READ_HEADER_TIMEOUT` | `5s` | Nilai nol berarti tanpa batas, jadi semua timeout HTTP ditulis eksplisit. |
| `HTTP_READ_TIMEOUT` | `15s` | |
| `HTTP_WRITE_TIMEOUT` | `30s` | |
| `HTTP_IDLE_TIMEOUT` | `60s` | |
| `SHUTDOWN_DRAIN_DELAY` | `5s` | Saat SIGINT atau SIGTERM, `/readyz` membalas `503` selama durasi ini sebelum `Server.Shutdown` (0–1 menit; 0 menonaktifkan). |
| `HTTP_SHUTDOWN_TIMEOUT` | `20s` | Deadline `Server.Shutdown` untuk request yang sedang berjalan. |
| `PALEMO_JOBS` | `on` | `on` menjalankan worker River dan job berkala (pembersihan, penghapusan audit sesuai retensi, rekonsiliasi Ecopa) di proses ini; `off` hanya menyisipkan job. |
| `WEB_DIST_DIR` | `../web/dist` | Direktori build SPA, relatif terhadap direktori kerja `v2/api`. Bila tidak ada, API mencatat peringatan dan path non-API membalas `404`. |
| `WORDCRAFT_DIR` | `.wordcraft/0.21.0` | Rilis editor Wordcraft yang disajikan di `/editor/`. Bila tidak ada, API mencatat peringatan dan `/editor/` membalas `404`. |
| `SESSION_IDLE_TIMEOUT` | `60m` | Batas idle sesi (1 menit–24 jam). |
| `SESSION_ABSOLUTE_TIMEOUT` | `12h` | Batas absolut sesi (1 menit–30 hari), tidak boleh lebih kecil dari batas idle. |
| `PALEMO_PUBLIC_ORIGIN` | lihat `.env.example` | Origin publik aplikasi, dipakai integrasi Ecopa. |
| `PALEMO_SECRET_KEYS` | lihat `.env.example` | Kunci enkripsi rahasia integrasi. Ini rahasia: jangan pernah di-commit atau dicatat di log. |
| `PALEMO_OIDC_PKCE` | `auto` | `auto` mengirim PKCE bila discovery IdP mengiklankannya; `off` tanpa PKCE. |
| `PALEMO_ECOPA_ALLOW_INSECURE_HTTP` | `false` | Mengizinkan origin dan URL Ecopa `http`. Ditolak di luar development. |
| `PALEMO_DB_OWNER_URL` | `MIGRATE_DATABASE_URL` | Koneksi owner untuk subperintah CLI `ecopa` dan `knowledge`. |
| `PALEMO_OBJECT_STORE_ENDPOINT` | wajib | Endpoint API S3 `scheme://host[:port]` tanpa path, kredensial, atau query. Di luar `development` dan `test` wajib `https`. Dev: `http://127.0.0.1:58333`. |
| `PALEMO_OBJECT_STORE_REGION` | `us-east-1` | Region tanda tangan SigV4. |
| `PALEMO_OBJECT_STORE_BUCKET` | wajib | Bucket dokumen knowledge (nama bucket S3 yang sah). Dev: `palemo-knowledge`. |
| `PALEMO_OBJECT_STORE_ACCESS_KEY` | wajib | Access key identitas S3. Dicatat di log hanya sebagai `credentials_set`. |
| `PALEMO_OBJECT_STORE_SECRET_KEY` | wajib | Secret key identitas S3 (8–512 karakter; minimal 20 di luar `development`/`test`). Di luar `development`/`test`, nilai contoh dari repo (`palemo_s3_dev`, `palemo_s3_dev_secret`, `change-me-dev-only`) ditolak saat start. Ini rahasia: jangan pernah di-commit atau dicatat di log. |
| `PALEMO_OBJECT_STORE_PREFIX` | kosong | Namespace kunci di dalam bucket (sampai 4 segmen huruf kecil, angka, `-`). Semua kunci objek diawali nilai ini. |
| `PALEMO_OBJECT_STORE_CREATE_BUCKET` | `true` | Membuat bucket saat start bila belum ada. Bila `false` dan bucket tidak ada, API berhenti. |
| `PALEMO_OBJECT_STORE_ORPHAN_CLEANUP` | `on` | Menjalankan job pembersih objek yatim (lihat [Object storage](#object-storage-dokumen-knowledge)). Job hanya menghapus objek bertanda pemilik database ini, jadi aman untuk salinan database yang berbagi bucket. `off` mematikannya sepenuhnya. |

## Perintah umum

Jalankan `make help` untuk daftar lengkap target.

| Perintah | Fungsi |
|---|---|
| `make db-up` | Menjalankan Postgres 18 (compose project `palemo_v2`, port `55432`). |
| `make tools` | Mengunduh tool yang dipin dan membangun binary pembantu. |
| `make migrate-up` | Menerapkan semua migrasi. Perintah migrasi lain ada di [README database](db/README.md#menjalankan-migrasi). |
| `make seed-dev` | Mengisi data dev secara idempoten sebagai role owner. |
| `docker compose up -d seaweedfs` | Menjalankan SeaweedFS (API S3 di `127.0.0.1:58333`) untuk dokumen knowledge. |
| `make run` | Menjalankan API dengan login dev (tag `devlogin`). |
| `make build` | Membangun `bin/api` produksi tanpa kode login dev. |
| `make generate` | Membuat ulang kode sqlc dan oapi-codegen. |
| `make check` | CI lokal: semua pemeriksaan di [Verifikasi](#verifikasi). |
| `make test` | `go test -race`; tes keamanan memakai Postgres dari `compose.yaml`. |
| `make test-security` | Tes keamanan inti saja (`internal/securitytest` dan `internal/server`), dengan dan tanpa tag. |
| `make test-devlogin` | Tes keamanan dengan tag `devlogin` (login dev `404` di luar `APP_ENV=development`). |
| `make fuzz` | Menjalankan `FuzzDecodeJSON` selama `FUZZTIME` (default 20 detik). |
| `make fuzz-cursor` | Menjalankan `FuzzDecodeCursor` selama `FUZZTIME`. |
| `make rls-bench` | Mengukur overhead RLS (p50/p95 dan `EXPLAIN ANALYZE`). Lihat catatan di bawah tabel. |
| `make handlers-fallback` | Membuat ulang fallback `501` (`handlers.Unimplemented`) dari `gen.StrictServerInterface`. |

`make rls-bench` (`TestRLSOverhead`) membangun baseline tanpa RLS dengan menjalankan
`ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY` sebagai owner di klon database sementara, karena
FORCE juga mengikat owner dan `palemo_app` tidak bisa memakai `row_security=off`. Variannya adalah
`app+RLS`, `app+RLS only`, dan `owner, no RLS`.

### Timeout role `palemo_app`

Timeout `palemo_app` (`statement_timeout` 5 detik, `lock_timeout` 2 detik, `transaction_timeout`
15 detik, `idle_in_transaction_session_timeout` 30 detik) dipasang per role, bukan per database,
sehingga juga berlaku di database klon tes. Setelan ini ada di `deploy/postgres/initdb/01-roles.sh`,
bukan di migrasi, karena `ALTER ROLE` membutuhkan superuser atau `CREATEROLE`. Pool API juga
mengirim nilai yang sama sebagai runtime parameter dari variabel `DB_*`.

Untuk memasang ulang setelan ini di volume dev yang sudah ada, jalankan skrip admin sebagai
superuser:

```sh
docker exec -i palemo_v2_postgres psql -U postgres -d palemo_v2 < deploy/postgres/admin/app-role-timeouts.sql
```

## Verifikasi

`make check` menjalankan pemeriksaan berikut: `gofmt`, `go vet`, golangci-lint, govulncheck,
`sqlc vet` dan `sqlc diff`, validasi, lint, dan breaking check OpenAPI, diff kode hasil generate,
dan `go test -race` dengan dan tanpa tag `devlogin`.

### Tes keamanan inti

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

`testdb` membaca URL default hanya dari `.env` atau `.env.example`, tidak pernah dari variabel
proses `MIGRATE_DATABASE_URL` atau `DATABASE_URL`. Shell yang sedang menunjuk database lain tidak
bisa mengalihkan tes. Untuk menimpa URL, pakai `TEST_DB_OWNER_URL` dan `TEST_DB_APP_URL`.

Cakupan tes:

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

### Penjaga kontrak

- **Katalog RLS** (`securitytest`): setiap tabel `public` yang punya `tenant_id` (ditambah
  `tenants`) punya RLS aktif, dipaksa, dan punya policy. Pengecualian hanya `sessions` dan
  `schema_migrations`.
- **Paritas route dan OpenAPI** (`internal/server/routes_test.go`): pola mux yang terdaftar sama
  persis dengan operasi di kontrak. Setiap `operationId` dilayani handler atau tercantum di
  `internal/server/testdata/unimplemented-operations*.txt`. Semua operasi saat ini sudah
  diimplementasikan, sehingga file-file itu hanya berisi header. Bila operasi baru ditambahkan ke
  kontrak sebelum handlernya ada, cantumkan id-nya di file itu, lalu hapus saat handler selesai.
- **Fuzz** `FuzzDecodeJSON` (`httpx`): tanpa panic, hanya error klien, ukuran berlebih menjadi
  `413`, dan member yang tidak dikenal tidak pernah diterima. Seed fuzz ikut berjalan di
  `make test`.
- **Lint OpenAPI** (`make openapi-lint`): aturan vacuum recommended, aturan batas OWASP, dan aturan
  Palemo:
  - `operationId` camelCase;
  - body request tertutup;
  - `429` dan `500` di setiap operasi API;
  - `400` daftar adalah `InvalidCursor`;
  - `412` dan `428` di PATCH yang berversi.

  Error menggagalkan lint; peringatan hanya dilaporkan.
- **Breaking change** (`make openapi-breaking`): `oasdiff breaking --fail-on ERR` antara
  `api-contract/openapi.baseline.yaml` dan `openapi.yaml`.

### Memperbarui baseline OpenAPI

Baseline adalah kontrak terakhir yang diterima. Perubahan aditif lolos tanpa mengubahnya. Breaking
change hanya boleh selama belum ada klien yang memakai bagian kontrak itu, atau dengan rencana
migrasi yang terdokumentasi. Untuk menerima breaking change yang disengaja, lakukan langkah berikut:

1. Ubah `openapi.yaml`.
2. Jalankan `make openapi-breaking` dan periksa setiap breaking change yang dilaporkan.
3. Tulis alasannya di deskripsi perubahan, dan di `PLAN.md` bila mengubah keputusan.
4. Jalankan `make openapi-generate` dan generate ulang klien web (`bun run api:generate` di
   `v2/web`).
5. Jalankan `make openapi-baseline` untuk menyalin `openapi.yaml` ke
   `api-contract/openapi.baseline.yaml`.
6. Commit kedua file bersamaan.

Perbarui baseline juga setelah setiap rilis kontrak yang diterima, agar diff berikutnya
membandingkan dengan kontrak itu.

## Struktur folder

```
cmd/api/                    composition root: config → logger → pool → server.NewHandler → http.Server
internal/server/            komposisi handler (rantai middleware, /livez, /readyz, route /api/v1 hasil generate)
                            dan tes paritas route ↔ OpenAPI (testdata/unimplemented-operations*.txt)
internal/api/gen/           HASIL GENERATE oapi-codegen dari openapi.yaml (model, std-http + strict server)
internal/api/apicodec/      codec json/v2 untuk kode hasil generate (RejectUnknownMembers) + handler error problem
internal/api/handlers/      handler, satu struct per area
internal/authz/             policy otorisasi per operationId
internal/securitytest/      tes keamanan DB inti (RLS, lintas tenant, FK komposit, audit append-only)
internal/platform/
  testdb/                   harness tes: DB template termigrasi, satu klon per tes, pool role runtime
  db/q/                     HASIL GENERATE sqlc dari db/queries (stdlib uuid.UUID)
  db/                       pool pgx (cek role), InTenantTx (set_config('app.tenant_id', $1, true)), InTx
  apperr/                   jenis error domain (ErrNotFound, ErrForbidden, …) + ValidationError
  config/                   parsing dan validasi env
  health/                   GET /livez (tanpa DB), GET /readyz (ping DB 2 detik)
  httpx/                    penulis problem RFC 9457, satu-satunya pemetaan error→status, DecodeJSON,
                            WriteJSON, Router (problem 404/405)
  logx/                     handler slog JSON: request_id, tenant_id, actor_id, route; redaksi rahasia
  middleware/               RequestID, AccessLog, Recover, APISecurityHeaders, BodyLimit, CrossOrigin, …
  reqctx/                   nilai konteks per request
  cookies/                  nama dan atribut cookie (termasuk mode cookie lokal)
internal/web/               penyaji SPA (web.go) dan editor Wordcraft (editor.go)
api-contract/               ruleset vacuum dan baseline oasdiff (openapi.baseline.yaml)
db/                         migrasi dan query sqlc; lihat db/README.md
deploy/                     postgres/ (setelan role) dan idp/ (Keycloak dev)
scripts/                    fetch-wordcraft.sh, install-golangci-lint.sh
```

## Konvensi kode fitur

- **Tanpa komentar**: kode harus menjelaskan dirinya lewat nama, konstanta, tipe, dan nama tes; hanya direktif fungsional yang diizinkan (`make comments`, `cmd/commentcheck`).
- **Alur handler**: `httpx.DecodeJSON(w, r, &req, limit)` → `Validate()` yang ditulis tangan →
  service → `httpx.WriteJSON` atau `httpx.WriteError(w, r, logger, err)`. Jangan menulis status
  code untuk error domain secara manual.
- **Pemetaan error** hanya di `httpx.ProblemFor`:

  | Error | Status |
  |---|---|
  | Tidak ditemukan, atau milik tenant lain | `404` |
  | Terlarang | `403` |
  | Belum terautentikasi | `401` |
  | Validasi (`errors[].field`) | `422` |
  | Body terlalu besar | `413` |
  | Konflik atau pelanggaran unik | `409` |
  | Versi basi | `412` |
  | Lainnya | `500` tanpa detail internal |

  Pakai `apperr.New(kind, code, detail)` untuk memberi `code` yang stabil dan `detail` yang aman
  untuk klien.
- **Tenant**: setiap baca dan tulis data tenant berjalan di dalam
  `db.InTenantTx(ctx, pool, tenantID, fn)` dengan tenant dari sesi. `tenant_id` dan `actor_id`
  tidak pernah diambil dari klien.
- **Log**: pakai `logger.InfoContext(ctx, …)` agar ID request, tenant, dan aktor ikut tercatat.
- **Urutan middleware**: lihat [Rantai request](#rantai-request).
- **Otorisasi**: setiap `operationId` punya policy di `internal/authz/policies.go` (diperiksa saat
  start dan oleh tes). Operasi `ResHandler` wajib memanggil `authz.Require(ctx, action, resource)`
  setelah memuat resource.
- **Mutasi**: jalankan dengan `Deps.InTx` dan catat dengan `audit.Record` di transaksi yang sama.

## Perilaku HTTP

### Rantai request

`server.NewHandler` menyusun rantai berikut, dari lapisan terluar ke dalam:

1. `RequestIDTrusting`: `X-Request-Id` dari klien hanya diterima bila peer adalah proxy tepercaya
   (`TRUSTED_PROXY_CIDRS`) dan nilainya paling panjang 64 karakter dari `[A-Za-z0-9._-]`. Selain
   itu API membuat UUIDv7, sehingga klien tidak bisa memalsukan ID yang muncul di log dan audit.
2. `RecordRoute`, lalu `AccessLog`.
3. `Recover`, `APISecurityHeaders`, dan `NoStore`.
4. `BodyLimitRoutes`: batas global `HTTP_MAX_BODY_BYTES`, dengan batas yang sama besarnya dengan
   batas per operasi untuk unggahan dokumen (50 MiB) dan impor KPI (10 MiB).
5. `RequireJSONExcept` (`415`), kecuali unggahan dokumen dan impor.
6. `CrossOrigin` (`http.CrossOriginProtection`, `403 cross_origin_blocked`). Tidak ada middleware
   CORS, karena aplikasi web berada di origin yang sama.
7. `Deadline`: default `HTTP_HANDLER_TIMEOUT`, dengan tabel per route untuk dokumen, impor, dan
   dashboard.
8. Middleware sesi. Sebelum lookup, hanya request tanpa cookie yang ditolak lebih dulu oleh
   pembatas kegagalan per IP (`auth.FailureLimit`, kelas rate limit `Unauthenticated`). Request yang membawa cookie selalu di-resolve, jadi
   sesi yang sah tidak pernah ikut tertahan oleh klien lain di balik IP atau NAT yang sama. Cookie
   yang tidak sah dihitung sebagai kegagalan dan mendapat `429` setelah anggaran IP habis.
9. Rate limit, lalu penyaji SPA dan editor.
10. Router dan binding parameter hasil generate.
11. Middleware per route, dari luar ke dalam: `DocumentDeadlines`, `OperationBodyLimits`,
    pra-pemeriksaan authz, dan `RequiredMembers`.
12. Decode body strict, lalu middleware strict: konteks request, `ImportPreparse`, idempotency, dan
    guard authz.
13. Handler.

Alasan urutan di bagian dalam rantai:

- **Pra-pemeriksaan authz** memutuskan policy `ResNone`, `ResDivisionPath`, dan `ResUserPath`
  sebelum body di-decode, sehingga request terlarang tidak pernah membaca body.
- **Guard authz** gagal tertutup: operasi `ResHandler` yang selesai sukses tanpa memanggil
  `authz.Require` dijawab `500`, dan transaksi idempotency ikut di-rollback.
- **`RequiredMembers`** menjawab `422 required` untuk member JSON wajib yang tidak ada atau `null`,
  bila field hasil generate-nya bukan pointer. Tanpa middleware ini nilai tersebut di-decode
  sebagai nilai nol, mis. `value: 0` pada check-in KPI. Middleware ini memakai `io.ReadAll`, jadi
  harus berada di dalam `OperationBodyLimits`.
- **Batas body per operasi** hanya ada bila `maxLength` atau `maxItems` di skema mengizinkan body
  sah di atas 64 KiB (dihitung dengan 4 byte per karakter), atau bila kontraknya lebih ketat.
- **`ImportPreparse`** berada di luar idempotency dan hanya untuk `commitObjectiveImport`. File
  `.xlsx` dibaca dan di-parse sebelum koneksi pool atau transaksi dipegang. Request yang toh akan
  ditolak handler (body kosong, `Idempotency-Key` tidak sah, media type salah, tanpa izin tulis
  objective di divisi itu, atau file kosong atau di atas 10 MiB) diteruskan tanpa di-parse.
- **`DocumentDeadlines`** hanya berlaku untuk `PUT` dan `GET /knowledge/{knowledge_id}/document`
  serta `GET /knowledge/{knowledge_id}/document/versions/{version_id}/file`, dan berjalan setelah sesi di-resolve, sehingga hanya request terautentikasi yang mendapat
  deadline koneksi lebih panjang. Unduhan yang gagal setelah header terkirim memutus koneksi
  (`http.ErrAbortHandler`), bukan menambahkan dokumen problem ke body yang sudah setengah jalan.

### Probe

- `GET /livez` membalas `200` selama proses melayani HTTP dan tidak pernah menyentuh database.
- `GET /readyz` melakukan ping database (2 detik) dan membalas `503` dengan kode
  `database_unavailable` atau `shutting_down`.
- Saat semua koneksi pool sedang dipinjam, `/readyz` membalas `200` tanpa ping bila ping terakhir
  berhasil kurang dari 30 detik lalu (`RecentPingWindow`) atau jumlah acquire bertambah sejak probe
  sebelumnya. Pool yang sibuk tetapi bergerak tidak dianggap tidak siap.
- Keduanya berada di luar `/api/v1`, tanpa autentikasi, dan `no-store`.

### Shutdown

Saat menerima sinyal, API melakukan langkah berikut secara berurutan:

1. Readiness dimatikan: `/readyz` membalas `503`.
2. API tetap melayani request selama `SHUTDOWN_DRAIN_DELAY`.
3. `Server.Shutdown(HTTP_SHUTDOWN_TIMEOUT)` menunggu request yang sedang berjalan.
4. Pembersihan berkala sesi dan idempotency dihentikan.
5. `jobs.Stop` River berhenti dengan rapi, paling lama 10 detik. Job yang sedang berjalan
   diselesaikan.
6. Pool database ditutup.

River dijalankan dengan `context.WithoutCancel`, karena membatalkan konteks start River berarti
penghentian mendadak. Penghentian River hanya lewat `jobs.Stop` pada langkah 5.

Sinyal kedua langsung menghentikan proses.

### Pemetaan timeout

Error timeout dipetakan di `httpx.ProblemFor`, semuanya dengan `Retry-After: 1` dan tanpa teks
Postgres:

| Penyebab | Respons |
|---|---|
| `context.DeadlineExceeded` | `503 timeout` |
| SQLSTATE `57014` (statement timeout atau query dibatalkan) | `503 query_timeout`. Bukan `504`, karena API adalah server asal, bukan gateway. |
| SQLSTATE `25P03`, `25P04` (idle in transaction, transaction timeout) | `503 transaction_timeout` |
| SQLSTATE `55P03` (lock timeout), `40P01` (deadlock), `40001` (serialization failure) | `409 lock_timeout`. Bisa diulang: transaksi sudah di-rollback dan tidak ada yang diterapkan. |

`timeoutProblem` memeriksa `context.DeadlineExceeded` sebelum SQLSTATE `57014`. Saat deadline
request habis, pgx membatalkan statement, dan Postgres juga melaporkan pembatalan itu sebagai
`57014`; urutan ini membuat kasus tersebut tetap dilaporkan sebagai `503 timeout`.

Transaksi dashboard (`dashboard.Service.inTx`) memasang dua setelan lokal transaksi:

- `db.SetLocalStatementTimeout` 10 detik: di atas default 5 detik, tetapi di bawah
  `transaction_timeout` 15 detik dan deadline route dashboard 20 detik.
- `db.SetLocalJITOff`: query agregat dashboard melewati `jit_above_cost`, dan emisi JIT (puluhan
  milidetik) lebih mahal daripada penghematannya pada query interaktif yang pendek.

### Cache dan CORS

- Setiap respons `/api/v1` membawa `Cache-Control: no-store` (middleware `NoStore` sebelum routing,
  sehingga respons error pun membawanya).
- Tidak ada middleware CORS. Aplikasi web berada di origin yang sama, dan header
  `Access-Control-*` tidak pernah dikirim.
- Gambar dokumen knowledge (`getKnowledgeDocumentMedia`) adalah pengecualian dan dikirim
  `Cache-Control: private, max-age=86400`. URL-nya membawa versi dokumen (`v`, 16 karakter hex
  pertama SHA-256 dokumen, `knowledge.MediaVersion`), jadi isinya tidak pernah basi, dan gambarnya
  tetap dibatasi hak akses. Gambar versi tertentu (`getKnowledgeDocumentVersionMedia`) memakai
  header yang sama tanpa `v`, karena versi dokumen tidak pernah berubah.
- `logout` dan `logoutAll` mengirim `Clear-Site-Data: "cache"`, agar gambar yang di-cache privat itu
  tidak bisa dibuka lagi dari cache browser di perangkat bersama setelah keluar.

### Error untuk klien

- `apperr.Error` punya tiga bagian. `Detail` dikirim ke klien apa adanya, jadi tidak pernah berisi
  SQL, stack trace, atau identifier tenant lain. `Err` hanya dicatat di log. `Code` adalah
  `snake_case` stabil untuk logika klien.
- Akses ke resource tenant lain dilaporkan sebagai `apperr.ErrNotFound`, tidak pernah
  `ErrForbidden`, agar keberadaan resource tenant lain tidak terungkap.
- Error request dan parameter dari kode hasil generate tidak pernah mengirim teks decoder atau
  binder ke klien, karena teks itu memuat nama tipe Go. `apicodec.RequestBodyErrorHandler` dan
  `ParamErrorHandler` mengirim pesan tetap; penyebabnya hanya dicatat. Error handler yang tidak
  dikenal menjadi `500 internal` tanpa detail, dan penyebabnya dicatat oleh `httpx.WriteError`.
- Validator item array membangun path field dengan `apperr.Index` (mis. `tasks[1].checklist[0]`),
  sama dengan bentuk `field` di `ProblemFieldError` dan error decode.
- Request yang kliennya sudah pergi (konteks dibatalkan) dicatat di level INFO dan dijawab `499`
  tanpa body. Kasus ini bukan kegagalan server, dan `AccessLog` tidak menaikkannya ke level ERROR.

### Encoding JSON

json/v2 meng-encode `nullable.Nullable` yang tidak diisi sebagai nilai nol `T`. `httpx.MarshalOptions`
membuat nilai yang tidak diisi dan `null` sama-sama di-encode sebagai JSON `null`. Pakai opsi ini
untuk setiap respons json/v2; `apicodec.Codec`, `httpx.WriteJSON`, audit, dan idempotency sudah
memakainya.

### Rate limit

Rate limit disimpan di memori per proses, dengan jendela tetap dan paling banyak 100000 key yang
dilacak (`defaultMaxTrackedKeys`). Saat batas itu tercapai, entri kedaluwarsa dibuang lebih dulu,
lalu entri yang paling cepat kedaluwarsa (`evictSoonestExpiring`). Request tidak pernah ditolak
karena tabel penuh. Dengan beberapa instance API, kuota efektif ikut berlipat.

## Konteks request dan principal

- Nilai `reqctx` (ID request, tenant, aktor, route) hanya dipasang oleh kode server: middleware,
  resolusi sesi, dan jalur server-ke-server yang tenant dan aktornya berasal dari token atau event
  yang sudah diverifikasi atau dari baris DB (`webhook.(*run).enter`, `onboarding.actorCtx`,
  back-channel logout, dan job `reconcile` dengan ID request `reconcile-JOB_ID`). Nilai ini tidak
  pernah diambil dari identifier yang dikirim klien.
- Principal dimuat ulang dari DB di setiap request. `Principal.ArchivedDivisionIDs` ikut dimuat dan
  dibatasi 1000 id. Batas ini aman karena pemeriksaan ulang di dalam transaksi tetap menjadi
  sumber kebenaran.
- **Guard arsip di `Deps.InTx`**: setelah mutasi dan sebelum commit, divisi yang ditulis request
  itu diperiksa ulang dengan `org.RequireActiveDivisions` (`FOR KEY SHARE`), yang berbenturan
  dengan `FOR UPDATE` milik arsip dan pembatalan arsip. Arsip yang berjalan bersamaan melihat
  mutasi itu, atau membuat mutasi di-rollback dengan `409 division_archived`. Pemeriksaan ini
  menutup kasus divisi diarsipkan setelah principal dimuat.
- `GET /me` mengeluarkan divisi yang diarsipkan dari `supervised_division_ids` dan
  `member_division_ids` (`activeDivisions`), tetapi principal tetap menyimpannya. Anggota masih bisa
  membaca divisi arsip yang mereka buka; hanya aksi tulis yang dijaga arsip yang ditolak.
- Tabel instance Ecopa (`ecopa_config_integration`, `oidc_*`, `platform_audit_events`) tidak punya
  tenant. `platform_admin` dibaca ulang dari `users` di setiap request dan diperiksa lagi oleh
  service `platformadmin`. `InTx` pada handler platform hanya membawa sesi dan tidak memberi akses
  di luar tenant pemanggil.

## Audit, log, dan data pribadi

- `audit.PutText` menyimpan teks bebas hanya sebagai panjang dan SHA-256 (`KEY_bytes`,
  `KEY_sha256`), tidak pernah teksnya. Before dan after audit tidak pernah berisi body tulisan
  user; contohnya catatan check-in KPI disimpan sebagai `note_bytes` dan `note_sha256`.
- `audit.Diff` membuang data pribadi (`email`, `display_name`, `ecopa_sub`, dan `name` pada entitas
  `user`). Filter ini hanya berlaku untuk key tingkat atas.
- `audit.Event.System` mencatat event sebagai aksi sistem (`actor_type` `system`, `actor_id`
  `NULL`) walaupun ada user di konteks, mis. auto-close timer 12 jam. ID request tetap disimpan.
  `RecordMany` menolak event sistem.
- Telemetri (`reportClientError`, `recordEvent`) tidak pernah disimpan ke database, hanya dicatat
  di log setelah dibersihkan: email menjadi `[email]`, deretan 9 digit atau lebih menjadi `[number]`,
  dan query atau fragmen URL menjadi `[redacted]`. Stack dipotong (40 baris, 4000 karakter); field
  lain divalidasi panjangnya (`422`), bukan dipotong.
- `AccessLog` mencatat method, path tanpa query string, status, byte, durasi, alamat peer, dan
  route. Header dan body tidak pernah dicatat, sehingga token, cookie, dan data pribadi tidak masuk
  log.
- `logx` tidak meredaksi atribut bernama `code`, karena key itu dipakai untuk kode problem. Jangan
  mencatat authorization code OAuth dengan key `code`; pakai `authorization_code`, yang diredaksi.

## Paginasi

- Cursor tidak ditandatangani. Isinya JSON base64url berisi versi, arah, nilai sort, id, dan hash
  filter (`pagination.FilterHash`, SHA-256 tanpa kunci dari sort dan filter). Mengubah cursor hanya
  memindahkan posisi di query yang sama, yang sudah dibatasi tenant dan filter; otorisasi dan filter
  tenant tidak pernah diambil dari cursor. Hash filter yang tidak cocok, member yang tidak dikenal,
  atau versi yang salah menghasilkan `400 invalid_cursor`.
- Filter opsional baru masuk hash hanya bila diisi. Contohnya `users.Service.List` menambahkan
  `ecopa_linked` hanya bila filter itu dikirim, sehingga cursor yang dibuat sebelum filter itu ada
  tetap berlaku.
- `GetObjectiveBoundary`, lookup batas keyset daftar objective, ikut membaca baris yang sudah
  di-soft-delete. Batas yang dihapus di antara dua pemuatan halaman tetap punya posisi
  `(year, name)` yang sah. Visibilitas divisinya tetap diperiksa.
- Lookup anak di activity (`activity.maxChildren`, 1000) dibatasi di setiap lookup. Anak task dan id
  item checklist yang dihapus diurutkan `id DESC`, jadi event anak tertua yang tidak ikut. KPI
  objective dan tim divisi diurutkan `id` naik, jadi yang terbaru yang tidak ikut. Urutan by id
  membuat himpunan yang dipertahankan deterministik di antara request.

## Perilaku kontrak khusus

- **Field respons lama**: `risk` pada objective dan KPI melaporkan `not_measured` sebagai
  `on_track`, dan `actual_source` melaporkan KPI berbasis check-in sebagai `manual`, karena enum
  respons tidak bisa ditambah tanpa breaking change. Nilai lengkapnya ada di `risk_status` dan
  `actual_source_v2`.
- **PATCH KPI tanpa perubahan**: `UpdateKpi` membandingkan patch dengan nilai saat ini setelah
  memeriksa versi. Bila tidak ada yang berubah, respons `200` membawa versi dan ETag yang sama,
  tanpa penulisan dan tanpa audit. Hanya `412` yang berarti konflik.
- **Body Markdown knowledge** (`knowBody`) disimpan persis seperti yang dikirim: paling besar
  `knowledge.MaxBodyBytes` (64 KiB), UTF-8 valid, dan tanpa NUL. Server tidak men-trim, tidak
  menyanitasi, dan tidak pernah merender body itu atau mengembalikan HTML. Perenderan yang aman
  dilakukan aplikasi web.
- **Tab workspace** adalah state UI: tanpa audit dan tanpa `Idempotency-Key`. `PUT` bersifat
  idempoten dan diberi versi lewat `If-Match` (`0` sebelum penulisan pertama). Scope
  `(tenant_id, user_id)` selalu diambil dari principal sesi. Allowlist `workspaceTabRoutes` masih
  menerima beberapa route id dan key search lama (`edit` untuk project, `template`, `cursor`, dan id
  route platform Ecopa lama) agar tab yang sudah tersimpan tetap sah; klien tidak perlu
  mengirimnya. Key search teks bebas (`q`, `project_type`) tidak pernah disimpan: `PUT` menolaknya
  dengan `422 unknown_field`, dan `GET` membuangnya dari tab lama.
- **Nama referensi** (`refnames.Resolve`) hanya mengembalikan nama tampilan untuk record hidup yang
  boleh dibaca pemanggil menurut aturan `GET` record itu sendiri. Selain itu id-nya tidak muncul,
  sehingga nama tidak pernah mengungkap keberadaan record yang tidak terbaca. Nama tampilan user
  berlaku untuk seluruh tenant. Paling banyak 1000 id per jenis.

## Biner produksi tanpa login dev

`securitytest.TestProductionBinaryHasNoDevLogin` memastikan simbol query login dev
(`GlobalFindActiveUserByEmailForDevLogin`) tidak ada di biner produksi. Linker Go mempertahankan
seluruh tabel method `*q.Queries`, termasuk query khusus login dev, bila nilai `*q.Queries` bisa
dijangkau dari heap, dipakai sebagai method value, atau muncul di signature tipe fungsi. Karena itu
ikuti pola berikut:

- Callback service menerima `pgx.Tx`, bukan `*q.Queries`, lalu memanggil `q.New(tx)` sendiri.
  Contohnya `authorizeAndScope` di `activity` dan callback `inTx` di `dashboard`.
- Closure otorisasi check-in (`authorizeCheckin`) menerima baris KPI yang sudah dikunci, bukan
  `*q.Queries`.
- Struct yang hidup di heap tidak menyimpan `*q.Queries`. `webhook` membangun `q.New(r.tx)` per
  pemanggilan (`run.qs`), `knowledge` membaca gambar dokumen lewat `rangeReaderAt` di luar transaksi, dan setiap
  langkah `maintenance.Cleanup` membangun `q.New` sendiri.

## Aplikasi web dari origin yang sama

API menyajikan SPA web dari `WEB_DIST_DIR`. Untuk mengujinya di `http://localhost:8081`, lakukan
langkah berikut:

1. Bangun aplikasi web:

   ```sh
   (cd ../web && bun run build)
   ```

2. Jalankan API:

   ```sh
   make run
   ```

3. Buka `http://localhost:8081`.

Perilaku penyajian:

- `/api/*`, `/auth/*`, `/oidc/*`, `/webhooks/*`, `/livez`, dan `/readyz` tidak pernah dijawab
  dengan `index.html`. Path yang tidak dikenal atau method yang salah mendapat problem `404` atau
  `405`.
- `index.html` dan route klien dikirim dengan `no-cache` dan CSP ketat (tanpa `unsafe-inline` dan
  `unsafe-eval`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`). Kebijakan
  lengkapnya ada di `buildCSP` dalam `internal/web/web.go`.
- Aset ber-hash `/assets/*` dikirim `immutable` selama satu tahun. Aset yang tidak ada mendapat
  `404`, tidak pernah HTML.
- Route klien (deep link seperti `/tasks/…`) mendapat `index.html` hanya bila request menerima
  `text/html`, seperti browser. `curl` tanpa `-H 'Accept: text/html'` mendapat problem+json `404`.
- HSTS hanya dikirim lewat TLS atau bila proxy tepercaya mengirim `X-Forwarded-Proto: https`.
- File dibaca lewat `os.Root` pada direktori dist, sehingga OS menolak traversal dan symlink yang
  keluar dari direktori itu. `index.html` dimuat ulang bila waktu modifikasinya di disk berubah.

Untuk hot reload, pakai server dev Vite (`cd ../web && bun run dev`), yang meneruskan `/api` dan
`/editor` ke API.

## Editor Wordcraft

Dokumen knowledge adalah file `.docx` yang diedit di build web
[Wordcraft](https://github.com/storytold/wordcraft). API menyajikan rilis yang dipin dari origin
yang sama di `/editor/`, dari `WORDCRAFT_DIR` (default `.wordcraft/0.21.0`, di-gitignore, ±200 MB
dengan salinan terkompresi).

### Memasang editor

Jalankan skrip berikut sekali, dan lagi setelah versi dinaikkan:

```sh
./scripts/fetch-wordcraft.sh
```

Skrip ini mengunduh `wordcraft-web-0.21.0.zip` dan `SHA256SUMS.txt` dari rilis resmi GitHub, lalu:

- berhenti bila SHA-256 zip tidak sama dengan nilai di `SHA256SUMS.txt` dan hash yang dipin di
  skrip;
- mengekstrak ke direktori sementara yang kosong (symlink tidak diizinkan);
- menulis salinan `.br` dan `.gz` (hanya disimpan bila lebih kecil);
- memindahkan hasilnya ke tempatnya.

Brotli kualitas 11 untuk file wasm (±127 MB) butuh beberapa menit. Untuk proses yang lebih cepat
dengan file `.br` sedikit lebih besar, jalankan
`WORDCRAFT_BROTLI_QUALITY=9 ./scripts/fetch-wordcraft.sh`.

### Penyajian editor

Penyajian diatur di `internal/web/editor.go`:

- File wasm dikirim sebagai `application/wasm`.
- Setiap file editor dikirim lewat `httpx.NewProgressReader`. File wasm berukuran ±127 MB tanpa
  kompresi dan ±25 MB dalam Brotli, jadi `HTTP_WRITE_TIMEOUT` akan memutusnya di koneksi lambat;
  deadline tulis digeser selama klien terus membaca.
- `Content-Encoding` diambil dari salinan terkompresi yang dipilih berdasarkan `Accept-Encoding`
  (br, lalu gzip, lalu tanpa kompresi), dengan `Vary: Accept-Encoding`.
- File ber-hash konten dikirim `public, max-age=31536000, immutable`; `index.html` dan file lain
  `no-cache`. Dotfile dan request langsung ke `.br` atau `.gz` mendapat `404`.
- `/editor/` punya CSP sendiri (`web.EditorCSP`): `script-src 'self' 'wasm-unsafe-eval'` ditambah
  hash script modul inline di `index.html` (tanpa `unsafe-inline` untuk script),
  `style-src 'unsafe-inline'`, `blob:` dan `data:` untuk gambar, font, media, `connect-src`, dan
  worker, `frame-ancestors 'self'`, dan `X-Frame-Options: SAMEORIGIN`. Tanpa COOP dan COEP, karena
  Wordcraft tidak memakai `SharedArrayBuffer`. Bagian lain aplikasi tetap memakai CSP ketat
  (`frame-ancestors 'none'`).
- Di belakang reverse proxy, menyajikan `/editor/` langsung dari proxy lebih murah (sendfile),
  tetapi tidak wajib.

### Pertukaran dokumen

Aplikasi web memuat `/editor/?host=parent` dalam iframe dari origin yang sama dan bertukar dokumen
lewat `postMessage`:

- `wordcraft:ready` → `wordcraft:open {name, bytes}`;
- `wordcraft:save {name, saveAs, bytes}`, `wordcraft:dirty`, dan `wordcraft:failed`.

Protokol lengkapnya ada di `HOSTING.md` di direktori rilis. Aplikasi web menyimpan dokumen dengan
`PUT /api/v1/knowledge/{id}/document` (body mentah, `If-Match`). Setiap penyimpanan yang berhasil
menambah satu versi dokumen; lihat [Object storage dokumen knowledge](#object-storage-dokumen-knowledge).

### Batas unggah dan unduh

- Unggahan (`PUT /knowledge/{id}/document`) paling besar 50 MiB (`413` bila lebih). Route ini
  dikecualikan dari batas global `HTTP_MAX_BODY_BYTES` dan dari pemeriksaan JSON, dan deadline-nya 2
  menit (deadline baca dan tulis koneksi diperpanjang hanya untuk route terautentikasi ini).
- Body ditahan di memori untuk validasi dan unggah ke object storage:
  - satu unggahan sekaligus per user;
  - paling banyak 8 body diterima bersamaan;
  - paling banyak 2 body divalidasi atau ditulis bersamaan. Slot ini baru diambil setelah body
    diterima penuh, sehingga klien lambat tidak menahannya.

  Kasus terburuk ±8 × 50 MiB + 2 × 100 MiB. Pasang `GOMEMLIMIT` (mis. `1GiB`) di deployment
  sebagai pengaman.
- Unduhan (`GET …/document` dan `GET …/document/versions/{version_id}/file`) di-stream dari object
  storage lewat API (satu `GetObject`, `io.Copy`, tanpa memuat seluruh file ke memori). Versi yang
  terkini saat request dimulai dikirim sampai selesai, walaupun dokumen diganti di tengah unduhan,
  karena objek versi tidak pernah berubah. Unduhan tidak memakai slot.
- Gambar dokumen dibaca dari ZIP versi itu lewat GET Range (halaman 1 MiB), paling besar 20 MiB per
  gambar, dengan slot yang sama (2 per user, 4 total).
- Respons besar (unduhan dokumen, file editor) menggeser deadline tulis koneksi selama klien terus
  membaca (`httpx.ProgressIdle` 30 detik tanpa kemajuan, `httpx.ProgressMax` 30 menit total),
  sebagai pengganti `HTTP_WRITE_TIMEOUT`.
- Validasi dokumen longgar (`internal/docx`): ZIP harus terbaca, paling banyak 100000 entri,
  paling besar 500 MiB setelah diekstrak menurut deklarasinya, dan tidak ada deklarasi DTD atau
  entity di bagian XML mana pun. Bila ekstraksi teks gagal, dokumen tetap disimpan dengan
  `extraction_status: failed`.
- Ekstraksi membaca setiap bagian XML secara streaming dengan state terbatas: bagian struktural
  (relationships, content types, styles, numbering) di atas 8 MiB diabaikan, nesting elemen paling
  dalam 256, dan paling banyak 10 juta token. Memori ekstraksi tidak bertambah seiring jumlah
  elemen XML.

## Object storage dokumen knowledge

Byte dokumen knowledge (`.docx`/`.docm`) disimpan di object storage lewat API S3, bukan di
PostgreSQL. Di development dipakai SeaweedFS dari `compose.yaml`; di produksi endpoint S3 apa pun
yang mendukung path-style addressing.

### Menjalankan SeaweedFS

```sh
docker compose up -d seaweedfs
docker compose ps seaweedfs
```

- Image dipin dengan tag dan digest (`chrislusf/seaweedfs:4.57@sha256:…`) dan dijalankan sebagai
  `weed server -s3`. Data disimpan di volume bernama `palemo_v2_seaweedfs`.
- Hanya port S3 yang dipublikasikan, dan hanya di `127.0.0.1:58333`. Master, volume, dan filer
  tetap di jaringan compose.
- Identitas S3 dibuat dari `PALEMO_OBJECT_STORE_ACCESS_KEY`, `PALEMO_OBJECT_STORE_SECRET_KEY`, dan
  `PALEMO_OBJECT_STORE_BUCKET` di `.env` (compose membacanya otomatis), jadi API dan SeaweedFS
  memakai satu sumber. Identitas itu hanya punya hak `Admin`, `Read`, `Write`, dan `List` pada
  bucket tersebut. Akses anonim ditolak dan bucket tidak publik.
- Setelah mengubah kredensial di `.env`, buat ulang containernya:
  `docker compose up -d --force-recreate seaweedfs`.
- API memeriksa bucket saat start dan membuatnya bila belum ada
  (`PALEMO_OBJECT_STORE_CREATE_BUCKET`). Bila bucket tidak ada dan tidak boleh dibuat, atau
  identitas ditolak, API berhenti dengan pesan `object store: …`. Bila SeaweedFS tidak bisa
  dihubungi, API tetap start dengan peringatan, permintaan dokumen knowledge gagal (`500`), dan
  pemeriksaan bucket diulang setiap 30 detik sampai berhasil.

### Kunci objek dan versi

- Setiap penyimpanan dokumen (`putKnowledgeDocument`) dan setiap pemulihan
  (`restoreKnowledgeDocumentVersion`) membuat satu baris `knowledge_document_versions` dan satu
  objek baru dengan kunci `tenants/{tenant_id}/knowledge/{item_id}/versions/{version_id}`.
  `version_id` adalah UUIDv7 yang dibuat API sebelum unggah. Kunci tidak memuat data pengguna, dan
  objek tidak pernah ditimpa.
- File hanya bisa dibaca lewat API, dengan otorisasi dan RLS yang sama dengan detail knowledge.
  API tidak memberi presigned URL ke browser.
- Urutan simpan: validasi dan ekstraksi → unggah objek → transaksi (kunci item, `If-Match`, sisipkan
  versi, ganti pointer `knowledge_documents.current_version_id`, teks pencarian, audit). Bila
  transaksi gagal sebelum `COMMIT`, API menghapus objek yang baru diunggah (best effort). Bila
  galat terjadi saat `COMMIT` (hasilnya tidak pasti), objek dibiarkan; pembersih objek yatim
  menghapusnya nanti hanya bila baris versinya memang tidak ada. Pemulihan menyalin objek di sisi
  server (`CopyObject`) di dalam transaksi idempotensi.
- Setiap objek yang ditulis API atau CLI pemindahan diberi metadata `x-amz-meta-palemo-owner` berisi
  identitas database (`system_identifier` cluster dan OID database). Salinan database (mis.
  `CREATE DATABASE … TEMPLATE`, atau restore ke cluster lain) mendapat identitas berbeda.
- Unduhan dibuka dalam batas deadline handler (paling lama 10 detik untuk `HEAD`/`GET` awal; galat
  `503 timeout` bila lewat). Setelah objek terbuka, isi distream sampai selesai walau melewati
  deadline handler.
- Galat S3 tidak pernah dikirim ke klien (`500` generik) dan dicatat tanpa kunci atau secret.
- Klien: `minio-go` v7, path-style, SigV4, timeout dial 5 detik, timeout header respons 30 detik,
  timeout per operasi 30 detik (unggah 3 menit), dan paling banyak 3 percobaan ulang.

### Pembersih objek yatim

Job River `knowledge_document_orphan_cleanup` berjalan setiap jam (dan saat start) bila
`PALEMO_JOBS=on` dan `PALEMO_OBJECT_STORE_ORPHAN_CLEANUP=on`:

- Membaca daftar objek di prefix `tenants/` secara bertahap (paling banyak 10 halaman × 1000 kunci
  dan 1000 penghapusan per run; posisi daftar diingat di proses).
- Menghapus objek yang lebih tua dari 2 jam (`knowledge.OrphanMinAge`, termasuk margin selisih jam
  server S3) yang tidak punya baris versi di database ini, termasuk objek item yang dihapus permanen
  (baris versinya ikut terhapus lewat cascade). Soft delete knowledge tidak menghapus objek.
- Kunci dengan format lain dan objek milik tenant yang tidak ada di database ini tidak disentuh.
- Sebelum menghapus, job membaca metadata pemilik objek (`HEAD`). Objek tanpa tanda pemilik atau
  dengan pemilik lain (salinan database yang berbagi bucket, atau dokumen yang dipindahkan sebelum
  tanda ini ada) tidak pernah dihapus dan dihitung sebagai `foreign` di log. Akibatnya objek yatim
  milik salinan database tetap tinggal di bucket; beri salinan itu prefix sendiri
  (`PALEMO_OBJECT_STORE_PREFIX`) bila objeknya perlu dibersihkan terpisah.
- Bila database dipindahkan dengan dump/restore, identitasnya berubah dan objek lama tidak lagi
  dibersihkan oleh job (aman, tetapi bisa menyisakan objek yatim).

### Memindahkan dokumen lama dari PostgreSQL

Dokumen yang tersimpan sebelum migrasi `000036` masih berada di kolom `knowledge_documents.content`.
Pindahkan sekali dengan CLI berikut (koneksi owner `PALEMO_DB_OWNER_URL` atau `MIGRATE_DATABASE_URL`,
konteks tenant diatur per tenant):

```sh
go build -o bin/palemo-api ./cmd/api
set -a; . ./.env; set +a
bin/palemo-api knowledge migrate-documents --dry-run
bin/palemo-api knowledge migrate-documents
bin/palemo-api knowledge verify-documents
```

- `migrate-documents` mengunggah setiap dokumen yang belum punya versi dengan SHA-256 yang sama,
  membaca objeknya kembali dan membandingkan SHA-256, lalu menyisipkan versi (nomor berikutnya,
  penulis dan waktu dari baris lama) dan mengisi pointer. Perintah ini idempoten: run berikutnya
  memindahkan `0`.
- Keluarannya berisi `documents_before`/`documents_after`, `versions_before`/`versions_after`,
  `candidates`, `moved`, `superseded`, `skipped`, `failed`, dan `unmigrated_after`. Exit code `1`
  bila ada yang gagal atau `unmigrated_after` lebih dari `0`.
- `verify-documents` membaca setiap objek versi dan membandingkan SHA-256 dengan baris versinya
  (`mismatched` dan `missing` harus `0`).
- Pada skema `000037` (kolom `content` sudah dihapus), `migrate-documents` melaporkan `0` tanpa error.
- Urutan aman dan perilaku migrasi skema ada di [README database](db/README.md#dokumen-knowledge-di-object-storage).

## Kode yang dihasilkan

| Sumber | Konfigurasi | Output | Target |
|---|---|---|---|
| `db/migrations` + `db/queries/*.sql` | `sqlc.yaml` | `internal/platform/db/q` | `sqlc-generate`, `sqlc-vet`, `sqlc-diff` |
| `openapi.yaml` | `oapi-codegen.yaml` | `internal/api/gen/api.gen.go` | `openapi-generate`, `openapi-diff`, `openapi-validate` |

Jangan mengubah file hasil generate. golangci-lint melewatinya (`exclusions.generated: strict`).

### Aturan tenant sqlc

`sqlc vet` berjalan offline dan melihat SQL yang sudah ditulis ulang (`SELECT *` diekspansi,
komentar `--` dibuang), sehingga aturannya berpatokan pada klausa WHERE:

- `tenant-where`: predikat WHERE pertama wajib `tenant_id = $n`, atau INSERT yang mencantumkan
  `tenant_id`. Untuk tabel `tenants`: `FROM tenants WHERE id = $n` atau
  `UPDATE tenants … WHERE id = $n`.
- `tenant-no-or`: tidak ada `OR` di query tenant, karena prioritas operator bisa melewati predikat
  tenant. Pakai `IN`/`ANY`, perbandingan baris, atau query terpisah.
- `no-block-comment`: tidak ada `/* */`, karena komentar itu tetap ada setelah penulisan ulang dan
  bisa memalsukan aturan.
- Pengecualian: query bernama `Global*` adalah query pra-tenant atau lintas tenant yang direview
  satu per satu (`sqlc.yaml`), karena melewati aturan `tenant-where` dan `tenant-no-or`. Contohnya
  lookup sesi, SSO, webhook, dan platform Ecopa, job pemeliharaan, audit platform, dan
  `GlobalFindActiveUserByEmailForDevLogin`. Untuk melihat daftarnya, jalankan
  `grep -h '^-- name: Global' db/queries/*.sql`.

Aturan ini heuristik teks: join, subquery, dan `INSERT … SELECT` tidak dianalisis. RLS adalah
lapisan kedua yang menangkap yang lolos.

### oapi-codegen

- Output: model, `std-http-server`, dan `strict-server`, dengan `nullable-type: true` untuk
  membedakan field PATCH yang tidak dikirim dari `null`. `format: uuid` dipetakan ke `uuid.UUID`
  stdlib.
- Handler strict hasil generate men-decode body lewat codec runtime oapi-codegen.
  `server.NewHandler` memasang `apicodec.Codec` (`encoding/json/v2` + `RejectUnknownMembers`),
  sehingga member yang tidak dikenal, beda huruf besar-kecil, duplikat, atau berlebih di akhir
  ditolak. Error body dan parameter dipetakan ke problem+json (`invalid_parameter`, dan
  `428 precondition_required` untuk `If-Match` yang tidak ada).
- Respons di-encode dengan `httpx.MarshalOptions` (`marshalNullable`): field
  `nullable.Nullable` yang tidak diisi atau null di-encode sebagai `null` (dihilangkan bila bertag
  `omitempty`), tidak pernah sebagai nilai nol seperti `""`.

## Toolchain dan versi yang dipin

| Item | Versi | Cara |
|---|---|---|
| Go | `go 1.27`, `toolchain go1.27.5` | `go.mod` (`GOTOOLCHAIN=auto` mengunduhnya) |
| pgx | `github.com/jackc/pgx/v5 v5.13.0` | `go.mod` (minimal v5.12.0 untuk perbaikan keamanan) |
| sqlc | `v1.31.1` | `tools.mod` → `go tool -modfile=tools.mod sqlc` |
| oapi-codegen | `v2.9.0` | `tools.mod` → `go tool -modfile=tools.mod oapi-codegen` |
| CLI golang-migrate | `v4.20.1` | `tools.mod`; dibangun `make tools` ke `.bin/migrate` dengan tag `postgres pgx5` |
| staticcheck | `v0.8.2` (2026.2.2) | `tools.mod` → `make staticcheck` |
| govulncheck | `v1.11.0` | `tools.mod` → `make vuln` |
| kin-openapi | `v0.154.0` | `tools.mod` → `make openapi-validate` |
| golangci-lint | `v2.16.0` | binary rilis di `.bin/`, SHA-256 diverifikasi (`scripts/install-golangci-lint.sh`) |
| vacuum | `v0.43.0` | `tools.mod` → `make openapi-lint` (build pertama ±1 menit, lalu di-cache) |
| oasdiff | `v1.43.0` | `tools.mod` → `make openapi-breaking` |

Dependensi tool dipisahkan ke `tools.mod`, karena sqlc saja menarik ±200 modul (SDK cloud, gRPC,
runtime wasm) yang tidak boleh masuk `go.mod` dan `go.sum` aplikasi:

- Jalankan tool dengan `go tool -modfile=tools.mod NAMA_TOOL`.
- Tambah atau naikkan tool dengan `go get -modfile=tools.mod -tool PAKET@VERSI`.
- `govulncheck ./...` tetap memindai modul aplikasi (`go.mod`), bukan tool.

CLI migrate memilih driver database lewat build tag, yang tidak bisa diteruskan `go tool`. Karena
itu `make tools` membangunnya dari versi di `tools.mod`
(`go build -modfile=tools.mod -tags 'postgres pgx5' …`). URL `postgres://` memakai driver
`postgres`; URL `pgx5://` memakai pgx. golangci-lint dipasang sebagai binary karena upstream tidak
mendukung pemasangan lewat `go install` atau `go tool`.

## Pengecualian kontrak

Bagian berikut menjelaskan perilaku server yang belum tercermin penuh di skema OpenAPI, karena
perubahan skemanya termasuk breaking change. Keduanya dipindahkan ke skema pada jendela breaking
change berikutnya.

### `mission_id` wajib saat membuat objective

`objectives.mission_id` wajib (migrasi `000024`), tetapi `ObjectiveCreate.mission_id` tidak
dicantumkan di `required` agar perubahan tetap aditif bagi `oasdiff breaking`. Server
menegakkannya: bila tidak ada, server membalas `422` pada field `mission_id` dengan kode `required`,
atau `division_has_no_missions` bila divisi belum punya misi aktif. Klien wajib selalu
mengirimnya.

`divisions.mission` (teks bebas) dibekukan oleh `000024` dan dihapus oleh `000025`. Saat deploy
bergulir, terapkan `000025` hanya setelah tidak ada binary versi sebelum `000024` yang masih
berjalan. `make migrate-up` selalu menerapkan semua migrasi yang tertunda, jadi pada deploy seperti
itu jalankan dulu `.bin/migrate -path db/migrations -database "$MIGRATE_DATABASE_URL" goto 24`
(binary dari `make tools`), lalu `make migrate-up` setelah semua instance diperbarui. Di lingkungan
dev, jalankan `make migrate-up` sekali. `Division.mission`
(deprecated) disusun dari `division_missions`. Down migration `000025` menambahkan kembali kolom itu
dan mengisinya dari misi aktif yang digabung dengan baris baru.

### `If-Match` pada hapus

PATCH dan PUT mewajibkan `If-Match` (`428` bila tidak ada). Hapus adalah pengecualian:

- Hanya `deleteKnowledge` yang mewajibkannya.
- `deleteObjective`, `deleteKpi`, `deleteProjectTemplate`, `deleteProject`, `deleteTask`,
  `deleteChecklistItem`, dan aksi `submitTask` memakai `IfMatchOptional`: `412` bila dikirim dan
  basi, diterima bila tidak dikirim.

Klien web wajib selalu mengirim `If-Match` pada request ini. Otorisasi tetap ditegakkan dalam kedua
kasus.

## Ecopa SSO lokal dengan Keycloak

Keycloak 26.8.2 menggantikan Ecopa untuk uji SSO manual dan back-channel logout sungguhan, khusus
development. Latar belakangnya ada di [Integrasi Ecopa](ECOPA.md), bagian "Pengujian dengan IdP
OIDC lokal".

- Compose-nya terpisah dari `compose.yaml` (Postgres): project `palemo_v2_idp`, port
  `127.0.0.1:8180`.
- Semua rahasia di sini hanya untuk development dan dibangkitkan acak oleh `deploy/idp/setup.sh` ke
  `deploy/idp/.env` (di-gitignore, mode 600).
- Realm tidak memuat rahasia: `realm-palemo.json` memakai placeholder
  `${PALEMO_IDP_CLIENT_SECRET}` dan `${PALEMO_IDP_USER_PASSWORD}` yang diisi saat
  `--import-realm`.

### Isi realm `palemo-dev`

- Client confidential `http://localhost:8081`. `client_id` sengaja sama dengan
  `PALEMO_PUBLIC_ORIGIN`: logout token Keycloak selalu ber-`aud` = `client_id` (mapper audience
  hanya berlaku untuk ID token dan access token), jadi hanya dengan cara ini kedua token ber-`aud`
  = origin seperti Ecopa.
- Standard flow, `client_secret_post` diterima, redirect `http://localhost:8081/auth/ecopa/callback`,
  dan PKCE opsional.
- Back-channel logout `http://host.docker.internal:8081/oidc/backchannel-logout`, dengan
  *session required* dimatikan (logout token hanya berisi `sub`, seperti Ecopa).
- Mapper: audience tetap `http://localhost:8081` (Add to ID token), `organization` = `{id, slug,
  name}` dari atribut user `org_id`, `org_slug`, `org_name`, `platform_admin` (boolean), dan
  `app_role`.
- User uji memakai password `PALEMO_IDP_USER_PASSWORD` dari `deploy/idp/.env` dan email
  `USERNAME@palemo.test`. `sub` Keycloak adalah id user tetap di realm (mis.
  `00000000-0000-4000-8000-0000000000b1` untuk `owner-b`).

Login Ecopa punya tiga kasus onboarding:

| Kasus | Keadaan | Hasil |
|---|---|---|
| 1 | Organisasi sudah terhubung ke tenant. | User masuk; barisnya dibuat atau diperbarui. Tenant yang dibuat sebelum Ecopa aktif ("tenant lama") ditautkan sekali ke organisasi lewat CLI `ecopa link-tenant`. |
| 2 | Organisasi belum punya tenant, dan user adalah pemilik organisasi (`app_role = admin`). | User diarahkan ke wizard `/onboarding/workspace` untuk membuat tenant. |
| 3 | Organisasi belum punya tenant, dan user anggota biasa. | Login ditolak dengan `workspace_not_ready`. |

| Username | Organisasi | `platform_admin` | `app_role` | Dipakai untuk |
|---|---|---|---|---|
| `platform-owner` | `1` Organisasi Default | true | admin | Kasus 1: tenant lama ditautkan ke organisasi default. |
| `owner-b` | `1002` PT Bumi | false | admin | Kasus 2: wizard workspace. |
| `member-b` | `1002` PT Bumi | false | user | Kasus 3, lalu kasus 1 setelah workspace dibuat. |
| `member-c` | `1003` PT Cakra (tanpa tenant) | false | user | Kasus 3 (`workspace_not_ready`). |
| `no-org` | `null` | false | user | `ecopa_no_organization`. |

### Menyiapkan Keycloak dan API

Jalankan langkah berikut dari `v2/api`:

1. Bangkitkan rahasia dev sekali. Skrip ini tidak menimpa `deploy/idp/.env` yang sudah ada:

   ```sh
   ./deploy/idp/setup.sh
   ```

2. Jalankan Keycloak dan tunggu sampai healthy (±30 detik):

   ```sh
   docker compose -f deploy/idp/compose.yaml up -d
   ```

3. Periksa discovery:

   ```sh
   curl -s http://localhost:8180/realms/palemo-dev/.well-known/openid-configuration | head -c 200
   ```

4. Di `.env` API (development saja), pasang `APP_ENV=development`,
   `PALEMO_PUBLIC_ORIGIN=http://localhost:8081`, `PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true`, dan
   `PALEMO_OIDC_PKCE=auto`.

5. Tambahkan kunci rahasia dev:

   ```sh
   echo "PALEMO_SECRET_KEYS=dev1:$(openssl rand -base64 32)" >> .env
   ```

6. Siapkan database:

   ```sh
   make db-up migrate-up seed-dev
   ```

7. Konfigurasikan integrasi tanpa alur registrasi, karena Keycloak tidak punya API registrasi
   Ecopa. Client secret dibaca dari stdin, dan perintah ini hanya ada di `APP_ENV=development`:

   ```sh
   ( set -a; . ./.env; . ./deploy/idp/.env; set +a
     printf '%s' "$PALEMO_IDP_CLIENT_SECRET" | go run ./cmd/api ecopa dev-configure \
       --ecopa-url http://localhost:8180/realms/palemo-dev --client-id http://localhost:8081 )
   ```

8. Untuk kasus 1, tautkan tenant seed "Palemo Dev" ke organisasi default Ecopa (id `1`). Lakukan
   sekali saja:

   ```sh
   ( set -a; . ./.env; set +a
     TENANT_ID=$(docker exec palemo_v2_postgres psql -U postgres -d palemo_v2 -Atc \
       "select id from tenants where name = 'Palemo Dev'")
     go run ./cmd/api ecopa link-tenant --tenant-id "$TENANT_ID" --organization-id 1
     go run ./cmd/api ecopa status )
   ```

9. Jalankan API di `127.0.0.1:8081` dengan `make run`. Origin harus persis
   `http://localhost:8081`.

### Menguji login

Buka `http://localhost:8081/auth/ecopa/redirect?return_to=/`, atau pilih **Masuk dengan Ecopa** di
aplikasi web. Masuk di halaman Keycloak dengan user dari tabel, lalu periksa `GET /api/v1/me`.
Pakai jendela privat per user, atau keluar dari Keycloak di antara percobaan, karena Keycloak
mengingat sesi SSO-nya.

Hasil yang diharapkan:

- `platform-owner` masuk ke tenant "Palemo Dev" (kasus 1). User baru dibuat sebagai `admin`
  (Platform Owner di tenant organisasinya sendiri), dan `me.platform_admin = true`.
- `member-b` sebelum workspace ada diarahkan ke `/login?error=workspace_not_ready` (kasus 3, tanpa
  wizard). `member-c` mendapat hasil yang sama. `no-org` diarahkan ke
  `/login?error=ecopa_no_organization`.
- `owner-b` diarahkan ke `/onboarding/workspace` (kasus 2). Membuat workspace
  (`POST /api/v1/auth/ecopa/onboarding/workspace`) menghasilkan tenant baru yang tertaut ke
  organisasi `1002`, dengan `owner-b` sebagai `admin`.
- `member-b` setelah itu langsung masuk ke tenant PT Bumi sebagai `staff` (kasus 1). User tidak
  pernah bisa memilih atau melihat tenant lain.

### Menguji back-channel logout

Keycloak memanggil API di host lewat `host.docker.internal:8081`. Picu logout dengan salah satu
cara berikut:

- Di admin console `http://localhost:8180/admin` (user `admin`, password
  `KC_BOOTSTRAP_ADMIN_PASSWORD`), buka realm `palemo-dev` › **Users**, pilih user, buka tab
  **Sessions**, lalu pilih **Sign out**. Alternatifnya, pilih **Sign out all active sessions** di
  halaman **Sessions**.
- Untuk logout yang dimulai aplikasi, buka `ecopa_logout_url` dari `GET /api/v1/auth/config`
  (`…/realms/palemo-dev/protocol/openid-connect/logout`) lalu konfirmasi.

Keycloak mengirim satu `logout_token` (form, RS256, `sub` tanpa `sid`, `aud` = origin) per sesi
Keycloak user itu. API membalas `200 {"status":"logged_out"}`, dan request berikutnya dengan cookie
Palemo lama mendapat `401`.

### Menguji PKCE

Dengan `PALEMO_OIDC_PKCE=auto`, API mengirim `code_challenge` (S256) karena discovery Keycloak
mengiklankannya. Dengan `PALEMO_OIDC_PKCE=off` (restart API), API tidak memakai PKCE, persis seperti
Ecopa, dan login tetap berhasil karena client tidak mewajibkannya. Periksa parameternya di URL
redirect ke Keycloak.

### Memakai origin lain

Realm hanya memuat client `http://localhost:8081`. Untuk origin lain (mis. bila port 8081 sedang
dipakai), lakukan langkah berikut:

1. Klon client itu lewat admin API, atau lewat admin console › **Clients** › **Import**.
2. Ganti `client_id`, redirect URI, mapper audience, dan `backchannel.logout.url`
   (`http://host.docker.internal:PORT/oidc/backchannel-logout`) dengan origin baru.
3. Jalankan langkah 7 di [Menyiapkan Keycloak dan API](#menyiapkan-keycloak-dan-api) dengan
   `--client-id` origin itu.
4. Jalankan API dengan `PALEMO_PUBLIC_ORIGIN` dan `HTTP_ADDR` yang sesuai.

Client tambahan hilang saat Keycloak dihentikan dengan `down`, karena realm diimpor ulang.

### Menghentikan Keycloak dan merotasi rahasia

- Hentikan dengan `docker compose -f deploy/idp/compose.yaml down` (tanpa volume). Realm diimpor
  ulang saat `up`; sesi dan perubahan di admin console hilang.

Untuk merotasi rahasia, ikuti langkah berikut:

1. Hapus `deploy/idp/.env`.
2. Jalankan `deploy/idp/setup.sh`.
3. Hentikan Keycloak dengan `down`.
4. Jalankan lagi dengan `up`.
5. Ulangi langkah 7 di [Menyiapkan Keycloak dan API](#menyiapkan-keycloak-dan-api).


### Perbedaan Keycloak dari Ecopa

Fake Ecopa `internal/ecopa/ecopatest` menanggung perilaku Ecopa di tes otomatis. Keycloak berbeda
dalam hal berikut:

- Issuer Keycloak berupa URL; issuer Ecopa `"ecopa"`.
- ID token Keycloak berisi `sid` dan `azp`.
- Logout token Keycloak ber-header `typ: Logout`.
- Discovery Keycloak mengiklankan PKCE dan banyak metode autentikasi.
- Keycloak tidak punya API registrasi, webhook HMAC, maupun API akses
  (`/api/apps/{slug}/accesses`).
- `ecopa_profile_url` (`{ecopa_url}/profile/edit`) tidak ada di Keycloak. Halaman akun Keycloak
  ada di `…/realms/palemo-dev/account`.

## Pemecahan masalah

Bagian berikut menjelaskan gejala yang umum dan penyebabnya.

### Cookie lokal untuk Safari dan WebKit

Safari dan WebKit tidak menyimpan cookie `Secure`, termasuk cookie berawalan `__Host-`, di
`http://localhost`, walaupun halamannya secure context. Akibatnya cookie binding OIDC
`__Host-palemo_oidc` tidak kembali (callback diarahkan ke
`/login?error=ecopa_state_invalid`) dan cookie sesi `__Host-palemo_session` tidak bertahan.

Untuk itu API punya mode cookie lokal yang tidak aman. Mode ini aktif otomatis hanya bila
`APP_ENV=development` dan `PALEMO_PUBLIC_ORIGIN` berskema `http` (yang membutuhkan
`PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true`, ditolak di luar development).

- Nama cookie menjadi `palemo_session_dev`, `palemo_oidc_dev`, dan `palemo_onboarding_dev`, tanpa
  `Secure`. `HttpOnly`, `SameSite=Lax`, `Path=/`, dan tanpa `Domain` tetap berlaku.
- API mencatat WARN `local insecure cookie mode` saat start.
- Nama dan atribut cookie ditetapkan di satu tempat: `internal/platform/cookies`, dari
  `config.Config.LocalInsecureCookies`.

Produksi dan test tidak terpengaruh: selalu `__Host-…` + `Secure`, dan origin `http` tetap ditolak
konfigurasi. Development lewat `https`, atau tanpa `PALEMO_PUBLIC_ORIGIN`, juga tetap memakai
`__Host-`.

### Migrasi berhenti dengan status dirty

Ikuti prosedur di [README database](db/README.md#migrasi-gagal-dan-database-berstatus-dirty).
`CREATE INDEX CONCURRENTLY` wajib berada di file migrasi sendiri.

### `curl` ke deep link SPA mendapat `404`

Route klien hanya mendapat `index.html` bila request menerima `text/html`. Tambahkan
`-H 'Accept: text/html'`.

### `/editor/` membalas `404`

Direktori `WORDCRAFT_DIR` tidak ada. Jalankan `./scripts/fetch-wordcraft.sh`.
