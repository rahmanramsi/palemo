# Fondasi

Bagian ini menetapkan dasar teknis yang dipakai semua layar: aksesibilitas, warna, tata letak,
spacing, font, dan pencegahan layout shift.

## Aksesibilitas

Target kepatuhan adalah **WCAG 2.2 level AA** ([WCAG 2.2](https://www.w3.org/TR/WCAG22/), W3C
Recommendation). Tabel berikut menunjukkan cara setiap kriteria diterapkan di Palemo.

| Kriteria sukses | Level | Isi singkat | Penerapan di Palemo |
|---|---|---|---|
| 1.3.1 Info and Relationships | A | Struktur visual juga tersedia secara programatik. | Tabel memakai `<table>` dengan `th scope`. Form memakai `label for` dan `fieldset`/`legend` (shadcn `FieldSet`). |
| 1.4.1 Use of Color | A | Warna bukan satu-satunya penanda. | Badge Terlambat berisi ikon dan teks. Error berisi ikon dan teks. Link di paragraf bergaris bawah. Berlaku juga untuk grafik, field wajib, dan field error. |
| 1.4.3 Contrast (Minimum) | AA | Teks 4.5:1; teks besar (≥ 24 px, atau ≥ 18.5 px tebal) 3:1. Teks placeholder ikut aturan ini. | Lihat [Warna dan token](#warna-dan-token). |
| 1.4.4 Resize Text | AA | Teks bisa diperbesar 200%. | Ukuran memakai `rem`. Viewport tidak memakai `user-scalable=no` atau `maximum-scale=1`. |
| 1.4.10 Reflow | AA | Pada lebar 320 px tidak perlu scroll dua arah. Tabel data dikecualikan, tetapi heading, filter, dan pagination di sekitarnya tidak. | Shell, form, dan filter muat di 320 px. Tabel boleh scroll horizontal di dalam wadahnya sendiri. |
| 1.4.11 Non-text Contrast | AA | Komponen UI dan grafik 3:1 terhadap warna di sebelahnya. Border input yang menjadi satu-satunya penanda field wajib 3:1. Indikator fokus wajib kontras. Komponen nonaktif dikecualikan; tombol berteks tidak butuh kontras batas. | Lihat [Perbaikan kontras](#perbaikan-kontras) untuk border input dan focus ring. |
| 1.4.12 Text Spacing | AA | Tidak ada konten hilang bila line-height 1.5, jarak paragraf 2×, letter-spacing 0.12em, dan word-spacing 0.16em. | Tinggi kontainer teks tidak dipatok (`h-*`); pakai `min-h-*`. |
| 1.4.13 Content on Hover or Focus | AA | Konten yang muncul saat hover bisa ditutup, bisa di-hover, dan tetap tampil. | Tooltip shadcn/Base UI. Info penting tidak ditaruh di tooltip (lihat [Tooltip](interaction-and-motion.md#tooltip)). |
| 2.1.1 Keyboard | A | Semua fungsi bisa dipakai lewat keyboard. | Termasuk editor bobot. |
| 2.2.1 Timing Adjustable | A | Batas waktu bisa diatur atau cukup panjang. | Toast berisi aksi tampil 8–10 detik dan berhenti saat di-hover atau mendapat fokus (lihat [Konfirmasi dan urungkan](interaction-and-motion.md#konfirmasi-dan-urungkan)). |
| 2.3.3 Animation from Interactions | AAA | Animasi gerak bisa dimatikan. | Tidak wajib di AA, tetapi tetap diterapkan lewat `prefers-reduced-motion` (lihat [Gerak dan animasi](interaction-and-motion.md#gerak-dan-animasi)). |
| 2.4.3 Focus Order | A | Urutan fokus menjaga makna. | Urutan DOM sama dengan urutan visual. Tidak ada `tabindex` > 0. |
| 2.4.7 Focus Visible | AA | Indikator fokus terlihat. | Ring 2 px solid. |
| 2.4.11 Focus Not Obscured (Minimum) | AA | Elemen yang fokus tidak tertutup penuh oleh header, footer sticky, atau banner. | `scroll-padding-bottom` setinggi footer sticky. |
| 2.4.13 Focus Appearance | AAA | Luas dan kontras indikator fokus. | Tidak wajib. Ring 2 px solid `--tone-text` kemungkinan sudah memenuhi. |
| 2.5.5 Target Size (Enhanced) | AAA | 44×44 CSS px. | Target utama di ponsel (lihat [Target sentuh](interaction-and-motion.md#target-sentuh)). |
| 2.5.7 Dragging Movements | AA | Fungsi yang memakai drag punya alternatif tanpa drag. | Urutan item punya tombol naik/turun. Kartu papan punya menu **Pindahkan ke** untuk semua kolom. |
| 2.5.8 Target Size (Minimum) | AA | 24×24 CSS px, dengan pengecualian spacing, ekuivalen, inline, dan user agent. | Batas bawah semua target. |
| 3.2.2 On Input | A | Mengubah nilai tidak langsung mengubah konteks tanpa pemberitahuan. | Filter mengubah URL dan isi daftar, tetapi tidak berpindah halaman. |
| 3.2.6 Consistent Help | A | Bantuan selalu di tempat yang sama. | Belum diterapkan: shell belum punya tautan bantuan atau kontak. Bila ditambahkan, letakkan di tempat yang sama di semua halaman (bagian bawah bilah samping). |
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

Kecerahan setiap pasangan warna dipilih supaya lolos ambang kontras.

Rasio dihitung dengan rumus luminans relatif WCAG (lihat
[Lampiran: menghitung ulang kontras](review-checklist.md#lampiran-menghitung-ulang-kontras)). Ambangnya
4.5:1 untuk teks normal, dan 3:1 untuk teks besar serta komponen UI.

Palet dan mode tema:

- Aplikasi memakai satu palet: aksen **Nila** `#524fdd` di atas warna netral, dengan nilai terang di `:root` dan
  nilai gelap di `.dark` (`src/styles/tokens.css`). Organisasi tidak bisa memilih warna
  ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md), [0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)).
- Aksen dipakai untuk aksi utama, tautan, fokus, dan pilihan. Hijau hanya berarti berhasil, dan merah hanya
  berarti terlambat, gagal, atau menghapus.
- Tema awal mengikuti perangkat. Mode tema (terang, gelap, sistem) adalah preferensi user yang disimpan di server (`/me`). Nilainya
  juga disimpan di `localStorage` hanya sebagai cache untuk render pertama; kunci dan daftar nilainya
  sama di `src/app/preferences-storage.ts` dan `public/theme-init.js`.
- `--tone-text` adalah warna teks tautan. Di mode gelap warnanya lebih terang dari `--primary`, karena
  `#524fdd` sebagai teks tidak lolos di atas latar gelap.

### Rasio kontras

Rasio token saat ini. Semuanya lolos ambangnya, kecuali yang diberi catatan.

| Pasangan | Terang | Gelap | Ambang |
|---|---|---|---|
| `--foreground` di atas `--background` | 19.80 | 18.97 | 4.5 |
| `--foreground` di atas `--card` | 18.48 | 17.50 | 4.5 |
| `--muted-foreground` di atas `--background` | 6.01 | 7.66 | 4.5 |
| `--muted-foreground` di atas `--card` | 5.61 | 7.07 | 4.5 |
| `--muted-foreground` di atas `--muted` | 5.27 | 5.86 | 4.5 |
| `--placeholder` di atas `--background` | 6.01 | 7.66 | 4.5 |
| `--tone-text` di atas `--background` | 5.96 | 8.42 | 4.5 |
| `--tone-text` di atas `--accent` | 5.23 | 6.44 | 4.5 |
| `--tone-text` di atas `--selected` | 4.94 | 6.82 | 4.5 |
| `--primary-foreground` di atas `--primary` | 5.96 | 5.96 | 4.5 |
| `--primary-foreground` di atas `--primary-hover` | 7.71 | 4.76 | 4.5 |
| `--sidebar-foreground` di atas `--sidebar` | 12.24 | 11.39 | 4.5 |
| `--sidebar-foreground` di atas `--sidebar-accent` | 10.88 | 9.62 | 4.5 |
| `--sidebar-active-foreground` di atas `--sidebar-active` | 19.80 | 18.97 | 4.5 |
| `--destructive` di atas `--background` | 6.57 | 7.27 | 4.5 |
| `--destructive-foreground` di atas `--destructive` | 6.57 | 7.27 | 4.5 |
| `--status-success` di atas `--status-success-bg` | 6.14 | 7.79 | 4.5 |
| `--status-warning` di atas `--status-warning-bg` | 5.72 | 7.27 | 4.5 |
| `--status-late` di atas `--status-late-bg` | 5.63 | 7.08 | 4.5 |
| `--info` di atas `--info-bg` | 5.58 | 7.67 | 4.5 |
| `--input` (border field) di atas `--background` | 3.36 | 4.00 | 3 |
| `--input` di atas `--card` | 3.14 | 3.69 | 3 |
| `--ring` di atas `--background` | 5.96 | 8.42 | 3 |
| `--ring` di atas `--sidebar` | 5.37 | 7.63 | 3 |
| `--chart-1` sampai `--chart-5` di atas `--card` | 3.10–5.57 | 6.47–8.03 | 3 |
| `--border` di atas `--background` | 1.28 | 1.42 | Tidak ada: dekoratif, bukan satu-satunya penanda field |

`--primary` tidak dipakai sebagai warna teks di mode gelap (3.32 di atas `--background`); pakai `--tone-text`.

### Perbaikan kontras

- Border field memakai `--input`, bukan `--border`, karena border itu satu-satunya penanda field.
- Focus ring memakai `--ring`, 2 px solid dengan `outline-offset: 2px`, tanpa transparansi.
- Placeholder memakai `--placeholder`, senilai `--muted-foreground`.
- Setiap kali token berubah, hitung ulang tabel di atas dengan
  [rumus di lampiran](review-checklist.md#lampiran-menghitung-ulang-kontras).

### Token shadcn

shadcn membaca token semantik dari CSS variable di `:root` dan `.dark`. Token tambahan dipetakan
dengan `@theme inline`.
[shadcn theming](https://ui.shadcn.com/docs/theming),
[Tailwind theme](https://tailwindcss.com/docs/theme) — V.

| Token shadcn | Nilai (terang / gelap) |
|---|---|
| `--background` | `#ffffff` / `#0a0a0a` |
| `--foreground` | `#0a0a0a` / `#fafafa` |
| `--card` | `#f7f7f7` / `#151515` |
| `--popover` | `#ffffff` / `#191919` |
| `--primary` | `#524fdd` / `#524fdd` |
| `--primary-hover` | `#443ec3` / `#5f62e9` |
| `--primary-foreground` | `#ffffff` / `#ffffff` |
| `--secondary`, `--muted`, `--accent` | `#f0f0f0` / `#262626` |
| `--muted-foreground`, `--placeholder` | `#636363` / `#a1a1a1` |
| `--border` | `#e3e3e3` / `#2c2c2c` (dekoratif) |
| `--input` | `#8c8c8c` / `#707070` |
| `--tone-text`, `--ring`, `--mark` | `#524fdd` / `#97a3fa` |
| `--selected` (baris terpilih) | `#e9e8fb` / `#1f2031` |
| `--raised` (kartu di atas `--card`) | `#ffffff` / `#1f1f1f` |
| `--sidebar` | `#f3f3f3` / `#171717` |
| `--sidebar-foreground` | `#2e2e2e` / `#cecece` |
| `--sidebar-active` | `#ffffff` / `#0a0a0a` |
| `--destructive` | `#be000d` / `#ff6e70` |
| `--radius` | `0.625rem` |

Aturan token tambahan:

- **Token status**: `--status-success`, `--status-warning`, `--status-late`, dan `--info`, masing-masing
  dengan pasangan `-bg`, ditambahkan dengan pola `--warning` di dokumentasi shadcn theming.
  Teks badge di atasnya wajib ≥ 4.5:1.
- **Mode**: mode gelap memakai kelas `.dark`. Tailwind 4 membutuhkan
  `@custom-variant dark (&:where(.dark, .dark *));`.
  [Tailwind dark mode](https://tailwindcss.com/docs/dark-mode) — V.
- **Warna baru**: warna hex baru tanpa token tidak diterima.

## Ikon status tugas

`src/shared/display/task-status-icons.ts` adalah satu-satunya set ikon status tugas. Pakai `TaskStatusIcon` atau
`taskStatusIcons`, bukan ikon lain.

| Status | Bentuk |
|---|---|
| Backlog | Lingkaran titik-titik |
| Belum dikerjakan | Lingkaran kosong |
| Sedang dikerjakan | Setengah penuh |
| Dalam review | Tiga perempat penuh |
| Terhambat | Tanda larangan |
| Selesai | Lingkaran penuh dengan centang |
| Ditolak | Silang |

- **Lakukan**: ikon yang sama di pilihan status, kepala kolom papan, **Pindahkan ke**, badge, sematan, pencarian,
  Kalender, dan Timeline. Warnanya mengikuti token status, dan nama status selalu tersedia sebagai teks.
- **Jangan**: ikon status lain di satu layar; ikon tanpa nama aksesibel.
- **Status**: Aturan proyek

## Grid dan breakpoint

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Breakpoint default Tailwind: `sm` 640, `md` 768, `lg` 1024, `xl` 1280. | Di bawah `md`: ponsel (kartu, satu kolom). Di bawah `lg`: rel dan panel berada di satu lembar di atas halaman. Mulai `lg`: rel 56 px selalu tampil dan panel terbuka pada awalnya ([Navigasi](navigation.md#shell-dan-navigasi-utama)). | [Tailwind responsive design](https://tailwindcss.com/docs/responsive-design) | V |
| Container query bawaan Tailwind 4 (`@container`, `@md:`). | Kartu KPI, panel dashboard, bar halaman, dan `ListReader` menyesuaikan diri dengan lebar wadahnya, bukan layar, karena panel bisa dibuka dan ditutup. | idem | V |
| Tidak ada scroll dua arah pada lebar 320 px, kecuali di dalam tabel dan papan task (kolom papan bergeser horizontal dengan scroll snap). | Uji di lebar 320 px. | WCAG 1.4.10 | V |
| `min-width: 0` pada anak flex atau grid yang berisi teks panjang. | Nama task, email, dan nama KPI memakai `min-w-0` + `truncate` atau `break-words`. | — | P |
| Panjang baris teks bacaan ±65 karakter (`max-w-[65ch]`). | Knowledge, deskripsi objective, visi dan misi. | — | P |
| Avatar `shrink-0`. | PIC dan daftar anggota. | — | P |
| PIC sebagai avatar bertumpuk: PIC utama dulu, paling banyak 3 avatar + "+n", nama lengkap di tooltip dan teks `sr-only`. | Baris dan kartu task, header task dan project, kartu papan (`PicAvatars`, `PicCell`). | — | V |

## Spacing

Satu peran memakai satu nilai.

| Peran | Nilai | Kelas | Contoh di production |
|---|---|---|---|
| Ikon ke teks, grup tombol ikon | 4 | `gap-1` | Aksi kartu papan. |
| Label ke kontrol | 6 | `gap-1.5` | Kolom cari di bar filter task. `FormField` masih 8 dari `components/ui/field.tsx`. |
| Kontrol dalam toolbar | 8 | `gap-2` | Tombol aksi di header dan toolbar. |
| Jarak antar **kartu daftar** dan stack di dalamnya | 8 | `gap-2` | Kartu ponsel `DataTable`, kartu papan. |
| Padding **kartu daftar** | 12 | `p-3` | Kartu ponsel `DataTable` (`renderCard`), kartu papan. |
| Jarak antar **kartu konten** dan stack di dalamnya | 12 | `gap-3` | Stat tile dashboard, ringkasan task di review. |
| Judul section ke isi | 12 | `gap-3` | `DetailSection`, section dashboard. |
| Padding **kartu konten**, dialog, sheet, tepi ponsel | 16 | `p-4` | `DetailSection card`, `OverlayBody`. |
| Inset teks horizontal dalam bingkai | 16 | `framedTableClass` (`ps-4` / `pe-4`) | Sel pertama dan terakhir `DataTable` dan tabel berbingkai lain. |
| Toolbar atau filter ke isi | 16 | `gap-4` | Halaman daftar, tab divisi, papan task. |
| Jarak antar field form | 20 | `gap-5` | `OverlayBody`, `formColumnClass`. |
| Jarak antar section halaman | 24 | `gap-6` | Halaman detail, dashboard, isi bidang baca. |
| Bar halaman ke isi, dan tepi halaman | 16 di semua lebar layar | `px-4 pt-4` | `PageFrame`; lihat [Satu susunan halaman](navigation-pages-and-settings.md#satu-susunan-halaman). |

Aturan:

1. **Section diatur parent.** Jarak antar section berasal dari `gap-6` di container. Section anak
   tidak memakai `mb-*`/`mt-*` untuk ritme, dan tidak ada margin negatif untuk mengoreksi jarak
   (mis. `-mt-2`). — Aturan proyek
2. **Dalam lebih rapat dari luar.** Stack di dalam kartu dan jarak antar kartu lebih kecil dari
   padding kartu: kartu daftar 8 < 12, kartu konten 12 < 16. — Aturan proyek
3. **Hanya dua jenis kartu.** Kartu daftar (item berulang): `p-3`, stack `gap-2`, jarak antar
   kartu `gap-2`. Kartu konten (panel, ringkasan, stat): `p-4`, stack `gap-3`, jarak antar kartu
   `gap-3`. — Aturan proyek
4. **Satu inset teks dalam bingkai: 16.** Sel pertama dan terakhir tabel berbingkai, baris daftar
   berbingkai, dan kartu konten memakai inset 16, sehingga teks sejajar antar layar. Tabel memakai
   `framedTableClass` dari `shared/data-table/framed-table.ts`; `components/ui/table.tsx` tidak
   diubah. — Aturan proyek
5. **Ritme halaman tetap.** Header ke isi 24/32, section 24, toolbar ke isi 16, judul ke isi 12,
   field 20. Nilai 20 dan 40 tidak dipakai di level halaman. — Aturan proyek

Pengecualian yang dipertahankan:

- `SettingsFrame`: padding 16, lalu 24 mulai `md`, dengan jarak 24 antar frame.
- Kolom papan task: padding kolom 8 dan jarak antar kolom 12.

**Cek**: ukur jarak dengan DevTools (Computed › box model) di 360 dan 1280 px. Jarak antar section
yang bukan 24, kartu ponsel yang bukan `p-3`, atau field form yang bukan 20 adalah temuan Rendah.

## Panjang teks dua bahasa

Label Indonesia sering lebih panjang dari padanan Inggrisnya, mis. "Ditugaskan ke saya" (18 karakter)
dan "Assigned to me" (14), atau "Antrean review" (14) dan "Review queue" (12). Aturannya:

- Label pendek (tombol, tab, item navigasi, header kolom) diberi ruang +50% dari panjang bahasa
  Inggris.
- Tombol dan tab tidak berlebar tetap. Teks boleh membungkus ke baris kedua.
- Label di panel satu baris dan tidak disingkat. Nama record yang panjang dipotong, dengan nama
  lengkap di `title`.
- Setiap layar diperiksa dalam dua bahasa.

Dasar: W3C mengutip pedoman IBM bahwa string Inggris sampai 10 karakter memanjang 200–300% saat
diterjemahkan ke bahasa Eropa, dan string di atas 70 karakter memanjang sekitar 130%. Data itu
bukan untuk bahasa Indonesia; satu sumber non-formal menyebut teks Indonesia ±20% lebih panjang.
[W3C text size in translation](https://www.w3.org/International/articles/article-text-size),
[LocalizeDirect](https://localizedirect.com/posts/indonesian-game-localization) — S.

## Font dan angka

Teks, judul, dan angka memakai **Inter** (variable, wght 100–900). Inter punya `tnum`, jadi `tabular-nums`
berlaku untuk semua angka.

Aturan:

- Semua angka yang berubah atau disejajarkan memakai `tabular-nums` (utilitas `font-numeric`): timer, persen,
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
- Judul memakai `tracking-[-0.02em]`. Tracking -0.045em sampai -0.065em hanya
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
| Shift dalam 500 ms setelah input pengguna tidak dihitung, kecuali shift itu terjadi tanpa input (data datang sendiri). | Contoh saat timer ditampilkan: timer yang muncul karena user menekan Start aman. Timer yang muncul karena `GET /me/time-entries/active` selesai tidak aman. | [web.dev optimize CLS](https://web.dev/articles/optimize-cls) | V |
| Cadangkan ruang untuk konten yang datang belakangan (`min-height`, `aspect-ratio`). | Badge jumlah review punya `min-w`. Kelompok **Disematkan** dan **Proyek** di panel tampil sekaligus setelah datanya terjawab atau gagal. Bagian Lampiran di Detail task mencadangkan ruang menurut jumlah lampiran. Bila timer ditampilkan lagi ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara)), tempatnya di bagian bawah rel agar tidak menggeser area konten. | idem | V |
| Skeleton berukuran sama dengan konten akhir. | Baris skeleton tabel setinggi baris asli, sebanyak ukuran halaman (maks 10 yang terlihat). Skeleton kartu setinggi kartu. | — | P |
| Gambar dan avatar diberi `width` dan `height`. | Avatar user. | idem | V |
| Animasi memakai `transform`/`opacity`, bukan `top`/`left`/`height`. | Lihat [Gerak dan animasi](interaction-and-motion.md#gerak-dan-animasi). | idem | V |
| `scrollbar-gutter: stable` pada kontainer scroll utama. | Mencegah konten bergeser saat scrollbar klasik (Windows, macOS "selalu tampil") muncul. Tidak berpengaruh pada scrollbar overlay. Baseline 2024: Chrome 94, Firefox 97, Safari 18.2. | [MDN scrollbar-gutter](https://developer.mozilla.org/en-US/docs/Web/CSS/scrollbar-gutter) | V |
| Angka yang berubah memakai `tabular-nums`. | Timer dan persen (lihat [Font dan angka](#font-dan-angka)). | [Tailwind font-variant-numeric](https://tailwindcss.com/docs/font-variant-numeric) | V |
| Data lama tetap tampil saat ganti halaman atau filter. | `placeholderData: keepPreviousData` (lihat [Status tabel](data-tables.md#status-tabel)). | [TanStack Query paginated queries](https://tanstack.com/query/v5/docs/framework/react/guides/paginated-queries) | V |
| Tema dan bahasa dipasang sebelum render. | `public/theme-init.js` adalah script pertama di `<head>`: membaca preferensi, lalu memasang `.dark` dan `lang` sehingga tidak ada flash tema. Script eksternal ini tidak butuh hash CSP. Memasang kelas di `useEffect`, seperti contoh shadcn untuk Vite, terlambat satu render. | [Tailwind dark mode](https://tailwindcss.com/docs/dark-mode), [shadcn dark mode Vite](https://ui.shadcn.com/docs/dark-mode/vite) | V |
| Plural memakai ICU atau `Intl.PluralRules`, bukan `+ "s"`. | Lihat [Bahasa, tanggal, dan angka](ui-writing.md#bahasa-tanggal-dan-angka). | — | P + V |
