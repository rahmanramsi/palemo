# Rencana web

Halaman ini memuat rencana awal pembangunan aplikasi web Palemo v2: arah, struktur kode awal, fase,
dan risiko. Keputusan yang sudah final dicatat sebagai ADR di
[keputusan arsitektur](../decisions/README.md). Tempat setiap layar ada di
[peta layar per journey](web-screen-map.md), dan struktur kode yang berlaku ada di
[Arsitektur](../../ARCHITECTURE.md).

## Arah

- Aplikasi web ditulis ulang seperti API (lihat
  [0006](../decisions/0006-penulisan-ulang-tanpa-migrasi.md)). Gaya visual dashboard aplikasi lama
  dipertahankan: warna, preset tema (`--tone-*`), font, kepadatan, dan tata letak shell. Gaya itu
  dibangun ulang sebagai token Tailwind dan shadcn (lihat
  [0026](../decisions/0026-tailwind-shadcn-dan-gaya-aplikasi-lama.md)). Preset tema kemudian dihapus dan
  tinggal satu palet ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)).
- Layar diturunkan dari journey tiap role, bukan dari daftar fitur.
- Web adalah SPA yang hanya bicara dengan API di origin yang sama dan memakai cookie sesi. Kontrak
  tunggalnya `api/openapi.yaml`; klien dibuat dari kontrak, tidak ditulis tangan.
- Aturan `specs/05-security-performance-standards.md` berlaku: pagination, debounce, pembatalan
  request usang, code splitting, review bila bundle awal naik lebih dari 30 kB gzip, render konten
  aman, dan tidak ada rahasia di penyimpanan browser.
- Dasar teknis: [riset React](../../web/research/react-best-practices.md).

## Struktur kode awal

```
v2/web/
  src/
    app/            QueryClient, router, providers, error boundary global, shell
    routes/         file route TanStack Router (tipis: validasi search params, prefetch, halaman)
    features/       tasks/ reviews/ objectives/ projects/ dashboard/ org/ users/
                    audit/ knowledge/ time-tracking/  — tiap fitur: components/, queries.ts,
                    mutations.ts (tanpa file tes; styling lewat kelas Tailwind)
    components/ui/  komponen shadcn/ui (disalin oleh CLI shadcn, boleh diubah)
    shared/         komponen bersama milik kita (Pagination, DataTable/kartu mobile, ...)
    shared/lib/     format tanggal/angka, SafeMarkdown, util
    api/generated/  output Orval (di-commit, tidak pernah diedit tangan — D2)
    api/client.ts   mutator: credentials, Idempotency-Key, If-Match, problem+json → ApiError
    styles/         globals.css: token tema (tone preset dari aplikasi lama), light/dark

## Fase

Pembuatan project dari template (W3) sudah dihapus, dan timer (W5) disembunyikan sementara; lihat
[0058](../decisions/0058-dua-belas-pemangkasan-fitur.md).

Fase web mengikuti fase API di [rencana API](api-plan.md#fase).

| Fase | Isi | Butuh API | Selesai bila |
|---|---|---|---|
| W0. Kerangka | Bun 1.4, Vite, TS 7, router, Query, Orval + mutator, lint minimal + Prettier, Tailwind + shadcn, Lingui, proxy dev ke API, CSP ketat di build, preview per branch, pelapor error browser | fase 0 (`openapi.yaml` awal) | Typecheck, lint, build hijau; halaman kosong tersaji lewat API |
| W1. Desain dasar | Ambil gaya dashboard lama (warna, preset tone, font, tata letak shell) jadi token tema shadcn; tema terang/gelap; shell + navigasi mobile-first; Lingui en/id | — | Kontras WCAG 2.2 AA di dua tema (dicek manual); nyaman di ponsel |
| W2. Sesi & organisasi | Login dev, `/me`, navigasi per role; layar Organisasi dan User | fase 1, 1b | Admin bisa menyiapkan divisi, tim, supervisor divisi, user |
| W3. Objective, KPI, project, task | Divisi saya (objective + KPI), Project, buat dari template, Tugas, Detail task, task lepas | fase 2 | Supervisor mengisi objective dan KPI; project dibuat; staff melihat dan mengerjakan task (dicoba di preview) |
| W4. Review | Ajukan review, antrean review, keputusan, riwayat | fase 3 | Alur ajukan → revisi → ajukan ulang → setuju dicoba di preview |
| W5. Timer | Timer di shell, start/stop dari task, tanda auto-stop | fase 4 | Satu timer aktif tercermin di semua tab |
| W6. Dashboard | Beban kerja divisi, ringkasan semua divisi (manager), status risiko | fase 5 | Angka sama dengan respons API |
| W7. Knowledge | Daftar, baca (struktur teks hasil ekstraksi server), cari, tulis di editor layar penuh Wordcraft dengan simpan otomatis, draf privat, dan versi per sesi | fase 6 | Konten berbahaya tidak dieksekusi; editor di-lazy-load; privasi draf ditegakkan di API |
| W8. Audit | Daftar audit dengan filter | fase 7 | Cursor pagination, tanpa data sensitif |
| W9. Ecopa | Login lewat Ecopa, logout, sesi dicabut | fase 8 | Sesuai rencana Ecopa |

## Risiko dan hal yang belum diverifikasi

- Orval 8 dengan OpenAPI 3.1 `openapi.yaml` yang sebenarnya (file belum ada). Bila API turun ke
  3.0.3 ([0012](../decisions/0012-kontrak-openapi-ditulis-lebih-dulu.md)), tidak masalah untuk Orval.
- shadcn/ui (Base UI) di bawah CSP ketat: apakah butuh `style-src 'unsafe-inline'`.
- `rollup-plugin-visualizer` dengan Vite 8 (Rolldown).
- TanStack Router merilis sangat sering: versi dipin dan diperbarui berkala.
- Full Bun: React Compiler (Babel), macro Lingui, dan Orval belum diuji di runtime Bun; dicek di
  W0. Bila ada yang gagal, cari perbaikan/alternatif yang jalan di Bun, bukan kembali ke Node.
- Gaya lama ditulis dengan CSS biasa; menerjemahkannya ke token Tailwind/shadcn bisa tidak
  persis sama di beberapa komponen.
