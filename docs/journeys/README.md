# User journey Palemo

Halaman ini memuat aturan user journey Palemo dan indeks ID-nya. Katalog journey dibagi per role.
Setiap journey menjelaskan apa yang ingin dicapai user, dari mana ia mulai, langkah yang ia lakukan,
dan apa yang harus terlihat atau tersimpan agar journey dianggap berhasil. Setiap journey punya uji
Playwright `journeys/specs/ID.spec.ts` yang menjalankan langkahnya di aplikasi dan merekam prosesnya
sebagai video.

| Katalog | Isi |
|---|---|
| [Shell dan navigasi](shell.md) | Journey navigasi yang berlaku untuk semua role (`J-N`). |
| [Staff](staff.md) | Staff, PIC KPI, dan penulis knowledge. |
| [Supervisor](supervisor.md) | Supervisor divisi dan reviewer. |
| [Manager](manager.md) | Manager yang memantau semua divisi. |
| [Admin](admin.md) | Admin organisasi dan pemilik platform. |

Cara menjalankan uji ada di [README journeys](../../journeys/README.md). Hasil run terbaru dan daftar
cacat dicatat di [log](../log/README.md).

## Format entri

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
atau dihapus (lihat [Journey yang digabung](#journey-yang-digabung) dan
[Journey yang dihapus](#journey-yang-dihapus)). Laporan PDF (`J-A4`) belum dibangun,
sehingga belum punya journey.

Format heading dan nama field dibaca oleh `journeys/scripts/report.mjs` dari setiap file katalog di
folder ini: h1 file diawali nama role, journey memakai h2 `## ID — Judul`, dan field memakai label
tebal di atas. Pertahankan format ini saat menambah journey.

## Aturan journey

- **Titik awal selalu beranda setelah login.** Login memakai tombol dev **Sign in as…** di halaman
  masuk aplikasi uji (`http://localhost:8098/`). Beranda setiap role: Staff dan Supervisor → Tasks,
  Manager → Performance di ruang **Strategy**, Admin → **Pengguna** di konsol admin, atau **Kinerja** bila
  ia anggota divisi aktif.
- **Tanpa mengetik URL.** Navigasi hanya lewat bilah samping: rel ruang (**Work**, **Strategy**,
  **Knowledge**), panel ruang yang aktif dengan menunya, pemilih divisi **Switch division**, **Pinned**,
  **Projects**, lonceng **Notifications**, dan menu akun dengan **Recently opened** serta konsol admin.
  Di bawah lebar 1024 px bilah samping dibuka dengan **Open navigation** di bar halaman. Selain itu
  navigasi memakai tautan, tombol, tab, pencarian, dan keyboard.
  Bila tujuan hanya tercapai dengan mengetik URL, lewat kontrol
  tersembunyi, atau melewati teks yang menyesatkan, itu cacat aplikasi bertingkat high. Jangan
  mengakalinya di skrip uji.
- **Kriteria berhasil** adalah hal yang harus terlihat atau tersimpan. Hal yang tersimpan dicek lagi
  setelah muat ulang atau setelah record dibuka ulang lewat navigasi.
- **Bahasa UI:** akun staff, supervisor, dan manager memakai bahasa browser (Inggris di uji
  otomatis); akun admin menyimpan preferensi Bahasa Indonesia. Nama tombol di katalog ditulis sesuai
  bahasa akun.
- **Data:**
  - Divisi **Operations** (misi 3 "Layanan andal") punya KPI seed dengan PIC staff atau
    supervisor: "Tiket selesai tepat waktu", "Inspeksi keselamatan dilakukan", "Volume permintaan
    layanan" (hanya dipantau), "Skor kepuasan pelanggan", dan "Laporan audit internal selesai".
  - **Business Development** tahun depan hanya dibaca atau dipratinjau; impor tidak pernah dikonfirmasi ke
    divisi itu. Journey impor mengimpor ke divisi JRN yang dibuat journey itu sendiri.
  - Record yang dibuat journey diberi awalan **JRN**. `‹waktu›` di nama data uji adalah cap waktu
    saat journey berjalan, agar nama tidak bentrok antar-run.
  - Database uji adalah `palemo_journeys`, yang dibuat ulang sebelum semua journey dijalankan.
    Database dev (API di port 8081) tidak dipakai. `reset-db.sh` menjalankan devseed dan journeyseed
    (divisi **Finance**, Dev Supervisor sebagai staff di Finance, Dev Admin sebagai staff di
    Operations) dan menyimpan **Operations** sebagai divisi aktif keempat akun dev, sehingga setiap
    journey mulai di Operations. Journey manager memilih sendiri Operations lewat **Switch division**
    sesudah masuk, lalu kembali ke beranda, karena J-K2 dan J-K9 mengganti divisi aktif manager.
    Journey lain yang mengganti divisi aktif mengembalikannya ke Operations.
- **Ponsel (360×780):** journey bertanda `ya` juga dijalankan di proyek Playwright `mobile` (tag
  `@mobile`), minimal satu per role.
- **Akun dev:** `staff@palemo.test`, `supervisor@palemo.test`, `manager@palemo.test`,
  `admin@palemo.test`, dan Platform owner (`platform-owner@palemo.test`). Journey yang perlu orang
  kedua dalam role yang sama, user dari divisi lain, atau user yang baru dibuat masuk lewat formulir
  dev **Other email** dengan email user seed atau user JRN.
- **Kriteria lintas akun:** bila tujuan journey melibatkan orang lain, hasilnya diperiksa dari akun
  orang itu, mis. staff melihat KPI yang ditugaskan di My KPIs.
- **Tempo rekaman:** rekaman memakai tempo manusiawi (kursor meluncur, mengetik per karakter, jeda
  membaca). Rinciannya ada di [README journeys](../../journeys/README.md#tempo-rekaman).

## Journey yang digabung

Journey berikut tidak lagi punya spec atau entri sendiri. Isinya sudah tercakup di journey tujuan,
dan ID-nya tidak dipakai ulang.

| ID lama | Judul lama | Digabung ke |
|---|---|---|
| J-S2 | Membuka task dengan checklist, standar, dan riwayat | J-W1, yang kemudian dihapus. Sub-tugas pengganti checklist diuji J-S4; standar sudah tidak ada di task. |
| J-S5 | Mengajukan review | J-S6 |
| J-V1 | Antrean review dengan konteks | J-V2 |
| J-K4 | Menelusuri risiko sampai KPI penyebab dan trennya | J-M1 |
| J-K7 | Mengekspor Excel KPI divisi dan mengunduh template | J-K2 |

## Journey yang dihapus

Journey berikut tidak lagi punya entri, dan ID-nya tidak dipakai ulang.

| ID lama | Judul lama | Alasan |
|---|---|---|
| J-M4 | Durasi project selesai per tipe | Durasi proyek dihapus ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). |
| J-M5 | Membuat template project | Template project dihapus ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). |
| J-W1 | Membaca SOP warisan KPI dari task dan menautkan SOP lain | Tautan knowledge ke pekerjaan dihapus ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). Pemeriksaan toast setelah keluar pindah ke J-V5, dan membuka task dari Detail KPI ke J-V4. |
| J-W7 | Menyelesaikan project dan melihatnya di Project durations | Durasi proyek dihapus ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). |
| J-W10 | Menautkan task dari dalam editor | **Link to work** dan "Used in" dihapus ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). Membuka task lewat tautan di dokumen pindah ke J-W2. |
| J-W12 | Draf tampil dengan watermark, file tersimpan tanpa watermark | Watermark dihapus ([0093](../decisions/0093-pengetahuan-tabel-dan-dokumen-di-shell.md)). Badge **Draft** dan unduhan `.docx` draf pindah ke J-W9. |

