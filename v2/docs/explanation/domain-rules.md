# Aturan domain

Halaman ini menjelaskan aturan domain Palemo v2 yang tidak terlihat dari kontrak API: kapan KPI
jatuh tempo, task mana yang dianggap terbuka, siapa yang bisa membaca draf knowledge, dan mengapa
impor serta dokumen knowledge dibatasi.

Keputusan yang membentuk domain dicatat sebagai ADR:

| Topik | ADR |
|---|---|
| Struktur divisi, misi, objective, KPI, project, dan task; bobot dan sumber realisasi KPI | [0016](../decisions/0016-struktur-kerja-divisi-objective-kpi-task.md) |
| Aturan risiko `on_track`, `at_risk`, dan `late` | [0021](../decisions/0021-satu-aturan-risiko-bawaan.md) |
| Supervisor, manager, review per task, dan urutan reviewer | [0022](../decisions/0022-supervisor-per-divisi-manager-global-review-per-task.md) |
| Siapa yang boleh membuat dan mengubah objective, KPI, project, dan task | [0023](../decisions/0023-hak-akses-struktur-kerja.md) |
| Banyak PIC dan reviewer per task | [0024](../decisions/0024-banyak-pic-dan-reviewer-task.md) |
| Visibilitas baca per divisi | [0018](../decisions/0018-pengerasan-api.md) |
| Review opsional, transisi status di papan, dan urutan kartu | [0037](../decisions/0037-review-opsional-dan-urutan-papan-task.md) |
| Papan task bebas, penarikan review, tanpa status `revision`, dan aturan hitung progres | [0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md) |

Urutan lock untuk penulisan yang menyentuh banyak baris ada di
[Konkurensi dan urutan lock](concurrency-and-locks.md).

## Aturan yang terkait implementasi

- **Jendela check-in KPI** (`kpiperiod`): periode jatuh tempo selama 7 hari terakhir periode
  (`DueWindowDays`) dan 6 hari setelah periode berakhir. Periode terlambat mulai hari ke-7 setelah
  akhir periode (`OverdueAfterDays`). Penanda terlambat berhenti 31 hari setelah 31 Desember tahun
  objective (`OverdueGraceDays`). `MissingCount` tetap menghitung periode selesai tanpa check-in
  sejak `TrackedFrom`, yaitu awal periode tempat KPI dibuat.
- **Tanggal kalender** di `kpiperiod` adalah `time.Time` pukul 00:00 UTC. "Hari ini" adalah tanggal
  di zona waktu organisasi (`kpiperiod.Today`).
- **Cermin SQL**: aturan progres dan periode punya pasangan fungsi SQL. Ubah keduanya bersamaan;
  lihat [Konvensi database](../reference/db-conventions.md).
- **Keterbacaan knowledge di tautan**: `knowledgelinks` tidak boleh mengimpor `internal/knowledge`
  (import cycle). Paket ini menilai keterbacaan knowledge di SQL (`knowledge_links.sql`) dengan
  aturan yang sama dengan `GET /knowledge/{id}` (`knowledge.ReadResource`,
  `ActionKnowledgeRead`). `TestKnowledgeLinkReadParity` menjaga kesamaannya. Penulisan tautan
  diotorisasi dengan aksi tulis target (`ActionObjectiveWrite`, `ActionKpiLinkKnowledge`,
  `ActionProjectWrite`, `ActionTaskLinkKnowledge`), memeriksa batas per target di bawah row lock,
  dan hanya mengaudit id.
- **Pekerjaan terbuka**: task berstatus `todo`, `in_progress`, atau `review` yang
  tidak berada di project berstatus selain `active`. Aturan ini dipakai `GET /me/tasks`,
  `GET /tasks?overdue=true|open=true`, `DashboardOverdueTasks`, dan `DashboardWorkload`. Task tetap
  disimpan dengan statusnya, sehingga membuka kembali project mengembalikannya ke daftar terbuka.
  `GET /me/tasks?state=closed` memuat task `done` dan `rejected` milik pemanggil, urut `updated_at`
  terbaru (indeks `tasks_assignee_closed_idx`).
- **Aktivitas user di audit**: `GET /audit?user_id=` (admin) memuat event dengan entitas user
  itu atau aktor user itu, tenant-scoped, tanpa menambah nama atau email ke item audit.
