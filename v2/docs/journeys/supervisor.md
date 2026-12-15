# Supervisor (termasuk reviewer)

## J-K1 — Mengubah visi, menambah misi, membuat objective tahun depan

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin memperbarui visi dan misi divisi lalu membuat objective tahun
  depan di misi baru supaya rencana tahunan divisi siap.
- **Titik awal:** Beranda (Divisi saya › Operations).
- **Langkah:**
  1. Buka "About division" di header: "Edit vision" (tambahkan " JRN", simpan), lalu "Add mission"
     "JRN misi ‹waktu›". Header tidak punya tombol "Edit vision and mission" (ada di ⋯).
  2. Ganti filter Year ke 2027.
  3. "Create objective" (satu tombol di toolbar; grup misi tidak punya tombol sendiri), pilih misi baru di
     dialog: judul "JRN objective ‹waktu›".
  4. Muat ulang.
- **Kriteria berhasil:** misi baru tampil bernomor di "About division" dan terlihat utuh setelah digulir; objective tampil di grup misi baru pada tahun
  2027; setelah muat ulang semuanya tetap.
- **Data:** Operations (visi/misi diubah di DB salinan).
- **Ponsel (360×780):** tidak

## J-V0 — Menambah KPI dengan PIC lalu PIC mengisi realisasinya

- **Role:** Supervisor (`supervisor@palemo.test`) dan PIC KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menambah KPI dengan target dan penanggung jawab ke objective
  supaya PIC tahu harus mengisi apa dan capaian objective bisa diukur.
- **Titik awal:** Beranda (Divisi saya).
- **Langkah:**
  1. "Create objective" "JRN objective V0 ‹waktu›" di misi "Layanan andal".
  2. "Add KPI": nama, definisi, satuan %, baseline 0, target 100, frekuensi bulanan, PIC Dev Staff;
     simpan.
  3. Muat ulang objective, buka KPI baru, lalu kembali ke objective lewat breadcrumb.
  4. Keluar; masuk sebagai staff. Di My work › My KPIs 2026, temukan KPI baru.
  5. "Record actual" untuk periode berjalan dengan nilai 60, simpan, muat ulang.
  6. Keluar; masuk sebagai supervisor dan buka objective dari beranda.
- **Kriteria berhasil:** setelah muat ulang KPI tampil di objective dengan target 100, objective
  menampilkan "Measured 0 of 1 KPI", dan Detail KPI menampilkan PIC Dev Staff; KPI tampil di My KPIs staff dengan "Not measured
  yet" sebelum diisi dan tanpa label itu setelah diisi; objective kemudian menampilkan "Measured 1 of 1
  KPI", capaian berupa persentase, dan nilai 60 di baris KPI.
- **Data:** objective dan KPI JRN baru di Operations.
- **Ponsel (360×780):** tidak

## J-V0b — Memperbarui nilai periode KPI dan melihat capaian

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin memperbaiki nilai periode KPI dan melihat capaian objective
  ikut berubah supaya laporan divisi akurat.
- **Titik awal:** Beranda (Divisi saya).
- **Langkah:**
  1. Buka KPI "Skor kepuasan pelanggan" lewat Objectives atau KPIs.
  2. Ubah nilai satu periode di tabel periode.
  3. Kembali ke objective dan bandingkan capaian.
- **Kriteria berhasil:** nilai periode baru tampil di tabel dan grafik; capaian KPI/objective berubah
  sesuai; setelah muat ulang tetap.
- **Data:** KPI seed Operations (penanggung jawab supervisor).
- **Ponsel (360×780):** tidak

## J-K5 — Menandai KPI "hanya dipantau"

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menandai KPI sebagai hanya dipantau supaya KPI itu tidak ikut
  menghitung capaian objective.
- **Titik awal:** Beranda (Divisi saya).
- **Langkah:**
  1. Buka objective JRN atau objective dengan ≥ 2 KPI bernilai; catat capaian dan cakupan "Measured n
     of m".
  2. Ubah satu KPI: centang "Tracking only" (hanya dipantau), simpan.
  3. Kembali ke objective.
