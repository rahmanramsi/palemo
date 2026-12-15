# Pedoman UI/UX

Pedoman ini menetapkan aturan tampilan, interaksi, struktur halaman, dan penulisan UI untuk semua
layar aplikasi web Palemo v2 (`web/`). Setiap aturan menyebut apa yang dilakukan, apa yang
dihindari, cara memeriksanya, dan sumbernya.

## Tujuan dan ruang lingkup

Pedoman ini dipakai untuk merancang layar baru, mereview perubahan layar, dan mengaudit aplikasi
yang berjalan. Ruang lingkupnya:

- fondasi visual: aksesibilitas, warna dan token, tata letak, font, dan layout shift;
- navigasi dan arsitektur informasi: tempat setiap fitur, halaman, tab, dan pengaturan;
- pola interaksi, pola layar Palemo, form, tabel, dan halaman detail;
- penulisan UI dalam `en` dan `id`, termasuk glosarium istilah;
- format bahasa, tanggal, dan angka, serta gerak dan animasi.

Aturan keamanan dan performa yang berlaku untuk seluruh produk ada di
`specs/05-security-performance-standards.md`. Tempat setiap layar tercatat di
[peta layar per journey](../plans/web-screen-map.md), dan keputusan arsitektur ada di
[keputusan arsitektur](../decisions/README.md). Pola komponen bersama
yang menerapkan pedoman ini dijelaskan di [README `src/shared`](../../web/src/shared/README.md).

Istilah yang dipakai di seluruh pedoman:

