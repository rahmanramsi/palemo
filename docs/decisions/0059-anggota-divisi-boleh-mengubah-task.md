# 0059. Anggota divisi boleh mengubah task di divisinya

Status: Diterima (keputusan pemilik, 2026-12-23), diganti sebagian oleh
[0062](0062-perlu-review-hanya-di-task.md)

Mengganti sebagian:

- [0022](0022-supervisor-per-divisi-manager-global-review-per-task.md): siapa yang mengatur reviewer
  task;
- [0037](0037-review-opsional-dan-urutan-papan-task.md): siapa yang boleh mengubah dan memindahkan
  task, dan nama izin untuk mematikan review wajib (siapa yang boleh tidak berubah);
- [0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md): nama izin untuk memasang label dan
  mengarsip (siapa yang boleh tidak berubah);
- [0048](0048-papan-task-bebas-dan-review-tidak-menahan.md): siapa yang boleh memindahkan dan
  mengajukan task.

## Konteks

Isi task hanya bisa diubah oleh pembuat, supervisor divisi, manager, dan admin. PIC yang diberi task
tidak bisa memperbaiki deskripsinya. Untuk pekerjaan sehari-hari aturan ini terlalu ketat.

## Keputusan

- Semua anggota divisi, manager, dan admin boleh melakukan hal berikut pada task yang masih terbuka di
  divisi itu:
  - mengubah judul, deskripsi, prioritas, tanggal, dan proyek atau KPI;
  - mengganti PIC;
  - memilih reviewer;
  - memindahkan status.
- Batas berikut tetap berlaku:
  - data divisi lain hanya terbuka bagi yang berhak ([0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md));
  - PIC tidak bisa menjadi reviewer tasknya, dan tidak ada yang menilai pekerjaannya sendiri;
  - yang boleh mematikan review wajib tetap sama seperti di 0037;
  - isi task terkunci saat Dalam review, tetapi reviewer tetap bisa diganti;
  - menghapus task hanya oleh pembuat, supervisor divisi, manager, dan admin;
  - objective dan target KPI hanya diatur oleh supervisor divisi, manager, dan admin.

### Tambahan pemilik, 2026-12-23

- Tidak ada yang boleh menambahkan dirinya sendiri sebagai reviewer task. Orang lain harus memilihnya.
  Reviewer bawaan (supervisor, manager, admin) tidak terpengaruh.
- Orang yang memindahkan task ke Selesai boleh mengurungkan perpindahannya sendiri, juga bila ia bukan
  anggota project task itu.
- Anggota divisi boleh membuat task langsung di bawah KPI divisinya. Menghapusnya mengikuti aturan hapus
  task biasa. Target dan realisasi KPI tetap terbatas.
- Di form buat task, staff dan supervisor bisa memilih manager sebagai reviewer, sama seperti di Detail
  task.

## Konsekuensi

- Anggota bisa mengubah tenggat atau mengalihkan task milik rekan satu divisi. Perubahan ini tercatat
  di aktivitas, tetapi tidak dicegah.
- Izin mengubah task dipisah dari izin menghapus, mengatur task berulang, dan mematikan review wajib,
  supaya ketiganya tidak ikut melonggar.
- Anggota di luar project bisa memindahkan task project ke Selesai dan mengurungkan perpindahannya
  sendiri. Selain itu ia tidak bisa membuka task Selesai kembali.
- Anggota bisa mengubah angka KPI yang diukur dari task, karena task yang ia buat, selesaikan, atau hapus
  di bawah KPI itu ikut dihitung. Dengan sumber "task selesai", setiap task selesai menambah realisasi.
  Dengan sumber "persen task selesai", task baru yang belum selesai menurunkannya dan menghapus task itu
  menaikkannya. Semua perubahan tercatat di audit. Realisasi KPI manual dan per periode tidak terpengaruh.
- Orang yang mengalihkan PIC tidak bisa memilih dirinya sebagai reviewer. Ia masih bisa menilai pekerjaan
  yang semula ia kerjakan bila orang lain memilihnya, atau bila ia reviewer bawaan. "Tidak ada yang
  menilai pekerjaannya sendiri" hanya diperiksa terhadap PIC, pengaju, dan subjek review saat ini.
- Anggota yang menjadikan dirinya PIC mendapat hak PIC, misalnya memasang label dan mengarsip.

## Rincian teknis

Bagian ini mencatat pilihan implementasi, bukan keputusan pemilik.

