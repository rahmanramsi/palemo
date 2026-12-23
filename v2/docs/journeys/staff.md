# Staff (termasuk penanggung jawab KPI dan penulis knowledge)

## J-S1 — Melihat pekerjaan terlambat, hari ini, dan minggu ini

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin melihat task saya yang terlambat dan jatuh tempo hari ini paling atas
  supaya saya mengerjakan yang paling mendesak lebih dulu.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Navigasi › Tasks; "Create task" tiga kali: "JRN prioritas ‹waktu› kemarin", "… hari ini", dan "… lusa",
     dengan tenggat dipilih di date picker.
  2. Panel Work › "Assigned to me" (di ponsel lewat "Open navigation"); "Filter" › Due "Overdue"; cari
     "JRN prioritas ‹waktu›".
  3. "Filter" › Due "Due today".
  4. "Filter" › Due "Due this week".
  5. "Filter" › Due "Overdue", buka kartu task kemarin.
- **Kriteria berhasil:** view picker menampilkan "View: Assigned to me" dan URL memuat `view=assigned`;
  dengan Overdue papan hanya berisi kartu task kemarin di kolom To do dengan label "Overdue by 1 day"; Due today hanya berisi kartu task hari ini (label "Today"); Due this week berisi task
  yang tenggatnya jatuh pada Senin–Minggu pekan berjalan (ketiganya bila hari ini Selasa–Jumat); setiap
  kartu menampilkan tenggat yang dipilih tanpa label "Standalone task"; detail task terlambat menampilkan
  tenggat yang sama dan "Overdue by 1 day", dan item nav "Tasks" tetap aktif di rail (di ponsel di laci
  "Open navigation").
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
  3. Simpan; "Filter" › Due "Due today", pemilih view › "Assigned to me", cari judul.
  4. Buka task dari toast "Open task" atau kartunya.
- **Kriteria berhasil:** kartu task baru tampil di kolom To do dengan tenggat hari ini (label "Today"); detail task
  menampilkan judul, nomor task (`PREFIX-n`), kontrol "Status: To do", PIC "Dev Staff", tenggat absolut tanpa
  label "Today", dan aksi "Submit for review"; setelah muat ulang task tetap ada dengan status dan PIC yang sama.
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
  3. Pindah ke halaman lain (Projects) dan lihat timer aktif "Running timer" di rail (di ponsel di laci
     "Navigation" yang dibuka dengan "Open navigation").
  4. Kembali ke task lewat tautan judul task di timer rail.
  5. "Stop timer".
- **Kriteria berhasil:** timer aktif dengan judul task terlihat di rail saat berpindah halaman; tautannya
  membuka task itu (laci ponsel tertutup); setelah Stop, "Time logged"
  berisi satu entri dengan durasi > 0; setelah muat ulang entri tetap ada dan rail tidak lagi menampilkan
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
  1. Staff membuat task JRN (tenggat hari ini).
  2. "Submit for review" dengan catatan "JRN mohon review", lalu keluar.
  3. Supervisor masuk, membuka Review queue dari rail (badge jumlah menunggu), dan membuka task
     itu.
  4. "Request revision" dengan catatan "JRN perbaiki lampiran".
  5. Supervisor membuka Review queue lagi, lalu keluar.
  6. Staff masuk; Tasks › pemilih view "Assigned to me", "Filter" › Due "Due today", cari judul, lalu buka
     kartunya.
  7. Membaca alasan revisi dan riwayat review.
