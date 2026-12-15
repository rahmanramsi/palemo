# Pedoman UI/UX Palemo v2 web

Pedoman ini menetapkan aturan tampilan, interaksi, struktur halaman, dan penulisan UI untuk semua
layar aplikasi web Palemo v2 (`v2/web`). Setiap aturan menyebut apa yang dilakukan, apa yang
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
`specs/05-security-performance-standards.md`. Keputusan arsitektur web ada di
[rencana web](PLAN.md), dan kontrak API ada di [rencana API](../api/PLAN.md). Pola komponen bersama
yang menerapkan pedoman ini dijelaskan di [README `src/shared`](src/shared/README.md).

Istilah yang dipakai di seluruh pedoman:

| Istilah | Arti |
|---|---|
| Aplikasi lama | Aplikasi Palemo sebelumnya (Laravel, di root repo). Palemo v2 mempertahankan gaya visualnya dan memperbaiki kontrasnya. |
| Ecopa | Penyedia identitas (OIDC) organisasi. User masuk ke Palemo lewat Ecopa; lihat [README API](../api/README.md). |
| Admin platform | User yang mengelola instalasi Palemo (mis. **Integrasi Ecopa**), terpisah dari role organisasi. Menu instalasi tampil di grup **Instalasi**. |
| Tone | Preset warna organisasi (lihat [Warna dan token](#warna-dan-token)). Berbeda dari mode tema terang atau gelap milik user. |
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
[riset arsitektur informasi dan penulisan UI](research/ia-and-ui-writing.md).

### Cara memeriksa

Kecuali disebut lain, aturan diperiksa di aplikasi yang berjalan pada lebar **360 px** (ponsel) dan
**1280 px** (desktop), dalam `en` dan `id`, dengan mode terang dan gelap, dengan keyboard dan
sentuhan, dan dengan role yang relevan. Aplikasi web tidak punya unit test. Setiap perubahan layar
diperiksa dengan [checklist review](#checklist-review).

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
  saya kerjakan sekarang" (lihat [Halaman awal per role](#halaman-awal-per-role)).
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

## Fondasi

Bagian ini menetapkan dasar teknis yang dipakai semua layar: aksesibilitas, warna, tata letak,
font, dan pencegahan layout shift.

### Aksesibilitas

Target kepatuhan adalah **WCAG 2.2 level AA** ([WCAG 2.2](https://www.w3.org/TR/WCAG22/), W3C
Recommendation). Tabel berikut menunjukkan cara setiap kriteria diterapkan di Palemo.

| Kriteria sukses | Level | Isi singkat | Penerapan di Palemo |
|---|---|---|---|
| 1.3.1 Info and Relationships | A | Struktur visual juga tersedia secara programatik. | Tabel memakai `<table>` dengan `th scope`. Form memakai `label for` dan `fieldset`/`legend` (shadcn `FieldSet`). |
| 1.4.1 Use of Color | A | Warna bukan satu-satunya penanda. | Badge risiko berisi ikon dan teks. Error berisi ikon dan teks. Link di paragraf bergaris bawah. Berlaku juga untuk grafik, field wajib, dan field error. |
| 1.4.3 Contrast (Minimum) | AA | Teks 4.5:1; teks besar (≥ 24 px, atau ≥ 18.5 px tebal) 3:1. Teks placeholder ikut aturan ini. | Lihat [Warna dan token](#warna-dan-token). |
| 1.4.4 Resize Text | AA | Teks bisa diperbesar 200%. | Ukuran memakai `rem`. Viewport tidak memakai `user-scalable=no` atau `maximum-scale=1`. |
| 1.4.10 Reflow | AA | Pada lebar 320 px tidak perlu scroll dua arah. Tabel data dikecualikan, tetapi heading, filter, dan pagination di sekitarnya tidak. | Shell, form, dan filter muat di 320 px. Tabel boleh scroll horizontal di dalam wadahnya sendiri. |
| 1.4.11 Non-text Contrast | AA | Komponen UI dan grafik 3:1 terhadap warna di sebelahnya. Border input yang menjadi satu-satunya penanda field wajib 3:1. Indikator fokus wajib kontras. Komponen nonaktif dikecualikan; tombol berteks tidak butuh kontras batas. | Lihat [Perbaikan kontras](#perbaikan-kontras) untuk border input dan focus ring. |
| 1.4.12 Text Spacing | AA | Tidak ada konten hilang bila line-height 1.5, jarak paragraf 2×, letter-spacing 0.12em, dan word-spacing 0.16em. | Tinggi kontainer teks tidak dipatok (`h-*`); pakai `min-h-*`. |
| 1.4.13 Content on Hover or Focus | AA | Konten yang muncul saat hover bisa ditutup, bisa di-hover, dan tetap tampil. | Tooltip shadcn/Base UI. Info penting tidak ditaruh di tooltip (lihat [Tooltip](#tooltip)). |
| 2.1.1 Keyboard | A | Semua fungsi bisa dipakai lewat keyboard. | Termasuk timer, checklist, dan editor bobot. |
| 2.2.1 Timing Adjustable | A | Batas waktu bisa diatur atau cukup panjang. | Toast berisi aksi tampil 8–10 detik dan berhenti saat di-hover atau mendapat fokus (lihat [Konfirmasi dan urungkan](#konfirmasi-dan-urungkan)). |
| 2.3.3 Animation from Interactions | AAA | Animasi gerak bisa dimatikan. | Tidak wajib di AA, tetapi tetap diterapkan lewat `prefers-reduced-motion` (lihat [Gerak dan animasi](#gerak-dan-animasi)). |
| 2.4.3 Focus Order | A | Urutan fokus menjaga makna. | Urutan DOM sama dengan urutan visual. Tidak ada `tabindex` > 0. |
| 2.4.7 Focus Visible | AA | Indikator fokus terlihat. | Ring 2 px solid. |
| 2.4.11 Focus Not Obscured (Minimum) | AA | Elemen yang fokus tidak tertutup penuh oleh header, footer sticky, atau banner. | `scroll-padding-top` dan `scroll-padding-bottom` setinggi header, bottom nav, dan bar timer. |
| 2.4.13 Focus Appearance | AAA | Luas dan kontras indikator fokus. | Tidak wajib. Ring 2 px solid `--tone-text` kemungkinan sudah memenuhi. |
| 2.5.5 Target Size (Enhanced) | AAA | 44×44 CSS px. | Target utama di ponsel (lihat [Target sentuh](#target-sentuh)). |
| 2.5.7 Dragging Movements | AA | Fungsi yang memakai drag punya alternatif tanpa drag. | Urutan item punya tombol naik/turun atau menu **Pindahkan**. |
| 2.5.8 Target Size (Minimum) | AA | 24×24 CSS px, dengan pengecualian spacing, ekuivalen, inline, dan user agent. | Batas bawah semua target. |
| 3.2.2 On Input | A | Mengubah nilai tidak langsung mengubah konteks tanpa pemberitahuan. | Filter mengubah URL dan isi daftar, tetapi tidak berpindah halaman. |
| 3.2.6 Consistent Help | A | Bantuan selalu di tempat yang sama. | Belum diterapkan: shell belum punya tautan bantuan atau kontak. Bila ditambahkan, letakkan di tempat yang sama di semua halaman (sheet **Lainnya** dan bagian bawah sidebar). |
| 3.3.1 Error Identification | A | Field yang salah disebut dan errornya dijelaskan dengan teks. | Lihat [Error dari API](#error-dari-api). |
| 3.3.2 Labels or Instructions | A | Ada label atau instruksi. | Label selalu terlihat. Placeholder tidak menggantikan label. |
| 3.3.3 Error Suggestion | AA | Beri saran perbaikan bila diketahui. | Contoh: "Total bobot 90%. Tambahkan 10% lagi." |
| 3.3.4 Error Prevention (Legal, Financial, Data) | AA | Pengiriman yang mengubah data bisa dibatalkan, dicek, atau dikonfirmasi. | Keputusan review dan hapus data (lihat [Konfirmasi dan urungkan](#konfirmasi-dan-urungkan)). |
| 3.3.7 Redundant Entry | A | Data yang sudah diisi tidak diminta ulang. | Form bertahap membawa nilai sebelumnya. Divisi default diambil dari `/me`. |
| 3.3.8 Accessible Authentication (Minimum) | AA | Login tanpa tes kognitif. | Login dev dan Ecopa mengizinkan paste dan password manager (`autocomplete`). |
| 4.1.3 Status Messages | AA | Pesan status terbaca pembaca layar tanpa memindah fokus. | Toast, "Tersimpan", dan "12 hasil" memakai `role="status"`. Error setelah submit memakai `role="alert"`. Jangan memakai `alert` atau `assertive` untuk info yang tidak mendesak. |

Sumber penjelasan kriteria:
[target size minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html),
[non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html),
[contrast minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html),
[focus not obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html),
[reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html),
[text spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html),
[animation from interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html),
[use of color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html),
[status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html),
[error identification](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html) — V.

Komponen shadcn/Base UI sudah menangani hal berikut:

- **Dialog**: fokus terkunci di dalam dialog, Esc menutup dialog, fokus kembali ke pemicu, dan
  scroll halaman dikunci. Saat dibuka lewat sentuhan, fokus awal jatuh ke popup agar keyboard
  virtual tidak muncul.
- **Drawer**: perilakunya sama dengan Dialog.
- **Toast**: diumumkan ke pembaca layar, dan F6 memindah fokus ke area toast.

Sumber: [Base UI Dialog](https://base-ui.com/react/components/dialog),
[Base UI Drawer](https://base-ui.com/react/components/drawer),
[Base UI Toast](https://base-ui.com/react/components/toast) — V.

Hal berikut tetap menjadi tanggung jawab layar Palemo:

- kontras warna;
- ukuran target;
- label dan teks;
- urutan fokus antarhalaman;
- status di tabel (`aria-sort`, `caption`);
- live region di luar toast.

### Warna dan token

Palemo v2 mempertahankan gaya warna aplikasi lama dan hanya mengubah kecerahan pasangan warna yang
gagal kontras. Nilai sumber diambil dari stylesheet aplikasi lama: `.app-shell` dan
`[data-theme-tone=…]`, `[data-ui-mode="dark"]`, dan warna teks yang paling sering dipakai.

Rasio dihitung dengan rumus luminans relatif WCAG (lihat
[Lampiran: menghitung ulang kontras](#lampiran-menghitung-ulang-kontras)). Untuk preset gradient,
angka yang dipakai adalah stop terburuk, karena teks bisa berada di atas bagian mana pun. Ambangnya
4.5:1 untuk teks normal, dan 3:1 untuk teks besar serta komponen UI.

Preset tone dan mode tema:

- Ada 8 preset tone: 5 solid (`forest`, `ocean`, `indigo`, `terracotta`, `slate`) dan 3 gradient
  (`gradient_aurora`, `gradient_ocean`, `gradient_sunset`). Bawaannya `forest`.
- Tone adalah pengaturan organisasi, diubah admin di **Organisasi › Pengaturan › Tampilan**
  (`PATCH /tenant`). Tidak ada tema custom.
- Gradient hanya dipakai di sidebar dan brand mark, dan hanya di mode terang.
- Setiap preset punya varian gelap dengan hue yang sama (lihat [Perbaikan kontras](#perbaikan-kontras),
  D5).
- Mode tema (terang, gelap, sistem) adalah preferensi user yang disimpan di server (`/me`). Nilai
  tone dan mode juga disimpan di `localStorage` hanya sebagai cache untuk render pertama; kunci dan
  daftar nilainya sama di `src/app/preferences-storage.ts` dan `public/theme-init.js`.


#### Kontras preset di mode terang

Konteks warna aplikasi lama:

- Latar halaman `#f3f5f1`, panel `#fff`.
- Teks nav sidebar `#8fa99a` untuk semua preset (tidak ikut tone).
- Label `em` nav `#527160` (0.59rem); submenu `#779181` (0.67rem); footer sidebar `#799887`; ikon
  nav `#789486`.
- Item aktif `#effbf3` di atas sidebar ditambah overlay putih 7%.

Pasangan berikut sama untuk semua 8 preset dan semuanya lolos:

| Pasangan | Rentang rasio |
|---|---|
| `--tone-text` di atas putih | 5.95–8.30 |
| `--tone-text` di atas latar halaman | 5.42–7.56 |
| `--tone-text` di atas `--tone-soft` | 4.88–6.80 |

Pasangan yang berbeda per preset (✗ = gagal):

| Preset | on-primary di atas primary | Nav di atas sidebar | Item aktif | Nav `em` | Submenu | Footer | Ikon (3:1) | Focus ring lama (38% tone-text) |
|---|---|---|---|---|---|---|---|---|
| forest (default) | 8.97 | 5.92 | 11.40 | **2.77 ✗** | **4.38 ✗** | 4.74 | 4.55 | **1.86 ✗** |
| ocean | 6.84 | 5.50 | 10.58 | **2.57 ✗** | **4.07 ✗** | **4.40 ✗** | 4.22 | **1.88 ✗** |
| indigo | 8.11 | 5.86 | 11.34 | **2.74 ✗** | **4.34 ✗** | 4.69 | 4.50 | **1.92 ✗** |
| terracotta | 6.04 | 5.51 | 10.65 | **2.58 ✗** | **4.08 ✗** | **4.41 ✗** | 4.23 | **1.85 ✗** |
| slate | 6.08 | 5.26 | 10.02 | **2.46 ✗** | **3.90 ✗** | **4.21 ✗** | 4.04 | **1.83 ✗** |
| gradient_aurora | 5.06 | **2.62 ✗** | 5.29 | **1.23 ✗** | **1.94 ✗** | **2.10 ✗** | **2.01 ✗** | **1.82 ✗** |
| gradient_ocean | **3.70 ✗** | **2.09 ✗** | **4.32 ✗** | **1.02 ✗** | **1.54 ✗** | **1.67 ✗** | **1.60 ✗** | **1.82 ✗** |
| gradient_sunset | **2.83 ✗** | **1.76 ✗** | **3.69 ✗** | **1.16 ✗** | **1.30 ✗** | **1.41 ✗** | **1.35 ✗** | **1.77 ✗** |

Warna dasar mode terang:

| Pasangan | Rasio | Hasil |
|---|---|---|
| Teks utama `#18211c` di atas latar halaman | 15.04 | lolos |
| Judul panel `#1c2921` di atas putih | 15.12 | lolos |
| Error `#a13b3b` di atas putih | 6.55 | lolos |
| Abu-abu sekunder `#58665d`, `#526159` | 5.51–6.54 | lolos |
| Abu-abu sekunder `#718078`, `#7b8880`, `#7d8b82`, `#829087`, `#849087`, `#87938b`, `#89958d`, `#8b968f` di atas putih atau latar halaman | 2.79–4.15 | ✗ gagal (dipakai puluhan kali) |
| Eyebrow default `#40805f` di atas latar halaman | 4.28 | ✗ (di atas putih 4.70) |
| Placeholder `#9aa59e` di atas putih | 2.55 | ✗ |
| Border input `#d7e0d9` di atas putih | 1.35 | ✗ bila border satu-satunya penanda field |
| Border panel `#dfe5df` | 1.28 | boleh, karena dekoratif dan bukan komponen UI |

#### Kontras mode gelap aplikasi lama

Mode gelap aplikasi lama mengganti semua preset dengan abu-abu yang sama.

| Pasangan | Rasio | Hasil |
|---|---|---|
| Teks `#e5ebe7` di atas `#111713` | 15.03 | lolos |
| Teks panel di atas `#1b221d` | 13.40 | lolos |
| tone-text `#c3cbc6` di atas panel | 9.80 | lolos |
| on-primary di atas primary `#343a36` | 10.51 | lolos |
| tone-text di atas soft `#292f2b` | 8.26 | lolos |
| Nav di atas sidebar `#0d110f` | 7.53 | lolos |
| Empty state `#89968e` di atas panel | 5.27 | lolos |
| Nav `em` `#527160` di atas sidebar | 3.52 | ✗ |
| Placeholder `#748178` di atas input `#252e28` | 3.44 | ✗ |
| Border input `#383e3a` di atas input/panel | 1.28 / 1.48 | ✗ |
| Border fokus `#59635d` di atas panel | 2.60 | ✗ |
| Tombol primary `#343a36` di atas panel | 1.40 | Lolos WCAG karena tombol berteks, tetapi penekanan tombol primary dan identitas tone hilang. |

#### Perbaikan kontras

Setiap nilai pengganti dihitung dengan menggeser lightness HSL; hue dan saturasi tidak diubah.
Perubahan dihentikan tepat ketika ambang tercapai. Kode di kolom pertama (F untuk mode terang, D
untuk mode gelap) dipakai di stylesheet untuk menandai nilai hasil perbaikan.

| Kode | Masalah | Ganti dengan | Hasil |
|---|---|---|---|
| F1 | Keluarga abu-abu sekunder (8 nilai) | Satu token `--muted-foreground: #5f6b63` | ≥ 4.55 di atas putih, latar halaman, dan semua 8 `--tone-soft` (5.57 di atas putih) |
| F2 | Eyebrow default `#40805f` | `--tone-text` (utilitas `eyebrow` di `src/styles/base.css`) | 4.51 di atas latar halaman |
| F3 | Placeholder terang | `#6c7a71` | 4.51 |
| F4 | Border input terang | Border keliling `--input: #76957d` (`src/styles/tokens.css`) | 3.0 di atas putih dan latar halaman |
| F5 | Nav `em` (5 preset solid) | `#7a9f8b` | ≥ 4.53 di semua sidebar solid |
| F6 | Submenu sidebar | `#859c8e` | ≥ 4.52 |
| F7 | Footer sidebar | `#7f9d8d` | ≥ 4.50 |
| F8 | Focus ring 38% | `--ring: var(--tone-text)`, 2 px solid, `outline-offset: 2px` | ≥ 5.4 di atas putih dan latar halaman, ≥ 4.88 di atas soft |
| F9 | Tombol primary gradient | Gradient hanya untuk brand mark dan sidebar. Tombol primary memakai warna solid per preset (`--primary` di `src/styles/tones-light.css`) | Teks putih ≥ 4.5 di setiap stop |
| F10 | Sidebar gradient | Teks nav putih: aktif 100%, tidak aktif ≥ 90% alpha. Ikon putih ≥ 90%. Stop akhir gradient_sunset `#a96835` → `#9b5f31` | ≥ 4.56 di setiap stop |
| F11 | Tema custom | Dua bug di logika lama: (a) ambang luminans 0.43 salah, karena titik silang antara putih dan `#172019` ada di L ≈ 0.207, sehingga warna dengan L 0.21–0.43 mendapat teks putih dengan rasio hanya 2.2–4.1; (b) luminans stop dirata-rata, sehingga stop terburuk tersembunyi. Perbaikan: hitung rasio kedua kandidat terhadap stop terburuk, pilih yang lebih tinggi, dan tolak simpan bila < 4.5. `--tone-text` custom juga wajib ≥ 4.5 di atas putih dan `--tone-soft`. | Tidak berlaku saat ini: Palemo v2 tidak punya tema custom. Terapkan bila tema custom ditambahkan. |
| D1 | Placeholder gelap | `#8a968e` | ≥ 4.55 |
| D2 | Border input gelap | `#6c7770` | ≥ 3.0 di atas `#252e28`, `#1b221d`, `#111713` |
| D3 | Nav `em` gelap | `#608470` | 4.56 |
| D4 | Fokus gelap | `--ring`: `--tone-text` versi gelap (tabel berikut) | ≥ 4.5 |
| D5 | Tone hilang di mode gelap | Setiap preset punya varian gelap dengan hue yang sama (tabel berikut) | — |

Varian gelap per preset. `--primary` gelap dipasangkan dengan `--primary-foreground: #111713`, dan
`--tone-text` gelap dipakai di atas panel `#1b221d` dan latar `#111713`:

| Preset | `--primary` gelap | Rasio | `--tone-text` gelap | Rasio |
|---|---|---|---|---|
| forest | `#3b8e63` | 4.53 | `#3f9769` | ≥ 4.52 |
| ocean | `#2589ab` | 4.54 | `#2892b6` | ≥ 4.54 |
| indigo | `#7b78b7` | 4.51 | `#8481bc` | ≥ 4.52 |
| terracotta | `#bb6851` | 4.51 | `#c0735e` | ≥ 4.53 |
| slate | `#618397` | 4.50 | `#6b8c9f` | ≥ 4.54 |
| aurora | `#378c7d` | 4.51 | `#3b9685` | ≥ 4.55 |
| g. ocean | `#1f89a8` | 4.50 | `#2192b3` | ≥ 4.51 |
| sunset | `#b36c62` | 4.53 | `#b8766d` | ≥ 4.52 |

Nilai di tabel ini adalah batas minimum. Token boleh dibuat lebih terang, tetapi tidak lebih gelap.

#### Token shadcn

shadcn membaca token semantik dari CSS variable di `:root` dan `.dark`. Token tambahan dipetakan
dengan `@theme inline`.
[shadcn theming](https://ui.shadcn.com/docs/theming),
[Tailwind theme](https://tailwindcss.com/docs/theme) — V.

| Token shadcn | Nilai (terang / gelap) |
|---|---|
| `--background` | `#f3f5f1` / `#111713` |
| `--card` | `#fff` / `#1b221d` |
| `--foreground` | `#18211c` / `#e5ebe7` |
| `--primary` | `--tone-primary` (warna solid) |
| `--primary-foreground` | `--tone-on-primary` |
| `--accent` | `--tone-soft` |
| `--accent-foreground` | `--tone-text` |
| `--muted-foreground` | F1 / `#89968e` |
| `--border` | `#dfe5df` / `#383e3a` (dekoratif) |
| `--input` | F4 / D2 |
| `--ring` | F8 / D4 |
| `--sidebar` | `--tone-sidebar` |
| `--sidebar-foreground` | F5–F7, F10 |
| `--destructive` | `#a13b3b` |

Aturan token tambahan:

- **Token status**: `--status-on-track`, `--status-at-risk`, dan `--status-late`, masing-masing
  dengan pasangan `-foreground`, ditambahkan dengan pola `--warning` di dokumentasi shadcn theming.
  Teks badge di atasnya wajib ≥ 4.5:1.
- **Gradient**: gradient tidak bisa menjadi nilai `--primary` untuk `bg-primary`, karena
  `background-color` tidak menerima gradient. Gradient memakai token terpisah `--brand-gradient` dan
  `--sidebar-gradient` (bernilai `none` untuk preset solid) sebagai `background-image`, hanya di
  brand mark dan sidebar. Tombol primary tetap solid.
- **Preset dan mode**: preset dipilih lewat atribut `data-tone` di `<html>`, dan mode gelap memakai
  kelas `.dark`. Tailwind 4 membutuhkan `@custom-variant dark (&:where(.dark, .dark *));`.
  [Tailwind dark mode](https://tailwindcss.com/docs/dark-mode) — V.
- **Warna baru**: warna hex baru tanpa token tidak diterima.

### Grid dan breakpoint

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Breakpoint default Tailwind: `sm` 640, `md` 768, `lg` 1024, `xl` 1280. | Di bawah `md`: ponsel (bottom nav, kartu). `md`–`lg`: icon rail 4.5rem. Mulai `lg`: sidebar penuh 248 px. | [Tailwind responsive design](https://tailwindcss.com/docs/responsive-design) | V |
| Container query bawaan Tailwind 4 (`@container`, `@md:`). | Kartu KPI dan panel dashboard menyesuaikan diri dengan lebar wadahnya, bukan layar. | idem | V |
| Tidak ada scroll dua arah pada lebar 320 px, kecuali di dalam tabel dan papan task (kolom papan bergeser horizontal dengan scroll snap). | Uji di lebar 320 px. | WCAG 1.4.10 | V |
| `min-width: 0` pada anak flex atau grid yang berisi teks panjang. | Nama task, email, dan nama KPI memakai `min-w-0` + `truncate` atau `break-words`. | — | P |
| Panjang baris teks bacaan ±65 karakter (`max-w-[65ch]`). | Knowledge, deskripsi objective, visi dan misi. | — | P |
| Avatar `shrink-0`. | Daftar user dan PIC. | — | P |
| PIC sebagai avatar bertumpuk: PIC utama dulu, paling banyak 3 avatar + "+n", nama lengkap di tooltip dan teks `sr-only`. | Baris dan kartu task, header task dan project, kartu papan (`PicAvatars`, `PicCell`). | — | V |

### Panjang teks dua bahasa

Label Indonesia sering lebih panjang dari padanan Inggrisnya, mis. "Pekerjaan saya" (14 karakter)
dan "My work" (7), atau "Antrean review" (14) dan "Review queue" (12). Aturannya:

- Label pendek (tombol, tab, item navigasi, header kolom) diberi ruang +50% dari panjang bahasa
  Inggris.
- Tombol dan tab tidak berlebar tetap. Teks boleh membungkus ke baris kedua.
- Item bottom nav boleh berlabel dua baris kecil dan tidak disingkat.
- Setiap layar diperiksa dalam dua bahasa.

Dasar: W3C mengutip pedoman IBM bahwa string Inggris sampai 10 karakter memanjang 200–300% saat
diterjemahkan ke bahasa Eropa, dan string di atas 70 karakter memanjang sekitar 130%. Data itu
bukan untuk bahasa Indonesia; satu sumber non-formal menyebut teks Indonesia ±20% lebih panjang.
[W3C text size in translation](https://www.w3.org/International/articles/article-text-size),
[LocalizeDirect](https://localizedirect.com/posts/indonesian-game-localization) — S.

### Font dan angka

Isi teks memakai **DM Sans**, dan judul memakai **Manrope** 600/700, seperti aplikasi lama. DM Sans
versi Google Fonts tidak punya fitur OpenType `tnum` dan angkanya proporsional (lebar "1" 312 unit,
"0" 684 unit). Akibatnya `tabular-nums` tidak berpengaruh pada DM Sans: timer bergetar dan kolom
angka tidak rata. Manrope (variable, wght 200–800) punya `tnum` dan `pnum`.

Aturan:

- Semua angka yang berubah atau disejajarkan memakai Manrope + `tabular-nums`: timer, persen,
  target dan realisasi KPI, bobot, kolom angka, dan durasi.
- Font di-self-host dalam WOFF2 variable dari paket `@fontsource-variable` (subset latin dan
  latin-ext), tanpa `@import` Google Fonts. Alasannya: CSP ketat, satu origin, dan WOFF2 sekitar
  30% lebih kecil dari WOFF. Deklarasinya ada di `src/styles/theme.css`.
- File font latin utama di-`preload` di `index.html`.
- `font-display: optional` dipakai bersama fallback lokal yang metriknya disesuaikan
  (`size-adjust`, `ascent-override`, `descent-override`, `line-gap-override`), diukur dari file
  font terhadap Arial. `optional` mencegah swap; font bisa tidak dipakai di kunjungan pertama bila
  terlambat dimuat.
- Dukungan browser: `size-adjust` didukung Chrome 92, Firefox 92, dan Safari 17. `ascent-override`
  belum didukung Safari. Di iOS, penyesuaian tinggi baris dari override tidak berlaku, dan
  `optional` yang mencegah swap.
- Judul memakai `tracking-[-0.02em]`. Tracking -0.045em sampai -0.065em dari aplikasi lama hanya
  dipakai di ukuran display. — P

Sumber: [web.dev font best practices](https://web.dev/articles/font-best-practices),
[web.dev optimize CLS](https://web.dev/articles/optimize-cls),
[Chrome font fallbacks](https://developer.chrome.com/blog/font-fallbacks),
[MDN font-display](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/font-display),
[MDN ascent-override](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/ascent-override),
[MDN browser-compat-data](https://github.com/mdn/browser-compat-data),
[Tailwind font-variant-numeric](https://tailwindcss.com/docs/font-variant-numeric) — V.

### Layout shift

Target: Cumulative Layout Shift (CLS) ≤ 0.1 dan Interaction to Next Paint (INP) ≤ 200 ms di
persentil 75, diukur terpisah untuk ponsel dan desktop.

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| CLS baik ≤ 0.1, buruk > 0.25. Nilai yang dipakai adalah session window terbesar (jeda < 1 detik, maks 5 detik). Halaman yang lama terbuka terus terakumulasi. | SPA Palemo termasuk halaman yang lama terbuka, sehingga shift saat pindah route ikut dihitung. | [web.dev CLS](https://web.dev/articles/cls), [Web Vitals](https://web.dev/articles/vitals) | V |
| INP baik ≤ 200 ms, perlu perbaikan 200–500 ms, buruk > 500 ms. Hanya klik, tap, dan tombol keyboard yang dihitung. | Interaksi berat dipecah atau ditunda. | idem | V |
| Shift dalam 500 ms setelah input pengguna tidak dihitung, kecuali shift itu terjadi tanpa input (data datang sendiri). | Bar timer yang muncul karena user menekan Start aman. Bar timer yang muncul karena `GET /me/time-entries/active` selesai tidak aman. | [web.dev optimize CLS](https://web.dev/articles/optimize-cls) | V |
| Cadangkan ruang untuk konten yang datang belakangan (`min-height`, `aspect-ratio`). | Slot timer di baris atas (tablet dan desktop) berlebar tetap.
 Bar timer di ponsel berupa overlay `fixed` di atas bottom nav, dan `main` diberi `padding-bottom` tetap setinggi bar ditambah nav. Badge jumlah review punya `min-w`. | idem | V |
| Skeleton berukuran sama dengan konten akhir. | Baris skeleton tabel setinggi baris asli, sebanyak ukuran halaman (maks 10 yang terlihat). Skeleton kartu setinggi kartu. | — | P |
| Gambar dan avatar diberi `width` dan `height`. | Avatar user. | idem | V |
| Animasi memakai `transform`/`opacity`, bukan `top`/`left`/`height`. | Lihat [Gerak dan animasi](#gerak-dan-animasi). | idem | V |
| `scrollbar-gutter: stable` pada kontainer scroll utama. | Mencegah konten bergeser saat scrollbar klasik (Windows, macOS "selalu tampil") muncul. Tidak berpengaruh pada scrollbar overlay. Baseline 2024: Chrome 94, Firefox 97, Safari 18.2. | [MDN scrollbar-gutter](https://developer.mozilla.org/en-US/docs/Web/CSS/scrollbar-gutter) | V |
| Angka yang berubah memakai `tabular-nums`. | Timer dan persen (lihat [Font dan angka](#font-dan-angka)). | [Tailwind font-variant-numeric](https://tailwindcss.com/docs/font-variant-numeric) | V |
| Data lama tetap tampil saat ganti halaman atau filter. | `placeholderData: keepPreviousData` (lihat [Status tabel](#status-tabel)). | [TanStack Query paginated queries](https://tanstack.com/query/v5/docs/framework/react/guides/paginated-queries) | V |
| Tema dan bahasa dipasang sebelum render. | `public/theme-init.js` adalah script pertama di `<head>`: membaca preferensi, lalu memasang `.dark`, `data-tone`, dan `lang` sehingga tidak ada flash tema. Script eksternal ini tidak butuh hash CSP. Memasang kelas di `useEffect`, seperti contoh shadcn untuk Vite, terlambat satu render. | [Tailwind dark mode](https://tailwindcss.com/docs/dark-mode), [shadcn dark mode Vite](https://ui.shadcn.com/docs/dark-mode/vite) | V |
| Plural memakai ICU atau `Intl.PluralRules`, bukan `+ "s"`. | Lihat [Bahasa, tanggal, dan angka](#bahasa-tanggal-dan-angka). | — | P + V |
## Navigasi dan arsitektur informasi

Bagian ini menetapkan **tempat** setiap halaman, navigasi, tab, dan pengaturan. Bentuk komponennya
mengikuti [Form dan field](#form-dan-field), [Tabel data](#tabel-data), dan
[Halaman detail](#halaman-detail).

### Halaman awal per role

| Role | Halaman awal | Alasan |
|---|---|---|
| staff | **Pekerjaan saya** (`/my-work`, filter tenggat hari ini) | Task yang harus dikerjakan hari ini. |
| supervisor | **Divisi saya** (`/division`) | Progres divisi. Jumlah review yang menunggu tampil sebagai badge **Antrean review** di navigasi. |
| manager | **Ringkasan** semua divisi | Capaian dan risiko lintas divisi. |
| admin | **Organisasi** | Struktur organisasi dan user. |

Supervisor dan manager juga bisa menjadi PIC task, jadi **Pekerjaan saya** ada di navigasi
semua role kecuali admin.

### Shell dan navigasi utama

Dasar dari pedoman platform:

| Aturan | Sumber | Status |
|---|---|---|
| Bottom navigation bar berisi 3–5 tujuan setara. Di layar besar, bottom bar diganti navigation rail atau sidebar. | [Android layout and navigation patterns](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns) | V |
| Tab bar dipakai untuk navigasi, bukan aksi, dan selalu terlihat kecuali tertutup modal. Hindari overflow tab. Badge hanya untuk informasi penting. | [Apple HIG tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) | V |

Shell memakai tiga bentuk, sesuai lebar layar:

| Lebar | Navigasi | Baris atas |
|---|---|---|
| Ponsel (di bawah `md`) | Bottom nav. Item terakhir **Lainnya** membuka sheet dari bawah. | Brand dan nama area. |
| Tablet (`md` sampai `lg`) | Icon rail selebar 4.5rem, label tampil sebagai tooltip. Menu akun di bawah rail. | Nama area, timer, dan tombol **Halaman terbuka**. |
| Desktop (`lg` ke atas) | Sidebar selebar 15.5rem (248 px). **Mod+B** (Cmd+B di macOS, Ctrl+B di sistem lain) menciutkannya menjadi icon rail; pilihan ini disimpan di `localStorage` (`palemo-sidebar`) dan diterapkan sebelum render pertama oleh `public/theme-init.js`. Menu akun di bawah sidebar. | Satu baris 48 px berisi strip **Halaman terbuka** dan timer. Tidak ada top bar lain. |

Sidebar dibuat sendiri di `src/app/shell`, bukan komponen `Sidebar` shadcn. Daftar item per role
ada di `src/app/navigation.ts`.

Item bottom nav per role:

| Role | Item bottom nav | Isi sheet **Lainnya** |
|---|---|---|
| staff (4) | Pekerjaan saya · Project · Knowledge · Lainnya | Divisi saya, Antrean review |
| supervisor (5) | Divisi saya · Antrean review · Pekerjaan saya · Project · Lainnya | Ringkasan, Beban kerja, Knowledge |
| manager (5) | Ringkasan · Antrean review · Project · Pekerjaan saya · Lainnya | Divisi, Beban kerja, Durasi project, Knowledge |
| admin (5) | Organisasi · User · Antrean review · Log audit · Lainnya | Ringkasan, Beban kerja, Durasi project, Knowledge |

Item yang izinnya tidak dimiliki user (`/me.permissions`) disembunyikan. Menyembunyikan item hanya
tampilan; API tetap memeriksa izin. **Integrasi Ecopa** muncul di grup **Instalasi** untuk admin
platform, di akhir sidebar dan di sheet **Lainnya**.

Sheet **Lainnya** berisi:

- area lain milik role;
- grup **Instalasi**, bila ada;
- daftar **Halaman terbuka**;
- blok akun (region **Akun**): pilihan **Tema** (Terang, Gelap, Sistem sebagai radio), tautan ke
  **Pengaturan saya**, **Keluar**, dan **Keluar dari semua perangkat**.

Di dalam shell, bahasa diatur hanya di **Pengaturan saya** (`/settings`). Tema diatur di
**Pengaturan saya** dan juga langsung di menu akun (desktop: grup **Tema** berisi `menuitemradio`)
serta di region **Akun** sheet **Lainnya** (ponsel); semuanya memakai preferensi yang sama
(`usePreferences().setThemeMode`, `PATCH /me`) sehingga selalu sinkron. Halaman masuk dan onboarding,
yang berada di luar shell, punya menu bahasa dan tema sendiri.

Aturan bottom nav:

- Tinggi item ≥ 44 px, dan item mengisi lebar bar.
- Ikon dan label selalu tampil berdua. Label memakai nama area lengkap, tanpa versi pendek.
- Item aktif ditandai `aria-current="page"`, latar pill, dan teks tebal, bukan warna saja
  (WCAG 1.4.1).
- Bar diberi `padding-bottom: env(safe-area-inset-bottom)`. Meta viewport di `index.html` berisi
  `viewport-fit=cover`. Perilaku di perangkat iOS — B.
- Badge **Antrean review** berupa angka dari `/me.pending_reviews_count` dan punya label teks untuk
  pembaca layar ("3 menunggu review").
- Label panjang pindah baris di antara kata, paling banyak dua baris, tanpa tanda hubung, di dalam
  bar setinggi 64 px. Pill dan ikon rata atas, sehingga item berlabel satu baris dan dua baris
  sejajar. Di bawah lebar 360 px, label turun satu ukuran agar tetap muat.

Sumber: [MDN env()](https://developer.mozilla.org/en-US/docs/Web/CSS/env) — V.

Aturan untuk semua lebar:

- Tautan **Lewati ke konten** adalah elemen fokus pertama.
- Saat pindah route, fokus berpindah ke `<h1>` halaman (`tabIndex={-1}`, lewat
  `useFocusHeadingOnNavigate`) dan judul dokumen diperbarui. — Aturan proyek

Ukuran shell disimpan sebagai variabel CSS di `src/styles/base.css`, dan elemen lain memakai variabel
itu alih-alih angka sendiri:

- `--shell-header-h` sudah termasuk border bawah 1 px dan safe area atas, sehingga konten sticky di
  bawahnya tidak bertumpuk 1 px.
- `--shell-timer-reserved` bernilai tinggi bar timer hanya saat timer berjalan, dan `0px` di luar
  itu. Ruang di atas bottom nav tidak tersisa kosong saat timer tidak aktif.
- `--sticky-footer-h` ikut dihitung dalam `scroll-padding-block-end`, sehingga field yang difokus
  dengan keyboard tidak tertutup footer sticky.

### Halaman terbuka

**Halaman terbuka** menyimpan halaman yang sedang dikerjakan user agar bisa berpindah tanpa mencari
ulang. Implementasinya ada di `src/app/workspace-tabs`.

- **Membuka**: setiap halaman di dalam shell yang dibuka dari navigasi atau tautan mengaktifkan
  tabnya, atau membuka tab baru di kanan tab aktif. Satu tab per route dan parameter record, jadi
  setiap project, task, atau dokumen punya tab sendiri. Form "baru" (draf knowledge, project baru)
  selalu membuka tab baru. Login, onboarding, dan halaman tidak ditemukan tidak menjadi tab.
- **Klik dengan pengubah**: Ctrl, Cmd, Shift, atau klik tengah tetap membuka tab atau jendela
  browser.
- **Batas**: paling banyak 8 tab. Saat penuh, tab tidak di-pin yang paling lama tidak dipakai
  ditutup, dengan toast **Urungkan** (10 detik). Bila semua tab di-pin, halaman baru tidak dibuka
  dan halaman sebelumnya tetap tampil. Toast **Urungkan** ini tidak tampil di bawah `md`, karena
  menutupi judul halaman.
- **Judul**: diturunkan dari nama record di cache atau judul route, tidak disimpan.
- **State**: setiap tab menyimpan URL dan posisi scroll. Hanya tab aktif yang dirender.
- **Penyimpanan**: daftar tab disimpan per user lewat `GET/PUT /me/workspace-tabs` (ETag dan
  `If-Match`).
- **Tampilan**:
  - mulai `lg`: strip `<nav aria-label="Open pages">` di baris atas, di samping timer;
  - di tablet: tombol **Halaman terbuka** di top bar membuka daftar;
  - di ponsel: daftar di sheet **Lainnya**.
- **Urutan**: tab dipindah dengan drag, atau dengan menu tab **Pindah ke kiri** dan **Pindah ke
  kanan** (WCAG 2.5.7).
- **Pintasan**: tidak ada pintasan keyboard global untuk tab. Tombol Back dan Forward tetap riwayat
  browser.

### Kedalaman dan lebar navigasi

#### Navigasi utama berisi area, bukan record atau aksi

- **Lakukan**: item sidebar dan bottom nav adalah area tingkat atas (Pekerjaan saya, Project, User).
- **Jangan**: item navigasi ke satu record ("Project Q3") atau ke satu aksi ("Buat task").
- **Cek**: daftar item navigasi setiap role; semuanya kata benda area.
- **Sumber**: [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines),
  [Apple HIG tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars).
- **Status**: V

#### Satu navigasi utama per breakpoint

- **Lakukan**: bottom nav di ponsel, icon rail atau sidebar mulai `md`. Urutan item sama di semua halaman, dan
  tepat satu item aktif.
- **Jangan**: bottom nav bersamaan dengan drawer atau sidebar yang terlihat; urutan item yang
  berubah per halaman.
- **Cek**: di 360 px hanya bottom nav yang terlihat; di 1280 px hanya sidebar. Pindah ke tiga
  halaman: urutan item sama, dan satu item ber-`aria-current="page"`.
- **Sumber**: [M3 navigation drawer](https://m3.material.io/components/navigation-drawer/guidelines),
  [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines).
- **Status**: V

#### Lebar navigasi terbatas

- **Lakukan**: bottom nav berisi 3–5 item, termasuk **Lainnya** (Palemo memakai 4–5 per role). Sidebar per role berisi paling
  banyak 10 item tingkat atas, dikelompokkan bila lebih dari 7.
- **Jangan**: menu hamburger sebagai satu-satunya jalan ke area inti di ponsel; sidebar yang
  memuat semua halaman sebagai item datar.
- **Cek**: hitung item bottom nav dan sidebar untuk setiap role.
- **Sumber**: [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines),
  [NN/g mobile navigation patterns](https://www.nngroup.com/articles/mobile-navigation-patterns/),
  [Microsoft NavigationView](https://learn.microsoft.com/en-us/windows/apps/design/controls/navigationview),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

#### Sidebar dua level dan breadcrumb di level ketiga

- **Lakukan**: sidebar paling banyak dua level hierarki dan tidak disembunyikan secara default di
  desktop. Halaman yang lebih dalam dari dua level menampilkan breadcrumb di atas judul halaman.
- **Jangan**: grup di dalam grup di sidebar; halaman level ketiga tanpa breadcrumb.
- **Cek**: buka semua grup sidebar. Buka satu halaman level ketiga (mis. Project › nama project ›
  task): breadcrumb ada dan setiap segmen bisa dipilih.
- **Sumber**: [Apple HIG sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

#### Kedalaman paling banyak tiga level

- **Lakukan**: hierarki paling dalam tiga level: area › objek › sub-objek (mis. Project › nama
  project › task). Level ketiga menampilkan breadcrumb.
- **Jangan**: level keempat; objek yang hanya bisa dicapai lewat objek lain padahal bisa dicapai
  langsung dari areanya.
- **Cek**: breadcrumb di setiap halaman paling banyak tiga segmen.
- **Sumber**: [NN/g flat vs. deep hierarchy](https://www.nngroup.com/articles/flat-vs-deep-hierarchy/),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
  Batas tiga level adalah inferensi dari kedua sumber.
- **Status**: S

#### Tautan langsung antarobjek terkait

- **Lakukan**: tautkan objek yang berhubungan secara langsung: task ↔ KPI atau project induk,
  objective ↔ KPI, review ↔ task.
- **Jangan**: memaksa user kembali ke daftar untuk membuka objek terkait.
- **Cek**: dari detail task, buka KPI atau project induknya dengan satu klik, tanpa Back.
- **Sumber**: [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

#### Tautan Kembali di halaman buat dan ubah

- **Lakukan**: route `new` dan `edit` menampilkan tautan Kembali di atas `<h1>`.
- **Jangan**: hanya mengandalkan tombol Back browser atau tombol Batal di bawah form.
- **Cek**: buka setiap route `new` dan `edit`; tautan Kembali terlihat tanpa scroll.
- **Sumber**: [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/).
- **Status**: V

### Satu tujuan per halaman

#### Satu halaman, satu pekerjaan

- **Lakukan**: setiap route punya satu tujuan dan satu `<h1>` unik yang menyebut tujuan itu. Form
  panjang dipecah per bagian atau per halaman.
- **Jangan**: dua pekerjaan berbeda dalam satu halaman (mis. daftar dan konfigurasi); dua route
  dengan `<h1>` yang sama.
- **Pengecualian**: halaman saudara satu objek (lihat
  [Halaman saudara satu objek](#halaman-saudara-satu-objek)), mis. Organisasi › Divisi /
  Pengaturan, Integrasi Ecopa › Konfigurasi / Sinkronisasi akun, atau Divisi › Objective /
  Anggota / Tim, berbagi `<h1>` objek. Nama unik setiap halaman ada di link aktif navigasi halaman
  saudara (`aria-current="page"`) dan di judul tab browser `HALAMAN – OBJEK – Palemo`. Dua halaman
  saudara tidak boleh punya judul tab yang sama.
- **Cek**: sebutkan tujuan halaman dalam satu frasa kerja ("mengelola user"). Bila butuh kata "dan"
  untuk dua hal yang tidak berhubungan, itu temuan. Bandingkan `<h1>` antarroute; untuk halaman
  saudara, bandingkan judul tab dan link aktif.
- **Sumber**: [GOV.UK structuring forms](https://www.gov.uk/service-manual/design/form-structure),
  [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/).
- **Status**: V

#### Modal berisi satu tugas pendek

- **Lakukan**: dialog dan drawer hanya untuk satu tugas pendek atau konfirmasi.
- **Jangan**: tabel, daftar panjang, tab, atau langkah bernavigasi di dalam modal; modal di atas
  modal. Satu-satunya pengecualian adalah konfirmasi **Buang perubahan?** di atas form.
- **Cek**: buka setiap dialog dan drawer. Tidak ada tabel, tab, link ke halaman lain, atau dialog
  kedua yang terbuka dari dalamnya.
- **Sumber**: [Apple HIG modality](https://developer.apple.com/design/human-interface-guidelines/modality),
  [Atlassian modal dialog](https://atlassian.design/components/modal-dialog/usage).
- **Status**: V

### Halaman daftar dan pengaturan

#### Halaman daftar hanya berisi daftar

- **Lakukan**: satu daftar utama (tabel atau list), filter, aksi baris, dan satu aksi utama. Contoh:
  Project berisi tabel project dan **Buat project**; User berisi tabel user dan **Tambah user**.
- **Jangan**: form konfigurasi atau bagian pengaturan di atas, di samping, atau di bawah tabel; dua
  daftar utama berdampingan; daftar ditambah kartu konfigurasi.
- **Cek**: scroll halaman daftar sampai bawah. Tidak ada field input atau tombol Simpan di luar
  filter dan baris. Hitung daftar utama (1) dan tombol primary (paling banyak 1).
- **Sumber**: [GOV.UK summary list](https://design-system.service.gov.uk/components/summary-list/),
  [GOV.UK button](https://design-system.service.gov.uk/components/button/),
  [GOV.UK structuring forms](https://www.gov.uk/service-manual/design/form-structure) (inferensi).
- **Status**: S

#### Filter memakai kontrol filter, bukan tab

- **Lakukan**: filter daftar memakai `Select`, `Combobox`, atau chip filter yang tersimpan di URL
  (lihat [State tabel di URL](#state-tabel-di-url)).
- **Jangan**: tab sebagai filter daftar, mis. "Semua / Aktif / Selesai" sebagai `Tabs`.
- **Cek**: setiap kontrol berbentuk tab di halaman daftar mengganti tampilan objek, bukan menyaring
  baris yang sama.
- **Sumber**: [Atlassian tabs](https://atlassian.design/components/tabs/usage) (inferensi).
- **Status**: S

#### Pengaturan untuk hal yang jarang diubah

- **Lakukan**: halaman pengaturan berisi konfigurasi perilaku dan preferensi yang jarang diubah.
- **Jangan**: perintah alur kerja (buat task, ajukan review, impor) atau record yang sering diedit
  di halaman pengaturan.
- **Cek**: setiap tombol di halaman pengaturan mengubah konfigurasi, bukan membuat atau memproses
  record.
- **Sumber**: [Microsoft app settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings).
- **Status**: V

#### Opsi milik satu objek diedit di objek itu

- **Lakukan**: target KPI, bobot, reviewer, dan anggota objective atau project diedit di halaman
  objeknya. Pengaturan organisasi hanya memuat default dan kebijakan seluruh tenant.
- **Jangan**: daftar opsi per objek di halaman pengaturan.
- **Cek**: setiap field di pengaturan organisasi berlaku untuk seluruh tenant, bukan untuk satu
  objek.
- **Sumber**: [Apple HIG settings](https://developer.apple.com/design/human-interface-guidelines/settings),
  [Asana organization settings](https://help.asana.com/s/article/managing-organization-settings?language=en_US).
- **Status**: V

#### Pengaturan organisasi di halamannya sendiri

- **Lakukan**: zona waktu organisasi, masa retensi log audit, dan tampilan organisasi berada di
  halaman pengaturan organisasi (`/org/settings`, khusus admin), satu bagian per pengaturan dengan
  tombol Simpan per bagian.
- **Jangan**: menaruh pengaturan itu di atas atau di bawah daftar divisi, user, atau log audit.
- **Cek**: sebagai admin, buka Organisasi, User, dan Log audit di 1280 px dan 360 px, lalu scroll
  sampai bawah. Tidak ada field zona waktu, masa retensi, atau tema. Pengaturan itu terbuka dari
  satu tempat yang jelas di navigasi admin.
- **Sumber**: [Linear workspaces](https://linear.app/docs/workspaces),
  [GitHub managing organization settings](https://docs.github.com/en/organizations/managing-organization-settings),
  [Asana admin console](https://help.asana.com/s/article/how-to-access-the-admin-console?language=en_US).
- **Status**: V

### Pengaturan pribadi dan organisasi

#### Dua area pengaturan yang terpisah

- **Lakukan**: pengaturan pribadi (profil, bahasa, tema) berada di area per user yang terbuka untuk
  semua role. Pengaturan organisasi berada di area admin dengan judul sendiri.
- **Jangan**: satu halaman atau satu tombol Simpan yang mencampur keduanya.
- **Cek**: masuk sebagai staff dan sebagai admin. Staff tidak melihat bagian organisasi. Setiap
  halaman pengaturan hanya memuat satu cakupan. Di tab Network, satu Simpan tidak mengirim ke
  endpoint user dan endpoint organisasi sekaligus.
- **Sumber**: [Linear members and roles](https://linear.app/docs/members-roles),
  [Linear preferences](https://linear.app/docs/account-preferences),
  [GitHub managing organization settings](https://docs.github.com/en/organizations/managing-organization-settings),
  [Asana admin console](https://help.asana.com/s/article/how-to-access-the-admin-console?language=en_US).
- **Status**: V

#### Pengaturan pribadi di menu akun

- **Lakukan**: profil, bahasa, dan tema pribadi berada di route `/settings` (**Pengaturan saya**),
  yang dibuka dari menu akun di sidebar (desktop) dan dari **Lainnya** (ponsel). Tema juga bisa
  diganti langsung di menu akun (grup **Tema**: Terang, Gelap, Sistem sebagai `menuitemradio`) dan di
  region **Akun** sheet **Lainnya** (radio), memakai preferensi yang sama dengan Pengaturan saya.
- **Jangan**: pengaturan pribadi di halaman Organisasi atau di halaman kerja.
- **Cek**: sebagai staff dan admin, `/settings` bisa dibuka dari menu akun (1280 px) dan dari
  **Lainnya** (360 px), dan hanya memuat pengaturan pribadi.
- **Sumber**: [Linear preferences](https://linear.app/docs/account-preferences),
  [Jira personal settings](https://support.atlassian.com/jira-software-cloud/docs/manage-your-jira-personal-settings/).
- **Status**: V

#### Menyembunyikan bagian admin bukan otorisasi

- **Lakukan**: bagian organisasi tidak dirender untuk non-admin, dan API menolak perubahannya
  dengan `403`.
- **Jangan**: hanya menyembunyikan menu atau tombol.
- **Cek**: buka URL pengaturan organisasi langsung sebagai staff: halaman tidak tersedia. Kirim
  ulang request PATCH dari DevTools sebagai staff: `403`.
- **Sumber**: aturan proyek (`AGENTS.md`), [Linear members and roles](https://linear.app/docs/members-roles).
- **Status**: V

#### Preferensi pribadi mengikuti sistem secara default

- **Lakukan**: bahasa dan tema awalnya mengikuti browser dan OS, dengan pilihan per user untuk
  menimpanya.
- **Jangan**: menambah pengaturan yang tidak dibutuhkan atau menduplikasi pengaturan sistem.
- **Cek**: profil browser baru dengan bahasa Indonesia dan mode gelap membuka aplikasi dalam `id`
  dan tema gelap tanpa memilih apa pun.
- **Sumber**: [Apple HIG settings](https://developer.apple.com/design/human-interface-guidelines/settings)
  (penerapan ke Palemo adalah inferensi), [Linear preferences](https://linear.app/docs/account-preferences).
- **Status**: S

#### Peringatan sebelum perubahan organisasi yang berdampak luas

- **Lakukan**: sebelum menyimpan, sebutkan apa yang berubah bagi semua orang dan apakah bisa
  dibatalkan. Contoh: zona waktu menggeser "hari ini" dan tenggat; masa retensi yang lebih pendek
  menghapus event audit lama.
- **Jangan**: menyimpan diam-diam; menyamakan "sembunyikan" dengan "hapus permanen".
- **Cek**: ubah zona waktu organisasi dan masa retensi log audit. Konfirmasi yang menyebut akibatnya
  muncul sebelum request dikirim.
- **Sumber**: [Asana organization settings](https://help.asana.com/s/article/managing-organization-settings?language=en_US),
  [Atlassian custom fields](https://support.atlassian.com/platform-experiences/docs/add-custom-fields-to-projects-and-goals/).
- **Status**: V

### Tab dan halaman saudara

#### Tab hanya untuk tampilan dari satu objek

- **Lakukan**: tab untuk tampilan terkait dari satu objek (mis. objective: Ikhtisar / KPI / Anggota
  / Aktivitas).
- **Jangan**: tab untuk area tingkat atas, langkah wizard, filter, atau konten yang perlu
  dibandingkan berdampingan.
- **Cek**: setiap set tab menampilkan bagian dari objek yang sama dengan header yang sama.
- **Sumber**: [GOV.UK tabs](https://design-system.service.gov.uk/components/tabs/),
  [M3 tabs](https://m3.material.io/components/tabs/guidelines),
  [Fluent 2 tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage).
- **Status**: V

#### Paling banyak empat tab dengan label paralel

- **Lakukan**: paling banyak 4 tab, diurutkan menurut kepentingan, dengan label kata benda pendek
  yang paralel. Semua tab memakai ikon dan teks, atau semua tanpa ikon.
- **Jangan**: tab kelima atau lebih; campuran label kata benda dan kata kerja ("KPI / Tambah
  anggota").
- **Cek**: hitung tab dan baca labelnya di setiap halaman.
- **Sumber**: [M3 tabs](https://m3.material.io/components/tabs/guidelines),
  [Fluent 2 tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage).
  Batas 5 di Apple HIG berlaku untuk tab bar navigasi aplikasi, bukan tab di dalam halaman.
- **Status**: V

#### Tab URL dan tab dalam halaman tidak dicampur

- **Lakukan**: tab yang mengganti URL dibuat sebagai `<nav>` berisi link dengan
  `aria-current="page"`. Tab yang tidak mengganti URL memakai `Tabs` (`role="tablist"`).
- **Jangan**: satu baris tab yang sebagian mengganti URL dan sebagian tidak; tab di dalam tab.
- **Cek**: pilih setiap tab. URL berubah untuk semua tab di baris itu, atau tidak untuk satu pun.
  Tab aktif ditandai minimal dua cara (mis. garis bawah dan teks tebal).
- **Sumber**: [NN/g tabs, used right](https://www.nngroup.com/articles/tabs-used-right/).
- **Status**: V

#### Halaman saudara satu objek

- **Lakukan**: halaman-halaman dari satu objek (mis. Divisi: ikhtisar `/division` dan anggota
  `/division/members`) memakai header objek yang sama (nama, status, aksi utama) dan navigasi tab
  yang mengganti URL: `<nav>` dengan link dan `aria-current="page"`, bukan `role="tablist"`.
- **Jangan**: header yang berbeda antarhalaman saudara; halaman saudara yang hanya bisa dicapai
  lewat tombol di dalam konten.
- **Cek**: pindah antartab: URL berubah, header tidak bergeser, Back kembali ke tab sebelumnya, dan
  tab bisa dibuka di tab browser baru (klik tengah).
- **Sumber**: [NN/g tabs, used right](https://www.nngroup.com/articles/tabs-used-right/),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
  GOV.UK dan Atlassian melarang komponen tabs untuk navigasi halaman, karena itu tab ini dibangun
  sebagai link.
- **Status**: V

### Konsistensi antarlayar

#### Hal yang sama memakai pola yang sama

- **Lakukan**: halaman sejenis (daftar, detail, pengaturan) memakai kerangka yang sama: posisi
  judul, aksi utama, filter, dan pagination.
- **Jangan**: perbaikan lokal yang membuat satu layar berbeda dari layar sejenis.
- **Cek**: buka dua halaman daftar berdampingan (mis. Project dan User). Posisi judul, aksi utama,
  filter, dan pagination sama.
- **Sumber**: [NN/g consistency and standards](https://www.nngroup.com/articles/consistency-and-standards/),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

#### Footer dialog seragam

- **Lakukan**: tombol utama di kanan dan Batal di sebelah kirinya. Label tombol utama sesuai judul
  dialog. Tombol tutup (X) selalu ada di header.
- **Jangan**: urutan tombol yang berbeda antardialog; tombol utama "OK".
- **Cek**: buka tiga dialog berbeda dan bandingkan footer dan header-nya.
- **Sumber**: [Atlassian modal dialog](https://atlassian.design/components/modal-dialog/usage).
- **Status**: V

#### Pola dibangun dari komponen bersama

- **Lakukan**: pakai komponen bersama (`Tabs`, `Dialog`, `Field`, header halaman). Bila butuh
  variasi, ubah komponen bersamanya.
- **Jangan**: varian satu kali di satu layar.
- **Cek**: header halaman, tab, dan footer dialog tampak identik di semua layar.
- **Sumber**: [GOV.UK making your service look like GOV.UK](https://www.gov.uk/service-manual/design/making-your-service-look-like-govuk).
- **Status**: V

### Ponsel

#### Daftar dan detail bergantian dengan Kembali

- **Lakukan**: di ponsel daftar dan detail tampil bergantian. Kembali dari detail membawa ke daftar
  dengan posisi dan filter yang sama.
- **Jangan**: daftar dan detail dipaksa berdampingan di 360 px.
- **Cek**: di 360 px buka satu item dari daftar, lalu Kembali. Filter dan posisi scroll tetap.
- **Sumber**: [M3 list-detail](https://m3.material.io/foundations/layout/canonical-layouts/list-detail).
- **Status**: V

#### Panel pendukung di bawah konten utama

- **Lakukan**: di ponsel, panel pendukung (ringkasan KPI, info samping) tampil di bawah konten utama
  atau di bottom sheet.
- **Jangan**: panel pendukung di atas konten utama sehingga tugas utama terdorong ke bawah layar.
- **Cek**: di 360 px, konten utama halaman detail terlihat tanpa scroll melewati panel pendukung.
- **Sumber**: [Android canonical layouts](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts).
- **Status**: V

#### Tab yang tidak muat menjadi select atau bagian bertumpuk

- **Lakukan**: bila tab tidak muat di 360 px, tampilkan sebagai `Select`, bagian bertumpuk, atau
  biarkan tautan tab membungkus ke baris berikutnya (`SectionNav` di `src/shared/components`).

- **Jangan**: tab terpotong atau tersembunyi di overflow scroll horizontal.
- **Cek**: di 360 px dan 320 px, semua label tab atau pilihan terlihat tanpa scroll horizontal.
- **Sumber**: [Fluent 2 tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage),
  [GOV.UK tabs](https://design-system.service.gov.uk/components/tabs/).
- **Status**: V

#### Form panjang tampil layar penuh di ponsel

- **Lakukan**: di ponsel, form panjang tampil sebagai halaman atau layar penuh dengan tombol tutup
  (X) dan Simpan, dalam satu kolom, dengan `inputmode` atau `type` yang sesuai data (lihat
  [Isi form](#isi-form)).
- **Jangan**: form panjang di dialog kecil di ponsel.
- **Cek**: di 360 px buka form route (mis. KPI baru): layar penuh, satu kolom, dan keyboard angka
  untuk field angka.
- **Sumber**: [M3 dialogs](https://m3.material.io/components/dialogs/guidelines),
  [GOV.UK structuring forms](https://www.gov.uk/service-manual/design/form-structure),
  [Atlassian form](https://atlassian.design/components/form/usage).
- **Status**: V

### Layar dan fitur baru

#### Setiap layar tercatat di rencana web sebelum dibangun

- **Lakukan**: sebelum membangun layar atau fitur, tambahkan barisnya di bagian "Peta layar per
  journey" di [rencana web](PLAN.md) (role, layar, journey), lalu tentukan area navigasinya
  ([Navigasi dan arsitektur informasi](#navigasi-dan-arsitektur-informasi)) dan tempat form-nya
  ([Penempatan form](#penempatan-form)).
- **Jangan**: membangun layar tanpa entri, atau menaruh fitur di halaman yang kebetulan sudah ada.
- **Cek**: setiap halaman yang bisa dibuka dari navigasi punya baris di rencana web.
- **Status**: Aturan proyek
## Pola interaksi

Bagian ini menetapkan perilaku dasar kontrol: ukuran target, perilaku di ponsel, umpan balik,
konfirmasi, dan tooltip.

### Target sentuh

- Batas wajib semua target: 24×24 CSS px (WCAG 2.5.8, AA).
- Target utama di ponsel berukuran **44×44 px**: item bottom nav, tombol aksi, checkbox checklist
  termasuk area labelnya, dan tombol timer. Ukuran ini setara WCAG 2.5.5 (AAA) dan default Apple;
  bukan kewajiban WCAG AA.
- Rujukan platform: Apple default 44×44 pt, minimum 28×28 pt, dengan padding ±12 pt di sekitar
  elemen berbingkai; Android minimal 48×48 dp.
- Ikon kecil (aksi baris, tutup chip) minimal 24×24 px dengan jarak antartarget yang cukup.
- Di perangkat sentuh, tambah padding dengan varian `pointer-coarse:`.

Sumber: [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html),
[Apple HIG accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility),
[Android accessibility](https://developer.android.com/guide/topics/ui/accessibility/apps),
[Tailwind pointer-coarse](https://tailwindcss.com/docs/hover-focus-and-other-states) — V.

### Perilaku seperti aplikasi native di ponsel

| Aturan | Status |
|---|---|
| Hover hanya untuk perangkat yang bisa hover. Varian `hover:` Tailwind 4 sudah otomatis dibungkus `@media (hover: hover)`. | V ([Tailwind states](https://tailwindcss.com/docs/hover-focus-and-other-states), [MDN hover](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/hover)) |
| Tinggi layar penuh memakai `dvh` atau `svh`, bukan `100vh` (`vh` = `lvh`). Didukung Chrome 108, Firefox 101, Safari 15.4. | V ([MDN length](https://developer.mozilla.org/en-US/docs/Web/CSS/length)) |
| Font input ≥ 16 px di ponsel agar iOS Safari tidak zoom saat fokus. Tidak ada dokumen resmi WebKit; perilaku ini dikonfirmasi banyak laporan developer. Jangan mengatasinya dengan `maximum-scale=1`, karena merusak zoom (WCAG 1.4.4). Aturan `@media (pointer: coarse)` ini ada di `src/styles/base.css` di luar `@layer`, karena style tanpa layer menang atas utilitas Tailwind seperti `text-sm`. | S |
| Kontainer scroll di dalam sheet atau drawer memakai `overscroll-behavior: contain` agar scroll tidak bocor ke halaman dan pull-to-refresh tidak terpicu. | V ([MDN overscroll-behavior](https://developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior)) |
| Highlight tap bawaan dihilangkan (`-webkit-tap-highlight-color: transparent`), tetapi state `:active` sendiri tetap disediakan. | P |
| Tombol bereaksi saat ditekan: `active:scale-[0.97]`, dimatikan dengan `motion-reduce`. | P |

### Umpan balik dan loading

| Situasi | Pola | Sumber | Status |
|---|---|---|---|
| Aksi apa pun | State tekan langsung muncul (< 100 ms). | NN/g, `specs/05-security-performance-standards.md` | V |
| Mutasi > 300 ms | Tombol menampilkan "Menyimpan…" dan spinner kecil yang baru muncul setelah 300 ms. Klik kedua diabaikan (`aria-disabled`; fokus tidak hilang). Animasi berulang untuk proses < 1 detik mengganggu, jadi spinner ditunda. | `specs/05-security-performance-standards.md`, NN/g | V |
| Muat halaman pertama (struktur diketahui) | Skeleton berisi placeholder konten, bukan frame kosong. Tanpa indikator bila < 1 detik; skeleton atau spinner untuk 2–10 detik; progress bar bila > 10 detik. | [NN/g skeleton screens](https://www.nngroup.com/articles/skeleton-screens/) | V |
| Muat satu modul (kartu dashboard) | Spinner kecil di dalam kartu, atau skeleton seukuran kartu. | idem | V |
| Ganti halaman, filter, atau sort | Data lama tetap tampil dan diredupkan, dengan `aria-busy="true"`, tanpa skeleton. | TanStack Query | V |
| Proses panjang (impor, laporan) | Progress bar persen, dengan tombol batal bila bisa. | NN/g | V |

Skeleton, spinner, dan progress bar menghormati `motion-reduce`: animasi kilau dimatikan.

### Konfirmasi dan urungkan

Urungkan lebih baik daripada konfirmasi bila aksinya bisa dibalik. Konfirmasi hanya untuk aksi
berdampak besar yang tidak bisa dibalik, karena konfirmasi yang terlalu sering membuat orang
menyetujui tanpa membaca. Label tombol konfirmasi menyebut hasilnya ("Tolak task"), bukan
"Ya" atau "Tidak".
[NN/g confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/) — V.

| Aksi | Pola |
|---|---|
| Centang checklist, ubah urutan, ubah filter | Langsung berjalan, tanpa konfirmasi dan tanpa toast. |
| Hapus item checklist, lepas tautan knowledge | Langsung berjalan, dengan toast **Urungkan**. |
| Hapus task, item knowledge, objective, atau KPI | `AlertDialog` yang menyebut nama objek dan berisi "Tindakan ini tidak bisa dibatalkan." API tidak menyediakan pemulihan. |
| Arsipkan divisi | `AlertDialog`, lalu toast **Urungkan**. Divisi yang diarsipkan bisa dipulihkan. |
| Nonaktifkan user, ubah role | `AlertDialog` yang menyebut nama user dan dampaknya. User tidak dihapus. |
| Ajukan review | `ConfirmDialog` "Ajukan TASK untuk review?" yang menyebut jumlah item checklist yang masih terbuka, menyatakan bahwa detail dan checklist tidak bisa diubah selama review, dan berisi catatan opsional untuk reviewer (paling banyak 4000 karakter). Error tetap ditampilkan di dalam dialog. |
| Setujui atau tolak review | `AlertDialog` yang menyebut bahwa review berikutnya akan terbuka. Keputusan review bersifat append-only dan tidak bisa diurungkan. Fokus awal pada opsi yang tidak destruktif. |
| Keluar dari form dengan perubahan belum tersimpan | `AlertDialog` "Buang perubahan" / "Lanjut mengedit". |

Toast yang berisi aksi memakai `timeout` lebih panjang dari bawaan 5 detik: 8 detik untuk
**Urungkan** pada checklist dan tautan knowledge serta untuk **Buka task**; 10 detik untuk arsip
divisi dan penutupan tab di **Halaman terbuka**. Toast Base UI berhenti menghitung saat di-hover,
mendapat fokus, atau saat jendela kehilangan fokus. Dasarnya WCAG 2.2.1 (Timing Adjustable, A), yang
berlaku untuk aksi berbatas waktu. — S

Toast memakai komponen Toast shadcn (primitif Base UI) dari `src/components/ui`. Jangan menambah
`sonner` atau `vaul`.


### Tooltip

- Tooltip bukan satu-satunya tempat info penting. Tooltip tidak berfungsi di layar sentuh dan
  harus muncul juga saat fokus keyboard.
  [NN/g tooltip guidelines](https://www.nngroup.com/articles/tooltip-guidelines/) — V.
- Tombol yang hanya berisi ikon tetap punya `aria-label`; tooltip hanya tambahan.
- Tooltip pertama muncul setelah jeda. Bila satu tooltip sudah terbuka, tooltip di sebelahnya
  langsung muncul tanpa animasi. — P. Base UI `Tooltip.Provider` mendukungnya lewat `timeout`;
  aplikasi saat ini hanya memasang `delay` 400 ms di sidebar. — B

- Aturan atau penjelasan yang perlu dibaca di layar sentuh memakai popover **?** yang bisa dibuka
  dengan tap dan keyboard (lihat [Penjelasan sistem bukan teks permanen](#penjelasan-sistem-bukan-teks-permanen)).

## Pola layar

Bagian ini menetapkan pola untuk layar utama Palemo. Struktur halaman detail diatur di
[Halaman detail](#halaman-detail).

### Pekerjaan saya

Layar ini dipakai staff dan setiap role yang punya task.

- Urutan isi halaman:
  1. **KPI yang perlu diperbarui**: KPI milik user yang realisasinya jatuh tempo atau terlambat.
     Bagian ini hanya tampil bila daftarnya tidak kosong. Baris terlambat di atas, dengan badge
     **Realisasi terlambat** (bukan "Terlambat", yang merupakan kata risiko). **Isi realisasi**
     membuka dialog realisasi (`?kpi=ID&checkin=new`); **Isi semua (n)** (`?checkin=all`) membuka
     dialog yang sama untuk setiap KPI secara berurutan.
  2. Daftar task.
  3. **KPI saya** untuk tahun berjalan.
- Filter tenggat berupa `Select` (Hari ini, Terlambat, Minggu ini, Semua yang terbuka), disimpan
  di URL `?due=`. Nilai awal `today`.
- Setiap task tampil sebagai kartu di semua ukuran layar, berisi:
  - judul (link ke detail);
  - asal task: KPI, Project, atau task lepas;
  - tenggat;
  - status;
  - jumlah item checklist selesai ("3/5", angka tabular).
- Tenggat ditulis absolut ("11 Des") ditambah konteks ("hari ini", "terlambat 2 hari"). Lihat
  [Bahasa, tanggal, dan angka](#bahasa-tanggal-dan-angka).
- Status terlambat ditandai ikon dan teks; merah hanya tambahan.
- Keadaan kosong per filter, mis. "Tidak ada task jatuh tempo hari ini". Filter Hari ini menautkan
  ke **Lihat minggu ini**. Tombol **Buat task** tampil di keadaan kosong filter Semua yang terbuka.
- Daftar task dan daftar KPI di layar ini memakai **Muat lagi**, bukan pagination (lihat
  [Pagination cursor](#pagination-cursor)).

### Detail task

- **Ponsel** (satu kolom), dari atas ke bawah:
  1. header: tautan ke induk (KPI atau Project), judul, badge status, tenggat absolut;
  2. alasan revisi terakhir (bila status revisi) sebagai `Alert`;
  3. checklist (baris ≥ 44 px; centang langsung disimpan);
  4. knowledge terkait;
  5. riwayat review sebagai timeline (append-only, terbaru di atas).
- **Aksi utama** (satu tombol, mis. **Ajukan review**) berada di footer sticky di ponsel. Footer
  diberi `env(safe-area-inset-bottom)` dan tidak menutupi elemen yang fokus
  (`scroll-padding-bottom`).
- **Timer**: di bawah `lg`, tombol mulai dan hentikan berada di bawah fakta utama, dan kartu Waktu
  hanya berisi log waktu. Mulai `lg`, timer berada di kolom samping.
- **Desktop mulai `lg`**: dua kolom. Kolom utama berisi deskripsi, checklist, dan riwayat review;
  kolom samping berisi timer dan **Standar** (knowledge yang ditautkan ke task, KPI, atau project sebagai acuan kerja).
- **Mengedit**: detail dan perencanaan task diubah lewat dialog `?edit=details` dan
  `?edit=planning` dari menu **Lainnya** di header halaman.
- Centang checklist memakai optimistic update lewat UI (`variables` + `isPending`), karena hasilnya
  hanya tampil di satu tempat.
  [TanStack optimistic updates](https://tanstack.com/query/v5/docs/framework/react/guides/optimistic-updates) — V.

### Timer

Timer aktif selalu terlihat di shell.

- **Ponsel**: bar ringkas di atas bottom nav berisi nama task (dipotong), durasi (format di bawah), dan
  tombol Stop (44 px). Mengetuk bar membuka task. Ruangnya dicadangkan (lihat
  [Layout shift](#layout-shift)).
- **Tablet dan desktop**: slot berlebar tetap di baris atas.
- Durasi dihitung dari `started_at` milik server, bukan dari penghitung lokal. Tampilan diperbarui
  setiap detik dengan Manrope `tabular-nums`. Saat tab browser tidak terlihat, pembaruan berhenti
  dan dihitung ulang saat tab kembali.
- Jangan memasang `aria-live` pada angka yang berdetak. Yang diumumkan hanya mulai, berhenti, dan
  berhenti otomatis (`role="status"`).
- Timer berhenti otomatis setelah 12 jam. Entri bertanda `auto_closed` tampil dengan label
  "Dihentikan otomatis" dan ikon.
- Sinkron antartab: `GET /me/time-entries/active` diambil ulang saat jendela mendapat fokus dan
  setiap 5 menit selama timer berjalan. `BroadcastChannel` dipakai setelah mulai atau berhenti.
- Durasi ditulis `j:mm:ss` tanpa nol di depan jam (`1:05:09`, `0:04:12`).
- Hanya satu timer berjalan per user. Bila timer lain sedang berjalan, task menampilkan tautan ke
  task tersebut dan tombol **Hentikan timer lain dan mulai yang ini**. Setelah dipindah,
  `role="status"` mengumumkan "Timer dipindah ke task ini". Perpindahan ini tidak punya Urungkan.

### Papan task

- Papan adalah tampilan lain dari daftar task yang sama. Pilihannya ada di grup **Tampilan**
  (**Daftar** / **Papan**) dan disimpan di URL (`?view=board`), bukan di halaman terpisah.
- Setiap aksi seret dan lepas punya alternatif tanpa seret: tombol **Pindahkan ke…** di kartu
  membuka menu kolom tujuan (WCAG 2.2 SC 2.5.7).
- Papan tidak membuat transisi baru. Kolom yang hanya bisa dicapai lewat keputusan reviewer
  (Selesai, Perlu revisi, Ditolak) membuka dialog keputusan untuk reviewer; pemirsa lain mendapat
  toast berisi alasannya, dan kartu kembali ke kolom asal.
- Setiap kolom dipaginasi (50 kartu + **Muat lainnya**). Jumlah di heading kolom ditulis `50+`
  selama masih ada halaman berikutnya.
- **Lebar**: papan memakai lebar penuh area konten. Mulai `md`, kolom berisi berbagi lebar sama
  rata (minimum 10rem, maksimum 20rem), sehingga di 1280 px kelima kolom terlihat tanpa scroll
  horizontal; scroll horizontal hanya muncul bila tidak muat (tablet, atau kolom Ditolak ditampilkan).
  Di bawah `md`, setiap kolom selebar `min(85vw, 18rem)` dan digeser horizontal dengan scroll snap.
- **Kolom kosong** (sudah dimuat, 0 kartu) menyempit menjadi strip 3rem dengan nama dan jumlah
  vertikal. Strip tetap menjadi target lepas dan melebar saat kartu diseret di atasnya.
- **Di halaman detail** (Detail project): saat tampilan Papan dipilih, papan keluar dari kolom utama
  dan mengisi satu baris penuh di bawah fakta kunci; isi utama dan panel samping (Info, knowledge)
  tetap dua kolom di bawah papan (bagian task diberikan ke slot `sectionNav` `DetailPage`, bukan
  `childList`). Panel samping
  tidak dipindah ke sheet atau menu ⋯ agar isinya tetap terlihat dan bisa dicari, sesuai
  [Panel pendukung di bawah konten utama](#panel-pendukung-di-bawah-konten-utama). Tampilan Daftar
  tetap di kolom utama.
- **Kartu** hanya berisi judul (paling banyak 3 baris, judul lengkap di tooltip), satu tanggal, dan
  avatar PIC, plus menu kartu **⋯** (nama aksesibel "Pindahkan ‹judul› ke…") di baris bawah. Tanggal
  ditulis relatif bila terlambat atau jatuh tempo dalam 7 hari ("Besok", "3 hari lagi", "Terlambat
  2 hari", merah hanya untuk terlambat), selain itu absolut ("Tenggat 23 Des 2026"); tanggal absolut
  ada di tooltip dan teks `sr-only`. Task tanpa tenggat tidak menampilkan baris tanggal. Induk task
  hanya tampil bila berupa KPI, atau project di luar Detail project; "Task lepas" tidak ditampilkan.

### Antrean review dan keputusan

- Daftar diurutkan dari yang paling lama menunggu. Kolomnya: task, KPI atau Project, PIC utama,
  dan lama menunggu (relatif, "3 hari"). Filter status disimpan di URL `?status=pending|decided`.
- Lama menunggu hanya ditampilkan sebagai angka, tanpa warna merah.
- Setiap review dibuka di route `/reviews/$id` di semua lebar layar.
- Keputusan diambil di halaman, bukan modal, karena reviewer perlu melihat hasil kerja:
  - catatan (`Textarea`) di kolom utama, wajib untuk minta revisi dan tolak (labelnya menyebut
    wajib); catatan kosong memfokuskan field beserta error-nya;
  - tombol keputusan (setujui, minta revisi, tolak) di bar keputusan yang sticky.
- Setujui dan tolak memakai konfirmasi (lihat [Konfirmasi dan urungkan](#konfirmasi-dan-urungkan)).
- Bila orang lain sudah memutuskan lebih dulu (`409`), halaman menjelaskannya dan menampilkan
  keputusan tersebut.
- Setelah keputusan, review berikutnya yang menunggu terbuka (atau antrean kosong), dan
  `role="status"` mengumumkan hasilnya, mis. "Disetujui. 4 tersisa."
- Self-review: tombol keputusan tidak ditampilkan, dan API tetap menolak dengan `403`.

### Divisi, objective, KPI, dan editor bobot

- Halaman divisi menampilkan visi dan daftar misi (bisa dilipat di ponsel), dengan **Ubah visi**,
  **Tambah misi**, dan menu per misi (**Ubah**, **Arsipkan**) untuk role dengan
  `permissions.can_edit`. Header tidak punya tombol **Ubah visi dan misi**; dialog gabungan
  (`?about=edit`, untuk mengurutkan misi) dibuka dari menu **⋯** header. Mulai `md`, visi dipotong dua
  baris dan misi ditampilkan dua pertama satu baris; satu tombol **Tampilkan lebih banyak** /
  **Tampilkan lebih sedikit** (`aria-expanded`) membuka seluruh blok, tanpa pengembang kedua seperti
  "+n lainnya". Lalu objective tahun
  yang dipilih (pemilih tahun di URL `?year=`), dikelompokkan per misi.
- Setiap objective menampilkan capaian (%) dan badge risiko (teks dan ikon).
- **Waktu berjalan** / **Time elapsed**: bagian tahun yang sudah lewat (hari ke-n ÷ jumlah hari
  tahun itu, zona organisasi), pembanding capaian untuk risiko; cara hitung di popover **?**.
- KPI tampil sebagai tabel mulai `md` dan sebagai kartu di ponsel (lihat
  [Ponsel: tabel menjadi kartu](#ponsel-tabel-menjadi-kartu)).
- Kolom KPI: nama, satuan, nilai awal, target, realisasi, capaian %, bobot %, penanggung jawab,
  sumber realisasi, dan risiko.
- **Editor bobot** dibuka lewat tombol **Atur bobot** (mode edit di halaman objective):
  - Setiap baris atau kartu KPI menampilkan field bobotnya sendiri, dan nilai KPI tetap terlihat.
    Total, **Batal**, **Bagi rata**, dan **Simpan** berada di bar yang menempel di bawah.
  - Bobot berupa bilangan bulat 1–100.
  - Total berjalan ditampilkan sebagai teks dan ikon ("Total 90% dari 100%") dengan saran
    ("Tambahkan 10%"). Total diumumkan lewat `role="status"` setelah jeda ±300 ms, bukan di setiap
    ketikan.
  - Tombol **Bagi rata** mengisi bobot sama rata. Sisa pembulatan diberikan ke KPI pertama.
  - Tombol Simpan tidak dinonaktifkan. Bila total ≠ 100%, submit menampilkan error di dekat total
    dan memfokuskannya (WCAG 3.3.1, 3.3.3). API juga menolak.
  - Bobot disimpan lewat `PUT /objectives/{id}/kpi-weights` dengan `If-Match` versi objective.
- **Realisasi KPI**:
  - Sumber manual: tombol **Isi realisasi** membuka responsive dialog berisi field angka.
  - Sumber otomatis: nilai hanya lihat dengan teks "Dihitung otomatis dari task", bukan hanya
    tooltip.
- Kontrol edit tampil sesuai `permissions` dari API; server tetap memeriksa izin.

### Dashboard

Dashboard Palemo bersifat operasional: dibaca sekilas, satu fokus, dan interaksi minimal.

- Pakai bar atau garis progres. Hindari gauge, donut atau pie, treemap, dan grafik 3D.
- Warna tidak dipakai untuk menyatakan besaran.
  [NN/g dashboards](https://www.nngroup.com/articles/dashboards-preattentive/) — V.
- Ringkasan manager: tile risiko berisi total, lalu `DataTable` satu baris per divisi (kartu di
  ponsel) berisi capaian objective %, capaian KPI %, dan jumlah per status risiko. Divisi berisiko
  di atas. `/overview?division=ID` menampilkan dashboard satu divisi.

- Status risiko memakai badge teks dan ikon dari set tetap (lihat
  [Set kata risiko kecil dan tetap](#set-kata-risiko-kecil-dan-tetap)); token warnanya di
  [Token shadcn](#token-shadcn).
- Beban kerja: tabel orang × (selesai, terbuka, terlambat), angka saja, tanpa warna merah. Minggu
  dipilih lewat URL `?week=`.
- Grafik dimuat secara lazy, dan setiap grafik punya padanan teks atau tabel (WCAG 1.1.1, 1.4.1).
- Angka di dashboard sama persis dengan respons API. Pembulatan memakai satu helper format persen
  di `src/shared/lib`, sehingga tidak ada pembulatan berbeda antarlayar.
### Knowledge: editor penuh dan tampilan baca

Knowledge mengikuti pola editor dokumen (Google Docs, Notion, Confluence): dokumen dibuat dengan satu
klik, ditulis di layar penuh, disimpan otomatis, dan dibaca di kolom baca yang sempit. Pola ini
menggantikan form "judul, jenis, divisi, lalu editor" yang dipakai sebelumnya. Riset pendukung ada di
[riset aplikasi pembanding](research/ux-benchmark-apps.md).

#### Dokumen baru dengan satu klik

- **Lakukan**: **New document** di daftar Knowledge membuka menu template (Blank, SOP, Guide).
  Memilih template langsung membuat draf privat (`status=draft`, `Idempotency-Key`) dan membuka
  editor; `/knowledge/new?template=` melakukan hal yang sama lalu mengganti entri riwayat.
- **Jangan**: form judul, jenis, divisi, atau berbagi sebelum editor terbuka.
- **Cek**: dari daftar Knowledge, pilih **New document › SOP**. Editor terbuka dengan heading SOP,
  kursor berada di paragraf pertama di bawah heading pertama (bukan di heading), dan mengetik tanpa
  klik tersimpan sebagai paragraf biasa.
- **Status**: S

#### Editor layar penuh dengan bar atas tipis

- **Lakukan**: editor memakai layout `_editor` tanpa shell aplikasi (`/knowledge/$id/edit`). Bar
  atas berisi, berurutan: Kembali (`Esc`), judul yang bisa diubah langsung, badge Draft (desktop),
  **Undo** dan **Redo** (tombol ikon), **Link to work** (tombol ikon tautan), status simpan, **Share**,
  dan menu **⋯**. Di 360 px, **Share** tetap terlihat sebagai tombol ikon
  dengan nama aksesibel "Share". Kembali dan `Esc` menutup sesi lalu kembali ke layar asal (riwayat
  browser; tanpa riwayat: detail dokumen).
- **Jangan**: tombol Simpan; panel samping metadata; aksi lain di bar atas selain yang disebut di
  atas.
- **Cek**: di 1280 px dan 360 px, bar atas tidak terpotong dan **⋯** terlihat. Tekan `Esc` di isi
  dokumen: kembali ke layar asal. `Esc` di field judul hanya membatalkan perubahan judul.
- **Status**: S

#### Chrome Wordcraft di dalam editor

- **Lakukan**: Wordcraft hanya menampilkan tab ribbon, ribbon, penggaris, dokumen, dan status bar
  (halaman, kata, zoom). Wordcraft menggambar seluruh UI-nya di `<canvas>`, jadi CSS dan selector
  DOM tidak bisa menyembunyikan bagiannya; `wordcraft-editor.tsx` memakai cara berikut:
  - preferensi `uiScale = 100` di `wordcraft/config.toml`, karena `auto` memperbesar UI 2× di layar
    2x dan 3× di ponsel 3x;
  - title bar Wordcraft (AutoSave, Save, Undo/Redo, judul, cari perintah, avatar; tinggi token tema
    `size.bar.title` = 32 px pada skala 100) dipotong dengan menggeser iframe 32 px ke atas di dalam
    wadah `overflow-hidden`. Undo dan Redo pindah ke bar atas Palemo. Cari perintah tidak
    dipertahankan: daftarnya memuat perintah desktop (Open, Options, makro) yang melewati alur simpan
    Palemo, dan semua perintah dokumen sudah ada di ribbon;
  - tab Mailings, Developer, Citations, dan Help disembunyikan lewat `tools.customizeRibbon` (`hide`),
    sekali per editor. Developer (content control, mode desain) dan Citations (penyedia sitasi
    eksternal; hampir semua tombolnya nonaktif tanpa penyedia) tidak berguna di Palemo; Help berisi
    Check for Updates, Discord, dan daftar perintah. Draw tetap: tinta tersimpan di DOCX;
  - ribbon ringkas (`ribbonCollapsed = true`) hanya pada pemakaian pertama (penanda localStorage
    `palemo-editor-defaults`); pilihan pengguna sesudahnya dipertahankan Wordcraft. Penggaris
    dimatikan saat dokumen terbuka (`view.state`, lalu `view.ruler`) dan bisa dinyalakan dari
    View › Ruler selama sesi;
  - tab File (New, Open, Close, Save As yang bentrok dengan alur dokumen Palemo) ditutup elemen
    `data-slot="wordcraft-file-tab-cover"` 48×32 px berwarna latar tab Wordcraft (`#f0f0f0`, gelap
    `#1f1f1f`); tema Wordcraft mengikuti tema Palemo lewat `view.interfaceTheme`;
  - tombol Share Wordcraft membuka dialog Bagikan Palemo. Wordcraft tidak punya API untuk
    menyembunyikannya (`customizeRibbon` menolak `Share`), dan di mode host `file.share` hanya
    mengembalikan petunjuk tanpa mengubah state yang bisa diamati. Tombol itu selalu menempel di
    tepi kanan baris tab, jadi bridge menangkap pointer, mouse, dan touch di 24 px paling kanan
    baris tab (y 32–66 px di dalam iframe) dan memanggil `onShare`;
  - dokumen baru (template atau kosong) dan impor Markdown memakai font tema Inter yang dibundel
    Wordcraft (`design.themeFonts`), sehingga tidak ada peringatan "fonts not installed" dan tidak
    ada unduhan font tambahan. Dokumen baru ditandai bahasa locale Palemo (`review.language`,
    `scope: "document"`, `default: true`): id-ID atau en-US. Wordcraft 0.21.0 tidak punya kamus
    Indonesia (status bar "Indonesian (no dictionary)"), jadi teks id-ID tidak diberi garis merah;
  - Comments dan mode Editing tetap tampil: komentar dan tracked changes tersimpan di DOCX.
- **Pengecualian**: pemilih font Wordcraft 0.21.0 di web menampilkan "Loading fonts…" dan tidak
  bisa dibuka; tidak ada perintah atau preferensi yang memuatnya (`font.add`, `font.loadSystem`,
  `fontPicker.preview` sudah dicoba). Status bar tidak bisa
  disembunyikan lewat API dan tetap tampil (halaman, kata, bahasa, zoom). Antarmuka Wordcraft tidak
  punya bahasa Indonesia, jadi tetap bahasa Inggris (`lang="en"` pada iframe). Dokumen lama yang
  memakai Aptos tidak diubah dan tetap menampilkan peringatan font.
- **Jangan**: menyuntikkan CSS ke halaman `/editor/` atau mengubah CSP-nya untuk tujuan ini;
  menebak posisi tombol yang tidak menempel ke tepi.
- **Cek**: di 1280 px dan 360 px (DPR 2–3) editor tidak menampilkan AutoSave, judul kedua, kotak cari,
  avatar, tab File, Mailings, Developer, Citations, atau Help; ribbon ringkas dan tanpa penggaris pada
  pemakaian pertama. Menekan Share Wordcraft membuka dialog Bagikan Palemo. Dokumen baru di locale id:
  status bar "Indonesian (no dictionary)", tanpa garis merah, tanpa "fonts not installed". Ganti tema
  Palemo: baris tab Wordcraft ikut berganti dan penutup tab File tidak terlihat sebagai kotak. Saat
  Wordcraft naik versi, ukur ulang tinggi title bar, baris tab, posisi tab File dan tombol Share.
- **Status**: S

#### Aksi lain di menu ⋯

- **Lakukan**: menu **⋯** editor berisi, berurutan: Details, Link to work, Comments, Version
  history, Name version, Download DOCX, Export PDF, lalu Delete document (destruktif, terakhir). Di
  tampilan baca: Download DOCX, Export PDF, Version history, Link to work, Comments, Activity, Delete
  document. Item
  yang tidak bisa dipakai tetap tampil nonaktif dengan alasan di tooltip (mis. "Nothing saved yet").
  Pembaca tanpa hak ubah tetap bisa mengunduh dan mengekspor.
- **Jangan**: item yang hilang tanpa alasan; Delete di posisi selain terakhir.
- **Cek**: buka **⋯** sebagai penulis dan sebagai pembaca; urutan dan item sesuai daftar di atas.
- **Status**: S

#### Tautan ke pekerjaan dari dalam editor

- **Lakukan**: tombol **Link to work** di bar atas, dan `Ctrl+K` / `Cmd+K` saat ada teks terpilih,
  membuka pemilih yang sama dengan **⋯ › Link to work** (Type, lalu target yang boleh ditautkan
  menurut `permissions` API). Target yang sudah tertaut tetap bisa dipilih. Setelah memilih, Palemo
  membuat knowledge link di API (idempoten) dan menyisipkan hyperlink di posisi kursor: teksnya
  adalah teks terpilih, atau nama target bila tidak ada pilihan; URL-nya adalah rute Palemo absolut
  (`/tasks/ID`, `/kpis/ID`, `/projects/ID`, `/objectives/ID`). Tooltip tombol menyebut aturannya:
  menghapus hyperlink dari teks tidak menghapus link di "Used in"; link dikelola di **⋯ › Link to
  work**. Tanpa teks terpilih, `Ctrl+K` tetap membuka dialog Link milik Wordcraft.
- **Lakukan**: di tampilan baca, hyperlink ke rute Palemo di origin yang sama dibuka di aplikasi
  (navigasi router, klik dengan modifier tetap membuka tab baru); hyperlink lain dibuka di tab baru
  dengan `rel="noopener noreferrer"`.
- **Jangan**: menghapus knowledge link saat hyperlink dihapus dari dokumen; menyisipkan URL relatif
  (Word dan PDF tidak bisa membukanya).
- **Cek**: jalankan J-W10.
- **Status**: S

#### Komentar Wordcraft

- **Lakukan**: komentar dibuat di Wordcraft (Review › New Comment, `Ctrl+Alt+M`) dan tersimpan di
  DOCX. Server mengekstrak ringkasannya saat dokumen disimpan. Badge "N comments" (komentar terbuka,
  tanpa balasan) tampil di baris daftar Knowledge dan di baris meta detail. **⋯ › Comments** membuka
  sheet (pola sheet Activity): di tampilan baca isinya dari API (`GET /knowledge/{id}/comments`,
  halaman 20), dengan penulis, waktu, teks yang dikomentari, status Resolved, dan jumlah balasan; di
  editor isinya dari dokumen yang sedang dibuka (`review.comments`), dan klik komentar memindahkan
  kursor ke teks yang dikomentari. Filter **Comments = Has open comments** di daftar
  (`?comments=open`).
- **Jangan**: sistem notifikasi baru untuk komentar; menampilkan komentar draf kepada orang yang tidak
  bisa membaca draf.
- **Cek**: jalankan J-W11.
- **Status**: S

#### Watermark draf

- **Lakukan**: dokumen berstatus Draft menampilkan watermark diagonal "DRAFT" (id: "DRAF") di editor,
  sehingga **Export PDF** dari editor juga memuatnya; **Export PDF** di tampilan baca (cetak browser)
  menampilkan watermark yang sama lewat elemen khusus cetak. Watermark dipasang setelah dokumen
  dibuka dan baseline simpan direset tanpa mengunggah, lalu bentuk watermark (VML
  `PowerPlusWaterMarkObject` dengan teks DRAF/DRAFT) dilepas dari DOCX sebelum setiap unggahan.
  Setelah **Publish** dari editor, watermark dilepas dari dokumen yang terbuka. Dokumen yang sudah
  punya watermark sendiri tidak diberi watermark DRAF.
- **Pengecualian**: **Download DOCX** dari halaman detail mengunduh file tersimpan apa adanya, jadi
  draf yang diunduh tidak bertanda watermark.
- **Jangan**: watermark dalam file yang tersimpan, versi terbit, atau salinan konflik.
- **Cek**: jalankan J-W12.
- **Status**: S

#### Simpan otomatis dan versi per sesi

- **Lakukan**: perubahan disimpan otomatis ±2 detik setelah berhenti mengetik, saat tab
  disembunyikan, dan saat editor ditutup. `Ctrl+S` / `Cmd+S` dan **Save** di File Wordcraft
  menyimpan seketika. Status simpan memakai `role="status"`: Saving…, Saved, atau Not saved dengan
  **Retry**. Satu versi dibuat per sesi: saat editor ditutup, setelah 30 menit tanpa aktivitas, atau
  lewat **Name version**. Konflik `412` menghentikan simpan otomatis sampai pengguna memilih.
- **Jangan**: versi per simpan otomatis; menutup editor saat ada perubahan yang gagal disimpan tanpa
  konfirmasi.
- **Cek**: ketik, tunggu status Saved, tutup editor, lalu buka **Version history**: ada satu versi
  baru.
- **Status**: S

#### Draf privat

- **Lakukan**: dokumen baru adalah draf yang hanya terlihat oleh pembuatnya ("Draft · Only you").
  **Share › Publish** membuatnya terlihat sesuai berbagi. Draf kosong dihapus saat editor ditutup.
  Privasi draf ditegakkan di API (authz dan query), bukan hanya di UI.
- **Jangan**: menampilkan target berbagi divisi pada draf seolah sudah terlihat.
- **Cek**: jalankan J-W9: supervisor tidak menemukan draf staff sampai draf itu dipublikasikan.
- **Status**: S

#### Tampilan baca

- **Lakukan**: kolom baca ±72ch dengan satu baris meta "Jenis · Divisi · Updated ‹waktu› by
  ‹nama›" dan badge Draft. Daftar isi dari heading: sticky di samping mulai `lg`, menu dropdown di
  bawah `lg`, tidak tampil bila dokumen tanpa heading. "Used in" berupa chip yang membungkus baris;
  lebih dari 6 chip memakai **Show more** / **Show less**. Header: **Edit** (primary), **Share**
  dengan chip status berbagi, dan **⋯**. Versi lama menampilkan banner dengan **Restore version n**
  dan **Back to current version**.
- **Pengecualian**: detail knowledge tidak memakai strip fakta kunci dan panel samping dari
  [Isi utama dan panel metadata](#isi-utama-dan-panel-metadata), karena isi dokumen adalah konten
  utama.
- **Cek**: di 360 px, chip membungkus tanpa scroll horizontal dan daftar isi tersedia lewat menu.
- **Status**: S

#### Daftar Knowledge

- **Lakukan**: filter **Show** (All documents / My drafts, `?status=draft`) bagi yang boleh menulis,
  bersama filter Comments (Has open comments), Kind, dan Division. Baris **Recently opened** (paling banyak 6) tampil di atas daftar
  hanya tanpa pencarian, cursor, atau filter draf.
- **Pengecualian**: **Recently opened** adalah satu-satunya bagian selain daftar utama yang boleh
  ada di halaman daftar (lihat [Halaman daftar hanya berisi daftar](#halaman-daftar-hanya-berisi-daftar));
  bagian itu berisi link, bukan field atau tombol Simpan.
- **Jangan**: tab "All / My drafts" (lihat
  [Filter memakai kontrol filter, bukan tab](#filter-memakai-kontrol-filter-bukan-tab)).
- **Status**: S

## Form dan field

Bagian ini menetapkan isi form, tempat form, validasi, penanganan error API, model simpan, dan
komponen field.

### Isi form

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Label terlihat di atas field. Placeholder tidak menggantikan label, dan teksnya juga wajib 4.5:1 (WCAG 1.4.3). | shadcn `Field` + `FieldLabel`. Petunjuk dan aturan format memakai `FieldDescription` di bawah kontrol, lalu error, untuk semua jenis field (teks, pilihan, tanggal, orang). Dengan satu posisi ini, kontrol dalam satu baris tetap sejajar dan petunjuk format tanggal menempel pada field-nya. | [NN/g placeholders](https://www.nngroup.com/articles/form-design-placeholders/), [NN/g web forms](https://www.nngroup.com/articles/web-form-design/) | V |
| Satu kolom. Pengecualian: field pendek yang saling terkait (tanggal mulai dan selesai). | Semua form. | NN/g web forms | V |
| Tandai field wajib. | Lihat [Satu konvensi wajib dan opsional](#satu-konvensi-wajib-dan-opsional). | [NN/g required fields](https://www.nngroup.com/articles/required-fields/) | V |
| Jelaskan aturan format sejak awal. | Batas panjang teks mengikuti [Hapus teks yang tidak dibutuhkan](#hapus-teks-yang-tidak-dibutuhkan). | NN/g web forms | V |
| Jangan memakai tombol Reset atau Clear. Batal tampil lebih lemah dari tombol kirim. | — | idem | V |
| `autocomplete`, `inputmode`, dan `enterkeyhint` sesuai data. | Login: `autocomplete="username"` dan `current-password`. User baru: `name`, `email`. Angka: `inputmode="decimal"` atau `numeric`. Field terakhir: `enterkeyhint="done"`; catatan review: `enterkeyhint="send"`. | — | B (dukungan browser `enterkeyhint` belum dicek) |
| Satu tombol primary per form. | — | — | P |

### Penempatan form

Dasar pemilihan tempat form:

- Modal cocok untuk input singkat yang dibutuhkan agar proses bisa lanjut, dan buruk untuk
  keputusan yang membutuhkan informasi di belakang modal atau untuk alur yang kompleks.
- Bottom sheet dipakai untuk interaksi singkat, tidak bertumpuk, punya tombol tutup, dan tertutup
  oleh tombol Back.
- Dialog mengunci fokus, Esc menutupnya, dan fokus kembali ke pemicu.
- shadcn `Drawer` memakai Base UI (bukan Vaul, yang tidak lagi dipelihara). Pola responsive dialog
  dari shadcn memakai `Dialog` di desktop dan `Drawer` di ponsel. Di Palemo, `useIsMobile`
  (`src/shared/overlays/use-media-query.ts`) memakai breakpoint `md`.

Sumber: [NN/g modal and nonmodal dialogs](https://www.nngroup.com/articles/modal-nonmodal-dialog/),
[NN/g bottom sheets](https://www.nngroup.com/articles/bottom-sheet/),
[APG dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/),
[shadcn Drawer](https://ui.shadcn.com/docs/components/drawer),
[Vaul README](https://github.com/emilkowalski/vaul) — V.

Pilih tempat form dengan tabel berikut. Batas jumlah field adalah heuristik tim (P), bukan angka
dari sumber.

| Tempat | Dipakai bila |
|---|---|
| Inline edit | Satu field, risiko rendah, sering dipakai, disimpan dengan Enter atau **Simpan** tanpa membuka form. Hanya di halaman detail. |
| Responsive dialog (`Dialog` di desktop, `Drawer` di ponsel) | Paling banyak 4 field sederhana, selesai dalam kurang dari 1 menit, tidak perlu melihat konten di belakangnya, dan kehilangan isinya tidak masalah. |
| `Sheet` samping (desktop) atau route (ponsel) | Mengedit satu record sambil tetap melihat daftar, atau memilih orang dari daftar panjang. |
| Route sendiri | Lebih dari 4–6 field, beberapa bagian, rich text, perlu link langsung atau aman saat refresh, atau risiko kehilangan perubahan tinggi. |

#### Setiap form tercatat di tabel penempatan

- **Lakukan**: pilih tempat form dengan tabel keputusan di atas. Form baru yang belum tercantum
  ditambahkan ke tabel penempatan form Palemo sebelum dibangun.
- **Jangan**: menentukan tempat form per layar tanpa mencatatnya.
- **Cek**: setiap form yang terlihat di layar tercantum di tabel dengan tempat yang sama.
- **Sumber**: [NN/g modal and nonmodal dialogs](https://www.nngroup.com/articles/modal-nonmodal-dialog/),
  [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/),
  [M3 dialogs](https://m3.material.io/components/dialogs/guidelines).
- **Status**: V

#### Form tidak tertanam di halaman daftar

- **Lakukan**: form create dibuka dari aksi utama daftar (dialog atau route sesuai tabel). Inline
  edit hanya untuk satu field di halaman detail.
- **Jangan**: form create yang selalu terbuka di atas atau di bawah tabel; inline edit di dalam
  form.
- **Cek**: halaman daftar tanpa interaksi tidak menampilkan field form selain filter.
- **Sumber**: [Atlassian inline edit](https://atlassian.design/components/inline-edit/usage).
- **Status**: V

Penempatan form Palemo:

| Form | Tempat | Catatan |
|---|---|---|
| Buat atau ubah objective (misi, nama, deskripsi, tahun) | Responsive dialog (`?new=objective`, `?edit=objective`) | Misi dipilih dengan `Combobox` dan wajib. Setelah dibuat, buka halaman objective untuk mengisi KPI. |
| Buat atau ubah KPI | Route `/objectives/$objectiveId/kpis/new` dan `/objectives/$objectiveId/kpis/$kpiId/edit` | Berisi definisi, nilai awal dan target opsional, opsi **hanya dipantau**, frekuensi dan agregasi, serta bobot. Pilihan 2–3 opsi memakai `RadioGroup`; penanggung jawab memakai `Combobox`. |
| Editor bobot KPI | Di tempat, di halaman objective | Lihat [Divisi, objective, KPI, dan editor bobot](#divisi-objective-kpi-dan-editor-bobot). |
| Isi realisasi KPI | Responsive dialog (`?kpi=ID&checkin=new`) | Satu field angka dan catatan opsional. Dialog yang sama dipakai dari Pekerjaan saya, halaman objective, dan halaman KPI. |
| Impor objective dari Excel | Route `/division/import` | Proses dengan beberapa langkah dan pratinjau. |
| Buat project dari template | Route `/projects/new` | Pilih template, isi nama dan tanggal, lalu pratinjau tanggal task hasil pergeseran. |
| Buat task lepas | Responsive dialog (`?new=task`) | Judul, tenggat, PIC (beberapa orang), reviewer opsional. Divisi bawaan dari `/me`. Setelah simpan, toast berisi tautan **Buka task**. |
| Ubah detail atau perencanaan task | Responsive dialog `?edit=details` atau `?edit=planning` dari halaman task | — |
| Item checklist | Di tempat: input **Tambah item** lalu Enter. Ubah nama dengan klik atau Enter. Hapus dengan Urungkan. | Batas jumlah item dari API ditampilkan. |
| Keputusan review | Di halaman review, dengan bar keputusan sticky | Lihat [Antrean review dan keputusan](#antrean-review-dan-keputusan). Bukan modal, karena reviewer perlu melihat hasil kerja. |
| Anggota dan reviewer objective atau project | `Sheet` samping (`?people=edit`), lebar penuh di ponsel | `Combobox` multi-pilih dengan pencarian (debounce 300 ms). |
| Buat user (nama, email, role, divisi) | Responsive dialog | 4 field. |
| Ubah role user | `Select` + `AlertDialog` konfirmasi | Role memengaruhi akses. |
| Nama divisi | Responsive dialog `?rename=division` dari header divisi | `/org/divisions/$divisionId/edit` hanya mengalihkan ke dialog ini. |
| Visi dan daftar misi | Responsive dialog `?about=edit` dari menu **⋯** header divisi | Visi dan editor daftar misi (paling banyak 20, satu baris per misi, naik dan turun dengan tombol, hapus = arsipkan). Pengecualian heuristik ≤ 4 field: isinya satu daftar sejenis, dan dialog menjadi drawer layar penuh di ponsel. Konfirmasi arsip tampil di dalam dialog, bukan modal kedua. |
| Visi saja | Responsive dialog `?about=vision` dari tombol **Ubah visi** di samping label Visi | Satu field. |
| Tambah atau ubah satu misi | Responsive dialog `?about=mission` (tambah, dari **Tambah misi** di samping label Misi atau dari daftar objective kosong) dan `?editMission=ID` (ubah, dari menu per misi) | Satu field; disimpan lewat `PATCH /divisions/{id}` `missions` dengan `If-Match` (412 tampil sebagai konflik). |
| Arsipkan satu misi | `AlertDialog` dari menu per misi | Menyebut jumlah objective tahun ini yang memakai misi itu; objective tetap menunjuk misi yang diarsipkan. |
| Supervisor divisi | Responsive dialog `?supervisors=edit` dari header divisi, di setiap halaman saudara divisi | — |
| Tim dan anggota tim | Dialog `?new=team` dan `Sheet` `?team=ID` di halaman **Divisi › Tim** | — |
| Arsipkan divisi | `AlertDialog`, lalu toast **Urungkan** | — |
| Editor knowledge | Route, editor dimuat secara lazy | Penjaga perubahan belum tersimpan berlaku (lihat [Perubahan belum tersimpan](#perubahan-belum-tersimpan)). |
| Profil, bahasa, tema | Route `/settings` | Bahasa dan tema langsung berlaku tanpa Simpan. Bahasa dikirim lewat `PATCH /me`. |

### Modal dan drawer

- **Tidak ada modal bertumpuk.** Satu-satunya pengecualian adalah `AlertDialog` **Buang
  perubahan?** di atas form.
- **Drawer ponsel**:
  - tinggi mengikuti isi, paling tinggi ±90 `dvh`;
  - isi di-scroll di dalam drawer (`overscroll-behavior: contain`);
  - tombol aksi di footer sticky dengan `env(safe-area-inset-bottom)`;
  - selalu ada tombol tutup (X), karena handle geser mudah terlewat.
- **Keyboard virtual**:
  - Base UI Drawer punya `Drawer.VirtualKeyboardProvider`, yang menggulir field fokus agar terlihat
    dan menyediakan `--drawer-keyboard-inset` (beri fallback `0px`).
  - Meta viewport `interactive-widget=resizes-content` (sudah dipasang di `index.html`) didukung
    Chrome Android 108, Firefox Android 133, dan Safari 27.3.
  - API `VirtualKeyboard` hanya ada di Chromium, jadi jangan diandalkan.
  - Sumber: [Base UI Drawer](https://base-ui.com/react/components/drawer),
    [MDN viewport meta](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport) — V.
- **Tombol Back Android**: dialog Base UI bukan `<dialog>` native, dan `CloseWatcher` belum
  Baseline, sehingga Back meninggalkan route alih-alih menutup dialog. Karena itu:
  - Form create dan edit di dialog atau drawer menyimpan status bukanya di URL (`?new=task`,
    `?edit=details`) lewat TanStack Router. Back menutup form, link langsung berfungsi, dan
    refresh tidak menghilangkan konteks.
  - Konfirmasi (`AlertDialog`) tidak masuk URL.
  - Sumber: [MDN CloseWatcher](https://developer.mozilla.org/en-US/docs/Web/API/CloseWatcher) — V.
    Perilaku Base UI saat Back — B, periksa di perangkat Android.
- **Fokus setelah ditutup**: drawer dan sheet yang dibuka dari state, bukan dari komponen
  `Trigger`, memberi `finalFocus` secara eksplisit (mis. elemen yang membukanya). Tanpa trigger,
  iOS Safari tidak mengembalikan fokus ke kontrol pembuka saat drawer ditutup. — Aturan proyek
- **Bisa diinterupsi**: dialog dan drawer bisa ditutup saat animasi buka masih berjalan. Tombol tidak
  dinonaktifkan hanya untuk menutupi masalah timing. Uji dengan membuka dan menutup 5 kali dengan
  cepat, dan menekan Esc di tengah animasi. — P

### Validasi

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Jangan menandai error terlalu dini. Field kosong yang hanya dilewati tidak dianggap error. | Validasi Zod `onBlur` hanya bila field sudah diubah. Validasi semua field `onSubmit`. Setelah field menampilkan error, validasi ulang `onChange` agar error hilang begitu diperbaiki. | [NN/g error message guidelines](https://www.nngroup.com/articles/error-message-guidelines/) | V (validasi ulang saat mengetik: P) |
| Tampilkan error bila `isTouched && !isValid`. Pasang `data-invalid` di `Field` dan `aria-invalid` di kontrol. | Pola resmi shadcn + TanStack Form. `FieldError` menerima issue Standard Schema (Zod). | [shadcn TanStack Form](https://ui.shadcn.com/docs/forms/tanstack-form), [shadcn Field](https://ui.shadcn.com/docs/components/field) | V |
| Error ditulis sebagai teks di dekat field, dengan ikon, bukan hanya warna. Isian user dipertahankan. Bahasanya sopan dan spesifik, tanpa kata "tidak valid" dan tanpa kode teknis. | Contoh: "Masukkan tanggal selesai pada atau setelah tanggal mulai". Lihat [Error field menyebut cara memperbaikinya](#error-field-menyebut-cara-memperbaikinya). | NN/g, WCAG 3.3.1, 3.3.3 | V |
| Error input dihubungkan ke field (`aria-describedby`). | `FieldError` + `aria-invalid`. `Field` shadcn tidak mengisi `aria-describedby`; `FormField` dan `SelectField` di `src/shared/forms` mengisinya. | WCAG 1.3.1, 4.1.2 | V |

### Error dari API

API mengembalikan error dalam format problem+json (RFC 9457). Tangani setiap jenis sebagai berikut:

1. **`422` dengan `errors[]`**:
   - Petakan setiap `errors[].field` (snake_case, sama dengan nama field request) ke field form
     lewat `form.setFieldMeta` atau `errorMap`.
   - Ambil pesan dari terjemahan berdasarkan `errors[].code`, bukan dari `message`.
   - Tampilkan error untuk field yang tidak ada di form dalam `Alert` di atas form.
   - Pindahkan fokus ke field error pertama.
2. **Ringkasan error** untuk form di route dengan 5 field atau lebih: `Alert` `role="alert"` di
   atas form berisi "2 isian perlu diperbaiki", dengan link ke setiap field (teknik G139,
   WCAG 3.3.1).
3. **`412`**: tampilkan `Alert` di form: "Data ini sudah diubah orang lain sejak Anda membukanya."
   - Isian user tidak dibuang.
   - Tombol **Muat versi terbaru** menimpa form setelah konfirmasi.
   - Tombol **Salin isian saya** bisa ditambahkan untuk teks panjang.
4. **`409` idempotency** (request yang sama masih diproses): tunggu, lalu ulangi otomatis dengan key
   yang sama. Tidak ditampilkan ke user kecuali gagal.
5. **`403`, `404`, `429`, `5xx`**:
   - pesan sesuai kode problem;
   - `request_id` ditampilkan kecil dan bisa disalin ("Kode: 01J…");
   - `429` menampilkan waktu tunggu dari `Retry-After`.

Aturan `Idempotency-Key`:

- Satu key per percobaan submit dari satu isi form.
- Retry otomatis dan klik ulang saat pending memakai key yang sama.
- Key baru dibuat setelah sukses, atau setelah user mengubah isian. Bila key lama dipakai dengan
  payload berbeda, API membalas `422`.

### Perubahan belum tersimpan

- Form di route memakai penjaga navigasi TanStack Router (`useBlocker`, lewat
  `DiscardChangesGuard` di `src/shared/overlays`) dan
  `beforeunload` bila form sudah diubah. Editor knowledge menyimpan otomatis dan hanya menahan
  navigasi bila simpan gagal (lihat [Simpan otomatis dan versi per sesi](#simpan-otomatis-dan-versi-per-sesi)).
- Dialog atau drawer yang sudah diubah meminta konfirmasi **Buang perubahan?** saat ditutup lewat
  Esc, overlay, swipe, atau Back.

### Pola simpan

#### Satu model simpan per jenis kontrol

- **Lakukan**: switch dan select tunggal langsung berlaku tanpa Simpan. Field teks, kelompok
  checkbox, dan kelompok radio memakai Simpan eksplisit. Menutup form yang berubah meminta
  konfirmasi (lihat [Perubahan belum tersimpan](#perubahan-belum-tersimpan)). Pengecualian: pilihan
  di pengaturan organisasi yang berdampak luas (zona waktu, masa retensi log audit) memakai Simpan dan
  peringatan sebelum disimpan (lihat
  [Peringatan sebelum perubahan organisasi yang berdampak luas](#peringatan-sebelum-perubahan-organisasi-yang-berdampak-luas)).
- **Jangan**: mencampur kontrol
 yang langsung berlaku dan yang butuh Simpan dalam satu grup; switch
  yang baru berlaku setelah Simpan.
- **Cek**: ubah switch lalu refresh: nilai tetap. Ubah field teks lalu pindah halaman: konfirmasi
  buang perubahan muncul.
- **Sumber**: [NN/g toggle switch guidelines](https://www.nngroup.com/articles/toggle-switch-guidelines/),
  [Primer saving](https://primer.style/product/ui-patterns/saving/). Microsoft menganggap semua
  pengaturan berlaku seketika, sedangkan Atlassian dan Primer memakai simpan eksplisit; Palemo
  memilih per jenis kontrol.
- **Status**: V

#### Satu tombol Simpan per bagian

- **Lakukan**: setiap bagian punya tombol Simpan sendiri dengan label kata kerja dan objek (`Save
  time zone` / `Simpan zona waktu`). Validasi berjalan saat submit, dan error tampil inline.
- **Jangan**: satu Simpan untuk beberapa bagian yang tidak berhubungan; tombol Simpan yang
  dinonaktifkan atau disembunyikan sampai isian valid.
- **Cek**: setiap bagian punya tombolnya sendiri. Pilih Simpan dengan isian salah: error tampil di
  dekat field, dan tombol tetap aktif.
- **Sumber**: [Primer saving](https://primer.style/product/ui-patterns/saving/),
  [Atlassian form](https://atlassian.design/components/form/usage).
- **Status**: V

#### Ringkasan pengaturan dengan Ubah per bagian

- **Lakukan**: halaman pengaturan menampilkan nilai sebagai pasangan label-nilai hanya lihat dengan
  tombol **Ubah** per bagian. **Ubah** membuka form yang sudah terisi. Setelah Simpan, tampilan
  kembali ke ringkasan dengan nilai baru. Satu kolom, judul per bagian, lebar maksimum
  ±1000–1100 px.
- **Jangan**: semua bagian dalam mode edit sekaligus; bagian tanpa judul.
- **Cek**: di 1280 px, isi halaman tidak melebar penuh. Ubah satu bagian, simpan, lalu lihat nilai
  baru di ringkasan.
- **Sumber**: [GOV.UK check answers](https://design-system.service.gov.uk/patterns/check-answers/),
  [Microsoft app settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings).
- **Status**: V

#### Aksi destruktif di bagian terakhir

- **Lakukan**: aksi destruktif (hapus organisasi, hapus token API) dikumpulkan di bagian terakhir
  halaman pengaturan ("Zona berbahaya"), hanya untuk role yang berwenang.
- **Jangan**: tombol hapus di antara pengaturan biasa.
- **Cek**: scroll halaman pengaturan sampai bawah; aksi destruktif hanya ada di bagian terakhir.
- **Sumber**: [Linear teams](https://linear.app/docs/teams),
  [GitHub renaming an organization](https://docs.github.com/en/organizations/managing-organization-settings/renaming-an-organization).
- **Status**: V

### Angka

- **Lakukan**: field angka (nilai awal, target, realisasi, persen) memakai `NumberInput` dari
  `src/shared/forms`: `type="text"`, `inputmode="decimal"`, angka tabular Manrope, dan satuan
  opsional ("%"). Teks yang diketik disimpan apa adanya, lalu di-parse dengan `parseDecimal` sesuai
  locale saat submit: `id` memakai koma desimal (`1.234,5`), `en` titik (`1,234.5`).
- **Jangan**: `type="number"`, karena tidak konsisten dengan koma desimal dan membuang input parsial
  seperti `12,`.
- **Detail `NumberInput`**:
  - Field yang boleh negatif punya tombol **±** di perangkat sentuh, karena keypad desimal iOS tidak
    punya tombol minus. Di pointer halus tombol itu disembunyikan.
  - Input memakai `pointer-fine:pl-2.5!`. Input group mengecilkan padding kiri input bila ada addon
    di kiri, dan addon **±** tetap ada di DOM saat disembunyikan, sehingga padding normal dipasang
    ulang di pointer halus.
  - Satuan di kanan memakai `dark:text-foreground`. Warna teks muted di atas latar field mode gelap
    hanya mencapai kontras 4,37:1, di bawah 4,5:1 (WCAG 1.4.3).
- **Cek**: ketik `1.234,5` dalam `id` dan `1,234.5` dalam `en`; nilai yang tersimpan sama.
- **Status**: Aturan proyek

### Komponen field dan picker


Semua field tampil seragam dan tidak memakai picker bawaan browser. Aturan ini ditegakkan oleh
primitif di `src/components/ui`, komponen bersama di `src/shared/pickers` dan `src/shared/forms`, dan
penjaga ESLint.

Token yang dipakai (dari `src/styles/tokens.css` dan `src/styles/theme.css`):

- `--radius` (0.625rem) adalah dasar skala radius.
- `--radius-lg` = `var(--radius)` (kelas `rounded-lg`) untuk field dan tombol.
- `--radius-xl` = `--radius` × 1.4 (kelas `rounded-xl`) untuk kartu, panel, dialog, dan sheet.
- `--radius-sm` dan `--radius-md` hanya untuk bagian kecil di dalam komponen `src/components/ui`
  (item menu, chip).
- Border field `border-input`, fokus `ring`, invalid `destructive`.

#### Semua field tampil seragam

- **Lakukan**: input, select, combobox, textarea, trigger date picker, dan tombol yang menempel di
  samping field memakai radius, tinggi, padding, border, ring fokus, tampilan error, dan tampilan
  nonaktif yang sama, diambil dari primitif di `src/components/ui`: `rounded-lg`, `border-input`,
  `focus-visible:ring-ring/50`, `aria-invalid:border-destructive`, `disabled` + `data-disabled`.
- **Jangan**: tinggi atau padding yang berbeda per form; warna border, fokus, atau error per field;
  tombol di samping field dengan radius atau tinggi lain.
- **Cek**: letakkan input, select, combobox, textarea, dan date picker dalam satu form. Tepi, tinggi,
  dan ring fokus (Tab) sejajar dan sama. Kirim form kosong: semua error tampil sama. Field nonaktif
  tampil sama. Di setiap layar yang punya field, ukur `getComputedStyle(el).borderRadius` dan
  tinggi semua jenis field dan tombol di sampingnya, juga radius kartu, panel, dan dialog. Nilai yang
  berbeda antarjenis field, antarlayar, atau antarkartu adalah temuan sedang. Pemeriksaan di satu
  form saja tidak cukup.
- **Sumber**: [shadcn theming](https://ui.shadcn.com/docs/theming),
  [shadcn Field (Base)](https://ui.shadcn.com/docs/components/base/field),
  [shadcn Input (Base)](https://ui.shadcn.com/docs/components/base/input).
- **Status**: Aturan proyek

#### Tidak ada picker bawaan browser

- **Lakukan**: `Select` untuk sedikit pilihan tetap (status, prioritas, peran). `Combobox` untuk
  daftar panjang atau yang dicari (orang, divisi, project, objective). Tanggal memakai shadcn
  `Calendar` (react-day-picker) di dalam `Popover` di desktop dan di dalam `Drawer` (bottom sheet) di
  ponsel. Waktu, bulan, dan warna mengikuti pola yang sama.
- **Jangan**: `<select>` asli, `<input type="date|time|datetime-local|month|week|color">`, atau
  `<datalist>`.
- **Cek**: buka setiap field pilihan dan tanggal di Chrome, Safari, dan Firefox, desktop dan ponsel.
  Yang muncul adalah popup aplikasi, bukan picker OS atau browser.
- **Sumber**: [Base UI Select](https://base-ui.com/react/components/select),
  [MDN input type="month"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/month),
  [shadcn Drawer (Base)](https://ui.shadcn.com/docs/components/base/drawer).
- **Status**: Aturan proyek

#### Satu skala radius dari tema

- **Lakukan**: ganti tampilan hanya lewat `--radius`. Field dan tombol `rounded-lg` (`--radius-lg`);
  kartu, panel, dialog, dan sheet `rounded-xl` (`--radius-xl`).
- **Jangan**: nilai arbitrer `rounded-[...]` di mana pun; kode di `features/` atau `shared/` yang
  menimpa `rounded-*` pada komponen field.
- **Cek**: `rg "rounded-\[" src` kosong; `rg "rounded-" src/features src/shared` tidak mengenai
  `Input`, `Textarea`, `SelectTrigger`, `ComboboxInput`, trigger tanggal, atau `Button` di samping
  field. Di layar, ubah `--radius` di DevTools: semua field, tombol, dan kartu ikut berubah.
- **Sumber**: [shadcn theming](https://ui.shadcn.com/docs/theming).
- **Status**: Aturan proyek

#### Penjaga ESLint

- **Lakukan**: `eslint.config.js` menambah selector `no-restricted-syntax` (penjaga `fieldGuard`, di
  samping larangan `dangerouslySetInnerHTML`) yang berlaku di luar `src/components/ui` dan menolak:
  - JSX `<select>`;
  - `<input>` dengan `type` `date`, `time`, `datetime-local`, `month`, `week`, atau `color`;
  - `<datalist>`;
  - atribut `className` berisi `rounded-` pada komponen field (`Input`, `Textarea`,
    `SelectTrigger`, `ComboboxInput`, `ComboboxTrigger`, trigger tanggal).

  Pesan error menunjuk ke [Komponen field dan picker](#komponen-field-dan-picker).
- **Jangan**: menonaktifkan aturan dengan `eslint-disable` di `features/` atau `shared/`; menambah
  primitif field di luar `src/components/ui` untuk menghindari aturan.
- **Cek**: `bun run lint` lulus. Tambahkan sementara `<input type="date">` di sebuah fitur: lint
  gagal.
- **Status**: Aturan proyek

#### Target sentuh di field dan popup

- **Lakukan**: trigger select, item combobox, sel hari kalender, tombol clear, dan tombol hapus chip
  ≥ 24×24 CSS px. Tinggi field sekitar 44 px di ponsel (`h-11`) dan `h-9` di desktop.
- **Jangan**: tombol ikon 20 px di baris rapat tanpa jarak.
- **Cek**: di 360 px, periksa ukuran setiap target di popup dan field dengan DevTools; tap sel
  kalender dan tombol hapus chip tanpa salah kena.
- **Sumber**: [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).
- **Status**: V

#### Combobox mencari di server

- **Lakukan**: picker orang, divisi, dan project mencari di server (`filter={null}` +
  `filteredItems`), membatalkan request basi, memakai `limit`, dan mengambil tenant dari sesi di
  backend, bukan dari klien. Item terpilih tetap ada di `items`. Teks `Empty` dan `Status`
  diterjemahkan. Label opsi pendek; info sekunder (email) berupa teks muted.
- **Jangan**: memuat semua user tenant saat halaman dibuka; daftar orang panjang di `Select`;
  tombol, tautan, atau checkbox di dalam opsi.
- **Cek**: di tab Network, mengetik di picker orang memanggil endpoint dengan query dan `limit`, dan
  request lama dibatalkan. Tidak ada daftar penuh saat halaman dimuat. Ketik nama yang tidak ada:
  teks kosong yang diterjemahkan muncul.
- **Sumber**: [Base UI Combobox](https://base-ui.com/react/components/combobox),
  [APG listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/),
  [Base UI Select](https://base-ui.com/react/components/select).
- **Status**: V

#### Field pilihan dan tanggal bisa diisi dengan keyboard

- **Lakukan**: pakai Combobox shadcn/Base UI apa adanya: fokus DOM tetap di input, Down atau
  Alt+Down membuka, Enter memilih, Escape menutup, Backspace menghapus chip (mode multiple).
  `Select`: typeahead, Home, End. Calendar: `autoFocus` saat dibuka, panah untuk hari dan minggu,
  PageUp/PageDown untuk bulan, Shift+PageUp/PageDown untuk tahun, Enter atau Space untuk memilih,
  dan footer sebagai live region yang mengumumkan tanggal terpilih.
- **Jangan**: popover, input, dan list buatan sendiri yang memindah fokus DOM ke list.
- **Cek**: isi setiap field pilihan dan tanggal hanya dengan keyboard; setelah ditutup, fokus kembali
  ke trigger.
- **Sumber**: [APG combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/),
  [DayPicker accessibility](https://daypicker.dev/guides/accessibility).
- **Status**: V

#### Satu struktur field

- **Lakukan**: setiap kontrol berada di dalam `Field` dengan `FieldLabel`, `FieldDescription`
  opsional, dan `FieldError`. Invalid = `data-invalid` di `Field` + `aria-invalid` di kontrol.
  Nonaktif = `disabled` di kontrol + `data-disabled` di `Field`. Label hapus chip, `Empty`,
  `Status`, dan label kalender diterjemahkan.
- **Jangan**: kontrol tanpa nama aksesibel; placeholder sebagai label.
- **Cek**: pembaca layar (VoiceOver atau NVDA) membaca label dan error setiap field. Label chip dan
  kalender berbahasa sama dengan aplikasi di `en` dan `id`.
- **Sumber**: [Base UI Combobox](https://base-ui.com/react/components/combobox),
  [shadcn Select (Base)](https://ui.shadcn.com/docs/components/base/select),
  [shadcn Field (Base)](https://ui.shadcn.com/docs/components/base/field).
- **Status**: V

#### Tanggal bisa diketik

- **Lakukan**: pakai satu `DateField` di `src/shared/pickers` (input, tombol kalender,
  Popover/Drawer, dan Calendar) di semua tempat. Input bisa diketik. Petunjuk format sesuai locale
  (`id`: DD/MM/YYYY; `en`: MM/DD/YYYY) terlihat dan dihubungkan lewat `aria-describedby`. Nilai
  di-parse saat blur. Kalender terbuka di tanggal yang diketik, atau hari ini. Tanggal terpilih ada
  di `aria-label` tombol kalender.
- **Jangan**: kalender sebagai satu-satunya cara mengisi tanggal; date picker yang berbeda per
  fitur; chrono-node.
- **Cek**: ketik tanggal lalu Tab: nilai tersimpan dan kalender membuka bulan itu. Ketik format
  salah: error tampil di bawah field. Pembaca layar membaca petunjuk format.
- **Sumber**: [APG date picker dialog example](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/),
  [shadcn Date Picker (Base)](https://ui.shadcn.com/docs/components/base/date-picker).
- **Status**: V

#### Kalender mengikuti bahasa aplikasi

- **Lakukan**: Calendar menerima `locale` date-fns `id` atau `enUS` sesuai bahasa aplikasi, dan teks
  di input diformat dengan locale yang sama. Hanya dua locale itu yang diimpor.
- **Jangan**: kalender berbahasa Inggris di aplikasi berbahasa Indonesia; mengimpor semua locale.
- **Cek**: ganti bahasa di **Pengaturan saya**: nama bulan, nama hari, awal minggu, dan format input
  ikut berubah.
- **Sumber**: [DayPicker changing locale](https://daypicker.dev/localization/changing-locale).
- **Status**: V

#### Tanggal memakai zona waktu organisasi

- **Lakukan**: Calendar menerima `timeZone` organisasi dari server (mis. `Asia/Jakarta`), bukan dari
  klien. Tanggal mulai dan tenggat dikirim dan diterima sebagai string `YYYY-MM-DD`. Timestamp
  berupa ISO UTC yang ditampilkan di zona organisasi. Konversi `TZDate` hanya di batas komponen.
- **Jangan**: `toISOString()` untuk nilai tanggal saja (hari bisa bergeser); zona browser untuk
  tanggal bisnis.
- **Cek**: set zona OS atau DevTools ke `America/Los_Angeles` dan `Pacific/Kiritimati`, pilih
  tanggal, simpan, lalu refresh. Tanggal yang tampil dan payload di Network sama dengan yang dipilih.
- **Sumber**: [DayPicker setting time zone](https://daypicker.dev/localization/setting-time-zone),
  [shadcn Calendar (Base)](https://ui.shadcn.com/docs/components/base/calendar).
- **Status**: S

#### Bulan dan waktu tanpa input bawaan

- **Lakukan**: bulan (periode KPI) dipilih dengan `Select` atau Calendar
  `captionLayout="dropdown"` dan disimpan sebagai `YYYY-MM`. Waktu dipilih dengan `Combobox` slot
  waktu (mis. per 15 menit), disimpan sebagai `HH:mm`, lalu digabung dengan tanggal di zona
  organisasi di server.
- **Jangan**: `type=month` (Safari dan Firefox desktop menampilkan kotak teks); `type=time` bergaya
  Input; mem-parse teks waktu yang ditampilkan.
- **Cek**: pilih bulan dan waktu di Safari dan Firefox desktop: popup aplikasi sama dengan di
  Chrome, dan payload berupa `YYYY-MM` atau `HH:mm`.
- **Sumber**: [MDN input type="month"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/month),
  [MDN input type="time"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/time).
- **Status**: V

#### Warna dari palet swatch

- **Lakukan**: palet swatch sebagai radiogroup di Popover atau Drawer, swatch ≥ 24 px dengan nama
  aksesibel, dan input hex opsional. Hex divalidasi dan dinormalisasi di server.
- **Jangan**: `type=color`.
- **Cek**: pilih warna dengan keyboard dan sentuhan; pembaca layar membaca nama warna.
- **Sumber**: inferensi dari WCAG 2.5.8 dan APG listbox.
- **Status**: S

#### Popover di desktop, drawer di ponsel

- **Lakukan**: Calendar, Combobox panjang, serta picker bulan dan warna tampil sebagai `Popover` di
  desktop dan `Drawer` Base UI di ponsel, lewat satu hook `useIsMobile`. `Drawer.Title` berisi label
  field. List atau grid yang digulir diberi `data-base-ui-swipe-ignore`. `Select` pendek tetap
  `Select` (dengan fallback sentuh Base UI). Popover modal merender tombol Close (boleh tersembunyi
  secara visual). Fokus saat dibuka dengan sentuhan dibiarkan default.
- **Jangan**: memasang Vaul; dua implementasi drawer; Calendar dalam popover kecil di 360 px.
- **Cek**: di 360 px, date picker dan picker orang terbuka sebagai bottom sheet berjudul label field;
  menggulir list tidak menutup sheet; keyboard virtual tidak muncul saat sheet dibuka. Di 1280 px,
  popover tampil di bawah trigger.
- **Sumber**: [Base UI Select](https://base-ui.com/react/components/select),
  [Base UI Popover](https://base-ui.com/react/components/popover),
  [shadcn Drawer (Base)](https://ui.shadcn.com/docs/components/base/drawer),
  [Base UI Drawer](https://base-ui.com/react/components/drawer).
- **Status**: V

#### Kalender dimuat lazy tanpa layout shift

- **Lakukan**: input dan trigger tanggal dimuat langsung. Isi popup Calendar dimuat lewat `lazy()` di
  tingkat atas modul, dengan `Suspense` yang fallback-nya skeleton seukuran kalender, Error Boundary
  untuk gagal muat, dan preload saat trigger di-hover atau mendapat fokus.
- **Jangan**: `lazy()` di dalam komponen; fallback spinner kecil yang membuat popup melompat ukuran.
- **Cek**: aktifkan "Layout Shift Regions" di DevTools, throttling Slow 4G, dan cache mati. Buka date
  picker pertama kali: tidak ada area biru dan popup tidak berubah ukuran. Di tab Network, chunk
  kalender dimuat saat hover atau buka, bukan saat halaman dimuat.
- **Sumber**: [React lazy](https://react.dev/reference/react/lazy).
- **Status**: S

#### JavaScript awal tidak bertambah

- **Lakukan**: react-day-picker dan locale date-fns hanya ada di chunk kalender yang dimuat lazy.
  Catat ukuran chunk awal sebelum dan sesudah dengan satu build produksi setiap kali dependensi
  picker berubah.
- **Jangan**: mengimpor Calendar atau date-fns dari modul yang dimuat di awal; chrono-node.
- **Cek**: jalankan `bun run build` sebelum dan sesudah: chunk entry tidak bertambah. Catat ukuran
  chunk kalender di deskripsi perubahan.
- **Sumber**: [React lazy](https://react.dev/reference/react/lazy),
  [shadcn Date Picker (Base)](https://ui.shadcn.com/docs/components/base/date-picker).
- **Status**: S

#### Satu konvensi wajib dan opsional

- **Lakukan**: field wajib memakai `FormField required` (atau `RequiredMark` di label field tunggal):
  `*` ditambah teks tersembunyi "required"/"wajib" untuk pembaca layar, dan atribut `required`.
  Form yang punya minimal satu field wajib memulai isinya dengan satu `RequiredNote` ("* Wajib").
  Field opsional tidak diberi tanda apa pun. `RequiredMark` menggambar `*` sebagai `content` CSS
  dengan teks alternatif kosong (`content: '*' / ''`), sehingga pembaca layar hanya membacakan teks
  tersembunyi, bukan "bintang". Error field selalu tampil di bawah petunjuk
  (`FieldDescription`) lewat `FieldErrorMessage` (`src/shared/forms`), termasuk di field tunggal
  seperti tambah item checklist dan pengaturan.
- **Jangan**: "(opsional)" atau "(optional)" di label; `RequiredNote` di form tanpa field wajib;
  error di atas petunjuk.
- **Cek**: buka setiap dialog dan form. Label tanpa "(opsional)". Form punya field wajib bila dan
  hanya bila "* Wajib" tampil di awalnya. Kirim form kosong: error tampil di bawah petunjuk.
- **Sumber**: [NN/g required fields](https://www.nngroup.com/articles/required-fields/).
- **Status**: Aturan proyek
## Tabel data

Semua daftar dengan pagination server memakai `DataTable` di `src/shared/data-table`. Contoh
pemakaian ada di [README `src/shared`](src/shared/README.md).

### Dasar teknis

| Hal | Keputusan | Sumber | Status |
|---|---|---|---|
| Komponen | `DataTable` dibangun di atas `Table` shadcn, tanpa TanStack Table. "Data Table" shadcn adalah panduan, bukan komponen, dan tidak mencontohkan pagination server. | [shadcn Data Table](https://ui.shadcn.com/docs/components/data-table) | V |
| Cursor | API mengembalikan `{items, next_cursor, prev_cursor}` (null bila habis). `?cursor=` untuk dua arah, `?limit=` 10, 25, atau 50. Endpoint daftar tidak mengembalikan `total`. | `../api/PLAN.md` | Aturan proyek |
| Sort | Sort hanya di kolom yang punya indeks, karena cursor membutuhkan urutan stabil ditambah `id`. | — | Aturan proyek |


### State tabel di URL

- Search params divalidasi Zod di route (`validateSearch`): `cursor`, `limit` (bawaan 25), `sort`,
  `dir`, filter, dan `q`. Gunakan `listSearchSchema` dari `src/shared/lib/search.ts`.
- Nilai bawaan dibuang dari URL (`stripSearchParams`).
- Mengubah filter, sort, atau limit menghapus `cursor`, sehingga daftar kembali ke halaman pertama.
  Cursor yang ditolak API (`400 invalid_cursor`) juga mengembalikan ke halaman pertama.
- Pencarian teks memakai debounce 300 ms (rentang yang diizinkan `specs/05-security-performance-standards.md`: 200–350 ms) dan mengganti entri riwayat (bukan menambah). Request lama
  dibatalkan (`signal`).
- Di bawah `md`, hanya kotak pencarian dan tombol **Filter (n)** yang tampil, sehingga daftar mulai
  di layar pertama. Tombol itu membuka filter lain di tempat.
- Sumber: [TanStack Router search params](https://tanstack.com/router/latest/docs/framework/react/guide/search-params) — V.

### Pagination cursor

- Semua `DataTable`, termasuk tampilan kartu di ponsel, memakai `CursorPagination`:
  - tombol **Sebelumnya** dan **Berikutnya**, masing-masing nonaktif bila `prev_cursor` atau
    `next_cursor` null;
  - pilihan **Baris per halaman** 10, 25, atau 50;
  - tanpa nomor halaman dan tanpa "Halaman X dari Y", kecuali endpoint menyediakan `total`.
- Pagination disembunyikan bila kedua cursor null.
- **Muat lagi** (`LoadMoreButton` + `useInfiniteQuery`) hanya dipakai untuk feed, bukan tabel:
  task dan KPI di Pekerjaan saya, objective divisi, task KPI, aktivitas, dan log waktu. Cursor
  terakhir tidak masuk URL, jadi refresh kembali ke awal. Feed tidak memakai scroll tak berujung
  otomatis.
- Virtualisasi tidak diperlukan, karena satu halaman paling banyak 100 baris dari API dan 50 di UI.
  Pertimbangkan virtualisasi hanya bila daftar terlihat patah saat diuji dengan volume realistis.
  — P

### Struktur dan aksesibilitas tabel

| Aturan | Sumber | Status |
|---|---|---|
| `<table>` asli dengan `<caption>` (boleh `sr-only`), `th scope="col"`, dan kolom identitas sebagai `th scope="row"`. | WCAG 1.3.1 | V |
| Jangan memakai pola APG grid. Grid hanya untuk data yang bisa diedit atau dinavigasi per sel; tabel Palemo memakai tautan dan tombol biasa. | [APG grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) | V |
| Kolom yang bisa di-sort: `<button>` di dalam `th` (`SortableHeader`). `aria-sort` hanya di kolom yang sedang di-sort. Ikon arah `aria-hidden`. Penjelasan cara sort ditulis di caption. | [APG sortable table](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/) | V |
| Baris membuka detail lewat tautan asli (TanStack Router `Link`) di sel identitas. Bila seluruh baris perlu bisa diklik, pakai pseudo-element `::after` pada tautan itu. Jangan meletakkan tombol di dalam tautan, dan jangan membuat `<tr onClick>` tanpa tautan. | Aturan HTML: konten interaktif tidak boleh bersarang. | P |
| Aksi baris: satu `DropdownMenu` di kolom terakhir (`aria-label="Aksi untuk NAMA"`), di luar tautan. Bila aksinya hanya 1–2, boleh berupa tombol langsung. | [NN/g data tables](https://www.nngroup.com/articles/data-tables/) | V |
| Seleksi massal hanya bila ada aksi massal. Saat ini tidak ada; review diputuskan satu per satu. | NN/g data tables | V |
| Header sticky (`sticky top-0` di dalam kontainer scroll). Kolom pertama sticky bila tabel scroll horizontal (`stickyFirstColumn`). Area yang scroll horizontal bisa difokus (WCAG 2.1.1). `scroll-padding` agar fokus tidak tertutup (WCAG 2.4.11). | NN/g mobile tables, NN/g data tables | V |
| Angka rata kanan, Manrope `tabular-nums`. Teks rata kiri. Tanggal sesuai locale. | Lihat [Font dan angka](#font-dan-angka). | P |
| Kolom dengan `width` tetap, sehingga baris yang datang tidak menggeser layout. | Lihat [Layout shift](#layout-shift). | P |

`NAMA` adalah nama record di baris itu.

### Status tabel

- **Muat pertama**: baris skeleton setinggi baris asli, sebanyak ukuran halaman tetapi paling banyak
  10 (kartu paling banyak 5). Header tabel asli langsung tampil.
- **Ganti halaman, filter, atau sort**:
  - `placeholderData: keepPreviousData`;
  - saat `isPlaceholderData`, tabel diredupkan (`opacity-60`) dan diberi `aria-busy="true"`;
  - `isFetching` menyalakan indikator memuat;
  - tombol **Sebelumnya** dan **Berikutnya** nonaktif;
  - spinner kecil di area pagination bila lebih dari 300 ms.
- **Kosong**:
  - Belum ada data: sebut objeknya dan beri tombol aksi, mis. "Belum ada project" dan **Buat
    project**.
  - Tidak ada hasil untuk filter: "Tidak ada hasil untuk filter ini" dan tombol **Hapus filter**.
  - Jangan menampilkan keadaan kosong selama data masih dimuat.
  - Sumber: [NN/g empty states](https://www.nngroup.com/articles/empty-state-interface-design/) — V.
- **Error**: pesan di area tabel, tombol **Coba lagi**, dan `request_id`. Filter tetap
  dipertahankan.
- **Jumlah hasil** (bila ada `total`): `role="status"`, mis. "24 project".

### Ponsel: tabel menjadi kartu

- Kolom harus terbaca tanpa zoom. Tabel lebar boleh scroll horizontal asalkan ada petunjuk visual
  (kolom terpotong) dan kolom pertama dibekukan.
  [NN/g mobile tables](https://www.nngroup.com/articles/mobile-tables/) — V.
- Daftar yang tugasnya menemukan lalu membuka satu record menjadi kartu di bawah `md`
  (`renderCard`). Tabel di dalam kolom halaman detail berganti ke kartu saat kolomnya lebih sempit
  dari 48rem (`cardsBelow="container"`).
- Tabel yang tugasnya membandingkan angka (beban kerja, KPI per periode) memakai scroll horizontal
  dengan kolom pertama sticky, atau kartu yang hanya berisi kolom prioritas.

### Penerapan per layar

| Layar | Kolom desktop (urutan prioritas untuk ponsel) | Filter di URL | Ponsel |
|---|---|---|---|
| Pekerjaan saya | Kartu di semua lebar: judul, asal, tenggat, status, checklist n/m | `due`, `q` | Kartu (lihat [Pekerjaan saya](#pekerjaan-saya)) |
| Antrean review | Task, KPI atau Project, PIC utama, lama menunggu, **Buka** | `status` | Kartu: task, PIC utama, lama menunggu |
| Project | Nama (tautan), divisi, risiko, progres %, tanggal selesai, aksi | `division_id`, `risk`, `status`, `q` | Kartu: nama, risiko, progres, tanggal selesai |
| KPI (di objective dan divisi) | KPI, target, realisasi, capaian %, bobot %, penanggung jawab, sumber, risiko | `year`, `risk`, `view` | Kartu: nama, realisasi dan target, capaian, risiko. Bobot hanya di editor bobot. |
| User | Nama dan avatar, email (`truncate`), role, divisi, status, aksi | `role`, `division_id`, `q` | Kartu: nama, role, divisi |
| Log audit | Waktu (absolut, sampai detik), aktor, aksi, entitas, request ID (monospace, tombol salin) | `entity_type`, `entity_id`, `actor_id`, `from`, `to` | Kartu. Detail sebelum dan sesudah di `Sheet` (desktop) atau route (ponsel). Rentang tanggal wajib dibatasi. |
| Ringkasan | Divisi, capaian objective %, capaian KPI %, jumlah per status risiko | `year`, `division` | Kartu, divisi berisiko di atas |

## Bahasa, tanggal, dan angka

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Kategori plural CLDR: `en` memakai `one` dan `other`; `id` hanya `other`. | Pesan ICU `{count, plural, one {# task} other {# tasks}}`. Terjemahan `id` cukup `other {# task}`. Jangan menulis "1 task(s)". | [CLDR plural rules](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html), [Lingui plurals](https://lingui.dev/guides/plurals) | V |
| `i18n.date()` dan `i18n.number()` Lingui sudah deprecated. Panggil `Intl` langsung dengan `i18n.locale`. | `useFormat()` di `src/shared/lib/format.ts`: `number`, `percent`, `date`, `dateTime`, `relative`, dan lainnya, dengan formatter di-cache per locale dan zona. | [Lingui core reference](https://lingui.dev/ref/core) | V |
| Tanggal dan jam ditampilkan di zona waktu organisasi (`/me.tenant.timezone`), bukan zona browser. | `src/shared/lib/org-date.ts` (`useOrgTimeZone`, `todayInZone`). Tanggal bisnis (`YYYY-MM-DD`) ditampilkan tanpa pergeseran zona. | — | Aturan proyek |
| Jangan menulis format tanggal dan angka dengan tangan. Jam `id` memakai 24 jam (h23), `en` 12 jam. | Lihat contoh di bawah tabel. | Intl (uji lokal di Bun) | V |
| Tanggal relatif untuk peristiwa yang baru terjadi; absolut untuk yang perlu tepat atau sudah lebih dari 7 hari. Pakai `<time datetime>`. | Tenggat selalu absolut, ditambah konteks ("hari ini", "terlambat 2 hari"). Lama menunggu review relatif. Log audit selalu absolut. `RelativeTime` (`src/shared/lib/relative-age.ts`, diuji di `tests/`) hanya memakai bentuk numerik di bawah 7 hari kalender (zona organisasi): < 1 menit "baru saja" / "just now", lalu "5 menit lalu", "3 jam lalu", "kemarin", "2 hari lalu". Mulai 7 hari: tanggal ("8 Des"; tahun hanya bila beda tahun: "13 Des 2025"). Tidak pernah "kemarin dulu" atau "lusa" (`Intl.RelativeTimeFormat` `numeric: "auto"` menghasilkannya di `id`). Popover tetap berisi tanggal dan jam lengkap. | [Cloudscape timestamps](https://cloudscape.design/patterns/general/timestamps/). Ambang 7 hari: P | S |
| Waktu absolut lewat `title` tidak cukup, karena tidak bisa dibuka di layar sentuh atau dengan keyboard. | Di detail dan riwayat, tampilkan waktu absolut sebagai teks kecil di samping teks relatif. `title` hanya tambahan. | NN/g tooltip, WCAG 1.4.13 | V |
| Konten dari API (nama, catatan) tidak diterjemahkan. Kode error dipetakan ke pesan. | Pemetaan kode problem hanya di `src/api/problem-messages.ts`. | — | Aturan proyek |
| `lang` di `<html>` mengikuti locale aktif. | Diatur oleh `public/theme-init.js` sebelum render pertama dan oleh `src/app/i18n.ts` saat bahasa berganti. Pembaca layar dan `hyphens: auto` membutuhkannya. | — | V |

Contoh format dari uji `Intl`:

| Jenis | `en` | `id` |
|---|---|---|
| Tanggal dan jam | Dec 11, 2026 at 4:05 PM | 11 Des 2026, 16.05 |
| Angka | 1,234,567.891 | 1.234.567,891 |
| Persen | 87.5% | 87,5% |
| Waktu relatif | yesterday / 3 hours ago / 2 days ago | kemarin / 3 jam lalu / 2 hari lalu |
| Daftar | A, B, and C | A, B, dan C |

## Gerak dan animasi

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Durasi sebagian besar animasi 100–400 ms. Umpan balik kecil ±100 ms. Modal dan perubahan layar besar 200–300 ms. Animasi masuk sedikit lebih lama dari keluar. 500 ms sudah terasa lambat. | Token: `--dur-fast: 100ms` (tekan, toggle), `--dur-base: 200ms` (popover, dropdown), `--dur-slow: 300ms` (dialog, sheet, drawer masuk). Keluar ±200 ms. | [NN/g animation duration](https://www.nngroup.com/articles/animation-duration/) | V |
| Easing `ease-out` untuk UI; jangan `ease-in`. Kurva `cubic-bezier(0.23, 1, 0.32, 1)`. Dropdown di bawah 300 ms. | Token `--ease-out`. | — | P |
| Animasi menurut frekuensi: aksi yang sering (centang checklist, keputusan review berurutan, mulai dan hentikan timer, pintasan keyboard) tidak dianimasikan atau cukup ±100 ms. Aksi keyboard tidak dianimasikan. | — | — | P |
| Hanya animasikan `transform` dan `opacity`. Jangan memakai `transition: all`. `will-change` hanya bila terlihat pergeseran 1 px. Animasi `blur()` di bawah 20 px. | — | web.dev optimize CLS (transform): V. Sisanya P. | V, P |
| Popover tumbuh dari pemicunya (`transform-origin`). Modal tetap di tengah. | Base UI menyediakan variabel origin. | — | P |
| `prefers-reduced-motion`: gerak dimatikan atau diganti fade. Spinner tidak berputar. | Varian Tailwind `motion-reduce` dan `motion-safe`. | [WCAG 2.3.3 C39](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html), [Tailwind states](https://tailwindcss.com/docs/hover-focus-and-other-states) | V |
| Animasi bisa diinterupsi. Transisi CSS (`data-starting-style` dan `data-ending-style` Base UI) lebih baik daripada keyframe untuk buka dan tutup. | — | — | P |
## Halaman detail

Halaman detail menampilkan satu record: task, project, objective, KPI, knowledge, review, atau
divisi. Aturan di bagian ini melengkapi [Navigasi dan arsitektur informasi](#navigasi-dan-arsitektur-informasi)
dan [Form dan field](#form-dan-field). Bila batas angka berbeda, batas di kedua bagian itu yang
berlaku, dan disebut di aturannya. Riset pendukung ada di
[riset IA dan penulisan UI](research/ia-and-ui-writing.md).

Periksa setiap aturan di layar yang berjalan pada 360 px dan 1280 px, mode terang dan gelap, dengan
keyboard dan sentuhan, dengan role yang relevan. Temuan berikut tergolong tinggi: aksi yang terlihat
tetapi ditolak backend tanpa alasan, isian yang hilang saat konflik `412`, keberadaan record tanpa
akses yang terungkap, daftar anak atau aktivitas tanpa batas, dan detail yang tidak memakai
`DetailPage`.

### Struktur

#### Satu header detail

- **Lakukan**: satu header berisi judul, badge status, dan pembuat (**Dibuat oleh**). Satu aksi
  bisnis utama berupa tombol teks. Tombol **Aktivitas** (bila record punya aktivitas) di samping aksi
  utama. Aksi sekunder di menu **Lainnya**, diurutkan menurut prioritas; **Salin ID** selalu menjadi
  item terakhir menu itu (untuk dukungan), dan ID tidak ditampilkan di header.
  Pengecualian (percontohan audit kepadatan 2026-12-15): Detail project menaruh **Dibuat oleh**
  di panel samping **Info** bersama anggota, reviewer, dan tanggal dibuat; detail lain menyusul di
  ronde komponen bersama.
- **Jangan**: beberapa tombol primary di header; aksi bisnis berupa ikon saja; header halaman
  lengkap di dalam sheet atau dialog; ID record sebagai teks di header.
- **Cek**: header berisi tepat satu tombol primary. Tombol ikon saja hanya untuk aksi generik
  (salin, menu). Buka setiap sheet dan dialog dari detail: tidak ada breadcrumb atau header kedua.
- **Sumber**: [SAP Fiori object page](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/usage),
  [Atlassian page header](https://atlassian.design/components/page-header/usage),
  [Jira watch, share, and comment](https://support.atlassian.com/jira-software-cloud/docs/watch-share-and-comment-on-an-issue/).
- **Status**: V

#### Ringkasan fakta kunci

- **Lakukan**: strip fakta kunci berisi paling banyak 5 pasangan label-nilai sebagai `<dl>` di bawah
  header, diurutkan menurut prioritas agar bisa dipotong di ponsel. Satu KPI atau status boleh tampil
  lebih besar. Aksi per baris punya nama aksesibel yang menyebut field ("Ubah penanggung jawab"). Setiap fakta
  tampil sekali di halaman.
- **Jangan**: lebih dari 5 pasangan; data tabular atau daftar di strip fakta; mengulang status
  header di strip.
- **Cek**: hitung pasangan di 1280 px. Di DevTools, elemennya `<dl>`. Pembaca layar membaca nama
  aksi baris dengan lengkap.
- **Sumber**: SAP Fiori object page,
  [Trailhead customize the user interface](https://trailhead.salesforce.com/content/learn/modules/lex_migration_customization/lex_migration_customization_layouts_ui),
  [GOV.UK summary list](https://design-system.service.gov.uk/components/summary-list/).
- **Status**: V

#### Isi utama dan panel metadata

- **Lakukan**: di desktop, dua kolom: isi utama (±2/3: deskripsi, bagian anak) dan panel
  samping (±1/3, minimal ±360 px: properti ringkas, metadata). Field opsional yang kosong dilipat di
  **Field lain**. Pengecualian: bagian anak yang butuh lebar penuh (papan task) mengisi satu baris
  penuh di atas kedua kolom (lihat [Papan task](#papan-task)).
- **Jangan**: aksi final (Setujui, Tolak, Simpan) di panel samping; field kosong yang tampil penuh
  satu per satu.
- **Cek**: di 1280 px, tombol Simpan dan aksi final tidak ada di kolom samping. Record dengan banyak
  field kosong tetap ringkas.
- **Sumber**: [SLDS layout](http://spring-20.lightningdesignsystem.com/guidelines/layout/),
  SAP Fiori object page,
  [M3 supporting pane](https://m3.material.io/foundations/layout/canonical-examples/supporting-pane),
  [Jira configure the layout of the work item](https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout/).
- **Status**: V

#### Urutan bagian menurut frekuensi

- **Lakukan**: urutkan bagian dari yang paling sering dipakai role itu. Field terpenting (PIC atau
  penanggung jawab, tenggat) di atas. Tampilkan hanya informasi yang relevan dengan role dan tugasnya.
- **Jangan**: menampilkan semua field API di detail; bagian yang jarang dipakai di atas bagian kerja
  harian.
- **Cek**: untuk role utama layar, bagian pertama di bawah fakta kunci adalah yang dipakai dalam
  tugas hariannya (lihat [Pola layar](#pola-layar)).
- **Sumber**: SAP Fiori object page, [Atlassian tabs](https://atlassian.design/components/tabs/usage),
  [Asana task pane redesign](https://asana.com/inside-asana/task-pane-redesign).
- **Status**: V

### Bagian dan tab di dalam detail

#### Bagian dulu, tab hanya bila berat

- **Lakukan**: secara bawaan, satu halaman gulir dengan bagian berjudul (mis. Ringkasan, KPI,
  Risiko, Aktivitas). Tab hanya bila ada minimal 2 bagian independen berisi daftar panjang atau yang
  berat dimuat.
- **Jangan**: tab untuk record sederhana; tab untuk data yang perlu dilihat atau dibandingkan
  bersamaan; status atau penghambat di tab sekunder.
- **Cek**: setiap tab berisi daftar panjangnya sendiri. Status dan aksi utama terlihat dari tab mana
  pun.
- **Sumber**: SAP Fiori object page,
  [GitHub about pull requests](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests),
  [Carbon tabs](https://carbondesignsystem.com/components/tabs/usage/).
- **Status**: V

#### Aturan tab di dalam detail

- **Lakukan**: header, status, fakta kunci, dan aksi utama berada di atas garis tab. Paling banyak 4
  tab (lihat [Tab dan halaman saudara](#tab-dan-halaman-saudara)). Label 1–2 kata dengan hitungan,
  mis. `Tasks (12)` / `Task (12)`. Tab tercermin di URL. Di ponsel, tab yang tidak muat mengikuti
  [Tab yang tidak muat menjadi select atau bagian bertumpuk](#tab-yang-tidak-muat-menjadi-select-atau-bagian-bertumpuk).
- **Jangan**: tab terpotong; tab sebagai navigasi ke halaman lain.
- **Cek**: di 360 px dan 320 px, semua tab terlihat tanpa terpotong. Refresh di tab kedua tetap di
  tab itu.
- **Sumber**: Atlassian tabs, Carbon tabs,
  [Apple HIG segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls),
  SAP Fiori object page.
- **Status**: V

### Mengedit di detail

#### Model edit sesuai ukuran

- **Lakukan**: pilih model edit menurut jumlah field:
  - satu field: inline edit per field, dengan Simpan dan Batal terlihat, Enter menyimpan, Esc
    membatalkan, dan teks panjang tidak tertutup saat blur;
  - grup kecil (paling banyak 4 field, lihat [Penempatan form](#penempatan-form)): sheet atau
    responsive dialog;
  - lebih banyak, atau perlu link langsung: mode edit dengan layout yang sama dan bar Simpan dan
    Batal yang sticky, atau halaman edit (`.../edit`) dengan fokus awal di field wajib kosong
    pertama.
- **Jangan**: bagian yang berpindah tempat saat masuk mode edit; inline edit di dalam form; sheet
  untuk edit beberapa bagian.
- **Cek**: masuk dan keluar mode edit: posisi bagian tidak bergeser (Layout Shift Regions). Inline
  edit: Enter dan Esc bekerja. Setiap form edit tercantum di tabel penempatan form dengan tempat
  yang sama.
- **Sumber**: [Atlassian inline edit](https://atlassian.design/components/inline-edit/usage),
  SAP Fiori object page,
  [Apple HIG sheets](https://developer.apple.com/design/human-interface-guidelines/sheets).
- **Status**: V

#### Setelah simpan, kembali ke tempat yang sama

- **Lakukan**: setelah edit, kembali ke detail dan bagian yang sama. Perubahan judul dan deskripsi
  masuk ke aktivitas dan log audit (aktor, tenant, entitas, request ID, sebelum dan sesudah).
- **Jangan**: kembali ke awal halaman atau ke daftar; perubahan judul atau deskripsi tanpa jejak.
- **Cek**: edit bagian di bawah layar lalu simpan: tampilan tetap di bagian itu, dan perubahan
  muncul di aktivitas.
- **Sumber**: [GOV.UK check answers](https://design-system.service.gov.uk/patterns/check-answers/),
  [GitHub editing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/editing-an-issue).
- **Status**: V

#### Konflik versi selalu terlihat

- **Lakukan**: setiap `PATCH` membawa `If-Match` (API membalas `412` bila basi dan `428` bila
  tidak ada). Tampilan `412` mengikuti [Error dari API](#error-dari-api): pesan yang menyebut objek
  dan siapa yang mengubah (bila diketahui), tombol **Muat versi terbaru**, dan isian user tetap
  terlihat agar bisa disalin.
- **Jangan**: perubahan terakhir menimpa diam-diam; membuang isian user; error generik untuk konflik
  versi.
- **Cek**: buka record di dua tab, simpan di tab A, lalu simpan di tab B. Pesan konflik tampil, isian
  tab B tetap ada, dan tab Network menunjukkan `412`.
- **Sumber**: [MDN 412 Precondition Failed](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/412),
  [SAP Fiori draft handling](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/draft-handling).
- **Status**: V

#### Aksi berisiko dengan konfirmasi

- **Lakukan**: hapus dari mode tampil selalu memakai `AlertDialog` dengan judul yang menyebut aksi
  dan objek, dan tombol bernama aksinya (lihat
  [Teks kosong, error, konfirmasi, dan toast](#teks-kosong-error-konfirmasi-dan-toast)).
  Menutup atau mengarsipkan memakai alasan yang dipilih, dicatat di log audit, dan endpoint aksinya
  idempoten (`Idempotency-Key`). Meninggalkan halaman dengan perubahan belum disimpan memunculkan
  dialog (lihat [Perubahan belum tersimpan](#perubahan-belum-tersimpan)).
- **Jangan**: Ya/Tidak atau OK untuk konfirmasi destruktif; perubahan kritis sekali klik tanpa
  konfirmasi.
- **Cek**: setiap aksi hapus, tutup, atau arsip meminta konfirmasi berlabel aksi. Tekan dua kali
  dengan cepat: tab Network menunjukkan satu `Idempotency-Key`.
- **Sumber**: SAP Fiori draft handling, SAP Fiori object page,
  [GitHub closing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/administering-issues/closing-an-issue).
- **Status**: V

#### Keputusan di bar bawah hanya di halaman review

- **Lakukan**: aksi final yang butuh meninjau seluruh isi (setujui, minta revisi, tolak) berada di
  bar bawah yang sticky di halaman review. Aksi lain berada di header.
- **Jangan**: bar aksi sticky di detail lain; aksi final di menu **Lainnya**.
- **Cek**: di halaman review, bar keputusan selalu terlihat saat hasil kerja digulir. Detail lain
  tidak punya bar bawah selain mode edit dan aksi utama di ponsel.
- **Sumber**: SAP Fiori object page.
- **Status**: V

### Data terkait

#### Daftar anak dibatasi

- **Lakukan**: daftar anak (task project, KPI objective, tim divisi) menampilkan 10–20 baris dan
  tautan **Lihat semua (n)** ke daftar yang terfilter. Aksi tambah atau tautkan berada di judul
  bagiannya. Sediakan opsi menyembunyikan yang selesai.
- **Jangan**: daftar anak tanpa batas; memuat semua anak lalu memotongnya di klien.
- **Cek**: dengan lebih dari 20 anak, hanya 10–20 yang tampil, dan **Lihat semua** membuka daftar
  terfilter. Di tab Network, request memakai `limit`.
- **Sumber**: SAP Fiori object page,
  [Linear parent and sub-issues](https://linear.app/docs/parent-and-sub-issues),
  [GitHub adding sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues).
- **Status**: V

Pengecualian untuk halaman objective: daftar KPI dimuat utuh dalam satu request
(`GET /objectives/{id}/kpis?limit=50`), lalu pratinjau menampilkan 10 KPI pertama. Ini bukan
"memuat semua anak lalu memotong di klien", karena:

- kontrak membatasi paling banyak 50 KPI per objective (`422 kpi_limit_reached`), jadi bacaannya
  tetap terbatas;
- editor bobot harus menampilkan dan menjumlahkan bobot semua KPI (total 100%);
- tautan `#kpi-ID` ke KPI di luar 10 pertama harus bisa ditemukan;
- tombol tambah KPI memakai jumlah total untuk batas 50.

Task di bawah setiap KPI tetap dibatasi di server (`limit=10`). Bila batas KPI dinaikkan di atas
50, pratinjau beralih ke `limit=10` ditambah total dari server.

#### Riwayat dan aktivitas dalam satu aliran

- **Lakukan**: aktivitas record (divisi, objective, KPI, project, task) dibuka dari tombol
  **Aktivitas** di header, bukan tampil di bawah halaman. Isinya tampil di sheet
  (`?activity=open`): sheet samping di desktop, sheet bawah di ponsel; fokus kembali ke tombol saat
  ditutup, dan Back menutupnya. Konten kerja tetap inline: di detail task, **Riwayat review**
  (pengajuan, keputusan, catatan reviewer) tetap di isi utama; tombol **Aktivitas** membuka log
  perubahan lengkap. Satu aliran aktivitas dengan filter (Semua, Komentar, Riwayat) dan
  urutan terlama atau terbaru. Event sistem sejenis yang berurutan digabung. Riwayat panjang dilipat. Paging memakai
  cursor di server.
- **Jangan**: setiap perubahan field sebagai baris penuh; aktivitas tanpa paging.
- **Cek**: pada record dengan banyak perubahan, event digabung, riwayat lama terlipat, dan **Muat
  lagi** mengambil halaman cursor berikutnya.
- **Sumber**: [Jira types of activity](https://support.atlassian.com/jira-software-cloud/docs/what-are-the-different-types-of-activity-on-an-issue),
  [Linear collapsed issue history](https://linear.app/changelog/2025-04-03-collapsed-issue-history),
  [SLDS activity timeline](https://v1.lightningdesignsystem.com/components/activity-timeline/).
- **Status**: V

#### Bagian bawah dimuat saat terlihat

- **Lakukan**: header dan fakta kunci diambil lebih dulu. Bagian bawah dimuat saat terlihat;
  aktivitas baru dimuat saat sheet **Aktivitas** dibuka. Error dan **Coba lagi** per bagian atau
  per item.
- **Jangan**: error satu bagian yang membuat seluruh halaman gagal; memuat semua bagian sebelum
  header tampil.
- **Cek**: blokir request aktivitas di DevTools. Header dan bagian lain tetap tampil, dan sheet
  **Aktivitas** menampilkan error dengan **Coba lagi**.
- **Sumber**: SAP Fiori object page, SLDS activity timeline.
- **Status**: V

#### Komentar dan catatan review

- **Lakukan**: kolom komentar atau catatan tetap terjangkau saat riwayat digulir. Setiap komentar dan
  entri aktivitas punya anchor dan **Salin tautan**.
- **Jangan**: kolom komentar hanya di ujung riwayat yang panjang.
- **Cek**: gulir riwayat panjang: kolom komentar tetap bisa dicapai. Salin tautan komentar lalu buka
  di tab baru: komentar itu terlihat.
- **Sumber**: Asana task pane redesign, Jira watch, share, and comment.
- **Status**: V

#### Sumber progres terlihat

- **Lakukan**: objective dan KPI menampilkan apakah progres diisi manual atau dihitung dari KPI atau
  task, dengan aturan agregasi sesuai jenis metrik (aturannya di popover bantuan). Realisasi adalah
  entri bertanggal dengan riwayat. Jendela hapus dihitung di zona waktu organisasi.
- **Jangan**: mencampur progres manual dan hasil hitung tanpa label sumber.
- **Cek**: di detail objective dan KPI, sumber progres terbaca tanpa membuka bantuan.
- **Sumber**: [Atlassian goal status](https://support.atlassian.com/platform-experiences/docs/use-goal-status-to-track-objectives-and-key-results),
  [Asana progress, status, and connecting work to goals](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals).
- **Status**: S

### Navigasi di detail

#### URL stabil dan tautan langsung ke bagian

- **Lakukan**: setiap record punya URL stabil. Bagian atau tab aktif tersimpan di URL (hash atau
  query). Tautan yang dibagikan membuka record dalam mode tampil.
- **Jangan**: state penting (tab, bagian) hanya di memori komponen.
- **Cek**: salin URL yang berisi bagian atau tab, buka di tab baru: halaman membuka bagian yang sama.
- **Sumber**: SAP Fiori draft handling, [Asana task fields](https://help.asana.com/s/article/task-fields).
- **Status**: V

#### Judul dokumen

- **Lakukan**: `document.title` berformat `NAMA_RECORD – MODUL – Palemo`.
- **Jangan**: judul tab yang sama untuk semua detail.
- **Cek**: buka dua detail di tab berbeda; judul tab browser membedakannya.
- **Sumber**: [GOV.UK page not found pages](https://design-system.service.gov.uk/patterns/page-not-found-pages/).
- **Status**: V

`NAMA_RECORD` adalah nama record; `MODUL` adalah nama area, mis. Project.

#### Breadcrumb di desktop, tautan induk di ponsel

- **Lakukan**: di 1280 px, breadcrumb menurut hierarki (bukan riwayat), dengan `aria-current` di item
  terakhir. Di 360 px, satu tautan ke induk. Keduanya tidak pernah tampil bersamaan.
- **Jangan**: breadcrumb dari riwayat browsing; tombol Kembali dan breadcrumb di layar yang sama.
  Route buat dan ubah memakai tautan Kembali (lihat
  [Tautan Kembali di halaman buat dan ubah](#tautan-kembali-di-halaman-buat-dan-ubah)), bukan
  breadcrumb.
- **Cek**: di 1280 px ada breadcrumb dengan `aria-current`; di 360 px hanya ada satu tautan induk.
- **Sumber**: SAP Fiori object page,
  [Fluent 2 breadcrumb](https://fluent2.microsoft.design/components/web/react/core/breadcrumb/usage),
  [GOV.UK back link](https://design-system.service.gov.uk/components/back-link/).
- **Status**: V

#### Kembali ke daftar dengan filter dan posisi gulir

- **Lakukan**: filter daftar ada di query URL. Kembali dari detail memulihkan filter dan posisi gulir.
- **Jangan**: kembali ke daftar tanpa filter atau di posisi paling atas.
- **Cek**: filter daftar, gulir, buka detail, lalu tekan Back: filter dan posisinya sama.
- **Sumber**: [M3 list-detail](https://m3.material.io/foundations/layout/canonical-examples/list-detail).
- **Status**: V

#### Optional: Sebelumnya dan berikutnya

- **Lakukan**: bila disediakan, panah sebelumnya dan berikutnya di header berjalan pada hasil daftar
  terakhir (dengan filter yang sama).
- **Jangan**: urutan sebelumnya dan berikutnya yang berbeda dari daftar asal.
- **Cek**: buka item kedua dari daftar terfilter; **Berikutnya** membuka item ketiga dari daftar yang
  sama.
- **Sumber**: SAP Fiori object page, [Linear peek](https://linear.app/docs/peek).
- **Status**: V

### Detail di ponsel

#### Satu kolom, panel samping di bawah

- **Lakukan**: di bawah lebar desktop, satu kolom. Panel samping menjadi bagian di bawah fakta kunci
  (atau bottom sheet). Header menciut saat digulir. Hanya fakta kunci prioritas tinggi yang tampil;
  sisanya di balik **Tampilkan lainnya**.
- **Jangan**: dua kolom sempit di 360 px; metadata yang hilang di ponsel tanpa jalan untuk
  membukanya.
- **Cek**: di 360 px tidak ada scroll horizontal, panel samping ada di bawah, dan **Tampilkan
  lainnya** membuka sisa fakta.
- **Sumber**: SAP Fiori object page, SLDS layout, M3 supporting pane.
- **Status**: V

#### Aksi utama dalam jangkauan jempol

- **Lakukan**: aksi utama atau final berada di bar bawah yang sticky dengan
  `env(safe-area-inset-bottom)`. Edit pendek di bottom sheet, dengan konfirmasi **Buang
  perubahan?** saat ditutup.
- **Jangan**: bar bawah yang menutupi field yang fokus, bar timer, atau bottom nav.
- **Cek**: di 360 px dan di ponsel nyata, aksi utama terlihat di semua posisi gulir dan tidak
  tertutup notch atau bottom nav. Menggeser sheet yang sudah diubah meminta konfirmasi.
- **Sumber**: SAP Fiori object page, Apple HIG sheets.
- **Status**: S

#### Ponsel mendahulukan tugas cepat

- **Lakukan**: di ponsel, dahulukan status, field kunci, komentar, dan aksi utama. Edit lanjutan
  berada di menu **Lainnya**.
- **Jangan**: menyalin seluruh UI edit desktop ke 360 px.
- **Cek**: di 360 px, status, aksi utama, dan komentar bisa dicapai tanpa membuka menu.
- **Sumber**: [Linear mobile](https://linear.app/changelog/2024-09-19-introducing-linear-mobile).
- **Status**: V

### State detail

#### Memuat tanpa layout shift

- **Lakukan**: skeleton seukuran header, fakta kunci, dan bagian. Ruang aksi di header dicadangkan
  sampai `permissions` diketahui, lalu tombol dirender.
- **Jangan**: skeleton untuk tombol, menu, atau input; spinner halaman penuh; tombol yang muncul lalu
  menggeser judul.
- **Cek**: dengan Slow 4G, cache mati, dan Layout Shift Regions aktif, muat detail: tidak ada area
  biru saat data dan tombol datang.
- **Sumber**: [Carbon loading pattern](https://carbondesignsystem.com/patterns/loading-pattern/).
- **Status**: V

#### Tidak ditemukan dan tanpa akses tampil sama

- **Lakukan**: `404` dan `403` untuk record menampilkan halaman yang sama, mis. `Objective not
  available` / `Objective tidak tersedia`, dengan tautan ke daftar. Backend mengembalikan respons
  yang sama untuk keduanya.
- **Jangan**: kata "404", "Ups", teks merah, atau breadcrumb di halaman itu; pesan yang mengungkap
  bahwa record ada tetapi terlarang.
- **Cek**: buka ID acak dan ID milik divisi atau tenant lain: halaman dan status HTTP sama.
- **Sumber**: GOV.UK page not found pages, SAP Fiori draft handling.
- **Status**: S

#### Ditutup, diarsipkan, atau hanya lihat

- **Lakukan**: satu banner di header (siapa, kapan, dan alasan bila ada), mis. `Closed Dec 12 by
  Rina` / `Ditutup 12 Des oleh Rina`. Aksi edit dihapus, dan isi tetap bisa dibaca. Objective tahun
  lalu tampil hanya lihat dengan banner yang sama.
- **Jangan**: banner bertumpuk; banner yang mengulang teks badge status; field yang tampak bisa
  diedit lalu ditolak saat disimpan.
- **Cek**: buka task selesai, project yang diarsipkan, dan objective tahun lalu: satu banner, tanpa
  kontrol edit, dan isi lengkap.
- **Sumber**: SAP Fiori object page,
  [GitHub locking conversations](https://docs.github.com/en/communities/moderating-comments-and-conversations/locking-conversations),
  GitHub about pull requests.
- **Status**: V

#### Aksi dari `permissions` di respons

- **Lakukan**: tampil atau tidaknya aksi diambil dari objek `permissions` di respons API. Aksi yang
  tidak pernah dimiliki role disembunyikan. Aksi yang terhalang state (mis. draf, ditutup)
  dinonaktifkan, dengan alasan di popover **?** yang bisa dibuka dengan tap dan keyboard (lihat [Tooltip](#tooltip)). Backend tetap menegakkan otorisasi.
- **Jangan**: menghitung izin dari role di klien; tombol tersembunyi sebagai satu-satunya otorisasi.
- **Cek**: sebagai staff, supervisor, dan manager, aksi sesuai `permissions` di tab Network. Kirim
  `PATCH` untuk aksi tersembunyi lewat DevTools: API membalas `403`.
- **Sumber**: SAP Fiori draft handling, Jira configure the layout of the work item.
- **Status**: S

### Kerangka detail bersama

#### Semua detail memakai `DetailPage`

- **Lakukan**: setiap route detail memakai `DetailPage` di `src/shared/detail` (bersama
  `DetailSection`, `DetailFacts`, `DetailBanner`, `DetailFallback`, `DetailSkeleton`, dan
  `DetailUnavailable`), dengan slot (header halaman umum `PageHeader` ada di
  `src/shared/components/page.tsx`):
  - breadcrumb atau tautan induk;
  - judul (`<h1>` dengan `PAGE_HEADING_ID`), status, dan meta (**Dibuat oleh**);
  - tombol **Aktivitas** (`activity`), aksi utama, dan aksi di menu **Lainnya** (`recordId` menambah
    **Salin ID** sebagai item terakhir);
  - banner untuk ditutup, diarsipkan, atau hanya lihat;
  - fakta kunci: paling banyak 5 pasangan sebagai `<dl>`;
  - `main` (bagian atau tab) dan `aside` (panel metadata);
  - state memuat (skeleton seukuran slot) dan tidak tersedia.

  Di 1280 px, dua kolom: `main` ±2/3 dan `aside` ±1/3 (minimal ±360 px). Di bawah lebar desktop,
  `aside` turun ke bawah `main`. Kartu dan panel memakai `rounded-xl`.
- **Jangan**: header, grid, atau skeleton detail buatan sendiri per fitur; slot yang diisi dengan
  urutan berbeda antarlayar.
- **Cek**: setiap route di tabel penerapan merender `DetailPage` (cari impornya). Di 360 px dan
  1280 px, header, fakta kunci, dan panel berada di posisi yang sama di semua detail.
- **Sumber**: SAP Fiori object page, SLDS layout, M3 supporting pane.
- **Status**: Aturan proyek (strukturnya dari aturan V di atas)

### Penerapan di Palemo

| Layar | Struktur |
|---|---|
| `tasks/$taskId` | Header: judul, status, PIC (avatar bertumpuk + nama PIC utama), aksi utama **Ajukan review**, menu **Lainnya** berisi dialog `?edit=details`, `?edit=planning`, dan saat review `?edit=reviewer`. Fakta: tenggat, prioritas, induk (KPI atau project), reviewer efektif dengan sumbernya. Main: deskripsi, checklist, catatan revisi, riwayat review. Aside: timer dan knowledge standar. Ponsel: aksi utama di bar bawah (lihat [Detail task](#detail-task)). |
| `projects/$projectId` | Header: nama, status, **Dibuat oleh**. Fakta: tanggal mulai dan selesai, progres, jumlah task. Main: task project yang dibatasi dengan **Lihat semua**, aktivitas. Aside: anggota, reviewer, template asal. Tutup atau arsip dengan alasan. |
| `objectives/$objectiveId` | Header: nama, status risiko, **Dibuat oleh**, tahun. Fakta: progres dan sumbernya, jumlah KPI. Main: KPI dan editor bobot, realisasi, aktivitas. Aside: divisi, anggota. Objective tahun lalu hanya lihat. |
| `kpis/$kpiId` | Breadcrumb Divisi › Objective › KPI. Header: nama, penanggung jawab, status. Fakta: satuan, nilai awal, target, realisasi, arah, sumber realisasi. Main: riwayat realisasi, task tertaut. |
| `knowledge/$id` | Header: judul, status dan versi, **Dibuat oleh**, aksi utama **Ubah** (route `edit`). Main: tampilan baca ±65ch dari teks yang diekstrak server; editor Wordcraft hanya di halaman buat dan ubah. Aside: metadata, versi. Tanpa tab. |
| `reviews/$reviewId` | Header: judul task, status review, pengaju. Main: hasil kerja dan catatan. Bar bawah sticky berisi keputusan. Aside: riwayat review. |
| `org/divisions/$divisionId` | Halaman **Divisi › Tim**, saudara dari halaman objective dan anggota divisi, dengan header divisi bersama (nama, supervisor, menu berisi `?rename=division`, `?supervisors=edit`, `?about=edit`). Main: tim yang dibatasi; tim diubah di sheet `?team=ID`. Aside: visi dan misi. `/org/divisions/$divisionId/edit` hanya mengalihkan ke `?rename=division`. |
| User | Belum ada route detail (`/users` adalah daftar). Bila dibuat: header nama, role, status; fakta email dan divisi; **Ubah role** dengan konfirmasi; main berisi aktivitas dari audit; tanpa header halaman di dalam sheet. |
| Event audit | Belum ada route detail (`/audit` adalah daftar). Bila dibuat: header aksi dan entitas, waktu di zona organisasi; fakta aktor, request ID yang bisa disalin, entitas tertaut; main berisi sebelum dan sesudah; hanya lihat. |
## Penulisan UI

Bagian ini menetapkan cara menulis teks antarmuka: label, penjelasan, angka, istilah, nada, pesan,
tombol, dan status. Contoh ditulis berpasangan `en` / `id`. Aturan bahasa teknis (plural, format
tanggal dan angka) ada di [Bahasa, tanggal, dan angka](#bahasa-tanggal-dan-angka). Riset pendukung ada
di [riset IA dan penulisan UI](research/ia-and-ui-writing.md).

Periksa teks di layar yang berjalan pada 360 px dan 1280 px, dalam `en` dan `id`. Temuan berikut
tergolong tinggi: pengaturan yang dicampur ke halaman daftar atau tabel, dan penjelasan sistem
sebagai paragraf permanen di layar utama.

### Label, bukan kalimat

#### Label dan nilai

- **Lakukan**: `Year to date 95%` / `Tahun berjalan 95%`; chip `As of Dec 12` / `Per 12 Des`;
  `Due Mar 14` / `Tenggat 14 Mar`.
- **Jangan**:
  - `This division has reached 95% so far this year.` / `Divisi ini telah mencapai 95% sejauh ini
    pada tahun berjalan.`;
  - `This task is due on March 14` / `Task ini jatuh tempo pada tanggal 14 Maret`;
  - baris metadata naratif yang merangkai klausa dengan titik tengah, mis. `As of Dec 12, 2026 ·
    94.8% of 2026 elapsed` (tulis `Per 12 Des` dan `Tahun berjalan 95%`).
- **Cek**: baca semua teks yang bukan input, pesan, atau konten user. Kalimat lengkap (subjek dan
  predikat) yang bisa diganti label dan nilai adalah temuan sedang, termasuk frasa naratif di baris
  metadata atau kontrol dashboard.
- **Sumber**: [Apple HIG writing](https://developer.apple.com/design/human-interface-guidelines/writing).
- **Status**: V

#### Kata kunci di depan, tanpa "Anda bisa"

- **Lakukan**: `Risk: At risk` / `Risiko: Berisiko`.
- **Jangan**: `You can see the risk status of this objective here` / `Di sini Anda bisa melihat
  status risiko objective ini`.
- **Cek**: label dan helper text dimulai dengan kata kunci; tidak ada "you can" atau "Anda bisa".
- **Sumber**: [Microsoft top 10 tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice).
- **Status**: V

#### Tanpa titik atau titik dua di akhir judul dan label

- **Lakukan**: `Progress` / `Progres`.
- **Jangan**: `Progress:` / `Progres:`; `Audit log.` / `Log audit.`
- **Cek**: akhir setiap judul, heading, label field, label tombol, dan item menu.
- **Sumber**: Microsoft top 10 tips,
  [Atlassian language and grammar](https://atlassian.design/foundations/content/language-and-grammar).
- **Status**: V

#### Heading berupa kata benda pendek dan paralel

- **Lakukan**: `KPIs / Members / Activity` / `KPI / Anggota / Aktivitas`.
- **Jangan**: `Here are your objectives.` / `Berikut objective Anda.`
- **Cek**: heading pada level yang sama punya bentuk tata bahasa yang sama.
- **Sumber**: [M3 UX writing](https://m3.material.io/foundations/content-design/style-guide/ux-writing-best-practices),
  [Microsoft headings](https://learn.microsoft.com/en-us/style-guide/scannable-content/headings).
- **Status**: V

### Penjelasan sistem bukan teks permanen

#### Aturan sistem di tooltip, popover, atau halaman bantuan

- **Lakukan**: badge `At risk` / `Berisiko` dengan ikon **?** yang membuka popover berisi aturan
  hitungnya. Popover bisa dibuka dengan tap dan keyboard (tooltip yang hanya muncul saat hover tidak
  cukup, lihat [Tooltip](#tooltip)).
- **Jangan**: paragraf permanen di bawah judul, seperti `The objective’s achievement is the weighted
  average of its KPIs…` / `Capaian objective adalah rata-rata tertimbang dari KPI-nya…`.
- **Cek**: untuk setiap paragraf permanen di layar utama, tanyakan apakah paragraf itu dibutuhkan
  untuk menyelesaikan tugas saat ini. Bila tidak, pindahkan ke popover atau bantuan, atau hapus.
  Paragraf aturan sistem di layar utama adalah temuan tinggi.
- **Sumber**: [Atlassian voice and tone](https://atlassian.design/foundations/content/voice-tone),
  [Linear updates](https://linear.app/docs/initiative-and-project-updates),
  [Atlassian Focus insights](https://support.atlassian.com/focus/docs/get-insights-on-focus-areas/).
- **Status**: V

#### Hapus teks yang tidak dibutuhkan

- **Lakukan**: judul halaman saja (`Overview` / `Ringkasan`).
- **Jangan**: subjudul yang mendeskripsikan halaman, seperti `Achievement and risk of this division,
  with the items that need attention.` / `Capaian dan risiko divisi ini, beserta item yang perlu
  perhatian.`
- **Cek**: hapus kalimat itu dalam pikiran. Bila tugas tetap bisa diselesaikan, kalimat itu temuan.
- **Batas panjang teks**:
  - Tidak ada helper permanen `Up to 200 characters` / `Maksimal 200 karakter`.
  - Field satu baris memakai `maxLength` (input berhenti di batas).
  - Textarea memakai `LengthCounter` (`src/shared/forms/length-counter.tsx`) sebagai
    `description`. Penghitung `3,400 of 4,000 characters` / `3.400 dari 4.000 karakter` baru
    terlihat mulai 80% batas, dan barisnya selalu dicadangkan agar tidak ada layout shift. Di bawah
    80%, penghitung hanya dibaca pembaca layar.
  - Batas jumlah item tetap menyebut satuannya: `Up to 50 teams` / `Maksimal 50 tim`.
- **Sumber**: Atlassian voice and tone,
  [GOV.UK designing good questions](https://www.gov.uk/service-manual/design/designing-good-questions).
- **Status**: V

#### Teks bantuan tidak menunjuk posisi layar

- **Lakukan**: tautan langsung `Notification settings` / `Pengaturan notifikasi`.
- **Jangan**: `Use the menu on the left, then go to Settings > Notifications` / `Buka menu di kiri,
  lalu Pengaturan > Notifikasi`.
- **Cek**: tidak ada teks berisi "di kiri", "di atas", "menu di samping", atau jalur menu.
- **Sumber**: GOV.UK designing good questions, Apple HIG writing.
- **Status**: V

#### Label switch menyebut keadaan aktif saja

- **Lakukan**: `Notify reviewers` / `Beri tahu reviewer`.
- **Jangan**: `When on, reviewers are notified; when off, they aren’t` / `Jika aktif, reviewer diberi
  tahu; jika tidak, reviewer tidak diberi tahu`.
- **Cek**: label switch tidak menjelaskan keadaan nonaktif.
- **Sumber**: Apple HIG writing.
- **Status**: V

#### Keadaan kosong bukan tempat informasi tetap

- **Lakukan**: `No KPIs yet · Add KPI` / `Belum ada KPI · Tambah KPI`.
- **Jangan**: aturan bobot KPI atau cara hitung capaian di panel kosong, karena panel itu hilang
  begitu data pertama ada.
- **Cek**: isi satu data; tidak ada informasi penting yang hilang bersama keadaan kosong.
- **Sumber**: Apple HIG writing.
- **Status**: V

### Presisi sesuai keputusan

#### Persen bulat, satu format per layar

- **Lakukan**: `62%` di kartu dan tabel. Nilai persis di tooltip atau popover hanya bila nilai itu
  bisa mengubah keputusan.
- **Jangan**: `62.47%` / `62,47%` di ringkasan; `67%` dan `66.67%` / `66,67%` di layar yang sama.
- **Cek**: semua persen di satu layar punya jumlah desimal yang sama.
- **Sumber**: [Microsoft numbers](https://learn.microsoft.com/en-us/style-guide/numbers). Pembulatan
  dengan nilai persis di tooltip adalah turunan dari sumber itu.
- **Status**: S

#### Angka berupa numeral dan disembunyikan bila datanya tidak ada

- **Lakukan**: `1,234 tasks` / `1.234 task`; `3 of 8 KPIs` / `3 dari 8 KPI`. Bila data tidak
  tersedia, angkanya tidak ditampilkan.
- **Jangan**: `three of eight KPIs` / `tiga dari delapan KPI`; `0` saat data gagal dimuat atau belum
  ada.
- **Cek**: blokir request di DevTools; angka hitungan tidak berubah menjadi `0`.
- **Sumber**: Microsoft numbers,
  [Primer degraded experiences](https://primer.style/product/ui-patterns/degraded-experiences/).
- **Status**: V

#### Tenggat absolut, aktivitas lampau relatif

- **Lakukan**: `Due Dec 12, 2026` / `Tenggat 12 Des 2026`, boleh ditambah konteks seperti `Overdue
  by 2 days` / `Terlambat 2 hari`. Aktivitas `3 hours ago` / `3 jam lalu`, dengan waktu persis
  yang bisa dibuka. Format dan ambangnya ada di
  [Bahasa, tanggal, dan angka](#bahasa-tanggal-dan-angka).
- **Jangan**: tenggat yang hanya relatif tanpa tanggal; `2026-12-09 14:05:37` di baris daftar;
  `12/10/2026`.
- **Cek**: setiap tenggat di layar memuat tanggal. Setiap waktu relatif punya waktu persis yang bisa
  dibuka dengan tap atau keyboard.
- **Sumber**: [Primer RelativeTime](https://primer.style/product/components/relative-time/guidelines/),
  [Atlassian date and time](https://atlassian.design/foundations/content/date-time). Atlassian
  memakai ambang 7 hari dan Primer ±1 bulan; Palemo memakai 7 hari.
- **Status**: V

#### Tanpa ordinal, rentang memakai kata

- **Lakukan**: `Nov 10 to Dec 21` / `10 Nov sampai 21 Des`.
- **Jangan**: `10th Nov – 21st Dec` / `10 Nov – 21 Des`.
- **Cek**: rentang tanggal di filter, project, dan periode.
- **Sumber**: [GOV.UK A to Z style guide](https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/).
- **Status**: V

#### Perubahan kecil tidak dilaporkan

- **Lakukan**: tampilkan perubahan progres hanya bila cukup besar untuk berarti. Linear memakai
  ambang lebih dari 2%; ambang Palemo belum ditetapkan.
- **Jangan**: `+0.3%` / `+0,3%` sebagai sorotan.
- **Cek**: indikator perubahan tidak muncul untuk selisih di bawah ambang.
- **Sumber**: Linear updates.
- **Status**: V

### Satu istilah untuk satu konsep

#### Pakai glosarium di semua tempat

- **Lakukan**: pakai istilah dari glosarium di bawah, sama di navigasi, heading, tombol, toast, dan
  error.
- **Jangan**: sinonim untuk konsep yang sama (`Objective` / `Sasaran` / `Goal`; `Realisasi` /
  `Aktual`; `PIC` / `Penerima tugas` / `Assignee`).
- **Cek**: nama objek di navigasi sama dengan di `<h1>` dan di toast setelah aksi. Cari sinonim di
  `src/locales/{en,id}/messages.po`.
- **Sumber**: Apple HIG writing,
  [NN/g consistency and standards](https://www.nngroup.com/articles/consistency-and-standards/).
- **Status**: V

#### Glosarium

Istilah diambil dari yang dominan di `src/locales/{en,id}/messages.po`.

**Objek dan peran**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Objective | Objective | Objective | Bukan "Sasaran". |
| KPI | KPI | KPI | — |
| Task | Task | Task | — |
| Project | Project | Project | — |
| Template | Template | Template | Satu template project (objek). |
| Template project (tujuan) | Project templates | Template project | Satu nama untuk halaman, tombol di Project, dan breadcrumb. Form project baru tidak berisi tombol ke template, karena tombol itu meninggalkan form setengah terisi. |
| Review | Review | Review | Status: `In review` / `Dalam review`. |
| Item checklist | Checklist item | Item checklist | — |
| Divisi | Division | Divisi | — |
| Visi | Vision | Visi | Satu teks per divisi. |
| Misi | Mission / Missions | Misi | Daftar bernomor per divisi. Label item `Mission 2` / `Misi 2`; opsi dan fakta `2 · TEKS_MISI`. Misi yang dilepas dari daftar = `Archived` / `Diarsipkan` (bukan "Dihapus"). Judul dialog dan aksi: `Vision and mission` / `Visi dan misi`. |
| Anggota | Member | Anggota | — |
| Reviewer | Reviewer | Reviewer | — |
| Reviewer bawaan | Division supervisors (default) | Supervisor divisi (bawaan) | Reviewer bila belum ada yang ditugaskan, sama di objective, project, dan riwayat review task. Helper field: `Default: division supervisors` / `Bawaan: supervisor divisi`. Bukan "Belum ada reviewer". |
| PIC (task) | PIC | PIC | Orang yang mengerjakan task (keputusan 2026-12-15). Task bisa punya beberapa PIC; satu adalah `Primary PIC` / `PIC utama`. Bukan "Assignee" atau "Penerima tugas" di `en` maupun `id`. Tanpa PIC: `No PIC` / `Tanpa PIC`. |
| Reviewer task | Reviewer | Reviewer | Reviewer efektif task; sumbernya di popover `Reviewer source` / `Sumber reviewer`, mis. `Set on this task` / `Diatur di task ini`. Tanpa pilihan: placeholder `Default: ‹nama›` / `Bawaan: ‹nama›`. |
| Penanggung jawab (KPI) | Person in charge | Penanggung jawab | Bukan "PIC" di label, header, atau field audit. Nilai kosong di bawah label: `None` / `Tidak ada`. Tanpa label: `No person in charge` / `Tanpa penanggung jawab`. |
| Pembuat record | Created by | Dibuat oleh | Pembuat objective, project, knowledge, dan template (label dan nama). Bukan "Owner"/"Pemilik", "By"/"Oleh", atau "Author"/"Penulis". Pelaku event audit tetap `By` / `Oleh`. |
| User | User | User | — |
| Role | Role | Role | Staff, Supervisor, Manager, dan Admin tidak diterjemahkan. |
| Organisasi | Organization | Organisasi | Tenant Palemo di semua tempat, termasuk onboarding (`Set up organization` / `Siapkan organisasi`, `Organization name` / `Nama organisasi`) dan pesan masuk Ecopa. Bukan "workspace". Organisasi di sisi Ecopa: `Ecopa organization` / `organisasi di Ecopa`. |
| Knowledge | Knowledge | Knowledge | Nama area (navigasi, `<h1>`) berhuruf kapital. Di tengah label memakai sentence case: `Create knowledge` / `Buat knowledge`, `All knowledge in Operations`. |

**Nilai dan status**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Realisasi | Actual | Realisasi | Bukan "Aktual". KPI manual tanpa realisasi per periode memakai istilah ini. |
| Realisasi per periode | Actual; daftar: `Period actuals` | Realisasi | Nilai KPI yang diisi penanggung jawab setiap periode. Bukan "check-in". Aksi: `Record actual` / `Isi realisasi`, `Edit actual` / `Ubah realisasi`, `Delete actual` / `Hapus realisasi`, `Save actual` / `Simpan realisasi`. Toast: `Actual saved` / `Realisasi disimpan`. Fakta: `Last actual` / `Realisasi terakhir`. Status: `Actual due` / `Perlu diisi`, `Actual overdue` / `Realisasi terlambat` (bukan `Late`, yang merupakan kata risiko). Filter: `Needs actual` / `Perlu isi realisasi`. Sumber realisasi: `Period actuals` / `Realisasi per periode`. Identifier, route, search param, dan field API tetap `checkin*`. |
| Realisasi sampai saat ini | Actual to date | Realisasi s.d. saat ini | Agregat tahunan dari realisasi per periode. Dipakai di tempat yang bisa tertukar dengan realisasi periode: kolom di samping nilai periode, fakta header KPI di samping `Last actual`, dan kolom tabel KPI yang memuat baris `Last actual`. |
| Target | Target | Target | — |
| Bobot | Weight | Bobot | — |
| Capaian | Achievement | Capaian | Bukan "Pencapaian". |
| Progres | Progress | Progres | — |
| Belum terukur | Not measured yet | Belum terukur | Capaian tanpa data (badge risiko, tile, sel). Bukan "No data" / "Belum ada data". |
| Tenggat | Due / Due date | Tenggat / Tanggal tenggat | Bukan "Batas waktu". |
| Terlambat | Overdue (task), Late (risiko) | Terlambat | Lihat [State tanggal dipisah dari status risiko](#state-tanggal-dipisah-dari-status-risiko). |
| Risiko | Risk | Risiko | — |
| Sesuai rencana | On track | Sesuai rencana | Bukan "Sesuai jalur". |
| Waktu berjalan | Time elapsed | Waktu berjalan | Bagian tahun yang sudah lewat (hari ke-n ÷ jumlah hari), pembanding capaian untuk risiko. Bukan "Tahun berjalan" / "Year elapsed". Cara hitung di popover **?**. |
| Tampilkan lebih banyak | Show more / Show less | Tampilkan lebih banyak / Tampilkan lebih sedikit | Tombol buka-tutup teks panjang (pasangan label Google id), dengan `aria-expanded`. Bukan "Tampilkan teks lengkap" atau "Selengkapnya". |
| Baru saja | just now | baru saja | Waktu relatif di bawah 1 menit; lihat [Bahasa, tanggal, dan angka](#bahasa-tanggal-dan-angka). |
| Berisiko | At risk | Berisiko | — |
| Status review | Approved / Revision requested / Rejected | Disetujui / Revisi diminta / Ditolak | Judul pemberitahuan revisi di task: `Revision requested` dan `Reviewer NAMA`, bukan "NAMA requested a revision". `Needs revision` / `Perlu revisi` hanya status task. |
| Hanya lihat | View only | Hanya lihat | Bukan "Read-only" / "Hanya baca". |
| Tidak tersedia | Not available | Tidak tersedia | Bukan "Belum tersedia". |
| Ditugaskan | Assigned | Ditugaskan | Bukan "ditunjuk". |
| Tersingkat dan terlama | Shortest / Longest | Tersingkat / Terlama | Untuk durasi. Bukan "Tercepat", "Terpendek", atau "Terpanjang". |

**Area dan pengaturan**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Pekerjaan saya | My work | Pekerjaan saya | Sama di sidebar, bottom nav, sheet **Lainnya**, dan `<h1>`. Tanpa label pendek; label bottom nav boleh dua baris. |
| Antrean review | Review queue | Antrean review | Nama area berhuruf kapital di tautan (`Go to Review queue` / `Buka Antrean review`). Tanpa label pendek. |
| Beban kerja | Workload | Beban kerja | — |
| Ringkasan divisi | Division overview | Ringkasan divisi | Bukan "Division dashboard" / "Dashboard divisi". |
| Log audit | Audit log | Log audit | — |
| Event audit | Audit event | Event audit | Bukan "entri audit". Kolom tabel log audit: `Event` (bukan "Aksi", yang dipakai kolom aksi baris). |
| Masa retensi | Retention period | Masa retensi | Label field masa retensi log audit (`Audit log retention` / `Masa retensi log audit`). Tombol: `Save retention period` / `Simpan masa retensi`. Bukan "masa simpan", yang bentrok dengan tombol Simpan. |
| Pengaturan | Settings | Pengaturan | Bagian Organisasi (`/org/settings`). Area pribadi `/settings` bernama `My settings` / `Pengaturan saya` di menu akun, sheet **Lainnya**, dan `<h1>`, agar admin tidak melihat dua "Pengaturan". |
| Tampilan | Appearance | Tampilan | — |
| Zona waktu | Time zone | Zona waktu | — |

**Aksi**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Tambah | Add | Tambah | Menambah item ke kumpulan yang ada, mis. `Add KPI` / `Tambah KPI` dan audit `KPI added` / `KPI ditambahkan`. |
| Buat | Create | Buat | Membuat objek baru, mis. `Create division` / `Buat divisi`, `Create team` / `Buat tim`, cocok dengan audit `Division created`. |
| Ubah | Edit / Rename | Ubah / Ubah nama | `en`: semua aksi, menu, dan judul dialog ubah memakai `Edit …` (`Edit role`, `Edit Ecopa link`), bukan "Change …". Tombol yang menerapkan perubahan memakai `Save …` / `Simpan …` (`Save role`, `Save time zone`). "Change" hanya di judul konfirmasi yang menyebut nilai baru (`Change the time zone to WITA (UTC+8), Central Indonesia?`). Bukan "Ganti"; "Ganti" hanya untuk Replace (mis. "Ganti token"). |
| Hapus | Delete / Remove | Hapus | `en` membedakan Delete (permanen) dan Remove (dari kumpulan). Token API: `Delete API token` / `API token deleted`. |
| Simpan | Save | Simpan | — |
| Batal | Cancel | Batal | "Batalkan …" hanya untuk membatalkan objek (Batalkan project). Di dialog itu, tombol tutupnya `Keep project` / `Pertahankan project`, bukan "Batal". |
| Urungkan | Undo | Urungkan | — |
| Tidak bisa diurungkan | Can’t be undone | Tidak bisa diurungkan | "Dibatalkan" hanya untuk status Cancelled. |
| Tutup | Close | Tutup | — |
| Kembali | Back | Kembali | — |
| Coba lagi | Try again | Coba lagi | — |
| Ajukan review | Submit for review | Ajukan review | — |
| Setujui dan tolak task | Approve task / Reject task | Setujui task / Tolak task | Tombol keputusan review sama dengan tombol konfirmasinya. Tombol revisi: `Request revision` / `Minta revisi`. |
| Tugaskan | Assign | Tugaskan | — |
| Keluar | Sign out | Keluar | — |
| Kelola anggota dan reviewer | Manage members and reviewers | Kelola anggota dan reviewer | Tombol panel anggota di objective dan project. Judul sheet: `Members and reviewers` / `Anggota dan reviewer`. |
| Tampilkan dan sembunyikan detail | Show details / Hide details | Tampilkan detail / Sembunyikan detail | Pasangan toggle yang sama di semua tempat. |

**Kata umum**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Field (form) | Field | Field | Bukan "kolom" (kolom = kolom tabel). |
| Formulir | Form | Formulir | Formulir = seluruh form; isian di dalamnya = field. |
| Kesalahan | Error | Kesalahan | Bukan "galat". |
| Request | Request | Permintaan | Mis. `ID permintaan`, `Terlalu banyak permintaan`. Bukan "request" di `id`. |
| Bawaan | Default | Bawaan | Bukan "default" di `id`. |
| Dulu | First | dulu | "Simpan perubahan dulu", bukan "terlebih dahulu". |
| Rahasia (kredensial) | Secret | Rahasia | Mis. `Client secret` / `Rahasia klien`. |
| Slug | Slug | Slug | Pengenal teknis, tidak diterjemahkan (`Slug aplikasi`). |
| Pengembangan | Development (lingkungan) | Pengembangan | `khusus pengembangan`, bukan "khusus development". |
| Langkah-langkah kerja | Step-by-step instructions | Langkah-langkah kerja | Deskripsi jenis `Guide` / `Panduan` (bukan "Cara"). |
| Pesan urutan tanggal | Enter an end date on or after the start date | Masukkan tanggal selesai pada atau setelah tanggal mulai | Semua filter rentang. Task: `Enter a due date on or after the start date`. |

`NAMA` adalah nama orang; `TEKS_MISI` adalah isi misi.

#### Pesan error memakai kata dari label field

- **Lakukan**: label `Target` → `Enter a target` / `Masukkan target`. Pesan inline dan ringkasan
  error identik.
- **Jangan**: label `Target` → `Goal amount is required` / `Jumlah sasaran wajib diisi`.
- **Cek**: setiap pesan error menyebut field dengan kata yang sama dengan labelnya.
- **Sumber**: [GOV.UK error message](https://design-system.service.gov.uk/components/error-message/).
- **Status**: V

#### Satu kosakata per alur dan satu gaya label per form

- **Lakukan**: tombol langkah `Next … Next … Done` / `Berikutnya … Berikutnya … Selesai`. Semua label
  dalam satu form berupa pernyataan (`Due date` / `Tanggal tenggat`), atau semuanya pertanyaan.
- **Jangan**: `Next … Continue … Proceed` / `Berikutnya … Lanjut … Teruskan`; satu form yang
  mencampur `Due date` dengan `Who reviews this?`.
- **Cek**: baca semua tombol dalam satu alur dan semua label dalam satu form.
- **Sumber**: Apple HIG writing,
  [GOV.UK structuring forms](https://www.gov.uk/service-manual/design/form-structure).
- **Status**: V

#### String utuh dengan placeholder dan plural ICU

- **Lakukan**: `{count, plural, one {# task} other {# tasks}}` / `{count, plural, other {# task}}`.
- **Jangan**: menyambung potongan string (`"You have " + n + " tasks"` / `"Anda punya " + n + "
  task"`).
- **Cek**: ganti bahasa; urutan kata tetap wajar dan tidak ada potongan kalimat yang belum
  diterjemahkan.
- **Status**: P

### Nada

#### Netral seperti produk, tanpa "kami"

- **Lakukan**: `Unable to load data · Try again` / `Data tidak bisa dimuat · Coba lagi`.
- **Jangan**: `Something went wrong on our side` / `Terjadi kesalahan di sisi kami`; `We couldn’t …`
  / `Kami tidak bisa …`.
- **Cek**: cari "we", "our", dan "kami" di teks layar dan di locale.
- **Sumber**: Apple HIG writing. Atlassian memakai contoh "We couldn't load your page"; Palemo
  mengikuti Apple dan Primer.
- **Status**: V

#### Tanpa sapaan, permohonan, maaf, atau tanda seru

- **Lakukan**: `Review submitted` / `Review terkirim`; `Enter a due date` / `Masukkan tanggal
  tenggat`.
- **Jangan**: `Hi! Your review was submitted successfully!` / `Halo! Review Anda berhasil dikirim!`;
  `Oops! Please enter a valid due date` / `Ups! Mohon masukkan tanggal tenggat yang valid`.
- **Cek**: cari `!`, "please", "sorry", "oops", "successfully", "silakan", "mohon", "maaf", dan
  "berhasil" di teks layar.
- **Sumber**: GOV.UK error message,
  [Atlassian success messages](https://atlassian.design/foundations/content/designing-messages/success-messages).
  Padanan "please" dengan "silakan" atau "mohon" adalah terjemahan, bukan isi sumber.
- **Status**: V

#### Hemat kata ganti, jangan campur "saya" dan "Anda"

- **Lakukan**: hilangkan kata ganti bila kalimat tetap jelas: `Check the connection and try again` /
  `Periksa koneksi lalu coba lagi`.
- **Jangan**: judul `My work` / `Pekerjaan saya` dengan teks `your tasks` / `task Anda` di layar yang
  sama.
- **Cek**: satu layar tidak memuat "saya" dan "Anda" (atau "my" dan "your") sekaligus, di luar nama
  item navigasi.
- **Sumber**: [M3 word choice](https://m3.material.io/foundations/content-design/style-guide/word-choice).
- **Status**: V

Nama area "Pekerjaan saya" dan "Divisi saya" tampil di setiap layar, sedangkan banyak string `id`
memakai "Anda". Karena itu, nama item navigasi dikecualikan dari aturan ini.

#### Tanpa pola tulisan mesin dan penjelasan berlebihan

- **Lakukan**: kalimat pendek yang langsung menyebut hal atau aksi.
- **Jangan**: pola "bukan X, melainkan Y" / "it's not X, it's Y"; titik dua atau titik tengah
  bertumpuk; kalimat yang mendeskripsikan diri (`This page shows…` / `Halaman ini menampilkan…`);
  penjelasan yang mengulang label.
- **Cek**: baca semua teks yang bukan label di layar; pola di atas adalah temuan sedang.
- **Sumber**: turunan dari Microsoft top 10 tips dan Atlassian voice and tone. Ini aturan proyek;
  tidak ada pedoman resmi yang menyebut tulisan mesin.
- **Status**: S

#### Tidak lucu, kata pendek dan polos

- **Lakukan**: `Send` / `Kirim`.
- **Jangan**: `Let’s do it!` / `Gas!`.
- **Cek**: tombol, toast, dan keadaan kosong tanpa candaan atau slang.
- **Sumber**: Apple HIG writing.
- **Status**: V

### Teks kosong, error, konfirmasi, dan toast

Pola umum: apa yang terjadi dan apa yang bisa dilakukan, paling banyak satu kalimat pendek dan satu
aksi. Kapan memakai konfirmasi atau Urungkan diatur di
[Konfirmasi dan urungkan](#konfirmasi-dan-urungkan); waktu tampil error diatur di
[Validasi](#validasi).

#### Keadaan kosong berisi judul, satu kalimat, dan satu aksi

- **Lakukan**: `No tasks yet · Create task` / `Belum ada task · Buat task`.
- **Jangan**: beberapa paragraf; tiga tombol; keadaan kosong yang hanya berkata `Nothing here` /
  `Tidak ada apa-apa` tanpa jalan keluar.
- **Cek**: setiap daftar kosong (data dev atau filter tanpa hasil) menampilkan judul, paling banyak
  satu kalimat, dan satu aksi 1–2 kata (atau **Hapus filter** untuk filter tanpa hasil).
- **Sumber**: [Atlassian empty state](https://atlassian.design/foundations/content/designing-messages/empty-state),
  [Primer empty states](https://primer.style/product/ui-patterns/empty-states/). Sumber membolehkan
  1–2 kalimat; Palemo membatasi satu kalimat.
- **Status**: V

#### Error field menyebut cara memperbaikinya

- **Lakukan**: `Enter a target between 1 and 100` / `Masukkan target antara 1 dan 100`. Error tampil
  di dekat field.
- **Jangan**: `Invalid input` / `Input tidak valid`; `This field is required` / `Field ini wajib`;
  error validasi di dialog terpisah.
- **Cek**: kirim form kosong dan form dengan nilai di luar batas. Setiap error menyebut perbaikannya
  dan tampil di bawah field.
- **Sumber**: GOV.UK error message, Apple HIG writing,
  [Microsoft dialogs](https://learn.microsoft.com/en-us/windows/apps/design/controls/dialogs-and-flyouts/dialogs).
- **Status**: V

#### Kegagalan disebut spesifik, penyebab tidak dikarang

- **Lakukan**: konten yang gagal dimuat diganti pesan spesifik dan aksi: `Tasks couldn’t be loaded ·
  Try again` / `Task tidak bisa dimuat · Coba lagi`. Judul kegagalan adalah satu string terjemahan
  utuh, bukan disusun dari caption.
- **Jangan**: `There was a problem` / `Ada masalah`; penyebab karangan seperti `Server is busy` /
  `Server sedang sibuk`; kontrol yang dinonaktifkan diam-diam.
- **Cek**: blokir request di DevTools. Area yang gagal menampilkan pesan dan **Coba lagi**, dan
  kontrol lain tidak mati tanpa keterangan.
- **Sumber**: Primer empty states, Primer degraded experiences,
  [Atlassian error messages](https://atlassian.design/foundations/content/designing-messages/error-messages).
- **Status**: V

#### Pesan sukses hemat

- **Lakukan**: toast berisi satu fakta, ditambah **Urungkan** bila aksinya bisa dibalik: `Checklist
  item deleted · Undo` / `Item checklist dihapus · Urungkan`. Lewati pesan bila hasilnya sudah terlihat (inline
  edit yang langsung menampilkan nilai baru, atau redirect ke objek baru).
- **Jangan**: `Success! Your task was deleted successfully.` / `Berhasil! Task Anda sudah berhasil
  dihapus.`; toast setelah perubahan yang sudah terlihat di layar.
- **Cek**: lakukan setiap aksi simpan dan hapus. Toast hanya muncul bila hasilnya tidak terlihat, dan
  isinya satu fakta dan paling banyak satu aksi.
- **Sumber**: [Primer notification messaging](https://primer.style/product/ui-patterns/notification-messaging/),
  Atlassian success messages. Atlassian memakai toast, sedangkan Primer memakai pesan inline;
  Palemo memakai toast.
- **Status**: V

#### Konfirmasi destruktif menyebut aksi dan objek

- **Lakukan**: judul `Delete objective “Q3”?` / `Hapus objective “Q3”?`. Isi satu kalimat tentang
  akibatnya dan apakah bisa dipulihkan. Tombol `Delete objective` / `Hapus objective` dan `Cancel` /
  `Batal`.
- **Jangan**: `Are you sure?` / `Apakah Anda yakin?`; tombol `Yes` / `No` / `Ya` / `Tidak`; nada
  menakutkan (`WARNING: This is dangerous!` / `PERINGATAN: Ini berbahaya!`); lebih dari dua aksi.
- **Cek**: buka setiap `AlertDialog`; judul, isi, dan dua tombol sesuai pola.
- **Sumber**: [M3 dialogs](https://m3.material.io/components/dialogs/guidelines), Microsoft dialogs,
  M3 UX writing.
- **Status**: V

### Tombol, menu, dan judul

#### Sentence case

- **Lakukan**: `Add checklist item` / `Tambah item checklist`; `Audit log` / `Log audit`.
- **Jangan**: `Add Checklist Item` / `Tambah Item Checklist`.
- **Cek**: judul, heading, label, item menu, navigasi, dan tombol.
- **Sumber**: M3 UX writing.
- **Status**: V

#### Tombol berisi kata kerja dan objek

- **Lakukan**: `Save actual` / `Simpan realisasi`; `Submit for review` / `Ajukan review`; `Create
  project` / `Buat project`.
- **Jangan**: `OK`, `Submit`, `Go` / `OK`, `Kirim`, `Lanjut` sebagai tombol utama yang tidak menyebut
  objeknya.
- **Cek**: baca label setiap tombol utama; label menjelaskan apa yang terjadi saat dipilih.
- **Elipsis**:
  - Label aksi (tombol, item menu, menu baris, header) tidak memakai `…`, termasuk yang membuka
    dialog atau konfirmasi.
  - Label yang sama dipakai di header dan menu (`Edit objective` / `Ubah objective`, bukan `Edit
    objective…`).
  - `…` hanya untuk status proses (`Saving…` / `Menyimpan…`) dan teks yang dipotong.
  - Tombol muat lagi dan tombol buka-tutup menyebut objeknya (`Load more tasks` / `Muat task
    lainnya`, `Show full text` / `Tampilkan teks lengkap`, `Hide full text` / `Sembunyikan teks lengkap`), bukan `Load more` atau `Show less`.
- **Sumber**: [GOV.UK button](https://design-system.service.gov.uk/components/button/),
  [Primer saving](https://primer.style/product/ui-patterns/saving/).
- **Status**: V

#### Satu tombol utama per tampilan

- **Lakukan**: satu tombol primary per tampilan. Varian destructive hanya untuk hapus atau tolak
  yang tidak bisa dibalik.
- **Jangan**: dua tombol primary berdampingan; tombol merah untuk `Cancel` / `Batal`.
- **Cek**: hitung tombol primary dan destructive di setiap layar dan dialog.
- **Sumber**: GOV.UK button.
- **Status**: V

#### Kata kerja netral terhadap cara input

- **Lakukan**: `Select a reviewer` / `Pilih reviewer`; `Enter a target` / `Masukkan target`.
- **Jangan**: `Click a reviewer` / `Klik reviewer`; `Tap here` / `Ketuk di sini`.
- **Cek**: cari "click", "tap", "klik", dan "ketuk" di teks layar.
- **Sumber**: [Microsoft describing interactions with UI](https://learn.microsoft.com/en-us/style-guide/procedures-instructions/describing-interactions-with-ui).
- **Status**: V

#### Tautan menyebut tujuannya

- **Lakukan**: `Go to My work` / `Buka Pekerjaan saya`.
- **Jangan**: `Click here` / `Klik di sini`; `More` / `Selengkapnya` tanpa objek.
- **Cek**: baca setiap tautan tanpa konteks di sekitarnya; tujuannya tetap jelas.
- **Sumber**: Apple HIG writing,
  [Primer content](https://primer.style/product/getting-started/foundations/content/).
- **Status**: V

### Progres, tenggat, dan risiko

#### Progres dan risiko adalah dua elemen terpisah

- **Lakukan**: progres berupa angka dengan satuan dan target (`3 of 8 KPIs` / `3 dari 8 KPI`,
  `62%`). Risiko berupa badge kata tetap dengan ikon di sebelahnya.
- **Jangan**: `62% (at risk)` / `62% (berisiko)` sebagai satu teks; bar progres merah sebagai
  satu-satunya tanda risiko.
- **Cek**: di kartu objective dan project, progres dan risiko bisa dibaca terpisah, dan risiko tetap
  terbaca dalam mode grayscale.
- **Sumber**: [Asana progress and status](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals?language=en_US),
  Linear updates, [Atlassian lozenge](https://atlassian.design/components/lozenge/usage).
- **Status**: V

#### Set kata risiko kecil dan tetap

- **Lakukan**: hanya `On track` / `Sesuai rencana`, `At risk` / `Berisiko`, dan `Late` / `Terlambat`,
  selalu berupa kata, warna, dan ikon: centang untuk sesuai rencana, segitiga peringatan untuk
  berisiko, jam untuk terlambat, dan garis datar untuk belum terukur (`risk-counts.tsx` di
  `src/features/dashboard`). Keadaan tanpa data memakai label netral abu-abu `Not measured
  yet` / `Belum terukur`.
- **Jangan**: label baru per layar (`Critical` / `Kritis`, `Warning` / `Waspada`); warna tanpa kata.
- **Cek**: kumpulkan semua label risiko di dashboard, divisi, objective, dan project; hanya set yang
  sama yang dipakai.
- **Sumber**: Linear updates, Asana progress and status,
  [Atlassian goal status](https://support.atlassian.com/platform-experiences/docs/use-goal-status-to-track-objectives-and-key-results/),
  [15Five objectives status report](https://success.15five.com/hc/en-us/articles/360037230592-Objectives-dashboard-reports).
- **Status**: V

#### Cara hitung risiko dan tenggat ada di bantuan

- **Lakukan**: ambang, pita nilai, dan jendela waktu (mis. "segera jatuh tempo" = N hari) ditulis di
  popover **?** atau halaman bantuan (lihat
  [Aturan sistem di tooltip, popover, atau halaman bantuan](#aturan-sistem-di-tooltip-popover-atau-halaman-bantuan)),
  dengan angka yang sama dengan yang dipakai API.
- **Jangan**: aturan hitung sebagai kalimat permanen di kartu atau dashboard.
- **Cek**: setiap badge risiko dan chip tenggat punya jalan ke aturannya, dan tidak ada paragraf
  aturan di layar.
- **Sumber**: Atlassian goal status, Atlassian Focus insights, Linear updates.
- **Status**: V

#### State tanggal dipisah dari status risiko

- **Lakukan**: `Overdue by 3 days` / `Terlambat 3 hari` dan `No update` / `Belum diperbarui` sebagai
  chip tanggal tersendiri, dengan jendela tetap yang didokumentasikan.
- **Jangan**: menggabungkan state tanggal ke status risiko tanpa aturan yang diumumkan.
- **Cek**: filter tanggal dan filter risiko adalah kontrol terpisah; chip tanggal tidak memakai warna
  badge risiko.
- **Sumber**: Linear updates,
  [15Five navigate the objectives tab](https://success.15five.com/hc/en-us/articles/360032868252-Navigate-the-Objectives-tab),
  Atlassian Focus insights.
- **Status**: V

Enum risiko API (`on_track`, `at_risk`, `late`) memasukkan "terlambat" ke status risiko, dan nilainya
dihitung sistem, bukan dipilih user. Selama enum itu dipakai, aturan hitungnya wajib
tersedia di bantuan, dan kata `Terlambat` dipakai untuk dua konsep: tenggat task dan risiko.

#### Pengingat berisi jumlah dan satu aksi

- **Lakukan**: `3 objectives need an update · Update` / `3 objective perlu diperbarui · Perbarui`,
  hanya untuk yang belum diperbarui.
- **Jangan**: kalimat ajakan panjang; pengingat ke orang yang sudah memperbarui.
- **Cek**: kartu atau notifikasi pengingat berisi angka dan satu tombol.
- **Sumber**: [Lattice notifications for goals](https://help.lattice.com/hc/en-us/articles/1500001419661-A-List-of-Notifications-for-Goals),
  Asana progress and status.
- **Status**: V
## Checklist review

Aplikasi web tidak punya unit test. Setiap perubahan layar diperiksa dengan:

- `bun run typecheck`, `bun run lint`, dan build produksi sesuai
  [README web](README.md#verifikasi);
- journey role yang terdampak di [katalog journey](../JOURNEYS.md), yang harus berhasil dari halaman
  awal role tanpa mengetik URL;
- checklist umum dan checklist per layar di bawah.

Setiap aturan di dokumen ini juga punya baris **Cek** sendiri. Untuk perubahan di satu area, jalankan
baris **Cek** dari bagian yang terdampak:
[Navigasi dan arsitektur informasi](#navigasi-dan-arsitektur-informasi),
[Form dan field](#form-dan-field), [Komponen field dan picker](#komponen-field-dan-picker),
[Halaman detail](#halaman-detail), dan [Penulisan UI](#penulisan-ui).

### Checklist umum

Ukuran layar dan mode:

- Ponsel 360 px (DevTools device mode, ditambah satu ponsel nyata iOS atau Android), desktop
  1280 px, dan lebar 320 px (WCAG 1.4.10: tanpa scroll horizontal, kecuali di dalam tabel).
- `en` dan `id`, mode terang dan gelap, dan satu preset gradient.

Keyboard dan fokus:

- Tab dari awal halaman:
  - tautan **Lewati ke konten** tampil;
  - semua kontrol tercapai dengan urutan logis;
  - ring fokus selalu terlihat dan tidak tertutup header, bottom nav, atau bar timer.
- Dialog, drawer, dan sheet:
  - Esc menutup;
  - fokus kembali ke pemicu;
  - tombol Back Android menutup form yang statusnya di URL.

Kontras:

- Teks baru dicek dengan color picker DevTools. Token dari [Warna dan token](#warna-dan-token)
  tidak perlu dicek ulang. Warna hex baru tanpa token tidak diterima.

Layout shift dan responsivitas:

1. Di DevTools › Rendering, aktifkan **Layout Shift Regions**, throttling Slow 4G, dan matikan cache.
2. Muat halaman, ganti halaman tabel, buka timer, dan ganti bahasa. Tidak boleh ada area biru yang
   berkedip di luar interaksi.
3. Di panel Performance (live metrics), pastikan CLS ≤ 0.1 dan INP ≤ 200 ms untuk interaksi yang
   dicoba.

Tampilan dan teks:

- Zoom browser 200%: tidak ada teks terpotong (WCAG 1.4.4).
- Bookmarklet text spacing (WCAG 1.4.12): tidak ada teks terpotong.
- Emulasi `prefers-reduced-motion: reduce`: tidak ada gerak geser atau skala.

Data dan error:

- Data terburuk (lewat data dev atau seed): — P
  - nama sangat panjang dan email tanpa spasi;
  - nama satu huruf;
  - field opsional kosong;
  - jumlah besar (1.234 task);
  - daftar kosong;
  - angka ekstrem (bobot 1% dan 100%).
- Mode offline atau error (DevTools › Network › Offline, atau blokir request):
  - error tampil dengan `request_id` dan tombol **Coba lagi**;
  - isian form tidak hilang.
- Konsol bersih, dan tidak ada error yang dilaporkan ke `/client-errors`.

### Checklist per layar

| Layar | Cek tambahan |
|---|---|
| Shell dan navigasi | Bottom nav 4–5 item sesuai role. Item aktif punya `aria-current`. Safe area di iPhone. Mulai `lg`, Mod+B menciutkan sidebar, dan pilihannya bertahan setelah reload. Badge Antrean review punya label teks. |
| Halaman terbuka | Membuka halaman baru menambah tab; tab ke-9 menutup tab tidak di-pin yang paling lama dengan toast **Urungkan** (mulai `md`). Daftar tab bertahan setelah reload dan di perangkat lain. Urutan bisa diubah dengan menu tab. |
| Pekerjaan saya | Filter `due` tersimpan di URL (refresh dan Back). Kartu tidak melompat saat data datang. Tenggat absolut sesuai locale. **KPI yang perlu diperbarui** hanya tampil bila ada isinya. |
| Detail task | Footer sticky tidak menutupi field yang fokus. Centang checklist terasa instan dan tetap tersimpan setelah refresh. Alasan revisi terlihat tanpa scroll. **Ajukan review** tidak terkirim dua kali bila ditekan dua kali (tab Network: satu `Idempotency-Key`). |
| Timer | Angka tidak bergetar (tabular). Mulai di tab A terlihat di tab B setelah fokus. Pembaca layar tidak membacakan setiap detik. Bar tidak menggeser konten saat aplikasi dimuat. |
| Antrean review dan keputusan | Catatan wajib untuk minta revisi dan tolak ditandai sebelum dikirim. Setujui dan tolak meminta konfirmasi, dengan fokus awal di opsi yang tidak destruktif. Setelah keputusan, review berikutnya terbuka. Lama menunggu tanpa warna merah. |
| Divisi, objective, KPI | Editor bobot: total tampil sebagai teks; Simpan dengan total ≠ 100 memfokuskan error. Realisasi otomatis tidak bisa diedit dan berlabel teks. |
| Dashboard | Angka sama dengan respons API (bandingkan di Network). Badge risiko berisi teks dan ikon. Grafik punya padanan teks dan dimuat secara lazy (cek chunk di Network). |
| Project dan buat dari template | Filter di URL. Pratinjau tanggal task sesuai `start_date`. Perubahan belum tersimpan memicu penjaga navigasi. |
| Tabel (User, Log audit, Project) | Header `th scope`, `aria-sort` hanya di kolom aktif, dan caption ada. **Sebelumnya** dan **Berikutnya** benar setelah refresh di halaman 3 (cursor di URL). Ganti filter kembali ke halaman 1. Data lama redup saat memuat. Tautan baris bisa dibuka di tab baru (klik tengah). |
| Form dialog dan drawer (ponsel) | Keyboard virtual tidak menutupi field aktif. Input tidak memicu zoom iOS. Drawer bisa ditutup dengan X, geser, Esc, dan Back. Tidak ada modal bertumpuk. |
| Organisasi dan user | Ubah role meminta konfirmasi. Email panjang terpotong rapi dan tampil lengkap di detail. |
| Knowledge | Konten berbahaya tidak dieksekusi. Editor dimuat secara lazy. Panjang baris bacaan ±65ch. |
| Pengaturan saya | Ganti bahasa langsung berlaku tanpa reload dan tersimpan di server (tetap setelah refresh). Ganti tema tanpa flash saat reload. |

## Lampiran: menghitung ulang kontras

Rumus WCAG yang dipakai:

- luminans relatif `0.2126 R + 0.7152 G + 0.0722 B` setelah linearisasi sRGB;
- rasio kontras `(L1 + 0.05) / (L2 + 0.05)`.

Overlay alpha dicampur di sRGB, mis. item aktif sidebar `#ffffff12`. Perbaikan dicari dengan
menggeser lightness HSL sampai ambang tercapai. Setiap kali token berubah, cek ulang setiap pasangan
`*-foreground` dengan color picker DevTools atau skrip yang sama.

## Riwayat keputusan

Alasan dan tanggal setiap keputusan desain dicatat di [log eksekusi v2](../EXECUTION.md).
