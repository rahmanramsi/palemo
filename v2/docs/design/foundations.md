# Fondasi

Bagian ini menetapkan dasar teknis yang dipakai semua layar: aksesibilitas, warna, tata letak,
font, dan pencegahan layout shift.

## Aksesibilitas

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
| 1.4.13 Content on Hover or Focus | AA | Konten yang muncul saat hover bisa ditutup, bisa di-hover, dan tetap tampil. | Tooltip shadcn/Base UI. Info penting tidak ditaruh di tooltip (lihat [Tooltip](interaction-and-motion.md#tooltip)). |
| 2.1.1 Keyboard | A | Semua fungsi bisa dipakai lewat keyboard. | Termasuk timer, checklist, dan editor bobot. |
| 2.2.1 Timing Adjustable | A | Batas waktu bisa diatur atau cukup panjang. | Toast berisi aksi tampil 8–10 detik dan berhenti saat di-hover atau mendapat fokus (lihat [Konfirmasi dan urungkan](interaction-and-motion.md#konfirmasi-dan-urungkan)). |
| 2.3.3 Animation from Interactions | AAA | Animasi gerak bisa dimatikan. | Tidak wajib di AA, tetapi tetap diterapkan lewat `prefers-reduced-motion` (lihat [Gerak dan animasi](interaction-and-motion.md#gerak-dan-animasi)). |
| 2.4.3 Focus Order | A | Urutan fokus menjaga makna. | Urutan DOM sama dengan urutan visual. Tidak ada `tabindex` > 0. |
| 2.4.7 Focus Visible | AA | Indikator fokus terlihat. | Ring 2 px solid. |
| 2.4.11 Focus Not Obscured (Minimum) | AA | Elemen yang fokus tidak tertutup penuh oleh header, footer sticky, atau banner. | `scroll-padding-top` dan `scroll-padding-bottom` setinggi header, bottom nav, dan bar timer. |
| 2.4.13 Focus Appearance | AAA | Luas dan kontras indikator fokus. | Tidak wajib. Ring 2 px solid `--tone-text` kemungkinan sudah memenuhi. |
| 2.5.5 Target Size (Enhanced) | AAA | 44×44 CSS px. | Target utama di ponsel (lihat [Target sentuh](interaction-and-motion.md#target-sentuh)). |
| 2.5.7 Dragging Movements | AA | Fungsi yang memakai drag punya alternatif tanpa drag. | Urutan item punya tombol naik/turun atau menu **Pindahkan**. |
| 2.5.8 Target Size (Minimum) | AA | 24×24 CSS px, dengan pengecualian spacing, ekuivalen, inline, dan user agent. | Batas bawah semua target. |
| 3.2.2 On Input | A | Mengubah nilai tidak langsung mengubah konteks tanpa pemberitahuan. | Filter mengubah URL dan isi daftar, tetapi tidak berpindah halaman. |
| 3.2.6 Consistent Help | A | Bantuan selalu di tempat yang sama. | Belum diterapkan: shell belum punya tautan bantuan atau kontak. Bila ditambahkan, letakkan di tempat yang sama di semua halaman (sheet **Lainnya** dan bagian bawah sidebar). |
| 3.3.1 Error Identification | A | Field yang salah disebut dan errornya dijelaskan dengan teks. | Lihat [Error dari API](forms.md#error-dari-api). |
| 3.3.2 Labels or Instructions | A | Ada label atau instruksi. | Label selalu terlihat. Placeholder tidak menggantikan label. |
| 3.3.3 Error Suggestion | AA | Beri saran perbaikan bila diketahui. | Contoh: "Total bobot 90%. Tambahkan 10% lagi." |
| 3.3.4 Error Prevention (Legal, Financial, Data) | AA | Pengiriman yang mengubah data bisa dibatalkan, dicek, atau dikonfirmasi. | Keputusan review dan hapus data (lihat [Konfirmasi dan urungkan](interaction-and-motion.md#konfirmasi-dan-urungkan)). |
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

## Warna dan token

Palemo v2 mempertahankan gaya warna aplikasi lama dan hanya mengubah kecerahan pasangan warna yang
gagal kontras. Nilai sumber diambil dari stylesheet aplikasi lama: `.app-shell` dan
`[data-theme-tone=…]`, `[data-ui-mode="dark"]`, dan warna teks yang paling sering dipakai.

Rasio dihitung dengan rumus luminans relatif WCAG (lihat
[Lampiran: menghitung ulang kontras](review-checklist.md#lampiran-menghitung-ulang-kontras)). Untuk preset gradient,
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


### Kontras preset di mode terang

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

### Kontras mode gelap aplikasi lama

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

### Perbaikan kontras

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

### Token shadcn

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

## Grid dan breakpoint

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Breakpoint default Tailwind: `sm` 640, `md` 768, `lg` 1024, `xl` 1280. | Di bawah `md`: ponsel (bottom nav, kartu). `md`–`lg`: icon rail 4.5rem. Mulai `lg`: sidebar penuh 248 px. | [Tailwind responsive design](https://tailwindcss.com/docs/responsive-design) | V |
| Container query bawaan Tailwind 4 (`@container`, `@md:`). | Kartu KPI dan panel dashboard menyesuaikan diri dengan lebar wadahnya, bukan layar. | idem | V |
| Tidak ada scroll dua arah pada lebar 320 px, kecuali di dalam tabel dan papan task (kolom papan bergeser horizontal dengan scroll snap). | Uji di lebar 320 px. | WCAG 1.4.10 | V |
| `min-width: 0` pada anak flex atau grid yang berisi teks panjang. | Nama task, email, dan nama KPI memakai `min-w-0` + `truncate` atau `break-words`. | — | P |
| Panjang baris teks bacaan ±65 karakter (`max-w-[65ch]`). | Knowledge, deskripsi objective, visi dan misi. | — | P |
| Avatar `shrink-0`. | Daftar user dan PIC. | — | P |
| PIC sebagai avatar bertumpuk: PIC utama dulu, paling banyak 3 avatar + "+n", nama lengkap di tooltip dan teks `sr-only`. | Baris dan kartu task, header task dan project, kartu papan (`PicAvatars`, `PicCell`). | — | V |

## Panjang teks dua bahasa

Label Indonesia sering lebih panjang dari padanan Inggrisnya, mis. "Ditugaskan ke saya" (18 karakter)
dan "Assigned to me" (14), atau "Antrean review" (14) dan "Review queue" (12). Aturannya:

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

## Font dan angka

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

## Layout shift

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
| Animasi memakai `transform`/`opacity`, bukan `top`/`left`/`height`. | Lihat [Gerak dan animasi](interaction-and-motion.md#gerak-dan-animasi). | idem | V |
| `scrollbar-gutter: stable` pada kontainer scroll utama. | Mencegah konten bergeser saat scrollbar klasik (Windows, macOS "selalu tampil") muncul. Tidak berpengaruh pada scrollbar overlay. Baseline 2024: Chrome 94, Firefox 97, Safari 18.2. | [MDN scrollbar-gutter](https://developer.mozilla.org/en-US/docs/Web/CSS/scrollbar-gutter) | V |
| Angka yang berubah memakai `tabular-nums`. | Timer dan persen (lihat [Font dan angka](#font-dan-angka)). | [Tailwind font-variant-numeric](https://tailwindcss.com/docs/font-variant-numeric) | V |
| Data lama tetap tampil saat ganti halaman atau filter. | `placeholderData: keepPreviousData` (lihat [Status tabel](data-tables.md#status-tabel)). | [TanStack Query paginated queries](https://tanstack.com/query/v5/docs/framework/react/guides/paginated-queries) | V |
| Tema dan bahasa dipasang sebelum render. | `public/theme-init.js` adalah script pertama di `<head>`: membaca preferensi, lalu memasang `.dark`, `data-tone`, dan `lang` sehingga tidak ada flash tema. Script eksternal ini tidak butuh hash CSP. Memasang kelas di `useEffect`, seperti contoh shadcn untuk Vite, terlambat satu render. | [Tailwind dark mode](https://tailwindcss.com/docs/dark-mode), [shadcn dark mode Vite](https://ui.shadcn.com/docs/dark-mode/vite) | V |
| Plural memakai ICU atau `Intl.PluralRules`, bukan `+ "s"`. | Lihat [Bahasa, tanggal, dan angka](ui-writing.md#bahasa-tanggal-dan-angka). | — | P + V |