- **Aksi yang dilonggarkan**: `task.update` dan `task.set_reviewers` berlaku untuk setiap anggota divisi
  task, manager, dan admin. `task.move` dan `task.submit` juga, selama task belum Selesai atau Ditolak.
  Untuk task yang sudah ditutup keduanya memakai aturan lama: PIC, pembuat, tim project, supervisor
  divisi, manager, dan admin (`authz.Resource.TaskClosed`).
- **Aksi yang dipisah dengan aturan lama**:

  | Aksi | Dipakai untuk | Yang boleh |
  |---|---|---|
  | `task.turn_off_review` | Mematikan review wajib | Supervisor divisi, manager, admin, dan pembuat; tidak pernah PIC. Pembuat yang pernah menjadi PIC sejak review diwajibkan tidak boleh. Yang menyalakannya sendiri boleh. |
  | `task.set_labels` | Memasang label | PIC, pembuat, tim task, supervisor divisi, manager, admin |
  | `task.archive` | Mengarsip dan memulihkan | Sama dengan label |
  | `recurring_series.set_reviewers` | Reviewer seri berulang | Pembuat, supervisor divisi, manager, admin; tidak pernah PIC |
  | `task.manage` | Memasang atau melepas induk, mengatur seri | Pembuat, supervisor divisi, manager, admin |

- **Task di bawah KPI**: `task.link_kpi` dipakai saat `PATCH` mengganti KPI (untuk KPI lama dan baru) dan
  saat membuat task, sub-task, atau seri berulang di bawah KPI. Menghapus memakai `task.delete`. KPI
  objective tahun lalu hanya untuk admin (`403 objective_year_closed`), juga saat menghapus, supaya angka
  tahun yang sudah ditutup tidak berubah. `KpiPermissions.can_create_tasks` menampilkan **Buat task** di
  Detail KPI.
- **Menambahkan diri sebagai reviewer** ditolak dengan `422 reviewer_is_self` saat membuat dan mengubah
  task atau seri berulang, untuk semua role. Yang dibandingkan adalah reviewer yang tersimpan di task itu,
  jadi reviewer yang dipilih orang lain bisa tetap ada di daftar. Pilihan orang di web tidak memuat diri
  sendiri. Urungkan tidak ditawarkan bila hasilnya menambahkan diri kembali.
- **Calon reviewer**: form buat task, dialog seri berulang, dan Detail task memakai satu sumber,
  `GET /people?purpose=reviewer&division_id=…`. Isinya anggota divisi, manager, dan admin yang aktif, sama
  dengan yang diterima server untuk `reviewer_ids`. PIC dan diri sendiri tidak ditampilkan.
- **Mengurungkan perpindahan sendiri ke Selesai**: `POST /tasks/{id}/move` dengan `undo_move: true`.
  Syaratnya ada di [Aturan domain](../explanation/domain-rules.md#urungkan-pindah-ke-selesai).
- **Project tertutup**: memasang label, mengarsip, dan memulihkan kini ditolak server dengan
  `409 project_closed`. Sebelumnya hanya web yang menyembunyikannya.
- **Review wajib tidak bisa dilepas lewat pemindahan**: pindah project atau KPI tidak
  mengubah tanda task maupun sub-task yang ikut pindah ([0062](0062-perlu-review-hanya-di-task.md)). Orang yang
  menjadikan dirinya PIC tidak bisa mematikan review di permintaan yang sama. Pembuat juga tidak bisa
  melepas dirinya dari PIC lalu mematikannya; riwayat PIC dibaca dari audit `task.update`.
- **Persetujuan hanya untuk pekerjaan yang disetujui**: bila judul, deskripsi, PIC, project, atau KPI
  berubah setelah disetujui, pindah ke Selesai membuka review baru. Aturannya ada di
  [Aturan domain](../explanation/domain-rules.md#papan-task-bebas-dan-review).
- **Sub-task yang ikut pindah**: sub-task Selesai mempertahankan setelan reviewnya, dan review
  `pending` milik sub-task dirutekan ulang ke reviewer induk baru.
- **Audit reviewer**: mengganti reviewer selama review `pending` selalu mencatat `review.reroute` dengan
  `reviewer_ids` sebelum dan sesudah, juga bila `reviewer_pool` tidak berubah.
- **Izin di respons**: arti setiap field `TaskPermissions` ada di
  [Aturan domain](../explanation/domain-rules.md#siapa-yang-boleh-mengubah-task).
- Tidak ada migrasi. Kontrak API hanya bertambah.
