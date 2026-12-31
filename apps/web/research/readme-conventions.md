# Riset: README vs dokumentasi rinci, dan usulan struktur dokumen Palemo

Status: riset, belum keputusan. Dibuat: 2026-12-15.
Konteks: pemilik menilai README v2 terlalu panjang (`EXECUTION.md`, bagian "README terlalu panjang").
Ukuran saat ini: `apps/api/README.md` 1.183 baris, `apps/web/src/shared/README.md` 563, `journeys/README.md` 444,
`apps/api/db/README.md` 395, `apps/web/README.md` 327. Tidak ada `README.md`. Dokumen lain yang besar:
`apps/web/UX-GUIDELINES.md` 3.116, `JOURNEYS.md` 1.610, `apps/api/ECOPA.md` 1.021, `EXECUTION.md` 948,
`apps/api/PLAN.md` 613, `apps/web/PLAN.md` 397. Total Markdown di `v2/` sekitar 17.700 baris.

Cara verifikasi:
- README tiap proyek dibaca mentah lewat `gh api repos/<org>/<repo>/readme` (file yang benar-benar
  ditampilkan GitHub) pada 2026-12-15. Daftar file repo diambil dari `gh api repos/<org>/<repo>/git/trees/<branch>?recursive=1`.
  Panjang sub-README dan dokumen rinci dihitung dari `raw.githubusercontent.com`.
- "Baris total" = `wc -l`. "Baris isi" = baris yang tidak kosong dan tidak diawali `<`, `[![`, atau `![`
  (membuang badge, logo, HTML tata letak). Angka ini lebih jujur untuk membandingkan jumlah teks.
- Panduan (GitHub Docs, Google, Diátaxis, Write the Docs, matklad, Nygard, Keep a Changelog) dibaca dari
  sumber aslinya; kutipan di bawah disalin dari teks sumber.

## 1. Ringkasan temuan

1. README root proyek **aplikasi** pendek. Median baris isi 72 (9 aplikasi). Isinya: apa ini, cara
   memulai, tautan ke dokumentasi, cara berkontribusi, lisensi. Detail dipindah ke situs docs, `docs/`,
   `CONTRIBUTING.md`, atau dokumen developer terpisah.
2. README panjang (400 sampai 800 baris) hanya muncul pada dua pola: **library kecil tanpa situs docs**
   (`go-chi/chi`, `pressly/goose`) yang memakai README sebagai referensi API, dan satu outlier aplikasi
   (`calcom/cal.com`) yang memuat 12 panduan kredensial integrasi dan 6 target deploy.
3. Sub-README di monorepo hampir selalu 10 sampai 150 baris: apa isi paket, cara menjalankan, tautan.
   Yang lebih panjang adalah README yang sebenarnya dokumen rinci (benchmark, suite E2E).
4. Dokumen rinci tinggal di folder terpisah dengan nama jelas: `docs/` (gitea, outline, sqlc, river),
   `contribute/` (grafana), `dev-docs/` (excalidraw), `DEVELOPERS.md` (supabase), `DESIGN.md` (twenty),
   `specs/<fitur>/` (cal.com). Panjang tiap file rinci umumnya 50 sampai 450 baris, dipecah per topik.
5. Tidak ada satu pun dari 17 repo yang menaruh log eksekusi, rencana, atau hasil uji di README.
   Keputusan dicatat di ADR (`docs/architecture-decisions/` di backstage, `specs/<fitur>/decisions.md` di cal.com),
   perubahan di `CHANGELOG.md`.
6. Penyebab README Palemo panjang: README mencampur empat jenis dokumen Diátaxis (tutorial mulai cepat,
   how-to seperti Keycloak/SeaweedFS, referensi seperti perilaku HTTP, dan penjelasan seperti RLS)
   ditambah riwayat (gelombang, "Wave 4 additions", pengecualian kontrak).

## 2. Panduan dari sumber resmi

