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
- **Pekerjaan terbuka**: task berstatus `todo`, `in_progress`, `review`, atau `revision` yang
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
