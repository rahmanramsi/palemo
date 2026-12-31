# Aturan domain

Halaman ini menjelaskan aturan domain Palemo yang tidak terlihat dari kontrak API: kapan KPI
jatuh tempo, task mana yang dianggap terbuka, siapa yang bisa membaca draf knowledge, dan mengapa
impor serta dokumen knowledge dibatasi.

Keputusan yang membentuk domain dicatat sebagai ADR:

| Topik | ADR |
|---|---|
| Struktur divisi, misi, objective, KPI, project, dan task; bobot dan sumber realisasi KPI | [0016](../decisions/0016-struktur-kerja-divisi-objective-kpi-task.md) |
| Aturan terlambat (`risk`: `on_track` atau `late`; hanya `late` yang tampil) | [0021](../decisions/0021-satu-aturan-risiko-bawaan.md), [0071](../decisions/0071-tanpa-tanda-berisiko.md) |
| Supervisor, manager, review per task, dan urutan reviewer | [0022](../decisions/0022-supervisor-per-divisi-manager-global-review-per-task.md) |
| Siapa yang boleh membuat dan mengubah objective, KPI, project, dan task | [0023](../decisions/0023-hak-akses-struktur-kerja.md) |
| Banyak PIC dan reviewer per task | [0024](../decisions/0024-banyak-pic-dan-reviewer-task.md) |
| Visibilitas baca per divisi | [0018](../decisions/0018-pengerasan-api.md) |
| Review opsional, transisi status di papan, dan urutan kartu | [0037](../decisions/0037-review-opsional-dan-urutan-papan-task.md) |
| Papan task bebas, penarikan review, tanpa status `revision`, dan aturan hitung progres | [0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md) |
| Tujuh status task, task terbuka, dan progres tanpa task Ditolak | [0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md) |
| Nomor task dan prefix divisi | [0054](../decisions/0054-nomor-task-dan-prefix-divisi.md) |
| Sub-task menggantikan checklist; hitungan hanya task induk | [0055](../decisions/0055-sub-task-menggantikan-checklist.md) |
| Kotak masuk: tab, arsip, aksi massal, filter, dan batas | [0051](../decisions/0051-blok-work-dan-kotak-masuk.md) |
| Sematkan, tunda, berhenti ikuti, dan urungkan | [0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md) |
| Siapa yang boleh mengubah task | [0059](../decisions/0059-anggota-divisi-boleh-mengubah-task.md) |
| Mengubah task langsung, promosi PIC, dan urungkan pindah proyek atau KPI | [0060](../decisions/0060-ubah-task-langsung-dan-review-di-detail-task.md) |
| Mengurungkan keputusan review | [0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md) |
| Sematan dokumen | [0086](../decisions/0086-rel-dan-ruang.md) |
| Pohon tujuan lintas divisi | [0088](../decisions/0088-ruang-strategi.md) |
| Kelompok pribadi di Ditugaskan ke saya | [0089](../decisions/0089-kelompok-pribadi-tugas.md) |
| Timeline proyek | [0090](../decisions/0090-timeline-proyek.md) |

Urutan lock untuk penulisan yang menyentuh banyak baris ada di
[Konkurensi dan urutan lock](concurrency-and-locks.md).

## Aturan yang terkait implementasi

- **Jendela check-in KPI** (`kpiperiod`): periode jatuh tempo selama 7 hari terakhir periode
  (`DueWindowDays`) dan 6 hari setelah periode berakhir. Periode terlambat mulai hari ke-7 setelah
  akhir periode (`OverdueAfterDays`). Penanda terlambat berhenti 31 hari setelah 31 Desember tahun
  objective (`OverdueGraceDays`). `MissingCount` tetap menghitung periode selesai tanpa check-in
  sejak `TrackedFrom`, yaitu awal periode tempat KPI dibuat. `ToFill` (`Kpi.periods_to_fill` di API)
  memuat periode yang perlu diisi sekarang, tertua dulu, dan kosong di luar jendela itu.
- **Penutupan tahun untuk realisasi** (`kpiperiod.OpenForActuals`): periode terakhir tahun objective
  (Desember, triwulan IV, tahunan) boleh diisi, dikoreksi, dan dihapus realisasi serta buktinya sampai 6 hari
  setelah 31 Desember (`LastPeriodGraceDays`), yaitu 6 Januari di zona waktu organisasi. Setelah itu, dan
  untuk periode lain sejak 1 Januari, hanya admin (`403 objective_year_closed`). Aturan yang sama menentukan
  `periods_to_fill`, `can_checkin` pada KPI dan periode, serta jalur tulis. Objective, KPI, target, dan umpan
  balik tetap tertutup sejak 1 Januari ([0066](../decisions/0066-kpi-saya-sebagai-lembar-isian.md)).
- **Nilai akhir divisi** (`progress.DivisionScore`, [0067](../decisions/0067-nilai-akhir-divisi-dengan-proyek.md)):
  rata-rata objective + 20 × proyek tepat waktu ÷ proyek yang dihitung, kosong bila belum ada objective
  yang terukur. `ProjectOutcomeOf` menentukan proyek mana yang dihitung. Dua aturan tentang tenggat yang
  diundur ada di `progress/division.go` dan cermin SQL-nya: tahun yang dipakai (`CountsAs`) dan koreksi di
  hari yang sama (`FinishPassed`). Trigger `projects_track_finish_date` menyimpan tenggat yang terlewat, jadi
  aturan berlaku untuk setiap jalur tulis. "Proyek terlambat" di kolom Terlambat (Kinerja) memakai risiko proyek yang
  sama dengan daftar Proyek, bukan aturan nilai akhir: proyek lewat tenggat yang semua task-nya selesai tidak
  muncul di sana sampai diselesaikan, tetapi nilai akhir sudah menghitungnya terlambat.
- **Nilai akhir per orang** (`progress.PersonScore`, [0075](../decisions/0075-nilai-akhir-per-orang.md)): rata-rata
  capaian KPI dinilai yang PIC-nya orang itu, masing-masing 0 sampai 100%, + 5 per proyek tepat waktu, paling
  banyak 20. Proyek dihitung bila orang itu PIC minimal satu task atau sub-task selesai di dalamnya; yang menunggu
  persetujuan, ditolak, atau berada di bawah task yang ditolak tidak dihitung. Progres dan hitungan lain tetap hanya
  memakai task induk. Selama tahun berjalan KPI yang belum terukur tidak ikut; saat ditetapkan dan setelah 6 Januari
  KPI tanpa realisasi bernilai 0. Tanpa KPI dinilai, nilainya kosong dan tidak bisa ditetapkan.
