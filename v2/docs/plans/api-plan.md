# Rencana API

Halaman ini memuat rencana awal pembangunan API Palemo v2: arah, journey acuan, struktur kode dan
model data awal, fase, dan risiko. Keputusan yang sudah final dicatat sebagai ADR di
[keputusan arsitektur](../decisions/README.md). Struktur kode yang berlaku ada di
[Arsitektur](../../ARCHITECTURE.md), dan aturan domain ada di
[Aturan domain](../explanation/domain-rules.md).

## Arah

- Palemo v2 adalah penulisan ulang tanpa migrasi; lihat
  [0006](../decisions/0006-penulisan-ulang-tanpa-migrasi.md).
- Struktur repo: `v2/api` (Go) dan `v2/web` (React).
- Integrasi Ecopa (`specs/plans/ecopa-child-app-integration.md`) dirancang sejak fondasi: sesi di
  server, identitas `sub`, dan tenant = `organization.id`. Rinciannya ada di
  [Integrasi Ecopa](../../api/ECOPA.md).
- Dasar teknis: [riset praktik terbaik Go](../../api/research/go-best-practices.md).

## Versi saat perencanaan

Versi yang dicatat saat rencana disusun: Go go1.27.5, pgx v5.13.0, sqlc v1.31.1, golang-migrate
v4.20.1, oapi-codegen v2.8.1, go-oidc v3.22.0, x/oauth2 v0.38.0, River v0.51.2, dan golangci-lint
v2.16.0. Versi yang dipin saat ini ada di
[Kode yang dihasilkan dan toolchain API](../reference/api-codegen-and-toolchain.md).

`specs/03-tech-stack.md` di root repo masih menyebut gin, gorm, asynq, dan Laravel. Spec itu perlu
diperbarui sebelum v2 menjadi aplikasi utama.

## Journey acuan

Daftar ini adalah draf awal tujuan per role yang menjadi acceptance criteria API. Tujuan per role
masih perlu dikonfirmasi pemilik produk. Endpoint diturunkan dari journey, bukan dari aplikasi lama.
Katalog journey yang berlaku ada di [User journey](../journeys/README.md).

## Staff — menyelesaikan pekerjaan tepat waktu dan lolos review pertama
- J-S1 Melihat pekerjaan hari ini, dari KPI, Project, maupun task lepas: `GET /tasks?assignee_id=&due=today|overdue|week`; halaman Tugas memakai `GET /tasks?sort=board&status=…` ([0040](../decisions/0040-halaman-tugas-papan-tim.md)).
- J-S2 Membuka task beserta sub-tugas dan riwayat review: `GET /tasks/{id}`. Knowledge terkait dihapus oleh [0058](../decisions/0058-dua-belas-pemangkasan-fitur.md).
- J-S3 Mencatat waktu: `POST /time-entries/start`, `POST /time-entries/stop`, `GET /me/time-entries/active`. API tetap ada; di web timer [disembunyikan sementara](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara).
- J-S4 Mengerjakan sub-tugas: `POST /tasks` dengan `parent_task_id`, `GET /tasks?parent_id=` ([0055](../decisions/0055-sub-task-menggantikan-checklist.md)).
- J-S5 Mengajukan review: `POST /tasks/{id}/submit` → status `review`, review `pending` untuk reviewer.
- J-S6 Melihat alasan revisi: termasuk di `GET /tasks/{id}` (riwayat review tidak pernah ditimpa).

## Supervisor — objective divisi tercapai, hasil kerja divisi memenuhi standar
- J-V0 Awal tahun: mengisi visi dan misi divisi, objective tahunan, dan KPI-nya:
  `PATCH /divisions/{id}`, `POST /objectives`, `POST /objectives/{id}/kpis`.
- J-V0b Memperbarui nilai aktual KPI dan melihat pencapaian: `PATCH /kpis/{id}`,
  `GET /objectives?division_id=&year=` (termasuk KPI dan pencapaian).
- J-V1 Antrean review dengan konteks (nama task, KPI/project, assignee, lama menunggu): `GET /me/reviews?status=pending`.
- J-V2 Memutuskan review: `POST /reviews/{id}/decision` `{approve|request_revision|reject, notes}`.
  Hanya reviewer yang berhak; tidak boleh mereview pekerjaannya sendiri; `notes` wajib untuk revisi/tolak.
- J-V3 Beban kerja divisi per minggu: `GET /dashboard/workload?division_id=&week=` (task selesai, terbuka, terlambat per orang).
- J-V4 KPI yang belum diisi, serta objective dan project terlambat di divisinya: `GET /kpis?needs_checkin=true`, `GET /objectives?risk=late`, `GET /projects?risk=late`.
- J-V5 Menetapkan anggota dan reviewer: `PUT /objectives/{id}/people`, `PUT /projects/{id}/people`.

