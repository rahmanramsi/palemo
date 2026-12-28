# Palemo v2

Palemo v2 adalah aplikasi manajemen kinerja dan kerja organisasi: Objective, KPI, Project, Task,
Review, dan Knowledge. Satu instalasi melayani banyak organisasi (tenant) yang datanya terpisah.
User masuk lewat Ecopa, penyedia identitas (OIDC) organisasi.

Palemo v2 adalah penulisan ulang dengan API Go dan aplikasi web React. Aplikasi lama
(Laravel) ada di branch `main`; tidak dipakai dan tidak dimigrasikan.

## Isi repo

| Folder | Isi |
|---|---|
| [`api/`](api/README.md) | API Go, kontrak OpenAPI, migrasi PostgreSQL, dan penyajian aplikasi web dari satu origin. |
| [`web/`](web/README.md) | Aplikasi web React (SPA) dengan Bun, TanStack, Lingui, dan shadcn/ui. |
| [`journeys/`](journeys/README.md) | Uji Playwright yang menjalankan dan merekam setiap user journey. |
| [`docs/`](docs/README.md) | Panduan, referensi, penjelasan, dan keputusan arsitektur. |
| `specs/` | Spesifikasi produk awal. Standar keamanan dan performanya tetap berlaku. |

## Mulai cepat

Prasyarat: Docker dengan Compose, Go (versi di `api/go.mod`), Bun 1.4 atau lebih baru, `make`, dan
`curl`.

Jalankan API di satu terminal:

```sh
cd api
make db-up && docker compose up -d seaweedfs
make tools && make migrate-up && make seed-dev
make run
```

Jalankan aplikasi web di terminal lain:

```sh
cd web
bun install
bun run dev
```

Buka URL yang dicetak Vite. API berjalan di `http://127.0.0.1:8081`; periksa dengan
`curl -i http://127.0.0.1:8081/readyz`.

Postgres Palemo v2 memakai port `55432`. Port `5432` milik database aplikasi lama; jangan pakai
port itu.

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
- [Integrasi Ecopa](api/ECOPA.md): SSO, webhook, onboarding, dan rekonsiliasi.
- [Log](docs/log/README.md): log kerja, evaluasi, hasil journey, dan daftar cacat.

Standar keamanan dan performa untuk seluruh produk ada di
[`specs/05-security-performance-standards.md`](specs/05-security-performance-standards.md).
