# Palemo

Palemo adalah aplikasi manajemen kinerja dan kerja organisasi: Objective, KPI, Project, Task,
Review, dan Knowledge. Satu instalasi melayani banyak organisasi (tenant) yang datanya terpisah.
User masuk lewat Ecopa, penyedia identitas (OIDC) organisasi.

## Isi repo

| Folder | Isi |
|---|---|
| [`apps/api/`](apps/api/README.md) | API Go, kontrak OpenAPI, migrasi PostgreSQL, dan penyajian aplikasi web dari satu origin. |
| [`apps/web/`](apps/web/README.md) | Aplikasi web React (SPA) dengan Bun, TanStack, Lingui, dan shadcn/ui. |
| [`journeys/`](journeys/README.md) | Uji Playwright yang menjalankan dan merekam setiap user journey. |
| [`docs/`](docs/README.md) | Panduan, referensi, penjelasan, dan keputusan arsitektur. |
| `specs/` | Spesifikasi produk, termasuk standar keamanan dan performa. |

## Mulai cepat

Prasyarat: Docker dengan Compose, Go (versi di `apps/api/go.mod`), Bun 1.4 atau lebih baru, `make`, dan
`curl`.

Jalankan API di satu terminal:

```sh
cd apps/api
make db-up && docker compose up -d seaweedfs
make tools && make migrate-up && make seed-dev
make run
```

Jalankan aplikasi web di terminal lain:

```sh
cd apps/web
bun install
bun run dev
```

Buka URL yang dicetak Vite. API berjalan di `http://127.0.0.1:8081`; periksa dengan
`curl -i http://127.0.0.1:8081/readyz`.

Postgres Palemo memakai port `55432`.

## Login dev

Di mode development, halaman masuk menampilkan formulir **Sign in as…**. Pilih salah satu user
seed: `admin@palemo.test`, `manager@palemo.test`, `supervisor@palemo.test`, atau
`staff@palemo.test`.

Login dev hanya ada di build dengan tag `devlogin` (`make run`) dan hanya aktif bila
`APP_ENV=development`. Build produksi (`make build`) tidak berisi login dev.

## Dokumentasi

- [Arsitektur](ARCHITECTURE.md): codemap, batas lapisan, dan invariant.
- [Panduan kontribusi](CONTRIBUTING.md): gerbang verifikasi dan konvensi kode.
- [Indeks dokumentasi](docs/README.md): panduan langkah, referensi, penjelasan, dan keputusan.
- [User journey](docs/journeys/README.md): aturan journey, indeks ID, dan katalog per role.
- [Pedoman UI/UX](docs/design/README.md): aturan tampilan, interaksi, dan penulisan UI.
- [Keputusan arsitektur](docs/decisions/README.md): ADR bernomor, satu keputusan per file.
- [Peta layar per journey](docs/plans/web-screen-map.md): tempat setiap layar web.
- [Integrasi Ecopa](apps/api/ECOPA.md): SSO, webhook, onboarding, dan rekonsiliasi.

Standar keamanan dan performa untuk seluruh produk ada di
[`specs/05-security-performance-standards.md`](specs/05-security-performance-standards.md).
