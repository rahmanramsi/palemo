# Palemo v2 web

Aplikasi web Palemo v2 adalah single-page application (SPA) React yang memakai API Go di
[`v2/api`](../api/README.md) dari origin yang sama. Dokumen ini menjelaskan cara menjalankan,
memeriksa, dan membangun aplikasi web.

Dokumen terkait:

- [Rencana web](PLAN.md): keputusan arsitektur, peta layar per journey, dan struktur kode.
- [Pedoman UI/UX](UX-GUIDELINES.md): aturan tampilan, interaksi, dan penulisan UI.
- [Pola bersama `src/shared`](src/shared/README.md): komponen dan pola yang dipakai semua fitur.

## Ringkasan

- Stack: React, TanStack Router, TanStack Query, TanStack Form, Zod 4, Lingui (`en`, `id`),
  Tailwind CSS 4, dan shadcn/ui varian Base UI.
- Runtime dan package manager di `v2/web`: Bun saja. Node, npm, npx, pnpm, dan yarn tidak dipakai
  di folder ini.
- Klien API dibuat oleh Orval dari [`../api/openapi.yaml`](../api/openapi.yaml).
- Build produksi berjalan di bawah Content Security Policy (CSP) ketat tanpa `unsafe-inline` dan
  tanpa `unsafe-eval`.

## Prasyarat

