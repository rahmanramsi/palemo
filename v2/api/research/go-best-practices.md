# Riset — Praktik Terbaik Go untuk Palemo v2 API (multi-tenant REST)

Tanggal riset: 2026-12-11. Toolchain lokal: `go1.27.0` (darwin/arm64).
Tujuan: mengonfirmasi atau mengoreksi keputusan K1–K9 di `v2/api/PLAN.md` terhadap
`specs/05-security-performance-standards.md`.

Metode: sumber primer. Itu berarti catatan rilis dan dokumentasi go.dev, `go doc` dari
toolchain 1.27 lokal, README/CHANGELOG/rilis tiap pustaka lewat `gh api`, dan dokumentasi
resmi PostgreSQL/IETF/OpenTelemetry. Semua versi dan tanggal **dicek 2026-12-11** kecuali
disebut lain. Tanda **[komunitas]** berarti praktik umum, bukan panduan resmi. Tanda
**[belum terverifikasi]** berarti saya tidak menemukan konfirmasi di sumber primer.

---

## Ringkasan

| # | Topik | Rekomendasi | Keyakinan |
|---|---|---|---|
| 1 | Layout | `cmd/api` + `internal/<fitur>` (package-by-feature), seperti PLAN §4 | Tinggi |
| 2 | HTTP | `net/http` `ServeMux` + middleware `func(http.Handler) http.Handler`; timeout server eksplisit, `MaxBytesReader`, shutdown dengan `signal.NotifyContext` + `Server.Shutdown`. chi v5.5.0 hanya jika butuh route group | Tinggi |
| 3 | Database | `pgx/v5` **≥ v5.12.0** (sekarang v5.13.0) + `sqlc` v1.31.1; `tenant_id` eksplisit di setiap query + FK komposit + aturan `sqlc vet`; RLS sebagai lapisan kedua (opsional, lihat §3) | Tinggi (pgx+sqlc), Sedang (RLS) |
| 4 | Migrasi | `golang-migrate` v4.20.1 boleh dipertahankan; `goose` v3.30.2 alternatif setara; **jangan** Atlas Community (tidak ada `migrate down` dan RLS) | Sedang |
| 5 | Config/log/obs | Config dari env, di-parse sekali di `main`; `log/slog` JSON + `request_id` via context; OTel Go (traces/metrics/logs semuanya stabil) ditambahkan saat ada collector | Tinggi |
| 6 | Error | Error domain sentinel/bertipe, bungkus dengan `%w`, petakan ke HTTP di satu tempat; `errors.AsType` (Go 1.26) | Tinggi |
| 7 | Validasi/JSON | Validasi ditulis tangan (`Validate()` per request) + batas di OpenAPI; decode dengan `encoding/json/v2` (GA di Go 1.27) + `RejectUnknownMembers(true)`; tanpa go-playground/validator | Sedang-Tinggi |
| 8 | Auth | Tabel `sessions` sendiri (hash token, `user_id`, `tenant_id`, `oidc_sid`) alih-alih scs; CSRF = `http.CrossOriginProtection` (Go 1.25) + `SameSite=Lax`; OIDC = `coreos/go-oidc` v3.22.0 (ada `VerifyLogout` sejak v3.19.0) + `x/oauth2` v0.38.0 dengan PKCE | Tinggi |
| 9 | OpenAPI | Spec-first dengan `oapi-codegen` v2.9.0 (`std-http-server` + `strict-server`; dukungan OAS 3.1 sejak v2.8.0, masih "initial"); tes kontrak dengan `kin-openapi/openapi3filter` | Sedang |
| 10 | Testing | Table test, `httptest`, Postgres nyata (docker compose) + **database template per tes**; `-race`; `testing/synctest` untuk logika waktu (auto-stop 12 jam) | Tinggi |
| 11 | Tooling | `go vet`, staticcheck, govulncheck via direktif `tool` (Go 1.24); golangci-lint v2.16.0 sebagai **binary** (bukan `go tool`); naikkan toolchain ke go1.27.5 | Tinggi |
| 12 | Job | Jika dibutuhkan: **River** (Postgres, enqueue transaksional) — bukan asynq/Redis | Sedang-Tinggi |

---

## 1. Layout proyek

**Rekomendasi:** pertahankan struktur PLAN §4: `cmd/api/main.go` sebagai composition root
dan paket per fitur di `internal/`.

