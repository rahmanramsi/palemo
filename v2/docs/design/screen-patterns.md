# Pola layar

Bagian ini menetapkan pola untuk layar utama Palemo. Struktur halaman detail diatur di
[Halaman detail](detail-pages.md#halaman-detail).

## Tugas

Layar ini (`/tasks`) dipakai staff, supervisor, dan manager. Isinya papan task tim: semua task yang
boleh dibaca pemirsa di divisinya, yaitu task lepas, task KPI, dan task project. Halaman ini hanya
punya papan, tanpa pilihan Daftar/Papan. Keputusannya ada di
[0040](../decisions/0040-halaman-tugas-papan-tim.md).

- Urutan isi halaman:
  1. Bar: pemilih view, **Filter** dengan **Tenggat** di dalamnya, **Cari**, menu ⋯, dan **Buat tugas**.
     Isian KPI yang menunggu tampil di menu **KPI saya**, bukan di bar ini
     ([0069](../decisions/0069-halaman-awal-tanpa-dashboard.md)).
  2. Papan task (lihat [Papan task](#papan-task)).
- **Ponsel, di bawah 768 px**: bar satu baris berisi **Buka navigasi**, pemilih view, tombol **Cari**, ⋯,
  dan **Buat tugas** berupa ikon. **Cari** membuka kolom pencarian di tempat pemilih view; kolom itu tetap
  terbuka selama ada kata pencarian, dan **Tutup pencarian** atau Esc menghapusnya. **Filter** ada di menu
  ⋯ dengan jumlah filter aktif; chip filter aktif tampil di bawah bar. Papan project memakai bar sendiri.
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

Layar ini (`/my-kpis`) adalah lembar isian untuk KPI yang PIC-nya user. Keputusan:
[0066](../decisions/0066-kpi-saya-sebagai-lembar-isian.md).

- **Bar atas** 48 px seperti Divisi: judul di kiri, **Tahun** di kanan (`?year=`, tahun berjalan di
  zona waktu organisasi tidak ditulis ke URL). Tahun yang dipilih terbawa ke Kinerja dan Divisi, dan
  sebaliknya ([0072](../decisions/0072-tahun-terbawa-di-halaman-kpi.md)).
- **Perlu diisi**: tabel biasa dengan satu baris per KPI dan periode, yang terlambat paling dulu. Barisnya
  berasal dari `periods_to_fill` dan `permissions.can_checkin`; klien tidak menghitung jendela waktu
  sendiri. Kolom: nama dan objective (dengan **Terlambat** bila perlu), **Target**, **Terakhir**, isian
  dengan periode dan satuan, lalu ikon klip. Tinggi baris sekitar 56 px di desktop.
- **Perlu diisi** tidak mengikuti **Tahun**: isinya, jumlahnya, dan angka di menu sama di tahun mana pun.
  Hanya **KPI lainnya** yang berganti. Isian yang belum disimpan tetap ada saat tahun diganti. Periode
  tahun lain yang masih terbuka (mis. pada Januari) tampil dengan tahunnya di depan nama objective.
- **Pesan isian** memakai ruang di bawah isian yang selalu ada, jadi baris tidak bergeser.
- **Angka** dibaca menurut bahasa aplikasi. Hanya bila `1.234` atau `1,234` bisa berarti dua hal, baris
  menampilkan hasil bacanya tanpa pemisah ribuan: "Dibaca 1234 inspeksi".
- **Keyboard**: Enter atau panah bawah ke isian berikutnya, panah atas ke sebelumnya, Ctrl/Cmd+Enter
  menyimpan. Tab berjalan seperti biasa. Menempel satu kolom dari spreadsheet mengisi baris di bawahnya.
- **Ikon klip** membuka catatan dan bukti di bawah baris, dengan jumlah isinya sebagai lencana. Bukti
  wajib disebut di tooltip dan nama aksesibelnya, tanpa teks tetap di baris. Bila angka sudah diketik dan
  buktinya belum ada, ikon memakai warna peringatan dan **Lampirkan bukti** tampil di bawah isian, di depan
  "Dibaca …"; bila tidak muat, "Dibaca …" tidak tampil. Saat **Simpan** ditekan, baris itu tetap ada dan
  fokus pindah ke bagian buktinya yang terbuka.
- **Simpan** satu tombol di bar bawah yang selalu terlihat. Paling banyak tiga baris dikirim bersamaan,
  masing-masing dengan `create_only` dan `Idempotency-Key` sendiri. Baris yang gagal tetap berisi angkanya
  dan fokus pindah ke baris gagal pertama. Bila periode sudah diisi orang lain, angkanya tampil bersama
  tombol **Buang isian saya**.
- **KPI lainnya**: daftar ringkas KPI yang sudah terisi, hanya dipantau, atau dihitung dari tugas. **Isi**
  membuka isian periode berjalan yang belum waktunya.
- Tautan `?kpi=ID&checkin=new` memfokuskan baris KPI itu. KPI yang bukan milik user dibuka di Detail KPI.
- Daftar panjang memakai **Muat KPI lainnya** (cursor), bukan pagination.

## Detail task

Keputusan: [0063](../decisions/0063-susunan-detail-task.md). Halaman memakai `TaskFrame`
(`src/features/tasks/detail`) di atas `PageFrame`, dengan isi paling lebar 768 px.

- **Bar atas** (sticky): tombol kembali ke asal (di bawah `sm` hanya ikon), nomor dan judul (ponsel:
  nomor saja), aksi utama, menu ⋯, dan tombol **Properti** untuk membuka atau menutup panel.
  Di ponsel aksi utama satu baris dengan label pendek (**Ajukan lagi**, **Mulai**); nama aksesibelnya
  tetap lengkap.
- **Urutan kolom isi**: penanda tunda, banner, judul 24 px, properti ringkas (bila tanpa panel),
  deskripsi tanpa judul bagian, lampiran, **Keputusan** (hanya bagi yang boleh memutuskan review yang
  menunggu), **Sub-tugas** ([0055](../decisions/0055-sub-task-menggantikan-checklist.md)), **Riwayat review**, garis,
  **Komentar**. Kotak komentar menempel di bawah; saat ada keputusan, bar keputusan ada di sana.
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
- **Letak + dan gagang**: dengan mouse, selalu di kiri baris yang ditunjuk atau yang berisi kursor. Kolom
  detail task menyediakan minimal 60 px di kiri untuk itu, jadi judul, deskripsi, sub-task, dan aktivitas
  tetap satu garis dan teks tidak bergeser. Di layar sentuh keduanya ada di baris bawah deskripsi.
- **Penyimpanan**: Markdown. Callout sebagai `> [!NOTE]`, Toggle sebagai `<details><summary>`. Markdown
  yang tidak didukung editor (mis. tabel) dibuka sebagai teks Markdown biasa supaya tidak ada isi yang
  hilang.

## Komentar dan aktivitas task

Bagian bawah Detail task berisi komentar saja (`src/features/collaboration`, dimuat lazy). Riwayat
perubahan dibuka dari menu **⋯** › **Aktivitas** (`?activity=open`) di sheet yang sama dengan divisi dan
proyek ([0074](../decisions/0074-komentar-terpisah-dan-teks-ringkas.md)). Keduanya membaca
`GET /tasks/{id}/feed` dengan `kind=comment` atau `kind=activity`.

- **Header bagian**: judul **Komentar**, tombol ghost **Ikuti** atau **Berhenti ikuti**, dan tombol ghost
  **Pengikut** (ikon orang; nama aksesibel "Pengikut: N").
- **Urutan**: terlama di atas, terbaru tepat di atas kotak komentar. Bagian terbaru dimuat dulu;
  **Tampilkan komentar lebih lama** memuat sebelumnya.
- **Aktivitas**: aksi, nilai sebelum dan sesudah, pelaku, dan waktu relatif, terbaru di atas. Aksi beruntun
  oleh orang yang sama digabung dengan jumlahnya. Mengajukan review tampil satu baris; catatan pengaju ada
  di **Riwayat review**.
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
  request dan menampilkan **Minimal 1 bukti** di bawah judul. Berkas untuk
  periode tanpa check-in diunggah lebih dulu lalu dikirim bersama realisasi.
- **Form KPI**: kotak centang **Bukti wajib** dengan bantuan di popover, hanya untuk sumber realisasi
  periode, di bawah **Cara menghitung realisasi s.d. saat ini**.

## Umpan balik realisasi

Umpan balik atasan berada di riwayat periode Detail KPI
([ADR 0047](../decisions/0047-digest-feedback-bukti-wajib-dan-pengikut.md)).

- **Penanda**: tombol ghost kecil berwarna status peringatan dengan ikon pesan, angka, dan chevron, di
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
  berisi **Tandai semua dibaca** dan **Arsipkan semua**, dan **Tampilkan** (**Semua** atau **Belum dibaca**, `?filter=unread`) di tombol **Filter**. Satu baris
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
- Teks notifikasi berupa label dan nilai: **Ditambahkan sebagai PIC**, **Disebut**,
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
- **Di Detail project**: papan memakai seluruh lebar isi (slot `board` `DetailPage`), dengan deskripsi di
  bawahnya. Tampilan Daftar tetap di kolom 1.152 px.
- **Kartu** berisi judul (maks. 3 baris, judul lengkap di tooltip), satu tanggal, avatar PIC, dan
  menu **⋯** bernama aksesibel "Pindahkan ‹judul› ke…". Tanggal relatif bila terlambat atau jatuh
  tempo dalam 7 hari ("Besok", "Terlambat 2 hari"; merah hanya untuk terlambat), selain itu
  absolut. Tanpa tenggat, baris tanggal tidak tampil. Induk tampil hanya untuk KPI, atau project
  di luar Detail project.
- **Label kartu**: label berwarna milik divisi task tampil sebagai chip di kartu, maksimal tiga
  ditambah "+n". Warnanya dari palet tetap (abu-abu, biru, hijau, kuning, oranye, merah) dan nama
  label selalu tertulis, sehingga warna tidak menjadi satu-satunya pembeda. Keputusan dan batasnya
  ada di [0038](../decisions/0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md).
- **Menu papan** adalah **⋯** di bar Tugas, atau **Opsi papan** di sebelah **Filter** pada papan project. Isinya **Tampilkan Ditolak**
  (`?rejected=show`), **Label** untuk mengelola label divisi (hanya bila `can_manage`), **Ubah kolom**
  (hanya di papan project bila `can_manage`), dan **Arsip**.
- **Filter task**: Daftar dan Papan memakai baris filter yang sama, yaitu **Tampilan**, **Cari**,
  dan tombol **Filter**. **Filter** membuka popover dengan field yang relevan untuk layar itu
  (detail project: PIC, Tenggat, Label, dan di Daftar juga Status dan Urutkan). Di Tugas,
  **Cari** dan **Filter** ada di bar halaman (lihat [Tugas](#tugas)). Perubahan langsung berlaku. Filter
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
- Bila orang lain sudah memutuskan lebih dulu, bagian itu menampilkan **Sudah diputuskan orang
  lain**; bila pengajuannya ditarik, **Pengajuan ditarik**. Catatan yang sudah diketik tetap tampil
  dan bisa disalin, dan fokus pindah ke judul bagian.
- Setelah keputusan, task berikutnya yang menunggu terbuka, fokus pindah ke judulnya,
  dan `role="status"` mengumumkan hasilnya, mis. "Disetujui. 4 tersisa." Antrean kosong kembali ke
  Antrean review. Bila antrean gagal dibaca, halaman tetap di task itu.
- Bila task dibuka dari papan, halaman tetap di task itu setelah keputusan, hasilnya tampil di toast, dan fokus pindah ke
  **Riwayat review**.
- Self-review: tombol keputusan tidak ditampilkan, dan API tetap menolak dengan `403`.

## Divisi, objective, KPI, dan editor bobot

Susunan halaman Divisi mengikuti [0065](../decisions/0065-halaman-divisi-berpusat-pada-misi.md).

- **Bar atas** setinggi 48 px, sama di semua tab: nama divisi, pilihan tahun (`?year=`, terbawa ke Kinerja
  dan KPI saya, [0072](../decisions/0072-tahun-terbawa-di-halaman-kpi.md)), tombol panel
  **Tentang divisi**, dan satu menu **⋯** berisi **Aktivitas**, **Ubah prefix nomor tugas**, **Impor dari
  Excel**, dan **Ekspor Excel**. Di bawahnya tab **Objective**, **KPI**, **Anggota**, dan **Tim** dengan
  jumlahnya.
- **Tentang divisi** berisi **Visi** dan **Supervisor**. Mulai lebar bingkai 800 px isinya ada di panel
  kanan yang bisa ditutup, dan pilihan itu diingat. Di tab **KPI** panel awalnya tertutup, karena tabelnya
  lebar. Bila lebih sempit, **⋯ › Tentang divisi** membukanya
  sebagai sheet (`?about=division`).
- Tab **Objective** adalah daftar misi yang selalu terbuka. Setiap misi menampilkan nomor, teks, capaian,
  serta jumlah terlambat sejajar judul. Teks lebih dari dua baris dibuka dengan
  **Tampilkan lebih banyak**.
- Objective adalah baris tabel di bawah misinya, dengan capaian (%) dan
  **Terlambat** di samping nama bila terlambat. Panah di awal baris
  (`aria-expanded`) membuka KPI-nya di tempat tanpa request baru; semua baris tertutup saat halaman
  dibuka. Klik nama membuka halaman objective atau KPI.
- **Tambah objective** ada di bawah setiap misi aktif dengan misi terisi, dan **Tambah KPI** di objective
  yang terbuka. **Tambah misi** dan **Ubah visi dan misi** ada di akhir daftar. Setelah objective atau KPI
  dibuat dari daftar, daftar tampil lagi dengan baris baru terlihat dan terfokus, dan objective-nya
  terbuka. Dari Peta: objective baru membuka halamannya, dan KPI baru kembali ke Peta.
- Satu tombol **Filter** berisi **Misi** dan **Terlambat**, dan tidak tampil di Peta. Toolbar **Daftar** /
  **Peta** tidak tampil bila tahun itu belum punya objective.
- **Ubah visi dan misi** membuka satu dialog berisi visi dan semua misi, disimpan sekali:
  - Enter menambah misi di bawahnya, dan menempel beberapa baris membuat satu misi per baris;
  - ✕ mencoret misi tersimpan dan mengarsipkannya saat **Simpan**; sebelum itu bisa dikembalikan;
  - urutan diubah dengan menggeser pegangan (mouse atau sentuh) atau tombol panah atas dan bawah di
    pegangan itu;
  - misi lama yang dikosongkan adalah error di barisnya; paling banyak 20 misi.
- User yang tidak boleh mengubah melihat halaman tanpa kontrol ubah dan tanpa label. Di tahun lalu, user
  yang boleh mengelola melihat **Tahun ditutup · Hanya lihat**. Divisi terarsip menampilkan status
  **Diarsipkan** dan **Pulihkan** di atas isi halaman.
- KPI tampil sebagai tabel mulai `md` dan sebagai kartu di ponsel (lihat
  [Ponsel: tabel menjadi kartu](data-tables.md#ponsel-tabel-menjadi-kartu)).
- Kolom KPI: nama, satuan, nilai awal, target, realisasi, capaian %, bobot %, penanggung jawab,
  dan sumber realisasi. **Terlambat** tampil di samping nama.
- **Editor bobot** dibuka lewat tombol **Atur bobot** (mode edit di halaman objective):
  - Di tabel, kolom **Capaian** berganti menjadi **Bobot** dengan lebar yang sama, dan tinggi baris tidak
    berubah. Di kartu, field bobot menempati tempat tombol **⋯**. Target dan realisasi tetap terlihat.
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
  - Realisasi per periode: tombol **Isi realisasi** membuka responsive dialog dengan pilihan periode.
  - Sumber otomatis: nilai hanya lihat dengan teks "Dihitung otomatis dari task", bukan hanya
    tooltip.
- Kontrol edit tampil sesuai `permissions` dari API; server tetap memeriksa izin.

## Dashboard

Dashboard Palemo bersifat operasional: dibaca sekilas, satu fokus, dan interaksi minimal.

- Pakai bar atau garis progres. Hindari gauge, donut atau pie, treemap, dan grafik 3D.
- Warna tidak dipakai untuk menyatakan besaran.
  [NN/g dashboards](https://www.nngroup.com/articles/dashboards-preattentive/) — V.
- **Kinerja** (manager): tanpa tile. `DataTable` satu baris per divisi (kartu di ponsel) berisi nilai
  akhir, bar bertumpuk, capaian KPI, proyek, dan **Perlu perhatian**. Nilai akhir tertinggi di atas
  ([0067](../decisions/0067-nilai-akhir-divisi-dengan-proyek.md)). `/overview?division=ID` menampilkan **Kinerja ‹Divisi›**, dashboard
  selama tahun berjalan dan laporan sesudahnya ([0077](../decisions/0077-kinerja-divisi-sekaligus-laporan.md)): tile
  nilai, grafik **Capaian KPI per bulan**, **Objective dan KPI**, proyek, dan **Orang**. Selama tahun berjalan ada
  tanda **Sementara**, **Proyek terlambat**, dan **Task paling terlambat**; sesudahnya semua proyek dengan hasilnya.
- **Grafik jadwal** (`ScheduleChart`): garis utuh bertitik untuk capaian, garis putus-putus untuk ekspektasi, jadi
  keduanya tidak dibedakan oleh warna saja. Garis capaian berhenti di bulan terakhir yang terukur. Tombol
  **Tampilkan tabel** membuka angka yang sama. Dipakai Kinerja divisi dan Detail KPI.
- **Garis ekspektasi di bar capaian** (`ProgressBar` dengan `expected`): garis tegak kecil di posisi menurut jadwal,
  hanya selama tahun berjalan. Judul bagian memuat keterangannya.
- **Nilai per orang**, di Kinerja divisi dan di atas **KPI saya**: angka saja, urut nama, tanpa peringkat, warna, atau grafik
  ([0075](../decisions/0075-nilai-akhir-per-orang.md)).

- **Terlambat** memakai badge teks dan ikon (lihat
  [Hanya tanda Terlambat](ui-messages.md#hanya-tanda-terlambat)); token warnanya di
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
([ADR 0036](../decisions/0036-dokumen-knowledge-langsung-di-editor.md),
[ADR 0064](../decisions/0064-canvas-editor-menggantikan-wordcraft.md)). Pola ini menggantikan form
"judul, jenis, divisi, lalu editor" yang dipakai sebelumnya. Riset pendukung ada di
[riset aplikasi pembanding](../../web/research/ux-benchmark-apps.md).

### Dokumen baru dengan satu klik

- **Lakukan**: **New document** di daftar Knowledge membuka menu template (Blank, SOP, Guide) dan
  **Import Word file**. Memilih template langsung membuat draf privat (`status=draft`,
  `Idempotency-Key`) dan membuka editor.
- **Lakukan**: **Import Word file** membuka pemilih file, lalu membuat draf dari file itu dalam satu
  permintaan (`POST /knowledge/import`). Judulnya dari nama file. Selama impor, tombol menampilkan
  **Importing…** dengan **Cancel** di sebelahnya. Dokumen lalu terbuka dengan laporan bagian yang diubah
  atau dihilangkan, bila ada. Impor ke dokumen yang sudah ada tetap di menu **⋯** editor.
- **Jangan**: meninggalkan dokumen kosong saat impor gagal, dibatalkan, atau halaman ditinggalkan.
- **Jangan**: form judul, jenis, divisi, atau berbagi sebelum editor terbuka.
- **Cek**: dari daftar Knowledge, pilih **New document › SOP**. Editor terbuka dengan heading SOP,
  kursor berada di paragraf pertama di bawah heading pertama (bukan di heading), dan mengetik tanpa
  klik tersimpan sebagai paragraf biasa.
- **Status**: S

### Editor layar penuh dengan bar atas tipis

- **Lakukan**: dokumen memakai layout `_editor` tanpa shell aplikasi (`/knowledge/$id`;
  `/knowledge/$id/edit` hanya mengalihkan ke sana dengan `replace`). Bar atas dalam Editing berisi,
  berurutan: Kembali (`Esc`), judul yang bisa diubah langsung, badge Draft, tab toolbar, status simpan,
  **Share**, dan menu **⋯**. Ponsel punya bar sendiri (lihat [Dokumen di ponsel](#dokumen-di-ponsel)).
  Kembali dan `Esc` menutup sesi lalu kembali ke layar asal (riwayat browser; tanpa riwayat: daftar
  asal atau daftar Knowledge).
- **Jangan**: tombol Simpan; panel samping metadata; aksi lain di bar atas selain yang disebut di
  atas.
- **Cek**: di 1280 px dan 768 px, bar atas tidak terpotong dan **⋯** terlihat. Tekan `Esc` di isi
  dokumen: kembali ke layar asal. `Esc` di field judul hanya membatalkan perubahan judul.
- **Status**: S

### Viewing dan Editing

- **Lakukan**: mode awal mengikuti `can_edit` dari API. Editor membuka draf dalam Editing dan dokumen
  terbit dalam Viewing, dengan **Edit** untuk berpindah ke Editing; autosave dokumen terbit langsung
  terlihat oleh pembaca, jadi Editing harus disengaja. Pembaca dan versi lama (`?version=`) selalu
  dalam Viewing. Bar atas Viewing berisi: Kembali, judul (`h1`), badge Draft, badge **Viewing** (ikon
  mata), **Edit** (editor), **Share** (bila boleh berbagi), dan **⋯**. Viewing memakai mode hanya baca
  canvas-editor, tanpa toolbar.
  Versi lama menampilkan banner versi di bawah bar atas dengan **Back to current version** dan, untuk
  editor, **Restore version N**. Selama Viewing, region tersembunyi-visual **Document text** memuat
  struktur baca dari server untuk pembaca layar. Selama editor dimuat, kerangka bar atas `h-14`
  dan kanvas berukuran tetap.
- **Jangan**: status simpan, Undo, Redo, atau judul yang bisa diubah dalam Viewing; menyimpan atau menutup sesi (`POST /close`) bila user tidak masuk ke Editing.
- **Pengecualian**: di ponsel, draf yang sudah berisi terbuka dalam mode baca; **Edit** membuka mode ubah.
  Draf baru yang masih kosong langsung terbuka dalam mode ubah.
- **Cek**: jalankan J-W13. Sebagai pembaca, ketik di kanvas lalu tekan `Ctrl+S`: isi tetap dan tidak
  ada permintaan `PUT`, `POST`, `PATCH`, atau `DELETE` ke `/api/v1/knowledge`.
- **Status**: S

### Panel Info

- **Lakukan**: **⋯ › Info** membuka sheet **Info** berisi Kind (deskripsi di tooltip), Status (dengan
  waktu terbit), Division, Shared with (status berbagi dan nama target), Author, Created, Updated
  (oleh siapa), Version (bila ada dokumen tersimpan), Comments (bila ada komentar terbuka), dan
  **Edit details** untuk editor.
- **Jangan**: meta dokumen di bar atas selain badge Draft.
- **Cek**: buka **⋯ › Info** di 360 px: judul dan nama panjang membungkus tanpa scroll horizontal.
- **Status**: S

### Toolbar editor

- **Lakukan**: tab **Home**, **Insert**, dan **Layout** berada di bar atas 56 px; tab **Table** hanya
  tampil saat kursor di tabel. Tombol tab yang dipilih berada di satu baris 48 px di bawahnya, tinggi
  36 px (44 px di pointer kasar). Tombol yang tidak muat masuk ke **⋯** di ujung baris. Bar bawah 32 px
  berisi halaman, jumlah kata, dan zoom.
- **Lakukan**: baris tombol memakai `role="toolbar"` dengan satu tab stop; panah, Home, dan End berpindah
  tombol. `Alt+F10` pindah dari teks ke toolbar, `Esc` kembali ke teks. Pintasan tampil di tooltip.
- **Lakukan**: file editor diunduh hanya saat dokumen dibuka, dan font pengganti (Carlito, Arimo, Tinos)
  hanya saat dokumen memakainya.
- **Jangan**: penggaris, galeri gaya, tab File, Draw, atau References; animasi saat ganti tab; gulir
  menyamping di toolbar.
- **Cek**: di 1280 px dan 768 px, setiap tombol terlihat atau ada di **⋯**. Jelajahi toolbar hanya dengan
  keyboard.
- **Status**: S

### Dokumen di ponsel

- **Lakukan**: di bawah 768 px, dokumen tampil sebagai teks selebar layar. Mode baca memakai struktur baca
  dari server (16 px) dan tidak memuat editor. Bar atasnya berisi Kembali, judul, **Edit**, dan **⋯**.
- **Lakukan**: **Edit** membuka editor di posisi baca yang sama. Bar atasnya berisi **Done**, **Undo**,
  **Redo**, **Aa** (format), **+** (gambar, tautan, tabel), dan **⋯**, masing-masing minimal 44 px. Judul
  yang bisa diubah dan status simpan berada di baris kedua. **Done** menunggu simpan selesai.
- **Lakukan**: draf baru yang masih kosong langsung terbuka di editor dengan kursor siap mengetik. Keyboard
  layar tampil bila browser mengizinkannya; bila tidak, ketukan pertama di dokumen membukanya.
- **Lakukan**: paragraf rata kiri-kanan tampil rata kiri saat mengubah. Ini hanya tampilan: dokumen tetap
  menyimpan rata kiri-kanan, dan **Page view** menampilkannya.
- **Lakukan**: **Aa** dan **+** membuka panel bawah tanpa menghilangkan pilihan teks; baris kursor tetap
  terlihat di atas panel dan di atas keyboard.
- **Lakukan**: **⋯** juga memuat **Contents** (minimal tiga judul), **Page view**, dan **Share**.
  **Page view** menampilkan tata letak asli, hanya baca, dengan cubit atau tombol zoom.
- **Jangan**: menyimpan lebar kertas atau perataan tampilan ponsel ke dokumen; menentukan ponsel dari user
  agent; tombol salin, potong, atau tempel.
- **Cek**: buka, ubah, dan simpan di 320, 360, dan 390 px. Ukuran kertas, margin, lebar kolom tabel, dan
  ukuran gambar di dokumen tersimpan tidak berubah.
- **Status**: S

### Aksi lain di menu ⋯

- **Lakukan**: menu **⋯** berisi, berurutan: Info, Comments, Version history, Name version dan Import Word
  file (hanya Editing), Activity, Download DOCX, Download original file (bila versi itu berasal dari file
  Word), lalu Delete document (editor; destruktif, terakhir). Pembaca tidak melihat Name version, Import
  Word file, dan Delete document. Item yang tidak bisa dipakai tetap tampil nonaktif dengan alasannya
  (mis. "Nothing saved yet").
- **Jangan**: item yang hilang tanpa alasan; Delete di posisi selain terakhir.
- **Cek**: buka **⋯** sebagai penulis dan sebagai pembaca; urutan dan item sesuai daftar di atas.
- **Status**: S

### Tautan di dalam dokumen

- **Lakukan**: `Ctrl+K` / `Cmd+K` membuka panel **Link** dengan field **Link address**. Penulis menempelkan
  alamat halaman Palemo atau situs lain. Palemo tidak punya pemilih pekerjaan di editor, dan tautan di
  dokumen tidak tercatat di pekerjaan yang dituju ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#tautan-knowledge)).
- **Lakukan**: tautan ke rute Palemo di origin yang sama dibuka oleh router di tab yang sama; tautan lain
  dibuka di tab baru dengan `noopener,noreferrer`. Dalam Editing, tautan diikuti dengan `Ctrl`/`Cmd`+klik;
  dalam Viewing, dengan klik biasa.
- **Jangan**: menyisipkan URL relatif (Word dan PDF tidak bisa membukanya).
- **Cek**: jalankan J-W2.
- **Status**: S

### Komentar dokumen

- **Lakukan**: pilih teks lalu **Comment** di tab Insert (`Ctrl+Alt+M`) untuk menulis komentar di sheet
  **Comments**. Badge "N comments" (komentar terbuka, tanpa balasan) tampil di baris daftar Knowledge dan
  di panel **Info**. **⋯ › Comments** membuka sheet yang sama dalam Viewing dan Editing, dengan penulis,
  waktu, teks yang dikomentari, balasan, dan status Resolved. Klik kutipan memindahkan tampilan ke teksnya;
  bila teksnya sudah dihapus, badge **Text removed** tampil. Filter **Comments = Has open comments** ada di
  daftar (`?comments=open`).
- **Lakukan**: komentar yang belum dikirim tidak hilang tanpa konfirmasi saat layar ditutup.
- **Jangan**: sistem notifikasi baru untuk komentar; menampilkan komentar draf kepada orang yang tidak
  bisa membaca draf.
- **Cek**: jalankan J-W11.
- **Status**: S

### Watermark draf

- **Lakukan**: dokumen berstatus Draft menampilkan watermark diagonal "DRAFT" (id: "DRAF"). Watermark hanya
  bagian dari tampilan dan tidak pernah masuk ke isi yang disimpan. Setelah **Publish**, watermark hilang
  dari dokumen yang terbuka. **Download DOCX** dari draf tidak bertanda watermark.
- **Jangan**: watermark dalam file yang tersimpan, versi terbit, atau salinan konflik.
- **Cek**: jalankan J-W12.
- **Status**: S

### Simpan otomatis dan versi per sesi

- **Lakukan**: perubahan disimpan otomatis ±2 detik setelah berhenti mengetik, saat tab
  disembunyikan, dan saat editor ditutup. `Ctrl+S` / `Cmd+S` menyimpan
  seketika. Status simpan memakai `role="status"`: Saving…, Saved, atau Not saved dengan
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

- **Lakukan**: bila editor gagal dimuat, layar menampilkan struktur baca dari server (`reading`) di kolom
  baca ±72ch, dengan **Preview shortened** dan **Download DOCX** bila struktur itu terpotong.
- **Jangan**: membuka editor yang bisa diubah sebagai ganti Viewing yang gagal.
- **Status**: S

### Struktur baca

- **Lakukan**: tebal, miring, tautan (juga di sel tabel), dan nomor daftar tampil seperti di dokumen, di
  ponsel dan di tampilan cadangan. Daftar memakai `<ol type start>` bertingkat; nomor bentuk lain
  (`a)`, `1.2.`) menjadi penanda butir, bukan teks, sehingga posisi baca tetap dihitung dari teks saja.
- **Jangan**: merender HTML dari dokumen atau menghitung nomor di web; nomor datang dari server.
- **Cek**: nomor pada judul, nomor daftar di dalam sel, dan nomor butir yang hanya berisi gambar tidak tampil.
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
