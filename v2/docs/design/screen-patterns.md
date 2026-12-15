# Pola layar

Bagian ini menetapkan pola untuk layar utama Palemo. Struktur halaman detail diatur di
[Halaman detail](detail-pages.md#halaman-detail).

## Pekerjaan saya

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
  [Bahasa, tanggal, dan angka](ui-writing.md#bahasa-tanggal-dan-angka).
- Status terlambat ditandai ikon dan teks; merah hanya tambahan.
- Keadaan kosong per filter, mis. "Tidak ada task jatuh tempo hari ini". Filter Hari ini menautkan
  ke **Lihat minggu ini**. Tombol **Buat task** tampil di keadaan kosong filter Semua yang terbuka.
- Daftar task dan daftar KPI di layar ini memakai **Muat lagi**, bukan pagination (lihat
  [Pagination cursor](data-tables.md#pagination-cursor)).

## Detail task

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

## Timer

Timer aktif selalu terlihat di shell.

- **Ponsel**: bar ringkas di atas bottom nav berisi nama task (dipotong), durasi (format di bawah), dan
  tombol Stop (44 px). Mengetuk bar membuka task. Ruangnya dicadangkan (lihat
  [Layout shift](foundations.md#layout-shift)).
- **Tablet dan desktop**: kartu di kaki sidebar, tepat di atas menu akun. Kartu berisi nama task
  (tautan), durasi, dan tombol Stop. Di icon rail, kartu hanya berisi ikon (tautan ke task),
  durasi, dan Stop. Sidebar selalu tampil, sehingga timer tidak bergantung pada baris atas dan tidak
  menggeser konten.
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

## Papan task

- Papan adalah tampilan lain dari daftar task yang sama. Pilihannya ada di grup **Tampilan**
  (**Daftar** / **Papan**) dan disimpan di URL (`?view=board`), bukan di halaman terpisah.
- Setiap aksi seret dan lepas punya alternatif tanpa seret: tombol **Pindahkan ke…** di kartu
  membuka menu kolom tujuan (WCAG 2.2 SC 2.5.7).
- Papan tidak membuat transisi baru. Kolom yang hanya bisa dicapai lewat keputusan reviewer
  (Selesai, Perlu revisi, Ditolak) membuka dialog keputusan untuk reviewer; pemirsa lain mendapat
  toast berisi alasannya, dan kartu kembali ke kolom asal.
- Setiap kolom dipaginasi (50 kartu + **Muat lainnya**). Jumlah di heading kolom ditulis `50+`
  selama masih ada halaman berikutnya.
- **Lebar**: papan memakai lebar penuh area konten. Mulai `md`, kolom berbagi lebar sama rata
  (10–20rem), sehingga di 1280 px lima kolom terlihat tanpa scroll horizontal. Di bawah `md`, kolom
  selebar `min(85vw, 18rem)` dan digeser dengan scroll snap.
- **Kolom kosong** menyempit menjadi strip 3rem berisi nama dan jumlah. Strip tetap menjadi target
  lepas dan melebar saat kartu diseret di atasnya.
- **Di Detail project**: papan mengisi satu baris penuh di bawah fakta kunci (slot `sectionNav`
  `DetailPage`). Deskripsi dan panel samping tetap dua kolom di bawahnya, sesuai
  [Panel pendukung di bawah konten utama](navigation-pages-and-settings.md#panel-pendukung-di-bawah-konten-utama). Tampilan Daftar
  tetap di kolom utama.
- **Kartu** berisi judul (maks. 3 baris, judul lengkap di tooltip), satu tanggal, avatar PIC, dan
  menu **⋯** bernama aksesibel "Pindahkan ‹judul› ke…". Tanggal relatif bila terlambat atau jatuh
  tempo dalam 7 hari ("Besok", "Terlambat 2 hari"; merah hanya untuk terlambat), selain itu
  absolut. Tanpa tenggat, baris tanggal tidak tampil. Induk tampil hanya untuk KPI, atau project
  di luar Detail project.

## Antrean review dan keputusan

- Daftar diurutkan dari yang paling lama menunggu. Kolomnya: task, KPI atau Project, PIC utama,
  dan lama menunggu (relatif, "3 hari"). Filter status disimpan di URL `?status=pending|decided`.
- Lama menunggu hanya ditampilkan sebagai angka, tanpa warna merah.
- Setiap review dibuka di route `/reviews/$id` di semua lebar layar.
- Keputusan diambil di halaman, bukan modal, karena reviewer perlu melihat hasil kerja:
  - catatan (`Textarea`) di kolom utama, wajib untuk minta revisi dan tolak (labelnya menyebut
    wajib); catatan kosong memfokuskan field beserta error-nya;
  - tombol keputusan (setujui, minta revisi, tolak) di bar keputusan yang sticky.
- Setujui dan tolak memakai konfirmasi (lihat [Konfirmasi dan urungkan](interaction-and-motion.md#konfirmasi-dan-urungkan)).
- Bila orang lain sudah memutuskan lebih dulu (`409`), halaman menjelaskannya dan menampilkan
  keputusan tersebut.
- Setelah keputusan, review berikutnya yang menunggu terbuka (atau antrean kosong), dan
  `role="status"` mengumumkan hasilnya, mis. "Disetujui. 4 tersisa."
- Self-review: tombol keputusan tidak ditampilkan, dan API tetap menolak dengan `403`.

## Divisi, objective, KPI, dan editor bobot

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
  [Ponsel: tabel menjadi kartu](data-tables.md#ponsel-tabel-menjadi-kartu)).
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

## Dashboard

Dashboard Palemo bersifat operasional: dibaca sekilas, satu fokus, dan interaksi minimal.

- Pakai bar atau garis progres. Hindari gauge, donut atau pie, treemap, dan grafik 3D.
- Warna tidak dipakai untuk menyatakan besaran.
  [NN/g dashboards](https://www.nngroup.com/articles/dashboards-preattentive/) — V.
- **Kinerja** (manager): tile risiko berisi total, lalu `DataTable` satu baris per divisi (kartu di
  ponsel) berisi capaian sasaran %, capaian KPI %, dan jumlah per status risiko. Divisi berisiko
  di atas. `/overview?division=ID` menampilkan **Kinerja ‹Divisi›**: paling banyak 5 tile, setiap
  tile tautan ke daftarnya, dan satu **Cara membaca**.

- Status risiko memakai badge teks dan ikon dari set tetap (lihat
  [Set kata risiko kecil dan tetap](ui-messages.md#set-kata-risiko-kecil-dan-tetap)); token warnanya di
  [Token shadcn](foundations.md#token-shadcn).
- Beban kerja: tabel orang × (selesai, terbuka, terlambat), angka saja, tanpa warna merah. Minggu
  dipilih lewat URL `?week=`.
- Grafik dimuat secara lazy, dan setiap grafik punya padanan teks atau tabel (WCAG 1.1.1, 1.4.1).
- Angka di dashboard sama persis dengan respons API. Pembulatan memakai satu helper format persen
  di `src/shared/lib`, sehingga tidak ada pembulatan berbeda antarlayar.
## Knowledge: editor penuh dan tampilan baca

Knowledge mengikuti pola editor dokumen (Google Docs, Notion, Confluence): dokumen dibuat dengan satu
klik, ditulis di layar penuh, disimpan otomatis, dan dibaca di kolom baca yang sempit. Pola ini
menggantikan form "judul, jenis, divisi, lalu editor" yang dipakai sebelumnya. Riset pendukung ada di
[riset aplikasi pembanding](../../web/research/ux-benchmark-apps.md).

### Dokumen baru dengan satu klik

- **Lakukan**: **New document** di daftar Knowledge membuka menu template (Blank, SOP, Guide).
  Memilih template langsung membuat draf privat (`status=draft`, `Idempotency-Key`) dan membuka
  editor; `/knowledge/new?template=` melakukan hal yang sama lalu mengganti entri riwayat.
- **Jangan**: form judul, jenis, divisi, atau berbagi sebelum editor terbuka.
- **Cek**: dari daftar Knowledge, pilih **New document › SOP**. Editor terbuka dengan heading SOP,
  kursor berada di paragraf pertama di bawah heading pertama (bukan di heading), dan mengetik tanpa
  klik tersimpan sebagai paragraf biasa.
- **Status**: S

### Editor layar penuh dengan bar atas tipis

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

### Chrome Wordcraft di dalam editor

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
  - tab Mailings, Developer, Citations, dan Help disembunyikan lewat `tools.customizeRibbon` (`hide`).
    Developer dan Citations tidak berfungsi tanpa content control atau penyedia sitasi; Help berisi
    pembaruan, Discord, dan daftar perintah. Draw tetap tampil karena tinta tersimpan di DOCX;
  - pemakaian pertama memakai ribbon ringkas (`ribbonCollapsed = true`, penanda localStorage
    `palemo-editor-defaults`); pilihan pengguna sesudahnya dipertahankan. Penggaris dimatikan saat
    dokumen terbuka (`view.state`, `view.ruler`) dan bisa dinyalakan lewat View › Ruler;
  - tab File (New, Open, Close, Save As yang bentrok dengan alur dokumen Palemo) ditutup elemen
    `data-slot="wordcraft-file-tab-cover"` 48×32 px berwarna latar tab Wordcraft (`#f0f0f0`, gelap
    `#1f1f1f`); tema Wordcraft mengikuti tema Palemo lewat `view.interfaceTheme`;
  - tombol Share Wordcraft membuka dialog Bagikan Palemo. API Wordcraft tidak bisa menyembunyikannya,
    dan `file.share` di mode host hanya mengembalikan petunjuk. Tombol itu menempel di tepi kanan baris
    tab, jadi bridge menangkap pointer, mouse, dan touch di 24 px paling kanan baris tab (y 32–66 px
    di dalam iframe);
  - dokumen baru dan impor Markdown memakai font tema Inter yang dibundel Wordcraft
    (`design.themeFonts`), tanpa unduhan font tambahan. Dokumen baru diberi bahasa locale Palemo
    (`review.language`, id-ID atau en-US). Wordcraft tidak punya kamus Indonesia, jadi teks id-ID
    tidak diberi garis merah;
  - Comments dan mode Editing tetap tampil: komentar dan tracked changes tersimpan di DOCX.
- **Pengecualian**: pemilih font Wordcraft 0.21.0 di web tetap menampilkan "Loading fonts…" dan tidak
  bisa dibuka. Status bar tidak bisa disembunyikan lewat API. Antarmuka Wordcraft tidak punya bahasa
  Indonesia. Dokumen lama yang memakai Aptos tetap menampilkan peringatan font.
- **Jangan**: menyuntikkan CSS ke halaman `/editor/` atau mengubah CSP-nya untuk tujuan ini;
  menebak posisi tombol yang tidak menempel ke tepi.
- **Cek**: di 1280 px dan 360 px (DPR 2–3) editor tidak menampilkan AutoSave, judul kedua, kotak cari,
  avatar, tab File, Mailings, Developer, Citations, atau Help. Share Wordcraft membuka dialog Bagikan
  Palemo. Dokumen baru di locale id: status bar "Indonesian (no dictionary)", tanpa garis merah, tanpa
  "fonts not installed". Ganti tema Palemo: baris tab Wordcraft ikut berganti. Saat Wordcraft naik
  versi, ukur ulang tinggi title bar dan baris tab serta posisi tab File dan tombol Share.
- **Status**: S

### Aksi lain di menu ⋯

- **Lakukan**: menu **⋯** editor berisi, berurutan: Details, Link to work, Comments, Version
  history, Name version, Download DOCX, Export PDF, lalu Delete document (destruktif, terakhir). Di
  tampilan baca: Download DOCX, Export PDF, Version history, Link to work, Comments, Activity, Delete
  document. Item
  yang tidak bisa dipakai tetap tampil nonaktif dengan alasan di tooltip (mis. "Nothing saved yet").
  Pembaca tanpa hak ubah tetap bisa mengunduh dan mengekspor.
- **Jangan**: item yang hilang tanpa alasan; Delete di posisi selain terakhir.
- **Cek**: buka **⋯** sebagai penulis dan sebagai pembaca; urutan dan item sesuai daftar di atas.
- **Status**: S

### Tautan ke pekerjaan dari dalam editor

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

### Komentar Wordcraft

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

### Watermark draf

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

### Simpan otomatis dan versi per sesi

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

### Draf privat

- **Lakukan**: dokumen baru adalah draf yang hanya terlihat oleh pembuatnya ("Draft · Only you").
  **Share › Publish** membuatnya terlihat sesuai berbagi. Draf kosong dihapus saat editor ditutup.
  Privasi draf ditegakkan di API (authz dan query), bukan hanya di UI.
- **Jangan**: menampilkan target berbagi divisi pada draf seolah sudah terlihat.
- **Cek**: jalankan J-W9: supervisor tidak menemukan draf staff sampai draf itu dipublikasikan.
- **Status**: S

### Tampilan baca

- **Lakukan**: kolom baca ±72ch dengan satu baris meta "Jenis · Divisi · Updated ‹waktu› by
  ‹nama›" dan badge Draft. Daftar isi dari heading: sticky di samping mulai `lg`, menu dropdown di
  bawah `lg`, tidak tampil bila dokumen tanpa heading. "Used in" berupa chip yang membungkus baris;
  lebih dari 6 chip memakai **Show more** / **Show less**. Header: **Edit** (primary), **Share**
  dengan chip status berbagi, dan **⋯**. Versi lama menampilkan banner dengan **Restore version n**
  dan **Back to current version**.
- **Pengecualian**: detail knowledge tidak memakai strip fakta kunci dan panel samping dari
  [Isi utama dan panel metadata](detail-pages.md#isi-utama-dan-panel-metadata), karena isi dokumen adalah konten
  utama.
- **Cek**: di 360 px, chip membungkus tanpa scroll horizontal dan daftar isi tersedia lewat menu.
- **Status**: S

### Daftar Knowledge

- **Lakukan**: filter **Show** (All documents / My drafts, `?status=draft`) bagi yang boleh menulis,
  bersama filter Comments (Has open comments), Kind, dan Division. Baris **Recently opened** (paling banyak 6) tampil di atas daftar
  hanya tanpa pencarian, cursor, atau filter draf.
- **Pengecualian**: **Recently opened** adalah satu-satunya bagian selain daftar utama yang boleh
  ada di halaman daftar (lihat [Halaman daftar hanya berisi daftar](navigation-pages-and-settings.md#halaman-daftar-hanya-berisi-daftar));
  bagian itu berisi link, bukan field atau tombol Simpan.
- **Jangan**: tab "All / My drafts" (lihat
  [Filter memakai kontrol filter, bukan tab](navigation-pages-and-settings.md#filter-memakai-kontrol-filter-bukan-tab)).
- **Status**: S
