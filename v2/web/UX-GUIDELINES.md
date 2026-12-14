# Pedoman UI/UX — Palemo v2 Web

Status: draf terverifikasi, 2026-12-11. Berlaku untuk semua layar `v2/web`.
Dasar keputusan: `v2/web/PLAN.md` (W1–W14, D1–D2), `v2/api/PLAN.md` (§2a, §2b, §3),
`specs/05-security-performance-standards.md` §3.2.

## 0. Ringkasan

- **Ukuran target sentuh:** minimal 24×24 CSS px. Itu syarat wajib WCAG 2.2 (2.5.8, AA). Target
  utama di ponsel dibuat 44×44 px, sesuai default Apple dan SC 2.5.5 (AAA).
- **Navigasi:** ponsel memakai bottom nav berisi 3–5 tujuan per role. Mulai `md` (768 px) dipakai
  shadcn `Sidebar`. Timer aktif selalu terlihat di shell.
- **Warna lama tetap dipakai** dengan perbaikan kecil. Ada 11 pasangan warna yang gagal AA
  (lihat §3): teks abu-abu sekunder, label kecil di sidebar, focus ring, border input, preset
  gradient, logika tema custom, dan beberapa warna mode gelap.
- **Angka harus rata.** DM Sans (font isi teks lama) versi Google Fonts tidak punya fitur `tnum`,
  sehingga `tabular-nums` tidak berpengaruh. Manrope punya fitur itu. Angka, timer, dan tabel
  memakai Manrope (§4.3).
- **Mencegah layout shift:** ruang untuk konten dicadangkan, ukuran skeleton sama dengan konten,
  dan font fallback disesuaikan metriknya. Saat ganti halaman, data lama tetap tampil
  (`placeholderData: keepPreviousData`).
- **Form:** label di atas field, satu kolom, error di dekat field, dan error API `errors[].field`
  dipetakan ke field. Tempat form dipilih dengan aturan di §8.2.
- **Tabel:** memakai `<table>` asli dan tombol Sebelumnya/Berikutnya dengan cursor di URL. Di
  ponsel tabel menjadi kartu (§9).
- **Arsitektur informasi:** satu tujuan per halaman, pengaturan terpisah dari daftar, pengaturan
  pribadi terpisah dari organisasi, navigasi dangkal, dan tab hanya untuk satu objek (§16). Dasar:
  [`research/ia-and-ui-writing.md`](research/ia-and-ui-writing.md).
- **Penulisan UI:** label + nilai, aturan sistem di popover/bantuan, presisi sesuai keputusan,
  glosarium satu istilah, dan nada netral (§17). Dasar:
  [`research/ia-and-ui-writing.md`](research/ia-and-ui-writing.md).
- **Field dan picker (K-UX16, keputusan pemilik 2026-12-12):** semua field seragam, tanpa picker
  bawaan browser (`Select`, `Combobox`, `Calendar` dalam `Popover`/`Drawer`), satu skala radius dari
  tema, dan penjaga ESLint; tanggal bisa diketik, zona waktu organisasi, Calendar di-lazy-load
  (§8.6).
- **Halaman detail:** satu kerangka `DetailPage` (header dengan satu aksi utama, ≤ 5 fakta kunci,
  isi utama + panel samping yang dilipat di ponsel), bagian sebelum tab, edit sesuai ukuran, konflik
  412 terlihat, data terkait dibatasi, dan aksi dari `permissions` (§18).
- Tidak ada tes otomatis. Setiap layar dicek manual di URL preview dengan checklist §12.

Status di setiap aturan:
- **V**: dicek di sumber primer pada 2026-12-11.
- **S**: sebagian terverifikasi, atau sumbernya bukan sumber primer.
- **B**: belum terverifikasi.
- **P**: panduan praktisi, bukan standar (Emil Kowalski, `github.com/emilkowalski/skills`, MIT,
  dibaca 2026-12-11).

## 1. Prinsip

1. **Journey dulu.** Setiap role membuka aplikasi langsung di layar yang menjawab "apa yang harus
   saya kerjakan sekarang" (§5).
