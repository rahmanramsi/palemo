# Supervisor (termasuk reviewer)

## J-K1 — Mengubah visi, menambah misi, membuat objective tahun depan

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin memperbarui visi dan misi divisi lalu membuat objective tahun
  depan di misi baru supaya rencana tahunan divisi siap.
- **Titik awal:** Beranda (Tasks) › ruang Strategy › Goals.
- **Langkah:**
  1. Goals › "More" › "Edit vision and missions": tambahkan " JRN" ke visi, "Add mission"
     "JRN misi ‹waktu›", lalu "Save" sekali.
  2. Ganti Year di bar atas ke tahun depan.
  3. Menu baris misi baru › "Add objective": nama "JRN objective ‹waktu›", "Add objective"; buka objective
     itu dari daftar.
  4. Muat ulang, lalu buka Goals lagi.
- **Kriteria berhasil:** visi baru tampil di "About division"; misi baru tampil bernomor di daftar dan di panelnya; dialog objective sudah berisi Year tahun depan dan misi baru; setelah dibuat,
  objective tampil di daftar dan di bawah misi itu pada tahun itu; setelah muat ulang semuanya tetap.
- **Data:** Operations (visi/misi diubah di DB salinan).
- **Ponsel (360×780):** tidak

## J-V0 — Menambah KPI dengan PIC lalu PIC mengisi realisasinya

- **Role:** Supervisor (`supervisor@palemo.test`) dan PIC KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menambah KPI dengan target dan PIC ke objective
  supaya PIC tahu harus mengisi apa dan capaian objective bisa diukur.
- **Titik awal:** Beranda (Tasks) › ruang Strategy › Goals.
- **Langkah:**
  1. "Add objective" "JRN objective V0 ‹waktu›" di menu baris misi "Layanan andal".
  2. Buka panel misi itu; di bawah baris objective tekan "Add KPI": nama, definisi, satuan %, baseline 0, target 100, frekuensi
     bulanan, PIC Dev Staff; simpan.
  3. Buka objective, muat ulang, buka panel KPI baru, lalu kembali ke objective dengan "Back to ‹objective›".
  4. Keluar; masuk sebagai staff. Buka Goals › My KPIs; temukan KPI baru.
  5. Isi periode berjalan dengan nilai 60 di lembar itu, simpan, muat ulang.
  6. Keluar; masuk sebagai supervisor dan buka objective dari Goals.
- **Kriteria berhasil:** setelah dibuat, objective tampil di daftar dan KPI di bawah objective-nya di
  panel misi itu; setelah muat ulang KPI tampil di objective dengan target 100, objective
  menampilkan "Measured 0 of 1 KPI", dan panel KPI menampilkan PIC Dev Staff; KPI tampil di My KPIs staff dan
  setelah diisi ada di "Other KPIs" dengan 60%; objective kemudian menampilkan
  capaian berupa persentase tanpa teks "Measured", karena semua KPI sudah terukur, dan nilai 60 di baris KPI.
- **Data:** objective dan KPI JRN baru di Operations.
- **Ponsel (360×780):** tidak

## J-V0b — Memperbarui nilai periode KPI dan melihat capaian

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin memperbaiki nilai periode KPI dan melihat capaian objective
  ikut berubah supaya laporan divisi akurat.
- **Titik awal:** Beranda (Tasks) › ruang Strategy › Goals.
- **Langkah:**
  1. Buka objective "Menjaga layanan operasional tepat waktu" › "Open page", lalu KPI "Skor kepuasan
     pelanggan" › "Open page".
  2. Ubah nilai satu periode di tabel periode.
  3. Kembali ke objective lewat breadcrumb dan bandingkan capaian.
- **Kriteria berhasil:** nilai periode baru tampil di tabel dan grafik; capaian KPI/objective berubah
  sesuai; setelah muat ulang tetap.
- **Data:** KPI seed Operations (PIC supervisor).
- **Ponsel (360×780):** tidak

## J-K5 — Menandai KPI "hanya dipantau"

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menandai KPI sebagai hanya dipantau supaya KPI itu tidak ikut
  menghitung capaian objective.
