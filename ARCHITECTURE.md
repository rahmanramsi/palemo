# Arsitektur Palemo

Dokumen ini memetakan kode Palemo: bagian mana melakukan apa, batas antar lapisan, dan aturan
yang tidak boleh dilanggar. Isinya hanya hal yang jarang berubah. Nama file dan tipe disebut tanpa
tautan; cari dengan pencarian simbol di editor.

## Gambaran umum

Palemo melayani banyak organisasi (tenant) dari satu instalasi. Setiap organisasi Ecopa
terhubung ke satu tenant Palemo, dan user masuk lewat Ecopa (OIDC).

Satu biner Go (`apps/api/`) menyajikan dua hal dari satu origin:

- API JSON di `/api/v1`, sesuai kontrak `apps/api/openapi.yaml`;
- aplikasi web React (`apps/web/`) hasil build.

Data disimpan di PostgreSQL 18 dengan Row-Level Security. Byte dokumen Knowledge disimpan di object
storage yang kompatibel dengan S3 (SeaweedFS di lingkungan lokal).

Suite `journeys/` menjalankan aplikasi yang sama dari browser untuk setiap role dan merekam
hasilnya.

## API (`apps/api/`)

API Go menyajikan kontrak `apps/api/openapi.yaml` dan aplikasi web dari satu biner dan satu origin. Folder di bawah ini relatif terhadap `apps/api/`.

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
  middleware/               RequestID, AccessLog, Recover, SecurityHeaders, BodyLimit, CrossOrigin, …
  reqctx/                   nilai konteks per request
  cookies/                  nama dan atribut cookie (termasuk mode cookie lokal)
internal/web/               penyaji SPA (web.go)
api-contract/               ruleset vacuum dan baseline oasdiff (openapi.baseline.yaml)
db/                         migrasi dan query sqlc (apps/api/db/README.md)
deploy/                     postgres/ (setelan role) dan idp/ (Keycloak dev)
scripts/                    install-golangci-lint.sh
```

Batas lapisan: handler di `internal/api/handlers` memanggil service, service memakai `internal/platform/db`
dan query sqlc di `internal/platform/db/q`. File di `internal/api/gen` dan `internal/platform/db/q` adalah
hasil generate dan tidak diubah manual.

### Rantai request

`server.NewHandler` di `internal/server` menyusun rantai dari luar ke dalam: ID request (`X-Request-Id`
hanya dipercaya dari proxy tepercaya), log akses, recover dan header keamanan, batas body, wajib JSON,
`http.CrossOriginProtection`, deadline, resolusi sesi dengan pembatas kegagalan per IP, rate limit dan
penyaji SPA, router hasil generate, middleware per route (deadline dokumen, batas body per operasi,
pra-pemeriksaan authz, member wajib), decode strict, konteks request, idempotency, guard authz, lalu
handler. Tidak ada middleware CORS. Rincian dan alasan urutannya ada di
[Perilaku HTTP API](docs/reference/api-http-behavior.md#rantai-request).

### Invariant API

- **Tenant dari sesi.** Tenant dan aktor selalu diambil dari sesi, tidak pernah dari identifier yang
  dikirim klien. Nilai `reqctx` hanya dipasang oleh kode server.
- **Transaksi tenant dan RLS.** Setiap baca dan tulis data tenant berjalan di `db.InTenantTx`. API
  terhubung sebagai `palemo_app` (`NOBYPASSRLS`), dan setiap tabel tenant punya RLS yang dipaksa.
- **Tidak membocorkan keberadaan.** Resource tenant lain dijawab `404`, tidak pernah `403`.
- **Principal segar.** Principal dimuat ulang dari DB di setiap request. Pemeriksaan ulang di dalam
  transaksi (mis. guard arsip divisi di `Deps.InTx`) tetap menjadi sumber kebenaran.
- **Otorisasi di backend.** Setiap `operationId` punya policy di `internal/authz/policies.go`. Operasi
  `ResHandler` yang sukses tanpa memanggil `authz.Require` dijawab `500`.
- **Audit dalam transaksi yang sama.** Mutasi dijalankan dengan `Deps.InTx` dan dicatat dengan
  `audit.Record` di transaksi yang sama. Audit menyimpan teks bebas user hanya
  sebagai panjang dan SHA-256, dan membuang key data pribadi tingkat atas.
- **Log tanpa rahasia.** Header dan body tidak pernah dicatat. Telemetri klien tidak disimpan ke database.
- **Tanpa login dev di biner produksi.** Login dev hanya ada di build dengan tag `devlogin` dan hanya aktif
  bila `APP_ENV=development`. `securitytest.TestProductionBinaryHasNoDevLogin` menjaga biner produksi.
  Fungsi database untuk login dev juga tidak ada di migrasi; hanya seed development yang memasangnya. API
  dengan `APP_ENV=production` menolak mulai bila fungsi itu ditemukan di database.

Penjelasan lengkap ada di [Model keamanan tenant](docs/explanation/tenant-security-model.md) dan
[Deploy biner tunggal](docs/how-to/deploy-single-binary.md).

### Isolasi tenant di database

Setiap tabel tenant memakai `ENABLE` + `FORCE ROW LEVEL SECURITY` dengan policy `tenant_isolation`,
sehingga role owner `palemo_owner` pun tunduk pada isolasi tenant. Aplikasi terhubung sebagai
`palemo_app` (non-owner, `NOBYPASSRLS`) dan memasang tenant per transaksi dengan
`set_config('app.tenant_id', $1, true)`. Tanpa setting itu, `app_current_tenant_id()` bernilai NULL,
query tidak mengembalikan baris, dan setiap penulisan ditolak. Foreign key komposit
`(tenant_id, parent_id)` menolak relasi lintas tenant walaupun pemeriksaan FK melewati RLS.
Pengecualian (`sessions` dan fungsi `SECURITY DEFINER`) tercatat di
[Konvensi database](docs/reference/db-conventions.md).

### Data append-only

`audit_events` hanya bisa ditambah: `palemo_app` hanya punya SELECT dan INSERT, dan trigger
`forbid_mutation()` menolak UPDATE, DELETE, dan TRUNCATE untuk semua role, termasuk owner.
Satu-satunya jalan DELETE adalah fungsi definer `audit_purge_expired` sesuai masa retensi
Organisasi. `reviews` tidak bisa dihapus. Keputusan review tidak bisa diubah, kecuali diurungkan oleh pembuat
keputusan dalam 60 detik selama task belum berubah.
Versi dokumen Knowledge (`knowledge_document_versions`) dan objeknya di object storage juga tidak
pernah ditimpa.

## Aplikasi web (`apps/web/`)

`apps/web/` adalah SPA React yang dibangun dengan Vite dan dijalankan dengan Bun. API menyajikan hasil
build dari origin yang sama dengan API. Klien API dibuat oleh Orval dari `apps/api/openapi.yaml`.

```
src/
  main.tsx              entry point: konfigurasi Zod, pelapor error, router
  app/                  shell aplikasi: router, sesi, preferensi, navigasi, halaman error
  api/                  klien API (client.ts), pesan problem, dan kode hasil Orval (generated/)
  components/ui/        primitif shadcn/ui (Base UI). Hanya folder ini yang boleh memakai elemen form asli
  shared/               pola bersama lintas fitur; lihat src/shared/README.md
  features/<area>/      satu folder per area: audit, dashboard, ecopa, knowledge, my-work,
                        objective-import, objectives, org, projects, reviews, settings, tasks,
                        time-tracking, users
  routes/               definisi route TanStack Router (routeTree.gen.ts dibuat otomatis)
  locales/{en,id}/      katalog Lingui
  styles/               token warna terang/gelap, tema, gaya dasar