- **Kriteria berhasil:** Review queue memuat task itu, dan bagian "Decision" di Detail task menampilkan
  "Submitted by Dev Staff" dan catatan staff ([0060](../decisions/0060-ubah-task-langsung-dan-review-di-detail-task.md)); setelah
  keputusan task hilang dari antrean dan badge Review queue berkurang satu; di Tasks kartu task tepat sekali ada di kolom "In progress" (penanda "Revision
  requested" hanya di Detail task, [ADR 0056](../decisions/0056-papan-dan-kartu.md)); detail task
  menampilkan "Status: In progress" dan peringatan
  "Revision requested" dengan "JRN perbaiki lampiran", riwayat review "Submission · Revision requested"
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
  3. Staff membuka Tasks › pemilih view "Assigned to me", mencari judul, membuka kartu di kolom "In
     progress", membaca alasan revisi, lalu "Resubmit for review"
     dengan catatan "JRN angka sudah dilengkapi"; keluar.
  4. Supervisor membuka pengajuan ke-2 dari Review queue dan "Approve task".
  5. Supervisor membuka Review queue lagi, lalu keluar.
  6. Staff masuk; Tasks › pemilih view "Assigned to me", cari judul task.
  7. Buka task dari kartunya di kolom Done.
  8. Muat ulang.
- **Kriteria berhasil:** setelah pengajuan ulang detail task menampilkan "Status: In review",
  "Submitted ‹waktu› by Dev Staff", dan riwayat review "Submission #2" dengan catatan pengajuan ulang;
  supervisor melihat "Submission #2" dan catatan itu di bagian "Decision", dan setelah disetujui task tidak lagi
  ada di Review queue; di Tasks kartu task itu tepat sekali ada di kolom Done dan tidak ada di kolom To do, In
  progress, atau In review; detail task
  menampilkan "Status: Done" dan "Approved … by Dev Supervisor" tanpa tombol "Resubmit for review", dengan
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
  1. Rail › My division; bila halaman membuka divisi lain (staff anggota lebih dari satu divisi), pilih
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
  "Delete objective", "Add KPI", "Edit KPI", "Delete KPI", "Edit vision", "Add mission", atau "Import from
  Excel" di divisi, objective, maupun Detail KPI; KPI milik orang lain tidak punya menu aksi atau "Record
  actual"; menu aksi KPI saya hanya berisi "Record actual".
- **Data:** objective dan KPI seed Operations 2026 (hanya dibaca).
- **Ponsel (360×780):** tidak

## J-S10 — Menggeser task sendiri di papan Tasks sampai Done tanpa review

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menggeser task yang tidak wajib review di papan Tasks dari To do sampai
  Done dan mengatur urutannya supaya papan saya mencerminkan prioritas kerja tanpa menunggu reviewer.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task"; isi judul "JRN kartu S10 ‹waktu›"; biarkan "Requires review" tidak dicentang; simpan.
  2. Pemilih view › "Assigned to me"; cari judul.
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
     simpan. Detail task terbuka.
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
  kartu tidak menampilkan penanda persetujuan; Detail task menampilkan "Status: Done" dan riwayat review berisi
  pengajuan "Withdrawn" dan pengajuan "In review"; pindah ke To do membuka kembali task tanpa dialog,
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
  1. Supervisor: navigasi › Tasks; "More" › "Labels"; isi Name "JRN label S11 ‹waktu›"; "Add label";
     tutup; keluar.
  2. Staff: navigasi › Tasks; cari "JRN kartu S11 ‹waktu›"; di kolom In review tekan "+" ("Add card to
     In review"); ketik judul itu; Enter; lalu Esc.
  3. Buka kartu dari judulnya.
  4. Properti Labels belum tampil karena kosong; tekan "Add property" › "Labels", centang label JRN,
     tutup popover, lalu kembali lewat tautan "Tasks" di bar atas
     ([0063](../decisions/0063-susunan-detail-task.md)).
  5. Buka kartu lagi; "Status" › "Done"; kembali ke papan.
  6. Buka kartu lagi; "More" › "Archive"; kembali ke papan.
  7. Muat ulang; "More" › "Archive" di bar papan.
- **Kriteria berhasil:** label baru tampil di dialog Labels; setelah Enter kartu tampil di urutan terakhir
  In review dan kolom isian kosong kembali, Esc menutup isian; membuka kartu menampilkan halaman
  Detail task dengan tautan kembali "Tasks"; Detail task menampilkan "Status: In review" dan "Submitted ‹waktu› by Dev Staff" (kartu
  cepat di In review langsung diajukan,
  [ADR 0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md)); label tampil di Detail task,
  juga setelah dibuka ulang, dan setelah kembali fokus ada di kartu itu (chip label tidak tampil di kartu,
  [ADR 0056](../decisions/0056-papan-dan-kartu.md)); "Done" tidak membuka dialog, menampilkan toast
  "Moved to Done", Detail task menampilkan "Status: Done", dan kartu ada di kolom Done; "Archive" menampilkan
  toast "Archived" dan kartu hilang dari kolom Done, juga setelah muat ulang; dialog "Archived cards"
  memuat kartu itu dengan tombol "Restore ‹judul›".
- **Data:** label JRN baru di divisi Operations; task lepas JRN baru.
- **Ponsel (360×780):** tidak

## J-S12 — Menyaring papan Tasks dan filter tetap tersimpan di alamat halaman

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mempersempit papan Tasks menurut judul, tenggat, view, dan project
  supaya saya cepat menemukan pekerjaan yang saya cari, dan filter tetap terpasang saat halaman dimuat
  ulang.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Navigasi › Tasks; "Create task"; isi judul "JRN filter S12 ‹waktu›" tanpa tenggat; "Create task".
  2. Ketik judul di "Search".
  3. "Filter" › Due "Due today", lalu "Filter" › Due "No due date".
  4. View picker › "Assigned to me"; buka "Filter"; tutup; view picker › "All tasks".
  5. "Filter" › Project › pilih project pertama; tutup panel; hapus chip "Project: ‹nama›".
  6. Muat ulang.
  7. "Clear all".
- **Kriteria berhasil:** item nav "Tasks" aktif; setelah pencarian kolom To do hanya berisi kartu itu dan
  URL memuat `q`; dengan "Due today" kartu hilang (`due=today`), dengan "No due date" kartu tampil lagi
  (`due=none`), chip "Due: No due date" dan tombol "Filter, 1 active" tampil, dan pencarian tetap;
  dengan view "Assigned to me" URL memuat `view=assigned`, `due=none` dan pencarian tetap, kartu tetap
  tampil, dan membuka lalu menutup panel Filter tidak menghapus kondisi tetap view (view picker tetap
  "View: Assigned to me", `view=assigned`, hanya chip "Due: No due date"; ADR 0051); kembali ke "All tasks"
  `view` hilang dari URL; memilih project menampilkan chip "Project: ‹nama›", tombol "Filter, 2 active",
  URL memuat `project` dan tetap `due=none`, dan kartu task lepas hilang; menghapus chip Project
  menghapus `project`, chip Due tetap, tombol "Filter, 1 active", dan kartu tampil lagi; setelah muat
  ulang "Search" masih berisi judul, Due tetap "No due date", dan kolom To do hanya berisi kartu itu;
  "Clear all" menghapus semua chip dan `due`, pencarian tetap, kartu tetap tampil.
- **Data:** task lepas JRN baru.
- **Ponsel (360×780):** tidak

## J-K3 — Penanggung jawab mengisi realisasi KPI dan melihat riwayatnya

- **Role:** Penanggung jawab KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penanggung jawab KPI saya ingin menemukan KPI saya dari beranda dan mengisi realisasi periode ini
  supaya capaian KPI divisi terbarui.
- **Titik awal:** Beranda (Tasks), lalu navigasi › My KPIs.
- **Langkah:**
  1. Dari beranda buka My KPIs lewat rail (di ponsel lewat laci "Navigation" dari "Open navigation"); temukan "Tiket
     selesai tepat waktu" di bagian "KPIs 2026".
  2. "Record actual", isi nilai periode terbuka (mis. 91) dan simpan.
  3. Buka nama KPI (Detail KPI).
  4. Lihat tabel periode/grafik dan Activity.
- **Kriteria berhasil:** toast sukses; Detail KPI menampilkan nilai baru di periode itu dan "Last actual"
  sesuai periode; Activity mencatat realisasi ("Actual saved"); setelah muat ulang nilai tetap; item rail aktif (di ponsel di laci) dan breadcrumb (tautan kembali di ponsel) tetap "My KPIs".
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
  4. "Add file" dan pilih "Foto inspeksi lapangan.jpg" (foto kamera 4032×3024, sekitar 5 MB).
  5. "Save actual".
  6. Buka nama KPI; di riwayat periode tekan "3 evidence items".
  7. Muat ulang.
- **Kriteria berhasil:** ketiga bukti tampil di dialog sebelum disimpan; toast "Actual for ‹periode›
  saved"; di Detail KPI periode itu menampilkan "3 evidence items", dan daftarnya memuat tautan
  "Laporan inspeksi" ke alamat yang diisi serta tombol unduh berkas PDF dan foto; setelah muat ulang
  penanda bukti tetap ada.
- **Data:** KPI seed Operations dengan penanggung jawab staff; bukti dibuat oleh journey (foto 5 MB
  dibuat dengan ffmpeg).
- **Ponsel (360×780):** tidak

## J-W2 — Menerbitkan SOP dan memperbaruinya untuk tim

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin menerbitkan SOP yang merujuk sebuah task lalu
  memperbaruinya supaya tim membaca versi terbaru dan bisa membuka pekerjaan yang dirujuk.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task" (judul JRN), "Open task" di toast, dan salin alamat halaman task.
  2. Knowledge › "New document" › SOP; ubah judul menjadi "JRN SOP ‹waktu›", ketik "JRN langkah
     pertama" di kanvas Wordcraft, tutup editor; buka lagi dari "Recently opened" (draf terbuka dalam
     Editing); "Share" › "Publish"; tutup editor dan buka lagi. Sesi pembuatan menjadi Version 1 dan
     sesi publikasi Version 2.
  3. "Edit" di bar atas, tambah paragraf "JRN langkah kedua", pilih kalimat itu (Home, Shift+End),
     `Ctrl+K`, isi alamat task di dialog Insert Hyperlink milik Wordcraft, Tab ke OK, Enter; tutup
     editor (Version 3); buka lagi dari "Recently opened".
  4. Keluar.
  5. Supervisor: Knowledge › cari judulnya › buka.
  6. Muat ulang.
  7. Klik tautan "JRN langkah kedua" di kanvas.
- **Kriteria berhasil:** panel "Info" menampilkan jenis SOP dan divisi Operations, toast "Published",
  dokumen terbit terbuka dalam Viewing, dan "Info" menampilkan status berbagi "Division Operations";
  "JRN langkah kedua" menjadi tautan ke task; SOP terbuka bagi supervisor dalam Viewing dengan
  "JRN langkah pertama" dan "JRN langkah kedua" di region "Document text", dan Version history menandai
  Version 3 (sesi edit) sebagai "Current" dari 3 versi; isi dan versi tetap setelah muat ulang; klik
  tautan membuka halaman task di aplikasi pada tab yang sama, tanpa tab baru.
- **Data:** knowledge JRN dan task JRN baru di Operations.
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
  3. "More" › "Version history": buka "Version 1".
  4. Baca tampilan versi 1.
  5. "Restore version 1" dan konfirmasi.
  6. Muat ulang; buka "Version history".
  7. "More" › "Delete document" dan konfirmasi.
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
  1. Siapkan SOP JRN: "New document" › SOP, tulis isi di kanvas Wordcraft, tutup editor, buka lagi
     dari "Recently opened", "Share" › "Publish", lalu tutup editor ("Back").
  2. Knowledge di rail: ketik kata kunci di Search, filter Kind = SOP.
  3. Buka hasil.
  4. "More" › "Download DOCX".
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
  3. Buka draf (terbuka dalam Editing); "More" › "Info"; tutup editor; keluar.
  4. Supervisor: Knowledge › cari judul draf; keluar.
  5. Staff: Knowledge › Show = "My drafts" › buka draf › "Share" › "Publish"; "More" › "Info";
     tutup editor.
  6. Knowledge › Show = "My drafts" › cari judulnya; keluar.
  7. Supervisor: Knowledge › cari judulnya › buka; "More" › "Info".
- **Kriteria berhasil:** editor terbuka layar penuh dengan "Share" dan "More" terlihat (di ponsel
  "Share" tetap tombol terlihat); teks yang diketik tanpa klik tersimpan; setelah ditutup, dokumen tampil
  di "Recently opened" dan di filter My drafts dengan badge "Draft"; draf terbuka dalam Editing dengan
  isinya, dan "Info" menampilkan "Draft · Only you"; supervisor tidak menemukan draf ("No results for
  …"); setelah publikasi, "Info" menampilkan "Division Operations" tanpa "Draft · Only you", dan My
  drafts tidak lagi memuatnya; supervisor membuka dokumen dalam Viewing dengan isinya di region
  "Document text", dan "Info" menampilkan "Updated … by Dev Staff".
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** ya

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
  3. "More" › "Comments" › klik komentar; tutup editor; keluar.
  4. Staff: Knowledge › filter Comments = "Has open comments".
  5. Buka dokumen › "More" › "Info"; "More" › "Comments".
  6. Muat ulang; "More" › "Info".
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
  2. "More" › "Export PDF".
  3. "More" › "Download DOCX".
  4. "Share" › "Publish" dari editor.
  5. Tutup editor; buka lagi dari "Recently opened" dan muat ulang (Viewing); "More" ›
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
  2. Supervisor (jendela kedua): navigasi › Tasks; cari judul; buka kartunya; di "Comment" ketik
     "JRN mohon cek @Dev St", pilih "Dev Staff" dari daftar, lanjutkan teks; tekan "Comment".
  3. Staff, tanpa muat ulang: lihat bagian "Inbox" di panel Work.
  4. Supervisor: kembali ke papan; seret kartu ke kolom In progress.
  5. Staff, tanpa muat ulang: lihat papan.
  6. Staff: panel Work › "Inbox" › buka baris task itu di halaman Inbox.
  7. Staff: tulis balasan "JRN sudah saya cek" › "Comment"; Supervisor membuka "Inbox" dari panel Work.
  8. Staff: muat ulang halaman task.
- **Kriteria berhasil:** komentar Supervisor tampil dengan "@Dev Staff" dan kolom input kosong kembali;
  dalam 5 detik angka belum dibaca di tautan "Inbox" panel Work Staff bertambah satu tanpa muat ulang dan
  panel memuat baris task itu sebagai belum dibaca (pengganti lonceng,
  [ADR 0051](../decisions/0051-blok-work-dan-kotak-masuk.md)); dalam 5 detik kartu Staff pindah ke In
  progress dan tidak lagi di To do; di halaman Inbox baris task memuat "Unread", judul task, "Mentioned
  you", dan "Dev Supervisor"; membuka baris membuka halaman task dengan `comment` di URL dan komentar
  Supervisor terlihat di layar; balasan Staff menaikkan angka "Inbox" Supervisor (pengikut task) dalam 5
  detik dan barisnya di halaman Inbox berlabel "New comment"; setelah muat ulang kedua komentar tetap ada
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
  6. "Delete Notulen salah.pdf" dan konfirmasi "Delete".
  7. Kembali ke papan, muat ulang, lalu buka kartu lagi.
  8. "Add attachment" dan pilih "Foto kamera lokasi.jpg" (foto kamera 4032×3024, sekitar 5 MB);
     pratinjau, tutup, lalu muat ulang.
- **Kriteria berhasil:** kedua berkas tampil di daftar lampiran dengan tombol unduh; "palsu.pdf"
  ditolak dengan "This file type isn’t allowed" tanpa tombol coba lagi, dan daftar tetap berisi dua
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
  3. Simpan; pemilih view › "Assigned to me", cari judul.
  4. Buka kartunya.
  5. Kembali ke Tasks, "More" › "Recurring" di bar papan, lalu buka seri dari daftar.
  6. "Stop series" dan konfirmasi; tutup dialog seri.
  7. Muat ulang, cari judul, dan buka task lagi.
- **Kriteria berhasil:** toast "Recurring task created"; task hari ini tampil tepat sekali di kolom
  To do; halaman task menampilkan teks "Repeats daily" (bukan badge); daftar "Recurring series" memuat
  seri itu, dan dialog seri menampilkan "Repeats daily"; setelah dihentikan dialog menampilkan
  "Repeats daily · Ended", seri hilang dari daftar, dan setelah muat ulang task tetap ada dengan teks
  "Repeats daily · Ended".
- **Data:** seri dan task lepas JRN baru di Operations milik Staff, mulai hari ini.
- **Ponsel (360×780):** tidak

## J-S17 — Membaca, menandai belum dibaca, mengarsipkan, dan mengembalikan notifikasi di Kotak masuk

- **Role:** Staff (`staff@palemo.test`, direkam) dan Supervisor (`supervisor@palemo.test`, jendela
  browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai staff saya ingin membaca notifikasi dari panel Work, menandainya belum dibaca bila
  perlu ditindaklanjuti, dan mengarsipkannya tanpa kehilangan notifikasi itu, supaya Kotak masuk saya
  hanya berisi hal yang masih perlu saya kerjakan.
- **Titik awal:** Beranda (Tasks) untuk Staff; Divisi saya untuk Supervisor.
- **Langkah:**
  1. Staff: "Create task" dengan judul "JRN kotak masuk ‹waktu›" untuk diri sendiri.
  2. Supervisor (jendela kedua): navigasi › Tasks; cari judul; buka kartunya; di "Comment" ketik
     "JRN kotak masuk @Dev St", pilih "Dev Staff", lanjutkan teks; tekan "Comment".
  3. Staff: lihat bagian "Inbox" di panel Work (di ponsel lewat "Open navigation").
  4. Klik baris task itu di panel "Inbox".
  5. Panel "Inbox" › "View all"; tab "Inbox".
  6. Menu "Actions for ‹judul›" › "Mark as unread"; muat ulang.
  7. Menu "Actions for ‹judul›" › "Archive".
  8. Tab "Archived"; muat ulang.
  9. Menu "Actions for ‹judul›" › "Unarchive"; tab "Inbox"; muat ulang.
- **Kriteria berhasil:** bagian "Inbox" panel menampilkan judul dengan angka belum dibaca, paling banyak 5
  baris, dan tautan "View all"; baris task teratas berlabel "Unread" dengan nomor `PREFIX-n` dan judul;
  klik baris membuka Detail task dengan `comment` di URL dan komentar Supervisor terlihat, lalu baris
  panel tidak lagi "Unread"; di `/inbox` baris task memuat "Mentioned you · Dev Supervisor" dan angka
  tab "Inbox" sama dengan angka di panel; "Mark as unread" menambah angka satu dan tetap setelah muat
  ulang; "Archive" menampilkan toast "Archived" dengan "Undo", baris keluar dari tab "Inbox", dan angka
  berkurang satu; di tab "Archived" baris tetap "Unread" dan tab "Archived" tetap terbuka setelah muat
  ulang; "Unarchive" mengembalikan baris ke atas tab "Inbox" sebagai "Unread", dan setelah muat ulang
  angka tab "Inbox" sama dengan angka di panel.
- **Data:** task lepas JRN baru di Operations milik Staff; komentar mention dari Supervisor.
- **Ponsel (360×780):** ya

## J-S18 — Menyematkan task dan project lalu membukanya dari Pinned

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menyematkan task dan project yang sering saya buka supaya bisa
  membukanya langsung dari panel Work ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md#sematkan)).
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. "Create task" "JRN pin task ‹waktu›"; "Assigned to me", cari judul, buka kartunya, lalu
     "More" › "Pin" dan kembali ke papan.
  2. Panel Work › Projects › "Create project" "JRN pin project ‹waktu›" (di ponsel lewat "Open
     navigation"); di halaman project "More" › "Pin".
  3. Muat ulang dan lihat bagian "Pinned" di panel Work.
  4. Buka task dari "Pinned"; di Detail task "More" › "Unpin".
  5. Buka project dari "Pinned"; di menu project "More" › "Unpin".
  6. Navigasi › Tasks, lalu muat ulang.
- **Kriteria berhasil:** setelah "Pin" menu "More" berisi "Unpin"; "Pinned" menampilkan task dengan
  status dan nomor ("To do, OPE-n ‹judul›") dan project, dengan project di bawah task (pin baru di
  bawah), juga setelah muat ulang; item "Pinned" membuka Detail task (h1 judul dan nomor `OPE-n`) dan
  halaman project (h1 nama); setelah "Unpin" menu berisi "Pin" lagi, task hilang dari "Pinned", dan
  setelah muat ulang task maupun project tidak ada di "Pinned".
- **Data:** task dan project JRN baru milik staff di Operations.
- **Ponsel (360×780):** ya

## J-S19 — Mengikuti task orang lain lalu berhenti mengikuti dari Kotak masuk

- **Role:** Staff (`staff@palemo.test`, direkam) dan Supervisor (`supervisor@palemo.test`, jendela
  browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai staff saya ingin mengikuti task rekan yang memengaruhi pekerjaan saya dan berhenti
  mengikutinya langsung dari Kotak masuk saat tidak lagi relevan, supaya saya tidak perlu membuka task
  itu hanya untuk berhenti menerima pembaruannya.
- **Titik awal:** Beranda (Tasks) untuk Staff; Divisi saya untuk Supervisor.
- **Langkah:**
  1. Supervisor (jendela kedua): navigasi › Tasks; "Create task" dengan judul "JRN diikuti ‹waktu›" dan
     PIC Dev Supervisor.
  2. Staff: navigasi › Tasks; cari judul; buka kartunya; di bagian "Activity" tekan "Follow".
  3. Staff: panel Work › "Followed"; cari judul; muat ulang.
  4. Supervisor: buka task itu dari kartunya; komentar "JRN pembaruan" › "Comment".
  5. Staff: panel "Inbox" › "View all"; tab "Inbox".
  6. Menu "Actions for ‹judul›" › "Unfollow & archive"; tekan "Undo" di toast; muat ulang.
  7. Panel Work › "Followed"; cari judul; buka kartu.
  8. Panel "Inbox" › "View all"; menu "Actions for ‹judul›" › "Unfollow & archive" tanpa "Undo"; tab
     "Archived".
  9. Muat ulang; panel Work › "Followed"; cari judul; lalu "All tasks" dan buka kartu.
- **Kriteria berhasil:** Detail task menampilkan "PIC: Dev Supervisor" dan tombol berubah dari "Follow"
  menjadi "Unfollow"; view picker "View: Followed" dengan `view=followed` di URL memuat kartu task,
  juga setelah muat ulang; baris Inbox task berlabel "Unread" dan "New comment · Dev Supervisor"; menu
  baris memuat "Unfollow & archive" karena PIC task bukan Staff; aksi itu mengeluarkan baris dari tab
  "Inbox" dan menampilkan toast "Unfollowed and archived" dengan "Undo"; "Undo" mengembalikan baris ke
  tab "Inbox" (tetap setelah muat ulang) dan task tetap di view "Followed" dengan tombol "Unfollow";
  tanpa "Undo" baris pindah ke tab "Archived", dan setelah muat ulang task tidak lagi ada di view
  "Followed" dan Detail task menampilkan tombol "Follow".
- **Data:** task lepas JRN baru di Operations milik Supervisor; komentar Supervisor tanpa mention.
- **Ponsel (360×780):** tidak

## J-S20 — Menunda task dari Kotak masuk dan dari Detail task

- **Role:** Staff (`staff@palemo.test`, direkam) dan Supervisor (`supervisor@palemo.test`, jendela
  browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai staff saya ingin menunda task yang belum bisa saya kerjakan sampai waktu tertentu,
  supaya task itu keluar dari Kotak masuk dan kembali saat saya siap menanganinya.
- **Titik awal:** Beranda (Tasks) untuk Staff; Divisi saya untuk Supervisor.
- **Langkah:**
  1. Staff: "Create task" dengan judul "JRN tunda ‹waktu›" untuk diri sendiri.
  2. Supervisor (jendela kedua): navigasi › Tasks; cari judul; buka kartunya; komentar "JRN tunda
     @Dev St", pilih "Dev Staff" › "Comment".
  3. Staff: panel "Inbox" › "View all"; tab "Inbox"; menu "Actions for ‹judul›" ›
     "Snooze" › "1 hour".
  4. Tab "Snoozed"; muat ulang.
  5. Menu "Actions for ‹judul›" › "Return now"; tab "Inbox".
  6. Buka baris task; di Detail task "More" › "Snooze" › "3 hours"; muat ulang.
  7. Panel "Inbox" › "View all"; tab "Snoozed"; menu "Actions for ‹judul›" ›
     "Return now"; tab "Inbox".
  8. Menu "Actions for ‹judul›" › "Snooze" › "1 day"; tekan "Undo" di toast dalam 10 detik; muat
     ulang; tab "Snoozed".
- **Kriteria berhasil:** setiap pilihan waktu tetap di menu "Snooze" ("1 hour", "3 hours", "1 day",
  "3 days", "1 week"; ADR 0052) menampilkan tanggal dan jam kembali; setelah
  "Snooze" baris keluar dari tab "Inbox" dan angka belum dibaca berkurang satu; di tab "Snoozed" baris
  task menampilkan "Returns ‹tanggal dan jam›" sama dengan pilihan, dan tab "Snoozed" tetap terbuka
  setelah muat ulang; "Return now" mengeluarkan baris dari tab "Snoozed" dan menaruhnya di atas tab
  "Inbox" sebagai "Unread" dengan "Snooze ended · n updates", dan angka belum dibaca kembali seperti
  semula; Detail task menampilkan "Snoozed · returns ‹tanggal dan jam›" sesuai pilihan, juga setelah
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
  2. View picker › "All tasks"; isi "Search" dengan nomor itu.
  3. Buka kartu.
  4. Muat ulang.
- **Kriteria berhasil:** kartu menampilkan nomor `OPE-n`; pencarian nomor di "All tasks" menghasilkan
  tepat satu kartu, yaitu task itu; Detail task
  menampilkan h1 judul dan nomor yang sama, juga setelah muat ulang.
- **Data:** task JRN baru milik staff di Operations (prefix `OPE`).
- **Ponsel (360×780):** ya
