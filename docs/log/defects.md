# Cacat yang ditemukan

Tingkat: journey gagal, perlu mengetik URL, atau jalan buntu = high. Waktu bukti adalah posisi di
video MP4; path bukti relatif terhadap direktori output. Bukti D-21–D-27 menunjuk rekaman sebelum perbaikan, yang sudah
ditimpa rekaman ronde perbaikan; waktu di baris **Status** menunjuk rekaman baru.

## D-43 — Pembaca layar menyebut reviewer task sebagai "PIC"

- **Tingkat:** low
- **Journey:** ditemukan di snapshot aksesibilitas J-S11 langkah 4 (desktop, run penuh ronde 4); journey tidak gagal karenanya.
- **Status:** Diperbaiki (gerbang akhir ronde 4). `PicAvatars` menerima `kind="reviewer"` dan teks pembaca layarnya menjadi
  "Reviewer: ‹nama›"; dipakai di properti Reviewer Detail task. Test `tests/pic-avatars-kind.test.tsx`.
- **Gejala:** bila task punya lebih dari satu reviewer, nilai Reviewer di panel properti berisi teks tersembunyi "PIC: Dev
  Supervisor and W2 Smoke Sup …". Pembaca layar membacanya sebagai PIC, dan `getByText(/^PIC: /)` bisa menemukan
  reviewer, bukan PIC.
- **Bukti:** `/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/r4/run1/test-results-pool/J-S11-J-S11-Membuat-kartu--36db5-detail-lalu-mengarsipkannya-desktop/error-context.md`.

## D-42 — "Part of" di panel properti hanya menampilkan ikon, KPI induk tidak bisa dibuka

- **Tingkat:** high
- **Journey:** J-R2 langkah 6 (desktop, run penuh ronde 4, 2026-12-23).
- **Status:** Diperbaiki (gerbang akhir ronde 4). Kontrol "Part of" yang bisa diubah kini memberi nilai (ikon, nama, tautan)
  sisa lebar baris dan tombol pemicu hanya selebar ikonnya bila task sudah tertaut
  (`data-task-part-of-control="linked"`, dikecualikan dari aturan lebar penuh `alignedControls` di `task-properties.tsx`).
- **Gejala:** di Detail task dengan panel properti di kanan, task yang tertaut ke KPI atau project menampilkan "Part
  of" hanya berupa ikon. Nama KPI tidak terlihat dan tautannya berukuran nol, sehingga PIC tidak bisa kembali ke KPI
  berisiko dari task tindak lanjut. Penyebabnya, tombol pemicu yang bisa diubah dipaksa selebar baris (`w-full`, `shrink-0`)
  dan mendesak nilai di sebelahnya sampai lebarnya nol. Muncul sejak susunan panel properti ADR 0063.
- **Bukti:** `/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/r4/run1/shots/J-R2-desktop/06-buka-task-lalu-ikuti-part-of-kembali-ke-GAGAL.png`.

## D-41 — Toast "‹tab› closed · Reopen" menutup bar keputusan review

- **Tingkat:** high
- **Journey:** J-M3 langkah 6, J-V2 langkah 3, J-S8 langkah 2 (desktop, run pool ronde 2). Lulus saat dijalankan sendiri
  dengan sedikit tab terbuka.
- **Status:** Diperbaiki (thr_dipd5eeerr). J-M3, J-V2 (desktop dan ponsel), dan J-S8 lulus dengan tempo manusiawi dan pada run penuh ronde 3.
  di halaman pendek bar berhenti di atas tepi bawah layar, sedangkan offset toast tetap dihitung dari tepi bawah layar.
  Selama ada toast, viewport toast kini mengukur posisi bar aksi yang menempel (`[data-detail-bar]`,
  `[data-sticky-footer]`) dan menaruh toast 12 px di atasnya (`toast-clearance.ts`, test `toast-clearance.test.ts`).
  Diperiksa di salinan API/DB sendiri dengan toast tab yang tertutup: 1280×800 (bar di tepi bawah dan di halaman pendek)
  dan 360×740, toast tidak menutupi bar.
- **Gejala:** saat batas Halaman terbuka menutup tab tertua, toast "‹nama tab› closed" dengan **Reopen** muncul di kanan
  bawah tepat di atas bar keputusan yang menempel di halaman keputusan review. Tombol **Approve task** dan
  **Request revision** tertutup minimal 15 detik, sehingga reviewer tidak bisa memutuskan sampai toast ditutup.
  Aturan toast tidak boleh menutupi bar aksi yang menempel sudah ada untuk ponsel (N-1) dan juga berlaku di sini.
- **Bukti:** `/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/journeys-final2/shots/J-M3-desktop/06-klik-approve-task-GAGAL.png`,
  `…/J-V2-desktop/03-approve-task-konfirmasi-GAGAL.png`, `…/J-S8-desktop/02-supervisor-meminta-revisi-dengan-catatan-GAGAL.png`.

## D-29 — Kontrol Status di Detail task membuat halaman gagal dimuat

