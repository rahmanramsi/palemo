# Staff (termasuk PIC KPI dan penulis knowledge)

## J-S1 — Melihat pekerjaan terlambat, hari ini, dan minggu ini

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin melihat task saya yang terlambat dan jatuh tempo hari ini paling atas
  supaya saya mengerjakan yang paling mendesak lebih dulu.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Navigasi › Tasks; "Create task" tiga kali: "JRN prioritas ‹waktu› kemarin", "… hari ini", dan "… lusa",
     dengan tenggat dipilih di date picker.
  2. Tasks › "Assigned to me" di bilah samping (di ponsel lewat "Open navigation"); "Filter" › Due "Overdue"; cari
     "JRN prioritas ‹waktu›".
  3. "Filter" › Due "Due today".
  4. "Filter" › Due "Due this week".
  5. "Filter" › Due "Overdue", buka kartu task kemarin.
- **Kriteria berhasil:** halaman berjudul "Assigned to me" dan URL memuat `view=assigned`;
  dengan Overdue papan hanya berisi kartu task kemarin di kolom To do dengan label "Overdue by 1 day"; Due today hanya berisi kartu task hari ini (label "Today"); Due this week berisi task
  yang tenggatnya jatuh pada Senin–Minggu pekan berjalan (ketiganya bila hari ini Selasa–Jumat); setiap
  kartu menampilkan tenggat yang dipilih tanpa label "Standalone task"; detail task terlambat menampilkan
  tenggat yang sama dan "Overdue by 1 day", dan item nav "Tasks" tetap aktif di bilah samping (di ponsel
  lewat "Open navigation").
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
  3. Simpan; "Filter" › Due "Due today", Tasks › "Assigned to me", cari judul.
  4. Buka task dari toast "Open task" atau kartunya.
- **Kriteria berhasil:** kartu task baru tampil di kolom To do dengan tenggat hari ini (label "Today"); detail task
  menampilkan judul, nomor task (`PREFIX-n`), kontrol "Status: To do", PIC "Dev Staff", tenggat absolut tanpa
  label "Today", dan aksi "Mark done"; setelah muat ulang task tetap ada dengan status dan PIC yang sama.
- **Data:** task baru berawalan JRN di Operations.
- **Ponsel (360×780):** tidak

## J-S3 — Mencatat waktu dengan timer

> **Dijeda** sejak 2026-12-23: timer disembunyikan di aplikasi web
> ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). Spec-nya tetap ada tetapi tidak ikut
> dijalankan. Cara mengaktifkannya lagi ada di
> [Journey yang dijeda](README.md#journey-yang-dijeda).

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menyalakan dan menghentikan timer pada task supaya waktu kerja saya
  tercatat tanpa menghitung manual.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Buat atau buka task JRN.
  2. "Start timer".
  3. Pindah ke halaman lain (Projects) dan lihat timer aktif "Running timer" di bilah samping (di ponsel
     lewat "Open navigation").
  4. Kembali ke task lewat tautan judul task di timer itu.
  5. "Stop timer".
- **Kriteria berhasil:** timer aktif dengan judul task terlihat di bilah samping saat berpindah halaman; tautannya
  membuka task itu (di ponsel bilah samping tertutup); setelah Stop, "Time logged"
  berisi satu entri dengan durasi > 0; setelah muat ulang entri tetap ada dan bilah samping tidak lagi menampilkan
  timer berjalan.
- **Data:** task JRN milik staff.
- **Ponsel (360×780):** ya

## J-S4 — Mengerjakan sub-tugas

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin memecah task menjadi sub-tugas dan menyelesaikannya supaya kemajuan
  task terlihat ([0055](../decisions/0055-sub-task-menggantikan-checklist.md)).
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Buat task JRN lalu buka dari toast.
  2. Tambah dua sub-tugas di bagian "Sub-tasks".
  3. Buka sub-tugas pertama dan pilih "Status" › "Done" di Detail task-nya.
  4. Kembali ke induk lewat properti "Parent" (nomor dan judul induk) di detail sub-tugas.
  5. Muat ulang.
- **Kriteria berhasil:** kedua sub-tugas tampil di bagian "Sub-tasks" induk dengan progres "0 of 2 done";
  sub-tugas pertama menampilkan "Status: Done"; di induk progres "1 of 2 done"; sub-tugas pertama
  berstatus Done dan kedua To do, juga setelah muat ulang.
- **Data:** task JRN milik staff.
- **Ponsel (360×780):** ya

## J-S6 — Melihat alasan revisi lalu memperbaiki (lintas role)

- **Role:** Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) → Staff
- **Tujuan:** Sebagai staff saya ingin mengajukan task yang selesai untuk review dan membaca alasan revisi
  dari reviewer supaya saya tahu apa yang harus diperbaiki sebelum mengajukan lagi.
- **Titik awal:** Beranda staff; pergantian akun hanya lewat Sign out + "Sign in as…".
- **Langkah:**
  1. Staff membuat task JRN (tenggat hari ini, "Requires review").
  2. "Submit for review" dengan catatan "JRN mohon review", lalu keluar.
  3. Supervisor masuk, membuka Review queue dari bilah samping (dengan jumlah yang menunggu), dan membuka task
     itu.
  4. "Request revision" dengan catatan "JRN perbaiki lampiran".
  5. Supervisor membuka Review queue lagi, lalu keluar.
  6. Staff masuk; Tasks › "Assigned to me", "Filter" › Due "Due today", cari judul, lalu buka
     kartunya.
  7. Membaca alasan revisi dan "Conversation".
- **Kriteria berhasil:** Review queue memuat task itu, dan bagian "Decision" di Detail task menampilkan
  pengaju Dev Staff, waktunya, dan catatan staff ([0060](../decisions/0060-ubah-task-langsung-dan-review-di-detail-task.md)); setelah
  keputusan task hilang dari antrean dan angka Review queue berkurang satu; di Tasks kartu task tepat sekali ada di kolom "In progress" (penanda "Revision
  requested" hanya di Detail task, [ADR 0056](../decisions/0056-papan-dan-kartu.md)); detail task
  menampilkan "Status: In progress" dan peringatan
  "Revision requested" dengan "JRN perbaiki lampiran", "Conversation" berisi "Submission #1" dan "Revision requested"
  dengan catatannya masing-masing, serta tombol "Resubmit for review".
- **Data:** task JRN baru.
- **Ponsel (360×780):** tidak

## J-S8 — Menyelesaikan task sampai Done setelah revisi (lintas role)

- **Role:** Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) → Staff → Supervisor →
  Staff
