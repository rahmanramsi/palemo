# Keputusan arsitektur

Folder ini berisi architecture decision record (ADR): satu keputusan per file, bernomor urut. Nomor
tidak pernah dipakai ulang. Keputusan yang diganti tetap disimpan dengan status `Diganti oleh`.

| No. | Keputusan | Status |
|---|---|---|
| [0001](0001-mission-id-wajib-saat-membuat-objective.md) | `mission_id` wajib saat membuat objective | Diterima |
| [0002](0002-if-match-pada-hapus.md) | `If-Match` pada hapus | Diterima |
| [0003](0003-rollback-migrasi-000037.md) | Rollback migrasi 000037 tidak mengembalikan byte dokumen ke PostgreSQL | Diterima |
| [0004](0004-mundurkan-created-at-kpi-salinan-uji.md) | Mundurkan `created_at` KPI pada salinan uji journey | Diterima |
| [0005](0005-unit-test-web-hanya-logika-murni.md) | Unit test web hanya untuk logika murni | Diterima |
| [0006](0006-penulisan-ulang-tanpa-migrasi.md) | Palemo v2 adalah penulisan ulang tanpa migrasi | Diterima |
| [0007](0007-http-dengan-net-http-standar.md) | HTTP dengan `net/http` standar | Diterima |
| [0008](0008-pgx-dan-sqlc.md) | Akses database dengan pgx dan sqlc | Diterima |
| [0009](0009-rls-sebagai-lapis-kedua-isolasi-tenant.md) | Row-Level Security sebagai lapis kedua isolasi tenant | Diterima |
| [0010](0010-migrasi-dengan-golang-migrate.md) | Migrasi dengan golang-migrate | Diterima |
| [0011](0011-sesi-di-server-tanpa-token-csrf.md) | Sesi di server tanpa token CSRF | Diterima |
| [0012](0012-kontrak-openapi-ditulis-lebih-dulu.md) | Kontrak OpenAPI ditulis lebih dulu | Diterima |
| [0013](0013-logging-dengan-slog.md) | Logging dengan `log/slog` | Diterima |
| [0014](0014-background-job-dengan-river.md) | Background job dengan River | Diterima, belum diterapkan |
| [0015](0015-lingkup-v1.md) | Lingkup v1 | Diterima |
| [0016](0016-struktur-kerja-divisi-objective-kpi-task.md) | Struktur kerja: divisi, objective, KPI, dan task | Diterima |
| [0017](0017-standar-api-rest.md) | Standar API REST | Diterima |
| [0018](0018-pengerasan-api.md) | Pengerasan API dari riset | Diterima |
| [0019](0019-api-hanya-tes-keamanan-inti.md) | API hanya punya tes keamanan inti | Diterima |
| [0020](0020-empat-role-tetap.md) | Empat role tetap | Diterima |
| [0021](0021-satu-aturan-risiko-bawaan.md) | Satu aturan risiko bawaan | Diterima |
| [0022](0022-supervisor-per-divisi-manager-global-review-per-task.md) | Supervisor per divisi, manager global, dan review per task | Diterima |
| [0023](0023-hak-akses-struktur-kerja.md) | Hak akses struktur kerja | Diterima |
| [0024](0024-banyak-pic-dan-reviewer-task.md) | Banyak PIC dan reviewer per task | Diterima |
| [0025](0025-stack-aplikasi-web.md) | Stack aplikasi web | Diterima |
| [0026](0026-tailwind-shadcn-dan-gaya-aplikasi-lama.md) | Tailwind, shadcn/ui, dan gaya visual aplikasi lama | Diterima |
| [0027](0027-konten-user-lewat-safemarkdown.md) | Konten user dirender lewat `SafeMarkdown` | Diterima |
| [0028](0028-dua-bahasa-dengan-lingui.md) | Dua bahasa dengan Lingui | Diterima |
| [0029](0029-mobile-first.md) | Mobile-first | Diterima |
| [0030](0030-layar-web-tanpa-tes-otomatis.md) | Layar web tanpa tes otomatis | Diterima, diperluas oleh 0005 |
| [0031](0031-full-bun.md) | Bun sebagai satu-satunya runtime web | Diterima |
| [0032](0032-kode-orval-di-commit.md) | Kode hasil Orval di-commit | Diterima |
| [0033](0033-skill-sebagai-patokan-kerja-ui.md) | Skill sebagai patokan kerja UI | Diterima |
| [0034](0034-papan-task-sebagai-tampilan-daftar-task.md) | Papan task sebagai tampilan kedua daftar task | Diterima |

## Tambah keputusan

1. Salin [templat ADR](0000-template.md) menjadi `NNNN-judul-singkat.md` dengan nomor berikutnya.
2. Isi konteks, keputusan, dan konsekuensi.
3. Tambahkan baris ke tabel di atas.