| Sumber | Yang dikatakan | Akibat untuk Palemo |
|---|---|---|
| GitHub Docs, "About the repository README file" | README biasanya memuat: apa yang dilakukan proyek, mengapa berguna, cara memulai, di mana mendapat bantuan, siapa yang memelihara. "A README should only contain information necessary for developers to get started using and contributing to your project. Longer documentation is best suited for wikis." GitHub memilih README dari `.github/`, lalu root, lalu `docs/`. | README hanya untuk memulai dan berkontribusi. Detail ke `docs/`. Perlu `README.md` sebagai pintu masuk. |
| Google documentation guide, "READMEs" | "A README is a short summary of the contents of a directory." README berada di direktori kode, bukan di folder docs. Setiap package-level README memuat atau menunjuk: isi paket dan gunanya, kontak, status, cara pakai (perintah yang bisa disalin), tautan ke dokumentasi. | `apps/api/`, `apps/web/`, `journeys/`, `apps/api/db/` masing-masing tetap punya README, tetapi isinya ringkasan plus tautan. |
| Google documentation guide, "Best practices" | "Minimum Viable Documentation: A small set of fresh and accurate docs is better than a large assembly of documentation in various states of disrepair." "Delete Dead Documentation." "Duplication is Evil." README "orients the new user to the directory and points to more detailed explanation"; folder `docs` menjelaskan cara memulai, memakai, dan arsitektur. | Hapus riwayat dan duplikasi saat memindah. Satu fakta, satu tempat. |
| Diátaxis | Empat jenis dokumentasi untuk empat kebutuhan: tutorial (belajar), how-to guide (menyelesaikan tugas, "about goals, projects and problems, not about tools"), reference ("describe, as succinctly as possible, and in an orderly way"), explanation ("a discursive treatment of a subject, that permits reflection"). Jenis yang dicampur merusak satu sama lain. | Struktur `docs/` mengikuti empat jenis ini. README hanya berisi bagian tutorial terkecil (mulai cepat) dan tautan. |
| Write the Docs, "A beginner's guide to writing documentation" | README menyatakan apa yang dilakukan proyek, contoh kecil, instalasi. "Keep your install instructions to a couple of lines for the basic case. Link to a page with more information and any caveats." | Mulai cepat di README maksimal satu blok perintah. Varian (SSO lokal, object storage, paralel) ke how-to. |
| matklad, "ARCHITECTURE.md" | Untuk proyek 10k sampai 200k baris, tambahkan `ARCHITECTURE.md` di samping README dan CONTRIBUTING. "Keep it short." Isi: gambaran masalah, codemap ("where's the thing that does X?"), batas antar lapisan, invariant arsitektur (sering berupa ketiadaan sesuatu), lalu cross-cutting concerns. Sebut nama file dan tipe, jangan tautkan langsung (tautan cepat basi). Contoh acuan: `rust-analyzer` architecture.md (517 baris). | Bagian "Struktur folder", "Rantai request", "Konteks request dan principal", RLS, audit, dan batas impor pindah ke satu `ARCHITECTURE.md`. |
| Michael Nygard, "Documenting Architecture Decisions" | ADR disimpan di repo (`doc/arch/adr-NNN.md`), bernomor berurutan, tidak dipakai ulang; keputusan yang diganti ditandai "superseded" dengan rujukan penggantinya; "one or two pages long". | Keputusan K1–K9, W1–W14, "keputusan tanpa pemilik", "Riwayat keputusan" UX menjadi ADR di `docs/decisions/`. |
| joelparkerhenderson/architecture-decision-record | Membuat direktori ADR; sebagian tim lebih suka nama `decisions` daripada `adr` karena lebih mudah dipahami dan menampung keputusan non-arsitektur. | Pakai `docs/decisions/` (bahasa tim campuran teknis dan produk). |
| Keep a Changelog 1.1.0 | Changelog adalah "a curated, chronologically ordered list of notable changes"; "Changelogs are for humans"; log commit bukan changelog. | Log gelombang bukan README dan bukan changelog. Simpan sebagai log arsip; ringkasan perubahan penting bisa ke `CHANGELOG.md` bila dibutuhkan. |

## 3. Sampel proyek (17 repo, dibaca 2026-12-15)

### 3.1 README root

