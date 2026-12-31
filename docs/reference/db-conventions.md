# Konvensi database

Referensi skema PostgreSQL Palemo: daftar migrasi, konvensi skema, idiom SQL, grant, Row-Level
Security (RLS), fungsi SQL cermin aturan Go, dan data append-only. Keputusan model data ada di
[struktur kerja](../decisions/0016-struktur-kerja-divisi-objective-kpi-task.md) dan
[rencana API](../plans/api-plan.md#model-data-awal). Aturan query sqlc ada di
[Kode yang dihasilkan dan toolchain](api-codegen-and-toolchain.md). Role dan perintah migrasi ada di
[README database](../../apps/api/db/README.md).

## Migrasi

| File | Isi |
|---|---|
| `000001_foundation` | Fungsi `app_current_tenant_id()`, `set_updated_at()`, `forbid_mutation()`, `auth_tenant_id_by_ecopa_org()`; tabel `tenants`, `users`, `sessions`, `audit_events`, `idempotency_keys`. |
| `000002_organization` | `divisions` (visi, misi), `division_supervisors`, `teams`, `team_members`. |
| `000003_work_structure` | `project_templates`, `objectives`, `kpis`, `projects`, `objective_people`, `project_people`, `tasks`, `checklist_items`. |
| `000004_reviews` | `reviews` (satu baris per pengajuan) dan `review_reviewers`. |
| `000005_contract_alignment` | Menyamakan skema dengan `openapi.yaml`: status task `revision`/`rejected` (tanpa `cancelled`), `tasks.start_date`, `kpis.position`, `kpis.weight` bilangan bulat 1–100, tanpa status project `on_hold`, pool reviewer `assigned_reviewers`. |
| `000006_foundation_phase1` | `tenants.tone` (dihapus di `000079`), `users.theme`, `sessions.idle_expires_at`; indeks keyset `(tenant_id, name/display_name, id)`; `palemo_app` hanya boleh UPDATE `tenants (name, tone, version)`; `EXECUTE` dicabut dari `PUBLIC` untuk fungsi milik owner; fungsi definer `auth_dev_login_lookup(text)` dan `maint_purge_expired_idempotency_keys(int)`. |
| `000007_devlogin_lookup_revoke` | Mencabut `EXECUTE auth_dev_login_lookup` dari `palemo_app`. `make seed-dev` memberikannya lagi hanya di development. |
| `000008_work_phase2` | Penyesuaian kontrak Objective, KPI, Project, dan Task; indeks keyset untuk urutan daftar; fungsi SQL aturan risiko dan capaian. |
| `000009_work_list_indexes` | Indeks performa daftar Task (tenggat kosong diurutkan terakhir). |
| `000010_wave4` | Zona waktu tenant, dukungan gerbang review, time tracking (`time_entries`), Knowledge, dan indeks tampilan audit. |
| `000011_tenant_timezone_grant` | Grant UPDATE `tenants.timezone` untuk `palemo_app`. |
| `000012_wave4_fixes` | Pencarian Knowledge di bawah RLS (`knowledge_search_ids`) dan perbaikan lain. |
| `000013_w3_list_sort_indexes` | Indeks keyset untuk urutan `?sort=` di daftar divisi, tim, template Project, dan Project. |
| `000014_followups_search` | Pencarian judul Task, pencarian nama target berbagi, dan jumlah berbagi Knowledge. |
| `000015_ecopa` | Tabel integrasi Ecopa tingkat instance, kolom identitas dan akses user, state login/onboarding/logout OIDC, log audit platform, dan fungsi `SECURITY DEFINER` Ecopa. |
| `000016_river` | Tabel antrean job River v0.51.2. |
| `000017_audit_retention` | Masa retensi log audit per Organisasi (default 365 hari, 30–3650) dan fungsi `audit_purge_expired`. |
| `000018_dashboard_indexes` | Indeks dashboard. |
| `000019_ecopa_instance_refs` | Mengganti nama kolom `tenant_id` di tabel Ecopa tingkat instance, karena aturan katalog RLS menganggap setiap tabel dengan `tenant_id` sebagai data tenant. |
| `000020_project_types_index` | Indeks jenis Project per tenant (dihapus di `000080`). |
| `000021_kpi_actual_function` | `progress_kpi_actual(source, stored, done, total)`, satu-satunya definisi SQL nilai aktual KPI (cermin Go `progress.Actual`, diuji paritasnya; dihapus `000088`), dan batas `progress_kpi_achievement` ±1e12. |
| `000022_pending_onboarding_sub_index` | Indeks parsial untuk membatalkan onboarding Ecopa yang terbuka berdasarkan subject. |
| `000023_user_workspace_tabs` | Halaman terbuka per user (`GET`/`PUT /me/workspace-tabs`); dihapus di `000078`. |
| `000024_division_missions` | Misi divisi menjadi daftar bernomor `division_missions`; `objectives.mission_id` wajib. |
| `000025_drop_division_mission` | Langkah kontrak dari `000024`: menghapus kolom teks bebas `divisions.mission`. |
| `000026_risk_not_measured` | Definisi SQL risiko Objective dan KPI per tahun dengan nilai baru `not_measured`. |
| `000027_project_status_activity` | Siapa, kapan, dan alasan perubahan status Project; pencarian aktivitas record. |
| `000028_ecopa_registration_message_code` | Kode pesan registrasi Ecopa. |
| `000029_users_locale_preference` | Pilihan "ikuti bahasa browser" untuk user. |
| `000030_knowledge_documents_links` | Knowledge sebagai dokumen `.docx` dan tautan Knowledge. |
| `000031_kpi_checkins` | Realisasi KPI per periode, target dan nilai awal opsional, dan KPI yang hanya dipantau. |
| `000033_knowledge_version_offset` | Nomor versi Knowledge dimulai dari 1 setelah dibuat dan dokumen pertama diunggah. |
| `000034_division_archive` | Arsip divisi (`POST /divisions/{id}/archive` dan `/unarchive`). |
| `000036_knowledge_document_versions` | Daftar versi dokumen Knowledge (`knowledge_document_versions`); byte dokumen pindah ke object storage. Lihat [Siapkan object storage dokumen Knowledge](../how-to/object-storage.md). |
| `000037_knowledge_documents_drop_content` | Langkah kontrak dari `000036`: menghapus `knowledge_documents.content` dan kolom metadata yang kini milik versi. |
| `000039_knowledge_drafts_working_copy` | Draf privat dan sesi editor Knowledge: `knowledge_items.status` (`draft`/`published`, data lama menjadi `published`) dan `published_at`, nama versi (`knowledge_document_versions.name`), working copy per dokumen (`knowledge_document_working`), dan dokumen yang baru dibuka per user (`knowledge_recent_opens`). RLS tetap hanya tenant; privasi draf ditegakkan di authz Go (`PrivateDraft`) dan di query (`NOT (status = 'draft' AND author_id <> user)`). Rollback menghapus status, sehingga draf menjadi terlihat sesuai berbaginya. |
| `000069_task_snoozes` | Tunda per user dan task (`task_snoozes`, RLS); `notifications.snoozed_until`, `snooze_returned_at`, `snoozed_updates`, dan jenis notifikasi `snooze_reminder`. |
| `000070_drop_task_checklist` | Menghapus `checklist_items` dan item checklist di `project_templates.structure_json` ([0055](../decisions/0055-sub-task-menggantikan-checklist.md)). |
| `000071_notification_archived_order` | Index sebagian untuk urutan tab Diarsipkan dan urungkan arsip. |
| `000072_notification_undo_tokens` | Token urungkan Kotak masuk (`notification_undo_tokens`, RLS): hash SHA-256 token acak, sekali pakai, kedaluwarsa 60 detik. |
| `000073_notification_undo_snoozes` | Tunda yang diakhiri **Arsipkan tugas selesai** (`notification_undo_snoozes`, RLS), terhapus bersama tokennya; dihapus di `000083`. |
| `000078_drop_workspace_tabs` | Menghapus `user_workspace_tabs` dan `users.workspace_tabs` ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). |
| `000079_drop_tenant_tone` | Menghapus `tenants.tone`. |
| `000080_drop_project_type` | Menghapus `projects.type`, `project_templates.project_type`, dan indeks `projects_type_idx` serta `projects_completed_idx`. |
| `000081_drop_template_task_knowledge` | Menghapus `template_task_knowledge_links`. |
| `000082_drop_attachment_added_notifications` | Menghapus notifikasi `attachment_added` dan mengeluarkan jenis itu dari `notifications_kind_check`. |
| `000083_drop_notification_undo_snoozes` | Menghapus `notification_undo_snoozes`. |
| `000084_drop_project_templates` | Menghapus `project_templates` dan `projects.template_id`. Nilai `projects.source` tidak diubah. Rollback mengembalikan struktur, bukan isi; organisasi yang punya project dari template mendapat satu baris template pengganti yang sudah terhapus ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#konsekuensi)). |
| `000085_drop_knowledge_links` | Menghapus `knowledge_links`. Rollback mengembalikan struktur, bukan isi. |
| `000087_knowledge_canvas_documents_delete_word_documents` | Dokumen Knowledge hanya berformat canvas. **Menghapus isi semua dokumen lama** (Word dan Markdown): versi, working copy, dan komentar di dalamnya. Item Knowledge tetap ada sebagai dokumen kosong ([rincian](../how-to/object-storage.md#dokumen-lama-dihapus-oleh-000087)). Menghapus `knowledge_items.body_markdown` dan `content_format`; menambah asal file Word di versi (`original_*`, `conversion_losses`) dan grup komentar (`comment_group_ids`). Tabel baru `knowledge_document_media` (gambar per item) dan `knowledge_document_comments` (komentar per item), keduanya RLS. Rollback menolak selama masih ada isi canvas, dan tidak mengembalikan dokumen yang dihapus. |
| `000088_drop_manual_kpi_source` | KPI bersumber `manual` menjadi `checkins` dan `kpis.actual` dihapus. **Angka manual yang tersimpan hilang**; KPI-nya belum terukur sampai realisasi periodenya diisi. KPI dinilai yang agregasinya `sum` dengan nilai awal bukan 0 menjadi `latest`. `progress_kpi_value` kehilangan argumen nilai tersimpan, dan `progress_kpi_actual` dihapus. Rollback mengembalikan struktur dan fungsi, bukan angka, dan KPI-nya tetap `checkins` ([0068](../decisions/0068-tanpa-sumber-manual-pada-kpi.md)). |
| `000089_project_passed_finish_date` | Kolom `projects.finish_date_set_on` (tanggal tenggat dipilih, di zona waktu organisasi; proyek lama diisi dari `created_at`) dan `projects.passed_finish_date` (tenggat pertama yang diganti setelah lewat). Trigger `projects_track_finish_date` mengisi keduanya di setiap jalur tulis dan mengabaikan nilai dari pemanggil. Fungsi `progress_project_finish_passed` dan `progress_project_outcome`, dan indeks `projects_deadline_idx`. Tenggat yang diundur sebelum migrasi ini tidak diketahui ([0067](../decisions/0067-nilai-akhir-divisi-dengan-proyek.md)). |
| `000091_personal_scores` | Nilai akhir per orang: `personal_scores` (nilai yang ditetapkan, paling banyak satu yang terkunci per orang per tahun), `personal_score_kpis` dan `personal_score_projects` (salinan rinciannya), dan `personal_score_checks` (pemeriksaan supervisor), semuanya RLS. Nilai yang ditetapkan tidak bisa diubah, hanya dibuka kuncinya. Rollback menghapus semua nilai yang sudah ditetapkan ([0075](../decisions/0075-nilai-akhir-per-orang.md)). |
| `000092_personal_score_rules` | `kpi_former_pics` (RLS): PIC KPI saat ia dikeluarkan dari divisi, hanya dibaca oleh nilai per orang. Trigger `kpi_pics_end_former` menghapus barisnya bila orang itu menjadi PIC lagi. `personal_scores.self_set` menggantikan larangan `set_by <> user_id`; trigger `personal_scores_guard_self_set` hanya menerima nilai sendiri dari satu-satunya admin atau manager aktif (`is_only_score_setter`), dan trigger `users_lock_score_setters_*` membuat perubahan peran atau akses menunggu penetapan itu. `personal_score_kpis.zero_periods`: periode kosong yang dihitung 0. PIC yang dikeluarkan sebelum migrasi ini tidak diketahui. Rollback menghapus catatan PIC lama dan tanda `self_set`, bukan nilainya ([0075](../decisions/0075-nilai-akhir-per-orang.md)). |
| `000093_former_task_assignees` | `task_former_assignees` (RLS): task proyek yang sudah selesai saat PIC-nya dikeluarkan dari divisi, hanya dibaca oleh nilai per orang. Trigger `task_assignees_end_former` menghapus barisnya bila orang itu menjadi PIC task itu lagi. Fungsi `task_earns_project_points` memuat syarat task atau sub-task yang memberi poin proyek. Orang yang dikeluarkan sebelum migrasi ini tidak diketahui. Rollback menghapus catatannya ([0075](../decisions/0075-nilai-akhir-per-orang.md)). |
| `000094_undo_review_decision` | `reviews_guard_update` mengizinkan keputusan kembali ke `pending` dalam 2 menit, dengan `decided_by`, `decided_at`, dan `notes` dikosongkan dan kolom pengajuan tetap. API membatasi 60 detik ([0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)). |
| `000095_signal_inbox_of_deleted_task` | Trigger `tasks_signal_inbox`: menghapus atau memulihkan task mengirim sinyal notifikasi ke setiap penerima notifikasi task itu ([0041](../decisions/0041-pembaruan-langsung-lewat-sse.md)). |
| `000096_signal_parent_task_and_lost_access` | `palemo_signal_task` juga mengirim sinyal task induk, dan `tasks_signal_former_parent` mengirim sinyal induk lama saat sub-task dipindah. Trigger `division_members_signal_lost_access` mengirim sinyal `access` ke user yang dikeluarkan dari divisi ([0041](../decisions/0041-pembaruan-langsung-lewat-sse.md)). |
| `000097_my_task_places` | Kelompok pribadi di Ditugaskan ke saya: `my_task_places` (RLS) dengan kelompok, posisi, tempat sebelumnya, dan versi. Constraint trigger `task_assignees_end_my_place` menghapus baris di akhir transaksi bila orang itu bukan PIC lagi. Rollback menghapus semua tempat ([0089](../decisions/0089-kelompok-pribadi-tugas.md)). |
| `000098_pin_knowledge` | `work_pins.item_type` menerima `knowledge` ([0086](../decisions/0086-rel-dan-ruang.md)). |
| `000099_knowledge_rich_documents_delete_canvas_documents` | **Mengosongkan isi semua dokumen Pengetahuan lama** (versi, working copy, komentar, dan gambar); itemnya tetap ada ([rincian](../how-to/object-storage.md#dokumen-lama-dikosongkan-oleh-000099)). Menghapus `reading` dan `extraction_status`. Rollback menolak selama ada isi baru, dan tidak mengembalikan isi lama. |
| `000100_signal_knowledge` | Trigger yang mengirim `knowledge.changed` dan `knowledge.comments` ([0092](../decisions/0092-dokumen-pengetahuan-memakai-tiptap.md)). Trigger pada `knowledge_items` bersifat deferred: migrasi yang meng-`UPDATE` lalu meng-`ALTER` tabel itu dalam satu transaksi perlu `SET CONSTRAINTS ALL IMMEDIATE` di antaranya. |
| `000101_knowledge_reader_comments` | Komentar pembaca: `knowledge_document_comments.passage`. Versi saat penulis berganti: `knowledge_document_versions.handover_since`, dengan hak `DELETE` dan `UPDATE (number)` untuk `palemo_app`. Perubahan `open_comment_count` saja tidak lagi mengubah `knowledge_items.updated_at` ([0094](../decisions/0094-komentar-pembaca-dan-versi-saat-penulis-berganti.md)). |

Nomor `000032` tidak dipakai. Nomor `000040` sampai `000068` dan `000074` sampai `000077` belum dicatat di tabel ini; isinya ada di file migrasinya.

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
- **Hindari predikat catch-all pada jalur indeks**: `coalesce(param, kolom)` dan predikat
  "param kosong atau cocok" tidak bisa menjadi kondisi indeks di bawah RLS (lihat
  [Ekspresi non-leakproof](#ekspresi-non-leakproof)), dan estimasinya meleset sehingga planner
  memilih seq scan. Untuk filter yang harus memakai indeks, pakai `CASE` pada parameter mode
  (mis. `@search_mode` di `knowledge.sql`) atau `= ANY`.
- **Pencarian awalan kata**: `app_prefix_tsquery` (`000014`) adalah aturan bersama untuk pencarian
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
  `tasks.priority_rank` (`000008`). Indeks daftar Task memakai kolom itu.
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
  menjadi anggota beberapa organisasi di Ecopa, masing-masing dipetakan ke tenant dan baris user
  sendiri.
- `tenants.ecopa_organization_id`: unik global dan nullable.

## Fungsi SQL cermin aturan Go

Aturan progres (`internal/progress`) dan periode KPI (`internal/kpiperiod`) punya pasangan fungsi
SQL, agar query agregat dashboard dan daftar menghitung nilai yang sama dengan Go. Ubah kedua sisi
bersamaan.

| Aturan Go | Fungsi SQL | Migrasi |
|---|---|---|
| Progres dan risiko | `progress_kpi_achievement`, `progress_risk`, `progress_year_risk`, `progress_kpi_risk` | `000008`, `000090` |
| Capaian KPI (definisi ulang) | `progress_kpi_achievement` | `000021` |
| Nilai aktual KPI | `progress_kpi_value(source, done, total, checkin_actual)` | `000088` |
| Risiko tahunan | `progress_year_risk` | `000026` |
| Proyek tepat waktu atau terlambat, dan tenggat yang sudah lewat | `progress_project_outcome`, `progress_project_finish_passed` | `000089` |
| Periode dan check-in KPI | `kpi_period_months`, `kpi_period_start`, `kpi_period_end`, `kpi_periods_completed`, `kpi_checkin_due_period`, `kpi_periods_overdue`, `kpi_checkin_due`, `kpi_checkin_overdue`, `kpi_checkin_needs`, `progress_kpi_expected_percent`, `progress_kpi_monitoring`, `progress_kpi_checkin_actual`, `progress_kpi_risk` | `000031` |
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