- **Draf knowledge dan sesi editor** (migrasi `000039`): knowledge berstatus `draft` hanya terbaca
  oleh pembuatnya. RLS tetap hanya tenant, jadi aturan ini ditegakkan di authz Go
  (`knowledge.PrivateDraft`) dan di setiap query baca, termasuk `knowledge_links.sql`, dengan
  `NOT (status = 'draft' AND author_id <> user)`. Simpan otomatis menulis working copy
  (`PUT …/document` tanpa versi baru, objek `tenants/<t>/knowledge/<item>/working/<id>`). Versi
  dibuat saat `POST /knowledge/{id}/close`, setelah 30 menit tanpa aktivitas, atau lewat
  `POST /knowledge/{id}/document/versions` (versi bernama, idempotent). `close` menghapus draf
  kosong milik pemanggil. Knowledge tidak punya arsip; penghapusan memakai `DELETE` dengan
  `If-Match`.
- **Komentar dokumen knowledge** (migrasi `000041`): komentar Wordcraft/Word tetap
  disimpan di DOCX. Saat dokumen disimpan, `docx.Inspect` mengekstrak `word/comments.xml` dan
  `word/commentsExtended.xml` (status selesai dan induk balasan) serta teks anchor dari
  `commentRangeStart`/`commentRangeEnd`. Batas: 500 komentar, teks 500 karakter, penulis 100,
  anchor 160. XML rusak menghasilkan daftar kosong dan tidak menolak penyimpanan. Ringkasan JSON
  disimpan di versi dan working copy (`comments`, `open_comment_count`) dan ikut tersalin saat
  promosi, versi bernama, dan restore. `knowledge_items.open_comment_count` didenormalisasi dari
  konten yang ditampilkan (working copy, bila tidak ada versi terkini) dan diperbarui di
  `SetKnowledgeDocumentText`, sehingga daftar tidak butuh join tambahan. `GET /knowledge?has_open_comments=true`
  memfilter di setiap cabang query daftar, dan `GET /knowledge/{id}/comments` membaca komentar
  dengan aturan baca yang sama dengan `GET /knowledge/{id}` (draf hanya untuk pembuatnya). Kursor
  terikat ke id konten, jadi kursor dari konten yang sudah disimpan ulang ditolak. Dokumen yang
  disimpan sebelum migrasi tercatat 0 komentar sampai disimpan ulang. Palemo belum punya sistem
  notifikasi, jadi komentar baru tidak memicu notifikasi.
- **Tipe entitas audit**: event knowledge dicatat dengan tipe entitas `knowledge` sebelum
  11 Desember 2026 dan `knowledge_item` sesudahnya. Baris audit bersifat append-only, jadi `auditview`
  memetakan baris lama ke nilai enum baru (`preEnumEntityTypesOfAppendOnlyRows`).

## Review opsional dan papan task

Keputusan lengkapnya ada di [0037](../decisions/0037-review-opsional-dan-urutan-papan-task.md).
Bagian ini mencatat aturan implementasi (migrasi `000043`).

- **Review wajib**: task mewajibkan review bila `tasks.review_required` menyala, atau bila
  `projects.review_required` atau `objectives.review_required` (untuk task di bawah KPI objective itu)
  menyala. `TaskDetail.review_required_by_parent` menandai kasus kedua. Nilai induk disalin saat task
  dibuat (juga dari template project) dan dipaksa menyala saat task dipindah ke induk seperti itu.
  Mengubah tanda induk tidak mengubah task yang sudah ada.
- **Mengubah tanda task**: selama induk mewajibkan review, mematikan tanda ditolak dengan
  `422 review_required_by_parent`. Menyalakan butuh `ActionTaskUpdate`. Mematikan butuh
  `ActionTaskSetReviewers` (tidak pernah PIC task itu), atau pemanggil sama dengan
  `tasks.review_required_by`. `TaskPermissions.can_change_review_required` mencerminkan aturan ini.
  Tanda project butuh `ActionProjectSetPeople` (saat membuat project: pembuatnya), tanda objective
  butuh `ActionObjectiveWrite`.
