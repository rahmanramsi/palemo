# 0093. Pengetahuan: daftar tabel dan dokumen di dalam aplikasi

Status: Diterima (2026-12-31). Diterapkan di kode.

Mengganti:

| ADR | Yang diganti |
|---|---|
| [0036](0036-dokumen-knowledge-langsung-di-editor.md) | Layar penuh di luar aplikasi, serta mode **Viewing** dan **Editing** |
| [0081](0081-bilah-samping-daftar-dan-pembaca.md) | Bidang baca untuk Pengetahuan. Notifikasi tetap memakainya |
| [0086](0086-rel-dan-ruang.md) | Jenis dokumen dan **Ada komentar terbuka** di panel Pengetahuan |

Yang tetap dari 0036: satu layar per dokumen, `/knowledge/$id/edit` dialihkan, dan API adalah batas izin.

## Konteks

Membuka satu dokumen melewati tiga keadaan: bidang baca di samping daftar, layar penuh dalam mode baca, lalu
**Ubah**. Bidang baca menampilkan dokumen yang sama dengan rupa lain, dan layar penuh menghilangkan navigasi.

## Keputusan

### Daftar

- Daftar adalah tabel selebar halaman: nama, jenis, diperbarui oleh, diperbarui, dan akses. Semua kolomnya kecuali
  akses bisa diurutkan, dan pengurutannya dilakukan server.
- Klik judul membuka dokumen. Tidak ada bidang baca, **Buka**, atau **Ubah** di daftar.
- Panel Pengetahuan memuat **Terakhir dibuka** dan **Disematkan**. Jenis dan komentar terbuka ada di **Filter**.
- Urutan **Terakhir dibuka** tidak berubah saat dokumen yang sudah tampil di sana dibuka.

### Dokumen

- Dokumen terbuka di dalam aplikasi, dengan navigasi tetap terlihat.
- Orang yang boleh mengubah langsung mengetik, juga pada dokumen terbit. Pembaca melihat halaman yang sama tanpa
  alat.
- Alat ada di satu baris. Menu **+** dan `/` menyisipkan blok.
- **Tampilan lebar** diatur per dokumen di menu ⋯ dan hanya diingat di browser itu.
- **Dokumen baru** membuka draf privat dengan kursor di judul. **SOP**, **Panduan**, dan **Impor file Word** ada di
  halaman yang masih kosong.
- Di ponsel dokumen terbuka untuk dibaca, lalu **Ubah**. Draf kosong langsung bisa diketik.

### Komentar

- Komentar tampil di margin, sejajar dengan teksnya, tanpa menggeser teks.
- Bila ruangnya kurang dari 1080 px, tampilan lebar menyala, atau panel lain terbuka, komentar ada di panel.

### Dari dokumen ke tugas

- **Buat tugas** pada teks terpilih membuka dialog **Buat tugas** dengan judul terisi. Tugasnya tidak tertaut ke
  dokumen ([0058](0058-dua-belas-pemangkasan-fitur.md#tautan-knowledge)).

## Konsekuensi

- Ketikan pada dokumen terbit langsung terlihat pembaca, tanpa langkah **Ubah** yang disengaja di desktop.
  Riwayat versi dan urungkan menjadi cara kembali.
- Draf ditandai badge **Draf** di bar atas. Watermark tidak ada.

## Alternatif yang ditolak

- **Mode Viewing dan Editing di desktop**: satu klik tambahan setiap kali memperbaiki dokumen.
- **Terbit ulang untuk setiap perubahan**: orang lupa menerbitkan, dan pembaca memakai SOP lama.
- **Bidang baca di samping daftar**: dokumen tampil sempit, lalu dibuka lagi di layar lain.
