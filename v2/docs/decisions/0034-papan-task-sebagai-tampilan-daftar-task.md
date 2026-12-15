# 0034. Papan task sebagai tampilan kedua daftar task

Status: Diterima

## Konteks

User perlu melihat task per status dan memindahkannya tanpa membuka setiap task. Layar papan yang
terpisah akan menduplikasi filter dan data daftar task.

## Keputusan

Papan task adalah tampilan kedua dari daftar task yang sama, bukan layar sendiri. Papan ada di
Pekerjaan saya, Detail project, dan Divisi › Task, dan dipilih lewat grup **Tampilan** (**Daftar** /
**Papan**) yang disimpan di URL (`?view=board`).

- Kolom: Belum dikerjakan, Sedang dikerjakan, Dalam review, Perlu revisi, Selesai. Ditolak hanya
  tampil bila tombol **Ditolak** ditekan (`?rejected=show`).
- Setiap kolom memuat datanya sendiri (`GET /tasks?status=` dengan cakupan `project_id`,
  `assignee_id`, atau `division_id`), 50 kartu per halaman dengan **Muat lainnya**; papan tidak
  pernah memuat semua task.
- Kartu: judul (link ke detail task), avatar PIC, tenggat dengan tanda terlambat, dan induk
  (KPI, atau project di luar Detail project). Tata letak dan isi kartu: lihat
  [Pola layar: papan task](../design/screen-patterns.md#papan-task).
- Memindahkan kartu memakai transisi yang sudah ada: ke Belum dikerjakan atau Sedang dikerjakan =
  ubah status (optimistic update, dikembalikan bila API menolak); ke Dalam review = dialog
  **Ajukan review**; ke Selesai, Perlu revisi, atau Ditolak hanya lewat keputusan reviewer (dialog
  keputusan bila pemirsa reviewer task itu). Pindah yang tidak valid mengembalikan kartu dan
  menampilkan toast berisi alasannya.
- Selain seret dan lepas (HTML5 native, tanpa dependensi baru), setiap kartu punya tombol menu
  **Pindahkan ke…** yang bisa dipakai dengan keyboard dan sentuhan (WCAG 2.2 SC 2.5.7).
- Kode papan dimuat lazy (chunk `task-board`, sekitar 11 kB; dialog keputusan papan terpisah).
  Batas WIP tidak dipakai.

## Konsekuensi

- Papan memakai transisi status yang sama dengan daftar, jadi aturan review tetap berlaku.
- Tempat papan di setiap layar tercatat di [peta layar per journey](../plans/web-screen-map.md).
