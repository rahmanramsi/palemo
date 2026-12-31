# Klien API dan build web

Referensi ini memuat perilaku klien API, cache query, build produksi, dan toolchain aplikasi web
Palemo (`web`). Cara menjalankan aplikasi ada di [README web](../../apps/web/README.md).

## Variabel lingkungan

| Variabel | Default | Keterangan |
|---|---|---|
| `PALEMO_API_URL` | `http://127.0.0.1:8081` | Target proxy `/api` dan `/editor` untuk `bun run dev` dan `bun run preview`. Host dan port-nya sama dengan `HTTP_ADDR` di `apps/api/.env.example` (`127.0.0.1:8081`). |
| `VITE_APP_VERSION` | `import.meta.env.MODE` (mis. `production`) | Nilai `app_version` di laporan error browser. |

Server dev meneruskan `/api` dan `/editor` ke API dengan `changeOrigin` dimatikan. Dengan begitu API
melihat header `Origin` dan `Sec-Fetch-Site` asli dari browser. API memakai kedua header itu sebagai
perlindungan CSRF tanpa token.

## Kode klien hasil generate

`bun run api:generate` membaca `../api/openapi.yaml` dengan Orval dan menulis `src/api/generated/`:

- `endpoints/TAG/TAG.ts`: fungsi fetch dan hook TanStack Query v5.
- `model/`: tipe.
- `zod/TAG/TAG.zod.ts`: skema Zod.

`TAG` adalah tag operasi di kontrak OpenAPI. Kontrak dimiliki `api` dan tidak diubah dari
`web`. Hasil generate di-commit dan dikecualikan dari Prettier dan ESLint. Jangan mengubahnya
dengan tangan; jalankan ulang generator.

## Mutator `apiFetch`

Setiap request melewati mutator `apiFetch` di `src/api/client.ts`:

- Origin yang sama, dengan prefix `/api/v1` dari `servers` di kontrak.
- `credentials: 'same-origin'`, tanpa token CSRF.
- Respons sukses berupa resource itu sendiri; `204` dan `202` menghasilkan `undefined`.
- Respons non-2xx menghasilkan `ApiError` dengan `status`, `code`, `title`, `detail`, `type`,
  `requestId`, `errors[]`, dan `retryAfter`. Percabangan dan terjemahan memakai `code`.

Query menerima `signal` dari TanStack Query sehingga request basi dibatalkan.

Header `Idempotency-Key` dan `If-Match` adalah `headers` bertipe di variabel mutasi. Pakai
`idempotencyKeyHolder()` dan `ifMatch(version)`. `idempotencyKeyHolder()` memberi satu key per aksi
user, memakai ulang key itu saat retry, dan memerlukan `reset()` setelah sukses atau setelah isi
berubah.

## Laporan error browser

`src/app/error-reporter.ts` melaporkan error browser ke `POST /api/v1/client-errors`:

- `installErrorReporter()` dipanggil sekali di `src/main.tsx`. Error boundary React memanggil
  `reportError(error)`.
- Paling banyak 5 laporan per menit. Error yang sama hanya dilaporkan sekali per pemuatan halaman.
- Path dikirim tanpa query, dengan ID diganti `:id`. Email, angka panjang, dan query URL dihapus.
- Pembatalan request dan `ApiError` 4xx tidak dilaporkan.
- Laporan dikirim dengan `fetch` biasa (`src/app/error-report-send.ts`), bukan
  `reportClientError` hasil generate. Dengan begitu laporan tidak pernah mengganti ID request
  terakhir yang sedang dilaporkan dan tidak bisa berulang lewat mutator.
- `error-report-send.ts` diimpor statis. Chunk lazy bisa gagal dimuat tepat saat laporan paling
  dibutuhkan: saat offline, atau sesaat setelah deploy.

## Modul sesi `me-session.ts`

`src/api/me-session.ts` sengaja menduplikasi `GET` dan `PATCH /me` di luar modul hasil generate
`endpoints/me`. Mengimpor modul `me` hasil generate dari entry akan menarik hook query lain di modul itu, mis.
daftar review milik pemirsa (`GET /me/reviews`), ke bundle awal. Modul ini wajib memakai URL, query key, dan tipe yang sama dengan klien hasil
generate.

## Cache query dan invalidasi

