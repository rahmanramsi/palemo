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
  2. Baris filter: **Ditugaskan ke saya**, **Tenggat**, **Cari**, dan tombol **Filter**.
  3. Papan task (lihat [Papan task](#papan-task)).
- **Ditugaskan ke saya** adalah tombol tekan yang mengisi `?pic=` dengan ID pemirsa.
- **Tenggat** berupa `Select` (Semua tenggat, Terlambat, Hari ini, Minggu ini, Tanpa tenggat),
  disimpan di URL `?due=overdue|today|week|none`. Pilihan ini menyaring semua kolom.
- **Filter** berisi PIC (`?pic=`, ID user atau `none`), Label (`?label=`), Project (`?project=`), dan
  Divisi (`?division=`). Divisi hanya tampil bila pemirsa bisa membaca lebih dari satu divisi.
- Nilai awal: semua task tim, tanpa filter PIC.
- Setiap kolom memuat datanya sendiri lewat `GET /tasks?sort=board&status=…`, 50 kartu per halaman.
  Request tidak membawa lingkup divisi, KPI, atau project, kecuali `division_id` bila filter Divisi
  terisi.
- Tombol **Buat task** membuka dialog `?new=task`. Kartu cepat di kolom memakai divisi dari filter
  Divisi, atau divisi bawaan pemirsa.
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

## Komentar task

Bagian **Komentar** berada di kolom utama detail task dan sheet task, di bawah riwayat review. Kode
bagian ini dimuat lazy (`src/features/collaboration`).

- **Header bagian**: judul **Komentar**, tombol ghost **Pengikut** (ikon orang dan jumlah pengikut,
  nama aksesibel "Pengikut: N"), dan tombol ghost **Ikuti** atau **Berhenti ikuti**. Keduanya bukan
  aksi primary.
- **Dialog Pengikut** ([ADR 0047](../decisions/0047-digest-feedback-bukti-wajib-dan-pengikut.md)):
  daftar pengikut dengan nama dan alasan (**Pembuat**, **PIC**, **Peninjau**, **Berkomentar**,
  **Disebut**, **Mengikuti**, **Ditambahkan**). Bila `can_manage` (PIC, supervisor divisi, admin):
  pemilih orang **Tambah pengikut** di atas daftar, dengan kandidat dari kandidat mention, dan tombol
  ikon **Hapus ‹nama›** per baris. Galat tampil di bawah pemilih. Tanpa hak, dialog hanya daftar.
- **Daftar**: kronologis, terlama di atas. Setiap komentar menampilkan inisial, nama, waktu relatif,
  penanda **Diubah** (membuka popover **Versi sebelumnya**), dan menu ⋯ berisi **Ubah** dan
  **Hapus** bila diizinkan. Komentar yang dihapus menampilkan **Komentar dihapus** di posisinya.
  Isi dirender dengan `SafeMarkdown` (heading digeser ke level 4 ke bawah) dan mention tampil tebal
  sebagai `@Nama`.
- **Kolom input**: satu `Textarea` dengan placeholder **Tulis komentar** dan tombol **Komentar**.
  Mod+Enter mengirim. Mengetik `@` membuka daftar orang (`role="listbox"`) di bawah kolom; panah
  atas dan bawah memilih, Enter atau Tab menyisipkan, Esc menutup. Penghitung karakter baru muncul di
  atas 80% batas 4.000. Galat field tampil di bawah kolom.
- **Tanpa hak komentar**: kolom input tidak ditampilkan. Tidak ada kalimat penjelasan.
- **Draf** disimpan di `sessionStorage` per task dan dihapus setelah terkirim.
- **Fokus dari notifikasi**: `?comment=<id>` menggulir komentar itu ke tengah layar dan memberi latar
  `primary/10` selama 2,4 detik. Dengan `prefers-reduced-motion`, gulir tanpa animasi.

## Lampiran task

Bagian **Lampiran** berada di kolom utama detail task dan sheet task, tepat sebelum **Komentar**
([ADR 0044](../decisions/0044-lampiran-task-dan-layanan-berkas.md)).

- **Tampil** bila pemirsa boleh mengunggah, bila ada lampiran, atau bila ada unggahan yang sedang
  berjalan. Selain itu bagian disembunyikan.
- **Header bagian**: judul **Lampiran** dan tombol garis **Unggah** (ikon unggah) untuk tim task.
  Tombol membuka pemilih berkas dengan `accept` dari `limits.extensions` dan menerima beberapa
  berkas sekaligus.
- **Antrean unggah** di atas daftar: satu baris per berkas dengan nama, ukuran, dan progres.
  Pemeriksaan awal di klien (tipe, ukuran, kosong, sisa slot) menolak berkas sebelum dikirim. Baris
  gagal menampilkan pesan galat di bawah nama. **Coba lagi** hanya muncul untuk galat jaringan,
  `408`, `429`, dan `5xx`; galat tipe, ukuran, kuota, dan hak hanya bisa ditutup.
- **Daftar**: ikon tipe atau thumbnail gambar (`size-10`), nama, ukuran, pengunggah, dan waktu
  relatif. Thumbnail adalah tombol **Pratinjau ‹nama›** yang membuka dialog gambar. Aksi baris:
  tautan unduh (ikon) dan **Hapus ‹nama›** (ikon, dengan konfirmasi) bila `can_delete`.
- Berkas `pending` menampilkan **Memindai** sebagai pengganti tombol unduh.
- **Kartu papan**: ikon penjepit kertas dengan angka bila `attachment_count` > 0. Nama aksesibel
  "N lampiran". Tanpa lampiran tidak ada penanda.
- Event SSE `task.attachments` memuat ulang daftar dan kartu tanpa muat ulang halaman.

## Bukti hasil realisasi

Bagian **Bukti hasil** berada di dialog **Isi realisasi**, di bawah **Catatan**
([ADR 0045](../decisions/0045-bukti-realisasi-kpi.md)).

- **Judul** dengan bantuan "Bukti hasil kerja, bukan bukti aktivitas." di popover, lalu penghitung
  `n/10`.
- **Aksi**: **Tambah berkas**, **Tambah tautan**, dan **Tambah pengetahuan** sebagai tombol kecil
  bergaris. Saat batas tercapai, ketiganya disembunyikan.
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

- **Tempat**: di ponsel, ikon lonceng di baris atas, sebelum avatar akun. Mulai `md`, item **Inbox**
  di bagian atas sidebar atau icon rail, terpisah dari navigasi area oleh garis. Di layar `lg`
  dengan bar halaman terbuka mati, baris atas disembunyikan, jadi lonceng tidak ditaruh di sana.
- **Angka**: badge seperti badge Antrean tinjauan, `99+` di atas 99. Nama aksesibel memuat jumlah,
  mis. "Inbox, 3 belum dibaca". Live region `polite` di shell mengumumkan "N notifikasi baru" paling
  sering sekali per menit; fokus tidak pernah dipindahkan.
- **Halaman Inbox** (`/inbox`): judul, aksi sekunder **Tandai semua dibaca** (hanya bila ada yang belum
  dibaca), dan pilihan **Tampilkan** (**Semua** atau **Belum dibaca**, `?filter=unread`). Satu baris
  per task: ikon jenis, judul task, label jenis dan pelaku, jumlah lain ("2 lainnya"), titik belum
  dibaca, dan waktu relatif. Baris belum dibaca bertulisan tebal.
- **Subjek baris**: task (judul task), KPI (nama KPI), divisi (nama divisi, digest supervisor), atau
  organisasi (**Semua divisi**, digest manager). Satu baris per subjek.
- **Membuka baris** menandai grup itu dibaca dan membuka tujuannya: halaman task (notifikasi komentar
  menambahkan `?comment=<id>`), Detail KPI untuk **Umpan balik KPI**, dan untuk **Ringkasan tim**
  **Tugas terlambat** divisinya (digest divisi) atau **Kinerja** (digest organisasi), atau **Antrean
  tinjauan** bila hanya ada tinjauan menunggu. Subjek yang tidak lagi terbaca tampil **Task tidak tersedia**, **KPI tidak
  tersedia**, atau **Ringkasan tidak tersedia** tanpa tautan.
- **Ringkasan tim** menampilkan angka di baris keterangan: "‹n› terlambat · ‹n› tinjauan menunggu".
  **Status berubah** menampilkan status baru setelah label.
- Teks notifikasi berupa label dan nilai: **Ditambahkan sebagai PIC**, **Menyebut Anda**,
  **Komentar baru**, **Tinjauan diminta**, **Tinjauan: Disetujui**, **Lampiran baru**, **Tenggat besok**,
  **Tenggat hari ini**, **Status berubah**, **Umpan balik KPI**, **Ringkasan tim**.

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

- Di Detail project dan Divisi › Task, papan adalah tampilan lain dari daftar task yang sama.
  Pilihannya ada di grup **Tampilan** (**Daftar** / **Papan**) dan disimpan di URL (`?view=board`),
  bukan di halaman terpisah. [Tugas](#tugas) hanya punya papan.
- Aturan pindah mengikuti [0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md):
  setiap kolom menerima setiap kartu, ke arah mana pun, dengan atau tanpa PIC dan review wajib.
  Kolomnya **Belum dikerjakan**, **Sedang dikerjakan**, **Dalam review**, **Selesai**, kolom kustom,
  dan **Ditolak** bila ditampilkan. Tidak ada kolom Perlu revisi. Memindahkan kartu dari Selesai atau
  Ditolak membuka kembali task tanpa langkah lain. Kolom tujuan berasal dari
  `permissions.move_targets`.
- Melepas kartu di **Dalam review** langsung mengajukan review dengan catatan kosong, tanpa dialog.
  Toast konfirmasi punya aksi **Tambah catatan** untuk menulis catatan bagi reviewer. Dialog
  **Ajukan review** tetap ada di Detail task.
- Memindahkan kartu keluar dari **Dalam review** menarik review yang menunggu, tanpa dialog. Untuk
  task dengan review wajib, pindah ke **Selesai** mempertahankan review itu di Review queue.
- Penanda review di kartu berupa teks dengan ikon, bukan kolom atau badge: **Revision requested**
  (reviewer meminta revisi; kartu kembali ke Sedang dikerjakan) dan **Review requested** (task
  wajib review yang belum diajukan). Task wajib review di Selesai yang belum disetujui tidak diberi
  penanda. Catatan revisi tampil di riwayat review sheet.
- Pemirsa tanpa hak pindah yang menjadi reviewer bisa melepas kartu Dalam review di **Selesai** atau
  **Ditolak** untuk membuka dialog keputusan. Pemirsa lain mendapat toast "You can’t move this task."
- Urutan kartu di kolom diubah dengan menyeret kartu ke atas atau ke bawah, dan urutan itu
  tersimpan. Kolom diurutkan menurut urutan papan (`GET /tasks?sort=board`); urutan relatif dua task
  sama di setiap papan.
- Setiap aksi seret dan lepas punya alternatif tanpa seret (WCAG 2.2 SC 2.5.7): tombol
  **Pindahkan ke…** di kartu membuka menu berisi kolom tujuan serta **Naik**, **Turun**,
  **Ke atas kolom**, dan **Ke bawah kolom**.
- Anggota tim task boleh memindahkan kartu, bukan hanya PIC: orang di project untuk task project,
  dan anggota divisi untuk task KPI dan task lepas. Izinnya dibaca dari `permissions.can_move`;
  otorisasi tetap di API.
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
  **Tampilan**; baris filternya berisi **Ditugaskan ke saya**, **Tenggat**, **Cari**, dan **Filter**
  dengan PIC, Label, Project, dan Divisi (lihat [Tugas](#tugas)). Perubahan langsung berlaku. Filter
  aktif tampil sebagai chip "Nama: nilai" dengan tombol hapus, diikuti **Hapus semua**. Semua nilai
  ada di URL (`q`, `due`, `pic`, `label`, `project`, `division`, `status`, `sort`) dan tetap saat
  pindah tampilan. Filter berjalan di server per kolom papan, bukan menyaring kartu yang sudah
  dimuat. Papan tidak punya **Urutkan**; urutan kartu selalu urutan papan. Keputusannya ada di
  [0039](../decisions/0039-filter-urutan-task-di-daftar-dan-papan.md) dan
  [0040](../decisions/0040-halaman-tugas-papan-tim.md).
- **Tambah kartu**: setiap kolom kategori Belum dikerjakan dan Sedang dikerjakan punya tombol
  **Tambah kartu** di bawah kartu terakhir. Tombol itu membuka isian judul di tempat: Enter membuat
  kartu di kolom itu dan mengosongkan isian untuk kartu berikutnya, Esc menutup isian. Kartu baru
  ditaruh di urutan terakhir kolom.
- **Sheet kartu**: mengeklik judul kartu membuka detail task di sheet samping tanpa meninggalkan
  papan. Task yang terbuka disimpan di URL (`?task=`), sehingga tombol kembali menutup sheet dan
  tautannya bisa dibagikan. Sheet memuat fakta, label, checklist, dan aksi status, serta tautan
  **Buka halaman penuh** ke Detail task. Ctrl/Cmd+klik tetap membuka Detail task di tab baru.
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
- **Penanda di task**: satu baris teks di bawah fakta header sheet dan halaman Detail task, mis.
  "Berulang setiap minggu pada Sen, Kam". Teks itu tombol yang membuka dialog seri. Bukan badge.
- **Daftar seri**: tombol sekunder **Berulang** di bar filter halaman [Tugas](#tugas) membuka dialog
  **Seri berulang**: judul, aturan, PIC, dan **Berikutnya** ‹tanggal›. Satu baris membuka dialog seri.
- **Dialog seri**: fakta (aturan, PIC, berikutnya atau alasan berakhir, tenggat, mulai, berakhir,
  prioritas, induk), lalu **Ubah**
  dan **Hentikan seri** bagi yang boleh mengelola (`can_manage`) selama seri aktif. Ubah memakai
  `If-Match`. Hentikan meminta konfirmasi; task yang sudah dibuat tetap ada.
- **Notifikasi tenggat** di Inbox: **Tenggat besok** dan **Tenggat hari ini**, tanpa pelaku.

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
  editor; `/knowledge/new?template=` melakukan hal yang sama lalu mengganti entri riwayat.
- **Jangan**: form judul, jenis, divisi, atau berbagi sebelum editor terbuka.
- **Cek**: dari daftar Knowledge, pilih **New document › SOP**. Editor terbuka dengan heading SOP,
  kursor berada di paragraf pertama di bawah heading pertama (bukan di heading), dan mengetik tanpa
  klik tersimpan sebagai paragraf biasa.
- **Status**: S

### Editor layar penuh dengan bar atas tipis

- **Lakukan**: dokumen memakai layout `_editor` tanpa shell aplikasi (`/knowledge/$id`;
  `/knowledge/$id/edit` hanya mengalihkan ke sana dengan `replace`). Bar atas dalam Editing berisi,
  berurutan: Kembali (`Esc`), judul yang bisa diubah langsung, badge Draft (desktop), **Undo** dan
  **Redo** (tombol ikon), **Link to work** (tombol ikon tautan), status simpan, **Share**, dan menu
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
- **Jangan**: status simpan, Undo, Redo, judul yang bisa diubah, atau **Link to work** dalam
  Viewing; menyimpan atau menutup sesi (`POST /close`) bila user tidak masuk ke Editing.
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
  (oleh siapa), Version (bila ada dokumen tersimpan), Comments (bila ada komentar terbuka), chip
  **Used in**, dan **Edit details** untuk editor. Tombol Share milik Wordcraft membuka Info bagi
  pembaca dan dialog Bagikan bagi editor.
- **Jangan**: meta dokumen di bar atas selain badge Draft.
- **Cek**: buka **⋯ › Info** di 360 px: chip **Used in** membungkus tanpa scroll horizontal.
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

- **Lakukan**: menu **⋯** berisi, berurutan: Info, Link to work (editor), Comments, Version history,
  Name version (hanya Editing), Activity, Download DOCX, Export PDF, lalu Delete document (editor;
  destruktif, terakhir). Pembaca melihat Info, Comments, Version history, Activity, Download DOCX,
  dan Export PDF. Item yang tidak bisa dipakai tetap tampil nonaktif dengan alasan di tooltip
  (mis. "Nothing saved yet").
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
- **Lakukan**: Wordcraft membuka hyperlink lewat `window.open`; Palemo menangkapnya. Hyperlink ke
  rute Palemo di origin yang sama dibuka oleh router di tab yang sama; hyperlink lain dibuka di tab
  baru dengan `noopener,noreferrer`. Dalam Editing, hyperlink diikuti dengan `Ctrl`/`Cmd`+klik
  (perilaku Wordcraft); dalam Viewing, klik biasa sudah mengikutinya.
- **Jangan**: menghapus knowledge link saat hyperlink dihapus dari dokumen; menyisipkan URL relatif
  (Word dan PDF tidak bisa membukanya).
- **Cek**: jalankan J-W10.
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
  **Share › Publish** membuatnya terlihat sesuai berbagi. Draf kosong dihapus saat editor ditutup.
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
  bersama filter Comments (Has open comments), Kind, dan Division. Baris **Recently opened** (paling banyak 6) selalu tampil di atas daftar
  sebagai satu baris kartu bergulir horizontal dengan tinggi tetap: kerangka 6 kartu saat dimuat,
  "None" bila kosong, dan ruang kosong setinggi sama bila gagal dimuat. Kartu daftar dan kartu recent
  memakai `grid-cols-1` dan `min-w-0` sehingga judul panjang tidak melebarkannya.
- **Pengecualian**: **Recently opened** adalah satu-satunya bagian selain daftar utama yang boleh
  ada di halaman daftar (lihat [Halaman daftar hanya berisi daftar](navigation-pages-and-settings.md#halaman-daftar-hanya-berisi-daftar));
  bagian itu berisi link, bukan field atau tombol Simpan.
- **Jangan**: menyembunyikan atau mengubah tinggi **Recently opened** saat data tiba, saat pencarian
  diisi, atau saat filter berubah, karena daftar di bawahnya akan bergeser.
- **Jangan**: tab "All / My drafts" (lihat
  [Filter memakai kontrol filter, bukan tab](navigation-pages-and-settings.md#filter-memakai-kontrol-filter-bukan-tab)).
- **Status**: S
