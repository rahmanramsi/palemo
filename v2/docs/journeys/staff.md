# Staff (termasuk penanggung jawab KPI dan penulis knowledge)

## J-S1 — Melihat pekerjaan terlambat, hari ini, dan minggu ini

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin melihat task saya yang terlambat dan jatuh tempo hari ini paling atas
  supaya saya mengerjakan yang paling mendesak lebih dulu.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Navigasi › Tasks; "Create task" tiga kali: "JRN prioritas ‹waktu› kemarin", "… hari ini", dan "… lusa",
     dengan tenggat dipilih di date picker.
  2. "Assigned to me", Due "Overdue", cari "JRN prioritas ‹waktu›".
  3. Due "Due today".
  4. Due "Due this week".
  5. Due "Overdue", buka kartu task kemarin, lalu "Open full page" di sheet.
- **Kriteria berhasil:** dengan Overdue papan hanya berisi kartu task kemarin di kolom To do dengan label
  "Overdue by 1 day"; Due today hanya berisi kartu task hari ini (label "Today"); Due this week berisi task
  yang tenggatnya jatuh pada Senin–Minggu pekan berjalan (ketiganya bila hari ini Selasa–Jumat); setiap
  kartu menampilkan tenggat yang dipilih tanpa label "Standalone task"; detail task terlambat menampilkan
  tenggat yang sama dan "Overdue by 1 day", dan item nav "Tasks" tetap aktif.
- **Data:** tiga task JRN baru milik staff; tanggal dihitung dalam zona waktu organisasi (Asia/Jakarta).
- **Ponsel (360×780):** ya

## J-S7 — Membuat task lepas untuk diri sendiri

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mencatat pekerjaan mendadak sebagai task lepas supaya tetap tercatat
  dan muncul di papan Tasks saya.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task".
  2. Isi judul "JRN task lepas ‹waktu›" dan tenggat hari ini (date picker, bukan input bawaan
     browser).
  3. Simpan; Due "Due today", "Assigned to me", cari judul.
  4. Buka task dari toast "Open task" atau kartunya ("Open full page").
- **Kriteria berhasil:** kartu task baru tampil di kolom To do dengan tenggat hari ini (label "Today"); detail task
  menampilkan judul, PIC "Dev Staff", tenggat absolut tanpa label "Today", dan aksi "Submit for review" atau "Move to In progress" tanpa label status; setelah muat ulang task tetap ada.
- **Data:** task baru berawalan JRN di Operations.
- **Ponsel (360×780):** tidak

## J-S3 — Mencatat waktu dengan timer

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menyalakan dan menghentikan timer pada task supaya waktu kerja saya
  tercatat tanpa menghitung manual.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Buat atau buka task JRN.
  2. "Start timer".
  3. Pindah ke halaman lain (Projects) dan lihat timer aktif di shell (sidebar mulai `md`, bar bawah
     di ponsel).
  4. Kembali ke task lewat timer.
  5. "Stop timer".
- **Kriteria berhasil:** timer aktif terlihat di shell saat berpindah halaman; setelah Stop, "Time logged"
  berisi satu entri dengan durasi > 0; setelah muat ulang entri tetap ada dan tidak ada timer berjalan.
- **Data:** task JRN milik staff.
- **Ponsel (360×780):** ya

## J-S4 — Mengerjakan checklist

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menambah dan mencentang item checklist supaya kemajuan task terlihat.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Buka task JRN (buat bila perlu).
  2. Tambah dua item checklist.
  3. Centang satu item.
  4. Hapus satu item lalu "Undo" dari toast.
  5. Muat ulang.
- **Kriteria berhasil:** kedua item tampil; item yang dicentang tetap tercentang setelah muat ulang; item
  yang dihapus lalu di-Undo kembali ada.
- **Data:** task JRN milik staff.
- **Ponsel (360×780):** ya

## J-S6 — Melihat alasan revisi lalu memperbaiki (lintas role)

- **Role:** Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) → Staff
- **Tujuan:** Sebagai staff saya ingin mengajukan task yang selesai untuk review dan membaca alasan revisi
  dari reviewer supaya saya tahu apa yang harus diperbaiki sebelum mengajukan lagi.
