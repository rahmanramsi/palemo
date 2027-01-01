# Manager

## J-M1 — Membandingkan divisi dan menelusuri KPI yang belum diisi

- **Role:** Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai manager saya ingin membandingkan nilai akhir semua divisi lalu menelusuri KPI yang
  realisasinya belum diisi di sebuah divisi supaya tahu di mana harus turun tangan.
- **Titik awal:** Beranda (Performance).
- **Langkah:**
  1. Baca tabel Divisions tahun berjalan (semua halaman) dan urutannya di bantuan "How to read".
  2. Buka Operations; di panel divisi pilih "Open page" (Kinerja divisi).
  3. Klik angka "KPIs needing actuals" › "View all"; di Goals muat semua baris dengan "Load more objectives".
  4. Buka KPI di daftar itu satu per satu sampai panelnya menampilkan tren di Last actual, lalu "Open page".
  5. Muat ulang.
- **Kriteria berhasil:** setiap divisi terukur menampilkan nilai akhir dan kedua bagiannya; divisi berurutan
  dari nilai akhir tertinggi, dan divisi tanpa nilai di bawah menurut nama; capaian KPI di Kinerja divisi
  sama dengan baris tabel; daftar Goals terbuka tanpa pengelompokan dengan satu filter aktif dan berisi tepat sejumlah KPI di "KPIs needing actuals", semuanya "Actual due"
  atau "Actual overdue"; halaman KPI menampilkan tanda yang sama; periode "Last actual" sama
  dengan periode terisi terakhir di tabel Periods; tren menyebut dua realisasi terakhir di tabel (periode dan
  nilai), selisihnya sama dengan nilai terakhir dikurangi nilai sebelumnya, dan label Better/Worse/Unchanged
  sesuai arah KPI (Direction); di daftar Goals, di halaman KPI, dan setelah muat ulang item Performance di
  ruang Strategy (ponsel: lewat "Open navigation") tetap aktif dan hanya item itu yang aktif; setelah muat
  ulang isi halaman KPI sama.
- **Data:** divisi aktif tahun berjalan; Operations memiliki minimal satu KPI yang belum diisi dengan dua
  realisasi atau lebih. Dilewati sebelum bulan April, karena belum ada cukup bulan yang selesai. Nilai KPI tidak dikunci, jadi journey lain boleh mengubah realisasinya.
- **Ponsel (360×780):** ya

## J-M6 — Membandingkan peringkat divisi antartahun

- **Role:** Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai manager saya ingin membandingkan peringkat nilai akhir divisi tahun ini dan
  tahun depan supaya bisa memilih divisi yang perlu perhatian.
- **Titik awal:** Beranda (Performance).
- **Langkah:**
  1. Baca urutan di bantuan "How to read" dan tabel Divisions tahun berjalan.
  2. Ganti Year ke tahun depan.
  3. Muat ulang.
  4. Buka divisi peringkat teratas tahun itu, lalu "Open page" di panelnya.
  5. Kembali ke Performance lewat breadcrumb.
  6. Buka Goals › tab My KPIs.
- **Kriteria berhasil:** di kedua tahun divisi berurutan dari nilai akhir tertinggi, dan divisi tanpa nilai di
  bawah menurut nama; tahun berjalan punya divisi bernilai; tabel mengikuti tahun terpilih; tahun dan urutan tetap setelah muat ulang; Kinerja divisi terbuka di tahun yang sama dengan
  capaian KPI sama dengan baris tabel; kembali ke Performance, tahun terpilih tetap;
  My KPIs terbuka di tahun yang sama.
- **Data:** divisi aktif tahun berjalan dan tahun depan (baca saja).
- **Ponsel (360×780):** tidak

## J-M7 — Menetapkan nilai akhir seseorang dari realisasi sampai terkunci

