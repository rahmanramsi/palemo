# 0081. Satu bilah samping, daftar dan pembaca berdampingan

Status: Diterima (2026-12-31), diganti sebagian oleh [0083](0083-kalender-tugas.md),
[0086](0086-rel-dan-ruang.md), [0087](0087-konsol-admin.md),
[0088](0088-ruang-strategi.md), [0089](0089-kelompok-pribadi-tugas.md), dan
[0093](0093-pengetahuan-tabel-dan-dokumen-di-shell.md).
Diterapkan di kode (migrasi `000094` sampai `000096`).

Bagian yang diganti 0083: Tugas punya dua tampilan. **Kalender** menjadi tampilan ketiga.

Bagian yang diganti 0086 dan 0087: **Satu bilah samping**, yaitu satu daftar menu di semua halaman, menu per role,
submenu **Organisasi**, bentuk ciut, dan tablet. Rel dengan tiga ruang dan konsol admin menggantikannya.

Bagian yang diganti 0088: daftar dan pembaca untuk KPI saya, KPI, misi, dan objective, serta sheet untuk KPI,
objective, dan orang. Notifikasi dan Pengetahuan tetap memakai daftar dan pembaca.

Bagian yang diganti 0089: **Daftar** pada **Ditugaskan ke saya** dikelompokkan menurut status.

Mengganti sebagian:

| ADR | Bagian yang diganti |
|---|---|
| [0026](0026-tailwind-shadcn-dan-gaya-aplikasi-lama.md) | Font DM Sans dan Manrope, dan gaya visual aplikasi lama |
| [0034](0034-papan-task-sebagai-tampilan-daftar-task.md), [0040](0040-halaman-tugas-papan-tim.md) | Tugas hanya papan. Tugas kini punya tampilan Papan dan Daftar |
| [0042](0042-notifikasi-in-app.md) | Hanya letaknya: lonceng kembali ada di shell |
| [0048](0048-papan-task-bebas-dan-review-tidak-menahan.md) | Keputusan review yang tidak bisa ditarik, dan dialog keputusan saat reviewer menyeret kartu ke Selesai |
| [0050](0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md) | Rail, panel Work, panel Organisasi, laci ponsel berisi rail, shell tanpa lonceng, larangan **Mod+B**, grup **Lainnya**, dan tabel menu per role |
| [0051](0051-blok-work-dan-kotak-masuk.md) | Panel Work beserta bagian **Kotak masuk**-nya, letak view Tugas, dan nama halaman **Kotak masuk** |
| [0056](0056-papan-dan-kartu.md) | Pemilih view di bar, kartu tanpa tombol ⋯, dan pindah hanya dengan seret |
| [0058](0058-dua-belas-pemangkasan-fitur.md) | Palet `forest`, dan panel Work tetap (C4) |
| [0063](0063-susunan-detail-task.md) | Tombol utama **Mulai** |
| [0065](0065-halaman-divisi-berpusat-pada-misi.md) | Misi yang dibuka di tempat, panel kanan visi dan supervisor, dan isi menu ⋯ |
| [0066](0066-kpi-saya-sebagai-lembar-isian.md) | KPI yang dibuka di halaman terpisah dari **KPI saya** |
| [0069](0069-halaman-awal-tanpa-dashboard.md) | Bar papan di ponsel dan urutan kelompok menu supervisor. Halaman pertama tiap role tetap |
| [0070](0070-satu-susunan-untuk-semua-halaman.md) | Isi bar, lebar halaman, panel kanan untuk objective dan KPI, dan satu tombol **Filter** untuk semua halaman |
| [0076](0076-organisasi-di-urutan-pertama.md) | Rail. Urutannya tetap dan kini berlaku di bilah samping |

Aturan data, hak akses, dan isi notifikasi di ADR tersebut tidak berubah.

## Konteks

Shell punya rail ikon, panel Work, panel Organisasi, dan laci ponsel. Menu yang sama tampil di tempat
berbeda menurut halaman dan lebar layar, dan sebagian halaman tidak punya panel sama sekali. Notifikasi
hanya bisa dibuka lewat panel itu.

Membaca beberapa item berurutan, misalnya notifikasi atau KPI, berarti membuka halaman, kembali, lalu
mencari baris berikutnya. Beberapa aksi juga memindahkan halaman tanpa diminta: membuat tugas membuka tugas
itu, dan mengganti divisi kembali ke halaman pertama.

## Keputusan

### Satu bilah samping

