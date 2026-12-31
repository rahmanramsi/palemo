# 0065. Halaman Divisi berpusat pada misi

Status: Diterima (2026-12-24), diganti sebagian oleh
[0070](0070-satu-susunan-untuk-semua-halaman.md), [0071](0071-tanpa-tanda-berisiko.md),
[0081](0081-bilah-samping-daftar-dan-pembaca.md), dan [0088](0088-ruang-strategi.md). Diterapkan di kode 2026-12-24.

Bagian yang diganti 0081: misi dan objective memakai daftar dan pembaca, dan **Tentang divisi** dibuka dari ⋯ di
semua lebar layar.

Bagian yang diganti 0088: halaman **Divisi**, daftar misinya, dan tab **Objective**, **KPI**, dan **Anggota**.
**Tujuan divisi** dan menu **Anggota** menggantikannya.

Mengganti sebagian [0058](0058-dua-belas-pemangkasan-fitur.md): C11 (dialog gabungan visi dan misi) dan
urutan misi. Peta di [0057](0057-peta-tujuan-divisi.md) tidak berubah.

## Konteks

Dengan **Tentang divisi** terbuka, daftar misi baru mulai 733 px dari atas layar dan setiap misi tertulis
dua kali. Divisi tanpa objective menampilkan 24 tombol dan tautan, tetapi misi kosong tidak punya tombol
untuk mengisinya. Misi hanya bisa diubah satu per satu.

## Keputusan

- Halaman Divisi yang ada diganti tampilannya; alamat, menu, dan datanya tetap.
- **Bar atas** berisi nama divisi, pilihan tahun, dan satu menu **⋯** (Aktivitas, prefix nomor tugas, impor,
  ekspor). Di bawahnya tab **Objective**, **KPI**, **Anggota**, dan **Tim** dengan jumlahnya. Berlaku di
  semua tab.
- **Tentang divisi** dihapus. **Visi** dan **Supervisor** ada di panel kanan yang bisa ditutup; di ponsel di
  **⋯ › Tentang divisi**. Jumlah anggota, objective, tim, dan tanggal diperbarui tidak diulang di sana.
- **Tab Objective** adalah daftar misi. Setiap misi tampil sekali: nomor, teks, capaian, dan jumlah
  berisiko sejajar judul. Teks panjang paling banyak dua baris dan bisa dibuka penuh.
- **Objective bisa dibuka di tempat** lewat panah untuk melihat KPI-nya. Semua tertutup saat halaman
  dibuka. Klik nama tetap membuka halaman objective atau KPI.
- **Tambah objective** ada di setiap misi dengan misi terisi, **Tambah KPI** di setiap objective yang
  terbuka, dan **Tambah misi** di akhir daftar. Tombol **Buat objective** di toolbar dihapus. Semuanya hanya
  tampil bagi yang berhak.
- **Filter** misi dan risiko menjadi satu tombol. Filter dan pilihan Daftar/Peta tidak tampil bila divisi
  belum punya objective di tahun itu.
- **Ubah visi dan misi** membuka satu dialog berisi visi dan semua misi, disimpan sekali:
  - lebar 672 px di desktop, panel dari bawah di ponsel; judul dan tombol tetap terlihat;
  - bisa dibuka dari satu misi, dengan kursor di misi itu;
  - Enter membuat misi baru di bawahnya; menempel beberapa baris membuat satu misi per baris tanpa
    nomornya;
  - ✕ mencoret misi, bisa dikembalikan, dan mengarsipkannya saat **Simpan**. Jumlah objective misi itu
    ditampilkan;
  - **urutan misi bisa diubah dengan menggeser**; objective tetap di misinya;
  - tidak tersimpan otomatis; menutup dengan perubahan bertanya dulu.

- Istilahnya **Tambah objective** di daftar, dialog, dan Peta, bukan **Buat objective**.
- Visi dan misi tetap bisa diubah saat tahun lalu dibuka, karena tidak terikat tahun.

## Konsekuensi

- Dialog ini melewati batas 4 isian di [aturan form](../design/forms.md#penempatan-form). Ini
  pengecualian, karena semua isiannya sejenis.
- Dialog Ubah visi, Tambah misi, Ubah misi, dan Arsipkan misi yang terpisah dihapus.