- **Tingkat:** high
- **Journey:** J-S10 langkah 7, J-S4 langkah 3 (desktop dan ponsel), J-T2 langkah 4 (ponsel). Gerbang akhir 2026-12-19.
- **Status:** Diperbaiki (thr_mwkwpcxctk). J-S10, J-S4 (desktop dan ponsel), dan J-T2 (ponsel) lulus pada run 2026-12-19 ronde 2.
- **Gejala:** membuka kontrol Status di Detail task mengganti halaman menjadi "Page couldn’t be loaded". Tanpa
  seret, status tidak bisa diubah, padahal pindah kolom tanpa seret lewat Detail task
  ([0056](../decisions/0056-papan-dan-kartu.md)). Di ponsel tidak ada jalan lain.
- **Dugaan penyebab:** konsol "MenuGroupContext is missing" (Base UI `Menu.GroupLabel` tanpa `Menu.Group`), sama
  dengan D-28.
- **Bukti:** `shots/J-S10-desktop/07-buka-kartu-status-done-tanpa-review-kart-GAGAL.png`,
  `shots/J-S4-mobile/03-buka-sub-tugas-pertama-lalu-pindahkan-ke-GAGAL.png`,
  `shots/J-T2-mobile/04-pindahkan-ke-in-progress-seret-di-deskto-GAGAL.png`.

## D-30 — Supervisor tidak punya Kinerja dan Beban kerja

- **Tingkat:** high
- **Journey:** J-V3 langkah 2 (desktop dan ponsel), J-A2 langkah 7 (desktop dan ponsel).
- **Status:** Diperbaiki. Rail supervisor memuat Performance dan Workload; J-V3 dan J-A2 (desktop dan ponsel) lulus pada ronde 2.
- **Gejala:** rail supervisor hanya berisi My division, Review queue, Tasks, My KPIs, dan Knowledge. Tabel role di
  [0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md) memberi supervisor **Kinerja** dan
  **Beban kerja** di Lainnya. Workload hanya tercapai dengan mengetik URL, dan agen fase 1 melaporkan `/workload`
  menjawab "Page not available".
- **Bukti:** `shots/J-V3-desktop/02-rail-workload-operations-minggu-depan-ca-GAGAL.png`,
  `shots/J-A2-desktop/07-pengguna-menu-baris-aktivitas-log-audit-GAGAL.png`.

## D-31 — Daftar Decided di Antrean tinjauan timeout di bawah beban

- **Tingkat:** high
- **Journey:** J-V2 langkah 6 (desktop dan ponsel), J-V7 langkah 5, J-T1 langkah 9, J-M3 langkah 6, J-S8 langkah 2
  pada run pool 6 worker; lulus saat dijalankan sendiri.
- **Status:** Diperbaiki. Index baru `000075_reviews_decided_division_idx`, dan database pool kini di-`ANALYZE` setelah reset dan clone (`reset-db.sh`, `pool.sh`). Ronde 2: 0 jawaban `503` di log API pool; J-T1, J-V7, dan Decided di J-V2 lulus.
- **Gejala:** `GET /api/v1/me/reviews?status=decided` menjawab `503 query_timeout` setelah sekitar 5 detik (15 kali di
  log API pool). Halaman tetap menampilkan baris yang menunggu di bawah judul "Decided reviews" tanpa pesan galat.
- **Bukti:** `pool/api-81*.log` (cari `"status":503`), `shots/J-V2-desktop/06-decided-task-yang-disetujui-berstatus-do-GAGAL.png`.

## D-32 — Kontrol simpul Peta tujuan tidak bisa diklik dengan mouse

- **Tingkat:** high
- **Journey:** J-V8 langkah 2.
- **Status:** Diperbaiki. J-V8 lulus pada ronde 2.
- **Gejala:** tombol lipat/buka, tambah misi, objective, dan KPI di simpul peta tidak menerima klik; pane
  `.react-flow__renderer` menangkap pointer dan `.react-flow__nodes` memakai `pointer-events: none`. Hanya fokus
  keyboard + Enter yang bekerja ([0057](../decisions/0057-peta-tujuan-divisi.md)).
- **Bukti:** `shots/J-V8-desktop/02-lipat-lalu-buka-simpul-objective-dan-sim-GAGAL.png`,
  `videos/J-V8-membaca-peta-tujuan-divisi-dan-menambah-objectiv-1280.mp4`.

## D-33 — Task Rejected menampilkan Submit for review sebagai aksi utama

- **Tingkat:** medium
- **Journey:** J-V7 langkah 8 (desktop dan ponsel, juga saat dijalankan sendiri).
- **Status:** Diperbaiki. J-V7 (desktop dan ponsel) lulus pada ronde 2.
- **Gejala:** task berstatus Rejected masih menawarkan **Submit for review** di Detail task
  ([0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md)).
- **Bukti:** `videos/J-V7-menolak-task-dengan-alasan-dan-staff-melihat-aki-1280.mp4`; run sendiri di
  `/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/journeys-solo2/shots/J-V7-desktop/`.

## D-34 — Tunda tidak menampilkan toast dengan Urungkan