## Journey yang dijeda

Journey berikut tetap punya entri dan spec, tetapi tidak ikut dijalankan karena fiturnya disembunyikan
sementara. Daftarnya ada di `paused` di `journeys/groups.json`, yang dibaca `playwright.config.ts`.

| ID | Alasan | Cara mengaktifkan lagi |
|---|---|---|
| J-S3 | Timer disembunyikan ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). | Setelah `timeTrackingShown` di `apps/web/src/features/time-tracking/visibility.ts` kembali `true`, hapus J-S3 dari `paused`. |

## Indeks ID

Tabel ini mendaftar setiap ID journey yang aktif atau dijeda, urut menurut awalan dan nomor. Sebelum memberi ID
baru, cari ID di tabel ini, di [Journey yang digabung](#journey-yang-digabung), dan di
[Journey yang dihapus](#journey-yang-dihapus).

| ID | Journey | Katalog |
|---|---|---|
| [J-A1](admin.md#j-a1--menyiapkan-divisi-anggota-supervisor-tim-prefix-nomor-tugas) | Menyiapkan divisi: anggota, supervisor, tim, prefix nomor tugas | Admin |
| [J-A2](admin.md#j-a2--menjadikan-staff-supervisor-divisi-dan-memastikan-aksesnya-ikut-berubah) | Menjadikan staff supervisor divisi dan memastikan aksesnya ikut berubah | Admin |
| [J-A3](admin.md#j-a3--menelusuri-jejak-perubahan-di-log-audit) | Menelusuri jejak perubahan di Log audit | Admin |
| [J-A5](admin.md#j-a5--mengarsipkan-dan-memulihkan-divisi) | Mengarsipkan dan memulihkan divisi | Admin |
| [J-A6](admin.md#j-a6--menyiapkan-karyawan-baru-sampai-siap-ditugasi) | Menyiapkan karyawan baru sampai siap ditugasi | Admin |
| [J-A7](admin.md#j-a7--menonaktifkan-user-yang-keluar-dari-organisasi) | Menonaktifkan user yang keluar dari organisasi | Admin |
| [J-A8](admin.md#j-a8--mengatur-integrasi-ecopa-sebagai-pemilik-platform) | Mengatur integrasi Ecopa sebagai pemilik platform | Admin |
| [J-K1](supervisor.md#j-k1--mengubah-visi-menambah-misi-membuat-objective-tahun-depan) | Mengubah visi, menambah misi, membuat objective tahun depan | Supervisor |
| [J-K2](manager.md#j-k2--mengimpor-objective-dan-kpi-divisi-dari-excel) | Mengimpor objective dan KPI divisi dari Excel | Manager |
| [J-K3](staff.md#j-k3--pic-mengisi-realisasi-kpi-dan-melihat-riwayatnya) | PIC mengisi realisasi KPI dan melihat riwayatnya | Staff |
| [J-K5](supervisor.md#j-k5--menandai-kpi-hanya-dipantau) | Menandai KPI "hanya dipantau" | Supervisor |
| [J-K6](supervisor.md#j-k6--to-fill-in-isi-realisasi-yang-jatuh-tempo) | "To fill in": isi realisasi yang jatuh tempo | Supervisor |
| [J-K8](staff.md#j-k8--pic-memperbaiki-realisasi-kpi-yang-salah-diisi) | PIC memperbaiki realisasi KPI yang salah diisi | Staff |
| [J-K10](staff.md#j-k10--pic-melampirkan-bukti-hasil-saat-mengisi-realisasi-kpi) | PIC melampirkan bukti hasil saat mengisi realisasi KPI | Staff |
| [J-K11](supervisor.md#j-k11--mewajibkan-bukti-hasil-kpi-lalu-memberi-umpan-balik-realisasi-ke-pic) | Mewajibkan bukti hasil KPI lalu memberi umpan balik realisasi ke PIC | Supervisor, Staff |
| [J-K9](manager.md#j-k9--merevisi-target-kpi-massal-lewat-ekspor-dan-impor-excel) | Merevisi target KPI massal lewat ekspor dan impor Excel | Manager |
| [J-M1](manager.md#j-m1--membandingkan-divisi-dan-menelusuri-kpi-yang-belum-diisi) | Membandingkan divisi dan menelusuri KPI yang belum diisi | Manager |
| [J-M2](manager.md#j-m2--membuat-project-dengan-tanggal-yang-benar) | Membuat project dengan tanggal yang benar | Manager |
| [J-M3](manager.md#j-m3--mereview-task-supervisor-lewat-antrean-bersama) | Mereview task supervisor lewat antrean bersama | Manager |
| [J-M6](manager.md#j-m6--membandingkan-peringkat-divisi-antartahun) | Membandingkan peringkat divisi antartahun | Manager |
| [J-M7](manager.md#j-m7--menetapkan-nilai-akhir-seseorang-dari-realisasi-sampai-terkunci) | Menetapkan nilai akhir seseorang dari realisasi sampai terkunci | Manager |
| [J-N1](shell.md#j-n1--kembali-ke-kpi-yang-sedang-diisi-lewat-recently-opened-setelah-memeriksa-antrean-review) | Kembali ke KPI yang sedang diisi lewat Recently opened setelah memeriksa antrean review | Shell dan navigasi |
| [J-N2](shell.md#j-n2--keluar-dari-aplikasi-di-perangkat-bersama) | Keluar dari aplikasi di perangkat bersama | Shell dan navigasi |
| [J-N3](shell.md#j-n3--mengubah-bahasa-dan-tema-di-pengaturan-saya) | Mengubah bahasa dan tema di Pengaturan saya | Shell dan navigasi |
| [J-N4](shell.md#j-n4--berpindah-divisi-aktif-lewat-pemilih-divisi-di-bilah-samping) | Berpindah divisi aktif lewat pemilih divisi di bilah samping | Shell dan navigasi |
| [J-R1](manager.md#j-r1--menindaklanjuti-task-terlambat-sebuah-divisi) | Menindaklanjuti task terlambat sebuah divisi | Manager |
| [J-R2](manager.md#j-r2--membuat-task-tindak-lanjut-untuk-kpi-yang-belum-diisi) | Membuat task tindak lanjut untuk KPI yang belum diisi | Manager |
| [J-S1](staff.md#j-s1--melihat-pekerjaan-terlambat-hari-ini-dan-minggu-ini) | Melihat pekerjaan terlambat, hari ini, dan minggu ini | Staff |
| [J-S3](staff.md#j-s3--mencatat-waktu-dengan-timer) | Mencatat waktu dengan timer (dijeda) | Staff |
| [J-S4](staff.md#j-s4--mengerjakan-sub-tugas) | Mengerjakan sub-tugas | Staff |
| [J-S6](staff.md#j-s6--melihat-alasan-revisi-lalu-memperbaiki-lintas-role) | Melihat alasan revisi lalu memperbaiki (lintas role) | Staff |
| [J-S7](staff.md#j-s7--membuat-task-lepas-untuk-diri-sendiri) | Membuat task lepas untuk diri sendiri | Staff |
| [J-S8](staff.md#j-s8--menyelesaikan-task-sampai-done-setelah-revisi-lintas-role) | Menyelesaikan task sampai Done setelah revisi (lintas role) | Staff |
| [J-S9](staff.md#j-s9--melihat-kontribusi-kpi-saya-di-objective-divisi-baca-saja) | Melihat kontribusi KPI saya di objective divisi (baca saja) | Staff |
| [J-S10](staff.md#j-s10--menggeser-task-sendiri-di-papan-tasks-sampai-done-tanpa-review) | Menggeser task sendiri di papan Tasks sampai Done tanpa review | Staff |
| [J-S11](staff.md#j-s11--membuat-kartu-langsung-di-kolom-memberi-label-membuka-detailnya-lalu-mengarsipkannya) | Membuat kartu langsung di kolom, memberi label, membuka detailnya, lalu mengarsipkannya | Staff |
| [J-S12](staff.md#j-s12--menyaring-papan-tasks-dan-filter-tetap-tersimpan-di-alamat-halaman) | Menyaring papan Tasks dan filter tetap tersimpan di alamat halaman | Staff |
| [J-S13](staff.md#j-s13--berkolaborasi-di-task-mention-notifikasi-dan-papan-yang-berubah-tanpa-muat-ulang) | Berkolaborasi di task: mention, notifikasi, dan papan yang berubah tanpa muat ulang | Staff, Supervisor |
| [J-S14](staff.md#j-s14--melampirkan-berkas-ke-task-melihat-pratinjau-lalu-menghapus-lampiran-yang-salah) | Melampirkan berkas ke task, melihat pratinjau, lalu menghapus lampiran yang salah | Staff |
| [J-S15](staff.md#j-s15--membuat-task-harian-berulang-lalu-menghentikan-serinya) | Membuat task harian berulang lalu menghentikan serinya | Staff |
| [J-S16](staff.md#j-s16--memindahkan-task-tanpa-pic-yang-wajib-review-ke-kolom-mana-pun-tanpa-tertahan) | Memindahkan task tanpa PIC yang wajib review ke kolom mana pun tanpa tertahan | Staff |
| [J-S17](staff.md#j-s17--membaca-menandai-belum-dibaca-mengarsipkan-dan-mengembalikan-notifikasi) | Membaca, menandai belum dibaca, mengarsipkan, dan mengembalikan notifikasi | Staff |
| [J-S18](staff.md#j-s18--menyematkan-task-dan-project-lalu-membukanya-dari-pinned) | Menyematkan task dan project lalu membukanya dari Pinned | Staff |
| [J-S19](staff.md#j-s19--mengikuti-task-orang-lain-lalu-berhenti-mengikuti-dari-notifications) | Mengikuti task orang lain lalu berhenti mengikuti dari Notifications | Staff |
| [J-S20](staff.md#j-s20--menunda-task-dari-notifications-dan-dari-detail-task) | Menunda task dari Notifications dan dari Detail task | Staff |
| [J-S21](staff.md#j-s21--mengurungkan-pindah-status-dan-ganti-pic-lewat-toast-undo) | Mengurungkan pindah status dan ganti PIC lewat toast Undo | Staff |
| [J-S22](staff.md#j-s22--menemukan-task-lewat-nomornya-di-search) | Menemukan task lewat nomornya di Search | Staff |
| [J-S23](staff.md#j-s23--mengatur-task-saya-di-kelompok-pribadi) | Mengatur task saya di kelompok pribadi | Staff |
| [J-T1](supervisor.md#j-t1--menugaskan-task-ke-dua-pic-dengan-reviewer-khusus-sampai-disetujui) | Menugaskan task ke dua PIC dengan reviewer khusus sampai disetujui | Supervisor |
| [J-T2](supervisor.md#j-t2--memindahkan-task-project-di-board-sampai-done) | Memindahkan task project di Board sampai Done | Supervisor |
| [J-T3](supervisor.md#j-t3--menambah-kolom-kustom-di-board-project-lalu-memindahkan-kartu-ke-kolom-itu) | Menambah kolom kustom di Board project lalu memindahkan kartu ke kolom itu | Supervisor |
| [J-T4](supervisor.md#j-t4--mengatur-jadwal-project-di-timeline) | Mengatur jadwal project di Timeline | Supervisor |
| [J-V0](supervisor.md#j-v0--menambah-kpi-dengan-pic-lalu-pic-mengisi-realisasinya) | Menambah KPI dengan PIC lalu PIC mengisi realisasinya | Supervisor |
| [J-V0b](supervisor.md#j-v0b--memperbarui-nilai-periode-kpi-dan-melihat-capaian) | Memperbarui nilai periode KPI dan melihat capaian | Supervisor |
| [J-V2](supervisor.md#j-v2--memutuskan-review-yang-paling-lama-menunggu-setujui-dan-minta-revisi) | Memutuskan review yang paling lama menunggu: setujui dan minta revisi | Supervisor |
| [J-V3](supervisor.md#j-v3--memindahkan-task-dari-anggota-yang-padat-ke-anggota-lain-lewat-workload) | Memindahkan task dari anggota yang padat ke anggota lain lewat Workload | Supervisor |
| [J-V4](supervisor.md#j-v4--menindaklanjuti-kpi-yang-belum-diisi-dengan-task-untuk-pic-nya) | Menindaklanjuti KPI yang belum diisi dengan task untuk PIC-nya | Supervisor |
| [J-V5](supervisor.md#j-v5--menetapkan-anggota-dan-reviewer-project-lalu-review-masuk-ke-reviewer-yang-ditunjuk) | Menetapkan anggota dan reviewer project lalu review masuk ke reviewer yang ditunjuk | Supervisor |
| [J-V6](supervisor.md#j-v6--menugaskan-task-ke-anggota-tim-dan-anggota-menemukannya-di-tasks) | Menugaskan task ke anggota tim dan anggota menemukannya di Tasks | Supervisor |
| [J-V7](supervisor.md#j-v7--menolak-task-dengan-alasan-dan-staff-melihat-akibatnya) | Menolak task dengan alasan dan staff melihat akibatnya | Supervisor |
| [J-V8](supervisor.md#j-v8--membaca-peta-tujuan-divisi-dan-menambah-objective-dari-peta) | Membaca peta tujuan divisi dan menambah objective dari peta | Supervisor |
| [J-W2](staff.md#j-w2--menerbitkan-sop-dan-memperbaruinya-untuk-tim) | Menerbitkan SOP dan memperbaruinya untuk tim | Staff |
| [J-W3](supervisor.md#j-w3--membatalkan-project-dengan-alasan-dan-semua-pihak-melihatnya) | Membatalkan project dengan alasan dan semua pihak melihatnya | Supervisor |
| [J-W4](admin.md#j-w4--mengatur-masa-retensi-log-audit-dan-zona-waktu-organisasi) | Mengatur masa retensi log audit dan zona waktu organisasi | Admin |
| [J-W5](staff.md#j-w5--mencari-sop-dan-mengunduh-dokumennya) | Mencari SOP dan mengunduh dokumennya | Staff |
| [J-W6](staff.md#j-w6--membuka-riwayat-versi-dokumen-membaca-versi-1-dan-memulihkannya) | Membuka riwayat versi dokumen, membaca versi 1, dan memulihkannya | Staff |
| [J-W8](supervisor.md#j-w8--supervisor-menulis-knowledge-untuk-divisinya-divisi-lain-tidak-melihatnya) | Supervisor menulis knowledge untuk divisinya; divisi lain tidak melihatnya | Supervisor |
| [J-W9](staff.md#j-w9--staff-membuat-dokumen-baru-menyimpannya-sebagai-draf-lalu-membagikannya-ke-divisi) | Staff membuat dokumen baru, menyimpannya sebagai draf, lalu membagikannya ke divisi | Staff |
| [J-W11](staff.md#j-w11--reviewer-mengomentari-dokumen-penulis-melihat-komentarnya) | Reviewer mengomentari dokumen, penulis melihat komentarnya | Staff |
| [J-W13](supervisor.md#j-w13--pembaca-membuka-dokumen-dari-beranda-tidak-bisa-mengubahnya-dan-melihat-perubahan-tanpa-muat-ulang) | Pembaca membuka dokumen dari beranda, tidak bisa mengubahnya, dan melihat perubahan tanpa muat ulang | Supervisor |
| [J-W14](supervisor.md#j-w14--mendiskusikan-kalimat-dokumen-lewat-komentar-di-margin) | Mendiskusikan kalimat dokumen lewat komentar di margin | Supervisor |
| [J-W15](staff.md#j-w15--pembaca-bertanya-di-dokumen-yang-tidak-bisa-ia-ubah-dan-penulis-menjawabnya) | Pembaca bertanya di dokumen yang tidak bisa ia ubah dan penulis menjawabnya | Staff |

