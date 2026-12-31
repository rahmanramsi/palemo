# 0048. Papan task bebas dan review yang tidak menahan pekerjaan

Status: Diterima, diganti sebagian oleh [0053](0053-status-backlog-terhambat-dan-ditolak-gabungan.md), [0059](0059-anggota-divisi-boleh-mengubah-task.md), [0062](0062-perlu-review-hanya-di-task.md), dan [0081](0081-bilah-samping-daftar-dan-pembaca.md)

Bagian yang diganti 0081: keputusan review bisa diurungkan oleh pemutusnya dalam 60 detik, dan menyeret kartu ke
Selesai oleh reviewer langsung menyetujui.

Keputusan ini mengganti bagian ketat [0037](0037-review-opsional-dan-urutan-papan-task.md): tabel
transisi status, larangan `done` untuk task yang wajib review, kartu yang terkunci di `review`,
kolom yang hanya bisa dicapai lewat keputusan reviewer, dan syarat PIC sebelum review. Keputusan ini
juga menghapus status dan kolom `revision` (Perlu revisi). Bagian 0037 tentang urutan kartu, rank,
dan siapa yang boleh memindahkan tetap berlaku.

## Konteks

Aturan papan dari 0037 menahan Staff di lapangan. Kartu tanpa PIC tidak bisa masuk In review, kartu
di In review terkunci sampai reviewer memutuskan, task yang wajib review tidak bisa masuk Done, dan
Done bersifat final. Akibatnya Staff sulit melanjutkan pekerjaan lain sambil menunggu reviewer.

Prinsipnya ada di [Kepentingan setiap peran](../explanation/role-interests.md): papan task adalah alat kerja Staff dan tidak boleh menahan perpindahan kartu. Kebutuhan Supervisor
dan Manager dipenuhi lewat Review queue, umpan balik realisasi, bukti wajib, dan cara progres
dihitung. Papan task meniru Trello ([0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md),
[0040](0040-halaman-tugas-papan-tim.md)).

Batasan yang tetap berlaku: isolasi tenant, otorisasi di backend, audit dengan aktor dari sesi, dan
`Idempotency-Key` untuk aksi yang bisa diulang.

## Keputusan

### Perpindahan bebas

- Siapa pun yang boleh memindahkan kartu (`ActionTaskMove`, `permissions.can_move`) bisa memindahkan
  kartu ke kolom mana pun dan ke arah mana pun: `todo`, `in_progress`, `review`, `done`, `rejected`,
  dan kolom kustom. PIC, `review_required`, dan status asal tidak membatasi perpindahan.
- `permissions.move_targets` berisi semua status kecuali status saat ini.
- Yang membatasi hanya hak memindahkan: tenant, divisi, tim task, dan project yang selesai atau
  dibatalkan (`409 project_closed`). Pindah ke atau dari `done` di bawah KPI objective tahun lalu
  tetap hanya untuk admin (`403 objective_year_closed`).
- Kode dan alasan tolak berikut dihapus dari papan: `task_unassigned`, larangan `done` untuk task
  yang wajib review, `task_in_review` dan `task_closed` dari `POST /tasks/{id}/move`, serta alasan
  web `closed`, `in_review`, `needs_review`, `decision_only`, `unassigned`, dan `not_allowed`.

### Tanpa kolom Perlu revisi

- Status `revision` dihapus dari tabel `tasks`, enum OpenAPI, filter, label, dan papan.
- Keputusan `request_revision` tetap dicatat sebagai review `revision_requested`, lalu task kembali ke
  `in_progress` dan `tasks.revision_requested_at` diisi. PIC dan pengaju menerima notifikasi hasil
  review seperti sebelumnya.
- `Task.revision_requested` menampilkan penanda teks **Revision requested** di kartu dan sheet.
  Catatan reviewer tampil di riwayat review. Penanda hilang saat task dipindah ke `review` atau
  `done`.
- Migrasi `000056` memindahkan task `revision` lama ke `in_progress` per tenant, mengisi
  `revision_requested_at` dari keputusan revisi terakhir, dan mempertahankan riwayat review.

### Review tetap ada, tetapi tidak menahan

- **Pindah ke In review** mengajukan review lewat urutan reviewer yang sama dengan `submitTask`,
  dengan catatan kosong. Bila review `pending` sudah ada, review itu dipakai lagi.
- **Task tanpa PIC** bisa diajukan. Subjek review (`reviews.assignee_id`) adalah PIC utama, atau
  pengaju bila task tanpa PIC. Urutan reviewer mengikuti role subjek, sehingga larangan review diri
  sendiri dan hak baca review tetap berlaku tanpa perubahan skema. Alternatif yang ditolak: kolom
  `assignee_id` nullable, karena constraint `decided_by IS DISTINCT FROM assignee_id`, routing, dan
  notifikasi semuanya mengandalkan subjek yang terisi.
- **Siapa yang boleh mengajukan** (`ActionTaskSubmit`) sama dengan siapa yang boleh memindahkan; sejak
  [0059](0059-anggota-divisi-boleh-mengubah-task.md) setiap anggota divisi untuk task terbuka.
  Sebelumnya `submitTask` lebih sempit daripada `moveTask`, padahal pindah ke In review sudah
  mengajukan review.