- **Role:** Manager (`manager@palemo.test`); Supervisor membuat KPI dan memeriksa, Staff mengisi realisasi
- **Tujuan:** Sebagai manager saya ingin menetapkan nilai akhir setiap orang dari data yang sudah diperiksa supaya
  laporan akhir tahun memakai angka yang tidak berubah lagi.
- **Titik awal:** Beranda (Performance).
- **Langkah:**
  1. Supervisor membuat objective JRN di misi "Layanan andal" dan KPI bulanan (0 ke 100) dengan PIC Dev Staff; keluar.
  2. Staff mengisi realisasi 80 di Goals › My KPIs, lalu membuka "Score details"; keluar.
  3. Supervisor membuka Performance › Operations › "Open page" › People › W2 Smoke Staff (anggota tanpa KPI), lalu kembali
     ke People › Dev Staff dan "Mark as checked" dengan catatan; keluar.
  4. Manager membuka orang yang sama lewat Performance, membaca catatan, lalu "Set score".
  5. Muat ulang, lalu baca nilainya di daftar People.
  6. "Unlock score" dengan alasan, lalu "Adjust score" menjadi 91.5 dengan alasan; keluar.
  7. Staff membuka "Score details" lagi dan membaca catatan supervisor.
- **Kriteria berhasil:** People memuat anggota tanpa KPI untuk Supervisor, dan halaman nilainya terbuka; nilai akhir = capaian KPI + poin proyek; KPI JRN tampil 80%; Staff dan Supervisor tidak
  punya aksi untuk menetapkan; manager melihat angka yang sama dengan Staff; dialog "Set score" menghitung KPI tanpa
  realisasi dan periode kosong yang sudah berakhir (rata-rata dan nilai terakhir) sebagai 0% dan menyebut jumlahnya, dan nilai yang terkunci sama dengan "Calculated score" di dialog; setelah ditetapkan
  tanggalnya tampil di halaman orang dan di daftar People, dan tetap setelah muat ulang; setelah dibuka nilainya
  "Not set" lagi; nilai yang disesuaikan tampil 91.5% dengan alasannya, juga untuk Staff; Staff melihat catatan
  supervisor tentang dirinya dengan nama dan tanggalnya.
- **Data:** objective dan KPI JRN baru di Operations, tahun berjalan. Nilai baru bisa ditetapkan mulai 1 Desember
  ([0075](../decisions/0075-nilai-akhir-per-orang.md)), jadi spec dilewati di bulan lain. Nilai Dev Staff tahun
  berjalan terkunci setelah journey ini, sehingga database uji di-reset sebelum dijalankan lagi.
- **Ponsel (360×780):** tidak

## J-R1 — Menindaklanjuti task terlambat sebuah divisi

- **Role:** Manager (`manager@palemo.test`); Staff membuat task, Supervisor menerimanya
- **Tujuan:** Sebagai manager saya ingin menemukan task terlambat sebuah divisi dan menindaklanjutinya
  (mengubah tenggat dan penerima tugas) supaya pekerjaan yang macet bergerak lagi.
- **Titik awal:** Beranda (Performance).
- **Langkah:**
  1. Staff membuka Tasks › Filter › Due "Overdue" (memuat semua kartu dengan menggulir), lalu membuat
     task lepas "JRN terlambat ‹waktu›" di Operations dengan tenggat sehari sebelum task terlambat tertua
     di papan; keluar.
  2. Manager membuka Operations di tabel Divisions, "Open page" (Kinerja divisi), dan mencatat jumlah Overdue tasks.
  3. Klik jumlah itu (daftar Overdue tasks).
  4. Buka task paling atas (paling terlambat).
  5. Di Detail task klik PIC dan pilih Dev Supervisor; klik Due, kosongkan dengan "Clear date", lalu
     pilih hari ini + 7 hari di kalender. Setiap pilihan langsung tersimpan ([0060](../decisions/0060-ubah-task-langsung-dan-review-di-detail-task.md)).
  6. Muat ulang, baca Activity.
  7. Kembali ke Overdue tasks, lalu ke Kinerja Operations lewat breadcrumb.
  8. Manager keluar; Supervisor memastikan divisi aktif Operations ("Switch division"), membuka
     Tasks › "Assigned to me", dan mencari task itu.