- `QueryClient` tidak pernah mengulang `4xx`, kecuali `429` dan `409 lock_timeout`. Karena itu
  `400 invalid_cursor` langsung ditangani `useInvalidCursorReset`. Hook itu menghapus `cursor` dari
  URL dan kembali ke halaman pertama.
- Mengubah zona waktu Organisasi meng-invalidate semua query. Server menurunkan hari ini, filter
  jatuh tempo, minggu, dan tanda Terlambat dari zona itu.
- Arsip dan pembatalan arsip divisi menandai semua query basi tanpa refetch. Setelah itu daftar dan
  jumlah yang terkait divisi di-invalidate agar query yang sedang tampil dimuat ulang.
- Menghapus Knowledge membuang cache detailnya hanya setelah navigasi keluar. Bila dibuang lebih
  dulu, halaman yang masih terbuka memuat ulang detail itu dan menampilkan "not found".
- `DELETE /users/{id}/sessions` idempoten menurut kontrak. Request ini tidak mengirim
  `Idempotency-Key` dan tidak meng-invalidate cache.
- Respons `PATCH` KPI tanpa perubahan nyata tetap `200` dengan versi dan ETag yang sama, tanpa entri
  audit. Klien memperlakukannya sebagai sukses; hanya `412` yang berarti konflik.

## Perilaku klien per area

### Objective dan KPI

- Label `manual` untuk sumber realisasi hanya ada di `audit/value-labels.ts`, untuk event audit lama.
- `KpiPeriodValue.can_checkin` menentukan periode yang boleh diisi atau dikoreksi. Klien tidak menghitung
  batas 6 Januari sendiri.
- Detail Objective memuat seluruh KPI dalam satu request terbatas (paling banyak 50 menurut
  kontrak). Editor bobot, deep link `#kpi-ID`, dan batas 50 membutuhkan semua KPI. UI menampilkan 10
  pertama dengan **View all KPIs (n)**.
- `useGoalTree` (`features/objectives/goals/goal-tree-queries.ts`) mengisi **Tujuan divisi** dan **Peta** dari satu
  `GET /goals/tree`. Divisi dengan `loaded: false` dibaca saat barisnya dibuka. Tidak ada request per objective atau KPI
  sebelum panelnya dibuka.
- Grafik KPI memutus garis realisasi pada periode yang sudah dimulai tanpa check-in. Di periode itu
  `actual_to_date` mengulang nilai periode lalu dan akan menggambar segmen datar palsu.
- Bantuan capaian agregat (Objective, misi, dashboard) menyebut bahwa setiap KPI dihitung paling
  banyak 120% (`KPI_ACHIEVEMENT_CAP`, cermin nilai API, hanya untuk teks). Klien tidak pernah
  menghitung ulang atau menjepit nilai capaian. Bantuan batas itu tidak pernah tampil di samping
  capaian mentah satu KPI.
- Mengarsipkan misi yang masih dipakai Objective tahun berjalan menampilkan konfirmasi di dalam
  dialog pernyataan. Bila jumlah ringkasannya tidak diketahui karena permintaan gagal, dialog tetap
  menampilkan konfirmasi.

### Knowledge

- Baris daftar Knowledge diberi key per himpunan hasil: filter dan cursor, atau key terpisah selama
  data placeholder tampil. Perubahan filter tidak pernah memindahkan node DOM yang dipakai ulang,
  sehingga tidak ada layout shift di ponsel.
- Pemilih **Share with** tidak pernah membuka daftar di atas field. Saat dibuka, field digulir ke
  atas (`scroll-mb-72`, sama dengan tinggi maksimum daftar) atau daftar diperkecil ke
  `--available-height`. Daftar tidak pernah menutupi label.
- Editor dokumen ada di `features/knowledge/document/editor` dan dimuat lazy. Editor yang sama dipakai untuk
  membaca dan mengubah ([ADR 0092](../decisions/0092-dokumen-pengetahuan-memakai-tiptap.md)).
- Isi dari server diterapkan ke editor yang terbuka lewat `applyRemote`, yang hanya mengganti bagian yang
  berbeda, sehingga kursor dan posisi gulir tetap. Isi tidak pernah diganti selama ada perubahan yang belum
  tersimpan.

### Zona waktu dan pencarian tersimpan

