# 0088. Ruang Strategi

Status: Diterima (2026-12-31). Diterapkan di kode.

Mengganti sebagian:

| ADR | Bagian yang diganti |
|---|---|
| [0057](0057-peta-tujuan-divisi.md) | Arah peta dari kiri ke kanan, letaknya sebagai tampilan halaman Divisi, dan cara menggesernya |
| [0065](0065-halaman-divisi-berpusat-pada-misi.md) | Halaman **Divisi** dengan daftar misi, tab **Objective**, **KPI**, dan **Anggota**, dan isi menu ⋯ |
| [0066](0066-kpi-saya-sebagai-lembar-isian.md) | Hanya letaknya: **KPI saya** menjadi tab di **Tujuan**. Lembar isiannya tetap |
| [0070](0070-satu-susunan-untuk-semua-halaman.md) | Hanya halaman divisi: **Objective**, **KPI**, **Peta**, dan **Anggota** sebagai pilihan halaman yang sama |
| [0081](0081-bilah-samping-daftar-dan-pembaca.md) | Daftar dan pembaca untuk KPI saya, KPI satu objective, serta misi dan objective. Sheet untuk KPI, objective, dan orang |

Rumus nilai, bobot, bukti, penguncian, tahun yang dibawa antarhalaman, dan hak akses tidak berubah.

## Konteks

Objective dan KPI terbagi di halaman Divisi, tab KPI, Peta, dan KPI saya. Untuk membandingkan divisi, manager membuka
divisi satu per satu. Misi, objective, dan KPI adalah satu susunan, tetapi tidak ada halaman yang menampilkan ketiganya
dalam satu tabel.

## Keputusan

### Menu

| Menu | Isi | Staff | Supervisor | Manager dan admin |
|---|---|---|---|---|
| **Tujuan** | Tab **Peta**, **Tujuan divisi**, **KPI saya** | Ya | Ya | Ya |
| **Kinerja** | Nilai per divisi | | Ya | Ya |
| **Beban kerja** | Tugas terbuka per orang | | Ya | Ya |
| **Anggota** | Anggota divisi | Ya | Ya | Ya |

- **Tujuan** membuka tab terakhir. Pertama kali, tab itu **KPI saya** bila ada realisasi yang perlu diisi, selain itu
  **Tujuan divisi**.
- Jumlah realisasi yang perlu diisi tampil di menu **Tujuan** dan di tab **KPI saya**.
- **KPI saya** hanya ada bagi user yang bekerja di divisi aktif.

### Tujuan divisi

- Satu tabel pohon berisi misi, objective, dan KPI dengan kolom **Capaian**, **Bobot**, **Realisasi dan target**, dan
  **PIC**.
- Manager dan admin melihat semua divisi di tabel yang sama dan bisa memilih satu divisi.
- Tabel bisa dikelompokkan menurut misi, PIC, atau tanpa kelompok, diurutkan, dan difilter ke KPI yang perlu
  realisasi, terlambat, atau tanpa PIC. Hanya pilihan user yang diingat, bukan yang berasal dari tautan.
- **Tambah** membuat misi atau objective. KPI dan bobot ditambah dari objective.
- Menu ⋯ memuat **Tentang divisi**, **Ubah visi dan misi**, aktivitas, laporan kinerja, impor, ekspor, dan
  **Daftar divisi**, sesuai hak.

### Peta

- Peta tersusun dari atas ke bawah: visi, misi, objective, lalu KPI, untuk satu divisi.
- Peta digeser dengan seret atau roda, dan diperbesar dengan tombol, cubitan, atau papan ketik. Ada tombol untuk
  memuat seluruh peta dan peta kecil. Tampilan awal menjaga kartu tidak tertutup kontrol; bila tidak ada tempat, peta
  kecil awalnya tersembunyi.
- Cabang yang terbuka ada di alamat, sehingga bisa dibagikan.

### Panel samping dan halaman penuh

- Baris atau kartu membuka panel di samping tanpa meninggalkan halaman. Di ponsel panel memenuhi layar.
- Panel dipakai untuk misi, objective, KPI, divisi, dan orang. Dari satu panel bisa dibuka panel berikutnya, dengan
  tombol kembali di dalamnya. **Esc** menutup panel.
- Isi panel ada di alamat. Membuka panel hanya menambah satu langkah riwayat browser.
- **Buka halaman** membuka halaman penuhnya. Objective dan KPI punya halaman sendiri.

### Alamat

| Alamat | Halaman |
|---|---|
| `/goals` | Tab Tujuan terakhir |
| `/division` | Tujuan divisi |
| `/division/map` | Peta |
| `/my-kpis` | KPI saya |
| `/division/members` | Anggota |
| `/divisions` | Daftar divisi, untuk manager dan admin |

`/division?view=map` dialihkan ke `/division/map`, dan `/division/kpis` ke `/division?group=kpi`.

### Yang tidak ada

Tidak ada penilaian "sesuai rencana" atau "berisiko", tujuan tingkat perusahaan, sumber realisasi manual, dan komentar
pada tujuan. Penanda yang ada tetap mengikuti [0071](0071-tanpa-tanda-berisiko.md) dan
[0068](0068-tanpa-sumber-manual-pada-kpi.md).

## Konsekuensi

- `GET /goals/tree` membaca pohon untuk tabel dan peta dalam satu permintaan. Batasnya 500 objective dan 1.000 KPI per
  jawaban. Divisi yang tidak muat hanya membawa jumlahnya, dan dibaca saat dibuka. Deskripsi objective tidak ikut;
  deskripsi dibaca dari `GET /objectives/{objective_id}`.
- Tanpa `division_id`, hanya manager dan admin yang boleh membaca pohon. User lain mendapat 403.
- Capaian misi dan divisi di pohon adalah rata-rata capaian objective, bukan nilai akhir. Nilai akhir tetap di
  **Kinerja** dan **Rincian nilai**.
- React Flow tidak dipakai lagi.
- Daftar dan pembaca dari 0081 tetap dipakai di Notifikasi dan Pengetahuan.

## Alternatif yang ditolak

- **Peta semua divisi**: terlalu lebar untuk dibaca. Perbandingan antardivisi ada di tabel.
- **Satu permintaan per divisi**: jumlah permintaan bertambah bersama jumlah divisi.
- **Halaman penuh untuk setiap klik**: posisi di tabel hilang saat memeriksa beberapa KPI.
- **KPI saya sebagai menu sendiri**: KPI seseorang terpisah dari objective yang dituju.