- **Kriteria berhasil:** daftar berisi hanya task dengan tenggat sebelum hari ini, terlama dulu, dan task JRN
  ada di atas; setelah disimpan dan dimuat ulang task menampilkan tenggat baru tanpa label terlambat dan
  penerima Dev Supervisor; Activity mencatat perubahan PIC dan tenggat oleh Dev Manager; task hilang
  dari Overdue tasks dan jumlah di Kinerja divisi berkurang 1; Supervisor melihat kartu task di papan Tasks (bukan
  di kolom Done) dengan tenggat baru.
- **Data:** Operations; task JRN baru per run.
- **Ponsel (360×780):** ya

## J-R2 — Membuat task tindak lanjut untuk KPI yang belum diisi

- **Role:** Manager (`manager@palemo.test`); PIC KPI (Dev Staff atau Dev Supervisor)
- **Tujuan:** Sebagai manager saya ingin membuat task tindak lanjut untuk PIC KPI yang
  belum diisi supaya ada langkah nyata dengan tenggat.
- **Titik awal:** Beranda (Performance).
- **Langkah:**
  1. Buka Operations di tabel Divisions, "Open page" (Kinerja divisi), klik angka "KPIs needing actuals" › "View all",
     buka KPI pertama yang PIC-nya Dev Staff atau Dev Supervisor, lalu "Open page".
  2. Di bagian Tasks klik "Create task": judul "JRN tindak lanjut ‹waktu›", penerima = PIC KPI,
     tenggat hari ini + 5 hari.
  3. Muat ulang.
  4. Manager keluar; PIC masuk, memastikan divisi aktif Operations ("Switch
     division"), buka Tasks › "Assigned to me", dan cari task itu.
  5. Buka task, lalu ikuti tautan "KPI or project" ke KPI, lalu "Open page".
- **Kriteria berhasil:** halaman KPI menampilkan tanda realisasi yang belum diisi dan PIC yang sama dengan daftar; task
  tampil di bagian Tasks KPI dengan penerima dan tenggat, tetap setelah muat ulang; penerima melihat kartu task di
  papan Tasks (bukan di kolom Done) dengan asal KPI dan tenggat yang benar; "KPI or project" membuka KPI itu.
- **Data:** KPI Operations yang belum diisi (bukan record JRN); task JRN baru per run. Dilewati di bulan Januari, karena
  belum ada bulan yang selesai di tahun berjalan.
- **Ponsel (360×780):** tidak

## J-K2 — Mengimpor objective dan KPI divisi dari Excel

- **Role:** Manager (`manager@palemo.test`); Admin menyiapkan divisi
- **Tujuan:** Sebagai manager saya ingin mengimpor file Excel KPI sebuah divisi supaya objective dan KPI
  setahun tidak perlu diketik satu per satu.
- **Titik awal:** Beranda (Performance) › ruang Strategy › Goals.
- **Langkah:**
  1. Admin membuat divisi "JRN impor ‹waktu›", lalu di halaman divisi "Pilih supervisor": Dev Supervisor;
     keluar (manager tidak punya akses membuat divisi).
  2. Manager mencatat jumlah objective Business Development tahun depan.
  3. Pilih divisi JRN di Goals › More di bar atas › "Import from Excel", Year = tahun depan.
  4. "Download template", isi 1 misi, 2 objective, dan 3 KPI (target, arah, PIC
     `supervisor@palemo.test`, frekuensi Bulanan/Kuartal/Tahunan, satuan).
  5. Unggah file dan baca pratinjau.
  6. Konfirmasi "Import into ‹tahun›".
  7. Muat ulang; buka panel ketiga KPI dari Goals (Year = tahun depan).
  8. Buka lagi "Import from Excel" dan unggah file yang sama.
  9. "Export Excel ‹tahun›".
  10. Pilih Business Development di Goals, tahun depan.
- **Kriteria berhasil:** halaman divisi menampilkan Dev Supervisor sebagai supervisor; nama template menyebut divisi; pratinjau mendeteksi divisi itu dengan Mission 1 New,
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
- **Titik awal:** Beranda (Performance) › ruang Strategy › Goals.
- **Langkah:**
  1. Admin membuat divisi "JRN revisi target ‹waktu›", lalu di halaman divisi "Pilih supervisor":
     Dev Supervisor; keluar.
  2. Manager memilih divisi itu di Goals dan mengisi KPI tahun depan lewat More di bar atas › "Import from Excel"
     (template berisi 3 KPI).
  3. More › "Export Excel", ubah Target Numerik "JRN KPI skor layanan" dari 4,5 menjadi 4,8 di sheet KPI
     Detail.
  4. More › "Import from Excel": unggah file itu dan baca pratinjau.
  5. Konfirmasi "Import into ‹tahun›".
  6. Di Goals (Year = tahun depan) buka panel KPI yang direvisi, muat ulang; buka satu KPI lain.
- **Kriteria berhasil:** nama file ekspor menyebut divisi dan tahun; pratinjau: KPI 1 Updated dan 2 Unchanged,
  Mission dan Objective Unchanged, tidak ada New, tepat satu Updated, 0 Error; baris KPI Detail KPI itu
  berstatus Updated dengan perubahan Target; setelah konfirmasi tampil "Import complete" dengan "New 0 · Updated 1",
  sama dengan pratinjau;
  panel KPI menampilkan target "4.8 skor" setelah muat ulang dan KPI lain tetap "120 tiket".
- **Data:** divisi JRN baru per run, tahun depan.
- **Ponsel (360×780):** tidak

## J-M2 — Membuat project dengan tanggal yang benar

- **Role:** Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai manager saya ingin membuat project dengan tanggal mulai dan selesai supaya jadwalnya
  tercatat benar untuk divisi yang mengerjakannya.
- **Titik awal:** Beranda › Projects.
- **Langkah:**
  1. "Create project".
  2. Isi divisi Operations, nama "JRN project ‹waktu›", Start date 4 Jan tahun depan, dan End date 13 Jan tahun depan.
  3. Simpan.
  4. Muat ulang.
- **Kriteria berhasil:** field tanggal menampilkan "Jan 4" dan "Jan 13" dengan tahunnya; Detail project
  menampilkan Dates "Jan 4 to 13" dengan tahunnya, dan tetap setelah muat ulang.
- **Data:** project JRN baru di Operations.
- **Ponsel (360×780):** tidak

## J-M3 — Mereview task supervisor lewat antrean bersama

- **Role:** Reviewer — Manager (`manager@palemo.test`)
- **Tujuan:** Sebagai manager saya ingin mereview task milik supervisor dari antrean bersama manager supaya
  pekerjaan supervisor juga tersaring.
- **Titik awal:** Beranda › ruang Work › Review queue.
- **Langkah:**
  1. Persiapan: Supervisor memastikan divisi aktif Operations ("Switch division"), membuat task
     "JRN review sup ‹waktu›" untuk dirinya di Tasks dengan "Requires review", lalu "Submit for review"; keluar.
  2. Manager memastikan divisi aktif Operations ("Switch division"), lalu membuka Review queue.
  3. Buka task supervisor dari antrean; bagian "Decision" menyebut "All managers".
  4. "Approve task".
  5. Buka lagi Review queue, lalu tab "Decided" dan buka task itu.
- **Kriteria berhasil:** review hilang dari antrean Waiting dan angka di item Review queue berkurang; task
  tampil di Decided dan berstatus Done.
- **Data:** task JRN baru per run di Operations; Review queue memuat review divisi aktif
  ([0049](../decisions/0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)).
- **Ponsel (360×780):** tidak
