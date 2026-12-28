# 0038. Kartu cepat, label, kolom kustom, dan arsip di papan task

Status: Diterima, diganti sebagian oleh [0053](0053-status-backlog-terhambat-dan-ditolak-gabungan.md), [0055](0055-sub-task-menggantikan-checklist.md), [0056](0056-papan-dan-kartu.md), dan [0059](0059-anggota-divisi-boleh-mengubah-task.md)

Keputusan ini melanjutkan [0037](0037-review-opsional-dan-urutan-papan-task.md). Aturan review
opsional, perpindahan bebas, dan urutan kartu dari 0037 tetap berlaku.

## Konteks

Setelah 0037, papan task sudah bisa memindahkan dan mengurutkan kartu. Cara kerja sehari-hari tim
masih kalah praktis dibanding papan kanban umum seperti Trello:

- Membuat task selalu lewat dialog penuh, lalu task muncul di kolom Belum dikerjakan.
- Membuka kartu berarti meninggalkan papan.
- Tidak ada cara menandai kartu dengan kategori yang dipahami tim, seperti "Klien" atau "Mendesak".
- Kolom papan project selalu sama dengan status task, padahal tim project sering butuh tahap sendiri,
  seperti "Desain" dan "Uji".
- Kartu selesai menumpuk di kolom Selesai.

Pemilik produk meminta cara kerja papan yang mengikuti Trello, dengan komponen dan token Palemo,
bukan salinan visual Trello. Batasan yang tetap berlaku: isolasi tenant (RLS ENABLE dan FORCE),
otorisasi di backend dengan aktor dari sesi, audit untuk setiap mutasi, idempotency untuk aksi yang
bisa diulang, kontrak API yang hanya berubah secara aditif, dan pembacaan papan per kolom dengan
pagination.

## Keputusan

### Kartu cepat

- `POST /tasks` menerima `status` (`todo`, `in_progress`, atau `done`) dan `board_column_id`. Dengan
  `board_column_id`, status mengikuti kategori kolom.
- Task yang wajib review tidak bisa dibuat langsung `done` (`409 invalid_status_transition`). Task
  baru tidak bisa dibuat di kategori review; ajukan review setelah task dibuat.
- Kartu baru masuk ke bawah kolomnya. Rank kartu baru berasal dari id task (UUIDv7, urut waktu), jadi
  panjang rank tidak bertambah seiring jumlah task. Menaruh kartu baru di atas kolom ditolak karena
  rank di depan kunci terkecil memanjang kira-kira satu karakter tiap enam task, dan akan mencapai
  batas 1000 karakter setelah sekitar 6000 task per tenant.
- Di web, "+ Add card" ada di bawah kolom kategori todo, in progress, dan done. Enter membuat kartu dan
  membiarkan kotak isian tetap terbuka untuk kartu berikutnya; Esc menutupnya. PIC bawaan adalah
  pengguna sendiri bila aturan [0023](0023-hak-akses-struktur-kerja.md) mengizinkannya.

### Kartu dibuka di sheet

- Klik kartu membuka detail task di side sheet di atas papan. Id task disimpan di parameter URL
  `task`, sehingga tautan bisa dibagikan dan bertahan saat dimuat ulang. Tombol kembali di browser
  menutup sheet.
- Halaman `/tasks/{id}` tetap ada untuk tautan langsung. Ctrl/Cmd-klik pada kartu membuka halaman itu.

### Label berwarna per divisi

- Tabel `task_labels` menyimpan label per divisi: nama 1–40 karakter yang unik per divisi tanpa
  membedakan huruf besar dan kecil, serta warna dari enam tone status yang sudah ada (`gray`, `blue`,
  `green`, `yellow`, `orange`, `red`). Batasnya 30 label per divisi (`409 label_limit_reached`).
- Tabel `task_label_links` menghubungkan task dan label, paling banyak 10 label per task. Label harus
  berasal dari divisi task.
- Yang mengelola label adalah supervisor divisi, manager, dan admin (`ActionLabelWrite`), sejalan dengan
  pengelolaan objective dan KPI di 0023. Yang memasang label pada task adalah PIC,
  pembuat, tim task, supervisor divisi, manager, dan admin (`ActionTaskSetLabels`; sebelum
  [0059](0059-anggota-divisi-boleh-mengubah-task.md) `ActionTaskMove`).