| Repo (branch) | Jenis | Baris total / isi | Urutan bagian README | Yang dipindah keluar README |
|---|---|---|---|---|
| sqlc-dev/sqlc (main) | Go tool | 59 / 22 | Overview, Supported languages, Sponsors | Semua dokumentasi di situs docs; sumbernya `docs/` dibagi `tutorials/`, `howto/`, `reference/`, `overview/`, `guides/` (bentuk Diátaxis). Panduan dev di `docs/guides/development.md`. |
| riverqueue/river (master) | Go library | 225 / 171 | Job args and workers, Registering workers, Starting a client, Inserting jobs, Other features, Cross language enqueueing, Development | Tidak ada README di root; GitHub menampilkan `docs/README.md` (juga dokumentasi paket). Setup dev di `docs/development.md` (98). `CHANGELOG.md` di root. |
| golang-migrate/migrate (master) | Go tool + library | 196 / 139 | Databases, Migration Sources, CLI usage, Use in your Go project, Getting started, Tutorials, Migration files, Coming from another tool, Versions, Development and Contributing | `GETTING_STARTED.md` (53), `MIGRATIONS.md`, `FAQ.md`, `CONTRIBUTING.md` (24), `SECURITY.md`. 35 sub-README per driver dan sumber. |
| pressly/goose (main) | Go tool + library | 539 / 394 | Install, Usage (per subperintah), Environment Variables, Migrations (SQL, embedded, Go), Hybrid Versioning, Drivers, License | README berfungsi sebagai referensi CLI. `CHANGELOG.md` terpisah. |
| go-chi/chi (master) | Go library | 605 / 474 | Install, Features, Examples, Router interface, Middlewares, context?, Benchmarks, Credits, Beyond REST, License | README adalah referensi API. `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`; hanya 1 README. |
| grafana/grafana (main) | Aplikasi Go + React | 50 / 29 | Get started, Documentation, Contributing, Get involved, License | `CONTRIBUTING.md` (140); `contribute/developer-guide.md` (431); `contribute/architecture/`, `contribute/backend/` (database, errors, style-guide 238), `contribute/style-guides/` (frontend 363, e2e-playwright 294, accessibility, code-comments); situs grafana.com/docs. |
| excalidraw/excalidraw (master) | Aplikasi React | 165 / 89 | Features, Excalidraw.com, Quick start, Excalidraw+, CLI, Documentation, Contributing, Integrations, Who's integrating, Sponsors | `dev-docs/` (situs Docusaurus, termasuk `docs/codebase`); `CONTRIBUTING.md` hanya 3 baris tautan. |
| calcom/cal.com (main) | Aplikasi Next.js | 837 / 515 | About, Built With, Getting Started, Development (Setup, E2E-Testing, Upgrading), Deployment (6 platform), License, CSP, Integrations (12 panduan kredensial), Contributing, Acknowledgements | Outlier. Tetap ada `CONTRIBUTING.md` (215), `specs/` (spec per fitur dengan `design.md`, `decisions.md`, `implementation.md`; `specs/README.md` 82), `agents/rules/`, `PERMISSIONS.md`, `docs/api-reference`. |
| makeplane/plane (preview) | Aplikasi Django + React | 167 / 74 | Installation, Features, Local development, Built with, Screenshots, Documentation, Community, Security, Contributing, License | `CONTRIBUTING.md` (304), `docs/linting.md`, situs docs. |
| twentyhq/twenty (main) | Aplikasi NestJS + React | 176 / 54 | Why Twenty, Installation (Cloud, Build an app, Self-hosting), Everything you need, Stack, Thanks, Join the Community | `DESIGN.md` di root (282) untuk panduan desain; `.github/CONTRIBUTING.md`; `packages/twenty-docs` (situs docs). |
| outline/outline (main) | Aplikasi Node + React | 99 / 51 | Installation, Translation, Development (Architecture, Debugging, Tests, Migrations), License | `docs/ARCHITECTURE.md` (68), `docs/SECURITY.md`, `docs/SERVICES.md`, `docs/TRANSLATION.md`; situs docs untuk hosting dan pengembangan lokal. |
| docmost/docmost (main) | Aplikasi NestJS + React | 109 / 63 | Getting started, Features, Paid editions, Screenshots, License, Contributing, Thanks | Panduan dev di situs docmost.com/docs. |
| supabase/supabase (master) | Monorepo platform | 288 / 106 | Documentation, Community & Support, How it works, Badges, Translations | `DEVELOPERS.md` (213), `CONTRIBUTING.md` (35), situs docs. |
| vercel/turborepo (main) | Monorepo Rust + TS | 52 / 18 | Getting Started, Contributing, Community, Who is using, Updates, Security, Telemetry | `CONTRIBUTING.md`, `RELEASE.md`, `REVIEW.md`; situs turborepo.com. |
| TanStack/router (main) | Monorepo library | 194 / 52 | TanStack Router (tautan docs), TanStack Start (tautan docs), Get Involved, Partners, Ecosystem | `docs/router`, `docs/start` adalah sumber situs; `CONTRIBUTING.md` (162), `DEBUGGING.md`, `docs/router/decisions-on-dx.md`. |
| microsoft/playwright (main) | Tool + library | 318 / 211 | Get Started, Playwright Test (Install, Write, Run, Key capabilities), CLI, MCP, Library, VS Code, Cross-Browser, Other Languages, Resources | `docs/src` sumber playwright.dev; `CONTRIBUTING.md` (162), `FILING_ISSUES.md`, `SUPPORT.md`. |
| go-gitea/gitea (main) | Aplikasi Go | 187 / 72 | Purpose, Documentation, Building, Contributing, Translating, Official projects, Communication, Authors, Backers, Sponsors, FAQ, License, Further information (tangkapan layar) | `CONTRIBUTING.md` (294); `docs/` berisi `development.md`, `testing.md` (162), `guidelines-frontend.md` (101), `guidelines-backend.md`, `guidelines-refactoring.md`, `release-management.md`, `build-*.md`. |

Statistik:

| Kelompok | Repo | Median baris isi | Rentang |
|---|---|---|---|
| Aplikasi | grafana, excalidraw, cal.com, plane, twenty, outline, docmost, supabase, gitea | 72 | 29 sampai 515 |
| Aplikasi tanpa cal.com | 8 repo | 68 | 29 sampai 106 |
| Library/tool dengan situs docs | sqlc, turborepo, TanStack/router, playwright | 37 | 18 sampai 211 |
| Library/tool tanpa situs docs terpisah | chi, goose, migrate, river | 283 | 139 sampai 474 |

Palemo adalah aplikasi, bukan library. Pembanding yang tepat adalah kelompok aplikasi.

### 3.2 Sub-README di monorepo

