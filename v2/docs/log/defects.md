# Cacat yang ditemukan

Tingkat: journey gagal, perlu mengetik URL, atau jalan buntu = high. Waktu bukti adalah posisi di
video MP4; path bukti relatif terhadap direktori output. Bukti D-21–D-27 menunjuk rekaman sebelum perbaikan, yang sudah
ditimpa rekaman ronde perbaikan; waktu di baris **Status** menunjuk rekaman baru.

## D-28 — Menu "Move to" di Board membuat halaman gagal dimuat

- **Tingkat:** high
- **Journey:** J-T2 langkah 4 (desktop dan ponsel).
- **Status:** Diperbaiki. `DropdownMenuLabel` di menu "Move ‹judul› to…" kini dibungkus `DropdownMenuGroup`.
  J-T2 lulus di desktop (`videos/J-T2-memindahkan-task-project-di-board-sampai-done-1280.mp4` 1:36–1:42,
  langkah 4) dan ponsel (`videos/J-T2-memindahkan-task-project-di-board-sampai-done-360.mp4` 1:55–2:02).
  Notifikasi "Moved to ‹kolom›" dan "Approved “‹judul›”" diperiksa di region "Notifications" karena toast
  Base UI tidak memakai role `status`.
- **Gejala:** tombol "Move ‹judul› to…" pada kartu Board membuka menu, lalu seluruh halaman project berganti
  menjadi "Page couldn’t be loaded". Kartu tidak bisa dipindah lewat menu, sehingga alternatif keyboard untuk
  drag-and-drop tidak ada.
- **Penyebab:** `web/src/features/tasks/board/task-board.tsx` memakai `DropdownMenuLabel`
  (`Menu.GroupLabel` Base UI) tanpa `DropdownMenuGroup`; Base UI melempar "MenuGroupContext is missing".
- **Bukti:** tangkapan layar gagal sebelum perbaikan sudah ditimpa rekaman ronde perbaikan;
  `shots/J-T2-desktop/04-move-to-in-progress-kartu-pindah-ke-in-p.png` menunjukkan hasil setelah perbaikan.

## D-21 — Task project yang dibatalkan tetap tampil sebagai pekerjaan terbuka di My work

- **Tingkat:** high
- **Journey:** J-W3
- **Status:** Diperbaiki (ronde D-21–D-27). Task di project yang tidak aktif (dibatalkan) tidak lagi
  dihitung sebagai pekerjaan terbuka di `GET /me/tasks`, `GET /tasks?overdue=true`, Task terlambat
  dashboard, dan Workload; uji API `TestOpenWorkLeavesOutTasksOfCancelledProjects`. J-W3 lulus
  (`videos/J-W3-membatalkan-project-dengan-alasan-dan-semua-piha-1280.mp4` 1:34–1:47).
- **Detail:** Setelah supervisor membatalkan project, task project milik Dev Staff masih tampil di My work › All open dengan status "To do". Query My work hanya menyaring status task, bukan status project (api/db/queries/tasks.sql:19-45 dan :421-451), dan kartu tidak memakai project_status (web/src/features/my-work/components/my-task-card.tsx). Journey gagal di langkah 6.
- **Bukti:** `videos/J-W3-membatalkan-project-dengan-alasan-dan-semua-piha-1280.mp4` 1:35–1:59 (langkah 6), `shots/J-W3-desktop/06-staff-task-project-tidak-lagi-tampil-di-GAGAL.png`

## D-22 — Workload tidak bisa membuka task terbuka seseorang

- **Tingkat:** medium
- **Journey:** J-V3
- **Status:** Diperbaiki. Nama orang di Workload membuka panel "Open tasks · ‹nama›" (`?person=`,
  `GET /tasks?division_id&assignee_id&open=true`), dengan hak akses Workload yang sama. J-V3 memakai panel
  itu (`videos/J-V3-memindahkan-task-dari-anggota-yang-padat-ke-angg-1280.mp4` 0:45–1:25).
- **Detail:** Baris "Workload per person" berupa teks tanpa tautan (web/src/features/dashboard/components/workload-page.tsx:172-200), dan tidak ada daftar task divisi per penerima. Supervisor yang melihat anggota kelebihan beban tidak bisa langsung membuka task orang itu. Journey kembali ke task lewat Halaman terbuka karena supervisor baru saja membuatnya.
- **Bukti:** `videos/J-V3-memindahkan-task-dari-anggota-yang-padat-ke-angg-1280.mp4` 0:37–1:05 (langkah 2–3), `shots/J-V3-desktop/02-more-workload-operations-minggu-depan-ca.png`

