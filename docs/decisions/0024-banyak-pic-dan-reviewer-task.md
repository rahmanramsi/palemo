# 0024. Banyak PIC dan reviewer per task

Status: Diterima, diganti sebagian oleh [0055](0055-sub-task-menggantikan-checklist.md)

## Konteks

Pekerjaan sering dikerjakan lebih dari satu orang. Satu kolom PIC tidak mencerminkan itu, dan
reviewer bawaan divisi tidak selalu orang yang tepat untuk satu task.

## Keputusan

- Task, KPI, dan project boleh punya beberapa PIC. Bila ada PIC, selalu ada tepat satu **PIC utama**;
  PIC lain adalah PIC pendukung. Istilah "assignee" di UI task diganti "PIC".
- **Task**: tabel `task_assignees`, paling banyak 10 per task.
  - `tasks.assignee_id` tetap ada dan selalu sama dengan PIC utama. Trigger
    `task_assignees_sync_primary` menjaga keduanya sinkron.
  - API menambah `assignees[]` di respons dan `assignee_ids` di create dan update. `assignee` dan
    `assignee_id` tetap berarti PIC utama (deprecated).
  - Bila keduanya dikirim, `assignee_id` harus sama dengan entri pertama `assignee_ids`
    (`422 assignee_conflict`).
  - Mengirim `assignee_id` saja mengikuti aturan promosi PIC di
    [0060](0060-ubah-task-langsung-dan-review-di-detail-task.md).
- Aturan berikut berlaku untuk **setiap PIC**: My work (task tampil sekali per orang), filter
  `assignee_id`, Workload, hitungan terlambat, hak mengubah status dan checklist, timer, dan hak
  mengajukan review. Menghapus PIC menghentikan timer aktif PIC itu pada task tersebut.
- **KPI**: tabel `kpi_pics` dengan pola yang sama. `kpis.pic_id` tetap berarti PIC utama. Setiap PIC
  boleh mengisi realisasi. Kolom PIC di impor Excel menerima beberapa email atau nama yang dipisah koma
  atau titik koma, dan tetap menerima satu nilai.
- **Project**: anggota `project_people` ber-role `member` bisa ditandai `is_pic`. Daftar dan detail
  project menampilkan `pics`.
- **Reviewer task**: lihat urutan reviewer langkah 1 di
  [0022](0022-supervisor-per-divisi-manager-global-review-per-task.md).

## Konsekuensi

- Klien lama yang hanya membaca `assignee` tetap mendapat PIC utama.
- Self-review dilarang untuk semua PIC, bukan hanya PIC utama.
