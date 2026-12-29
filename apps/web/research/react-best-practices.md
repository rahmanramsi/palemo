# Riset: Best Practice Frontend React untuk Palemo web

Status: riset, belum keputusan. Dibuat: 2026-12-11.
Konteks: `apps/api/PLAN.md` (Go API, session cookie httpOnly + CSRF, OpenAPI 3.1 sebagai kontrak),
`specs/05-security-performance-standards.md` (pagination, debounce 200–350 ms, cancel stale request,
code splitting, ambang review 30 kB gzip, sanitasi Markdown/rich text, tanpa secret di browser storage).

web adalah **penulisan ulang penuh**. Stack aplikasi lama (`apps/web/`: React 18.3, Vite 6, TS 5.7,
TanStack Query 5.62, Tiptap 3, Toast UI Editor, lucide-react 0.468, CSS polos, tanpa router, file
sampai 3.203 baris di `apps/web/src/KnowledgePanel.tsx`) hanya latar belakang, bukan batasan.

Cara verifikasi: versi diambil dari `npm view <pkg> version` dan `gh api repos/<owner>/<repo>/releases/latest`
pada 2026-12-11; fitur dari dokumentasi resmi/release notes. Label:
- **[resmi]** = dari docs/blog/release notes pemilik proyek.
- **[komunitas]** = praktik umum, bukan pedoman resmi.
- **[belum diverifikasi]** = dari pengetahuan umum, tidak dicek ulang di sumber primer hari ini.

Editor rich text sengaja **tidak** dibahas (Tiptap akan diganti; pemilihan editor di luar riset ini).

---

## Ringkasan

| # | Topik | Rekomendasi | Keyakinan |
|---|---|---|---|
| 1 | React & framework | React 19.3 + React Compiler 1.0, **SPA dengan Vite** (tanpa SSR/RSC) | Tinggi |
| 2 | Build & TS | Vite 8.4 (Rolldown), `@vitejs/plugin-react` 6; TypeScript 7.0 untuk typecheck + TS 6.0 berdampingan untuk typescript-eslint sampai dukungan TS 7.1 rilis | Tinggi (Vite) / Sedang (TS) |
| 3 | Routing | **TanStack Router** (type-safe path + search params, autoCodeSplitting); alternatif React Router 8 data mode | Sedang |
| 4 | Server state | TanStack Query v5 (`queryOptions`, key factory, `signal`, invalidasi setelah mutasi); loader router hanya untuk prefetch ke cache Query | Tinggi |
| 5 | Klien API dari OpenAPI | **Orval 8** (fetch + React Query + Zod), mutator sendiri untuk CSRF/Idempotency-Key. **Jangan** adopsi openapi-typescript/openapi-fetch (maintenance mode sejak 2026-09-19) | Sedang |
| 6 | Form & validasi | TanStack Form 1.x atau React Hook Form 7 + Zod 4 (Standard Schema); Zod dipilih karena bisa digenerate dari OpenAPI | Sedang |
| 7 | Client state | State URL (search params) + state lokal + Context kecil; Zustand hanya bila terbukti perlu | Tinggi |
| 8 | Styling & komponen | CSS Modules + design token CSS custom properties + **React Aria Components**; alternatif Tailwind v4 + shadcn/ui (Base UI) | Sedang |
| 9 | Konten rich text | Render Markdown tanpa raw HTML, atau sanitasi DOMPurify 3.5 sebelum `dangerouslySetInnerHTML`; editor berat selalu lazy-load | Tinggi |
| 10 | Struktur proyek | Folder per fitur/domain, kode API digenerate terpisah, batas ukuran file dicek lint | Sedang ([komunitas]) |
| 11 | Testing | Vitest 5 (Browser Mode + Playwright provider), MSW 3, Playwright 1.66 E2E + `@axe-core/playwright` | Tinggi |
| 12 | Lint/format | ESLint 10 flat config + typescript-eslint 8 + `eslint-plugin-react-hooks` 7 (aturan compiler) + Prettier 3; oxlint opsional | Sedang |
| 13 | Performa | Split per route, lazy fitur berat, budget bundle di CI, TanStack Virtual untuk list besar, ukur INP | Tinggi |
| 14 | Keamanan | Tanpa token di storage, CSRF header pada metode tidak aman, CSP ketat + Trusted Types (didukung React 19.3) | Tinggi |
| 15 | i18n | Lingui 6 (ICU, compile-time, runtime kecil) bila dua bahasa diperlukan sejak awal; alternatif react-i18next | Rendah–Sedang |

---

## 1. Versi React, React Compiler, dan framework vs SPA