- **Titik awal:** Beranda (Tasks) › ruang Strategy › Goals.
- **Langkah:**
  1. Buka objective JRN atau objective dengan ≥ 2 KPI bernilai (realisasi diisi lewat menu "Actions for
     ‹KPI›" › "Record actual"); catat capaian. Cakupan "Measured n
     of m" hanya tampil selama ada KPI yang belum terukur.
  2. Ubah satu KPI: centang "Monitoring only" (hanya dipantau), simpan.
  3. Kembali ke objective.
- **Kriteria berhasil:** KPI tampil dengan "Monitoring only" tanpa capaian; capaian objective berubah sesuai
  dan teks "Measured" tidak tampil, karena semua KPI yang dinilai sudah terukur; tetap setelah muat ulang.
- **Data:** objective/KPI JRN (buat di journey bila perlu) supaya data seed tidak berubah.
- **Ponsel (360×780):** tidak

## J-K6 — "To fill in": isi realisasi yang jatuh tempo

- **Role:** PIC KPI — Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai PIC KPI saya ingin mengisi semua realisasi yang jatuh tempo di satu
  lembar supaya tidak ada KPI yang terlambat.
- **Titik awal:** Beranda (Tasks) › ruang Strategy › Goals (dengan angka) › tab My KPIs (di ponsel lewat "Open navigation").
- **Langkah:**
  1. Siapkan data di Goals › My KPIs: hapus realisasi dua bulan terakhir yang sudah selesai dari KPI itu.
  2. Buka Tasks, lalu ruang Strategy. Goals dan tab My KPIs menampilkan angka. Buka tab itu untuk melihat
     "To fill in".
  3. Isi setiap baris, pindah dengan Enter, lalu "Save ‹n› actuals" sekali.
  4. Muat ulang, lalu kembali ke Tasks.
- **Kriteria berhasil:** Tasks tidak memuat daftar KPI (KPI hanya tampil sebagai asal di kartu task) dan
  bar papannya tidak punya tombol KPI; angka di menu Goals dan di tab My KPIs sama dengan jumlah baris "To fill in", dan
  periode yang terlewat punya baris sendiri; setelah disimpan KPI pindah ke "Other KPIs" dan tidak ada
  isian tersisa; tetap setelah muat ulang; angka di menu Goals hilang.
- **Data:** "Laporan audit internal selesai" (terlambat, PIC supervisor). Dilewati di bulan Januari, karena belum ada bulan
  yang selesai di tahun berjalan.
- **Ponsel (360×780):** ya

## J-K11 — Mewajibkan bukti hasil KPI lalu memberi umpan balik realisasi ke PIC

- **Role:** Supervisor (`supervisor@palemo.test`) → PIC KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin mewajibkan bukti hasil untuk KPI dan mencatat umpan balik
  "bukti kurang" tanpa menolak realisasi, supaya PIC tahu apa yang perlu dilengkapi.
- **Titik awal:** Beranda supervisor (Tasks) › ruang Strategy › Goals, lalu beranda staff (Tasks).
- **Langkah:**
  1. "Add objective" JRN di misi "Layanan andal", lalu buka objective itu.
  2. "Add KPI": target 100, PIC "Dev Staff", centang "Evidence required"; simpan.
  3. Menu "Actions for ‹KPI›" › "Record actual"; isi nilai 40; "Save actual" tanpa bukti.
  4. Evidence › "Add link"; isi tautan; "Save actual".
  5. Buka panel KPI; di riwayat periode tekan "Feedback"; biarkan "Evidence missing", isi catatan; "Send
     feedback".
  6. Keluar.
  7. Staff: lonceng Notifications (di ponsel lewat "Open navigation") › "View all" › buka baris KPI.
  8. Di riwayat periode tekan "1 feedback note".
- **Kriteria berhasil:** judul "Evidence" bertanda wajib; simpan tanpa bukti ditolak dengan "At least
  1 evidence item" dan dialog tetap terbuka; simpan dengan tautan berhasil dengan toast
  "Actual for ‹periode› saved"; setelah umpan balik periode itu menampilkan "1 feedback note"; halaman
  Notifications staff menampilkan baris KPI dengan "KPI feedback" dan "Dev Supervisor" yang membuka KPI itu di samping daftar;
  daftar umpan balik memuat "Evidence missing", catatan, dan pemberinya.
- **Data:** objective dan KPI JRN dibuat oleh journey supaya KPI seed tidak menjadi bukti wajib.
- **Ponsel (360×780):** tidak

## J-V2 — Memutuskan review yang paling lama menunggu: setujui dan minta revisi

- **Role:** Reviewer — Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai reviewer saya ingin memutuskan dulu review yang paling lama menunggu supaya tidak
  ada pekerjaan staff yang tertahan.
- **Titik awal:** Beranda › Review queue di ruang Work (badge angka; di ponsel lewat "Open navigation").
- **Langkah:**
  1. Buka Review queue, atur "Rows per page" ke 50.
  2. Buka baris teratas; Detail task terbuka ([0060](../decisions/0060-ubah-task-langsung-dan-review-di-detail-task.md)). Baca PIC, KPI or project bila task
     punya induk, Description bila ada, dan bagian "Decision" dengan "Submitted
     by" dan catatan pengajuan bila ada.
  3. "Approve task".
  4. Kembali ke antrean lewat bilah samping.
  5. Buka baris teratas berikutnya, "Request revision" dengan catatan "JRN revisi ‹waktu›".
  6. tab "Decided": buka task yang disetujui, lalu task yang direvisi.
- **Kriteria berhasil:** antrean diurutkan dari waktu tunggu terlama dan angka di menu Review queue sama dengan
  jumlah baris; "Approve task" langsung berjalan tanpa dialog, dengan toast "Approved" dan "Undo"; setelah
  persetujuan baris itu hilang, angka itu berkurang 1, dan baris teratas adalah review
  yang sebelumnya kedua terlama; task yang disetujui berstatus "Done"; task yang direvisi berstatus
  "In progress" dengan peringatan "Revision requested", dan catatan revisi tampil di "Conversation".
- **Data:** review pending yang ada (bukan JRN); setiap run memakai dua review seed.
- **Ponsel (360×780):** ya

## J-V3 — Memindahkan task dari anggota yang padat ke anggota lain lewat Workload

- **Role:** Supervisor (`supervisor@palemo.test`); penerima W2 Smoke Staff
  (`w2staff-coordsmoke-1796962515@palemo.test`, anggota Operations)
- **Tujuan:** Sebagai supervisor saya ingin melihat siapa yang padat pekerjaannya lalu memindahkan task
  ke anggota lain supaya pekerjaan terbagi adil.
- **Titik awal:** Beranda › Tasks.
- **Langkah:**
  1. Siapkan data: "Create task" "JRN beban V3 ‹waktu›" untuk Dev Staff dengan tenggat 7 hari lagi.
  2. Ruang Strategy › Workload (di ponsel lewat "Open navigation") › divisi Operations ›
     "Next week"; catat angka "Due this week" Dev Staff, W2 Smoke Staff, dan total.
  3. Di Workload klik baris Dev Staff; panel orang (di ponsel satu layar) memuat task itu dengan
     tenggatnya; buka task, klik PIC, dan pilih W2 Smoke Staff sebagai pengganti Dev Staff
     (langsung tersimpan).
  4. Muat ulang task dan baca Activity.
  5. Buka lagi Workload minggu depan, muat ulang.
  6. Keluar; masuk sebagai W2 Smoke Staff, Tasks › "Assigned to me", cari judul task.
- **Kriteria berhasil:** ruang Strategy supervisor memuat Workload; Activity task (menu ⋯) mencatat perubahan
  PIC dari Dev Staff ke W2 Smoke Staff oleh Dev Supervisor; setelah muat ulang angka Dev Staff berkurang 1,
  angka W2 Smoke Staff bertambah 1, dan total tetap; di "Assigned to me" kartu task tampil di papan
  Tasks penerima, tidak di kolom Done, dengan tenggat yang sama.
- **Data:** task JRN baru di Operations; minggu depan dipakai agar angka tidak terganggu task tenggat
  hari ini dari journey lain.
- **Ponsel (360×780):** ya

## J-V4 — Menindaklanjuti KPI yang belum diisi dengan task untuk PIC-nya

- **Role:** Supervisor (`supervisor@palemo.test`) dan PIC KPI
- **Tujuan:** Sebagai supervisor saya ingin menemukan KPI yang realisasinya belum diisi lalu
  menugaskan tindak lanjut ke PIC-nya supaya realisasinya lengkap sebelum periode ditutup.
- **Titik awal:** Beranda (Tasks).
- **Langkah:**
  1. Siapkan data: Goals › My KPIs › "Laporan audit internal selesai"; hapus realisasi dua bulan
     terakhir yang sudah selesai lewat "Edit" › "Delete actual" bila sudah terisi.
  2. Goals (pilih Operations lewat "Switch division" bila perlu) › "Group" › "No grouping" ›
     "Filter" › "Needs actual".
  3. Buka "Laporan audit internal selesai" › "Open page"; baca PIC, tanda realisasi yang belum diisi, dan grafik tren.
  4. Di bagian Tasks halaman KPI, "Create task" "JRN tindak lanjut V4 ‹waktu›" untuk PIC dengan tenggat
     2 hari lagi.
  5. Muat ulang halaman KPI, lalu buka task itu dari bagian Tasks.
  6. PIC membuka Tasks › "Assigned to me" dan mencari judul task (keluar dan masuk sebagai PIC bila
     PIC bukan supervisor sendiri).
- **Kriteria berhasil:** kedua bulan itu menampilkan "Record actual"; daftar hanya berisi KPI
  dengan "Actual overdue" atau "Actual due" dan memuat KPI yang disiapkan; setelah muat ulang task
  tampil di bagian Tasks KPI dengan penerima PIC dan tenggatnya, dan judulnya membuka Detail task; PIC melihat kartu task di kolom To do papan Tasks
  dengan asal "KPI ‹nama KPI›" dan tenggat yang sama.
- **Data:** KPI seed Operations "Laporan audit internal selesai" (PIC Dev Supervisor). Langkah 1
  mengosongkan lagi realisasi yang diisi J-K6; task JRN baru. Dilewati di bulan Januari, karena belum ada bulan yang
  selesai di tahun berjalan.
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
  3. "Create task" di project untuk Dev Staff dengan "Requires review".
  4. Keluar; staff membuka Tasks › "Assigned to me", mencari task, membuka kartunya dan
     mengajukannya ("Submit for review") dengan catatan.
  5. Keluar; W2 Smoke Sup membuka Review queue di ruang Work dan task itu.
  6. Keluar; Dev Supervisor membuka Review queue-nya.
- **Kriteria berhasil:** setelah muat ulang panel menampilkan Dev Staff di Members dan W2 Smoke Sup di
  Reviewers, tanpa "Division supervisors (default)"; setelah supervisor keluar, toast pembuatan task
  miliknya tidak lagi tampil di halaman masuk; review muncul di antrean W2 Smoke Sup dengan kolom
  "KPI or project" berisi nama project; Detail task menautkan project di "KPI or project" dan menampilkan catatan
  pengajuan di "Decision";
  review tidak muncul di antrean Dev Supervisor (reviewer bawaan divisi) di halaman mana pun.
- **Data:** project dan task JRN baru di Operations. Supervisor hanya bisa memilih orang di divisinya
  sebagai reviewer, sehingga reviewer yang ditunjuk adalah supervisor Operations kedua.
- **Ponsel (360×780):** tidak

## J-V6 — Menugaskan task ke anggota tim dan anggota menemukannya di Tasks

- **Role:** Supervisor (`supervisor@palemo.test`) dan Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menugaskan task ke anggota tim dengan tenggat supaya anggota
  itu tahu apa yang harus dikerjakan dan kapan.
- **Titik awal:** Beranda › Tasks.
- **Langkah:**
  1. "Create task" "JRN tugas V6 ‹waktu›": PIC Dev Staff (hanya Dev Staff), Due date 3 hari lagi; simpan.
  2. Buka task dari toast "Open task", lalu muat ulang.
  3. Keluar; masuk sebagai staff.
  4. Tasks › "Assigned to me", cari judul task, buka kartunya.
- **Kriteria berhasil:** setelah muat ulang task menampilkan PIC Dev Staff dan tenggatnya; staff
  menemukan kartu task di kolom To do tanpa label asal, dengan "Due ‹tanggal›" yang sama;
  detail task menampilkan penerima Dev Staff, tenggat yang sama, dan aksi "Mark done".
- **Data:** task JRN baru di Operations.
- **Ponsel (360×780):** ya

## J-V7 — Menolak task dengan alasan dan staff melihat akibatnya

- **Role:** Reviewer — Supervisor (`supervisor@palemo.test`) dan Staff W2 Smoke Staff
  (`w2staff-coordsmoke-1796962515@palemo.test`)
- **Tujuan:** Sebagai reviewer saya ingin menolak task yang tidak layak dengan alasan supaya staff tahu
  task itu ditutup dan mengapa.
- **Titik awal:** Beranda staff (Tasks), lalu beranda supervisor › Review queue di ruang Work.
- **Langkah:**
  1. Staff membuat task "JRN tolak V7 ‹waktu›" bertenggat hari ini dengan "Requires review" dan mengajukannya dengan catatan.
  2. Keluar; supervisor membuka task itu dari Review queue dan membaca catatan pengajuan.
  3. Isi "Notes for the PIC" dengan alasan, "Reject task", konfirmasi.
  4. Kembali ke antrean, lalu tab "Decided".
  5. Keluar; staff membuka Tasks › "Assigned to me" dan mencari judul task.
  6. Staff memilih More › "Show Rejected" di bar papan, membuka task dari kartunya di kolom Rejected,
     lalu muat ulang.
- **Kriteria berhasil:** review hilang dari antrean dan tampil "Rejected" di Decided; task tidak ada di
  kolom terbuka (Backlog, To do, In progress, In review, Blocked) maupun Done di papan Tasks staff, dan
  setelah "Show Rejected" dinyalakan kartu tampil tepat sekali di kolom Rejected; detail task berstatus
  "Rejected" (status gabungan Ditolak) dengan banner "Rejected ‹tanggal› by Dev Supervisor", "Review
  history" menampilkan Submission Rejected dan alasannya, tanpa aksi pengajuan ulang; tetap sama
  setelah muat ulang.
- **Data:** task JRN baru di Operations milik W2 Smoke Staff (akun staff kedua).
- **Ponsel (360×780):** ya

## J-V8 — Membaca peta tujuan divisi dan menambah objective dari peta

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin melihat Visi, Misi, Objective, dan KPI divisi dalam satu
  peta lalu menambah objective langsung di misi yang tepat supaya struktur kerja tahun ini mudah dibaca
  dan dilengkapi ([0057](../decisions/0057-peta-tujuan-divisi.md)).
- **Titik awal:** Beranda (Tasks) › ruang Strategy › Goals.
- **Langkah:**
  1. Pilih tab "Map"; bila kartu "Mission 3" terlipat, tekan "Expand".
  2. Pada kartu "Menjaga layanan operasional tepat waktu" tekan "Expand", "Collapse", lalu "Expand";
     pada kartu "Mission 3" tekan "Collapse", lalu "Expand".
  3. Pada kartu "Mission 3" tekan "Add objective to mission 3"; isi nama "JRN objective peta ‹waktu›", lalu
     "Add objective".
  4. Pilih tab "Division goals", lalu buka panel Mission 3.
  5. Muat ulang, pilih tab "Map", buka lagi lipatan "Mission 3" bila perlu, lalu buka kartu objective baru.
- **Kriteria berhasil:** Year menampilkan tahun berjalan dan alamat halaman `/division/map`; peta menampilkan
  kartu "Vision", "Mission 3: Layanan andal…", objective "Menjaga layanan operasional tepat waktu"
  dengan capaian, dan KPI masih terlipat; "Expand" pada objective
  menampilkan KPI "Tiket selesai tepat waktu" dan "Collapse" menyembunyikannya; "Collapse" pada misi
  menyembunyikan objective-nya dan "Expand" menampilkannya lagi bersama KPI yang tadi dibuka; dialog "Add objective" dari kartu misi sudah berisi Mission "3 · Layanan
  andal…" dan Year tahun berjalan; setelah disimpan Map tetap terbuka dengan toast "Objective added"; di tab "Division goals" objective baru
  ada di daftar dan di panel Mission 3, juga setelah muat ulang, dan di Map tampil sebagai kartu yang
  membuka panel objective.
- **Data:** misi 3 "Layanan andal" dan objective serta KPI seed Operations; objective JRN baru.
- **Ponsel (360×780):** tidak

## J-W3 — Membatalkan project dengan alasan dan semua pihak melihatnya

- **Role:** Supervisor (`supervisor@palemo.test`), anggota Staff (`staff@palemo.test`), Manager
  (`manager@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin membatalkan project dengan alasan supaya anggota dan manager
  tahu siapa, kapan, dan mengapa project dihentikan dan tidak lagi mengerjakannya.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. "Create project" "JRN project W3 ‹waktu›" di Operations dengan anggota Dev Staff.
  2. "Create task" di project untuk Dev Staff.
  3. More › "Cancel project", isi alasan "JRN dibatalkan: anggaran dialihkan", konfirmasi.
  4. Muat ulang dan baca Activity project.
  5. Keluar; staff membuka Tasks › "Assigned to me" dan mencari task project.
  6. Staff membuka Projects › Status "Cancelled" › project itu.
  7. Keluar; manager membuka Projects, memilih Operations di "Switch division" (divisi
     aktif), lalu Status "Active" dan "Cancelled", dan mencari nama project.
- **Kriteria berhasil:** banner "Cancelled" dengan nama Dev Supervisor, waktunya, dan alasan "JRN dibatalkan: anggaran
  dialihkan" tampil bagi supervisor setelah muat ulang dan bagi staff; Activity project mencatat alasan;
  task project tidak ada di kolom terbuka (Backlog, To do, In progress, In review, Blocked) papan Tasks
  staff; project tidak ada di daftar Active manager untuk divisi Operations dan tampil berstatus
  "Cancelled" di filter Cancelled.
- **Data:** project dan task JRN baru di Operations. Langkah 7 mengubah divisi aktif manager menjadi
  Operations (tersimpan di server).
- **Ponsel (360×780):** tidak

## J-W8 — Supervisor menulis knowledge untuk divisinya; divisi lain tidak melihatnya

- **Role:** Penulis knowledge — Supervisor (`supervisor@palemo.test`) → Staff Operations
  (`staff@palemo.test`) → Staff divisi lain (`e2eb.staff2@palemo.test`, masuk lewat "Other email")
- **Tujuan:** Sebagai supervisor saya ingin menulis panduan untuk divisi saya supaya anggota divisi bisa
  membacanya, sementara divisi lain tidak melihatnya.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Guide" di halaman kosong; judul "JRN panduan divisi ‹waktu›"; ketik "JRN panduan khusus
     Operations"; kembali ke daftar; buka lagi; "More actions" › "Info".
  2. "Publish" › "Publish" ke divisi Operations; muat ulang dokumen; "More actions" › "Info"; kembali ke daftar;
     keluar.
  3. Staff Operations: Knowledge › cari judulnya, buka; keluar.
  4. Staff divisi lain: Knowledge › cari "E2EB Manager shared note", pilih "Filter" › Source =
     "Shared with me" (tampil sebagai chip), lalu ganti pencarian dengan judul dokumen baru.
  5. Cari kalimat isi dokumen baru (Source tetap "Shared with me").
- **Kriteria berhasil:** sebelum publikasi, "Info" menampilkan jenis Guide, divisi Operations, dan
  "Only you"; setelah publikasi dan muat ulang, isi dokumen tetap dan "Info"
  menampilkan "Division Operations" tanpa "Only you"; staff Operations menemukan dokumen di
  hasil pencarian dan membaca isinya tanpa alat ubah; staff divisi lain menemukan dokumen yang dibagikan ke timnya di Source "Shared
  with me", tetapi pencarian judul dan isi dokumen baru di sana menampilkan "No results for …" tanpa
  tautan ke dokumen itu. User ini tidak punya divisi aktif (divisinya diarsipkan), jadi "Shared with me"
  adalah satu-satunya daftar knowledge-nya.
- **Data:** knowledge JRN baru; user staff seed di divisi lain (E2EB Division Two, diarsipkan) dan dokumen
  seed "E2EB Manager shared note" yang dibagikan ke tim E2EB Team Two.
- **Ponsel (360×780):** tidak

## J-W13 — Pembaca membuka dokumen dari beranda, tidak bisa mengubahnya, dan melihat perubahan tanpa muat ulang

- **Role:** Penulis knowledge — Supervisor (`supervisor@palemo.test`) → Pembaca — Staff
  (`staff@palemo.test`, direkam), dengan Supervisor di jendela browser kedua pada langkah 5
- **Tujuan:** Sebagai anggota divisi saya ingin membaca panduan yang diterbitkan supervisor dan selalu melihat
  isi terbarunya, tanpa risiko mengubahnya secara tidak sengaja.
- **Titik awal:** Beranda supervisor (Tasks), lalu beranda staff (Tasks).
- **Langkah:**
  1. Supervisor: Knowledge › "New document" › "Guide"; judul "JRN dok pembaca ‹waktu›"; ketik "JRN panduan
     untuk dibaca tim"; "Publish" › "Publish"; kembali ke daftar; keluar.
  2. Staff: Knowledge › cari judulnya › buka.
  3. "More actions"; lalu "More actions" › "Info".
  4. Klik isi dokumen; ketik "JRN ubahan pembaca"; Enter, Backspace; `Ctrl+S`.
  5. Supervisor (jendela kedua): Knowledge › cari judulnya › buka; tambah "JRN tambahan penulis". Staff tidak
     memuat ulang.
  6. Muat ulang; kembali ke daftar.
- **Kriteria berhasil:** pembaca melihat judul dan isi tanpa isian judul, baris alat, "Undo", "Redo", "Edit",
  "Publish", atau "Share"; menu "More actions" hanya berisi Pin, Info, Comments, Version history,
  Activity, dan Download DOCX (di ponsel juga Contents); "Info" menampilkan penulis "Dev Supervisor" tanpa
  "Edit details"; isi dokumen tidak berubah setelah mengetik dan `Ctrl+S`; tambahan penulis tampil di layar
  pembaca paling lama 10 detik setelah tersimpan, tanpa muat ulang; setelah muat ulang, isi memuat tambahan
  penulis dan tidak memuat ketikan pembaca; selama sesi staff tidak ada permintaan `PUT`, `POST`, `PATCH`, atau
  `DELETE` ke `/api/v1/knowledge`.
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** ya (jendela penulis tetap desktop)

## J-W14 — Mendiskusikan kalimat dokumen lewat komentar di margin

- **Role:** Reviewer — Supervisor (`supervisor@palemo.test`, direkam) dan penulis knowledge — Staff
  (`staff@palemo.test`, jendela browser kedua yang terbuka bersamaan)
- **Tujuan:** Sebagai reviewer saya ingin bertanya tepat di samping kalimat yang saya baca dan menuntaskannya
  bersama penulis, tanpa meninggalkan dokumen.
- **Titik awal:** Beranda (Tasks), di kedua jendela.
- **Langkah:**
  1. Staff: Knowledge › "New document"; judul "JRN dok margin ‹waktu›"; Enter; ketik dua kalimat; langsung
     "Publish" › "Publish"; "Close navigation".
  2. Supervisor: Knowledge › cari judulnya › buka; "Close navigation" supaya margin cukup lebar; pilih kalimat
     kedua (klik tiga kali); "Comment" di atas teks terpilih.
  3. Ketik komentar; "Send".
  4. Staff, tanpa memuat ulang: klik kartu komentar; "Reply"; ketik balasan; "Reply".
  5. Supervisor, tanpa memuat ulang: "Resolve" di kartu.
  6. Muat ulang; "More actions" › "Comments" › "Resolved".
- **Kriteria berhasil:** dokumen baru terbit tanpa ditutup dulu dan tetap bisa diketik; isian komentar tampil di
  margin, sejajar dengan kalimatnya, dan teks tidak bergeser; toast "Comment added"; kartu komentar sejajar dengan
  kalimatnya di kedua layar; komentar, balasan, dan penyelesaian tampil di layar lawan paling lama 10 detik tanpa
  muat ulang; toast "Comment resolved" dan kartu hilang dari margin kedua layar; setelah muat ulang, tab "Resolved"
  memuat komentar, balasan, dan kalimat yang dikomentari.
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** tidak

## J-T1 — Menugaskan task ke dua PIC dengan reviewer khusus sampai disetujui

- **Role:** Supervisor (`supervisor@palemo.test`) → PIC Dev Staff (`staff@palemo.test`) → PIC W2 Smoke
  Staff (`w2staff-coordsmoke-1796962515@palemo.test`, masuk lewat "Other email") → reviewer khusus W2 Smoke
  Sup (`w2sup-coordsmoke-1796962515@palemo.test`, masuk lewat "Other email")
- **Tujuan:** Sebagai supervisor saya ingin menugaskan satu task ke dua anggota tim sekaligus dan
  menunjuk reviewer khusus supaya kedua PIC bisa mengerjakannya dan review masuk ke orang yang saya
  tunjuk, bukan ke reviewer bawaan divisi.
- **Titik awal:** Beranda › Tasks.
- **Langkah:**
  1. "Create task" "JRN dua PIC T1 ‹waktu›": PIC Dev Staff dan W2 Smoke Staff (Dev Supervisor yang
     terisi otomatis dihapus), "Requires review", Reviewer W2 Smoke Sup; buat dan buka task.
  2. Muat ulang task; buka bantuan "Reviewer source".
  3. Keluar; Dev Staff membuka Tasks › "Assigned to me" dan mencari judul task.
  4. Keluar; W2 Smoke Staff menemukan task yang sama di Tasks › "Assigned to me", membuka kartunya,
     dan "Submit for review" dengan catatan.
  5. Keluar; W2 Smoke Sup membuka Review queue di ruang Work, membuka task itu, "Approve task".
  6. Review queue lagi; tab "Decided" › buka task itu; muat ulang.
- **Kriteria berhasil:** setelah muat ulang task menampilkan "PIC" dengan Dev Staff dan W2 Smoke Staff,
  Reviewer hanya W2 Smoke Sup (bukan reviewer bawaan "Dev Supervisor, W2 Smoke Sup") dengan sumber "Set on this task"; kedua PIC menemukan kartu task di kolom To do
  papan Tasks di "Assigned to me"; dialog pengajuan menampilkan "Reviewer W2 Smoke Sup · Set on this task"; review muncul di
  antrean W2 Smoke Sup dengan catatan pengajuan; setelah disetujui review hilang dari antrean dan task
  berstatus Done dengan kedua PIC tetap tercatat.
- **Data:** task lepas JRN baru di Operations; staff seed W2 Smoke Staff dan supervisor seed W2 Smoke Sup di
  Operations. Supervisor hanya bisa memilih reviewer dari divisinya, jadi Dev Manager tidak tersedia.
- **Ponsel (360×780):** tidak

## J-T2 — Memindahkan task project di Board sampai Done

- **Role:** Supervisor (`supervisor@palemo.test`, persiapan dan reviewer bawaan divisi) dan Staff
  (`staff@palemo.test`, PIC project dan task)
- **Tujuan:** Sebagai PIC saya ingin memindahkan task project di tampilan Board dari To do sampai In
  review supaya status pekerjaan terlihat sekilas, dan supervisor bisa menutupnya ke Done dari Board.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. Supervisor: "Create project" "JRN project T2 ‹waktu›" di Operations; "Manage members and reviewers":
     PIC Dev Staff; simpan.
  2. "Create task" di project untuk Dev Staff saja dengan "Requires review"; keluar.
  3. Staff: Projects › cari project, buka; tab "Board".
  4. Pindahkan kartu ke "In progress": di desktop seret kartu ke kolom itu; di ponsel buka kartu (Task
     detail) dan pilih status lewat kontrol "Status: ‹status›".
  5. Pindahkan kartu ke "In review" dengan cara yang sama (tanpa dialog konfirmasi).
  6. Muat ulang; keluar.
  7. Supervisor: Projects › project › tab "Board"; pindahkan kartu ke "Done" dengan cara yang sama.
  8. Muat ulang Board.
  9. Supervisor membuka Review queue di ruang Work.
- **Kriteria berhasil:** kartu mula-mula ada di kolom To do; setelah dipindah tampil toast "Moved to In progress" dan kartu hanya ada di In progress; pindah ke
  In review langsung mengajukan review tanpa dialog dan menampilkan toast "Submitted for review" dengan
  aksi "Add note"; setelah pengajuan kartu hanya ada di In review, juga setelah muat ulang; supervisor
  (reviewer task itu) memindahkan kartu ke Done tanpa dialog keputusan, dengan toast "Approved";
  setelah muat ulang kartu ada di kolom Done, tidak lagi di In review, dan review task itu tidak
  lagi menunggu di Review queue (memindahkan kartu dari In review ke Done menyetujui review,
  [ADR 0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)).
- **Data:** project dan task JRN baru di Operations; task dengan "Requires review"
  ([0062](../decisions/0062-perlu-review-hanya-di-task.md)).
- **Ponsel (360×780):** ya

## J-T3 — Menambah kolom kustom di Board project lalu memindahkan kartu ke kolom itu

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menambah kolom sendiri di papan project, misalnya tahap uji,
  supaya alur kerja tim terlihat lebih rinci tanpa mengubah status standar task.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. "Create project" "JRN project T3 ‹waktu›" di Operations.
  2. "Create task" di project; tab "Board".
  3. "Board options", "Edit columns"; "Add column"; isi Column name baris baru dengan "JRN Uji"; "Save".
  4. Seret kartu ke kolom "JRN Uji" (gulir papan ke samping sambil menyeret).
  5. Muat ulang.
- **Kriteria berhasil:** kartu mula-mula ada di kolom To do; kolom
  baru berkategori In progress secara bawaan; setelah Save tampil toast "Columns saved" dan papan
  memiliki kolom "JRN Uji"; pemindahan menampilkan toast "Moved to JRN Uji" dan kartu hanya ada di kolom
  itu; setelah muat ulang kolom dan posisi kartu tetap.
- **Data:** project dan task JRN baru di Operations.
- **Ponsel (360×780):** tidak

## J-T4 — Mengatur jadwal project di Timeline

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin melihat dan menggeser jadwal task project di satu garis waktu
  supaya rencana project bisa disesuaikan tanpa membuka task satu per satu.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. "Create project" "JRN project T4 ‹waktu›" di Operations.
  2. "Create task" tanpa tenggat; tab "Timeline"; buka "No due date".
  3. Di kelompok To do tekan "Create task", isi judul, lalu Enter.
  4. Buka task itu dari batangnya, baca tanggalnya, lalu kembali.
  5. Tekan "Today", lalu seret batangnya tiga hari ke kanan.
  6. "Undo" di toast.
  7. Seret ujung kanan batang dua hari ke kanan.
  8. "Group by" › "PIC"; muat ulang.
- **Kriteria berhasil:** Timeline terbuka dalam rentang Month; task tanpa tenggat ada di panel "No due date";
  task yang dibuat di Timeline berlangsung lima hari; menyeret batang memindahkan mulai dan tenggat
  bersama-sama dan menampilkan toast "Dates …"; "Undo" mengembalikan keduanya; menyeret ujung
  kanan hanya mengubah tenggat; setelah muat ulang jadwal dan pengelompokan menurut PIC tetap.
- **Data:** project dan task JRN baru di Operations.
- **Ponsel (360×780):** tidak