- **Periode kosong di nilai orang** (`internal/personalscore/periods.go`): hanya untuk agregasi `average` dan
  `latest`, dan hanya periode yang sudah ditutup untuk pengisian sejak KPI dipantau (`kpiperiod.TrackedFrom`).
  - Yang bernilai 0 adalah sumbangan capaiannya, bukan realisasinya. Jadi periode kosong tidak pernah menaikkan
    nilai, juga untuk KPI yang lebih kecil lebih baik atau yang punya nilai awal.
  - `average`: capaian × periode terisi ÷ (periode terisi + periode kosong), lalu dibatasi 0 sampai 100%.
  - `latest`: 0 bila periode terakhir kosong. Periode terbuka yang sudah diisi tetap menjadi nilai terakhir.
  - Saat ditetapkan, periode kosong yang sudah berakhir bernilai 0 walaupun pengisiannya masih terbuka. Periode yang
    masih berjalan (Desember, kuartal 4, atau tahun itu) diabaikan; bila sudah diisi, isinya dihitung. Dialognya
    menyebut jumlah periode yang bernilai 0. KPI tanpa realisasi sama sekali tetap bernilai 0.
  - Capaian di halaman KPI, grafik, dan nilai akhir divisi tidak berubah.
- **PIC yang dikeluarkan dari divisi** (`org.ReleaseMember`): KPI yang PIC-nya orang itu saat dikeluarkan dicatat di
  `kpi_former_pics` dan tetap dihitung di nilainya, di semua tahun, dengan realisasi terbaru. Di luar nilai ia bukan
  PIC lagi. Ia tetap di daftar **Orang** divisi itu untuk tahun KPI-nya, dan supervisor divisi itu bisa membuka dan
  memeriksa nilainya. Bila ia menjadi PIC lagi catatannya dihapus, jadi KPI tidak dihitung dua kali dan pergantian PIC
  sesudahnya berlaku seperti biasa.
- **Poin proyek setelah dikeluarkan dari divisi**: task dan sub-task proyek yang sudah selesai saat itu dicatat di
  `task_former_assignees`. Syarat selesainya sama dengan poin proyek (`task_earns_project_points`) dan dinilai ulang
  setiap kali: task yang dibuka lagi, ditolak, dihapus, atau proyek yang terlambat tidak memberi poin. Daftar **Orang**,
  akses supervisor, dan kembalinya orang itu berlaku sama seperti PIC KPI yang dikeluarkan, untuk tahun tenggat
  proyeknya. Setiap proyek dihitung sekali.
- **Hanya mengeluarkan orang dari divisi** yang melepas KPI dan task. Menonaktifkan user, perubahan akses dari Ecopa,
  dan mengarsipkan divisi tidak mengubah PIC.
- **Menetapkan nilai** (`internal/personalscore`): mulai 1 Desember tahun itu. Klien mengirim sidik
  `if_set.calculation` dari angka yang dilihat; bila datanya sudah berubah jawabannya `409 personal_score_changed`.
  Nilai yang ditetapkan disimpan utuh dengan rinciannya, jadi perubahan data, PIC, atau keanggotaan sesudahnya tidak
  mengubahnya. Membukanya memerlukan alasan. Tidak ada yang memeriksa atau membuka nilainya sendiri. Menetapkan nilai
  sendiri hanya boleh bagi satu-satunya admin atau manager aktif di organisasi. Ini diperiksa di transaksi yang sama
  setelah mengunci perubahan peran, diperiksa lagi oleh trigger database, dan ditandai `self_set` di halaman dan audit.
- **Catatan supervisor** di nilai dibaca oleh orang itu sendiri (dengan nama dan tanggal), supervisor divisi itu,
  manager, dan admin.
- **Capaian per bulan** di Kinerja divisi (`internal/dashboard/months.go`): dihitung dari satu query realisasi. Nilai
  periode masuk di bulan akhir periodenya. Bulan terakhir yang terukur sama dengan capaian KPI halaman itu. Garis
  ekspektasi memuat KPI yang sama. KPI yang dihitung dari task tidak punya riwayat bulanan yang bisa dipercaya
  (task bisa dibuka lagi), jadi hanya masuk di bulan terakhir, dan jumlahnya disebut di bawah grafik.
- **Mengisi tanpa menimpa**: `POST /kpis/{kpi_id}/checkins` dengan `create_only` menolak periode yang
  sudah punya check-in dengan `409 checkin_exists`. Tanpa `create_only`, nilainya diganti.
- **Tanggal kalender** di `kpiperiod` adalah `time.Time` pukul 00:00 UTC. "Hari ini" adalah tanggal
  di zona waktu organisasi (`kpiperiod.Today`).
- **Cermin SQL**: aturan progres dan periode punya pasangan fungsi SQL. Ubah keduanya bersamaan;
  lihat [Konvensi database](../reference/db-conventions.md).
- **Keterbacaan knowledge di bukti KPI**: `internal/knowledgeref` menilai di SQL
  (`knowledge_refs.sql`) apakah pemanggil boleh membaca knowledge yang menjadi bukti realisasi, dengan
  aturan yang sama dengan `GET /knowledge/{id}` (`ActionKnowledgeRead`).
  `TestKnowledgeReadRuleParityWithEvidence` menjaga kesamaannya. Knowledge tidak bisa ditautkan ke
  task, KPI, objective, atau project ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#tautan-knowledge)).
