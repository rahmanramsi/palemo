# 0037. Review opsional dan urutan kartu di papan task

Status: Diterima, diganti sebagian oleh [0048](0048-papan-task-bebas-dan-review-tidak-menahan.md),
[0058](0058-dua-belas-pemangkasan-fitur.md), [0059](0059-anggota-divisi-boleh-mengubah-task.md), dan
[0062](0062-perlu-review-hanya-di-task.md)

Bagian yang diganti 0058: papan di Divisi › Task, dan task yang disalin dari template project.
Bagian yang diganti 0059: siapa yang boleh mengubah dan memindahkan task terbuka, serta nama izin untuk
mematikan tanda review.
Bagian yang diganti 0062: tanda review di project dan objective, dan pengaruhnya ke task.

Keputusan ini mengganti sebagian [0022](0022-supervisor-per-divisi-manager-global-review-per-task.md)
(setiap task wajib direview dan menjadi `done` hanya lewat review yang disetujui) dan sebagian
[0034](0034-papan-task-sebagai-tampilan-daftar-task.md) (perpindahan di papan terbatas pada transisi
review).

## Konteks

Aturan lama mewajibkan review untuk setiap task, termasuk task kecil yang tidak perlu diperiksa orang
lain. Akibatnya, papan task hanya bisa memindahkan kartu ke Belum dikerjakan, Sedang dikerjakan, atau
Dalam review, dan kolom Selesai hanya tercapai lewat keputusan reviewer. Urutan kartu di dalam kolom
juga tidak tersimpan.

Pemilik produk menyetujui pengelolaan task yang lebih longgar, seperti papan Trello: tim memindahkan
kartu dengan bebas, mengatur urutannya, dan memakai review hanya untuk pekerjaan yang memerlukannya.
Batasan yang tetap berlaku: isolasi tenant, otorisasi di backend, audit dengan aktor dari sesi, dan
idempotency untuk aksi yang bisa diulang.

## Keputusan

### Review opsional

- Task punya kolom `tasks.review_required` (bawaan `false`). Review wajib bila task ditandai, atau
  bila induknya mewajibkan review: `projects.review_required`, atau `objectives.review_required`
  untuk task di bawah KPI objective tersebut.
- Nilai induk menjadi nilai awal saat task dibuat, dan dipaksa menyala saat task dipindah ke induk
  yang mewajibkan review. Mengubah tanda di induk tidak mengubah task yang sudah ada. Task yang
  disalin dari template project mendapat nilai project.
- Selama induk mewajibkan review, tanda task tidak bisa dimatikan oleh siapa pun
  (`422 review_required_by_parent`).
- Menyalakan tanda boleh dilakukan oleh siapa pun yang boleh mengubah task (`ActionTaskUpdate`: sejak
  0059 setiap anggota divisi, manager, dan admin).
- Mematikan tanda boleh dilakukan oleh admin, manager, supervisor divisi, dan pembuat, tetapi tidak
  pernah PIC task itu (`ActionTaskTurnOffReview`; sebelum 0059 `ActionTaskSetReviewers`), atau oleh orang
  yang menyalakannya (`tasks.review_required_by`). PIC tidak bisa mematikan review yang diwajibkan
  induk atau orang lain, tetapi bisa membatalkan tanda yang ia nyalakan sendiri.
- Tanda project diubah oleh pemegang `ActionProjectSetPeople` (admin, manager, supervisor). Pembuat
  project boleh menyalakannya saat membuat project. Tanda objective diubah oleh pemegang
  `ActionObjectiveWrite`.
- Untuk task yang mewajibkan review, aturan 0022 tetap berlaku: `done` hanya lewat review yang
  disetujui, dan self-review dilarang. Urutan reviewer tidak berubah.

### Transisi status

Status dipindah lewat `POST /tasks/{id}/move` (body `{status?, after_id?, before_id?}`,
`Idempotency-Key` wajib, respons `TaskDetail`). Tabel berikut berlaku untuk task dengan dan tanpa
review wajib, kecuali disebut lain.

| Dari | Ke | Aturan |
|---|---|---|
| `todo`, `in_progress`, `revision` | `todo`, `in_progress` | Diizinkan. |
| `todo`, `in_progress`, `revision` | `done` | Hanya tanpa review wajib: `completed_at` diisi dan timer task dihentikan. Dengan review wajib: `409 invalid_status_transition`. |
| `todo`, `in_progress`, `revision` | `review` | Mengajukan review dengan catatan kosong lewat urutan reviewer yang sama dengan `submitTask` (`422 task_unassigned`, `422 no_eligible_reviewer`). Tanpa review wajib, ini review ad hoc. |
| `done` | `todo`, `in_progress` | Membuka kembali task (`completed_at` dikosongkan), hanya tanpa review wajib. Dengan review wajib, `done` final (`409 task_closed`). |
| `done` | `review` | Ditolak; buka kembali task lebih dulu. |
| apa pun | `revision`, `rejected` | Hanya lewat keputusan reviewer (`409 invalid_status_transition`). |
| `review` | apa pun | Hanya lewat keputusan reviewer (`409 task_in_review`). |
| `rejected` | apa pun | Final (`409 task_closed`). |

Pindah ke atau dari `done` untuk task di bawah KPI objective tahun yang sudah lewat hanya untuk admin
(`403 objective_year_closed`), sama dengan persetujuan review.

### Siapa yang boleh memindahkan

Sejak 0059 aturan ini hanya berlaku untuk task Selesai atau Ditolak. Task terbuka boleh dipindahkan
setiap anggota divisi.

`ActionTaskMove` berlaku untuk status dan urutan: admin, manager, supervisor divisi, pembuat, setiap
PIC, dan anggota tim task.