- **Transisi lewat `POST /tasks/{id}/move`**: diganti oleh
  [Papan task bebas dan review](#papan-task-bebas-dan-review).
- **Siapa yang boleh memindahkan** (`ActionTaskMove`, untuk status dan urutan): admin, manager,
  supervisor divisi, pembuat, setiap PIC, dan anggota tim task. Anggota tim task project adalah orang
  di `project_people` (role apa pun) dan pembuat project; untuk task KPI dan task lepas, anggota divisi
  task. Anggota divisi lain mendapat `403`, orang yang tidak bisa membaca divisi mendapat `404`.
  `TaskPermissions.move_targets` berisi semua status kecuali status saat ini.
- **Catatan pengajuan**: `POST /reviews/{id}/notes` mengubah `submit_notes` review `pending` milik
  pengaju. Trigger `reviews_guard_update` mengizinkan perubahan ini selama status tetap `pending`.
  Audit `review.update_notes` hanya mencatat panjang catatan.
- **Rank papan**: `tasks.board_rank` (`text COLLATE "C"`) adalah rank pecahan leksikografis dengan
  alfabet `0-9A-Za-z`, tidak diakhiri `0`, paling panjang 1.000 karakter (constraint `CHECK`). Trigger
  `BEFORE INSERT` mengisi `'1' || <uuidv7 hex> || 'V'`, sehingga task baru masuk ke bawah. Server
  menghitung titik tengah antara rank `after_id` dan rank berikutnya di tenant (tanpa task yang
  dipindah), atau antara rank sebelumnya dan rank `before_id`. Satu rank berlaku untuk semua papan.
  Pengurutan ulang tidak menaikkan `version` dan dicatat sebagai `task.reorder`; `board_rank`
  disembunyikan dari diff field di Aktivitas. Rank di atas 1.000 karakter menghasilkan
  `409 board_order_exhausted`. `GET /tasks?sort=board` mengurutkan menurut `(board_rank, id)` dengan
  semua filter kecuali `overdue`.
- **Backfill `000043`**: berjalan per tenant (`set_config('app.tenant_id', …)`) dengan trigger
  `updated_at` dimatikan. `review_required = true` untuk task berstatus `review`, `revision`, `done`,
  atau `rejected`, task dengan baris review, atau task dengan `task_reviewers`; selain itu `false`.
  `review_required_by` kosong untuk semua baris lama, jadi PIC tidak bisa mematikannya. Project dan
  objective bernilai `false`. `board_rank` lama = `'0' || lpad(<nomor urut>, 12, '0') || 'V'` menurut
  `(position, created_at, id)` per tenant, sehingga task lama tampil sebelum task baru.


## Papan task bebas dan review

Keputusan lengkapnya ada di [0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md),
dengan prinsip dari [Kepentingan setiap peran](role-interests.md): papan task tidak pernah menahan
Staff. Bagian ini mencatat aturan implementasi (migrasi `000055` sampai `000058`).

- **Status task**: `todo`, `in_progress`, `review`, `done`, dan `rejected`. Status `revision` tidak ada
  lagi. Migrasi `000056` memindahkan task `revision` lama ke `in_progress` per tenant dengan trigger
  `updated_at` dimatikan, menaikkan `version`, dan mengisi `revision_requested_at` dari keputusan
  revisi terakhir.
- **Perpindahan**: `reviews.Service.moveStatus` mengizinkan setiap status tujuan bagi pemegang
  `ActionTaskMove`. Pindah ke atau dari `done` di bawah KPI objective tahun lalu hanya untuk admin
  (`403 objective_year_closed`). Project yang selesai atau dibatalkan menolak dengan
  `409 project_closed`.
- **Pindah ke `review`**: bila belum ada review `pending`, server mengajukan review dengan catatan
  kosong (`task.submit`, `review.submit`). Bila sudah ada, status diganti dan review itu dipakai lagi.
- **Subjek review**: PIC utama, atau pengaju bila task tanpa PIC. Routing (`reviewroute.Load`) memakai
  role subjek dan selalu mengecualikan subjek, pengaju, dan semua PIC. `PendingReviewForTask` dipakai
  saat PIC atau reviewer berubah: tanpa PIC, pengaju review `pending` menjadi subjek reroute.
- **Siapa yang boleh mengajukan**: `ActionTaskSubmit` sama dengan `ActionTaskMove`.
  `TaskPermissions.can_submit` bernilai true bila status bukan `review` dan project tidak tertutup.
  `POST /tasks/{id}/submit` dari `done` atau `rejected` membuka kembali task. Bila review `pending`
  sudah ada, pengajuan ditolak dengan `409 invalid_status_transition`.
- **Pindah keluar dari `review`**: review `pending` ditarik (`WithdrawPendingReview`, status
  `withdrawn`, `decided_at` terisi, `decided_by` kosong, audit `review.withdraw`). Constraint
  `reviews_decided_by_check` mewajibkan `decided_by` kosong untuk `pending` dan `withdrawn`. Review
  yang ditarik keluar dari Review queue karena semua query antrean memfilter `status = 'pending'`.
- **Pengecualian `done`**: task `review_required` yang dipindah ke `done` mempertahankan review
  `pending`-nya. Bila belum ada review `pending` dan `LatestReviewStatus` bukan `approved`, server
  membuka review baru (`reviews.Service.openReview`, tanpa mengubah status). Kartu cepat
  `review_required` yang dibuat langsung di Done memanggil `reviews.Service.OpenForDone` lewat
  `tasks.Service.OpenReview`. Tanpa reviewer yang memenuhi syarat, kartu tetap pindah tanpa review.
- **Keputusan reviewer**: berlaku untuk task di `review` atau `done`. `approve` → `done`,
  `request_revision` → `in_progress` dengan `revision_requested_at = now()`, `reject` → `rejected`.
  `review_decided` dikirim ke semua PIC dan pengaju.
- **Penanda revisi**: `Task.revision_requested` = `revision_requested_at IS NOT NULL`. `TaskSetStatus`
  dan `ReviewSetTaskStatus` mengosongkannya saat status menjadi `review` atau `done`.
- **Membuka kembali**: `TaskSetStatus` mengosongkan `completed_at` untuk status selain `done`. Pindah ke
  `done` atau `rejected` menghentikan timer (`task_done`, `task_rejected`). Lampiran dan timer membaca
  status saat ini, jadi task yang dibuka kembali bisa diberi lampiran lagi.
- **Hitung progres**: semua query progres di `kpis.sql`, `objectives.sql`, `missions.sql`,
  `projects.sql`, dan `dashboard.sql` memakai `task_counts_done(t.status, t.review_required,
  t.tenant_id, t.id)`. Fungsi itu bernilai true untuk `done`, kecuali task `review_required` yang review
  terakhirnya (menurut `submission_no`) bukan `approved`. `Task.awaiting_approval` = task `done` yang
  tidak lolos fungsi itu. Untuk menghitung setiap task `done`, ganti isi fungsi di migrasi baru.
- **Review wajib**: `review_required` tidak menahan perpindahan. Tanda ini menampilkan
  **Review requested** di kartu dan menentukan apakah persetujuan diperlukan sebelum dihitung.

## Kartu cepat, label, kolom kustom, dan arsip

Keputusan lengkapnya ada di [0038](../decisions/0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md).
Bagian ini mencatat aturan implementasi (migrasi `000044`).

- **Kartu cepat**: `POST /tasks` dengan `status` (`todo`, `in_progress`, `done`) atau
  `board_column_id`. `done` diterima juga untuk task yang wajib review (lihat
  [Papan task bebas dan review](#papan-task-bebas-dan-review)). Kategori review ditolak dengan
  `409 invalid_status_transition`.
  `done` langsung mengisi `completed_at`. Kartu baru mendapat rank bawaan trigger, jadi masuk ke bawah.
- **Label**: `task_labels` per divisi, nama unik per divisi tanpa membedakan huruf besar dan kecil,
  warna `gray`, `blue`, `green`, `yellow`, `orange`, atau `red` (di web dipetakan ke tone `neutral`,
  `info`, `on_track`, `at_risk`, `late`, dan `danger`). Membuat label mengambil advisory lock per
  divisi (`task_labels:<division>`) sebelum menghitung batas 30. Mengubah label memakai `If-Match`
  pada `version`. Menghapus label menghapus semua tautannya (`ON DELETE CASCADE`) dan audit mencatat
  jumlah task yang terkena. `POST /tasks/{id}/labels` mengganti seluruh daftar label task, tidak
  menaikkan `version` task, dan menolak label dari divisi lain atau tenant lain
  (`422 not_allowed` pada `label_ids`). `Task.labels` dimuat untuk satu halaman task dalam satu query.
- **Filter label**: dengan `sort=board`, query papan memakai `EXISTS` pada `task_label_links`. Urutan
  lain dan `GET /me/tasks` mengambil maksimal 1.001 id task berlabel; lebih dari 1.000 menghasilkan
  `422 label_filter_too_broad`. Kandidat ini diiris dengan hasil pencarian judul bila `q` dikirim.
- **Kolom kustom**: `project_board_columns.position` unik per project dengan constraint `DEFERRABLE
  INITIALLY DEFERRED`, sehingga urutan bisa ditukar dalam satu transaksi. Mengganti kolom mengunci
  baris project dengan `FOR NO KEY UPDATE`; perpindahan kartu memegang `FOR SHARE` pada project yang
  sama, jadi keduanya tidak berjalan bersamaan. `GET /tasks?board_column_id=` mensyaratkan
  `project_id` project yang sama dan `sort=board`; status diambil dari kategori kolom, dan kolom
  pertama sebuah kategori juga memuat kartu dengan `board_column_id` null
  (`COALESCE(board_column_id, <kolom bawaan>) = <kolom>`).
- **Kolom mengikuti status**: trigger `tasks_board_placement_follow_status` (`BEFORE UPDATE OF status,
  project_id`) mengosongkan `board_column_id` bila status berubah tanpa kolom ikut diubah, atau bila
  project berubah. `POST /tasks/{id}/move` dengan `column_id` mengubah status lebih dulu, lalu mengisi
  kolom, dan mencatat `task.column`. Foreign key `(tenant_id, project_id, board_column_id)` dengan
  `ON DELETE SET NULL (board_column_id)` memastikan kolom milik project task yang sama.
- **Arsip**: constraint `tasks_archived_check` mensyaratkan `archived_at` dan `archived_by` terisi atau
  kosong bersamaan, dan hanya untuk status `done` atau `rejected`. Trigger yang sama mengosongkan arsip
  saat status berubah ke status lain. Mengarsipkan task yang sudah diarsipkan, atau memulihkan task
  yang tidak diarsipkan, tidak mengubah apa pun dan tidak mencatat audit. Arsip menaikkan `version`.
  `archived` di `GET /tasks` hanya berlaku dengan `sort=board`.

## Komentar, notifikasi, dan pembaruan langsung

Keputusan lengkapnya ada di [0041](../decisions/0041-pembaruan-langsung-lewat-sse.md),
[0042](../decisions/0042-notifikasi-in-app.md), dan
[0043](../decisions/0043-komentar-follow-dan-mention-task.md). Bagian ini mencatat aturan
implementasi (migrasi `000048`).

- **Tabel**: `task_comments`, `task_comment_revisions`, `task_comment_mentions`, `task_followers`, dan
  `notifications`. Semuanya memakai RLS `ENABLE` dan `FORCE` dengan kebijakan `tenant_isolation`.
- **Komentar**: isi 1 sampai 4.000 karakter setelah dipangkas. Constraint memastikan komentar yang
  dihapus berisi teks kosong dan komentar aktif tidak kosong. `PATCH` memakai `If-Match` pada
  `version` dan menyimpan teks lama ke `task_comment_revisions`. `DELETE` mengosongkan isi, mengisi
  `deleted_at` dan `deleted_by`, serta menghapus revisi dan mention. Menghapus komentar yang sudah
  dihapus tidak mengubah apa pun dan tidak dicatat di audit.
- **Hak**: membaca komentar mengikuti `task.read`. Menulis memakai `task.comment` (tim task, lihat
  0043) dan ikut ditolak untuk project atau KPI yang diarsipkan. Mengedit hanya penulis. Menghapus
  penulis atau admin.
- **Mention**: token `@[user:<uuid>]`, paling banyak 20 per komentar. Setiap orang yang di-mention
  diperiksa dengan `authz.Decide(ActionTaskRead)`. Satu orang tanpa akses membuat seluruh komentar
  ditolak (`422`, `mention_not_allowed`). Kandidat autocomplete memakai aturan yang sama dan dibatasi
  60 baris sebelum disaring, lalu 20 hasil.
- **Follow**: trigger `task_followers_follow_row` pada `tasks`, `task_assignees`, dan
  `task_reviewers` mengikutkan pembuat, PIC, dan reviewer dengan `ON CONFLICT DO NOTHING`, sehingga
  baris yang di-mute (`muted_at`) tidak dihidupkan lagi. Komentar dan mention memakai
  `ON CONFLICT DO UPDATE SET muted_at = NULL`.
- **Notifikasi**: insert memakai `unnest` dan `ON CONFLICT (tenant_id, recipient_id, kind, source_id)
  DO NOTHING`. Job `collab_notify` memuat ulang task, membuang pelaku, menyaring penerima per aturan
  baca, dan menghitung pengikut aktif (paling banyak 500). Inbox dikelompokkan per task dengan
  `GROUP BY` dan `LATERAL` untuk baris terbaru, memakai indeks `(tenant_id, recipient_id,
  created_at DESC, id)`. Hitungan belum dibaca memakai indeks parsial `WHERE read_at IS NULL` dan
  `LIMIT 100`.
- **Pemicu notifikasi**: `tasks.Service.Create` dan `Update` mengirim `pics_added` dan
  `reviewers_added` untuk orang yang baru ditambahkan. `reviews.Service.submitLocked` mengirim
  `review_requested` ke reviewer rute review. `reviews.Service.Decide` mengirim `review_decided` ke
  PIC dan pengaju. Semua lewat `collab.Emit` di transaksi mutasi.
- **Sinyal langsung**: fungsi `palemo_signal_task` dan trigger pada tabel task, komentar, kolom
  papan, notifikasi, dan sesi memanggil `pg_notify('palemo_events', …)`. Payload berisi `k` (jenis),
  `t` (tenant), `d` (divisi), `id`, dan `u` (sampai 32 user terlibat). Trigger `notifications` adalah
  trigger tingkat statement dengan transition table, sehingga satu insert massal menghasilkan satu
  sinyal per penerima.
- **Retensi**: notifikasi dibaca lebih dari 90 hari dan semua notifikasi lebih dari 180 hari dihapus
  oleh job harian `collab_notification_retention`.

## Lampiran task dan bukti realisasi KPI

Keputusan lengkapnya ada di [0044](../decisions/0044-lampiran-task-dan-layanan-berkas.md) dan
[0045](../decisions/0045-bukti-realisasi-kpi.md). Bagian ini mencatat aturan implementasi (migrasi
`000049` sampai `000051`).

- **Tabel**: `stored_files`, `tenant_file_usage`, `task_attachments`, dan `kpi_checkin_evidence`.
  Semuanya memakai RLS `ENABLE` dan `FORCE` dengan kebijakan `tenant_isolation`.
- **Berkas**: `stored_files.id` adalah UUIDv7 dari API dan sekaligus id lampiran atau berkas bukti.
  Kunci objek `files/{tenant_id}/{id}`. Status `pending`, `available`, atau `blocked`. Constraint
  memastikan berkas `blocked` dan `purged_at` selalu disertai `deleted_at`.
- **Validasi**: tipe ditentukan ekstensi lalu dicocokkan dengan signature isi. OOXML diperiksa di
  level kontainer, CSV diperiksa sebagai teks UTF-8 tanpa markup. Gagal validasi menghasilkan `415`
  `file_type_not_allowed`, dan objek yang sudah di-stage dihapus.
- **Kuota**: `ReserveFileQuota` menambah `tenant_file_usage` dengan upsert bersyarat di transaksi
  commit; tidak ada baris berarti kuota habis (`409` `storage_quota_exceeded`). Trigger
  `stored_files_release_usage` mengurangi pemakaian saat `deleted_at` terisi.
- **Lampiran task**: unggah memakai `task.attach` (aturan `task.comment`), ditolak untuk task `done`
  atau `rejected` (`409` `task_closed`) dan untuk project atau KPI yang diarsipkan. Paling banyak 20
  per task lewat `tasks.attachment_count`. Hapus oleh pengunggah selama task terbuka, atau admin
  kapan saja; idempoten.
- **Bukti KPI**: hak tambah dan hapus mengikuti `can_checkin`. Paling banyak 10 per check-in.
  Menghapus check-in menghapus bukti lewat cascade, dan trigger `kpi_checkin_evidence_release_file`
  menandai berkasnya terhapus.
- **Idempotensi**: `CreateTaskAttachment` dan `CreateKpiCheckinEvidenceFile` ada di
  `idempotency.StreamedBodyOperations`. Handler menjalankan commit lewat `idempotency.Deferred` dengan
  SHA-256 isi sebagai bagian fingerprint.
- **Notifikasi dan sinyal**: unggahan lampiran mengirim `attachment_added` ke pengikut selain pelaku.
  Trigger `task_attachments_signal_change` memanggil `palemo_signal_task_row('attachment')` dan hub
  mengirim event SSE `task.attachments`.
- **Job**: `stored_file_scan` (hanya bila `PALEMO_UPLOAD_CLAMD_ADDR` diisi), `stored_file_purge`
  (objek berkas terhapus lebih dari 1 jam; lampiran task terhapus lebih dari 24 jam), dan
  `stored_file_orphan_cleanup` (objek `files/` lebih dari 2 jam tanpa baris). Semuanya berjalan per
  tenant.

## Tenggat dan tugas berulang

Keputusan lengkapnya ada di [0046](../decisions/0046-tenggat-dan-tugas-berulang.md). Bagian ini
mencatat aturan implementasi (migrasi `000053`).

- **Tabel**: `recurring_series` dengan RLS `ENABLE` dan `FORCE`. Kolom `tasks.recurring_series_id` dan
  `tasks.occurrence_date` terisi atau kosong bersamaan (`tasks_occurrence_check`), dengan unique index
  parsial `tasks_series_occurrence_uidx`.
- **Aturan tanggal**: fungsi murni `tasks.Rule` (`Due` untuk kejadian terakhir yang jatuh tempo,
  `Next` untuk kejadian berikutnya) bekerja pada tanggal kalender tanpa jam. Hari ini dihitung dengan
  `tasks.LocalDate(now, Tenant.timezone)`.
- **Kejadian**: `tasks.Service.createOccurrence` mengunci seri (`FOR UPDATE`), memeriksa induk lewat
  `RecurringParentState`, menyaring PIC dengan `TaskUsersInDivision` dan reviewer dengan
  `ProjectAssignableUsers`, lalu memakai `CreateOccurrenceTask` dengan `ON CONFLICT DO NOTHING`.
  `review_required` task = `review_required` seri atau kewajiban review dari induk.
- **Job**: `recurring_tick` (periodik 15 menit, unik per periode), `recurring_occurrence` (unik per
  argumen), dan `collab_due_soon` (unik per tenant dan tanggal). Ketiganya dicoba paling banyak 5 kali.
  `recurring_tick` memasukkan job lain dengan `InsertManyTx` di transaksi tenant yang sama.
- **Notifikasi tenggat**: `InsertDueSoonNotifications` memakai indeks parsial `tasks_due_open_idx`
  `(tenant_id, due_date, id)` untuk task terbuka yang belum dihapus.
- **Penanda di task**: `TaskDetail.recurrence` dibaca dengan query terpisah `TaskRecurrence`, sehingga
  baris daftar task tidak berubah.

## Digest tim, feedback realisasi, bukti wajib, dan pengikut

Keputusan lengkapnya ada di [0047](../decisions/0047-digest-feedback-bukti-wajib-dan-pengikut.md).
Bagian ini mencatat aturan implementasi (migrasi `000054`).

- **Tabel**: `kpi_checkin_feedback` dengan RLS `ENABLE` dan `FORCE`, `GRANT SELECT, INSERT` saja
  untuk `palemo_app`, dan cascade dari `kpi_checkins`. Kolom baru `kpis.evidence_required`,
  `task_followers.added_by`, serta kolom subjek dan digest di `notifications`.
- **Subjek notifikasi**: `subject_id` adalah kolom generated. Grup Inbox, hitungan belum dibaca, dan
  tandai dibaca memakai `(tenant_id, recipient_id, subject_id)`. `collab.resolveSubjects` memeriksa
  subjek per jenis dalam satu query per jenis, tanpa query per baris.
- **Digest**: `InsertTeamDigestNotifications` menghitung task terlambat per divisi sekali (CTE
  `overdue`), lalu review menunggu per penerima dengan aturan pool reviewer (`division_supervisors`,
  `managers`, `assigned_reviewers`, `task_reviewers`). Job `collab_team_digest` unik per tenant dan
  tanggal dan dimasukkan oleh `recurring_tick` setelah `collab.DigestLocalHour` (07.00).
- **Feedback**: `objectives.Service.AddFeedback` mengunci baris realisasi, memeriksa
  `kpi.feedback`, batas 50, lalu menulis feedback, audit, dan event `kpi_feedback` di transaksi yang
  sama. Penerima notifikasi adalah PIC KPI dari `CollabKpiPicIDs` tanpa pelaku.
- **Bukti wajib**: `requireEvidence` menghitung bukti hidup (`CountKpiCheckinEvidenceLive`) setelah
  mutasi di transaksi yang sama: upsert setelah `addDrafts`, `PATCH` realisasi, dan hapus bukti.
  Unggahan `kpi_evidence` yang belum dipakai dikunci dengan `LockClaimableKpiEvidenceFiles` saat
  diklaim dan dilepas oleh `stored_file_purge` setelah `files.UnclaimedUploadGrace` (24 jam), memakai
  indeks parsial `stored_files_kpi_evidence_live_idx`. `CreateKpiEvidenceUpload` ada di
  `idempotency.StreamedBodyOperations` dan memakai batas laju unggahan.
- **Pengikut**: `AddTaskFollower` adalah upsert yang mempertahankan alasan `manual` dan mengisi
  `added_by` untuk alasan `added`; constraint memastikan `added_by` hanya terisi untuk `added`.
  `RemoveTaskFollower` mengisi `muted_at`. Daftar pengikut paling banyak 200 user aktif, disaring
  dengan `readersAmong`.
- **Status**: `collab.EmitStatusChanged` dipanggil dari `tasks.Service.UpdateTask`, pemindahan papan,
  pengajuan review, dan keputusan review; tidak melakukan apa pun bila status tidak berubah.
  Penerimanya diambil dari indeks parsial `task_followers_explicit_idx`.

## Batas impor dan dokumen knowledge

Angka batasnya ada di [Siapkan editor Wordcraft](../how-to/wordcraft-editor.md). Bagian ini mencatat alasannya.

- **Impor KPI**: workbook di-parse oleh `kpiimport.Preparse` sebelum transaksi idempotency dibuka,
  sehingga tidak ada koneksi pool yang dipegang selama parsing. Parser adalah pembaca XML streaming:
  formula tidak dievaluasi (nilai cache dipakai), makro dan bagian lain diabaikan, sel di kanan
  kolom 40 tidak pernah dimuat, dan total byte sel yang disimpan dibatasi (`maxKeptBytes`, 16 MiB).
- **Validasi `.docx` sengaja longgar**: `docx.Inspect` hanya menolak body kosong, body non-ZIP,
  jumlah entri di atas `MaxEntries`, ukuran tak terkompresi (per entri, total yang dideklarasikan,
  atau hasil dekompresi nyata) di atas `MaxUncompressed`, bagian XML yang gagal didekompresi, dan
  DTD atau entity di bagian XML mana pun. Makro disimpan tetapi tidak pernah dijalankan, dan bagian
  yang tidak dikenal diterima. Ekstraksi tidak pernah menolak dokumen: bila gagal, dokumen disimpan
  dengan status `failed`.
- **Ekstraksi `.docx`** membebankan setiap byte hasil dekompresi ke anggaran (`budgetReader`),
  berjalan secara streaming, mengabaikan bagian struktural di atas 8 MiB, dan membatasi kedalaman
  elemen (`maxDepth`) serta tumpukan complex field yang terbuka (`maxFields`). Memori tidak
  bertambah seiring jumlah elemen XML.
- **Unggahan knowledge**: satu unggahan per user, paling banyak `uploadTransfers` body diterima
  bersamaan, dan paling banyak `uploadSlots` body divalidasi atau ditulis bersamaan. Slot baru
  diambil setelah body diterima penuh, sehingga klien lambat tidak menahannya.
- **Unduhan knowledge**: kolom `content` dokumen memakai `STORAGE EXTERNAL`, sehingga setiap
  potongan `substring` hanya membaca chunk TOAST yang diperlukan. Setiap potongan (`documentChunk`)
  dibaca di transaksi pendeknya sendiri, dipin ke digest dokumen terkini, dan tidak memakai slot.
