# Konvensi database

Referensi skema PostgreSQL Palemo: isi skema awal, konvensi skema, idiom SQL, grant, Row-Level
Security (RLS), fungsi SQL cermin aturan Go, dan data append-only. Keputusan model data ada di
[struktur kerja](../decisions/0016-struktur-kerja-divisi-objective-kpi-task.md) dan
[rencana API](../plans/api-plan.md#model-data-awal). Aturan query sqlc ada di
[Kode yang dihasilkan dan toolchain](api-codegen-and-toolchain.md). Role dan perintah migrasi ada di
[README database](../../apps/api/db/README.md).

## Skema awal

`000101_baseline` membuat seluruh skema di database kosong. Isinya dihasilkan dari database yang dibangun rantai
migrasi `000001`–`000101`, yang sudah dihapus ([0095](../decisions/0095-baseline-migrasi.md)). Migrasi berikutnya mulai
dari `000102`.

| Bagian | Tabel |
|---|---|
| Organisasi dan akun | `tenants`, `users`, `divisions`, `division_members`, `division_missions`, `teams`, `team_members` |
| Sesi dan login | `sessions`, `oidc_login_states`, `oidc_logout_tokens`, `oidc_pending_onboardings` |
| Ecopa | `ecopa_config_integration`, `ecopa_integration_state`, `ecopa_webhook_receipts` |
| Objective dan KPI | `objectives`, `objective_people`, `kpis`, `kpi_pics`, `kpi_former_pics`, `kpi_checkins`, `kpi_checkin_evidence`, `kpi_checkin_feedback` |
| Proyek dan tugas | `projects`, `project_people`, `project_board_columns`, `tasks`, `task_assignees`, `task_former_assignees`, `task_reviewers`, `task_labels`, `task_label_links`, `my_task_places`, `recurring_series`, `time_entries` |
| Review | `reviews`, `review_reviewers` |
| Percakapan dan notifikasi | `task_comments`, `task_comment_mentions`, `task_comment_revisions`, `task_followers`, `task_snoozes`, `notifications`, `notification_undo_tokens`, `work_pins` |
| Berkas | `stored_files`, `task_attachments`, `tenant_file_usage` |
| Pengetahuan | `knowledge_items`, `knowledge_shares`, `knowledge_recent_opens`, `knowledge_documents`, `knowledge_document_versions`, `knowledge_document_working`, `knowledge_document_media`, `knowledge_document_comments` |
| Nilai akhir per orang | `personal_scores`, `personal_score_kpis`, `personal_score_projects`, `personal_score_checks` |
| Audit dan idempotensi | `audit_events`, `platform_audit_events`, `idempotency_keys` |
| Antrean job (River) | `river_job`, `river_leader`, `river_queue`, `river_notification` |

Database berisi data dari sebelum versi 101 tidak punya jalur naik langsung; lihat
[Pemecahan masalah](../how-to/troubleshooting.md#database-lebih-tua-dari-baseline).

## Konvensi skema

- **Key**: `uuid DEFAULT uuidv7()`. Setiap tabel tenant punya
  `tenant_id uuid NOT NULL REFERENCES tenants` dan `UNIQUE (tenant_id, id)`.
- **Foreign key komposit**: setiap anak merujuk `(tenant_id, parent_id)`, sehingga database menolak
  relasi lintas tenant walaupun pemeriksaan FK melewati RLS. FK yang nullable memakai MATCH SIMPLE
  (kolom anak NULL tidak diperiksa).
- **Konsistensi divisi**: `kpis` dan `tasks` membawa `division_id`. FK-nya
  `(tenant_id, division_id, objective_id)`, `(tenant_id, division_id, kpi_id)`, dan
  `(tenant_id, division_id, project_id)` dengan `ON UPDATE CASCADE`, sehingga Task tidak pernah
  menjadi milik KPI atau Project divisi lain.
- **Enum**: `text` + `CHECK (col IN (...))`, bukan tipe enum Postgres. Menambah nilai cukup satu
  `ALTER TABLE ... DROP/ADD CONSTRAINT` dengan down yang simetris. Tipe enum tidak bisa membuang
  nilai dan mempersulit down migration.
- **Batas**: pemeriksaan `char_length` mencerminkan batas OpenAPI: nama dan judul ≤ 200, deskripsi ≤ 10000, catatan review ≤ 5000, visi ≤ 5000. Ukuran JSONB dibatasi dengan
  `pg_column_size`. Nama wajib di-trim dan email dinormalisasi (`lower(btrim())`).
- **CHECK pada kolom nullable** menangani NULL secara eksplisit (`notes IS NOT NULL AND ...`),
  karena CHECK yang bernilai NULL dianggap lolos.
- **Soft delete**: entitas dengan `deleted_at` tidak mendapat grant `DELETE`; indeks unik dan indeks
  utama bersifat parsial (`WHERE deleted_at IS NULL`). Baris keanggotaan dan penugasan
  (`*_people`, `team_members`, `division_supervisors`) dihapus permanen. User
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
- **Aturan lintas tabel** ditegakkan di lapisan service: bobot KPI per Objective berjumlah 100,
  supervisor ber-role `supervisor`, PIC KPI berada di divisi yang sama, dan kelayakan
  reviewer.

## Idiom SQL

- **Tanpa `OR` di query tenant**: aturan `tenant-no-or` di `sqlc.yaml` melarang `OR` di query
  selain `Global*`. Visibilitas ditulis sebagai `NOT (@restricted AND division_id <> ALL(@ids))`,
  dan alternatif ditulis sebagai cabang `UNION` atau `UNION ALL` dengan satu `narg` nullable per
  target.
- **Pagar optimizer**: `OFFSET 0` di subquery mencegah planner meng-inline subquery itu. Pola ini
  dipakai di risiko KPI dashboard (inline membuatnya sekitar 5 kali lebih lambat) dan di `EXISTS`
  review yang harus tetap menjadi subplan per baris.
- **Nama terkait di jalur papan**: `ListTasksByRank` dan `ListTasksByRankBefore` mengambil KPI, proyek, dan orang
  lewat `CROSS JOIN LATERAL (… LIMIT 1)`, sehingga hanya baris satu halaman yang dicari. Join biasa membaca seluruh
  tabel KPI, proyek, dan pengguna untuk setiap jalur. `LEFT JOIN` di dalamnya menjaga kolomnya tetap nullable di sqlc.
- **Review terakhir untuk banyak Task**: `ProjectTaskCounts` mencari review terakhir sekali untuk semua Task, bukan
  dengan `task_counts_done` per baris. Hasilnya harus sama dengan fungsi itu; tesnya
  `TestProjectTaskCountsFollowTheDoneRule`.
- **Hapus baris yang bisa sedang diklaim**: kunci kandidat dengan `FOR UPDATE SKIP LOCKED`, lalu periksa ulang
  syaratnya di pernyataan kedua. Satu pernyataan memakai satu snapshot dan tidak melihat klaim yang baru selesai.
- **Hindari predikat catch-all pada jalur indeks**: `coalesce(param, kolom)` dan predikat
  "param kosong atau cocok" tidak bisa menjadi kondisi indeks di bawah RLS (lihat
  [Ekspresi non-leakproof](#ekspresi-non-leakproof)), dan estimasinya meleset sehingga planner
  memilih seq scan. Untuk filter yang harus memakai indeks, pakai `CASE` pada parameter mode
  (mis. `@search_mode` di `knowledge.sql`) atau `= ANY`.
- **Pencarian awalan kata**: `app_prefix_tsquery` adalah aturan bersama untuk pencarian
  awalan kata tanpa peka huruf besar-kecil, dipakai `q` di daftar Task dan di `listShareTargets`.
  Fungsi ini memecah query persis seperti teks yang diindeks `to_tsvector('simple')`, dan setiap
  leksem dicocokkan sebagai awalan.
- **Daftar kolom bersama**: semua query baca Task mengembalikan kolom yang sama, karena barisnya
  dikonversi lewat satu tipe (`taskRow = q.GetTaskRow`). Begitu juga Project
  (`projectListRow = q.ListProjectsRow`, `projectRow = q.GetProjectRow`). Ubah semua query baca
  Task atau Project bersamaan agar tipe baris sqlc tetap bisa dikonversi.
- **Batas yang deterministik**: query anak atau activity yang dibatasi selalu diurutkan berdasarkan
  `id` (UUIDv7), sehingga himpunan yang dipertahankan setelah batas tetap sama di antara request.

## Grant terbatas

Beberapa tabel sengaja diberi grant yang sempit, dan kode mengikuti bentuk grant itu:

- `tenants`: `palemo_app` hanya punya `UPDATE` per kolom (`name`, `version`; `timezone`;
  `audit_retention_days`). Karena itu zona waktu diubah lewat statement terpisah
  (`UpdateTenantTimezone`), hanya bila nilainya berubah.
- `ecopa_webhook_receipts`: hanya `SELECT`, `INSERT`, dan `DELETE`, tanpa `UPDATE`. Receipt ditulis
  sekali dengan status finalnya. `INSERT … ON CONFLICT DO NOTHING` yang tidak mengembalikan baris
  berarti duplikat, dan pemanggil me-rollback transaksinya.
- `ecopa_config_integration`: tanpa `DELETE`. Rahasia dihapus dengan menulis `NULL`
  (`Store.SetSecret(…, nil)`), termasuk saat token API dihapus.
- `knowledge_document_media`: hanya `SELECT` dan `INSERT`. Gambar yang tersimpan tidak pernah diubah,
  dan barisnya hilang hanya lewat cascade saat item dihapus permanen.
- `knowledge_document_comments`: `SELECT`, `INSERT`, `DELETE`, dan `UPDATE` hanya untuk `body`,
  `edited_at`, `resolved_at`, `resolved_by`, dan `version`. Penulis, grup, dan induk tidak bisa diubah.
- `knowledge_document_versions`: `SELECT`, `INSERT`, `DELETE`, dan `UPDATE` hanya untuk `number`. Isi versi tidak
  pernah diubah. `DELETE` dan `UPDATE (number)` hanya dipakai untuk versi saat penulis berganti
  ([0094](../decisions/0094-komentar-pembaca-dan-versi-saat-penulis-berganti.md)).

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
  aplikasi, mis. `tasks.due_sort = coalesce(due_date, 'infinity')` dan
  `tasks.priority_rank`. Indeks daftar Task memakai kolom itu.
- Pencarian full-text berjalan lewat fungsi `SECURITY DEFINER` milik owner, `knowledge_search_ids`
  dan `task_search_ids`, yang memakai indeks GIN lewat policy owner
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
- **Login dev**: `auth_dev_login_lookup(email)` tidak ada di migrasi, jadi database production tidak pernah memuatnya
  ([0096](../decisions/0096-login-dev-di-luar-migrasi.md)). `make seed-dev` memasangnya dari
  `internal/auth/devlogindb/dev_login.sql`, dan menolak berjalan selain di `APP_ENV=development` atau `test`.
  Fungsinya `SECURITY DEFINER` dengan `search_path` tetap, dan mengembalikan paling banyak 2 baris
  `(user_id, tenant_id, status)` tanpa data user lain. Pemanggil menolak 0 baris, 2 baris (email di beberapa tenant),
  dan status `disabled`. API dengan `APP_ENV=production` menolak berjalan bila database memuat fungsi berawalan
  `auth_dev_login`.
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
  menjadi anggota beberapa organisasi di Ecopa, masing-masing dipetakan ke tenant dan baris user
  sendiri.
- `tenants.ecopa_organization_id`: unik global dan nullable.

## Fungsi SQL cermin aturan Go

Aturan progres (`internal/progress`) dan periode KPI (`internal/kpiperiod`) punya pasangan fungsi
SQL, agar query agregat dashboard dan daftar menghitung nilai yang sama dengan Go. Ubah kedua sisi
bersamaan.

| Aturan Go | Fungsi SQL |
|---|---|
| Progres dan risiko | `progress_kpi_achievement`, `progress_risk`, `progress_year_risk`, `progress_kpi_risk` |
| Nilai aktual KPI | `progress_kpi_value(source, done, total, checkin_actual)` |
| Proyek tepat waktu atau terlambat, dan tenggat yang sudah lewat | `progress_project_outcome`, `progress_project_finish_passed` |
| Periode dan check-in KPI | `kpi_period_months`, `kpi_period_start`, `kpi_period_end`, `kpi_periods_completed`, `kpi_checkin_due_period`, `kpi_periods_overdue`, `kpi_checkin_due`, `kpi_checkin_overdue`, `kpi_checkin_needs`, `progress_kpi_expected_percent`, `progress_kpi_monitoring`, `progress_kpi_checkin_actual`, `progress_kpi_risk` |
| Periode sejak KPI dibuat | `kpi_checkin_tracked_from`, `kpi_periods_before_tracked_from`, dan varian `*_from` |

Aturan yang perlu dijaga:

- Pencapaian dijepit ke ±1e12 (`progress.MaxAchievement`) di kedua sisi.
- Batas pencapaian 120% dikirim ke SQL sebagai parameter `@achievement_cap` dengan nilai
  `progress.AchievementCapPercent`, tidak pernah ditulis sebagai literal kedua.
- `TestSQLMirrorAgreesWithGoReferenceIncludingAchievementClampAndCap` (`internal/progress`) dan
  `TestSQLMirrorParity` (`internal/kpiperiod`) membandingkan kedua sisi.

## Data append-only

- `audit_events`: `palemo_app` hanya punya SELECT dan INSERT. Trigger `forbid_mutation()` menolak
  UPDATE, DELETE, dan TRUNCATE untuk semua role, termasuk owner. Satu-satunya jalan DELETE adalah
  fungsi definer `audit_purge_expired`, yang menghapus event lebih tua dari masa retensi
  Organisasi dengan memasang flag lokal transaksi `palemo.audit_purge`. `platform_audit_events`
  tidak pernah dihapus lewat fungsi itu.
- `reviews`: tanpa grant DELETE, dengan trigger DELETE/TRUNCATE.
  - Baris `pending` bisa diputuskan, dan baris yang sudah diputuskan hanya bisa kembali ke `pending` dalam
    2 menit. Selain itu baris yang sudah diputuskan dan kolom pengajuan tidak bisa diubah
    (`reviews_guard_update`).
  - Satu review `pending` per Task (indeks unik parsial).
  - Catatan wajib untuk `revision_requested` dan `rejected`.
  - `decided_by` tidak pernah sama dengan `assignee_id` atau `submitted_by` (CHECK).
- `review_reviewers`: snapshot reviewer yang ditunjuk (pool `designated`), hanya insert.
- Antrean bersama (`division_supervisors`, `managers`, `admins`) dihitung saat dibaca dari
  `reviewer_pool` ditambah penugasan dan role saat ini, sehingga pergantian supervisor langsung
  berlaku.
- `knowledge_document_versions`: lihat [Grant terbatas](#grant-terbatas).