- **Pekerjaan terbuka**: task berstatus `todo`, `in_progress`, atau `review` yang
  tidak berada di project berstatus selain `active`. Definisi ini diganti oleh
  [Task terbuka dan progres](#task-terbuka-dan-progres) ([0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md)); kalimat berikut mencatat
  implementasi sebelum perubahan itu. Aturan ini dipakai `GET /me/tasks`,
  `GET /tasks?overdue=true|open=true`, `DashboardOverdueTasks`, dan `DashboardWorkload`. Task tetap
  disimpan dengan statusnya, sehingga membuka kembali project mengembalikannya ke daftar terbuka.
  `GET /me/tasks?state=closed` memuat task `done` dan `rejected` milik pemanggil, urut `updated_at`
  terbaru (indeks `tasks_assignee_closed_idx`).
- **Aktivitas user di audit**: `GET /audit?user_id=` (admin) memuat event dengan entitas user
  itu atau aktor user itu, tenant-scoped, tanpa menambah nama atau email ke item audit.
- **Draf knowledge dan sesi editor** (migrasi `000039`): knowledge berstatus `draft` hanya terbaca
  oleh pembuatnya. RLS tetap hanya tenant, jadi aturan ini ditegakkan di authz Go
  (`knowledge.PrivateDraft`) dan di setiap query baca, termasuk `knowledge_refs.sql`, dengan
  `NOT (status = 'draft' AND author_id <> user)`. Simpan otomatis menulis working copy
  (`PUT …/document` tanpa versi baru, objek `tenants/<t>/knowledge/<item>/working/<id>`). Versi
  dibuat saat `POST /knowledge/{id}/close`, setelah 30 menit tanpa aktivitas, saat orang lain mulai menyimpan
  ([0094](../decisions/0094-komentar-pembaca-dan-versi-saat-penulis-berganti.md)), atau lewat
  `POST /knowledge/{id}/document/versions` (versi bernama, idempotent). `close` menghapus draf
  kosong milik pemanggil, yaitu draf tanpa isi dan tanpa dokumen tersimpan. Knowledge tidak punya arsip; penghapusan memakai `DELETE` dengan
  `If-Match`.
- **Komentar dokumen knowledge** disimpan di `knowledge_document_comments` per item, bukan di dalam
  dokumen atau per versi. Teks yang dikomentari membawa `group_id`, dan versi mencatat grup yang ada di
  isinya (`comment_group_ids`). Komentar yang grupnya tidak ada di isi yang ditampilkan tetap ada dengan
  `detached: true`. Batasnya 500 komentar per item dan 500 karakter per komentar. Setiap impor Word
  menambahkan komentar file itu dengan nama penulis dari Word (`author_name`); pemulihan versi tidak
  menggandakannya. Unduhan Word memuat komentar; komentar yang teksnya sudah tidak ada ditulis di
  paragraf pertama. `knowledge_items.open_comment_count` didenormalisasi, sehingga daftar tidak butuh
  join tambahan. `GET /knowledge/{id}/comments` memakai aturan baca yang sama dengan
  `GET /knowledge/{id}` (draf hanya untuk pembuatnya).
- **Menulis komentar knowledge** (`ActionKnowledgeComment`): semua yang boleh membaca dokumen terbit. Komentar pembaca
  membawa `passage`, bukan tanda di isi, sehingga `version` dan `ETag` dokumen tetap. Hak mengubah, menghapus, dan
  menyelesaikan ada di [0094](../decisions/0094-komentar-pembaca-dan-versi-saat-penulis-berganti.md#komentar-pembaca).
- **Tipe entitas audit**: event knowledge dicatat dengan tipe entitas `knowledge` sebelum
  11 Desember 2026 dan `knowledge_item` sesudahnya. Baris audit bersifat append-only, jadi `auditview`
  memetakan baris lama ke nilai enum baru (`preEnumEntityTypesOfAppendOnlyRows`).

## Siapa yang boleh mengubah task

Keputusan lengkapnya ada di [0059](../decisions/0059-anggota-divisi-boleh-mengubah-task.md). Server
memutuskan; web hanya mengikuti `TaskPermissions` di respons. "Anggota divisi" berarti punya role apa pun
di divisi task, termasuk supervisor.

| Field `TaskPermissions` | Yang boleh | Bernilai false bila |
|---|---|---|
| `can_edit` | Anggota divisi, manager, admin: judul, deskripsi, PIC, tanggal, prioritas, KPI, dan project | Status `review`, `done`, atau `rejected`, atau project tertutup |
| `can_change_context` | Sama dengan `can_edit` | Juga untuk sub-task, KPI yang sudah tidak ada, dan KPI objective tahun lalu (kecuali admin) |
| `can_set_reviewers` | Anggota divisi termasuk PIC, manager, admin | Status `done` atau `rejected`, atau project tertutup. Tetap true saat `review`. |
| `can_move`, `can_submit` | Task terbuka: anggota divisi, manager, admin. Task `done` atau `rejected`: PIC, pembuat, tim task, supervisor divisi, manager, admin | Project tertutup; `can_submit` juga saat `review` |
| `can_label` | PIC, pembuat, tim task, supervisor divisi, manager, admin | Project tertutup |
| `can_archive` | Sama dengan `can_label` | Task tidak ditutup dan tidak diarsip, atau project tertutup |
| `can_set_parent` | Pembuat, supervisor divisi, manager, admin | Isi task terkunci, atau task punya sub-task |
| `can_change_review_required` | Menyalakan: seperti `ActionTaskUpdate`. Mematikan: lihat [Review opsional dan papan task](#review-opsional-dan-papan-task) | Isi task terkunci |

"Tim task" adalah anggota dan pembuat project untuk task project, dan anggota divisi untuk task KPI dan
task lepas. `can_change_review_required` tepat hanya di detail task; baris daftar tidak tahu siapa yang
menyalakan tanda.

- **PIC lewat `assignee_id`**: memilih PIC pendukung menjadikannya PIC utama, dan PIC utama lama menjadi
  PIC pendukung pertama. Orang lain mengganti PIC utama; PIC pendukung tetap. `null` melepas semua PIC.
  Timer PIC yang dilepas berhenti; timer PIC yang menjadi pendukung tetap berjalan.
- **Reviewer**: PIC boleh memilih reviewer, tetapi tidak boleh menjadi reviewer task itu
  (`422 reviewer_is_pic`). Tidak ada yang boleh menambahkan dirinya sendiri, apa pun rolenya
  (`422 reviewer_is_self`); yang sudah tersimpan sebagai reviewer boleh tetap ada di daftar. Aturan ini
  berlaku saat membuat dan mengubah task, sub-task, dan seri berulang. Reviewer bawaan, reviewer project,
  dan reviewer objective tidak terpengaruh.
- **KPI**: `PATCH` memeriksa `ActionTaskLinkKpi` untuk KPI lama dan baru. Membuat task, sub-task, atau seri
  berulang di bawah KPI memakai aksi yang sama: anggota divisi, manager, dan admin
  (`KpiPermissions.can_create_tasks`). Menghapus task di bawah KPI memakai `ActionTaskDelete`: pembuat,
  supervisor divisi, manager, dan admin. Untuk KPI objective tahun lalu, semuanya hanya untuk admin
  (`403 objective_year_closed`). Target KPI tetap memakai `ActionKpiWrite`, dan realisasinya
  `ActionKpiUpdateActual`.
- **KPI yang diukur dari task**: task induk yang dibuat atau dihapus anggota ikut dihitung. `tasks_done`
  naik dengan setiap task selesai; `tasks_done_percent` turun saat task yang belum selesai ditambahkan dan
  naik saat task itu dihapus.
- **Yang tidak ikut longgar**: menghapus task, mengatur seri berulang, komentar, lampiran,
  pengikut, dan timer (disembunyikan di web).

## Urungkan pindah proyek atau KPI

Pindah project atau KPI tidak mengubah `review_required` maupun `review_required_by`
([0062](../decisions/0062-perlu-review-hanya-di-task.md)). Pindah melepas task dari kolom kustomnya, jadi
urungkan memakai
`PATCH /tasks/{id}` dengan `undo_context_change: true` serta `project_id` dan `kpi_id` sebelumnya
(`internal/tasks/undo_context.go`).

- **Diterima hanya bila** perubahan terakhir task (`task.update` di audit) dibuat orang yang sama,
  menghasilkan versi saat ini, dan nilai yang dikirim adalah nilai sebelum perubahan itu. Selain itu
  `412 version_mismatch`. Server tidak memberi batas waktu.
- **Yang dipulihkan**: project, KPI, dan kolom papan bila kolom
  itu masih ada dan cocok dengan status task.
- **Sub-task** ikut kembali. Kolom papan lamanya dipulihkan bila sub-task itu belum berubah sejak pindah.
- **Tidak bisa digabung** dengan `review_required` atau `parent_task_id` (`422`). Di sub-task ditolak
  dengan `422 subtask_context_locked`.
- **Audit**: perubahan dan urungkan sama-sama `task.update`, di task dan setiap sub-task. Bila project
  atau KPI berubah, barisnya juga memuat `board_column_id`, yang disembunyikan dari Aktivitas dan tampil di
  Log audit. Baris lama juga memuat `review_required_by` dan `review_required_by_parent`.

## Urungkan pindah ke Selesai

Anggota divisi di luar tim project bisa memindahkan task terbuka ke Selesai, tetapi tidak bisa membuka
task yang sudah ditutup. Untuk mengurungkan perpindahannya sendiri ia memakai `POST /tasks/{id}/move`
dengan `undo_move: true` dan status sebelumnya (`reviews.requireOwnMoveToDone`).

- **Diterima hanya bila** perpindahan ke `done` itu dibuat orang yang sama, menghasilkan versi saat ini,
  status tujuannya adalah status sebelum perpindahan, tidak ada event audit task lain sesudahnya
  (termasuk label dan urutan kartu), dan tidak ada review yang diputuskan sejak itu. Selain itu
  `412 version_mismatch`. Server tidak memberi batas waktu.
- **Aturan lain tetap berlaku**: hak memindahkan task terbuka, `409 project_closed`, dan
  `403 objective_year_closed`.
- **Review** yang dibuka oleh perpindahan itu ditarik, dan task tetap wajib review.
- **Web** hanya mengirim `undo_move` bila `can_move` di respons perpindahan bernilai false.

## Urungkan keputusan review

`POST /reviews/{id}/decision/undo` mengembalikan keputusan ke antrean
(`internal/reviews/undo.go`, [0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)).

- **Diterima hanya bila** pemanggil membuat keputusan itu dan masih boleh memutuskan review-nya, keputusan
  paling lama 60 detik yang lalu menurut server (`422 undo_expired`), dan task belum berubah sejak itu
  (`412 version_mismatch`). Project harus terbuka, dan untuk persetujuan tahun objective-nya juga.
- **Yang dipulihkan**: review menjadi `pending` tanpa pemutus, waktu, dan catatan keputusan. Status task,
  waktu selesai, penanda revisi, kolom dan urutan papan, serta arsipnya kembali seperti sebelum keputusan.
  Versi task bertambah satu. Posisi yang sudah diatur orang lain tidak ditimpa.
- **Notifikasi** keputusan itu dihapus. Timer yang berhenti karena keputusan tidak dijalankan lagi.
- **Audit**: `review.undo_decision` dan `task.undo_review_decision`. Event keputusan semula tetap ada.

## Urungkan hapus task

`POST /tasks/{id}/restore` memulihkan task yang baru dihapus (`internal/tasks/restore.go`,
[0084](../decisions/0084-urungkan-hapus-tugas.md)).

- **Diterima hanya bila** pemanggil yang menghapus task itu dan masih boleh menghapusnya (`403`), penghapusannya
  paling lama 60 detik yang lalu menurut server (`422 undo_expired`), dan task belum berubah sejak itu
  (`412 version_mismatch`). Task yang tidak terhapus mendapat `409 invalid_status_transition`.
- **Tempatnya harus masih ada**: induk, project, atau KPI yang sudah dihapus menghasilkan `409 task_parent_deleted`,
  dengan `errors[0].field` berisi `parent_task_id`, `project_id`, atau `kpi_id`. Project yang sudah ditutup menghasilkan
  `409 project_closed`.
- **Sub-task** yang dilepas oleh penghapusan itu terhubung lagi bila belum punya induk lain dan masih di KPI dan project
  yang sama. Perubahan lain padanya dipertahankan. Sub-task yang sudah dihapus lebih dulu tetap terhapus.
- **Pin** disembunyikan sejak task dihapus dan barisnya dibersihkan setelah 2 menit. **Berkas lampiran** baru
  dibersihkan setelah 24 jam. **Timer** yang berhenti tidak dijalankan lagi.
- **Notifikasi** tampil lagi. Notifikasi dan pengingat tenggat yang jatuh saat task terhapus tidak dikirim.
- **Audit**: `task.delete`, `task.restore`, dan `task.parent` untuk setiap sub-task yang terhubung lagi.

## Rentang tanggal di daftar task

`GET /tasks` dengan `range_from` dan `range_to` mengisi **Kalender** ([0083](../decisions/0083-kalender-tugas.md)).

- **Hasil**: task terbuka yang tidak diarsip, di luar project tertutup, dan punya tenggat, dengan rentang mulai sampai
  tenggat yang bersinggungan. Task tanpa tanggal mulai dihitung di tenggatnya.
- **Batas**: keduanya wajib bersama, inklusif, paling banyak 42 hari. Urut tenggat lalu id, 100 per halaman;
  `next_cursor` berarti masih ada.
- **Sub-task** hanya ikut dengan `include_subtasks=true` dan `assignee_id` pemanggil sendiri. Selain itu
  `400 invalid_parameter`.

## Kelompok pribadi di Ditugaskan ke saya

`GET /me/assigned-tasks` dan `PUT /me/assigned-tasks/{task_id}/place` menyimpan rencana kerja pribadi
([0089](../decisions/0089-kelompok-pribadi-tugas.md), migrasi `000097`, `internal/tasks/my_places.go`).

- **Isi**: task dan sub-task terbuka yang PIC-nya pemanggil, tidak diarsip, dan di luar project tertutup, untuk satu
  divisi. Kelompoknya `new`, `today`, `next_week`, dan `later`.
- **Tanpa catatan** berarti `new` dengan versi 1, task terbaru di atas. Baris di `my_task_places` baru dibuat saat task
  dipindah.
- **Pribadi**: tidak ada endpoint yang membaca kelompok orang lain. Pemindahan tidak diaudit, tidak mengirim sinyal, dan
  tidak memberi notifikasi. Hanya operasi ini yang mengirim `my_place`.
- **Tidak mengubah task**: status, tanggal, versi, dan urutan papan tetap.
- **Berhenti menjadi PIC**: trigger `task_assignees_end_my_place` menghapus tempatnya. Trigger berjalan di akhir
  transaksi, jadi mengganti daftar PIC tanpa mengeluarkan orang itu tidak menghapusnya.
- **Urungkan** mengembalikan satu pemindahan terakhir. Bila kelompok dinomori ulang karena jarak antartugas habis,
  pemindahan lain di kelompok itu tidak bisa diurungkan lagi (`422 undo_expired`).

## Timeline proyek

`GET /projects/{project_id}/timeline` mengisi [Timeline](../design/screen-patterns.md#timeline-proyek)
([0090](../decisions/0090-timeline-proyek.md)).

- **Hasil**: task yang punya tenggat dan bersinggungan dengan `from` sampai `to`, semua status. Task tanpa tanggal
  mulai dihitung di tenggatnya. Arsip dan sub-task tidak ikut.
- **Baris** tetap: `groups` memuat jumlah semua task bertenggat di kelompok, apa pun rentangnya, dan `rows` memuat
  urutannya menurut papan. Mengubah tanggal tidak memindahkan baris.
- **Beberapa PIC**: dengan `group_by=assignee`, task punya satu baris per PIC.
- **Batas**: 400 hari dan 100 task per halaman.
- **Tanpa tenggat** dibaca lewat `GET /tasks` dengan `due=none`.
- **Project tertutup** tetap bisa dibaca. Perubahannya ditolak seperti di tempat lain.

## Pohon tujuan

`GET /goals/tree` mengisi **Tujuan divisi** dan **Peta** ([0088](../decisions/0088-ruang-strategi.md)).

- **Hak**: dengan `division_id`, siapa pun yang boleh membaca divisi itu. Tanpa `division_id`, hanya manager dan admin
  (`403` untuk yang lain), dan hanya divisi aktif.
- **Batas** per jawaban: 500 divisi, 500 objective, dan 1.000 KPI. Divisi yang tidak muat bernilai `loaded: false` dengan jumlahnya,
  lalu dibaca dengan `division_id`. Satu divisi yang melewati batas bernilai `truncated: true`; lanjutannya lewat
  `GET /objectives`.
- **`achievement`** adalah rata-rata capaian objective tahun itu, kosong bila belum ada yang terukur atau objective-nya
  tidak lengkap di jawaban. Nilai ini bukan nilai akhir divisi.

## Sub-task saat induk pindah

- Project dan KPI semua sub-task mengikuti induk, apa pun statusnya.
- Setelan review setiap sub-task tidak berubah.
- Review `pending` milik sub-task dirutekan ulang (audit `review.reroute`).

## Review opsional dan papan task

Keputusan lengkapnya ada di [0037](../decisions/0037-review-opsional-dan-urutan-papan-task.md).
Bagian ini mencatat aturan implementasi (migrasi `000043`).

- **Review wajib**: hanya `tasks.review_required` yang menentukan. Project dan objective tidak punya
  setelan ini, dan pindah project atau KPI tidak mengubahnya
  ([0062](../decisions/0062-perlu-review-hanya-di-task.md), migrasi `000086`).
- **Mengubah tanda task**: menyalakan butuh `ActionTaskUpdate`. Mematikan butuh
  `ActionTaskTurnOffReview` (pembuat, supervisor divisi, manager, atau admin; tidak pernah PIC task itu,
  termasuk yang menjadi PIC di permintaan yang sama), atau pemanggil sama dengan
  `tasks.review_required_by`. Pembuat yang pernah menjadi PIC sejak review diwajibkan juga ditolak
  (`TaskCallerWasPicSinceReviewRequired`, dibaca dari audit `task.update`).
  `TaskPermissions.can_change_review_required` mencerminkan aturan ini.
- **Transisi lewat `POST /tasks/{id}/move`**: diganti oleh
  [Papan task bebas dan review](#papan-task-bebas-dan-review).
- **Siapa yang boleh memindahkan** (`ActionTaskMove`, untuk status dan urutan): lihat
  [Siapa yang boleh mengubah task](#siapa-yang-boleh-mengubah-task). Anggota divisi yang tidak berhak
  mendapat `403`, orang yang tidak bisa membaca divisi mendapat `404`.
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
  lagi. [0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md) menambah Backlog dan Terhambat
  (lihat [Task terbuka dan progres](#task-terbuka-dan-progres)). Migrasi `000056` memindahkan task `revision` lama ke `in_progress` per tenant dengan trigger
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
- **Isi berubah setelah disetujui**: bila judul, deskripsi, PIC, project, atau KPI berbeda dari saat
  disetujui (`ApprovedWorkChanged`, dibaca dari audit `task.update`), pindah ke `done` membuka review
  baru. Perubahan yang sudah dikembalikan tidak dihitung. Tanpa reviewer yang memenuhi syarat, server
  mencatat review yang langsung `withdrawn`, sehingga persetujuan lama tidak lagi dihitung ke progres.
- **Keputusan reviewer**: berlaku untuk task di `review` atau `done`. `approve` → `done`,
  `request_revision` → `in_progress` dengan `revision_requested_at = now()`, `reject` → `rejected`.
  `review_decided` dikirim ke semua PIC dan pengaju. Pembuat keputusan bisa
  [mengurungkannya](#urungkan-keputusan-review) dalam 60 detik.
- **Penanda revisi**: `Task.revision_requested` = `revision_requested_at IS NOT NULL`. `TaskSetStatus`
  dan `ReviewSetTaskStatus` mengosongkannya saat status menjadi `review` atau `done`.
- **Membuka kembali**: `TaskSetStatus` mengosongkan `completed_at` untuk status selain `done`. Pindah ke
  `done` atau `rejected` menghentikan timer (`task_done`, `task_rejected`). Lampiran dan timer membaca
  status saat ini, jadi task yang dibuka kembali bisa diberi lampiran lagi. Timer disembunyikan di web,
  tetapi aturan server ini tetap berjalan ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara)).
- **Hitung progres**: semua query progres di `kpis.sql`, `objectives.sql`, `missions.sql`,
  `projects.sql`, dan `dashboard.sql` memakai `task_counts_done(t.status, t.review_required,
  t.tenant_id, t.id)`. Fungsi itu bernilai true untuk `done`, kecuali task `review_required` yang review
  terakhirnya (menurut `submission_no`) bukan `approved`. `Task.awaiting_approval` = task `done` yang
  tidak lolos fungsi itu. Untuk menghitung setiap task `done`, ganti isi fungsi di migrasi baru.
  Penyebut progres berubah di [Task terbuka dan progres](#task-terbuka-dan-progres).
- **Review wajib**: `review_required` tidak menahan perpindahan. Tanda ini menampilkan
  **Review requested** di kartu dan menentukan apakah persetujuan diperlukan sebelum dihitung.

## Task terbuka dan progres

Keputusan lengkapnya ada di [0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md) dan [0055](../decisions/0055-sub-task-menggantikan-checklist.md). Status, task terbuka, dan kartu cepat di semua kolom sudah diterapkan (migrasi `000061`: check status tujuh nilai, fungsi `task_is_open(status)`, dan index parsial `tasks_assignee_open_idx` serta `tasks_due_open_idx` yang memakai fungsi itu). Migrasi yang mengganti isi `task_is_open` wajib membuat ulang kedua index itu dalam migrasi yang sama.

- **Status**: Backlog, Belum dikerjakan (`todo`), Sedang dikerjakan (`in_progress`), Dalam review
  (`review`), Terhambat, Selesai (`done`), dan Ditolak (`rejected`), dengan urutan ini untuk kolom
  papan dan pilihan status. Ditolak menggabungkan Ditolak dan Dibatalkan; kunci enum tetap
  `rejected`. Tidak ada perubahan status otomatis ke atau dari Backlog dan Terhambat.
- **Task terbuka**: task induk berstatus Backlog, Belum dikerjakan, Sedang dikerjakan, Dalam review,
  atau Terhambat. Task di project yang tidak aktif tetap dikecualikan. Definisi ini dipakai filter
  `open` dan `overdue`, **Task terlambat**, **Beban kerja**, **Ringkasan tim**, notifikasi tenggat, dan
  Pekerjaan terbuka. Notifikasi tenggat dan angka terlambat **Ringkasan tim** juga memuat sub-task
  (lihat poin berikut).
- **Sub-task dan tenggat**: sub-task bertenggat mendapat pengingat tenggat seperti
  task induk ([0055](../decisions/0055-sub-task-menggantikan-checklist.md#konsekuensi)): sub-task
  terbuka mendapat **Tenggat besok** dan **Tenggat hari ini** (`collab_due_soon`) ke PIC-nya, dan
  sub-task terbuka yang terlambat masuk angka terlambat **Ringkasan tim** (`collab_team_digest`,
  `collab_manager_digest`). Aturannya ada di satu fungsi SQL `IMMUTABLE` atas induk task,
  `task_in_due_scope(p_parent_task_id uuid)`, yang dipakai semua query pengingat tenggat dan ringkasan
  harian; sejak migrasi `000074_subtask_due_reminders` isinya `true`. **Hitungan terlambat**: filter `overdue` dan `due`, **Task terlambat**, **Beban kerja**, dan hitungan lain tidak
  memakai fungsi ini dan tetap hanya task induk. Sub-task tidak tampil di daftar mana pun selain
  daftar sub-task satu induk (`parent_id`), dan daftar itu menolak `overdue` dan `due` (`400`).
- **Progres**: pembilang tetap `task_counts_done`. Task Ditolak tidak masuk pembilang maupun penyebut;
  Backlog dan Terhambat ikut penyebut. Aturan ini berlaku untuk progres KPI (`tasks_done_percent`),
  objective, misi, project, dan dashboard. Project tanpa task dalam cakupan, serta project atau KPI
  yang semua task-nya Ditolak (penyebut 0), memakai tampilan kosong progres, bukan 0%
  ([0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md#progres)).
  `tasks_total` juga tidak menghitung task Ditolak.
- **Hanya task induk**: semua hitungan (`tasks_done`, `tasks_done_percent`, progres project, **Beban
  kerja**, **Task terlambat**, **Ringkasan tim**) hanya memakai task tanpa induk. Sub-task tidak
  dihitung di mana pun, kecuali angka terlambat di notifikasi **Ringkasan tim** (poin **Sub-task dan
  tenggat**).
- **Implementasi**: fungsi SQL `task_is_open(status)` untuk semua query task
  terbuka dan fungsi SQL penyebut progres `task_counts_total(p_status text) RETURNS boolean`
  (`IMMUTABLE`, migrasi `000062_progress_denominator`) di samping `task_counts_done`; keduanya hanya menghitung
  task induk. Bila definisi berubah, ubah fungsinya lewat migrasi baru.

## Sub-task

Keputusan lengkapnya ada di [0055](../decisions/0055-sub-task-menggantikan-checklist.md). Sub-task menggantikan checklist; checklist dihapus seluruhnya
dan datanya tidak dimigrasikan.

- **Struktur**: task punya paling banyak satu induk, hanya satu tingkat. Task tidak boleh menjadi
  induk dirinya sendiri. Induk harus di divisi yang sama dan terbaca oleh pengubah; bila tidak,
  permintaan ditolak seolah induk tidak ada.
- **KPI dan project**: selalu sama dengan induk. Mengubah KPI atau project induk mengubah semua
  sub-tasknya dalam transaksi yang sama. Sub-task yang dilepas dari induk mempertahankan KPI atau
  project-nya.
- **Membuat**: yang boleh membuat sub-task adalah yang boleh membuat task di konteks induk dan boleh
  membaca induk.
- **Tampilan**: sub-task hanya tampil di bagian **Sub-tugas** induk dan, untuk PIC-nya, di **Daftar** dan **Kalender** pada **Ditugaskan ke saya**; tidak di
  papan atau daftar lain. Progres induk = sub-task Selesai ÷ sub-task yang tidak Ditolak.
- **Hitungan dan tenggat**: semua hitungan dan progres hanya memakai task induk; pengingat tenggat
  juga memuat sub-task (lihat [Task terbuka dan progres](#task-terbuka-dan-progres)). Sub-task tidak bisa disematkan
  ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md)).
- **Status dan pindah**: status induk dan sub-task saling lepas. Memindahkan induk tidak memindahkan
  sub-task.
- **Arsip dan hapus**: mengarsip induk ikut mengarsip semua sub-tasknya; membuka arsip induk, atau
  membuka kembali induk, membuka arsip sub-task yang ikut diarsip. Menghapus induk melepas sub-task
  menjadi task biasa; memulihkan induk menghubungkannya lagi ([Urungkan hapus task](#urungkan-hapus-task)).
- **Project selesai**: project bisa diselesaikan bila semua task induk selesai. Sub-task yang belum
  selesai tidak menahan project; syarat lain tetap berlaku.
- **Bagian Sub-tugas**: sub-task yang diarsip tidak tampil di bagian **Sub-tugas** dan tidak dihitung
  di progres induk. Task yang diarsip tidak bisa dipilih sebagai induk (`422`). Detail sub-task
  menautkan ke induknya.
- **Notifikasi**: tidak ada notifikasi sub-task tambahan.
- **Checklist**: tabel, endpoint, service, ringkasan di review,
  dan toast **Urungkan** hapus item checklist dihapus. Label audit lama tetap dikenali agar log
  audit lama terbaca.

## Kartu cepat, label, kolom kustom, dan arsip

Keputusan lengkapnya ada di [0038](../decisions/0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md).
Bagian ini mencatat aturan implementasi (migrasi `000044`).

- **Kartu cepat**: `POST /tasks` dengan `status` (`todo`, `in_progress`, `done`) atau
  `board_column_id`. `done` diterima juga untuk task yang wajib review (lihat
  [Papan task bebas dan review](#papan-task-bebas-dan-review)). Kategori review ditolak dengan
  `409 invalid_status_transition`. Diganti oleh [0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md): kartu cepat ada di setiap kolom,
  `POST /tasks` menerima semua status, dan kartu cepat di Dalam review membuat task lalu mengajukan
  review dengan aturan pindah ke `review`.
  `done` langsung mengisi `completed_at`. Kartu baru mendapat rank bawaan trigger, jadi masuk ke bawah.
- **Label**: `task_labels` per divisi, nama unik per divisi tanpa membedakan huruf besar dan kecil,
  warna `gray`, `blue`, `green`, `yellow`, `orange`, atau `red` (di web dipetakan ke tone `neutral`,
  `info`, `success`, `warning`, `late`, dan `danger`). Membuat label mengambil advisory lock per
  divisi (`task_labels:<division>`) sebelum menghitung batas 30. Mengubah label memakai `If-Match`
  pada `version`. Menghapus label menghapus semua tautannya (`ON DELETE CASCADE`) dan audit mencatat
  jumlah task yang terkena. `POST /tasks/{id}/labels` (`ActionTaskSetLabels`)
  mengganti seluruh daftar label task, tidak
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
- **Arsip** (`ActionTaskArchive`): constraint `tasks_archived_check` mensyaratkan `archived_at` dan `archived_by` terisi atau
  kosong bersamaan, dan hanya untuk status `done` atau `rejected`. Trigger yang sama mengosongkan arsip
  saat status berubah ke status lain. Mengarsipkan task yang sudah diarsipkan, atau memulihkan task
  yang tidak diarsipkan, tidak mengubah apa pun dan tidak mencatat audit. Arsip menaikkan `version`.
  [0055](../decisions/0055-sub-task-menggantikan-checklist.md) menambah satu pengecualian: sub-task yang diarsip bersama induknya, apa pun statusnya (lihat
  [Sub-task](#sub-task)).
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
- **Catatan review di notifikasi**: `note_excerpt` dibaca dari review dalam satu query untuk seluruh halaman saat
  daftar dimuat, hanya untuk task yang masih terbaca (`internal/collab/excerpt.go`). Isinya teks polos paling banyak
  200 karakter, dan tidak disimpan di notifikasi, audit, atau log. Nilainya `null` bila pengajuan ditarik atau
  keputusannya diurungkan ([0085](../decisions/0085-satu-editor-teks.md)).
- **Sinyal langsung**: fungsi `palemo_signal_task` dan trigger pada tabel task, komentar, kolom
  papan, notifikasi, dan sesi memanggil `pg_notify('palemo_events', …)`. Payload berisi `k` (jenis),
  `t` (tenant), `d` (divisi), `id`, dan `u` (sampai 32 user terlibat). Trigger `notifications` adalah
  trigger tingkat statement dengan transition table, sehingga satu insert massal menghasilkan satu
  sinyal per penerima. Trigger pada item, akses, isi, dan komentar Pengetahuan mengirim `ds` (daftar divisi) dan `u`,
  masing-masing paling banyak 90 per payload; penerima yang lebih banyak dibagi ke beberapa payload.
- **Retensi**: notifikasi dibaca lebih dari 90 hari dan semua notifikasi lebih dari 180 hari dihapus
  oleh job harian `collab_notification_retention`.

## Lampiran task dan bukti realisasi KPI

Keputusan lengkapnya ada di [0044](../decisions/0044-lampiran-task-dan-layanan-berkas.md),
[0045](../decisions/0045-bukti-realisasi-kpi.md), dan [0091](../decisions/0091-berkas-tempel-jadi-lampiran.md)
(berkas yang ditempel memakai jalur unggah yang sama). Bagian ini mencatat aturan implementasi (migrasi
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
- **Sinyal**: unggahan lampiran tidak membuat notifikasi. Trigger `task_attachments_signal_change` memanggil `palemo_signal_task_row('attachment')` dan hub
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
  `review_required` task = `review_required` seri.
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

## Sematan

Keputusannya ada di [0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md) dan
[0086](../decisions/0086-rel-dan-ruang.md).

- **Jenis**: `task`, `project`, dan `knowledge` (migrasi `000098`). Ketiganya berbagi satu urutan dan satu batas 100 per
  user per divisi.
- **Dokumen**: semua yang boleh dibaca pemanggil, juga yang dibagikan dari divisi lain. Sematannya milik divisi di
  `division_id`.
- **Akses** diperiksa setiap kali daftar dibaca. Item yang dihapus atau tidak lagi terbaca tidak tampil.

## Tunda dan berhenti ikuti

Keputusan lengkapnya ada di [0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md) dan [0051](../decisions/0051-blok-work-dan-kotak-masuk.md).

- **Pribadi**: tunda dan berhenti ikuti hanya mengubah notifikasi pemirsa dan tidak diaudit. Semua
  query menyaring tenant, `user_id` sesi, dan divisi lingkup; tunda atau notifikasi user lain dijawab
  `404`.
- **Yang bisa ditunda**: hanya task, dan task harus terbaca dan ada di divisi lingkup (`404` bila tidak).
- **Waktu tunda**: server menghitung `until` dari pilihan 1 jam, 3 jam, 1 hari, 3 hari, atau 1 minggu
  dalam zona waktu organisasi. Pilihan 1 hari atau lebih mempertahankan jam saat ini, kecuali jam
  22.00–06.00 yang menjadi 09.00. Waktu pilihan sendiri harus di masa depan dan paling lama 366 hari.
  Menunda lagi mengganti `until`.
- **Notifikasi aktif dan pengingat mandiri**: menunda task yang punya notifikasi aktif menunda
  notifikasi itu (`notifications.snoozed_until`). Tanpa notifikasi aktif, baris `task_snoozes` sendiri
  menjadi pengingat mandiri: tampil di tab **Ditunda** dan kembali di atas Kotak masuk, belum dibaca,
  saat `until` tiba.
- **Notifikasi baru selama ditunda**: ikut ditunda, tidak menambah angka belum dibaca, dan tidak
  memicu sinyal notifikasi baru. Mention langsung (`mentioned`) dan penugasan PIC (`task_assigned`)
  untuk pemirsa membangunkan tunda; mention massal dan notifikasi review tidak.
- **Akhir tunda**: waktu tiba (job pembangun lewat `recurring_tick`), **Kembalikan sekarang**,
  **Batalkan penundaan**, atau arsip. Membatalkan pengingat mandiri menghapusnya tanpa masuk Kotak
  masuk; notifikasi nyata kembali ke Kotak masuk. Membuka Detail task tidak mengakhiri tunda.
  Baris yang kembali menampilkan "Penundaan selesai · n pembaruan", dengan n notifikasi yang tiba
  selama ditunda.
- **Urungkan tunda** (10 detik): tunda baru dihapus tanpa masuk Kotak masuk; ganti waktu kembali ke
  `until` sebelumnya; status baca dipulihkan dari `read_state_before` tanpa menyentuh notifikasi yang
  tiba selama ditunda.
- **Hitungan dan aksi massal**: angka belum dibaca dan aksi massal melewati subjek yang ditunda.
  Batas 2.000 notifikasi aktif tidak menghitung yang ditunda.
- **Berhenti ikuti & arsipkan**: hanya untuk subjek task yang PIC-nya tidak termasuk pemirsa. Aksi ini
  berhenti mengikuti dengan model follow [0043](../decisions/0043-komentar-follow-dan-mention-task.md)
  (`muted_at`), lalu mengarsip baris; mention tetap sampai. Pada task dengan sub-task ada pilihan
  hanya task ini atau beserta semua sub-tasknya. Urungkan (10 detik) hanya untuk hanya task ini dan
  memulihkan follow persis seperti sebelumnya, termasuk `muted_at`.
- **Diarsipkan**: diurutkan menurut waktu diarsipkan, terbaru dulu. **Kembalikan** hanya mengembalikan
  item yang dipilih. Arsip massal bisa diurungkan 10 detik dan memulihkan tepat item yang diarsip
  aksi itu.

## Batas impor dan dokumen knowledge

Angka batasnya ada di [Batas dokumen Pengetahuan](../how-to/document-editor.md). Bagian ini mencatat alasannya.

- **Impor KPI**: workbook di-parse oleh `kpiimport.Preparse` sebelum transaksi idempotency dibuka,
  sehingga tidak ada koneksi pool yang dipegang selama parsing. Parser adalah pembaca XML streaming:
  formula tidak dievaluasi (nilai cache dipakai), makro dan bagian lain diabaikan, sel di kanan
  kolom 40 tidak pernah dimuat, dan total byte sel yang disimpan dibatasi (`maxKeptBytes`, 16 MiB). Sheet "KPI Detail Nama" berbagi
  satu batas baris (`MaxRowsPerSheet`), dan jumlah sel gabungan dibatasi (`maxMergedColumnSpans`).
- **Aturan membaca file asli** (misi bawaan, kode KPI, sel gabungan, beberapa PIC, baris tanpa objective
  menjadi proyek) ada di [ADR 0073](../decisions/0073-impor-excel-menerima-file-asli.md). Proyek dan task-nya
  berstatus `skipped` bila pengimpor tidak punya hak `project.create`.
- **Kolom "Aktual" di "KPI Detail"**: untuk KPI tahunan tanpa angka di "KPI Utama", "Aktual" menjadi
  realisasi tahun itu lewat jalur yang sama dengan angka bulanan. Bila keduanya terisi, angka di "KPI Utama"
  yang dipakai, dan perbedaannya memberi peringatan `actual_differs_from_months`. Untuk KPI bulanan dan
  triwulanan, "Aktual" tanpa angka bulanan tidak disimpan dan memberi peringatan `actual_not_imported`;
  KPI-nya tetap dibuat. "Sumber aktual" = "Manual" adalah kesalahan baris (`source_invalid`). Ekspor menulis
  realisasi tahunan di kolom Jan pada "KPI Utama", tanpa kolom "Aktual".
- **Pemeriksaan `.docx`** (`docx.Check`) berjalan sebelum konversi dan menolak body kosong, body non-ZIP,
  jumlah entri di atas `MaxEntries`, ukuran tak terkompresi di atas `MaxUncompressed`, dan DTD atau
  entity di bagian XML mana pun. Makro di file asli disimpan tetapi tidak pernah dijalankan, dan tidak ikut
  ke unduhan yang dibuat dari isi dokumen.
- **Impor `.docx`** membangun seluruh dokumen di memori, jadi batasnya lebih ketat daripada
  pemeriksaan. Ukuran XML diperiksa dari deklarasinya sebelum dibaca, byte yang benar-benar dibaca
  dihitung lagi (paling banyak 160 MiB), dan jumlah elemen diperiksa sebelum JSON di-decode. Yang
  berubah atau hilang dicatat di `conversion.losses`. Teks di elemen yang tidak dikenal disimpan sebagai
  teks biasa (`unknown_markup`). `internal/doctext` lalu menghitung ulang karakter dokumen asal dan hasil tanpa
  memakai kode konverter. Selisih yang tidak dijelaskan dicatat sebagai `missing_text`, tanpa isi teksnya.
- **Objek sesi penyuntingan** dihapus setelah transaksi terluar selesai (`idempotency.AfterCommit`), bukan
  di dalamnya. Bila objek itu tetap hilang, item dibuka dari versi terakhir, kejadiannya dicatat sebagai
  error di log, dan penyimpanan berikutnya menggantikan sesi tersebut.
- **Unggahan knowledge**: satu unggahan per user, paling banyak `uploadTransfers` body diterima
  bersamaan, dan paling banyak `uploadSlots` body divalidasi atau ditulis bersamaan. Slot baru
  diambil setelah body diterima penuh, sehingga klien lambat tidak menahannya.
- **Unduhan knowledge**: file Word asli dialirkan dari object storage. Unduhan lain dibuat dari isi dokumen di
  memori, jadi jumlah dan ukurannya dibatasi anggaran bersama.