## Manager (global) — semua divisi berjalan sesuai rencana
- J-M1 Ringkasan semua divisi: pencapaian objective/KPI, yang terlambat, project terlambat:
  `GET /dashboard/overview?year=`.
- J-M2 Membuat project dengan tanggal yang benar: `POST /projects` `{start_date, finish_date, ...}`. Pembuatan dari template dihapus oleh [0058](../decisions/0058-dua-belas-pemangkasan-fitur.md).
- J-M3 Mereview task milik supervisor lewat antrean bersama semua manager: `GET /me/reviews?status=pending`.
- J-M4 Rata-rata durasi per tipe project: dihapus oleh [0058](../decisions/0058-dua-belas-pemangkasan-fitur.md).

## Admin — struktur organisasi benar dan aman
- J-A1 Divisi, tim, anggota, supervisor divisi: `GET/POST/PATCH /divisions`, `/teams`, `PUT /teams/{id}/members`, `PUT /divisions/{id}/supervisors`.
- J-A2 User dan role: `GET/POST/PATCH /users` (role: admin, manager, supervisor, staff).
- J-A3 Jejak perubahan: `GET /audit?entity_type=&entity_id=&actor_id=&from=&to=` (cursor pagination).
- J-A4 Laporan bulanan PDF: ditunda ke fase 9 (butuh background job, lihat [0014](../decisions/0014-background-job-dengan-river.md)).

## Struktur kode awal

```
v2/api/
  cmd/api/main.go            composition root: config, db pool, router, server
  internal/
    platform/                config, db (pgx pool, tx helper yang men-set app.tenant_id), httpx (problem+json,
                             cursor pagination, error mapping, decode json/v2 + validasi), middleware (request_id, recover,
                             logging, session, CrossOriginProtection, rate limit, body limit)
    auth/                    sessions, dev login, (nanti) Ecopa OIDC
    authz/                   aturan otorisasi per aksi, fungsi murni + tes tabel
    audit/                   Record(ctx, tx, event) — dipanggil service di dalam transaksi
    idempotency/             middleware + tabel idempotency_keys (scope tenant + actor + route)
    org/  users/  objectives/  projects/  tasks/  reviews/  timetracking/  dashboard/  knowledge/  templates/
  db/migrations/             golang-migrate up/down
  db/queries/                SQL untuk sqlc, setiap query menerima tenant_id
  openapi.yaml
```

Aturan lapisan: handler (decode, validasi, panggil service, tulis respons) → service (otorisasi,
transaksi, audit, aturan bisnis) → query sqlc. `tenant_id` dan `actor_id` hanya dari session.

Pemetaan error (dikirim sebagai RFC 9457, lihat [0017](../decisions/0017-standar-api-rest.md)): error domain (`ErrNotFound`, `ErrForbidden`, `ErrConflict`, error validasi)
dibungkus dan diperiksa dengan `errors.Is/As` di satu tempat. Tidak ditemukan **atau lintas
tenant** → 404, terlarang → 403, validasi → 422 dengan `errors[].field`, body terlalu besar → 413,
konflik state/unique → 409, versi usang → 412, lainnya → 500 tanpa detail internal.

Input: JSON didecode dengan `encoding/json/v2` (`RejectUnknownMembers(true)`) di balik
`MaxBytesReader`; validasi ditulis tangan per request (tanpa go-playground/validator).

## Model data awal

`tenants` (+ `ecopa_organization_id` nullable unik), `users` (+ `ecopa_sub` nullable unik,
`role`), `divisions` (+ `vision`, `mission`), `division_supervisors`, `teams` (`division_id`),
`team_members`, `objectives` (`division_id`, `year`, `name`, `description`, `created_by`,
`deleted_at`), `kpis` (`objective_id`, `name`, `unit`, `baseline`, `target`, `actual_source`,
`direction`, `weight`, `pic_id` nullable), `projects` (`division_id`, `name`, `type`, `status`,
`start_date`, `finish_date`, `template_id`, `source`, `source_ref`, `created_by`, `deleted_at`),
`objective_people` dan `project_people` (member/reviewer, + `is_pic` untuk member), `tasks`
(`division_id`, `kpi_id` nullable, `project_id` nullable, paling banyak satu; `assignee_id` =
PIC utama, `status`, `due_date`, `position`, `completed_at`, `deleted_at`), `task_assignees` dan
`kpi_pics` (`is_primary`, `position`; satu PIC utama per record lewat unique partial index),
`task_reviewers` (override reviewer per task), `tasks.parent_task_id` (sub-task, menggantikan `checklist_items`, [0055](../decisions/0055-sub-task-menggantikan-checklist.md)),
`reviews` (per task, append-only per pengajuan), `time_entries` (+ `auto_closed`; unique partial index
satu entry aktif per user), `project_templates` (`structure_json` dengan offset hari),
`knowledge_items` (satu tabel, `kind`, `tsvector`), `audit_events` (append-only),
`idempotency_keys`, `sessions`.