- Bila `Intl.supportedValuesOf` tidak tersedia, opsi zona waktu kembali ke zona Indonesia ditambah
  zona yang tersimpan. UTC ditambahkan bila engine tidak mencantumkannya.
- Pencarian daftar yang diingat (`list-memory.ts`) disimpan di `sessionStorage` per tab. Isinya
  hanya filter, tidak pernah data record. Parameter overlay URL (dialog dan sheet) dibuang agar
  breadcrumb tidak pernah membuka ulang dialog.
- Tahun halaman KPI ([ADR 0072](../decisions/0072-tahun-terbawa-di-halaman-kpi.md)) ada di memori
  (`shared/lib/chosen-year.ts`). `router.ts` mencatat tahun halaman yang dibuka, dan middleware
  `carryChosenYear` di route Kinerja, Tujuan divisi, Peta, dan KPI saya menambahkannya ke tautan tanpa `year`. Tautan ke
  tahun tertentu harus menulis `year`, juga untuk tahun berjalan; middleware menghapusnya dari URL.
- Data itu dihapus saat keluar, saat redirect `401` ke halaman masuk, dan saat sinyal keluar dari
  tab lain.

## Content Security Policy produksi

API menyajikan `index.html` dengan `Cache-Control: no-cache` dan CSP ketat tanpa `unsafe-inline` dan
tanpa `unsafe-eval`. Kebijakan yang dikirim API ada di `buildCSP` dalam
`apps/api/internal/web/web.go`. `bun run preview` memakai salinan kebijakan di `vite.config.ts`
(`productionCsp`) agar build produksi bisa diuji tanpa API. Ubah keduanya bersamaan.

Kebijakan ketat ini bekerja karena hal berikut:

- `index.html` tidak berisi script atau style inline. Script tema dimuat dari
  `public/theme-init.js`.
- `build.assetsInlineLimit: 0` mencegah aset menjadi URI `data:`.
- Font di-self-host (`@fontsource-variable/inter`), tanpa CDN font.
- `style-src 'unsafe-inline'` tidak diperlukan. Base UI hanya menyisipkan satu elemen `<style>`
  (`.base-ui-disable-scrollbar`). `src/app/App.tsx` membungkus aplikasi dengan
  `<CSPProvider disableStyleElements>`, dan aturan itu didefinisikan di `src/styles/globals.css`.
- Style dinamis lain (posisi, variabel CSS toast dan drawer) dipasang lewat prop `style` React, yaitu
  CSSOM, yang tidak dibatasi CSP.
- `unsafe-eval` tidak diperlukan. Zod 4 mencoba `new Function` untuk JIT; `src/app/zod-config.ts`
  memanggil `z.config({ jitless: true })` sebelum parsing apa pun.
- Server dev Vite menyisipkan style inline untuk HMR. CSP hanya berlaku di build produksi.

`require-trusted-types-for 'script'` belum diterapkan.

## Bundle awal

Shell dan entry chunk punya anggaran ukuran. Aturan berikut menjaga kode yang jarang dipakai tetap
di luar entry chunk:

- `ResponsiveDialog`, `SideSheet`, `ConfirmDialog`, dialog buat Task, dan
  `components/ui/calendar.tsx` (react-day-picker dan date-fns) hanya boleh diimpor dari modul yang
  dimuat lazy (`lazyWithRetry`). Komponen itu menarik primitif Dialog, Drawer, dan Calendar.
- Modul yang boleh diimpor kode eager sengaja kecil dan tanpa UI: `use-overlay-param.ts`,
  `task-parent.ts`, `page-heading-id.ts`, dan `toast-manager.ts`.
- `list-memory-store.ts` dan `legacy-search.ts` adalah modul terpisah, agar entry chunk tidak ikut
  menarik kode baca dan tulis pencarian tersimpan.
- UI error di luar aplikasi (`src/app/error-pages.tsx`) memakai direktif `"use no memo"`. Memoisasi compiler
  di sana hanya menambah byte entry chunk.
- UI khusus dev (`dev-login-form.tsx`, `dev-preview.tsx`) memakai label bahasa Inggris biasa, bukan
  pesan Lingui, agar teks dev tidak masuk katalog produksi. UI ini hanya diimpor di balik
  `import.meta.env.DEV`.