- **Tujuan:** Sebagai staff saya ingin mengajukan ulang task setelah revisi dan melihatnya disetujui supaya
  pekerjaan saya tercatat selesai.
- **Titik awal:** Beranda staff; pergantian akun hanya lewat Sign out + "Sign in as…".
- **Langkah:**
  1. Staff membuat task JRN (tenggat hari ini, "Requires review"), "Submit for review" dengan catatan, lalu keluar.
  2. Supervisor membuka task dari Review queue, "Request revision" dengan catatan "JRN lengkapi angka",
     lalu keluar.
  3. Staff membuka Tasks › "Assigned to me", mencari judul, membuka kartu di kolom "In
     progress", membaca alasan revisi, lalu "Resubmit for review"
     dengan catatan "JRN angka sudah dilengkapi"; keluar.
  4. Supervisor membuka pengajuan ke-2 dari Review queue dan "Approve task".
  5. Supervisor membuka Review queue lagi, lalu keluar.
  6. Staff masuk; Tasks › "Assigned to me", cari judul task.
  7. Buka task dari kartunya di kolom Done.
  8. Muat ulang.
- **Kriteria berhasil:** setelah pengajuan ulang detail task menampilkan "Status: In review",
  "Submission #2" oleh Dev Staff, dan "Conversation" berisi "Submission #2" dengan catatan pengajuan ulang;
  supervisor melihat "Submission #2" dan catatan itu di bagian "Decision", dan setelah disetujui task tidak lagi
  ada di Review queue; di Tasks kartu task itu tepat sekali ada di kolom Done dan tidak ada di kolom To do, In
  progress, atau In review; detail task
  menampilkan "Status: Done" dan "Approved" oleh Dev Supervisor tanpa tombol "Resubmit for review", dengan
  riwayat "Submission #1 · Revision requested" (catatan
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
  1. Ruang Strategy › Goals; bila divisi lain yang aktif (staff anggota lebih dari satu divisi), pilih
     Operations lewat "Switch division".
  2. Buka panel misi "Layanan andal", temukan objective "Menjaga layanan operasional tepat waktu", buka
     KPI-nya lewat panah di barisnya, lalu buka objective itu.
  3. Lihat KPI "Tiket selesai tepat waktu" di daftar KPI panel objective.
  4. Buka menu aksi KPI itu dan KPI milik orang lain, lalu tutup.
  5. Buka KPI itu, lalu kembali dengan "Back to ‹objective›".
  6. Buka KPI milik orang lain ("Skor kepuasan pelanggan"), lalu kembali ke objective.
- **Kriteria berhasil:** menu "More" di bar atas Goals hanya berisi "About division", "Open activity", dan "Export Excel"; baris
  objective menampilkan capaian (%), dan panahnya menampilkan KPI saya; di objective, KPI saya tampil dengan capaian (%), di samping KPI milik
  orang lain; panel KPI saya menampilkan PIC "Dev Staff" dan bobot (%), panel KPI orang lain
  tidak menyebut "Dev Staff" sebagai PIC; tidak ada kontrol "Add objective", "Edit objective",
  "Delete objective", "Add KPI", "Edit KPI", "Delete KPI", "Edit vision and missions", "Add mission", atau
  "Import from Excel" di Goals maupun di panel misi, objective, dan KPI; menu aksi KPI milik orang lain hanya berisi
  "Open activity"; menu aksi KPI saya hanya berisi "Record actual" dan "Open activity".
- **Data:** objective dan KPI seed Operations 2026 (hanya dibaca).
- **Ponsel (360×780):** tidak

## J-S10 — Menggeser task sendiri di papan Tasks sampai Done tanpa review

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menggeser task yang tidak wajib review di papan Tasks dari To do sampai
  Done dan mengatur urutannya supaya papan saya mencerminkan prioritas kerja tanpa menunggu reviewer.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task"; isi judul "JRN kartu S10 ‹waktu›"; biarkan "Requires review" tidak dicentang; simpan.
  2. Tasks › "Assigned to me"; cari judul.
  3. Di kolom In progress tekan "+" ("Add card to In progress"), ketik "‹judul› pembanding", Enter, lalu
     Esc.
  4. Seret kartu ke kolom In progress.
  5. Seret kartu ke bawah kartu pembanding, lalu ke atasnya.
  6. Muat ulang.
  7. Buka kartu; pilih "Status" › "Done", lalu kembali lewat tautan "Tasks" di bar atas.
  8. Muat ulang, lalu buka kartu.
- **Kriteria berhasil:** kartu baru tampil di kolom To do; setelah diseret tampil toast "Moved to In
  progress" dan kartu hanya ada di In progress; seret menaruh kartu di urutan terakhir lalu di urutan
  pertama In progress, juga setelah muat ulang (urutan hanya lewat seret,
  [ADR 0056](../decisions/0056-papan-dan-kartu.md)); menu "Status" di Detail task menawarkan Backlog, To do,
  In review, Blocked, Done, dan Rejected; "Done" tidak membuka dialog, tampil toast "Moved to Done", Detail task
  menampilkan "Status: Done", dan kartu ada di kolom Done setelah muat ulang; Detail task menampilkan
  "Status: Done", dan properti Review dan Reviewer tidak tampil karena review tidak diwajibkan
  ([0061](../decisions/0061-informasi-tampil-hanya-bila-berguna.md)).
- **Data:** dua task lepas JRN baru di Operations milik Staff.
- **Ponsel (360×780):** tidak

## J-S16 — Memindahkan task tanpa PIC yang wajib review ke kolom mana pun tanpa tertahan

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin memindahkan kartu ke kolom mana pun, termasuk In review tanpa PIC
  dan Done sebelum disetujui, supaya saya bisa lanjut ke pekerjaan lain tanpa menunggu reviewer
  ([ADR 0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md)).
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task"; isi judul "JRN kartu S16 ‹waktu›"; hapus PIC "Dev Staff"; centang "Requires review";
     simpan; buka task dari toast "Open task".
  2. Navigasi › Tasks; cari judul.
  3. Seret kartu ke kolom In review.
  4. Seret kartu ke kolom In progress.
  5. Seret kartu ke kolom Done.
  6. Buka kartu, lalu kembali lewat tautan "Tasks" di bar atas.
  7. Seret kartu ke kolom To do.
- **Kriteria berhasil:** Detail task menampilkan "No PIC" dan properti Review "Required" (penanda review
  hanya di Detail task, [ADR 0056](../decisions/0056-papan-dan-kartu.md)); pindah ke In review tanpa PIC
  menampilkan toast "Submitted for review"; pindah ke In progress menampilkan "Moved to In progress" dan
  kartu tidak lagi di In review; pindah ke Done tidak membuka dialog, menampilkan "Moved to Done", dan
  kartu tidak menampilkan penanda persetujuan; Detail task menampilkan "Status: Done" dan "Conversation" berisi
  "Submission #1" dan "Submission withdrawn"; pindah ke To do membuka kembali task tanpa dialog,
  menampilkan "Moved to To do", dan kartu tidak lagi di Done.
- **Data:** task lepas JRN baru di Operations tanpa PIC.
- **Ponsel (360×780):** tidak

## J-S11 — Membuat kartu langsung di kolom, memberi label, membuka detailnya, lalu mengarsipkannya

- **Role:** Supervisor (`supervisor@palemo.test`, persiapan label) dan Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menambah kartu langsung dari kolom papan, menandainya dengan label
  divisi, membuka detailnya lalu kembali ke tempat yang sama di papan, dan menyingkirkan kartu yang sudah selesai supaya
  papan hanya berisi pekerjaan yang masih relevan.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Supervisor: navigasi › Tasks; "More" › "Manage labels"; isi Name "JRN label S11 ‹waktu›"; "Add label";
     tutup; keluar.
  2. Staff: navigasi › Tasks; cari "JRN kartu S11 ‹waktu›"; di kolom In review tekan "+" ("Add card to
     In review"); ketik judul itu; Enter; lalu Esc.
  3. Buka kartu dari judulnya.
  4. Properti Labels belum tampil karena kosong; tekan "Add property" › "Labels", centang label JRN,
     tutup popover, lalu kembali lewat tautan "Tasks" di bar atas
     ([0063](../decisions/0063-susunan-detail-task.md)).
  5. Buka kartu lagi; "Status" › "Done"; kembali ke papan.
  6. Buka kartu lagi; "More" › "Archive task"; kembali ke papan.
  7. Muat ulang; "More" › "Open archive" di bar papan.
- **Kriteria berhasil:** label baru tampil di dialog Labels; setelah Enter kartu tampil di urutan terakhir
  In review dan kolom isian kosong kembali, Esc menutup isian; membuka kartu menampilkan halaman
  Detail task dengan "Tasks" di jejak navigasi; Detail task menampilkan "Status: In review" dan "Submission #1" oleh Dev Staff (kartu
  cepat di In review langsung diajukan,
  [ADR 0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md)); label tampil di Detail task,
  juga setelah dibuka ulang, dan setelah kembali fokus ada di kartu itu (chip label tidak tampil di kartu,
  [ADR 0056](../decisions/0056-papan-dan-kartu.md)); "Done" tidak membuka dialog, menampilkan toast
  "Moved to Done", Detail task menampilkan "Status: Done", dan kartu ada di kolom Done; "Archive task" menampilkan
  toast "Archived" dan kartu hilang dari kolom Done, juga setelah muat ulang; dialog "Archived cards"
  memuat kartu itu dengan tombol "Restore ‹judul›".
- **Data:** label JRN baru di divisi Operations; task lepas JRN baru.
- **Ponsel (360×780):** tidak

## J-S12 — Menyaring papan Tasks dan filter tetap tersimpan di alamat halaman

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mempersempit papan Tasks menurut judul, tenggat, lingkup, dan project
  supaya saya cepat menemukan pekerjaan yang saya cari, dan filter tetap terpasang saat halaman dimuat
  ulang.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Bilah samping › "Create project"; buat project JRN. Navigasi › Tasks; "Create task"; isi judul "JRN filter S12
     ‹waktu›" tanpa tenggat; "Create task".
  2. Ketik judul di "Search".
  3. "Filter" › Due "Due today", lalu "Filter" › Due "No due date".
  4. Bilah samping › Tasks › "Assigned to me"; Tasks › "All tasks".
  5. "Filter" › Project › pilih project pertama; lalu tekan "Clear selection" di kolom Project.
  6. Muat ulang.
  7. "Filter" › "Clear filters".
- **Kriteria berhasil:** item nav "Tasks" aktif; setelah pencarian kolom To do hanya berisi kartu itu dan
  URL memuat `q`; dengan "Due today" kartu hilang (`due=today`), dengan "No due date" kartu tampil lagi
  (`due=none`), tombol "Filter, 1 active" tampil, dan pencarian tetap; "Assigned to me" dan "All tasks" di
  bilah samping mengganti lingkup dengan filter yang sama: URL memuat `view=assigned` lalu tidak lagi memuat
  `view`, `q` dan `due=none` tetap, dan kartu tetap tampil; memilih project bersama "No due date" menampilkan "Filter, 2
  active", URL memuat `project` dan `due=none`, dan kartu task lepas hilang; "Clear selection" mengembalikan "All projects", menghapus
  `project` dan kartu tampil lagi; setelah muat ulang "Search" masih berisi judul, Due tetap "No due date",
  dan kolom To do hanya berisi kartu itu; "Clear filters" menghapus `due`, pencarian dan kartu tetap.
- **Data:** task lepas JRN baru.
- **Ponsel (360×780):** tidak

## J-K3 — PIC mengisi realisasi KPI dan melihat riwayatnya

- **Role:** PIC KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai PIC KPI saya ingin menemukan KPI saya dari beranda dan mengisi realisasi periode ini
  supaya capaian KPI divisi terbarui.
- **Titik awal:** Beranda (Tasks) › ruang Strategy › Goals › My KPIs.
- **Langkah:**
  1. Dari beranda buka ruang Strategy › Goals › My KPIs (di ponsel lewat "Open navigation"); temukan "Tiket
     selesai tepat waktu". Bila semua periodenya sudah terisi, hapus realisasi terakhirnya lewat panel KPI.
  2. Isi nilai periode terbuka (mis. 91) di barisnya, tambah catatan lewat ikon klip
     (kolomnya langsung terlihat di atas bar "Save"), lalu "Save 1 actual".
  3. Buka baris KPI; panelnya tampil di samping daftar (di ponsel satu layar).
  4. Lihat periode, grafik, dan Activity.
  5. Muat ulang, lalu tutup panel.
- **Kriteria berhasil:** toast sukses; rincian KPI menampilkan nilai baru di periode itu dan "Last actual"
  sesuai periode; Activity mencatat realisasi ("Actual saved"); setelah muat ulang nilai tetap; setelah panel ditutup
  daftar My KPIs tampil dan "Goals" aktif di ruang Strategy.
- **Data:** KPI seed Operations dengan PIC staff.
- **Ponsel (360×780):** ya

## J-K8 — PIC memperbaiki realisasi KPI yang salah diisi

- **Role:** Supervisor (`supervisor@palemo.test`, menyiapkan KPI) → PIC KPI — Staff
  (`staff@palemo.test`)
- **Tujuan:** Sebagai PIC KPI saya ingin memperbaiki realisasi yang salah saya isi supaya
  capaian KPI divisi memakai angka yang benar.
- **Titik awal:** Beranda supervisor (Tasks) › ruang Strategy › Goals, lalu beranda staff › Goals › My KPIs.
- **Langkah:**
  1. Supervisor membuat objective "JRN objective K8 ‹waktu›" di misi "Layanan andal" dan menambah KPI
     bulanan (unit %, baseline 0, target 100) dengan PIC "Dev Staff"; keluar.
  2. Staff: Goals › My KPIs › isi periode berjalan KPI itu dengan nilai salah 60, simpan.
  3. Buka KPI itu dari daftar My KPIs.
  4. Periods › "Edit actual" periode itu, ganti menjadi 85 dengan catatan "JRN koreksi salah
     ketik", simpan.
  5. Muat ulang, lihat Activity.
- **Kriteria berhasil:** setelah disimpan "Other KPIs" menampilkan 60%; dialog Edit actual terisi 60;
  setelah simpan dan setelah muat ulang periode itu bernilai 85%; Activity mencatat "Actual changed" oleh
  "Dev Staff" untuk periode itu dengan "60 → 85".
- **Data:** objective dan KPI JRN baru; KPI seed tidak diubah.
- **Ponsel (360×780):** tidak

## J-K10 — PIC melampirkan bukti hasil saat mengisi realisasi KPI

- **Role:** PIC KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai PIC KPI saya ingin melampirkan laporan dan berkas hasil kerja saat
  mengisi realisasi supaya atasan bisa memeriksa dasar angka itu di riwayat periode.
- **Titik awal:** Beranda (Tasks) › ruang Strategy › Goals › My KPIs.
- **Langkah:**
  1. Ruang Strategy › Goals › My KPIs › isi "Inspeksi keselamatan dilakukan" dengan nilai 4; buka ikon klip. Bila semua
     periodenya terisi, hapus dulu realisasi terakhirnya.
  2. Di "Evidence" tekan "Add link"; isi "Link" dengan alamat laporan dan "Label (optional)" dengan
     "Laporan inspeksi"; tekan "Add link".
  3. "Add file" dan pilih "Berita acara inspeksi.pdf".
  4. "Add file" dan pilih "Foto inspeksi lapangan.jpg" (foto kamera 4032×3024, sekitar 5 MB).
  5. "Save 1 actual".
  6. Buka baris KPI; di riwayat periode tekan "3 evidence items".
  7. Muat ulang.
- **Kriteria berhasil:** ketiga bukti tampil di bawah barisnya sebelum disimpan; toast "1 actual saved"; di rincian KPI periode itu menampilkan "3 evidence items", dan daftarnya memuat tautan
  "Laporan inspeksi" ke alamat yang diisi serta tombol unduh berkas PDF dan foto; setelah muat ulang
  penanda bukti tetap ada.
- **Data:** KPI seed Operations dengan PIC staff; bukti dibuat oleh journey (foto 5 MB
  dibuat dengan ffmpeg).
- **Ponsel (360×780):** tidak

## J-W2 — Menerbitkan SOP dan memperbaruinya untuk tim

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin menerbitkan SOP yang merujuk sebuah task lalu
  memperbaruinya supaya tim membaca versi terbaru dan bisa membuka pekerjaan yang dirujuk.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task" (judul JRN), "Open task" di toast, dan salin alamat halaman task.
  2. Knowledge › "New document" › "SOP" di halaman kosong; isi judul "JRN SOP ‹waktu›", ketik "JRN langkah
     pertama" di akhir dokumen; kembali ke daftar lewat "Knowledge" di bar atas; buka lagi; "More actions" ›
     "Info"; "Publish" › "Publish"; kembali ke daftar dan buka lagi. Sesi pembuatan menjadi Version 1; sesi
     publikasi tidak mengubah isi, jadi tidak menambah versi.
  3. Langsung tambah paragraf "JRN langkah kedua", pilih kalimat itu (klik tiga kali), `Ctrl+K`, isi alamat
     task di "Link address", Enter; kembali ke daftar (Version 2); buka lagi.
  4. Keluar.
  5. Supervisor: Knowledge › cari judulnya › buka.
  6. Muat ulang.
  7. `Ctrl`+klik (`Cmd`+klik di macOS) tautan "JRN langkah kedua" di teks.
- **Kriteria berhasil:** kursor berada di judul saat dokumen baru terbuka; panel "Info" menampilkan jenis SOP
  dan divisi Operations; toast "Published"; dokumen terbit langsung bisa diketik tanpa tombol "Edit", dan "Info"
  menampilkan status berbagi "Division Operations"; "JRN langkah kedua" menjadi tautan ke task; supervisor
  melihat "JRN langkah pertama" dan "JRN langkah kedua", dan "Version history" menandai Version 2 (sesi ubah)
  sebagai "Current" dari 2 versi; isi dan versi tetap setelah muat ulang; tautan membuka halaman task di aplikasi
  pada tab yang sama, tanpa tab baru.
- **Data:** knowledge JRN dan task JRN baru di Operations.
- **Ponsel (360×780):** tidak

## J-W6 — Membuka riwayat versi dokumen, membaca versi 1, dan memulihkannya

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`); juga Supervisor (role lain yang boleh menulis
  knowledge).
- **Tujuan:** Sebagai penulis knowledge saya ingin melihat versi lama dokumen dan memulihkannya supaya
  perubahan yang keliru bisa dibatalkan tanpa kehilangan riwayat.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document"; ketik judul "JRN versi ‹waktu›", Enter, ketik "JRN teks satu"; kembali ke daftar (di ponsel:
     "Done" dulu).
  2. Buka draf dari daftar (di ponsel: "Edit"); ganti isi menjadi "JRN teks dua"; kembali ke daftar; buka lagi.
  3. "More actions" › "Version history": buka "Version 1".
  4. Baca tampilan versi 1.
  5. "Restore version 1" dan konfirmasi.
  6. Muat ulang; buka "Version history".
  7. "More actions" › "Delete document" dan konfirmasi.
- **Kriteria berhasil:** Enter di judul memindahkan kursor ke isi, dan teks yang diketik tersimpan (status
  "Saved"); dokumen tampil di daftar; setelah sesi kedua, dokumen hanya memuat "JRN teks dua"; riwayat berisi 2
  versi (Version 2 "Current"); versi 1 terbuka hanya baca dengan bar "Version 1", memuat "JRN teks satu" tanpa
  "JRN teks dua", dan tautan "Back to current version"; setelah pulihkan, toast "Version 1 restored" dan bar versi
  hilang; setelah muat ulang, dokumen memuat "JRN teks satu", dan riwayat berisi 3 versi (Version 3 "Current",
  "Restored from version 1"; Version 2; Version 1); setelah dihapus, dokumen tidak ada di daftar Knowledge.
- **Data:** knowledge baru JRN (dihapus di langkah 7).
- **Ponsel (360×780):** ya

## J-W5 — Mencari SOP dan mengunduh dokumennya

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mencari SOP lewat kata kunci dan mengunduh .docx-nya supaya bisa
  dibaca saat luring.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. Siapkan SOP JRN: "New document" › "SOP", isi judul dan teks, kembali ke daftar, buka lagi, "Publish" ›
     "Publish", lalu kembali ke daftar.
  2. Knowledge: ketik kata kunci di Search, filter Kind = SOP.
  3. Klik judul di tabel.
  4. "More actions" › "Download DOCX".
- **Kriteria berhasil:** tabel hanya memuat baris yang sesuai kata kunci dan berjenis SOP; dokumen terbit terbuka
  dengan isinya; unduhan berupa file `.docx` yang memuat teks SOP.
- **Data:** knowledge SOP JRN baru.
- **Ponsel (360×780):** tidak

## J-W9 — Staff membuat dokumen baru, menyimpannya sebagai draf, lalu membagikannya ke divisi

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) →
  Staff → Supervisor
- **Tujuan:** Sebagai penulis knowledge saya ingin menulis dokumen sebagai draf yang hanya saya lihat,
  lalu membagikannya ke divisi saat siap.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document"; ketik judul, Enter, ketik "JRN catatan serah terima shift".
  2. Kembali ke daftar (di ponsel: "Done" dulu); filter Show = "My drafts".
  3. Buka draf (di ponsel: "Edit"); "More actions" › "Download DOCX"; "More actions" › "Info"; kembali ke
     daftar; keluar.
  4. Supervisor: Knowledge › cari judul draf; keluar.
  5. Staff: Knowledge › Show = "My drafts" › buka draf › "Publish" › "Publish" (di ponsel "Publish" ada di
     "More actions"); "More actions" › "Info"; kembali ke daftar.
  6. Knowledge › Show = "My drafts" › cari judulnya; keluar.
  7. Supervisor: Knowledge › cari judulnya › buka; "More actions" › "Info".
- **Kriteria berhasil:** dokumen baru terbuka di dalam aplikasi (di desktop bilah samping tetap terlihat) dengan
  kursor di judul dan badge "Draft"; judul dan isi yang diketik tanpa mouse tersimpan; dokumen tampil di daftar dan
  di filter My drafts dengan akses "Only me" (di ponsel tanda "Draft"); draf terbuka lagi dengan isinya, file
  `.docx` draf memuat isi itu, dan "Info" menampilkan "Only you"; supervisor tidak menemukan draf ("No
  results for …"); setelah publikasi, badge "Draft" hilang, "Info" menampilkan "Division Operations" tanpa "Only
  you", dan My drafts tidak lagi memuatnya; supervisor membaca isi dokumen, dan "Info" menampilkan "Dev Staff".
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** ya

## J-W11 — Reviewer mengomentari dokumen, penulis melihat komentarnya

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Reviewer — Supervisor
  (`supervisor@palemo.test`) → Staff
- **Tujuan:** Sebagai penulis knowledge saya ingin tahu dokumen mana yang punya komentar terbuka dan
  membacanya di samping teksnya.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document"; judul dan isi; kembali ke daftar; buka lagi; "Publish" › "Publish"; kembali ke daftar; keluar.
  2. Supervisor: Knowledge › cari judul › buka; pilih kalimat (klik tiga kali); "Comment" di atas teks terpilih;
     ketik komentar; "Send".
  3. "More actions" › "Comments" › klik kutipan komentar; kembali ke daftar; keluar.
  4. Staff: Knowledge › filter Comments = "Has open comments".
  5. Buka dokumen › "More actions" › "Info"; "More actions" › "Comments".
  6. Muat ulang; "More actions" › "Info".
- **Kriteria berhasil:** toast "Comment added"; panel "Comments" memuat komentar, dan klik kutipannya
  menampilkan teks yang dikomentari; daftar dengan filter memuat dokumen dengan tanda 1 komentar; "Info"
  menampilkan "Open comments" 1; panel "Comments" menampilkan teks komentar, nama "Dev Supervisor", dan teks yang
  dikomentari; jumlahnya tetap setelah muat ulang.
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** tidak

## J-W15 — Pembaca bertanya di dokumen yang tidak bisa ia ubah dan penulis menjawabnya

- **Role:** Pembaca — Staff (`staff@palemo.test`, direkam) dan penulis knowledge — Supervisor
  (`supervisor@palemo.test`, jendela browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai pembaca SOP saya ingin bertanya tepat di kalimat yang tidak jelas, tanpa hak mengubah dokumennya.
- **Titik awal:** Beranda (Tasks), di kedua jendela.
- **Langkah:**
  1. Supervisor: Knowledge › "New document"; judul "JRN dok tanya ‹waktu›"; Enter; ketik dua kalimat; "Publish" ›
     "Publish".
  2. Staff: Knowledge › cari judulnya › buka; pilih kalimat kedua (klik tiga kali).
  3. "Comment"; ketik pertanyaan; "Send". Di ponsel komentar baru tampil di "Comments"; tutup lagi.
  4. Supervisor, tanpa memuat ulang: "More actions" › "Comments"; ketik satu kalimat lagi di dokumen; "Reply" di
     komentar; ketik jawaban; "Reply".
  5. Staff: muat ulang; "More actions" › "Comments"; "Resolve".
- **Kriteria berhasil:** teks terpilih hanya menampilkan "Comment"; toast "Comment added" dan isi dokumen tidak berubah;
  komentar beserta kalimatnya tampil di layar penulis paling lama 10 detik tanpa muat ulang; penulis tetap bisa menyimpan
  tanpa pilihan konflik; setelah muat ulang, pembaca melihat jawabannya, kalimatnya masih tertaut, dan komentar penulis
  tidak punya menu aksi; toast "Comment resolved".
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** ya (jendela penulis tetap desktop)

## J-S13 — Berkolaborasi di task: mention, notifikasi, dan papan yang berubah tanpa muat ulang

- **Role:** Staff (`staff@palemo.test`, direkam) dan Supervisor (`supervisor@palemo.test`, jendela
  browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai staff saya ingin tahu saat supervisor menyebut saya di task dan melihat kartu yang
  ia pindahkan tanpa memuat ulang, supaya kami bisa berdiskusi dan bekerja di papan yang sama.
- **Titik awal:** Beranda (Tasks), di kedua jendela.
- **Langkah:**
  1. Staff: navigasi › Tasks; "Create task" dengan judul "JRN kolaborasi S13 ‹waktu›" untuk diri
     sendiri; cari judulnya di papan.
  2. Supervisor (jendela kedua): navigasi › Tasks; cari judul; buka kartunya; di "Comment" ketik
     "JRN mohon cek @Dev St", pilih "Dev Staff" dari daftar, lanjutkan teks; tekan "Comment".
  3. Staff, tanpa muat ulang: lihat angka di lonceng "Notifications", lalu buka lonceng.
  4. Supervisor: kembali ke papan; seret kartu ke kolom In progress.
  5. Staff, tanpa muat ulang: lihat papan.
  6. Staff: lonceng › "View all" › buka baris task itu.
  7. Staff: tulis balasan "JRN sudah saya cek" › "Comment"; Supervisor membuka lonceng.
  8. Staff: muat ulang halaman task.
- **Kriteria berhasil:** komentar Supervisor tampil dengan "@Dev Staff" dan editor komentar kosong kembali;
  dalam 5 detik angka belum dibaca di nama lonceng Staff bertambah satu tanpa muat ulang dan
  lonceng memuat baris task itu sebagai belum dibaca
  ([ADR 0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)); dalam 5 detik kartu Staff pindah ke In
  progress dan tidak lagi di To do; di halaman Notifications baris task memuat "Unread", judul task, "Mentioned",
  dan "Dev Supervisor"; membuka baris membuka halaman task dengan `comment` di URL dan komentar
  Supervisor terlihat di layar; balasan Staff menaikkan angka lonceng Supervisor (pengikut task) dalam 5
  detik dan barisnya di lonceng berlabel "New comment"; setelah muat ulang kedua komentar tetap ada
  dan tombol "Unfollow" tampil.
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
  2. Buka kartunya; tekan tombol klip "Add attachment" di bawah deskripsi, pilih "Foto lokasi.png" dan
     "Notulen salah.pdf".
  3. "Add attachment" lagi dan pilih "palsu.pdf" (isinya HTML); tutup baris yang ditolak dengan "Dismiss".
  4. "Preview Foto lokasi.png", lalu tutup pratinjau.
  5. Kembali ke papan, lalu buka kartu lagi.
  6. "Delete Notulen salah.pdf" dan konfirmasi "Delete attachment".
  7. Kembali ke papan, muat ulang, lalu buka kartu lagi.
  8. "Add attachment" dan pilih "Foto kamera lokasi.jpg" (foto kamera 4032×3024, sekitar 5 MB);
     pratinjau, tutup, lalu muat ulang.
- **Kriteria berhasil:** kedua berkas tampil di daftar lampiran dengan tombol unduh; "palsu.pdf"
  ditolak dengan "File type not allowed · Only …" tanpa tombol coba lagi, dan daftar tetap berisi dua
  berkas; pratinjau menampilkan gambar; setelah task dibuka ulang daftar tetap berisi dua berkas (ikon
  lampiran tidak tampil di kartu, [ADR 0056](../decisions/0056-papan-dan-kartu.md)); setelah hapus
  daftar berisi satu berkas; setelah muat ulang daftar berisi satu berkas dan foto tetap bisa
  dipratinjau; foto 5 MB selesai diunggah tanpa baris gagal, bisa dipratinjau, dan setelah muat ulang
  daftar berisi dua berkas dengan tombol unduh foto itu.
- **Data:** task lepas JRN baru di Operations milik Staff; berkas dibuat oleh journey (foto 5 MB
  dibuat dengan ffmpeg agar ukurannya seperti foto ponsel, bukan berkas kecil).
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
  3. Simpan; Tasks › "Assigned to me", cari judul.
  4. Buka kartunya.
  5. Kembali ke Tasks, "More" › "Open recurring series" di bar papan, lalu buka seri dari daftar.
  6. "Stop series" dan konfirmasi; tutup dialog seri.
  7. Muat ulang, cari judul, dan buka task lagi.
- **Kriteria berhasil:** toast "Recurring task created"; task hari ini tampil tepat sekali di kolom
  To do; halaman task menampilkan properti "Repeats" berisi "Daily"; daftar "Recurring series" memuat
  seri itu, dan dialog seri menampilkan "Repeat" "Daily"; setelah dihentikan dialog menampilkan
  "Ended", seri hilang dari daftar, dan setelah muat ulang task tetap ada dengan
  "Daily · Ended".
- **Data:** seri dan task lepas JRN baru di Operations milik Staff, mulai hari ini.
- **Ponsel (360×780):** tidak

## J-S17 — Membaca, menandai belum dibaca, mengarsipkan, dan mengembalikan notifikasi

- **Role:** Staff (`staff@palemo.test`, direkam) dan Supervisor (`supervisor@palemo.test`, jendela
  browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai staff saya ingin membaca notifikasi dari lonceng, menandainya belum dibaca bila
  perlu ditindaklanjuti, dan mengarsipkannya tanpa kehilangan notifikasi itu, supaya notifikasi saya
  hanya berisi hal yang masih perlu saya kerjakan.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Staff: "Create task" dengan judul "JRN kotak masuk ‹waktu›" untuk diri sendiri.
  2. Supervisor (jendela kedua): navigasi › Tasks; cari judul; buka kartunya; di "Comment" ketik
     "JRN kotak masuk @Dev St", pilih "Dev Staff", lanjutkan teks; tekan "Comment".
  3. Staff: buka lonceng "Notifications" (di ponsel lewat "Open navigation").
  4. Klik baris task itu di lonceng.
  5. Lonceng › "View all"; tab "Inbox".
  6. Menu "Actions for ‹judul›" › "Mark as unread"; muat ulang.
  7. Menu "Actions for ‹judul›" › "Archive".
  8. Tab "Archived"; muat ulang.
  9. Menu "Actions for ‹judul›" › "Unarchive"; tab "Inbox"; muat ulang.
- **Kriteria berhasil:** lonceng memuat baris task di urutan teratas berlabel "Unread" dan tautan "View all", dan
  namanya menyebut jumlah yang belum dibaca;
  klik baris membuka Detail task dengan `comment` di URL dan komentar Supervisor terlihat, lalu baris di
  lonceng tidak lagi "Unread"; di `/inbox` baris task memuat "Mentioned" dan "Dev Supervisor", dan angka
  tab "Inbox" sama dengan angka di lonceng; "Mark as unread" menambah angka satu dan tetap setelah muat
  ulang; "Archive" menampilkan toast "Archived" dengan "Undo", baris keluar dari tab "Inbox", dan angka
  berkurang satu; di tab "Archived" baris tetap "Unread" dan tab "Archived" tetap terbuka setelah muat
  ulang; "Unarchive" mengembalikan baris ke atas tab "Inbox" sebagai "Unread", dan setelah muat ulang
  angka tab "Inbox" sama dengan angka di lonceng.
- **Data:** task lepas JRN baru di Operations milik Staff; komentar mention dari Supervisor.
- **Ponsel (360×780):** ya

## J-S18 — Menyematkan task dan project lalu membukanya dari Pinned

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menyematkan task dan project yang sering saya buka supaya bisa
  membukanya langsung dari bilah samping ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md#sematkan)).
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task" "JRN pin task ‹waktu›"; "Assigned to me", cari judul, buka kartunya, lalu
     "More" › "Pin task" dan kembali ke papan.
  2. Bilah samping › Projects › "Create project" "JRN pin project ‹waktu›" (di ponsel lewat "Open
     navigation"); di halaman project "More" › "Pin project".
  3. Muat ulang dan lihat kelompok "Pinned" di bilah samping.
  4. Buka task dari "Pinned"; di Detail task "More" › "Unpin task".
  5. Buka project dari "Pinned"; di menu project "More" › "Unpin project".
  6. Navigasi › Tasks, lalu muat ulang.
- **Kriteria berhasil:** setelah disematkan menu "More" berisi "Unpin task" atau "Unpin project"; "Pinned" menampilkan task dengan
  status dan nomor ("To do, OPE-n ‹judul›") dan project, dengan project di bawah task (pin baru di
  bawah), juga setelah muat ulang; item "Pinned" membuka Detail task (h1 judul dan nomor `OPE-n`) dan
  halaman project (h1 nama); setelah dilepas menu berisi "Pin task" atau "Pin project" lagi, task hilang dari "Pinned", dan
  setelah muat ulang task maupun project tidak ada di "Pinned".
- **Data:** task dan project JRN baru milik staff di Operations.
- **Ponsel (360×780):** ya

## J-S19 — Mengikuti task orang lain lalu berhenti mengikuti dari Notifications

- **Role:** Staff (`staff@palemo.test`, direkam) dan Supervisor (`supervisor@palemo.test`, jendela
  browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai staff saya ingin mengikuti task rekan yang memengaruhi pekerjaan saya dan berhenti
  mengikutinya langsung dari Notifications saat tidak lagi relevan, supaya saya tidak perlu membuka task
  itu hanya untuk berhenti menerima pembaruannya.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Supervisor (jendela kedua): navigasi › Tasks; "Create task" dengan judul "JRN diikuti ‹waktu›" dan
     PIC Dev Supervisor.
  2. Staff: navigasi › Tasks; cari judul; buka kartunya; di bagian "Conversation" tekan "Follow".
  3. Staff: Tasks › "Followed"; cari judul; muat ulang.
  4. Supervisor: buka task itu dari kartunya; komentar "JRN pembaruan" › "Comment".
  5. Staff: lonceng › "View all"; tab "Inbox".
  6. Menu "Actions for ‹judul›" › "Unfollow & archive"; tekan "Undo" di toast; muat ulang.
  7. Tasks › "Followed"; cari judul; buka kartu.
  8. Lonceng › "View all"; menu "Actions for ‹judul›" › "Unfollow & archive" tanpa "Undo"; tab
     "Archived".
  9. Muat ulang; Tasks › "Followed"; cari judul; lalu "All tasks" dan buka kartu.
- **Kriteria berhasil:** Detail task menampilkan "PIC: Dev Supervisor" dan tombol berubah dari "Follow"
  menjadi "Unfollow"; halaman "Followed" dengan `view=followed` di URL memuat kartu task,
  juga setelah muat ulang; baris task berlabel "Unread", "New comment", dan "Dev Supervisor"; menu
  baris memuat "Unfollow & archive" karena PIC task bukan Staff; aksi itu mengeluarkan baris dari tab
  "Inbox" dan menampilkan toast "Unfollowed and archived" dengan "Undo"; "Undo" mengembalikan baris ke
  tab "Inbox" (tetap setelah muat ulang) dan task tetap di "Followed" dengan tombol "Unfollow";
  tanpa "Undo" baris pindah ke tab "Archived", dan setelah muat ulang task tidak lagi ada di
  "Followed" dan Detail task menampilkan tombol "Follow".
- **Data:** task lepas JRN baru di Operations milik Supervisor; komentar Supervisor tanpa mention.
- **Ponsel (360×780):** tidak

## J-S20 — Menunda task dari Notifications dan dari Detail task

- **Role:** Staff (`staff@palemo.test`, direkam) dan Supervisor (`supervisor@palemo.test`, jendela
  browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai staff saya ingin menunda task yang belum bisa saya kerjakan sampai waktu tertentu,
  supaya task itu keluar dari tab Inbox dan kembali saat saya siap menanganinya.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Staff: "Create task" dengan judul "JRN tunda ‹waktu›" untuk diri sendiri.
  2. Supervisor (jendela kedua): navigasi › Tasks; cari judul; buka kartunya; komentar "JRN tunda
     @Dev St", pilih "Dev Staff" › "Comment".
  3. Staff: lonceng › "View all"; tab "Inbox"; menu "Actions for ‹judul›" ›
     "Snooze" › "1 hour".
  4. Tab "Snoozed"; muat ulang.
  5. Menu "Actions for ‹judul›" › "Return now"; tab "Inbox".
  6. Buka baris task; di Detail task "More" › "Snooze task" › "3 hours"; muat ulang.
  7. Lonceng › "View all"; tab "Snoozed"; menu "Actions for ‹judul›" ›
     "Return now"; tab "Inbox".
  8. Menu "Actions for ‹judul›" › "Snooze" › "1 day"; tekan "Undo" di toast dalam 10 detik; muat
     ulang; tab "Snoozed".
- **Kriteria berhasil:** setiap pilihan waktu tetap di menu "Snooze" ("1 hour", "3 hours", "1 day",
  "3 days", "1 week"; ADR 0052) menampilkan tanggal dan jam kembali; setelah
  "Snooze" baris keluar dari tab "Inbox" dan angka belum dibaca berkurang satu; di tab "Snoozed" baris
  task menampilkan "Returns ‹tanggal dan jam›" sama dengan pilihan, dan tab "Snoozed" tetap terbuka
  setelah muat ulang; "Return now" mengeluarkan baris dari tab "Snoozed" dan menaruhnya di atas tab
  "Inbox" sebagai "Unread" dengan "Snooze ended · n updates", dan angka belum dibaca kembali seperti
  semula; Detail task menampilkan "Snoozed until ‹tanggal dan jam›" sesuai pilihan, juga setelah
  muat ulang, dan tab "Snoozed" menampilkan waktu "Returns" yang sama; "Snooze" dari baris menampilkan
  toast "Snoozed" dengan "Undo" selama 10 detik; "Undo" mengembalikan baris ke tab "Inbox" dengan status
  baca seperti sebelum ditunda, dan setelah muat ulang baris tidak ada di tab "Snoozed".
- **Data:** task lepas JRN baru di Operations milik Staff; komentar mention dari Supervisor.
- **Ponsel (360×780):** tidak

## J-S21 — Mengurungkan pindah status dan ganti PIC lewat toast Undo

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin membatalkan perubahan task yang keliru lewat toast "Undo" supaya
  task kembali seperti semula tanpa mengubahnya ulang secara manual
  ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md#urungkan-perubahan-task)).
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task" "JRN urungkan ‹waktu›", lalu buka dari toast "Open task".
  2. "Status" › "In progress", lalu "Undo" di toast "Moved to In progress".
  3. Muat ulang.
  4. Klik PIC di Detail task dan pilih "Dev Supervisor" (langsung tersimpan,
     [0060](../decisions/0060-ubah-task-langsung-dan-review-di-detail-task.md)); lalu "Undo" di
     toast "PIC changed".
  5. Muat ulang.
- **Kriteria berhasil:** setelah pindah status kontrol status menampilkan "Status: In progress" dan toast
  "Moved to In progress" memuat "Undo"; setelah "Undo" toast tertutup dan status kembali "Status: To
  do", juga setelah muat ulang; setelah ganti PIC properti PIC menampilkan "PIC: Dev Supervisor" dan toast "PIC
  changed" memuat "Undo"; setelah "Undo" properti PIC kembali "PIC: Dev Staff"; setelah muat ulang PIC tetap
  "Dev Staff" dan status "To do".
- **Data:** task JRN baru milik staff di Operations.
- **Ponsel (360×780):** tidak

## J-S22 — Menemukan task lewat nomornya di Search

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menemukan task dari nomornya, misalnya yang disebut rekan,
  supaya tidak perlu mengingat judulnya ([0054](../decisions/0054-nomor-task-dan-prefix-divisi.md#tampilan-route-dan-cari)).
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task" "JRN nomor ‹waktu›"; "Assigned to me", cari judul, dan catat nomor `OPE-n` di
     kartunya.
  2. Tasks › "All tasks"; isi "Search" dengan nomor itu.
  3. Buka kartu.
  4. Muat ulang.
- **Kriteria berhasil:** kartu menampilkan nomor `OPE-n`; pencarian nomor di "All tasks" menghasilkan
  tepat satu kartu, yaitu task itu; Detail task
  menampilkan h1 judul dan nomor yang sama, juga setelah muat ulang.
- **Data:** task JRN baru milik staff di Operations (prefix `OPE`).
- **Ponsel (360×780):** ya

## J-S23 — Mengatur task saya di kelompok pribadi

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mengelompokkan task saya menurut kapan akan saya kerjakan supaya
  rencana hari ini jelas tanpa mengubah status atau tenggat yang dilihat tim.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task" dua kali: "JRN rencana ‹waktu› satu" dan "JRN rencana ‹waktu› dua".
  2. Tasks › "Assigned to me" › tab "List"; ketik awal judul di "Search".
  3. Pada task pertama buka "Actions", lalu pilih "Today".
  4. Seret task kedua ke "Today" (di ponsel lewat "Actions").
  5. "Actions" › "Move up", lalu "Move down" pada task kedua.
  6. "Actions" › "Later" pada task kedua, lalu "Undo" di toast.
  7. Muat ulang.
  8. Buka task pertama.
- **Kriteria berhasil:** daftar menampilkan kelompok Recently assigned, Today, Next week, dan Later; task baru
  mula-mula ada di Recently assigned; setiap pemindahan menampilkan task hanya di kelompok tujuan; "Move up" dan
  "Move down" mengubah urutan; "Undo" mengembalikan task ke Today; setelah muat ulang kelompok dan
  urutannya tetap; status task tetap To do.
- **Data:** dua task JRN baru milik staff di Operations.
- **Ponsel (360×780):** ya
