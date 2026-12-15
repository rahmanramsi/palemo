# Database Palemo v2

Palemo v2 memakai PostgreSQL 18 dengan database `palemo_v2`. Dokumen ini menjelaskan role database,
isolasi tenant dengan Row-Level Security (RLS), konvensi skema, dan cara menulis serta menjalankan
migrasi. Keputusan model data ada di [rencana API](../PLAN.md); aturan query sqlc ada di
[README API](../README.md#aturan-tenant-sqlc).

## Ringkasan

- Migrasi ada di `db/migrations` dalam format golang-migrate v4.20.1:
  `NNNNNN_nama.up.sql` dan `NNNNNN_nama.down.sql`.
- Setiap tabel tenant dilindungi RLS yang dipaksa (`FORCE`), sehingga role pemilik pun tunduk
  pada isolasi tenant.
- Aplikasi terhubung sebagai role non-pemilik `palemo_app` dan memasang tenant per transaksi.
- Database lokal berjalan di port `55432`. Port `5432` adalah database aplikasi lama (aplikasi Laravel di root repo) dan tidak
  boleh dipakai.

## Role

| Role | Fungsi | Catatan |
|---|---|---|
| `palemo_owner` | Menjalankan migrasi dan memiliki semua tabel serta fungsi | Tetap tunduk pada RLS (`FORCE ROW LEVEL SECURITY`). |
| `palemo_app` | Koneksi runtime aplikasi | Bukan pemilik, `NOBYPASSRLS`, dan hanya punya grant yang ditulis di setiap migrasi. Tidak ada grant ke `PUBLIC`. |

## Menjalankan migrasi

Jalankan perintah berikut dari `v2/api`. Target `make` memakai `MIGRATE_DATABASE_URL` (role
`palemo_owner`) dari `.env`, atau dari `.env.example` bila `.env` tidak ada.

1. Bangun CLI migrate yang dipin:

   ```sh
   make tools
   ```

2. Terapkan semua migrasi yang belum berjalan:

   ```sh
   make migrate-up
   ```

Perintah lain:

| Perintah | Fungsi |
|---|---|
| `make migrate-down N=JUMLAH` | Membatalkan `JUMLAH` migrasi terakhir (default 1). |
| `make migrate-version` | Menampilkan versi migrasi dan status dirty. |
| `make migrate-force V=VERSI` | Menandai `VERSI` sebagai versi saat ini setelah perbaikan manual. Tidak menjalankan SQL. |

## Migrasi

| File | Isi |
|---|---|
| `000001_foundation` | Fungsi `app_current_tenant_id()`, `set_updated_at()`, `forbid_mutation()`, `auth_tenant_id_by_ecopa_org()`; tabel `tenants`, `users`, `sessions`, `audit_events`, `idempotency_keys`. |
| `000002_organization` | `divisions` (visi, misi), `division_supervisors`, `teams`, `team_members`. |
| `000003_work_structure` | `project_templates`, `objectives`, `kpis`, `projects`, `objective_people`, `project_people`, `tasks`, `checklist_items`. |
| `000004_reviews` | `reviews` (satu baris per pengajuan) dan `review_reviewers`. |
| `000005_contract_alignment` | Menyamakan skema dengan `openapi.yaml`: status task `revision`/`rejected` (tanpa `cancelled`), `tasks.start_date`, `kpis.position`, `kpis.weight` bilangan bulat 1–100, tanpa status project `on_hold`, pool reviewer `assigned_reviewers`. |
| `000006_foundation_phase1` | `tenants.tone`, `users.theme`, `sessions.idle_expires_at`; indeks keyset `(tenant_id, name/display_name, id)`; `palemo_app` hanya boleh UPDATE `tenants (name, tone, version)`; `EXECUTE` dicabut dari `PUBLIC` untuk fungsi pemilik; fungsi definer `auth_dev_login_lookup(text)` dan `maint_purge_expired_idempotency_keys(int)`. |
| `000007_devlogin_lookup_revoke` | Mencabut `EXECUTE auth_dev_login_lookup` dari `palemo_app`. `make seed-dev` memberikannya lagi hanya di development. |
| `000008_work_phase2` | Penyesuaian kontrak objective, KPI, project, dan task; indeks keyset untuk urutan daftar; fungsi SQL aturan risiko dan capaian. |
| `000009_work_list_indexes` | Indeks performa daftar task (tenggat kosong diurutkan terakhir). |
| `000010_wave4` | Zona waktu tenant, dukungan gerbang review, time tracking (`time_entries`), knowledge, dan indeks tampilan audit. |
| `000011_tenant_timezone_grant` | Grant UPDATE `tenants.timezone` untuk `palemo_app`. |
| `000012_wave4_fixes` | Pencarian knowledge di bawah RLS (`knowledge_search_ids`) dan perbaikan lain. |
| `000013_w3_list_sort_indexes` | Indeks keyset untuk urutan `?sort=` di daftar divisi, tim, template project, dan project. |
| `000014_followups_search` | Pencarian judul task, pencarian nama target berbagi, dan jumlah berbagi knowledge. |
| `000015_ecopa` | Tabel integrasi Ecopa tingkat instance, kolom identitas dan akses user, state login/onboarding/logout OIDC, log audit platform, dan fungsi `SECURITY DEFINER` Ecopa. |
| `000016_river` | Tabel antrean job River v0.51.2. |
| `000017_audit_retention` | Masa retensi log audit per organisasi (default 365 hari, 30–3650) dan fungsi `audit_purge_expired`. |
| `000018_dashboard_indexes` | Indeks dashboard. |
| `000019_ecopa_instance_refs` | Mengganti nama kolom `tenant_id` di tabel Ecopa tingkat instance, karena aturan katalog RLS menganggap setiap tabel dengan `tenant_id` sebagai data tenant. |
| `000020_project_types_index` | Indeks jenis project per tenant. |
| `000021_kpi_actual_function` | `progress_kpi_actual(source, stored, done, total)`, satu-satunya definisi SQL nilai aktual KPI (cermin Go `progress.Actual`, diuji paritasnya), dan batas `progress_kpi_achievement` ±1e12. |
| `000022_pending_onboarding_sub_index` | Indeks parsial untuk membatalkan onboarding Ecopa yang terbuka berdasarkan subject. |
| `000023_user_workspace_tabs` | Halaman terbuka per user (`GET`/`PUT /me/workspace-tabs`). |
| `000024_division_missions` | Misi divisi menjadi daftar bernomor `division_missions`; `objectives.mission_id` wajib. |
| `000025_drop_division_mission` | Langkah kontrak dari `000024`: menghapus kolom teks bebas `divisions.mission`. |
| `000026_risk_not_measured` | Definisi SQL risiko objective dan KPI per tahun dengan nilai baru `not_measured`. |
| `000027_project_status_activity` | Siapa, kapan, dan alasan perubahan status project; pencarian aktivitas record. |
| `000028_ecopa_registration_message_code` | Kode pesan registrasi Ecopa. |
| `000029_users_locale_preference` | Pilihan "ikuti bahasa browser" untuk user. |
| `000030_knowledge_documents_links` | Knowledge sebagai dokumen `.docx` dan tautan knowledge. |
| `000031_kpi_checkins` | Realisasi KPI per periode, target dan nilai awal opsional, dan KPI yang hanya dipantau. |
| `000033_knowledge_version_offset` | Nomor versi knowledge dimulai dari 1 setelah dibuat dan dokumen pertama diunggah. |
| `000034_division_archive` | Arsip divisi (`POST /divisions/{id}/archive` dan `/unarchive`). |
| `000036_knowledge_document_versions` | Riwayat versi dokumen knowledge (`knowledge_document_versions`); byte dokumen pindah ke object storage. Lihat [Dokumen knowledge di object storage](#dokumen-knowledge-di-object-storage). |
| `000037_knowledge_documents_drop_content` | Langkah kontrak dari `000036`: menghapus `knowledge_documents.content` dan kolom metadata yang kini milik versi. |
| `000039_knowledge_drafts_working_copy` | Draf privat dan sesi editor knowledge: `knowledge_items.status` (`draft`/`published`, data lama menjadi `published`) dan `published_at`, nama versi (`knowledge_document_versions.name`), working copy per dokumen (`knowledge_document_working`), dan dokumen yang baru dibuka per user (`knowledge_recent_opens`). RLS tetap hanya tenant; privasi draf ditegakkan di authz Go (`PrivateDraft`) dan di query (`NOT (status = 'draft' AND author_id <> user)`). Rollback menghapus status, sehingga draf menjadi terlihat sesuai berbaginya. |

Nomor `000032` tidak dipakai.

## Konvensi skema

- **Key**: `uuid DEFAULT uuidv7()`. Setiap tabel tenant punya
  `tenant_id uuid NOT NULL REFERENCES tenants` dan `UNIQUE (tenant_id, id)`.
- **Foreign key komposit**: setiap anak merujuk `(tenant_id, parent_id)`, sehingga database menolak
  relasi lintas tenant walaupun pemeriksaan FK melewati RLS. FK yang nullable memakai MATCH SIMPLE
  (kolom anak NULL tidak diperiksa).
- **Konsistensi divisi**: `kpis` dan `tasks` membawa `division_id`. FK-nya
  `(tenant_id, division_id, objective_id)`, `(tenant_id, division_id, kpi_id)`, dan
  `(tenant_id, division_id, project_id)` dengan `ON UPDATE CASCADE`, sehingga task tidak pernah
  menjadi milik KPI atau project divisi lain.
- **Enum**: `text` + `CHECK (col IN (...))`, bukan tipe enum Postgres. Menambah nilai cukup satu
  `ALTER TABLE ... DROP/ADD CONSTRAINT` dengan down yang simetris. Tipe enum tidak bisa membuang
  nilai dan mempersulit down migration.
- **Batas**: pemeriksaan `char_length` mencerminkan batas OpenAPI: nama dan judul ≤ 200 (checklist
  ≤ 500), deskripsi ≤ 10000, catatan review ≤ 5000, visi ≤ 5000. Ukuran JSONB dibatasi dengan
  `pg_column_size`. Nama wajib di-trim dan email dinormalisasi (`lower(btrim())`).
- **CHECK pada kolom nullable** menangani NULL secara eksplisit (`notes IS NOT NULL AND ...`),
  karena CHECK yang bernilai NULL dianggap lolos.
- **Soft delete**: entitas dengan `deleted_at` tidak mendapat grant `DELETE`; indeks unik dan indeks
  utama bersifat parsial (`WHERE deleted_at IS NULL`). Baris keanggotaan dan penugasan
  (`*_people`, `team_members`, `division_supervisors`) dan `checklist_items` dihapus permanen. User
  dinonaktifkan (`deactivated_at`), tidak pernah dihapus.
- **Daftar keyset** diurutkan `(name, id)` (`display_name` untuk user) dengan indeks
  `(tenant_id, name, id)` yang sesuai. Query maju memakai `> (after_name, after_id)` (halaman
  pertama: `''`, `uuid.Nil`). Query `*Before` memakai `<` dengan urutan DESC, lalu pemanggil
  membalik barisnya.
- **Filter opsional** memakai `col = coalesce(narg, col)` atau `starts_with(..., coalesce(q, ''))`,
  karena `OR` dilarang di query tenant oleh `sqlc vet`. Predikat seperti ini tidak bisa menjadi
  kondisi indeks bagi `palemo_app`; untuk filter yang menentukan rencana indeks, lihat
  [Idiom SQL](#idiom-sql).
- **`updated_at`** dijaga trigger `set_updated_at()`. **`version`** dinaikkan aplikasi; `If-Match`
  yang basi menghasilkan `412`.
- **Aturan lintas tabel** ditegakkan di lapisan service: bobot KPI per objective berjumlah 100,
  supervisor ber-role `supervisor`, penanggung jawab KPI berada di divisi yang sama, jumlah item
  checklist per task, dan kelayakan reviewer.

## Idiom SQL

- **Tanpa `OR` di query tenant**: aturan `tenant-no-or` di `sqlc.yaml` melarang `OR` di query
  selain `Global*`. Visibilitas ditulis sebagai `NOT (@restricted AND division_id <> ALL(@ids))`,
  dan alternatif ditulis sebagai cabang `UNION` atau `UNION ALL` dengan satu `narg` nullable per
  target.
- **Pagar optimizer**: `OFFSET 0` di subquery mencegah planner meng-inline subquery itu. Pola ini
  dipakai di risiko KPI dashboard (inline membuatnya sekitar 5 kali lebih lambat) dan di `EXISTS`
  review yang harus tetap menjadi subplan per baris.
- **Hindari predikat catch-all pada jalur indeks**: `coalesce(param, kolom)` dan predikat
  "param kosong atau cocok" tidak bisa menjadi kondisi indeks di bawah RLS (lihat
  [Ekspresi non-leakproof](#ekspresi-non-leakproof)), dan estimasinya meleset sehingga planner
  memilih seq scan. Untuk filter yang harus memakai indeks, pakai `CASE` pada parameter mode
  (mis. `@search_mode` di `knowledge.sql`) atau `= ANY`.
- **Pencarian awalan kata**: `app_prefix_tsquery` (`000014`) adalah aturan bersama untuk pencarian
  awalan kata tanpa peka huruf besar-kecil, dipakai `q` di daftar task dan di `listShareTargets`.
  Fungsi ini memecah query persis seperti teks yang diindeks `to_tsvector('simple')`, dan setiap
  leksem dicocokkan sebagai awalan.
- **Daftar kolom bersama**: semua query baca task mengembalikan kolom yang sama, karena barisnya
  dikonversi lewat satu tipe (`taskRow = q.GetTaskRow`). Begitu juga project
  (`projectListRow = q.ListProjectsRow`, `projectRow = q.GetProjectRow`). Ubah semua query baca
  task atau project bersamaan agar tipe baris sqlc tetap bisa dikonversi.
- **Batas yang deterministik**: query anak atau activity yang dibatasi selalu diurutkan berdasarkan
  `id` (UUIDv7), sehingga himpunan yang dipertahankan setelah batas tetap sama di antara request.

## Grant terbatas

Beberapa tabel sengaja diberi grant yang sempit, dan kode mengikuti bentuk grant itu:

- `tenants`: `palemo_app` hanya punya `UPDATE` per kolom (`name`, `tone`, `version`; `timezone`;
  `audit_retention_days`). Karena itu zona waktu diubah lewat statement terpisah
  (`UpdateTenantTimezone`), hanya bila nilainya berubah.
- `ecopa_webhook_receipts`: hanya `SELECT`, `INSERT`, dan `DELETE`, tanpa `UPDATE`. Receipt ditulis
  sekali dengan status finalnya. `INSERT … ON CONFLICT DO NOTHING` yang tidak mengembalikan baris
  berarti duplikat, dan pemanggil me-rollback transaksinya.
- `ecopa_config_integration`: tanpa `DELETE`. Rahasia dihapus dengan menulis `NULL`
  (`Store.SetSecret(…, nil)`), termasuk saat token API dihapus.
- `knowledge_document_versions`: `palemo_app` hanya punya `SELECT` dan `INSERT`. Versi tidak
  pernah diubah atau dihapus oleh API; baris hilang hanya lewat cascade saat item dihapus permanen.

## Row-Level Security

- Setiap tabel tenant: `ENABLE` + `FORCE ROW LEVEL SECURITY` dan policy `tenant_isolation`
  `USING/WITH CHECK (tenant_id = app_current_tenant_id())`. Tabel `tenants` memakai `id = ...`.
- `app_current_tenant_id()` = `NULLIF(current_setting('app.tenant_id', true), '')::uuid`. Setting
  yang kosong atau tidak ada menghasilkan NULL, sehingga query tidak mengembalikan baris dan setiap
  penulisan ditolak. Fungsi ini SQL `STABLE` biasa, sehingga planner meng-inline-nya dan indeks
  berawalan tenant tetap terpakai.
- Aplikasi memasang tenant per transaksi dengan `SELECT set_config('app.tenant_id', $1, true)`.
  Setting ini lokal transaksi. Jangan memakai `SET` tingkat sesi, karena nilainya bocor ke
  pengguna pool berikutnya. Karena itu semua baca dan tulis data tenant berjalan di dalam
  transaksi.
- Seed dan fixture sebagai `palemo_owner` mengikuti aturan yang sama: pasang `app.tenant_id` ke id
  tenant baru di dalam transaksi sebelum menyisipkan tenant dan barisnya. Pembuatan tenant tidak
  di-grant ke `palemo_app` (`tenants`: hanya SELECT dan UPDATE).

### Ekspresi non-leakproof

Di bawah RLS, planner hanya memakai ekspresi leakproof sebagai kondisi indeks untuk `palemo_app`.
`COALESCE` dan operator full-text `@@` tidak leakproof, jadi:

- Kunci urut dan jatuh tempo disimpan sebagai kolom generated stored yang tidak pernah ditulis
  aplikasi, mis. `tasks.due_sort = coalesce(due_date, 'infinity')` (`000009`) dan
  `tasks.priority_rank` (`000008`). Indeks daftar task memakai kolom itu.
- Pencarian full-text berjalan lewat fungsi `SECURITY DEFINER` milik owner, `knowledge_search_ids`
  (`000012`) dan `task_search_ids` (`000014`), yang memakai indeks GIN lewat policy owner
  `owner_definer_search`. Fungsi ini mengembalikan paling banyak 1000 id kandidat, lalu aplikasi
  memfilternya dengan `= ANY` di bawah RLS. Bila batas itu tercapai, aplikasi kembali ke filter
  `@@` biasa pada scan keyset yang dibatasi indeks tenant dan divisi.

### Pengecualian RLS

- **`sessions` tidak memakai RLS**, karena dibaca lewat hash token sebelum tenant diketahui. Setiap
  query wajib memfilter `token_hash`, `user_id`/`tenant_id`, atau `oidc_sid` secara eksplisit.
  Alurnya: cari sesi lewat `token_hash` → ambil `tenant_id` dan `user_id` → buka transaksi tenant
  (`set_config`) → baca user (role, `deactivated_at`) di bawah RLS.
- **Login Ecopa**: `auth_tenant_id_by_ecopa_org(text)` adalah `SECURITY DEFINER` milik owner dengan
  `search_path` tetap, hanya mengembalikan id tenant, dan `EXECUTE` hanya untuk `palemo_app`. Fungsi
  ini membaca lewat policy owner-only SELECT-only `owner_definer_lookup` di `tenants`. Setelah
  tenant diketahui, user di-upsert berdasarkan `(tenant_id, ecopa_sub)` di bawah RLS.
- **Event Ecopa berdasarkan subject**: `auth_ecopa_user_refs_by_sub` (definer) mengembalikan
  `(tenant_id, user_id)` setiap user dengan subject Ecopa itu di semua tenant, paling banyak 100
  baris. Webhook `user.*`, `app.access.revoked`, dan back-channel logout memakainya karena tidak
  menyebut tenant.
- **Login dev**: `auth_dev_login_lookup(email)` adalah `SECURITY DEFINER` dengan `search_path`
  tetap. Fungsi ini mengembalikan paling banyak 2 baris `(user_id, tenant_id, status)` tanpa data
  user lain, lewat policy owner-only SELECT-only `owner_definer_lookup` di `users`. `EXECUTE`
  untuk `palemo_app` hanya diberikan oleh `make seed-dev`, yang menolak berjalan di
  `APP_ENV=production`. Pemanggil menolak 0 baris, 2 baris (email di beberapa tenant), dan status
  `disabled`.
- **Pembersihan idempotency**: `maint_purge_expired_idempotency_keys(batch)` (definer, batch paling
  banyak 10000) menghapus key kedaluwarsa lintas tenant lewat policy owner-only SELECT/DELETE yang
  dibatasi `expires_at < now()`.
- **Kedaluwarsa sesi**: `expires_at` adalah batas absolut (12 jam) dan `idle_expires_at` batas idle
  (60 menit, digeser oleh sentuhan yang dibatasi frekuensinya, tidak pernah melewati `expires_at`).
  Pembersihan menghapus berdasarkan `expires_at`. Sesi yang dicabut atau kedaluwarsa idle ditolak
  saat lookup. Lookup sesi tidak menggabung `users`, karena tenant belum diketahui; role dan status
  dibaca di dalam transaksi tenant di setiap request.
- **Back-channel logout** berdasarkan `oidc_sid` memakai `sessions` langsung.

### Identitas

- `users.email`: unik per tenant dan dinormalisasi.
- `users.ecopa_sub`: unik per tenant `(tenant_id, ecopa_sub)`, bukan global. Satu orang Ecopa bisa
  menjadi anggota beberapa organisasi, masing-masing dipetakan ke tenant dan baris user sendiri.
- `tenants.ecopa_organization_id`: unik global dan nullable.

## Fungsi SQL cermin aturan Go

Aturan progres (`internal/progress`) dan periode KPI (`internal/kpiperiod`) punya pasangan fungsi
SQL, agar query agregat dashboard dan daftar menghitung nilai yang sama dengan Go. Ubah kedua sisi
bersamaan.

| Aturan Go | Fungsi SQL | Migrasi |
|---|---|---|
| Progres dan risiko | `progress_kpi_achievement`, `progress_year_elapsed`, `progress_span_elapsed`, `progress_risk` | `000008` |
| Nilai aktual KPI | `progress_kpi_actual` (dan definisi ulang `progress_kpi_achievement`) | `000021` |
| Risiko tahunan | `progress_year_risk` | `000026` |
| Periode dan check-in KPI | `kpi_period_months`, `kpi_period_start`, `kpi_period_end`, `kpi_periods_completed`, `kpi_checkin_due_period`, `kpi_periods_overdue`, `kpi_checkin_due`, `kpi_checkin_overdue`, `kpi_checkin_needs`, `progress_kpi_expected_percent`, `progress_kpi_monitoring`, `progress_kpi_checkin_actual`, `progress_kpi_value`, `progress_kpi_risk` | `000031` |
| Periode sejak KPI dibuat | `kpi_checkin_tracked_from`, `kpi_periods_before_tracked_from`, dan varian `*_from` | `000035` |

Aturan yang perlu dijaga:

- Pencapaian dijepit ke ±1e12 (`progress.MaxAchievement`) di kedua sisi.
- Batas pencapaian 120% dikirim ke SQL sebagai parameter `@achievement_cap` dengan nilai
  `progress.AchievementCapPercent`, tidak pernah ditulis sebagai literal kedua.
- `000031` mengisi `kpis.aggregation = 'average'` untuk satuan `%`, `persen`, `percent`, dan `pct`
  (setelah `lower(btrim(unit))`). Daftar ini harus sama dengan `kpiperiod.IsPercentUnit`.
- `TestSQLMirrorAgreesWithGoReferenceIncludingAchievementClampAndCap` (`internal/progress`) dan
  `TestSQLMirrorParity` (`internal/kpiperiod`) membandingkan kedua sisi.

## Data append-only

- `audit_events`: `palemo_app` hanya punya SELECT dan INSERT. Trigger `forbid_mutation()` menolak
  UPDATE, DELETE, dan TRUNCATE untuk semua role, termasuk owner. Satu-satunya jalan DELETE adalah
  fungsi definer `audit_purge_expired`, yang menghapus event lebih tua dari masa retensi
  organisasi dengan memasang flag lokal transaksi `palemo.audit_purge`. `platform_audit_events`
  tidak pernah dihapus lewat fungsi itu.
- `reviews`: tanpa grant DELETE, dengan trigger DELETE/TRUNCATE.
  - Baris `pending` hanya bisa diputuskan sekali; baris yang sudah diputuskan dan kolom pengajuan
    tidak bisa diubah (`reviews_guard_update`).
  - Satu review `pending` per task (indeks unik parsial).
  - Catatan wajib untuk `revision_requested` dan `rejected`.
  - `decided_by` tidak pernah sama dengan `assignee_id` atau `submitted_by` (CHECK).
- `review_reviewers`: snapshot reviewer yang ditunjuk (pool `designated`), hanya insert.
- Antrean bersama (`division_supervisors`, `managers`, `admins`) dihitung saat dibaca dari
  `reviewer_pool` ditambah penugasan dan role saat ini, sehingga pergantian supervisor langsung
  berlaku.

## Menulis migrasi baru

1. Pakai nomor berikutnya dan tulis `up` dan `down`. `down` menghapus dengan urutan terbalik dan
   tidak meninggalkan objek.
2. Untuk tabel tenant baru, sertakan semua hal berikut:
   - `tenant_id`, `UNIQUE (tenant_id, id)`, dan FK komposit;
   - RLS `ENABLE` + `FORCE` + policy `tenant_isolation`;
   - grant eksplisit ke `palemo_app`, tidak pernah ke `PUBLIC`;
   - indeks untuk tenant, FK, dan filter status atau tanggal.
3. Cabut `EXECUTE` dari `PUBLIC` untuk fungsi baru. Fungsi `SECURITY DEFINER` wajib memasang
   `search_path`.
4. Sebagai `palemo_owner`, buat database sementara: `CREATE DATABASE palemo_v2_migtest`.
5. Jalankan `up`, `down -all`, lalu `up` lagi di database itu. Pakai binary `.bin/migrate` dengan
   `-database` berisi URL database sementara, bukan `make migrate-*` (yang selalu memakai
   `MIGRATE_DATABASE_URL` dari `.env`).
6. Uji RLS sebagai `palemo_app`.
7. Hapus database sementara.

### Indeks pada tabel yang sudah ada

`CREATE INDEX` biasa boleh dipakai di migrasi yang membuat tabelnya, karena tabel itu masih kosong.
Indeks yang ditambahkan ke tabel yang sudah ada wajib memakai `CREATE INDEX CONCURRENTLY` di file
migrasi sendiri yang hanya berisi pernyataan itu, dengan `DROP INDEX CONCURRENTLY IF EXISTS` di
down. golang-migrate menjalankan setiap file sebagai satu exec multi-pernyataan, sedangkan
`CONCURRENTLY` tidak bisa berjalan di dalam blok transaksi dan tidak boleh dicampur dengan
pernyataan lain. Bila gagal, indeks tertinggal dalam keadaan `INVALID`; hapus dengan
`DROP INDEX CONCURRENTLY IF EXISTS ...` sebelum mencoba lagi.

Keterbatasan yang diketahui: beberapa migrasi (mis. `000006` dan `000018`) membuat indeks pada tabel
yang sudah ada dengan `CREATE INDEX` biasa, karena `internal/platform/testdb` menerapkan setiap file
sebagai satu transaksi implisit dan menolak file `CONCURRENTLY`. Pengecualian ini hanya berlaku
sebelum deploy produksi pertama. Sebelum deploy itu, `testdb` perlu diubah agar bisa menjalankan
file `CONCURRENTLY` di luar transaksi.

### Backfill lintas tenant

Migrasi yang membaca atau menulis ulang baris semua tenant (mis. `000024` yang memecah
`divisions.mission` menjadi `division_missions`) berjalan sebagai `palemo_owner`, yang tunduk pada
FORCE RLS. Bungkus backfill dengan `ALTER TABLE … NO FORCE ROW LEVEL SECURITY` lalu
`FORCE ROW LEVEL SECURITY` pada tabel yang disentuh, di dalam file migrasi yang sama. File itu satu
transaksi implisit, sehingga sesi lain tidak pernah melihat keadaan yang dilonggarkan. Jangan pernah
meninggalkan tabel tanpa FORCE.

## Dokumen knowledge di object storage

Byte dokumen knowledge disimpan di object storage (API S3). Database menyimpan metadata dan
riwayat versinya.

### Tabel `knowledge_document_versions`

- Satu baris per penyimpanan (`putKnowledgeDocument`) atau pemulihan
  (`restoreKnowledgeDocumentVersion`): `id` (UUIDv7, dibuat API sebelum unggah), `tenant_id`,
  `item_id`, `number` (1, 2, 3, … per item), `object_key`, `media_type`, `size_bytes`, `sha256`,
  `extraction_status`, `reading`, `document_text`, `restored_from_version_id`, `created_by`, dan
  `created_at`.
- `object_key` di-CHECK sama dengan `tenants/{tenant_id}/knowledge/{item_id}/versions/{id}`.
- `UNIQUE (tenant_id, item_id, number)` juga menjadi indeks daftar versi (scan mundur untuk urutan
  terbaru dulu). `number` berikutnya dihitung `max + 1` saat item dikunci `FOR UPDATE`.
- FK komposit tenant ke `knowledge_items` (`ON DELETE CASCADE`), ke `users`, dan ke versi asal pada
  item yang sama. RLS `ENABLE` + `FORCE` dengan policy `tenant_isolation`.
- Versi terkini: `knowledge_documents.current_version_id` (FK komposit ke versi item yang sama).
  Metadata dokumen yang dibaca API selalu diambil lewat pointer ini.

### Urutan migrasi dan pemindahan data

1. `000036` (M1) membuat tabel versi dan pointer, dan menjadikan `content` beserta kolom metadata
   lama nullable. API baru tidak menulis `content`. Trigger `knowledge_documents_legacy_write`
   mengosongkan pointer bila biner lama menulis dokumen baru (SHA-256 berubah tanpa pointer
   berubah), sehingga baris itu kembali perlu dipindah.
2. Jalankan `palemo-api knowledge migrate-documents` sampai `unmigrated_after=0`, lalu
   `verify-documents` (lihat [README API](../README.md#memindahkan-dokumen-lama-dari-postgresql)).
   Baris lama tanpa pointer terbaca sebagai "tanpa dokumen" oleh API baru, jadi CLI harus selesai
   sebelum API baru melayani pengguna.
3. Ganti biner API, ulangi `migrate-documents` (harus `moved=0`), lalu terapkan `000037` (M2).

Biner API baru berjalan benar di skema M1 maupun M2. Untuk menerapkan hanya M1 dengan CLI migrate,
pakai versi target eksplisit, bukan `make migrate-up` (yang juga menerapkan M2):

```sh
set -a; . ./.env; set +a
.bin/migrate -path db/migrations -database "$MIGRATE_DATABASE_URL" goto 36
```

### `000037` (M2) dan rollback

- Up gagal dengan `SQLSTATE 23514` dan pesan `N knowledge document(s) are not yet in object storage
  with a verified version; run "palemo-api knowledge migrate-documents" first` bila masih ada baris
  tanpa pointer, atau baris dengan `content` yang SHA-256-nya tidak punya versi pada item itu.
  Database lalu berstatus dirty di versi 37: jalankan CLI, `make migrate-force V=36`, lalu ulangi.
- Up menghapus trigger dan kolom `content`, `media_type`, `size_bytes`, `sha256`,
  `extraction_status`, `reading`, dan menjadikan `current_version_id` `NOT NULL`.
- Down mengembalikan kolom itu sebagai nullable (CHECK dan trigger yang sama dengan M1) tanpa
  isi. Byte dokumen tetap di object storage dan tetap dilayani lewat pointer; tidak ada data yang
  dikembalikan ke PostgreSQL.
- Down `000036` menolak (`check_violation`) bila ada dokumen yang hanya ada di object storage
  (`content IS NULL`), karena rollback itu akan kehilangan dokumen. Setelah penolakan, versi 35
  berstatus dirty: `make migrate-force V=36`.

## Pemecahan masalah

### Migrasi gagal dan database berstatus dirty

Migrasi yang gagal meninggalkan `schema_migrations.dirty = true` di versi `N`, dan golang-migrate
menolak melanjutkan. Untuk memulihkannya, lakukan langkah berikut:

1. Baca errornya dan periksa apa yang sudah diterapkan: `make migrate-version`, lalu periksa skema
   (`\d NAMA_TABEL` di `psql`). Postgres menjalankan file tanpa `BEGIN` eksplisit sebagai satu
   transaksi implisit, jadi sebagian besar kegagalan di-rollback penuh. Pernyataan non-transaksional
   seperti `CONCURRENTLY` bisa meninggalkan objek setengah jadi, mis. indeks `INVALID`.
2. Sebagai `palemo_owner`, perbaiki database dengan tangan sampai persis sama dengan versi `N−1`
   (tidak ada bagian `N` yang diterapkan) atau persis versi `N`.
3. Tandai versi yang sesuai: `make migrate-force V=N-1` bila dikembalikan, atau
   `make migrate-force V=N` bila diselesaikan manual.
4. Perbaiki file migrasi, lalu jalankan `make migrate-up`. Jangan mengubah migrasi yang sudah
   diterapkan di lingkungan bersama; tambahkan migrasi baru.

Ganti `N` dengan versi yang dirty dan `NAMA_TABEL` dengan tabel yang diperiksa.
