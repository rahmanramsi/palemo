# Manager

## J-M1 — Membandingkan divisi dan menelusuri risiko sampai KPI penyebab

- **Role:** Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai manager saya ingin membandingkan capaian dan risiko semua divisi lalu menelusuri divisi
  dengan risiko terbanyak sampai KPI penyebabnya supaya tahu di mana harus turun tangan.
- **Titik awal:** Beranda (Overview).
- **Langkah:**
  1. Baca tabel Divisions tahun berjalan (semua halaman) dan bantuan "Sort order".
  2. Buka divisi dengan risiko terbanyak (Ringkasan divisi).
  3. Di "KPIs needing attention" buka "All at risk", tampilkan 50 baris per halaman, telusuri semua halaman.
  4. Buka KPI pertama di daftar At risk yang menampilkan tren pada kolom Last actual.
  5. Muat ulang.
- **Kriteria berhasil:** setiap divisi aktif menampilkan capaian objective, capaian KPI, dan jumlah berisiko;
  urutan tabel sesuai angka (terlambat dulu, lalu berisiko, lalu nama); capaian dan jumlah berisiko di
  Ringkasan divisi sama dengan baris tabel; "All at risk (N)" sama dengan jumlah KPI berisiko di tabel dan
  daftar berisi tepat N baris berstatus At risk; Detail KPI menampilkan "At risk"; periode "Last actual" sama
  dengan periode terisi terakhir di tabel Periods; tren menyebut dua realisasi terakhir di tabel (periode dan
  nilai), selisihnya sama dengan nilai terakhir dikurangi nilai sebelumnya, dan label Better/Worse/Unchanged
  sesuai arah KPI (Direction); setelah muat ulang isi sama dan nav Overview tetap aktif.
- **Data:** divisi aktif tahun berjalan; divisi dengan risiko terbanyak memiliki minimal satu KPI At risk dengan
  dua realisasi atau lebih (data seed Operations memenuhinya). Nilai KPI tidak dikunci, jadi journey lain boleh
  mengubah realisasinya.
- **Ponsel (360×780):** ya

## J-M6 — Membandingkan peringkat divisi antartahun

- **Role:** Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai manager saya ingin membandingkan peringkat capaian dan risiko divisi tahun ini dan
  tahun depan supaya bisa memilih divisi yang perlu perhatian.
- **Titik awal:** Beranda (Overview).
- **Langkah:**
  1. Baca bantuan "Sort order" dan tabel Divisions tahun berjalan.
  2. Ganti Year ke tahun depan.
  3. Muat ulang.
  4. Buka divisi peringkat teratas tahun itu.
  5. Kembali ke Overview lewat breadcrumb.
- **Kriteria berhasil:** di kedua tahun urutan tabel sesuai angka (terlambat dulu, lalu berisiko, lalu nama)
  dan divisi teratas tahun berjalan punya item terlambat atau berisiko; kartu dan tabel mengikuti tahun
  terpilih; tahun dan urutan tetap setelah muat ulang; Ringkasan divisi terbuka di tahun yang sama dengan
  capaian dan jumlah berisiko sama dengan baris tabel; kembali ke Overview, tahun terpilih tetap.
- **Data:** divisi aktif tahun berjalan dan tahun depan (baca saja).
- **Ponsel (360×780):** tidak

## J-R1 — Menindaklanjuti task terlambat sebuah divisi

- **Role:** Manager (`manager@palemo.test`); Staff membuat task, Supervisor menerimanya
- **Tujuan:** Sebagai manager saya ingin menemukan task terlambat sebuah divisi dan menindaklanjutinya
  (mengubah tenggat dan penerima tugas) supaya pekerjaan yang macet bergerak lagi.
- **Titik awal:** Beranda (Overview).
- **Langkah:**
  1. Staff membuka Tasks › Due "Overdue" (memuat semua kartu lewat "Load more"), lalu membuat task lepas
     "JRN terlambat ‹waktu›" di Operations dengan tenggat sehari sebelum task terlambat tertua di papan;
     keluar.
  2. Manager membuka Ringkasan Operations dan mencatat jumlah Overdue tasks.
  3. Klik jumlah itu (daftar Overdue tasks).
  4. Buka task paling atas (paling terlambat).
  5. More actions › Edit PIC and dates: PIC Dev Staff diganti Dev Supervisor, tenggat hari ini + 7 hari; simpan.
  6. Muat ulang, baca Activity.
  7. Kembali ke Overdue tasks, lalu ke Ringkasan Operations.
  8. Manager keluar; Supervisor membuka Tasks › "Assigned to me" dan mencari task itu.