- Satu bilah samping menggantikan rail, kedua panel, dan laci. Isinya sama di semua halaman dan semua lebar
  layar. Isi halaman berada di bidang membulat di sampingnya.
- Urutannya: divisi aktif dan tombol buka-tutup, **Cari**, menu, **Disematkan**, **Proyek**, lalu menu akun
  dan lonceng di bawah.
- Menu adalah satu daftar tanpa grup **Lainnya**:

| Role | Menu | Halaman pertama |
|---|---|---|
| Staff | **Tugas**, **KPI saya**, **Pengetahuan**, **Divisi saya** | **Tugas** |
| Supervisor | **Tugas**, **Antrean review**, **KPI saya**, **Divisi saya**, **Kinerja**, **Beban kerja**, **Pengetahuan** | **Tugas** |
| Manager | **Organisasi**, **Antrean review**, **Tugas**, **KPI saya**, **Pengetahuan** | **Kinerja** |
| Admin anggota divisi aktif | **Organisasi**, **Antrean review**, **Tugas**, **KPI saya**, **Pengetahuan** | **Organisasi** |
| Admin bukan anggota divisi aktif | **Organisasi**, **Antrean review**, **Pengetahuan** | **Organisasi** |
| Tanpa divisi | **Pengetahuan** | Layar tanpa divisi |

- Staff yang berhak memutuskan review juga mendapat **Antrean review**.
- **Tugas** punya submenu **Semua tugas**, **Ditugaskan ke saya**, dan **Diikuti**. **Organisasi** punya
  submenu **Divisi**, **Pengaturan**, **Pengguna**, **Log audit**, **Kinerja**, **Beban kerja**, dan
  **Integrasi Ecopa**, sesuai izin. Klik nama membuka halaman dan submenunya; panah hanya membuka atau
  menutup submenu.
- Admin platform yang bukan admin organisasi mendapat grup **Instalasi** berisi **Integrasi Ecopa**.
- Bilah samping bisa diciutkan menjadi ikon lewat tombolnya atau **Ctrl+B** / **⌘B**. Pintasan ini tidak
  berlaku saat mengetik dan di editor dokumen.
- Desktop: terbuka pada awalnya. Tablet: berupa ikon pada awalnya. Pilihan diingat per perangkat, terpisah
  untuk keduanya.
- Ponsel: bilah samping yang sama terbuka dari kiri lewat **Buka navigasi**. Tombolnya diberi titik bila ada
  notifikasi, review, atau isian KPI yang menunggu.
- Di ponsel, tombol Kembali menutup bilah samping, **Cari**, atau daftar lonceng yang sedang terbuka lebih dulu.

### Pencarian

- **Cari** di bilah samping, juga lewat **Ctrl+K** / **⌘K**, mencari tugas, proyek, KPI, orang, pengetahuan,
  dan halaman aplikasi sekaligus.
- Setiap jenis menampilkan paling banyak 5 hasil. Hasilnya hanya yang boleh dibaca user itu; sub-tugas dan isi
  divisi yang diarsipkan tidak ikut.
- Pencarian minimal 2 karakter, dan dibatasi 120 permintaan per menit per user.

### Notifikasi

- Lonceng tampil bagi semua user yang punya divisi aktif, dengan titik bila ada yang belum dibaca. Tidak ada
  angka.
- Lonceng membuka daftar terbaru: popover di desktop, laci dari bawah di ponsel. **Lihat semua** membuka
  halaman **Notifikasi**. Alamatnya tetap `/inbox`.
- Notifikasi keluar dari menu utama, dan halamannya bernama **Notifikasi**, bukan **Kotak masuk**.
- Baris yang belum dibaca hanya dibedakan oleh titik. Tebal hurufnya sama.

### Daftar dan pembaca

- Notifikasi, KPI saya, KPI satu objective, misi dan objective, dan Pengetahuan memakai susunan yang sama:
  daftar di kiri, isi item terpilih di kanan. Di ruang sempit hanya satu yang tampil, dengan tombol kembali.
- Item terpilih ada di alamat halaman, sehingga bisa dibagikan dan tetap setelah muat ulang.
- **J**, **K**, dan panah memindahkan pilihan, **Enter** masuk ke isi, dan **Esc** kembali ke daftar.
- KPI, objective, dan orang yang dibuka dari papan, tugas, pencarian, atau laporan tampil di sheet tanpa
  meninggalkan halaman. Tautan KPI di tabel divisi dan objective membuka daftar KPI dengan bidang bacanya.