Semua tabel domain: UUID v7 (`uuidv7()` Postgres 18 atau `uuid.NewV7()` stdlib), `tenant_id`, policy RLS, FK komposit `(tenant_id, id)` agar relasi lintas
tenant ditolak di level DB, index untuk filter tenant + status/tanggal.

## Fase

Template project (fase 2) sudah dihapus, dan timer (fase 4) disembunyikan di web; lihat
[0058](../decisions/0058-dua-belas-pemangkasan-fitur.md).

| Fase | Isi | Selesai bila |
|---|---|---|
| 0. Kerangka | go module (`go 1.27`, toolchain go1.27.5), tool dipin dengan direktif `tool` (sqlc, oapi-codegen, migrate, staticcheck, govulncheck), golangci-lint v2 sebagai binary; config, slog, `X-Request-Id`, error problem+json, `/health`; docker compose Postgres 18 `palemo_v2` dengan role owner (migrasi) dan role aplikasi (non-owner, tanpa `BYPASSRLS`); harness tes keamanan dengan DB template per paket; CI lokal (`gofmt -l`, `go vet`, staticcheck, `govulncheck`, `sqlc vet`, `sqlc diff`, `go test -race`). Verifikasi dulu: pgx/sqlc dengan `uuid.UUID` stdlib, strict-server menolak field asing, aturan `sqlc vet` tenant | Tes keamanan hijau, health 200, semua cek CI lulus |
| 1. Fondasi | tenants, users, org dengan RLS; sessions + `CrossOriginProtection` + dev login (hanya env dev); `authz`; audit; idempotency; rate limit login | Tes: cross-tenant 404 (juga lewat query tanpa filter → RLS menolak), role terlarang 403, replay idempotency, audit tercatat; ukur overhead RLS |
| 1b. Sesi web | `GET /me`, penyajian SPA dengan header keamanan | Web bisa login dev dan membaca sesi |
| 2. Objective, KPI, project & task | J-V0, J-V0b, J-V5, J-M2, J-S1, J-S2, J-S4; supervisor divisi; visi/misi; task lepas; template dengan offset tanggal | Supervisor mengisi objective dan KPI, project dibuat dari template, Staff melihat semua tugasnya, end-to-end lewat API |
| 3. Review gate | J-S5, J-S6, J-V1, J-V2, J-M3; penentuan reviewer ([0022](../decisions/0022-supervisor-per-divisi-manager-global-review-per-task.md)) termasuk antrean bersama manager | Self-review ditolak, reviewer lain ditolak, riwayat tidak ditimpa |
| 4. Time tracking | J-S3, auto-stop 12 jam, satu timer aktif (dijaga unique partial index) | Durasi dihitung server; dicek manual |
| 5. Dashboard | J-V3, J-V4, J-M1, J-M4, pencapaian KPI/objective per divisi — query agregat, tanpa angka hardcode | Angka cocok dengan data mentah (dicek manual) |
| 6. Knowledge | daftar, baca, tulis, cari (`tsvector`), akses per divisi/tim, validasi Markdown (render aman di web) | Knowledge yang tidak dibagikan tidak terbaca |
| 7. Audit view | J-A3 | Cursor pagination, filter, tanpa data sensitif |
| 8. Ecopa | Fase 1–8 dari `specs/plans/ecopa-child-app-integration.md` di atas fondasi v2 | Kontrak #01–#09 sesuai standar terbaru (cek ulang dulu) |
| 9. Ditunda | PDF bulanan, webhook keluar, API client eksternal, automation | Diputuskan setelah v2 dipakai |

`v2/web` mulai setelah fase 2 agar ada API nyata untuk journey pertama.

## Risiko

- Tujuan per role masih draf dan perlu dikonfirmasi pengguna nyata.
- Penilaian akhir tahun (KPI/objective) belum didesain; struktur kerja ([0016](../decisions/0016-struktur-kerja-divisi-objective-kpi-task.md)) disiapkan agar datanya tersedia.
- Dua aplikasi berjalan berdampingan sementara; `AGENTS.md` dan spec masih menyebut Laravel dan
  perlu diperbarui saat v2 menjadi aplikasi utama.
- Standar Ecopa bisa berubah; cek ulang sumber kanonik sebelum fase 8.
- Belum terverifikasi riset: kompatibilitas pgx/sqlc dengan `uuid.UUID` stdlib, penolakan field
  asing di strict-server oapi-codegen, efektivitas aturan `sqlc vet`, overhead RLS. Semuanya
  diuji di fase 0–1 sebelum dipakai luas.
- River masih v0.x; sebagian fitur ada di versi Pro berbayar.