- **Kriteria berhasil:** KPI bertanda "Monitoring"/"Not scored"; cakupan "Measured" berkurang satu dan
  capaian objective berubah sesuai; tetap setelah muat ulang.
- **Data:** objective/KPI JRN (buat di journey bila perlu) supaya data seed tidak berubah.
- **Ponsel (360×780):** tidak

## J-K6 — "KPIs to update": isi realisasi yang jatuh tempo

- **Role:** Penanggung jawab KPI — Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai penanggung jawab KPI saya ingin mengisi semua realisasi yang jatuh tempo dari satu tempat ("Fill all"
  bila lebih dari satu) supaya tidak ada KPI yang terlambat.
- **Titik awal:** Beranda › My work › bagian "KPIs to update".
- **Langkah:**
  1. Buka My work.
  2. Di "KPIs to update" pakai "Fill all (n)" (n ≥ 2) atau "Record actual" (n = 1).
  3. Isi nilai, simpan.
- **Kriteria berhasil:** KPI yang diisi hilang dari "KPIs to update" (jumlah berkurang); "Last actual"
  di My KPIs menunjukkan periode yang diisi; tetap setelah muat ulang.
- **Data:** "Laporan audit internal selesai" (terlambat, penanggung jawab supervisor).
- **Ponsel (360×780):** ya

## J-V2 — Memutuskan review yang paling lama menunggu: setujui dan minta revisi

- **Role:** Reviewer — Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai reviewer saya ingin memutuskan dulu review yang paling lama menunggu supaya tidak
  ada pekerjaan staff yang tertahan.
- **Titik awal:** Beranda › Review queue (badge di navigasi).
- **Langkah:**
  1. Buka Review queue, atur "Rows per page" ke 50.
  2. Buka baris teratas; baca konteks (Submitted by dan PIC, atau "Submitted by (PIC)" bila orangnya
     sama; Part of; Submitted work dengan
     deskripsi, checklist, dan catatan pengajuan bila ada).
  3. "Approve task", konfirmasi.
  4. Kembali ke antrean.
  5. Buka baris teratas berikutnya, "Request revision" dengan catatan "JRN revisi ‹waktu›".
  6. Show › Decided: buka task yang disetujui, lalu task yang direvisi.
- **Kriteria berhasil:** antrean diurutkan dari waktu tunggu terlama dan jumlah badge sama dengan
  jumlah baris; setelah persetujuan baris itu hilang, badge berkurang 1, dan baris teratas adalah review
  yang sebelumnya kedua terlama; task yang disetujui berstatus "Done"; task yang direvisi berstatus
  "Needs revision" dan catatan revisi tampil di "Review history".
- **Data:** review pending yang ada (bukan JRN); setiap run memakai dua review seed.
- **Ponsel (360×780):** ya

## J-V3 — Memindahkan task dari anggota yang padat ke anggota lain lewat Workload

- **Role:** Supervisor (`supervisor@palemo.test`); penerima W2 Smoke Staff
  (`w2staff-coordsmoke-1796962515@palemo.test`, anggota Operations)
- **Tujuan:** Sebagai supervisor saya ingin melihat siapa yang padat pekerjaannya lalu memindahkan task
  ke anggota lain supaya pekerjaan terbagi adil.
- **Titik awal:** Beranda › My work.
- **Langkah:**
  1. Siapkan data: "Create task" "JRN beban V3 ‹waktu›" untuk Dev Staff dengan tenggat 7 hari lagi.
  2. More › Workload › divisi Operations › "Next week"; catat angka "Due this week" Dev Staff, W2 Smoke
     Staff, dan total.
  3. Di Workload klik nama Dev Staff; panel "Open tasks · Dev Staff" (Operations) memuat task itu dengan
     tenggatnya; buka task, More actions › "Edit PIC and dates", ganti PIC Dev Staff dengan W2 Smoke Staff, simpan.
  4. Muat ulang task dan baca Activity.
  5. Buka lagi Workload minggu depan, muat ulang.
  6. Keluar; masuk sebagai W2 Smoke Staff, My work › Due "All open", cari judul task.
