# 0055. Sub-task menggantikan checklist

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md)

Bagian yang diganti: konsekuensi untuk template project. Template project dihapus.

Keputusan ini mengganti sebagian [0016](0016-struktur-kerja-divisi-objective-kpi-task.md) (`Task ──
Checklist` di bawah KPI dan Project pada struktur kerja; `tasks_done` dan `tasks_done_percent` yang
menghitung semua task di KPI; dan "Project ... selesai bila semua task selesai"),
[0024](0024-banyak-pic-dan-reviewer-task.md) (hak mengubah checklist dalam aturan yang berlaku untuk
setiap PIC), dan [0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md) (bagian Arsip kartu:
"Hanya task `done` atau `rejected` yang bisa diarsipkan" dan constraint basis data yang menolak arsip
pada status lain, kini dengan pengecualian untuk sub-task yang diarsip bersama induknya).
Karena checklist dihapus, keputusan ini juga mengganti bagian checklist di
[0002](0002-if-match-pada-hapus.md) (`deleteChecklistItem` dalam daftar `IfMatchOptional`),
[0035](0035-kpi-saya-halaman-sendiri-dan-daftar-task-satu-kolom.md) (checklist di kolom Task),
[0041](0041-pembaruan-langsung-lewat-sse.md) (`checklist_items` dalam daftar tabel yang memicu
sinyal), dan [0046](0046-tenggat-dan-tugas-berulang.md) ("Label, checklist, dan tautan knowledge
belum disalin"). Bagian lain dari ADR-ADR itu tetap berlaku.
[0037](0037-review-opsional-dan-urutan-papan-task.md) tidak memuat aturan checklist, jadi tidak
diganti.

## Konteks

Struktur kerja di [0016](0016-struktur-kerja-divisi-objective-kpi-task.md) memecah task hanya lewat
checklist.

Pemilik produk memutuskan sub-task satu tingkat sebagai pengganti checklist, dan checklist dihapus
seluruhnya. Perilakunya dibuktikan di prototipe ruang Work. V2 masih dev-only, jadi data checklist
tidak dimigrasikan. Batasan yang tetap berlaku: isolasi tenant dan divisi
([0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)), otorisasi di backend, audit
dengan aktor dari sesi, dan `Idempotency-Key` untuk create yang bisa diulang.

## Keputusan

### Struktur

- Task punya paling banyak satu induk; satu induk boleh punya banyak sub-task.
- Hanya satu tingkat: sub-task tidak boleh punya sub-task, dan task yang punya sub-task tidak boleh
  dijadikan sub-task. Task tidak boleh menjadi induk dirinya sendiri.
- Induk harus berada di divisi yang sama dan terbaca oleh pengubah. Bila tidak, permintaan ditolak
  seolah induk tidak ada.
- KPI dan project sub-task selalu sama dengan induk. Saat dibuat, sub-task mendapat KPI atau project
  induk, dan nilainya tidak bisa diubah di sub-task. Bila KPI atau project induk diubah, KPI atau
  project semua sub-tasknya ikut diubah dalam transaksi yang sama.
- Struktur kerja di [0016](0016-struktur-kerja-divisi-objective-kpi-task.md) menjadi `Task ──
  Sub-task` di bawah KPI dan Project.

### Membuat dan mengubah induk

- Sub-task dibuat dari bagian **Sub-tugas** di Detail task induk. PIC diisi awal dengan PIC induk dan
  boleh diubah. Status, deskripsi, tenggat, dan field lain milik sub-task sendiri.
- Yang boleh membuat sub-task adalah yang boleh membuat task di konteks induk
  ([0023](0023-hak-akses-struktur-kerja.md)) dan boleh membaca induk.
- Induk bisa dipasang, diganti, atau dilepas lewat ubah task, dengan aturan struktur di atas. Sub-task
  yang dilepas menjadi task biasa dan mempertahankan KPI atau project-nya.

### Tampilan

- Sub-task hanya tampil di dalam task induk: di bagian **Sub-tugas** pada Detail task dan sheet induk.
  Sub-task tidak tampil sebagai kartu di papan mana pun dan tidak tampil di daftar panel Work.
- Sub-task tetap bisa dibuka lewat tautan, notifikasi, atau route nomor.
- Bagian **Sub-tugas** ada di bawah deskripsi dan berisi sub-task langsung: nomor, status, judul, PIC,
  dan tenggat. Klik membuka sub-task.

### Progres dan hitungan

- Progres induk = sub-task berstatus Selesai ÷ sub-task yang tidak berstatus Ditolak
  ([0053](0053-status-backlog-terhambat-dan-ditolak-gabungan.md)). Progres tampil di bagian
  **Sub-tugas**. Kartu papan induk tidak menampilkan progres, karena kartu hanya memuat field di
  [0056](0056-papan-dan-kartu.md#kartu).
- Semua hitungan hanya memakai task induk: `tasks_done`, `tasks_done_percent`, progres project,
  **Beban kerja**, **Task terlambat**, dan **Ringkasan tim** hanya menghitung task tanpa induk.
  Sub-task tidak dihitung di mana pun; progres sub-task hanya tampil di task induknya. Pengecualiannya
  angka task terlambat di notifikasi **Ringkasan tim**, yang ikut aturan pengingat tenggat di
  [Konsekuensi](#konsekuensi).
- Proyek bisa diselesaikan bila semua task induk selesai. Sub-task yang belum selesai tidak menahan
  proyek. Syarat lain untuk menyelesaikan proyek tetap berlaku.

### Status, pindah, arsip, dan hapus

- Status induk dan sub-task saling lepas: mengubah status induk tidak mengubah sub-task, dan
  sebaliknya.
- Memindahkan induk di papan (status atau posisi) tidak memindahkan sub-task.
- Mengarsip induk ikut mengarsip semua sub-tasknya, apa pun statusnya. Membuka arsip induk, atau
  membuka kembali induk yang menghapus tanda arsip
  ([0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md)), juga membuka arsip sub-task yang
  ikut diarsip bersamanya.
- Aturan "hanya Selesai atau Ditolak yang bisa diarsip" dari
  [0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md) tetap berlaku untuk induk dan task
  biasa. Pengecualiannya hanya sub-task yang diarsip lewat induknya.
- Menghapus induk tidak menghapus sub-task: induknya dilepas dan sub-task menjadi task biasa.
- Hak baca, komentar, lampiran, follow, dan hapus pada sub-task mengikuti aturan task biasa.

### Notifikasi

- Tidak ada notifikasi sub-task tambahan: tidak ada notifikasi "semua sub-task selesai", dan
  perubahan status sub-task tidak diteruskan ke pengikut induk.

### Checklist dihapus

- Checklist diganti sub-task dan dihapus seluruhnya. Data checklist tidak dimigrasikan.
- Yang dihapus:
  - tabel checklist, lewat migrasi baru;
  - endpoint `/tasks/{task_id}/checklist` dan turunannya di OpenAPI;
  - service checklist dan pemakainya;
  - item checklist di template project (editor, pratinjau, dan pembuatan task dari template);
  - ringkasan checklist di review;
  - checklist di impor KPI, aktivitas task, dan label audit;
  - UI checklist di Detail task dan kartu papan;
  - toast **Urungkan** untuk hapus item checklist.
- Hak PIC mengubah checklist di [0024](0024-banyak-pic-dan-reviewer-task.md) hilang bersama
  checklist. Aturan lain yang berlaku untuk setiap PIC tidak berubah.

## Konsekuensi

- Template project kehilangan item checklist tanpa pengganti. Sub-task di template tidak diminta.
- Jejak checklist lama di aktivitas task tidak tampil lagi. Label audit lama tetap dikenali agar log
  audit lama terbaca.
- Capaian KPI bisa bergeser karena sub-task keluar dari hitungan.
- Pengingat tenggat (keputusan pemilik): sub-task bertenggat yang masih terbuka mendapat **Tenggat
  besok** dan **Tenggat hari ini** ke PIC-nya, sama seperti task induk, dan masuk angka task terlambat
  di notifikasi **Ringkasan tim** (supervisor dan manager). Aturan ini ada di fungsi SQL
  `task_in_due_scope`, yang dipakai semua query pengingat tenggat dan ringkasan harian; migrasi
  `000074_subtask_due_reminders` mengganti isinya menjadi `true`, dan down mengembalikan aturan hanya
  task induk.
- Hitungan dan filter terlambat (menunggu pemilik): daftar task, filter `overdue` dan `due`, **Task
  terlambat**, **Beban kerja**, dan hitungan lain tetap hanya memakai task induk. Daftar `parent_id`
  tetap menolak `overdue` dan `due`. Apakah sub-task masuk hitungan terlambat belum diputuskan
  pemilik. Akibatnya angka terlambat di **Ringkasan tim** bisa lebih besar dari isi halaman **Tugas
  terlambat** yang dibukanya.
- Setiap daftar task yang lupa menyaring sub-task memunculkan sub-task di papan atau panel. Tes
  memeriksa bahwa tidak ada daftar yang memunculkan sub-task.
- Mengubah KPI atau project induk menyentuh semua sub-tasknya dalam satu transaksi.
- Pengecualian arsip untuk sub-task harus dijaga agar task biasa tetap hanya bisa diarsip saat
  Selesai atau Ditolak.
- Kontrak API berubah tanpa kompatibilitas, yang diizinkan selama v2 hanya untuk pengembangan:
  endpoint checklist dihapus dan task mendapat induk.
- Spesifikasi journey yang memakai checklist (J-S4, J-S6, J-V2, J-M5), peta layar, dan pedoman desain
  diperbarui tanpa menjalankan journeys.
- Bentuk implementasi menurut rencana
  ([Rencana implementasi](../plans/implementasi-workspace-dan-work.md), langkah 12 dan 13):
  `tasks.parent_task_id` dengan FK komposit `(tenant_id, division_id, parent_task_id)`
  `ON DELETE SET NULL` dan index `(tenant_id, parent_task_id)`; trigger satu tingkat; `parent_task_id`
  di create dan update, `GET /tasks?parent_id=`, `Task.subtask_progress`, dan `TaskDetail.subtasks`;
  daftar papan, daftar task, dan panel menyaring `parent_task_id IS NULL`; fungsi task terbuka dan
  penyebut progres hanya menghitung task induk; `ProjectsCompletionBlockers` hanya menghitung task
  induk; audit `task.parent` dan `task.archive` per sub-task yang ikut; `internal/tasks/checklist.go`
  dan query checklist dihapus.
