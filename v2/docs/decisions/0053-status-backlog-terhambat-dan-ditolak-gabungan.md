# 0053. Status Backlog, Terhambat, dan Ditolak gabungan

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md)

Bagian yang diganti: kolom standar di papan Divisi › Tugas. Halaman itu dihapus.

Keputusan ini mengganti sebagian [0016](0016-struktur-kerja-divisi-objective-kpi-task.md) (penyebut
`tasks_done_percent`: "task selesai ÷ total task di KPI itu"),
[0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md) (bagian Kartu cepat: status yang
diterima `POST /tasks`, larangan membuat task wajib review langsung `done`, larangan membuat task di
kategori review, dan kartu cepat yang hanya ada di kolom kategori todo, in progress, dan done), dan
[0048](0048-papan-task-bebas-dan-review-tidak-menahan.md) (daftar status di Perpindahan bebas dan
isi `permissions.move_targets`), serta [0046](0046-tenggat-dan-tugas-berulang.md) (daftar status
task terbuka untuk `due_tomorrow` dan `due_today` di Notifikasi tenggat). Bagian lain dari keempat
ADR itu tetap berlaku.

## Konteks

Task punya lima status: `todo`, `in_progress`, `review`, `done`, dan `rejected`. Tim tidak punya
tempat untuk pekerjaan yang sudah dicatat tetapi belum akan dimulai, atau pekerjaan yang tertahan
oleh hal di luar tim. Task `rejected` masuk penyebut `tasks_done_percent`, walaupun pekerjaannya
tidak dilanjutkan.

Kartu cepat dari [0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md) hanya ada di kolom
Belum dikerjakan, Sedang dikerjakan, dan Selesai, dan task baru tidak bisa dibuat di kategori review.

Pemilik produk memutuskan status dan aturan berikut untuk ruang Work, yang dibuktikan di prototipe.
Batasan yang tetap berlaku: isolasi tenant dan divisi
([0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)), otorisasi di backend, audit
dengan aktor dari sesi, dan `Idempotency-Key` untuk aksi yang bisa diulang.

## Keputusan

### Tujuh status

- Status task, dengan urutan ini: **Backlog**, **Belum dikerjakan** (`todo`), **Sedang dikerjakan**
  (`in_progress`), **Dalam review** (`review`), **Terhambat**, **Selesai** (`done`), dan
  **Ditolak** (`rejected`).
- Urutan kolom papan dan urutan pilihan status mengikuti urutan di atas.
- Status bisa dipindah ke mana saja, seperti di
  [0048](0048-papan-task-bebas-dan-review-tidak-menahan.md). `permissions.move_targets` berisi semua
  tujuh status kecuali status saat ini.
- Tidak ada perubahan status otomatis ke atau dari Backlog dan Terhambat.

### Backlog dan Terhambat

- **Backlog**: pekerjaan sudah dicatat, tetapi belum akan dimulai. Status biasa tanpa aturan khusus.
- **Terhambat**: pekerjaan sementara tidak bisa dilanjutkan karena informasi kurang atau kondisi di
  luar tim. Dipasang dan dilepas manual.

### Ditolak sebagai status gabungan

- Ditolak dan Dibatalkan digabung menjadi satu status, **Ditolak** (`en`: Rejected). Kunci enum tetap
  `rejected`.
- Arti: pekerjaan tidak dilanjutkan atau ditolak; record dan diskusinya tetap ada. Ditolak adalah
  status akhir yang bukan keberhasilan, dan dianjurkan sebagai pengganti hapus.
- Keputusan reviewer "tolak" memindahkan task ke Ditolak, sama seperti sekarang.
- Aturan `rejected` yang sudah ada tetap berlaku
  ([0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md),
  [0048](0048-papan-task-bebas-dan-review-tidak-menahan.md)):
  - bisa dibuka kembali dengan memindahkannya;
  - menghentikan timer yang berjalan;
  - bisa diarsip;
  - tidak memakai penanda **Review requested**.
- Kolom Ditolak disembunyikan secara bawaan dan ditampilkan lewat kontrol papan. Letak kontrol itu
  diatur [0056](0056-papan-dan-kartu.md).

### Kolom standar dan kolom kustom

- Backlog, Terhambat, dan Ditolak adalah kolom standar di papan Tugas, Divisi › Tugas, dan papan
  proyek.
- Kolom kustom proyek ([0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md)) tetap hanya
  berkategori `todo`, `in_progress`, `review`, dan `done`. Di papan proyek dengan kolom kustom, ketiga
  kolom standar tampil di posisinya menurut urutan status.