| Repo | Jumlah README di luar root | Contoh dan panjang (baris total) | Pola |
|---|---|---|---|
| supabase | 121 | `apps/docs` 13, `apps/studio` 88, `apps/ui-library` 49, `docker` 96, `apps/www` 274; suite E2E: `e2e/studio` 182, `e2e/docs` 285 | README aplikasi pendek; README suite E2E lebih panjang karena berisi prasyarat, variabel env, "What should I test?", mock API. |
| calcom/cal.com | 53 | `packages/emails` 24, `packages/app-store-cli` 11, `agents` 78, `specs` 82, `packages/embeds` 242 | Sebagian besar di bawah 100. |
| makeplane/plane | 10 | `apps/space` 27, `packages/editor` 76, `packages/logger` 70, `packages/decorators` 104 | Semua di bawah 110. |
| twentyhq/twenty | 63 | `twenty-e2e-testing` 48, `twenty-emails` 33, `twenty-sdk` 48, `twenty-cli` 101, `twenty-docs` 112 | README E2E: prasyarat, perintah run/UI/debug/report, Q&A. |
| excalidraw | 11 | `packages/common`/`element`/`math` 19, `packages/utils` 105, `packages/excalidraw` 144 (paket npm publik) | Paket internal kira-kira 20 baris. |
| grafana | 162 | `contribute/README.md` 25, `contribute/backend/README.md` 29, `apps/plugins` 19, `apps/advisor` 162, `devenv` 121 | README folder `contribute/` hanya indeks; isi ada di file topik. |
| vercel/turborepo | 239 | crate `turborepo-*` 21 sampai 34 | Setiap crate: satu paragraf tujuan dan tautan. |
| TanStack/router | 161 | `packages/react-router` 45, `react-router-devtools` 22, `react-start-client` 9; `benchmarks/*` 53 sampai 579 | Paket pendek; README benchmark panjang karena berupa laporan metodologi. |
| docmost | 4 | `apps/client` 27, `apps/server` 97 | |
| outline | 5 | `server/mcp` 10, `shared/i18n` 3 | |
| river | 36 | `js/migrate` 131, `js/test` 106, `ruby/migration` 13 | |

Kesimpulan: sub-README paket internal 10 sampai 150 baris. README suite E2E 50 sampai 285 baris.
Tidak ada sub-README aplikasi yang mendekati 1.000 baris.

### 3.3 Dokumen rinci: nama, tempat, panjang

| Jenis dokumen | Contoh nyata | Panjang per file | Lokasi |
|---|---|---|---|
| Panduan developer (setup lengkap, debugging) | grafana `contribute/developer-guide.md`; supabase `DEVELOPERS.md`; gitea `docs/development.md`; river `docs/development.md` | 98 sampai 431 | Root (`DEVELOPERS.md`) atau `docs/`/`contribute/` |
| Kontribusi (alur PR, gerbang verifikasi, konvensi) | `CONTRIBUTING.md` di 12 dari 17 repo | 3 sampai 304 | Root atau `.github/` |
| Arsitektur | outline `docs/ARCHITECTURE.md` 68; rust-analyzer architecture 517; grafana `contribute/architecture/` (48 per topik) | 48 sampai 517 | Root atau `docs/` |
| Panduan desain/UI | twenty `DESIGN.md` 282; grafana `contribute/style-guides/frontend.md` 363, `accessibility.md`; gitea `docs/guidelines-frontend.md` 101; supabase `apps/design-system` (situs) | 100 sampai 360 per file | File per topik, bukan satu file raksasa |
| Panduan dan katalog uji | grafana `contribute/style-guides/e2e-playwright.md` 294; gitea `docs/testing.md` 162; supabase `e2e/studio/README.md` 182 | 160 sampai 300 | Di samping suite atau di `docs/` |
| Keputusan (ADR) | backstage `docs/architecture-decisions/` (17 file, `adr000-template.md`, `adr003-avoid-default-exports.md` 67 baris); cal.com `specs/<fitur>/decisions.md`; TanStack `docs/router/decisions-on-dx.md` | 1 sampai 2 halaman per keputusan | `docs/decisions/`, `docs/adr/`, atau di samping spec fitur |
| Rencana/spec fitur dan progres | cal.com `specs/<fitur>/design.md` + `implementation.md` (progres antar sesi) + `decisions.md` | per fitur | `specs/` |
| Changelog | river, goose, chi, grafana `CHANGELOG.md` | | Root |
| Instruksi agen AI | `AGENTS.md` di 13 dari 17 repo; `CLAUDE.md` di beberapa | | Root, terpisah dari README |

Catatan: tidak ada repo dalam sampel yang menyimpan log eksekusi per gelombang atau hasil uji terbaru di
dokumen yang dibaca manusia sebagai panduan. Hasil uji biasanya artefak CI (laporan Playwright HTML),
bukan Markdown yang dipelihara manual.

## 4. Apa yang masuk ke mana

