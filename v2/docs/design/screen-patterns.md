# Pola layar

Bagian ini menetapkan pola untuk layar utama Palemo. Struktur halaman detail diatur di
[Halaman detail](detail-pages.md#halaman-detail).

## Tugas

Layar ini (`/tasks`) dipakai staff, supervisor, dan manager. Isinya papan task tim: semua task yang
boleh dibaca pemirsa di divisinya, yaitu task lepas, task KPI, dan task project. Halaman ini hanya
punya papan, tanpa pilihan Daftar/Papan. Keputusannya ada di
[0040](../decisions/0040-halaman-tugas-papan-tim.md).

- Urutan isi halaman:
  1. Pengingat KPI: satu baris, hanya bila ada KPI milik user yang realisasinya jatuh tempo atau
     terlambat. Isinya jumlah KPI sebagai tautan ke [KPI saya](#kpi-saya), badge **Realisasi
     terlambat** bila ada yang terlambat, dan satu aksi: **Isi semua (n)** bila ada dua periode atau
     lebih, atau **Isi realisasi** bila tepat satu. Aksi membuka dialog realisasi di KPI saya.
  2. Baris filter: **Tenggat**, **Cari**, dan tombol **Filter**.
  3. Papan task (lihat [Papan task](#papan-task)).
- View bawaan **Semua tugas** dan **Ditugaskan ke saya** ada di bagian **Tugas** panel Work.
  **Ditugaskan ke saya** adalah **Semua tugas** dengan kondisi tetap PIC = pemirsa (setiap PIC
  dihitung). Kondisi tetap tidak bisa dihapus atau diperluas lewat filter; filter lain boleh
  mempersempit. Tugas tidak punya tombol tekan **Ditugaskan ke saya**
  ([0051](../decisions/0051-blok-work-dan-kotak-masuk.md)).
- **Tenggat** berupa `Select` (Semua tenggat, Terlambat, Hari ini, Minggu ini, Tanpa tenggat),
  disimpan di URL `?due=overdue|today|week|none`. Pilihan ini menyaring semua kolom.
- **Filter** berisi PIC (`?pic=`, ID user atau `none`), Label (`?label=`), dan Project (`?project=`).
  Tugas tidak punya filter Divisi, karena isinya hanya divisi aktif
  ([0051](../decisions/0051-blok-work-dan-kotak-masuk.md)).
- Nilai awal: semua task tim, tanpa filter PIC.
- Setiap kolom memuat datanya sendiri lewat `GET /tasks?sort=board&status=…`, 50 kartu per halaman.
  Request membawa `division_id` divisi aktif
  ([0049](../decisions/0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)), tanpa lingkup KPI
  atau project.
- Tombol **Buat task** membuka dialog `?new=task`. Kartu cepat di kolom memakai divisi aktif.
- Tenggat di kartu ditandai terlambat dengan ikon dan teks; merah hanya tambahan.

## KPI saya

Layar ini (`/my-kpis`) berisi KPI yang PIC-nya user.

- Urutan isi halaman:
  1. **KPI yang perlu diperbarui**: KPI milik user yang realisasinya jatuh tempo atau terlambat.
     Bagian ini hanya tampil bila daftarnya tidak kosong. Baris terlambat di atas, dengan badge
     **Realisasi terlambat** (bukan "Terlambat", yang merupakan kata risiko). **Isi realisasi**
     membuka dialog realisasi (`?kpi=ID&checkin=new`); **Isi semua (n)** (`?checkin=all`) membuka
     dialog yang sama untuk setiap periode secara berurutan.
  2. **KPI {tahun}** dengan pilihan **Tahun** di kanan judul bagian. Tahun disimpan di URL
     (`?year=`); nilai awal tahun berjalan di zona waktu organisasi.
- Daftar KPI memakai **Muat KPI lainnya** (cursor), bukan pagination.

## Detail task

Keputusan: [0063](../decisions/0063-susunan-detail-task.md). Halaman memakai bingkainya sendiri
(`src/features/tasks/detail`), bukan `DetailPage`.

- **Bar atas** (sticky): tombol kembali ke asal (di bawah `sm` hanya ikon), nomor dan judul (ponsel:
  nomor saja), aksi utama, menu ⋯, dan tombol **Properti** untuk membuka atau menutup panel.
  Di ponsel aksi utama satu baris dengan label pendek (**Ajukan lagi**, **Mulai**); nama aksesibelnya
  tetap lengkap.
- **Urutan kolom isi**: penanda tunda, banner, judul 24 px, properti ringkas (bila tanpa panel),
  deskripsi tanpa judul bagian, lampiran, **Keputusan** (hanya bagi yang boleh memutuskan review yang
  menunggu), **Sub-tugas** ([0055](../decisions/0055-sub-task-menggantikan-checklist.md)), **Riwayat review**, garis,
  **Aktivitas**. Kotak komentar menempel di bawah; saat ada keputusan, bar keputusan ada di sana.
- **Panel properti** (260 px, setinggi layar) tampil di kanan bila bingkai halaman minimal 800 px.
  Terbuka atau tertutupnya diingat per perangkat. **Info** (divisi, pembuat, dibuat, diperbarui) berupa
  baris teks di bawahnya. Di ponsel, properti dan **Info** tampil ringkas di bawah judul,
  tanpa waktu diperbarui.
- **Properti**: **Status**, **PIC**, dan **Tenggat** selalu tampil. **Review** tampil dengan nilai
  **Wajib** hanya bila wajib. **Reviewer** tampil bila review wajib, sedang berjalan, atau reviewer dipilih
  di task itu. **Prioritas** (selain Normal), **Tanggal mulai**, **Label**, **Bagian dari**, **Induk**, dan
  **Berulang** tampil bila ada isinya.
- **Tambah properti** memuat properti yang belum tampil dan boleh diubah user. Memilihnya langsung membuka
  pilihannya. Bila dibatalkan, properti hilang lagi dan fokus kembali ke tombol.
- **Mengedit** ([0060](../decisions/0060-ubah-task-langsung-dan-review-di-detail-task.md)): setiap isian
  diubah di tempatnya, tanpa dialog edit.
  - PIC, reviewer, prioritas, tanggal, dan **Bagian dari** membuka daftar atau kalender (popover di
    desktop, drawer di ponsel). Pilihan langsung tersimpan.
  - Daftar PIC diawali **Tanpa PIC**; **PIC pendukung** membuka daftar multi-pilih. Daftar reviewer
    diawali **Bawaan**; **Beberapa reviewer** membuka daftar multi-pilih. Orang dimuat 20 per
    pencarian. Daftar reviewer tidak memuat PIC dan diri sendiri, kecuali sudah terpilih; form buat task
    dan seri berulang memakai daftar yang sama. Di form buat task, reviewer hanya disembunyikan untuk task
    berulang yang PIC-nya diri sendiri. Selama kotak pencarian berisi teks, pilihan pertama itu
    disembunyikan, sehingga Enter hanya memilih hasil pencarian.
  - Judul: klik, Enter menyimpan, Escape membatalkan. **Batal** dan **Simpan** muncul di bawah isian
    setelah teks berubah. Klik di luar menutup hanya bila teks belum berubah.
  - Selama menyimpan, isian yang disimpan menampilkan spinner di tempat ikonnya dan isian lain meredup.
  - Meninggalkan halaman dengan judul atau catatan keputusan yang belum disimpan meminta satu konfirmasi.
- **Aksi utama** (satu tombol): **Ajukan review** untuk PIC, juga bila review tidak wajib.
- **Timer** ([disembunyikan sementara](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara)):
  bila ditampilkan lagi, bagian **Waktu** berada di bawah deskripsi.
- **Urungkan**: toast 8 detik setelah mengubah PIC, reviewer, prioritas, tanggal, project, KPI, atau
  status, dan setelah mengarsip. **Perlu review** hanya menampilkan toast.
  Tidak ditawarkan bila server akan menolak kebalikannya. Yang memindahkan task ke Selesai selalu bisa
  mengurungkannya.
- **Terkunci**: saat review, Selesai, Ditolak, atau project tertutup, isian menjadi teks biasa. Alasannya
  tampil sebagai teks di banner halaman dan panel; **Bagian dari** yang terkunci karena sub-tugas atau
  tahun yang ditutup menampilkan alasannya di bawah nilai. Tooltip hanya tambahan. Saat review, reviewer
  tetap bisa diubah.
- **Kosong**: **Tanpa PIC** dan tenggat **Tidak ada** tampil bagi semua orang. **Tambah deskripsi** hanya
  tampil bagi yang bisa mengisinya.
- **Status** hanya diubah lewat kontrol status dan aksi utama; menu ⋯ tidak mengulangnya
  ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)).
- **Menu ⋯**, berurutan: sematkan, tunda, **Perlu review** (centang; menu tetap terbuka), jadikan atau
  lepas dari induk, arsipkan, hapus. **Perlu review** tidak tampil saat isi task
  terkunci atau user tidak boleh mengubahnya.
- **Sub-tugas**: judul bagian dan teks "1 dari 2 selesai" baru muncul setelah ada sub-tugas. Tidak ada
  bar progres.
- **Jangan**: memuat halaman dengan isi yang bergeser. Kerangka muat memakai bingkai dan ukuran yang sama.
- **Cek**: di 1280 × 800 tanpa banner, deskripsi mulai sekitar 140 px dari atas layar bila judulnya satu
  baris.

## Deskripsi task

- **Membuka**: klik teks menaruh kursor di titik itu; keyboard memakai tombol **Ubah deskripsi** yang
  tampil saat difokus. Tampilan baca dan editor memakai gaya yang sama, jadi teks tidak bergeser. Klik
  link, centang, atau Toggle tidak membuka editor.
- **Tersimpan otomatis** 1,5 detik setelah berhenti mengetik, saat keluar dari editor, dan sebelum
  status diubah atau review diajukan. Tidak ada **Simpan** dan **Batal**. Status di bawah teks:
  **Menyimpan…**, **Tersimpan**, atau **Belum tersimpan**. Escape menutup editor.
- **Gagal tersimpan**: teks tetap ada, dengan **Coba lagi**. Bila orang lain mengubah deskripsi yang
  sama, simpan otomatis berhenti dan user memilih teksnya sendiri atau teks orang lain. Perubahan pada
  field lain tidak mengganggu.
- **Format**: pintasan Markdown (`#`, `-`, `1.`, `[ ]`, `>`), menu `/` (teks, judul, daftar, checklist,
  Toggle, kutipan, kode, garis, dan lima jenis Callout), dan toolbar saat teks dipilih. Gagang blok
  menggeser blok; menunya berisi **Pindah ke atas**, **Pindah ke bawah**, dan **Hapus**.
- **Penyimpanan**: Markdown. Callout sebagai `> [!NOTE]`, Toggle sebagai `<details><summary>`. Markdown
  yang tidak didukung editor (mis. tabel) dibuka sebagai teks Markdown biasa supaya tidak ada isi yang
  hilang.

## Aktivitas dan komentar task

Komentar dan perubahan tampil dalam satu alur di kolom isi (`src/features/collaboration`, dimuat lazy).
Tidak ada tombol **Aktivitas** di Detail task; `?activity=open` menggulir ke bagian ini.

- **Header bagian**: judul **Aktivitas**, tombol ghost **Ikuti** atau **Berhenti ikuti**, dan tombol ghost
  **Pengikut** (ikon orang; nama aksesibel "Pengikut: N").
- **Urutan**: terlama di atas, terbaru tepat di atas kotak komentar. Bagian terbaru dimuat dulu;
  **Tampilkan aktivitas lebih lama** memuat sebelumnya.
- **Perubahan**: satu kalimat, mis. "Dev Manager mengubah prioritas dari Normal ke Tinggi", dengan waktu
  relatif. Perubahan yang sama oleh orang yang sama secara beruntun digabung dengan jumlahnya. Mengajukan review tampil satu
  baris, "mengajukan review", dengan catatan pengaju di bawahnya bila ada.
- **Komentar**: inisial, nama, waktu relatif, penanda **Diubah** (membuka popover **Versi
  sebelumnya**), dan menu ⋯ berisi **Ubah** dan **Hapus** bila diizinkan. Komentar yang dihapus
  menampilkan **Komentar dihapus** di posisinya. Isi dirender dengan `SafeMarkdown` (heading digeser ke
  level 4 ke bawah) dan mention tampil tebal sebagai `@Nama`.
- **Kotak komentar** menempel di bawah layar. Di ponsel satu baris sampai difokus. Mod+Enter
  mengirim. Mengetik `@` membuka daftar orang (`role="listbox"`); panah memilih, Enter atau Tab
  menyisipkan, Esc menutup. Penghitung karakter baru muncul di atas 80% batas 4.000. Tanpa hak
  komentar, kotak tidak tampil.
- **Draf** disimpan di `sessionStorage` per task dan dihapus setelah terkirim.
- **Dialog Pengikut** ([ADR 0047](../decisions/0047-digest-feedback-bukti-wajib-dan-pengikut.md)):
  daftar pengikut dengan nama dan alasan (**Pembuat**, **PIC**, **Reviewer**, **Berkomentar**,
  **Disebut**, **Mengikuti**, **Ditambahkan**). Bila `can_manage` (PIC, supervisor divisi, admin):
  pemilih orang **Tambah pengikut** di atas daftar, dengan kandidat dari kandidat mention, dan tombol
  ikon **Hapus ‹nama›** per baris. Galat tampil di bawah pemilih. Tanpa hak, dialog hanya daftar.
- **Fokus dari notifikasi**: `?comment=<id>` menggulir komentar itu ke tengah layar dan memberi latar
  `primary/10` selama 2,4 detik. Dengan `prefers-reduced-motion`, gulir tanpa animasi.

## Lampiran task

Lampiran berada tepat di bawah deskripsi, tanpa judul bagian yang terlihat
([ADR 0044](../decisions/0044-lampiran-task-dan-layanan-berkas.md)).

- **Tombol klip** (nama aksesibel **Tambah lampiran**) untuk tim task. Tooltip menampilkan nama dan batas
  berkas. Tombol membuka pemilih berkas dengan `accept` dari `limits.extensions` dan menerima beberapa
  berkas sekaligus.
- **Tampil** bila pemirsa boleh mengunggah, bila ada lampiran, atau bila ada unggahan yang sedang
  berjalan.
- **Ruang dicadangkan** selama daftar dimuat, menurut jumlah lampiran dan izin di task. Gagal memuat
  menampilkan pesan ringkas dengan **Coba lagi**.
- **Antrean unggah** di atas daftar: satu baris per berkas dengan nama, ukuran, dan progres.
  Pemeriksaan awal di klien (tipe, ukuran, kosong, sisa slot) menolak berkas sebelum dikirim. Baris
  gagal menampilkan pesan galat di bawah nama. **Coba lagi** hanya muncul untuk galat jaringan,
  `408`, `429`, dan `5xx`; galat tipe, ukuran, kuota, dan hak hanya bisa ditutup.
- **Daftar**: ikon tipe atau thumbnail gambar (`size-10`), nama, lalu satu baris berisi ukuran,
  pengunggah, dan waktu relatif. Thumbnail adalah tombol **Pratinjau ‹nama›** yang membuka dialog gambar.
  Aksi baris: tautan unduh (ikon) dan **Hapus ‹nama›** (ikon, dengan konfirmasi) bila `can_delete`.
- Berkas `pending` menampilkan **Memindai** sebagai pengganti tombol unduh.
- **Kartu papan** tidak menampilkan penanda lampiran ([0056](../decisions/0056-papan-dan-kartu.md)).
- Event SSE `task.attachments` memuat ulang daftar tanpa muat ulang halaman.

## Bukti hasil realisasi

Bagian **Bukti hasil** berada di dialog **Isi realisasi**, di bawah **Catatan**
([ADR 0045](../decisions/0045-bukti-realisasi-kpi.md)).

- **Judul** dengan bantuan "Bukti hasil kerja, bukan bukti aktivitas." di popover, lalu penghitung
  `n/10`.
- **Aksi**: **Tambah berkas**, **Tambah tautan**, dan **Tambah pengetahuan** sebagai tombol kecil
  bergaris. Saat batas tercapai, ketiganya disembunyikan. **Tambah pengetahuan** membuka daftar
  pencarian di popover (drawer di ponsel), sehingga isi dialog tidak bergeser.
- **Tambah tautan** membuka form sebaris dengan **Tautan** dan **Label (opsional)**. Galat URL tampil
  di bawah field.
- **Daftar**: ikon jenis, judul atau URL (tautan keluar `rel="noopener noreferrer"`), dan aksi hapus.
  Berkas memakai baris yang sama dengan lampiran task.
- Periode tanpa check-in menyimpan bukti sebagai draf di dialog sampai **Simpan realisasi** berhasil.
- **Riwayat periode** di Detail KPI: tombol ghost kecil dengan ikon penjepit kertas, angka, dan
  chevron di sel periode (tabel) atau kartu periode (ponsel). Nama aksesibel "N bukti hasil". Tombol
  membuka daftar bukti di bawahnya.
- **Bukti wajib** (`Kpi.evidence_required`): judul **Bukti hasil** bertanda wajib (`*`), dan popover
  menambahkan aturan bukti untuk setiap realisasi. **Simpan realisasi** tanpa bukti tidak mengirim
  request dan menampilkan **Tambahkan minimal satu bukti hasil.** di bawah judul. Berkas untuk
  periode tanpa check-in diunggah lebih dulu lalu dikirim bersama realisasi.
- **Form KPI**: kotak centang **Bukti wajib** dengan bantuan di popover, hanya untuk sumber realisasi
  periode, di bawah **Cara menghitung realisasi s.d. saat ini**.

## Umpan balik realisasi

Umpan balik atasan berada di riwayat periode Detail KPI
([ADR 0047](../decisions/0047-digest-feedback-bukti-wajib-dan-pengikut.md)).

- **Penanda**: tombol ghost kecil berwarna status berisiko dengan ikon pesan, angka, dan chevron, di
  bawah penanda bukti. Nama aksesibel "N umpan balik". Tombol membuka daftar umpan balik: jenis
  (**Bukti kurang** atau **Catatan**), pemberi, waktu relatif, dan catatan sebagai teks biasa.
- **Aksi**: bila `can_give_feedback`, tombol ghost **Umpan balik** (ikon pesan plus, nama aksesibel
  "Beri umpan balik untuk ‹periode›") di kolom aksi periode yang punya realisasi, sebelum **Ubah**.
- **Dialog Beri umpan balik**: deskripsi periode, pilihan **Umpan balik** (**Bukti kurang** terpilih,
  **Catatan**), dan **Catatan** (wajib untuk **Catatan**, paling banyak 1.000 karakter). Aksi
  **Batal** dan **Kirim umpan balik**; toast **Umpan balik terkirim**.

## Lonceng dan Inbox

- **Tempat**: shell tidak punya lonceng. Notifikasi hanya dibuka lewat **Kotak masuk**: bagian
  **Kotak masuk** di panel Work, dan item **Kotak masuk** di rail bagi admin yang bukan anggota divisi
  aktif ([0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md)).
- **Angka**: angka belum dibaca tampil di bagian **Kotak masuk** panel Work dan sebagai badge item
  **Kotak masuk** rail, seperti badge Antrean review, `99+` di atas 99. Nama aksesibel memuat
  jumlah, mis. "Kotak masuk, 3 belum dibaca". Live region `polite` di shell mengumumkan "N notifikasi baru" paling
  sering sekali per menit; fokus tidak pernah dipindahkan.
- **Halaman Inbox** (`/inbox`): judul, tab **Kotak masuk**, **Ditunda**, dan **Diarsipkan**, menu ⋯
  berisi **Tandai semua dibaca** dan **Arsipkan semua**, dan pilihan **Tampilkan** (**Semua** atau **Belum dibaca**, `?filter=unread`). Satu baris
  per task: ikon jenis, judul task, label jenis dan pelaku, jumlah lain ("2 lainnya"), titik belum
  dibaca, dan waktu relatif. Baris belum dibaca bertulisan tebal.
- **Aksi baris**: satu menu ⋯ yang selalu tampil di semua lebar. Tidak ada ikon aksi saat hover, menu
  klik kanan, filter selain **Tampilkan**, atau **Hapus** ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)).