- Tugas selalu dibuka di halamannya sendiri. **Antrean review** dan daftar tugas tetap selebar halaman.

### Tugas

- Tugas punya dua tampilan: **Papan** dan **Daftar**. **Papan** adalah bawaannya. Tampilan terakhir diingat.
- Pindah antara **Semua tugas**, **Ditugaskan ke saya**, dan **Diikuti** mempertahankan filter dan pencarian.
- Kartu berikutnya dimuat saat kolom digulir.
- Kartu bisa dipindah dengan seret, tekan lama di layar sentuh, atau menu kartu. Penyimpangan WCAG 2.2 SC 2.5.7
  di 0056 tidak ada lagi.
- Reviewer yang menyeret kartu dari **Dalam review** ke **Selesai** langsung menyetujui, dengan **Urungkan**.
  Melepasnya di **Sedang dikerjakan** atau **Ditolak** meminta catatan dulu.
- Tombol utama di tugas mengikuti keadaannya: **Tugaskan**, **Ajukan review**, atau **Selesaikan**. Tombol
  **Mulai** dihapus.

### Keputusan review bisa ditarik

- Orang yang memutuskan review bisa mengurungkannya dalam **60 detik**, selama tugasnya belum berubah lagi.
- Review kembali menunggu, tugas kembali ke keadaan sebelum diputuskan, dan notifikasi keputusannya ditarik.
  Timer yang dihentikan oleh keputusan itu tidak berjalan lagi.
- Pembatalan dicatat di audit. Keputusan aslinya tetap tercatat.

### Aksi tidak punya efek samping

- Aksi hanya mengerjakan yang diminta. Tampilan, divisi, filter, dan posisi gulir tidak berubah.
- Membuat tugas atau objective tidak memindahkan halaman. Toast-nya punya tombol untuk membukanya.
- **Urungkan** tidak memindahkan halaman.
- Mengganti divisi tetap di halaman yang sama bila halaman itu ada di divisi baru. Bagian alamat yang terikat
  divisi lama dibuang.

### Halaman

- Semua halaman memakai satu bar: jejak navigasi, judul, pilihan, lalu aksi. Judul hanya ditulis sekali.
- Filter yang sedikit tampil langsung di halaman. Filter yang banyak ada di tombol **Filter** dengan jumlah
  yang aktif.
- Yang bergulir adalah bidang isi, bukan jendela browser.

### Warna dan huruf

- Warna aksen adalah **Nila** (`#524fdd`), sama di tema terang dan gelap. Warna lain netral. Hijau hanya
  berarti berhasil.
- Font untuk teks, judul, dan angka adalah **Inter**.
- Tema awal mengikuti perangkat.

### Label

- Peristiwa ditulis sebagai judul, lalu nama dan waktu. Aturannya ada di
  [Label ringkas](../design/ui-writing.md#label-ringkas).
- Aksi di menu ditulis sebagai kata kerja dan objeknya. Aturannya ada di
  [Label menu](../design/ui-messages.md#label-menu).

## Konsekuensi

- API baru: `GET /search` dan `POST /reviews/{id}/decision/undo`. Migrasi `000095` dan `000096` menambah sinyal
  pembaruan langsung ([0041](0041-pembaruan-langsung-lewat-sse.md)). Migrasi `000094` mengizinkan
  review yang baru diputuskan kembali menunggu. Keadaan tugas sebelum keputusan diambil dari audit keputusan itu.
- API tetap memeriksa izin untuk setiap halaman, hasil pencarian, dan pembatalan. Menyembunyikan menu bukan
  otorisasi.
- Pilihan buka-tutup bilah samping, urutan proyek, dan tampilan Tugas terakhir disimpan di browser. Isinya
  tidak memuat data pekerjaan.
- Alamat halaman lama tetap berlaku. Kartu, baris, dan notifikasi lama membuka tempat yang sama.
- Halaman baru memakai `PageFrame`, dan halaman berisi daftar yang dibaca berurutan memakai `ListReader`.

## Alternatif yang ditolak

- **Rail dengan panel per ruang**: menu yang sama berada di tempat berbeda menurut halaman.
- **Tugas di samping daftarnya**: detail tugas butuh lebar penuh untuk deskripsi, komentar, dan properti.
- **Grup Lainnya di menu**: menyembunyikan halaman yang dipakai setiap minggu.
- **Konfirmasi sebelum setiap keputusan lewat papan**: **Urungkan** cukup dan tidak menghentikan pekerjaan.