| Tempat | Isi | Tidak berisi | Target panjang |
|---|---|---|---|
| `README.md` root | Satu paragraf apa itu Palemo; peta folder (`apps/api/`, `apps/web/`, `journeys/`, `docs/`); mulai cepat (satu blok perintah untuk menjalankan semuanya); tautan ke README paket, `ARCHITECTURE.md`, `CONTRIBUTING.md`, `docs/` | Konfigurasi lengkap, perilaku HTTP, riwayat, keputusan | 50 sampai 80 baris |
| README paket (`apps/api/`, `apps/web/`, `journeys/`, `apps/api/db/`, `apps/web/src/shared/`) | Apa isi folder; prasyarat; perintah yang bisa disalin (jalankan, cek, tes); tabel 5 sampai 10 perintah umum; tautan ke docs rinci | Penjelasan mengapa, daftar variabel lengkap, troubleshooting panjang, setup opsional | 40 sampai 120 baris |
| `ARCHITECTURE.md` | Masalah yang diselesaikan; codemap; batas lapisan; invariant (tenant, RLS, audit, idempotensi, tanpa login dev di biner produksi); cross-cutting concerns | Detail per modul, langkah operasional | 150 sampai 250 baris |
| `CONTRIBUTING.md` | Gerbang verifikasi; konvensi kode (tanpa komentar, codegen, i18n); cara memperbarui baseline OpenAPI; checklist review | Setup awal (sudah di README) | 100 sampai 200 baris |
| `docs/how-to/` | Tugas: SSO lokal dengan Keycloak, object storage, Wordcraft, menulis migrasi, menjalankan journey paralel, menulis spec journey, deploy biner tunggal, troubleshooting | Teori | 50 sampai 250 per file |
| `docs/reference/` | Konfigurasi env, perilaku HTTP, konvensi DB, komponen shared web, katalog journey, catatan OpenAPI | Langkah-langkah | sesuai kebutuhan, pecah di atas 400 |
| `docs/explanation/` | Model keamanan tenant dan RLS, protokol konkurensi dan urutan lock, aturan domain Objective/KPI/Task | Perintah | 100 sampai 300 per file |
| `docs/design/` | UX guidelines dipecah per topik | | ≤400 per file |
| `docs/decisions/` | ADR bernomor, satu keputusan per file, status (accepted/superseded) | Log progres | 1 sampai 2 halaman |
| `docs/plans/` | Rencana yang masih berjalan (fitur belum selesai, Ecopa) | Keputusan final (pindah ke ADR saat disetujui) | bebas, diarsipkan saat selesai |
| `docs/log/` | Log eksekusi, evaluasi, hasil journey, daftar cacat | Panduan | bebas, tidak ditautkan dari README kecuali satu baris |
| `docs/research/` | Catatan riset seperti file ini | | bebas |

## 5. Usulan struktur dokumen Palemo

### 5.1 Pohon file

```
v2/
├── README.md                     baru, ≤80 baris: apa ini, peta folder, mulai cepat, tautan
├── ARCHITECTURE.md               baru, ≤250 baris: codemap, batas, invariant
├── CONTRIBUTING.md               baru, ≤200 baris: gerbang verifikasi, konvensi, review
├── api/
│   ├── README.md                 ≤120 baris (dari 1.183)
│   └── db/README.md              ≤60 baris (dari 395)
├── web/
│   ├── README.md                 ≤100 baris (dari 327)
│   └── src/shared/README.md      ≤60 baris (dari 563): tabel komponen → file → dokumen pola
├── journeys/
│   └── README.md                 ≤100 baris (dari 444)
└── docs/
    ├── README.md                 ≤60 baris: indeks semua dokumen
    ├── how-to/
    │   ├── local-sso-keycloak.md
    │   ├── object-storage.md
    │   ├── wordcraft-editor.md
    │   ├── deploy-single-binary.md
    │   ├── update-openapi-baseline.md
    │   ├── write-migration.md
    │   ├── run-journeys-parallel.md
    │   ├── write-journey-spec.md
    │   └── troubleshooting.md
    ├── reference/
    │   ├── api-config.md
    │   ├── api-http-behavior.md
    │   ├── api-codegen-and-toolchain.md
    │   ├── openapi-notes.md
    │   ├── db-conventions.md
    │   ├── web-client-and-build.md
    │   ├── web-shared-patterns.md
    │   └── journeys-config-and-recording.md
    ├── explanation/
    │   ├── tenant-security-model.md
    │   ├── concurrency-and-locks.md
    │   └── domain-rules.md
    ├── journeys/
    │   ├── README.md             aturan journey + indeks ID (≤150 baris)
    │   ├── shell.md
    │   ├── staff.md
    │   ├── supervisor.md
    │   ├── manager.md
    │   └── admin.md
    ├── design/
    │   ├── README.md             prinsip + indeks
    │   ├── foundations.md
    │   ├── navigation-ia.md
    │   ├── interaction-patterns.md
    │   ├── screen-patterns.md
    │   ├── forms-and-fields.md
    │   ├── data-tables.md
    │   ├── detail-pages.md
    │   ├── ui-writing.md
    │   ├── language-dates-numbers-motion.md
    │   └── review-checklist.md
    ├── decisions/
    │   ├── README.md             indeks: nomor, judul, status
    │   ├── 0000-template.md
    │   └── NNNN-<judul>.md       satu per keputusan
    ├── plans/
    │   ├── api-plan.md
    │   ├── web-plan.md
    │   └── ecopa.md
    ├── log/
    │   ├── execution.md
    │   ├── evaluation.md
    │   ├── journey-results.md
    │   └── defects.md
    └── research/
        ├── api/ ...
        └── web/ ...
```

### 5.2 Target panjang dan isi README

