# 0091. Berkas yang ditempel menjadi lampiran tugas

Status: Diterima (2026-12-31). Diterapkan di kode.

Memperluas:

| ADR | Yang diperluas |
|---|---|
| [0044](0044-lampiran-task-dan-layanan-berkas.md) | Cara menambah lampiran, dari tombol dan bidang **Lampiran** ke tempel dan jatuhkan di isian teks tugas |
| [0085](0085-satu-editor-teks.md) | Yang diterima editor, dari teks saja ke teks dan berkas |

## Konteks

Tangkapan layar biasanya ditempel saat menulis komentar. Sebelumnya gambar yang ditempel diabaikan, sehingga orang
harus menyimpannya sebagai berkas lalu mengunggahnya dari bagian **Lampiran**.

## Keputusan

- Berkas yang ditempel atau dijatuhkan ke komentar atau deskripsi tugas menjadi lampiran tugas itu.
- Semua jenis berkas yang diterima **Lampiran** boleh ditempel, bukan hanya gambar.
- Jenis, ukuran, jumlah, izin, dan pesan gagalnya sama dengan unggahan biasa.
- Teks yang sedang ditulis tidak berubah. Gambar tidak ditampilkan di dalam teks.
- Isian tanpa lampiran, yaitu dialog **Buat tugas** dan deskripsi proyek, mengabaikan berkas.

## Konsekuensi

- API dan penyimpanan tidak berubah. Setiap berkas tetap diperiksa server seperti unggahan lain.
- Meninggalkan halaman selama unggahan berjalan meminta konfirmasi lebih dulu.
- Lampiran tersimpan segera, meskipun komentarnya tidak jadi dikirim. Lampiran itu bisa dihapus dari bagian
  **Lampiran**.

## Alternatif yang ditolak

- **Gambar di dalam teks**: butuh format teks baru, dan akses berkas harus diperiksa di setiap tempat teks itu tampil.
- **Menahan unggahan sampai komentar dikirim**: berkas hilang bila halaman ditutup, dan gagalnya baru terlihat di akhir.
- **Hanya gambar**: dokumen yang dijatuhkan akan diabaikan tanpa alasan yang terlihat.
