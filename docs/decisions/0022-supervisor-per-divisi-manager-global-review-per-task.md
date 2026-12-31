# 0022. Supervisor per divisi, manager global, dan review per task

Status: Diterima, diganti sebagian oleh [0037](0037-review-opsional-dan-urutan-papan-task.md), [0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md), dan [0059](0059-anggota-divisi-boleh-mengubah-task.md)

Bagian yang diganti: kewajiban review untuk setiap task dan aturan bahwa task menjadi `done` hanya
lewat review yang disetujui. Review kini wajib hanya bila task atau induknya menandainya; lihat
[0037](0037-review-opsional-dan-urutan-papan-task.md). Siapa yang mengatur reviewer task diganti oleh
[0059](0059-anggota-divisi-boleh-mengubah-task.md).

## Konteks

Setiap divisi dipimpin satu orang atau lebih. Manager memantau semua divisi. Hasil kerja harus
diperiksa orang lain sebelum dianggap selesai, tanpa membuat review berlapis untuk objective, KPI,
dan project.

## Keputusan

- **Supervisor ditugaskan ke divisi** lewat `division_supervisors` (`division_id`, `user_id`; user
  ber-role `supervisor` di tenant yang sama). Seorang supervisor bisa memegang beberapa divisi, dan
  satu divisi boleh punya lebih dari satu supervisor. "Supervisor divisi X" berarti ada baris
  penugasan. Tim hanya kelompok orang tanpa pimpinan.
- **Manager berlaku global**: role `manager` berhak atas semua divisi di tenant tanpa penugasan.
  Rancangan `division_managers` tidak dipakai.
- **Review per task**: `reviews` hanya untuk task. Objective, KPI, dan project tidak punya review
  sendiri. Setiap task wajib direview, termasuk task lepas. Task berpindah ke `done` hanya lewat
  review yang disetujui.
- Reviewer ditentukan dengan urutan berikut:
  1. reviewer yang ditetapkan di task itu (`task_reviewers`, paling banyak 5, diisi lewat
     `reviewer_ids`);
  2. reviewer yang ditetapkan di objective atau project (`objective_people` atau `project_people`);
  3. supervisor divisi task, sebagai antrean bersama bila supervisornya lebih dari satu;
  4. bila PIC utama seorang supervisor: antrean bersama semua manager, siapa pun yang memutuskan lebih
     dulu;
  5. bila PIC utama seorang manager: admin.
- Semua PIC task dan pengaju selalu dilewati; self-review dilarang. Pool yang kosong setelah
  pengecualian turun ke level berikutnya.
- Logika ini ada di paket `internal/reviewroute` (`Load`, `Compute`, `Reroute`) dan dipakai bersama
  oleh pengajuan review dan detail task.
- Pool `task_reviewers` diperiksa langsung terhadap tabel `task_reviewers` saat memutuskan, tidak lewat
  snapshot `review_reviewers`. Di API, pool ini tampil sebagai `reviewer_scope` `assigned_reviewers`
  dengan daftar `reviewers` dari task, sehingga enum kontrak tidak berubah.
- Bila reviewer task atau PIC berubah saat review masih `pending`, `reroute` menghitung ulang pool
  review itu (audit `review.reroute` dengan before/after `reviewer_pool`). Trigger
  `reviews_guard_update` hanya mengizinkan perubahan `reviewer_pool` selama status tetap `pending`.
- Keputusan review membaca ulang review setelah task dikunci, sehingga kelayakan reviewer selalu
  dihitung dari reviewer yang berlaku saat keputusan dibuat.
- Detail task menampilkan reviewer efektif (`reviewers`) dan sumbernya (`reviewer_source`: `task`,
  `project`, `objective`, `division_supervisors`, `managers`, atau `admins`).
- Reviewer task diatur oleh setiap anggota divisi task, termasuk PIC, serta manager dan admin
  (`ActionTaskSetReviewers`, [0059](0059-anggota-divisi-boleh-mengubah-task.md)). Semula hanya supervisor
  divisi, manager, admin, dan pembuat task. Override yang berisi PIC tetap ditolak dengan
  `422 reviewer_is_pic`.
  Orang di luar `ProjectAssignableUsers` ditolak dengan `422 reviewer_not_allowed`.
- **Dashboard ringkasan**: manager dan admin melihat semua divisi; supervisor melihat divisi yang ia
  pegang. Tidak ada role executive.

## Konsekuensi

- Riwayat review tidak pernah ditimpa: setiap pengajuan membuat review baru.
- Urutan lock untuk keputusan review ada di
  [Konkurensi dan urutan lock](../explanation/concurrency-and-locks.md#task-project-dan-review).