| File | Maks | Bagian, berurutan |
|---|---|---|
| `README.md` | 80 | Palemo (2 sampai 3 kalimat); Isi repo (tabel folder → satu baris); Mulai cepat (prasyarat singkat + satu blok perintah API dan web); Login dev; Dokumentasi (tautan ke ARCHITECTURE, CONTRIBUTING, `docs/README.md`) |
| `apps/api/README.md` | 120 | Ringkasan; Prasyarat; Mulai cepat; Perintah umum (tabel); Variabel penting (≤8 baris, sisanya tautan); Verifikasi (perintah, detail ke CONTRIBUTING); Dokumen terkait |
| `apps/api/db/README.md` | 60 | Ringkasan; Role; Menjalankan migrasi; Tautan ke `db-conventions.md` dan `write-migration.md` |
| `apps/web/README.md` | 100 | Ringkasan; Prasyarat; Server dev; Perintah umum; Verifikasi; Dokumen terkait |
| `apps/web/src/shared/README.md` | 60 | Tabel: kebutuhan (list, form, overlay, picker, detail) → komponen → file → bagian di `web-shared-patterns.md` |
| `journeys/README.md` | 100 | Ringkasan; Prasyarat; Menjalankan satu journey dan semua; Perintah umum; Output; Tautan ke katalog, how-to paralel, how-to menulis spec |
| `docs/*` per file | 400 | Pecah bila melebihi |

### 5.3 Pemetaan file/bagian saat ini → lokasi baru