- Audit label dicatat pada entitas divisi (`label.create`, `label.update`, `label.delete`) supaya
  daftar jenis entitas audit di API tidak berubah. Pemasangan label dicatat sebagai `task.labels`
  dengan id label sebelum dan sesudah.
- Filter `label_id` tersedia di `GET /tasks` dan `GET /me/tasks`. Dengan `sort=board`, filter memakai
  pemeriksaan `EXISTS` sehingga benar untuk berapa pun jumlah task. Urutan lain memakai kandidat id
  berbatas 1000; label pada lebih dari 1000 task mengembalikan `422 label_filter_too_broad`, bukan hasil
  yang terpotong.

### Kolom kustom per project

- Tabel `project_board_columns` menyimpan kolom papan project. Setiap kolom punya nama, posisi, dan
  satu kategori status (`todo`, `in_progress`, `review`, atau `done`). KPI, laporan, "Pekerjaan
  terbuka", dan aturan review tetap membaca status task, jadi tidak terpengaruh oleh kolom.
- Project tanpa baris kolom memakai kolom standar. `GET /projects/{id}/board-columns` mengembalikan
  kolom standar dengan `id` null.
- `POST /projects/{id}/board-columns` mengganti seluruh daftar kolom secara berurutan: entri dengan
  `id` mempertahankan kolom (ganti nama atau pindah posisi), entri tanpa `id` menambah kolom, dan
  kolom yang tidak disebut dihapus. Kolom tidak bisa berganti kategori. Setiap kategori minimal punya
  satu kolom, paling banyak 12 kolom, dan daftar kosong mengembalikan kolom standar. Yang boleh
  mengubahnya sama dengan yang boleh mengubah project (`ActionProjectWrite`). Perubahan diaudit pada
  project dengan daftar kolom sebelum dan sesudah.
- `tasks.board_column_id` menunjuk kolom project. Nilai null berarti kartu berada di kolom pertama
  dari kategori statusnya. Trigger `tasks_board_placement_follow_status` mengosongkan kolom saat
  status atau project task berubah tanpa memilih kolom, misalnya karena keputusan reviewer. Menghapus
  kolom mengosongkan `board_column_id` kartunya, sehingga kartu kembali ke kolom pertama kategorinya.
- `POST /tasks/{id}/move` menerima `column_id`; status menjadi kategori kolom dan aturan transisi 0037
  tetap berlaku.
- Kolom Perlu revisi dan Ditolak tetap kolom standar. Papan My work dan Divisi tetap memakai kolom
  status standar.

### Arsip kartu

- `tasks.archived_at` dan `tasks.archived_by` menandai kartu yang diarsipkan. Hanya task `done` atau
  `rejected` yang bisa diarsipkan (`409 task_not_closed`). Constraint basis data menolak arsip pada
  status lain, dan trigger yang sama menghapus tanda arsip saat task dibuka kembali.
- `POST /tasks/{id}/archive` dan `POST /tasks/{id}/unarchive` memerlukan `Idempotency-Key`, boleh
  dipakai oleh yang boleh memindahkan kartu, dan diaudit sebagai `task.archive` dan `task.unarchive`.
- Arsip tidak mengubah status, daftar task, KPI, atau laporan. Hanya kolom papan yang menyembunyikan
  kartu arsip (`GET /tasks?sort=board&archived=false`). Tampilan Arsip di papan memakai
  `archived=true` dan punya tombol pulihkan.

### Migrasi

Migrasi `000044_task_board_labels_columns_archive` membuat tiga tabel baru dengan RLS ENABLE dan FORCE,
menambah kolom pada `tasks`, dan memasang trigger serta index papan. Tidak ada backfill: task lama
tanpa label, tanpa kolom kustom, dan tidak diarsipkan. Foreign key komposit yang menyertakan
`tenant_id` mencegah label atau kolom dari tenant lain dipakai.

## Konsekuensi

- Kontrak API hanya bertambah: endpoint baru, parameter opsional, dan properti respons baru. Tidak ada
  nilai enum baru pada schema yang sudah ada.
- Pembacaan papan tetap per kolom dengan pagination. Label task dimuat dalam satu query untuk satu
  halaman task, tanpa N+1.
- Kartu cepat yang ditambahkan di bawah kolom yang belum dimuat penuh ditampilkan di akhir kolom pada
  sesi itu, dan setelah dimuat ulang berada di halaman terakhir kolom.
- Filter label pada daftar My work bergantung pada halaman My work, yang dikelola terpisah dari papan.