- Slot komponen lazy (`shell-timer-slots.tsx`, `task-timer-slot.tsx`) tidak memakai anotasi
  `/* @__PURE__ */` pada pemanggilan `lazyWithRetry`. Selama timer
  disembunyikan ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara)),
  `SidebarTimer` bernilai `null` dan chunk timer tidak dimuat.
  Slot yang tidak dipakai tidak akan dibuang tree-shaking; bila itu diperlukan, tandai
  `lazyWithRetry` sebagai bebas efek samping di konfigurasi bundler.
- Shell mengimpor `@/features/time-tracking/shell`, tidak pernah `index.ts` fitur itu. Rolldown
  mengangkat setiap modul yang terjangkau dari barrel yang diimpor entry ke bundle awal.

## Ketahanan pemuatan chunk

- Bila chunk route gagal dimuat saat offline, `router.ts` memasang penanda TanStack
  `tanstack_router_reload:PESAN`. UI error route (dengan **Try again**) tampil, bukan reload yang
  berakhir di halaman offline browser.
- Chunk komponen dimuat dengan `lazyWithRetry`. Perilakunya ada di
  [Komponen lazy](web-shared-patterns.md#komponen-lazy-dengan-lazywithretry).

## React Compiler

- React Compiler tidak mengoptimalkan value block (`||`, `?:`, `?.`) di dalam `try`/`catch`. Bangun
  payload request sebelum `try` di handler submit.
- Aksi timer di `task-timer-control.tsx` ditulis sebagai rantai promise
  (`runAsPromiseChainForReactCompiler`), bukan `try`/`catch`, karena alasan yang sama.
- `FormField` berlangganan `field.store` lewat `useStore` dan tidak membaca `field.state` langsung,
  agar memoisasi compiler tidak pernah melihat objek mutable yang basi.

## Gaya CSS

- Urutan impor `src/styles/globals.css` penting: `theme`, `tokens`, lalu `base`. File yang lebih belakang menimpa file yang lebih awal pada spesifisitas yang sama.
- Varian kustom `pointer-coarse` juga berlaku di bawah `48rem` dan menggantikan varian bawaan
  Tailwind.
- `Inter Fallback` di `theme.css` menyesuaikan Arial agar selebar Inter, terpisah per ketebalan:
  `size-adjust` 105,6% (400), 106,8% (500), dan 100,81% (600–700). Teks tidak bergeser saat font tiba.

## TypeScript 7 dan parser ESLint

- `typescript7` (alias `typescript@7.0.2`) adalah pemeriksa tipe yang dipanggil `bun run typecheck`.
- `typescript` 6.0.3 hanya ada karena `@typescript-eslint/parser` membutuhkan
  `typescript >=4.8.4 <6.1.0`, dan TypeScript 7.0 tidak punya JS API.
- Akibatnya `node_modules/.bin/tsc` adalah TypeScript 6. Selalu pakai `bun run typecheck`.
- Saat typescript-eslint mendukung TypeScript 7.1 atau lebih baru, hapus alias dan jadikan
  `typescript` versi 7.

## Kontrak dengan API

Web mengikuti [standar API REST](../decisions/0017-standar-api-rest.md). Perilaku klien terhadap
kontrak itu:

- Sukses: resource langsung. Daftar: `{items, next_cursor, prev_cursor}`; tabel memakai tombol
  Sebelumnya/Berikutnya dengan cursor di URL dan ukuran halaman 10/25/50 (daftar kartu di ponsel
  boleh “muat lagi” dengan `useInfiniteQuery`); `total` hanya bila endpoint menyediakannya.
- Error: RFC 9457 (`application/problem+json`). Mutator mengubahnya menjadi `ApiError` bertipe
  (`status`, `code`, `request_id`, `errors[]`); `errors[].field` dipetakan ke field form.
- CSRF: **tanpa token**. Browser mengirim `Sec-Fetch-Site`/`Origin` sendiri; web cukup memakai
  `credentials: 'same-origin'` dan tidak pernah mengubah data lewat GET.
- Idempotency: mutator membuat `Idempotency-Key` (UUID) per aksi pengguna dan memakainya ulang saat
  retry aksi yang sama. 422 = payload beda (bug klien), 409 = masih diproses (tunggu lalu ulangi).
- Konkurensi: kirim `If-Match` dari `ETag`/`version`; 412 → tampilkan "data sudah diubah orang
  lain" dengan pilihan muat ulang.
- Kunci idempotency dibuat ulang setiap kali payload berubah (`useIdempotentAction` di
  `src/shared/forms/use-idempotency-key.ts`). Payload pengajuan review berisi versi task, sehingga
  versi itu ikut menentukan kunci. Setelah user memuat versi terbaru task, pengajuan berikutnya
  memakai kunci baru dan tidak ditolak sebagai payload yang berbeda (422).
- **Terakhir dibuka** tidak memakai API. Daftarnya ada di `localStorage`
  (`src/app/shell/recent-pages/store.ts`):
  - Kuncinya `palemo-recent-pages:<tenant>:<user>:<divisi aktif, atau none>`.
  - Setiap entri berisi id route yang ada di daftar route yang diizinkan, id record di path (UUID, atau
    nomor task), `division` untuk halaman Kinerja, dan waktu kunjungan. Judul, teks pencarian, dan
    filter tidak pernah disimpan. Entri yang tidak sah dibuang saat dibaca.
  - Paling banyak 7 entri disimpan.
  - `removeUserQueries` di `src/app/session-cache.ts` menghapus semua kunci ini saat sesi berakhir.
    Shell menghapus daftar milik akun lain saat user dimuat.
- **Ruang** tidak memakai API ([0086](../decisions/0086-rel-dan-ruang.md)). `localStorage` menyimpan
  (`src/app/shell/spaces/memory.ts`):
  - kunci `palemo-spaces:<tenant>:<user>`: ruang terakhir, tab Tujuan terakhir, halaman konsol terakhir, dan alamat
    terakhir setiap ruang untuk paling banyak 12 divisi. Hanya alamat dalam aplikasi, paling panjang 2.048 karakter;
  - alamat formulir (`/new`, `/edit`, `/import`) dan parameter dialog tidak disimpan;
  - isinya dihapus saat keluar bersama **Terakhir dibuka**. Alamat yang tidak lagi boleh dibuka diganti halaman utama
    ruang.
- **Lipat panel** disimpan di `palemo-sidebar` dan `palemo-sidebar-console`. `palemo-boot-shell` menyimpan jumlah baris
  menu Kerja, Strategi, dan konsol untuk kerangka awal.
- 401 → arahkan ke login; 403 → pesan tidak berhak; 404 → halaman tidak ditemukan (termasuk data
  tenant lain); 429 → hormati `Retry-After`.
- `GET /api/v1/me` dibaca sekali saat aplikasi mulai: user, tenant, role, divisi/tim, dan flag izin
  untuk tampilan. Otorisasi tetap di server.
- `X-Request-Id` ditampilkan di pesan error agar bisa dilacak.

## Route, prefetch, dan format

- Fitur tidak mengimpor isi fitur lain; yang boleh diimpor hanya `shared`, `components/ui`, dan
  ekspor publik.
- Tidak ada file raksasa: peringatan muncul di 300 baris.
- Komponen lazy wajib dimuat lewat `lazyWithRetry` (`src/shared/lib/lazy.ts`); `React.lazy` dilarang.

Route dashboard (`overview`, `workload`) tidak memakai loader router. Loader berada di chunk utama
meskipun komponennya di-split, sehingga loader dashboard membuat chunk utama melewati anggaran
ukuran. Sebagai gantinya, data dimuat lebih awal saat pointer atau fokus berada di tautan dan
filter terkait, lewat `prefetchOverview` dan `prefetchWorkload`
(`src/features/dashboard/queries.ts`).

`validateSearch` memakai `searchObject` dari `src/shared/lib/search.ts` (Standard Schema), bukan
zod, karena skema route masuk chunk utama. Zod hanya dimuat di chunk form. `src/app/zod-config.ts`
menyetel mode jitless zod lewat `globalThis.__zod_globalConfig` tanpa mengimpor zod.

Durasi tunggu di antrean review (`src/features/reviews/format.ts`) diformat dengan
`Intl.NumberFormat` gaya `unit` (menit sampai tahun), bukan `Intl.DurationFormat`, karena
`Intl.DurationFormat` belum tersedia di semua browser yang didukung.