- **Tingkat:** medium
- **Journey:** J-S20 langkah 8.
- **Status:** Diperbaiki. J-S20 lulus pada ronde 2.
- **Gejala:** setelah **Snooze** dari baris Kotak masuk atau menu ⋯ Detail task tidak ada toast "Snoozed" dengan
  **Undo**, padahal [0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md) memberi urungkan 10 detik.
- **Bukti:** `shots/J-S20-desktop/08-baris-task-snooze-1-day-lalu-undo-di-toa-GAGAL.png`.

## D-35 — "All at risk" dari Kinerja menyorot Divisi

- **Tingkat:** medium
- **Journey:** J-M1 langkah 3 (desktop dan ponsel).
- **Status:** Diperbaiki. J-M1 (desktop dan ponsel) lulus pada ronde 2.
- **Gejala:** daftar "All at risk" yang dibuka dari Performance menyorot **Divisions** di panel Organization,
  bukan **Performance**.
- **Bukti:** `shots/J-M1-desktop/03-all-at-risk-jumlah-baris-daftar-sama-den-GAGAL.png`.

## D-36 — Baris divisi terarsip membuka divisi aktif

- **Tingkat:** medium
- **Journey:** J-A5 langkah 5.
- **Status:** Diperbaiki untuk baris divisi; J-A5 lulus pada ronde 2. Tab Halaman terbuka untuk divisi terarsip masih menampilkan divisi aktif (diketahui, di luar lingkup ronde ini).
- **Gejala:** di Organisasi › Divisi dengan filter Diarsipkan, mengklik baris divisi terarsip membuka halaman divisi
  aktif, bukan divisi yang diklik.
- **Bukti:** `videos/J-A5-mengarsipkan-dan-memulihkan-divisi-1280.mp4`, `records/J-A5-desktop.json`.

## D-37 — Halaman Anggota divisi tidak menampilkan tim anggota

- **Tingkat:** medium
- **Journey:** J-A1 langkah 6, J-A6 langkah 3.
- **Status:** Diperbaiki. J-A1 dan J-A6 lulus pada ronde 2.
- **Gejala:** Divisi › Anggota menampilkan nama dan peran tanpa tim, sehingga admin tidak bisa memastikan tim
  anggota baru dari halaman itu ([peta layar](../plans/web-screen-map.md), Divisi › Anggota).
- **Bukti:** `shots/J-A1-desktop/06-muat-ulang-supervisor-tim-serta-anggota-GAGAL.png`.

## D-38 — Aktivitas user tidak mencatat perubahan peran keanggotaan

- **Tingkat:** medium
- **Journey:** J-A2 langkah 7 (dilaporkan agen fase 1; di run akhir langkah itu gagal lebih dulu pada D-30).
- **Status:** Diperbaiki (migrasi `000076`, `000077`). J-A2 langkah 7 menemukan event "Peran anggota divisi diubah" pada ronde 2.
- **Gejala:** Pengguna › menu baris › Aktivitas tidak memuat event `division.member_role` saat staff dijadikan
  supervisor divisi.

## D-39 — Halaman Divisi melebar ke samping di 768 px

- **Tingkat:** medium
- **Sumber:** cek browser gerbang akhir (staff, supervisor, manager; tema terang).
- **Status:** Diperbaiki. Cek browser ronde 2: 0 halaman dengan scroll samping dari 75 screenshot (360, 768, 1280).
- **Gejala:** di lebar 768 px baris filter (List/Map, tahun, misi, risiko) dan tabel Objective melebihi lebar
  halaman sehingga dokumen bisa di-scroll ke samping; kolom KPIs dan filter risiko terpotong.
- **Bukti:** `/Users/vantage/.bb/thread-storage/thr_etptwjcdgz/final-check/supervisor-division-768-light.png`,
  `staff-division-768-light.png`, `manager-divisions-768-light.png`.

## D-40 — Nama aksesibel Antrean tinjauan di rail diawali koma

- **Tingkat:** low
- **Journey:** J-S6, J-S8, J-M3 (pencocokan label).
- **Status:** Diperbaiki. Nama aksesibel kini "Review queue, ‹n› waiting".
- **Gejala:** tautan rail bernama ", 33 waiting Review queue" karena badge dirender sebelum label
  (`web/src/app/shell/rail.tsx`, `RailBadge`).

## Temuan kecil lain dari gerbang akhir

Dilaporkan agen saat menjelajah, tidak diperiksa oleh journey: pemilih anggota tim menawarkan orang yang bukan
anggota divisi lalu gagal saat disimpan ("Pilih orang lain"); peran organisasi kosong tampil "Tidak ada"; daftar
Knowledge "This division" tetap "Loading…" untuk user tanpa divisi.

**Status:** Diperbaiki. Pemilih anggota tim memakai `GET /people?division_id=‹divisi tim›`, sehingga hanya anggota
divisi tim yang ditawarkan. Peran organisasi kosong tampil "Tanpa peran organisasi" di tabel dan kartu Pengguna,
sesuai peta layar. Knowledge "This division" untuk user tanpa divisi menampilkan "No division yet". Tanpa uji unit;
dicek di browser 1280 dan 360 (admin, dan Staff PT Bumi untuk Knowledge). Journey belum dijalankan ulang (menunggu
run pemilik).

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