**Fakta**
- React terbaru **19.3.1** (2026-10-14), dengan patch paralel 19.2.9/19.1.10/19.0.9 [resmi, `gh api repos/facebook/react/releases`, dicek 2026-12-11].
- React 19.3 (blog 2026-09-09): `<ViewTransition>` dan Fragment Refs stabil; dukungan **Trusted Types** (React tidak lagi mengubah `TrustedHTML` jadi string); `browser()` untuk SSR [resmi, https://react.dev/blog/2026/09/09/react-19-3].
- React 19.2 (2025-10-01): `<Activity>`, `useEffectEvent`, Performance Tracks [resmi, https://react.dev/blog].
- **React Compiler 1.0** stabil sejak 2025-10-07; `babel-plugin-react-compiler` 1.0.0 [resmi, https://react.dev/blog; npm]. Compiler menangani memoization otomatis sehingga `useMemo`/`useCallback`/`memo` manual umumnya tidak perlu [resmi, https://react.dev/learn/react-compiler].
- Pemasangan di Vite dengan `@vitejs/plugin-react` ≥ 6: `@rolldown/plugin-babel` + `reactCompilerPreset()` (opsi `babel` inline sudah dihapus di plugin v6) [resmi, https://react.dev/learn/react-compiler/installation].
- Advisory keamanan React Server Components (RCE, 2025-12-03; DoS/source exposure, 2025-12-11) [resmi, https://react.dev/blog]. Tidak relevan untuk SPA tanpa RSC, tetapi menunjukkan permukaan serangan tambahan bila memakai server rendering.
- react.dev "Creating a React App" **merekomendasikan memulai dengan framework** (Next.js App Router, React Router v7, Expo; TanStack Start dan RedwoodSDK sebagai "up-and-coming"), tetapi menyatakan semua framework itu mendukung CSR/SPA, dan "build from scratch" dengan Vite/Parcel/Rsbuild sah bila kebutuhan aplikasi tidak cocok dengan framework [resmi, https://react.dev/learn/creating-a-react-app, dicek 2026-12-11; halaman tidak bertanggal]. Catatan: halaman masih menyebut "React Router (v7)" padahal v8 sudah rilis.

**Rekomendasi**: React 19.3 + React Compiler sejak hari pertama; **SPA murni dengan Vite**, tanpa Next.js/SSR/RSC.

**Alasan**: dashboard internal terautentikasi, tanpa kebutuhan SEO; backend sudah Go dengan session server-side. Framework full-stack menambah server Node kedua (deploy, keamanan, session dua tempat) tanpa manfaat nyata. Compiler mengurangi bug rerender dan kebutuhan memo manual, sejalan dengan aturan §3.2 ("memoize only when measurement… justifies it").

**Trade-off**: menyimpang dari rekomendasi default react.dev; tidak ada streaming SSR untuk first paint (tidak penting untuk aplikasi login). Bila kelak perlu, React Router framework mode atau TanStack Start bisa diadopsi per-route, tetapi itu bukan tujuan.

## 2. Build tooling: Vite dan TypeScript

**Fakta Vite**
- Vite **8.4.2** (2026-12-08). Vite 8 (2026-03-12) memakai **Rolldown** sebagai satu-satunya bundler dan Oxc untuk transform/minify; klaim build 10–30x lebih cepat; Node 20.19+/22.12+; ada lapisan kompatibilitas untuk opsi `esbuild`/`rollupOptions` lama [resmi, https://vite.dev/blog/announcing-vite8].
- `@vitejs/plugin-react` **6.3.1**: React Refresh lewat Oxc, Babel bukan dependensi lagi; compiler opt-in [resmi, sama].
- Rolldown 1.5.0 (2026-12-10) [resmi, GitHub releases].

**Fakta TypeScript**
- TS 6.0 (2026-03-23): rilis terakhir berbasis JS. Default baru: `strict: true`, `module: esnext`, `target` = ES tahun berjalan, `types: []`. Deprecated: `baseUrl`, `moduleResolution node/node10`, `target es5` [resmi, https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/].
- TS **7.0** (native Go, ~10x lebih cepat; 7.0.2 pada 2026-08-20). Opsi yang deprecated di 6.0 jadi error. **TS 7.0 belum punya API**; alat seperti typescript-eslint harus memakai TS 6 berdampingan (`@typescript/typescript6`, menyediakan `tsc6`) [resmi, https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/]. TS 7.1 RC (2026-12-04) membawa API baru.
- typescript-eslint 8.75.0 peer `typescript >=4.8.4 <6.1.0`; dukungan TS 7.1 sedang dikerjakan (issue #10940, update 2026-09-29) [resmi, npm + https://github.com/typescript-eslint/typescript-eslint/issues/10940].

**Rekomendasi**
- Vite 8.x + `@vitejs/plugin-react` 6.x + `@rolldown/plugin-babel` (hanya untuk React Compiler).
- TypeScript: `typecheck` pakai TS 7 (`tsc --noEmit`), lint pakai TS 6.0.x lewat alias, sampai typescript-eslint merilis dukungan TS 7.1. Pola instalasi persis (paket `typescript` mana yang di-alias) **perlu diuji saat scaffold**; contoh di issue typescript-eslint #13294 memakai `typescript@6.0.3` + `npm:typescript@7.0.2` sebagai alias. Alternatif paling sederhana: mulai dengan TS 6.0.3 saja, pindah ke 7.x saat typescript-eslint mendukungnya.
- tsconfig minimal: `strict` (default), `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax`, `moduleResolution: "bundler"`, `isolatedModules`, `skipLibCheck`, `types: ["vite/client"]` (karena default `types` kini `[]`) [opsi dari TS tsconfig reference; kombinasi = [komunitas]].

**Trade-off**: dua versi TS sementara menambah kompleksitas; `exactOptionalPropertyTypes` kadang bentrok dengan tipe library/kode generate (boleh dimatikan bila Orval output bermasalah).

## 3. Routing

**Fakta**
- React Router **8.5.4** (2026-12-09); v8.0.0 (2026-06-17): minimum React 19.2.7, Node 22.22, Vite 7; `react-router-dom` dihapus; middleware selalu aktif; `splitRouteModules` default true; siklus major tahunan [resmi, CHANGELOG v8.0.0].
- Tiga mode: Declarative, **Data** (`createBrowserRouter`, `loader`/`action`, `useFetcher`), **Framework** (plugin Vite, typegen `+types`, code splitting otomatis, SPA/SSR/SSG) [resmi, https://reactrouter.com/start/modes]. Type safety penuh (params/loaderData) hanya di Framework mode.
- TanStack Router **1.171.0** (2026-12-05): tipe diinferensi untuk path, params, **search params** (JSON-first, divalidasi skema), file-based atau code-based, cache loader SWR, integrasi TanStack Query via `context`/`beforeLoad`/`loader` [resmi, https://tanstack.com/router/latest/docs/framework/react/overview]. `autoCodeSplitting: true` di plugin Vite memecah `component`/`errorComponent`/`notFoundComponent` per route [resmi, .../guide/automatic-code-splitting].

**Rekomendasi**: **TanStack Router**, file-based routing + `autoCodeSplitting`, search params divalidasi Zod.

**Alasan**: hampir setiap layar v2 adalah list dengan filter/pagination (`/me/tasks?due=`, `/projects?risk=`, `/audit?…&cursor=`). Search params bertipe dan tervalidasi menjadikan URL sumber state filter (bisa dibagikan, back/forward benar) tanpa parsing manual. Integrasi langsung dengan TanStack Query.

**Trade-off / alternatif**: React Router 8 Data mode lebih dikenal dan stabil secara API, tetapi type safety dan split otomatis butuh Framework mode (plugin Vite + konvensi file). Framework mode `ssr:false` adalah alternatif yang wajar bila tim lebih nyaman dengan React Router. TanStack Router merilis sangat sering (pin versi, perbarui berkala).

## 4. Server state: TanStack Query v5

**Fakta** (`@tanstack/react-query` **5.108.7**, 2026-12-08)
- Query key: array, serializable, memuat semua variabel yang dipakai `queryFn` [resmi, .../guides/query-keys].
- `queryOptions()` / `infiniteQueryOptions()` untuk mendefinisikan key+fn+opsi sekali dan dipakai ulang di `useQuery`, `useSuspenseQuery`, `setQueryData`, dll. [resmi, .../guides/query-options].
- Pembatalan: `queryFn` menerima `AbortSignal`; permintaan baru benar-benar dibatalkan hanya bila signal diteruskan ke `fetch`. Tidak berlaku untuk `useSuspense*` [resmi, .../guides/query-cancellation].
- Optimistic update: (a) lewat UI memakai `variables` mutasi (lebih sederhana, satu tempat), (b) lewat cache dengan `onMutate` + rollback (banyak tempat) [resmi, .../guides/optimistic-updates].

**Rekomendasi**
- Satu modul `queries.ts` per fitur dengan key factory (`taskKeys.list(filters)`, `taskKeys.detail(id)`) dan `queryOptions`. Kode Orval bisa menghasilkan key + hook; bungkus bila perlu.
- Selalu teruskan `signal` ke fetch (memenuhi "cancel stale requests" §3.2). Pencarian: debounce 250–300 ms pada input, nilai debounced masuk ke query key.
- Pagination: `placeholderData: keepPreviousData` untuk list ber-halaman; `useInfiniteQuery` untuk cursor (audit).
- Mutasi: `invalidateQueries` key terkait di `onSettled`; optimistic hanya untuk aksi kecil (centang checklist J-S4) dengan cara (a). Tombol dinonaktifkan saat `isPending` (anti duplikasi §3.2).
- Loader router hanya memanggil `queryClient.ensureQueryData(...)` untuk prefetch, sehingga cache tetap di Query, bukan di router [pola yang didokumentasikan TanStack Router; detail [belum diverifikasi] hari ini].
- `staleTime` default ~30 detik untuk data kerja; `refetchOnWindowFocus` tetap aktif.

## 5. Klien API dari OpenAPI

**Fakta**
- **openapi-typescript / openapi-fetch dalam maintenance mode**: "This project is in maintenance mode and is no longer receiving future updates" — termasuk tidak ada patch keamanan; maintainer meminta pengguna migrasi (issue #2874, 2026-09-19; README diperbarui 2026-11-29). Rilis terakhir openapi-fetch 0.17.0 (2026-02-11); belum mendukung TS 7 [resmi, https://github.com/openapi-ts/openapi-typescript/issues/2874].
- **Orval 8.52.0** (2026-12-05), rilis hampir mingguan, ~5 juta unduhan/minggu; menghasilkan klien fetch/axios, hook React Query, skema Zod/Valibot, handler MSW + Faker; menerima OpenAPI v3 dan Swagger 2; mutator kustom untuk mengendalikan `fetch` [resmi, README orval-labs/orval, https://orval.dev/docs/guides/custom-client]. Masih ada bug edge case OpenAPI 3.1 yang diperbaiki aktif (mis. #4522, ditutup 2026-11-14).
- **Hey API `@hey-api/openapi-ts` 0.99.0** (2026-06-22): "in initial development… pin an exact version"; tidak ada rilis stabil sejak Juni, commit terakhir 2026-09-30 [resmi, https://heyapi.dev/openapi-ts/get-started; npm].
- **Kubb 5.41.3** (2026-12-11), aktif, adopsi lebih kecil (~0,8 juta/minggu) [npm, GitHub].

**Rekomendasi**: **Orval 8** dengan target `fetch` + `react-query` + `zod`, plus `mock` MSW untuk tes; satu `mutator` buatan sendiri:
- `credentials: 'same-origin'` (API satu origin).
- Untuk metode `POST/PUT/PATCH/DELETE`: header CSRF (nama sesuai keputusan API, mis. `X-CSRF-Token`) dari token yang didapat saat bootstrap session.
- Header `Idempotency-Key` (`crypto.randomUUID()`) dibuat **sekali per aksi pengguna** dan dipakai ulang saat retry.
- Parsing envelope error menjadi `ApiError` bertipe (kode, pesan, `request_id`, error per field); 401 → ke login; 403 kode CSRF → refresh token sekali lalu ulang.
- Hasil generate di `src/api/generated/` (tidak diedit tangan, dicek ulang di CI bahwa output sinkron dengan `apps/api/openapi.yaml`).

**Trade-off**: Orval menghasilkan banyak kode dan opini sendiri; bila terlalu berat, Kubb adalah alternatif aktif. Hey API menarik secara desain tetapi pre-1.0 dan aktivitasnya melambat. Keyakinan sedang karena belum diuji terhadap `openapi.yaml` nyata (belum ada di repo).

## 6. Form dan validasi

**Fakta**
- React Hook Form **7.93.0** (2026-12-05); v8 masih beta (8.0.0-beta.5, 2026-10-23); `@hookform/resolvers` 7 punya `standardSchemaResolver` [resmi, npm/README].
- TanStack Form **1.33.6**, stabil sejak 1.0.0 (2025-03-02); mendukung Standard Schema (Zod, Valibot, ArkType) secara native [resmi, docs validation].
- Zod **4.6.7** (v4 sejak 2025-07-09), Valibot **1.6.0**, ArkType **3.0** (major baru 2026-12-02) [npm].
- React 19 `<form action>` / `useActionState` cocok untuk form sederhana; tidak menyediakan validasi per field [resmi React 19; detail [belum diverifikasi] hari ini].

**Rekomendasi**: Zod 4 sebagai skema tunggal (Orval dapat menghasilkannya dari OpenAPI sehingga aturan panjang/enum/format sama dengan API). Library form: **TanStack Form** (Standard Schema native, tipe kuat, satu ekosistem dengan Query/Router) — atau React Hook Form 7 bila tim sudah mahir; keduanya layak. Validasi klien hanya untuk UX; server tetap otoritatif (§2.3). Error field dari API (`details[].field`) dipetakan ke field form.

**Trade-off**: RHF lebih matang dan dikenal tetapi major v8 akan datang (migrasi). TanStack Form API lebih verbose. ArkType 3 baru beberapa hari — hindari dulu.

## 7. Client state

**Rekomendasi**: urutan pilihan — (1) data server di TanStack Query; (2) filter/sort/halaman/tab di **URL search params**; (3) state lokal komponen; (4) Context kecil untuk session/tema/locale; (5) Zustand **5.1.0** hanya bila ada state lintas layar yang sering berubah (mis. timer aktif J-S3 bila tidak cukup dari Query). Jotai 3.1.0 tidak diperlukan. [Kombinasi = [komunitas]; versi dari npm 2026-12-11.]

**Alasan**: mengurangi sumber kebenaran ganda dan rerender global; sejalan §3.2 "keep state local".

## 8. Styling, komponen, tema

**Fakta**
- Tailwind CSS **4.3.5**; v4 butuh Chrome 111 / Safari 16.4 / Firefox 128; tidak dirancang untuk Sass/Less; tidak disarankan dipadukan dengan CSS Modules [resmi, https://tailwindcss.com/docs/compatibility]. Tailwind Labs bergabung dengan Shopify (2026-09-09) [resmi, blog].
- **React Aria Components 1.23.0**: perilaku keyboard/semantik mengikuti WAI-ARIA APG, diuji dengan banyak screen reader, i18n bawaan (>30 bahasa, format tanggal/angka, 13 kalender, RTL), tanpa gaya [resmi, https://react-aria.adobe.com/].
- **Base UI 1.9.0** (`@base-ui/react`, v1 sejak 2025-12-11), tanpa gaya, contoh dengan CSS Modules/Tailwind [resmi, https://base-ui.com].
- **Radix Primitives**: paket terpadu `radix-ui` 1.8.4; ada jeda rilis Agustus 2025–Juni 2026, lalu aktif lagi [resmi, releases page].
- **shadcn/ui** (CLI 4.24.1): "not a component library", kode disalin ke proyek; **Base UI jadi default** sejak Juli 2026; blok tersedia untuk Base UI, React Aria, dan Radix [resmi, https://ui.shadcn.com/docs/changelog].

**Rekomendasi**: **CSS Modules + design token** (CSS custom properties untuk warna, spasi, radius, tipografi) + **React Aria Components** untuk komponen interaktif kompleks (Dialog, Menu, Combobox, DatePicker, Table, Tabs). Ikon: lucide-react 1.x (import per ikon).

**Alasan**: React Aria paling kuat untuk aksesibilitas dan format tanggal lokal (Indonesia) yang banyak dipakai di task/tenggat. CSS Modules: tanpa runtime, bawaan Vite, scoping jelas, tidak mengikat ke vendor.

**Tema terang/gelap**: token semantik (`--surface`, `--text`, `--accent`) ditimpa via `[data-theme="dark"]` + `color-scheme`; default dari `prefers-color-scheme`; preferensi pengguna boleh di `localStorage` (bukan data rahasia). Uji kontras WCAG 2.2 AA (4.5:1 teks normal) di kedua tema [WCAG 2.2 adalah W3C Recommendation; ambang [belum diverifikasi] hari ini].

**Alternatif**: Tailwind v4 + shadcn/ui (Base UI) — paling cepat menghasilkan UI rapi dan banyak contoh, tetapi markup penuh kelas dan komponen disalin jadi milik kita untuk dirawat. vanilla-extract (`@vanilla-extract/css` 1.21.3) memberi token bertipe tetapi rilis lebih jarang; tidak disarankan.

## 9. Konten Markdown/rich text: rendering aman dan lazy-load (agnostik editor)

**Fakta**
- DOMPurify **3.5.1** (2026-12-02); mendukung Trusted Types (`RETURN_TRUSTED_TYPE`, atau dipanggil dari policy sendiri dengan `TRUSTED_TYPES_POLICY: null`); memperingatkan bahwa **happy-dom tidak aman** dipadukan dengan DOMPurify [resmi, README cure53/DOMPurify].
- React 19.3 meneruskan objek Trusted Types ke sink DOM sehingga CSP `require-trusted-types-for 'script'` bisa diterapkan [resmi, blog React 19.3].
- `react-markdown` 10.1.0 merender ke elemen React tanpa `dangerouslySetInnerHTML`, raw HTML diabaikan secara default [npm; perilaku default [belum diverifikasi] hari ini].

**Rekomendasi**
- Satu komponen `<SafeMarkdown>` untuk semua tampilan konten pengguna: parse Markdown dengan **raw HTML dimatikan**, lalu render ke elemen React; atau bila harus HTML string: `DOMPurify.sanitize` dengan allowlist tag/atribut dan URL hanya `http/https/mailto` sebelum `dangerouslySetInnerHTML`. Tidak ada pemakaian `dangerouslySetInnerHTML` lain (dijaga lint).
- Server tetap menyanitasi/menolak saat menulis (§2.3); sanitasi klien adalah lapisan kedua.
- Link eksternal: `rel="noopener noreferrer"`; gambar dari URL eksternal hanya bila skema diizinkan.
- Editor apa pun yang dipilih: `React.lazy` + `Suspense`, dimuat hanya di route/aksi edit; ukur dampaknya terhadap ambang 30 kB gzip; peringatan ~20.000 kata (§3.2); statistik dokumen dihitung dengan debounce, bukan setiap ketikan.
- Tes: kasus `<script>`, `onerror=`, `javascript:` URL, `<iframe>`, SVG berbahaya — dijalankan di browser nyata (Vitest Browser Mode), bukan happy-dom.

## 10. Struktur proyek

**Rekomendasi** [komunitas]:

```
web/
  src/
    app/            bootstrap: QueryClient, router, providers, error boundary global
    routes/         file route TanStack Router (tipis: loader prefetch + komponen halaman)
    features/
      tasks/        components/, queries.ts, mutations.ts, schemas.ts, *.test.tsx
      reviews/  projects/  time-tracking/  dashboard/  knowledge/  org/  audit/
    shared/
      ui/           pembungkus React Aria + CSS Modules (Button, Dialog, Table, Pagination...)
      lib/          format tanggal/angka, debounce, SafeMarkdown
    api/
      generated/    output Orval (jangan diedit)
      client.ts     mutator: CSRF, Idempotency-Key, error envelope
    styles/         tokens.css, reset.css, themes
  research/
```

Aturan: fitur tidak mengimpor internal fitur lain (hanya lewat `shared` atau ekspor publik); kolokasi tes dan CSS di samping komponen; batas ukuran file mis. `max-lines` 300 sebagai peringatan (angka adalah konvensi tim, bukan standar resmi). Ini menjawab masalah file 1.000–3.200 baris di aplikasi lama.

## 11. Testing

**Fakta**
- Vitest **5.1.2**; 5.0 (2026-09-03) butuh Vite ≥ 6.4 dan Node ≥ 22.12, Trace View di Browser Mode, locator strict default [resmi, https://vitest.dev/blog/vitest-5].
- Browser Mode: provider `@vitest/browser-playwright` disarankan (event nyata via CDP, paralel), render dengan `vitest-browser-react` (2.3.0) [resmi, https://vitest.dev/guide/browser/]. Halaman tidak menyebut status experimental/stable secara eksplisit.
- MSW **3.0.10**; v3 (2026-09-28) ESM-only, Node ≥ 22, TS ≥ 5.9, ada plugin Vite, cookie di Node tidak lagi dikelola MSW [resmi, release v3.0.0].
- Testing Library React 16.3.3; Playwright **1.66.0** (2026-12-10); axe-core / `@axe-core/playwright` 4.14.1 [npm/GitHub].

**Rekomendasi**
- Unit/komponen: Vitest 5 Browser Mode (Chromium) + `vitest-browser-react`; logika murni (format, mapper error) di mode Node biasa.
- Mock API: handler MSW 3 yang digenerate Orval, ditimpa per tes untuk 401/403/409/422/429.
- E2E: Playwright terhadap Go API nyata + DB tes, satu skenario per journey (J-S*, J-V*, J-M*, J-A*), sejalan `apps/api/PLAN.md` §7.
- Aksesibilitas: `@axe-core/playwright` di setiap halaman E2E utama; tes keyboard manual untuk komponen custom. axe hanya menangkap sebagian masalah WCAG [komunitas].

## 12. Lint dan format

**Fakta**
- ESLint **10.16.0** (v10 sejak 2026-02-06), flat config; typescript-eslint **8.75.0** (peer TS < 6.1) [npm].
- `eslint-plugin-react-hooks` **7.1.1**: preset `configs.flat.recommended` memuat aturan React Compiler (`purity`, `refs`, `immutability`, `set-state-in-effect`, `static-components`, `incompatible-library`, dll.); `recommended-latest` untuk aturan eksperimental [resmi, README di facebook/react].
- oxlint **1.97.0**: 880+ aturan, type-aware via `tsgolint` (TS 7) atau `tsrs`, plugin JS kompatibel ESLint masih alpha; situs Oxc menyarankan menggantikan ESLint untuk kebanyakan proyek [resmi, https://oxc.rs/docs/guide/usage/linter.html].
- Biome **2.6.10**: plugin JS masih developer preview [resmi, https://biomejs.dev/blog/].
- Prettier **3.10.2** [npm].

**Rekomendasi**: ESLint 10 + `typescript-eslint` (strictTypeChecked) + `eslint-plugin-react-hooks` recommended + aturan `no-restricted-syntax`/`react/no-danger` untuk melarang `dangerouslySetInnerHTML` di luar `SafeMarkdown`, + `jsx-a11y` [komunitas]; Prettier untuk format. Opsional: oxlint di depan ESLint (`eslint-plugin-oxlint` mematikan aturan tumpang tindih) bila waktu lint jadi masalah.

**Alasan**: aturan React Compiler resmi hanya tersedia sebagai plugin ESLint; oxlint/Biome belum terverifikasi mencakupnya. **Trade-off**: ESLint lebih lambat dan typed linting terikat TS 6 sementara.

## 13. Performa

**Rekomendasi**
- Split per route (`autoCodeSplitting`), lazy untuk editor, chart, panel pengaturan jarang dipakai (§3.3).
- Budget bundle di CI: `rollup-plugin-visualizer` 7.3.0 untuk analisis, `size-limit` 14.3.0 untuk gagal bila initial JS naik > 30 kB gzip [alat = komunitas; ambang dari spec 05]. Verifikasi kompatibilitas plugin Rollup dengan Rolldown saat scaffold [belum diverifikasi].
- List panjang (audit, riwayat): pagination server + `@tanstack/react-virtual` 3.14.x bila satu halaman tetap berat.
- Rerender: React Compiler + state lokal + `select` di Query untuk berlangganan sebagian data; hindari Context yang sering berubah di akar.
- Web Vitals yang relevan untuk SPA: **INP ≤ 200 ms** (paling penting untuk dashboard interaktif), LCP ≤ 2,5 s, CLS ≤ 0,1 di persentil 75 [resmi, https://web.dev/articles/vitals, diperbarui 2024-10-31]. Ukur dengan `web-vitals` 6.2.3 di build produksi (opsional kirim ke endpoint log internal).
- Hindari waterfall: prefetch di loader route paralel; `useSuspenseQuery` tidak mendukung cancel — pakai `useQuery` untuk pencarian yang perlu dibatalkan.

## 14. Keamanan frontend

**Fakta**
- OWASP: jangan simpan session identifier di localStorage; pakai cookie `HttpOnly` [resmi, https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html].
- OWASP CSRF: stateful → synchronizer token dikirim di **header kustom**; `Sec-Fetch-Site` sebagai sinyal utama dengan fallback verifikasi `Origin` wajib; SameSite hanya defense in depth; gunakan prefix `__Host-`; XSS mengalahkan semua mitigasi CSRF [resmi, https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html].
- Vite + CSP: `html.cspNonce` untuk nonce per request; aset kecil di-inline sebagai `data:` kecuali `build.assetsInlineLimit: 0`; jangan izinkan `data:` di `script-src` [resmi, https://vite.dev/guide/features].

**Rekomendasi**
- Tidak ada token/secret di `localStorage`/`sessionStorage`/IndexedDB; hanya preferensi UI. Tidak ada secret di `import.meta.env` (semua `VITE_*` publik).
- CSRF token hanya di memori (dari `GET /auth/session`) dan dikirim di header pada metode tidak aman.
- CSP produksi (dikirim Go API untuk `index.html`), awal: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'` + `require-trusted-types-for 'script'; trusted-types app-sanitize` setelah diuji. Set `build.assetsInlineLimit: 0` agar `img-src data:` bisa dihapus. Kebutuhan `'unsafe-inline'` untuk style dari library komponen **perlu diuji** [belum diverifikasi].
- Tidak ada `eval`/`new Function`; URL dari pengguna divalidasi skemanya sebelum dirender sebagai `href`.
- Dependensi: lockfile dipin, `npm audit`/Dependabot, review paket runtime baru (alasan: insiden supply-chain seperti shai-hulud disebut sebagai alasan openapi-typescript dihentikan).

## 15. i18n (Indonesia/Inggris)

**Fakta**: Lingui **6.12.0** — ICU MessageFormat, macro dikompilasi saat build (Babel/SWC), ekstraksi katalog PO, runtime ~2 kB, plugin Vite [resmi, https://lingui.dev/introduction]. react-i18next **18.0.3** / i18next **27.2.11**; react-intl (FormatJS) **12.2.3** [npm].

**Rekomendasi**: bila dua bahasa memang dibutuhkan di rilis pertama, **Lingui** (runtime kecil, pesan type-safe via macro, ICU untuk plural); macro butuh Babel, yang sudah ada untuk React Compiler. Bila hanya Indonesia dulu: tulis teks di satu modul per fitur dan pakai `Intl.DateTimeFormat`/`Intl.NumberFormat` (`id-ID`), sehingga i18n bisa ditambah tanpa refactor besar. react-i18next adalah alternatif tanpa langkah build dengan ekosistem terbesar [komunitas]. Keyakinan rendah–sedang karena kebutuhan bahasa belum diputuskan.

---

## Usulan stack web

Versi = terbaru per 2026-12-11; pin exact di lockfile.

| Area | Paket | Versi |
|---|---|---|
| Runtime | `react`, `react-dom` | 19.3.x |
| Compiler | `babel-plugin-react-compiler` + `@rolldown/plugin-babel` | 1.0.x |
| Build | `vite`, `@vitejs/plugin-react` | 8.4.x, 6.3.x |
| Bahasa | `typescript` 7.0.x untuk typecheck + TS 6.0.3 untuk lint (sementara) | — |
| Routing | `@tanstack/react-router` + `@tanstack/router-plugin` (autoCodeSplitting) | 1.171.x |
| Server state | `@tanstack/react-query` (+ devtools di dev) | 5.108.x |
| Klien API | `orval` (fetch + react-query + zod + msw), mutator sendiri | 8.52.x |
| Validasi | `zod` | 4.6.x |
| Form | `@tanstack/react-form` (atau `react-hook-form` 7 + `@hookform/resolvers`) | 1.33.x |
| Komponen | `react-aria-components` | 1.23.x |
| Styling | CSS Modules + token CSS custom properties (tanpa dependensi) | — |
| Ikon | `lucide-react` | 1.89.x |
| Virtualisasi | `@tanstack/react-virtual` (saat dibutuhkan) | 3.14.x |
| Konten aman | `dompurify` + parser Markdown tanpa raw HTML (mis. `react-markdown`) | 3.5.x |
| i18n | `@lingui/core`, `@lingui/react`, `@lingui/vite-plugin` (bila 2 bahasa) | 6.12.x |
| Client state | (tidak ada); `zustand` 5.1 hanya bila terbukti perlu | — |
| Tes | `vitest`, `@vitest/browser-playwright`, `vitest-browser-react`, `msw` | 5.1.x, 2.3.x, 3.0.x |
| E2E & a11y | `@playwright/test`, `@axe-core/playwright` | 1.66.x, 4.14.x |
| Lint/format | `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`, `prettier` | 10.16.x, 8.75.x, 7.1.x, —, 3.10.x |
| Bundle | `rollup-plugin-visualizer`, `size-limit` | 7.3.x, 14.3.x |
| Runtime Node (dev/CI) | Node 22 LTS ≥ 22.12 (atau 24) — syarat Vite 8, Vitest 5, MSW 3 | — |

Editor rich text: sengaja tidak dicantumkan (keputusan terpisah); apa pun pilihannya wajib lazy-load dan keluarannya lewat `SafeMarkdown`.

## Dampak ke API (`api`)

Hal yang perlu disediakan Go API agar web client di atas berjalan baik:

1. **OpenAPI 3.1 ramah codegen**
   - `operationId` unik dan stabil di setiap operasi (jadi nama hook, mis. `listMyTasks`); `tags` per fitur (jadi file per fitur di Orval).
   - Skema bernama di `components/schemas` (hindari skema inline anonim); `enum` string untuk status/role; `format: uuid|date|date-time`; nullable dengan `type: [X, "null"]`; `maxLength`/`maxItems`/`minimum` diisi (Zod generate ikut membatasi form).
   - Response error, header (`Idempotency-Key`, CSRF), dan parameter pagination didefinisikan sebagai komponen yang dipakai ulang.
   - CI: jalankan Orval terhadap `openapi.yaml` agar perubahan kontrak yang mematahkan web terdeteksi di PR API.
2. **Bootstrap session**: `GET /auth/session` (atau `/me`) mengembalikan user, tenant, role, **daftar kapabilitas** untuk UI (mis. `can_review`, `can_manage_projects` — hanya untuk tampilan; otorisasi tetap di server), dan **CSRF token**. Login dev/Ecopa redirect kembali ke SPA.
3. **CSRF**: cookie session `__Host-` + `HttpOnly` + `Secure` + `SameSite=Lax`; metode tidak aman wajib header CSRF (synchronizer token terikat session) **dan** cek `Sec-Fetch-Site`/`Origin`; gagal → 403 dengan kode khusus (mis. `csrf_invalid`) agar klien bisa refresh token sekali.
4. **Envelope error konsisten** (sudah diminta §2.6): `{ error: { code, message, request_id, details: [{ field, code, message }] } }`; `field` memakai path JSON body (mis. `items[2].title`) agar bisa dipetakan ke field form; `code` stabil dan terdokumentasi (`validation_failed`, `unauthenticated`, `forbidden`, `not_found`, `conflict`, `idempotency_conflict`, `rate_limited`). Header `X-Request-Id` di semua response.
5. **Pagination**: bentuk seragam. Cursor: `?limit=&cursor=` → `{ data: [...], page: { next_cursor, has_more } }`; default ≤ 50, maks 100 (§3.1). Untuk tabel admin yang butuh nomor halaman (spec: ukuran 10/25/50), sediakan `total` (atau offset) secara eksplisit per endpoint. Urutan stabil (tie-breaker `id`).
6. **Idempotency**: `Idempotency-Key` dideklarasikan di OpenAPI untuk create/aksi; replay mengembalikan response yang sama; kunci sama + payload beda → 409 `idempotency_conflict`.
7. **Konkurensi**: field `version` atau `ETag`/`If-Match` pada resource yang diedit (task, project) → 409/412 bila basi, agar UI bisa menampilkan konflik, bukan menimpa diam-diam.
8. **Filter & pencarian**: parameter query sederhana dan bertipe (`status`, `due`, `q`, `from`, `to`) yang dapat dicerminkan 1:1 ke search params router; `q` dengan batas panjang dan rate limit; 429 dengan `Retry-After`.
9. **Konten Markdown**: API menyimpan Markdown sumber, memvalidasi panjang, menyanitasi/menolak konten berbahaya saat tulis, dan mendokumentasikan subset Markdown yang diizinkan agar renderer klien memakai allowlist yang sama.
10. **Penyajian SPA satu origin**: dev → Vite `server.proxy` ke Go API; prod → Go (atau reverse proxy) menyajikan `index.html` dengan `Cache-Control: no-cache` + header keamanan (CSP, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`) dan aset ber-hash dengan `Cache-Control: public, max-age=31536000, immutable`; fallback route SPA untuk path non-API (prefix API mis. `/api/v1`). Bila CSP memakai nonce, Go mengganti placeholder `html.cspNonce` per request.
11. **Tanggal & zona waktu**: `date` (tanpa jam) untuk tenggat, `date-time` UTC ISO 8601 untuk timestamp; zona waktu tenant/user dikirim di session agar UI memformat konsisten.

## Hal yang belum diverifikasi / perlu diuji saat scaffold
- Wiring paket TS 7 + TS 6 berdampingan dengan typescript-eslint 8.75.
- Kompatibilitas Orval 8 dengan fitur OpenAPI 3.1 yang dipakai `openapi.yaml` (file belum ada).
- Kebutuhan `style-src 'unsafe-inline'` dari React Aria / library lain di bawah CSP ketat.
- Kompatibilitas `rollup-plugin-visualizer` dengan Vite 8 (Rolldown).
- Pola `ensureQueryData` di loader TanStack Router (dari docs TanStack, tidak dibaca ulang hari ini).
