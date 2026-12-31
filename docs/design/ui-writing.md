# Penulisan UI

Bagian ini menetapkan cara menulis teks antarmuka: label, penjelasan, angka, istilah, nada, pesan,
tombol, dan status. Contoh ditulis berpasangan `en` / `id`. Aturan bahasa teknis (plural, format
tanggal dan angka) ada di [Bahasa, tanggal, dan angka](#bahasa-tanggal-dan-angka). Riset pendukung ada
di [riset IA dan penulisan UI](../../apps/web/research/ia-and-ui-writing.md).

Periksa teks di layar yang berjalan pada 360 px dan 1280 px, dalam `en` dan `id`. Temuan berikut
tergolong tinggi: pengaturan yang dicampur ke halaman daftar atau tabel, dan penjelasan sistem
sebagai paragraf permanen di layar utama.

## Label, bukan kalimat

### Label dan nilai

- **Lakukan**: `Year to date 95%` / `Tahun berjalan 95%`; chip `As of Dec 12` / `Per 12 Des`;
  `Due Mar 14` / `Tenggat 14 Mar`. Chip `As of` / `Per` hanya tampil bila datanya bukan per hari ini
  ([0061](../decisions/0061-informasi-tampil-hanya-bila-berguna.md)).
- **Jangan**:
  - `This division has reached 95% so far this year.` / `Divisi ini telah mencapai 95% sejauh ini
    pada tahun berjalan.`;
  - `This task is due on March 14` / `Tugas ini jatuh tempo pada tanggal 14 Maret`;
  - baris metadata naratif yang merangkai klausa dengan titik tengah, mis. `As of Dec 12, 2026 ·
    94.8% of 2026 elapsed` (tulis `Per 12 Des` dan `Tahun berjalan 95%`).
- **Cek**: baca semua teks yang bukan input, pesan, atau konten user. Kalimat lengkap (subjek dan
  predikat) yang bisa diganti label dan nilai adalah temuan sedang, termasuk frasa naratif di baris
  metadata atau kontrol dashboard.
- **Sumber**: [Apple HIG writing](https://developer.apple.com/design/human-interface-guidelines/writing).
- **Status**: V

### Kata kunci di depan, tanpa "Anda bisa"

- **Lakukan**: `Status: Active` / `Status: Aktif`.
- **Jangan**: `You can see the status of this project here` / `Di sini Anda bisa melihat
  status proyek ini`.
- **Cek**: label dan helper text dimulai dengan kata kunci; tidak ada "you can" atau "Anda bisa".
- **Sumber**: [Microsoft top 10 tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice).
- **Status**: V

### Tanpa titik atau titik dua di akhir judul dan label

- **Lakukan**: `Progress` / `Progres`.
- **Jangan**: `Progress:` / `Progres:`; `Audit log.` / `Log audit.`
- **Cek**: akhir setiap judul, heading, label field, label tombol, dan item menu.
- **Sumber**: Microsoft top 10 tips,
  [Atlassian language and grammar](https://atlassian.design/foundations/content/language-and-grammar).
- **Status**: V

### Heading berupa kata benda pendek dan paralel

- **Lakukan**: `KPIs / Members / Activity` / `KPI / Anggota / Aktivitas`.
- **Jangan**: `Here are your objectives.` / `Berikut objective Anda.`
- **Cek**: heading pada level yang sama punya bentuk tata bahasa yang sama.
- **Sumber**: [M3 UX writing](https://m3.material.io/foundations/content-design/style-guide/ux-writing-best-practices),
  [Microsoft headings](https://learn.microsoft.com/en-us/style-guide/scannable-content/headings).
- **Status**: V

## Label ringkas

Aturan ini berlaku untuk teks yang dibuat aplikasi, dalam `en` dan `id`. Isi yang ditulis user tidak
diubah. Pesan keadaan dan error tetap berbentuk `Fakta · Aksi`
([Pesan](ui-messages.md#teks-kosong-error-konfirmasi-dan-toast)), dan item menu mengikuti
[Label menu](ui-messages.md#label-menu).

| Jangan | Lakukan |
|---|---|
| Hari ini 08.10 oleh Rina Putri · Menunggu 0 menit | **Pengajuan ke-1** / Rina Putri · Hari ini 08.10 |
| Revisi diminta Kemarin 17.05 oleh Dedi Saputra | **Revisi diminta** / Dedi Saputra · Kemarin 17.05 |
| Diperbarui 9 Mar 15.42 oleh Rina Putri | **Diperbarui** / Rina Putri · 9 Mar 15.42 |
| OPS-12 · Review diminta · Rina Putri · 2 lainnya | OPS-12 · Review diminta, avatar Rina Putri, `+2` |
| Berulang setiap bulan pada tanggal 5 · Melewati Sabtu dan Minggu | **Berulang** / Bulanan, tanggal 5 · Hari kerja |

### Satu baris, satu orang, satu waktu

- **Lakukan**: tulis peristiwa sebagai judul atau label, lalu `‹nama› · ‹waktu›`. Berlaku untuk
  pengajuan, keputusan, revisi, pembatalan, penyelesaian, versi dokumen, pembaruan, dan pencatat
  realisasi. Pakai `PersonTime` (`src/shared/display/person-time.tsx`).
- **Jangan**: `by` / `oleh`; peristiwa, orang, dan waktu dalam satu kalimat.
- **Cek**: cari `by ` dan `oleh ` di katalog teks. Tidak ada yang menghubungkan waktu dengan nama.
- **Status**: Aturan proyek

### Waktu disebut sekali

- **Lakukan**: tampilkan waktu peristiwa saja. Di Antrean review, tulis jam pengajuan pada hari yang
  sama, lalu lamanya mulai satu hari (`4 days` / `4 hari`), di kolom atau tab yang sudah berlabel
  **Menunggu**. Lamanya bercetak tebal mulai 2 hari.
- **Jangan**: lama menunggu di samping waktu pengajuan; nilai nol seperti `0 minutes` / `0 menit`.
- **Cek**: baca setiap baris yang memuat waktu. Hanya ada satu waktu per peristiwa.
- **Status**: Aturan proyek

### Paling banyak satu titik tengah per baris

- **Lakukan**: tampilkan orang sebagai avatar tanpa menulis namanya lagi, dan sisanya sebagai angka
  (`+2`). Nama aksesibel tetap memuat nama dan jumlah lengkap.
- **Jangan**: tiga fakta atau lebih yang dirangkai dengan titik tengah.
- **Cek**: hitung `·` di setiap baris. Periksa nama aksesibel baris yang memakai avatar.
- **Status**: Aturan proyek

### Properti adalah label dan nilai

- **Lakukan**: `Repeats` / `Berulang` sebagai label, dan `Monthly, day 5 · Weekdays` / `Bulanan, tanggal
  5 · Hari kerja` sebagai nilai.
- **Jangan**: nilai yang mengulang labelnya, atau kalimat yang menjelaskan aturan pengulangan.
- **Cek**: tutup labelnya lalu baca nilainya. Kata di label tidak muncul lagi.
- **Status**: Aturan proyek

## Penjelasan sistem bukan teks permanen

### Aturan sistem di tooltip, popover, atau halaman bantuan

- **Lakukan**: satu **?** per konsep per layar, di tempat konsep itu pertama tampil. Layar dengan
  lebih dari satu aturan memakai satu ikon **?** dengan nama aksesibel **Cara membaca** di header, bukan
  **?** di setiap kolom atau tile. Teks "Cara membaca" tidak tampil di samping ikonnya. Bantuan ini memakai
  satu komponen (`ReadingGuide`, dengan tampilan pemicu yang sama seperti `HelpPopover`) di ujung kanan
  toolbar filter tahun di semua layar. Popover berisi aturan hitungnya. Popover bisa dibuka dengan tap dan keyboard (tooltip yang hanya muncul saat hover tidak
  cukup, lihat [Tooltip](interaction-and-motion.md#tooltip)).
- **Jangan**: paragraf permanen di bawah judul, seperti `The objective’s achievement is the weighted
  average of its KPIs…` / `Capaian objective adalah rata-rata tertimbang dari KPI-nya…`.
- **Cek**: untuk setiap paragraf permanen di layar utama, tanyakan apakah paragraf itu dibutuhkan
  untuk menyelesaikan tugas saat ini. Bila tidak, pindahkan ke popover atau bantuan, atau hapus.
  Paragraf aturan sistem di layar utama adalah temuan tinggi.
- **Sumber**: [Atlassian voice and tone](https://atlassian.design/foundations/content/voice-tone),
  [Linear updates](https://linear.app/docs/initiative-and-project-updates),
  [Atlassian Focus insights](https://support.atlassian.com/focus/docs/get-insights-on-focus-areas/).
- **Status**: V

### Hapus teks yang tidak dibutuhkan

- **Lakukan**: judul halaman saja (`Performance` / `Kinerja`).
- **Jangan**: subjudul yang mendeskripsikan halaman, seperti `Achievement and projects of this division,
  with the items that need attention.` / `Capaian dan proyek divisi ini, beserta item yang perlu
  perhatian.`
- **Cek**: hapus kalimat itu dalam pikiran. Bila tugas tetap bisa diselesaikan, kalimat itu temuan.
- **Batas panjang teks**:
  - Tidak ada helper permanen `Up to 200 characters` / `Maksimal 200 karakter`.
  - Field satu baris memakai `maxLength` (input berhenti di batas).
  - Textarea dan `MarkdownEditor` memakai `LengthCounter` (`src/shared/forms/length-counter.tsx`) sebagai
    `description`. Penghitung `3,400 of 4,000 characters` / `3.400 dari 4.000 karakter` baru
    terlihat mulai 80% batas, dan barisnya selalu dicadangkan agar tidak ada layout shift. Di bawah
    80%, penghitung hanya dibaca pembaca layar.
  - Batas jumlah item tetap menyebut satuannya: `Up to 50 teams` / `Maksimal 50 tim`.
- **Sumber**: Atlassian voice and tone,
  [GOV.UK designing good questions](https://www.gov.uk/service-manual/design/designing-good-questions).
- **Status**: V

### Teks bantuan tidak menunjuk posisi layar

- **Lakukan**: tautan langsung `Notification settings` / `Pengaturan notifikasi`.
- **Jangan**: `Use the menu on the left, then go to Settings > Notifications` / `Buka menu di kiri,
  lalu Pengaturan > Notifikasi`.
- **Cek**: tidak ada teks berisi "di kiri", "di atas", "menu di samping", atau jalur menu.
- **Sumber**: GOV.UK designing good questions, Apple HIG writing.
- **Status**: V

### Label switch menyebut keadaan aktif saja

- **Lakukan**: `Notify reviewers` / `Beri tahu reviewer`.
- **Jangan**: `When on, reviewers are notified; when off, they aren’t` / `Jika aktif, reviewer diberi
  tahu; jika tidak, reviewer tidak diberi tahu`.
- **Cek**: label switch tidak menjelaskan keadaan nonaktif.
- **Sumber**: Apple HIG writing.
- **Status**: V

### Keadaan kosong bukan tempat informasi tetap

- **Lakukan**: `No KPIs yet · Add KPI` / `Belum ada KPI · Tambah KPI`. Bagian kosong di dalam halaman
  detail menjadi satu tombol kecil (`EmptyState compact` atau aksi bagian saja), bukan kartu kosong.
- **Jangan**: aturan bobot KPI atau cara hitung capaian di panel kosong, karena panel itu hilang
  begitu data pertama ada.
- **Cek**: isi satu data; tidak ada informasi penting yang hilang bersama keadaan kosong.
- **Sumber**: Apple HIG writing.
- **Status**: V

### Badge hanya untuk pengecualian

- **Lakukan**: badge untuk status yang mengubah tindakan (`Rejected`, terlambat),
  paling banyak dua per baris atau header. Status lain berupa teks.
- **Jangan**: badge yang sama di setiap baris (`To do`, `Active`); tanggal relatif di samping tanggal
  absolut (`Today` di samping `Dec 15`).
- **Cek**: di daftar dengan 10 baris, badge hanya muncul di baris yang perlu ditindak.
- **Sumber**: [Atlassian lozenge](https://atlassian.design/components/lozenge/usage), riset
  kejelasan butir H2–H3.
- **Status**: V

## Presisi sesuai keputusan

### Persen bulat, satu format per layar

- **Lakukan**: `62%` di kartu dan tabel. Nilai persis di tooltip atau popover hanya bila nilai itu
  bisa mengubah keputusan.
- **Jangan**: `62.47%` / `62,47%` di ringkasan; `67%` dan `66.67%` / `66,67%` di layar yang sama.
- **Cek**: semua persen di satu layar punya jumlah desimal yang sama.
- **Sumber**: [Microsoft numbers](https://learn.microsoft.com/en-us/style-guide/numbers). Pembulatan
  dengan nilai persis di tooltip adalah turunan dari sumber itu.
- **Status**: S

### Angka berupa numeral dan disembunyikan bila datanya tidak ada

- **Lakukan**: `1,234 tasks` / `1.234 tugas`; `3 of 8 KPIs` / `3 dari 8 KPI`. Bila data tidak
  tersedia, angkanya tidak ditampilkan.
- **Jangan**: `three of eight KPIs` / `tiga dari delapan KPI`; `0` saat data gagal dimuat atau belum
  ada.
- **Cek**: blokir request di DevTools; angka hitungan tidak berubah menjadi `0`.
- **Sumber**: Microsoft numbers,
  [Primer degraded experiences](https://primer.style/product/ui-patterns/degraded-experiences/).
- **Status**: V

### Tenggat absolut, aktivitas lampau relatif

- **Lakukan**: `Due Dec 12, 2026` / `Tenggat 12 Des 2026`, boleh ditambah konteks seperti `Overdue
  by 2 days` / `Terlambat 2 hari`. Aktivitas `Today 8:10 AM` / `Hari ini 08.10` atau `3 hours ago` /
  `3 jam lalu` sebagai teks biasa tanpa popover tanggal-jam ([0056](../decisions/0056-papan-dan-kartu.md#waktu-relatif)). Format dan ambangnya ada di
  [Bahasa, tanggal, dan angka](#bahasa-tanggal-dan-angka).
- **Jangan**: tenggat yang hanya relatif tanpa tanggal; `2026-12-09 14:05:37` di baris daftar;
  `12/10/2026`.
- **Cek**: setiap tenggat di layar memuat tanggal. Waktu relatif tidak membuka popover tanggal-jam
  ([0056](../decisions/0056-papan-dan-kartu.md#waktu-relatif)).
- **Sumber**: [Primer RelativeTime](https://primer.style/product/components/relative-time/guidelines/),
  [Atlassian date and time](https://atlassian.design/foundations/content/date-time). Atlassian
  memakai ambang 7 hari dan Primer ±1 bulan; Palemo memakai 7 hari.
- **Status**: V

### Tanpa ordinal, rentang memakai kata

- **Lakukan**: `Nov 10 to Dec 21` / `10 Nov sampai 21 Des`.
- **Jangan**: `10th Nov – 21st Dec` / `10 Nov – 21 Des`.
- **Cek**: rentang tanggal di filter, project, dan periode.
- **Sumber**: [GOV.UK A to Z style guide](https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/).
- **Status**: V

### Perubahan kecil tidak dilaporkan

- **Lakukan**: tampilkan perubahan progres hanya bila cukup besar untuk berarti. Linear memakai
  ambang lebih dari 2%; ambang Palemo belum ditetapkan.
- **Jangan**: `+0.3%` / `+0,3%` sebagai sorotan.
- **Cek**: indikator perubahan tidak muncul untuk selisih di bawah ambang.
- **Sumber**: Linear updates.
- **Status**: V

## Nada

### Netral seperti produk, tanpa "kami"

- **Lakukan**: `Unable to load data · Try again` / `Data tidak bisa dimuat · Coba lagi`.
- **Jangan**: `Something went wrong on our side` / `Terjadi kesalahan di sisi kami`; `We couldn’t …`
  / `Kami tidak bisa …`.
- **Cek**: cari "we", "our", dan "kami" di teks layar dan di locale.
- **Sumber**: Apple HIG writing. Atlassian memakai contoh "We couldn't load your page"; Palemo
  mengikuti Apple dan Primer.
- **Status**: V

### Tanpa sapaan, permohonan, maaf, atau tanda seru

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

### Hemat kata ganti, jangan campur "saya" dan "Anda"

- **Lakukan**: hilangkan kata ganti bila kalimat tetap jelas: `Check the connection and try again` /
  `Periksa koneksi lalu coba lagi`.
- **Jangan**: judul `My KPIs` / `KPI saya` dengan teks `your KPIs` / `KPI Anda` di layar yang sama.
- **Cek**: satu layar tidak memuat "saya" dan "Anda" (atau "my" dan "your") sekaligus, di luar nama
  item navigasi.
- **Sumber**: [M3 word choice](https://m3.material.io/foundations/content-design/style-guide/word-choice).
- **Status**: V

Nama "KPI saya" dan "Ditugaskan ke saya" tampil di setiap layar, sedangkan banyak string `id`
memakai "Anda". Karena itu, nama item navigasi dikecualikan dari aturan ini.

### Tanpa pola tulisan mesin dan penjelasan berlebihan

- **Lakukan**: kalimat pendek yang langsung menyebut hal atau aksi.
- **Jangan**: pola "bukan X, melainkan Y" / "it's not X, it's Y"; titik dua atau titik tengah
  bertumpuk; kalimat yang mendeskripsikan diri (`This page shows…` / `Halaman ini menampilkan…`);
  penjelasan yang mengulang label.
- **Cek**: baca semua teks yang bukan label di layar; pola di atas adalah temuan sedang.
- **Sumber**: turunan dari Microsoft top 10 tips dan Atlassian voice and tone. Ini aturan proyek;
  tidak ada pedoman resmi yang menyebut tulisan mesin.
- **Status**: S

### Keadaan, bukan perintah

- **Lakukan**: `Year closed · Admins only` / `Tahun ditutup · Hanya admin`.
- **Jangan**: `Delete its KPIs first.` / `Hapus KPI-nya dulu.`
- **Cek**: aturan dan contoh ada di [Sebutkan keadaannya](ui-messages.md#sebutkan-keadaannya).
- **Status**: Aturan proyek

### Tidak lucu, kata pendek dan polos

- **Lakukan**: `Send` / `Kirim`.
- **Jangan**: `Let’s do it!` / `Gas!`.
- **Cek**: tombol, toast, dan keadaan kosong tanpa candaan atau slang.
- **Sumber**: Apple HIG writing.
- **Status**: V

## Bahasa, tanggal, dan angka

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Kategori plural CLDR: `en` memakai `one` dan `other`; `id` hanya `other`. | Pesan ICU `{count, plural, one {# task} other {# tasks}}`. Terjemahan `id` cukup `other {# task}`. Jangan menulis "1 task(s)". | [CLDR plural rules](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html), [Lingui plurals](https://lingui.dev/guides/plurals) | V |
| `i18n.date()` dan `i18n.number()` Lingui sudah deprecated. Panggil `Intl` langsung dengan `i18n.locale`. | `useFormat()` di `src/shared/lib/format.ts`: `number`, `percent`, `date`, `dateTime`, `relative`, dan lainnya, dengan formatter di-cache per locale dan zona. | [Lingui core reference](https://lingui.dev/ref/core) | V |
| Tanggal dan jam ditampilkan di zona waktu organisasi (`/me.tenant.timezone`), bukan zona browser. | `src/shared/lib/org-date.ts` (`useOrgTimeZone`, `todayInZone`). Tanggal bisnis (`YYYY-MM-DD`) ditampilkan tanpa pergeseran zona. | — | Aturan proyek |
| Jangan menulis format tanggal dan angka dengan tangan. Jam `id` memakai 24 jam (h23), `en` 12 jam. | Lihat contoh di bawah tabel. | Intl (uji lokal di Bun) | V |
| Tanggal relatif untuk peristiwa yang baru terjadi; absolut untuk yang perlu tepat atau sudah lebih dari 7 hari. Pakai `<time datetime>`. | Tenggat selalu absolut, ditambah konteks ("hari ini", "terlambat 2 hari"). Lama menunggu review mengikuti [Waktu disebut sekali](#waktu-disebut-sekali). Peristiwa bernama memakai `format.moment`: "Hari ini 08.10", "Kemarin 17.05", lalu "9 Mar 15.42". Log audit selalu absolut. `RelativeTime` (`src/shared/lib/relative-age.ts`, diuji di `tests/`) hanya memakai bentuk numerik di bawah 7 hari kalender (zona organisasi): < 1 menit "baru saja" / "just now", lalu "5 menit lalu", "3 jam lalu", "kemarin", "2 hari lalu". Mulai 7 hari: tanggal ("8 Des"; tahun hanya bila beda tahun: "13 Des 2025"). Tidak pernah "kemarin dulu" atau "lusa" (`Intl.RelativeTimeFormat` `numeric: "auto"` menghasilkannya di `id`). `RelativeTime` adalah teks biasa tanpa popover tanggal-jam ([0056](../decisions/0056-papan-dan-kartu.md#waktu-relatif)). | [Cloudscape timestamps](https://cloudscape.design/patterns/general/timestamps/). Ambang 7 hari: P | S |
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