public/theme-init.js    script pertama di <head>: memasang tema dan bahasa sebelum render
scripts/                skrip pemeriksaan (check-problem-codes.ts)
```

Batas di dalam web:

- `components/ui/` adalah satu-satunya tempat elemen form asli. Fitur memakai komponen dari
  `components/ui/` dan `shared/`.
- `shared/` tidak berisi logika bisnis.
- Shell tidak mengimpor `index.ts` sebuah fitur, karena Rolldown menarik semua modul yang terjangkau
  dari barrel itu ke bundle awal. Shell mengimpor modul kecil seperti `features/time-tracking/shell`.
- `api/generated/` adalah hasil Orval dan tidak diubah dengan tangan. Setiap request melewati
  mutator `apiFetch` di `api/client.ts`.
- Dialog, sheet, kalender, dan Markdown dimuat lazy lewat `lazyWithRetry` agar entry chunk tetap
  kecil.
- Toast memakai komponen `toast` dan drawer memakai komponen `drawer` dari Base UI; Sonner dan Vaul
  tidak dipakai.

Rincian klien API, CSP, dan bundle awal ada di
[Klien API dan build web](docs/reference/web-client-and-build.md).

## Journey (`journeys/`)

`journeys/` berisi uji Playwright yang menjalankan setiap user journey lewat UI, seperti user
sungguhan. Folder di bawah ini relatif terhadap `journeys/`.

```
specs/            satu spec per journey: ID.spec.ts, ID sesuai katalog docs/journeys/
regression/       uji regresi komponen di aplikasi uji yang sama
lib/              helper journey (journey.ts), tempo, overlay rekaman, pool worker, reporter
scripts/          api.sh (API uji), reset-db.sh, pool.sh, clear-objects.ts, report.mjs, lint-goto.sh
```

Batas: suite hanya memakai database uji sendiri (`palemo_journeys` atau database pool) dan prefix
object store sendiri. Suite tidak pernah menulis ke database dev, API dev di port `8081`,
atau server dev Vite. Navigasi hanya lewat UI; tujuan yang hanya tercapai lewat URL adalah cacat
aplikasi.

## Concern lintas bagian

- **Idempotency.** Create dan aksi yang bisa diulang mewajibkan header `Idempotency-Key`, dengan
  scope `(tenant_id, actor_id, key)`. Web memakai ulang key yang sama saat retry dengan payload
  yang sama. Rincian di [standar API REST](docs/decisions/0017-standar-api-rest.md) dan
  [Pola bersama web](docs/reference/web-shared-patterns.md).
- **Error.** API menjawab error dengan problem+json (RFC 9457) yang memuat `request_id`. Web
  menerjemahkan kode problem di satu tempat, `src/api/problem-messages.ts`.
- **Bahasa.** Teks UI tersedia dalam `en` dan `id` lewat Lingui. Istilah mengikuti
  [glosarium](docs/design/glossary.md).
- **Kontrak.** `apps/api/openapi.yaml` adalah sumber tunggal. Kode server (oapi-codegen) dan klien web
  (Orval) dibuat dari kontrak itu, dan breaking change dijaga dengan baseline oasdiff.
- **Tanpa komentar kode.** Kode Go dan TypeScript menjelaskan dirinya lewat nama dan tipe. Lint
  menolak komentar kecuali direktif fungsional.

## Dokumen terkait

- [Model keamanan tenant](docs/explanation/tenant-security-model.md)
- [Konvensi database](docs/reference/db-conventions.md)
- [Perilaku HTTP API](docs/reference/api-http-behavior.md)
- [Panduan kontribusi](CONTRIBUTING.md)
