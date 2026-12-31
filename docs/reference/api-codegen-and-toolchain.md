# Kode yang dihasilkan dan toolchain API

Referensi kode hasil generate (sqlc dan oapi-codegen), aturan tenant `sqlc vet`, dan versi tool yang
dipin di `api`.

## Kode yang dihasilkan

| Sumber | Konfigurasi | Output | Target |
|---|---|---|---|
| `db/migrations`, `internal/auth/devlogindb/dev_login.sql`, dan `db/queries/*.sql` | `sqlc.yaml` | `internal/platform/db/q` | `sqlc-generate`, `sqlc-vet`, `sqlc-diff` |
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
| golangci-lint | `v2.16.0` | binary rilis di `.bin/` root repo, SHA-256 dari [`scripts/tools.lock`](../../scripts/tools.lock) |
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
