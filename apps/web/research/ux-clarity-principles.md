# Riset: Kejelasan Tujuan Layar dan Beban Kognitif untuk Palemo web

Status: riset, belum keputusan. Tanggal akses semua sumber: 2026-12-15.

Konteks: pemilik produk menilai UI Palemo "sangat penuh". Dokumen ini mengumpulkan temuan dari
sumber primer tentang cara merancang layar yang punya satu tujuan jelas dan tidak membingungkan,
lalu menurunkannya menjadi aturan yang bisa diuji per layar. Setiap topik dibandingkan dengan
[UX-GUIDELINES.md](../../../docs/design/README.md).

## Cara membaca

Setiap topik berisi tiga bagian:

- **Temuan**: ringkasan dari sumber primer, dengan tautan.
- **Aturan untuk Palemo**: aturan konkret yang bisa diperiksa di aplikasi yang berjalan. Aturan
  bertanda *aturan proyek* adalah angka atau batas yang ditetapkan untuk Palemo dan tidak dinyatakan
  langsung oleh sumber.
- **Status di UX-GUIDELINES**: **sudah** (aturan setara sudah ada), **bertentangan** (pedoman atau
  layar yang dijelaskan pedoman berlawanan dengan temuan), atau **belum ada**.

Batas verifikasi:

- Halaman Material Design 3 (m3.material.io) dirender dengan JavaScript dan tidak bisa dibaca oleh
  alat pengambil halaman. Tidak ada klaim di dokumen ini yang bersandar pada M3.
- Halaman Polaris lama (polaris.shopify.com) dialihkan ke shopify.dev. Panduan badge diambil dari
  dokumentasi komponen badge App Home di shopify.dev.
- Halaman MeasuringU tentang first click mengembalikan 403. Angka 87% dan 46% dikutip dari blog
  HMRC di GOV.UK yang merujuk MeasuringU, jadi statusnya sekunder.
- Video NN/g tentang Hick's law hanya bisa dibaca ringkasannya, bukan transkripnya.
- Basecamp dan Stripe tidak dipakai karena tidak ditemukan tulisan resmi yang relevan dalam riset
  ini. Linear dipakai untuk satu temuan.
