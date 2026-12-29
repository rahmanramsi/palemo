# 0025. Stack aplikasi web

Status: Diterima

## Konteks

Aplikasi web Palemo adalah dashboard di balik login tanpa kebutuhan SEO. API sudah ditulis dengan Go
dan punya kontrak OpenAPI. Hampir semua layar adalah daftar dengan filter. Dasar teknisnya ada di
[riset React](../../apps/web/research/react-best-practices.md).

## Keputusan

| Area | Pilihan | Alternatif | Alasan |
|---|---|---|---|
| Aplikasi | SPA dengan Vite 8, React 19.3, dan React Compiler 1.0, tanpa SSR | Next.js, React Router framework mode | Dashboard di balik login tanpa SEO; react.dev menyebut SPA dengan Vite sah untuk kasus ini. |
| Bahasa | TypeScript 7 (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `moduleResolution: bundler`) | TypeScript 6 | Typecheck sekitar 10 kali lebih cepat. Lint minimal tidak memakai aturan bertipe. Bila parser lint menuntut TypeScript < 6.1, parser itu mendapat TypeScript 6 sebagai dependensi lint saja. |
| Router | TanStack Router (file-based, `autoCodeSplitting`, search params divalidasi) | React Router 8 | Filter di URL bertipe, tervalidasi, dan terintegrasi dengan TanStack Query. |
| Data server | TanStack Query 5 (`queryOptions`, `signal` di setiap request, `placeholderData` saat ganti halaman, invalidasi setelah mutasi) | Loader router saja | Cache, pembatalan, retry, dan invalidasi bawaan. |
| Klien API | Orval 8 dari `openapi.yaml` (fetch, hook Query, skema Zod) dengan satu mutator buatan sendiri | Kubb; openapi-fetch (maintenance mode sejak 19 September 2026) | Satu sumber tipe dan validasi dengan API. |
| Form | TanStack Form dan Zod 4 (skema dari Orval) | React Hook Form 7 (v8 masih beta) | Standard Schema native, satu ekosistem dengan Router dan Query. |
| State klien | URL search params, state lokal, dan Context kecil (sesi, tema). Zustand hanya bila terbukti perlu. | Zustand atau Jotai sejak awal | Satu sumber kebenaran dan rerender minimal. |

## Konsekuensi

- Web adalah SPA yang hanya bicara dengan API di origin yang sama dan memakai cookie sesi.
- Klien API dibuat dari kontrak, tidak ditulis tangan (lihat [0032](0032-kode-orval-di-commit.md)).
- TanStack Router merilis sangat sering, jadi versinya dipin dan diperbarui berkala.
- Rincian klien, cache query, dan bundle ada di
  [Klien API dan build web](../reference/web-client-and-build.md).
