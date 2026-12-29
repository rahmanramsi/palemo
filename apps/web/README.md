# Palemo web

Aplikasi web Palemo adalah single-page application (SPA) React yang memakai API Go di
[`api`](../api/README.md) dari origin yang sama.

## Ringkasan

- Stack: React, TanStack Router, TanStack Query, TanStack Form, Zod 4, Lingui (`en`, `id`),
  Tailwind CSS 4, dan shadcn/ui varian Base UI.
- Runtime dan package manager di `web`: Bun saja. Node, npm, npx, pnpm, dan yarn tidak dipakai
  di folder ini.
- Klien API dibuat oleh Orval dari [`../api/openapi.yaml`](../api/openapi.yaml).
- Build produksi berjalan di bawah Content Security Policy (CSP) ketat tanpa `unsafe-inline` dan
  tanpa `unsafe-eval`.

## Prasyarat

- Bun 1.4 atau lebih baru.
- API Palemo berjalan di `http://127.0.0.1:8081` untuk server dev. Untuk menyiapkan API, lihat
  [README API](../api/README.md).

## Jalankan server dev

1. Pasang dependensi:

   ```sh
   bun install
   ```

2. Jalankan server dev Vite:

   ```sh
   bun run dev
   ```

   Server dev meneruskan `/api` dan `/editor` ke API di `PALEMO_API_URL` (default
   `http://127.0.0.1:8081`).

3. Buka URL yang dicetak Vite. Di mode development, halaman masuk menampilkan formulir
   **Sign in as…** untuk masuk sebagai user seed tanpa Ecopa.

Variabel lingkungan web ada di [Klien API dan build web](../../docs/reference/web-client-and-build.md).
Untuk menguji build produksi dari origin yang sama dengan API, lihat
[Deploy biner tunggal](../../docs/how-to/deploy-single-binary.md).

## Perintah umum

| Perintah | Fungsi |
|---|---|
| `bun install` | Memasang dependensi dari `bun.lock`. |
| `bun run dev` | Menjalankan server dev Vite dengan proxy ke API. |
| `bun run build` | Membuat build produksi di `dist/`. |
| `bun run preview` | Menyajikan `dist/` dengan header CSP produksi dan proxy ke API. |
| `bun run typecheck` | Memeriksa tipe dengan TypeScript 7 (`tsc --noEmit`). |
| `bun run lint` | Menjalankan ESLint: aturan React hooks, React Compiler, larangan `dangerouslySetInnerHTML`, dan penjaga field (lihat [Penjaga ESLint](../../docs/design/fields-and-pickers.md#penjaga-eslint)). |
| `bun run test` | Menjalankan unit test di `tests/` dengan runner bawaan Bun. |
| `bun run format` | Merapikan kode dengan Prettier. |
| `bun run format:check` | Memeriksa format Prettier tanpa mengubah file. |
| `bun run i18n:extract` | Mengekstrak pesan Lingui ke `src/locales/{en,id}/messages.po`. |
| `bun run i18n:compile` | Opsional: mengompilasi katalog ke TypeScript. Plugin Vite sudah mengompilasi `.po` saat diimpor. |
| `bun run api:generate` | Membuat ulang `src/api/generated/` dari `../api/openapi.yaml` dengan Orval. |
| `bun run api:check-codes` | Memeriksa bahwa setiap kode problem di kontrak API punya pesan terjemahan. |

Untuk menambah komponen shadcn/ui, jalankan `bunx --bun shadcn@latest add NAMA_KOMPONEN`. Ganti
`NAMA_KOMPONEN` dengan nama komponen di katalog shadcn/ui.

## Verifikasi

Jalankan pemeriksaan yang sebanding dengan perubahan:

| Perubahan | Perintah |
|---|---|
| TypeScript | `bun run typecheck`, `bun run lint`, dan `bun run test` |
| Teks UI | `bun run i18n:extract`, lalu periksa bahwa string baru punya terjemahan `id` |
| Dependensi, konfigurasi Vite, entry point, routing, atau code splitting | `bun run build` |
| Layar | [Checklist review](../../docs/design/review-checklist.md#checklist-review) dan journey Playwright di [`journeys`](../../journeys/README.md) |

Gerbang lengkap dan konvensi kode ada di [CONTRIBUTING](../../CONTRIBUTING.md).

## Dokumen terkait

- [Pola bersama `src/shared`](src/shared/README.md): indeks komponen per kebutuhan.
- [Klien API dan build web](../../docs/reference/web-client-and-build.md): klien API, cache query, CSP,
  bundle awal, dan toolchain.
- [Pedoman UI/UX](../../docs/design/README.md): aturan tampilan, interaksi, dan penulisan UI.
- [Peta layar per journey](../../docs/plans/web-screen-map.md) dan [keputusan arsitektur](../../docs/decisions/README.md).
- [ARCHITECTURE](../../ARCHITECTURE.md): struktur folder dan batas lapisan.
- [Pemecahan masalah](../../docs/how-to/troubleshooting.md): gejala umum di web dan perbaikannya.