- **Kriteria berhasil:** Activity task mencatat "Task changed" dengan PIC Dev Staff → W2 Smoke Staff
  oleh Dev Supervisor; setelah muat ulang angka Dev Staff berkurang 1, angka W2 Smoke Staff bertambah 1,
  dan total tetap; task tampil di My work penerima dengan tenggat yang sama.
- **Data:** task JRN baru di Operations; minggu depan dipakai agar angka tidak terganggu task tenggat
  hari ini dari journey lain.
- **Ponsel (360×780):** ya

## J-V4 — Menindaklanjuti KPI berisiko yang belum diisi dengan task untuk PIC-nya

- **Role:** Supervisor (`supervisor@palemo.test`) dan PIC KPI
- **Tujuan:** Sebagai supervisor saya ingin menemukan KPI berisiko yang realisasinya belum diisi lalu
  menugaskan tindak lanjut ke PIC-nya supaya risikonya ditangani sebelum periode ditutup.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. Siapkan data: My work › My KPIs › "Laporan audit internal selesai"; hapus realisasi Oct 2026 dan
     Nov 2026 lewat "Edit" › "Delete actual" bila sudah terisi.
  2. Sidebar › My division (pilih Operations lewat "Switch division" bila perlu) › tab KPIs: Risk "At risk"
     dan Period actual "Needs actual".
  3. Buka "Laporan audit internal selesai"; baca PIC, risiko, dan grafik tren.
  4. Tasks › "Create task" "JRN tindak lanjut V4 ‹waktu›" untuk PIC dengan tenggat 2 hari lagi.
  5. Muat ulang Detail KPI.
  6. PIC membuka My work › Due "All open" dan mencari judul task (keluar dan masuk sebagai PIC bila PIC
     bukan supervisor sendiri).
- **Kriteria berhasil:** Oct 2026 dan Nov 2026 menampilkan "Record actual"; daftar hanya berisi KPI
  "At risk" dengan "Actual overdue" atau "Actual due" dan memuat KPI yang disiapkan; setelah muat ulang task
  tampil di bagian Tasks KPI dengan penerima PIC dan tenggatnya; PIC melihat task di My work dengan asal
  "KPI ‹nama KPI›" dan tenggat yang sama.
- **Data:** KPI seed Operations "Laporan audit internal selesai" (PIC Dev Supervisor). Langkah 1
  mengembalikan Oct dan Nov 2026 ke keadaan seed (tanpa realisasi) setelah J-K6 mengisinya; task JRN baru.
- **Ponsel (360×780):** tidak

## J-V5 — Menetapkan anggota dan reviewer project lalu review masuk ke reviewer yang ditunjuk

