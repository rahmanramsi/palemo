# 0086. Rel dengan tiga ruang

Status: Diterima (2026-12-31), diganti sebagian oleh
[0093](0093-pengetahuan-tabel-dan-dokumen-di-shell.md) (isi panel Pengetahuan). Diterapkan di kode (migrasi `000098`).

Mengganti sebagian:

| ADR | Bagian yang diganti |
|---|---|
| [0081](0081-bilah-samping-daftar-dan-pembaca.md) | **Satu bilah samping**: satu daftar menu di semua halaman, tabel menu per role, submenu **Organisasi**, bentuk ciut berupa ikon, dan perilaku tablet. **Cari**, notifikasi, **Disematkan**, **Proyek**, **Ctrl+B** / **⌘B**, dan aturan aksi tanpa efek samping tetap |
| [0076](0076-organisasi-di-urutan-pertama.md) | Menu **Organisasi** di urutan pertama. Menu itu tidak ada lagi |
| [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md) | Yang bisa disematkan hanya tugas dan proyek |

Letak halaman Tujuan, Kinerja, Beban kerja, dan Anggota diatur di
[0088](0088-ruang-strategi.md). Halaman admin diatur di [0087](0087-konsol-admin.md).

## Konteks

Satu bilah samping memuat semua menu, sematan, dan proyek sekaligus. Bagi manager, menu kerja harian, pengukuran
kinerja, dan pengaturan organisasi bercampur dalam satu daftar panjang. Halaman yang dibuka terakhir di satu jenis
pekerjaan hilang saat berpindah ke jenis lain.

## Keputusan

### Rel dan panel

- Rel selebar 56 px berisi Palemo, tiga ruang, lalu lonceng dan akun di bawah. Isinya hanya ikon, tanpa label;
  nama ruang ada di tooltip dan nama aksesibel.
- Panel di sebelahnya hanya berisi menu ruang yang aktif. Di atasnya ada pemilih divisi, tombol buka-tutup, dan
  **Cari**.

| Ruang | Isi panel |
|---|---|
| **Kerja** | **Tugas** dengan **Semua tugas**, **Ditugaskan ke saya**, dan **Diikuti**; **Antrean review**; **Disematkan** (tugas dan proyek); **Proyek** |
| **Strategi** | **Tujuan**, **Kinerja**, **Beban kerja**, **Anggota** |
| **Pengetahuan** | **Semua dokumen** dan filter dokumen; **Disematkan** (dokumen) |

- Menu tampil sesuai hak. Ruang tanpa menu yang boleh dibuka tidak tampil.
- Ruang diberi titik bila ada yang menunggu di dalamnya. Angkanya hanya ada di menu.
- **Notifikasi** dan **Pengaturan saya** tidak mengganti ruang yang aktif.

### Ruang mengingat halaman terakhir

- Klik ruang membuka halaman terakhirnya di divisi itu, termasuk filternya.
- Formulir dan dialog yang sedang terbuka tidak ikut diingat. Di ponsel panel samping juga tidak, karena di
  sana panel memenuhi layar dan menutupi menu.
- Halaman yang tidak ada lagi atau tidak boleh dibuka diganti halaman utama ruang, tanpa pesan galat.
- Browser hanya menyimpan alamat, ruang terakhir, dan tab Tujuan terakhir, per organisasi dan user. Semuanya
  dihapus saat keluar.

### Buka dan tutup panel

- Klik ruang yang aktif, tombol di panel, atau **Ctrl+B** / **⌘B** menutup dan membuka panel.
- Saat panel tertutup, menyorot ruang menampilkan menunya sebagai panel melayang.
- Pilihannya diingat per perangkat.

### Layar di bawah 1024 px

- Rel dan panel berada di satu lembar yang terbuka dari kiri lewat **Buka navigasi**.
- Berpindah ruang tidak menutup lembar. Memilih halaman menutupnya.
- Tombol Kembali menutup lembar lebih dulu.

### Dokumen bisa disematkan

- Dokumen yang boleh dibaca bisa disematkan, termasuk yang dibagikan dari divisi lain. Sematannya milik divisi
  yang aktif.
- Aturannya sama dengan sematan lain: pribadi, akses diperiksa setiap kali dibaca, dan paling banyak 100 per divisi
  untuk semua jenis.

### Halaman pertama

| Role | Halaman pertama |
|---|---|
| Staff, supervisor | **Tugas** |
| Manager | **Kinerja** |
| Admin anggota divisi aktif | **Kinerja** |
| Admin tanpa divisi | **Pengguna** di konsol admin |

## Konsekuensi

- `PinItemType` mendapat nilai `knowledge`. Migrasi `000098` hanya melonggarkan jenis item yang
  diterima `work_pins`; tabel dan urutannya sama.
- Menu dan ruang bukan otorisasi. API tetap memeriksa hak di setiap permintaan.
- Halaman baru di aplikasi harus dimiliki tepat satu ruang.
- Alamat halaman yang tidak berpindah tetap sama. Yang berpindah dialihkan, lihat 0087 dan 0088.

## Alternatif yang ditolak

- **Satu bilah samping untuk semua menu**: daftar menjadi panjang, dan jenis pekerjaan tidak terlihat bedanya.
- **Angka di rel**: tiga angka selalu terlihat, padahal hanya penting saat membuka ruangnya.
- **Halaman terakhir disimpan di server**: berlaku lintas perangkat, tetapi menyimpan jejak buka halaman yang tidak
  dibutuhkan.
- **Organisasi sebagai ruang keempat**: hanya dipakai admin, sehingga rel role lain tidak sama.