## D-23 — Staff tidak bisa menemukan task miliknya yang sudah Done atau Rejected

- **Tingkat:** medium
- **Journey:** J-S8, J-V7
- **Status:** Diperbaiki. Filter Due My work punya pilihan "Done or rejected" (`GET /me/tasks?state=closed`,
  perubahan terbaru dulu, 25 per halaman dengan "Load more tasks"). J-S8 dan J-V7 memakainya
  (`videos/J-S8-…-1280.mp4` 2:52–3:00, `videos/J-V7-…-1280.mp4` 2:12–2:21).
- **Detail:** My work hanya memuat status terbuka dan filter Due tidak punya pilihan task selesai (web/src/features/my-work/components/due-filter.tsx:10-13). Task yang disetujui atau ditolak hanya bisa dibuka lagi lewat Halaman terbuka, yang menyimpan maksimal 8 tab (web/src/app/workspace-tabs/model.ts:3).
- **Bukti:** `videos/J-S8-menyelesaikan-task-sampai-done-setelah-revisi-li-1280.mp4` 2:41–2:59 (langkah 6–7), `shots/J-S8-desktop/07-buka-task-dari-open-pages-status-done-ri.png`; `videos/J-V7-menolak-task-dengan-alasan-dan-staff-melihat-aki-1280.mp4` 1:57–2:13 (langkah 7–8), `shots/J-V7-desktop/08-buka-task-lewat-open-pages-status-reject.png`

## D-24 — Event audit user tidak bisa dikaitkan ke user tertentu

- **Tingkat:** medium
- **Journey:** J-A2, J-A7
- **Status:** Diputuskan koordinator dan diperbaiki. Daftar audit tetap tanpa nama user target. Menu baris
  User › "Aktivitas" membuka Log audit dengan `?user_id=` (filter backend: event tentang dan oleh user itu,
  admin saja, tenant-scoped) dan chip "User ‹nama›" dari `GET /users/{id}`. J-A2 dan J-A7 memakai jalur
  itu (`videos/J-A2-…-1280.mp4` 0:57–1:09, `videos/J-A7-…-1280.mp4` 1:50–2:02).
- **Detail:** Untuk entitas User, daftar dan detail Log audit tidak menampilkan nama atau email (entityNameOf di web/src/features/audit/labels.ts), dan halaman User tidak punya tautan ke event user itu. Admin tidak bisa memastikan event "User diubah" milik siapa. Spec memakai event terbaru oleh Dev Admin dengan nilai sebelum/sesudah yang diharapkan.
- **Bukti:** `videos/J-A2-mengubah-role-user-dan-memastikan-aksesnya-ikut-1280.mp4` 0:58–1:22 (langkah 4), `shots/J-A2-desktop/04-log-audit-event-user-diubah-oleh-dev-adm.png`

## D-25 — Toast impor menghitung baris file, bukan record

- **Tingkat:** low
- **Journey:** J-K9
- **Status:** Diperbaiki. Toast menjumlah `summary.entities` (record), sama dengan pratinjau. J-K9 memeriksa
  "New 0 · Updated 1" persis (`videos/J-K9-…-1280.mp4` 1:38–1:42).
- **Detail:** Pratinjau menampilkan KPI 1 Updated, tetapi toast setelah konfirmasi menulis "New 0 · Updated 2", karena KPI yang sama ada di sheet KPI Detail dan KPI Utama. Toast menghitung result.rows (web/src/features/objective-import/components/import-page.tsx:601-608), sedangkan ringkasan pratinjau menghitung record.
- **Bukti:** `videos/J-K9-merevisi-target-kpi-massal-lewat-ekspor-dan-impo-1280.mp4` 1:39–1:44 (langkah 5), `shots/J-K9-desktop/05-konfirmasi-import-into-2027-impor-selesa.png`

## D-26 — Toast akun sebelumnya tetap tampil setelah ganti akun

- **Tingkat:** low
- **Journey:** J-W1
- **Status:** Diperbaiki. Reset sesi (keluar, keluar di tab lain, sesi habis) menutup semua toast
  (`toast.closeAll()` di `resetSessionCache`). J-W1 langkah 3 memeriksanya, juga dalam mode cepat.
- **Detail:** Supervisor membuat task, keluar, lalu staff masuk di tab yang sama: toast "Task … created" milik supervisor masih tampil di sesi staff. Sign out mengosongkan cache query tetapi tidak menutup toast (web/src/app/sign-out.ts:22-37). Di perangkat bersama, judul record user sebelumnya terlihat oleh user berikutnya.
- **Bukti:** `evidence/J-W1-desktop-mode-cepat-00-toast-akun-sebelumnya.png`