| Saat ini | Bagian (baris) | Lokasi baru | Catatan |
|---|---|---|---|
| (tidak ada) | | `README.md` | Baru. Ambil kalimat pembuka dari Ringkasan api/web/journeys. |
| `apps/api/README.md` | Ringkasan, Prasyarat, Mulai cepat, Masuk dengan login dev (1–114) | `apps/api/README.md` | Dipadatkan; login dev cukup satu langkah, detail ke root README. |
| `apps/api/README.md` | Konfigurasi (115–161) | `docs/reference/api-config.md` | README menyisakan variabel wajib. |
| `apps/api/README.md` | Perintah umum (162–189) | `apps/api/README.md` | Tabel. |
| `apps/api/README.md` | Timeout role `palemo_app` (190–204) | `docs/reference/api-config.md` | |
| `apps/api/README.md` | Verifikasi, Tes keamanan inti, Penjaga kontrak (205–289) | `CONTRIBUTING.md` | README menyisakan satu perintah cek. |
| `apps/api/README.md` | Memperbarui baseline OpenAPI (290–307) | `docs/how-to/update-openapi-baseline.md` | Termasuk catatan oasdiff vs salinan pra-ronde. |
| `apps/api/README.md` | Struktur folder (308–338) | `ARCHITECTURE.md` (codemap) | |
| `apps/api/README.md` | Konvensi kode fitur (339–369) | `CONTRIBUTING.md` | |
| `apps/api/README.md` | Perilaku HTTP: rantai request, probe, shutdown, timeout, cache/CORS, error, JSON, rate limit (370–514) | `docs/reference/api-http-behavior.md` | Rantai request dalam satu paragraf juga di `ARCHITECTURE.md`. |
| `apps/api/README.md` | Konteks request dan principal; Audit, log, data pribadi (515–557) | `ARCHITECTURE.md` (invariant) + `docs/explanation/tenant-security-model.md` | |
| `apps/api/README.md` | Paginasi; Perilaku kontrak khusus (558–600) | `docs/reference/api-http-behavior.md` | |
| `apps/api/README.md` | Biner produksi tanpa login dev; Web dari origin yang sama (601–654) | `docs/how-to/deploy-single-binary.md` | Invariant "tanpa login dev" juga di `ARCHITECTURE.md`. |
| `apps/api/README.md` | Editor Wordcraft (655–745) | `docs/how-to/wordcraft-editor.md` | |
| `apps/api/README.md` | Object storage dokumen knowledge (746–844) | `docs/how-to/object-storage.md` | Digabung dengan bagian serupa dari `apps/api/db/README.md`. |
| `apps/api/README.md` | Kode yang dihasilkan, aturan tenant sqlc, oapi-codegen; Toolchain dipin (845–917) | `docs/reference/api-codegen-and-toolchain.md` | Aturan tenant sqlc diringkas juga di `CONTRIBUTING.md`. |
| `apps/api/README.md` | Pengecualian kontrak (918–952) | `docs/decisions/` (satu ADR per pengecualian) | |
| `apps/api/README.md` | Ecopa SSO lokal dengan Keycloak (953–1145) | `docs/how-to/local-sso-keycloak.md` | |
| `apps/api/README.md` | Pemecahan masalah (1146–1183) | `docs/how-to/troubleshooting.md` | Satu file untuk api, web, journeys, db. |
| `apps/api/db/README.md` | Ringkasan, Role, Menjalankan migrasi (1–49) | `apps/api/db/README.md` | |
| `apps/api/db/README.md` | Migrasi, Konvensi skema, Idiom SQL, Grant, RLS, Fungsi SQL cermin, Append-only (50–278) | `docs/reference/db-conventions.md` | Prinsip RLS dan append-only ringkas di `ARCHITECTURE.md`. |
| `apps/api/db/README.md` | Menulis migrasi baru, indeks, backfill (279–321) | `docs/how-to/write-migration.md` | |
| `apps/api/db/README.md` | Dokumen knowledge di object storage, `000037` (322–376) | `docs/how-to/object-storage.md` + ADR rollback `000037` | |
| `apps/api/db/README.md` | Pemecahan masalah (377–395) | `docs/how-to/troubleshooting.md` | |
| `apps/web/README.md` | Ringkasan, Prasyarat, Server dev, Konfigurasi, Perintah, Verifikasi (1–95) | `apps/web/README.md` | |
| `apps/web/README.md` | Struktur folder (96–118) | `ARCHITECTURE.md` | |
| `apps/web/README.md` | Klien API, CSP produksi, Bundle awal, React Compiler, Ketahanan chunk, TypeScript 7/ESLint, Gaya (119–308, sebagian) | `docs/reference/web-client-and-build.md` | |
| `apps/web/README.md` | Cache query, Form edit, Objective dan KPI, Knowledge, Zona waktu (213–290, sebagian) | `docs/reference/web-shared-patterns.md` / `docs/explanation/domain-rules.md` | |
| `apps/web/README.md` | Pemecahan masalah (309–327) | `docs/how-to/troubleshooting.md` | |
| `apps/web/src/shared/README.md` | Bagian 1–8 (List, Form, Overlay, Async, Picker, Input, Wave 4, Detail) | `docs/reference/web-shared-patterns.md` | Hapus framing "waves 3–5" dan "Wave 4 additions"; susun per kebutuhan. README menyisakan tabel indeks. |
| `journeys/README.md` | Ringkasan, Prasyarat, Menjalankan journey, Perintah umum, Output (1–86, 214–261) | `journeys/README.md` | |
| `journeys/README.md` | Menjalankan paralel, Lock pool, Tempo dan worker (87–186) | `docs/how-to/run-journeys-parallel.md` | |
| `journeys/README.md` | Konfigurasi, Tempo rekaman, Overlay rekaman (187–213, 366–406) | `docs/reference/journeys-config-and-recording.md` | |
| `journeys/README.md` | Menulis spec, API `j`, Aturan spec, Bahasa dan data akun, Uji regresi komponen (262–365) | `docs/how-to/write-journey-spec.md` | API `j` sebagai tabel referensi di file yang sama. |
| `journeys/README.md` | Pemecahan masalah (407–444) | `docs/how-to/troubleshooting.md` | |
| `JOURNEYS.md` | Tujuan, Aturan journey (1–67) | `docs/journeys/README.md` | Tambah indeks ID agar pencarian ID bebas tetap satu grep. |
| `JOURNEYS.md` | Shell, Staff, Supervisor, Manager, Admin, Journey digabung (68–1240) | `docs/journeys/<role>.md` | |
| `JOURNEYS.md` | Cara menjalankan uji (1241–1261) | `journeys/README.md` | Hapus duplikasi. |
| `JOURNEYS.md` | Hasil terbaru (1262–1484) | `docs/log/journey-results.md` | Idealnya diganti laporan Playwright; Markdown hanya ringkasan. |
| `JOURNEYS.md` | Cacat yang ditemukan (1485–1610) | `docs/log/defects.md` | |
| `apps/web/UX-GUIDELINES.md` | Tujuan, Prinsip (7–96) | `docs/design/README.md` | |
| `apps/web/UX-GUIDELINES.md` | Fondasi; Navigasi dan IA; Pola interaksi; Pola layar; Form dan field; Tabel data; Halaman detail; Penulisan UI; Bahasa/tanggal/angka + Gerak | `docs/design/<topik>.md` (lihat pohon) | Fondasi (323 baris), Navigasi (492), Form (502), Halaman detail (432), Penulisan UI (578) perlu dipecah lagi bila melewati 400. |
| `apps/web/UX-GUIDELINES.md` | Checklist review; Lampiran kontras (3006–3103) | `docs/design/review-checklist.md` | Ditautkan dari `CONTRIBUTING.md`. |
| `apps/web/UX-GUIDELINES.md` | Riwayat keputusan (3104–3116) | `docs/decisions/` | |
| `apps/api/PLAN.md` | Keputusan teknis, Standar API, Struktur kerja, Pengerasan (§2–§2c) | `docs/decisions/` (K1–K9, K2′, dst. menjadi ADR) | |
| `apps/api/PLAN.md` | Journey acceptance (§3) | `docs/journeys/` | Jika belum tercakup. |
| `apps/api/PLAN.md` | Struktur kode (§4), Batas impor (§11) | `ARCHITECTURE.md` | |
| `apps/api/PLAN.md` | Model data (§5) | `docs/reference/db-conventions.md` atau dihapus bila sudah usang | Cek terhadap migrasi; hapus dokumentasi mati. |
| `apps/api/PLAN.md` | Protokol konkurensi dan urutan lock (§9) | `docs/explanation/concurrency-and-locks.md` | |
| `apps/api/PLAN.md` | Aturan domain (§10) | `docs/explanation/domain-rules.md` | |
| `apps/api/PLAN.md` | Arah, Fase, Strategi tes, Risiko (§1, §6–§8) | `docs/plans/api-plan.md` (arsip) | |
| `apps/web/PLAN.md` | Keputusan W1–W14, D1–D2, keputusan desain (§2, §9, §10) | `docs/decisions/` | |
| `apps/web/PLAN.md` | Kontrak dengan API (§3) | `docs/reference/web-client-and-build.md` | |
| `apps/web/PLAN.md` | Peta layar per journey (§4) | `docs/journeys/` atau `ARCHITECTURE.md` (bagian web) | |
| `apps/web/PLAN.md` | Struktur kode (§5) | `ARCHITECTURE.md` | |
| `apps/web/PLAN.md` | Arah, Fase, Verifikasi, Risiko (§1, §6–§8) | `docs/plans/web-plan.md` (arsip) | |
| `apps/api/ECOPA.md` | Seluruhnya | `docs/plans/ecopa.md` | Saat diimplementasikan: §16 ke how-to, §14 ke ADR. |
| `apps/api/docs/openapi-notes.md` | Seluruhnya | `docs/reference/openapi-notes.md` | |
| `EXECUTION.md` | Mandat, Gelombang, Log, ronde 2026-12-15 | `docs/log/execution.md` | |
| `EXECUTION.md` | Keputusan yang diambil tanpa pemilik (90–190) | `docs/decisions/` | Satu ADR per keputusan yang masih berlaku. |
| `EVALUATION.md` | Seluruhnya | `docs/log/evaluation.md` | "Wajib sebelum deploy pertama" juga ditautkan dari `README.md` selama belum selesai. |
| `apps/api/research/*`, `apps/web/research/*` | Seluruhnya | `docs/research/api/`, `docs/research/web/` | |

