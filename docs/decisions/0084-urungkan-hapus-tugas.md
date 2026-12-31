# 0084. Hapus tugas bisa diurungkan

Status: Diterima (2026-12-31). Diterapkan di kode.

Menambah [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md) (perubahan tugas yang punya **Urungkan**) dan
[0081](0081-bilah-samping-daftar-dan-pembaca.md) (persetujuan review yang langsung berjalan).

## Konteks

Hapus tugas meminta konfirmasi karena tidak bisa dibatalkan. Konfirmasi yang sering muncul disetujui tanpa dibaca,
dan sesudahnya kesalahan tetap tidak bisa diperbaiki. Datanya sendiri masih ada: hapus tugas hanya menandai baris,
dan berkas lampirannya baru dibersihkan 24 jam kemudian.

Persetujuan review punya masalah yang sama. **E** dan seret di papan langsung berjalan dengan **Urungkan**,
tetapi tombol **Setujui tugas** masih meminta konfirmasi.

## Keputusan

### Hapus tugas

- **Hapus tugas** langsung berjalan tanpa dialog. Toast **Tugas dihapus** menawarkan **Urungkan** selama 10 detik,
  dan berhenti menghitung saat di-hover atau difokus.
- Toast menyebut nomor dan judul tugas. Enam toast bisa tampil sekaligus. Toast **Urungkan** lain milik tugas itu
  ditutup, karena tidak bisa berhasil lagi.
- Setelah tugas dihapus, halaman kembali ke tempat tugas itu dibuka. **Urungkan** memulihkan tugas tanpa memindahkan
  halaman.
- Hapus objective, KPI, dan dokumen tetap memakai dialog, karena tidak bisa dipulihkan.

### Pemulihan

- `POST /tasks/{id}/restore` dengan `Idempotency-Key` memulihkan tugas. Server menerimanya paling lama 60 detik
  setelah penghapusan, hanya dari orang yang menghapus, selama ia masih boleh menghapus tugas itu dan tugasnya belum
  berubah.
- Jendela server lebih panjang daripada toast karena toast bisa ditahan dan permintaan yang gagal bisa dicoba lagi.
- Pemulihan ditolak bila tugas induk, proyek, atau KPI-nya sudah dihapus (`409 task_parent_deleted`), atau bila
  proyeknya sudah ditutup. Toast menyebut alasannya.
- Penghapusan dan pemulihan dicatat di audit sebagai `task.delete` dan `task.restore`.

| Bagian | Setelah dipulihkan |
|---|---|
| Kolom, urutan, komentar, review, label, PIC, reviewer, pengikut, lampiran | Seperti sebelum dihapus |
| Sematan | Kembali di tempat yang sama |
| Sub-tugas | Terhubung lagi bila dilepas oleh penghapusan itu dan belum dipindahkan sejak itu |
| Notifikasi | Tampil lagi. Yang seharusnya dikirim selama tugas terhapus tidak dikirim |
| Timer | Tetap berhenti |

### Setujui tugas

- Tombol **Setujui tugas** langsung menyetujui, sama seperti **E** dan seret di papan, dengan **Urungkan**.
- **Tolak tugas** tetap meminta konfirmasi. **Minta revisi** tetap membutuhkan catatan.

## Konsekuensi

- Tidak ada migrasi.
- Sematan milik tugas yang dihapus baru dibersihkan setelah 2 menit. Selama itu sematan disembunyikan, tetapi
  masih dihitung dalam batas jumlah sematan.
- Orang lain yang sedang membuka tugas itu melihat **Tugas sudah dihapus**. Tanda itu hilang setelah tugas dipulihkan,
  dan teks yang sedang ditulis tidak hilang.
- Setelah 60 detik, tugas tidak bisa dipulihkan lewat aplikasi.

## Alternatif yang ditolak

- **Tempat sampah**: butuh halaman, aturan retensi, dan izin sendiri. Urungkan sudah menutup salah klik.
- **Menunda penghapusan sampai toast hilang**: tugas tetap ada bila tab ditutup sebelum toast selesai, dan orang
  lain masih melihatnya.
- **Orang lain boleh memulihkan**: membatalkan keputusan orang yang menghapus tanpa sepengetahuannya.