- Task project: orang di `project_people` (role apa pun) atau pembuat project.
- Task KPI dan task lepas: anggota divisi task.

Orang lain di divisi itu mendapat `403`. Orang yang tidak bisa membaca divisi itu dan user tenant lain
mendapat `404`.

### Pengajuan dari papan

Melepas kartu di kolom Dalam review langsung mengajukan review dengan catatan kosong, tanpa dialog.
Toast menawarkan aksi untuk menambah catatan bagi reviewer lewat `POST /reviews/{id}/notes`
(`{submit_notes}`; hanya pengaju, hanya selama review `pending`, `Idempotency-Key` wajib). Trigger
`reviews_guard_update` mengizinkan `submit_notes` berubah selama review `pending`. Dialog
**Ajukan review** tetap ada di Detail task.

### Urutan kartu

- Kolom `tasks.board_rank text COLLATE "C"` menyimpan rank pecahan leksikografis: alfabet `0-9A-Za-z`,
  tidak pernah diakhiri `0`, paling panjang 1.000 karakter (dijaga constraint `CHECK`).
- Trigger `BEFORE INSERT` memberi task baru rank `'1' || <uuidv7 hex> || 'V'`. Rank ini berurutan
  menurut waktu, sehingga kartu baru masuk ke bawah kolom.
- `POST /tasks/{id}/move` menerima `after_id` (kartu tepat di atas) dan/atau `before_id` (kartu tepat
  di bawah). Dengan `after_id`, server mengambil rank berikutnya yang ada di atasnya di seluruh tenant
  (tanpa kartu yang dipindah) sebagai batas atas, lalu menghitung titik tengahnya. Dengan `before_id`
  saja, server mengambil rank sebelumnya sebagai batas bawah.
- Setiap task punya satu rank global, bukan per kolom atau per tampilan. Urutan relatif dua task sama
  di setiap papan: Pekerjaan saya, Divisi › Task, dan Detail project.
- Mengubah urutan tidak menaikkan `version`.
- Bila celah habis (rank akan melebihi 1.000 karakter), server menolak dengan
  `409 board_order_exhausted`.
- `GET /tasks?sort=board` mengurutkan menurut `(board_rank, id)` dan bisa digabung dengan semua filter
  lain kecuali `overdue`. Tampilan Daftar tetap dikelompokkan menurut tenggat.

### Konkurensi dan audit

- Move mengambil `TaskMoveLock` (task, `FOR UPDATE`), lalu project (`TaskProjectParent`,
  `FOR SHARE`). Hanya bila urutan berubah, move mengambil advisory lock transaksi per tenant
  (`TaskLockBoardRanks`) sebelum membaca rank tetangga, sehingga dua move ke celah yang sama mendapat
  rank berbeda. Keputusan review juga mengunci task lebih dulu, jadi move dan keputusan yang
  bersamaan berjalan berurutan.
- Audit mencatat `task.move` (status, versi, dan `completed_at` sebelum dan sesudah) dan
  `task.reorder` (`board_rank` sebelum dan sesudah) dengan aktor dari sesi. Pengajuan lewat papan juga
  mencatat `task.submit` dan `review.submit`. Menambah catatan mencatat `review.update_notes` dengan
  panjang catatan saja.

### Migrasi data

Migrasi `000043` mengisi data lama per tenant:

- `review_required = true` untuk task berstatus `review`, `revision`, `done`, atau `rejected`, task
  yang punya baris review, dan task yang punya reviewer di `task_reviewers`. Task lain `false`.
- `review_required_by` kosong untuk semua baris lama, sehingga dihitung sebagai "diwajibkan orang
  lain".
- Tanda di project dan objective bernilai `false`.
- `board_rank` diisi `'0' || lpad(<nomor urut>, 12, '0') || 'V'`, dengan nomor urut per tenant menurut
  `(position, created_at, id)`. Awalan `0` menempatkan task lama sebelum task baru.
- Trigger `updated_at` dimatikan selama pengisian, sehingga `updated_at` task lama tidak berubah.

### Kontrak API

Semua perubahan bersifat tambahan: `Task.review_required`, `TaskDetail.review_required_by_parent`,
`TaskPermissions.can_move`, `TaskPermissions.can_change_review_required`, `TaskPermissions.move_targets`
(daftar `TaskStatus` yang boleh dituju pemanggil), `ProjectDetail.review_required`,
`ObjectiveDetail.review_required`, input `review_required` di create dan update, `GET /tasks?sort=board`,
`POST /tasks/{id}/move`, dan `POST /reviews/{id}/notes`.

## Konsekuensi

- Task tanpa review wajib bisa selesai dan dibuka kembali tanpa reviewer. Dashboard dan progres yang
  memakai `done` dan `completed_at` ikut berubah saat task dibuka kembali.
- Organisasi yang ingin semua pekerjaan direview harus menyalakan tanda di project atau objective.
  Tanda itu tidak berlaku surut untuk task yang sudah ada.
- Klien membaca `permissions.move_targets` dan `permissions.can_move` untuk menampilkan target pindah.
  Otorisasi tetap di API.
- Rank global membuat urutan konsisten di semua papan, tetapi semua pengurutan ulang dalam satu tenant
  berbagi satu advisory lock. Bila antrean di lock itu terlihat di produksi, tinjau ulang cakupan lock
  atau rank per tampilan.
- Celah rank bisa habis setelah banyak penyisipan di titik yang sama. Belum ada proses penyeimbangan
  ulang rank; `409 board_order_exhausted` menandai kebutuhan itu.
- Urutan lock lengkap ada di
  [Konkurensi dan urutan lock](../explanation/concurrency-and-locks.md#task-project-dan-review).