### Task terbuka

- Task terbuka adalah task berstatus Backlog, Belum dikerjakan, Sedang dikerjakan, Dalam review,
  atau Terhambat.
- Definisi ini dipakai di semua tempat: filter `open` dan `overdue`, **Task terlambat**, **Beban
  kerja**, **Ringkasan tim**, notifikasi tenggat
  ([0046](0046-tenggat-dan-tugas-berulang.md)), dan **Pekerjaan terbuka**.
- Task di project yang tidak aktif tetap dikecualikan seperti sekarang.

### Progres

- Task Ditolak dikeluarkan dari hitungan progres: tidak masuk pembilang maupun penyebut. Aturan ini
  berlaku untuk progres KPI (`tasks_done_percent`), objective, misi, project, dan dashboard.
- Pembilang tetap `task_counts_done`
  ([0048](0048-papan-task-bebas-dan-review-tidak-menahan.md)).
- Backlog dan Terhambat ikut penyebut.
- Project tanpa task dalam cakupan, serta project atau KPI yang semua task-nya Ditolak (penyebut 0),
  memakai tampilan kosong progres yang sudah ada di produksi, bukan 0%
  ([keputusan koordinator G2 dan G3](../plans/implementasi-workspace-dan-work.md#keputusan-koordinator-bukan-keputusan-pemilik)).
- Hitungan task hanya memakai task induk; aturannya ada di
  [0055](0055-sub-task-menggantikan-checklist.md).

### Kartu cepat di semua kolom

- Kartu cepat ada di setiap kolom. Kartu yang dibuat di sebuah kolom mendapat status kolom itu.
  `POST /tasks` menerima semua status.
- Kartu cepat di **Dalam review** membuat task lalu mengajukan review, dengan aturan yang sama
  seperti memindahkan kartu ke Dalam review
  ([0048](0048-papan-task-bebas-dan-review-tidak-menahan.md)).
- Kartu cepat di **Selesai** mengikuti aturan review wajib dari
  [0048](0048-papan-task-bebas-dan-review-tidak-menahan.md): task wajib review tetap dibuat `done`
  dan server membuka review bila belum disetujui.
- Larangan membuat task langsung di kategori review dari
  [0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md) dicabut.
- Letak tombol tambah kartu di kolom diatur [0056](0056-papan-dan-kartu.md).

### Lainnya

- Notifikasi **Status berubah** untuk pengikut
  ([0047](0047-digest-feedback-bukti-wajib-dan-pengikut.md)) ikut mencakup status baru, tanpa jenis
  notifikasi baru.
- Status baru masuk enum `TaskStatus` (OpenAPI dan check DB), filter status per kolom, dan glosarium
  `en` dan `id`.
- Perpindahan status tetap dicatat sebagai `task.move`; tidak ada event audit baru.

## Konsekuensi

- Capaian KPI, objective, misi, dan project bergeser setelah task Ditolak keluar dari penyebut.
  Angka yang sudah pernah tampil bisa berubah.
- Definisi task terbuka dan penyebut progres tersebar di banyak query. Satu query yang tidak memakai
  definisi bersama membuat angka tidak konsisten antar layar; tes angka dashboard lintas layar yang
  menangkapnya.
- Kontrak API berubah tanpa kompatibilitas, yang diizinkan selama v2 hanya untuk pengembangan:
  `TaskStatus` mendapat dua nilai baru, `POST /tasks` menerima semua status, dan deskripsi progres
  diperbarui.
- Bentuk implementasi menurut rencana
  ([Rencana implementasi](../plans/implementasi-workspace-dan-work.md), langkah 6 dan 7): enum
  `TaskStatus` mendapat `backlog` dan `blocked`; fungsi SQL `task_is_open(status)` dipakai semua query
  task terbuka; fungsi SQL penyebut progres berdampingan dengan `task_counts_done` dan dipakai semua
  query progres KPI, objective, misi, project, dan dashboard.
- Bila definisi task terbuka atau penyebut progres berubah, ubah hanya fungsi SQL-nya lewat migrasi
  baru, lalu perbarui dokumen ini dan [Aturan domain](../explanation/domain-rules.md).
- `task_is_open` bersifat `IMMUTABLE` dan dipakai di predikat index parsial `tasks_assignee_open_idx`
  dan `tasks_due_open_idx`. Postgres tidak membangun ulang index saat isi fungsi diganti, jadi migrasi
  yang mengganti `task_is_open` juga wajib menghapus dan membuat ulang kedua index itu (atau
  `REINDEX`) dalam migrasi yang sama.