## D-27 — Menu baris User tertutup saat daftar dimuat ulang

- **Tingkat:** low
- **Journey:** J-A7
- **Status:** Direproduksi dan diperbaiki. Bila user mengetik di pencarian lalu membuka menu baris sebelum
  pencarian diterapkan, filter berganti dan DataTable mengganti baris dengan skeleton, sehingga menu
  ter-unmount. Kini baris yang ada tetap terpasang (redup, `aria-busy`) sampai data baru tiba; key baris
  tetap id. Refetch di latar dengan filter yang sama memang tidak menutup menu. Uji regresi
  `journeys/regression/D-27-user-row-menu.spec.ts` (filter ulang dengan respons ditunda, dan refetch latar
  setelah data basi) gagal sebelum perbaikan dan lulus sesudahnya.
- **Detail:** Satu kali, klik "Keluarkan user dari semua perangkat" tepat setelah halaman User terbuka gagal karena daftar dimuat ulang dan menu yang terbuka ikut tertutup. Spec kini menunggu daftar selesai dimuat sebelum membuka menu baris.
- **Bukti:** `videos/J-A7-menonaktifkan-user-yang-keluar-dari-organisasi-1280.mp4` 1:17–1:35 (langkah 3, run lulus), `shots/J-A7-desktop/03-user-menu-baris-keluarkan-user-dari-semu.png`

## Cacat ronde sebelumnya

Cacat berikut ditemukan di ronde sebelumnya dan sudah diperbaiki, kecuali bagian D-13 tentang Start
timer dan Link knowledge pada task In review atau project batal, yang ditolak sesuai keputusan tercatat
di [keputusan arsitektur](../decisions/README.md). Rekaman ronde itu sudah ditimpa, dan beberapa journey di kolom terakhir sudah
digabung.

| ID | Cacat | Journey saat ditemukan |
|---|---|---|
| D-1 | "Fill all (n)" hanya mengisi satu periode per KPI; KPI tetap terlambat | J-K6 |
| D-2 | Konteks nav hilang setelah muat ulang Detail KPI | J-K3 |
| D-3 | Toast "‹tab› closed · Undo" otomatis menumpuk dan menutupi aksi | J-M3, J-S1, J-S3, J-S4, J-M1, J-A1 |
| D-4 | Setelah keputusan review, pesan sukses tampil di bawah task berikutnya | J-V2, J-S6, J-M3 |
| D-5 | Misi baru tersembunyi di header divisi tanpa penanda | J-K1 |
| D-6 | Membuka record dari daftar memindahkan nav/breadcrumb ke area pemilik | J-R1, J-M1, J-S2, J-W1, J-V2, J-K4 |
| D-7 | Dokumen knowledge tidak bisa ditautkan ke KPI dari halamannya sendiri | J-W2 |
| D-8 | Workload terbuka di divisi lain, Overdue > Open | J-V3 |
| D-9 | Angka header divisi basi setelah perubahan | J-A1 |
| D-10 | Memperpendek masa retensi log audit tanpa peringatan | J-W4 |
| D-11 | Log audit di ponsel: form filter memenuhi layar, ikon aksi tanpa label | J-A3 |
| D-12 | Fakta header "Objectives 2026" mengabaikan tahun terpilih | J-K7, J-K1 |
| D-13 | Aksi utama yang tidak cocok dengan konteks | J-R1, J-V2, J-S5, J-W3 |
| D-14 | Antrean review: waktu tunggu tidak cocok, nama project terpotong, bar keputusan menutupi catatan | J-V1 |
| D-15 | Unduh .docx tersembunyi di menu "…", istilah berbagi tidak konsisten | J-W5 |
| D-16 | Activity tanpa isi penting | J-W3, J-V5 |
| D-17 | Objective/KPI: banyak tombol primer, angka cakupan membingungkan, chip ringkasan tidak ikut filter | J-K5, J-V0b, J-V4 |
| D-18 | Format tanggal dan istilah tidak konsisten | J-M2, J-M4, J-M5, J-K2 |
| D-19 | Label tab halaman terbuka ganda/tidak konsisten | J-A1, J-N1, J-K2 |
| D-20 | KPI bulanan baru langsung "Check-in late" 11 periode; prefix "±" di field nilai ponsel | J-V0, J-K6 |