- **Subjek baris**: task (judul task), KPI (nama KPI), divisi (nama divisi, digest supervisor), atau
  organisasi (**Semua divisi**, digest manager). Satu baris per subjek.
- **Membuka baris** menandai grup itu dibaca dan membuka tujuannya: halaman task (notifikasi komentar
  menambahkan `?comment=<id>`), Detail KPI untuk **Umpan balik KPI**, dan untuk **Ringkasan tim**
  **Tugas terlambat** divisinya (digest divisi) atau **Kinerja** (digest organisasi), atau **Antrean
  review** bila hanya ada review menunggu. Subjek yang tidak lagi terbaca tampil **Task tidak tersedia**, **KPI tidak
  tersedia**, atau **Ringkasan tidak tersedia** tanpa tautan.
- **Ringkasan tim** menampilkan angka di baris keterangan: "‹n› terlambat · ‹n› review menunggu".
  **Status berubah** menampilkan status baru setelah label.
- Teks notifikasi berupa label dan nilai: **Ditambahkan sebagai PIC**, **Menyebut Anda**,
  **Komentar baru**, **Review diminta**, **Review: Disetujui**, **Tenggat besok**,
  **Tenggat hari ini**, **Status berubah**, **Umpan balik KPI**, **Ringkasan tim**.