### 5.4 Catatan pelaksanaan

- Pindahkan, jangan salin. Google: "Duplication is Evil" dan "Delete Dead Documentation". Bagian yang sudah
  tidak berlaku (framing gelombang, rencana yang sudah selesai) diringkas atau dihapus, bukan dipindah utuh.
- Rujukan path lama perlu diperbarui di tempat yang sama: `AGENTS.md`, skrip, spec journey, catatan memori
  yang menyebut `JOURNEYS.md` (misalnya aturan "grep JOURNEYS.md untuk ID bebas"), dan tautan antar dokumen
  (misalnya `apps/web/src/shared/README.md` menautkan `../../UX-GUIDELINES.md#...`). Jalankan pemeriksa tautan
  setelah pemindahan.
- Ikuti saran matklad: `ARCHITECTURE.md` menyebut nama file dan tipe tanpa menautkannya, dan hanya memuat hal
  yang jarang berubah.
- Satu ADR = satu keputusan, bernomor, dengan status. Keputusan yang diganti ditandai superseded, tidak dihapus.
- Panjang maksimum bisa diperiksa otomatis (misalnya hitung baris README di CI atau lint lokal) agar README
  tidak tumbuh lagi.

## 6. Sumber (diakses 2026-12-15)

Panduan:
- GitHub Docs, About the repository README file: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes (sumber: https://raw.githubusercontent.com/github/docs/main/content/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes.md)
- Google documentation guide, READMEs: https://google.github.io/styleguide/docguide/READMEs.html
- Google documentation guide, Best practices: https://google.github.io/styleguide/docguide/best_practices.html
- Diátaxis: https://diataxis.fr/ , https://diataxis.fr/start-here/ , https://diataxis.fr/tutorials/ , https://diataxis.fr/how-to-guides/ , https://diataxis.fr/reference/ , https://diataxis.fr/explanation/
- Write the Docs, A beginner's guide to writing documentation: https://www.writethedocs.org/guide/writing/beginners-guide-to-docs/
- matklad, ARCHITECTURE.md: https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html
- rust-analyzer architecture: https://github.com/rust-lang/rust-analyzer/blob/master/docs/book/src/contributing/architecture.md
- Michael Nygard, Documenting Architecture Decisions: https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions
- Architecture decision record (joelparkerhenderson): https://github.com/joelparkerhenderson/architecture-decision-record
- Keep a Changelog 1.1.0: https://keepachangelog.com/en/1.1.0/

README dan struktur repo (README via `gh api repos/<repo>/readme`, struktur via `git/trees`):
- https://github.com/sqlc-dev/sqlc
- https://github.com/riverqueue/river (README yang tampil: `docs/README.md`)
- https://github.com/golang-migrate/migrate
- https://github.com/pressly/goose
- https://github.com/go-chi/chi
- https://github.com/grafana/grafana , https://github.com/grafana/grafana/tree/main/contribute
- https://github.com/excalidraw/excalidraw
- https://github.com/calcom/cal.com , https://github.com/calcom/cal.com/blob/main/specs/README.md
- https://github.com/makeplane/plane (branch `preview`)
- https://github.com/twentyhq/twenty , https://github.com/twentyhq/twenty/blob/main/DESIGN.md
- https://github.com/outline/outline , https://github.com/outline/outline/blob/main/docs/ARCHITECTURE.md
- https://github.com/docmost/docmost
- https://github.com/supabase/supabase , https://github.com/supabase/supabase/blob/master/e2e/studio/README.md
- https://github.com/vercel/turborepo
- https://github.com/TanStack/router
- https://github.com/microsoft/playwright
- https://github.com/go-gitea/gitea , https://github.com/go-gitea/gitea/tree/main/docs
- https://github.com/backstage/backstage/tree/master/docs/architecture-decisions
