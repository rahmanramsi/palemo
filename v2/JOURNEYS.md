# User journey Palemo v2

## Tujuan dan cara membaca

Dokumen ini adalah katalog user journey Palemo v2 per role, beserta hasil uji otomatis terbaru.
Setiap journey menjelaskan apa yang ingin dicapai user, dari mana ia mulai, langkah yang ia
lakukan, dan apa yang harus terlihat atau tersimpan agar journey dianggap berhasil. Setiap journey
punya uji Playwright `journeys/specs/ID.spec.ts` yang menjalankan langkahnya di aplikasi dan
merekam prosesnya sebagai video.

Setiap entri memakai field berikut:

| Field | Isi |
|---|---|
| **Role** | Akun yang menjalankan journey. |
| **Tujuan** | Kebutuhan user, ditulis sebagai cerita user. |
| **Titik awal** | Layar tempat journey dimulai, selalu dicapai dari beranda. |
| **Langkah** | Langkah bernomor yang dilakukan user. |
| **Kriteria berhasil** | Hal yang harus terlihat atau tersimpan. |
| **Data** | Data seed atau data uji yang dipakai. |
| **Ponsel (360×780)** | `ya` bila journey juga diuji di lebar ponsel. |

Awalan `J-S`, `J-V`, `J-M`, dan `J-A` menandai journey utama staff, supervisor, manager, dan admin.
Awalan `J-N`, `J-K`, `J-W`, dan `J-R` menandai journey lintas fitur: navigasi, KPI, pekerjaan dan
knowledge, serta laporan. ID tidak pernah dipakai ulang, termasuk ID journey yang sudah digabung
(lihat [Journey yang digabung](#journey-yang-digabung)). Laporan PDF (`J-A4`) belum dibangun,
sehingga belum punya journey.

Format heading dan nama field dibaca oleh `journeys/scripts/report.mjs`: role memakai h2 yang diawali
nama role, journey memakai h3 `### ID — Judul`, dan field memakai label tebal di atas. Pertahankan
format ini saat menambah journey.

## Aturan journey

- **Titik awal selalu beranda setelah login.** Login memakai tombol dev **Sign in as…** di halaman
  masuk aplikasi uji (`http://localhost:8098/`). Beranda setiap role: Staff → My work, Supervisor →
  Divisi saya (Operations), Manager → Overview, Admin → Organisasi.
- **Tanpa mengetik URL.** Navigasi hanya lewat sidebar, bottom nav, sheet **More**, tautan, tombol,
  tab **Open pages**, pencarian, dan keyboard. Bila tujuan hanya tercapai dengan mengetik URL,
  lewat kontrol tersembunyi, atau melewati teks yang menyesatkan, itu cacat aplikasi bertingkat high.
  Jangan mengakalinya di skrip uji.
- **Kriteria berhasil** adalah hal yang harus terlihat atau tersimpan. Hal yang tersimpan dicek lagi
  setelah muat ulang atau setelah record dibuka ulang lewat navigasi.
- **Bahasa UI:** akun staff, supervisor, dan manager memakai bahasa browser (Inggris di uji
  otomatis); akun admin menyimpan preferensi Bahasa Indonesia. Nama tombol di katalog ditulis sesuai
  bahasa akun.
- **Data:**
  - Divisi **Operations** (misi 3 "Layanan andal") punya KPI seed dengan penanggung jawab staff atau
    supervisor: "Tiket selesai tepat waktu", "Inspeksi keselamatan dilakukan", "Volume permintaan
    layanan" (hanya dipantau), "Skor kepuasan pelanggan", dan "Laporan audit internal selesai".
  - **Business Development 2027** hanya dibaca atau dipratinjau; impor tidak pernah dikonfirmasi ke
    divisi itu. Journey impor mengimpor ke divisi JRN yang dibuat journey itu sendiri.
  - Record yang dibuat journey diberi awalan **JRN**. `‹waktu›` di nama data uji adalah cap waktu
    saat journey berjalan, agar nama tidak bentrok antar-run.
  - Database uji adalah salinan `palemo_v2_journeys`, yang di-reset sebelum semua journey dijalankan.
    Database dev (`palemo_v2`, API di port 8081) tidak dipakai.
- **Ponsel (360×780):** journey bertanda `ya` juga dijalankan di proyek Playwright `mobile` (tag
  `@mobile`), minimal satu per role.
- **Akun dev:** `staff@palemo.test`, `supervisor@palemo.test`, `manager@palemo.test`,
  `admin@palemo.test`, dan Platform owner (`platform-owner@palemo.test`). Journey yang perlu orang
  kedua dalam role yang sama, user dari divisi lain, atau user yang baru dibuat masuk lewat formulir
  dev **Other email** dengan email user seed atau user JRN.
- **Kriteria lintas akun:** bila tujuan journey melibatkan orang lain, hasilnya diperiksa dari akun
  orang itu, mis. staff melihat KPI yang ditugaskan di My KPIs.
- **Tempo rekaman:** rekaman memakai tempo manusiawi (kursor meluncur, mengetik per karakter, jeda
  membaca). Rinciannya ada di [README journeys](journeys/README.md#tempo-rekaman).

## Shell dan navigasi

### J-N1 — Kembali ke KPI yang sedang diisi lewat Open pages setelah memeriksa antrean review

- **Role:** Supervisor (`w2sup-coordsmoke-1796962515@palemo.test`, supervisor Operations); berlaku
  untuk semua role
- **Tujuan:** Sebagai supervisor saya ingin kembali ke KPI yang sedang saya isi setelah sebentar
  memeriksa antrean review supaya pekerjaan yang setengah jalan tidak perlu dicari ulang.
- **Titik awal:** Beranda (Divisi saya).
- **Langkah:**
  1. Buat objective "JRN objective N1 ‹waktu›" di misi "Layanan andal" dengan satu KPI (baseline 0,
     target 100), lalu buka Detail KPI dari daftar KPI objective.
  2. Buka Review queue dari navigasi utama, lalu buka review teratas.
  3. Kembali ke KPI lewat strip "Open pages" (desktop) atau "More › Open pages" (ponsel).
  4. "Record actual": isi nilai untuk periode yang diusulkan, simpan.
  5. Tutup tab review di "Open pages".
  6. Muat ulang.
- **Kriteria berhasil:** tab KPI membuka Detail KPI yang sama (h1 nama KPI) dengan nav "My division"
  tetap aktif; setelah muat ulang nilai realisasi tampil di baris periodenya di tabel Periods, tab KPI
  masih ada di "Open pages", dan tab review tidak kembali.
- **Data:** objective dan KPI JRN baru di Operations; review pending yang ada. Memakai akun supervisor
  kedua agar tab "Open pages" tidak terdesak journey lain yang memakai `supervisor@palemo.test`.
- **Ponsel (360×780):** ya

### J-N2 — Keluar dari aplikasi di perangkat bersama

- **Role:** Staff (`staff@palemo.test`); berlaku untuk semua role
- **Tujuan:** Sebagai staff saya ingin keluar dari aplikasi di perangkat bersama supaya orang berikutnya
  tidak bisa membuka akun atau data pekerjaan saya.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. Due "This week", buka task pertama dari kartunya.
  2. Menu akun di bawah sidebar (desktop) / "More › Account" (ponsel) › Sign out.
  3. Muat ulang halaman.
  4. Tekan tombol Back browser (tombol Back mouse).
- **Kriteria berhasil:** setelah Sign out tampil "Sign in" dan "You’re signed out."; setelah muat ulang
  dan setelah Back (alamat halaman berubah) tetap tampil halaman masuk dengan "Sign in as…", tanpa
  navigasi aplikasi, tanpa judul "My work", dan tanpa judul task yang tadi dibuka. Penolakan API (401)
  diperiksa dari sisi user: tidak ada data aplikasi yang tampil.
- **Data:** task staff yang sudah ada di Operations (hanya dibaca).
- **Ponsel (360×780):** ya

### J-N3 — Mengubah bahasa dan tema di Pengaturan saya

- **Role:** Staff Operations (`uxf.ar@sub.domain.example`, masuk lewat "Other email"); berlaku untuk
  semua role
- **Tujuan:** Sebagai staff saya ingin memilih bahasa dan tema tampilan sendiri supaya aplikasi nyaman
  dibaca di setiap sesi.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. Menu akun › My settings; periksa Language "English" dan Theme "System".
  2. Language › "Bahasa Indonesia", lalu Tema › "Gelap".
  3. Muat ulang.
  4. Menu akun › Keluar, lalu masuk lagi dengan akun yang sama.
  5. Buka Menu akun › Pengaturan saya.
  6. Kembalikan Tema "Sistem" dan Bahasa "English" (langkah ini selalu dijalankan, juga bila langkah
     sebelumnya gagal).
- **Kriteria berhasil:** setelah memilih bahasa, UI langsung berbahasa Indonesia ("Pengaturan saya",
  "Preferensi"); setelah muat ulang serta setelah keluar dan masuk lagi beranda berjudul "Pekerjaan saya",
  navigasi berbahasa Indonesia, tema gelap aktif, dan Pengaturan saya menampilkan Bahasa "Bahasa
  Indonesia" dan Tema "Gelap"; setelah dikembalikan dan dimuat ulang, Language "English" dan Theme
  "System".
- **Data:** akun staff Operations yang tidak dipakai journey lain, agar perubahan preferensi tidak
  mengubah bahasa UI journey yang berjalan bersamaan.
- **Ponsel (360×780):** tidak

## Staff (termasuk penanggung jawab KPI dan penulis knowledge)

### J-S1 — Melihat pekerjaan terlambat, hari ini, dan minggu ini

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin melihat task saya yang terlambat dan jatuh tempo hari ini paling atas
  supaya saya mengerjakan yang paling mendesak lebih dulu.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. "Create task" tiga kali: "JRN prioritas ‹waktu› kemarin", "… hari ini", dan "… lusa", dengan tenggat
     dipilih di date picker.
  2. Due "Overdue", cari "JRN prioritas ‹waktu›".
  3. Due "Today".
  4. Due "This week".
  5. Due "Overdue", buka task kemarin dari kartunya.
- **Kriteria berhasil:** Overdue hanya berisi task kemarin dengan label "Overdue by 1 day"; Today hanya
  berisi task hari ini; This week berisi task yang tenggatnya jatuh pada Senin–Minggu pekan berjalan
  (ketiganya bila hari ini Selasa–Jumat), urut tenggat terlama dulu; setiap kartu menampilkan
  "Standalone task" dan tenggat yang dipilih; detail task terlambat menampilkan tenggat yang sama dan
  "Overdue by 1 day", dan item nav "My work" tetap aktif.
- **Data:** tiga task JRN baru milik staff; tanggal dihitung dalam zona waktu organisasi (Asia/Jakarta).
- **Ponsel (360×780):** ya

### J-S7 — Membuat task lepas untuk diri sendiri

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mencatat pekerjaan mendadak sebagai task lepas supaya tetap tercatat
  dan muncul di pekerjaan saya.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. "Create task".
  2. Isi judul "JRN task lepas ‹waktu›" dan tenggat hari ini (date picker, bukan input bawaan
     browser).
  3. Simpan.
  4. Buka task dari toast "Open task" atau kartunya.
- **Kriteria berhasil:** kartu task baru tampil di "Today" dengan tenggat hari ini; detail task
  menampilkan judul, penerima tugas "Dev Staff", status "To do"; setelah muat ulang task tetap ada.
- **Data:** task baru berawalan JRN di Operations.
- **Ponsel (360×780):** tidak

### J-S3 — Mencatat waktu dengan timer

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menyalakan dan menghentikan timer pada task supaya waktu kerja saya
  tercatat tanpa menghitung manual.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. Buat atau buka task JRN.
  2. "Start timer".
  3. Pindah ke halaman lain (Projects) dan lihat timer aktif di shell.
  4. Kembali ke task lewat timer/tab.
  5. "Stop timer".
- **Kriteria berhasil:** timer aktif terlihat di shell saat berpindah halaman; setelah Stop, "Time logged"
  berisi satu entri dengan durasi > 0; setelah muat ulang entri tetap ada dan tidak ada timer berjalan.
- **Data:** task JRN milik staff.
- **Ponsel (360×780):** ya

### J-S4 — Mengerjakan checklist

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menambah dan mencentang item checklist supaya kemajuan task terlihat.
- **Titik awal:** Beranda (My work).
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

### J-S6 — Melihat alasan revisi lalu memperbaiki (lintas role)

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
  6. Staff masuk, menemukan task itu di My work (Today) lewat pencarian, dan membukanya.
  7. Membaca alasan revisi dan riwayat review.
- **Kriteria berhasil:** Review queue memuat task itu, dan "Submitted work" menampilkan catatan staff
  serta kedua item checklist berstatus Done; setelah keputusan task hilang dari antrean dan badge Review
  queue berkurang satu; di My work kartu task berlabel "Needs revision"; detail task menampilkan peringatan
  "Revision requested" dengan "JRN perbaiki lampiran", riwayat review "Submission #1 · Revision requested"
  dengan catatan pengajuan dan catatan revisi, serta tombol "Resubmit for review".
- **Data:** task JRN baru.
- **Ponsel (360×780):** tidak

### J-S8 — Menyelesaikan task sampai Done setelah revisi (lintas role)

- **Role:** Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) → Staff → Supervisor →
  Staff
- **Tujuan:** Sebagai staff saya ingin mengajukan ulang task setelah revisi dan melihatnya disetujui supaya
  pekerjaan saya tercatat selesai.
- **Titik awal:** Beranda staff; pergantian akun hanya lewat Sign out + "Sign in as…".
- **Langkah:**
  1. Staff membuat task JRN (tenggat hari ini), "Submit for review" dengan catatan, lalu keluar.
  2. Supervisor membuka task dari Review queue, "Request revision" dengan catatan "JRN lengkapi angka",
     lalu keluar.
  3. Staff menemukan task "Needs revision" di My work, membaca alasannya, lalu "Resubmit for review"
     dengan catatan "JRN angka sudah dilengkapi"; keluar.
  4. Supervisor membuka pengajuan ke-2 dari Review queue dan "Approve task".
  5. Supervisor membuka Review queue lagi, lalu keluar.
  6. Staff masuk; My work › Due "All open", cari judul task.
  7. My work › Due "Done or rejected" dengan judul yang sama, buka task dari kartunya.
  8. Muat ulang.
- **Kriteria berhasil:** setelah pengajuan ulang riwayat review memuat "Submission #2 · In review";
  supervisor melihat catatan pengajuan ulang di "Submitted work", dan setelah disetujui task tidak lagi
  ada di Review queue; My work (All open) menampilkan "No open tasks match …" untuk judul itu; My work (Done or
  rejected) menampilkan tepat satu kartu task itu berstatus "Done"; detail task
  berstatus "Done" tanpa tombol pengajuan, dengan riwayat "Submission #1 · Revision requested" (catatan
  revisi) dan "Submission #2 · Approved" (catatan pengajuan ulang); status dan riwayat tetap setelah muat
  ulang.
- **Data:** task JRN baru.
- **Ponsel (360×780):** tidak

### J-S9 — Melihat kontribusi KPI saya di objective divisi (baca saja)

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin melihat objective dan KPI divisi saya supaya saya memahami
  kontribusi KPI saya terhadap target divisi.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. Sidebar › My division; bila halaman membuka divisi lain (staff anggota lebih dari satu divisi), pilih
     Operations lewat "Switch division".
  2. Di misi "Layanan andal", temukan objective "Menjaga layanan operasional tepat waktu" dan bukalah.
  3. Lihat KPI "Tiket selesai tepat waktu" di daftar KPI objective.
  4. Buka menu aksi KPI itu, lalu tutup.
  5. Buka KPI itu, lalu kembali ke objective lewat breadcrumb.
- **Kriteria berhasil:** halaman divisi menandai objective dengan "View only"; baris objective menampilkan
  capaian (%) dan status risiko; di objective, KPI saya tampil dengan Person in charge "Dev Staff", bobot,
  dan capaian (%), di samping KPI milik orang lain; tidak ada kontrol "Create objective", "Edit objective",
  "Delete objective", "Add KPI", "Edit KPI", "Delete KPI", "Edit vision and mission", atau "Import from
  Excel" di divisi, objective, maupun Detail KPI; KPI milik orang lain tidak punya menu aksi atau "Record
  actual"; menu aksi KPI saya hanya berisi "Record actual" dan "Link knowledge".
- **Data:** objective dan KPI seed Operations 2026 (hanya dibaca).
- **Ponsel (360×780):** tidak

### J-K3 — Penanggung jawab mengisi realisasi KPI dan melihat riwayatnya

- **Role:** Penanggung jawab KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penanggung jawab KPI saya ingin menemukan KPI saya dari beranda dan mengisi realisasi periode ini
  supaya capaian KPI divisi terbarui.
- **Titik awal:** Beranda (My work › "KPIs to update" atau "My KPIs 2026").
- **Langkah:**
  1. Temukan "Tiket selesai tepat waktu" di My KPIs.
  2. "Record actual", isi nilai periode terbuka (mis. 91) dan simpan.
  3. Buka nama KPI (Detail KPI).
  4. Lihat tabel periode/grafik dan Activity.
- **Kriteria berhasil:** toast sukses; Detail KPI menampilkan nilai baru di periode itu dan "Last actual"
  sesuai periode; Activity mencatat realisasi ("Actual saved"); setelah muat ulang nilai tetap; item nav tetap "My work".
- **Data:** KPI seed Operations dengan penanggung jawab staff.
- **Ponsel (360×780):** ya

### J-K8 — PIC memperbaiki realisasi KPI yang salah diisi

- **Role:** Supervisor (`supervisor@palemo.test`, menyiapkan KPI) → Penanggung jawab KPI — Staff
  (`staff@palemo.test`)
- **Tujuan:** Sebagai penanggung jawab KPI saya ingin memperbaiki realisasi yang salah saya isi supaya
  capaian KPI divisi memakai angka yang benar.
- **Titik awal:** Beranda supervisor (Divisi saya), lalu beranda staff (My work › My KPIs).
- **Langkah:**
  1. Supervisor membuat objective "JRN objective K8 ‹waktu›" di misi "Layanan andal" dan menambah KPI
     bulanan (unit %, baseline 0, target 100) dengan Person in charge "Dev Staff"; keluar.
  2. Staff: My KPIs › "Record actual" KPI itu, periode berjalan, nilai salah 60.
  3. Buka KPI dari My KPIs (Detail KPI).
  4. Tabel Periods › "Edit actual" periode itu, ganti menjadi 85 dengan catatan "JRN koreksi salah
     ketik", simpan.
  5. Muat ulang, lihat Activity.
- **Kriteria berhasil:** setelah Record actual My KPIs menampilkan 60%; dialog Edit actual terisi 60;
  setelah simpan dan setelah muat ulang periode itu bernilai 85%; Activity mencatat "Actual changed" oleh
  "Dev Staff" untuk periode itu dengan "60 → 85".
- **Data:** objective dan KPI JRN baru; KPI seed tidak diubah.
- **Ponsel (360×780):** tidak

### J-W1 — Membaca SOP warisan KPI dari task dan menautkan SOP lain

- **Role:** Supervisor (`supervisor@palemo.test`, menyiapkan KPI dan task) → Staff (`staff@palemo.test`)
  → Supervisor
- **Tujuan:** Sebagai staff saya ingin membaca SOP yang berlaku untuk task KPI saya langsung dari task, dan
  menautkan SOP tambahan, supaya saya dan reviewer memakai standar yang sama.
- **Titik awal:** Beranda supervisor (Divisi saya), lalu beranda staff (My work).
- **Langkah:**
  1. Supervisor membuat objective JRN di misi "Layanan andal" dan KPI dengan Person in charge "Dev Staff".
  2. Detail KPI › Knowledge › "Link knowledge": tautkan SOP "E2EB SOP sz5e".
  3. Detail KPI › Tasks › "Create task" untuk "Dev Staff" dengan tenggat hari ini; keluar.
  4. Staff mencari task itu di My work dan membukanya.
  5. Standards › buka SOP warisan dan baca.
  6. Kembali ke task lewat My work; Standards › "Link knowledge", cari "SOP", tautkan "E2EB SOP odit A".
  7. Muat ulang; keluar.
  8. Supervisor membuka task yang sama dari objective › KPI › Tasks.
- **Kriteria berhasil:** setelah supervisor keluar, toast pembuatan task miliknya tidak lagi tampil di halaman
  masuk maupun di sesi staff; kartu task di My work menampilkan KPI asalnya; Standards menampilkan SOP warisan
  dengan label "From KPI", jenis SOP, dan tanpa tombol Unlink; tampilan baca SOP menampilkan judul dan isi
  teks di kolom baca tanpa memuat editor, dan grup "Used in" menampilkan KPI itu; pencarian "Link knowledge" hanya
  menawarkan dokumen divisi Operations dan tidak menawarkan SOP warisan sekali lagi; SOP tambahan tampil di
  Standards tanpa label "From KPI", dan kedua SOP tetap ada setelah muat ulang serta terlihat oleh
  supervisor.
- **Data:** objective, KPI, dan task JRN baru; SOP seed Operations "E2EB SOP sz5e" dan "E2EB SOP odit A".
  Dokumen yang sudah dipublikasikan terlihat menurut divisi pemilik, penulis, dan berbagi; seed tidak punya
  knowledge di divisi lain. Batas visibilitas dari arah sebaliknya diuji J-W8, dan draf privat diuji
  J-W9.
- **Ponsel (360×780):** ya

### J-W2 — Menerbitkan SOP tertaut KPI dan memperbaruinya untuk tim

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin menerbitkan SOP baru dan menautkannya ke KPI supaya tim
  yang mengerjakan KPI itu membaca versi terbaru.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › SOP; ubah judul menjadi "JRN SOP ‹waktu›", ketik "JRN langkah pertama" di kanvas
     Wordcraft, tutup editor; "Share" › "Publish".
  2. "More actions" › "Link to work" › KPI "Tiket selesai tepat waktu · Menjaga layanan operasional tepat
     waktu 2026".
  3. "Edit", tambah paragraf "JRN langkah kedua", tutup editor.
  4. Keluar.
  5. Supervisor: Divisi saya › objective "Menjaga layanan operasional tepat waktu" › KPI "Tiket selesai
     tepat waktu".
  6. Detail KPI › Tasks › "Create task" (judul JRN), buka task, buka SOP dari Standards.
  7. Muat ulang.
- **Kriteria berhasil:** detail dokumen menampilkan jenis SOP dan divisi Operations, toast "Published",
  dan status berbagi "Division Operations"; grup "Used in" menampilkan KPI itu; supervisor melihat SOP di
  bagian Knowledge Detail KPI dan di Standards task KPI dengan label "From KPI"; tampilan baca supervisor
  menampilkan "JRN langkah pertama" dan "JRN langkah kedua" tanpa memuat editor, dan Version history
  menandai Version 2 sebagai "Current" dari 2 versi; isi, versi, dan tautan KPI tetap setelah muat ulang.
- **Data:** knowledge JRN baru; KPI seed Operations "Tiket selesai tepat waktu" (setiap run menambah satu
  tautan knowledge dan satu task JRN tanpa penerima dan tanpa tenggat).
- **Ponsel (360×780):** tidak

### J-W6 — Membuka riwayat versi dokumen, membaca versi 1, dan memulihkannya

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`); juga Supervisor (role lain yang boleh menulis
  knowledge).
- **Tujuan:** Sebagai penulis knowledge saya ingin melihat versi lama dokumen dan memulihkannya supaya
  perubahan yang keliru bisa dibatalkan tanpa kehilangan riwayat.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; tanpa klik, ketik "JRN teks satu"; ubah judul menjadi "JRN versi
     ‹waktu›"; tutup editor.
  2. Buka dokumen dari "Recently opened" › "Edit"; ganti isi menjadi "JRN teks dua"; tutup editor.
  3. "More actions" › "Version history": buka "Version 1".
  4. Baca tampilan versi 1.
  5. "Restore version 1" dan konfirmasi.
  6. Muat ulang; buka "Version history".
  7. "More actions" › "Delete document" dan konfirmasi.
- **Kriteria berhasil:** fokus berada di isi dokumen saat editor terbuka, dan teks yang diketik tanpa
  klik tersimpan (status "Saved"); setelah ditutup, dokumen tampil di "Recently opened"; setelah sesi
  kedua, tampilan baca hanya menampilkan "JRN teks dua"; riwayat berisi 2 versi (Version 2 "Current");
  tampilan versi 1 menampilkan "JRN teks satu" tanpa "JRN teks dua" dan link "Back to current version";
  setelah pulihkan, toast "Version 1 restored"; setelah muat ulang, detail menampilkan "JRN teks satu"
  tanpa banner versi lama, dan riwayat berisi 3 versi (Version 3 "Current", "Restored from version 1";
  Version 2; Version 1); setelah dihapus, dokumen tidak ada di daftar Knowledge.
- **Data:** knowledge baru JRN (dihapus di langkah 7).
- **Ponsel (360×780):** ya

### J-W5 — Mencari SOP dan mengunduh dokumennya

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
- **Kriteria berhasil:** hasil tersaring sesuai kata kunci dan jenis; tampilan baca terbuka tanpa memuat
  editor; unduhan berupa file `.docx` berukuran > 0.
- **Data:** knowledge SOP JRN baru.
- **Ponsel (360×780):** tidak

### J-W9 — Staff membuat dokumen baru, menyimpannya sebagai draf, lalu membagikannya ke divisi

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) →
  Staff → Supervisor
- **Tujuan:** Sebagai penulis knowledge saya ingin menulis dokumen sebagai draf yang hanya saya lihat,
  lalu membagikannya ke divisi saat siap.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; tanpa klik, ketik "JRN catatan serah terima shift"; ubah judul.
  2. Tutup editor; filter Show = "My drafts".
  3. Buka draf; keluar.
  4. Supervisor: Knowledge › cari judul draf; keluar.
  5. Staff: Knowledge › Show = "My drafts" › buka draf › "Share" › "Publish".
  6. Knowledge › Show = "My drafts" › cari judulnya; keluar.
  7. Supervisor: Knowledge › cari judulnya › buka.
- **Kriteria berhasil:** editor terbuka layar penuh dengan "Share" dan "More actions" terlihat (di ponsel
  "Share" tetap tombol terlihat); teks yang diketik tanpa klik tersimpan; setelah ditutup, dokumen tampil
  di "Recently opened" dan di filter My drafts dengan badge "Draft"; tampilan baca menampilkan isi dan
  status "Draft · Only you"; supervisor tidak menemukan draf ("No results for …"); setelah publikasi,
  status berbagi "Division Operations" tanpa "Draft · Only you", dan My drafts tidak lagi memuatnya;
  supervisor menemukan dokumen dan membacanya tanpa memuat editor, dengan baris meta "Updated … by Dev
  Staff".
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** ya

### J-W10 — Menautkan task dari dalam editor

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
  5. Tutup editor; buka dokumen dari "Recently opened".
  6. Muat ulang; klik tautan "JRN rujukan pekerjaan".
- **Kriteria berhasil:** dialog menampilkan teks pilihan; toast "Linked to ‹task›"; tooltip menyebut bahwa
  menghapus tautan dari teks tidak menghapusnya dari "Used in"; "Used in" memuat task; teks yang dipilih
  menjadi tautan di tampilan baca tanpa `target="_blank"`; klik membuka halaman task di aplikasi.
- **Data:** task JRN dan knowledge JRN baru.
- **Ponsel (360×780):** tidak

### J-W11 — Reviewer berkomentar di Wordcraft, penulis melihatnya di Palemo

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Reviewer — Supervisor
  (`supervisor@palemo.test`) → Staff
- **Tujuan:** Sebagai penulis knowledge saya ingin tahu dokumen mana yang punya komentar terbuka dan
  membacanya tanpa membuka editor.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; judul dan isi; tutup editor; "Share" › "Publish"; keluar.
  2. Supervisor: Knowledge › cari judul › "Edit"; pilih baris pertama; `Ctrl+Alt+M` (New Comment); ketik
     komentar; Tab, Enter.
  3. "More actions" › "Comments" › klik komentar; tutup editor; keluar.
  4. Staff: Knowledge › filter Comments = "Has open comments".
  5. Buka dokumen › "More actions" › "Comments".
  6. Muat ulang.
- **Kriteria berhasil:** sheet Comments di editor memuat komentar dan klik menutup sheet; daftar dengan
  filter memuat dokumen dengan badge "1 comment"; meta detail menampilkan "1 comment"; sheet Comments
  menampilkan teks komentar, nama "Dev Supervisor", dan teks yang dikomentari; badge tetap setelah muat
  ulang.
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** tidak

### J-W12 — Draf tampil dengan watermark, file tersimpan tanpa watermark

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin draf jelas bertanda DRAFT di editor dan PDF, tanpa
  tanda itu ikut tersimpan atau terbit.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; judul dan isi.
  2. "More actions" › "Export PDF".
  3. "More actions" › "Download DOCX".
  4. "Share" › "Publish" dari editor.
  5. Tutup editor; muat ulang detail; "More actions" › "Download DOCX".
- **Kriteria berhasil:** editor draf menampilkan watermark diagonal "DRAFT" (screenshot langkah 1) dan
  PDF memuatnya; DOCX draf dan DOCX terbit tidak memuat bentuk `PowerPlusWaterMarkObject`; DOCX draf
  memuat isi; setelah publikasi badge Draft dan watermark hilang dari editor.
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** tidak

## Supervisor (termasuk reviewer)

### J-K1 — Mengubah visi, menambah misi, membuat objective tahun depan

- **Role:** Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin memperbarui visi dan misi divisi lalu membuat objective tahun
  depan di misi baru supaya rencana tahunan divisi siap.
- **Titik awal:** Beranda (Divisi saya › Operations).
- **Langkah:**
  1. Di blok visi dan misi header: "Edit vision" (tambahkan " JRN", simpan), lalu "Add mission"
     "JRN misi ‹waktu›". Header tidak punya tombol "Edit vision and mission" (ada di ⋯).
  2. Ganti filter Year ke 2027.
  3. "Create objective" di misi baru: judul "JRN objective ‹waktu›".
  4. Muat ulang.
- **Kriteria berhasil:** misi baru tampil bernomor di header; objective tampil di grup misi baru pada tahun
  2027; setelah muat ulang semuanya tetap.
- **Data:** Operations (visi/misi diubah di DB salinan).
- **Ponsel (360×780):** tidak

### J-V0 — Menambah KPI dengan PIC lalu PIC mengisi realisasinya

- **Role:** Supervisor (`supervisor@palemo.test`) dan PIC KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai supervisor saya ingin menambah KPI dengan target dan penanggung jawab ke objective
  supaya PIC tahu harus mengisi apa dan capaian objective bisa diukur.
- **Titik awal:** Beranda (Divisi saya).
- **Langkah:**
  1. "Create objective" "JRN objective V0 ‹waktu›" di misi "Layanan andal".
  2. "Add KPI": nama, definisi, satuan %, baseline 0, target 100, frekuensi bulanan, PIC Dev Staff;
     simpan.
  3. Muat ulang objective.
  4. Keluar; masuk sebagai staff. Di My work › My KPIs 2026, temukan KPI baru.
  5. "Record actual" untuk periode berjalan dengan nilai 60, simpan, muat ulang.
  6. Keluar; masuk sebagai supervisor dan buka objective dari beranda.
- **Kriteria berhasil:** setelah muat ulang KPI tampil di objective dengan PIC Dev Staff dan target 100,
  dan objective menampilkan "Measured 0 of 1 KPI"; KPI tampil di My KPIs staff dengan "Not measured
  yet" sebelum diisi dan tanpa label itu setelah diisi; objective kemudian menampilkan "Measured 1 of 1
  KPI", capaian berupa persentase, dan nilai 60 di baris KPI.
- **Data:** objective dan KPI JRN baru di Operations.
- **Ponsel (360×780):** tidak

### J-V0b — Memperbarui nilai periode KPI dan melihat capaian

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

### J-K5 — Menandai KPI "hanya dipantau"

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

### J-K6 — "KPIs to update": isi realisasi yang jatuh tempo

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

### J-V2 — Memutuskan review yang paling lama menunggu: setujui dan minta revisi

- **Role:** Reviewer — Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai reviewer saya ingin memutuskan dulu review yang paling lama menunggu supaya tidak
  ada pekerjaan staff yang tertahan.
- **Titik awal:** Beranda › Review queue (badge di navigasi).
- **Langkah:**
  1. Buka Review queue, atur "Rows per page" ke 50.
  2. Buka baris teratas; baca konteks (Submitted by, PIC, Part of, Submitted work dengan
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

### J-V3 — Memindahkan task dari anggota yang padat ke anggota lain lewat Workload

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

### J-V4 — Menindaklanjuti KPI berisiko yang belum diisi dengan task untuk PIC-nya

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

### J-V5 — Menetapkan anggota dan reviewer project lalu review masuk ke reviewer yang ditunjuk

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

### J-V6 — Menugaskan task ke anggota tim dan anggota menemukannya di My work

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
  menemukan kartu task berstatus "To do" dengan "Due ‹tanggal›" yang sama dan asal "Standalone task";
  detail task menampilkan penerima Dev Staff, tenggat yang sama, dan aksi untuk mulai mengerjakan.
- **Data:** task JRN baru di Operations.
- **Ponsel (360×780):** ya

### J-V7 — Menolak task dengan alasan dan staff melihat akibatnya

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

### J-W3 — Membatalkan project dengan alasan dan semua pihak melihatnya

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

### J-W7 — Menyelesaikan project dan melihatnya di Project durations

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

### J-W8 — Supervisor menulis knowledge untuk divisinya; divisi lain tidak melihatnya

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

### J-T1 — Menugaskan task ke dua PIC dengan reviewer khusus sampai disetujui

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
  6. Review queue lagi; Show "Decided" › buka review task itu › "Open task"; muat ulang.
- **Kriteria berhasil:** setelah muat ulang task menampilkan "PIC" dengan Dev Staff dan W2 Smoke Staff,
  Reviewer hanya W2 Smoke Sup (bukan reviewer bawaan "Dev Supervisor, W2 Smoke Sup") dengan sumber "Set on this task"; kedua PIC menemukan kartu task berstatus "To do"
  di My work; dialog pengajuan menampilkan "Reviewer W2 Smoke Sup · Set on this task"; review muncul di
  antrean W2 Smoke Sup dengan catatan pengajuan; setelah disetujui review hilang dari antrean dan task
  berstatus Done dengan kedua PIC tetap tercatat.
- **Data:** task lepas JRN baru di Operations; staff seed W2 Smoke Staff dan supervisor seed W2 Smoke Sup di
  Operations. Supervisor hanya bisa memilih reviewer dari divisinya, jadi Dev Manager tidak tersedia.
- **Ponsel (360×780):** tidak

### J-T2 — Memindahkan task project di Board sampai Done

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

## Manager

### J-M1 — Membandingkan divisi dan menelusuri risiko sampai KPI penyebab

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

### J-M6 — Membandingkan peringkat divisi antartahun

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

### J-R1 — Menindaklanjuti task terlambat sebuah divisi

- **Role:** Manager (`manager@palemo.test`); Staff membuat task, Supervisor menerimanya
- **Tujuan:** Sebagai manager saya ingin menemukan task terlambat sebuah divisi dan menindaklanjutinya
  (mengubah tenggat dan penerima tugas) supaya pekerjaan yang macet bergerak lagi.
- **Titik awal:** Beranda (Overview).
- **Langkah:**
  1. Staff membuat task lepas "JRN terlambat ‹waktu›" di Operations dengan tenggat sehari sebelum task
     terlambat tertuanya, lalu keluar.
  2. Manager membuka Ringkasan Operations dan mencatat jumlah Overdue tasks.
  3. Klik jumlah itu (daftar Overdue tasks).
  4. Buka task paling atas (paling terlambat).
  5. More actions › Edit PIC and dates: PIC Dev Staff diganti Dev Supervisor, tenggat hari ini + 7 hari; simpan.
  6. Muat ulang, baca Activity.
  7. Kembali ke Overdue tasks, lalu ke Ringkasan Operations.
  8. Manager keluar; Supervisor membuka My work (Due: All open) dan mencari task itu.
- **Kriteria berhasil:** daftar berisi hanya task dengan tenggat sebelum hari ini, terlama dulu, dan task JRN
  ada di atas; setelah disimpan dan dimuat ulang task menampilkan tenggat baru tanpa label terlambat dan
  penerima Dev Supervisor; Activity mencatat perubahan PIC dan Due date oleh Dev Manager; task hilang
  dari Overdue tasks dan jumlah di Ringkasan berkurang 1; Supervisor melihat task di My work dengan tenggat
  baru.
- **Data:** Operations; task JRN baru per run.
- **Ponsel (360×780):** ya

### J-R2 — Membuat task tindak lanjut untuk KPI berisiko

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
  4. Manager keluar; penanggung jawab masuk, buka My work (Due: All open) dan cari task itu.
  5. Buka task, lalu ikuti tautan "Part of" ke KPI.
- **Kriteria berhasil:** Detail KPI menampilkan risiko dan penanggung jawab yang sama dengan daftar; task
  tampil di bagian Tasks KPI dengan penerima dan tenggat, tetap setelah muat ulang; penerima melihat task di
  My work dengan asal KPI dan tenggat yang benar; "Part of" membuka KPI berisiko itu.
- **Data:** KPI berisiko Operations (bukan record JRN); task JRN baru per run.
- **Ponsel (360×780):** tidak

### J-K2 — Mengimpor objective dan KPI divisi dari Excel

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

### J-K9 — Merevisi target KPI massal lewat ekspor dan impor Excel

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

### J-M2 — Membuat project dari template dengan tanggal yang benar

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

### J-M5 — Membuat template project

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

### J-M3 — Mereview task supervisor lewat antrean bersama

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

### J-M4 — Durasi project selesai per tipe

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
  7. Ubah "Completed to" ke kemarin.
  8. "Clear filters".
- **Kriteria berhasil:** baris tipe JRN: Projects 2, rata-rata 15, median 15, "10 to 20", rencana 15, On time
  "1 of 2"; dengan Division = Operations: Projects 1, 10/10, "10", rencana 12, "1 of 1", tetap setelah muat
  ulang; rentang tanpa project menampilkan "No results for these filters" dengan "Clear filters"; setelah
  Clear filters tabel semua tipe kembali dan tipe JRN tampil satu baris.
- **Data:** dua project JRN baru per run (tanggal selesai = hari journey berjalan, sehingga penyempitan
  memakai filter Division, bukan rentang tanggal); divisi JRN baru per run.
- **Ponsel (360×780):** tidak

## Admin

### J-W4 — Mengatur masa retensi log audit dan zona waktu organisasi

- **Role:** Admin (`admin@palemo.test`, UI Bahasa Indonesia)
- **Tujuan:** Sebagai admin saya ingin mengatur masa simpan log audit dan zona waktu organisasi sesuai
  kebijakan supaya data audit disimpan selama yang diwajibkan dan tanggal serta waktu tampil benar.
- **Titik awal:** Beranda (Organisasi) › Pengaturan.
- **Langkah:**
  1. Organisasi › Pengaturan › Masa retensi log audit › "Ubah": perpendek satu hari, "Simpan masa
     retensi", baca peringatan "Hapus event audit yang lebih lama dari ‹n› hari?", konfirmasi "Hapus
     event lama".
  2. Zona waktu › "Ubah": pilih "WITA (UTC+8), Indonesia Tengah" (atau WIB bila zona saat ini sudah
     WITA), "Simpan zona waktu", baca peringatan, konfirmasi.
  3. Muat ulang.
  4. Log audit › filter Tipe entitas "Organisasi": buka dua event "Pengaturan organisasi diubah"
     terbaru.
  5. Kembalikan zona waktu dan masa retensi ke nilai semula, muat ulang.
  6. Log audit: buka lagi event perubahan retensi dari langkah 1.
- **Kriteria berhasil:**
  - Dialog konfirmasi menyebut dampaknya: event lama dihapus dan tidak bisa diurungkan; tanggal hari
    ini, tenggat, tampilan mingguan, dan risiko mengikuti zona baru untuk semua orang.
  - Masa retensi dan zona waktu baru tetap tampil setelah muat ulang.
  - Log audit mencatat kedua perubahan oleh Dev Admin dengan nilai sebelum dan sesudah (zona waktu
    lama → baru; retensi ‹n› → ‹n−1›).
  - Waktu event di detail Log audit tampil dalam zona organisasi: berakhiran WITA selama zona WITA,
    lalu event yang sama tampil dengan WIB dan jam satu jam lebih awal setelah zona dikembalikan.
  - Setelah langkah 5 kedua pengaturan kembali ke nilai semula dan tetap setelah muat ulang.
- **Data:** organisasi Palemo Dev (DB salinan). Zona WITA dipilih karena tanggal kalendernya sama
  dengan WIB kecuali pukul 00.00–01.00 WITA, sehingga journey lain yang berjalan bersamaan tidak
  melihat pergantian "hari ini". Karena itu batas "hari ini" tidak bisa diamati langsung; journey
  memeriksa waktu event Log audit yang dirender dalam zona organisasi. Bila langkah di antara 2 dan 4
  gagal, spec tetap menjalankan langkah 5 untuk mengembalikan pengaturan.
- **Ponsel (360×780):** tidak

### J-A1 — Menyiapkan divisi: tim, anggota, supervisor

- **Role:** Admin (`admin@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin membuat divisi, menetapkan supervisor, membuat tim, dan menambah
  anggota supaya divisi siap dipakai.
- **Titik awal:** Beranda (Organisasi).
- **Langkah:**
  1. "Buat divisi" "JRN divisi ‹waktu›".
  2. Buka divisi › "Ubah supervisor": Dev Supervisor.
  3. Tim › buat tim "JRN tim", tambah anggota Dev Staff.
  4. Anggota divisi.
- **Kriteria berhasil:** divisi tampil di daftar Organisasi; header menampilkan supervisor; tim berisi
  Dev Staff; Anggota menampilkan Dev Staff dengan tim; tetap setelah muat ulang.
- **Data:** divisi JRN baru (diarsipkan di J-A5 atau dibiarkan; DB salinan).
- **Ponsel (360×780):** tidak

### J-A2 — Mengubah role user dan memastikan aksesnya ikut berubah

- **Role:** Admin (`admin@palemo.test`), lalu user baru itu sendiri
- **Tujuan:** Sebagai admin saya ingin mengubah role user supaya aksesnya sesuai tugas barunya, dan
  perubahan itu tercatat.
- **Titik awal:** Beranda › User.
- **Langkah:**
  1. "Tambah user" `jrn-a2-‹waktu›-‹proyek›@palemo.test`, nama "JRN user A2 ‹waktu›", role Staff.
  2. Cari user itu › menu baris › "Ubah role": Supervisor; baca bahwa user akan dikeluarkan dari semua
     perangkat; "Simpan role".
  3. Muat ulang.
  4. Menu baris user itu › "Aktivitas": Log audit terfilter ke user itu › detail event "User diubah"
     terbaru.
  5. Admin keluar; user baru masuk lewat "Other email".
- **Kriteria berhasil:**
  - User tampil dengan role Supervisor setelah muat ulang.
  - Log audit yang dibuka dari "Aktivitas" menampilkan filter User dengan nama user itu, dan mencatat
    event "User diubah" oleh Dev Admin dengan Role sebelum `staff` dan sesudah `supervisor`.
  - User baru masuk ke beranda Supervisor "My division" dan melihat menu khusus supervisor (Overview,
    Workload), juga setelah muat ulang; menu akun menulis role "Supervisor".
- **Data:** user JRN baru per run dan per proyek. Daftar Log audit tetap tidak menampilkan nama atau email
  user target (data pribadi); "Aktivitas" memfilter event tentang dan oleh user itu di backend (keputusan D-24).
- **Ponsel (360×780):** ya

### J-A6 — Menyiapkan karyawan baru sampai siap ditugasi

- **Role:** Admin (`admin@palemo.test`), user baru, lalu Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin menambah karyawan baru dan menempatkannya di tim divisi supaya
  ia bisa langsung masuk dan ditugasi oleh supervisor divisinya.
- **Titik awal:** Beranda › User.
- **Langkah:**
  1. "Tambah user" `jrn-a6-‹waktu›-‹proyek›@palemo.test`, nama "JRN user A6 ‹waktu›", role Staff.
  2. Organisasi › Operations › Tim › "Ops Team": tambahkan user itu di Anggota, "Simpan tim".
  3. Anggota Operations, muat ulang.
  4. Admin keluar; user baru masuk lewat "Other email", buka My division, lalu keluar.
  5. Supervisor masuk › My work › "Create task": judul JRN, PIC = user baru saja, buat.
  6. Muat ulang task.
- **Kriteria berhasil:**
  - Anggota Operations menampilkan user baru dengan tim "Ops Team" dan role Staff setelah muat ulang.
  - User baru masuk ke berandanya (My work), dan My division menampilkan Operations.
  - User baru muncul sebagai pilihan PIC bagi supervisor Operations; task terbuka dengan PIC
    user baru, juga setelah muat ulang.
- **Data:** user JRN baru per run; tim seed "Ops Team" di Operations (anggota JRN bertambah per run);
  task lepas JRN di Operations.
- **Ponsel (360×780):** tidak

### J-A7 — Menonaktifkan user yang keluar dari organisasi

- **Role:** Admin (`admin@palemo.test`), dan user JRN yang dinonaktifkan
- **Tujuan:** Sebagai admin saya ingin mengeluarkan user dari semua perangkat dan menonaktifkannya
  supaya orang yang sudah keluar tidak bisa lagi masuk ke Palemo.
- **Titik awal:** Beranda › User.
- **Langkah:**
  1. "Tambah user" `jrn-a7-‹waktu›-‹proyek›@palemo.test` (Staff); admin keluar.
  2. User JRN masuk sekali lewat "Other email", lalu keluar.
  3. Admin masuk › User › cari user › menu baris › "Keluarkan user dari semua perangkat", konfirmasi.
  4. Menu baris › "Nonaktifkan user", baca dampaknya, konfirmasi.
  5. Muat ulang.
  6. Menu baris user itu › "Aktivitas".
  7. Admin keluar; masukkan email user JRN di "Other email".
- **Kriteria berhasil:**
  - Dialog nonaktifkan menyebut bahwa user dikeluarkan dan tidak bisa masuk sampai diaktifkan lagi.
  - Setelah muat ulang user tampil "Nonaktif" dan menu barisnya menawarkan "Aktifkan user".
  - Log audit yang dibuka dari "Aktivitas" menampilkan filter User dengan nama user itu, dan mencatat
    "User diubah" oleh Dev Admin dengan Status sebelum Aktif dan sesudah Nonaktif, serta event "Sesi
    diakhiri" oleh Dev Admin.
  - Masuk dengan email user itu ditolak dengan pesan "Masukkan email user yang aktif"; halaman masuk
    tetap tampil tanpa navigasi aplikasi.
- **Data:** user JRN baru per run. Uji memakai satu browser, jadi sesi user sudah berakhir saat ia
  keluar di langkah 2; pencabutan sesi yang masih terbuka di perangkat lain tidak diamati langsung.
- **Ponsel (360×780):** tidak

### J-A3 — Menelusuri jejak perubahan di Log audit

- **Role:** Admin (`admin@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin menemukan siapa mengubah apa dan kapan supaya perubahan bisa
  dipertanggungjawabkan.
- **Titik awal:** Beranda › Log audit.
- **Langkah:**
  1. Buka Log audit.
  2. Filter jenis entitas (mis. divisi/user) dan pelaku.
  3. Buka detail event.
  4. "Semua event entitas ini".
- **Kriteria berhasil:** daftar tersaring langsung (tanpa tombol Terapkan); detail event menampilkan pelaku,
  waktu, entitas, sebelum/sesudah tanpa data sensitif; filter entitas menampilkan event entitas yang sama.
- **Data:** event audit yang ada (termasuk dari journey JRN bila dijalankan sesudahnya).
- **Ponsel (360×780):** ya

### J-A5 — Mengarsipkan dan memulihkan divisi

- **Role:** Admin (`admin@palemo.test`)
- **Tujuan:** Sebagai admin saya ingin mengarsipkan divisi yang tidak dipakai dan memulihkannya bila perlu
  supaya daftar tetap bersih tanpa kehilangan data.
- **Titik awal:** Beranda (Organisasi).
- **Langkah:**
  1. Buat divisi "JRN arsip ‹waktu›" (atau pakai dari J-A1).
  2. Aksi baris › "Arsipkan", baca dampak, konfirmasi.
  3. Filter Status "Diarsipkan", buka divisi (baca saja).
  4. "Pulihkan".
- **Kriteria berhasil:** setelah arsip divisi hilang dari filter Aktif dan tampil di Diarsipkan dengan
  status "Diarsipkan", tanpa aksi ubah; setelah Pulihkan kembali di Aktif; tetap setelah muat ulang.
- **Data:** divisi JRN baru (bukan Operations/BD).
- **Ponsel (360×780):** tidak

### J-A8 — Mengatur integrasi Ecopa sebagai pemilik platform

- **Role:** Platform owner (`platform-owner@palemo.test`, Admin · Platform admin, UI Inggris)
- **Tujuan:** Sebagai pemilik platform saya ingin mengatur integrasi Ecopa supaya karyawan bisa masuk
  lewat Ecopa dan akun mereka tersinkron.
- **Titik awal:** Beranda (Organization) › sidebar Installation.
- **Langkah:**
  1. Sidebar Installation › "Ecopa integration" › Configuration: baca status integrasi.
  2. Bila API token berstatus "Set", hapus dulu agar mulai dari "Not set".
  3. API token › "Edit": isi token uji `JRN-fake-token-‹waktu›`, "Save token".
  4. Muat ulang; buka Account sync.
  5. Configuration › "Delete API token", baca dampaknya, konfirmasi; muat ulang.
- **Kriteria berhasil:**
  - Status menampilkan Integration, Registration, dan Webhook URL.
  - Setelah disimpan API token berstatus "Set" dan nilainya tidak pernah tampil lagi, juga setelah muat
    ulang.
  - Account sync menampilkan "Sync accounts now" yang aktif dan jadwal "Daily", tanpa alasan "sync
    tidak tersedia".
  - Setelah dihapus token kembali "Not set" setelah muat ulang.
- **Data:** konfigurasi Ecopa salinan uji. Menyimpan token hanya mengenkripsi dan menyimpannya, tanpa
  memanggil Ecopa; spec selalu menghapus token uji di akhir. "Sync accounts now" tidak ditekan karena
  akan memanggil Ecopa.
- **Belum teruji:** layar "Set up organization" (`/onboarding/workspace`). Menurut rencana web, layar
  itu hanya untuk pemilik organisasi Ecopa yang masuk pertama kali lewat SSO Ecopa, saat organisasinya
  belum ada di Palemo; platform owner memang tidak punya tautan ke sana. Lingkungan uji tidak punya
  IdP Ecopa, sehingga alur masuk pertama kali itu belum bisa direkam.
- **Ponsel (360×780):** tidak

## Journey yang digabung

Journey berikut tidak lagi punya spec atau entri sendiri. Isinya sudah tercakup di journey tujuan,
dan ID-nya tidak dipakai ulang.

| ID lama | Judul lama | Digabung ke |
|---|---|---|
| J-S2 | Membuka task dengan checklist, standar, dan riwayat | J-W1 |
| J-S5 | Mengajukan review | J-S6 |
| J-V1 | Antrean review dengan konteks | J-V2 |
| J-K4 | Menelusuri risiko sampai KPI penyebab dan trennya | J-M1 |
| J-K7 | Mengekspor Excel KPI divisi dan mengunduh template | J-K2 |

## Cara menjalankan uji dan rekaman

Langkah lengkap, variabel lingkungan, dan lokasi output ada di [README journeys](journeys/README.md).
Ringkasnya:

1. Reset database uji dengan `journeys/scripts/reset-db.sh`.
2. Jalankan aplikasi uji dengan `journeys/scripts/api.sh start`.
3. Jalankan semua journey dengan `npx playwright test` di `v2/journeys`.
4. Buat galeri hasil dengan `node scripts/report.mjs`.

Untuk run paralel, siapkan pool dengan `journeys/scripts/pool.sh up 4`, jalankan
`JOURNEY_WORKERS=4 npx playwright test`, lalu matikan pool dengan `journeys/scripts/pool.sh down`.
Setiap worker memakai API (port `8100` dan seterusnya), database, dan prefix object store sendiri, dan
lock pool mencegah dua thread memakai pool bersamaan. Pada December 15, 2026, semua journey dalam mode
cepat selesai dalam 7,5 menit dengan 4 worker, dibanding 25,4 menit dengan 1 worker. Pakai
`JOURNEY_PACE=fast` untuk iterasi; rekaman akhir dalam mode manusiawi juga bisa paralel. Lihat
[Menjalankan paralel](journeys/README.md#menjalankan-paralel).

Video, screenshot, dan galeri `index.html` disimpan di direktori output `JOURNEYS_OUT`. Path bukti di
bawah relatif terhadap direktori itu.

## Hasil terbaru

Uji dijalankan pada 2026-12-15 dengan lingkungan berikut:

- Database `palemo_v2_journeys`, dibuat ulang dari dump baru `palemo_v2` (`scripts/reset-db.sh
  --fresh`) tepat sebelum run. `reset-db.sh` memundurkan `created_at` KPI seed ke 1 Januari tahun
  objective-nya, hanya di salinan uji, lalu menyalin 116 dokumen knowledge dari kunci dev ke prefix
  object store `journeys/`.
- API `palemo-api-journeys` (build `-tags devlogin`) di `http://localhost:8098`, dibangun dari kode
  terbaru, dengan build web mode development di `v2/journeys/.web-dist`.
- Playwright 1.65 dengan Chromium, 1 worker, urutan alfabetis, semua desktop 1280 px lalu ponsel
  360×780 (`@mobile`), dalam **mode tempo manusiawi**.

Total 65 run (48 desktop dan 17 ponsel) dari 48 journey: **65 lulus, 0 gagal, 0
dilewati** setelah ronde perbaikan D-21–D-27 (lihat di bawah). Sebelum ronde itu: 64 lulus, 1 gagal. Durasi seluruh rekaman 111 menit; median journey desktop sekitar 100 detik.

Run penuh pertama menghasilkan 58 run lulus dan 7 run gagal pada 6 journey. J-W3 gagal karena cacat
aplikasi, J-A8 karena ekspektasi spec yang salah, dan empat journey lainnya karena spec bergantung pada
urutan data:

- J-R1 dan J-S9 mengandaikan Dev Staff hanya anggota Operations, padahal J-A1 menambahkannya ke tim
  di divisi JRN. Spec kini memilih Operations seperti user (field Division atau **Switch division**).
- J-M1 (ponsel) mengandaikan nilai Q3 seed 3.7, padahal J-V0b mengubahnya sebelum proyek ponsel
  berjalan. Spec kini membuka KPI berisiko pertama yang punya tren, lalu mencocokkan tren dan
  realisasi terakhir dengan tabel periode di halaman yang sama.
- J-V4 bergantung pada KPI seed yang butuh realisasi, padahal J-K6 sudah mengisinya. Spec kini
  menyiapkan datanya lewat UI dengan **Delete actual** pada periode Oct dan Nov 2026.
- J-A8 mencari tautan **Set up organization** untuk platform owner. Menurut `web/PLAN.md` §4, layar
  itu hanya untuk pemilik organisasi Ecopa yang masuk pertama kali lewat SSO, jadi langkah itu
  dihapus dan alurnya dicatat sebagai belum teruji.

Kelima spec itu (J-A8, J-M1, J-R1, J-S9, dan J-V4; 7 run) direkam ulang dalam mode manusiawi
setelah perbaikan, pada database yang sama tanpa reset. Kriteria berhasil tidak dilemahkan. J-W3
tetap gagal karena cacat aplikasi [D-21](#d-21--task-project-yang-dibatalkan-tetap-tampil-sebagai-pekerjaan-terbuka-di-my-work).

| Kelompok (bagian katalog) | Lulus | Gagal |
|---|---|---|
| navigasi | 5 | 0 |
| staff | 19 | 0 |
| supervisor | 19 | 0 |
| manager | 12 | 0 |
| admin | 10 | 0 |

### Ronde perbaikan D-21–D-27 (2026-12-15)

Delapan journey yang terkait cacat D-21–D-27 direkam ulang dalam mode manusiawi pada database uji yang
di-reset (`scripts/reset-db.sh`) dan dimigrasi ke versi 38 (`000038_tasks_assignee_closed_index`, hanya di
salinan uji), dengan API dan web hasil build ronde ini: J-W3, J-V3, J-S8, J-V7, J-A2, J-A7, J-K9, dan J-W1,
di desktop dan di ponsel untuk yang bertanda `@mobile` (J-V3, J-V7, J-A2, J-W1). Hasil: **12 dari 12 run
lulus**. Run desktop J-V7 pertama gagal setelah semua langkah lulus karena file trace Playwright
terpotong (galat harness, bukan aplikasi); run ulang lulus.

Spec yang diubah memakai jalur baru tanpa melemahkan kriteria:

- J-V3 langkah 3 membuka task dari panel "Open tasks · Dev Staff" di Workload, bukan Open pages (D-22).
- J-S8 langkah 7 dan J-V7 langkah 8 membuka task dari My work › Due "Done or rejected", dan memeriksa
  bahwa kartunya tampil tepat sekali dengan status Done atau Rejected (D-23).
- J-A2 langkah 4 dan J-A7 langkah 6 membuka Log audit lewat menu baris User › "Aktivitas" dan memeriksa
  filter User berisi nama user itu (D-24).
- J-K9 langkah 5 memeriksa toast persis "New 0 · Updated 1", sama dengan pratinjau (D-25).
- J-W1 langkah 3 memeriksa bahwa toast task supervisor tidak tampil lagi setelah keluar (D-26); langkah
  ini juga lulus dalam mode cepat, tempat cacat itu dulu terlihat.
- J-W3 tidak diubah; langkah 6 kini lulus (D-21).

D-27 diuji di luar journey dengan `journeys/regression/D-27-user-row-menu.spec.ts`
(`bun run test:regression`): uji itu gagal sebelum perbaikan dan lulus sesudahnya.

### Ronde rapikan Wordcraft dan halaman divisi (2026-12-15)

Chrome Wordcraft yang menduplikasi bar atas disembunyikan (title bar dipotong, tab File ditutup,
Mailings disembunyikan, `uiScale = 100`), Undo dan Redo pindah ke bar atas Palemo, template SOP/Guide
mengikuti bahasa UI, dan tombol header **Edit vision and mission** pindah ke **⋯** dengan satu
**Show more** untuk blok visi dan misi. J-K1 kini memakai aksi di tempat.

| ID | Perubahan | Mode | Desktop | Ponsel |
|---|---|---|---|---|
| J-W6 | tetap | cepat | lulus (36 s; 8/8 langkah) | lulus (31 s) |
| J-W9 | tetap | manusiawi | lulus (203 s) | lulus (178 s) |
| J-K1 | diubah: Edit vision, Add mission di header; tanpa tombol header gabungan | manusiawi | lulus (81 s) | – |

Run cepat J-W6 desktop terakhir ditandai gagal oleh Playwright hanya karena berkas trace di
`test-results` bersama terhapus run thread lain (ENOENT); semua langkahnya lulus dan run cepat
sebelumnya lulus penuh. Video J-W6 di galeri berasal dari mode cepat.

### Ronde Wordcraft seperti Google Docs (2026-12-15)

Journey knowledge ditulis ulang untuk editor layar penuh, simpan otomatis, menu **⋯**, tampilan baca
baru, dan draf privat, lalu direkam dalam mode manusiawi pada salinan uji yang dimigrasi ke versi 39
(`000039_knowledge_drafts_working_copy`). `scripts/reset-db.sh` kini menjalankan migrasi pada salinan
uji setelah restore, karena biner API tidak memigrasi sendiri. Hasil: **9 dari 9 run lulus**.

| ID | Perubahan | Desktop | Ponsel |
|---|---|---|---|
| J-W1 | diubah: kolom baca, grup "Used in" | lulus (3,3 m) | lulus (3,1 m) |
| J-W2 | ditulis ulang: New document › SOP, Share › Publish, ⋯ › Link to work, Version history | lulus (3,9 m) | – |
| J-W5 | ditulis ulang: SOP disiapkan lewat New document, unduh lewat ⋯ | lulus (2,2 m) | – |
| J-W6 | ditulis ulang: fokus otomatis, Recently opened, versi per sesi, hapus lewat ⋯ | lulus (2,8 m) | lulus (1,8 m) |
| J-W8 | ditulis ulang: New document › Guide, Share › Publish | lulus (3,3 m) | – |
| J-W9 | baru: draf privat, filter Show = My drafts, publikasi | lulus (3,4 m) | lulus (3,0 m) |

Setelah rekaman, kursor template dipindah ke paragraf pertama di bawah heading pertama. J-W5 dan J-W8
lulus ulang dalam mode cepat dengan perubahan itu. Langkah 1 J-W2 juga lulus, tetapi langkah 2 gagal
dengan `403` pada `POST /kpis/{id}/knowledge-links` setelah API harness diganti biner dari pekerjaan
PIC/reviewer task (`000040`, sedang berjalan di thread lain); kegagalan yang sama terjadi dengan build
web sebelum perubahan kursor.

### Ronde PIC majemuk, reviewer task, dan Board (2026-12-15)

Fitur task dengan beberapa PIC, reviewer khusus per task, dan tampilan Board diuji dalam mode manusiawi
pada database uji yang di-reset (`scripts/reset-db.sh`, migrasi sampai `000040_task_kpi_pics_reviewers`
versi yang sudah diperbaiki; tidak ada KPI dengan `pic_id` tanpa baris `kpi_pics`), dengan API dan web hasil
build ronde ini. 22 journey, 29 run (22 desktop, 7 ponsel): **29 lulus**. J-T2 desktop dan ponsel sempat
gagal karena cacat [D-28](#d-28--menu-move-to-di-board-membuat-halaman-gagal-dimuat) dan lulus setelah
perbaikannya.

Spec yang diubah mengikuti istilah dan kontrol baru tanpa melemahkan kriteria:

- "Assignee" menjadi "PIC"; field PIC (dan "Person in charge" di formulir KPI) kini pemilih orang majemuk
  berbentuk chip. Helper `journeys/lib/people.ts` (`pickPeople`, `dropPeople`, `picSummary`) memilih orang
  lewat combobox atau drawer ponsel dan memeriksa chip "Remove ‹nama›".
- Bila spec dulu mengganti penerima, kini PIC lama dihapus dan jumlah chip diperiksa, agar task tetap punya
  satu PIC seperti sebelumnya (pembuat yang terisi otomatis dihapus: J-A6, J-R2, J-V3, J-V4, J-V5, J-V6,
  J-W1, J-W3).
- Tampilan PIC diperiksa lewat teks "PIC: ‹nama›" (J-A6, J-R1, J-S7, J-V3, J-V6), termasuk PIC KPI di
  J-K2, J-R2, J-S9, dan J-V4.
- "Edit assignee and dates" menjadi "Edit PIC and dates" dengan tombol "Save"; Activity memeriksa "PIC"
  (J-R1, J-V3). "Notes for the assignee" menjadi "Notes for the PIC" (J-S6, J-S8, J-V2, J-V7).
- J-V5, J-W3, dan J-T2 menerima field Division yang tampil sebagai teks bila supervisor hanya punya satu
  divisi, dan membuka "Create project" dari area utama (tab Open pages bisa bernama sama).

### Status per journey

Video berada di `videos/` di direktori output, dengan pola nama `ID-JUDUL-LEBAR.mp4` (`LEBAR` 1280
atau 360). Kolom **Perubahan** menunjukkan apakah journey baru, ditulis ulang, atau tidak diubah
isinya di ronde ini. Durasi diukur dalam mode manusiawi.

| ID | Kelompok | Perubahan | Desktop | Ponsel | Cacat terkait |
|---|---|---|---|---|---|
| J-N1 | navigasi | ditulis ulang | lulus (102 s) | lulus (104 s) | – |
| J-N2 | navigasi | ditulis ulang | lulus (36 s) | lulus (38 s) | – |
| J-N3 | navigasi | baru | lulus (82 s) | – | – |
| J-S1 | staff | ditulis ulang | lulus (109 s) | lulus (108 s) | – |
| J-S7 | staff | diubah (PIC) | lulus (46 s) | – | – |
| J-S3 | staff | tetap | lulus (53 s) | lulus (52 s) | – |
| J-S4 | staff | tetap | lulus (61 s) | lulus (61 s) | – |
| J-S6 | staff | diubah (PIC) | lulus (141 s) | – | – |
| J-S8 | staff | diubah (PIC) | lulus (204 s) | – | D-23 (diperbaiki) |
| J-S9 | staff | diubah (PIC) | lulus (39 s) | – | – |
| J-K3 | staff | tetap | lulus (44 s) | lulus (48 s) | – |
| J-K8 | staff | diubah (PIC) | lulus (120 s) | – | – |
| J-W1 | staff | diubah (PIC) | lulus (197 s) | lulus (199 s) | – |
| J-W2 | staff | tetap | lulus (223 s) | – | – |
| J-W6 | staff | ditulis ulang (Wordcraft) | lulus (163 s) | lulus (105 s) | – |
| J-W5 | staff | ditulis ulang (Wordcraft) | lulus (130 s) | – | – |
| J-W9 | staff | baru (Wordcraft) | lulus (197 s) | lulus (176 s) | – |
| J-K1 | supervisor | diubah: Edit vision dan Add mission di tempat (2026-12-15) | lulus (81 s) | – | – |
| J-V0 | supervisor | diubah (PIC) | lulus (134 s) | – | – |
| J-V0b | supervisor | tetap | lulus (48 s) | – | – |
| J-K5 | supervisor | tetap | lulus (115 s) | – | – |
| J-K6 | supervisor | tetap | lulus (52 s) | lulus (71 s) | – |
| J-V2 | supervisor | diubah (PIC) | lulus (84 s) | lulus (82 s) | – |
| J-V3 | supervisor | diubah (PIC) | lulus (157 s) | lulus (162 s) | D-22 (diperbaiki) |
| J-V4 | supervisor | diubah (PIC) | lulus (97 s) | – | – |
| J-V5 | supervisor | diubah (PIC) | lulus (181 s) | – | – |
| J-V6 | supervisor | diubah (PIC) | lulus (84 s) | lulus (86 s) | – |
| J-V7 | supervisor | diubah (PIC) | lulus (153 s) | lulus (149 s) | D-23 (diperbaiki) |
| J-W3 | supervisor | diubah (PIC) | lulus (187 s) | – | D-21 (diperbaiki) |
| J-W7 | supervisor | baru | lulus (99 s) | – | – |
| J-W8 | supervisor | ditulis ulang (Wordcraft) | lulus (192 s) | – | – |
| J-T1 | supervisor | baru | lulus (214 s) | – | – |
| J-T2 | supervisor | baru | lulus (184 s) | lulus (204 s) | D-28 (diperbaiki) |
| J-M1 | manager | ditulis ulang, menyerap J-K4 | lulus (57 s) | lulus (64 s) | – |
| J-M6 | manager | baru | lulus (39 s) | – | – |
| J-R1 | manager | diubah (PIC) | lulus (149 s) | lulus (143 s) | – |
| J-R2 | manager | diubah (PIC) | lulus (95 s) | – | – |
| J-K2 | manager | diubah (PIC) | lulus (187 s) | – | – |
| J-K9 | manager | diubah (D-25) | lulus (132 s) | – | D-25 (diperbaiki) |
| J-M2 | manager | tetap | lulus (55 s) | – | – |
| J-M5 | manager | tetap | lulus (94 s) | – | – |
| J-M3 | manager | diubah (PIC) | lulus (96 s) | – | – |
| J-M4 | manager | ditulis ulang | lulus (206 s) | – | – |
| J-W4 | admin | ditulis ulang | lulus (145 s) | – | – |
| J-A1 | admin | tetap | lulus (97 s) | – | – |
| J-A2 | admin | diubah (D-24) | lulus (104 s) | lulus (103 s) | D-24 (diperbaiki) |
| J-A6 | admin | diubah (PIC) | lulus (164 s) | – | – |
| J-A7 | admin | diubah (D-24) | lulus (150 s) | – | D-24, D-27 (diperbaiki) |
| J-A3 | admin | tetap | lulus (47 s) | lulus (52 s) | – |
| J-A5 | admin | tetap | lulus (71 s) | – | – |
| J-A8 | admin | baru | lulus (55 s) | – | – |

### Catatan data dan skrip

- Spec memakai akun dev, akun seed kedua dalam role yang sama (mis. W2 Smoke Staff dan W2 Smoke Sup
  di Operations), user dari divisi lain, atau user JRN yang dibuat journey. Akun kedua mencegah tab
  **Open pages** milik akun dev tergeser saat journey lain memakai akun yang sama.
- J-K2, J-K9, dan J-M4 meminta admin membuat divisi JRN di awal journey, karena manager tidak bisa
  membuat divisi. File Excel dibuat di spec dari template atau hasil ekspor dengan pustaka `exceljs`
  (`devDependency` di `v2/journeys`). Business Development hanya dibaca.
- J-M1 dan J-M6 memeriksa peringkat risiko di tabel Divisions. Aplikasi mengurutkan tabel secara tetap
  (terlambat, lalu berisiko, lalu nama) dan menjelaskannya di bantuan **Sort order**; pengurutan
  menurut capaian tidak tersedia.
- J-M4 memisahkan dua project selesai dengan filter divisi, bukan rentang tanggal, karena tanggal
  selesai selalu tanggal saat **Complete project** diklik.
- J-W4 mengganti zona waktu organisasi dari WIB ke WITA selama sekitar 10 detik lalu
  mengembalikannya, juga bila langkah di tengah gagal. Batas "hari ini" hanya berbeda antara 00.00 dan
  01.00 WITA, sehingga spec memeriksa waktu event audit yang sama dalam kedua zona.
- J-W1 hanya bisa memeriksa batas visibilitas dari satu sisi: seed tidak punya knowledge di luar
  Operations. Draf privat (terlihat hanya oleh pembuatnya) diuji J-W9. J-W8 memeriksa sisi sebaliknya dengan
  `e2eb.staff2@palemo.test`, satu-satunya staff seed di luar Operations; divisinya berstatus
  diarsipkan.
- J-V5: supervisor hanya bisa memilih reviewer dari divisinya sendiri
  (`api/internal/users/people.go:70-78`), sehingga reviewer project yang ditunjuk adalah supervisor
  Operations kedua.
- J-N2 menekan tombol Back mouse lewat sesi CDP (`Input.dispatchMouseEvent`, `button: "back"`),
  karena Chromium headless mengabaikan `Alt+ArrowLeft`, dan memeriksa bahwa alamat benar-benar
  berubah.
- J-W2 menambah satu tautan knowledge ke KPI seed "Tiket selesai tepat waktu" per run. Satu KPI
  menampung maksimal 10 tautan, jadi reset database sebelum sekitar 10 run berturut-turut.
- J-V2 memakai dua review seed non-JRN per run; 12 tersisa setelah reset.
- Kotak caption rekaman menempati pojok kanan bawah (kadang kiri atas), area yang sama dengan toast.
- `scripts/lint-goto.sh` lulus (54 file), `npx tsc --noEmit -p .` bersih, dan `bun run
  lint:comments` lulus.

## Cacat yang ditemukan

Tingkat: journey gagal, perlu mengetik URL, atau jalan buntu = high. Waktu bukti adalah posisi di
video MP4; path bukti relatif terhadap direktori output. Bukti D-21–D-27 menunjuk rekaman sebelum perbaikan, yang sudah
ditimpa rekaman ronde perbaikan; waktu di baris **Status** menunjuk rekaman baru.

### D-28 — Menu "Move to" di Board membuat halaman gagal dimuat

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

### D-21 — Task project yang dibatalkan tetap tampil sebagai pekerjaan terbuka di My work

- **Tingkat:** high
- **Journey:** J-W3
- **Status:** Diperbaiki (ronde D-21–D-27). Task di project yang tidak aktif (dibatalkan) tidak lagi
  dihitung sebagai pekerjaan terbuka di `GET /me/tasks`, `GET /tasks?overdue=true`, Task terlambat
  dashboard, dan Workload; uji API `TestOpenWorkLeavesOutTasksOfCancelledProjects`. J-W3 lulus
  (`videos/J-W3-membatalkan-project-dengan-alasan-dan-semua-piha-1280.mp4` 1:34–1:47).
- **Detail:** Setelah supervisor membatalkan project, task project milik Dev Staff masih tampil di My work › All open dengan status "To do". Query My work hanya menyaring status task, bukan status project (api/db/queries/tasks.sql:19-45 dan :421-451), dan kartu tidak memakai project_status (web/src/features/my-work/components/my-task-card.tsx). Journey gagal di langkah 6.
- **Bukti:** `videos/J-W3-membatalkan-project-dengan-alasan-dan-semua-piha-1280.mp4` 1:35–1:59 (langkah 6), `shots/J-W3-desktop/06-staff-task-project-tidak-lagi-tampil-di-GAGAL.png`

### D-22 — Workload tidak bisa membuka task terbuka seseorang

- **Tingkat:** medium
- **Journey:** J-V3
- **Status:** Diperbaiki. Nama orang di Workload membuka panel "Open tasks · ‹nama›" (`?person=`,
  `GET /tasks?division_id&assignee_id&open=true`), dengan hak akses Workload yang sama. J-V3 memakai panel
  itu (`videos/J-V3-memindahkan-task-dari-anggota-yang-padat-ke-angg-1280.mp4` 0:45–1:25).
- **Detail:** Baris "Workload per person" berupa teks tanpa tautan (web/src/features/dashboard/components/workload-page.tsx:172-200), dan tidak ada daftar task divisi per penerima. Supervisor yang melihat anggota kelebihan beban tidak bisa langsung membuka task orang itu. Journey kembali ke task lewat Halaman terbuka karena supervisor baru saja membuatnya.
- **Bukti:** `videos/J-V3-memindahkan-task-dari-anggota-yang-padat-ke-angg-1280.mp4` 0:37–1:05 (langkah 2–3), `shots/J-V3-desktop/02-more-workload-operations-minggu-depan-ca.png`

### D-23 — Staff tidak bisa menemukan task miliknya yang sudah Done atau Rejected

- **Tingkat:** medium
- **Journey:** J-S8, J-V7
- **Status:** Diperbaiki. Filter Due My work punya pilihan "Done or rejected" (`GET /me/tasks?state=closed`,
  perubahan terbaru dulu, 25 per halaman dengan "Load more tasks"). J-S8 dan J-V7 memakainya
  (`videos/J-S8-…-1280.mp4` 2:52–3:00, `videos/J-V7-…-1280.mp4` 2:12–2:21).
- **Detail:** My work hanya memuat status terbuka dan filter Due tidak punya pilihan task selesai (web/src/features/my-work/components/due-filter.tsx:10-13). Task yang disetujui atau ditolak hanya bisa dibuka lagi lewat Halaman terbuka, yang menyimpan maksimal 8 tab (web/src/app/workspace-tabs/model.ts:3).
- **Bukti:** `videos/J-S8-menyelesaikan-task-sampai-done-setelah-revisi-li-1280.mp4` 2:41–2:59 (langkah 6–7), `shots/J-S8-desktop/07-buka-task-dari-open-pages-status-done-ri.png`; `videos/J-V7-menolak-task-dengan-alasan-dan-staff-melihat-aki-1280.mp4` 1:57–2:13 (langkah 7–8), `shots/J-V7-desktop/08-buka-task-lewat-open-pages-status-reject.png`

### D-24 — Event audit user tidak bisa dikaitkan ke user tertentu

- **Tingkat:** medium
- **Journey:** J-A2, J-A7
- **Status:** Diputuskan koordinator dan diperbaiki. Daftar audit tetap tanpa nama user target. Menu baris
  User › "Aktivitas" membuka Log audit dengan `?user_id=` (filter backend: event tentang dan oleh user itu,
  admin saja, tenant-scoped) dan chip "User ‹nama›" dari `GET /users/{id}`. J-A2 dan J-A7 memakai jalur
  itu (`videos/J-A2-…-1280.mp4` 0:57–1:09, `videos/J-A7-…-1280.mp4` 1:50–2:02).
- **Detail:** Untuk entitas User, daftar dan detail Log audit tidak menampilkan nama atau email (entityNameOf di web/src/features/audit/labels.ts), dan halaman User tidak punya tautan ke event user itu. Admin tidak bisa memastikan event "User diubah" milik siapa. Spec memakai event terbaru oleh Dev Admin dengan nilai sebelum/sesudah yang diharapkan.
- **Bukti:** `videos/J-A2-mengubah-role-user-dan-memastikan-aksesnya-ikut-1280.mp4` 0:58–1:22 (langkah 4), `shots/J-A2-desktop/04-log-audit-event-user-diubah-oleh-dev-adm.png`

### D-25 — Toast impor menghitung baris file, bukan record

- **Tingkat:** low
- **Journey:** J-K9
- **Status:** Diperbaiki. Toast menjumlah `summary.entities` (record), sama dengan pratinjau. J-K9 memeriksa
  "New 0 · Updated 1" persis (`videos/J-K9-…-1280.mp4` 1:38–1:42).
- **Detail:** Pratinjau menampilkan KPI 1 Updated, tetapi toast setelah konfirmasi menulis "New 0 · Updated 2", karena KPI yang sama ada di sheet KPI Detail dan KPI Utama. Toast menghitung result.rows (web/src/features/objective-import/components/import-page.tsx:601-608), sedangkan ringkasan pratinjau menghitung record.
- **Bukti:** `videos/J-K9-merevisi-target-kpi-massal-lewat-ekspor-dan-impo-1280.mp4` 1:39–1:44 (langkah 5), `shots/J-K9-desktop/05-konfirmasi-import-into-2027-impor-selesa.png`

### D-26 — Toast akun sebelumnya tetap tampil setelah ganti akun

- **Tingkat:** low
- **Journey:** J-W1
- **Status:** Diperbaiki. Reset sesi (keluar, keluar di tab lain, sesi habis) menutup semua toast
  (`toast.closeAll()` di `resetSessionCache`). J-W1 langkah 3 memeriksanya, juga dalam mode cepat.
- **Detail:** Supervisor membuat task, keluar, lalu staff masuk di tab yang sama: toast "Task … created" milik supervisor masih tampil di sesi staff. Sign out mengosongkan cache query tetapi tidak menutup toast (web/src/app/sign-out.ts:22-37). Di perangkat bersama, judul record user sebelumnya terlihat oleh user berikutnya.
- **Bukti:** `evidence/J-W1-desktop-mode-cepat-00-toast-akun-sebelumnya.png`

### D-27 — Menu baris User tertutup saat daftar dimuat ulang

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

### Cacat ronde sebelumnya

Cacat berikut ditemukan di ronde sebelumnya dan sudah diperbaiki, kecuali bagian D-13 tentang Start
timer dan Link knowledge pada task In review atau project batal, yang ditolak sesuai keputusan tercatat
di `api/PLAN.md`. Rekaman ronde itu sudah ditimpa, dan beberapa journey di kolom terakhir sudah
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