- **Kriteria berhasil:** daftar berisi hanya task dengan tenggat sebelum hari ini, terlama dulu, dan task JRN
  ada di atas; setelah disimpan dan dimuat ulang task menampilkan tenggat baru tanpa label terlambat dan
  penerima Dev Supervisor; Activity mencatat perubahan PIC dan Due date oleh Dev Manager; task hilang
  dari Overdue tasks dan jumlah di Ringkasan berkurang 1; Supervisor melihat kartu task di papan Tasks (bukan
  di kolom Done) dengan tenggat baru.
- **Data:** Operations; task JRN baru per run.
- **Ponsel (360×780):** ya

## J-R2 — Membuat task tindak lanjut untuk KPI berisiko

- **Role:** Manager (`manager@palemo.test`); penanggung jawab KPI (Dev Staff atau Dev Supervisor)
- **Tujuan:** Sebagai manager saya ingin membuat task tindak lanjut untuk penanggung jawab KPI berisiko
  supaya ada langkah nyata dengan tenggat untuk memperbaikinya.
- **Titik awal:** Beranda (Overview).
- **Langkah:**
  1. Buka Ringkasan Operations, di "KPIs needing attention" buka KPI berisiko pertama yang penanggung
     jawabnya Dev Staff atau Dev Supervisor.
  2. Di bagian Tasks klik "Create task": judul "JRN tindak lanjut ‹waktu›", penerima = penanggung jawab KPI,
     tenggat hari ini + 5 hari.
  3. Muat ulang.
  4. Manager keluar; penanggung jawab masuk, buka Tasks › "Assigned to me" dan cari task itu.
  5. Buka task, lalu ikuti tautan "Part of" ke KPI.
- **Kriteria berhasil:** Detail KPI menampilkan risiko dan penanggung jawab yang sama dengan daftar; task
  tampil di bagian Tasks KPI dengan penerima dan tenggat, tetap setelah muat ulang; penerima melihat kartu task di
  papan Tasks (bukan di kolom Done) dengan asal KPI dan tenggat yang benar; "Part of" membuka KPI berisiko itu.
- **Data:** KPI berisiko Operations (bukan record JRN); task JRN baru per run.
- **Ponsel (360×780):** tidak

## J-K2 — Mengimpor objective dan KPI divisi dari Excel

- **Role:** Manager (`manager@palemo.test`); Admin menyiapkan divisi
- **Tujuan:** Sebagai manager saya ingin mengimpor file Excel KPI sebuah divisi supaya objective dan KPI
  setahun tidak perlu diketik satu per satu.
- **Titik awal:** Beranda › More › Divisions.
- **Langkah:**
  1. Admin membuat divisi "JRN impor ‹waktu›" dengan supervisor Dev Supervisor, lalu keluar (manager tidak
     punya akses membuat divisi).
  2. Manager mencatat jumlah objective Business Development tahun depan.
  3. Buka divisi JRN › "Import from Excel", Year = tahun depan.
  4. "Download template", isi 1 misi, 2 objective, dan 3 KPI (target, arah, PIC
     `supervisor@palemo.test`, frekuensi Bulanan/Kuartal/Tahunan, satuan).
  5. Unggah file dan baca pratinjau.
  6. Konfirmasi "Import into ‹tahun›".
  7. Muat ulang; buka ketiga KPI dari tab KPIs.
  8. Buka lagi "Import from Excel" dan unggah file yang sama.
  9. "Export Excel ‹tahun›".
  10. Buka Business Development tahun depan.
- **Kriteria berhasil:** nama template menyebut divisi; pratinjau mendeteksi divisi itu dengan Mission 1 New,
  Objective 2 New, KPI 3 New, dan 0 Error di semua baris; setelah konfirmasi tampil ringkasan "Import
  complete" "New 6 · Updated 0"; setelah muat ulang misi, kedua objective, dan ketiga KPI tampil dengan
  target, frekuensi, dan PIC Dev Supervisor dari file; unggah ulang memberi semua baris Unchanged dan tombol
  impor nonaktif ("No changes to import"); file ekspor berisi objective dan KPI yang sama (nama, target, PIC,
  frekuensi); jumlah objective Business Development tidak berubah.
- **Data:** divisi JRN baru per run, tahun depan; file dibuat dari template yang diunduh; BD baca saja.
- **Ponsel (360×780):** tidak

## J-K9 — Merevisi target KPI massal lewat ekspor dan impor Excel

- **Role:** Manager (`manager@palemo.test`); Admin menyiapkan divisi
- **Tujuan:** Sebagai manager saya ingin mengekspor KPI divisi ke Excel, mengubah target, dan mengimpornya
  kembali supaya revisi target massal tidak dikerjakan satu per satu.