- Panduan resmi untuk proyek server: "it's recommended to keep the Go packages implementing
  the server's logic in the `internal` directory", dan perintah dikumpulkan di `cmd/` karena
  repo server punya banyak direktori non-Go
  ([go.dev/doc/modules/layout](https://go.dev/doc/modules/layout), dicek 2026-12-11).
- Halaman itu **tidak** memilih antara package-by-feature dan layered. Package-by-feature
  (`internal/projects`, `internal/tasks`, …) dengan lapisan handler → service → query di
  dalam tiap paket adalah **[komunitas]**. Pola ini cocok di sini karena aturan otorisasi dan
  audit per fitur tetap berdekatan.
- Trade-off: hindari `internal/platform` menjadi paket "utils" serba ada. Pecah menjadi
  subpaket kecil (`platform/httpx`, `platform/db`, `platform/config`) supaya dependensinya
  tetap satu arah (fitur → platform, tidak sebaliknya).
- Kode sqlc sebaiknya digenerate ke satu paket (mis. `internal/platform/db/q`) atau ke
  satu paket per fitur. Satu paket lebih sederhana karena tabel saling dipakai lintas fitur.
  **[komunitas]**

## 2. HTTP

**Rekomendasi:** `net/http` standar (K1 dikonfirmasi).

Fakta yang diverifikasi:
- Pola `ServeMux` mendukung metode, host, wildcard `{name}`, `{name...}`, dan `{$}`. Nilai
  path dibaca dengan `Request.PathValue` (`go doc net/http.ServeMux`, go1.27.0). Sejak Go 1.26,
  redirect trailing slash memakai 307, bukan 301
  ([Go 1.26 release notes](https://go.dev/doc/go1.26)).
- `oapi-codegen` punya generator `std-http-server` untuk `net/http` murni
  ([docs/stdhttp-server.md](https://github.com/oapi-codegen/oapi-codegen/blob/main/docs/stdhttp-server.md), v2.9.0).
  Router alternatif jadi tidak diperlukan.
- Alternatif: chi v5.5.0 (2026-10-14, aktif), gin v1.12.0 (2026-02-28), echo v5.4.7
  (2026-11-20) (`gh api repos/*/releases/latest`). chi tetap kompatibel dengan `net/http` dan
  hanya menambah route group/sub-router. gin/echo memakai tipe context sendiri, sehingga
  middleware dan handler tidak portabel. Tidak ada alasan memakai gin untuk v2.

Praktik wajib:
- **Middleware**: berbentuk `func(http.Handler) http.Handler` dan dirangkai manual. Urutan
  yang disarankan **[komunitas]**: recover → request_id → logging → batas body →
  CrossOriginProtection → session → rate limit → (per-rute) authz/idempotency.
- **Timeout server**: isi `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, dan
  `IdleTimeout`. Nilai nol berarti tanpa timeout (`go doc net/http.Server`). Dokumentasi
  menyebut kebanyakan pengguna lebih memilih `ReadHeaderTimeout` karena `ReadTimeout` tidak
  bisa diatur per request. Untuk deadline per handler gunakan `http.NewResponseController`.
  Go 1.27 menambah `Server.MaxHeaderValueCount` ([Go 1.27 notes](https://go.dev/doc/go1.27)).
- **Batas body**: `http.MaxBytesReader` mengembalikan `*http.MaxBytesError` bila batas
  terlampaui dan meminta koneksi ditutup (`go doc net/http.MaxBytesReader`). Petakan ke 413.
  Batas per rute (mis. 64 KiB untuk JSON biasa) memenuhi §3.4 spec 05.
- **Graceful shutdown**: `signal.NotifyContext` → `srv.Shutdown(ctx)` dengan tenggat.
  `Shutdown` menutup listener, lalu menunggu koneksi aktif menjadi idle
  (`go doc net/http.Server.Shutdown`). Setelah itu tutup pool pgx dan, bila ada, hentikan
  klien River.

## 3. Database dan isolasi tenant

**Rekomendasi:** `pgx/v5` + `sqlc` (K2 dikonfirmasi), dengan tambahan berikut.

Versi:
- pgx: tag terbaru **v5.13.0** (2026-11-11 menurut CHANGELOG). "Latest release" di GitHub
  masih menunjuk v5.11.0, jadi pakai tag. **v5.12.0 (2026-10-30) memperbaiki dua kerentanan
  high**: SQL injection pada batch simple-protocol (GHSA-j38q-h3ph-jjpq) dan bypass
  `require_auth`/`channel_binding` (GHSA-95fj-3fxw-g62g)
  ([CHANGELOG](https://github.com/jackc/pgx/blob/master/CHANGELOG.md)). Minimal v5.12.0.
  Minimum Go untuk pgx adalah 1.25.
- sqlc: v1.31.1 (2026-04-22). Repo aktif (96 commit sejak 2026-06-01, upgrade ke Go 1.27 pada
  2026-12-09), tetapi rilisnya jarang (v1.30.0 → v1.31.0 berjarak 7 bulan). Ini risiko
  sedang: perbaikan bug bisa lama sampai di rilis.

Perbandingan (status repo per 2026-12-11):

| Pustaka | Rilis terbaru | Catatan |
|---|---|---|
| gorm | v1.31.2 (2026-06-25) | ORM refleksi; query dan `tenant_id` tersembunyi; risiko N+1 lewat association — bertentangan dengan alasan K2 |
| ent | v0.14.6 (2026-03-23) | Codegen dari skema Go; kuat untuk graf, tetapi SQL kurang terlihat; masih v0 |
| sqlx | v1.4.0 (2024-04-23), push terakhir 2024-08 | Praktis tidak dirawat — hindari |
| bob | v0.51.0 (2026-11-22) | Query builder + codegen; v0, komunitas kecil |
| jet | v2.16.1 (2026-10-06) | Type-safe builder; berguna untuk query dinamis |

Query dinamis (filter opsional `GET /audit?...`) bisa ditangani sqlc dengan pola
`(sqlc.narg('x')::uuid IS NULL OR col = sqlc.narg('x'))`. Jika pola itu tidak cukup, tulis
satu query manual dengan pgx. **[komunitas]**

Transaksi:
- Helper `db.InTx(ctx, pool, func(q *Queries) error)` memakai `pool.BeginTx` dan rollback
  saat error/panic. Audit `Record(ctx, tx, …)` berjalan di transaksi yang sama (sudah sesuai
  PLAN).
- pgx v5.12.0 menambah `Batch.BeginTx`, yang memulai transaksi sebagai query pertama dari
  sebuah batch untuk menghemat satu round trip (CHANGELOG).

Penegakan multi-tenant (berlapis):
1. **Wajib, lapisan utama**: setiap query sqlc menerima `tenant_id` dari session, sesuai
   spec 05 §2.2.
2. **FK komposit** `(tenant_id, id)` + `UNIQUE (tenant_id, id)` di tabel induk. Relasi lintas
   tenant ditolak oleh DB. Ini sudah ada di PLAN §5; pertahankan.
3. **Lint statis**: `sqlc vet` mendukung aturan CEL dengan akses ke `query.sql`, `query.name`,
   dan `query.cmd` ([docs.sqlc.dev/howto/vet](https://docs.sqlc.dev/en/latest/howto/vet.html)).
   Aturan `!query.sql.contains("tenant_id")` menandai query tanpa tenant. Dokumen tidak
   memberi contoh persis ini **[belum terverifikasi dalam praktik]**, dan query lintas tenant
   yang sah (lookup session, migrasi) perlu dikecualikan lewat nama. Aturan EXPLAIN
   (`postgresql.explain`) butuh koneksi DB.
4. **Opsional, RLS sebagai defense-in-depth**:
   - Fakta resmi (PostgreSQL 19 docs, [ddl-rowsecurity](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)):
     superuser dan role `BYPASSRLS` selalu melewati RLS. Pemilik tabel juga melewati RLS
     kecuali `ALTER TABLE … FORCE ROW LEVEL SECURITY`. Tanpa policy berlaku default-deny.
     Cek integritas referensial (unique/PK/FK) **selalu melewati RLS** dan bisa menjadi
     "covert channel".
   - Per transaksi: `SELECT set_config('app.tenant_id', $1, true)`. Jika `is_local = true`,
     nilai hanya berlaku di transaksi berjalan
     ([functions-admin](https://www.postgresql.org/docs/current/functions-admin.html)). Ini
     aman untuk pool pgx dan PgBouncer mode transaksi. `SET` tingkat sesi akan bocor ke
     peminjam koneksi berikutnya. Policy: `USING (tenant_id = current_setting('app.tenant_id')::uuid)`.
   - Konsekuensi: (a) aplikasi harus konek sebagai role non-owner tanpa `BYPASSRLS`, sedangkan
     migrasi berjalan sebagai owner. (b) Setiap akses tenant **harus** lewat transaksi yang
     memanggil `set_config`, termasuk read. (c) Tabel yang dibaca sebelum tenant diketahui
     (`sessions`, lookup `users` saat login OIDC) tidak boleh ber-RLS, atau harus diakses lewat
     fungsi `SECURITY DEFINER`. (d) Tes harus berjalan sebagai role aplikasi, bukan
     superuser, supaya RLS benar-benar diuji.
   - Pendapat saya: aktifkan RLS mulai Fase 1 untuk tabel domain. Biayanya kecil jika
     dirancang sejak awal dan menutup kelas bug "lupa `WHERE tenant_id`". Ini **keputusan
     baru** yang perlu disetujui (lihat K2'). Overhead performa `current_setting` di policy
     belum saya ukur **[belum terverifikasi]**.

UUID v7:
- Go 1.27 menambah paket standar `uuid` dengan `NewV7()` (`go doc uuid`;
  [Go 1.27 notes](https://go.dev/doc/go1.27)).
- PostgreSQL ≥ 18 punya `uuidv7()` bawaan
  ([functions-uuid](https://www.postgresql.org/docs/current/functions-uuid.html)). Versi
  terkini 19.0, 18.7.
- Dukungan pgx/sqlc untuk tipe `uuid.UUID` standar (bertipe dasar `[16]byte`) **[belum
  terverifikasi]**. Uji di Fase 0, atau pakai `pgtype.UUID` / override sqlc.

## 4. Migrasi

**Rekomendasi:** K3 dikonfirmasi dengan catatan. `golang-migrate` boleh dipertahankan, dan
`goose` adalah alternatif yang setara atau sedikit lebih nyaman.

- golang-migrate v4.20.1 (2026-09-09). Commit 2026-11-16 menaikkan dependensi rentan dan
  mewajibkan Go 1.26. Di Postgres, beberapa statement dalam satu `Exec` berjalan dalam satu
  transaksi, sehingga `CREATE INDEX CONCURRENTLY` harus di file terpisah
  ([database/postgres/README](https://github.com/golang-migrate/migrate/tree/master/database/postgres)).
  Migrasi gagal meninggalkan flag "dirty" yang harus di-`force` manual
  ([FAQ](https://github.com/golang-migrate/migrate/blob/master/FAQ.md)).
- goose v3.30.2 (2026-11-25): migrasi SQL atau fungsi Go, `embed`, out-of-order, dan
  substitusi env ([README](https://github.com/pressly/goose)). Up/down ada di satu file.
  Dengan goose, migrasi data dalam Go bisa memakai kode aplikasi yang sama.
- Atlas v1.4.0 (2026-11-17): **Community Edition (Apache-2.0) tidak punya `migrate down`,
  `migrate test`/`schema test`, views, functions, maupun RLS**. Fitur itu ada di binary standar
  di bawah Atlas MSA dan Pro, dengan trial 30 hari lalu berlisensi
  ([atlasgo.io/community-edition](https://atlasgo.io/community-edition)). Tidak cocok bila RLS
  dipakai dan up/down wajib.
- "Sudah dipakai tim": prototipe Go lama di commit HEAD memakai penamaan
  `db/migrations/000001_*.up.sql` (format golang-migrate), sementara `go.mod`-nya tidak
  mengimpor pustaka migrate (`git show HEAD:go.mod`). Alasan ini lemah tapi sah. Spec 05 §4
  mewajibkan review up/down; keduanya mendukung.

## 5. Config, logging, context, request ID, OpenTelemetry

- **Config**: tidak ada paket standar. Praktik yang disarankan **[komunitas]**: struct
  `Config` di-parse sekali di `main` dari env (12-factor), divalidasi saat start (gagal cepat),
  lalu diteruskan eksplisit, tanpa global. Pustaka opsional `caarlos0/env` v11.4.2
  (2026-11-03, aktif). `kelseyhightower/envconfig` tidak dirilis sejak 2019, jadi hindari.
  Rahasia hanya dari env/secret store dan jangan pernah dilog (spec 05 §2.5).
- **log/slog** (K6 dikonfirmasi): `slog.NewJSONHandler`. Go 1.25 menambah
  `slog.GroupAttrs` dan `Record.Source`. Go 1.26 menambah `slog.NewMultiHandler`
  ([Go 1.25](https://go.dev/doc/go1.25), [Go 1.26](https://go.dev/doc/go1.26)). Untuk
  `request_id`, `tenant_id`, dan `actor_id` di setiap log: bungkus handler yang membaca nilai
  dari `ctx` di `Handle(ctx, r)`, lalu pakai `logger.InfoContext(ctx, …)` **[komunitas]**.
  Redaksi header `Authorization`/`Cookie` lewat `ReplaceAttr`.
- **Context**: `ctx` selalu jadi parameter pertama. Nilai context dipakai hanya untuk data
  lingkup request (request ID, principal) dengan key bertipe tak-diekspor. `tenant_id`/
  `actor_id` disimpan di struct `Principal` yang dibaca service dari ctx atau diteruskan
  eksplisit, tidak pernah dari body.
- **Request ID**: terima `X-Request-ID` dari proxy tepercaya saja (atau selalu generate),
  kembalikan di header dan `meta.request_id` (envelope spec 02), dan simpan di audit.
- **OpenTelemetry Go**: traces, metrics, dan logs berstatus **Stable**
  ([opentelemetry.io/docs/languages/go](https://opentelemetry.io/docs/languages/go/)). Logs
  API/SDK stabil sejak v1.47.0 (2026-10-02). Rilis terbaru v1.48.0 (2026-12-03). Bridge
  `otelslog` ada di `opentelemetry-go-contrib/bridges/otelslog` (contrib v1.48.0,
  2026-12-05). Saran: jangan dipasang di Fase 0; tambahkan `otelhttp` + tracing pgx saat ada
  collector. Hal ini tidak mengubah K6.

## 6. Penanganan error

- Error domain di paket fitur, mis. `var ErrNotFound = errors.New(...)`, dan tipe
  `*ValidationError{Field, Code}`. Bungkus dengan `fmt.Errorf("...: %w", err)`, lalu cek
  dengan `errors.Is`/`errors.As`. Go 1.26 menambah `errors.AsType[E]` yang generik dan
  type-safe ([Go 1.26](https://go.dev/doc/go1.26); `go doc errors.AsType`).
- Go 1.27 vet: analyzer `printf` kini melaporkan `%w` dengan operand pointer ke tipe yang
  sudah mengimplementasikan `error` ([Go 1.27](https://go.dev/doc/go1.27)).
- Pemetaan ke HTTP dilakukan di satu fungsi `httpx.WriteError`: `ErrNotFound` dan **akses
  lintas tenant** → 404 (spec 05 §2.1), `ErrForbidden` → 403, validasi → 422/400 dengan
  `errors[].field`, `*http.MaxBytesError` → 413, konflik state/unique → 409, lainnya → 500
  tanpa detail SQL. Error pgx unik bisa dideteksi lewat `*pgconn.PgError` dengan `Code ==
  "23505"`.
- Envelope tetap memakai format spec 02 (`data/meta/errors`), bukan RFC 9457, supaya kontrak
  tidak berubah.

## 7. Validasi input dan JSON

**`encoding/json/v2` resmi di Go 1.27** ([Go 1.27 notes](https://go.dev/doc/go1.27)):
- Paket `encoding/json/v2` dan `encoding/json/jsontext` kini tersedia tanpa GOEXPERIMENT.
  `encoding/json` (v1) kini diimplementasikan di atas v2. Opt-out lewat
  `GOEXPERIMENT=nojsonv2` akan dihapus nanti.
- Default v2 lebih ketat: menolak UTF-8 invalid dan **nama duplikat**, dan pencocokan nama
  field **case-sensitive** (v1 case-insensitive). nil slice/map di-marshal sebagai `[]`/`{}`
  (`go doc encoding/json`, bagian "Migrating to v2").
- Penolakan field tak dikenal: `json.RejectUnknownMembers(true)` di v2
  (`go doc encoding/json/v2 RejectUnknownMembers`), atau `Decoder.DisallowUnknownFields` di
  v1. Tag `unknown` dan opsi `DiscardUnknownMembers` **dihapus** sebelum GA.
- `json.UnmarshalRead` membaca seluruh reader sampai EOF dan hanya menerima satu nilai JSON.
  Data sisa (trailing) jadi error, tanpa trik `dec.More()` seperti di v1.
- Rekomendasi decode: `json.UnmarshalRead(http.MaxBytesReader(w, r.Body, limit), &req,
  json.RejectUnknownMembers(true))`. Ini memenuhi "reject unexpected writable fields" (spec 05
  §2.3).

Validasi:
- **go-playground/validator** v10.30.6 (2026-11-02, aktif) berbasis tag dan refleksi. Ia
  menduplikasi batas yang sudah ada di OpenAPI dan tidak menangani normalisasi (trim,
  lowercase email, NFC) yang diminta spec 05.
- **Rekomendasi**: metode `Validate() error` (dan `Normalize()`) yang ditulis tangan per tipe
  request. Kode ini eksplisit, mudah dites tabel, tanpa refleksi. Batas yang sama
  dideklarasikan di `openapi.yaml` (`maxLength`, `maxItems`, `enum`, `additionalProperties:
  false`) dan diuji lewat tes kontrak (§9) supaya keduanya tidak menyimpang. **[komunitas]**
- Catatan: dengan oapi-codegen `strict-server`, decoding body dilakukan oleh kode yang
  digenerate (`runtime.BindJSONBody`). Saya **belum memverifikasi** apakah jalur itu bisa
  diberi `RejectUnknownMembers`. Uji di Fase 0. Bila tidak bisa, gunakan generator
  `std-http-server` non-strict dan decode sendiri, atau pasang validator request kin-openapi
  dengan `additionalProperties: false`.

## 8. Autentikasi, session, CSRF, OIDC

**Session server-side** (K4 dikonfirmasi):
- `alexedwards/scs` v2.9.0 (2025-07-08). Repo masih dirawat (commit 2026-11-19) dan punya
  `pgxstore`, `RenewToken` untuk mencegah session fixation, `Lifetime`/`IdleTimeout`, dan
  default cookie `HttpOnly; SameSite=Lax` ([README](https://github.com/alexedwards/scs)).
- **Masalah untuk Ecopa back-channel logout**: store scs hanya menyimpan
  `(token, data blob, expiry)` (`pgxstore.go`). Untuk mencabut semua session milik `sub`/`sid`,
  satu-satunya cara adalah `AllCtx`, yang memindai seluruh session. Itu read tak terbatas dan
  melanggar spec 05 §3.1.
- **Rekomendasi**: tabel `sessions` sendiri, seperti PLAN, berisi `id`, `token_hash` (SHA-256
  dari token acak 32 byte; token mentah hanya di cookie), `user_id`, `tenant_id`, `oidc_sid`,
  `created_at`, `last_seen_at`, `expires_at`, `revoked_at`, dengan index pada `user_id` dan
  `oidc_sid`. Implementasinya sekitar 150 baris dan tes. Cookie `__Host-` prefix, `Secure`,
  `HttpOnly`, `SameSite=Lax`. Rotasi token saat login dan saat role berubah. Gorilla/sessions
  (rilis terakhir 2024-08) tidak disarankan.

**CSRF**:
- `http.CrossOriginProtection` (Go 1.25,
  [release notes](https://go.dev/doc/go1.25)) menolak request non-safe lintas origin
  memakai header `Sec-Fetch-Site` ("available in all browsers since 2023") atau perbandingan
  `Origin` dengan `Host`, tanpa token. GET/HEAD/OPTIONS selalu lolos. Request tanpa kedua
  header dianggap same-origin atau non-browser dan **diloloskan**. Tersedia
  `AddTrustedOrigin` dan `AddInsecureBypassPattern` (`go doc net/http.CrossOriginProtection`).
- Rekomendasi: pakai `http.CrossOriginProtection` + cookie `SameSite=Lax` + pastikan GET tidak
  pernah mengubah state. Tidak perlu `gorilla/csrf` (rilis terakhir v1.7.3, 2025-04). Jika
  `v2/web` berjalan di origin berbeda (dev Vite), daftarkan lewat `AddTrustedOrigin` dari
  config, bukan bypass.
- Endpoint back-channel logout (POST dari IdP, server-ke-server, tanpa cookie) tidak membawa
  `Origin` browser, sehingga lolos. Endpoint ini diamankan oleh verifikasi logout token, bukan
  CSRF.

**OIDC relying party (Fase 8)**:
- `coreos/go-oidc` v3.22.0 (2026-12-03, aktif). **v3.19.0 (2026-06-17) menambah validasi
  back-channel logout token**: `IDTokenVerifier.VerifyLogout` memvalidasi `jti` wajib dan
  mencegah ID token dipakai ulang sebagai logout token. Ada contoh di `example/logout`
  ([oidc/logout.go](https://github.com/coreos/go-oidc/blob/v3/oidc/logout.go)). Aplikasi tetap
  perlu menyimpan `jti` untuk mencegah replay dan mencabut session berdasarkan `sid`/`sub`.
- `golang.org/x/oauth2` tag terbaru v0.38.0. Pakai PKCE (`oauth2.GenerateVerifier`,
  `S256ChallengeOption`, `VerifierOption`; diverifikasi di
  [pkce.go](https://github.com/golang/oauth2/blob/master/pkce.go), 2026-12-11).
- Alternatif lebih lengkap: `zitadel/oidc` v3.55.1 (2026-12-08), yang mencakup RP dan OP.
  go-oidc lebih kecil dan cukup untuk RP.
- Cek ulang standar Ecopa sebelum Fase 8 (sesuai memori proyek).

## 9. OpenAPI

**Rekomendasi:** spec-first (K5 dikonfirmasi), dengan generator `oapi-codegen`.

| Alat | Versi | Pendekatan | OAS 3.1 |
|---|---|---|---|
| oapi-codegen | v2.9.0 (2026-11-21) | spec-first, target `net/http`/chi/echo/gin | **Ya, "initial"** sejak v2.8.0 (2026-07-17): webhooks, `type: [T, "null"]`, enum `oneOf`+`const`; union multi-tipe → `any` ([README FAQ](https://github.com/oapi-codegen/oapi-codegen#does-oapi-codegen-support-openapi-31)). Isu 3.1 masih terbuka, mis. #2567 |
| ogen | v1.27.0 (2026-12-02) | spec-first, router dan validasi digenerate, tanpa refleksi | README menyebut "OpenAPI v3"; status 3.1 **[belum terverifikasi]** |
| huma | v2.41.0 (2026-11-17) | code-first, menghasilkan OAS 3.1 + JSON Schema | Ya (native) |
| swaggo/swag | v2.0.0-rc6 (2026-09-13) | anotasi komentar | v2 masih RC; v1 hanya Swagger 2.0 — hindari |

- oapi-codegen v2.8.1 memperbaiki advisory injeksi kode lewat content type di
  webhook/callback (GHSA-8pqm-6qfc-r3c3). Pin ≥ v2.8.1 dan pasang sebagai tool (§11).
- Pakai `std-http-server` + `strict-server`, yang menghasilkan interface bertipe dan menangkap
  ketidaksesuaian response saat compile.
- **Tes kontrak**: `getkin/kin-openapi` v0.154.0 (2026-12-08) mendukung OAS 3.0/3.1.
  `openapi3filter.ValidateRequest` / `ValidateResponse` bisa dipanggil dari tes integrasi
  untuk memvalidasi setiap response terhadap `openapi.yaml`
  ([README](https://github.com/getkin/kin-openapi)). kin-openapi masih v0 dan bisa membawa
  breaking change (FAQ oapi-codegen).
- Trade-off: bila dukungan 3.1 oapi-codegen bermasalah, menulis spec sebagai 3.0.3 adalah
  jalan keluar yang aman, karena fitur 3.1 yang benar-benar dibutuhkan REST biasa hanya
  nullability. huma layak dipertimbangkan hanya jika tim lebih memilih code-first.

## 10. Testing

- **Unit**: table-driven test untuk `authz` (role × aksi × kepemilikan) dan aturan status.
  Ini sudah ada di PLAN §7. `t.Context()` (Go 1.24) memberi context yang dibatalkan saat
  cleanup (`go doc testing.T.Context`).
- **HTTP**: `httptest.NewRecorder` untuk handler, `httptest.NewServer` untuk tes journey. Go
  1.27 menambah `httptest.NewTestServer` dengan jaringan in-memory untuk `synctest`
  ([Go 1.27](https://go.dev/doc/go1.27)).
- **`testing/synctest`**: GA di Go 1.25 (`synctest.Test`), dan Go 1.27 menambah
  `synctest.Sleep` ([Go 1.25](https://go.dev/doc/go1.25), [Go 1.27](https://go.dev/doc/go1.27)).
  Cocok untuk auto-stop timer 12 jam, TTL idempotency 24 jam, dan expiry session tanpa sleep
  sungguhan. Catatan: waktu Postgres (`now()`) tidak ikut "bubble". Hitung waktu di Go dan
  kirim sebagai parameter bila logikanya perlu dites. **[komunitas]**
- **Postgres nyata**:
  - testcontainers-go v0.45.0 (2026-11-05): modul postgres dengan Snapshot/Restore
    ([docs](https://github.com/testcontainers/testcontainers-go/blob/main/docs/modules/postgres.md)).
    Self-contained di CI, tetapi butuh Docker API dari proses tes.
  - Database template per tes: migrasi dijalankan sekali ke DB template, lalu setiap tes
    menjalankan `CREATE DATABASE … TEMPLATE …` (~20 ms per tes menurut
    [pgtestdb](https://github.com/peterldowns/pgtestdb); tag v0.1.1, push terakhir 2026-08,
    komunitas kecil). Teknik ini bisa ditulis sendiri dalam ~60 baris.
  - **Rekomendasi**: docker compose (`palemo_v2`, sudah di Fase 0) + DB template per paket
    tes, ditulis sendiri atau dengan pgtestdb. Setiap tes mendapat DB bersih, aman untuk
    `t.Parallel()`, dan tidak bergantung pada testcontainers. Jalankan sebagai role aplikasi
    non-owner bila RLS dipakai.
- Selalu jalankan `go test -race ./...` di CI. Go 1.27 juga menjalankan vet `stdversion` saat
  `go test`.
- Profil `goroutineleak` kini GA di Go 1.27 (`/debug/pprof/goroutineleak`) dan berguna untuk
  tes kebocoran goroutine.

## 11. Tooling

- **Toolchain**: rilis stabil terbaru **go1.27.5**, sedangkan lokal masih go1.27.0
  ([go.dev/dl/?mode=json](https://go.dev/dl/?mode=json)). Naikkan untuk perbaikan keamanan.
  Set `go 1.27` dan `toolchain go1.27.5` di `go.mod`.
- **Direktif `tool` (Go 1.24)**: `go get -tool <pkg>` menambah tool ke `go.mod`, lalu
  `go tool <name>` menjalankannya ([Go 1.24](https://go.dev/doc/go1.24)). Cocok untuk
  `sqlc`, `oapi-codegen`, `migrate`/`goose`, `staticcheck`
  (`honnef.co/go/tools`, rilis 2026.2.2 / v0.8.2, 2026-10-12), dan `govulncheck`
  (`golang.org/x/vuln` v1.11.0, tag 2026-12-10). Pertimbangkan modul tool terpisah
  (`-modfile=tools.mod`) agar dependensi tool tidak tercampur dengan dependensi aplikasi.
  **[komunitas]**
- **golangci-lint v2.16.0** (2026-12-09): dokumentasi resmi menulis "We don't recommend using
  `go tool`" dan "installations aren't guaranteed to work" untuk go install / tools pattern /
  direktif tool. Disarankan install binary
  ([golangci-lint.run install](https://golangci-lint.run/docs/welcome/install/local/)).
  Pin versi di skrip CI.
- **go fix** dirombak di Go 1.26 menjadi rumah "modernizers" ([Go 1.26](https://go.dev/doc/go1.26)).
  Jalankan berkala.
- Set minimum CI: `gofmt -l`, `go vet ./...`, `staticcheck ./...` (atau golangci-lint yang
  mencakupnya), `govulncheck ./...`, `sqlc vet`, `sqlc diff` (kode yang digenerate tidak
  usang), `go test -race ./...`.

## 12. Background job

**Rekomendasi:** pertahankan penundaan (K7), tetapi ganti pilihan kandidatnya menjadi
**River**, bukan asynq/Redis.

- River v0.51.2 (2026-11-09; repo aktif 2026-12-04), MPL-2.0. Job queue berbasis Postgres
  dengan driver `riverpgxv5`. `Client.InsertTx(ctx, tx, args)` memasukkan job dalam transaksi
  yang sama: job dijamin ada bila transaksi commit dan hilang bila rollback. Fitur lain:
  unique jobs, retry, scheduling, dan transactional job completion
  ([README](https://github.com/riverqueue/river),
  [transactional enqueueing](https://riverqueue.com/docs/transactional-enqueueing)). Masih
  v0.x, dan sebagian fitur ada di River Pro (komersial).
- asynq v0.26.0 (2026-02-03), MIT, butuh Redis ≥ 4.0. Statusnya sendiri: "relatively stable
  … moderate development", masih v0, API bisa berubah. Sebagian skrip Lua tidak kompatibel
  dengan Redis Cluster ([README](https://github.com/hibiken/asynq)). Enqueue ke Redis tidak
  bisa atomik dengan transaksi Postgres, sehingga butuh outbox untuk webhook dan audit
  konsisten.
- Alasan: spec 05 mewajibkan atomisitas dan webhook idempoten. Enqueue transaksional
  menghapus kelas bug "data commit tapi job hilang" tanpa menambah Redis. Untuk rate limit
  login di Fase 1, tidak perlu Redis selama aplikasi berjalan sebagai satu instance (limiter
  in-memory, mis. `golang.org/x/time/rate` atau `go-chi/httprate` v0.16.0). Bila
  multi-instance, gunakan counter di Postgres. **[komunitas]**

## Idempotency (di luar topik, berdampak ke PLAN §6–7)

- IETF `draft-ietf-httpapi-idempotency-key-header-09` (diperbarui 2026-11-21, **masih
  Internet-Draft**, bukan RFC) menyarankan: key hilang → 400; key dipakai ulang dengan payload
  berbeda → **422**; request asli masih diproses → **409**
  ([datatracker](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/)).
- PLAN §7 menulis "konflik 409" untuk semua kasus, dan spec 02 §4 meminta replay mengembalikan
  200 dengan body identik. Saran: simpan fingerprint (hash body + method + route) per
  `(tenant_id, actor_id, key)`. Payload berbeda → 422, in-flight → 409 (dengan
  `INSERT … ON CONFLICT DO NOTHING` + status `processing`), replay → response tersimpan.

---

## Perubahan yang disarankan untuk PLAN.md

(Saya tidak mengubah PLAN.md. Ini usulan untuk pemilik dokumen.)

- **K1 — konfirmasi, tambahkan detail.** "`net/http` standar + middleware
  `func(http.Handler) http.Handler`. Wajib: `ReadHeaderTimeout`/`ReadTimeout`/`WriteTimeout`/
  `IdleTimeout`, `http.MaxBytesReader` per rute (413), graceful shutdown
  (`signal.NotifyContext` + `Server.Shutdown`). chi v5 hanya jika route group dibutuhkan."
- **K2 — konfirmasi dengan tambahan.** Ganti menjadi: "`pgx/v5` ≥ v5.12.0 (keamanan) +
  `sqlc` v1.31+ (`sql_package: pgx/v5`). `tenant_id` di setiap query ditegakkan oleh aturan
  `sqlc vet`. FK komposit `(tenant_id, id)`." Tambahkan **keputusan baru K2'**: "RLS
  Postgres sebagai lapisan kedua: role aplikasi non-owner tanpa `BYPASSRLS`,
  `FORCE ROW LEVEL SECURITY`, `set_config('app.tenant_id', $1, true)` di helper transaksi.
  Tabel `sessions` dan lookup login dikecualikan." Perlu persetujuan, karena setiap akses
  tenant jadi wajib lewat transaksi.
- **K3 — konfirmasi dengan catatan.** golang-migrate v4.20+ tetap sah. Hapus "atlas" dari
  kolom alternatif atau beri catatan "Community Edition tanpa down/RLS". Catat bahwa goose
  setara bila nanti perlu migrasi data dalam Go. Tambahkan: "`CREATE INDEX CONCURRENTLY` di
  file migrasi terpisah; penanganan status dirty didokumentasikan."
- **K4 — konfirmasi, perjelas implementasi.** "Session di tabel `sessions` milik sendiri
  (token acak, disimpan sebagai hash; index `user_id`, `oidc_sid`), bukan scs, agar
  back-channel logout bisa mencabut berdasarkan `sid`/`sub` tanpa memindai semua session.
  Cookie `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`. CSRF: `http.CrossOriginProtection`
  (Go 1.25), tanpa token. OIDC (Fase 8): `coreos/go-oidc` v3.19+ (`VerifyLogout`) +
  `x/oauth2` dengan PKCE."
- **K5 — konfirmasi, sebut alatnya.** "Generator: `oapi-codegen` ≥ v2.8.1 (`std-http-server`
  + `strict-server`). Tes kontrak: `kin-openapi/openapi3filter`. Jika dukungan 3.1 bermasalah,
  turunkan spec ke 3.0.3." Tambahkan catatan Fase 0: verifikasi bahwa decoding strict-server
  dapat menolak field tak dikenal.
- **K6 — konfirmasi.** Tambahkan: "`tenant_id`/`actor_id` ikut di log lewat handler slog yang
  membaca context; redaksi header sensitif. OpenTelemetry (semua sinyal stabil, ada bridge
  `otelslog`) ditunda sampai ada collector."
- **K7 — koreksi kandidat.** Ganti "(asynq/Redis atau tabel jobs Postgres)" dengan "**River**
  (Postgres, `InsertTx` dalam transaksi yang sama dengan perubahan data dan audit); Redis
  tidak dibutuhkan". Tetap ditunda sampai PDF/webhook keluar.
- **K8, K9 — di luar lingkup riset teknis.** Tidak ada temuan yang mengubahnya.
- **Tambahan Fase 0** (bukan K):
  - Naikkan toolchain ke go1.27.5. Set `go 1.27` di go.mod.
  - Tool dipin via direktif `tool` (sqlc, oapi-codegen, migrate, staticcheck, govulncheck).
    golangci-lint v2 sebagai binary terpin.
  - CI lokal ditambah `govulncheck` dan `sqlc vet` (PLAN saat ini hanya `go vet`,
    `staticcheck`, `go test -race`).
  - Decode JSON dengan `encoding/json/v2` + `RejectUnknownMembers(true)` dan
    `MaxBytesReader`.
  - UUID v7 dari `uuid.NewV7()` (stdlib Go 1.27) atau `uuidv7()` (Postgres ≥ 18).
    Kompatibilitas pgx/sqlc dengan `uuid.UUID` stdlib harus dites dulu.
  - Harness tes: DB template per paket di atas docker compose. Tes dijalankan sebagai role
    aplikasi.
- **PLAN §7 (idempotency)**: bedakan 422 (key sama, payload beda) dari 409 (masih diproses),
  sesuai draft IETF-09. Replay mengembalikan response tersimpan sesuai spec 02 §4.

## Yang belum terverifikasi

- Apakah `runtime.BindJSONBody` oapi-codegen strict-server dapat dikonfigurasi menolak
  field tak dikenal.
- Status dukungan OAS 3.1 di ogen.
- Kompatibilitas tipe `uuid.UUID` stdlib Go 1.27 dengan pgx v5.13 / sqlc v1.31.
- Efektivitas aturan `sqlc vet` `!query.sql.contains("tenant_id")` (sintaks didukung, belum
  dicoba).
- Overhead performa policy RLS dengan `current_setting()` pada skala data Palemo.