- Pedoman bahasa jelas dari pemerintah Indonesia tidak ditemukan (lihat
  [topik 8](#8-penulisan-ui-dan-bahasa-jelas)).

## Ringkasan

1. Mulai dari kebutuhan user dan satu hal per layar; gabungkan tugas hanya bila riset menunjukkan
   user ahli berpindah cepat antartugas (GOV.UK).
2. Satu tombol primary per halaman atau area (GOV.UK, Atlassian, Carbon). Panel samping atau dialog
   boleh punya satu primary sendiri (Carbon).
3. Setiap unsur tambahan bersaing dengan unsur yang relevan (NN/g heuristic #8). Kurangi kekacauan
   tanpa mengurangi kemampuan (NN/g complex apps).
4. Paling banyak lima pilihan utama per layar (W3C COGA 4.6.3). Batas 7±2 tidak berlaku untuk
   menu (NN/g chunking).
5. Progressive disclosure paling banyak dua tingkat, dan semua yang sering dipakai tampil di tingkat
   pertama (NN/g).
6. Kepadatan tinggi boleh untuk tabel kerja, tetapi hierarki harus jelas: paling banyak tiga ukuran
   teks dan paling banyak dua elemen besar per layar (NN/g visual hierarchy).
7. Badge atau lozenge hanya untuk label yang memengaruhi tindakan; metadata deskriptif bukan badge
   (Atlassian lozenge, Shopify badge).
8. Halaman awal menjawab "apa yang perlu saya tindak", bukan menampilkan data mentah (NN/g dan
   Carbon dashboards).
9. Bahasa sederhana disukai juga oleh user ahli (NN/g). Untuk bahasa Indonesia, sumber resmi
   terdekat adalah pedoman lokalisasi Microsoft: kata sehari-hari, tanpa "mohon/silakan".
10. Ukur per layar: jumlah primary, jumlah pilihan utama, first-click, keberhasilan tugas, SEQ per
    tugas, dan SUS atau UMUX-Lite per rilis.

---

## 1. Layar berorientasi tujuan

### Temuan

- **Mulai dari kebutuhan user.** Prinsip desain pemerintah Inggris dimulai dengan "Service design
  starts with identifying user needs" dan menekankan bahwa membuat sesuatu sederhana untuk dipakai
  adalah kerja yang lebih berat
  ([GOV.UK Government design principles](https://www.gov.uk/guidance/government-design-principles),
  diperbarui 2 April 2025).
- **Kebutuhan ditulis sebagai masalah, bukan fitur.** Format "I need/want/expect to… So that…";
  kebutuhan yang baik "focus on the user's problem rather than possible solutions"
  ([GOV.UK Service Manual: Learning about users and their needs](https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs),
  diperbarui 23 Maret 2017).
- **Jobs-to-be-done dan persona saling melengkapi.** Tujuan pada persona setara dengan "job" yang
  dikerjakan user dengan bantuan produk
  ([NN/g, Personas vs. Jobs-to-Be-Done, 6 Agu 2017](https://www.nngroup.com/articles/personas-jobs-be-done/)).
- **Satu hal per halaman sebagai titik awal.** Setiap halaman berisi satu informasi, satu keputusan,
  atau satu pertanyaan. Ini membantu user memahami apa yang diminta, fokus, pulih dari error, dan
  memakai ponsel. Pengecualiannya penting untuk Palemo: riset bisa menunjukkan bahwa halaman boleh
  digabung, misalnya pada layanan internal untuk user yang mengulang dan berpindah tugas dengan cepat
  ([GOV.UK Service Manual: Structuring forms](https://www.gov.uk/service-manual/design/form-structure),
  diperbarui 7 Agu 2018;
  [GOV.UK Design System: Question pages](https://design-system.service.gov.uk/patterns/question-pages/)).
- **Satu aksi utama.** "Avoid using multiple default buttons on a single page", karena lebih dari
  satu ajakan utama "makes it harder for users to know what to do next"; sebelum menambah banyak
  tombol sekunder, sederhanakan halaman
  ([GOV.UK Design System: Button](https://design-system.service.gov.uk/components/button/)).
  Atlassian: "Only include one primary button or call to action (CTA) in a page or area"
  ([Atlassian Button usage](https://atlassian.design/components/button/usage)). Carbon: "Each page
  should have only one primary button", dengan pengecualian alur sementara seperti panel samping
  yang punya primary sendiri; grup tombol berisi dua atau tiga aksi
  ([Carbon Button usage](https://carbondesignsystem.com/components/button/usage/)).
- **Tujuan halaman terlihat dari judul.** COGA 4.2.1: "Use a clear title or heading that summarizes
  the purpose of a page"; 4.3.4: "Make key content visually stand out"
  ([W3C, Making Content Usable for People with Cognitive and Learning Disabilities, Working Group Note 29 Apr 2021](https://www.w3.org/TR/coga-usable/)).

### Aturan untuk Palemo

| ID | Aturan | Cek |
|---|---|---|
| T1 | Setiap layar punya pernyataan tujuan satu baris di rencana web: role, "Saya perlu … agar …", satu tugas utama, dan aksi utama. | Pernyataan tujuan ada di [PLAN.md](../../../docs/plans/web-screen-map.md) sebelum layar dibangun. |
| T2 | Paling banyak satu tombol primary per halaman. Sheet, dialog, atau panel samping yang sedang terbuka boleh punya satu primary sendiri. | Hitung tombol varian `default` per tampilan. |
| T3 | Paling banyak tiga tombol terlihat di header atau toolbar satu area (satu primary dan paling banyak dua sekunder). Aksi lain masuk menu **Lainnya**. *Aturan proyek*, diturunkan dari batas grup tombol Carbon (dua atau tiga aksi). | Hitung tombol terlihat di header pada 1280 px. |
| T4 | `<h1>` menyebut objek atau tugas, bukan nama fitur generik ("Antrean review", bukan "Dashboard"). | Baca `<h1>` tanpa konteks lain: tugasnya bisa ditebak. |
| T5 | Dua tugas di satu layar hanya boleh bila journey menunjukkan role itu berpindah antara keduanya berulang kali dalam satu sesi. Alasannya dicatat di rencana web. | Layar dengan dua tugas punya catatan alasan dan journey pendukung. |

### Status di UX-GUIDELINES

- **Sudah**: [Satu halaman, satu pekerjaan](../../../docs/design/navigation.md#satu-halaman-satu-pekerjaan),
  [Satu tombol utama per tampilan](../../../docs/design/ui-messages.md#satu-tombol-utama-per-tampilan),
  [Satu header detail](../../../docs/design/detail-pages.md#satu-header-detail),
  [Setiap layar tercatat di rencana web](../../../docs/design/navigation-pages-and-settings.md#setiap-layar-tercatat-di-rencana-web-sebelum-dibangun).
- **Bertentangan (kecil)**: di bagian [Prinsip](../../../docs/design/README.md#prinsip), "satu tombol primary"
  diberi status P (panduan praktisi), padahal aturan yang sama di bagian Penulisan UI berstatus V
  dengan sumber GOV.UK. Atlassian dan Carbon juga menyatakannya; statusnya bisa dinaikkan ke V.
- **Belum ada**: pernyataan kebutuhan user per layar (T1), batas jumlah tombol sekunder yang
  terlihat (T3), dan syarat bukti untuk menggabungkan dua tugas (T5).

---

## 2. Beban kognitif

### Temuan

- **Beban ekstra harus dibuang.** Beban kognitif adalah sumber daya mental untuk mengoperasikan
  sistem. Beban ekstra adalah pemrosesan yang memakai sumber daya mental tanpa membantu memahami
  isi. Tiga saran: hindari kekacauan visual, pakai model mental yang sudah dikenal, dan ambil alih
  tugas dari user ("every task you eliminate leaves more mental resources…")
  ([NN/g, Minimize Cognitive Load, 22 Des 2013](https://www.nngroup.com/articles/minimize-cognitive-load/)).
- **Hick's law.** Semakin banyak pilihan, semakin lama user memutuskan. NN/g menyatakan menu
  panjang tetap bisa dipakai bila dikombinasikan dengan teknik lain
  ([NN/g video, Hick's Law: Designing Long Menu Lists, 6 Jul 2018](https://www.nngroup.com/videos/hicks-law-long-menus/);
  hanya ringkasan yang terverifikasi, bukan transkrip).
- **Kelebihan pilihan.** "As the number of choices increases, so does the effort required…";
  jumlah opsi yang wajar bergantung pada konteks dan keahlian user, tanpa angka tetap
  ([NN/g, Simplicity Wins over Abundance of Choice, 22 Nov 2015](https://www.nngroup.com/articles/simplicity-vs-choice/)).
- **Chunking dan mitos 7±2.** Konten dipecah menjadi unit bermakna yang terpisah secara visual.
  Batas memori kerja sering disalahpahami: "there are no usability gains to be made by limiting
  the number of menu items to seven", karena menu memakai pengenalan, bukan ingatan
  ([NN/g, How Chunking Helps Content Processing, 20 Mar 2016](https://www.nngroup.com/articles/chunking/)).
- **Pengenalan lebih mudah dari mengingat.** Tampilkan informasi dan fungsi; tampilkan riwayat dan
  item terakhir; ganti tutorial umum dengan petunjuk kontekstual; beri label teks pada ikon
  ([NN/g, Memory Recognition and Recall in User Interfaces, 15 Jan 2024](https://www.nngroup.com/articles/recognition-and-recall/)).
- **Progressive disclosure.** Tampilkan beberapa opsi penting dulu, sisanya atas permintaan.
  "Designs that go beyond 2 disclosure levels typically have low usability". Semua yang sering
  dibutuhkan harus tampil di tingkat pertama, jalan ke tingkat kedua harus jelas, dan label pemicu
  harus memberi ekspektasi yang jelas. Prioritas fitur ditentukan dari analisis tugas dan data
  frekuensi pemakaian, dilengkapi uji usability
  ([NN/g, Progressive Disclosure, 3 Des 2006](https://www.nngroup.com/articles/progressive-disclosure/)).
- **Staged disclosure.** Opsi tampil hanya saat relevan dengan tugas, misalnya pengaturan lanjutan
  muncul setelah opsi terkait dipilih. Wizard cocok bila langkahnya independen
  ([NN/g, 8 Design Guidelines for Complex Applications, 8 Nov 2020](https://www.nngroup.com/articles/complex-application-design/);
  [NN/g, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)).
- **Batas pilihan dan memori untuk user dengan hambatan kognitif.** COGA 4.6.3: "Provide users
  with five or less main choices on each screen and remove unnecessary content". COGA 4.7.5:
  proses tidak boleh menuntut user mengingat atau menghitung; setiap langkah memuat informasi yang
  dibutuhkan untuk lanjut ([W3C COGA](https://www.w3.org/TR/coga-usable/)).

### Aturan untuk Palemo

| ID | Aturan | Cek |
|---|---|---|
| K1 | Paling banyak lima pilihan utama di area konten per layar. Pilihan utama = tombol aksi, tab, atau kontrol tampilan tingkat atas. Navigasi shell, baris tabel, dan field form tidak dihitung. Sumber: COGA 4.6.3. | Hitung pilihan utama di 1280 px dan 360 px. |
| K2 | Progressive disclosure paling banyak dua tingkat: layar → menu, sheet, popover, atau **Field lain**. Tidak ada menu yang membuka menu, atau sheet yang membuka sheet berisi pilihan lagi. | Dari setiap layar, setiap aksi tercapai dalam paling banyak dua pembukaan. |
| K3 | Penempatan di tingkat pertama berdasarkan frekuensi per role (dari journey dan, bila ada, data pemakaian), bukan urutan field API. | Setiap aksi di tingkat pertama dipakai di minimal satu journey role utama layar itu. |
| K4 | Pemicu disclosure diberi label isi ("Field lain (4)", "Riwayat"), bukan hanya ikon tanpa teks kecuali menu generik **⋯**. | Baca semua pemicu: isinya bisa ditebak dari label. |
| K5 | User tidak diminta mengingat atau menghitung: nilai saat ini, total, dan sisa selalu ditampilkan (mis. total bobot, sisa checklist). | Cari field yang menuntut user menghitung sendiri. |
| K6 | Jangan memotong navigasi atau menu hanya demi angka 7. Kelompokkan bila panjang. | Tinjau keputusan pemangkasan menu: alasannya bukan "7±2". |

### Status di UX-GUIDELINES

- **Sudah**: **Field lain** untuk field kosong
  ([Isi utama dan panel metadata](../../../docs/design/detail-pages.md#isi-utama-dan-panel-metadata)), menu
  **Lainnya** untuk aksi sekunder, total bobot berjalan (K5), **Halaman terbuka** sebagai riwayat
  (pengenalan), sidebar dikelompokkan bila lebih dari 7 item (sejalan dengan K6),
  [Urutan bagian menurut frekuensi](../../../docs/design/detail-pages.md#urutan-bagian-menurut-frekuensi) (K3).
- **Belum ada**: batas pilihan utama per layar (K1), batas dua tingkat disclosure (K2), dan aturan
  label pemicu disclosure (K4).

---

## 3. Kepadatan informasi, ruang kosong, dan hierarki

### Temuan

- **Minimalis berarti sinyal, bukan gaya datar.** Heuristik #8 menolak informasi yang tidak
  relevan atau jarang dibutuhkan. "Every extra unit of information in an interface competes with
  the relevant units." Desain yang tampak minimal tetapi menghilangkan informasi yang dibutuhkan
  juga gagal
  ([NN/g, Aesthetic and Minimalist Design, 24 Jan 2021](https://www.nngroup.com/articles/aesthetic-minimalist-design/)).
- **Aplikasi kompleks.** Kurangi tampilan kekacauan tanpa mengurangi kemampuan; aplikasi kompleks
  harus melayani user baru dan ahli sekaligus; informasi pendukung dibuka tanpa meninggalkan layar
  utama; membuang elemen nonesensial sama efektifnya dengan menonjolkan yang penting
  ([NN/g, 8 Design Guidelines for Complex Applications](https://www.nngroup.com/articles/complex-application-design/)).
- **Kepadatan yang disengaja.** Carbon menetapkan lima tinggi baris tabel: 24, 32, 40 (bawaan),
  48, dan 64 px. Ukuran 24 px untuk tata letak sangat padat; 40 px dipakai bila tidak ada kebutuhan
  khusus. Carbon tidak memberi panduan toggle kepadatan oleh user
  ([Carbon Data table usage](https://carbondesignsystem.com/components/data-table/usage/)).
  Tidak ditemukan sumber primer yang mendukung atau menolak pengaturan kepadatan oleh user.
- **Informasi terlalu padat membingungkan.** Fluent 2: "Too much dense information can also be
  disorienting and overwhelming"; "White space lets the eye rest"; elemen dengan ruang lebih lebar
  menarik fokus ([Microsoft Fluent 2, Layout](https://fluent2.microsoft.design/layout); tanggal
  halaman tidak tercantum).
- **Kedekatan mengelompokkan.** Kedekatan bisa mengalahkan warna dan bentuk; ruang kosong
  menyatukan atau memisahkan; elemen yang jauh dianggap kurang terkait dan bisa terlewat
  ([NN/g, Proximity Principle in Visual Design, 2 Agu 2020](https://www.nngroup.com/articles/gestalt-proximity/)).
  Apple: "Group related items…" dengan ruang negatif, bentuk kontainer, atau garis pemisah; "Order
  content by relative importance" dan letakkan yang terpenting di atas dan sisi awal
  ([Apple HIG, Layout](https://developer.apple.com/design/human-interface-guidelines/layout); dibaca
  lewat endpoint data dokumentasi Apple).
- **Hierarki visual.** Paling banyak tiga ukuran teks, paling banyak dua elemen besar, warna terang
  hangat hanya untuk peringatan atau error, kontainer (border, latar) dipakai hemat. Squint test
  (memicingkan mata atau mengaburkan) menunjukkan pengelompokan dan penekanan
  ([NN/g, Visual Hierarchy in UX, 17 Jan 2021](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/)).
- **Pola memindai.** Pola layer-cake (membaca heading lalu isi yang dibutuhkan) adalah cara memindai
  paling efektif. Pola F muncul pada teks tanpa format dan membuat isi di kanan terlewat
  ([NN/g, Text Scanning Patterns, 25 Agu 2019](https://www.nngroup.com/articles/text-scanning-patterns-eyetracking/);
  [NN/g, F-Shaped Pattern, 12 Nov 2017](https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/)).
- **Tabel.** Kolom pertama adalah identitas yang bisa dibaca; kolom diurutkan menurut kepentingan;
  menyembunyikan dan mengurutkan kolom harus mudah, dengan indikator bila ada kolom tersembunyi
  ([NN/g, Data Tables: Four Major User Tasks, 3 Apr 2022](https://nngroup.com/articles/data-tables)).
- **Contoh produk.** Desain ulang Linear 2024 bertujuan "reduce visual noise, maintain visual
  alignment, and increase the hierarchy and density of navigation elements", antara lain dengan
  membatasi warna aksen pada chrome
  ([Linear, How we redesigned the Linear UI (part II), 28 Mar 2024](https://linear.app/now/how-we-redesigned-the-linear-ui)).

### Aturan untuk Palemo

| ID | Aturan | Cek |
|---|---|---|
| D1 | Squint test: saat layar dikaburkan, tepat satu area dominan (tugas utama) dan paling banyak dua elemen berukuran besar. | Screenshot 1280 px dengan blur 6–8 px; tandai area yang menonjol. |
| D2 | Di area konten, paling banyak tiga ukuran teks di luar `<h1>`. | Inspect: hitung `font-size` berbeda di area konten. |
| D3 | Kelompok dipisah dengan spasi dari token, bukan border atau kartu tambahan. Kartu tidak berada di dalam kartu. *Aturan proyek*, dari NN/g (kontainer dipakai hemat) dan Fluent 2 (spasi memisahkan tanpa garis). | Cari `Card` bersarang dan border di dalam kartu. |
| D4 | Kepadatan per jenis layar: tabel kerja (User, Log audit, KPI) memakai baris setara 40 px (bawaan Carbon) dan boleh 32 px; layar beranda dan detail memakai jarak bawaan. Tidak ada toggle kepadatan sampai ada bukti dari user. | Ukur tinggi baris tabel; tidak ada toggle kepadatan baru tanpa catatan riset. |
| D5 | Tabel menampilkan paling banyak 7 kolom di 1280 px secara default. Kolom tambahan bisa dibuka lewat kontrol kolom dengan indikator "n kolom tersembunyi". *Aturan proyek* (batas angka), arah dari NN/g data tables. | Hitung kolom default di 1280 px. |
| D6 | Setiap bagian punya heading kata benda dengan kata kunci di depan, sehingga layar bisa dipindai dengan pola layer-cake. Tidak ada paragraf tanpa heading di atas lipatan. | Baca hanya heading: isi layar bisa dipahami. |
| D7 | Warna kuat (merah, oranye, aksen penuh) hanya untuk status yang menuntut tindakan. Chrome navigasi memakai warna netral. | Hitung elemen berwarna kuat di atas lipatan; setiap elemen punya alasan tindakan. |

### Status di UX-GUIDELINES

- **Sudah**: token spacing dan radius, heading kata benda pendek
  ([Heading berupa kata benda pendek dan paralel](../../../docs/design/ui-writing.md#heading-berupa-kata-benda-pendek-dan-paralel)),
  kolom tabel diurutkan menurut prioritas untuk ponsel
  ([Penerapan per layar](../../../docs/design/data-tables.md#penerapan-per-layar)), merah bukan untuk lama menunggu
  atau beban kerja.
- **Bertentangan**: bagian [Tujuan, objective, KPI, dan editor bobot](../../../docs/design/screen-patterns.md#tujuan-objective-kpi-dan-editor-bobot)
  menetapkan 10 kolom KPI (nama, satuan, nilai awal, target, realisasi, capaian %, bobot %,
  penanggung jawab, sumber realisasi, risiko), sedangkan tabel
  [Penerapan per layar](../../../docs/design/data-tables.md#penerapan-per-layar) menetapkan 8 kolom tanpa satuan dan
  nilai awal. Selain tidak konsisten, 10 kolom default melebihi D5 dan berlawanan dengan arahan NN/g
  (kolom menurut kepentingan, sisanya bisa dibuka). Penilaian ini inferensi dari sumber.
- **Belum ada**: squint test (D1), batas ukuran teks (D2), larangan kartu bersarang (D3), kebijakan
  kepadatan (D4), batas kolom default dan kontrol kolom (D5).

---

## 4. Navigasi dan orientasi

### Temuan

- **"Di mana saya" sama penting dengan "ke mana saya bisa pergi".** "Navigation should not only
  show where you can go but also where you are now." User bisa masuk ke halaman mana pun, jadi
  setiap halaman butuh konteks sendiri
  ([NN/g, Navigation: You Are Here, 25 Okt 2015](https://www.nngroup.com/articles/navigation-you-are-here/)).
- **Pedoman menu.** Jangan sembunyikan navigasi bila ruang cukup ("Out of sight means out of
  mind"); tunjukkan lokasi saat ini (kesalahan paling umum); pakai label yang dikenal, bukan istilah
  internal; letakkan kata kunci di depan label
  ([NN/g, Menu-Design Checklist, 7 Jun 2024](https://www.nngroup.com/articles/menu-design/)).
- **Information scent.** Label tautan adalah deskripsi singkat dan akurat dari tujuannya. Label
  seperti "More" atau "Learn more" punya scent rendah
  ([NN/g, Information Scent, 2 Feb 2020](https://www.nngroup.com/articles/information-scent/)).
- **Jumlah item.** Tidak ada sumber primer yang menetapkan batas 7 untuk menu (lihat
  [topik 2](#2-beban-kognitif)). Batas yang terverifikasi berlaku untuk bar navigasi bawah
  (3–5 item), dan sudah dicatat di UX-GUIDELINES dengan sumber Android dan Apple HIG.
- **COGA.** 4.2.4: breadcrumb, tombol "bagaimana saya sampai di sini", atau heading untuk orientasi;
  4.3.1: tugas dan fitur terpenting menonjol dan mudah ditemukan; 4.6.2: alur hanya berisi langkah
  minimum ([W3C COGA](https://www.w3.org/TR/coga-usable/)).

### Aturan untuk Palemo

Setiap layar menjawab tiga pertanyaan tanpa scroll di 360 px dan 1280 px:

| ID | Pertanyaan | Aturan | Cek |
|---|---|---|---|
| N1 | Di mana saya? | Satu item navigasi aktif (`aria-current`), `<h1>` objek, dan breadcrumb atau tautan induk di level ketiga. | Buka layar dari tautan langsung (bukan dari navigasi): ketiganya terlihat. |
| N2 | Apa yang bisa saya lakukan di sini? | Aksi utama terlihat di viewport pertama. | Screenshot viewport pertama di 360 px memuat aksi utama. |
| N3 | Apa berikutnya? | Setelah aksi utama selesai, layar menunjukkan langkah berikutnya: item berikutnya, tautan ke objek hasil, atau kembali ke daftar dengan filter yang sama. | Jalankan aksi utama; ada satu jalan lanjut yang jelas. |
| N4 | — | Label navigasi dan tautan memakai kata dari glosarium dan menyebut tujuan. Tidak ada "Lihat selengkapnya" atau "Klik di sini" tanpa objek. | Cari string "selengkapnya", "di sini", "More". |

### Status di UX-GUIDELINES

- **Sudah**: [Satu navigasi utama per breakpoint](../../../docs/design/navigation.md#rel-dan-panel-yang-sama-di-setiap-lebar)
  dengan `aria-current`, [Sidebar dua level dan breadcrumb di level ketiga](../../../docs/design/navigation.md#sidebar-dua-level-dan-breadcrumb-di-level-ketiga),
  [Lebar navigasi terbatas](../../../docs/design/navigation.md#lebar-navigasi-terbatas) (sidebar sekarang 5–8
  item per role di `src/app/navigation.ts`, dalam batas 10),
  [Tautan menyebut tujuannya](../../../docs/design/ui-messages.md#tautan-menyebut-tujuannya), glosarium, review
  berikutnya terbuka setelah keputusan (N3 untuk antrean review).
- **Belum ada**: N3 sebagai aturan umum untuk semua layar (saat ini hanya untuk antrean review), dan
  pemeriksaan "masuk dari tautan langsung" (N1).

---

## 5. Halaman detail: apa yang tampil dan apa yang disembunyikan

### Temuan

- **Default berdasarkan frekuensi.** Semua yang sering dibutuhkan tampil di tingkat pertama; fitur
  jarang dipakai ke tingkat kedua ([NN/g, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)).
  Informasi pendukung dibuka tanpa meninggalkan layar utama
  ([NN/g, Complex Applications, guideline 7](https://www.nngroup.com/articles/complex-application-design/)).
- **Lozenge dan badge bukan dekorasi.** Atlassian: lozenge untuk label penting yang memengaruhi
  prioritas, tindakan, atau interpretasi; "Don't use lozenges for descriptive metadata that only
  classifies or categorizes — use a tag instead"; "Don't overuse filled icons as it reduces the
  impact of critical status indicators"
  ([Atlassian Lozenge usage](https://atlassian.design/components/lozenge/usage)). Shopify: badge
  untuk status objek atau klasifikasi buatan sistem, diletakkan di samping item yang dijelaskan,
  di tabel dalam kolom sendiri, dengan tone yang konsisten untuk status yang sama; bukan untuk tag
  buatan user ([Shopify App Home, Badge](https://shopify.dev/docs/api/app-home/v1.1/web-components/feedback-and-status-indicators/badge.md)).
  Tidak ada sumber yang menetapkan jumlah maksimum badge per item.
- **Keadaan kosong.** Keadaan kosong total membingungkan; pakai keadaan kosong untuk status sistem,
  petunjuk belajar kontekstual, dan jalan langsung ke tugas yang mengisinya
  ([NN/g, Designing Empty States in Complex Applications, 19 Sep 2021](https://www.nngroup.com/articles/empty-state-interface-design/)).
- **Edit di tempat.** Inline edit untuk field yang berdiri sendiri, bukan di dalam form; tampilan
  baca dan edit bergaya identik ([Atlassian Inline edit usage](https://atlassian.design/components/inline-edit/usage)).

### Aturan untuk Palemo

| ID | Aturan | Cek |
|---|---|---|
| H1 | Tampil secara default: header (judul, satu badge status, aksi utama), paling banyak 5 fakta kunci, dan bagian kerja harian role utama. Di balik menu, sheet, atau bagian terlipat: metadata jarang, ID, riwayat lengkap, aksi jarang. | Untuk role utama, setiap elemen di atas lipatan dipakai di journey hariannya. |
| H2 | Badge hanya untuk status atau risiko yang mengubah tindakan. Asal, kategori, satuan, dan jenis ditulis sebagai teks biasa (pasangan label-nilai). | Setiap badge di layar menjawab "apa yang harus saya lakukan berbeda karena ini?". |
| H3 | Paling banyak dua badge per baris daftar atau kartu, dan paling banyak dua di header detail (status dan risiko). *Aturan proyek*; sumber hanya menyatakan "jangan berlebihan". | Hitung badge per baris dan di header. |
| H4 | Badge memakai kolom sendiri di tabel dan tone yang sama untuk status yang sama di semua layar. | Bandingkan tone satu status di tiga layar. |
| H5 | Bagian kosong di halaman detail tampil satu baris (judul bagian, satu kalimat, satu aksi), bukan kartu setinggi bagian berisi. | Buka record baru tanpa anak: tinggi bagian kosong ≤ satu baris konten. |

### Status di UX-GUIDELINES

- **Sudah**: [Satu header detail](../../../docs/design/detail-pages.md#satu-header-detail),
  [Ringkasan fakta kunci](../../../docs/design/detail-pages.md#ringkasan-fakta-kunci) (≤ 5 pasangan, tidak
  mengulang status), [Isi utama dan panel metadata](../../../docs/design/detail-pages.md#isi-utama-dan-panel-metadata),
  [Bagian dulu, tab hanya bila berat](../../../docs/design/detail-pages.md#bagian-dulu-tab-hanya-bila-berat),
  [Keadaan kosong berisi judul, satu kalimat, dan satu aksi](../../../docs/design/ui-messages.md#keadaan-kosong-berisi-judul-satu-kalimat-dan-satu-aksi),
  [Model edit sesuai ukuran](../../../docs/design/detail-pages.md#model-edit-sesuai-ukuran),
  [State tanggal dipisah dari status risiko](../../../docs/design/ui-messages.md#tenggat-tugas-dipisah-dari-tanda-terlambat).
- **Bertentangan (perlu dicek di layar)**: kartu **Pekerjaan saya** memuat asal task, status, dan
  tenggat; bila asal ditampilkan sebagai badge, itu metadata deskriptif yang menurut Atlassian
  bukan lozenge (H2). Pedoman tidak menyebut bentuknya.
- **Belum ada**: kriteria kapan sesuatu menjadi badge (H2), batas badge per baris (H3), aturan
  bagian kosong yang ringkas di detail (H5).

---

## 6. Beranda dan dashboard per role

### Temuan

- **Dashboard operasional dibaca sekilas.** Dashboard operasional memberi informasi penting dengan
  cepat saat user mengerjakan tugas yang sensitif waktu, "with a minimum of interaction or
  cognitive processing". Panjang dan posisi untuk besaran; warna bukan untuk besaran
  ([NN/g, Dashboards: Making Charts and Graphs Easier to Understand, 18 Jun 2017](https://www.nngroup.com/articles/dashboards-preattentive/)).
- **Batasi metrik dan urutkan menurut kepentingan.** Carbon: dashboard presentasi menunjukkan
  status KPI saat ini; buang semua yang mengganggu dan batasi metrik; "Non-essential information
  should be provided as needed"; data terpenting kontras tertinggi dan area terbesar, di atas
  ([Carbon, Dashboards](https://carbondesignsystem.com/data-visualization/dashboards)).
- **Tugas terpenting menonjol.** COGA 4.3.1 ([W3C COGA](https://www.w3.org/TR/coga-usable/)).
- **Riwayat membantu melanjutkan tugas.** Tampilkan halaman dan item yang baru dibuka
  ([NN/g, Recognition and Recall](https://www.nngroup.com/articles/recognition-and-recall/)).

### Aturan untuk Palemo

| ID | Aturan | Cek |
|---|---|---|
| B1 | Beranda setiap role dimulai dengan daftar "perlu tindakan" milik role itu (task jatuh tempo, review menunggu, KPI terlambat diisi, objective berisiko). Setiap item membuka tempat tindakannya dengan satu klik. | Di viewport pertama beranda, item paling atas adalah sesuatu yang bisa ditindak. |
| B2 | Paling banyak 5 angka ringkasan (tile atau metrik) di viewport pertama. *Aturan proyek*, sejalan dengan COGA 4.6.3 dan Carbon "limit metrics". | Hitung tile dan angka besar di atas lipatan. |
| B3 | Setiap angka ringkasan bisa diklik ke daftar yang menjelaskannya. Angka tanpa tindakan atau drill-down dipindah ke halaman analitik. | Klik setiap angka ringkasan. |
| B4 | Eksplorasi (filter banyak, grafik tren) ada di halaman analitik terpisah (Beban kerja, Durasi project), bukan di beranda. | Beranda tidak punya lebih dari satu filter. |
| B5 | Bagian yang kosong di beranda tidak ditampilkan, kecuali bila seluruh beranda kosong. | Akun tanpa item: hanya satu keadaan kosong. |

### Status di UX-GUIDELINES

- **Sudah**: [Halaman awal per role](../../../docs/design/navigation.md#halaman-awal-per-role), prinsip
  "Journey dulu", [Dashboard](../../../docs/design/screen-patterns.md#dashboard) (bar dan garis, tanpa gauge atau donut,
  divisi berisiko di atas), bagian **KPI yang perlu diperbarui** hanya tampil bila ada isinya (B5).
- **Bertentangan (inferensi)**: beranda supervisor adalah **Divisi saya** (progres divisi), dan
  review yang menunggu hanya muncul sebagai badge di navigasi. Menurut B1, review yang menunggu
  adalah item "perlu tindakan" utama supervisor dan sebaiknya tampil di atas beranda, bukan hanya di
  navigasi. Halaman Divisi juga memuat visi, misi, objective per misi, dan tabel KPI, sehingga
  lebih dekat ke halaman referensi daripada beranda operasional.
- **Bertentangan (ringan)**: **Pekerjaan saya** memuat tiga bagian berurutan (KPI yang perlu
  diperbarui, daftar task, **KPI saya**). Dua bagian pertama sesuai B1; **KPI saya** untuk tahun
  berjalan adalah informasi status, dan bisa dipindah ke tautan atau halaman sendiri bila layar
  terasa penuh.
- **Belum ada**: batas jumlah metrik (B2), syarat setiap angka bisa ditindaklanjuti (B3).

---

## 7. Form, default, dan aksi

### Temuan

- **Default yang membantu.** User jarang mengubah default; isi field dengan nilai yang paling umum
  bila bisa diprediksi; hindari default arbitrer seperti urutan alfabet
  ([NN/g, The Power of Defaults, 25 Sep 2005](https://www.nngroup.com/articles/the-power-of-defaults/)).
- **Inline edit vs form.** Lihat [topik 5](#5-halaman-detail-apa-yang-tampil-dan-apa-yang-disembunyikan).
- **Konfirmasi hanya untuk konsekuensi serius.** "Do not use confirmation dialogs for routine
  actions"; konfirmasi yang terlalu sering membuat user menyetujui tanpa membaca; label tombol
  merangkum hasilnya; sediakan urungkan sebisa mungkin
  ([NN/g, Confirmation Dialogs, 18 Feb 2018](https://www.nngroup.com/articles/confirmation-dialog/)).
- **Pengelompokan form.** Field yang dikelompokkan ke bagian bermakna terasa lebih ringan
  ([NN/g, Proximity Principle](https://www.nngroup.com/articles/gestalt-proximity/)).
- **Jalur kritis pendek.** COGA 4.6.2: alur hanya berisi langkah minimum
  ([W3C COGA](https://www.w3.org/TR/coga-usable/)).

### Aturan untuk Palemo

| ID | Aturan | Cek |
|---|---|---|
| F1 | Setiap field yang nilainya bisa diprediksi diisi default dari konteks (divisi dari `/me`, induk dari halaman asal, tahun berjalan, PIC = user yang membuat bila itu kasus paling umum). Default tidak boleh nilai pertama daftar tanpa alasan. | Buka setiap form "baru" dari konteksnya; hitung field yang harus diisi manual. |
| F2 | Jumlah langkah journey utama setiap role dicatat dan tidak bertambah tanpa alasan tertulis. | Bandingkan jumlah klik di journey sebelum dan sesudah perubahan. |
| F3 | Konfirmasi hanya untuk aksi yang tidak bisa dibalik atau berdampak luas; aksi yang bisa dibalik memakai Urungkan. | Hitung dialog konfirmasi dalam satu journey; setiap dialog punya alasan "tidak bisa dibalik". |

### Status di UX-GUIDELINES

- **Sudah**: [Konfirmasi dan urungkan](../../../docs/design/interaction-and-motion.md#konfirmasi-dan-urungkan) (F3),
  [Model edit sesuai ukuran](../../../docs/design/detail-pages.md#model-edit-sesuai-ukuran), WCAG 3.3.7 dengan
  divisi default dari `/me`, form satu kolom, satu tombol primary per form.
- **Belum ada**: aturan umum "default = nilai paling umum" (F1) dan pencatatan jumlah langkah
  journey (F2).

---

## 8. Penulisan UI dan bahasa jelas

### Temuan

- **User ahli juga butuh bahasa sederhana.** Pembaca berpendidikan tinggi "crave succinct
  information that is easy to scan"; jargon memperlambat; istilah teknis boleh bila kelompok ahli
  berbagi kosakata yang sama, tetapi pastikan audiens memang mengenalnya
  ([NN/g, Plain Language Is for Everyone, Even Experts, 8 Okt 2017](https://www.nngroup.com/articles/plain-language-experts/)).
- **Kata umum dan teks ringkas.** COGA 4.4.1: "Use common and clear words in all content". COGA
  4.4.5: paragraf pendek, satu topik per paragraf, pertimbangkan memecah paragraf di atas 50 kata,
  pakai daftar untuk tiga item atau lebih ([W3C COGA](https://www.w3.org/TR/coga-usable/)).
- **Label navigasi tanpa istilah internal** ([NN/g, Menu-Design Checklist](https://www.nngroup.com/articles/menu-design/)).
- **Panduan bahasa Indonesia.** Sumber resmi terdekat yang ditemukan adalah *Indonesian
  Localization Style Guide* dari Microsoft
  ([PDF](https://download.microsoft.com/download/c/2/8/c2804555-f6ed-4db9-9e3b-ddf754159bd3/ind-idn-StyleGuide.pdf);
  tanggal versi tidak tercantum di teks yang terbaca). Isinya:
  - gaya umum "clear, friendly and concise", menyerupai percakapan sehari-hari, bukan bahasa formal
    teknis;
  - kata pendek yang dipakai sehari-hari: "butuh" atau "perlu" alih-alih "membutuhkan" atau
    "memerlukan", "ponsel" alih-alih "telepon selular";
  - hindari nada yang terlalu formal; untuk "Please", hindari "Tolong, mohon, silakan";
  - "Use plain language. Use straightforward, concrete, and familiar words"; paragraf pendek dan
    kalimat sederhana, "aim for one verb per sentence";
  - rujukan normatif: KBBI, PUEBI, Pedoman Umum Pembentukan Istilah, dan Tata Bahasa Baku Bahasa
    Indonesia.
- **Pedoman pemerintah Indonesia tidak ditemukan.** Pencarian untuk pedoman bahasa jelas atau UX
  writing dari Badan Bahasa, Komdigi, Kemenkeu, dan INA Digital tidak menemukan dokumen resmi.
  Badan Bahasa menerbitkan EYD edisi V (2022), tetapi itu pedoman ejaan, bukan pedoman bahasa
  sederhana. Klaim tentang pedoman bahasa jelas pemerintah Indonesia tidak bisa dikonfirmasi.

### Aturan untuk Palemo

| ID | Aturan | Cek |
|---|---|---|
| W1 | Pilih kata sehari-hari yang pendek bila maknanya sama ("perlu", bukan "memerlukan"; "ubah", bukan "melakukan perubahan"). | Cari pola "melakukan …", "memerlukan", "membutuhkan" di katalog `id`. |
| W2 | Satu kalimat berisi satu kata kerja utama; teks bantu paling banyak satu kalimat. | Baca semua `FieldDescription` dan keadaan kosong. |
| W3 | Tidak ada "mohon", "silakan", atau "tolong" di UI. | Cari ketiga kata di katalog `id`. |
| W4 | Istilah Inggris hanya bila tercantum di glosarium dengan alasan (mis. "task", "review", "KPI"). Istilah internal tim tidak muncul di UI. | Bandingkan string baru dengan glosarium. |

### Status di UX-GUIDELINES

- **Sudah**: [Label, bukan kalimat](../../../docs/design/ui-writing.md#label-bukan-kalimat),
  [Tanpa sapaan, permohonan, maaf, atau tanda seru](../../../docs/design/ui-writing.md#tanpa-sapaan-permohonan-maaf-atau-tanda-seru)
  (W3), [Tidak lucu, kata pendek dan polos](../../../docs/design/ui-writing.md#tidak-lucu-kata-pendek-dan-polos)
  (sejalan dengan W1), [Glosarium](../../../docs/design/glossary.md#glosarium) (W4),
  [Aturan sistem di tooltip, popover, atau halaman bantuan](../../../docs/design/ui-writing.md#aturan-sistem-di-tooltip-popover-atau-halaman-bantuan),
  [Hapus teks yang tidak dibutuhkan](../../../docs/design/ui-writing.md#hapus-teks-yang-tidak-dibutuhkan).
  Pedoman Palemo lebih ketat dari sumber dalam satu hal: keadaan kosong dibatasi satu kalimat
  (Atlassian dan Primer membolehkan 1–2), dan ini sejalan dengan COGA 4.4.5.
- **Belum ada**: rujukan ke pedoman lokalisasi Microsoft untuk bahasa Indonesia, contoh kata
  sehari-hari vs kata formal (W1), dan aturan satu kata kerja per kalimat (W2).

---

## 9. Ukuran yang bisa diperiksa per layar

### Temuan

- **Tingkat keberhasilan tugas** adalah persentase user yang menyelesaikan tugas; keberhasilan
  sebagian dilaporkan dengan label kata, bukan dirata-rata sebagai angka. Tidak ada angka acuan
  umum ([NN/g, Success Rate: The Simplest Usability Metric, 17 Feb 2001](https://www.nngroup.com/articles/success-rate-the-simplest-usability-metric/)).
- **SEQ, SUS, NASA-TLX.** SEQ (Single Ease Question) ditanyakan setelah setiap tugas, skala 7
  titik. SUS terdiri dari 10 pertanyaan Likert, skor 0–100, rata-rata 68 di 500 studi, dan skor
  80 ke atas masuk 10% teratas. NASA-TLX untuk alur kompleks berisiko tinggi, kurang cocok untuk
  alur sederhana. Untuk studi sumatif: SUS setelah sesi, SEQ setelah setiap tugas
  ([NN/g, Beyond the NPS, 11 Feb 2018](https://www.nngroup.com/articles/measuring-perceived-usability/)).
- **UMUX-Lite.** Kuesioner dua item dari IBM ("This system's capabilities meet my requirements" dan
  item kemudahan pakai), dipresentasikan di CHI 2013 halaman 2099–2102
  ([Lewis, Utesch, Maher, "UMUX-LITE: when there's no time for the SUS", DBLP](https://dblp.uni-trier.de/rec/conf/chi/LewisUM13.html)).
  Teks lengkap makalah tidak dibaca; hubungan skor UMUX-Lite dengan SUS belum diverifikasi dari
  sumber primer, jadi skor UMUX-Lite dilaporkan terpisah dari SUS.
- **First-click test.** User yang klik pertamanya benar berhasil 87% dari waktu, sedangkan yang
  klik pertamanya salah hanya 46%
  ([HMRC, Getting the first click right, blog GOV.UK, 17 Jan 2019](https://lifeathmrc.blog.gov.uk/2019/01/17/getting-the-first-click-right),
  merujuk MeasuringU; halaman MeasuringU mengembalikan 403 sehingga angka ini sekunder).
- **Uji lima detik.** Studi peer-review menemukan bahwa aturan "lima detik cukup" tidak mewakili
  kognisi manusia: layar yang kompleks dengan waktu tampil terlalu pendek membuat peserta sulit
  menyebut tujuan halaman, dan waktu tampil sebaiknya disesuaikan dengan kompleksitas layar
  ([Kuric dkk., Behaviour & Information Technology 43(13), 2024](https://ideas.repec.org/a/taf/tbitxx/v43y2024i13p3209-3236.html)).
  Tidak ditemukan panduan NN/g atau sistem desain resmi tentang uji lima detik.
- **Keputusan berdasarkan data.** "Let data drive decision-making, not hunches or guesswork"
  ([GOV.UK Government design principles](https://www.gov.uk/guidance/government-design-principles)).

### Aturan untuk Palemo

| ID | Ukuran | Kapan | Target |
|---|---|---|---|
| M1 | Jumlah tombol primary per tampilan | Setiap perubahan layar | ≤ 1 |
| M2 | Jumlah pilihan utama di area konten (K1) | Setiap perubahan layar | ≤ 5 |
| M3 | Uji tujuan: tampilkan screenshot layar 5 detik (10 detik untuk tabel atau dashboard), lalu tanya "layar ini untuk apa?" dan "apa yang akan Anda klik pertama?" | Layar baru atau layar yang didesain ulang, 5 orang dari role utama | ≥ 4 dari 5 menyebut tujuan yang benar. *Aturan proyek*. |
| M4 | First-click test untuk tugas utama layar | Layar baru atau didesain ulang | ≥ 80% klik pertama benar. *Aturan proyek*. |
| M5 | Keberhasilan tugas di journey (otomatis lewat suite journey, dan manual dengan user) | Setiap putaran | 100% journey otomatis lulus; uji manual dilaporkan dengan label (berhasil, berhasil dengan kendala, gagal). |
| M6 | SEQ setelah setiap tugas utama dalam uji user | Uji user berkala | Median ≥ 5 dari 7. *Aturan proyek*. |
| M7 | SUS atau UMUX-Lite per rilis besar | Per rilis besar | SUS ≥ 68 (rata-rata industri), arah ke ≥ 80. UMUX-Lite dilaporkan sebagai skor sendiri. |

### Status di UX-GUIDELINES

- **Sudah**: setiap aturan punya baris **Cek**; [Checklist review](../../../docs/design/review-checklist.md#checklist-review)
  mewajibkan journey role berhasil dari halaman awal tanpa mengetik URL (bentuk otomatis M5);
  hitungan primary (M1) ada di beberapa aturan.
- **Belum ada**: M2, uji tujuan (M3), first-click (M4), SEQ (M6), dan SUS atau UMUX-Lite (M7).
  Pedoman saat ini hanya memeriksa kepatuhan aturan, belum mengukur pemahaman user.

---

## Ringkasan status

| Topik | Sudah | Bertentangan | Belum ada |
|---|---|---|---|
| 1. Tujuan layar | Satu pekerjaan per halaman, satu primary | Status P vs V untuk satu primary | Pernyataan kebutuhan, batas tombol sekunder |
| 2. Beban kognitif | Field lain, menu Lainnya, total bobot | — | Batas 5 pilihan utama, batas 2 tingkat disclosure |
| 3. Kepadatan | Token spasi, heading, prioritas kolom ponsel | 10 vs 8 kolom KPI; 10 kolom default | Squint test, batas ukuran teks, kartu bersarang, kebijakan kepadatan |
| 4. Navigasi | aria-current, breadcrumb, batas item | — | "Apa berikutnya" untuk semua layar |
| 5. Detail | Header, ≤ 5 fakta, Field lain, keadaan kosong | Asal task sebagai badge (perlu dicek) | Kriteria badge, batas badge, bagian kosong ringkas |
| 6. Beranda | Beranda per role, aturan grafik | Beranda supervisor tidak dimulai dari review menunggu; KPI saya di Pekerjaan saya | Batas metrik, angka harus bisa ditindak |
| 7. Form dan aksi | Konfirmasi dan urungkan, model edit | — | Default nilai paling umum, jumlah langkah |
| 8. Penulisan | Label, tanpa permohonan, glosarium | — | Rujukan Microsoft id, satu kata kerja per kalimat |
| 9. Ukuran | Baris Cek, journey gate | — | Uji tujuan, first-click, SEQ, SUS atau UMUX-Lite |

## Checklist per layar

Jalankan di 360 px dan 1280 px dengan role utama layar. Setiap butir lulus atau gagal.

1. Tujuan layar bisa ditulis sebagai "Saya perlu … agar …" untuk satu role, dan tercatat di
   rencana web (T1).
2. `<h1>` menyebut objek atau tugas; tujuan layar bisa ditebak dari `<h1>` saja (T4, COGA 4.2.1).
3. Paling banyak satu tombol primary per tampilan; dialog atau sheet yang terbuka boleh punya
   satu sendiri (T2, M1).
4. Paling banyak tiga tombol terlihat di header atau toolbar; aksi lain di menu **Lainnya** (T3).
5. Paling banyak lima pilihan utama di area konten (K1, COGA 4.6.3).
6. Setiap aksi tercapai dalam paling banyak dua pembukaan (menu, sheet, atau **Field lain**), dan
   semua aksi yang dipakai di journey harian ada di tingkat pertama (K2, K3).
7. Squint test: satu area dominan, paling banyak dua elemen besar, paling banyak tiga ukuran teks
   di area konten (D1, D2).
8. Tidak ada kartu di dalam kartu; kelompok dipisah dengan spasi (D3).
9. Tabel menampilkan paling banyak 7 kolom default di 1280 px, kolom pertama adalah identitas
   (D5).
10. Item navigasi aktif, `<h1>`, dan breadcrumb atau tautan induk terlihat saat layar dibuka dari
    tautan langsung (N1); aksi utama ada di viewport pertama (N2).
11. Setelah aksi utama, ada satu jalan lanjut yang jelas (N3).
12. Badge hanya untuk status atau risiko yang mengubah tindakan, paling banyak dua per baris atau
    header; metadata deskriptif berupa teks (H2, H3).
13. Beranda: item paling atas bisa ditindak, paling banyak 5 angka ringkasan, dan setiap angka bisa
    diklik ke daftarnya (B1–B3).
14. Teks: tidak ada "mohon/silakan/tolong", teks bantu paling banyak satu kalimat, istilah sesuai
    glosarium (W2–W4).
15. Untuk layar baru atau desain ulang: uji tujuan ≥ 4 dari 5 user dan first-click ≥ 80% (M3, M4).

## Sumber

Semua diakses 2026-12-15. Tanggal adalah tanggal terbit atau pembaruan yang tercantum di halaman.

**GOV.UK**

- [Government design principles](https://www.gov.uk/guidance/government-design-principles), diperbarui 2 Apr 2025.
- [Service Manual: Learning about users and their needs](https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs), diperbarui 23 Mar 2017.
- [Service Manual: Structuring forms](https://www.gov.uk/service-manual/design/form-structure), diperbarui 7 Agu 2018.
- [Design System: Question pages](https://design-system.service.gov.uk/patterns/question-pages/), tanggal tidak tercantum.
- [Design System: Button](https://design-system.service.gov.uk/components/button/), tanggal tidak tercantum.
- [HMRC, Getting the first click right](https://lifeathmrc.blog.gov.uk/2019/01/17/getting-the-first-click-right), 17 Jan 2019 (merujuk MeasuringU; sumber asli tidak bisa dibuka, 403).

**Nielsen Norman Group**

- [Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/), J. Nielsen, 3 Des 2006.
- [Minimize Cognitive Load to Maximize Usability](https://www.nngroup.com/articles/minimize-cognitive-load/), K. Whitenton, 22 Des 2013.
- [Memory Recognition and Recall in User Interfaces](https://www.nngroup.com/articles/recognition-and-recall/), R. Budiu, 15 Jan 2024.
- [How Chunking Helps Content Processing](https://www.nngroup.com/articles/chunking/), K. Moran, 20 Mar 2016.
- [Simplicity Wins over Abundance of Choice](https://www.nngroup.com/articles/simplicity-vs-choice/), H. Loranger, 22 Nov 2015.
- [Hick's Law: Designing Long Menu Lists (video)](https://www.nngroup.com/videos/hicks-law-long-menus/), K. Sherwin, 6 Jul 2018 (hanya ringkasan).
- [Aesthetic and Minimalist Design](https://www.nngroup.com/articles/aesthetic-minimalist-design/), T. Fessenden, 24 Jan 2021.
- [8 Design Guidelines for Complex Applications](https://www.nngroup.com/articles/complex-application-design/), K. Kaplan, 8 Nov 2020.
- [Proximity Principle in Visual Design](https://www.nngroup.com/articles/gestalt-proximity/), A. Harley, 2 Agu 2020.
- [Visual Hierarchy in UX: Definition](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/), K. Gordon, 17 Jan 2021.
- [Text Scanning Patterns: Eyetracking Evidence](https://www.nngroup.com/articles/text-scanning-patterns-eyetracking/), K. Pernice, 25 Agu 2019.
- [F-Shaped Pattern of Reading on the Web](https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/), K. Pernice, 12 Nov 2017.
- [Data Tables: Four Major User Tasks](https://nngroup.com/articles/data-tables), P. Laubheimer, 3 Apr 2022.
- [Navigation: You Are Here](https://www.nngroup.com/articles/navigation-you-are-here/), S. Farrell, 25 Okt 2015.
- [Menu-Design Checklist: 17 UX Guidelines](https://www.nngroup.com/articles/menu-design/), P. Laubheimer, 7 Jun 2024.
- [Information Scent](https://www.nngroup.com/articles/information-scent/), R. Budiu, 2 Feb 2020.
- [Dashboards: Making Charts and Graphs Easier to Understand](https://www.nngroup.com/articles/dashboards-preattentive/), P. Laubheimer, 18 Jun 2017.
- [Designing Empty States in Complex Applications](https://www.nngroup.com/articles/empty-state-interface-design/), K. Kaplan, 19 Sep 2021.
- [The Power of Defaults](https://www.nngroup.com/articles/the-power-of-defaults/), J. Nielsen, 25 Sep 2005.
- [Confirmation Dialogs Can Prevent User Errors](https://www.nngroup.com/articles/confirmation-dialog/), J. Nielsen, 18 Feb 2018.
- [Personas vs. Jobs-to-Be-Done](https://www.nngroup.com/articles/personas-jobs-be-done/), P. Laubheimer, 6 Agu 2017.
- [Plain Language Is for Everyone, Even Experts](https://www.nngroup.com/articles/plain-language-experts/), H. Loranger, 8 Okt 2017.
- [Success Rate: The Simplest Usability Metric](https://www.nngroup.com/articles/success-rate-the-simplest-usability-metric/), J. Nielsen dan R. Budiu, 17 Feb 2001.
- [Beyond the NPS: Measuring Perceived Usability](https://www.nngroup.com/articles/measuring-perceived-usability/), P. Laubheimer, 11 Feb 2018.

**W3C**

- [Making Content Usable for People with Cognitive and Learning Disabilities](https://www.w3.org/TR/coga-usable/), Working Group Note, 29 Apr 2021. Pola yang dipakai: 4.2.1, 4.2.4, 4.3.1, 4.3.4, 4.4.1, 4.4.5, 4.6.2, 4.6.3, 4.7.5.

**Sistem desain**

- [Atlassian Button usage](https://atlassian.design/components/button/usage).
- [Atlassian Lozenge usage](https://atlassian.design/components/lozenge/usage).
- [Atlassian Inline edit usage](https://atlassian.design/components/inline-edit/usage).
- [Carbon Button usage](https://carbondesignsystem.com/components/button/usage/).
- [Carbon Data table usage](https://carbondesignsystem.com/components/data-table/usage/).
- [Carbon Dashboards](https://carbondesignsystem.com/data-visualization/dashboards).
- [Microsoft Fluent 2, Layout](https://fluent2.microsoft.design/layout).
- [Apple HIG, Layout](https://developer.apple.com/design/human-interface-guidelines/layout).
- [Shopify App Home, Badge](https://shopify.dev/docs/api/app-home/v1.1/web-components/feedback-and-status-indicators/badge.md).
- Material Design 3: tidak dipakai (halaman tidak terbaca oleh alat pengambil halaman).

**Produk, bahasa, dan riset**

- [Linear, How we redesigned the Linear UI (part II)](https://linear.app/now/how-we-redesigned-the-linear-ui), 28 Mar 2024.
- [Microsoft Indonesian Localization Style Guide (PDF)](https://download.microsoft.com/download/c/2/8/c2804555-f6ed-4db9-9e3b-ddf754159bd3/ind-idn-StyleGuide.pdf), tanggal versi tidak tercantum.
- [Lewis, Utesch, Maher, UMUX-LITE: when there's no time for the SUS, CHI 2013 (DBLP)](https://dblp.uni-trier.de/rec/conf/chi/LewisUM13.html); teks lengkap tidak dibaca.
- [Kuric, Demcak, Krajcovic, Nguyen, Cognitive abilities and visual complexity impact first impressions in five-second testing, Behaviour & Information Technology 43(13), 2024](https://ideas.repec.org/a/taf/tbitxx/v43y2024i13p3209-3236.html); abstrak.
