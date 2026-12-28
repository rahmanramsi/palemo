# 0023. Hak akses struktur kerja

Status: Diterima, diganti sebagian oleh [0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)
dan [0058](0058-dua-belas-pemangkasan-fitur.md)

Bagian yang diganti 0058: hak menautkan knowledge ke KPI (`ActionKpiLinkKnowledge`) dan ke task
(`ActionTaskLinkKnowledge`). Tautan itu dihapus. Hak berbagi knowledge tetap berlaku.

## Konteks

Objective dan KPI adalah rencana divisi, sedangkan project dan task lepas adalah pekerjaan
sehari-hari. Keduanya butuh aturan siapa yang boleh membuat dan mengubah.

## Keputusan

- Objective dan KPI divisi dibuat dan diubah oleh supervisor divisi itu, manager (semua divisi), dan
  admin. Staff hanya membaca.
- Project dan task lepas boleh dibuat oleh semua anggota divisi.
- Admin mengelola organisasi, tetapi tidak membuat project, juga saat admin itu anggota divisi
  (`ActionProjectCreate`).
- Membuka kembali project yang sudah selesai hanya untuk admin dan manager (`ActionProjectReopen`),
  karena `completed_at` menjadi dasar dashboard durasi.
- PIC KPI boleh menautkan knowledge ke KPI-nya sendiri di tahun mana pun (`ActionKpiLinkKnowledge`).
- Assignee task boleh menautkan knowledge di semua status task (`ActionTaskLinkKnowledge`).
- Pemilih target berbagi knowledge (`listShareTargets`, `ActionShareTargetList`) berlaku untuk seluruh
  tenant dan tidak dibatasi visibilitas divisi, karena pemilih berbagi harus menawarkan divisi dan tim
  di luar divisi pemanggil. Respons hanya berisi jenis, id, nama, dan `division_id` untuk tim. Divisi
  arsip dan tim di divisi arsip tidak ditampilkan.
- Reviewer dan member objective harus orang yang bisa ditugaskan ke divisi objective itu: admin atau
  manager aktif, anggota tim divisi itu, atau supervisor divisi itu (`ProjectAssignableUsers`).
  Reviewer memutuskan review task di KPI objective tersebut. Orang lain ditolak dengan
  `422 not_allowed` pada `people[i].user_id`.

## Konsekuensi

- Aturan ini ditegakkan oleh `authz` di API. Kontrol yang disembunyikan di web hanya soal tampilan.
- Visibilitas baca per divisi diatur di [0018](0018-pengerasan-api.md).