- **Role:** Supervisor (`supervisor@palemo.test`); anggota Dev Staff (`staff@palemo.test`); reviewer
  project W2 Smoke Sup (`w2sup-coordsmoke-1796962515@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menetapkan anggota dan reviewer project supaya task project
  yang diajukan anggota masuk ke antrean reviewer yang saya tunjuk.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. "Create project" "JRN project V5 ‹waktu›" di Operations.
  2. "Manage members and reviewers": Members Dev Staff, Reviewers W2 Smoke Sup; simpan; muat ulang.
  3. "Create task" di project untuk Dev Staff.
  4. Keluar; staff membuka task dari My work › Due "All open" dan mengajukannya ("Submit for review")
     dengan catatan.
  5. Keluar; W2 Smoke Sup membuka Review queue dan review task itu.
  6. Keluar; Dev Supervisor membuka Review queue-nya.
- **Kriteria berhasil:** setelah muat ulang panel menampilkan Dev Staff di Members dan W2 Smoke Sup di
  Reviewers, tanpa "Division supervisors (default)"; review muncul di antrean W2 Smoke Sup dengan kolom
  "Part of" berisi nama project, detail review menautkan project dan menampilkan catatan pengajuan;
  review tidak muncul di antrean Dev Supervisor (reviewer bawaan divisi) di halaman mana pun.
- **Data:** project dan task JRN baru di Operations. Supervisor hanya bisa memilih orang di divisinya
  sebagai reviewer, sehingga reviewer yang ditunjuk adalah supervisor Operations kedua.
- **Ponsel (360×780):** tidak

## J-V6 — Menugaskan task ke anggota tim dan anggota menemukannya di My work

- **Role:** Supervisor (`supervisor@palemo.test`) dan Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menugaskan task ke anggota tim dengan tenggat supaya anggota
  itu tahu apa yang harus dikerjakan dan kapan.
- **Titik awal:** Beranda › My work.
- **Langkah:**
  1. "Create task" "JRN tugas V6 ‹waktu›": PIC Dev Staff (hanya Dev Staff), Due date 3 hari lagi; simpan.
  2. Muat ulang task yang terbuka.
  3. Keluar; masuk sebagai staff.
  4. My work › Due "All open", cari judul task, buka task.
- **Kriteria berhasil:** setelah muat ulang task menampilkan PIC Dev Staff dan tenggatnya; staff
  menemukan kartu task tanpa label status atau asal, dengan "Due ‹tanggal›" yang sama;
  detail task menampilkan penerima Dev Staff, tenggat yang sama, dan aksi untuk mulai mengerjakan.
- **Data:** task JRN baru di Operations.
- **Ponsel (360×780):** ya

## J-V7 — Menolak task dengan alasan dan staff melihat akibatnya

- **Role:** Reviewer — Supervisor (`supervisor@palemo.test`) dan Staff W2 Smoke Staff
  (`w2staff-coordsmoke-1796962515@palemo.test`)
- **Tujuan:** Sebagai reviewer saya ingin menolak task yang tidak layak dengan alasan supaya staff tahu
  task itu ditutup dan mengapa.
- **Titik awal:** Beranda staff (My work), lalu beranda supervisor › Review queue.
- **Langkah:**
  1. Staff membuat task "JRN tolak V7 ‹waktu›" bertenggat hari ini dan mengajukannya dengan catatan.
  2. Keluar; supervisor membuka review task itu di Review queue dan membaca catatan pengajuan.
  3. Isi "Notes for the PIC" dengan alasan, "Reject task", konfirmasi.
  4. Kembali ke antrean, lalu Show › Decided.
  5. Keluar; staff membuka My work › Due "All open" dan mencari judul task.
  6. Staff memilih My work › Due "Done or rejected" dengan judul yang sama, membuka task dari kartunya, lalu
     muat ulang.
- **Kriteria berhasil:** review hilang dari antrean dan tampil "Rejected" di Decided; task tidak lagi ada
  di My work (All open) staff dan tampil tepat sekali berstatus "Rejected" di My work (Done or rejected); detail task berstatus "Rejected" dengan banner "Rejected ‹tanggal› by Dev Supervisor",
  "Review history" menampilkan Submission #1 Rejected dan alasannya, tanpa aksi pengajuan ulang; tetap
  sama setelah muat ulang.
- **Data:** task JRN baru di Operations milik W2 Smoke Staff (akun staff kedua, agar tab "Open pages"
  tidak terdesak journey lain).
- **Ponsel (360×780):** ya

## J-W3 — Membatalkan project dengan alasan dan semua pihak melihatnya

- **Role:** Supervisor (`supervisor@palemo.test`), anggota Staff (`staff@palemo.test`), Manager
  (`manager@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin membatalkan project dengan alasan supaya anggota dan manager
  tahu siapa, kapan, dan mengapa project dihentikan dan tidak lagi mengerjakannya.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. "Create project" "JRN project W3 ‹waktu›" di Operations dengan anggota Dev Staff.
  2. "Create task" di project untuk Dev Staff.
  3. More actions › "Cancel project", isi alasan "JRN dibatalkan: anggaran dialihkan", konfirmasi.
  4. Muat ulang dan baca Activity project.
  5. Keluar; staff membuka My work › Due "All open" dan mencari task project.
  6. Staff membuka Projects › Status "Cancelled" › project itu.
  7. Keluar; manager membuka Projects › Status "Active", lalu Status "Cancelled", dan mencari nama
     project.
- **Kriteria berhasil:** banner "Cancelled ‹tanggal› by Dev Supervisor · JRN dibatalkan: anggaran
  dialihkan" tampil bagi supervisor setelah muat ulang dan bagi staff; Activity project mencatat alasan;
  task project tidak lagi muncul sebagai pekerjaan terbuka di My work staff; project tidak ada di daftar
  Active manager dan tampil berstatus "Cancelled" di filter Cancelled.
- **Data:** project dan task JRN baru di Operations.
- **Ponsel (360×780):** tidak

## J-W7 — Menyelesaikan project dan melihatnya di Project durations

- **Role:** Supervisor (`supervisor@palemo.test`) dan Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menandai project selesai supaya status dan durasinya tercatat
  dan manager bisa membandingkan durasi project per tipe.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. "Create project" "JRN project W7 ‹waktu›" di Operations dengan tipe baru "JRN tipe W7 ‹waktu›",
     mulai 8 hari lalu, selesai 2 hari lagi.
  2. More actions › "Complete project", konfirmasi.
  3. Muat ulang.
  4. Keluar; manager membuka More › Project durations dan memilih tipe JRN itu, lalu muat ulang.
- **Kriteria berhasil:** setelah muat ulang project berstatus "Completed" dengan banner "Completed
  ‹tanggal› by Dev Supervisor"; Project durations menampilkan satu baris tipe itu dengan Projects 1,
  Average 8 hari, Planned 10 hari, dan On time "1 of 1", tetap sama setelah muat ulang.
- **Data:** project JRN tanpa task dan tipe project JRN baru.
- **Ponsel (360×780):** tidak

## J-W8 — Supervisor menulis knowledge untuk divisinya; divisi lain tidak melihatnya

- **Role:** Penulis knowledge — Supervisor (`supervisor@palemo.test`) → Staff Operations
  (`staff@palemo.test`) → Staff divisi lain (`e2eb.staff2@palemo.test`, masuk lewat "Other email")
- **Tujuan:** Sebagai supervisor saya ingin menulis panduan untuk divisi saya supaya anggota divisi bisa
  membacanya, sementara divisi lain tidak melihatnya.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › Guide; judul "JRN panduan divisi ‹waktu›"; ketik "JRN panduan khusus Operations" di
     kanvas Wordcraft; tutup editor.
  2. "Share" › "Publish" ke divisi Operations; muat ulang detail dokumen; keluar.
  3. Staff Operations: Knowledge › cari judulnya, buka; keluar.
  4. Staff divisi lain: Knowledge › cari "E2EB Manager shared note", lalu cari judul dokumen baru.
  5. Cari kalimat isi dokumen baru.
- **Kriteria berhasil:** setelah publikasi, status berbagi "Division Operations" tanpa "Draft · Only
  you", juga setelah muat ulang; staff Operations menemukan dokumen di hasil pencarian dan membaca isinya
  tanpa memuat editor; staff divisi lain menemukan dokumen yang dibagikan ke timnya, tetapi pencarian
  judul dan isi dokumen baru menampilkan "No results for …" tanpa tautan ke dokumen itu.
- **Data:** knowledge JRN baru; user staff seed di divisi lain (E2EB Division Two, diarsipkan) dan dokumen
  seed "E2EB Manager shared note" yang dibagikan ke tim E2EB Team Two.
- **Ponsel (360×780):** tidak

## J-T1 — Menugaskan task ke dua PIC dengan reviewer khusus sampai disetujui

- **Role:** Supervisor (`supervisor@palemo.test`) → PIC Dev Staff (`staff@palemo.test`) → PIC W2 Smoke
  Staff (`w2staff-coordsmoke-1796962515@palemo.test`, masuk lewat "Other email") → reviewer khusus W2 Smoke
  Sup (`w2sup-coordsmoke-1796962515@palemo.test`, masuk lewat "Other email")
- **Tujuan:** Sebagai supervisor saya ingin menugaskan satu task ke dua anggota tim sekaligus dan
  menunjuk reviewer khusus supaya kedua PIC bisa mengerjakannya dan review masuk ke orang yang saya
  tunjuk, bukan ke reviewer bawaan divisi.
- **Titik awal:** Beranda › My work.
- **Langkah:**
  1. "Create task" "JRN dua PIC T1 ‹waktu›": PIC Dev Staff dan W2 Smoke Staff (Dev Supervisor yang
     terisi otomatis dihapus), Reviewer W2 Smoke Sup; buat dan buka task.
  2. Muat ulang task; buka bantuan "Reviewer source".
  3. Keluar; Dev Staff membuka My work › Due "All open" dan mencari judul task.
  4. Keluar; W2 Smoke Staff menemukan task yang sama di My work, membukanya, dan "Submit for review"
     dengan catatan.
  5. Keluar; W2 Smoke Sup membuka Review queue, membuka review task itu, "Approve task", konfirmasi.
  6. Review queue lagi; Show "Decided" › buka review task itu › "Task page"; muat ulang.
- **Kriteria berhasil:** setelah muat ulang task menampilkan "PIC" dengan Dev Staff dan W2 Smoke Staff,
  Reviewer hanya W2 Smoke Sup (bukan reviewer bawaan "Dev Supervisor, W2 Smoke Sup") dengan sumber "Set on this task"; kedua PIC menemukan kartu task berstatus "To do"
  di My work; dialog pengajuan menampilkan "Reviewer W2 Smoke Sup · Set on this task"; review muncul di
  antrean W2 Smoke Sup dengan catatan pengajuan; setelah disetujui review hilang dari antrean dan task
  berstatus Done dengan kedua PIC tetap tercatat.
- **Data:** task lepas JRN baru di Operations; staff seed W2 Smoke Staff dan supervisor seed W2 Smoke Sup di
  Operations. Supervisor hanya bisa memilih reviewer dari divisinya, jadi Dev Manager tidak tersedia.
- **Ponsel (360×780):** tidak

## J-T2 — Memindahkan task project di Board sampai Done

- **Role:** Supervisor (`supervisor@palemo.test`, persiapan dan reviewer bawaan divisi) dan Staff
  (`staff@palemo.test`, PIC project dan task)
- **Tujuan:** Sebagai PIC saya ingin menggeser task project di tampilan Board dari To do sampai In review
  supaya status pekerjaan terlihat sekilas, dan reviewer bisa menyetujuinya langsung dari Board.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. Supervisor: "Create project" "JRN project T2 ‹waktu›" di Operations; "Manage members and reviewers":
     PIC Dev Staff; simpan.
  2. "Create task" di project untuk Dev Staff saja; keluar.
  3. Staff: Projects › cari project, buka; View "Board".
  4. Tombol "Move ‹judul› to…" › "In progress".
  5. "Move ‹judul› to…" › "In review"; konfirmasi "Submit for review".
  6. Muat ulang; keluar.
  7. Supervisor: Projects › project › View "Board"; "Move ‹judul› to…" › "Done"; konfirmasi "Approve
     task".
  8. Muat ulang Board.
- **Kriteria berhasil:** kartu mula-mula ada di kolom To do; setelah dipindah tampil toast "Moved to In
  progress" dan kartu hanya ada di In progress; setelah pengajuan kartu hanya ada di In review, juga
  setelah muat ulang; reviewer mendapat dialog "Approve “‹judul›”?", toast "Approved “‹judul›”", dan
  setelah muat ulang kartu ada di kolom Done, tidak lagi di In review.
- **Data:** project dan task JRN baru di Operations.
- **Ponsel (360×780):** ya