- **Titik awal:** Beranda staff; pergantian akun hanya lewat Sign out + "Sign in as…".
- **Langkah:**
  1. Staff membuat task JRN (tenggat hari ini), menambah dua item checklist dan mencentang keduanya.
  2. "Submit for review" dengan catatan "JRN mohon review", lalu keluar.
  3. Supervisor masuk, membuka Review queue dari menu (badge jumlah menunggu), dan membuka review task
     itu.
  4. "Request revision" dengan catatan "JRN perbaiki lampiran".
  5. Supervisor membuka Review queue lagi, lalu keluar.
  6. Staff masuk; Tasks › "Assigned to me", Due "Due today", cari judul, lalu buka kartunya ("Open full
     page").
  7. Membaca alasan revisi dan riwayat review.
- **Kriteria berhasil:** Review queue memuat task itu, dan "Submitted work" menampilkan catatan staff
  serta kedua item checklist berstatus Done; setelah keputusan task hilang dari antrean dan badge Review
  queue berkurang satu; di Tasks kartu task tepat sekali ada di kolom "In progress" dengan penanda "Revision requested"; detail task
  berstatus "In progress" dan menampilkan peringatan
  "Revision requested" dengan "JRN perbaiki lampiran", riwayat review "Submission #1 · Revision requested"
  dengan catatan pengajuan dan catatan revisi, serta tombol "Resubmit for review".
- **Data:** task JRN baru.
- **Ponsel (360×780):** tidak

## J-S8 — Menyelesaikan task sampai Done setelah revisi (lintas role)

- **Role:** Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) → Staff → Supervisor →
  Staff
- **Tujuan:** Sebagai staff saya ingin mengajukan ulang task setelah revisi dan melihatnya disetujui supaya
  pekerjaan saya tercatat selesai.
