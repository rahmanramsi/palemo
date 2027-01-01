# 0061. Informasi tampil hanya bila berguna

Status: Diterima (2026-12-23), diganti sebagian oleh
[0063](0063-susunan-detail-task.md). Diterapkan di kode.

Mengganti sebagian [0051](0051-blok-work-dan-kotak-masuk.md): baris Kotak masuk di panel Work tidak lagi
menampilkan waktu.

## Konteks

Banyak halaman menampilkan nilai kosong, nilai bawaan, dan keterangan yang diulang di layar yang sama.
Pengguna jadi sulit melihat hal yang ingin ia ketahui atau kerjakan.

## Keputusan

- Nilai kosong, nol, bawaan, atau normal tidak ditampilkan, kecuali di situlah nilainya diatur.
- Keterangan yang sudah terlihat di layar yang sama tidak diulang.
- Hal berikut selalu tampil: risiko, tenggat dan keterlambatan, review wajib, kunci dan alasannya, galat,
  PIC, divisi aktif, nama aksesibel, dan bukti audit.
- Yang juga tidak ditampilkan:
  - waktu di baris Kotak masuk pada panel Work;
  - "Aktif" dan "Tanpa peran organisasi" di halaman Pengguna;
  - nama pengisi realisasi bila ia PIC KPI itu;
  - jumlah "sesuai rencana" di kartu Kinerja;
  - **Salin ID** di menu ⋯ dan baris ID di bagian **Info** pada semua halaman detail. Menu atau **Info**
    yang jadi kosong tidak tampil. **Salin ID entitas** dan filter ID di Log audit tetap ada, begitu juga
    nomor tugas.
- Papan Tugas, halaman Kotak masuk, Log audit, dan halaman Pengaturan pribadi tidak berubah.
  Organisasi › Pengaturan mengikuti keputusan ini.

## Konsekuensi

- Halaman baru mengikuti aturan yang sama: informasi harus menjawab pertanyaan pengguna di halaman itu
  atau dibutuhkan untuk bertindak.
- Siapa yang mengisi realisasi tetap bisa dilihat di Aktivitas.

## Penerapan di Detail task

Butir berikut sudah ada di kode, di Detail task.

| Informasi | Yang tampil sekarang |
|---|---|
| Review tidak wajib | Tidak ditampilkan. **Wajib** selalu tampil. Setelannya di menu ⋯ ([0060](0060-ubah-task-langsung-dan-review-di-detail-task.md)). |
| **Tugas lepas** | Tidak ditampilkan, juga di Antrean review, Task terlambat, dan daftar task seseorang di Beban kerja. |
| Kata KPI atau Proyek sebelum nama induk | Hanya ikon; katanya untuk pembaca layar. Berlaku di setiap tempat yang memakai `TaskParent`. |
| Judul **Sub-tugas** | Muncul setelah ada sub-tugas. Sebelumnya hanya **Tambah sub-tugas**. |
| Bar progres sub-tugas | Dihapus. Teks "1 dari 2 selesai" tetap. |
| **Tidak ada komentar** | Hanya bagi yang tidak boleh berkomentar. |
| Angka pengikut | Hanya di nama aksesibel tombol **Pengikut**. |
| Bantuan sumber reviewer (**?**) | Tidak ditampilkan bila sumbernya supervisor divisi, yaitu bawaan. |
| Deskripsi kosong | Bagian disembunyikan bagi yang tidak bisa mengubah. Yang bisa mengubah melihat **Tambah deskripsi**. |
| Pengajuan yang sedang berjalan di **Riwayat review** | Hanya catatan pengaju, antrean bersama manager atau admin, dan alasan tidak bisa memutuskan. Putaran yang sudah diputuskan tetap lengkap. |

Tanggal mulai dan **Bagian dari** (sejak [0111](0111-form-buat-tugas-menyebut-kpi.md): **KPI atau proyek**) yang kosong juga disembunyikan bagi yang tidak bisa mengubahnya.
**Tanpa PIC** dan tenggat selalu tampil, juga bila kosong.