2. **Ponsel dulu, lalu diperluas.** Aturan di sini ditulis untuk lebar 360 px. Kelas Tailwind
   tanpa prefix berlaku di semua ukuran, dan `md:` berlaku mulai 768 px ke atas.
   [Tailwind responsive](https://tailwindcss.com/docs/responsive-design) — V.
3. **Status sistem selalu terlihat** (heuristik NN/g #1). Setiap aksi mendapat umpan balik dalam
   100 ms. Aksi yang lebih dari 300 ms menampilkan status pending (spec 05 §3.2).
   [NN/g 10 heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/),
   [NN/g response times](https://www.nngroup.com/articles/response-times-3-important-limits/) — V.
4. **Warna tidak pernah menjadi satu-satunya sinyal** (WCAG 1.4.1, A). Status selalu punya teks dan
   ikon.
5. **Tidak ada lompatan tata letak.** Ruang untuk konten dicadangkan sebelum datanya datang.
6. **Keyboard dan pembaca layar setara dengan mouse.** Otorisasi tetap di server, jadi
   menyembunyikan tombol hanya soal tampilan.
7. **Pakai token, bukan nilai lepas.** Tidak ada hex mentah atau spacing satu kali di luar token.
   Satu view paling banyak punya satu tombol primary. — P

## 2. Fondasi aksesibilitas (WCAG 2.2 AA)

Target kepatuhan: **WCAG 2.2 level AA**. WCAG 2.2 adalah W3C Recommendation tertanggal 12 Desember
2024 ([TR/WCAG22](https://www.w3.org/TR/WCAG22/)). Semua kriteria di tabel ini dicek 2026-12-11.

| SC | Level | Isi singkat | Penerapan di Palemo |
|---|---|---|---|
| 1.3.1 Info and Relationships | A | Struktur visual juga tersedia secara programatik | Tabel memakai `<table>` dengan `th scope`. Form memakai `label for` dan `fieldset`/`legend` (shadcn `FieldSet`) |
| 1.4.1 Use of Color | A | Warna bukan satu-satunya penanda | Badge risiko berisi ikon dan teks. Error berisi ikon dan teks. Link di paragraf diberi garis bawah |
| 1.4.3 Contrast (Minimum) | AA | Teks 4.5:1. Teks besar (≥ 24 px, atau ≥ 18.5 px bold) cukup 3:1. **Teks placeholder ikut aturan ini** | Lihat §3 |
| 1.4.4 Resize Text | AA | Teks bisa diperbesar 200% | Ukuran memakai `rem`. Viewport tidak boleh memakai `user-scalable=no` |
| 1.4.10 Reflow | AA | Pada lebar 320 px tidak perlu scroll dua arah. Tabel data dikecualikan, tetapi heading, filter, dan pagination di sekitarnya tidak | Shell, form, dan filter harus muat di 320 px. Tabel boleh scroll horizontal di dalam wadahnya sendiri |
| 1.4.11 Non-text Contrast | AA | Komponen UI dan grafik 3:1 terhadap warna di sebelahnya. Border input yang menjadi satu-satunya penanda field wajib 3:1. Indikator fokus wajib kontras. Komponen nonaktif dikecualikan. Tombol yang berteks tidak butuh kontras batas | Lihat §3 untuk border input dan focus ring |
| 1.4.12 Text Spacing | AA | Tidak ada konten hilang bila line-height 1.5, jarak paragraf 2×, letter-spacing 0.12em, word-spacing 0.16em | Tinggi kontainer teks tidak dipatok (`h-*`). Gunakan `min-h-*` |
| 1.4.13 Content on Hover or Focus | AA | Konten yang muncul saat hover bisa ditutup, bisa di-hover, dan tetap tampil | Tooltip shadcn/Base UI. Info penting tidak ditaruh di tooltip (§6.5) |
| 2.1.1 Keyboard | A | Semua fungsi bisa dipakai lewat keyboard | Termasuk timer, checklist, dan editor bobot |
| 2.4.3 Focus Order | A | Urutan fokus menjaga makna | Urutan DOM sama dengan urutan visual. Tidak memakai `tabindex` > 0 |
| 2.4.7 Focus Visible | AA | Indikator fokus terlihat | Ring 2 px solid (§3) |
| 2.4.11 Focus Not Obscured (Minimum) | AA | Elemen yang fokus tidak tertutup penuh oleh konten buatan kita (header/footer sticky, banner) | `scroll-padding-top` dan `scroll-padding-bottom` setinggi header, bottom nav, dan bar timer |
| 2.4.13 Focus Appearance | AAA | Luas dan kontras indikator fokus | Tidak wajib. Ring 2 px solid tone-text kemungkinan sudah memenuhi |
| 2.5.5 Target Size (Enhanced) | AAA | 44×44 CSS px | Target utama di ponsel (§6.1) |
| 2.5.7 Dragging Movements | AA | Fungsi yang memakai drag harus punya alternatif tanpa drag | Urutan task (`position`) punya tombol naik/turun atau menu "Pindahkan" |
| 2.5.8 Target Size (Minimum) | AA | 24×24 CSS px, dengan pengecualian spacing, ekuivalen, inline, dan user agent | Batas bawah semua target |
| 3.2.2 On Input | A | Mengubah nilai tidak langsung mengubah konteks tanpa pemberitahuan | Select filter mengubah URL dan isi daftar, tetapi tidak berpindah halaman |
| 3.2.6 Consistent Help | A | Bantuan selalu di tempat yang sama | Bantuan atau kontak ada di menu "Lainnya" atau footer sidebar di semua halaman |
| 3.3.1 Error Identification | A | Field yang salah disebut dan errornya dijelaskan dengan teks | §8.4 |
| 3.3.2 Labels or Instructions | A | Ada label atau instruksi | Label selalu terlihat. Placeholder tidak menggantikan label |
| 3.3.3 Error Suggestion | AA | Beri saran perbaikan bila diketahui | Contoh: "Total bobot 90%. Tambahkan 10% lagi." |
| 3.3.4 Error Prevention (Legal, Financial, Data) | AA | Pengiriman yang mengubah data bisa dibatalkan, dicek, atau dikonfirmasi | Keputusan review dan hapus data (§7.4) |
| 3.3.7 Redundant Entry | A | Data yang sudah diisi tidak diminta ulang | Form bertahap membawa nilai sebelumnya. Divisi default diambil dari `/me` |
| 3.3.8 Accessible Authentication (Minimum) | AA | Login tanpa tes kognitif | Login dev dan Ecopa: izinkan paste dan password manager (`autocomplete`) |
| 4.1.3 Status Messages | AA | Pesan status bisa dibaca pembaca layar tanpa memindah fokus | Toast, "Tersimpan", dan "12 hasil" memakai `role="status"`. Error setelah submit memakai `role="alert"`. **Jangan** memakai `alert`/`assertive` untuk info yang tidak mendesak |
| 2.3.3 Animation from Interactions | **AAA** | Animasi gerak bisa dimatikan | Tidak wajib secara AA, tetapi tetap dipakai: `prefers-reduced-motion` (teknik C39) (§11) |

Sumber Understanding:
[target-size-minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html),
[non-text-contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html),
[contrast-minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html),
[focus-not-obscured-minimum](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html),
[reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html),
[text-spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html),
[animation-from-interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html),
[use-of-color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html),
[status-messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html),
[error-identification](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html).
Semua V.

**Apa yang sudah ditangani shadcn/Base UI:**
- Dialog: fokus terkunci di dalam dialog, Esc menutup dialog, fokus kembali ke pemicu, dan scroll
  halaman dikunci. Saat dibuka lewat sentuhan, fokus awal jatuh ke popup agar keyboard virtual
  tidak muncul.
- Drawer: perilakunya sama dengan Dialog.
- Toast: diumumkan ke pembaca layar, dan F6 memindah fokus ke area toast.

**Yang tetap menjadi tanggung jawab kita:**
- kontras warna;
- ukuran target;
- label dan teks;
- urutan fokus antarhalaman;
- status di tabel (`aria-sort`, `caption`);
- live region di luar toast.

Sumber: [Base UI Dialog](https://base-ui.com/react/components/dialog),
[Base UI Drawer](https://base-ui.com/react/components/drawer),
[Base UI Toast](https://base-ui.com/react/components/toast) — V.

## 3. Warna: kontras preset tone lama dan perbaikannya

Sumber nilai: `web/src/styles.css`:
- `.app-shell` dan `[data-theme-tone=…]`;
- `[data-ui-mode="dark"]`;
- warna teks yang paling sering dipakai di `web/src/*.css`.

Logika tema custom ada di `web/src/App.tsx` baris 541–553.

Rasio dihitung dengan rumus luminans relatif WCAG (skrip Python). Untuk preset gradient, angka
yang dipakai adalah **stop terburuk**, karena teks bisa berada di atas bagian mana pun. Ambang:
- teks normal 4.5:1;
- teks besar dan komponen UI 3:1.

### 3.1 Mode terang per preset

Konteks warna:
- Latar halaman `#f3f5f1`, panel `#fff`.
- Teks nav sidebar tetap `#8fa99a` untuk semua preset (tidak ikut tone).
- Label `em` nav `#527160` (0.59rem).
- Submenu `#779181` (0.67rem).
- Footer sidebar `#799887`.
- Ikon nav `#789486`.
- Item aktif `#effbf3` di atas sidebar + overlay putih 7%.

Nilai berikut sama untuk semua 8 preset dan semuanya lolos:

| Pasangan | Rentang rasio |
|---|---|
| `--tone-text` di atas putih | 5.95–8.30 |
| `--tone-text` di atas latar halaman | 5.42–7.56 |
| `--tone-text` di atas `--tone-soft` | 4.88–6.80 |

Bagian yang berbeda per preset:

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
| **Abu-abu sekunder** `#718078`, `#7b8880`, `#7d8b82`, `#829087`, `#849087`, `#87938b`, `#89958d`, `#8b968f`, di atas putih atau latar halaman | **2.79–4.15** | **✗ gagal** (dipakai puluhan kali) |
| Eyebrow default `#40805f` di atas latar halaman | **4.28** | ✗ (di atas putih 4.70) |
| Placeholder `#9aa59e` di atas putih | **2.55** | ✗ |
| Border input `#d7e0d9` di atas putih | **1.35** | ✗ bila border satu-satunya penanda field |
| Border panel `#dfe5df` | 1.28 | boleh, karena dekoratif dan bukan komponen UI |

### 3.2 Mode gelap lama

Konteks: mode gelap lama mengganti **semua preset** dengan abu-abu yang sama.

| Pasangan | Rasio | Hasil |
|---|---|---|
| Teks `#e5ebe7` di atas `#111713` | 15.03 | lolos |
| Teks panel di atas `#1b221d` | 13.40 | lolos |
| tone-text `#c3cbc6` di atas panel | 9.80 | lolos |
| on-primary di atas primary `#343a36` | 10.51 | lolos |
| tone-text di atas soft `#292f2b` | 8.26 | lolos |
| Nav di atas sidebar `#0d110f` | 7.53 | lolos |
| Empty state `#89968e` di atas panel | 5.27 | lolos |
| Nav `em` `#527160` di atas sidebar | **3.52** | ✗ |
| Placeholder `#748178` di atas input `#252e28` | **3.44** | ✗ |
| Border input `#383e3a` di atas input/panel | **1.28 / 1.48** | ✗ |
| Border fokus `#59635d` di atas panel | **2.60** | ✗ |
| Tombol primary `#343a36` di atas panel | 1.40 | lolos WCAG karena tombol berteks, tetapi **penekanan tombol primary dan identitas tone hilang** |

### 3.3 Perbaikan minimal (gaya tetap, hanya kecerahan yang diubah)

Setiap nilai pengganti dihitung dengan menggeser lightness HSL. Hue dan saturasi tidak diubah.
Perubahan dihentikan tepat ketika ambang tercapai.

| # | Masalah | Ganti dengan | Hasil |
|---|---|---|---|
| F1 | Keluarga abu-abu sekunder (8 nilai) | Satu token `--muted-foreground: #5f6b63` | ≥ 4.55 di atas putih, latar halaman, dan semua 8 `--tone-soft` (5.57 di atas putih) |
| F2 | Eyebrow default `#40805f` | Pakai `--tone-text` (seperti override preset), atau `#3e7c5c` | 4.51 di atas latar halaman |
| F3 | Placeholder terang | `#6c7a71` | 4.51 |
| F4 | Border input terang | `--input: #76957d`. Alternatif yang lebih mirip gaya lama: border keliling tetap terang, tetapi **border bawah** `#76957d` (Understanding 1.4.11 Fig. 31 menerima border bawah) | 3.0 di atas putih dan latar halaman |
| F5 | Nav `em` (5 preset solid) | `#7a9f8b` | ≥ 4.53 di semua sidebar solid |
| F6 | Submenu sidebar | `#859c8e` | ≥ 4.52 |
| F7 | Footer sidebar | `#7f9d8d` | ≥ 4.50 |
| F8 | Focus ring 38% | `--ring: var(--tone-text)` 2 px solid, `outline-offset: 2px` | ≥ 5.4 di atas putih dan latar halaman, ≥ 4.88 di atas soft |
| F9 | Tombol primary gradient | gradient_ocean: stop `#408bc0` → `#397cac`. gradient_sunset: `#bf5c55` → `#bd5750`, `#d18a3d` → `#a56927`. Atau pakai gradient hanya untuk brand mark dan sidebar, dengan tombol solid stop pertama | Teks putih ≥ 4.5 di setiap stop |
| F10 | Sidebar gradient | Teks nav memakai putih: aktif 100%, tidak aktif ≥ 90% alpha. Ikon putih ≥ 90%. Stop akhir gradient_sunset `#a96835` → `#9b5f31` | ≥ 4.56 di setiap stop |
| F11 | Tema custom (`App.tsx`) | Ada dua bug. (a) Ambang luminans 0.43 salah: titik silang antara putih dan `#172019` ada di L ≈ 0.207, sehingga warna dengan L 0.21–0.43 mendapat teks putih dengan rasio hanya 2.2–4.1. (b) Luminans stop dirata-rata, sehingga stop terburuk tersembunyi. Perbaikan: hitung rasio kedua kandidat terhadap **stop terburuk**, pilih yang lebih tinggi, dan **tolak simpan** bila < 4.5. `--tone-text` custom juga wajib ≥ 4.5 di atas putih dan `--tone-soft` | Validasi di web dan API |
| D1 | Placeholder gelap | `#8a968e` | ≥ 4.55 |
| D2 | Border input gelap | `#6c7770` | ≥ 3.0 di atas `#252e28`, `#1b221d`, `#111713` |
| D3 | Nav `em` gelap | `#608470` | 4.56 |
| D4 | Fokus gelap | `--ring`: tone-text versi gelap (baris berikut) | ≥ 4.5 |
| D5 | Tone hilang di mode gelap | Usulan: setiap preset punya varian gelap dengan hue sama, lihat tabel di bawah. Keputusan di §13 | — |

Usulan varian gelap per preset:
- **`--primary` gelap** dipasangkan dengan `--primary-foreground: #111713`.
- **`--tone-text` gelap** dipakai di atas panel `#1b221d` dan latar `#111713`.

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

Nilai ini adalah batas minimum. Saat W1 boleh dibuat lebih terang, tetapi tidak boleh lebih
gelap.

### 3.4 Pemetaan ke token shadcn (Tailwind 4)

shadcn membaca token semantik dari CSS variables di `:root` dan `.dark`. Token tambahan dipetakan
dengan `@theme inline`.
[shadcn theming](https://ui.shadcn.com/docs/theming),
[Tailwind theme](https://tailwindcss.com/docs/theme) — V.

| Token shadcn | Sumber lama |
|---|---|
| `--background` | `#f3f5f1` / `#111713` |
| `--card` | `#fff` / `#1b221d` |
| `--foreground` | `#18211c` / `#e5ebe7` |
| `--primary` | `--tone-primary` (warna solid) |
| `--primary-foreground` | `--tone-on-primary` |
| `--accent` | `--tone-soft` |
| `--accent-foreground` | `--tone-text` |
| `--muted-foreground` | F1 / gelap `#89968e` |
| `--border` | `#dfe5df` / `#383e3a` (dekoratif) |
| `--input` | F4 / D2 |
| `--ring` | F8 / D4 |
| `--sidebar` | `--tone-sidebar` |
| `--sidebar-foreground` | F5–F7, F10 |
| `--destructive` | `#a13b3b` |

Aturan tambahan:
- **Token status baru**: `--status-on-track`, `--status-at-risk`, `--status-late`, masing-masing
  dengan `-foreground`. Ditambahkan lewat pola `--warning` di dokumentasi shadcn theming. Kontras
  setiap pasangan diukur saat W1 (≥ 4.5 untuk teks badge).
- Gradient tidak bisa menjadi nilai `--primary` untuk `bg-primary`, karena `background-color`
  tidak menerima gradient. Karena itu sediakan token terpisah `--primary-gradient`, dipakai lewat
  `bg-(image:--primary-gradient)` hanya di brand mark dan sidebar. — B (sintaks arbitrary value
  Tailwind 4 dicek saat W1)
- Preset dipilih lewat atribut `data-tone` di `<html>`. Mode gelap memakai kelas `.dark`. Tailwind 4
  butuh `@custom-variant dark (&:where(.dark, .dark *));`.
  [Tailwind dark mode](https://tailwindcss.com/docs/dark-mode) — V.

## 4. Tata letak, tipografi, dan layout shift

### 4.1 Grid dan breakpoint

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Breakpoint default Tailwind: `sm` 640, `md` 768, `lg` 1024, `xl` 1280 | `< md`: ponsel (bottom nav, kartu). `md`–`lg`: sidebar ikon (`collapsible="icon"`). `≥ lg`: sidebar penuh 248 px seperti aplikasi lama | [Tailwind responsive](https://tailwindcss.com/docs/responsive-design) | V |
| Container query bawaan Tailwind 4 (`@container`, `@md:`) | Kartu KPI dan panel dashboard menyesuaikan diri dengan lebar wadahnya, bukan layar | idem | V |
| Tidak ada scroll dua arah pada lebar 320 px, kecuali di dalam tabel | Uji di lebar 320 (§12) | WCAG 1.4.10 | V |
| `min-width: 0` pada anak flex/grid yang berisi teks panjang | Nama task, email, dan nama KPI memakai `min-w-0` + `truncate` atau `break-words` | — | P |
| Panjang baris teks bacaan ±65 karakter (`max-w-[65ch]`) | Knowledge, deskripsi objective, visi/misi | — | P |
| Avatar `shrink-0` | Daftar user dan assignee | — | P |

### 4.2 Teks Indonesia vs Inggris

- **Bukti:**
  - W3C i18n mengutip pedoman IBM: string Inggris sampai 10 karakter memanjang 200–300% saat
    diterjemahkan ke bahasa Eropa, dan string > 70 karakter memanjang sekitar 130%. Data itu
    **bukan** untuk bahasa Indonesia.
  - Satu sumber non-formal (LocalizeDirect, lokalisasi game) menyebut teks Indonesia ±20% lebih
    panjang.
  - Status: **S**.
- **Aturan praktis:**
  - Label pendek (tombol, tab, item nav, header kolom) diberi ruang **+50%** dari panjang
    bahasa Inggris.
  - Tidak ada lebar tetap pada tombol dan tab. Teks boleh membungkus ke baris kedua.
  - Item bottom nav boleh berlabel dua baris kecil dan tidak boleh disingkat.
  - Contoh: "Pekerjaan saya" (14) vs "My work" (7), "Antrean review" (14) vs "Reviews" (7).
- Setiap layar dicek dalam dua bahasa (§12).

Sumber: [W3C Text size in translation](https://www.w3.org/International/articles/article-text-size),
[LocalizeDirect](https://localizedirect.com/posts/indonesian-game-localization).

### 4.3 Font

- **Temuan:**
  - Aplikasi lama memakai **DM Sans** untuk isi teks dan **Manrope 600/700** untuk judul. Keduanya
    di-`@import` dari Google Fonts, termasuk italic DM Sans.
  - Saat diperiksa dengan fontTools pada 2026-12-11, Manrope (variable, wght 200–800) punya fitur
    `tnum` dan `pnum`.
  - DM Sans versi Google Fonts **tidak punya `tnum`**, dan angkanya proporsional (lebar "1" 312
    unit, "0" 684 unit). Akibatnya `tabular-nums` **tidak berpengaruh** pada DM Sans: timer
    "bergetar" dan kolom angka tidak rata.
- **Aturan:**
  - Semua angka yang berubah atau disejajarkan memakai Manrope + `tabular-nums`: timer, persen,
    target/aktual KPI, bobot, kolom angka, dan durasi. Ini termasuk bila isi teks tetap DM Sans.
    Keputusan font isi teks ada di §13.
  - Font di-**self-host** dalam WOFF2 variable (latin subset), tanpa `@import` Google Fonts.
    Alasannya: CSP ketat (W0), satu origin, dan WOFF2 sekitar 30% lebih kecil dari WOFF.
  - File font utama di-`preload`.
  - `font-display: optional` dipakai bersama fallback yang metriknya disesuaikan
    (`size-adjust`, `ascent-override`, `descent-override`, `line-gap-override`), dihasilkan dengan
    **fontaine** dari font aslinya.
  - Dukungan browser: `size-adjust` didukung Chrome 92, Firefox 92, dan Safari 17.
    `ascent-override` **belum didukung Safari** (MDN: limited availability). Di iOS, penyesuaian
    tinggi baris dari override tidak berlaku, dan `optional` yang mencegah swap.
  - Judul memakai `tracking-[-0.02em]` (aplikasi lama memakai -0.045em sampai -0.065em untuk
    judul sangat besar; nilai itu dipertahankan hanya di ukuran display). — P
- **Sumber:**
  - [web.dev font best practices](https://web.dev/articles/font-best-practices) — V
  - [web.dev optimize CLS](https://web.dev/articles/optimize-cls) — V
  - [Chrome font fallbacks](https://developer.chrome.com/blog/font-fallbacks) — V
  - [MDN font-display](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/font-display) — V
  - [MDN ascent-override](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/ascent-override) — V
  - [MDN browser-compat-data](https://github.com/mdn/browser-compat-data) — V
  - [Tailwind font-variant-numeric](https://tailwindcss.com/docs/font-variant-numeric) — V

### 4.4 Layout shift (target CLS ≤ 0.1 di p75)

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| CLS baik ≤ 0.1, buruk > 0.25. Diukur di p75, dipisah mobile dan desktop. Nilai yang dipakai adalah session window terbesar (jeda < 1 s, maks 5 s). Halaman yang lama terbuka terus terakumulasi | SPA kita termasuk halaman yang lama terbuka, sehingga shift saat pindah route juga dihitung | [web.dev CLS](https://web.dev/articles/cls), [vitals](https://web.dev/articles/vitals) | V |
| Shift dalam 500 ms setelah input pengguna tidak dihitung, kecuali shift itu terjadi tanpa input (data datang sendiri) | Bar timer yang muncul karena user menekan Start aman. Bar timer yang muncul karena `GET /me/time-entries/active` selesai **tidak aman** | [optimize-cls](https://web.dev/articles/optimize-cls) | V |
| Cadangkan ruang untuk konten yang datang belakangan (`min-height`, `aspect-ratio`) | Slot timer di header desktop punya lebar tetap. Bar timer di ponsel berupa overlay `fixed` di atas bottom nav, dan `main` diberi `padding-bottom` tetap setinggi bar plus nav. Badge jumlah review punya `min-w` | idem | V |
| Skeleton berukuran sama dengan konten akhir | Baris skeleton tabel setinggi baris asli dan berjumlah sama dengan ukuran halaman (maks 10 yang terlihat). Skeleton kartu setinggi kartu | — | P |
| Gambar dan avatar diberi `width`/`height` | Avatar user | [optimize-cls](https://web.dev/articles/optimize-cls) | V |
| Animasi memakai `transform`/`opacity`, bukan `top`/`left`/`height` | §11 | idem | V |
| `scrollbar-gutter: stable` pada kontainer scroll utama | Mencegah konten bergeser saat scrollbar klasik (Windows) muncul. Tidak berpengaruh pada scrollbar overlay (macOS default, ponsel). Baseline 2024: Chrome 94, Firefox 97, Safari 18.2 | [MDN scrollbar-gutter](https://developer.mozilla.org/en-US/docs/Web/CSS/scrollbar-gutter) | V |
| Angka yang berubah memakai `tabular-nums` (§4.3) | Timer dan persen | [Tailwind](https://tailwindcss.com/docs/font-variant-numeric) | V |
| Data lama tetap tampil saat ganti halaman atau filter | `placeholderData: keepPreviousData` (§9.5) | [TanStack Query paginated](https://tanstack.com/query/v5/docs/framework/react/guides/paginated-queries) | V |
| Tema dipasang sebelum render | Script inline kecil di `<head>` membaca preferensi lalu memasang `.dark` dan `data-tone`, sehingga tidak ada flash tema. Contoh shadcn untuk Vite memasang kelas di `useEffect`, yang **terlambat** satu render. CSP ketat butuh hash `sha256` untuk script ini | [Tailwind dark mode](https://tailwindcss.com/docs/dark-mode), [shadcn dark mode Vite](https://ui.shadcn.com/docs/dark-mode/vite) | V |
| Plural memakai ICU/`Intl.PluralRules`, bukan `+ "s"` | §10 | — | P + V |

## 5. Shell dan navigasi per role

### 5.1 Halaman awal per role

| Role | Halaman awal | Alasan |
|---|---|---|
| staff | **Pekerjaan saya** (`/my-work?due=today`) | J-S1 |
| supervisor | **Divisi saya**. Kartu "Menunggu review (n)" ditaruh paling atas dan link ke antrean (usulan, keputusan di §13) | J-V0b/J-V4 untuk progres divisi, J-V1 untuk pekerjaan harian |
| manager | **Ringkasan semua divisi** | J-M1 |
| admin | **Organisasi** | J-A1 |

Supervisor dan manager juga bisa menjadi assignee task (Q4), jadi "Pekerjaan saya" ada di
navigasi semua role kecuali admin.

### 5.2 Navigasi

| Aturan | Sumber | Status |
|---|---|---|
| Bottom navigation bar berisi **3–5** tujuan setara. Di layar besar diganti navigation rail atau drawer. Jangan memakai bottom bar di layar besar | [Android layout & nav patterns](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns) (Material 3) | V |
| Apple: tab bar untuk navigasi, bukan aksi. Tab bar selalu terlihat (kecuali tertutup modal). Hindari tab overflow. Badge hanya untuk info penting. Apple **tidak** memberi angka maksimum untuk iPhone | [HIG Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) | V |
| shadcn `Sidebar`: mode `offcanvas`, `icon`, `none`. Di ponsel dirender sebagai `Sheet`. Pintasan Cmd/Ctrl+B. Lebar default 16rem (ponsel 18rem) | [shadcn Sidebar](https://ui.shadcn.com/docs/components/sidebar) | V |

Bottom nav di bawah `md`. Item terakhir "Lainnya" membuka `Sheet` dari bawah yang berisi sisa menu,
profil, bahasa, tema, dan logout.

| Role | Item bottom nav |
|---|---|
| staff (4) | Pekerjaan saya · Project · Knowledge · Lainnya |
| supervisor (5) | Divisi · Review (badge) · Pekerjaan saya · Project · Lainnya (Beban kerja, Knowledge, …) |
| manager (5) | Ringkasan · Review (badge) · Project · Pekerjaan saya · Lainnya (Durasi project, Knowledge, …) |
| admin (4) | Organisasi · User · Audit · Lainnya |

Aturan bottom nav:
- Tinggi item ≥ 44 px dan item mengisi lebar bar.
- Ikon dan label selalu tampil berdua.
- Item aktif ditandai `aria-current="page"`, latar pill, dan teks tebal, bukan warna saja
  (WCAG 1.4.1).
- Bar diberi `padding-bottom: env(safe-area-inset-bottom)`. Meta viewport butuh
  `viewport-fit=cover`.
- Badge review berupa angka dan punya label teks untuk pembaca layar ("3 menunggu review").

Sumber: [MDN env()](https://developer.mozilla.org/en-US/docs/Web/CSS/env) — V. Kebutuhan
`viewport-fit=cover` — B (tidak tercantum di halaman MDN yang dibaca; dicek di perangkat iOS).

Shell desktop:
- Sidebar dengan warna `--tone-sidebar`, header berisi breadcrumb, slot timer, dan menu user.
- Ada link "Lewati ke konten" sebagai elemen fokus pertama.
- Saat pindah route, fokus dipindah ke `<h1>` halaman (`tabIndex={-1}`) dan judul dokumen
  diperbarui. — B (praktik umum, belum ada sumber primer yang dibaca)

## 6. Interaksi dasar

### 6.1 Target sentuh

- Batas wajib: 24×24 CSS px (WCAG 2.5.8, AA).
- Standar Palemo untuk target utama di ponsel: **44×44 px** (item bottom nav, tombol aksi,
  checkbox checklist termasuk area labelnya, tombol timer).
- Rujukan lain:
  - Apple: default 44×44 pt, minimum 28×28 pt, padding ±12 pt di sekitar elemen berbingkai.
  - Android: ≥ 48×48 dp.
- Ikon kecil (ikon aksi baris, tutup chip) minimal 24×24 px dengan jarak antartarget yang cukup.
- Di perangkat sentuh, tambah padding dengan varian `pointer-coarse:`.
- Sumber:
  - [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) — V
  - [Apple HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) — V
  - [Android accessibility](https://developer.android.com/guide/topics/ui/accessibility/apps) — V
  - [Tailwind pointer-coarse](https://tailwindcss.com/docs/hover-focus-and-other-states) — V

### 6.2 Perilaku seperti aplikasi native di ponsel

| Aturan | Status |
|---|---|
| Hover hanya untuk perangkat yang bisa hover. Varian `hover:` Tailwind 4 sudah otomatis dibungkus `@media (hover: hover)` | V ([Tailwind](https://tailwindcss.com/docs/hover-focus-and-other-states), [MDN hover](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/hover)) |
| Tinggi layar penuh memakai `dvh`/`svh`, bukan `100vh` (`vh` = `lvh`). Didukung Chrome 108, Firefox 101, Safari 15.4 | V ([MDN length](https://developer.mozilla.org/en-US/docs/Web/CSS/length), BCD) |
| Font input ≥ 16 px di ponsel agar iOS Safari tidak zoom saat fokus. Tidak ada dokumen resmi WebKit; perilaku ini dikonfirmasi banyak laporan developer. Jangan diatasi dengan `maximum-scale=1`, karena merusak zoom (WCAG 1.4.4) | S |
| Kontainer scroll di dalam sheet/drawer memakai `overscroll-behavior: contain` agar scroll tidak bocor ke halaman dan pull-to-refresh tidak terpicu | V ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior)) |
| Hilangkan highlight tap bawaan (`-webkit-tap-highlight-color: transparent`), tetapi **tetap** sediakan state `:active` sendiri | P |
| Tombol bereaksi saat ditekan: `active:scale-[0.97]` (dimatikan dengan `motion-reduce`) | P |

### 6.3 Umpan balik dan loading

| Situasi | Pola | Sumber | Status |
|---|---|---|---|
| Aksi apa pun | State tekan langsung muncul (< 100 ms) | NN/g progress indicators, spec 05 | V |
| Mutasi > 300 ms | Tombol menampilkan "Menyimpan…" dan spinner kecil yang baru muncul setelah 300 ms. Klik kedua diabaikan (`aria-disabled`, fokus tidak hilang) | spec 05 §3.2. NN/g: animasi berulang untuk proses < 1 s mengganggu, jadi spinner ditunda | V |
| Muat halaman pertama (struktur diketahui) | **Skeleton** berisi placeholder konten, bukan frame kosong. NN/g: tanpa indikator bila < 1 s. Skeleton atau spinner untuk 2–10 s. Lebih dari 10 s pakai progress bar | [NN/g skeleton](https://www.nngroup.com/articles/skeleton-screens/) | V |
| Muat satu modul (kartu dashboard) | Spinner kecil di dalam kartu, atau skeleton seukuran kartu | idem | V |
| Ganti halaman, filter, atau sort | Data lama tetap tampil dan diredupkan, `aria-busy="true"`, tanpa skeleton | TanStack Query | V |
| Proses panjang (impor, PDF di fase 9) | Progress bar persen. Ada tombol batal bila bisa | NN/g | V |

Skeleton, spinner, dan progress bar menghormati `motion-reduce` (animasi kilau dimatikan).

### 6.4 Konfirmasi vs undo

- Undo lebih baik daripada konfirmasi bila aksinya bisa dibalik. Konfirmasi hanya untuk aksi
  berdampak besar yang tidak bisa dibalik. Konfirmasi yang terlalu sering membuat orang menekan
  "Ya" tanpa membaca.
- Label tombol konfirmasi menyebut hasilnya ("Tolak hasil kerja", "Batal, kembali"), bukan
  "Ya/Tidak".
- Sumber: [NN/g confirmation](https://www.nngroup.com/articles/confirmation-dialog/) — V.

| Aksi Palemo | Pola |
|---|---|
| Centang checklist, ubah urutan, ubah filter | Langsung jalan, tanpa konfirmasi dan tanpa toast |
| Hapus task, project, item knowledge (soft delete `deleted_at`) | Toast "Dihapus" dengan tombol **Urungkan**. Butuh endpoint restore (§13) |
| Ajukan review | Tanpa dialog. Bila checklist belum lengkap, tampil peringatan inline di atas tombol |
| Keputusan review: setujui | Tanpa dialog. Keputusan bersifat append-only dan tidak bisa dibalik. Bila ingin undo, lihat §13 |
| Keputusan review: tolak | `AlertDialog` berlabel "Tolak hasil kerja" / "Kembali". Fokus awal ke opsi yang tidak destruktif (APG) |
| Hapus user, divisi, ubah role | `AlertDialog` yang menyebut nama objek dan dampaknya |
| Keluar dari form dengan perubahan belum tersimpan | `AlertDialog` "Buang perubahan" / "Lanjut mengedit" |

Toast dengan aksi Urungkan:
- Toast Base UI default hilang dalam 5000 ms. Belum dicek apakah timer berhenti saat hover atau
  fokus.
- Karena WCAG 2.2.1 (Timing Adjustable, A) berlaku untuk aksi berbatas waktu, toast berisi aksi
  memakai `timeout` ≥ 10 s. Item yang terhapus juga tetap bisa dipulihkan dari tempat lain
  (filter "Terhapus") bila API menyediakannya.
- Status: S.

### 6.5 Tooltip

- Tooltip tidak boleh menjadi satu-satunya tempat info penting. Tooltip tidak berfungsi di layar
  sentuh dan harus muncul juga saat fokus keyboard.
  [NN/g tooltip](https://www.nngroup.com/articles/tooltip-guidelines/) — V.
- Tombol yang hanya berisi ikon tetap punya `aria-label`. Tooltip hanya tambahan.
- Tooltip pertama muncul setelah jeda. Bila satu tooltip sudah terbuka, tooltip di sebelahnya
  langsung muncul tanpa animasi. — P
- Belum dicek apakah `Tooltip.Provider` Base UI menyediakan pengelompokan jeda ini.

## 7. Pola layar Palemo

### 7.1 Pekerjaan saya (staff, dan semua yang punya task)

- Tab berisi Hari ini, Terlambat, dan Minggu ini, disimpan di URL `?due=`.
- Setiap task tampil sebagai kartu, di semua ukuran layar:
  - judul (link ke detail);
  - asal task: KPI, Project, atau "Task lepas";
  - tenggat;
  - status;
  - jumlah checklist selesai ("3/5", tabular).
- Tanggal tenggat ditulis absolut ("11 Des") plus konteks ("hari ini", "lewat 2 hari"). Lihat §10.
- Status "Terlambat" ditandai ikon dan teks. Merah boleh dipakai sebagai tambahan.
- Kosong per tab: "Tidak ada task jatuh tempo hari ini". Ada link ke "Minggu ini" dan tombol
  "Buat task" (Q6).

### 7.2 Detail task

- **Ponsel** (satu kolom):
  1. header: breadcrumb asal (KPI/Project), judul, badge status, tenggat absolut;
  2. **alasan revisi terakhir** (bila status revisi), ditampilkan di atas sebagai `Alert`;
  3. checklist (baris ≥ 44 px, centang langsung disimpan);
  4. knowledge terkait;
  5. riwayat review sebagai timeline (append-only, terbaru di atas).
- **Aksi utama** di footer sticky: "Mulai timer" / "Hentikan", dan "Ajukan review". Footer diberi
  `env(safe-area-inset-bottom)` dan tidak menutupi elemen yang fokus (`scroll-padding-bottom`).
- **Desktop ≥ lg**: dua kolom. Kolom kiri berisi isi task. Kolom kanan (±320 px) berisi metadata:
  assignee, reviewer, tenggat, timer, dan aksi.
- Centang checklist memakai optimistic update lewat UI (`variables` + `isPending`), karena hasilnya
  hanya tampil di satu tempat.
  [TanStack optimistic](https://tanstack.com/query/v5/docs/framework/react/guides/optimistic-updates) — V.

### 7.3 Timer (selalu terlihat di shell)

- **Ponsel**: bar ringkas di atas bottom nav, berisi nama task (truncate), durasi `hh:mm:ss`, dan
  tombol Stop (44 px). Ketuk bar untuk membuka task. Ruangnya dicadangkan (§4.4).
- **Desktop**: slot berlebar tetap di header.
- Durasi dihitung dari `started_at` milik server, bukan dari counter lokal. Tampilan diperbarui
  tiap detik dengan Manrope `tabular-nums`. Bila tab tidak terlihat, update berhenti lalu dihitung
  ulang saat tab kembali.
- **Jangan** pasang `aria-live` pada angka yang berdetak. Yang diumumkan hanya mulai, berhenti, dan
  auto-stop (`role="status"`).
- Auto-stop 12 jam: entri bertanda `auto_closed` tampil dengan label "Dihentikan otomatis" dan
  ikon.
- Sinkron antartab (W5): refetch `GET /me/time-entries/active` saat jendela fokus, ditambah
  `BroadcastChannel` setelah start/stop.
- Format durasi: `Intl.DurationFormat` gaya `digital` menghasilkan "1.05.09" untuk `id` dan
  "1:05:09" untuk `en`. Setujui salah satu format di §13 agar timer konsisten.

### 7.4 Antrean review dan keputusan

- Daftar diurutkan dari yang paling lama menunggu. Kolom: task, KPI/Project, assignee, dan lama
  menunggu (relatif, "3 hari").
- **Tanpa warna merah** (Q3): lama menunggu hanya ditampilkan sebagai angka.
- **Desktop**: tampilan terbelah, daftar di kiri dan panel detail plus keputusan di kanan. Panel
  ini nonmodal. Ini sesuai NN/g data tables yang menyarankan panel nonmodal agar konteks tabel
  tetap terlihat.
- **Ponsel**: item membuka route `/reviews/$id`.
- Form keputusan di dalam panel/halaman, bukan modal:
  - `RadioGroup`: Setujui / Minta revisi / Tolak;
  - `Textarea` catatan, wajib untuk revisi dan tolak (label menyebut "wajib");
  - tombol submit yang labelnya mengikuti pilihan ("Setujui", "Kirim permintaan revisi",
    "Tolak…").
- Tolak memakai konfirmasi (§6.4).
- Setelah keputusan, item hilang dari daftar dan fokus pindah ke item berikutnya. Tampilkan
  `role="status"` "Disetujui. 4 tersisa."
- Self-review: tombol keputusan tidak ditampilkan. API tetap menolak (403).

### 7.5 Divisi saya, objective, KPI, dan editor bobot

- Halaman divisi: visi dan misi (bisa dilipat di ponsel), lalu objective tahun berjalan (pemilih
  tahun di URL `?year=`).
- Setiap objective menampilkan pencapaian (%) dan badge risiko (teks + ikon).
- KPI ditampilkan sebagai tabel di `≥ md` dan kartu di ponsel (§9).
- Kolom KPI: nama, satuan, awal, target, aktual, pencapaian %, bobot %, PIC, sumber aktual
  (Manual / Otomatis: task selesai / % task selesai), dan risiko.
- **Editor bobot** dibuka lewat tombol "Atur bobot" (mode edit di halaman objective):
  - Satu input per KPI: `type="text"`, `inputmode="decimal"`.
  - Nilai di-parse sesuai locale. Pemisah desimal `id` adalah koma, sedangkan `en` titik
    (diverifikasi dengan Intl: `87,5%` vs `87.5%`). Jangan memakai `type="number"`, karena tidak
    konsisten dengan koma.
  - Total berjalan ditampilkan sebagai teks dan ikon: "Total 90% dari 100%" dengan saran
    "Tambahkan 10%". Total diumumkan lewat `role="status"` setelah jeda ±300 ms, bukan di setiap
    ketikan.
  - Tombol "Bagi rata" mengisi bobot default (Q8).
  - Tombol Simpan **tidak dinonaktifkan**. Bila total ≠ 100%, submit menampilkan error di dekat
    total dan memfokuskannya (WCAG 3.3.1/3.3.3). API juga menolak.
  - Presisi bobot belum diputuskan (§13).
- **Aktual KPI**:
  - Sumber manual: tombol "Perbarui aktual" membuka responsive dialog (§8.2) berisi satu field
    angka.
  - Sumber otomatis: nilai read-only dengan teks "Dihitung otomatis dari task" (bukan hanya
    tooltip).
- Kontrol edit hanya tampil untuk supervisor divisi itu, manager, admin, dan PIC (khusus aktual).
  Ini hanya tampilan; server tetap memeriksa izin.

### 7.6 Dashboard (ringkasan manager, beban kerja supervisor)

- Dashboard bersifat operasional: dibaca sekilas, satu fokus, interaksi minimal.
- Pakai bar atau garis progres. **Hindari** gauge, donut/pie, treemap, dan 3D.
- Warna tidak dipakai untuk menyatakan besaran.
- Sumber: [NN/g dashboards](https://www.nngroup.com/articles/dashboards-preattentive/) — V.
- Ringkasan manager: satu kartu per divisi berisi pencapaian objective %, jumlah KPI berisiko, dan
  jumlah project berisiko. Kartu diurutkan dengan yang berisiko di atas.
- Status risiko: `on_track` / `at_risk` / `late` sebagai badge teks + ikon (✓ / ! / ⏱). Token
  warna di §3.4.
- Beban kerja (J-V3): tabel orang × (selesai, terbuka, terlambat), angka saja, tanpa warna merah
  (Q3). Minggu dipilih lewat URL `?week=`.
- Grafik di-lazy-load (spec 05 §3.3). Setiap grafik punya padanan teks atau tabel (WCAG 1.4.1,
  1.1.1).
- Angka di dashboard harus sama persis dengan respons API (W6). Tidak ada pembulatan berbeda antar
  layar: satu helper format persen di `shared/lib`.

## 8. Form

### 8.1 Aturan isi form

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Label terlihat **di atas** field. Placeholder tidak menggantikan label | shadcn `Field` + `FieldLabel`. Petunjuk dan aturan format memakai `FieldDescription` **di bawah kontrol**, lalu error, untuk semua tipe field (teks, pilihan, tanggal, orang): satu posisi, kontrol dalam satu baris tetap sejajar, dan petunjuk format tanggal menempel pada field-nya (putaran 4, F-r4-056) | [NN/g placeholders](https://www.nngroup.com/articles/form-design-placeholders/), [NN/g web forms](https://www.nngroup.com/articles/web-form-design/) | V |
| Satu kolom. Pengecualian: field pendek yang saling terkait (tanggal mulai–selesai) | Semua form | NN/g web forms | V |
| Tandai semua field wajib (asterisk sebelum label, atau kata "wajib"), dengan `required` HTML agar diumumkan. Menandai field opsional ("opsional") juga membantu | Palemo (K-UX13, diputuskan pemilik): tandai field **wajib** dengan `*` + teks tersembunyi untuk pembaca layar, keterangan "* wajib diisi" di awal form, dan atribut `required` | [NN/g required fields](https://www.nngroup.com/articles/required-fields/) | V |
| Jelaskan aturan format sejak awal | "Maks 200 karakter" ditulis di deskripsi. Penghitung karakter muncul mendekati batas | NN/g web forms | V |
| Jangan memakai tombol Reset/Clear. Batal tampil lebih lemah dari Submit | — | idem | V |
| `autocomplete`, `inputmode`, `enterkeyhint` | Login: `autocomplete="username"`/`current-password`. User baru: `name`, `email`. Angka: `inputmode="decimal"` atau `numeric`. Field terakhir: `enterkeyhint="done"`, catatan review: `enterkeyhint="send"` | — | B (dukungan browser `enterkeyhint` belum dicek di BCD) |
| Satu tombol primary per form | — | — | P |

### 8.2 Di mana form ditempatkan

Dasar:
- NN/g: modal cocok untuk input singkat yang dibutuhkan agar proses bisa lanjut. Modal buruk untuk
  keputusan yang membutuhkan informasi di belakang modal dan untuk alur kompleks. Bottom sheet
  untuk interaksi singkat, tidak bertumpuk, punya tombol tutup, dan tombol Back menutupnya.
- APG: dialog mengunci fokus, Esc menutup, fokus kembali ke pemicu.
- shadcn: `Drawer` kini memakai **Base UI** (bukan Vaul lagi). Vaul sendiri dinyatakan "unmaintained"
  di README-nya. Dokumentasi menyediakan pola **responsive dialog**: `Dialog` di desktop dan
  `Drawer` di ponsel. Hook `useIsMobile` ada di contoh. Breakpoint `md` (768 px) **diasumsikan**
  dari kelas `md:flex` di Sidebar dan belum dikonfirmasi.

Sumber:
[NN/g modal](https://www.nngroup.com/articles/modal-nonmodal-dialog/),
[NN/g bottom sheet](https://www.nngroup.com/articles/bottom-sheet/),
[APG dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/),
[shadcn Drawer](https://ui.shadcn.com/docs/components/drawer),
[Vaul README](https://github.com/emilkowalski/vaul) — V.

Aturan keputusan. Batas jumlah field adalah heuristik tim (P), bukan angka dari sumber.

| Pilih | Bila |
|---|---|
| **Inline edit** | Satu field, risiko rendah, sering dipakai, langsung tersimpan |
| **Responsive dialog** (`Dialog` di desktop, `Drawer` di ponsel) | ≤ 4 field sederhana, selesai dalam < 1 menit, tidak perlu melihat konten di belakangnya, kehilangan isinya tidak masalah |
| **`Sheet` samping** (desktop) / route (ponsel) | Mengedit satu record sambil tetap melihat daftar, atau memilih orang/reviewer dari daftar panjang |
| **Route sendiri** | > 4–6 field, ada beberapa bagian, ada rich text, perlu link langsung atau aman saat refresh, atau risiko kehilangan perubahan tinggi |

Penempatan form Palemo:

| Form | Tempat | Catatan |
|---|---|---|
| Buat/ubah objective (nama, deskripsi, tahun) | Responsive dialog | Setelah dibuat, buka halaman objective untuk mengisi KPI |
| Buat/ubah KPI (nama, satuan, awal, target, arah, sumber aktual, PIC: 7 field) | **Route** `/objectives/$id/kpis/new` dan `/kpis/$id/edit` | Arah dan sumber aktual memakai `RadioGroup` (2–3 opsi, NN/g), PIC memakai `Combobox` |
| Editor bobot KPI | Inline di halaman objective (mode edit) | §7.5 |
| Perbarui aktual KPI | Responsive dialog | Satu field + catatan opsional |
| Buat project dari template | **Route** `/projects/new` | Pilih template → nama dan tanggal → pratinjau tanggal task hasil pergeseran (J-M2) |
| Buat task lepas | Responsive dialog | Judul, tenggat, assignee. Divisi default dari `/me`. Setelah simpan, toast berisi link "Buka task" |
| Ubah metadata task (judul, tenggat, assignee) | Responsive dialog dari detail task | Deskripsi panjang diedit inline di halaman |
| Item checklist | Inline: input "Tambah item" + Enter. Ubah nama dengan klik atau Enter. Hapus dengan undo | Batas jumlah item dari API (spec 05 §3.4) ditampilkan |
| Keputusan review | Inline di panel/halaman review | §7.4. Bukan modal, karena reviewer perlu melihat hasil kerja |
| Anggota dan reviewer objective/project | `Sheet` kanan di desktop, route di ponsel | `Combobox` multi-pilih dengan pencarian (debounce 300 ms) |
| Buat user (nama, email, role, divisi) | Responsive dialog | 4 field |
| Ubah role user | `Select` + `AlertDialog` konfirmasi | Role memengaruhi akses |
| Nama divisi | Responsive dialog `?rename=division` di halaman divisi | `/org/divisions/$id/edit` hanya mengalihkan ke dialog ini (F-r3-017) |
| Visi dan daftar misi | Responsive dialog `?about=edit` di halaman divisi (satu-satunya tempat) | Visi + editor daftar misi (maks 20, satu baris, naik/turun dengan tombol, hapus = arsipkan). Pengecualian heuristik ≤ 4 field: satu daftar sejenis, drawer layar penuh di ponsel; konfirmasi arsip inline di dialog, bukan modal kedua (2026-12-13) |
| Tim, anggota tim, supervisor divisi | Bagian di halaman divisi, dengan `Combobox` dan simpan per bagian | — |
| Editor knowledge | **Route**, editor di-lazy-load | Penjaga perubahan belum tersimpan (§8.5) |
| Profil, bahasa, tema | **Route** `/settings` | Bahasa dan tema langsung berlaku tanpa tombol Simpan. Bahasa dikirim lewat `PATCH /me` |

Aturan modal dan drawer:
- **Tidak ada modal bertumpuk.** Satu-satunya pengecualian adalah `AlertDialog` "Buang perubahan?"
  di atas form.
- **Drawer ponsel:**
  - tinggi mengikuti isi, maksimal ±90 `dvh`;
  - isi scroll di dalam drawer (`overscroll-behavior: contain`);
  - tombol aksi di footer sticky dengan `env(safe-area-inset-bottom)`;
  - selalu ada tombol tutup (X), karena handle geser mudah terlewat (NN/g).
- **Keyboard virtual:**
  - Base UI Drawer punya `Drawer.VirtualKeyboardProvider`, yang menggulir field fokus agar
    terlihat dan menyediakan `--drawer-keyboard-inset` (beri fallback `0px`).
  - Meta `interactive-widget=resizes-content` didukung Chrome Android 108, Firefox Android 133, dan
    Safari 27.3.
  - API `VirtualKeyboard` hanya ada di Chromium, jadi jangan dijadikan andalan.
  - Status: V ([Base UI Drawer](https://base-ui.com/react/components/drawer),
    [MDN viewport](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport),
    BCD).
- **Tombol Back Android:**
  - Dialog Base UI bukan `<dialog>` native. `CloseWatcher` belum Baseline. Akibatnya tombol Back
    akan **meninggalkan route**, bukan menutup dialog.
  - Aturan: form create/edit di dialog atau drawer menyimpan status buka di URL (`?new=task`,
    `?edit=metadata`) lewat TanStack Router. Dengan begitu Back menutup form, link langsung
    berfungsi, dan refresh tidak menghilangkan konteks.
  - Konfirmasi (`AlertDialog`) tidak masuk URL.
  - Sumber: [MDN CloseWatcher](https://developer.mozilla.org/en-US/docs/Web/API/CloseWatcher) — V.
    Perilaku Base UI saat Back — B, cek di Android.
- **Bisa diinterupsi:** dialog dan drawer harus bisa ditutup saat animasi buka masih berjalan.
  Tombol tidak dinonaktifkan hanya untuk menutupi masalah timing. Uji: buka-tutup 5× cepat, dan
  tekan Esc di tengah animasi. — P

### 8.3 Validasi dan waktu tampil error

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Jangan menandai error terlalu dini. Field kosong yang hanya dilewati tidak dianggap error | Validasi Zod `onBlur` hanya bila field sudah diubah. Validasi semua field `onSubmit`. Setelah field menampilkan error, validasi ulang `onChange` agar error hilang begitu diperbaiki | [NN/g error messages](https://www.nngroup.com/articles/error-message-guidelines/) | V (pola "validasi ulang saat mengetik setelah error" adalah P) |
| Tampilkan error bila `isTouched && !isValid`. Pasang `data-invalid` di `Field` dan `aria-invalid` di input | Pola resmi shadcn + TanStack Form. `FieldError` menerima issue Standard Schema (Zod) | [shadcn TanStack Form](https://ui.shadcn.com/docs/forms/tanstack-form), [shadcn Field](https://ui.shadcn.com/docs/components/field) | V |
| Error ditulis sebagai teks di dekat field, dengan ikon, tidak hanya dengan warna. Isi pengguna tetap dipertahankan. Bahasanya sopan dan spesifik, tanpa kata "tidak valid" dan tanpa kode teknis | Dari pesan "Tanggal selesai harus setelah tanggal mulai" | NN/g, WCAG 3.3.1/3.3.3 | V |
| Error input dihubungkan ke field (`aria-describedby`) | `FieldError` + `aria-invalid`. Belum dicek apakah `Field` otomatis memasang `aria-describedby` | WCAG 1.3.1/4.1.2 | S |

### 8.4 Error dari API (RFC 9457)

1. **422 dengan `errors[]`**:
   - Petakan setiap `errors[].field` (snake_case, sama dengan nama field request) ke field form,
     lewat `form.setFieldMeta` / `errorMap`.
   - Pesan diambil dari terjemahan berdasarkan `errors[].code` (W10), bukan `message`.
   - Field yang tidak ada di form tampil di `Alert` di atas form.
   - Fokus pindah ke field error pertama.
2. **Ringkasan error** untuk form di route (≥ 5 field): `Alert` `role="alert"` di atas form berisi
   "2 isian perlu diperbaiki", dengan link ke setiap field (teknik G139, WCAG 3.3.1).
3. **412**: tampilkan `Alert` di form: "Data ini sudah diubah orang lain sejak Anda membukanya."
   - Isian pengguna tidak dibuang.
   - Tombol "Muat versi terbaru" menimpa form setelah konfirmasi.
   - Tombol "Salin isian saya" bisa ditambahkan untuk teks panjang.
4. **409 idempotency** (masih diproses): tunggu, lalu ulangi otomatis dengan key yang sama. Tidak
   ditampilkan ke pengguna kecuali gagal.
5. **403/404/429/5xx**:
   - pesan sesuai PLAN §3;
   - `request_id` ditampilkan kecil dan bisa disalin ("Kode: 01J…");
   - 429 menampilkan waktu tunggu dari `Retry-After`.

**Idempotency-Key:**
- Satu key per percobaan submit dari satu isi form.
- Retry otomatis dan klik ulang saat pending memakai key yang sama.
- Key baru dibuat setelah sukses, atau setelah pengguna mengubah isian. Jika key lama dipakai
  dengan payload berbeda, API membalas 422.

### 8.5 Perubahan belum tersimpan

- Form di route dan editor knowledge memakai penjaga navigasi TanStack Router (blocker) dan
  `beforeunload` bila form sudah diubah.
- Dialog atau drawer yang sudah diubah meminta konfirmasi "Buang perubahan?" saat ditutup lewat
  Esc, overlay, swipe, atau Back.
- Status: B. Nama API blocker TanStack Router dicek di W0.

### 8.6 Komponen field dan picker

Dasar: [`research/ia-and-ui-writing.md`](research/ia-and-ui-writing.md) §7 (semua halaman diakses
2026-12-12). Setiap aturan merujuk rekomendasi riset (R-n, §7.10 riset) dan sumber primernya. ID
temuan riset ditulis "riset F-01" agar tidak tertukar dengan ID aturan di bawah. Pemetaan status sama
dengan §16 (riset V → V; V†, S, dan I → S).

**K-UX16 — keputusan pemilik 2026-12-12, bukan usulan** (§13). F-1 sampai F-4 menuliskan keputusan
itu; F-5 sampai F-16 adalah aturan penerapannya dari riset.

Token yang dipakai (dari `src/styles/tokens.css` dan `src/styles/theme.css`): `--radius` (0.625rem)
adalah dasar; `--radius-lg` = `var(--radius)` (kelas `rounded-lg`) untuk field dan tombol;
`--radius-xl` = `--radius` × 1.4 (kelas `rounded-xl`) untuk kartu, panel, dialog, dan sheet.
`--radius-sm`/`--radius-md` hanya untuk bagian kecil di dalam komponen `src/components/ui` (item
menu, chip). Border field `border-input`, fokus `ring`, invalid `destructive`.

Cara cek: semua aturan dicek di layar yang berjalan (URL preview) pada **360 px** dan **1280 px**,
terang dan gelap, dengan keyboard dan sentuhan. Checklist ringkasnya ada di §12.5.

**F-1 — Semua field tampil seragam (K-UX16a)**
- Lakukan: input, select, combobox, textarea, trigger date picker, dan tombol yang menempel di
  samping field memakai radius, tinggi, padding, border, ring fokus, tampilan error, dan tampilan
  disabled yang sama, diambil dari primitif di `src/components/ui`: `rounded-lg`, `border-input`,
  `focus-visible:ring-ring/50`, `aria-invalid:border-destructive`, `disabled` + `data-disabled`.
- Jangan: tinggi atau padding berbeda per form; warna border, fokus, atau error per field; tombol di
  samping field dengan radius atau tinggi lain.
- Cek: letakkan input, select, combobox, textarea, dan date picker dalam satu form; tepi, tinggi,
  dan ring fokus (Tab) sejajar dan sama; kirim kosong → semua field error tampil sama; field
  disabled tampil sama. Di **setiap** layar yang punya field, ukur
  `getComputedStyle(el).borderRadius` dan tinggi semua tipe field dan tombol di sampingnya, juga
  radius kartu, panel, dan dialog. Nilai yang berbeda antartipe field, antarlayar, atau antarkartu
  adalah temuan **sedang** (celah aturan 2026-12-12: putaran audit pertama tidak menangkap radius
  campur karena cek hanya di satu form).
- Sumber: K-UX16; R-26, R-27; [shadcn/ui – Theming](https://ui.shadcn.com/docs/theming) (riset F-23),
  [shadcn/ui – Field (Base)](https://ui.shadcn.com/docs/components/base/field) (riset F-09),
  [shadcn/ui – Input (Base)](https://ui.shadcn.com/docs/components/base/input) (riset F-10).
- Status: V (keputusan pemilik)

**F-2 — Tidak ada picker bawaan browser (K-UX16b)**
- Lakukan: `Select` untuk sedikit pilihan tetap (status, prioritas, peran); `Combobox` untuk daftar
  panjang atau yang dicari (orang, divisi, project, objective); tanggal = shadcn `Calendar`
  (react-day-picker) di dalam `Popover` di desktop dan di dalam `Drawer` (bottom sheet) di ponsel.
  Waktu, bulan, dan warna mengikuti pola yang sama bila dibutuhkan (F-12, F-13).
- Jangan: `<select>` asli, `<input type="date|time|datetime-local|month|week|color">`,
  `<datalist>`.
- Cek: buka setiap field pilihan dan tanggal di Chrome, Safari, dan Firefox, desktop dan ponsel; yang
  muncul adalah popup aplikasi, bukan picker OS/browser.
- Sumber: K-UX16; R-25, R-30, R-31; [Base UI – Select](https://base-ui.com/react/components/select)
  (riset F-02), [MDN – input type="month"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/month)
  (riset F-17), [shadcn/ui – Drawer (Base)](https://ui.shadcn.com/docs/components/base/drawer) (riset
  F-21).
- Status: V (keputusan pemilik)

**F-3 — Satu skala radius dari tema (K-UX16c)**
- Lakukan: hanya `--radius` yang diubah untuk mengganti tampilan; field dan tombol `rounded-lg`
  (`--radius-lg`), kartu, panel, dialog, dan sheet `rounded-xl` (`--radius-xl`).
- Jangan: nilai arbitrer `rounded-[...]` di mana pun; `features/` atau `shared/` menimpa `rounded-*`
  pada komponen field.
- Cek: `rg "rounded-\[" src` kosong; `rg "rounded-" src/features src/shared` tidak mengenai
  `Input`, `Textarea`, `SelectTrigger`, `ComboboxInput`, trigger tanggal, atau `Button` di samping
  field. Di layar, ubah `--radius` di DevTools: semua field, tombol, dan kartu ikut berubah.
- Sumber: K-UX16; R-27; [shadcn/ui – Theming](https://ui.shadcn.com/docs/theming) (riset F-23).
- Status: V (keputusan pemilik)

**F-4 — Penjaga ESLint (K-UX16d)**
- Lakukan: `eslint.config.js` menambah selector `no-restricted-syntax` (di samping larangan
  `dangerouslySetInnerHTML` yang sudah ada) yang berlaku di luar `src/components/ui`:
  JSX `<select>`; `<input>` dengan `type` `date`, `time`, `datetime-local`, `month`, `week`, atau
  `color`; `<datalist>`; dan atribut `className` yang berisi `rounded-` pada komponen field (`Input`,
  `Textarea`, `SelectTrigger`, `ComboboxInput`, `ComboboxTrigger`, trigger tanggal). Pesan error
  menunjuk ke §8.6.
- Jangan: menonaktifkan aturan dengan `eslint-disable` di `features/` atau `shared/`; menambah
  primitif field di luar `src/components/ui` untuk menghindari aturan.
- Cek: `bun run lint` lulus; tambahkan sementara `<input type="date">` di sebuah fitur → lint gagal.
  Per 2026-12-12 penjaga ini **sudah ada**: `fieldGuard` di `eslint.config.js`.
- Sumber: K-UX16; R-27.
- Status: aturan proyek (keputusan pemilik)

**F-5 — Target sentuh**
- Lakukan: trigger select, item combobox, sel hari kalender, tombol clear, dan tombol hapus chip
  ≥ 24×24 CSS px; tinggi field sekitar 44 px di ponsel (`h-11`) dan `h-9` di desktop.
- Jangan: tombol ikon 20 px di baris rapat tanpa jarak.
- Cek: 360 px, DevTools inspect: ukuran setiap target di popup dan field; tap sel kalender dan
  tombol hapus chip tanpa salah kena.
- Sumber: R-27; [WCAG 2.2 – Understanding SC 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
  (riset F-01).
- Status: V

**F-6 — Combobox mencari di server, opsi pendek**
- Lakukan: picker orang/divisi/project mencari di server (`filter={null}` + `filteredItems`), request
  basi dibatalkan, ada `limit`, tenant diambil dari sesi di backend (bukan dari klien), item terpilih
  tetap di `items`, teks `Empty`/`Status` en + id. Label opsi pendek; info sekunder (email) teks
  muted.
- Jangan: memuat semua user tenant saat halaman dibuka; daftar orang panjang di `Select`; tombol,
  tautan, atau checkbox di dalam opsi.
- Cek: tab Network: mengetik di picker orang memanggil endpoint dengan query dan `limit`, request
  lama dibatalkan; tidak ada daftar penuh saat halaman dimuat; ketik nama yang tidak ada → teks
  kosong terjemahan.
- Sumber: R-25; [Base UI – Combobox](https://base-ui.com/react/components/combobox) (riset F-05),
  [WAI-ARIA APG – Listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) (riset F-03),
  [Base UI – Select](https://base-ui.com/react/components/select) (riset F-02).
- Status: V

**F-7 — Keyboard**
- Lakukan: Combobox shadcn/Base UI apa adanya: fokus DOM tetap di input, Down/Alt+Down membuka,
  Enter memilih, Escape menutup, Backspace menghapus chip (mode multiple). `Select`: typeahead,
  Home/End. Calendar: `autoFocus` saat dibuka, panah = hari/minggu, PageUp/PageDown = bulan,
  Shift+PageUp/PageDown = tahun, Enter/Space memilih, footer sebagai live region yang mengumumkan
  tanggal terpilih.
- Jangan: popover + input + list buatan sendiri yang memindah fokus DOM ke list.
- Cek: isi setiap field pilihan dan tanggal hanya dengan keyboard; setelah tutup, fokus kembali ke
  trigger.
- Sumber: R-25, R-28; [WAI-ARIA APG – Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)
  (riset F-04), [DayPicker – Accessibility](https://daypicker.dev/guides/accessibility) (riset F-06).
- Status: V

**F-8 — Satu struktur Field: label, error, disabled**
- Lakukan: setiap kontrol di dalam `Field` dengan `FieldLabel`, `FieldDescription` opsional, dan
  `FieldError`; invalid = `data-invalid` di `Field` + `aria-invalid` di kontrol; disabled =
  `disabled` di kontrol + `data-disabled` di `Field`. Label hapus chip, `Empty`, `Status`, dan label
  kalender diterjemahkan.
- Jangan: kontrol tanpa nama aksesibel; placeholder sebagai label (§8.1).
- Cek: pembaca layar (VoiceOver/NVDA) membaca label dan error setiap field; label chip dan kalender
  berbahasa sama dengan app di `en` dan `id`.
- Sumber: R-26; [Base UI – Combobox](https://base-ui.com/react/components/combobox) (riset F-07),
  [shadcn/ui – Select (Base)](https://ui.shadcn.com/docs/components/base/select) (riset F-08),
  [shadcn/ui – Field (Base)](https://ui.shadcn.com/docs/components/base/field) (riset F-09).
- Status: V

**F-9 — Tanggal bisa diketik, dengan petunjuk format**
- Lakukan: satu `DateField` tingkat app di `src/shared/pickers` (input + tombol kalender + Popover/
  Drawer + Calendar) dipakai di semua tempat. Input bisa diketik; petunjuk format sesuai locale (`id`:
  DD/MM/YYYY; `en`: MM/DD/YYYY) terlihat dan dihubungkan lewat `aria-describedby`; parse saat blur;
  kalender terbuka di tanggal yang diketik (atau hari ini); tanggal terpilih ada di `aria-label`
  tombol kalender.
- Jangan: kalender sebagai satu-satunya cara mengisi tanggal; date picker berbeda per fitur;
  chrono-node.
- Cek: ketik tanggal lalu Tab → nilai tersimpan dan kalender membuka bulan itu; ketik format salah →
  error di bawah field; pembaca layar membaca petunjuk format.
- Sumber: R-28; [APG – Date Picker Dialog Example](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/)
  (riset F-14), [shadcn/ui – Date Picker (Base)](https://ui.shadcn.com/docs/components/base/date-picker)
  (riset F-15).
- Status: V

**F-10 — Locale en/id**
- Lakukan: Calendar menerima `locale` date-fns `id` atau `enUS` sesuai bahasa app; teks di input
  diformat dengan locale yang sama. Hanya dua locale itu yang diimpor.
- Jangan: kalender berbahasa Inggris di app berbahasa Indonesia; mengimpor semua locale.
- Cek: ganti bahasa di `/settings`: nama bulan, hari, awal minggu, dan format input ikut berubah.
- Sumber: R-29; [DayPicker – Changing locale](https://daypicker.dev/localization/changing-locale)
  (riset F-11).
- Status: V

**F-11 — Zona waktu organisasi, nilai date-only `YYYY-MM-DD`**
- Lakukan: Calendar menerima `timeZone` organisasi dari server (mis. `Asia/Jakarta`), bukan dari
  input klien; tanggal mulai/tenggat dikirim dan diterima sebagai string `YYYY-MM-DD`; timestamp =
  ISO UTC yang ditampilkan di zona organisasi; konversi `TZDate` hanya di batas komponen.
- Jangan: `toISOString()` untuk nilai date-only (hari bisa bergeser); zona browser untuk tanggal
  bisnis.
- Cek: set zona OS/DevTools ke `America/Los_Angeles` dan `Pacific/Kiritimati`, pilih tanggal, simpan,
  refresh: tanggal yang tampil dan payload di Network sama dengan yang dipilih.
- Sumber: R-29; [DayPicker – Setting time zone](https://daypicker.dev/localization/setting-time-zone),
  [shadcn/ui – Calendar (Base)](https://ui.shadcn.com/docs/components/base/calendar) (riset F-12,
  F-13).
- Status: S

**F-12 — Bulan dan waktu tanpa input native**
- Lakukan: bulan (periode KPI) = picker dari `Select`/Calendar `captionLayout="dropdown"`, disimpan
  `YYYY-MM`; waktu = `Combobox` slot waktu (mis. per 15 menit), disimpan `HH:mm` dan digabung dengan
  tanggal di zona organisasi di server (opsi (a) R-30, mengikuti K-UX16b).
- Jangan: `type=month` (Safari/Firefox desktop mendapat kotak teks); `type=time` bergaya Input seperti
  contoh shadcn; mem-parse teks waktu yang ditampilkan.
- Cek: pilih bulan dan waktu di Safari dan Firefox desktop: popup aplikasi yang sama dengan Chrome;
  payload `YYYY-MM` / `HH:mm`.
- Sumber: R-30; [MDN – input type="month"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/month)
  (riset F-17), [MDN – input type="time"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/time)
  (riset F-16).
- Status: V

**F-13 — Warna dari palet swatch**
- Lakukan: palet swatch sebagai radiogroup di Popover/Drawer, swatch ≥ 24 px dengan nama aksesibel,
  input hex opsional; hex divalidasi dan dinormalisasi di server.
- Jangan: `type=color`.
- Cek: pilih warna dengan keyboard dan sentuhan; pembaca layar membaca nama warna.
- Sumber: R-30; inferensi dari WCAG 2.5.8 dan APG Listbox (riset F-18).
- Status: S

**F-14 — Popover di desktop, Drawer di ponsel**
- Lakukan: Calendar, Combobox panjang, picker bulan dan warna = `Popover` di desktop dan `Drawer`
  Base UI di ponsel lewat satu hook `useIsMobile`; `Drawer.Title` = label field;
  `data-base-ui-swipe-ignore` pada list atau grid yang digulir. `Select` pendek tetap `Select` (fallback
  sentuh Base UI). Popover modal merender tombol Close (boleh visually hidden); fokus saat dibuka
  dengan sentuhan dibiarkan default.
- Jangan: memasang Vaul; dua implementasi drawer; Calendar dalam popover kecil di 360 px.
- Cek: 360 px: date picker dan picker orang terbuka sebagai bottom sheet dengan judul label field,
  menggulir list tidak menutup sheet, keyboard virtual tidak muncul saat sheet dibuka; 1280 px:
  popover di bawah trigger.
- Sumber: R-31; [Base UI – Select](https://base-ui.com/react/components/select) (riset F-19),
  [Base UI – Popover](https://base-ui.com/react/components/popover) (riset F-20),
  [shadcn/ui – Drawer (Base)](https://ui.shadcn.com/docs/components/base/drawer) (riset F-21),
  [Base UI – Drawer](https://base-ui.com/react/components/drawer) (riset F-22).
- Status: V

**F-15 — Calendar di-lazy-load tanpa layout shift**
- Lakukan: input dan trigger tanggal eager; isi popup Calendar lewat `lazy()` di top level modul,
  `Suspense` dengan fallback skeleton berukuran sama dengan kalender, Error Boundary untuk gagal muat,
  preload saat hover/focus trigger.
- Jangan: `lazy()` di dalam komponen; fallback spinner kecil yang membuat popup melompat ukuran.
- Cek: DevTools "Layout Shift Regions" + Slow 4G, cache mati: buka date picker pertama kali → tidak
  ada area biru, popup tidak berubah ukuran; tab Network: chunk kalender dimuat saat hover/buka, bukan
  saat halaman dimuat.
- Sumber: R-32; [React – lazy](https://react.dev/reference/react/lazy) (riset F-24).
- Status: S

**F-16 — JS awal tidak bertambah**
- Lakukan: react-day-picker dan locale date-fns hanya ada di chunk kalender yang di-lazy-load; ukuran
  chunk awal dicatat sebelum dan sesudah dengan satu build produksi saat Calendar ditambahkan.
- Jangan: impor Calendar/date-fns dari modul yang dimuat di awal; chrono-node.
- Cek: `bun run build` sebelum/sesudah: chunk entry tidak bertambah; ukuran chunk kalender dicatat di
  PR.
- Sumber: R-32, R-28; [React – lazy](https://react.dev/reference/react/lazy) (riset F-24),
  [shadcn/ui – Date Picker (Base)](https://ui.shadcn.com/docs/components/base/date-picker) (riset
  F-15).
- Status: S

**F-17 — Satu konvensi wajib/opsional (K-UX13)**
- Lakukan: field wajib = `FormField required` (atau `RequiredMark` di label one-off): `*` + teks
  tersembunyi "required"/"wajib", plus atribut `required`. Form yang punya minimal satu field wajib
  memulai isinya dengan satu `RequiredNote` ("* Wajib"). Field opsional tidak diberi tanda apa pun.
  Error field selalu tampil **di bawah** petunjuk/`FieldDescription` lewat `FieldErrorMessage`
  (`src/shared/forms`), juga di field one-off (tambah checklist, pengaturan).
- Jangan: "(opsional)"/"(optional)" di label; `RequiredNote` di form tanpa field wajib; error di atas
  petunjuk.
- Cek: buka setiap dialog/form; label tanpa "(opsional)"; ada field wajib ⇔ ada "* Wajib" di awal;
  kirim kosong → error di bawah petunjuk.
- Sumber: K-UX13; F-8; temuan F-r6-040, F-r6-041.
- Status: aturan proyek (keputusan pemilik)

## 9. Tabel data

### 9.1 Dasar teknis

| Hal | Keputusan | Sumber | Status |
|---|---|---|---|
| shadcn "Data Table" | **Panduan, bukan komponen**. Dibangun di atas **TanStack Table v9** (fitur: sorting, filter, pagination, visibilitas kolom, seleksi baris, menu aksi baris). Pagination server tidak dicontohkan. Tersedia varian Base UI | [shadcn Data Table](https://ui.shadcn.com/docs/components/data-table) | V |
| TanStack Table v9 | Mendukung `manualPagination`, `manualSorting`, dan `manualFiltering` (data dianggap sudah dipotong server). `rowCount: -1` bila total tidak diketahui. Versi dipin | [TanStack Table v9 pagination](https://tanstack.com/table/v9/docs/framework/react/guide/pagination) | S (dari hasil pencarian docs, halaman tidak terbaca langsung) |
| Kapan memakai TanStack Table | Hanya bila butuh visibilitas kolom, sort, atau seleksi: Users, Audit, Project (desktop). Daftar sederhana cukup memakai shadcn `Table` biasa | — | Usulan |
| Cursor | API mengembalikan `{items, next_cursor, prev_cursor}` (null bila habis). `?cursor=` untuk dua arah, `?limit=` 10/25/50 (spec 05) | `v2/api/PLAN.md` §2a | Diputuskan |

### 9.2 State tabel di URL

- Search params divalidasi Zod di route (`validateSearch`, Zod 4 langsung): `cursor`, `limit`
  (default 25), `sort`, `dir`, filter, `q`.
- Nilai default dibuang dari URL (`stripSearchParams`).
- Mengubah filter, sort, atau limit **menghapus `cursor`**, sehingga kembali ke halaman pertama.
- Pencarian teks: debounce 300 ms (spec 05: 200–350 ms). Request lama dibatalkan (`signal`).
- Sumber: [TanStack Router search params](https://tanstack.com/router/latest/docs/framework/react/guide/search-params) — V.

### 9.3 Pagination cursor

- Kontrol yang tampil:
  - tombol **Sebelumnya** dan **Berikutnya**, masing-masing nonaktif bila `prev_cursor` atau
    `next_cursor` null;
  - pilihan "Baris per halaman" 10 / 25 / 50;
  - **tanpa nomor halaman** dan tanpa "Halaman X dari Y", kecuali endpoint menyediakan `total`.
- Pagination disembunyikan bila kedua cursor null (spec 05).
- Ponsel (kartu): boleh memakai tombol "Muat lagi" dengan `useInfiniteQuery` (PLAN §3), bukan
  scroll tak berujung otomatis. Cursor terakhir tidak masuk URL, jadi refresh kembali ke awal.
- Virtualisasi **tidak** diperlukan, karena satu halaman maksimal 100 baris dari API dan 50 di UI.
  Pertimbangkan virtualisasi hanya bila terlihat patah saat diuji dengan volume realistis
  (spec 05 §4). — P

### 9.4 Struktur dan aksesibilitas

| Aturan | Sumber | Status |
|---|---|---|
| `<table>` asli dengan `<caption>` (boleh `sr-only`), `th scope="col"`, dan kolom identitas sebagai `th scope="row"` | WCAG 1.3.1 | V |
| **Bukan** pola APG grid. Grid hanya untuk data yang bisa diedit atau dinavigasi per sel. Tabel Palemo cukup memakai link dan tombol biasa | [APG grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) | V |
| Kolom yang bisa di-sort: `<button>` di dalam `th`. `aria-sort` hanya di kolom yang sedang di-sort. Ikon arah `aria-hidden`. Penjelasan cara sort ditaruh di caption | [APG sortable table](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/) | V |
| Baris membuka detail lewat **link asli** (TanStack Router `Link`) di sel identitas. Bila seluruh baris ingin bisa diklik, pakai pseudo-element `::after` pada link itu. Jangan meletakkan tombol di dalam link, dan jangan membuat `<tr onClick>` tanpa link | — | P (aturan HTML: konten interaktif tidak boleh bersarang) |
| Aksi baris: satu `DropdownMenu` di kolom terakhir (`aria-label="Aksi untuk {nama}"`), di luar link. Bila hanya 1–2 aksi, boleh berupa tombol langsung | [NN/g data tables](https://www.nngroup.com/articles/data-tables/) | V |
| Seleksi massal hanya bila memang ada aksi massal. Di v1 **tidak ada**: review harus diputuskan satu per satu | NN/g data tables | V |
| Header sticky (`sticky top-0` di dalam kontainer scroll). Kolom pertama sticky bila tabel scroll horizontal. `scroll-padding` agar fokus tidak tertutup (2.4.11) | NN/g mobile tables, data tables | V |
| Angka rata kanan, Manrope `tabular-nums`. Teks rata kiri. Tanggal sesuai locale | — | P (font: §4.3) |
| Visibilitas kolom dan kepadatan disimpan per tabel di `localStorage`. Ini bukan data rahasia, jadi diizinkan AGENTS.md | — | Usulan |

### 9.5 Status tabel

- **Muat pertama**: baris skeleton setinggi baris asli dan sebanyak `min(limit, 10)`. Header
  tabel asli langsung tampil.
- **Ganti halaman, filter, atau sort**:
  - `placeholderData: keepPreviousData`;
  - saat `isPlaceholderData`, tabel diredupkan (`opacity-60`) dan diberi `aria-busy="true"`;
  - tombol Sebelumnya/Berikutnya nonaktif;
  - spinner kecil di area pagination bila > 300 ms.
- **Kosong**:
  - Belum ada data: jelaskan fungsinya dan beri CTA, misalnya "Belum ada project. Buat dari
    template".
  - Tidak ada hasil untuk filter: "Tidak ada hasil untuk filter ini" + tombol "Hapus filter".
  - Jangan menampilkan "kosong" selama masih memuat.
  - Sumber: [NN/g empty states](https://www.nngroup.com/articles/empty-state-interface-design/) — V.
- **Error**: pesan di area tabel, tombol "Coba lagi", dan `request_id`. Filter tetap dipertahankan.
- **Jumlah hasil** (bila ada `total`): `role="status"` "24 project".

### 9.6 Ponsel: tabel menjadi kartu

- NN/g: kolom harus terbaca tanpa zoom. Tabel lebar boleh scroll horizontal asalkan ada petunjuk
  visual (kolom terpotong) dan kolom pertama dibekukan. Pengguna boleh memilih atribut yang
  ditampilkan.
- Sumber: [NN/g mobile tables](https://www.nngroup.com/articles/mobile-tables/) — V.
- Aturan Palemo:
  - Daftar yang tugasnya "menemukan lalu membuka satu record" menjadi **kartu** di bawah `md`
    (W11).
  - Tabel yang tugasnya membandingkan angka (beban kerja, KPI) memakai **scroll horizontal dengan
    kolom pertama sticky**, atau kartu yang hanya berisi kolom prioritas.

### 9.7 Penerapan per layar

| Layar | Kolom desktop (prioritas → ponsel) | Filter di URL | Ponsel |
|---|---|---|---|
| Pekerjaan saya | Judul, asal, tenggat, status, checklist n/m | `due` | Kartu (§7.1) |
| Antrean review | Task, KPI/Project, assignee, lama menunggu, [Buka] | `status=pending` | Kartu: task + assignee + lama menunggu |
| Project | Nama (link), divisi, risiko, progres %, tanggal selesai, [aksi] | `division_id`, `risk`, `status`, `q` | Kartu: nama, risiko, progres, tanggal selesai |
| KPI (dalam objective) | KPI, target, aktual, pencapaian %, bobot %, PIC, sumber, risiko | `year` (di halaman divisi) | Kartu: nama, aktual/target, pencapaian, risiko. Bobot di mode edit |
| User | Nama + avatar, email (`truncate`), role, divisi, status, [aksi] | `role`, `division_id`, `q` | Kartu: nama, role, divisi |
| Audit | Waktu (absolut, sampai detik), aktor, aksi, entitas, request ID (monospace, tombol salin) | `entity_type`, `entity_id`, `actor_id`, `from`, `to` | Kartu. Detail before/after di `Sheet` (desktop) atau route (ponsel). Rentang tanggal wajib dibatasi |

## 10. Bahasa, tanggal, dan angka

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Kategori plural CLDR: `en` = `one`, `other`. `id` = **`other` saja** | Pesan ICU `{count, plural, one {# task} other {# tasks}}`. Terjemahan `id` cukup `other {# task}`. Jangan menulis "1 task(s)" | [CLDR plural rules](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html), [Lingui plurals](https://lingui.dev/guides/plurals) | V |
| `i18n.date()`/`i18n.number()` Lingui **deprecated**. Panggil `Intl` langsung dengan `i18n.locale` | Helper `formatDate`, `formatNumber`, `formatPercent`, `formatRelative` di `shared/lib`, dengan formatter di-cache per locale | [Lingui core ref](https://lingui.dev/ref/core) | V |
| Format nyata (diuji di Bun 1.4.4, 2026-12-11), lihat contoh di bawah tabel | Jangan menulis format dengan tangan. Jam `id` 24 jam (h23), `en` 12 jam | Intl (uji lokal) | V |
| Tanggal relatif untuk peristiwa yang baru terjadi. Absolut untuk yang perlu tepat atau sudah > 7 hari. Gunakan `<time datetime>` | **Tenggat selalu absolut** (+ konteks "hari ini" / "lewat 2 hari"). **Lama menunggu review** relatif. **Riwayat dan audit** relatif ≤ 7 hari, setelah itu absolut. Audit selalu absolut | [Cloudscape timestamps](https://cloudscape.design/patterns/general/timestamps/) (design system, bukan standar). Ambang ±7 hari: P | S |
| Waktu absolut lewat `title` tidak cukup, karena tidak bisa dibuka di layar sentuh atau dengan keyboard | Di detail dan riwayat, tampilkan absolut sebagai teks kecil di sebelah teks relatif. `title` hanya tambahan | NN/g tooltip, WCAG 1.4.13 | V |
| Konten dari API (nama, catatan) tidak diterjemahkan. Kode error dipetakan ke pesan (W10) | — | PLAN | — |
| `lang` di `<html>` mengikuti locale aktif | Pembaca layar dan tanda hubung otomatis (`hyphens: auto`) membutuhkannya | — | B |

Contoh format dari uji Intl:

| Jenis | `en` | `id` |
|---|---|---|
| Tanggal dan jam | Dec 11, 2026 at 4:05 PM | 11 Des 2026, 16.05 |
| Angka | 1,234,567.891 | 1.234.567,891 |
| Persen | 87.5% | 87,5% |
| Waktu relatif | yesterday / 3 hours ago | kemarin / 3 jam yang lalu |
| Daftar | A, B, and C | A, B, dan C |

## 11. Gerak dan animasi

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Durasi sebagian besar animasi 100–400 ms. Umpan balik kecil ±100 ms. Modal dan perubahan layar besar 200–300 ms. Animasi masuk sedikit lebih lama dari keluar. 500 ms sudah terasa lambat | Token: `--dur-fast: 100ms` (tekan, toggle), `--dur-base: 200ms` (popover, dropdown), `--dur-slow: 300ms` (dialog, sheet, drawer masuk), keluar ±200 ms | [NN/g animation duration](https://www.nngroup.com/articles/animation-duration/) | V |
| Easing `ease-out` untuk UI, jangan `ease-in`. Kurva `cubic-bezier(0.23, 1, 0.32, 1)`. Dropdown < 300 ms | `--ease-out` di token | — | P |
| Animasi berdasarkan frekuensi: aksi yang sering (centang checklist, keputusan review berurutan, start/stop timer, pintasan keyboard) tidak dianimasikan atau cukup ±100 ms. Aksi keyboard tidak dianimasikan | — | — | P |
| Hanya animasikan `transform`/`opacity`. Jangan memakai `transition: all`. `will-change` hanya bila terlihat pergeseran 1 px. Animasi `blur()` < 20 px | — | web.dev optimize-cls (transform) V. Sisanya P | V/P |
| Popover tumbuh dari pemicunya (`transform-origin`). Modal tetap di tengah | Base UI menyediakan variabel origin | — | P |
| `prefers-reduced-motion`: gerak dimatikan atau diganti fade. Spinner tidak berputar (`motion-reduce:`) | Varian Tailwind `motion-reduce`/`motion-safe` | [WCAG 2.3.3 C39](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html), [Tailwind](https://tailwindcss.com/docs/hover-focus-and-other-states) | V |
| Animasi bisa diinterupsi. Transisi CSS (`data-starting-style`/`data-ending-style` Base UI) lebih baik daripada keyframe untuk buka dan tutup | — | — | P |

## 12. Checklist manual di URL preview

Pengganti tes (W12). Setiap branch yang mengubah layar menjalankan **checklist umum** ditambah
**checklist per layar**. Hasilnya ditulis singkat di deskripsi PR (✓ / ✗ / n.a.).

### 12.1 Checklist umum

Ukuran layar dan mode:
1. **Ponsel 360 px** (DevTools device mode, ditambah satu ponsel nyata iOS atau Android),
   **desktop 1280 px**, dan **lebar 320 px** (WCAG 1.4.10, tanpa scroll horizontal kecuali di dalam
   tabel).
2. **en + id**, **terang + gelap**, dan **satu preset gradient** (bila preset gradient
   dipertahankan).

Keyboard dan fokus:

3. Tab dari awal halaman:
   - link "Lewati ke konten" tampil;
   - semua kontrol tercapai dengan urutan logis;
   - ring fokus selalu terlihat dan tidak tertutup header, bottom nav, atau bar timer.
4. Dialog, drawer, dan sheet:
   - Esc menutup;
   - fokus kembali ke pemicu;
   - Back Android menutup form yang statusnya di URL.

Kontras:

5. Teks baru dicek dengan color picker DevTools (rasio terlihat). Token dari §3 tidak perlu dicek
   ulang. **Warna hex baru tanpa token tidak diterima.**

Layout shift dan responsivitas:

6. Buka DevTools → Rendering → aktifkan "Layout Shift Regions", throttling "Slow 4G", cache
   dimatikan.
7. Muat halaman, ganti halaman tabel, buka timer, dan ganti bahasa. Tidak boleh ada area biru
   berkedip di luar interaksi.
8. Panel Performance (live metrics) menunjukkan CLS ≤ 0.1 dan INP ≤ 200 ms untuk interaksi yang
   dicoba.

Tampilan dan teks:

9. Zoom browser 200%: tidak ada teks terpotong (WCAG 1.4.4).
10. Bookmarklet text spacing (1.4.12): tidak ada teks terpotong.
11. Emulasi `prefers-reduced-motion: reduce`: tidak ada gerak geser atau skala.

Data dan error:

12. **Data terburuk** (lewat data dev atau seed):
    - nama sangat panjang dan email tanpa spasi;
    - nama satu huruf;
    - field opsional kosong;
    - jumlah besar (1.234 task);
    - daftar kosong;
    - angka ekstrem (bobot 0,5% dan 99,5%).
    - (P)
13. Mode offline/error (DevTools → Network → Offline atau blokir request):
    - error tampil dengan `request_id` dan tombol coba lagi;
    - isian form tidak hilang.
14. Konsol bersih dan tidak ada error yang dilaporkan ke `/client-errors`.

### 12.2 Per layar

| Layar | Cek tambahan |
|---|---|
| Shell/navigasi | Bottom nav 3–5 item sesuai role. Item aktif punya `aria-current`. Safe area di iPhone. Sidebar Cmd/Ctrl+B. Badge review punya label teks |
| Pekerjaan saya | Tab `due` tersimpan di URL (refresh dan Back). Kartu tidak melompat saat data datang. Tenggat absolut sesuai locale |
| Detail task | Footer sticky tidak menutupi field yang fokus. Centang checklist terasa instan dan tetap tersimpan setelah refresh. Alasan revisi terlihat tanpa scroll. Ajukan review tidak terkirim dua kali bila tombol ditekan dua kali (cek tab Network: satu `Idempotency-Key`) |
| Timer | Angka tidak bergetar (tabular). Start di tab A terlihat di tab B setelah fokus. Pembaca layar tidak membacakan setiap detik. Bar tidak menggeser konten saat aplikasi dimuat |
| Antrean review + keputusan | Catatan wajib untuk revisi/tolak ditandai sebelum submit. Tolak meminta konfirmasi dengan fokus di "Kembali". Fokus pindah ke item berikut. Tidak ada warna merah untuk lama menunggu |
| Divisi / objective / KPI | Editor bobot: ketik "33,3" di `id` dan "33.3" di `en`. Total tampil sebagai teks. Submit dengan total ≠ 100 memfokuskan error. Aktual otomatis tidak bisa diedit dan berlabel teks |
| Dashboard | Angka sama dengan respons API (bandingkan di Network). Badge risiko berisi teks dan ikon. Grafik punya padanan teks. Grafik di-lazy-load (cek chunk di Network) |
| Project + buat dari template | Filter di URL. Pratinjau tanggal task sesuai `start_date`. Perubahan belum tersimpan memicu blocker |
| Tabel (Users, Audit, Project desktop) | Header `th scope`, `aria-sort` hanya di kolom aktif, caption ada. Sebelumnya/Berikutnya benar setelah refresh di halaman 3 (cursor di URL). Ganti filter kembali ke halaman 1. Data lama redup saat memuat. Link baris bisa dibuka di tab baru (klik tengah) |
| Form dialog/drawer (ponsel) | Keyboard virtual tidak menutupi field aktif. Input tidak memicu zoom iOS. Drawer bisa ditutup dengan X, swipe, Esc, dan Back. Tidak ada modal bertumpuk |
| Organisasi / user | Ubah role meminta konfirmasi. Email panjang terpotong rapi dan lengkap di detail |
| Knowledge | Konten berbahaya tidak dieksekusi (W7). Editor dimuat lazy. Panjang baris bacaan ±65ch |
| Settings | Ganti bahasa langsung berlaku tanpa reload dan tersimpan di server (refresh tetap). Ganti tema tanpa flash saat reload |

### 12.3 Arsitektur informasi

Dicek di layar yang berjalan pada **360 px** dan **1280 px**, dengan role yang relevan. Aturan dan
tingkat temuan di §16.

- [ ] Setiap halaman punya satu tujuan dan satu `<h1>` unik; halaman saudara IA-36 berbagi `<h1>`
  objek dan dibedakan oleh link aktif dan judul tab (IA-1).
- [ ] Dialog/drawer tidak berisi tabel, tab, link ke halaman lain, atau dialog kedua (IA-2).
- [ ] Item navigasi adalah area, bukan record atau aksi (IA-3).
- [ ] Halaman daftar di-scroll sampai bawah: tidak ada field pengaturan atau tombol Simpan di luar
  filter dan baris (IA-4, IA-21, IA-33).
- [ ] Filter tabel memakai kontrol filter, bukan tab (IA-5).
- [ ] Halaman pengaturan tidak berisi perintah alur kerja atau opsi milik satu objek (IA-6, IA-7).
- [ ] Sebagai staff: bagian organisasi tidak terlihat, URL-nya tidak bisa dibuka, PATCH-nya 403
  (IA-8, IA-9).
- [ ] Pengaturan pribadi ada di `/settings`, terbuka dari menu user (1280 px) dan "Lainnya" (360 px)
  (IA-34).
- [ ] Bahasa dan tema awal mengikuti browser/OS (IA-10).
- [ ] Ubah zona waktu atau masa retensi log audit: akibatnya disebut sebelum disimpan (IA-11).
- [ ] 360 px hanya bottom nav (3–5 item); 1280 px hanya sidebar (≤ 2 level, ≤ 10 item); urutan
  sama di semua halaman, satu item aktif (IA-12, IA-13, IA-14).
- [ ] Halaman level ketiga punya breadcrumb; tidak ada level keempat (IA-13, IA-37).
- [ ] Dari detail task, KPI/project induk terbuka dengan satu klik (IA-15).
- [ ] Route `new`/`edit` punya tautan Kembali di atas (IA-16).
- [ ] Tab hanya untuk tampilan satu objek, maksimal 4, label kata benda paralel (IA-17, IA-18).
- [ ] Satu baris tab: URL berubah untuk semua tab atau tidak untuk satu pun; tab aktif ditandai dua
  cara (IA-19).
- [ ] Halaman saudara satu objek: header sama, tab mengganti URL, Back kembali ke tab sebelumnya,
  header tidak bergeser (IA-36).
- [ ] Setiap form tercantum di §8.2 dengan tempat yang sama (IA-20).
- [ ] Switch langsung tersimpan (cek dengan refresh); field teks butuh Simpan; tidak dicampur dalam
  satu grup (IA-22).
- [ ] Setiap bagian punya Simpan sendiri berlabel kata kerja + objek, tidak pernah disabled (IA-23).
- [ ] Pengaturan tampil sebagai ringkasan + "Ubah" per bagian, lebar terbatas di 1280 px (IA-24).
- [ ] Aksi destruktif hanya di "Zona berbahaya" paling bawah (IA-25).
- [ ] Dua halaman sejenis berdampingan memakai kerangka yang sama; footer dialog seragam (IA-26,
  IA-27, IA-28).
- [ ] 360 px: list → detail → Kembali mempertahankan filter dan posisi scroll (IA-29).
- [ ] 360 px: panel pendukung di bawah konten utama atau di bottom sheet (IA-30).
- [ ] 360 px dan 320 px: tab tidak terpotong dan tidak overflow horizontal (IA-31).
- [ ] 360 px: form panjang tampil layar penuh, satu kolom, keyboard sesuai data (IA-32).
- [ ] Halaman daftar: satu daftar utama, paling banyak satu tombol primary (IA-35).
- [ ] Layar yang diubah branch ini punya baris di `v2/web/PLAN.md` §4 (IA-38).

### 12.4 Penulisan UI

Dicek di layar yang berjalan pada **360 px** dan **1280 px**, dalam `en` dan `id`. Aturan dan
tingkat temuan di §17.

- [ ] Teks non-input berupa label + nilai, bukan kalimat naratif; kata kunci di depan (W-1, W-2).
- [ ] Judul, heading, label, dan tombol tanpa titik/titik dua di akhir dan dalam sentence case
  (W-3, W-29).
- [ ] Heading satu level paralel dan berupa kata benda (W-4).
- [ ] Tidak ada paragraf aturan sistem atau subjudul deskriptif yang permanen di layar utama;
  aturan ada di popover "?" yang bisa dibuka dengan tap dan keyboard (W-5, W-6, W-36).
- [ ] Tidak ada teks yang menunjuk posisi layar atau jalur menu (W-7).
- [ ] Label switch hanya menyebut keadaan ON (W-8).
- [ ] Isi satu data ke daftar kosong: tidak ada informasi penting yang hilang (W-9).
- [ ] Persen dalam satu layar punya jumlah desimal yang sama, dibulatkan (W-10).
- [ ] Request diblokir: angka hitungan tidak menjadi `0` (W-11).
- [ ] Tenggat selalu memuat tanggal; waktu relatif punya waktu persis yang bisa dibuka (W-12).
- [ ] Rentang tanggal memakai "to"/"sampai", tanpa ordinal (W-13).
- [ ] Indikator perubahan kecil tidak disorot (W-14).
- [ ] Nama objek sama di navigasi, `<h1>`, tombol, dan toast, sesuai glosarium §17.4 (W-15).
- [ ] Error memakai kata label field; satu kosakata per alur; satu gaya label per form (W-16,
  W-17).
- [ ] Ganti bahasa: tidak ada string terpotong atau plural salah (W-18).
- [ ] Tidak ada "we/our/kami", "please/silakan/mohon", "sorry/oops/maaf/ups", `!`, atau
  "successfully/berhasil" (W-19, W-20).
- [ ] Satu layar tidak mencampur "saya" dan "Anda" di luar nama navigasi (W-21).
- [ ] Tidak ada tanda tulisan AI, kalimat yang mendeskripsikan diri, atau candaan (W-22, W-23).
- [ ] Empty state: judul + maksimal satu kalimat + satu aksi (W-24).
- [ ] Kirim form kosong/salah: error di bawah field menyebut perbaikannya (W-25).
- [ ] Request diblokir: pesan gagal spesifik + Coba lagi, tanpa penyebab karangan (W-26).
- [ ] Toast hanya bila hasil tidak terlihat; berisi fakta + paling banyak satu aksi (W-27).
- [ ] `AlertDialog`: judul aksi + objek, isi akibat, tombol kata kerja + objek + Batal (W-28).
- [ ] Tombol utama kata kerja + objek; satu primary per view; merah hanya untuk destruktif serius
  (W-30, W-31).
- [ ] Tidak ada "click/tap/klik/ketuk" atau "click here/klik di sini"; tautan menyebut tujuan (W-32,
  W-33).
- [ ] Progres dan risiko terpisah; risiko kata + warna + ikon dari set tetap (W-34, W-35).
- [ ] Chip tanggal (terlambat, belum diperbarui) terpisah dari badge risiko (W-37).
- [ ] Pengingat berisi jumlah + satu aksi (W-38).

### 12.5 Field dan picker

Dicek di layar yang berjalan pada **360 px** dan **1280 px**, terang dan gelap, dengan keyboard dan
sentuhan. Aturan di §8.6.

- [ ] Input, select, combobox, textarea, date picker, dan tombol di samping field: radius, tinggi,
  border, ring fokus, error, dan disabled sama (F-1).
- [ ] Tidak ada picker OS/browser untuk pilihan, tanggal, waktu, bulan, atau warna di Chrome, Safari,
  dan Firefox (F-2, F-12, F-13).
- [ ] Ubah `--radius` di DevTools: field, tombol, dan kartu ikut berubah; tidak ada `rounded-[...]`
  (F-3).
- [ ] `bun run lint` menolak `<select>`, `<input type="date">`, `<datalist>`, dan `rounded-` pada field
  di luar `src/components/ui` (F-4).
- [ ] 360 px: target di field dan popup ≥ 24×24 px, field sekitar 44 px tinggi (F-5).
- [ ] Picker orang mencari di server dengan `limit`, request basi dibatalkan, tidak ada daftar penuh
  saat halaman dimuat (F-6).
- [ ] Semua field pilihan dan tanggal bisa diisi dengan keyboard; fokus kembali ke trigger (F-7).
- [ ] Pembaca layar membaca label dan error; label chip dan kalender diterjemahkan (F-8).
- [ ] Tanggal bisa diketik dengan petunjuk format sesuai locale; kalender membuka bulan yang diketik
  (F-9).
- [ ] Ganti bahasa: bulan, hari, awal minggu, dan format input ikut berubah (F-10).
- [ ] Zona browser lain: tanggal tersimpan dan tampil sama dengan yang dipilih; payload `YYYY-MM-DD`
  (F-11).
- [ ] 360 px: picker besar terbuka sebagai bottom sheet berjudul label field; 1280 px: popover (F-14).
- [ ] Slow 4G: membuka kalender pertama kali tanpa layout shift; chunk kalender tidak dimuat di awal
  (F-15, F-16).
- [ ] Wajib = `*` + "* Wajib" di awal form; tanpa "(opsional)"; error di bawah petunjuk (F-17).

### 12.6 Halaman detail

Dicek di layar yang berjalan pada **360 px** dan **1280 px**, terang dan gelap, dengan keyboard dan
sentuhan, dengan role yang relevan. Aturan dan tingkat temuan di §18.

- [ ] Route detail merender `DetailPage`; header, fakta, dan panel di posisi yang sama di semua
  detail (D-29).
- [ ] Header: judul, status, ID salin, pemilik, satu aksi utama teks, sisanya di "Lainnya" (D-1).
- [ ] Fakta kunci ≤ 5 pasangan dalam `<dl>` (D-2).
- [ ] 1280 px: panel samping tanpa Simpan/aksi final; field kosong dilipat (D-3).
- [ ] Bagian pertama adalah yang paling sering dipakai role itu (D-4).
- [ ] Tab hanya untuk bagian berat, ≤ 4, dengan hitungan, di URL, tidak terpotong di 360/320 px
  (D-5, D-6).
- [ ] Inline edit: Enter/Esc bekerja; masuk mode edit tidak menggeser bagian (D-7).
- [ ] Setelah simpan tetap di bagian yang sama; perubahan muncul di aktivitas (D-8).
- [ ] Dua tab, simpan berurutan: 412 tampil, isian tetap ada (D-9).
- [ ] Hapus/tutup/arsip dengan konfirmasi berlabel aksi; klik ganda = satu `Idempotency-Key`
  (D-10).
- [ ] Bar Setujui/Tolak sticky hanya di halaman review (D-11).
- [ ] Daftar anak ≤ 20 baris + "Lihat semua (n)" (D-12).
- [ ] Aktivitas: filter, urutan, event digabung, paging kursor (D-13).
- [ ] Request aktivitas diblokir: hanya bagian itu yang error + Coba lagi (D-14).
- [ ] Composer terjangkau; tautan komentar membuka komentar itu (D-15).
- [ ] Objective/KPI menampilkan sumber progres (D-16).
- [ ] URL dengan bagian/tab membuka bagian yang sama di tab baru (D-17).
- [ ] Judul tab browser `<Nama> – <Modul> – Palemo` (D-18).
- [ ] 1280 px breadcrumb dengan `aria-current`; 360 px satu tautan induk; tidak pernah keduanya
  (D-19).
- [ ] Back dari detail memulihkan filter dan posisi gulir daftar (D-20).
- [ ] Prev/next (bila ada) mengikuti daftar terfilter asal (D-21).
- [ ] 360 px: satu kolom, panel samping di bawah, "Tampilkan lainnya" (D-22).
- [ ] 360 px: aksi utama di bar bawah dengan safe-area; sheet yang diubah meminta konfirmasi saat
  ditutup (D-23, D-24).
- [ ] Slow 4G: skeleton seukuran konten, tombol tidak menggeser judul (D-25).
- [ ] ID acak dan ID terlarang: halaman "tidak tersedia" yang sama, status HTTP sama (D-26).
- [ ] Record ditutup/diarsip/objective tahun lalu: satu banner, tanpa kontrol edit (D-27).
- [ ] Aksi sesuai `permissions` per role; PATCH aksi tersembunyi → 403 (D-28).

## 13. Keputusan desain (ditetapkan 2026-12-11)

**Status (2026-12-11):** pemilik produk meminta pekerjaan berjalan sampai gelombang 5 tanpa
menunggu instruksinya lagi. Karena itu semua keputusan di bawah **ditetapkan memakai kolom
Usulan**, dengan satu pengecualian: **K-UX2 memakai DM Sans untuk teks + Manrope untuk judul dan
semua angka yang berubah/rata**, karena D1 (keputusan eksplisit pemilik: gaya aplikasi lama)
lebih kuat daripada usulan riset. Keputusan ini boleh diubah pemilik kapan saja.


| # | Keputusan | Usulan | Dampak bila ditunda |
|---|---|---|---|
| K-UX1 | Halaman awal supervisor: Divisi saya atau Antrean review | Divisi saya, dengan kartu review di atas | Navigasi dan urutan bottom nav |
| K-UX2 | Font isi teks: tetap DM Sans (tanpa `tnum`) + Manrope untuk angka, atau Manrope untuk semua | **Manrope untuk semua** (satu file variable, `tnum` tersedia, lebih ringan). Keputusan visual pemilik produk | Token font, preload, CLS |
| K-UX3 | Preset tone di v2: kelima preset solid dipertahankan? gradient (butuh F9/F10)? tema custom (butuh validasi kontras F11 di API dan web)? Preset per tenant atau per user? | 5 preset solid + varian gelap. Gradient hanya untuk sidebar/brand. Tema custom ditunda | Token, form settings, validasi API |
| K-UX4 | Mode gelap: varian per tone (§3.3 D5) atau abu-abu netral seperti aplikasi lama | Varian per tone | Token gelap |
| K-UX5 | Tempat preferensi tema: server (`/me`, seperti locale) atau `localStorage` | `localStorage` untuk render awal + sinkron ke `/me`. Script inline butuh hash CSP | Flash tema, CSP |
| K-UX6 | Zona waktu tampilan (WIB/WITA/WIT): zona tenant, zona browser, atau per user. Juga: "hari ini" untuk `due=today` dihitung di zona mana (API) | Zona tenant di API + tampilan zona browser dengan label zona di audit | Tenggat, filter hari ini, audit |
| K-UX7 | Presisi bobot KPI (bulat atau 1 desimal) dan pembulatan "bagi rata" (100/3) | 1 desimal. Sisa pembulatan diberikan ke KPI pertama | Editor bobot, validasi API |
| K-UX8 | Undo: endpoint restore untuk soft delete; boleh menarik pengajuan review; jendela undo untuk "Setujui" | Restore + tarik pengajuan: ya. Undo setujui: tidak (append-only) | Pola §6.4 |
| K-UX9 | Kolom yang bisa di-sort per endpoint (cursor membutuhkan sort stabil + `id`), dan apakah ada endpoint yang memberi `total` | Sort hanya di kolom yang di-index. `total` tidak ada di v1 | Tabel §9 |
| K-UX10 | Sumber angka badge "Menunggu review" (count di `/me` atau endpoint ringan) | Field `pending_reviews_count` di `/me`, atau endpoint `/me/counters` | Bottom nav, CLS badge |
| K-UX11 | Start timer saat timer lain aktif: otomatis pindah atau konfirmasi | Otomatis berhenti dan pindah, dengan toast "Timer X dihentikan" + Urungkan | Alur timer |
| K-UX12 | Format durasi timer `id`: "1.05.09" (Intl) atau "1:05:09" | "1:05:09" untuk semua locale (format jam digital umum) | Konsistensi |
| K-UX13 | Penanda field: tandai yang opsional atau yang wajib | **Diputuskan pemilik 2026-12-11: tandai yang wajib** — tanda bintang (*) sebelum/ sesudah label dengan teks tersembunyi "wajib"/"required" untuk pembaca layar, keterangan "* wajib diisi" di awal form, dan atribut `required` HTML | Semua form |
| K-UX14 | Mengirim Web Vitals (CLS/INP/LCP) lewat `POST /events` (allowlist) untuk mengukur p75 di produksi | Ya, sampel kecil | Tanpa ini, target CLS/INP tidak bisa diverifikasi di lapangan |
| K-UX15 | Ponsel: "Muat lagi" (infinite) atau Sebelumnya/Berikutnya | "Muat lagi" untuk daftar kartu. Tabel desktop memakai tombol | Pola daftar |
| K-UX16 | Komponen field dan picker: tampilan field, picker bawaan browser, skala radius, penjaga lint | **Keputusan pemilik 2026-12-12 (bukan usulan):** (a) radius, tinggi, padding, border, fokus, error, dan disabled seragam di input, select, combobox, textarea, date picker, dan tombol di samping field; (b) tanpa picker bawaan browser: `Select` untuk sedikit pilihan, `Combobox` untuk daftar panjang/dicari, tanggal = shadcn `Calendar` dalam `Popover` (desktop) atau `Drawer` (ponsel), sama untuk waktu, bulan, warna; (c) satu skala radius: field dan tombol `rounded-lg` (`--radius-lg` = `--radius`), kartu/panel/dialog `rounded-xl` (`--radius-xl`), tanpa `rounded-[...]`, `features/`/`shared/` tidak menimpa radius field; (d) ESLint `no-restricted-syntax` menolak `<select>`, `<input type=date\|time\|datetime-local\|month\|week\|color>`, `<datalist>`, dan `className` berisi `rounded-` pada field di luar `src/components/ui`. Aturan: §8.6 | Semua form, `eslint.config.js` |

## 14. Catatan konflik dengan PLAN dan hal yang belum terverifikasi

- `v2/web/PLAN.md` §5 masih menyebut `*.test.tsx` dan `*.module.css` di setiap fitur. Ini
  bertentangan dengan W12 (tanpa tes) dan W7 (Tailwind). Perlu dirapikan di PLAN (tidak diubah di
  sini).
- PLAN §1 menyebut "font Manrope". Aplikasi lama sebenarnya memakai DM Sans untuk isi teks
  (lihat K-UX2).
- shadcn/ui saat ini memakai komponen **Toast** (primitif Base UI). Halaman "Sonner" di dokumentasi
  shadcn menampilkan Toast. Komponen Drawer memakai Base UI, dan Vaul tidak dipakai lagi. Pakai
  komponen shadcn saat ini; jangan menambah `sonner`/`vaul`.
- Belum terverifikasi dan harus dicek di W0/W1:
  - `viewport-fit=cover` di iOS;
  - perilaku tombol Back pada Dialog Base UI di Android;
  - apakah Toast Base UI berhenti saat hover/fokus;
  - pengelompokan jeda Tooltip Base UI;
  - apakah `Field` shadcn memasang `aria-describedby` otomatis;
  - ukuran font default `Input` shadcn di ponsel (harus ≥ 16 px);
  - sintaks token gradient di Tailwind 4;
  - API blocker TanStack Router;
  - dukungan `enterkeyhint`;
  - kebijakan CSP untuk style inline Base UI (sudah tercatat di PLAN §8).

## 15. Koreksi atas klaim sebelumnya

| Klaim | Verdict | Yang benar |
|---|---|---|
| Target sentuh minimal 44×44 px, WCAG 2.2 mewajibkan 24×24 | **Disesuaikan** | WCAG 2.2 **2.5.8 (AA)** mewajibkan 24×24 CSS px dengan pengecualian (spacing, ekuivalen, inline, UA, esensial). 44×44 adalah **2.5.5 (AAA)** dan **default** Apple (minimum Apple 28×28 pt). Android 48×48 dp. Jadi 44 px adalah standar Palemo untuk target utama, bukan kewajiban WCAG |
| Bottom navigation 4–5 item di ponsel | **Dikoreksi** | Material/Android: **3–5** tujuan. Apple tidak memberi angka untuk iPhone (hanya "sedikit tab lebih mudah" dan "hindari overflow"). Palemo memakai 4–5 per role, masih di dalam 3–5 |
| CLS ≤ 0.1 di p75 | **Benar** | Plus: dipisah mobile/desktop. Buruk > 0.25. Nilai yang dipakai adalah session window terbesar. Shift ≤ 500 ms setelah input tidak dihitung |
| INP ≤ 200 ms | **Benar** | Butuh perbaikan 200–500 ms, buruk > 500 ms, di p75. Hanya klik, tap, dan tombol keyboard yang dihitung |
| Animasi 150–250 ms | **Disesuaikan** | NN/g: sebagian besar 100–400 ms. Umpan balik kecil ±100 ms. Modal 200–300 ms. Masuk lebih lama dari keluar. 150–250 ms hanya cocok untuk dropdown/popover (praktisi) |
| Teks Indonesia sering lebih panjang dari Inggris | **Sebagian / bukti lemah** | Tidak ada data primer khusus bahasa Indonesia. Satu sumber non-formal menyebut ±20%. Data W3C/IBM: label pendek bisa 200–300% (bahasa Eropa). Aturan: +50% ruang untuk label pendek, tanpa lebar tetap |
| `font-display: optional` + `size-adjust` mencegah shift font | **Sebagian benar** | `optional` mencegah swap (font bisa tidak dipakai di kunjungan pertama bila terlambat). `size-adjust` dan override metrik dipakai untuk mencocokkan fallback, dan relevan terutama dengan `swap`. `size-adjust` didukung Safari 17+, `ascent-override` belum di Safari. Palemo: self-host + preload + `optional` + fallback fontaine |
| `scrollbar-gutter: stable` | **Benar, dengan batas** | Hanya berpengaruh pada scrollbar klasik (Windows, macOS "selalu tampil"), tidak pada overlay. Baseline 2024 (Safari 18.2) |
| `placeholderData: keepPreviousData` menjaga data lama tetap tampil | **Benar** | Pakai `isPlaceholderData` untuk meredupkan tabel dan menonaktifkan Berikutnya, dan `isFetching` untuk indikator |
| Skeleton lebih baik daripada spinner | **Disesuaikan** | Bergantung durasi dan cakupan. < 1 s: tanpa indikator. 2–10 s: skeleton (muat halaman penuh) atau spinner (satu modul). > 10 s: progress bar. Skeleton harus berisi placeholder konten, bukan frame kosong |
| Undo lebih baik daripada konfirmasi untuk aksi yang bisa dibalik | **Benar** | Konfirmasi untuk aksi berdampak besar yang tidak bisa dibalik. Label tombol spesifik. Di Palemo, keputusan review tidak bisa dibalik |
| Label di atas field, bukan placeholder sebagai label | **Benar** | NN/g: label di atas untuk ponsel dan form pendek. Satu kolom. Placeholder juga wajib 4.5:1 (WCAG 1.4.3) |
| Validasi saat blur dan submit | **Disesuaikan** | NN/g: jangan menandai field kosong hanya karena dilewati. Validasi blur hanya bila field sudah diubah. Validasi submit untuk semua. Setelah error, validasi ulang saat mengetik (praktisi) |
| Tanggal relatif, absolut di tooltip | **Disesuaikan** | Relatif untuk yang baru dan "lama menunggu". Absolut untuk tenggat dan yang > ±7 hari. Tooltip/`title` tidak tersedia di layar sentuh, jadi waktu absolut juga ditampilkan sebagai teks di detail dan riwayat |
| Warna tidak boleh menjadi satu-satunya sinyal | **Benar** | WCAG 1.4.1 level **A**. Berlaku juga untuk grafik, field wajib, dan field error |

## 16. Arsitektur informasi

Dasar: [`research/ia-and-ui-writing.md`](research/ia-and-ui-writing.md) (semua halaman diakses
2026-12-12). Setiap aturan merujuk rekomendasi riset (R-n, §5.3 riset) dan sumber primernya. ID
temuan riset ditulis "riset IA-05" agar tidak tertukar dengan ID aturan di bawah. Aturan ini hanya
menetapkan **tempat**; bentuk komponen tetap mengikuti §5, §8, dan §9.

Status mengikuti §0, dipetakan dari legenda riset: riset **V** → **V** (halaman dibuka
2026-12-12), riset **V†**/**S** → **S**, riset **I** (inferensi) → **S**, riset **K** (skill
`better-writing`) → **P**. Aturan yang tidak berasal dari riset ditandai "aturan proyek".

**Tingkat temuan** (untuk auditor):
- **Tinggi**: menyesatkan atau menghalangi tugas; pengaturan dicampur ke halaman daftar/tabel;
  penjelasan sistem sebagai paragraf permanen di layar utama.
- **Sedang**: pelanggaran aturan yang jelas dan memperlambat tugas, misalnya kalimat naratif
  menggantikan label, presisi yang tidak dibutuhkan, istilah tidak konsisten, nada asisten, atau
  penempatan/nesting yang salah.
- **Rendah**: hal kecil yang tidak memperlambat tugas.

Cara cek: semua aturan dicek di layar yang berjalan (URL preview) pada **360 px** dan **1280 px**,
dengan role yang relevan. Checklist ringkasnya ada di §12.3.

### 16.1 Satu tujuan per halaman

**IA-1 — Satu halaman, satu pekerjaan**
- Lakukan: setiap route punya satu tujuan dan satu `<h1>` unik yang menyebut tujuan itu. Form
  panjang dipecah per bagian atau per halaman.
- Jangan: dua pekerjaan berbeda dalam satu halaman (mis. daftar + konfigurasi). Dua route dengan
  `<h1>` yang sama.
- Pengecualian (diputuskan 2026-12-12, F-r5-008): halaman saudara satu objek (IA-36, mis.
  Organisasi › Divisi / Pengaturan, Integrasi Ecopa › Konfigurasi / Sinkronisasi akun, Divisi ›
  Objective / Anggota / Tim) berbagi `<h1>` objek. Nama unik route itu ada di link aktif navigasi
  halaman saudara (`aria-current="page"`) dan di judul tab "‹halaman› – ‹objek› – Palemo"; dua
  halaman saudara tidak boleh punya judul tab yang sama.
- Cek: sebut tujuan halaman dalam satu frasa kerja ("mengelola user"). Bila butuh kata "dan" untuk
  dua hal yang tidak berhubungan, itu temuan. Bandingkan `<h1>` antarroute; untuk halaman saudara
  IA-36 bandingkan judul tab dan link aktif.
- Sumber: R-2, R-3; [GOV.UK – Structuring forms](https://www.gov.uk/service-manual/design/form-structure)
  (riset IA-01), [GOV.UK DS – Question pages](https://design-system.service.gov.uk/patterns/question-pages/)
  (riset IA-02).
- Status: V

**IA-2 — Modal berisi satu tugas pendek**
- Lakukan: modal/dialog hanya untuk satu tugas pendek atau konfirmasi.
- Jangan: tabel, daftar panjang, tab, atau langkah bernavigasi di dalam modal. Modal di atas modal
  (pengecualian: "Buang perubahan?", §8.2).
- Cek: buka setiap dialog dan drawer. Tidak ada tabel, tab, atau link ke halaman lain, dan tidak
  ada dialog kedua yang terbuka dari dalamnya.
- Sumber: R-7; [Apple HIG – Modality](https://developer.apple.com/design/human-interface-guidelines/modality)
  (riset IA-04), [Atlassian DS – Modal dialog](https://atlassian.design/components/modal-dialog/usage)
  (riset IA-11, IA-41).
- Status: V

**IA-3 — Navigasi utama berisi area, bukan record atau aksi**
- Lakukan: item sidebar dan bottom nav adalah area tingkat atas (Pekerjaan saya, Project, User).
- Jangan: item navigasi ke satu record ("Project Q3") atau ke satu aksi ("Buat task").
- Cek: daftar item navigasi tiap role; semuanya kata benda area.
- Sumber: R-4; [M3 – Navigation bar](https://m3.material.io/components/navigation-bar/guidelines)
  (riset IA-03), [Apple HIG – Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)
  (riset IA-31).
- Status: V

### 16.2 Halaman daftar vs pengaturan

**IA-4 — Halaman daftar hanya berisi daftar**
- Lakukan: tabel/list + filter + aksi baris + satu aksi utama.
- Jangan: form konfigurasi atau bagian pengaturan di atas, di samping, atau di bawah tabel.
- Cek: scroll halaman daftar sampai bawah. Tidak ada field input atau tombol Simpan di luar filter
  dan baris.
- Sumber: R-2; [GOV.UK DS – Summary list](https://design-system.service.gov.uk/components/summary-list/)
  (riset IA-06), penerapan [GOV.UK – Structuring forms](https://www.gov.uk/service-manual/design/form-structure)
  (riset IA-07, inferensi).
- Status: S

**IA-5 — Filter memakai kontrol filter, bukan tab**
- Lakukan: filter tabel memakai `Select`/`Combobox`/chip filter yang tersimpan di URL (§9.2).
- Jangan: tab sebagai filter tabel ("Semua / Aktif / Selesai" sebagai `Tabs`).
- Cek: setiap kontrol berbentuk tab di halaman daftar mengganti tampilan objek, bukan menyaring
  baris yang sama.
- Sumber: R-2; [Atlassian DS – Tabs](https://atlassian.design/components/tabs/usage) (riset IA-12,
  inferensi dari bagian yang diringkas).
- Status: S
- Konflik: §12.2 menyebut "Tab `due`" di Pekerjaan saya. Itu filter; sampai diputuskan, bentuknya
  dicatat sebagai temuan sedang, bukan diubah di sini.

**IA-6 — Pengaturan untuk hal yang jarang diubah, tanpa perintah alur kerja**
- Lakukan: halaman pengaturan berisi konfigurasi perilaku dan preferensi yang jarang diubah.
- Jangan: perintah alur kerja (buat task, ajukan review, impor) atau record yang sering diedit di
  halaman pengaturan.
- Cek: setiap tombol di halaman pengaturan mengubah konfigurasi, bukan membuat atau memproses
  record.
- Sumber: R-3; [Microsoft – App settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings)
  (riset IA-05, IA-10).
- Status: V

**IA-7 — Opsi milik satu objek diedit di objek itu**
- Lakukan: target KPI, bobot, reviewer, dan anggota objective/project diedit di halaman objeknya.
  Pengaturan organisasi hanya memuat default dan kebijakan seluruh tenant.
- Jangan: daftar opsi per objek di halaman pengaturan.
- Cek: setiap field di pengaturan organisasi berlaku untuk seluruh tenant, bukan untuk satu objek.
- Sumber: R-3; [Apple HIG – Settings](https://developer.apple.com/design/human-interface-guidelines/settings)
  (riset IA-09), [Asana – Organization settings](https://help.asana.com/s/article/managing-organization-settings?language=en_US)
  (riset AS-2).
- Status: V

### 16.3 Pengaturan per user vs per organisasi

**IA-8 — Dua area pengaturan yang terpisah**
- Lakukan: pengaturan pribadi (profil, bahasa, tema) di area per user yang terbuka untuk semua role.
  Pengaturan organisasi di area admin dengan judul sendiri.
- Jangan: satu halaman atau satu tombol Simpan yang mencampur keduanya.
- Cek: masuk sebagai staff dan sebagai admin. Staff tidak melihat bagian organisasi. Setiap halaman
  pengaturan hanya memuat satu cakupan. Di tab Network, satu Simpan tidak mengirim ke endpoint user
  dan endpoint organisasi sekaligus.
- Sumber: R-1; [Linear – Members and roles](https://linear.app/docs/members-roles) (riset L-3),
  [Linear – Preferences](https://linear.app/docs/account-preferences) (riset L-4),
  [GitHub Docs – Managing organization settings](https://docs.github.com/en/organizations/managing-organization-settings)
  (riset GH-1), [Asana – Admin console](https://help.asana.com/s/article/how-to-access-the-admin-console?language=en_US)
  (riset AS-1). Pedoman desain tidak membahas topik ini; buktinya dari dokumentasi aplikasi.
- Status: V

**IA-9 — Menyembunyikan bagian admin bukan otorisasi**
- Lakukan: bagian organisasi tidak dirender untuk non-admin, dan API menolak perubahannya (403).
- Jangan: hanya menyembunyikan menu atau tombol.
- Cek: buka URL pengaturan organisasi langsung sebagai staff → halaman tidak tersedia. Kirim ulang
  request PATCH dari DevTools sebagai staff → 403.
- Sumber: R-1 (aturan proyek di `AGENTS.md`); [Linear – Members and roles](https://linear.app/docs/members-roles)
  (riset L-3).
- Status: V

**IA-10 — Preferensi pribadi mengikuti sistem secara default**
- Lakukan: bahasa dan tema awalnya dari browser/OS, dengan override per user.
- Jangan: menambah pengaturan yang tidak dibutuhkan atau menduplikasi pengaturan sistem.
- Cek: profil browser baru dengan bahasa Indonesia dan mode gelap membuka aplikasi dalam `id` dan
  tema gelap tanpa memilih apa pun.
- Sumber: R-23; [Apple HIG – Settings](https://developer.apple.com/design/human-interface-guidelines/settings)
  (riset IA-14, pemetaan ke Palemo adalah inferensi), [Linear – Preferences](https://linear.app/docs/account-preferences)
  (riset L-4).
- Status: S

**IA-11 — Perubahan organisasi yang berdampak luas diberi peringatan sebelum disimpan**
- Lakukan: sebelum menyimpan, sebut apa yang berubah bagi semua orang dan apakah bisa dibatalkan
  (mis. zona waktu menggeser "hari ini" dan tenggat; masa retensi yang lebih pendek menghapus entri
  audit lama).
- Jangan: menyimpan diam-diam. Menyamakan "sembunyikan" dengan "hapus permanen".
- Cek: ubah zona waktu organisasi dan masa retensi log audit. Konfirmasi dengan akibatnya muncul
  sebelum request dikirim.
- Sumber: R-21; [Asana – Organization settings](https://help.asana.com/s/article/managing-organization-settings?language=en_US)
  (riset AS-2, AS-3), [Atlassian – Custom fields](https://support.atlassian.com/platform-experiences/docs/add-custom-fields-to-projects-and-goals/)
  (riset AG-5).
- Status: V

### 16.4 Kedalaman dan lebar navigasi

**IA-12 — Satu navigasi utama per breakpoint, posisi tetap, satu item aktif**
- Lakukan: bottom nav di ponsel, sidebar mulai `md` (§5.2). Urutan item sama di semua halaman.
  Tepat satu item aktif.
- Jangan: bottom bar bersamaan dengan drawer/sidebar yang terlihat. Urutan item berubah per halaman.
- Cek: di 360 px hanya bottom nav yang terlihat; di 1280 px hanya sidebar. Pindah ke tiga halaman:
  urutan item sama dan satu item ber-`aria-current="page"`.
- Sumber: R-4, R-5; [M3 – Navigation drawer](https://m3.material.io/components/navigation-drawer/guidelines)
  (riset IA-22), [M3 – Navigation bar](https://m3.material.io/components/navigation-bar/guidelines)
  (riset IA-58).
- Status: V

**IA-13 — Sidebar maksimal dua level; breadcrumb di level ketiga**
- Lakukan: sidebar paling banyak dua level hierarki dan tidak disembunyikan secara default di
  desktop. Halaman yang lebih dari dua level menampilkan breadcrumb di header.
- Jangan: grup di dalam grup di sidebar. Halaman level ketiga tanpa breadcrumb.
- Cek: buka semua grup sidebar. Buka satu halaman level ketiga (mis. Project › nama project ›
  task): breadcrumb ada dan setiap segmen bisa diklik.
- Sumber: R-4; [Apple HIG – Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars)
  (riset IA-20), [Microsoft – Navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics)
  (riset IA-23).
- Status: V

**IA-14 — Lebar navigasi terbatas**
- Lakukan: bottom nav 3–5 item termasuk "Lainnya". Sidebar per role maksimal 10 item tingkat atas,
  dikelompokkan bila lebih dari 7.
- Jangan: menu hamburger sebagai satu-satunya jalan ke area inti di ponsel. Sidebar dengan semua
  halaman sebagai item datar.
- Cek: hitung item bottom nav dan sidebar untuk tiap role.
- Sumber: R-5, R-4; [M3 – Navigation bar](https://m3.material.io/components/navigation-bar/guidelines)
  (riset IA-21), [NN/g – Mobile navigation](https://www.nngroup.com/articles/mobile-navigation-patterns/)
  (riset IA-64), [Microsoft – NavigationView](https://learn.microsoft.com/en-us/windows/apps/design/controls/navigationview)
  (riset IA-25), [Microsoft – Navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics)
  (riset IA-23, IA-26).
- Status: V
- Konflik: Microsoft menyarankan hanya tombol menu di ≤ 640 px (riset IA-73). Palemo mengikuti NN/g
  dan M3 (bottom bar), sesuai R-5.

**IA-15 — Tautan lateral antar objek terkait**
- Lakukan: link langsung antar objek yang berhubungan (task ↔ KPI atau project induk, objective ↔
  KPI, review ↔ task).
- Jangan: memaksa pengguna kembali ke daftar untuk membuka objek terkait (*pogo-sticking*).
- Cek: dari detail task, buka KPI/project induknya dengan satu klik, tanpa Back.
- Sumber: R-4; [Microsoft – Navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics)
  (riset IA-24).
- Status: V

**IA-16 — Halaman buat/ubah punya tautan Kembali di atas**
- Lakukan: route `new`/`edit` menampilkan tautan Kembali di atas `<h1>`.
- Jangan: hanya mengandalkan tombol Back browser atau tombol Batal di bawah form.
- Cek: buka setiap route `new`/`edit`; tautan Kembali terlihat tanpa scroll.
- Sumber: R-7; [GOV.UK DS – Question pages](https://design-system.service.gov.uk/patterns/question-pages/)
  (riset IA-19).
- Status: V

### 16.5 Tab vs halaman terpisah

**IA-17 — Tab hanya untuk tampilan dari satu objek**
- Lakukan: tab untuk tampilan terkait dari satu objek (mis. objective: Ikhtisar / KPI / Anggota /
  Aktivitas).
- Jangan: tab untuk area tingkat atas, langkah wizard, filter (IA-5), atau konten yang perlu
  dibandingkan berdampingan.
- Cek: setiap set tab di aplikasi menampilkan bagian dari objek yang sama dengan header yang sama.
- Sumber: R-6; [GOV.UK DS – Tabs](https://design-system.service.gov.uk/components/tabs/) (riset
  IA-27), [M3 – Tabs](https://m3.material.io/components/tabs/guidelines) (riset IA-29),
  [Fluent 2 – Tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage)
  (riset IA-32).
- Status: V

**IA-18 — Maksimal 4 tab, label kata benda paralel, gaya seragam**
- Lakukan: paling banyak 4 tab, diurutkan menurut kepentingan. Label kata benda pendek yang
  paralel. Semua tab dengan ikon+teks atau semua tanpa ikon.
- Jangan: tab ke-5 atau lebih. Campuran label kata benda dan kata kerja ("KPI / Tambah anggota").
- Cek: hitung tab dan baca labelnya di setiap halaman detail.
- Sumber: R-6; [M3 – Tabs](https://m3.material.io/components/tabs/guidelines) (riset IA-29,
  IA-59), [Fluent 2 – Tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage)
  (riset IA-62).
- Status: V
- Konflik: Apple mengizinkan ≤ 5 untuk tab bar (riset IA-72), tetapi itu navigasi aplikasi, bukan
  tab dalam halaman.

**IA-19 — Tab yang mengganti URL dan tab dalam halaman tidak dicampur**
- Lakukan: tab yang mengganti URL dibuat sebagai `<nav>` berisi link dengan `aria-current="page"`.
  Tab yang tidak mengganti URL memakai `Tabs` (`role="tablist"`).
- Jangan: satu baris tab yang sebagian mengganti URL dan sebagian tidak. Tab di dalam tab.
- Cek: klik setiap tab. URL berubah untuk semua tab di baris itu, atau tidak untuk satu pun. Tab
  aktif ditandai minimal dua cara (mis. garis bawah + teks tebal).
- Sumber: R-6; [NN/g – Tabs, Used Right](https://www.nngroup.com/articles/tabs-used-right/) (riset
  IA-28).
- Status: V

### 16.6 Penempatan form

Aturan detail (inline, dialog, sheet, route, dan daftar form Palemo) sudah ada di **§8.2** dan tidak
diulang di sini. Bagian ini hanya menetapkan hubungan form dengan struktur halaman.

**IA-20 — Tempat setiap form ditentukan oleh §8.2**
- Lakukan: pilih tempat form dengan tabel keputusan §8.2. Form baru yang belum tercantum ditambahkan
  ke tabel "Penempatan form Palemo" di §8.2 sebelum dibangun.
- Jangan: menentukan tempat form per layar tanpa tercatat di §8.2.
- Cek: setiap form yang terlihat di layar tercantum di §8.2 dengan tempat yang sama.
- Sumber: R-7; [NN/g – Modal & Nonmodal](https://www.nngroup.com/articles/modal-nonmodal-dialog/)
  (riset IA-35), [GOV.UK DS – Question pages](https://design-system.service.gov.uk/patterns/question-pages/)
  (riset IA-37), [M3 – Dialogs](https://m3.material.io/components/dialogs/guidelines) (riset IA-70).
- Status: V
- Konflik: R-7 menyarankan drawer tidak dipakai untuk form (Atlassian, riset IA-42), sedangkan §8.2
  memakai `Sheet` samping untuk anggota/reviewer. §8.2 tetap berlaku sampai diputuskan.

**IA-21 — Form tidak tertanam di halaman daftar; inline edit hanya di halaman detail**
- Lakukan: form create dibuka dari aksi utama daftar (dialog atau route sesuai §8.2). Inline edit
  hanya untuk satu field di halaman detail.
- Jangan: form create yang selalu terbuka di atas atau di bawah tabel. Inline edit di dalam form.
- Cek: halaman daftar tanpa interaksi tidak menampilkan field form (selain filter).
- Sumber: R-2, R-7; [Atlassian DS – Inline edit](https://atlassian.design/components/inline-edit/usage)
  (riset IA-45).
- Status: V

### 16.7 Pola simpan per bagian

**IA-22 — Satu model simpan per jenis kontrol**
- Lakukan: switch dan select non-native tunggal langsung berlaku tanpa Simpan. Field teks, checkbox
  group, dan radio group memakai Simpan eksplisit. Menutup form yang berubah meminta konfirmasi
  (§8.5).
- Jangan: mencampur kontrol yang langsung berlaku dan yang butuh Simpan dalam satu grup. Switch yang
  baru berlaku setelah Simpan.
- Cek: ubah switch lalu refresh → nilai tetap. Ubah field teks lalu pindah halaman → muncul
  konfirmasi buang perubahan.
- Sumber: R-8; [NN/g – Toggle-Switch](https://www.nngroup.com/articles/toggle-switch-guidelines/)
  (riset IA-48), [Primer – Saving](https://primer.style/product/ui-patterns/saving/) (riset GH-3).
- Status: V
- Konflik: Microsoft menganggap semua pengaturan berlaku seketika (riset IA-52); Atlassian dan
  Primer memakai simpan eksplisit (riset IA-16, GH-3). Palemo memakai jalan tengah per jenis
  kontrol (R-8).

**IA-23 — Satu tombol Simpan per bagian, tidak pernah disabled**
- Lakukan: setiap bagian punya tombol Simpan sendiri dengan label kata kerja + objek ("Simpan zona
  waktu" / "Save time zone"). Validasi berjalan saat submit dan error tampil inline.
- Jangan: satu Simpan untuk beberapa bagian yang tidak berhubungan. Tombol Simpan disabled atau
  disembunyikan sampai isian valid.
- Cek: setiap bagian punya tombolnya sendiri. Klik Simpan dengan isian salah → error di dekat
  field, tombol tetap aktif.
- Sumber: R-8; [Primer – Saving](https://primer.style/product/ui-patterns/saving/) (riset GH-3),
  [Atlassian DS – Form](https://atlassian.design/components/form/usage) (riset IA-53).
- Status: V

**IA-24 — Ringkasan pengaturan dengan "Ubah" per bagian**
- Lakukan: halaman pengaturan menampilkan nilai sebagai key/value read-only dengan "Ubah" per
  bagian. "Ubah" membuka form yang sudah terisi. Setelah Simpan, kembali ke ringkasan dengan nilai
  baru. Satu kolom, judul per bagian, lebar maksimum ±1000–1100 px.
- Jangan: semua bagian dalam mode edit sekaligus. Bagian tanpa judul.
- Cek: di 1280 px, isi halaman tidak melebar penuh. Ubah satu bagian, simpan, lalu lihat nilai
  baru di ringkasan.
- Sumber: R-9; [GOV.UK DS – Check answers](https://design-system.service.gov.uk/patterns/check-answers/)
  (riset IA-47), [Microsoft – App settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings)
  (riset IA-55).
- Status: V

**IA-25 — Aksi destruktif di "Zona berbahaya" paling bawah**
- Lakukan: aksi destruktif (hapus organisasi, cabut token) dikumpulkan di bagian "Zona berbahaya"
  sebagai bagian terakhir, hanya untuk role yang berwenang.
- Jangan: tombol hapus di antara pengaturan biasa.
- Cek: scroll halaman pengaturan sampai bawah; aksi destruktif hanya ada di bagian terakhir.
- Sumber: R-9; [Linear – Teams](https://linear.app/docs/teams) (riset L-5),
  [GitHub Docs – Renaming an organization](https://docs.github.com/en/organizations/managing-organization-settings/renaming-an-organization)
  (riset GH-2).
- Status: V

### 16.8 Konsistensi pola antarlayar

**IA-26 — Hal yang sama memakai pola yang sama**
- Lakukan: halaman sejenis (daftar, detail, pengaturan) memakai kerangka yang sama: posisi judul,
  aksi utama, filter, dan pagination.
- Jangan: perbaikan lokal yang membuat satu layar berbeda dari layar sejenis.
- Cek: buka dua halaman daftar berdampingan (mis. Project dan User). Posisi judul, aksi utama,
  filter, dan pagination sama.
- Sumber: R-6, R-14; [NN/g – Consistency and Standards](https://www.nngroup.com/articles/consistency-and-standards/)
  (riset IA-56), [Microsoft – Navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics)
  (riset IA-60).
- Status: V

**IA-27 — Footer modal seragam**
- Lakukan: tombol utama di kanan, Batal di sebelah kirinya. Label tombol utama sesuai judul modal.
  Tombol tutup (X) selalu ada di header.
- Jangan: urutan tombol yang berbeda antarmodal. Tombol utama "OK".
- Cek: buka tiga dialog berbeda dan bandingkan footer dan header-nya.
- Sumber: R-17; [Atlassian DS – Modal dialog](https://atlassian.design/components/modal-dialog/usage)
  (riset IA-61).
- Status: V

**IA-28 — Pola dibangun dari komponen bersama**
- Lakukan: pakai komponen bersama (`Tabs`, `Dialog`, `Field`, header halaman). Bila butuh variasi,
  ubah komponen bersama.
- Jangan: varian satu kali di satu layar.
- Cek: header halaman, tab, dan footer dialog tampak identik di semua layar.
- Sumber: R-6; [GOV.UK – Making your service look like GOV.UK](https://www.gov.uk/service-manual/design/making-your-service-look-like-govuk)
  (riset IA-57).
- Status: V

### 16.9 Ponsel

**IA-29 — List → detail satu panel dengan Kembali**
- Lakukan: di ponsel daftar dan detail tampil bergantian. Kembali dari detail membawa ke daftar
  dengan posisi dan filter yang sama.
- Jangan: daftar dan detail dipaksa berdampingan di 360 px.
- Cek: di 360 px buka satu item dari daftar, lalu Kembali. Filter dan posisi scroll tetap.
- Sumber: R-5; [M3 – List-detail](https://m3.material.io/foundations/layout/canonical-layouts/list-detail)
  (riset IA-68).
- Status: V

**IA-30 — Panel pendukung pindah ke bawah konten utama atau ke bottom sheet**
- Lakukan: panel pendukung (ringkasan KPI, info samping) tampil di bawah konten utama atau di bottom
  sheet di ponsel.
- Jangan: panel pendukung di atas konten utama sehingga tugas utama terdorong ke bawah layar.
- Cek: di 360 px, konten utama halaman detail terlihat tanpa scroll melewati panel pendukung.
- Sumber: R-5; [Android – Canonical layouts](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts)
  (riset IA-69).
- Status: V

**IA-31 — Tab yang tidak muat menjadi select atau bagian bertumpuk**
- Lakukan: bila tab tidak muat di 360 px, tampilkan sebagai `Select` atau bagian bertumpuk.
- Jangan: tab terpotong atau tersembunyi di overflow scroll horizontal.
- Cek: di 360 px dan 320 px, semua label tab atau pilihan terlihat tanpa scroll horizontal.
- Sumber: R-6, R-24; [Fluent 2 – Tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage)
  (riset IA-74), [GOV.UK DS – Tabs](https://design-system.service.gov.uk/components/tabs/) (riset
  IA-66).
- Status: V

**IA-32 — Form panjang full-screen, satu kolom, input sesuai data**
- Lakukan: di ponsel, form panjang tampil sebagai halaman/layar penuh dengan tutup (X) dan Simpan.
  Satu kolom. `inputmode`/`type` sesuai data (§8.1).
- Jangan: form panjang di dialog kecil di ponsel.
- Cek: di 360 px buka form route (mis. KPI baru). Layar penuh, satu kolom, keyboard angka untuk
  field angka.
- Sumber: R-7, R-24; [M3 – Dialogs](https://m3.material.io/components/dialogs/guidelines) (riset
  IA-70), [GOV.UK – Structuring forms](https://www.gov.uk/service-manual/design/form-structure)
  (riset IA-65), [Atlassian DS – Form](https://atlassian.design/components/form/usage) (riset IA-75).
- Status: V

### 16.10 Penerapan Palemo

**IA-33 — Pengaturan organisasi di halaman pengaturannya sendiri**
- Lakukan: zona waktu organisasi, masa retensi log audit, dan tampilan organisasi berada di halaman
  pengaturan organisasi (admin), satu bagian per pengaturan dengan Simpan per bagian (IA-23).
- Jangan: menaruh pengaturan itu di atas atau di bawah daftar/tabel (divisi, user, log audit).
- Cek: sebagai admin, buka halaman Organisasi, User, dan Audit di 1280 px dan 360 px lalu scroll
  sampai bawah. Tidak ada field zona waktu, masa retensi, atau tema. Pengaturan itu terbuka dari satu
  tempat yang jelas di navigasi admin.
- Sumber: R-1, R-2, R-3; [Linear – Workspaces](https://linear.app/docs/workspaces) (riset L-1),
  [GitHub Docs – Managing organization settings](https://docs.github.com/en/organizations/managing-organization-settings)
  (riset GH-1), [Asana – Admin console](https://help.asana.com/s/article/how-to-access-the-admin-console?language=en_US)
  (riset AS-1).
- Status: V

**IA-34 — Pengaturan pribadi di menu user dan `/settings`**
- Lakukan: profil, bahasa, dan tema pribadi di route `/settings`, dibuka dari menu user di header
  desktop dan dari "Lainnya" di ponsel.
- Jangan: pengaturan pribadi di halaman Organisasi atau di halaman kerja.
- Cek: sebagai staff dan admin, `/settings` bisa dibuka dari menu user (1280 px) dan dari
  "Lainnya" (360 px), dan hanya memuat pengaturan pribadi.
- Sumber: R-1, R-23; [Linear – Preferences](https://linear.app/docs/account-preferences) (riset
  L-4), [Atlassian Support – Personal settings](https://support.atlassian.com/jira-software-cloud/docs/manage-your-jira-personal-settings/)
  (riset J-1).
- Status: V

**IA-35 — Halaman daftar = satu daftar utama + aksi utamanya**
- Lakukan: satu daftar utama dan satu aksi utama (mis. Project: tabel project + "Buat project";
  User: tabel user + "Tambah user").
- Jangan: dua daftar utama berdampingan, atau daftar + kartu konfigurasi.
- Cek: hitung daftar utama (1) dan tombol primary (≤ 1, §1 prinsip 7) di setiap halaman daftar.
- Sumber: R-2; [GOV.UK DS – Button](https://design-system.service.gov.uk/components/button/) (riset
  W-37), penerapan [GOV.UK – Structuring forms](https://www.gov.uk/service-manual/design/form-structure)
  (riset IA-07, inferensi).
- Status: S

**IA-36 — Halaman saudara satu objek berbagi header dan tab navigasi yang mengganti URL**
- Lakukan: halaman-halaman dari satu objek (mis. Divisi: ikhtisar `/division` dan anggota
  `/division/members`) memakai header objek yang sama (nama, status, aksi utama) dan navigasi tab
  yang mengganti URL (IA-19: `<nav>` + `aria-current="page"`).
- Jangan: header berbeda antarhalaman saudara. Halaman saudara yang hanya bisa dicapai lewat tombol
  di dalam konten.
- Cek: pindah antartab → URL berubah, header tidak bergeser (tanpa layout shift), Back kembali ke
  tab sebelumnya, tab bisa dibuka di tab browser baru (klik tengah).
- Sumber: R-6, R-4; [NN/g – Tabs, Used Right](https://www.nngroup.com/articles/tabs-used-right/)
  (riset IA-28), [Microsoft – Navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics)
  (riset IA-24).
- Status: V
- Konflik: GOV.UK dan Atlassian melarang komponen *tabs* untuk navigasi halaman (riset IA-27,
  IA-33). Karena itu tab ini dibangun sebagai navigasi (link), bukan `role="tablist"`.

**IA-37 — Kedalaman maksimum tiga level**
- Lakukan: hierarki paling dalam tiga level: area › objek › sub-objek (mis. Project › nama project
  › task). Level ketiga menampilkan breadcrumb (IA-13).
- Jangan: level keempat. Objek yang hanya bisa dicapai lewat objek lain bila bisa dicapai langsung
  dari areanya.
- Cek: breadcrumb di setiap halaman paling banyak tiga segmen.
- Sumber: R-4; [NN/g – Flat vs. Deep](https://www.nngroup.com/articles/flat-vs-deep-hierarchy/)
  (riset IA-17), [Microsoft – Navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics)
  (riset IA-23). Batas tiga level diambil dari contoh R-4 (inferensi).
- Status: S

**IA-38 — Setiap fitur punya entri di `v2/web/PLAN.md` §4 sebelum dibangun**
- Lakukan: sebelum membangun layar atau fitur, tambahkan barisnya di `v2/web/PLAN.md` §4 (role,
  layar, journey), lalu tentukan area navigasinya (§16.4) dan tempat form-nya (§8.2).
- Jangan: membangun layar tanpa entri, atau menaruh fitur di halaman yang kebetulan sudah ada.
- Cek: setiap halaman yang bisa dibuka dari navigasi punya baris di PLAN §4.
- Sumber: aturan proyek (bukan dari riset); mendukung R-2 dan R-3.
- Status: aturan proyek

## 17. Penulisan UI

Dasar: [`research/ia-and-ui-writing.md`](research/ia-and-ui-writing.md) (semua halaman diakses
2026-12-12). Setiap aturan merujuk rekomendasi riset (R-n, §5.3 riset) dan sumber primernya. ID
temuan riset ditulis "riset W-05" agar tidak tertukar dengan ID aturan di bawah. Pemetaan status sama
dengan §16. Contoh ditulis `en` / `id`. Aturan bahasa teknis (plural, format tanggal dan angka) tetap
di §10.

**Tingkat temuan** (untuk auditor):
- **Tinggi**: menyesatkan atau menghalangi tugas; pengaturan dicampur ke halaman daftar/tabel;
  penjelasan sistem sebagai paragraf permanen di layar utama.
- **Sedang**: pelanggaran aturan yang jelas dan memperlambat tugas, misalnya kalimat naratif
  menggantikan label, presisi yang tidak dibutuhkan, istilah tidak konsisten, nada asisten, atau
  penempatan/nesting yang salah.
- **Rendah**: hal kecil yang tidak memperlambat tugas (mis. titik di akhir label).

Cara cek: baca layar yang berjalan di **360 px** dan **1280 px**, dalam `en` dan `id`. Checklist
ringkasnya ada di §12.4.

### 17.1 Label, bukan kalimat

**W-1 — Label + nilai**
- Lakukan: `Year to date 95%` / `Tahun berjalan 95%`; chip `As of Dec 12` / `Per 12 Des`;
  `Due Mar 14` / `Tenggat 14 Mar`.
- Jangan: `This division has reached 95% so far this year.` / `Divisi ini telah mencapai 95% sejauh
  ini pada tahun berjalan.`; `This task is due on March 14` / `Task ini jatuh tempo pada tanggal 14
  Maret`.
- Jangan juga: baris metadata naratif yang merangkai klausa dengan titik tengah, mis.
  `As of Dec 12, 2026 · 94.8% of 2026 elapsed` → `Per 12 Des` + `Tahun berjalan 95%`.
- Cek: baca semua teks yang bukan input, pesan, atau konten pengguna. Kalimat lengkap (subjek +
  predikat) yang bisa diganti label + nilai adalah temuan, termasuk frasa naratif di baris
  metadata/kontrol dashboard ("… of 2026 elapsed", "As of …"): **sedang** (celah aturan
  2026-12-12: putaran audit pertama hanya menangkap presisinya).
- Sumber: R-15; [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-01).
- Status: V

**W-2 — Kata kunci di depan, tanpa "Anda bisa"**
- Lakukan: `Risk: At risk` / `Risiko: Berisiko`.
- Jangan: `You can see the risk status of this objective here` / `Di sini Anda bisa melihat status
  risiko objective ini`.
- Cek: label dan helper text dimulai dengan kata kunci; tidak ada "you can" / "Anda bisa".
- Sumber: R-15; [Microsoft – Top 10 tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice)
  (riset W-02).
- Status: V

**W-3 — Tanpa titik atau titik dua di akhir judul, heading, dan label**
- Lakukan: `Progress` / `Progres`.
- Jangan: `Progress:` / `Progres:`; `Audit log.` / `Log audit.`
- Cek: akhir setiap judul, heading, label field, label tombol, dan item menu.
- Sumber: R-15; [Microsoft – Top 10 tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice)
  (riset W-04), [Atlassian DS – Language and grammar](https://atlassian.design/foundations/content/language-and-grammar)
  (riset J-7).
- Status: V

**W-4 — Heading kata benda pendek dan paralel**
- Lakukan: `KPIs / Members / Activity` / `KPI / Anggota / Aktivitas`.
- Jangan: `Here are your objectives.` / `Berikut objective Anda.`
- Cek: heading pada level yang sama punya bentuk tata bahasa yang sama.
- Sumber: R-15; [M3 – UX writing](https://m3.material.io/foundations/content-design/style-guide/ux-writing-best-practices)
  (riset W-03), [Microsoft – Headings](https://learn.microsoft.com/en-us/style-guide/scannable-content/headings)
  (riset W-38).
- Status: V

### 17.2 Penjelasan sistem bukan teks permanen

**W-5 — Aturan sistem di tooltip, popover "?", atau halaman bantuan**
- Lakukan: badge `At risk` / `Berisiko` dengan ikon "?" yang membuka popover berisi aturan
  hitungnya. Popover bisa dibuka dengan tap dan keyboard (§6.5: tooltip hover saja tidak cukup).
- Jangan: paragraf permanen di bawah judul seperti `The objective’s achievement is the weighted
  average of its KPIs…` / `Capaian objective adalah rata-rata tertimbang dari KPI-nya…`.
- Cek: untuk setiap paragraf permanen di layar utama, tanyakan "apakah ini dibutuhkan untuk
  menyelesaikan tugas saat ini?". Bila tidak, pindahkan ke popover/bantuan atau hapus. Paragraf
  aturan sistem di layar utama adalah temuan tinggi.
- Sumber: R-15, R-11; [Atlassian – Voice and tone](https://atlassian.design/foundations/content/voice-tone)
  (riset W-05), [Linear – Updates](https://linear.app/docs/initiative-and-project-updates) (riset
  L-7), [Atlassian Focus – Insights](https://support.atlassian.com/focus/docs/get-insights-on-focus-areas/)
  (riset AG-3).
- Status: V

**W-6 — Hapus teks yang tidak dibutuhkan untuk tugas**
- Lakukan: judul halaman saja (`Overview` / `Ringkasan`).
- Jangan: subjudul yang mendeskripsikan halaman, seperti `Achievement and risk of this division,
  with the items that need attention.` / `Capaian dan risiko divisi ini, beserta item yang perlu
  perhatian.`
- Cek: hapus kalimat itu dalam pikiran. Bila tugas tetap bisa diselesaikan, kalimat itu temuan.
- Batas panjang (diputuskan 2026-12-12, F-r7-048): tidak ada helper permanen `Up to 200 characters`
  / `Maksimal 200 karakter`. Field satu baris cukup `maxLength` (input berhenti di batas). Textarea
  memakai `LengthCounter` (`src/shared/forms/length-counter.tsx`) sebagai `description`: penghitung
  `3,400 of 4,000 characters` / `3.400 dari 4.000 karakter` baru terlihat dari 80% batas, barisnya
  selalu dicadangkan (tanpa layout shift), di bawah 80% batas hanya dibaca screen reader. Batas
  jumlah item tetap menyebut satuannya: `Up to 50 teams` / `Maksimal 50 tim` (W-11).
- Sumber: R-15; [Atlassian – Voice and tone](https://atlassian.design/foundations/content/voice-tone)
  (riset W-05), [GOV.UK – Designing good questions](https://www.gov.uk/service-manual/design/designing-good-questions)
  (riset W-10).
- Status: V

**W-7 — Teks bantuan tidak menjelaskan antarmuka atau menunjuk posisi layar**
- Lakukan: tautan langsung `Notification settings` / `Pengaturan notifikasi`.
- Jangan: `Use the menu on the left, then go to Settings > Notifications` / `Buka menu di kiri,
  lalu Pengaturan > Notifikasi`.
- Cek: tidak ada teks berisi "di kiri", "di atas", "menu di samping", atau jalur menu.
- Sumber: R-15; [GOV.UK – Designing good questions](https://www.gov.uk/service-manual/design/designing-good-questions)
  (riset W-10), [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-07).
- Status: V

**W-8 — Label switch menyebut keadaan ON saja**
- Lakukan: `Notify reviewers` / `Beri tahu reviewer`.
- Jangan: `When on, reviewers are notified; when off, they aren’t` / `Jika aktif, reviewer diberi
  tahu; jika tidak, reviewer tidak diberi tahu`.
- Cek: label switch tidak menjelaskan keadaan OFF.
- Sumber: R-15; [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-07).
- Status: V

**W-9 — Empty state bukan tempat informasi persisten**
- Lakukan: `No KPIs yet · Add KPI` / `Belum ada KPI · Tambah KPI`.
- Jangan: aturan bobot KPI atau cara hitung capaian di panel kosong (hilang begitu data pertama
  ada).
- Cek: isi satu data; tidak ada informasi penting yang hilang bersama empty state.
- Sumber: R-19; [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-06).
- Status: V

### 17.3 Presisi sesuai keputusan

**W-10 — Persen bulat, satu format per layar**
- Lakukan: `62%` / `62%` di kartu dan tabel. Nilai persis di tooltip/popover hanya bila nilai itu
  bisa mengubah keputusan.
- Jangan: `62.47%` / `62,47%` di ringkasan; `67%` dan `66.67%` / `66,67%` di layar yang sama.
- Cek: semua persen di satu layar punya jumlah desimal yang sama. Input bobot KPI (1 desimal,
  K-UX7) bukan tampilan ringkas dan tidak terkena aturan ini.
- Sumber: R-12; [Microsoft – Numbers](https://learn.microsoft.com/en-us/style-guide/numbers) (riset
  W-14). Pembulatan + nilai persis di tooltip adalah turunan (riset W-15, inferensi).
- Status: S

**W-11 — Angka numeral dengan pemisah locale; disembunyikan bila datanya tidak ada**
- Lakukan: `1,234 tasks` / `1.234 task`; `3 of 8 KPIs` / `3 dari 8 KPI`. Bila data tidak tersedia,
  angkanya tidak ditampilkan.
- Jangan: `three of eight KPIs` / `tiga dari delapan KPI`; `0` saat data gagal dimuat atau belum
  ada.
- Cek: blokir request di DevTools. Angka hitungan tidak berubah menjadi `0`.
- Sumber: R-12; [Microsoft – Numbers](https://learn.microsoft.com/en-us/style-guide/numbers) (riset
  W-14), [Primer – Degraded experiences](https://primer.style/product/ui-patterns/degraded-experiences/)
  (riset GH-6).
- Status: V

**W-12 — Tenggat absolut; aktivitas lampau relatif dengan waktu persis tersedia**
- Lakukan: `Due Dec 12, 2026` / `Tenggat 12 Des 2026` (boleh ditambah konteks seperti `Overdue by 2
  days` / `Terlambat 2 hari`); aktivitas `3 hours ago` / `3 jam yang lalu` dengan waktu persis
  (format dan ambang di §10).
- Jangan: tenggat hanya relatif tanpa tanggal; `2026-12-09 14:05:37` di baris daftar;
  `12/10/2026`.
- Cek: setiap tenggat di layar memuat tanggal; setiap waktu relatif punya waktu persis yang bisa
  dibuka dengan tap atau keyboard.
- Sumber: R-13; [Primer – RelativeTime](https://primer.style/product/components/relative-time/guidelines/)
  (riset GH-5), [Atlassian – Date and time](https://atlassian.design/foundations/content/date-time)
  (riset W-11, W-12).
- Status: V
- Konflik: ambang relatif → absolut 7 hari (Atlassian) vs ±1 bulan (Primer). §10 memakai 7 hari.

**W-13 — Tanpa ordinal; rentang memakai kata, bukan tanda hubung**
- Lakukan: `Nov 10 to Dec 21` / `10 Nov sampai 21 Des`.
- Jangan: `10th Nov – 21st Dec` / `10 Nov – 21 Des`.
- Cek: rentang tanggal di filter, project, dan periode.
- Sumber: R-13; [GOV.UK – A to Z style guide](https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/)
  (riset W-13).
- Status: V

**W-14 — Perubahan kecil tidak dilaporkan**
- Lakukan: tampilkan perubahan progres hanya bila cukup besar untuk berarti (Linear memakai ambang
  > 2%; angka Palemo belum diputuskan).
- Jangan: `+0.3%` / `+0,3%` sebagai sorotan.
- Cek: indikator perubahan tidak muncul untuk selisih di bawah ambang.
- Sumber: R-12; [Linear – Updates](https://linear.app/docs/initiative-and-project-updates) (riset
  L-8).
- Status: V

### 17.4 Satu istilah untuk satu konsep

**W-15 — Pakai glosarium di semua tempat**
- Lakukan: pakai istilah dari tabel di bawah, sama di navigasi, heading, tombol, toast, dan error.
- Jangan: sinonim untuk konsep yang sama (`Objective` / `Sasaran` / `Goal`; `Realisasi` /
  `Aktual`; `Penerima tugas` / `Assignee`).
- Cek: nama objek di navigasi = di `<h1>` = di toast setelah aksi. Cari sinonim di
  `src/locales/{en,id}/messages.po`.
- Sumber: R-14; [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-16), [NN/g – Consistency and Standards](https://www.nngroup.com/articles/consistency-and-standards/)
  (riset IA-56).
- Status: V

Glosarium. Istilah diambil dari yang dominan di `src/locales/{en,id}/messages.po` (2026-12-12).

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Objective | Objective | Objective | Bukan "Sasaran" (contoh di riset R-10 tidak dipakai) |
| KPI | KPI | KPI | — |
| Task | Task | Task | — |
| Project | Project | Project | — |
| Template project | Template | Template | — |
| Review | Review | Review | Status: In review / Dalam review |
| Item checklist | Checklist item | Item checklist | — |
| Divisi | Division | Divisi | — |
| Visi | Vision | Visi | Satu teks per divisi |
| Misi | Mission / Missions | Misi | Daftar bernomor per divisi: label item `Mission 2` / `Misi 2`, opsi dan fakta `2 · <teks>`; misi lepas dari daftar = `Archived` / `Diarsipkan` (bukan "Dihapus"). Judul dialog dan aksi tetap `Vision and mission` / `Visi dan misi` (2026-12-13) |
| Anggota | Member | Anggota | — |
| Reviewer | Reviewer | Reviewer | — |
| Penerima tugas | Assignee | Penerima tugas | Bukan "Assignee" di `id` |
| User | User | User | — |
| Role | Role | Role | Staff, Supervisor, Manager, Admin tidak diterjemahkan |
| Realisasi | Actual | Realisasi | Bukan "Aktual" |
| Target | Target | Target | — |
| Bobot | Weight | Bobot | — |
| Capaian | Achievement | Capaian | Bukan "Pencapaian" |
| Progres | Progress | Progres | — |
| Tenggat | Due / Due date | Tenggat / Tanggal tenggat | Bukan "Batas waktu" |
| Terlambat | Overdue (task), Late (risiko) | Terlambat | Lihat konflik di W-37 |
| Risiko | Risk | Risiko | — |
| Sesuai jalur | On track | Sesuai jalur | — |
| Berisiko | At risk | Berisiko | — |
| Pekerjaan saya | My work | Pekerjaan saya | Sama di sidebar, bottom nav, sheet "Lainnya" dan `<h1>`; tanpa label pendek (bottom nav boleh dua baris) |
| Antrean review | Review queue | Antrean review | Nama area: kapital di tautan ("Go to Review queue" / "Buka Antrean review"); sama di bottom nav (tanpa label pendek; boleh dua baris) |
| Penanggung jawab (KPI) | Person in charge | Penanggung jawab | Bukan "PIC" di label, header, atau field audit; kosong di bawah label/header: `None` / `Tidak ada` (W-22, F-r6-042); tanpa label: `No person in charge` / `Tanpa penanggung jawab` |
| Beban kerja | Workload | Beban kerja | — |
| Organisasi | Organization | Organisasi | Tenant Palemo di semua tempat, termasuk onboarding (`Set up organization` / `Siapkan organisasi`, `Organization name` / `Nama organisasi`) dan pesan masuk Ecopa; bukan "workspace" (F-r7-014). Organisasi di sisi Ecopa: `Ecopa organization` / `organisasi di Ecopa` |
| Pembuat record | Created by | Dibuat oleh | Pembuat objective, project, knowledge, template (label + nama); bukan "Owner"/"Pemilik", "By"/"Oleh" atau "Author"/"Penulis" (F-r7-011). Orang yang bertanggung jawab tetap `Person in charge` / `Penanggung jawab`. Pelaku event audit tetap `By` / `Oleh` |
| Zona waktu | Time zone | Zona waktu | — |
| Log audit | Audit log | Log audit | — |
| Masa retensi log audit | Audit log retention | Masa retensi log audit | Bukan "masa simpan" (bentrok dengan tombol Simpan) |
| Tampilan | Appearance | Tampilan | — |
| Pengaturan | Settings | Pengaturan | Bagian Organisasi (`/org/settings`). Area pribadi `/settings` = `My settings` / `Pengaturan saya` di menu user, sheet "Lainnya" dan `<h1>`, agar admin tidak melihat dua "Pengaturan" (F-r7-050) |
| Knowledge | Knowledge | Knowledge | Nama area (navigasi, `<h1>`) kapital; di tengah label sentence case seperti objek lain (W-29, F-r6-023): "Create knowledge" / "Buat knowledge", "Edit knowledge" / "Ubah knowledge", "All knowledge in Operations" |
| Tambah | Add | Tambah | Menambah item ke kumpulan yang ada |
| Buat | Create | Buat | Membuat objek baru |
| Ubah | Edit / Rename | Ubah / Ubah nama | `en`: semua aksi, menu dan judul dialog ubah memakai `Edit …` (`Edit role`, `Edit Ecopa link`, `Edit assignee of …`), bukan "Change …"; tombol yang menerapkan perubahan = `Save …` / `Simpan …` (`Save role`, `Save time zone`). "Change" hanya di judul konfirmasi yang menyebut nilai baru (`Change the time zone to WITA (UTC+8), Central Indonesia?`) (F-r7-052). Bukan "Ganti" (Ganti hanya untuk Replace, mis. "Ganti token") |
| Hapus | Delete / Remove | Hapus | `en` membedakan Delete (permanen) dan Remove (dari kumpulan): token API = `Delete API token` / `API token deleted` (F-r7-053) |
| Buat divisi / tim | Create division / Create team | Buat divisi / Buat tim | Objek baru = Create (F-r7-051), cocok dengan audit `Division created`; KPI ditambahkan ke objective = `Add KPI` / `Tambah KPI` dan audit `KPI added` / `KPI ditambahkan` |
| Template project (tujuan) | Project templates | Template project | Satu nama untuk halaman, tombol di Project dan breadcrumb; tidak ada tombol ke template di form Project baru (meninggalkan form setengah terisi, F-r7-030) |
| Belum terukur | Not measured yet | Belum terukur | Satu kata untuk capaian tanpa data (badge risiko, tile, sel), bukan "No data" / "Belum ada data" (F-r7-058) |
| Revisi diminta | Revision requested | Revisi diminta | Judul pemberitahuan revisi di task juga `Revision requested` + `Reviewer <nama>`, bukan "X requested a revision" (F-r7-042) |
| Tampilkan / Sembunyikan detail | Show details / Hide details | Tampilkan detail / Sembunyikan detail | Pasangan toggle Show/Hide di semua tempat (F-r7-059) |
| Pesan urutan tanggal | Enter an end date on or after the start date | Masukkan tanggal selesai pada atau setelah tanggal mulai | Semua filter rentang; task: `Enter a due date on or after the start date` (F-r7-055) |
| Simpan | Save | Simpan | — |
| Batal | Cancel | Batal | "Batalkan …" hanya untuk membatalkan objek (Batalkan project); di dialog itu tombol tutupnya `Keep project` / `Pertahankan project`, bukan "Batal" |
| Urungkan | Undo | Urungkan | Dari §6.4; belum ada di locale |
| Tutup | Close | Tutup | — |
| Kembali | Back | Kembali | — |
| Coba lagi | Try again | Coba lagi | — |
| Ajukan review | Submit for review | Ajukan review | — |
| Setujui task / Tolak task | Approve task / Reject task | Setujui task / Tolak task | Tombol keputusan review = tombol konfirmasinya (W-30). Status review: `Approved` / `Disetujui`, `Revision requested` / `Revisi diminta` (tombol `Request revision` / `Minta revisi`), `Rejected` / `Ditolak`; `Needs revision` / `Perlu revisi` hanya status task |
| Tugaskan | Assign | Tugaskan | — |
| Keluar | Sign out | Keluar | — |
| Field (form) | Field | Field | Bukan "kolom" (kolom = kolom tabel) |
| Kesalahan | Error | Kesalahan | Bukan "galat" |
| Request | Request | Permintaan | Mis. `ID permintaan`, `Terlalu banyak permintaan`; bukan "request" di `id` |
| Formulir | Form | Formulir | Formulir = seluruh form; isian di dalamnya = field |
| Dulu | First | dulu | "Simpan perubahan dulu", bukan "terlebih dahulu" |
| Tidak bisa diurungkan | Can’t be undone | Tidak bisa diurungkan | "Dibatalkan" hanya untuk status Cancelled |
| Hanya lihat | View only | Hanya lihat | Bukan "Read-only" / "Hanya baca" |
| Tidak tersedia | Not available | Tidak tersedia | Bukan "Belum tersedia" |
| Event audit | Audit event | Event audit | Bukan "entri audit" / "audit entry"; kolom tabel log audit: `Event` / `Event` (bukan "Aksi", yang dipakai kolom aksi baris) |
| Ringkasan divisi | Division overview | Ringkasan divisi | Bukan "Division dashboard" / "Dashboard divisi" |
| Masa retensi | Retention period | Masa retensi | Label field masa retensi log audit; tombol `Save retention period` / `Simpan masa retensi` |
| Rahasia (kredensial) | Secret | Rahasia | Mis. `Client secret` / `Rahasia klien` |
| Slug | Slug | Slug | Pengenal teknis, tidak diterjemahkan (`Slug aplikasi`) |
| Pengembangan | Development (lingkungan) | Pengembangan | `khusus pengembangan`, bukan "khusus development" |
| Langkah-langkah kerja | Step-by-step instructions | Langkah-langkah kerja | Deskripsi jenis `Guide` / `Panduan` (bukan "Cara") |
| Ditugaskan | Assigned | Ditugaskan | Bukan "ditunjuk" |
| Tersingkat / Terlama | Shortest / Longest | Tersingkat / Terlama | Durasi; bukan "Tercepat/Terpendek/Terpanjang" |
| Kelola anggota dan reviewer | Manage members and reviewers | Kelola anggota dan reviewer | Tombol panel anggota di objective dan project (panel mengatur keduanya, F-r8-032); judul sheet `Members and reviewers` / `Anggota dan reviewer` |
| Reviewer bawaan | Division supervisors (default) | Supervisor divisi (bawaan) | Reviewer bila belum ada yang ditugaskan: sama di objective, project, dan riwayat review task (F-r8-008); helper field `Default: division supervisors` / `Bawaan: supervisor divisi`. Bukan "Belum ada reviewer" |
| Bawaan | Default | Bawaan | Bukan "default" di `id` (F-r8-040) |

**W-16 — Pesan error memakai kata dari label field**
- Lakukan: label `Target` → `Enter a target` / `Masukkan target`. Pesan inline dan ringkasan error
  identik.
- Jangan: label `Target` → `Goal amount is required` / `Jumlah sasaran wajib diisi`.
- Cek: setiap pesan error menyebut field dengan kata yang sama dengan labelnya.
- Sumber: R-14; [GOV.UK DS – Error message](https://design-system.service.gov.uk/components/error-message/)
  (riset W-18).
- Status: V

**W-17 — Satu kosakata per alur dan satu gaya label per form**
- Lakukan: tombol langkah `Next … Next … Done` / `Berikutnya … Berikutnya … Selesai`. Semua label
  dalam satu form berupa pernyataan (`Due date` / `Tanggal tenggat`) atau semua pertanyaan.
- Jangan: `Next … Continue … Proceed` / `Berikutnya … Lanjut … Teruskan`; satu form mencampur
  `Due date` dengan `Who reviews this?`.
- Cek: baca semua tombol dalam satu alur dan semua label dalam satu form.
- Sumber: R-14; [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-17), [GOV.UK – Structuring forms](https://www.gov.uk/service-manual/design/form-structure)
  (riset W-20).
- Status: V

**W-18 — String utuh dengan placeholder dan plural ICU**
- Lakukan: `{count, plural, one {# task} other {# tasks}}` / `{count, plural, other {# task}}` (§10).
- Jangan: menyambung potongan string (`"You have " + n + " tasks"` / `"Anda punya " + n + " task"`).
- Cek: ganti bahasa; urutan kata tetap wajar dan tidak ada potongan kalimat yang belum
  diterjemahkan.
- Sumber: R-14; skill `better-writing` (riset W-19).
- Status: P

### 17.5 Nada

**W-19 — Netral seperti produk, tanpa "kami" / "we"**
- Lakukan: `Unable to load data · Try again` / `Data tidak bisa dimuat · Coba lagi`.
- Jangan: `Something went wrong on our side` / `Terjadi kesalahan di sisi kami`; `We couldn’t …` /
  `Kami tidak bisa …`.
- Cek: cari "we", "our", "kami" di teks layar dan di locale.
- Sumber: R-16; [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-21).
- Status: V
- Konflik: Atlassian memakai contoh "We couldn't load your page" (riset J-7). Palemo mengikuti Apple
  dan Primer (R-16).

**W-20 — Tanpa sapaan, "silakan/mohon", "maaf/ups", tanda seru, atau "berhasil!"**
- Lakukan: `Review submitted` / `Review terkirim`; `Enter a due date` / `Masukkan tanggal tenggat`.
- Jangan: `Hi! Your review was submitted successfully!` / `Halo! Review Anda berhasil dikirim!`;
  `Oops! Please enter a valid due date` / `Ups! Mohon masukkan tanggal tenggat yang valid`.
- Cek: cari `!`, "please", "sorry", "oops", "successfully", "silakan", "mohon", "maaf", "berhasil"
  di teks layar.
- Sumber: R-16; [GOV.UK DS – Error message](https://design-system.service.gov.uk/components/error-message/)
  (riset W-23), [Atlassian – Success messages](https://atlassian.design/foundations/content/designing-messages/success-messages)
  (riset W-24). Pemetaan please → "silakan/mohon" adalah terjemahan, bukan isi sumber.
- Status: V

**W-21 — Hemat kata ganti; jangan campur "saya" dan "Anda" di satu layar**
- Lakukan: hilangkan kata ganti bila kalimat tetap jelas: `Check the connection and try again` /
  `Periksa koneksi lalu coba lagi`.
- Jangan: judul `My work` / `Pekerjaan saya` dengan teks `your tasks` / `task Anda` di layar yang
  sama.
- Cek: satu layar tidak memuat "saya" dan "Anda" (atau "my" dan "your") sekaligus, di luar nama
  item navigasi.
- Sumber: R-16; [M3 – Word choice](https://m3.material.io/foundations/content-design/style-guide/word-choice)
  (riset W-22).
- Status: V
- Konflik: nama navigasi "Pekerjaan saya" dan "Divisi saya" tampil di setiap layar, sementara ±80
  string `id` memakai "Anda". Pengecualian "di luar nama item navigasi" dipakai sampai diputuskan.

**W-22 — Tanpa tanda tulisan AI dan tanpa penjelasan berlebihan**
- Lakukan: kalimat pendek yang langsung menyebut hal atau aksi.
- Jangan: pola "bukan X, melainkan Y" / "it's not X, it's Y"; titik dua atau titik tengah
  bertumpuk; kalimat yang mendeskripsikan diri (`This page shows…` / `Halaman ini menampilkan…`);
  penjelasan yang mengulang label.
- Cek: baca semua teks non-label di layar; pola di atas adalah temuan sedang.
- Sumber: R-15; turunan [Microsoft – Top 10 tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice)
  dan [Atlassian – Voice and tone](https://atlassian.design/foundations/content/voice-tone) (riset
  W-26, inferensi). Ini aturan proyek; tidak ada pedoman resmi yang menyebut tulisan AI.
- Status: S

**W-23 — Tidak lucu, kata pendek dan polos**
- Lakukan: `Send` / `Kirim`.
- Jangan: `Let’s do it!` / `Gas!`.
- Cek: tombol, toast, dan empty state tanpa candaan atau slang.
- Sumber: R-16; [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-25).
- Status: V

### 17.6 Teks kosong, error, konfirmasi, toast

Pola umum: **apa yang terjadi + apa yang bisa dilakukan**, paling banyak **satu kalimat pendek +
satu aksi**. Kapan memakai konfirmasi vs undo tetap di §6.4; waktu tampil error di §8.3.

**W-24 — Empty state: judul pendek + paling banyak satu kalimat + satu aksi**
- Lakukan: `No tasks yet · Create task` / `Belum ada task · Buat task`.
- Jangan: beberapa paragraf; tiga tombol; empty state yang hanya berkata `Nothing here` / `Tidak
  ada apa-apa` tanpa jalan keluar.
- Cek: setiap daftar kosong (data dev atau filter tanpa hasil) menampilkan judul, maksimal satu
  kalimat, dan satu aksi 1–2 kata (atau "Hapus filter" untuk filter tanpa hasil).
- Sumber: R-19; [Atlassian – Empty state](https://atlassian.design/foundations/content/designing-messages/empty-state)
  (riset W-29), [Primer – Empty states](https://primer.style/product/ui-patterns/empty-states/) (riset
  GH-7).
- Status: V
- Catatan: riset membolehkan 1–2 kalimat; Palemo membatasi satu kalimat.

**W-25 — Error field = apa yang salah + cara memperbaikinya, di dekat field**
- Lakukan: `Enter a target between 1 and 100` / `Masukkan target antara 1 dan 100`.
- Jangan: `Invalid input` / `Input tidak valid`; `This field is required` / `Field ini wajib`;
  error validasi di dialog.
- Cek: kirim form kosong dan form dengan nilai di luar batas; setiap error menyebut perbaikannya dan
  tampil di bawah field.
- Sumber: R-18; [GOV.UK DS – Error message](https://design-system.service.gov.uk/components/error-message/)
  (riset W-27), [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-28), [Microsoft – Dialogs](https://learn.microsoft.com/en-us/windows/apps/design/controls/dialogs-and-flyouts/dialogs)
  (riset IA-44).
- Status: V

**W-26 — Kegagalan disebut spesifik, penyebab tidak dikarang**
- Lakukan: konten yang gagal diganti pesan spesifik + aksi: `Tasks couldn’t be loaded · Try again`
  / `Task tidak bisa dimuat · Coba lagi`.
- Jangan: `There was a problem` / `Ada masalah`; penyebab karangan seperti `Server is busy` /
  `Server sedang sibuk`; kontrol yang dinonaktifkan diam-diam.
- Cek: blokir request di DevTools. Area yang gagal menampilkan pesan + Coba lagi, kontrol lain tidak
  mati tanpa keterangan.
- Sumber: R-18; [Primer – Empty states](https://primer.style/product/ui-patterns/empty-states/)
  (riset GH-7), [Primer – Degraded experiences](https://primer.style/product/ui-patterns/degraded-experiences/)
  (riset GH-10), [Atlassian – Error messages](https://atlassian.design/foundations/content/designing-messages/error-messages)
  (riset W-30).
- Status: V

**W-27 — Pesan sukses hemat: fakta singkat + Urungkan bila bisa dibalik**
- Lakukan: `Task deleted · Undo` / `Task dihapus · Urungkan`. Lewati pesan bila hasilnya sudah
  terlihat (inline edit yang langsung menampilkan nilai baru, redirect ke objek baru).
- Jangan: `Success! Your task was deleted successfully.` / `Berhasil! Task Anda sudah berhasil
  dihapus.`; toast setelah perubahan yang sudah terlihat di layar.
- Cek: lakukan setiap aksi simpan/hapus. Toast hanya muncul bila hasilnya tidak terlihat, dan
  isinya satu fakta + paling banyak satu aksi.
- Sumber: R-19; [Primer – Notification messaging](https://primer.style/product/ui-patterns/notification-messaging/)
  (riset GH-8), [Atlassian – Success messages](https://atlassian.design/foundations/content/designing-messages/success-messages)
  (riset W-31).
- Status: V
- Konflik: Atlassian memakai toast/flag, Primer menghindari toast dan memakai pesan inline (riset
  §5.2). Bentuknya belum diputuskan; §6.4 saat ini memakai toast.

**W-28 — Konfirmasi destruktif: judul aksi + objek, isi akibat, tombol kata kerja + objek**
- Lakukan: judul `Delete objective “Q3”?` / `Hapus objective “Q3”?`; isi satu kalimat akibat dan
  apakah bisa dipulihkan; tombol `Delete objective` / `Hapus objective` + `Cancel` / `Batal`.
- Jangan: `Are you sure?` / `Apakah Anda yakin?`; tombol `Yes` / `No` / `Ya` / `Tidak`; nada
  menakutkan (`WARNING: This is dangerous!` / `PERINGATAN: Ini berbahaya!`); lebih dari dua aksi.
- Cek: buka setiap `AlertDialog`; judul, isi, dan dua tombol sesuai pola.
- Sumber: R-20; [M3 – Dialogs](https://m3.material.io/components/dialogs/guidelines) (riset IA-38),
  [Microsoft – Dialogs](https://learn.microsoft.com/en-us/windows/apps/design/controls/dialogs-and-flyouts/dialogs)
  (riset W-34), [M3 – UX writing](https://m3.material.io/foundations/content-design/style-guide/ux-writing-best-practices)
  (riset W-33).
- Status: V

### 17.7 Tombol, menu, judul

**W-29 — Sentence case**
- Lakukan: `Add checklist item` / `Tambah item checklist`; `Audit log` / `Log audit`.
- Jangan: `Add Checklist Item` / `Tambah Item Checklist`.
- Cek: judul, heading, label, item menu, navigasi, dan tombol.
- Sumber: R-17; [M3 – UX writing](https://m3.material.io/foundations/content-design/style-guide/ux-writing-best-practices)
  (riset W-35).
- Status: V

**W-30 — Tombol = kata kerja + objek**
- Lakukan: `Save actual` / `Simpan realisasi`; `Submit for review` / `Ajukan review`; `Create
  project` / `Buat project`.
- Jangan: `OK`, `Submit`, `Go` / `OK`, `Kirim`, `Lanjut` sebagai tombol utama yang tidak menyebut
  objeknya.
- Cek: baca label setiap tombol utama; label menjelaskan apa yang terjadi saat diklik.
- Sumber: R-17; [GOV.UK DS – Button](https://design-system.service.gov.uk/components/button/) (riset
  W-36), [Primer – Saving](https://primer.style/product/ui-patterns/saving/) (riset GH-3).
- Status: V
- Elipsis (F-r6-028): label aksi (tombol, item menu, menu baris, header) **tanpa** `…`, juga bila
  membuka dialog atau konfirmasi; label yang sama di header dan menu (`Edit objective` /
  `Ubah objective`, bukan `Edit objective…`). `…` hanya untuk status proses (`Saving…` /
  `Menyimpan…`) dan teks yang dipotong. Tombol "muat lagi" dan buka/tutup menyebut objeknya
  (`Load more tasks` / `Muat task lainnya`, `Show full text` / `Hide full text`; bukan `Load more`,
  `Show less`, F-r6-048).

**W-31 — Satu tombol utama per tampilan; merah hanya untuk aksi destruktif serius**
- Lakukan: satu tombol primary per view (§1 prinsip 7). Varian destructive hanya untuk hapus/tolak
  yang tidak bisa dibalik.
- Jangan: dua tombol primary berdampingan; tombol merah untuk `Cancel` / `Batal`.
- Cek: hitung tombol primary dan destructive di setiap layar dan dialog.
- Sumber: R-17; [GOV.UK DS – Button](https://design-system.service.gov.uk/components/button/) (riset
  W-37).
- Status: V

**W-32 — Kata kerja yang netral terhadap cara input**
- Lakukan: `Select a reviewer` / `Pilih reviewer`; `Enter a target` / `Masukkan target`.
- Jangan: `Click a reviewer` / `Klik reviewer`; `Tap here` / `Ketuk di sini`.
- Cek: cari "click", "tap", "klik", "ketuk" di teks layar.
- Sumber: R-17; [Microsoft – Describing UI interactions](https://learn.microsoft.com/en-us/style-guide/procedures-instructions/describing-interactions-with-ui)
  (riset W-39).
- Status: V

**W-33 — Tautan menyebut tujuannya**
- Lakukan: `Go to My work` / `Buka Pekerjaan saya`.
- Jangan: `Click here` / `Klik di sini`; `More` / `Selengkapnya` tanpa objek.
- Cek: baca setiap tautan tanpa konteks di sekitarnya; tujuannya tetap jelas.
- Sumber: R-17; [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
  (riset W-40), [Primer – Content](https://primer.style/product/getting-started/foundations/content/)
  (riset GH-9).
- Status: V

### 17.8 Progres, tenggat, dan risiko

**W-34 — Progres dan status risiko adalah dua elemen terpisah**
- Lakukan: progres = angka dengan satuan dan target (`3 of 8 KPIs` / `3 dari 8 KPI`, `62%`);
  risiko = badge kata tetap + ikon di sebelahnya.
- Jangan: `62% (at risk)` / `62% (berisiko)` sebagai satu teks; bar progres merah sebagai
  satu-satunya tanda risiko.
- Cek: di kartu objective/project, progres dan risiko bisa dibaca terpisah, dan risiko tetap
  terbaca dalam mode grayscale.
- Sumber: R-10; [Asana – Progress and status](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals?language=en_US)
  (riset AS-5), [Linear – Updates](https://linear.app/docs/initiative-and-project-updates) (riset
  L-6), [Atlassian DS – Lozenge](https://atlassian.design/components/lozenge/usage) (riset J-3).
- Status: V

**W-35 — Set kata risiko kecil dan tetap**
- Lakukan: hanya `On track` / `Sesuai jalur`, `At risk` / `Berisiko`, `Late` / `Terlambat` (sesuai
  glosarium), selalu kata + warna + ikon. Keadaan tanpa data memakai label netral abu-abu.
- Jangan: label baru per layar (`Critical` / `Kritis`, `Warning` / `Waspada`); warna tanpa kata.
- Cek: kumpulkan semua label risiko yang muncul di dashboard, divisi, objective, dan project; hanya
  set yang sama yang dipakai.
- Sumber: R-10; [Linear – Updates](https://linear.app/docs/initiative-and-project-updates) (riset
  L-6), [Asana – Progress and status](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals?language=en_US)
  (riset AS-4), [Atlassian – Goal status](https://support.atlassian.com/platform-experiences/docs/use-goal-status-to-track-objectives-and-key-results/)
  (riset AG-1), [15Five – Objectives Status report](https://success.15five.com/hc/en-us/articles/360037230592-Objectives-dashboard-reports)
  (riset FF-1).
- Status: V

**W-36 — Cara hitung risiko dan tenggat diumumkan di bantuan, bukan paragraf**
- Lakukan: ambang, pita nilai, dan jendela waktu (mis. "segera jatuh tempo" = N hari) ditulis di
  popover "?" atau halaman bantuan (W-5), dengan angka yang sama dengan yang dipakai API.
- Jangan: aturan hitung sebagai kalimat permanen di kartu atau dashboard.
- Cek: setiap badge risiko dan chip tenggat punya jalan ke aturannya, dan tidak ada paragraf aturan
  di layar.
- Sumber: R-10, R-11; [Atlassian – Goal status](https://support.atlassian.com/platform-experiences/docs/use-goal-status-to-track-objectives-and-key-results/)
  (riset AG-1), [Atlassian Focus – Insights](https://support.atlassian.com/focus/docs/get-insights-on-focus-areas/)
  (riset AG-3), [Linear – Updates](https://linear.app/docs/initiative-and-project-updates) (riset
  L-7).
- Status: V

**W-37 — State tanggal dan kebaruan dipisah dari status risiko**
- Lakukan: `Overdue by 3 days` / `Terlambat 3 hari` dan `No update` / `Belum diperbarui` sebagai chip
  tanggal sendiri, dengan jendela tetap yang didokumentasikan.
- Jangan: menggabungkan state tanggal ke dalam status risiko tanpa aturan yang diumumkan.
- Cek: filter tanggal dan filter risiko adalah kontrol terpisah; chip tanggal tidak memakai warna
  badge risiko.
- Sumber: R-11; [Linear – Updates](https://linear.app/docs/initiative-and-project-updates) (riset
  L-7), [15Five – All Objectives](https://success.15five.com/hc/en-us/articles/360032868252-Navigate-the-Objectives-tab)
  (riset FF-2), [Atlassian Focus – Insights](https://support.atlassian.com/focus/docs/get-insights-on-focus-areas/)
  (riset AG-3).
- Status: V
- Konflik: enum risiko API (`on_track` / `at_risk` / `late`) memasukkan "terlambat" ke status
  risiko dan dihitung, bukan dipilih owner (R-10). Selama enum itu dipakai, aturan hitungnya wajib
  tersedia lewat W-36, dan `Terlambat` dipakai untuk dua konsep (tenggat task dan risiko).

**W-38 — Pengingat = jumlah + satu aksi**
- Lakukan: `3 objectives need an update · Update` / `3 objective perlu diperbarui · Perbarui`,
  hanya untuk yang belum diperbarui.
- Jangan: kalimat ajakan panjang; pengingat ke orang yang sudah memperbarui.
- Cek: kartu atau notifikasi pengingat berisi angka dan satu tombol.
- Sumber: R-22; [Lattice – Notifications for Goals](https://help.lattice.com/hc/en-us/articles/1500001419661-A-List-of-Notifications-for-Goals)
  (riset LT-5), [Asana – Progress and status](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals?language=en_US)
  (riset AS-8).
- Status: V

## 18. Halaman detail

Dasar: [`research/ia-and-ui-writing.md`](research/ia-and-ui-writing.md) §8 (semua halaman diakses
2026-12-12). Setiap aturan merujuk rekomendasi riset (R-n, §8.10 riset) dan sumber primernya. ID
temuan riset ditulis "riset DP-01" / "riset DA-01" agar tidak tertukar dengan ID aturan di bawah.
Pemetaan status sama dengan §16 (riset V → V; V†, S, dan I → S). Aturan ini melengkapi §16 (IA-15,
IA-17–IA-19, IA-29, IA-36) dan §8 (penempatan form, error API); bila batas angka berbeda, angka di §8
dan §16 yang berlaku dan ditulis di aturan.

**Tingkat temuan** (untuk auditor):
- **Tinggi**: menyesatkan atau menghalangi tugas; aksi yang terlihat tetapi ditolak backend tanpa
  alasan; isian hilang saat konflik 412; record tanpa akses yang keberadaannya terungkap; daftar anak
  atau aktivitas tanpa batas; detail yang tidak memakai `DetailPage`.
- **Sedang**: pelanggaran aturan yang jelas dan memperlambat tugas, misalnya aksi utama tersembunyi
  di menu, status di tab sekunder, tab untuk record sederhana, filter/scroll daftar hilang saat
  kembali, atau layout shift saat memuat.
- **Rendah**: hal kecil yang tidak memperlambat tugas (mis. urutan fakta kunci, judul dokumen kurang
  modul).

Cara cek: semua aturan dicek di layar yang berjalan (URL preview) pada **360 px** dan **1280 px**,
terang dan gelap, dengan keyboard dan sentuhan, dengan role yang relevan. Checklist ringkasnya ada
di §12.6.

### 18.1 Struktur

**D-1 — Satu header detail**
- Lakukan: satu header: judul, badge status, ID yang bisa disalin, pemilik; satu aksi bisnis utama
  berupa tombol teks; aksi sekunder di menu "Lainnya" urut prioritas.
- Jangan: beberapa tombol primary di header; aksi bisnis berupa ikon saja; page header lengkap di
  dalam sheet atau dialog.
- Cek: header berisi tepat satu tombol primary; tombol ikon-saja hanya untuk aksi generik (salin,
  menu); buka setiap sheet/dialog dari detail → tidak ada breadcrumb atau header kedua.
- Sumber: R-33; [SAP Fiori – Object Page (v1.154)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/usage)
  (riset DP-01, DP-02), [Atlassian DS – Page header](https://atlassian.design/components/page-header/usage)
  (riset DP-10), [Jira – Watch, share and comment](https://support.atlassian.com/jira-software-cloud/docs/watch-share-and-comment-on-an-issue/)
  (riset DA-02).
- Status: V

**D-2 — Ringkasan fakta kunci**
- Lakukan: strip fakta kunci ≤ 5 pasangan label-nilai sebagai `<dl>` di bawah header, diurutkan
  prioritas agar bisa dipotong di ponsel; satu KPI/status boleh lebih besar. Aksi per baris punya nama
  aksesibel yang menyebut field ("Ubah pemilik").
- Jangan: lebih dari 5 pasangan; data tabular atau daftar di strip fakta; mengulang status header di
  strip.
- Cek: hitung pasangan di 1280 px; DevTools: elemennya `<dl>`; pembaca layar membaca nama aksi baris
  lengkap.
- Sumber: R-33; SAP Fiori – Object Page (riset DP-03),
  [Trailhead – Customize the User Interface](https://trailhead.salesforce.com/content/learn/modules/lex_migration_customization/lex_migration_customization_layouts_ui)
  (riset DP-04), [GOV.UK DS – Summary list](https://design-system.service.gov.uk/components/summary-list/)
  (riset DP-05).
- Status: V

**D-3 — Isi utama dan panel metadata**
- Lakukan: desktop dua kolom: isi utama (~2/3: deskripsi, bagian anak, aktivitas) dan panel samping
  (~1/3, min ~360 px: properti ringkas, metadata); field opsional yang kosong dilipat di "Field lain".
- Jangan: aksi final (Setujui, Tolak, Simpan) di panel samping; field kosong tampil penuh satu per
  satu.
- Cek: 1280 px: tombol Simpan/aksi final tidak ada di kolom samping; record dengan banyak field
  kosong tetap ringkas.
- Sumber: R-34; [SLDS (Spring '20) – Layout](http://spring-20.lightningdesignsystem.com/guidelines/layout/)
  (riset DP-06), SAP Fiori – Object Page (riset DP-07),
  [M3 – Supporting pane](https://m3.material.io/foundations/layout/canonical-examples/supporting-pane)
  (riset DP-08), [Jira Cloud – Configure the layout of the work item](https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout/)
  (riset DA-01).
- Status: V

**D-4 — Urutan bagian menurut frekuensi**
- Lakukan: bagian diurutkan dari yang paling sering dipakai peran itu; field terpenting (pemilik,
  tenggat) di atas; hanya informasi yang relevan dengan peran dan tugasnya.
- Jangan: menumpahkan semua field API ke detail; bagian jarang dipakai di atas bagian kerja harian.
- Cek: untuk role utama layar, bagian pertama di bawah fakta kunci adalah yang dipakai di tugas
  hariannya (§7, §16.10).
- Sumber: R-34, R-35; SAP Fiori – Object Page (riset DP-09),
  [Atlassian DS – Tabs](https://atlassian.design/components/tabs/usage) (riset DP-12),
  [Asana – The task pane, redesigned](https://asana.com/inside-asana/task-pane-redesign) (riset DA-22).
- Status: V

### 18.2 Bagian vs tab di dalam detail

**D-5 — Bagian dulu, tab hanya bila berat**
- Lakukan: default satu halaman gulir dengan bagian berjudul (mis. Ringkasan, KPI, Risiko,
  Aktivitas). Tab hanya bila ada ≥ 2 bagian independen berisi daftar panjang atau berat dimuat.
- Jangan: tab untuk record sederhana; tab untuk data yang perlu dilihat atau dibandingkan bersamaan;
  status atau blocker di tab sekunder.
- Cek: setiap tab berisi daftar panjang sendiri; status dan aksi utama terlihat dari tab mana pun.
- Sumber: R-35; SAP Fiori – Object Page (riset DP-11),
  [GitHub Docs – About pull requests](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests)
  (riset DA-14), [Carbon – Tabs](https://carbondesignsystem.com/components/tabs/usage/) (riset DP-13).
- Status: V

**D-6 — Aturan tab di dalam detail**
- Lakukan: header, status, fakta kunci, dan aksi utama di atas garis tab; paling banyak 4 tab (IA-17;
  riset memberi batas 5 di ponsel); label 1–2 kata dengan hitungan, mis. `Tasks (12)` / `Tugas (12)`;
  tab tercermin di URL (IA-19); di ponsel tab digulir horizontal.
- Jangan: tab yang membungkus ke baris kedua; tab sebagai navigasi ke halaman lain.
- Cek: 360 px dan 320 px: tab tidak terpotong dan bisa digulir; refresh di tab kedua tetap di tab itu.
- Sumber: R-35; Atlassian DS – Tabs (riset DP-12), Carbon – Tabs (riset DP-13),
  [Apple HIG – Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls)
  (riset DP-14), SAP Fiori – Object Page (riset DP-15).
- Status: V

### 18.3 Mengedit

**D-7 — Model edit sesuai ukuran**
- Lakukan: satu field = inline edit per field (Simpan/Batal terlihat, Enter menyimpan, Esc membatalkan,
  teks panjang tidak menutup saat blur); grup kecil = sheet/responsive dialog (batas field mengikuti
  §8.2: ≤ 4 field; riset SAP memberi < 8 sebagai batas atas); lebih banyak atau perlu deep link =
  mode edit dengan layout yang sama dan bar Simpan/Batal sticky, atau halaman edit (`.../edit`),
  fokus awal ke field wajib kosong pertama.
- Jangan: bagian berpindah tempat saat masuk mode edit; inline edit di dalam form; sheet untuk edit
  multi-bagian.
- Cek: masuk dan keluar mode edit: posisi bagian tidak bergeser (Layout Shift Regions); inline edit:
  Enter/Esc bekerja; setiap form edit tercantum di §8.2 dengan tempat yang sama.
- Sumber: R-36; [Atlassian DS – Inline edit](https://atlassian.design/components/inline-edit/usage)
  (riset DP-19), SAP Fiori – Object Page (riset DP-16, DP-18),
  [Apple HIG – Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) (riset
  DP-20).
- Status: V

**D-8 — Setelah simpan, kembali ke tempat yang sama**
- Lakukan: setelah edit, kembali ke detail dan bagian yang sama; perubahan judul dan deskripsi masuk
  aktivitas dan audit log (aktor, tenant, entitas, request ID, sebelum/sesudah).
- Jangan: kembali ke awal halaman atau ke daftar; perubahan judul/deskripsi tanpa jejak.
- Cek: edit bagian di bawah layar, simpan → tampilan tetap di bagian itu; perubahan muncul di
  aktivitas.
- Sumber: R-36; [GOV.UK DS – Check answers](https://design-system.service.gov.uk/patterns/check-answers/)
  (riset DP-34), [GitHub Docs – Editing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/editing-an-issue)
  (riset DA-11).
- Status: V

**D-9 — Konflik 412 selalu terlihat**
- Lakukan: setiap PATCH membawa `If-Match` (412 bila basi, 428 bila hilang). UI 412 (§8.4 butir 3):
  pesan yang menyebut objek dan siapa yang mengubah bila diketahui + "Muat ulang"; isian user tetap
  terlihat agar bisa disalin.
- Jangan: last-write-wins diam-diam; membuang isian user; error generik untuk konflik versi.
- Cek: buka record di dua tab, simpan di tab A, simpan di tab B → pesan konflik tampil, isian tab B
  tetap ada, tab Network: 412.
- Sumber: R-37; [MDN – 412 Precondition Failed](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/412)
  (riset DP-21), [SAP Fiori – Draft Handling (v1.154)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/draft-handling)
  (riset DP-22).
- Status: V

**D-10 — Aksi berisiko dengan konfirmasi**
- Lakukan: hapus dari mode tampil selalu dengan `AlertDialog`: judul aksi + objek, tombol bernama
  aksinya (W-28). Menutup/mengarsipkan memakai alasan yang dipilih, dicatat di audit log, endpoint
  aksi idempoten (`Idempotency-Key`). Meninggalkan halaman dengan perubahan belum disimpan memunculkan
  dialog (§8.5).
- Jangan: Yes/No atau OK untuk konfirmasi destruktif; perubahan kritis sekali klik tanpa konfirmasi.
- Cek: setiap aksi hapus/tutup/arsip meminta konfirmasi berlabel aksi; tekan dua kali cepat → tab
  Network: satu `Idempotency-Key`.
- Sumber: R-38; SAP Fiori – Draft Handling (riset DP-23), SAP Fiori – Object Page (riset DP-17),
  [GitHub Docs – Closing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/administering-issues/closing-an-issue)
  (riset DA-12).
- Status: V

**D-11 — Setujui/Tolak di bar bawah hanya di halaman review**
- Lakukan: aksi final yang butuh meninjau seluruh isi (Setujui, Minta revisi, Tolak) di bar bawah
  sticky halaman review; aksi lain di header.
- Jangan: bar aksi sticky di detail lain; aksi final di menu "Lainnya".
- Cek: halaman review: bar keputusan selalu terlihat saat menggulir hasil kerja; detail lain tidak
  punya bar bawah selain mode edit (D-7) dan ponsel (D-23).
- Sumber: R-38; SAP Fiori – Object Page (riset DP-24).
- Status: V

### 18.4 Data terkait

**D-12 — Daftar anak dibatasi**
- Lakukan: daftar anak (task project, KPI objective, tim divisi) menampilkan 10–20 baris + "Lihat
  semua (n)" ke daftar terfilter; aksi tambah/tautkan di judul bagiannya; opsi sembunyikan yang
  selesai.
- Jangan: daftar anak tanpa batas; memuat semua anak lalu memotong di klien.
- Cek: seed > 20 anak: hanya 10–20 tampil, tautan "Lihat semua" membuka daftar terfilter; tab Network:
  request memakai `limit`.
- Sumber: R-39; SAP Fiori – Object Page (riset DP-25),
  [Linear – Parent and sub-issues](https://linear.app/docs/parent-and-sub-issues) (riset DA-07),
  [GitHub Docs – Adding sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues)
  (riset DA-16).
- Status: V

**D-13 — Riwayat dan aktivitas satu aliran**
- Lakukan: satu aliran aktivitas dengan filter (Semua, Komentar, Riwayat) dan urutan terlama/terbaru;
  event sistem sejenis yang berurutan digabung; riwayat panjang dilipat; paging kursor di server.
- Jangan: setiap perubahan field sebagai baris penuh; aktivitas tanpa paging.
- Cek: record dengan banyak perubahan: event digabung, riwayat lama terlipat, "Muat lagi" mengambil
  halaman kursor berikutnya.
- Sumber: R-39; [Jira – Types of activity](https://support.atlassian.com/jira-software-cloud/docs/what-are-the-different-types-of-activity-on-an-issue)
  (riset DA-03), [Linear changelog – Collapsed issue history](https://linear.app/changelog/2025-04-03-collapsed-issue-history)
  (riset DA-06), [SLDS – Activity Timeline](https://v1.lightningdesignsystem.com/components/activity-timeline/)
  (riset DP-26).
- Status: V

**D-14 — Bagian bawah dimuat saat terlihat**
- Lakukan: header dan fakta kunci diambil dulu; bagian bawah (aktivitas, riwayat) dimuat saat
  terlihat; error dan coba lagi per bagian atau per item.
- Jangan: satu error bagian membuat seluruh halaman gagal; semua bagian dimuat sebelum header tampil.
- Cek: blokir request aktivitas di DevTools: header dan bagian lain tetap tampil, bagian aktivitas
  menampilkan error + Coba lagi.
- Sumber: R-39; SAP Fiori – Object Page (riset DP-27), SLDS – Activity Timeline (riset DP-26).
- Status: V

**D-15 — Komentar dan catatan review**
- Lakukan: composer komentar/catatan tetap terjangkau saat riwayat digulir; setiap komentar dan entri
  aktivitas punya anchor dan "Salin tautan".
- Jangan: composer hanya di ujung riwayat panjang.
- Cek: gulir riwayat panjang: composer tetap bisa dicapai; salin tautan komentar, buka di tab baru →
  komentar itu terlihat.
- Sumber: R-33, R-34; Asana – The task pane, redesigned (riset DA-22), Jira – Watch, share and comment
  (riset DA-02).
- Status: V

**D-16 — Sumber progres terlihat**
- Lakukan: objective/KPI menampilkan apakah progres manual atau dihitung dari KPI/sub-objective,
  dengan aturan agregasi sesuai jenis metrik (aturan di bantuan, W-36); update status adalah entri
  bertanggal dengan riwayat; jendela hapus dihitung di zona waktu organisasi.
- Jangan: mencampur progres manual dan hasil hitung tanpa label sumber.
- Cek: di detail objective dan KPI, sumber progres terbaca tanpa membuka bantuan.
- Sumber: R-43; [Atlassian – Goal status](https://support.atlassian.com/platform-experiences/docs/use-goal-status-to-track-objectives-and-key-results)
  (riset DA-18), [Asana Help – Progress, status, and connecting work to goals](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals)
  (riset DA-21).
- Status: S

### 18.5 Navigasi

**D-17 — URL stabil dan deep link ke bagian**
- Lakukan: setiap record punya URL stabil; bagian/tab aktif di URL (hash atau query); tautan yang
  dibagikan membuka record di mode tampil.
- Jangan: state penting (tab, bagian) hanya di memori komponen.
- Cek: salin URL dengan bagian/tab, buka di tab baru → halaman membuka bagian yang sama.
- Sumber: R-40; SAP Fiori – Draft Handling (riset DP-32),
  [Asana Help – Task fields](https://help.asana.com/s/article/task-fields) (riset DA-23).
- Status: V

**D-18 — Judul dokumen**
- Lakukan: `document.title` = `<Nama record> – <Modul> – Palemo`.
- Jangan: judul tab yang sama untuk semua detail.
- Cek: buka dua detail di tab berbeda; judul tab browser membedakannya.
- Sumber: R-40; [GOV.UK DS – Page not found](https://design-system.service.gov.uk/patterns/page-not-found-pages/)
  (riset DP-33).
- Status: V

**D-19 — Breadcrumb di desktop, tautan induk di ponsel**
- Lakukan: 1280 px: breadcrumb hierarki (bukan riwayat) dengan `aria-current` di item terakhir;
  360 px: satu tautan induk (Kembali ke induk). Tidak pernah keduanya sekaligus.
- Jangan: breadcrumb dari riwayat browsing; tombol Kembali dan breadcrumb di layar yang sama.
- Cek: 1280 px: breadcrumb dengan `aria-current`; 360 px: hanya satu tautan induk.
- Sumber: R-40; SAP Fiori – Object Page (riset DP-28),
  [Fluent 2 – Breadcrumb](https://fluent2.microsoft.design/components/web/react/core/breadcrumb/usage)
  (riset DP-29), [GOV.UK DS – Back link](https://design-system.service.gov.uk/components/back-link/)
  (riset DP-30).
- Status: V

**D-20 — Kembali ke daftar dengan filter dan posisi gulir**
- Lakukan: filter daftar ada di query URL; kembali dari detail memulihkan filter dan posisi gulir.
- Jangan: kembali ke daftar tanpa filter atau di posisi paling atas.
- Cek: filter daftar, gulir, buka detail, tekan Back → filter dan posisi sama (IA-29).
- Sumber: R-40; [M3 – List-detail](https://m3.material.io/foundations/layout/canonical-examples/list-detail)
  (riset DP-31).
- Status: V

**D-21 — Sebelumnya/Berikutnya (opsional)**
- Lakukan: bila disediakan, panah sebelumnya/berikutnya di header berjalan pada hasil daftar terakhir
  (filter yang sama).
- Jangan: urutan prev/next yang tidak sama dengan daftar asal.
- Cek: buka item kedua dari daftar terfilter → Berikutnya membuka item ketiga dari daftar yang sama.
- Sumber: R-40; SAP Fiori – Object Page (riset DP-28), [Linear – Peek](https://linear.app/docs/peek)
  (riset DA-08).
- Status: V

### 18.6 Ponsel

**D-22 — Satu kolom, panel samping di bawah**
- Lakukan: di bawah lebar desktop satu kolom; panel samping menjadi bagian di bawah fakta kunci
  (atau bottom sheet); header kolaps saat digulir; hanya fakta kunci prioritas tinggi, sisanya di
  balik "Tampilkan lainnya".
- Jangan: dua kolom sempit di 360 px; metadata yang hilang di ponsel tanpa jalan untuk membukanya.
- Cek: 360 px: tidak ada scroll horizontal, panel samping ada di bawah, "Tampilkan lainnya" membuka
  sisa fakta.
- Sumber: R-41, R-34; SAP Fiori – Object Page (riset DP-35), SLDS (Spring '20) – Layout (riset DP-37),
  M3 – Supporting pane (riset DP-08).
- Status: V

**D-23 — Aksi utama dalam jangkauan jempol**
- Lakukan: aksi utama/final di bar bawah sticky dengan `env(safe-area-inset-bottom)`; edit pendek di
  bottom sheet dengan konfirmasi "Buang perubahan?" saat ditutup.
- Jangan: bar bawah menutupi field yang fokus atau bar timer/bottom nav.
- Cek: 360 px dan ponsel nyata: aksi utama terlihat di semua posisi gulir, tidak tertutup notch atau
  bottom nav; swipe sheet yang sudah diubah meminta konfirmasi.
- Sumber: R-41; SAP Fiori – Object Page (riset DP-36), Apple HIG – Sheets (riset DP-20).
- Status: S

**D-24 — Ponsel mendahulukan tugas cepat**
- Lakukan: di ponsel dahulukan status, field kunci, komentar, dan aksi utama; edit lanjutan di balik
  menu "Lainnya".
- Jangan: menyalin seluruh UI edit desktop ke 360 px.
- Cek: 360 px: status, aksi utama, dan komentar dapat dicapai tanpa membuka menu.
- Sumber: R-41; [Linear changelog – Introducing Linear Mobile](https://linear.app/changelog/2024-09-19-introducing-linear-mobile)
  (riset DA-10).
- Status: V

### 18.7 State

**D-25 — Memuat tanpa layout shift**
- Lakukan: skeleton seukuran header, fakta kunci, dan bagian; ruang aksi di header dicadangkan sampai
  `permissions` diketahui, lalu tombol dirender.
- Jangan: skeleton untuk tombol, menu, atau input; spinner halaman penuh; tombol yang muncul lalu
  menggeser judul.
- Cek: Slow 4G, cache mati, "Layout Shift Regions": muat detail → tidak ada area biru saat data dan
  tombol datang.
- Sumber: R-42; [Carbon – Loading pattern](https://carbondesignsystem.com/patterns/loading-pattern/)
  (riset DP-38).
- Status: V

**D-26 — Tidak ditemukan dan tanpa akses tampil sama**
- Lakukan: 404 dan 403 untuk record menampilkan halaman yang sama, mis. `Objective not available` /
  `Objective tidak tersedia` + tautan ke daftar; backend mengembalikan respons yang sama untuk keduanya.
- Jangan: kata "404", "Ups", teks merah, atau breadcrumb di halaman itu; pesan yang mengungkap bahwa
  record ada tetapi terlarang.
- Cek: buka ID acak dan ID milik divisi/tenant lain → halaman dan status HTTP sama.
- Sumber: R-42; GOV.UK DS – Page not found (riset DP-33), SAP Fiori – Draft Handling (riset DP-32,
  DP-40).
- Status: S

**D-27 — Ditutup, diarsipkan, atau read-only**
- Lakukan: satu banner di header (siapa, kapan, alasan bila ada), mis. `Closed Dec 12 by Rina` /
  `Ditutup 12 Des oleh Rina`; aksi edit dihapus; isi tetap bisa dibaca. Objective tahun lalu tampil
  read-only dengan banner yang sama.
- Jangan: banner bertumpuk; banner yang mengulang teks badge status; field yang tampak bisa diedit
  lalu ditolak saat disimpan.
- Cek: buka task selesai, project diarsip, dan objective tahun lalu: satu banner, tanpa kontrol edit,
  isi lengkap.
- Sumber: R-42; SAP Fiori – Object Page (riset DP-39),
  [GitHub Docs – Locking conversations](https://docs.github.com/en/communities/moderating-comments-and-conversations/locking-conversations)
  (riset DA-13), GitHub Docs – About pull requests (riset DA-15).
- Status: V

**D-28 — Aksi dari `permissions` respons**
- Lakukan: tampil-tidaknya aksi diambil dari objek `permissions` di respons API. Aksi yang tidak pernah
  dimiliki peran disembunyikan; aksi yang terblokir oleh state (mis. draft, ditutup) dinonaktifkan
  dengan alasan di tooltip. Backend tetap menegakkan otorisasi.
- Jangan: menghitung izin dari role di klien; tombol tersembunyi sebagai satu-satunya otorisasi.
- Cek: sebagai staff, supervisor, dan manager: aksi sesuai `permissions` di Network; kirim PATCH aksi
  tersembunyi lewat DevTools → 403.
- Sumber: R-42; sintesis dari SAP Fiori – Draft Handling (riset DP-40),
  [Jira Cloud – Configure the layout of the work item](https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout/)
  (riset DA-04).
- Status: S

### 18.8 Kerangka bersama

**D-29 — Semua detail memakai `DetailPage`**
- Lakukan: satu komponen `DetailPage` di `src/shared/detail` (bersama `DetailSection`,
  `DetailFallback`/`DetailSkeleton`/`DetailUnavailable`; `PageHeader` tetap di
  `src/shared/components`), dipakai oleh setiap route detail, dengan slot:
  - `breadcrumb` / `parent` (D-19);
  - `title` (`<h1>` dengan `PAGE_HEADING_ID`), `status`, `meta` (ID salin, pemilik) (D-1);
  - `primaryAction` dan `overflowActions` (menu "Lainnya") (D-1, D-28);
  - `banner` untuk ditutup/diarsip/read-only (D-27);
  - `facts`: ≤ 5 pasangan sebagai `<dl>` (D-2);
  - `main` (bagian atau tab, D-5, D-6) dan `aside` (panel metadata, D-3);
  - state `loading` (skeleton seukuran slot, D-25) dan `unavailable` (D-26).
  Responsif: 1280 px dua kolom `main` ~2/3 + `aside` ~1/3 (min ~360 px); di bawah lebar desktop `aside`
  dilipat di bawah `main` (D-22). Kartu dan panel memakai `rounded-xl` (F-3).
- Jangan: header, grid, atau skeleton detail buatan sendiri per fitur; slot yang diisi dengan urutan
  berbeda antarlayar.
- Cek: setiap route di §18.9 merender `DetailPage` (cari impornya); di 360 px dan 1280 px header, fakta
  kunci, dan panel berada di posisi yang sama di semua detail (IA-26, IA-36).
- Sumber: R-33, R-34, R-41, R-42; SAP Fiori – Object Page (riset DP-01), SLDS (Spring '20) – Layout
  (riset DP-06), M3 – Supporting pane (riset DP-08).
- Status: aturan proyek (strukturnya dari aturan V di atas)

### 18.9 Penerapan Palemo

| Layar | Struktur yang diharapkan |
|---|---|
| `tasks/$taskId` | Header: judul, status, pemilik/assignee, aksi utama Ajukan review; fakta: tenggat, prioritas, induk (KPI/project, IA-15), timer; main: deskripsi (inline edit), checklist, catatan revisi, aktivitas; aside: properti; ponsel: Ajukan review di bar bawah (§7.2) |
| `projects/$projectId` | Header: nama, status, pemilik; fakta: tanggal mulai–selesai, progres, jumlah task; main: task project dibatasi (D-12) + "Lihat semua", aktivitas; aside: anggota, reviewer, template asal; tutup/arsip dengan alasan (D-10) |
| `objectives/$objectiveId` | Header: nama, status risiko, pemilik, tahun; fakta: progres + sumbernya (D-16), jumlah KPI; main: KPI + editor bobot (mode edit, §7.5), update status, aktivitas; aside: divisi, anggota; objective tahun lalu read-only (D-27) |
| KPI (`objectives/$objectiveId/kpis/$kpiId`) | Saat ini hanya `edit`; detail KPI dibuka dari bagian KPI objective. Bila dibuat route detail: header nama, PIC, status; fakta: satuan, awal, target, aktual, arah, sumber aktual (D-16); main: riwayat aktual, task tertaut; breadcrumb Objective › KPI |
| `knowledge/$id` | Header: judul, status/versi, penulis, aksi utama Ubah (route `edit`); main: isi bacaan ±65ch; aside: metadata, versi; tanpa tab |
| `reviews/$reviewId` | Header: judul task, status review, pengaju; main: hasil kerja dan catatan; bar bawah sticky Setujui/Minta revisi/Tolak (D-11); aside: riwayat review |
| `org/divisions/$divisionId` | Header: nama divisi, supervisor, aksi utama Ubah (route `edit`); fakta: jumlah anggota, tim, objective; main: tim dan anggota dibatasi (D-12), simpan per bagian (§8.2); aside: visi, misi |
| User | Belum ada route detail (`users.tsx` adalah daftar). Bila dibuat: header nama, role, status; fakta: email, divisi; aksi Ubah role dengan konfirmasi (§8.2); main: aktivitas dari audit; tanpa page header di dalam sheet (D-1) |
| Event audit | Belum ada route detail (`audit.tsx` adalah daftar). Bila dibuat: header aksi + entitas, waktu di zona organisasi; fakta: aktor, request ID (bisa disalin), entitas tertaut; main: sebelum/sesudah; read-only tanpa aksi edit |

Pengecualian D-12 untuk `objectives/$objectiveId`: daftar KPI dimuat utuh dalam satu request
(`GET /objectives/{id}/kpis?limit=50`), lalu pratinjau menampilkan 10 KPI pertama. Ini bukan
"memuat semua anak lalu memotong di klien" yang dilarang D-12, karena (1) kontrak membatasi
paling banyak 50 KPI per objective (422 `kpi_limit_reached`), jadi bacaan tetap terbatas; (2) editor
bobot harus menampilkan dan menjumlahkan bobot semua KPI (total 100 %); (3) tautan dalam
`#kpi-<id>` ke KPI di luar 10 pertama harus bisa ditemukan; (4) tombol Tambah KPI memakai jumlah
total untuk batas 50. Task di bawah tiap KPI tetap dibatasi di server (`limit=10`). Bila batas KPI
dinaikkan di atas 50, pratinjau wajib beralih ke `limit=10` + total dari server.

## Lampiran: cara menghitung ulang kontras

Rumus WCAG yang dipakai:
- luminans relatif `0.2126 R + 0.7152 G + 0.0722 B` setelah linearisasi sRGB;
- rasio kontras `(L1 + 0.05) / (L2 + 0.05)`.

Overlay alpha dicampur di sRGB, misalnya item aktif sidebar `#ffffff12`. Perbaikan dicari dengan
menggeser lightness HSL sampai ambang tercapai. Saat W1 menulis token, setiap pasangan
`*-foreground` dicek ulang dengan color picker DevTools atau skrip yang sama.