- **Titik awal:** Beranda › More › Divisions.
- **Langkah:**
  1. Admin membuat divisi "JRN revisi target ‹waktu›" dengan supervisor Dev Supervisor, lalu keluar.
  2. Manager mengisi KPI tahun depan divisi itu lewat "Import from Excel" (template berisi 3 KPI).
  3. "Export Excel", ubah Target Numerik "JRN KPI skor layanan" dari 4,5 menjadi 4,8 di sheet KPI Detail.
  4. "Import from Excel": unggah file itu dan baca pratinjau.
  5. Konfirmasi "Import into ‹tahun›".
  6. Buka Detail KPI yang direvisi, muat ulang; buka satu KPI lain.
- **Kriteria berhasil:** nama file ekspor menyebut divisi dan tahun; pratinjau: KPI 1 Updated dan 2 Unchanged,
  Mission dan Objective Unchanged, tidak ada New, tepat satu Updated, 0 Error; baris KPI Detail KPI itu
  berstatus Updated dengan perubahan Target; setelah konfirmasi tampil "Import complete" dengan "New 0 · Updated 1",
  sama dengan pratinjau;
  Detail KPI menampilkan target "4.8 skor" setelah muat ulang dan KPI lain tetap "120 tiket".
- **Data:** divisi JRN baru per run, tahun depan.
- **Ponsel (360×780):** tidak

## J-M2 — Membuat project dari template dengan tanggal yang benar

- **Role:** Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai manager saya ingin membuat project dari template supaya task dan tanggalnya terisi
  otomatis relatif terhadap tanggal mulai.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. "Create project".
  2. Pilih template, nama "JRN project ‹waktu›", divisi Operations, tanggal mulai.
  3. Simpan.
  4. Lihat task project.
- **Kriteria berhasil:** detail project menampilkan task dari template dengan tenggat = tanggal mulai +
  offset template; tetap setelah muat ulang.
- **Data:** template project yang ada (atau dari J-M5); project JRN baru.
- **Ponsel (360×780):** tidak

## J-M5 — Membuat template project

- **Role:** Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai manager saya ingin membuat template project dengan task, offset hari, dan checklist
  supaya project serupa bisa dibuat cepat.
- **Titik awal:** Beranda › Projects › Project templates.
- **Langkah:**
  1. Buka Project templates.
  2. "Create template" "JRN template ‹waktu›" dengan dua task (offset 0 dan 5 hari) dan satu item
     checklist.
  3. Simpan.
  4. Buka detail template.
- **Kriteria berhasil:** template tampil di daftar; detail menampilkan dua task dengan offset dan checklist;
  tetap setelah muat ulang.
- **Data:** template JRN baru.
- **Ponsel (360×780):** tidak

## J-M3 — Mereview task supervisor lewat antrean bersama

- **Role:** Reviewer — Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai manager saya ingin mereview task milik supervisor dari antrean bersama manager supaya
  pekerjaan supervisor juga tersaring.
- **Titik awal:** Beranda › Review queue.
- **Langkah:**
  1. Buka Review queue.
  2. Buka review task supervisor.
  3. "Approve".
- **Kriteria berhasil:** review hilang dari antrean dan badge berkurang; task berstatus Done.
- **Data:** review pending di antrean manager (4 di DB salinan).
- **Ponsel (360×780):** tidak

## J-M4 — Durasi project selesai per tipe

- **Role:** Manager (`manager@palemo.test`); Admin menyiapkan divisi kedua
- **Tujuan:** Sebagai manager saya ingin melihat rata-rata dan median durasi project selesai per tipe supaya
  rencana durasi project berikutnya realistis.
- **Titik awal:** Beranda › Projects; Beranda › More › Project durations.
- **Langkah:**
  1. Admin membuat divisi "JRN durasi ‹waktu›" dengan supervisor Dev Supervisor, lalu keluar.
  2. Manager membuat project tipe baru "JRN tipe ‹waktu›" di Operations, mulai 10 hari lalu, selesai rencana
     2 hari lagi, lalu "Complete project".
  3. Membuat project tipe yang sama di divisi JRN, mulai 20 hari lalu, selesai rencana 2 hari lalu, lalu
     "Complete project".
  4. More › Project durations, filter Project type = tipe JRN.
  5. Persempit dengan Division = Operations.
  6. Muat ulang.
  7. Di "Completion date" pilih rentang kemarin saja.
  8. "Clear filters".
- **Kriteria berhasil:** baris tipe JRN: Projects 2, rata-rata 15, median 15, "10 to 20", rencana 15, On time
  "1 of 2"; dengan Division = Operations: Projects 1, 10/10, "10", rencana 12, "1 of 1", tetap setelah muat
  ulang; rentang tanpa project menampilkan "No results for these filters" dengan "Clear filters"; setelah
  Clear filters tabel semua tipe kembali dan tipe JRN tampil satu baris.
- **Data:** dua project JRN baru per run (tanggal selesai = hari journey berjalan, sehingga penyempitan
  memakai filter Division, bukan rentang tanggal); divisi JRN baru per run.
- **Ponsel (360×780):** tidak
