# Palemo v2 API

API Palemo v2 ditulis dalam Go. API melayani kontrak [`openapi.yaml`](openapi.yaml), aplikasi web, dan
editor knowledge dari satu origin.

## Ringkasan

- Go 1.27, pgx v5, PostgreSQL 18 dengan Row-Level Security, sqlc, dan oapi-codegen. Error memakai
  problem+json (RFC 9457) dengan `request_id`.
- Setiap data tenant dibaca dan ditulis di dalam transaksi tenant. Tenant dan aktor selalu diambil
  dari sesi, tidak pernah dari klien.
- Login produksi lewat Ecopa, penyedia identitas (OIDC) yang menentukan organisasi user. Setiap
  organisasi Ecopa terhubung ke satu tenant Palemo. Login dev hanya ada di build dengan tag `devlogin` dan hanya aktif bila
  `APP_ENV=development`.

## Prasyarat

- Go: versi di `go.mod` (`toolchain go1.27.5`) diunduh otomatis bila `GOTOOLCHAIN=auto`.
- Docker dengan Compose (untuk Postgres, SeaweedFS, dan Keycloak lokal), `make`, dan `curl`.
- File `.env` di folder ini. Bila tidak ada, target `make` memakai `.env.example`.

## Mulai cepat

Jalankan perintah berikut dari `v2/api`:

```sh
make db-up                         # Postgres 18 di 127.0.0.1:55432 (compose project palemo_v2)
docker compose up -d seaweedfs     # object storage dokumen knowledge, API S3 di 127.0.0.1:58333
make tools                         # golangci-lint dan CLI migrate ke .bin/
make migrate-up                    # migrasi sebagai palemo_owner
make seed-dev                      # opsional: data dev, idempoten
make run                           # API dengan login dev di 127.0.0.1:8081
```

Port `5432` adalah database aplikasi lama (aplikasi Laravel di root repo). Jangan pernah memakainya.

Seed dev berisi tenant "Palemo Dev" dan divisi "Operations". Divisi itu disupervisi
`supervisor@palemo.test`, dan `staff@palemo.test` adalah anggota tim "Ops Team". Seed juga berisi KPI
realisasi Operations serta user `admin@`, `manager@`, `supervisor@`, dan `staff@palemo.test`.

Periksa bahwa API hidup dan siap:

```sh
curl -i http://127.0.0.1:8081/livez
curl -i http://127.0.0.1:8081/readyz
```

### Masuk dengan login dev

```sh
curl -i -X POST http://127.0.0.1:8081/api/v1/auth/dev-login \
  -H 'Origin: http://127.0.0.1:8081' -H 'Content-Type: application/json' \
  -d '{"email":"admin@palemo.test"}'
curl -i http://127.0.0.1:8081/api/v1/me -H 'Cookie: palemo_session_dev=TOKEN'
```

Ganti `TOKEN` dengan nilai cookie dari header `Set-Cookie` di respons login. Respons login berisi `Me`.

- Nama cookie `palemo_session_dev` berlaku bila `PALEMO_PUBLIC_ORIGIN` berskema `http` di development,
  seperti di `.env.example`. Dengan origin `https`, nama cookie-nya `__Host-palemo_session`. Untuk
  Safari dan WebKit, lihat [Pemecahan masalah](../docs/how-to/troubleshooting.md#login-ecopa-di-safari-atau-webkit-gagal-dengan-ecopa_state_invalid).
- Email yang tidak dikenal, dinonaktifkan, atau ambigu mendapat `422` yang sama
  (`errors[0].code = login_failed`).
- Login dibatasi 10 percobaan per menit per IP.
- `make build` (produksi) tidak memakai tag `devlogin`. Biner hanya berisi stub yang membalas `404`
  untuk `POST /api/v1/auth/dev-login`.

## Perintah umum

Jalankan `make help` untuk daftar lengkap target.

| Perintah | Fungsi |
|---|---|
| `make run` | Menjalankan API dengan login dev (tag `devlogin`). |
| `make build` | Membangun `bin/api` produksi tanpa kode login dev. |
| `make migrate-up` | Menerapkan semua migrasi. Perintah migrasi lain ada di [README database](db/README.md). |
| `make seed-dev` | Mengisi data dev secara idempoten sebagai role owner. |
| `make generate` | Membuat ulang kode sqlc dan oapi-codegen. |
| `make test` | `go test -race`; tes keamanan memakai Postgres dari `compose.yaml`. |
| `make test-security` | Tes keamanan inti saja (`internal/securitytest` dan `internal/server`), dengan dan tanpa tag. |

## Variabel penting

| Variabel | Keterangan |
|---|---|
| `APP_ENV` | Wajib: `development`, `test`, atau `production`. |
| `DATABASE_URL` | Wajib. Koneksi runtime sebagai `palemo_app` (`NOBYPASSRLS`). |
| `MIGRATE_DATABASE_URL` | Koneksi `palemo_owner` untuk migrasi dan tes, tidak pernah oleh API. |
| `TRUSTED_ORIGINS` | Origin tambahan yang diizinkan, mis. server dev Vite. |
| `WEB_DIST_DIR` | Build SPA, default `../web/dist`. |
| `PALEMO_OBJECT_STORE_*` | Endpoint, bucket, dan kredensial S3 dokumen knowledge. |

Daftar lengkap, nilai default, dan batasnya ada di [Konfigurasi API](../docs/reference/api-config.md).

## Verifikasi

Jalankan CI lokal sebelum perubahan diterima:

```sh
make check
```

Isi pemeriksaan, tes keamanan inti, target tes lain (`test-devlogin`, `fuzz`, `fuzz-cursor`, `rls-bench`,
`handlers-fallback`), dan konvensi kode ada di [Panduan kontribusi](../CONTRIBUTING.md).

## Dokumen terkait

- [Arsitektur](../ARCHITECTURE.md): struktur folder, rantai request, dan invariant tenant.
- [Model keamanan tenant](../docs/explanation/tenant-security-model.md): konteks request, principal, dan audit.
- [Perilaku HTTP API](../docs/reference/api-http-behavior.md): probe, shutdown, timeout, error, dan paginasi.
- [Kode yang dihasilkan dan toolchain](../docs/reference/api-codegen-and-toolchain.md) dan
  [Perbarui baseline OpenAPI](../docs/how-to/update-openapi-baseline.md).
- [Deploy biner tunggal](../docs/how-to/deploy-single-binary.md): biner produksi dan aplikasi web dari origin yang sama.
- Setup opsional: [Siapkan editor Wordcraft](../docs/how-to/wordcraft-editor.md), [Siapkan object storage dokumen Knowledge](../docs/how-to/object-storage.md),
  dan [Uji SSO Ecopa lokal dengan Keycloak](../docs/how-to/local-sso-keycloak.md).
- [Database](db/README.md), [Pemecahan masalah](../docs/how-to/troubleshooting.md), dan
  [Keputusan arsitektur](../docs/decisions/README.md).
- [Keputusan arsitektur](../docs/decisions/README.md), [rencana API](../docs/plans/api-plan.md), [Integrasi Ecopa](ECOPA.md), [Catatan OpenAPI](docs/openapi-notes.md), dan
  [Praktik Go](research/go-best-practices.md).
- Standar keamanan dan performa: `specs/05-security-performance-standards.md` di root repo.