## Timer

Timer disembunyikan sementara di semua layar ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara)). Pola di bagian ini berlaku bila timer
ditampilkan lagi.

Timer aktif ada di bagian bawah rail, tepat di atas menu akun
([0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md)).

- **Tablet dan desktop**: rail selalu tampil, sehingga timer selalu terlihat dan tidak menggeser
  konten (lihat [Layout shift](foundations.md#layout-shift)).
- **Ponsel**: rail ada di laci, jadi timer tampil saat laci dibuka lewat **Buka navigasi**.
- Timer di rail berisi durasi (format di bawah) sebagai tautan ke task, dan tombol Stop. Nama task
  menjadi bagian nama aksesibel tautan (dari prototipe yang disetujui pemilik).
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

- Di Detail project, papan adalah tampilan lain dari daftar task yang sama.
  Pilihannya ada di grup **Tampilan** (**Daftar** / **Papan**) dan disimpan di URL (`?view=board`),
  bukan di halaman terpisah. [Tugas](#tugas) hanya punya papan.
- Aturan pindah mengikuti [0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md):
  setiap kolom menerima setiap kartu, ke arah mana pun, dengan atau tanpa PIC dan review wajib.
  Kolomnya **Belum dikerjakan**, **Sedang dikerjakan**, **Dalam review**, **Selesai**, kolom kustom,
  dan **Ditolak** bila ditampilkan. Tidak ada kolom Perlu revisi. Memindahkan kartu dari Selesai atau
  Ditolak membuka kembali task tanpa langkah lain. Kolom tujuan berasal dari
  `permissions.move_targets`.
- Melepas kartu di **Dalam review** langsung mengajukan review dengan catatan kosong, tanpa dialog.
  Toast konfirmasi 8 detik punya dua aksi: **Urungkan** seperti pindah status lain, dan **Tambah
  catatan** yang membuka dialog catatan untuk reviewer. Urungkan menarik review menjadi Ditarik.
  Dialog **Ajukan review** dengan catatan bagi reviewer tetap ada di Detail task.
- Memindahkan kartu keluar dari **Dalam review** menarik review yang menunggu, tanpa dialog. Untuk
  task dengan review wajib, pindah ke **Selesai** mempertahankan review itu di Review queue.
- Penanda review di kartu berupa teks dengan ikon, bukan kolom atau badge: **Revision requested**
  (reviewer meminta revisi; kartu kembali ke Sedang dikerjakan) dan **Review requested** (task
  wajib review yang belum diajukan). Task wajib review di Selesai yang belum disetujui tidak diberi
  penanda. Catatan revisi tampil di riwayat review sheet.
- Pemirsa tanpa hak pindah tidak bisa menyeret kartu, juga bila ia reviewer. Reviewer memutuskan di
  bagian **Keputusan** di Detail task atau lewat kontrol status di sana
  ([0060](../decisions/0060-ubah-task-langsung-dan-review-di-detail-task.md)).
- Urutan kartu di kolom diubah dengan menyeret kartu ke atas atau ke bawah, dan urutan itu
  tersimpan. Kolom diurutkan menurut urutan papan (`GET /tasks?sort=board`); urutan relatif dua task
  sama di setiap papan.
- Setiap aksi seret dan lepas punya alternatif tanpa seret (WCAG 2.2 SC 2.5.7): tombol
  **Pindahkan ke…** di kartu membuka menu berisi kolom tujuan serta **Naik**, **Turun**,
  **Ke atas kolom**, dan **Ke bawah kolom**.
- Setiap anggota divisi boleh memindahkan kartu terbuka. Kartu di **Selesai** dan **Ditolak** hanya
  dipindahkan PIC, pembuat, tim task, supervisor divisi, manager, dan admin
  ([0059](../decisions/0059-anggota-divisi-boleh-mengubah-task.md)). Izinnya dibaca dari
  `permissions.can_move`, dan untuk label serta arsip dari `can_label` dan `can_archive`; otorisasi tetap
  di API.
- Setiap kolom dipaginasi (50 kartu + **Muat lainnya**). Jumlah di heading kolom ditulis `50+`
  selama masih ada halaman berikutnya.
- **Pembaruan langsung**: perubahan dari orang lain (kartu dipindah, PIC berubah, kolom diubah) tampil
  tanpa muat ulang lewat sinyal SSE ([0041](../decisions/0041-pembaruan-langsung-lewat-sse.md)).
  Selama kartu diseret atau perpindahan sedang dikirim, papan menahan pembaruan
  (`holdRealtimeUpdates`) agar kartu tidak melompat, lalu menerapkannya setelah kartu dilepas.
  Pembaruan tidak diumumkan ke pembaca layar dan tidak memindahkan fokus.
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
- **Label kartu**: label berwarna milik divisi task tampil sebagai chip di kartu, maksimal tiga
  ditambah "+n". Warnanya dari palet tetap (abu-abu, biru, hijau, kuning, oranye, merah) dan nama
  label selalu tertulis, sehingga warna tidak menjadi satu-satunya pembeda. Keputusan dan batasnya
  ada di [0038](../decisions/0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md).
- **Toolbar papan** berada di atas kolom dan berisi **Ditolak** (tampilkan kolom Ditolak,
  `?rejected=show`), **Label** untuk mengelola label divisi (hanya bila `can_manage`), **Ubah kolom**
  (hanya di papan project bila `can_manage`), dan **Arsip**.
- **Filter task**: Daftar dan Papan memakai baris filter yang sama, yaitu **Tampilan**, **Cari**,
  dan tombol **Filter**. **Filter** membuka popover dengan field yang relevan untuk layar itu
  (detail project: PIC, Tenggat, Label, dan di Daftar juga Status dan Urutkan). Tugas tidak punya
  **Tampilan**; baris filternya berisi **Tenggat**, **Cari**, dan **Filter** dengan PIC, Label, dan
  Project (lihat [Tugas](#tugas)). Perubahan langsung berlaku. Filter
  aktif tampil sebagai chip "Nama: nilai" dengan tombol hapus, diikuti **Hapus semua**. Semua nilai
  ada di URL (`q`, `due`, `pic`, `label`, `project`, `status`, `sort`) dan tetap saat
  pindah tampilan. Filter berjalan di server per kolom papan, bukan menyaring kartu yang sudah
  dimuat. Papan tidak punya **Urutkan**; urutan kartu selalu urutan papan. Keputusannya ada di
  [0039](../decisions/0039-filter-urutan-task-di-daftar-dan-papan.md) dan
  [0040](../decisions/0040-halaman-tugas-papan-tim.md).
- **Tambah kartu**: setiap kolom kategori Belum dikerjakan dan Sedang dikerjakan punya tombol
  **Tambah kartu** di bawah kartu terakhir. Tombol itu membuka isian judul di tempat: Enter membuat
  kartu di kolom itu dan mengosongkan isian untuk kartu berikutnya, Esc menutup isian. Kartu baru
  ditaruh di urutan terakhir kolom.
- **Buka kartu**: mengeklik kartu membuka halaman [Detail task](#detail-task)
  ([0063](../decisions/0063-susunan-detail-task.md#tambahan-pemilik-2026-12-23)). Ctrl/Cmd+klik
  membukanya di tab baru; menyeret kartu tidak pernah membukanya.
  - Kode halaman dan data task dimuat lebih dulu saat kartu disorot, difokus, atau disentuh. Nomor dan
    judul dari kartu tampil selama sisanya dimuat.
  - Tautan kembali di bar atas menyebut asalnya: **Tugas**, **Ditugaskan ke saya**, **Diikuti**, nama
    project, atau nomor induk bila dibuka dari **Sub-tugas**.
  - Kembali, lewat tautan itu atau tombol kembali browser, menampilkan papan yang sama: view, filter,
    posisi gulir papan dan setiap kolom, kartu yang sudah dimuat, dan fokus di kartu tadi. Perubahan di
    Detail task langsung terlihat di kartunya.
  - Tautan lama `?task=` dialihkan ke Detail task.
- **Kolom kustom** hanya ada di papan project. Setiap kolom dipetakan ke satu kategori status
  (Belum dikerjakan, Sedang dikerjakan, Dalam review, Selesai), dan setiap kategori minimal punya
  satu kolom; maksimal 12 kolom. Aturan pindah mengikuti kategori kolom tujuan. Tugas dan Divisi ›
  Task selalu memakai kolom standar.
- **Arsip**: kartu Selesai atau Ditolak bisa diarsipkan lewat menu kartu; toast menyediakan
  **Urungkan**. Kartu arsip hilang dari papan tetapi tetap ada di daftar dan laporan. Tombol
  **Arsip** membuka sheet berisi kartu arsip dengan tombol **Pulihkan**.

## Tugas berulang

Aturan seri ada di [0046](../decisions/0046-tenggat-dan-tugas-berulang.md).

- **Buat**: dialog buat task punya pilihan **Ulangi** (**Tidak berulang**, **Harian**, **Mingguan**,
  **Bulanan**). Pilihan selain Tidak berulang mengganti field tanggal tenggat dengan field aturan:
  - Mingguan: **Hari**, tombol tekan per hari, minimal satu;
  - Bulanan: **Tanggal** 1–31 (`Select`); aturan tanggal 29–31 ada di popover bantuan;
  - **Lewati Sabtu dan Minggu** (checkbox, bantuan "Pindah ke Senin berikutnya"), **Mulai** dan
    **Berakhir** (DatePicker; Berakhir opsional), dan **Tenggat** (`Select`: **Hari yang sama** sampai
    31 hari kemudian).
- **Penanda di task**: properti **Berulang** di Detail task, mis. "Setiap minggu pada Sen, Kam".
  Nilainya tombol yang membuka dialog seri. Bukan badge.
- **Daftar seri**: tombol sekunder **Berulang** di bar filter halaman [Tugas](#tugas) membuka dialog
  **Seri berulang**: judul, aturan, PIC, dan **Berikutnya** ‹tanggal›. Satu baris membuka dialog seri.
- **Dialog seri**: fakta (aturan, PIC, berikutnya atau alasan berakhir, tenggat, mulai, berakhir,
  prioritas, induk), lalu **Ubah**
  dan **Hentikan seri** bagi yang boleh mengelola (`can_manage`) selama seri aktif. Ubah memakai
  `If-Match`. Hentikan meminta konfirmasi; task yang sudah dibuat tetap ada.
- **Notifikasi tenggat** di Inbox: **Tenggat besok** dan **Tenggat hari ini**, tanpa pelaku.

## Antrean review dan keputusan

- Daftar diurutkan dari yang paling lama menunggu. Kolomnya: task, KPI atau Project, PIC utama,
  dan lama menunggu (relatif, "3 hari", tanpa ikon). Filter status disimpan di URL `?status=pending|decided`.
- Lama menunggu hanya ditampilkan sebagai angka, tanpa warna merah.
- Baris antrean membuka Detail task. `/reviews/$reviewId` dari notifikasi dan email mengalihkan ke task
  yang sama ([0060](../decisions/0060-ubah-task-langsung-dan-review-di-detail-task.md)).
- Keputusan diambil di bagian **Keputusan** di bawah deskripsi dan lampiran, di atas
  **Sub-tugas**, bukan modal, karena reviewer perlu
  melihat hasil kerja:
  - isinya pengaju, waktu, "Pengajuan #N" bila lebih dari satu, catatan pengaju, dan antrean bersama
    manager atau admin;
  - catatan (`Textarea`) wajib untuk minta revisi dan tolak (labelnya menyebut wajib); catatan kosong
    menggulir ke field, memfokuskannya, dan menampilkan error-nya;
  - tombol keputusan (setujui, minta revisi, tolak) di bar bawah yang sticky; di ponsel
    labelnya pendek (**Tolak**, **Setujui**).
- Bagian yang sama tampil untuk task Selesai yang review-nya masih menunggu.
- Setujui dan tolak memakai konfirmasi (lihat [Konfirmasi dan urungkan](interaction-and-motion.md#konfirmasi-dan-urungkan)).
- Bila orang lain sudah memutuskan lebih dulu, bagian itu menampilkan **Orang lain sudah memutuskan lebih
  dulu**; bila pengajuannya ditarik, **Pengajuan ditarik**. Catatan yang sudah diketik tetap tampil
  dan bisa disalin, dan fokus pindah ke judul bagian.
- Setelah keputusan, task berikutnya yang menunggu terbuka, fokus pindah ke judulnya,
  dan `role="status"` mengumumkan hasilnya, mis. "Disetujui. 4 tersisa." Antrean kosong kembali ke
  Antrean review. Bila antrean gagal dibaca, halaman tetap di task itu.
- Bila task dibuka dari papan, halaman tetap di task itu setelah keputusan, hasilnya tampil di toast, dan fokus pindah ke
  **Riwayat review**.
- Self-review: tombol keputusan tidak ditampilkan, dan API tetap menolak dengan `403`.

## Divisi, objective, KPI, dan editor bobot

- Halaman divisi menampilkan visi dan daftar misi (bisa dilipat di ponsel), dengan **Ubah visi**,
  **Tambah misi**, dan menu per misi (**Ubah**, **Arsipkan**) untuk role dengan
  `permissions.can_edit`. Visi dan setiap misi diubah sendiri-sendiri, dan urutan misi tidak
  bisa diubah di aplikasi ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). Mulai `md`, visi dipotong dua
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
  tile tautan ke daftarnya, dan satu ikon **?** (**Cara membaca**).

- Status risiko memakai badge teks dan ikon dari set tetap (lihat
  [Set kata risiko kecil dan tetap](ui-messages.md#set-kata-risiko-kecil-dan-tetap)); token warnanya di
  [Token shadcn](foundations.md#token-shadcn).
- Beban kerja: tabel orang × (selesai, terbuka, terlambat), angka saja, tanpa warna merah. Minggu
  dipilih lewat URL `?week=`.
- Grafik dimuat secara lazy, dan setiap grafik punya padanan teks atau tabel (WCAG 1.1.1, 1.4.1).
- Angka di dashboard sama persis dengan respons API. Pembulatan memakai satu helper format persen
  di `src/shared/lib`, sehingga tidak ada pembulatan berbeda antarlayar.
## Knowledge: dokumen di editor penuh

Knowledge mengikuti pola editor dokumen (Google Docs, Notion, Confluence): dokumen dibuat dengan satu
klik, ditulis di layar penuh, dan disimpan otomatis. Setiap dokumen, termasuk untuk pembaca, terbuka
di editor yang sama dalam mode **Viewing** atau **Editing**; tidak ada halaman baca terpisah
([ADR 0036](../decisions/0036-dokumen-knowledge-langsung-di-editor.md)). Pola ini menggantikan form
"judul, jenis, divisi, lalu editor" yang dipakai sebelumnya. Riset pendukung ada di
[riset aplikasi pembanding](../../web/research/ux-benchmark-apps.md).

### Dokumen baru dengan satu klik

- **Lakukan**: **New document** di daftar Knowledge membuka menu template (Blank, SOP, Guide).
  Memilih template langsung membuat draf privat (`status=draft`, `Idempotency-Key`) dan membuka
  editor.
- **Jangan**: form judul, jenis, divisi, atau berbagi sebelum editor terbuka.
- **Cek**: dari daftar Knowledge, pilih **New document › SOP**. Editor terbuka dengan heading SOP,
  kursor berada di paragraf pertama di bawah heading pertama (bukan di heading), dan mengetik tanpa
  klik tersimpan sebagai paragraf biasa.
- **Status**: S

### Editor layar penuh dengan bar atas tipis

- **Lakukan**: dokumen memakai layout `_editor` tanpa shell aplikasi (`/knowledge/$id`;
  `/knowledge/$id/edit` hanya mengalihkan ke sana dengan `replace`). Bar atas dalam Editing berisi,
  berurutan: Kembali (`Esc`), judul yang bisa diubah langsung, badge Draft (desktop), **Undo** dan
  **Redo** (tombol ikon), status simpan, **Share**, dan menu
  **⋯**. Di 360 px, **Share** tetap terlihat sebagai tombol ikon dengan nama aksesibel "Share".
  Kembali dan `Esc` menutup sesi lalu kembali ke layar asal (riwayat browser; tanpa riwayat: daftar
  asal atau daftar Knowledge).
- **Jangan**: tombol Simpan; panel samping metadata; aksi lain di bar atas selain yang disebut di
  atas.
- **Cek**: di 1280 px dan 360 px, bar atas tidak terpotong dan **⋯** terlihat. Tekan `Esc` di isi
  dokumen: kembali ke layar asal. `Esc` di field judul hanya membatalkan perubahan judul.
- **Status**: S

### Viewing dan Editing

- **Lakukan**: mode awal mengikuti `can_edit` dari API. Editor membuka draf dalam Editing dan dokumen
  terbit dalam Viewing, dengan **Edit** untuk berpindah ke Editing; autosave dokumen terbit langsung
  terlihat oleh pembaca, jadi Editing harus disengaja. Pembaca dan versi lama (`?version=`) selalu
  dalam Viewing. Bar atas Viewing berisi: Kembali, judul (`h1`), badge Draft (desktop), badge
  **Viewing** (ikon mata; di 360 px hanya ikon dengan teks tersembunyi-visual), **Edit** (editor),
  **Share** (bila boleh berbagi), dan **⋯**. Viewing dikunci di Wordcraft dengan `review.restrict`
  (`readOnly`, kata sandi acak yang tidak disimpan) dan `view.focus`; bridge tidak pernah menyimpan.
  Versi lama menampilkan banner versi di bawah bar atas dengan **Back to current version** dan, untuk
  editor, **Restore version N**. Selama Viewing, region tersembunyi-visual **Document text** memuat
  struktur baca dari server untuk pembaca layar. Selama Wordcraft dimuat, kerangka bar atas `h-14`
  dan kanvas berukuran tetap.
- **Jangan**: status simpan, Undo, Redo, atau judul yang bisa diubah dalam Viewing; menyimpan atau menutup sesi (`POST /close`) bila user tidak masuk ke Editing.
- **Pengecualian**: menu Editing/Reviewing dan tombol Share di dalam Wordcraft tetap tampil karena
  API Wordcraft tidak bisa menyembunyikannya. `Esc` di dalam iframe keluar dari mode fokus dan
  menampilkan ribbon. Perubahan tetap ditolak oleh proteksi `readOnly` dan oleh API. Wordcraft tidak
  menampilkan panel navigasi dalam mode fokus, jadi Viewing tidak punya daftar isi.
- **Cek**: jalankan J-W13. Sebagai pembaca, ketik di kanvas lalu tekan `Ctrl+S`: isi tetap dan tidak
  ada permintaan `PUT`, `POST`, `PATCH`, atau `DELETE` ke `/api/v1/knowledge`.
- **Status**: S

### Panel Info

- **Lakukan**: **⋯ › Info** membuka sheet **Info** berisi Kind (deskripsi di tooltip), Status (dengan
  waktu terbit), Division, Shared with (status berbagi dan nama target), Author, Created, Updated
  (oleh siapa), Version (bila ada dokumen tersimpan), Comments (bila ada komentar terbuka), dan
  **Edit details** untuk editor. Tombol Share milik Wordcraft membuka Info bagi
  pembaca dan dialog Bagikan bagi editor.
- **Jangan**: meta dokumen di bar atas selain badge Draft.
- **Cek**: buka **⋯ › Info** di 360 px: judul dan nama panjang membungkus tanpa scroll horizontal.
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
  - ribbon tampil penuh (`ribbonCollapsed = false`, diterapkan sekali per versi penanda localStorage
    `palemo-editor-defaults`). Di dalam iframe, ribbon ringkas tidak menampilkan perintah saat tab
    diklik; pilihan pengguna sesudahnya dipertahankan. Penggaris dimatikan saat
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

- **Lakukan**: menu **⋯** berisi, berurutan: Info, Comments, Version history, Name version (hanya
  Editing), Activity, Download DOCX, Export PDF, lalu Delete document (editor; destruktif, terakhir). Pembaca melihat Info, Comments, Version history, Activity, Download DOCX,
  dan Export PDF. Item yang tidak bisa dipakai tetap tampil nonaktif dengan alasan di tooltip
  (mis. "Nothing saved yet").
- **Jangan**: item yang hilang tanpa alasan; Delete di posisi selain terakhir.
- **Cek**: buka **⋯** sebagai penulis dan sebagai pembaca; urutan dan item sesuai daftar di atas.
- **Status**: S

### Tautan di dalam dokumen

- **Lakukan**: `Ctrl+K` / `Cmd+K` membuka dialog tautan milik Wordcraft. Penulis menempelkan alamat
  halaman Palemo atau situs lain. Palemo tidak punya pemilih pekerjaan di editor, dan tautan di dokumen
  tidak tercatat di pekerjaan yang dituju ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#tautan-knowledge)).
- **Lakukan**: Wordcraft membuka hyperlink lewat `window.open`; Palemo menangkapnya. Hyperlink ke
  rute Palemo di origin yang sama dibuka oleh router di tab yang sama; hyperlink lain dibuka di tab
  baru dengan `noopener,noreferrer`. Dalam Editing, hyperlink diikuti dengan `Ctrl`/`Cmd`+klik
  (perilaku Wordcraft); dalam Viewing, klik biasa sudah mengikutinya.
- **Jangan**: menyisipkan URL relatif (Word dan PDF tidak bisa membukanya).
- **Cek**: jalankan J-W2.
- **Status**: S

### Komentar Wordcraft

- **Lakukan**: komentar dibuat di Wordcraft (Review › New Comment, `Ctrl+Alt+M`) dan tersimpan di
  DOCX. Server mengekstrak ringkasannya saat dokumen disimpan. Badge "N comments" (komentar terbuka,
  tanpa balasan) tampil di baris daftar Knowledge dan di panel **Info**. **⋯ › Comments** membuka
  sheet (pola sheet Activity): dalam Viewing isinya dari API (`GET /knowledge/{id}/comments`,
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
  sehingga **Export PDF** juga memuatnya. Watermark dipasang setelah dokumen
  dibuka dan baseline simpan direset tanpa mengunggah, lalu bentuk watermark (VML
  `PowerPlusWaterMarkObject` dengan teks DRAF/DRAFT) dilepas dari DOCX sebelum setiap unggahan.
  Setelah **Publish** dari editor, watermark dilepas dari dokumen yang terbuka. Dokumen yang sudah
  punya watermark sendiri tidak diberi watermark DRAF.
- **Pengecualian**: **Download DOCX** mengunduh file tersimpan apa adanya, jadi draf yang diunduh
  tidak bertanda watermark.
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
  **Share › Publish** membuatnya terlihat sesuai berbagi. Draf kosong dihapus saat editor ditutup, kecuali menjadi bukti KPI.
  Privasi draf ditegakkan di API (authz dan query), bukan hanya di UI.
- **Jangan**: menampilkan target berbagi divisi pada draf seolah sudah terlihat.
- **Cek**: jalankan J-W9: supervisor tidak menemukan draf staff sampai draf itu dipublikasikan.
- **Status**: S

### Tampilan cadangan

- **Lakukan**: bila Wordcraft gagal dimulai atau gagal dikunci dalam Viewing, layar menampilkan
  struktur baca dari server (`reading`) di kolom baca ±72ch, dengan **Preview shortened** dan
  **Download DOCX** bila struktur itu terpotong. Semua jenis dokumen yang tersimpan (DOCX, DOCM, dan
  Markdown lama) dibuka oleh Wordcraft, jadi tampilan ini hanya muncul saat gagal.
- **Jangan**: membuka editor yang bisa diubah sebagai ganti Viewing yang gagal dikunci.
- **Status**: S

### Daftar Knowledge

- **Lakukan**: filter **Show** (All documents / My drafts, `?status=draft`) bagi yang boleh menulis,
  bersama filter Comments (Has open comments), Kind, dan Division. Baris **Recently opened** (paling banyak 6) tampil di atas daftar bila ada dokumen
  yang pernah dibuka ([0061](../decisions/0061-informasi-tampil-hanya-bila-berguna.md)),
  sebagai satu baris kartu bergulir horizontal dengan tinggi tetap: kerangka 6 kartu saat dimuat,
  tidak tampil bila kosong, dan ruang kosong setinggi sama bila gagal dimuat. Kartu daftar dan kartu recent
  memakai `grid-cols-1` dan `min-w-0` sehingga judul panjang tidak melebarkannya.
- **Pengecualian**: **Recently opened** adalah satu-satunya bagian selain daftar utama yang boleh
  ada di halaman daftar (lihat [Halaman daftar hanya berisi daftar](navigation-pages-and-settings.md#halaman-daftar-hanya-berisi-daftar));
  bagian itu berisi link, bukan field atau tombol Simpan.
- **Jangan**: menyembunyikan atau mengubah tinggi **Recently opened** saat datanya berisi, saat pencarian
  diisi, atau saat filter berubah, karena daftar di bawahnya akan bergeser.
- **Jangan**: tab "All / My drafts" (lihat
  [Filter memakai kontrol filter, bukan tab](navigation-pages-and-settings.md#filter-memakai-kontrol-filter-bukan-tab)).
- **Status**: S