- **Titik awal:** Beranda staff; pergantian akun hanya lewat Sign out + "Sign in as…".
- **Langkah:**
  1. Staff membuat task JRN (tenggat hari ini), "Submit for review" dengan catatan, lalu keluar.
  2. Supervisor membuka task dari Review queue, "Request revision" dengan catatan "JRN lengkapi angka",
     lalu keluar.
  3. Staff membuka Tasks › "Assigned to me", mencari judul, membuka kartu di kolom "In progress" dengan penanda "Revision requested" ("Open
     full page"), membaca alasannya, lalu "Resubmit for review"
     dengan catatan "JRN angka sudah dilengkapi"; keluar.
  4. Supervisor membuka pengajuan ke-2 dari Review queue dan "Approve task".
  5. Supervisor membuka Review queue lagi, lalu keluar.
  6. Staff masuk; Tasks › "Assigned to me", cari judul task.
  7. Buka task dari kartunya di kolom Done ("Open full page").
  8. Muat ulang.
- **Kriteria berhasil:** setelah pengajuan ulang riwayat review memuat "Submission #2 · In review";
  supervisor melihat catatan pengajuan ulang di "Submitted work", dan setelah disetujui task tidak lagi
  ada di Review queue; di Tasks kartu task itu tepat sekali ada di kolom Done dan tidak ada di kolom To do, In
  progress, atau In review; detail task
  berstatus "Done" tanpa tombol pengajuan, dengan riwayat "Submission #1 · Revision requested" (catatan
  revisi) dan "Submission #2 · Approved" (catatan pengajuan ulang); status dan riwayat tetap setelah muat
  ulang.
- **Data:** task JRN baru.
- **Ponsel (360×780):** tidak

## J-S9 — Melihat kontribusi KPI saya di objective divisi (baca saja)

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin melihat objective dan KPI divisi saya supaya saya memahami
  kontribusi KPI saya terhadap target divisi.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Sidebar › My division; bila halaman membuka divisi lain (staff anggota lebih dari satu divisi), pilih
     Operations lewat "Switch division".
  2. Di misi "Layanan andal", temukan objective "Menjaga layanan operasional tepat waktu" dan bukalah.
  3. Lihat KPI "Tiket selesai tepat waktu" di daftar KPI objective.
  4. Buka menu aksi KPI itu, lalu tutup.
  5. Buka KPI itu, lalu kembali ke objective lewat breadcrumb.
  6. Buka KPI milik orang lain ("Skor kepuasan pelanggan"), lalu kembali ke objective.
- **Kriteria berhasil:** halaman divisi menandai objective dengan "View only"; baris objective menampilkan
  capaian (%) dan status risiko; di objective, KPI saya tampil dengan capaian (%), di samping KPI milik
  orang lain; Detail KPI saya menampilkan Person in charge "Dev Staff" dan bobot (%), Detail KPI orang lain
  tidak menyebut "Dev Staff" sebagai PIC; tidak ada kontrol "Create objective", "Edit objective",
  "Delete objective", "Add KPI", "Edit KPI", "Delete KPI", "Edit vision and mission", atau "Import from
  Excel" di divisi, objective, maupun Detail KPI; KPI milik orang lain tidak punya menu aksi atau "Record
  actual"; menu aksi KPI saya hanya berisi "Record actual" dan "Link knowledge".
- **Data:** objective dan KPI seed Operations 2026 (hanya dibaca).
- **Ponsel (360×780):** tidak

## J-S10 — Menggeser task sendiri di papan Tasks sampai Done tanpa review

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menggeser task yang tidak wajib review di papan Tasks dari To do sampai
  Done dan mengatur urutannya supaya papan saya mencerminkan prioritas kerja tanpa menunggu reviewer.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task"; isi judul "JRN kartu S10 ‹waktu›"; biarkan "Requires review" tidak dicentang; simpan.
  2. "Assigned to me"; di kolom To do tekan "Load more" sampai kartu baru terlihat.
  3. Seret kartu ke kolom In progress.
  4. "Move ‹judul› to…" › "Bottom of column", lalu "Move ‹judul› to…" › "Top of column".
  5. Muat ulang.
  6. "Move ‹judul› to…" › "Done".
  7. Muat ulang, lalu buka kartu; detailnya tampil di sheet.
- **Kriteria berhasil:** kartu baru berada di bawah kolom To do; setelah diseret tampil toast "Moved to In
  progress" dan kartu hanya ada di In progress; "Bottom of column" menaruh kartu di urutan terakhir dan
  "Top of column" di urutan pertama In progress, juga setelah muat ulang; menu pindah menawarkan "In
  review" dan "Done"; "Done" tidak membuka dialog, tampil toast "Moved to Done", dan kartu ada di kolom Done
  setelah muat ulang; sheet kartu menampilkan status Done dengan fakta Review "Not required".
- **Data:** task lepas JRN baru di Operations.
- **Ponsel (360×780):** tidak

## J-S16 — Memindahkan task tanpa PIC yang wajib review ke kolom mana pun tanpa tertahan

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin memindahkan kartu ke kolom mana pun, termasuk In review tanpa PIC
  dan Done sebelum disetujui, supaya saya bisa lanjut ke pekerjaan lain tanpa menunggu reviewer
  ([ADR 0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md)).
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task"; isi judul "JRN kartu S16 ‹waktu›"; hapus PIC "Dev Staff"; centang "Requires review";
     simpan. Detail task terbuka.
  2. Navigasi › Tasks; cari judul.
  3. "Move ‹judul› to…" › "In review".
  4. "Move ‹judul› to…" › "In progress".
  5. "Move ‹judul› to…" › "Done".
  6. Buka kartu di sheet, lalu tutup dengan Esc.
  7. "Move ‹judul› to…" › "To do".
- **Kriteria berhasil:** kartu di To do menampilkan "Review requested"; pindah ke In review tanpa PIC
  menampilkan toast "Submitted for review"; pindah ke In progress menampilkan "Moved to In progress" dan
  kartu tidak lagi di In review; pindah ke Done tidak membuka dialog, menampilkan "Moved to Done", dan
  kartu tidak menampilkan penanda persetujuan; riwayat review di sheet berisi
  pengajuan "Withdrawn" dan pengajuan "In review"; pindah ke To do membuka kembali task tanpa langkah
  lain dan kartu tidak lagi di Done.
- **Data:** task lepas JRN baru di Operations tanpa PIC.
- **Ponsel (360×780):** tidak

## J-S11 — Membuat kartu langsung di kolom, memberi label, membukanya di sheet, lalu mengarsipkannya

- **Role:** Supervisor (`supervisor@palemo.test`, persiapan label) dan Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menambah kartu langsung dari kolom papan, menandainya dengan label
  divisi, melihat detailnya tanpa meninggalkan papan, dan menyingkirkan kartu yang sudah selesai supaya
  papan hanya berisi pekerjaan yang masih relevan.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Supervisor: navigasi › Tasks; "Labels"; isi Name "JRN label S11 ‹waktu›"; "Add label"; tutup; keluar.
  2. Staff: navigasi › Tasks; di kolom To do tekan "Add card"; ketik judul "JRN kartu S11 ‹waktu›"; Enter;
     lalu Esc.
  3. Buka kartu dari judulnya.
  4. Di sheet tekan "Add label", centang label JRN, tutup popover, lalu tutup sheet.
  5. "Move ‹judul› to…" › "Done".
  6. "Move ‹judul› to…" › "Archive".
  7. Muat ulang; tekan "Archive" di toolbar papan.
- **Kriteria berhasil:** label baru tampil di dialog Labels; setelah Enter kartu tampil di urutan terakhir
  To do dan kolom isian kosong kembali, Esc menutup isian; membuka kartu menampilkan sheet berjudul kartu
  dengan tautan "Open full page" dan parameter `task` di URL, papan tetap ada di belakangnya; label tampil di
  sheet dan di kartu; "Done" tidak membuka dialog dan menampilkan toast "Moved to Done"; "Archive"
  menampilkan toast "Archived" dan kartu hilang dari kolom Done, juga setelah muat ulang; sheet "Archived
  cards" memuat kartu itu dengan tombol "Restore ‹judul›".
- **Data:** label JRN baru di divisi Operations; task lepas JRN baru.
- **Ponsel (360×780):** tidak

## J-S12 — Menyaring papan Tasks dan filter tetap tersimpan di alamat halaman

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mempersempit papan Tasks menurut judul, tenggat, PIC, dan project
  supaya saya cepat menemukan pekerjaan yang saya cari, dan filter tetap terpasang saat halaman dimuat
  ulang.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Navigasi › Tasks; "Create task"; isi judul "JRN filter S12 ‹waktu›" tanpa tenggat; "Create task".
  2. Ketik judul di "Search".
  3. Due "Due today", lalu Due "No due date".
  4. Tekan "Assigned to me", lalu tekan lagi.
  5. "Filter" › Project › pilih project pertama; tutup popover; "Clear all".
  6. Muat ulang.
- **Kriteria berhasil:** item nav "Tasks" aktif; setelah pencarian kolom To do hanya berisi kartu itu dan
  URL memuat `q`; dengan "Due today" kartu hilang (`due=today`), dengan "No due date" kartu tampil lagi
  (`due=none`) dan pencarian tetap; "Assigned to me" aktif (`aria-pressed`), URL memuat `pic`, chip "PIC:
  Me" dan tombol "Filter, 1 active" tampil, kartu tetap tampil; ditekan lagi chip dan `pic` hilang; memilih
  project menampilkan chip "Project: ‹nama›", tombol "Filter, 1 active", URL memuat `project` dan tetap
  `due=none`, dan kartu task lepas hilang; "Clear all" menghapus chip dan `project`, kartu tampil lagi;
  setelah muat ulang "Search" masih berisi judul, Due tetap "No due date", dan kolom To do hanya berisi
  kartu itu.
- **Data:** task lepas JRN baru.
- **Ponsel (360×780):** tidak

## J-K3 — Penanggung jawab mengisi realisasi KPI dan melihat riwayatnya

- **Role:** Penanggung jawab KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penanggung jawab KPI saya ingin menemukan KPI saya dari beranda dan mengisi realisasi periode ini
  supaya capaian KPI divisi terbarui.
- **Titik awal:** Beranda (Tasks), lalu navigasi › My KPIs.
- **Langkah:**
  1. Dari beranda buka My KPIs lewat navigasi (sidebar, atau bottom nav di ponsel); temukan "Tiket
     selesai tepat waktu" di bagian "KPIs 2026".
  2. "Record actual", isi nilai periode terbuka (mis. 91) dan simpan.
  3. Buka nama KPI (Detail KPI).
  4. Lihat tabel periode/grafik dan Activity.
- **Kriteria berhasil:** toast sukses; Detail KPI menampilkan nilai baru di periode itu dan "Last actual"
  sesuai periode; Activity mencatat realisasi ("Actual saved"); setelah muat ulang nilai tetap; item nav dan breadcrumb (tautan kembali di ponsel) tetap "My KPIs".
- **Data:** KPI seed Operations dengan penanggung jawab staff.
- **Ponsel (360×780):** ya

## J-K8 — PIC memperbaiki realisasi KPI yang salah diisi

- **Role:** Supervisor (`supervisor@palemo.test`, menyiapkan KPI) → Penanggung jawab KPI — Staff
  (`staff@palemo.test`)
- **Tujuan:** Sebagai penanggung jawab KPI saya ingin memperbaiki realisasi yang salah saya isi supaya
  capaian KPI divisi memakai angka yang benar.
- **Titik awal:** Beranda supervisor (Divisi saya), lalu beranda staff dan navigasi › My KPIs.
- **Langkah:**
  1. Supervisor membuat objective "JRN objective K8 ‹waktu›" di misi "Layanan andal" dan menambah KPI
     bulanan (unit %, baseline 0, target 100) dengan Person in charge "Dev Staff"; keluar.
  2. Staff: navigasi › My KPIs › "Record actual" KPI itu, periode berjalan, nilai salah 60.
  3. Buka KPI dari My KPIs (Detail KPI).
  4. Tabel Periods › "Edit actual" periode itu, ganti menjadi 85 dengan catatan "JRN koreksi salah
     ketik", simpan.
  5. Muat ulang, lihat Activity.
- **Kriteria berhasil:** setelah Record actual My KPIs menampilkan 60%; dialog Edit actual terisi 60;
  setelah simpan dan setelah muat ulang periode itu bernilai 85%; Activity mencatat "Actual changed" oleh
  "Dev Staff" untuk periode itu dengan "60 → 85".
- **Data:** objective dan KPI JRN baru; KPI seed tidak diubah.
- **Ponsel (360×780):** tidak

## J-K10 — PIC melampirkan bukti hasil saat mengisi realisasi KPI

- **Role:** Penanggung jawab KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penanggung jawab KPI saya ingin melampirkan laporan dan berkas hasil kerja saat
  mengisi realisasi supaya atasan bisa memeriksa dasar angka itu di riwayat periode.
- **Titik awal:** Beranda (Tasks), lalu navigasi › My KPIs.
- **Langkah:**
  1. Navigasi › My KPIs › "Record actual" untuk "Inspeksi keselamatan dilakukan"; isi nilai 4.
  2. Di "Evidence" tekan "Add link"; isi "Link" dengan alamat laporan dan "Label (optional)" dengan
     "Laporan inspeksi"; tekan "Add link".
  3. "Add file" dan pilih "Berita acara inspeksi.pdf".
  4. "Save actual".
  5. Buka nama KPI; di riwayat periode tekan "2 evidence items".
  6. Muat ulang.
- **Kriteria berhasil:** kedua bukti tampil di dialog sebelum disimpan; toast "Actual for ‹periode›
  saved"; di Detail KPI periode itu menampilkan "2 evidence items", dan daftarnya memuat tautan
  "Laporan inspeksi" ke alamat yang diisi serta tombol unduh berkas; setelah muat ulang penanda bukti
  tetap ada.
- **Data:** KPI seed Operations dengan penanggung jawab staff; bukti dibuat oleh journey.
- **Ponsel (360×780):** tidak

## J-W1 — Membaca SOP warisan KPI dari task dan menautkan SOP lain

- **Role:** Supervisor (`supervisor@palemo.test`, menyiapkan KPI dan task) → Staff (`staff@palemo.test`)
  → Supervisor
- **Tujuan:** Sebagai staff saya ingin membaca SOP yang berlaku untuk task KPI saya langsung dari task, dan
  menautkan SOP tambahan, supaya saya dan reviewer memakai standar yang sama.
- **Titik awal:** Beranda supervisor (Divisi saya), lalu beranda staff (Tasks).
- **Langkah:**
  1. Supervisor membuat objective JRN di misi "Layanan andal" dan KPI dengan Person in charge "Dev Staff".
  2. Detail KPI › Knowledge › "Link knowledge": tautkan SOP "E2EB SOP sz5e".
  3. Detail KPI › Tasks › "Create task" untuk "Dev Staff" dengan tenggat hari ini; keluar.
  4. Staff: Tasks › "Assigned to me", cari task itu, lalu buka kartunya ("Open full page").
  5. Standards › buka SOP warisan dan baca.
  6. Kembali ke task lewat Tasks (cari judul, buka kartunya); Standards › "Link knowledge", cari "SOP", tautkan "E2EB SOP odit A".
  7. Muat ulang; keluar.
  8. Supervisor membuka task yang sama dari objective › KPI › Tasks.
- **Kriteria berhasil:** setelah supervisor keluar, toast pembuatan task miliknya tidak lagi tampil di halaman
  masuk maupun di sesi staff; kartu task di Tasks menampilkan KPI asalnya; Standards menampilkan SOP warisan
  dengan label "From KPI", jenis SOP, dan tanpa tombol Unlink; SOP terbuka di editor dalam mode Viewing
  dengan judul di bar atas dan isi teks di region "Document text", dan "More actions" › "Info" › grup
  "Used in" menampilkan KPI itu; "Back" kembali ke task; pencarian "Link knowledge" hanya
  menawarkan dokumen divisi Operations dan tidak menawarkan SOP warisan sekali lagi; SOP tambahan tampil di
  Standards tanpa label "From KPI", dan kedua SOP tetap ada setelah muat ulang serta terlihat oleh
  supervisor.
- **Data:** objective, KPI, dan task JRN baru; SOP seed Operations "E2EB SOP sz5e" dan "E2EB SOP odit A".
  Dokumen yang sudah dipublikasikan terlihat menurut divisi pemilik, penulis, dan berbagi; seed tidak punya
  knowledge di divisi lain. Batas visibilitas dari arah sebaliknya diuji J-W8, dan draf privat diuji
  J-W9.
- **Ponsel (360×780):** ya

## J-W2 — Menerbitkan SOP tertaut KPI dan memperbaruinya untuk tim

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin menerbitkan SOP baru dan menautkannya ke KPI supaya tim
  yang mengerjakan KPI itu membaca versi terbaru.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › SOP; ubah judul menjadi "JRN SOP ‹waktu›", ketik "JRN langkah pertama" di kanvas
     Wordcraft, tutup editor; buka lagi dari "Recently opened" (draf terbuka dalam Editing); "Share" ›
     "Publish"; tutup editor dan buka lagi.
  2. "More actions" › "Link to work" › KPI "Tiket selesai tepat waktu · Menjaga layanan operasional tepat
     waktu 2026".
  3. "Edit" di bar atas, tambah paragraf "JRN langkah kedua", tutup editor; buka lagi dari "Recently
     opened".
  4. Keluar.
  5. Supervisor: Divisi saya › objective "Menjaga layanan operasional tepat waktu" › KPI "Tiket selesai
     tepat waktu".
  6. Detail KPI › Tasks › "Create task" (judul JRN), buka task, buka SOP dari Standards.
  7. Muat ulang.
- **Kriteria berhasil:** panel "Info" menampilkan jenis SOP dan divisi Operations, toast "Published",
  dokumen terbit terbuka dalam Viewing, dan "Info" menampilkan status berbagi "Division Operations";
  grup "Used in" di "Info" menampilkan KPI itu; supervisor melihat SOP di bagian Knowledge Detail KPI dan
  di Standards task KPI dengan label "From KPI"; SOP terbuka bagi supervisor dalam Viewing dengan
  "JRN langkah pertama" dan "JRN langkah kedua" di region "Document text", dan Version history
  menandai Version 2 sebagai "Current" dari 2 versi; isi, versi, dan tautan KPI tetap setelah muat ulang.
- **Data:** knowledge JRN baru; KPI seed Operations "Tiket selesai tepat waktu" (setiap run menambah satu
  tautan knowledge dan satu task JRN tanpa penerima dan tanpa tenggat).
- **Ponsel (360×780):** tidak

## J-W6 — Membuka riwayat versi dokumen, membaca versi 1, dan memulihkannya

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`); juga Supervisor (role lain yang boleh menulis
  knowledge).
- **Tujuan:** Sebagai penulis knowledge saya ingin melihat versi lama dokumen dan memulihkannya supaya
  perubahan yang keliru bisa dibatalkan tanpa kehilangan riwayat.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; tanpa klik, ketik "JRN teks satu"; ubah judul menjadi "JRN versi
     ‹waktu›"; tutup editor.
  2. Buka draf dari daftar (terbuka dalam Editing); ganti isi menjadi "JRN teks dua"; tutup editor;
     buka lagi.
  3. "More actions" › "Version history": buka "Version 1".
  4. Baca tampilan versi 1.
  5. "Restore version 1" dan konfirmasi.
  6. Muat ulang; buka "Version history".
  7. "More actions" › "Delete document" dan konfirmasi.
- **Kriteria berhasil:** fokus berada di isi dokumen saat editor terbuka, dan teks yang diketik tanpa
  klik tersimpan (status "Saved"); setelah ditutup, dokumen tampil di "Recently opened"; setelah sesi
  kedua, editor hanya memuat "JRN teks dua"; riwayat berisi 2 versi (Version 2 "Current"); versi 1
  terbuka dalam Viewing dengan banner "Version 1", memuat "JRN teks satu" tanpa "JRN teks dua", dan link
  "Back to current version"; setelah pulihkan, toast "Version 1 restored"; setelah muat ulang, editor
  memuat "JRN teks satu"
  tanpa banner versi lama, dan riwayat berisi 3 versi (Version 3 "Current", "Restored from version 1";
  Version 2; Version 1); setelah dihapus, dokumen tidak ada di daftar Knowledge.
- **Data:** knowledge baru JRN (dihapus di langkah 7).
- **Ponsel (360×780):** ya

## J-W5 — Mencari SOP dan mengunduh dokumennya

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mencari SOP lewat kata kunci dan mengunduh .docx-nya supaya bisa
  dibaca saat luring.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. Siapkan SOP JRN: "New document" › SOP, tulis isi di kanvas Wordcraft, tutup editor, "Share" ›
     "Publish".
  2. Ketik kata kunci di Search, filter Kind = SOP.
  3. Buka hasil.
  4. "More actions" › "Download DOCX".
- **Kriteria berhasil:** hasil tersaring sesuai kata kunci dan jenis; dokumen terbit terbuka dalam
  Viewing dengan isinya di region "Document text"; unduhan berupa file `.docx` berukuran > 0.
- **Data:** knowledge SOP JRN baru.
- **Ponsel (360×780):** tidak

## J-W9 — Staff membuat dokumen baru, menyimpannya sebagai draf, lalu membagikannya ke divisi

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) →
  Staff → Supervisor
- **Tujuan:** Sebagai penulis knowledge saya ingin menulis dokumen sebagai draf yang hanya saya lihat,
  lalu membagikannya ke divisi saat siap.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; tanpa klik, ketik "JRN catatan serah terima shift"; ubah judul.
  2. Tutup editor; filter Show = "My drafts".
  3. Buka draf (terbuka dalam Editing); "More actions" › "Info"; tutup editor; keluar.
  4. Supervisor: Knowledge › cari judul draf; keluar.
  5. Staff: Knowledge › Show = "My drafts" › buka draf › "Share" › "Publish"; "More actions" › "Info";
     tutup editor.
  6. Knowledge › Show = "My drafts" › cari judulnya; keluar.
  7. Supervisor: Knowledge › cari judulnya › buka; "More actions" › "Info".
- **Kriteria berhasil:** editor terbuka layar penuh dengan "Share" dan "More actions" terlihat (di ponsel
  "Share" tetap tombol terlihat); teks yang diketik tanpa klik tersimpan; setelah ditutup, dokumen tampil
  di "Recently opened" dan di filter My drafts dengan badge "Draft"; draf terbuka dalam Editing dengan
  isinya, dan "Info" menampilkan "Draft · Only you"; supervisor tidak menemukan draf ("No results for
  …"); setelah publikasi, "Info" menampilkan "Division Operations" tanpa "Draft · Only you", dan My
  drafts tidak lagi memuatnya; supervisor membuka dokumen dalam Viewing dengan isinya di region
  "Document text", dan "Info" menampilkan "Updated … by Dev Staff".
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** ya

## J-W10 — Menautkan task dari dalam editor

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin merujuk task langsung dari kalimat di dokumen supaya
  pembaca bisa membuka pekerjaan itu dan dokumen tercatat di "Used in".
- **Titik awal:** Beranda.
- **Langkah:**
  1. "Create task" (judul JRN).
  2. Knowledge › "New document" › "Blank document"; ubah judul; ketik "JRN rujukan pekerjaan"; pilih
     kalimat itu (Home, Shift+End).
  3. `Ctrl+K` › dialog "Link to work" › Type = Task › pilih task JRN.
  4. Arahkan kursor ke tombol tautan di bar atas.
  5. Tutup editor; buka dokumen dari "Recently opened"; "More actions" › "Info".
  6. Muat ulang; `Ctrl`/`Cmd`+klik tautan "JRN rujukan pekerjaan" di kanvas.
- **Kriteria berhasil:** dialog menampilkan teks pilihan; toast "Linked to ‹task›"; tooltip menyebut bahwa
  menghapus tautan dari teks tidak menghapusnya dari "Used in"; "Used in" di "Info" memuat task; klik
  tautan di dokumen membuka halaman task di aplikasi pada tab yang sama, tanpa tab baru.
- **Data:** task JRN dan knowledge JRN baru.
- **Ponsel (360×780):** tidak

## J-W11 — Reviewer berkomentar di Wordcraft, penulis melihatnya di Palemo

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Reviewer — Supervisor
  (`supervisor@palemo.test`) → Staff
- **Tujuan:** Sebagai penulis knowledge saya ingin tahu dokumen mana yang punya komentar terbuka dan
  membacanya tanpa membuka editor.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; judul dan isi; tutup editor; buka lagi; "Share" › "Publish";
     tutup editor; keluar.
  2. Supervisor: Knowledge › cari judul › buka (Viewing) › "Edit"; pilih baris pertama; `Ctrl+Alt+M` (New Comment); ketik
     komentar; Tab, Enter.
  3. "More actions" › "Comments" › klik komentar; tutup editor; keluar.
  4. Staff: Knowledge › filter Comments = "Has open comments".
  5. Buka dokumen › "More actions" › "Info"; "More actions" › "Comments".
  6. Muat ulang; "More actions" › "Info".
- **Kriteria berhasil:** sheet Comments di editor memuat komentar dan klik menutup sheet; daftar dengan
  filter memuat dokumen dengan badge "1 comment"; dokumen terbuka dalam Viewing dan "Info" menampilkan
  "1 comment"; sheet Comments
  menampilkan teks komentar, nama "Dev Supervisor", dan teks yang dikomentari; badge tetap setelah muat
  ulang.
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** tidak

## J-W12 — Draf tampil dengan watermark, file tersimpan tanpa watermark

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin draf jelas bertanda DRAFT di editor dan PDF, tanpa
  tanda itu ikut tersimpan atau terbit.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; judul dan isi.
  2. "More actions" › "Export PDF".
  3. "More actions" › "Download DOCX".
  4. "Share" › "Publish" dari editor.
  5. Tutup editor; buka lagi dari "Recently opened" dan muat ulang (Viewing); "More actions" ›
     "Download DOCX".
- **Kriteria berhasil:** editor draf menampilkan watermark diagonal "DRAFT" (screenshot langkah 1) dan
  PDF memuatnya; DOCX draf dan DOCX terbit tidak memuat bentuk `PowerPlusWaterMarkObject`; DOCX draf
  memuat isi; setelah publikasi badge Draft dan watermark hilang dari editor.
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** tidak

## J-S13 — Berkolaborasi di task: mention, notifikasi, dan papan yang berubah tanpa muat ulang

- **Role:** Staff (`staff@palemo.test`, direkam) dan Supervisor (`supervisor@palemo.test`, jendela
  browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai staff saya ingin tahu saat supervisor menyebut saya di task dan melihat kartu yang
  ia pindahkan tanpa memuat ulang, supaya kami bisa berdiskusi dan bekerja di papan yang sama.
- **Titik awal:** Beranda (Tasks), di kedua jendela.
- **Langkah:**
  1. Staff: navigasi › Tasks; "Create task" dengan judul "JRN kolaborasi S13 ‹waktu›" untuk diri
     sendiri; cari judulnya di papan.
  2. Supervisor (jendela kedua): navigasi › Tasks; cari judul; buka kartu di sheet; di "Comment" ketik
     "JRN mohon cek @Dev St", pilih "Dev Staff" dari daftar, lanjutkan teks; tekan "Comment".
  3. Staff, tanpa muat ulang: lihat lonceng "Inbox" di sidebar.
  4. Supervisor: tutup sheet; "Move ‹judul› to…" › "In progress".
  5. Staff, tanpa muat ulang: lihat papan.
  6. Staff: "Inbox" › buka baris task itu.
  7. Staff: tulis balasan "JRN sudah saya cek" › "Comment"; Supervisor melihat "Inbox".
  8. Staff: muat ulang halaman task.
- **Kriteria berhasil:** komentar Supervisor tampil dengan "@Dev Staff" tebal dan kolom input kosong
  kembali; dalam 5 detik angka "Inbox" Staff bertambah satu tanpa muat ulang; dalam 5 detik kartu Staff
  pindah ke In progress dan tidak lagi di To do; baris Inbox memuat judul task, "Mentioned you", "Dev
  Supervisor", dan tanda belum dibaca; membuka baris membuka halaman task dengan `comment` di URL dan
  komentar Supervisor terlihat di layar; balasan Staff menaikkan angka "Inbox" Supervisor (pengikut task)
  dalam 5 detik dan barisnya berlabel "New comment"; setelah muat ulang kedua komentar tetap ada dan
  tombol "Unfollow" tampil.
- **Data:** task lepas JRN baru di Operations milik Staff.
- **Ponsel (360×780):** tidak

## J-S14 — Melampirkan berkas ke task, melihat pratinjau, lalu menghapus lampiran yang salah

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin melampirkan foto dan dokumen hasil kerja ke task supaya tim
  melihat buktinya di task itu, dan menghapus lampiran yang salah unggah.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Navigasi › Tasks; "Create task" dengan judul "JRN lampiran S14 ‹waktu›" untuk diri sendiri; cari
     judulnya di papan.
  2. Buka kartu di sheet; di bagian "Attachments" tekan "Upload", pilih "Foto lokasi.png" dan
     "Notulen salah.pdf".
  3. "Upload" lagi dan pilih "palsu.pdf" (isinya HTML); tutup baris yang ditolak dengan "Dismiss".
  4. "Preview Foto lokasi.png", lalu tutup pratinjau.
  5. Tutup sheet dan lihat kartu.
  6. Buka kartu lagi; "Delete Notulen salah.pdf" dan konfirmasi "Delete".
  7. Tutup sheet, muat ulang, lalu buka kartu lagi.
- **Kriteria berhasil:** kedua berkas tampil di daftar lampiran dengan tombol unduh; "palsu.pdf"
  ditolak dengan "This file type isn’t allowed" tanpa tombol coba lagi, dan daftar tetap berisi dua
  berkas; pratinjau menampilkan gambar; kartu bertanda "2 attachments"; setelah hapus daftar berisi
  satu berkas; setelah muat ulang kartu bertanda "1 attachment" dan foto tetap bisa dipratinjau.
- **Data:** task lepas JRN baru di Operations milik Staff; berkas dibuat oleh journey.
- **Ponsel (360×780):** ya

## J-S15 — Membuat task harian berulang lalu menghentikan serinya

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin pekerjaan rutin harian muncul sendiri di papan Tasks saya, dan
  menghentikannya saat pekerjaan itu tidak lagi dibutuhkan.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task".
  2. Isi judul "JRN laporan harian ‹waktu›", lalu pilih "Repeat" › "Daily" (field "Due date" berganti
     menjadi "Starts", "Ends", dan "Due").
  3. Simpan; "Assigned to me", cari judul.
  4. Buka kartunya ("Open full page").
  5. Kembali ke Tasks, klik "Recurring", lalu buka seri dari daftar.
  6. "Stop series" dan konfirmasi; tutup dialog seri.
  7. Muat ulang, cari judul, dan buka task lagi.
- **Kriteria berhasil:** toast "Recurring task created"; task hari ini tampil tepat sekali di kolom
  To do; halaman task menampilkan teks "Repeats daily" (bukan badge); daftar "Recurring series" memuat
  seri itu, dan dialog seri menampilkan "Repeats daily"; setelah dihentikan dialog menampilkan
  "Repeats daily · Ended", seri hilang dari daftar, dan setelah muat ulang task tetap ada dengan teks
  "Repeats daily · Ended".
- **Data:** seri dan task lepas JRN baru di Operations milik Staff, mulai hari ini.
- **Ponsel (360×780):** tidak
