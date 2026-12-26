# 0056. Papan dan kartu

Status: Diterima, diganti sebagian oleh [0069](0069-halaman-awal-tanpa-dashboard.md)

Bagian yang diganti: tombol **KPI** di bar papan, dan susunan bar di ponsel.

Keputusan ini mengganti sebagian [0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md)
(letak "+ Add card" di bawah kolom), [0039](0039-filter-urutan-task-di-daftar-dan-papan.md) (tombol
**Ditolak** di toolbar papan di samping **Arsip**), dan [0040](0040-halaman-tugas-papan-tim.md)
(baris filter Tugas, pengingat **KPI yang perlu diperbarui** di atas papan, dan tombol **Buat task**).
Keputusan ini juga mengganti sebagian [0034](0034-papan-task-sebagai-tampilan-daftar-task.md): isi
kartu, dan tombol menu **Pindahkan ke…** di setiap kartu untuk keyboard dan sentuhan. Aturan seret,
urutan, sheet `?task=`, dan Ctrl/Cmd-klik dari 0038, 0040, dan
[0048](0048-papan-task-bebas-dan-review-tidak-menahan.md) tetap berlaku, kecuali sheet `?task=`: sejak
[0063](0063-susunan-detail-task.md#tambahan-pemilik-2026-12-23) kartu membuka halaman Detail task.

## Konteks

Halaman **Tugas** adalah papan tim ([0040](0040-halaman-tugas-papan-tim.md)). Di atas kolomnya ada
baris filter, pengingat KPI, dan tombol buat task. Kolom menyusut mengikuti lebar layar, dan waktu
relatif membuka popover tanggal-jam lengkap saat di-hover.

Ruang Work memberi Tugas panel di sebelah kiri dengan view bawaan
([0051](0051-blok-work-dan-kotak-masuk.md)), sehingga pilihan "siapa" pindah ke panel. Pemilik
produk menetapkan bentuk papan dan kartu setelah meninjau prototipe ruang Work. Tambahan prototipe
yang tidak berasal dari v2 atau dari keputusan pemilik dibuang.

## Keputusan

### Bar papan Tugas

- Papan Tugas punya satu bar di atas kolom, tanpa judul besar.
- Isi bar, berurutan:
  - pemilih view;
  - **Filter**, dengan **Tenggat** di dalamnya;
  - **Cari**;
  - tombol **KPI** berangka, hanya bila ada KPI yang perlu diperbarui;
  - menu ⋯ berisi **Tampilkan Ditolak**, **Arsip**, **Label**, dan **Berulang**;
  - tombol **Buat tugas**.
- Tombol **KPI** membuka **KPI saya**, bukan dialog isian realisasi.
- Label tombol buat adalah **Buat tugas**, sama dengan kata kerja tombol buat di halaman lain.

### Kolom

- Kolom papan lebar tetap dan tidak menyusut. Papan di-scroll ke samping bila kolom tidak muat.
- Papan mengisi tinggi layar. Setiap kolom di-scroll ke bawah sendiri-sendiri; header kolom tetap
  terlihat.
- Header kolom berisi judul, jumlah, dan tombol **+** untuk kartu cepat. Header kolom tidak punya
  menu ⋯.

### Kartu

- Kartu papan hanya menampilkan Nomor, Judul, PIC, Tenggat, Prioritas, dan Proyek/KPI. Progres
  sub-tugas ([0055](0055-sub-task-menggantikan-checklist.md)) tidak tampil di kartu.
- Penanda **Review requested** dan **Revision requested**
  ([0048](0048-papan-task-bebas-dan-review-tidak-menahan.md)), chip label, dan ikon lampiran tidak
  tampil di kartu. Semuanya tetap ada di Detail task.
- Kartu tidak punya tombol ⋯.
- Urutan kartu dalam kolom dan pindah kolom cukup dengan seret. Kartu tidak punya tombol menu
  **Pindahkan ke…** ([0034](0034-papan-task-sebagai-tampilan-daftar-task.md)) maupun aksi pindah urutan
  lewat menu. Status tetap bisa diubah di Detail task.
- Tanpa mouse, kartu tidak bisa diurutkan dalam kolom. Pemilik sudah diberi tahu hal ini dan tetap
  memilih "cukup seret". Ini penyimpangan dari WCAG 2.2 SC 2.5.7 yang diterima pemilik.
- Kartu yang di-hover disorot di papan Tugas. Papan proyek tidak menyorot kartu saat di-hover.

### Waktu relatif

- Waktu relatif tidak menampilkan tanggal-jam lengkap saat di-hover. Popover tanggal-jam di waktu
  relatif dihapus.

### Tugaskan

- **Tugaskan** pada task tanpa PIC membuka daftar orang. Memilih satu orang langsung memasang orang
  itu sebagai PIC, tanpa dialog perencanaan (tambahan prototipe #11).

## Konsekuensi

- Bentuk implementasi menurut rencana:
  - tombol **KPI** memakai `GET /kpis?pic_id=me&needs_checkin=true` yang sudah ada; papan tidak
    butuh endpoint baru;
  - **Tugaskan** memakai `PATCH` task yang sudah ada;
  - `RelativeTime` (`web/src/shared/display/relative-time.tsx`) menjadi teks biasa tanpa `Popover`,
    dan pemakainya tidak berubah;
  - produksi belum punya komponen hover card, jadi sorotan berupa gaya kartu, bukan kartu
    melayang;
  - setiap kolom tetap memuat 50 kartu per halaman, dan scroll ke samping tidak memicu render ulang
    kolom lain.
- Pedoman [Bahasa, tanggal, dan angka](../design/ui-writing.md#bahasa-tanggal-dan-angka) dan
  [Tenggat absolut, aktivitas lampau relatif](../design/ui-writing.md#tenggat-absolut-aktivitas-lampau-relatif)
  sudah disesuaikan: waktu relatif tidak lagi punya popover tanggal-jam.
- Tombol **Ditugaskan ke saya** dan filter **Divisi** di baris filter 0040 diganti view dan divisi
  aktif; keduanya dicatat di [0051](0051-blok-work-dan-kotak-masuk.md). Field lain di **Filter**
  tetap seperti 0040.
- Alternatif tanpa seret (WCAG 2.2 SC 2.5.7) untuk pindah kolom adalah ubah status di Detail task.
  Urutan kartu dalam kolom tidak punya alternatif tanpa seret; penyimpangan ini diputuskan pemilik.
- Kartu cepat di semua kolom, termasuk **Dalam review**, dicatat di
  [0053](0053-status-backlog-terhambat-dan-ditolak-gabungan.md).

## Alternatif yang ditolak

- **Menu ⋯ di header kolom** berisi **Tambah kartu** dan **Sembunyikan kolom**: dibuang pemilik.
  **Tambah kartu** sama dengan tombol **+**, dan kolom Ditolak cukup diatur lewat
  **Tampilkan Ditolak** di menu ⋯ bar.
- **Tombol KPI yang langsung membuka isian realisasi**: dibuang pemilik.
- **Ikuti dan Pengikut di menu ⋯ Detail task**, di samping baris pengikut yang sudah punya aksi yang
  sama: dibuang pemilik.