| Istilah | Arti |
|---|---|
| Aplikasi lama | Aplikasi Palemo sebelumnya (Laravel, di root repo). Palemo v2 mempertahankan gaya visualnya dan memperbaiki kontrasnya. |
| Ecopa | Penyedia identitas (OIDC) organisasi. User masuk ke Palemo lewat Ecopa; lihat [README API](../../api/README.md). |
| Admin platform | User yang mengelola instalasi Palemo (mis. **Integrasi Ecopa**), terpisah dari role organisasi. Menu instalasi tampil di grup **Instalasi**. |
| Tone | Preset warna organisasi (lihat [Warna dan token](foundations.md#warna-dan-token)). Berbeda dari mode tema terang atau gelap milik user. |
| Task lepas | Task yang tidak berasal dari KPI atau project. |
| Standar | Knowledge yang ditautkan ke task, KPI, atau project sebagai acuan kerja. |
| Wordcraft | Editor dokumen yang dipakai untuk membuat dan mengubah knowledge. |


### Cara membaca aturan

Sebagian besar aturan ditulis dengan format berikut:

- **Lakukan**: pola yang benar, dengan contoh `en` / `id` bila menyangkut teks.
- **Jangan**: pola yang salah.
- **Cek**: cara memeriksa aturan di aplikasi yang berjalan.
- **Sumber**: rujukan primer.
- **Status**: tingkat verifikasi aturan.

Status aturan:

| Status | Arti |
|---|---|
| V | Dicek di sumber primer (standar, dokumentasi resmi, atau pedoman desain resmi). |
| S | Sebagian terverifikasi, sumbernya bukan sumber primer, atau penerapannya ke Palemo adalah inferensi. |
| B | Belum terverifikasi; periksa di perangkat atau dokumentasi sebelum mengandalkannya. |
| P | Panduan praktisi, bukan standar. |
| Aturan proyek | Ditetapkan untuk Palemo, tanpa sumber eksternal. |

Riset yang mendasari aturan navigasi, penulisan UI, field, dan halaman detail ada di
[riset arsitektur informasi dan penulisan UI](../../web/research/ia-and-ui-writing.md).

### Cara memeriksa

Kecuali disebut lain, aturan diperiksa di aplikasi yang berjalan pada lebar **360 px** (ponsel) dan
**1280 px** (desktop), dalam `en` dan `id`, dengan mode terang dan gelap, dengan keyboard dan
sentuhan, dan dengan role yang relevan. Layar tidak diuji dengan unit test. Setiap perubahan layar
diperiksa dengan [checklist review](review-checklist.md).

### Tingkat temuan

Pelanggaran aturan dicatat dengan salah satu tingkat berikut:

| Tingkat | Contoh |
|---|---|
| Tinggi | Menyesatkan atau menghalangi tugas; pengaturan dicampur ke halaman daftar atau tabel; penjelasan sistem sebagai paragraf permanen di layar utama; aksi yang terlihat tetapi ditolak backend tanpa alasan; isian hilang saat konflik `412`; keberadaan record tanpa akses terungkap; daftar anak atau aktivitas tanpa batas; halaman detail yang tidak memakai `DetailPage`. |
| Sedang | Pelanggaran yang jelas dan memperlambat tugas: kalimat naratif menggantikan label, presisi yang tidak dibutuhkan, istilah tidak konsisten, nada asisten, penempatan atau nesting yang salah, aksi utama tersembunyi di menu, status di tab sekunder, tab untuk record sederhana, filter atau posisi gulir hilang saat kembali, layout shift saat memuat, radius atau tinggi field yang berbeda. |
| Rendah | Hal kecil yang tidak memperlambat tugas, mis. titik di akhir label, urutan fakta kunci, atau judul dokumen tanpa nama modul. |

## Prinsip

Prinsip berikut berlaku untuk setiap layar:

- **Journey dulu.** Setiap role membuka aplikasi langsung di layar yang menjawab "apa yang harus
  saya kerjakan sekarang" (lihat [Halaman awal per role](navigation.md#halaman-awal-per-role)).
- **Ponsel dulu, lalu diperluas.** Aturan ditulis untuk lebar 360 px. Kelas Tailwind tanpa prefix
  berlaku di semua ukuran, dan `md:` berlaku mulai 768 px.
  [Tailwind responsive design](https://tailwindcss.com/docs/responsive-design) — V.
- **Status sistem selalu terlihat.** Setiap aksi mendapat umpan balik dalam 100 ms. Aksi yang lebih
  dari 300 ms menampilkan status pending.
  [NN/g 10 usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/),
  [NN/g response times](https://www.nngroup.com/articles/response-times-3-important-limits/) — V.
- **Warna tidak pernah menjadi satu-satunya sinyal** (WCAG 1.4.1, A). Status selalu punya teks dan
  ikon.
- **Tidak ada lompatan tata letak.** Ruang untuk konten dicadangkan sebelum datanya datang.
- **Keyboard dan pembaca layar setara dengan mouse.** Otorisasi tetap di server; menyembunyikan
  tombol hanya soal tampilan.
- **Pakai token, bukan nilai lepas.** Tidak ada hex mentah atau spacing satu kali di luar token.
  Satu tampilan paling banyak punya satu tombol primary. — P

## Isi pedoman

| Dokumen | Isi |
|---|---|
| [Fondasi](foundations.md) | Aksesibilitas, warna dan token, grid, panjang teks, font, dan layout shift. |
| [Navigasi dan arsitektur informasi](navigation.md) | Halaman awal per role, shell, halaman terbuka, kedalaman navigasi, dan satu tujuan per halaman. |
| [Halaman daftar, pengaturan, dan tab](navigation-pages-and-settings.md) | Halaman daftar, pengaturan pribadi dan organisasi, tab, konsistensi, ponsel, dan layar baru. |
| [Pola interaksi](interaction-and-motion.md) | Target sentuh, perilaku native di ponsel, umpan balik, konfirmasi, tooltip, serta gerak dan animasi. |
| [Pola layar](screen-patterns.md) | Pekerjaan saya, detail task, timer, papan task, review, objective dan KPI, dashboard, dan knowledge. |
| [Form dan field](forms.md) | Isi dan penempatan form, modal dan drawer, validasi, error API, dan pola simpan. |
| [Komponen field dan picker](fields-and-pickers.md) | Field seragam, radius, picker, combobox, tanggal, dan penjaga ESLint. |
| [Tabel data](data-tables.md) | `DataTable`, state di URL, pagination cursor, aksesibilitas, dan ponsel. |
| [Halaman detail](detail-pages.md) | Struktur, bagian dan tab, serta mengedit di detail. |
| [Data terkait, navigasi, dan state halaman detail](detail-pages-data-and-navigation.md) | Data terkait, navigasi, ponsel, state, dan kerangka `DetailPage`. |
| [Penulisan UI](ui-writing.md) | Label, penjelasan sistem, presisi, nada, serta bahasa, tanggal, dan angka. |
| [Pesan, tombol, dan status](ui-messages.md) | Teks kosong, error, konfirmasi, toast, tombol, menu, judul, progres, dan risiko. |
| [Glosarium dan istilah](glossary.md) | Satu istilah per konsep dan glosarium `en` / `id`. |
| [Checklist review](review-checklist.md) | Checklist umum, kejelasan layar, per layar, dan cara menghitung ulang kontras. |

Alasan keputusan desain dicatat sebagai ADR di [keputusan arsitektur](../decisions/README.md).

