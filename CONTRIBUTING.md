# Panduan kontribusi Palemo

Panduan ini berisi gerbang verifikasi, konvensi kode, dan checklist review untuk perubahan di
Palemo. Cara menjalankan aplikasi ada di [README](README.md).

## Aturan dasar

- Jaga isolasi tenant di setiap query dan mutasi. Tenant, aktor, role, dan owner record tidak
  pernah diambil dari klien.
- Tegakkan otorisasi di backend. Menyembunyikan kontrol di web bukan otorisasi.
- Catat mutasi bisnis di log audit, di transaksi yang sama.
- Create dan aksi yang bisa diulang wajib memakai `Idempotency-Key`.
- Tanpa komentar di kode Go dan TypeScript, kecuali direktif fungsional. Lint menolaknya.
- Jangan ubah kode hasil generate dengan tangan. Jalankan generator dari kontrak atau query.
- Jangan melemahkan kontrol keamanan atau performa agar perubahan lulus.
- Jalankan pemeriksaan sebanding dengan perubahan; laporkan peringatan yang tersisa.

Aturan lengkap keamanan dan performa ada di
[`specs/05-security-performance-standards.md`](specs/05-security-performance-standards.md). Penjelasan modelnya ada di [Arsitektur](ARCHITECTURE.md).

## Pagar otomatis

Jalankan dari root repo:

| Kapan | Perintah | Butuh |
|---|---|---|
| Sekali, dan setelah dependensi berubah | `make install` | Jaringan |
| Sebelum commit | `make check-fast` | - |
| Sebelum push | `make check` | Postgres dan SeaweedFS dari `apps/api/compose.yaml`, jaringan |
| Sebelum rilis, dan setelah mengubah `Dockerfile`, Compose, atau image | `make check-image` | Docker, jaringan |
| Setelah mengubah [pagar](docs/reference/checks.md#berkas-pagar) | `make check-red` | Jaringan |

- `make check-fast ONLY="web:lint api:vet"` menjalankan sebagian pemeriksaan.
- `make hooks-install` memasang hook git: `check-fast` sebelum commit dan `check` sebelum push. Hook berlaku untuk semua
  worktree repo ini. `make hooks-remove` melepasnya.
- Tidak ada CI ([ADR 0110](docs/decisions/0110-pagar-dijalankan-lokal-tanpa-ci.md)), jadi perintah di atas satu-satunya
  penjaga. Semuanya memeriksa berkas kerja, bukan commit: pastikan tidak ada berkas yang lupa di-commit.
- Pagar yang merah diperbaiki, bukan dilonggarkan. Celah dependensi yang belum punya perbaikan dicatat sebagai
  [pengecualian bertanggal](docs/reference/checks.md#pengecualian).
- Pagar baru datang bersama cacat buatan di `scripts/checks/red.ts`.

Isi setiap lapis ada di [Pagar otomatis](docs/reference/checks.md).

## API (`apps/api/`)

### Gerbang verifikasi API

Jalankan dari `apps/api/`:

```sh
make check
```

`make check` di `apps/api/` menjalankan semua pemeriksaan API. Isinya: pemeriksaan tanpa komentar (`make comments`), `gofmt`, `go vet`,
golangci-lint, govulncheck, `sqlc vet` dan `sqlc diff`, validasi, lint, dan breaking check OpenAPI, diff
kode hasil generate, dan `go test -race` dengan dan tanpa tag `devlogin`.

Target tes lain:

| Perintah | Fungsi |
|---|---|
| `make test-security` | Tes keamanan inti saja (`internal/securitytest` dan `internal/server`), dengan dan tanpa tag. |
| `make migrations-lint` | Aturan migrasi: lock, indeks, isolasi tenant, hak, dan file yang sudah dirilis ([Tulis migrasi](docs/how-to/write-migration.md#aturan-lint-migrasi)). |
| `make test-unit` | Tes paket yang tidak memakai database, tanpa race. |
| `make test-static` | Tes `TestStatic*` di paket yang memakai database. Tes ini tidak boleh membutuhkan database. |
| `make test-devlogin` | Tes keamanan dengan tag `devlogin` (login dev `404` di luar `APP_ENV=development`). |
| `make fuzz` | Menjalankan `FuzzDecodeJSON` selama `FUZZTIME` (default 20 detik). |
| `make fuzz-cursor` | Menjalankan `FuzzDecodeCursor` selama `FUZZTIME`. |
| `make rls-bench` | Mengukur overhead RLS (p50/p95 dan `EXPLAIN ANALYZE`); lihat [Benchmark RLS](docs/reference/api-tests.md#benchmark-rls). |
| `make handlers-fallback` | Membuat ulang fallback `501` (`handlers.Unimplemented`) dari `gen.StrictServerInterface`. |

### Tes keamanan inti API

Tes Go hanya mencakup keamanan inti dan berjalan terhadap Postgres 18 sungguhan sebagai role
runtime, sehingga RLS ikut diuji. Setiap tes mendapat klon database sendiri. Variabel, object
storage tes, dan cakupan tes ada di [Tes API](docs/reference/api-tests.md).

### Penjaga kontrak API

- **Katalog database** (`securitytest`): setiap tabel `public` punya RLS aktif, dipaksa, dan punya policy, atau tercantum
  dengan alasan. Hak `palemo_app` sama dengan `testdata/privileges.txt`.
- **Matriks izin** (`internal/server/security_matrix_cases_test.go`): setiap operasi di kontrak punya hasil yang diharapkan
  untuk setiap peran. Cara menambah baris ada di [Tes API](docs/reference/api-tests.md#sapuan-semua-operasi).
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
  `api-contract/openapi.baseline.yaml` dan `openapi.yaml`. Untuk menerima breaking change yang disengaja,
  lihat [Perbarui baseline OpenAPI](docs/how-to/update-openapi-baseline.md).

### Konvensi kode API

- **Tanpa komentar**: kode harus menjelaskan dirinya lewat nama, konstanta, tipe, dan nama tes; hanya direktif fungsional yang diizinkan (`make comments`, `cmd/commentcheck`).
- **Alur handler**: `httpx.DecodeJSON(w, r, &req, limit)` → `Validate()` yang ditulis tangan →
  service → `httpx.WriteJSON` atau `httpx.WriteError(w, r, logger, err)`. Jangan menulis status
  code untuk error domain secara manual.
- **Pemetaan error** hanya di `httpx.ProblemFor`. Pakai `apperr.New(kind, code, detail)` untuk memberi
  `code` yang stabil dan `detail` yang aman untuk klien. Tabel status ada di
  [Perilaku HTTP API](docs/reference/api-http-behavior.md#pemetaan-error).
- **Tenant**: setiap baca dan tulis data tenant berjalan di dalam
  `db.InTenantTx(ctx, pool, tenantID, fn)` dengan tenant dari sesi. `tenant_id` dan `actor_id`
  tidak pernah diambil dari klien.
- **Log**: pakai `logger.InfoContext(ctx, …)` agar ID request, tenant, dan aktor ikut tercatat.
- **Urutan middleware**: lihat [Rantai request](docs/reference/api-http-behavior.md#rantai-request).
- **Otorisasi**: setiap `operationId` punya policy di `internal/authz/policies.go` (diperiksa saat
  start dan oleh tes). Operasi `ResHandler` wajib memanggil `authz.Require(ctx, action, resource)`
  setelah memuat resource.
- **Mutasi**: jalankan dengan `Deps.InTx` dan catat dengan `audit.Record` di transaksi yang sama.

### Aturan tenant sqlc

`sqlc vet` menegakkan tiga aturan pada setiap query tenant:

- `tenant-where`: predikat WHERE pertama wajib `tenant_id = $n`, atau INSERT mencantumkan `tenant_id`.
- `tenant-no-or`: tidak ada `OR`. Pakai `IN`/`ANY`, perbandingan baris, atau query terpisah.
- `no-block-comment`: tidak ada `/* */`.

Query bernama `Global*` dikecualikan dan direview satu per satu di `sqlc.yaml`. Aturan ini heuristik teks;
RLS adalah lapisan kedua. Rinciannya ada di
[Kode yang dihasilkan dan toolchain API](docs/reference/api-codegen-and-toolchain.md#aturan-tenant-sqlc).

## Web (`apps/web/`)

### Verifikasi web

Jalankan dari `apps/web/`, sebanding dengan perubahan:

| Perubahan | Perintah |
|---|---|
| TypeScript | `bun run typecheck`, `bun run lint`, dan `bun run test` |
| Teks UI | `bun run i18n:extract`, isi terjemahan `id`, `bun run i18n:compile`, lalu `bun run generated:check` |
| Kontrak API | `bun run api:generate`, lalu `bun run api:check-codes` dan `bun run generated:check` |
| Dependensi, konfigurasi Vite, entry point, routing, atau code splitting | `make check-web` dari root: build production dan anggaran bundel |
| Layar | Checklist manual di [Checklist review](docs/design/review-checklist.md#checklist-review) dan journey Playwright di [`journeys/`](journeys/README.md) |

Unit test di `apps/web/tests/` (`bun run test`) hanya menguji logika murni; alasannya ada di
[ADR 0005](docs/decisions/0005-unit-test-web-hanya-logika-murni.md). Perilaku komponen yang rawan
regresi diuji sebagai uji regresi journeys; lihat [Tulis spec journey](docs/how-to/write-journey-spec.md).

### Konvensi kode web

- Bun saja di `apps/web/`. Node, npm, npx, pnpm, dan yarn tidak dipakai.
- Tanpa komentar di kode: `bun run lint` menolak semua komentar kecuali direktif di
  `scripts/comment-policy.js`.
- Selalu periksa tipe dengan `bun run typecheck`. `node_modules/.bin/tsc` adalah TypeScript 6.
- Jangan mengubah `src/api/generated/` dengan tangan; jalankan `bun run api:generate`.
- Semua teks UI melewati Lingui. Kode problem hanya diterjemahkan di `src/api/problem-messages.ts`.
- Field memakai komponen dari `src/components/ui` dan `src/shared`, bukan `<select>`, `<datalist>`,
  atau `type=date/time/month/week/color` asli. Jangan memberi `rounded-*`, tinggi, atau border ke
  kontrol field. ESLint menjaga keduanya (lihat
  [Penjaga ESLint](docs/design/fields-and-pickers.md#penjaga-eslint)).
- `React.lazy` hanya di `src/shared/lib/lazy.ts`; komponen lain memakai `lazyWithRetry`.
- Tidak ada `dangerouslySetInnerHTML`; Markdown dirender dengan `LazySafeMarkdown`.
- Jangan melonggarkan CSP produksi. Style masuk ke CSS atau prop `style`, bukan `<style>` atau
  script inline.
- Untuk menambah komponen shadcn/ui, jalankan `bunx --bun shadcn@latest add NAMA_KOMPONEN`.

Pola per kebutuhan ada di [`apps/web/src/shared/README.md`](apps/web/src/shared/README.md).

## Journey (`journeys/`)

### Perubahan journey

- Perubahan spec hanya menambah atau mengubah file di `journeys/specs/`. Ubah `journeys/lib/`,
  konfigurasi Playwright, dan `journeys/scripts/` dalam perubahan terpisah, karena semua spec bergantung
  padanya.
- Spec harus lulus `bash scripts/lint-goto.sh` dan `bun run typecheck` (dijalankan dari
  `journeys/`).
- Kriteria berhasil tidak boleh dilemahkan agar spec lulus. Bila tujuan hanya tercapai lewat URL,
  kontrol tersembunyi, atau teks yang menyesatkan, biarkan journey gagal dan catat sebagai cacat aplikasi.
- Rekaman yang dibagikan dibuat dalam mode manusiawi (tanpa `JOURNEY_PACE`).

Aturan penulisan spec ada di [Tulis spec journey](docs/how-to/write-journey-spec.md).

## Checklist review

Periksa butir berikut sebelum perubahan dianggap selesai:

- `make check` lulus, dan spec journey yang terdampak lulus bila layar berubah.
- Checklist keamanan dan performa di `specs/05-security-performance-standards.md` sudah dievaluasi.
- Perubahan kontrak API: baseline OpenAPI hanya diperbarui untuk breaking change yang disengaja.
- Perubahan layar: [Checklist review UI](docs/design/review-checklist.md#checklist-review) dan journey role yang
  terdampak lulus dari beranda, tanpa URL yang diketik.
- Teks UI baru punya terjemahan `en` dan `id` dengan istilah dari glosarium.
- Keputusan arsitektur baru dicatat sebagai ADR di [`docs/decisions/`](docs/decisions/README.md).