- Bun 1.4 atau lebih baru.
- API Palemo v2 berjalan di `http://127.0.0.1:8081` untuk server dev. Untuk menyiapkan API, lihat
  [Mulai cepat di README API](../api/README.md#mulai-cepat).

## Menjalankan server dev

1. Pasang dependensi:

   ```sh
   bun install
   ```

2. Jalankan server dev Vite:

   ```sh
   bun run dev
   ```

   Server dev meneruskan `/api` dan `/editor` ke API. `changeOrigin` sengaja dimatikan agar API
   melihat header `Origin` dan `Sec-Fetch-Site` asli dari browser. API memakai kedua header itu
   sebagai perlindungan CSRF tanpa token.

3. Buka URL yang dicetak Vite. Di mode development, halaman masuk menampilkan formulir
   **Sign in as…** untuk masuk sebagai user seed tanpa Ecopa.

Untuk menguji build produksi dari origin yang sama dengan API, lihat
[Aplikasi web dari origin yang sama](../api/README.md#aplikasi-web-dari-origin-yang-sama).

## Konfigurasi

| Variabel | Default | Keterangan |
|---|---|---|
| `PALEMO_API_URL` | `http://127.0.0.1:8081` | Target proxy `/api` dan `/editor` untuk `bun run dev` dan `bun run preview`. Host dan port-nya sama dengan `HTTP_ADDR` di `v2/api/.env.example` (`127.0.0.1:8081`). |
| `VITE_APP_VERSION` | `import.meta.env.MODE` (mis. `production`) | Nilai `app_version` di laporan error browser. |

## Perintah umum

| Perintah | Fungsi |
|---|---|
| `bun install` | Memasang dependensi dari `bun.lock`. |
| `bun run dev` | Menjalankan server dev Vite dengan proxy ke API. |
| `bun run build` | Membuat build produksi di `dist/`. |
| `bun run preview` | Menyajikan `dist/` dengan header CSP produksi dan proxy ke API. |
| `bun run typecheck` | Memeriksa tipe dengan TypeScript 7 (`tsc --noEmit`). |
| `bun run lint` | Menjalankan ESLint: aturan React hooks, React Compiler, larangan `dangerouslySetInnerHTML`, dan penjaga field (lihat [Penjaga ESLint](UX-GUIDELINES.md#penjaga-eslint)). |
| `bun run format` | Merapikan kode dengan Prettier. |
| `bun run format:check` | Memeriksa format Prettier tanpa mengubah file. |
| `bun run i18n:extract` | Mengekstrak pesan Lingui ke `src/locales/{en,id}/messages.po`. |
| `bun run i18n:compile` | Opsional: mengompilasi katalog ke TypeScript. Plugin Vite sudah mengompilasi `.po` saat diimpor. |
| `bun run api:generate` | Membuat ulang `src/api/generated/` dari `../api/openapi.yaml` dengan Orval. |
| `bun run api:check-codes` | Memeriksa bahwa setiap kode problem di kontrak API punya pesan terjemahan. |

## Verifikasi

Jalankan pemeriksaan yang sebanding dengan perubahan:

- Perubahan TypeScript: `bun run typecheck`, `bun run lint`, dan `bun run test`.
- Tanpa komentar di kode: `bun run lint` menolak semua komentar kecuali direktif di `scripts/comment-policy.js`.
- Perubahan teks UI: `bun run i18n:extract`, lalu periksa bahwa string baru punya terjemahan `id`.
- Perubahan dependensi, konfigurasi Vite, entry point, routing, atau code splitting:
  `bun run build`.
- Perubahan layar: checklist manual di
  [Checklist review](UX-GUIDELINES.md#checklist-review) dan journey Playwright di
  [`v2/journeys`](../journeys/README.md).

Unit test hanya untuk logika murni di `tests/` (`bun run test`, runner bawaan Bun, mis. formatter
waktu relatif `src/shared/lib/relative-age.ts`). Kualitas layar dijaga dengan checklist manual dan
journey yang direkam. Perilaku komponen yang rawan regresi diuji di aplikasi uji yang sama lewat
[uji regresi journeys](../journeys/README.md#uji-regresi-komponen), mis. menu baris yang tetap terbuka saat
daftar dimuat ulang (D-27).

## Struktur folder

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
  styles/               token, tema, preset tone terang/gelap, gaya dasar
public/theme-init.js    script pertama di <head>: memasang tema, tone, dan bahasa sebelum render
scripts/                skrip pemeriksaan (check-problem-codes.ts)
```

Untuk menambah komponen shadcn/ui, jalankan `bunx --bun shadcn@latest add NAMA_KOMPONEN`. Ganti
`NAMA_KOMPONEN` dengan nama komponen di katalog shadcn/ui. Toast memakai komponen `toast` dan drawer
memakai komponen `drawer` dari Base UI; Sonner dan Vaul tidak dipakai.

## Klien API

- `bun run api:generate` membaca `../api/openapi.yaml` dan menulis `src/api/generated/`:
  - `endpoints/TAG/TAG.ts`: fungsi fetch dan hook TanStack Query v5;
  - `model/`: tipe;
  - `zod/TAG/TAG.zod.ts`: skema Zod.

  `TAG` adalah tag operasi di kontrak OpenAPI. Kontrak dimiliki `v2/api` dan tidak diubah dari
  folder ini. Hasil generate di-commit dan dikecualikan dari Prettier dan ESLint. Jangan mengubahnya
  dengan tangan; jalankan ulang generator.
- Setiap request melewati mutator `apiFetch` di `src/api/client.ts`:
  - origin yang sama, dengan prefix `/api/v1` dari `servers` di kontrak;
  - `credentials: 'same-origin'`, tanpa token CSRF;
  - respons sukses berupa resource itu sendiri; `204` dan `202` menghasilkan `undefined`;
  - respons non-2xx menghasilkan `ApiError` dengan `status`, `code`, `title`, `detail`, `type`,
    `requestId`, `errors[]`, dan `retryAfter`. Percabangan dan terjemahan memakai `code`.
- Query menerima `signal` dari TanStack Query sehingga request basi dibatalkan.
- Header `Idempotency-Key` dan `If-Match` adalah `headers` bertipe di variabel mutasi. Pakai
  `idempotencyKeyHolder()` (satu key per aksi user, dipakai ulang saat retry, `reset()` setelah
  sukses atau setelah isi berubah) dan `ifMatch(version)`.
- Error browser dilaporkan oleh `src/app/error-reporter.ts` ke `POST /api/v1/client-errors`:
  - `installErrorReporter()` dipanggil sekali di `src/main.tsx`, dan `reportError(error)` dipanggil
    dari error boundary React;
  - paling banyak 5 laporan per menit, dan setiap error yang sama hanya sekali per pemuatan halaman;
  - path dikirim tanpa query, dengan ID diganti `:id`; email, angka panjang, dan query URL dihapus;
  - pembatalan request dan `ApiError` 4xx tidak dilaporkan;
  - laporan dikirim dengan `fetch` biasa (`src/app/error-report-send.ts`), bukan
    `reportClientError` hasil generate, agar laporan tidak pernah mengganti ID request terakhir yang
    sedang dilaporkan dan tidak bisa berulang lewat mutator;
  - `error-report-send.ts` diimpor statis, karena chunk lazy bisa gagal dimuat tepat saat laporan
    paling dibutuhkan (offline, atau sesaat setelah deploy).
- `src/api/me-session.ts` sengaja menduplikasi `GET` dan `PATCH /me` di luar modul hasil generate
  `endpoints/me`. Mengimpor modul `me` hasil generate dari entry akan menarik hook query My work dan
  Reviews ke bundle awal. Modul ini wajib memakai URL, query key, dan tipe yang sama dengan klien
  hasil generate.
- Respons `PATCH` KPI tanpa perubahan nyata tetap `200` dengan versi dan ETag yang sama, tanpa entri
  audit. Klien memperlakukannya sebagai sukses; hanya `412` yang berarti konflik.

## Content Security Policy produksi

API menyajikan `index.html` dengan `Cache-Control: no-cache` dan CSP ketat. Kebijakan yang dikirim
API ada di `buildCSP` dalam `v2/api/internal/web/web.go`. `bun run preview` memakai salinan
kebijakan di `vite.config.ts` (`productionCsp`) agar build produksi bisa diuji tanpa API. Ubah
keduanya bersamaan.

Hal yang membuat kebijakan ketat ini bekerja:

- `index.html` tidak berisi script atau style inline. Script tema dimuat dari
  `public/theme-init.js`.
- `build.assetsInlineLimit: 0` mencegah aset menjadi URI `data:`.
- Font di-self-host (`@fontsource-variable/dm-sans`, `@fontsource-variable/manrope`), tanpa CDN font.
- `style-src 'unsafe-inline'` tidak diperlukan. Base UI hanya menyisipkan satu elemen `<style>`
  (`.base-ui-disable-scrollbar`). `src/app/App.tsx` membungkus aplikasi dengan
  `<CSPProvider disableStyleElements>`, dan aturan itu didefinisikan di `src/styles/globals.css`.
  Style dinamis lain (posisi, variabel CSS toast dan drawer) dipasang lewat prop `style` React, yaitu
  CSSOM, yang tidak dibatasi CSP.
- `unsafe-eval` tidak diperlukan. Zod 4 mencoba `new Function` untuk JIT; `src/app/zod-config.ts`
  memanggil `z.config({ jitless: true })` sebelum parsing apa pun.
- Server dev Vite menyisipkan style inline untuk HMR. CSP hanya berlaku di build produksi.

`require-trusted-types-for 'script'` belum diterapkan.

## Bundle awal

Shell dan entry chunk punya anggaran ukuran. Aturan berikut menjaga kode yang jarang dipakai tetap
di luar entry chunk:

- `ResponsiveDialog`, `SideSheet`, `ConfirmDialog`, dialog buat task, dan
  `components/ui/calendar.tsx` (react-day-picker dan date-fns) hanya boleh diimpor dari modul yang
  dimuat lazy (`lazyWithRetry`). Komponen itu menarik primitif Dialog, Drawer, dan Calendar.
- Modul yang boleh diimpor kode eager sengaja kecil dan tanpa UI: `use-overlay-param.ts`,
  `task-parent.ts`, `page-heading-id.ts`, dan `toast-manager.ts`.
- `list-memory-store.ts` dan `legacy-search.ts` adalah modul terpisah, agar entry chunk tidak ikut
  menarik kode baca dan tulis pencarian tersimpan.
- Komponen shell kecil yang hanya render ulang bersama shell (`BottomNavItem`, `NavBadge`,
  `Sidebar`, `SidebarLink`, `SidebarNavLists`, dan UI error) memakai direktif `"use no memo"`.
  Memoisasi compiler di sana hanya menambah byte entry chunk.
- UI khusus dev (`dev-login-form.tsx`, `dev-preview.tsx`) memakai label bahasa Inggris biasa, bukan
  pesan Lingui, agar teks dev tidak masuk katalog produksi. UI ini hanya diimpor di balik
  `import.meta.env.DEV`.
- Slot komponen lazy (`shell-timer-slots.tsx`, `task-timer-slot.tsx`) tidak memakai anotasi
  `/* @__PURE__ */` pada pemanggilan `lazyWithRetry`. Semua slot yang diekspor saat ini dipakai,
  jadi tidak ada yang hilang. Slot yang tidak dipakai tidak akan dibuang tree-shaking; bila itu
  diperlukan, tandai `lazyWithRetry` sebagai bebas efek samping di konfigurasi bundler.

## React Compiler

- React Compiler tidak mengoptimalkan value block (`||`, `?:`, `?.`) di dalam `try`/`catch`. Bangun
  payload request sebelum `try` di handler submit.
- Aksi timer di `task-timer-control.tsx` ditulis sebagai rantai promise
  (`runAsPromiseChainForReactCompiler`), bukan `try`/`catch`, karena alasan yang sama.
- `FormField` berlangganan `field.store` lewat `useStore` dan tidak membaca `field.state` langsung,
  agar memoisasi compiler tidak pernah melihat objek mutable yang basi.

## Cache query dan invalidasi

- `QueryClient` tidak pernah mengulang `4xx`, kecuali `429` dan `409 lock_timeout`. Karena itu
  `400 invalid_cursor` langsung ditangani `useInvalidCursorReset`, yang menghapus `cursor` dari URL
  dan kembali ke halaman pertama.
- Mengubah zona waktu organisasi meng-invalidate semua query, karena server menurunkan hari ini,
  filter jatuh tempo, minggu, dan risiko dari zona itu.
- Arsip dan pembatalan arsip divisi menandai semua query basi tanpa refetch, lalu meng-invalidate
  daftar dan jumlah yang terkait divisi agar query yang sedang tampil di layar dimuat ulang.
- Menghapus knowledge membuang cache detailnya hanya setelah navigasi keluar. Bila dibuang lebih
  dulu, halaman yang masih terbuka memuat ulang detail itu dan menampilkan "not found".
- Menautkan dan melepas knowledge meng-invalidate detail target, semua detail task untuk target KPI
  atau project (knowledge terkait diwarisi task), detail item knowledge, dan semua daftar Activity
  yang sudah dimuat, karena penautan tidak mengubah versi apa pun.
- `DELETE /users/{id}/sessions` idempoten menurut kontrak, jadi tidak mengirim `Idempotency-Key` dan
  tidak meng-invalidate cache.

## Form edit

- Form edit objective, pernyataan (visi dan misi), dan KPI hanya mengirim field yang berbeda dari
  nilai saat form dibuka. Setelah `412` dan **Load latest version**, field basi yang tidak disentuh
  tidak pernah menimpa perubahan orang lain; record yang dimuat ulang hanya memberi versi baru untuk
  `If-Match`.
- Syarat lintas field (mis. `requireDivision` di `taskCreateFormSchema`) ditulis di skema tingkat
  form, bukan di validator field. TanStack Form berhenti di validator field yang tidak valid sebelum
  menjalankan skema form, sehingga error field lain tidak muncul pada submit pertama.
- Error `422` berbasis indeks dipetakan kembali menurut urutan pengiriman. Di `people-sheet`,
  `people[i].user_id` berurutan anggota lalu reviewer. Di `weight-editor`, `weights[i].weight` adalah
  baris ke-`i` dalam urutan KPI.

## Objective dan KPI

- Pakai `Kpi.actual_source_v2` dan `actualSourceV2Labels`, jangan `actual_source` lama, yang
  melaporkan KPI berbasis check-in sebagai `manual`.
- Detail objective memuat seluruh KPI dalam satu request terbatas (paling banyak 50 menurut
  kontrak), karena editor bobot, deep link `#kpi-ID`, dan batas 50 membutuhkan semua KPI. UI
  menampilkan 10 pertama dengan **View all KPIs (n)**.
- Grafik KPI memutus garis aktual pada periode yang sudah dimulai tanpa check-in. Di periode itu
  `actual_to_date` mengulang nilai sebelumnya dan akan menggambar segmen datar palsu.
- Bantuan pencapaian agregat (objective, misi, dashboard) menyebut bahwa setiap KPI dihitung paling
  banyak 120% (`KPI_ACHIEVEMENT_CAP`, cermin nilai API, hanya untuk teks). Klien tidak pernah
  menghitung ulang atau menjepit nilai pencapaian, dan bantuan batas itu tidak pernah ditampilkan di
  samping pencapaian mentah satu KPI.
- Mengarsipkan misi yang masih dipakai objective tahun berjalan meminta konfirmasi di dalam dialog
  pernyataan. Bila jumlah ringkasannya tidak diketahui (permintaan gagal), konfirmasi tetap diminta.

## Knowledge

- Baris daftar knowledge diberi key per himpunan hasil (filter dan cursor, atau key terpisah selama
  data placeholder tampil), sehingga perubahan filter tidak pernah memindahkan node DOM yang dipakai
  ulang. Ini menghilangkan layout shift di ponsel.
- Pemilih **Share with** tidak pernah membuka daftar di atas field. Saat dibuka, field digulir ke
  atas (`scroll-mb-72`, sama dengan tinggi maksimum daftar) atau daftar diperkecil ke
  `--available-height`, sehingga daftar tidak pernah menutupi label.
- Scroll-into-view pada `autoOpen` di `KnowledgeLinksSection` tidak dibatalkan saat cleanup. Proses
  itu berhenti sendiri setelah 2,5 detik atau saat user menggulir. Saat StrictMode menjalankan efek
  untuk kedua kalinya, efek itu langsung kembali tanpa menggulir lagi.
- Jembatan host Wordcraft (rilis 0.21.0): editor mengirim `wordcraft:ready`, `wordcraft:save`,
  `wordcraft:dirty`, dan `wordcraft:failed`; aplikasi mengirim `wordcraft:open`. Simpan `.docx` atau
  `.docm` diunggah; ekspor lain diunduh. Simpan dari host memakai `file.saveAs` dengan nama dokumen
  Word, agar retry tidak pernah menunggu file `.md`.

## Ketahanan pemuatan chunk

- Bila chunk route gagal dimuat saat offline, `router.ts` memasang penanda TanStack
  `tanstack_router_reload:PESAN`, sehingga UI error route (dengan **Try again**) tampil, bukan reload
  yang berakhir di halaman offline browser.
- Untuk chunk komponen, lihat `src/shared/README.md` §3.1.

## Zona waktu dan pencarian tersimpan

- Opsi zona waktu kembali ke zona Indonesia ditambah zona yang tersimpan bila
  `Intl.supportedValuesOf` tidak tersedia. UTC ditambahkan bila engine tidak mencantumkannya.
- Pencarian daftar yang diingat (`list-memory.ts`) disimpan di `sessionStorage` per tab, hanya
  berisi filter (tidak pernah data record), dan membuang parameter overlay URL (dialog dan sheet)
  agar breadcrumb tidak pernah membuka ulang dialog. Data ini dihapus saat keluar, saat redirect
  `401` ke halaman masuk, dan saat sinyal keluar dari tab lain.

## Gaya

- Urutan impor `src/styles/globals.css` penting: `theme`, `tokens`, `tones-light`, `tones-dark`,
  lalu `base`. File yang lebih belakang menimpa file sebelumnya pada spesifisitas yang sama. Varian
  kustom `pointer-coarse` juga berlaku di bawah `48rem` dan menggantikan varian bawaan Tailwind.
- Nilai `size-adjust` pada `@font-face` fallback di `theme.css` berasal dari rata-rata lebar advance
  sampel campuran teks Inggris dan Indonesia: DM Sans 0,4527em, Manrope 0,4290em, dan Arial
  0,4382em.

## TypeScript 7 dan parser ESLint

- `typescript7` (alias `typescript@7.0.2`) adalah pemeriksa tipe yang dipanggil `bun run typecheck`.
- `typescript` 6.0.3 hanya ada karena `@typescript-eslint/parser` membutuhkan
  `typescript >=4.8.4 <6.1.0`, dan TypeScript 7.0 tidak punya JS API.
- Akibatnya `node_modules/.bin/tsc` adalah TypeScript 6. Selalu pakai `bun run typecheck`.
- Saat typescript-eslint mendukung TypeScript 7.1 atau lebih baru, hapus alias dan jadikan
  `typescript` versi 7.

## Pemecahan masalah

Bagian berikut menjelaskan gejala yang umum dan penyebabnya.

### Editor menampilkan error tipe yang berbeda dari `bun run typecheck`

Editor memakai TypeScript 6 dari `node_modules/typescript`. Arahkan versi TypeScript editor ke `node_modules/typescript7`.

### Request `/api` dari server dev ditolak dengan `403`

API menolak origin yang tidak dikenalnya. Pastikan `PALEMO_API_URL` menunjuk ke API yang benar, dan tambahkan origin server dev ke `TRUSTED_ORIGINS` di `v2/api/.env`.

### Formulir masuk dev tidak muncul

Formulir itu hanya ada di build development (`import.meta.env.DEV`). Build produksi di `dist/` hanya menyediakan login Ecopa.

### Browser melaporkan pelanggaran CSP setelah build

Cari elemen `<style>` atau script inline baru, atau aset yang menjadi URI `data:`. Jangan melonggarkan CSP; pindahkan style ke CSS atau prop `style`.
