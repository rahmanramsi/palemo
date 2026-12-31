# 0094. Komentar pembaca dan versi saat penulis berganti

Status: Diterima (2026-12-31). Diterapkan di kode, dengan migrasi `000101`.

Memperluas bagian **Komentar** dan **Perubahan dokumen terbit** di
[0092](0092-dokumen-pengetahuan-memakai-tiptap.md).

## Konteks

- Versi hanya dibuat saat dokumen ditutup, setelah 30 menit tanpa aktivitas, atau lewat **Beri nama versi**. Bila
  orang lain menyimpan sebelum itu, tulisan terakhir orang sebelumnya tidak pernah masuk riwayat.
- Hanya orang yang boleh mengubah dokumen yang bisa berkomentar, padahal pertanyaan tentang SOP datang dari
  pembacanya.
- Tanda komentar ada di dalam isi dokumen. Pembaca yang menulis tanda berarti mengubah isi, menaikkan versi dokumen,
  dan membuat konflik bagi penulis yang sedang mengetik.
- Server menerima komentar untuk teks yang tidak ada di dokumen.

## Keputusan

### Versi saat penulis berganti

- Bila orang lain menyimpan, isi terakhir penulis sebelumnya menjadi versi dalam transaksi yang sama dengan
  penyimpanan itu. Keduanya tersimpan, atau tidak keduanya.
- Saat dua orang bergantian cepat, versi otomatis yang dibuat karena pergantian boleh digantikan oleh versi
  pergantian berikutnya. Syaratnya semua terpenuhi:
  - **seluruh isi versi lama masih ada di versi baru**: blok, urutan, format, dan atributnya sama, dan setiap
    paragraf hanya mendapat satu sisipan;
  - rangkaian pergantiannya belum 30 menit;
  - versi lama tidak bernama, bukan impor, dan tidak dirujuk oleh versi lain.
- Bila ada tulisan yang dihapus atau diganti, atau kedua isi tidak bisa dibandingkan, kedua versi disimpan. Jumlah
  versi tidak pernah dibatasi dengan membuang tulisan.
- Versi baru memakai nomor versi yang digantikan, sehingga nomor tidak meloncat. Audit mencatat id dan hash versi yang
  digantikan.
- Isi dibandingkan sebelum baris dikunci, lalu id-nya diperiksa lagi di dalam transaksi. Jumlah kueri per simpan tetap.

### Komentar pembaca

- Semua orang yang boleh membaca dokumen terbit boleh berkomentar dan membalas. Draf tetap hanya untuk penulisnya, dan
  dokumen di divisi yang diarsipkan tidak menerima komentar.

  | Tindakan | Yang boleh |
  |---|---|
  | Mengubah komentar | Penulis komentar |
  | Menghapus komentar | Penulis komentar, dan yang boleh mengubah dokumen |
  | Menyelesaikan atau membuka lagi | Pembuat utas, dan yang boleh mengubah dokumen |

- Pembaca tidak bisa menghapus utasnya bila orang lain sudah membalas, karena balasan orang lain ikut terhapus.
- Komentar pembaca menyimpan **petikan** di baris komentar: teksnya, sampai 64 karakter sebelum dan sesudahnya, dan
  urutan kemunculannya. Isi, versi, dan `ETag` dokumen tidak berubah.
- Server menolak petikan yang tidak ada di isi terbaru (`422 comment_passage_missing`). Tanpa petikan, tandanya harus
  sudah ada di isi, dan pengirimnya harus boleh mengubah dokumen.
- Layar menandai petikan di tempatnya tanpa menganggap dokumen berubah. Simpanan penulis berikutnya memuat tanda itu;
  server lalu mengosongkan petikannya. Sejak itu komentarnya mengikuti teks seperti komentar lain.
- Petikan dicari lagi dengan teks dan konteksnya. Bila teksnya masih ada tetapi konteksnya berubah, dipakai tempat
  dengan konteks paling mirip, minimal 8 karakter. Bila tidak ada, komentar tampil dengan label **Teks dihapus**.

## Konsekuensi

- Pencarian petikan ada di Go dan TypeScript dan harus sama persis. Keduanya diuji dengan
  `apps/api/internal/richdoc/testdata/passages.json`.
- Petikan paling panjang 1000 karakter. Pada pilihan yang lebih panjang, hanya 1000 karakter pertama yang ditandai.
- Dua orang yang saling menghapus tulisan menghasilkan satu versi per pergantian. Itu disengaja.
- `palemo_app` boleh menghapus baris `knowledge_document_versions` dan mengubah nomornya, karena versi pergantian bisa
  digantikan.

## Alternatif yang ditolak

- **Server menulis tanda pembaca ke isi**: menaikkan versi dokumen dan membuat konflik bagi penulis.
- **Batas satu versi per beberapa menit**: tulisan yang dihapus di antara dua versi hilang.
- **Versi di setiap pergantian tanpa penggabungan**: riwayat penuh saat dua orang mengetik bergantian.