- **Pindah keluar dari In review** menarik review `pending`: statusnya menjadi `withdrawn`
  (migrasi `000055`), `decided_at` diisi, `decided_by` kosong, dan audit `review.withdraw` mencatat
  aktornya. Review yang ditarik hilang dari Review queue dan badge reviewer. Keputusan atas review
  yang ditarik dijawab `409 review_already_decided`.
- **Keputusan reviewer** tetap memindahkan kartu: setuju ke `done`, revisi ke `in_progress`, tolak ke
  `rejected`. Keputusan juga berlaku untuk task yang sudah di `done` dengan review `pending`.
- **Done dan Rejected bisa dibuka kembali** dengan memindahkan kartu. `completed_at` dikosongkan dan
  audit `task.move` mencatat status dan `completed` sebelum dan sesudah. Pindah ke `done` atau
  `rejected` menghentikan timer yang berjalan. Lampiran terbuka lagi karena aturan lampiran membaca
  status saat ini.

### Review wajib menjadi penanda dan aturan hitung progres

`review_required` dipertahankan, tetapi tidak lagi menahan perpindahan. Aturan menyalakan dan
mematikannya dari 0037 tetap berlaku untuk tanda di task; sejak [0062](0062-perlu-review-hanya-di-task.md) project dan objective tidak punya
tanda ini. Tanda ini dipakai untuk dua hal:

- **Penanda**: kartu yang wajib review dan belum di `review`, `done`, atau `rejected` menampilkan
  **Review requested**.
- **Persetujuan sebelum dihitung**: task `review_required` yang dipindah ke `done` tetap `done`, tetapi
  review `pending`-nya tidak ditarik. Bila belum ada review `pending` dan review terakhir bukan
  `approved`, server membuka review baru (juga untuk kartu cepat yang dibuat langsung di Done). Bila
  tidak ada reviewer yang memenuhi syarat, kartu tetap pindah tanpa review. Sejak
  [0059](0059-anggota-divisi-boleh-mengubah-task.md) persetujuan lama tidak dipakai lagi bila isi task
  berubah setelah disetujui.
- `Task.awaiting_approval` bernilai true untuk task `done` yang wajib review dan review terakhirnya
  bukan `approved`. Field ini hanya untuk perhitungan; kartu dan sheet tidak menampilkan penanda
  apa pun, dan tidak ada dialog atau langkah tambahan
  bagi orang yang memindahkan.

Progres KPI, objective, misi, project, dan dashboard menghitung task `done`, kecuali task
`review_required` yang review terakhirnya belum `approved`. Aturan ini ada di satu fungsi SQL,
`task_counts_done(status, review_required, tenant_id, task_id)` (migrasi `000057`, isi saat ini dari
`000058`). Semua query progres memanggil fungsi itu. Untuk kembali menghitung setiap task `done`,
ganti isi fungsi dengan `SELECT p_status = 'done'` di migrasi baru.

Alternatif yang ditolak:

- Menghapus `review_required`. Tanpa tanda ini, Supervisor dan Manager kehilangan cara meminta
  persetujuan sebelum pekerjaan dihitung ke KPI.
- Menolak `done` sampai disetujui. Ini menahan Staff, bertentangan dengan prinsip papan.

### Audit

Setiap perpindahan mencatat `task.move` (status, versi, dan `completed` sebelum dan sesudah).
Pengajuan mencatat `task.submit` dan `review.submit` (dengan `assignee_id` subjek). Penarikan mencatat
`review.withdraw`. Perubahan urutan dan kolom tetap mencatat `task.reorder` dan `task.column`.

### Kontrak API

Perubahan ini memutus kompatibilitas, yang diizinkan selama aplikasi belum dipakai di production:
`TaskStatus` kehilangan `revision`, `ReviewStatus` mendapat `withdrawn`, `Task` dan `TaskDetail`
mendapat `revision_requested` dan `awaiting_approval`, `task_unassigned` dihapus, dan deskripsi
`moveTask`, `submitTask`, `decideReview`, serta `review_required` diperbarui.

## Konsekuensi

- Staff tidak pernah tertahan oleh papan. Review menjadi permintaan yang berjalan di Review queue.
- Angka progres bisa lebih rendah daripada jumlah kartu di Done selama ada task wajib review yang
  belum disetujui. Selisih itu tidak ditandai di kartu; reviewer melihat task-nya di Review queue.
- Project dengan task `done` yang reviewnya masih `pending` belum bisa diselesaikan
  (`permissions.can_complete`), karena aturan "tanpa review pending" tetap berlaku.
- Pratinjau reviewer di detail task tanpa PIC memakai urutan staff, karena pengaju belum diketahui.
  Pengajuan sebenarnya memakai role pengaju.
- Fungsi `task_counts_done` membaca review terakhir untuk task `done` yang wajib review. Bila agregat
  progres melambat, simpan status persetujuan di `tasks` dan ubah isi fungsi.
- Bila aturan hitung berubah, ubah hanya `task_counts_done` lewat migrasi baru, lalu perbarui
  dokumen ini dan [Aturan domain](../explanation/domain-rules.md#papan-task-bebas-dan-review).
