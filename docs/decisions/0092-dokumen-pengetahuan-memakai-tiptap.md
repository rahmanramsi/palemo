# 0092. Dokumen Pengetahuan memakai Tiptap

Status: Diterima (2026-12-31). Diterapkan di kode, dengan migrasi `000099`, yang mengosongkan isi dokumen
lama ([rincian](../how-to/object-storage.md#dokumen-lama-dikosongkan-oleh-000099)), dan `000100` untuk sinyalnya.

Mengganti [0064](0064-canvas-editor-menggantikan-wordcraft.md) seluruhnya, dan bagian
[0036](0036-dokumen-knowledge-langsung-di-editor.md) tentang struktur baca dari server. Memperluas
[0041](0041-pembaruan-langsung-lewat-sse.md) dengan sinyal Pengetahuan. Susunan layarnya ada di
[0093](0093-pengetahuan-tabel-dan-dokumen-di-shell.md). Komentar pembaca dan versi saat penulis berganti ada di
[0094](0094-komentar-pembaca-dan-versi-saat-penulis-berganti.md).

## Konteks

- canvas-editor menggambar dokumen di `<canvas>`. Pembaca layar, pencarian browser, dan tampilan ponsel
  membutuhkan salinan teks kedua yang dibuat server.
- Kode editornya ada di repo privat. Pemasangan, build image, dan penyajiannya membutuhkan token dan
  penanganan khusus, dan orang tanpa akses tidak bisa menjalankan editor dokumen.
- Dokumen Pengetahuan adalah SOP dan panduan yang dibaca di layar. Tata letak kertas jarang dibutuhkan.
- Teks panjang tugas dan proyek sudah memakai Tiptap ([0085](0085-satu-editor-teks.md)).

## Keputusan

### Editor

- Dokumen Pengetahuan memakai Tiptap 3, dengan komponen editor yang sama dengan tugas bila ada.
- Halamannya menyambung dan mengikuti tema. Kertas, margin, header, footer, nomor halaman, pemisah
  halaman, jenis dan ukuran huruf, jumlah kata, dan zoom tidak ada.
- Editor yang sama dipakai untuk membaca dan mengubah. `reading` dan `extraction_status` dihapus dari API.
- Editor dimuat lazy.

### Format isi

- Isi disimpan sebagai JSON terstruktur `{"schema": 1, "doc": …}` di object storage. HTML tidak pernah
  disimpan atau dirender.
- Server memeriksa daftar node, mark, atribut, dan susunan induk-anak secara ketat. Yang tidak dikenal
  ditolak, bukan dibuang. Batasnya ada di
  [Dokumen Pengetahuan](../how-to/document-editor.md#batas-dokumen).
- Tautan hanya `http`, `https`, `mailto`, atau alamat di dalam aplikasi. Gambar hanya boleh menunjuk
  gambar milik dokumen itu.
- Teks pencarian, ekspor DOCX, dan mode baca dibuat dari JSON itu.
- Tabel hanya di tingkat teratas dokumen, tidak di dalam sel, daftar, atau kutipan.

### Komentar

- Komentar ditandai dengan id di teksnya, sehingga ikut berpindah saat teks diubah atau blok dipindah, dan
  kembali saat versi dipulihkan.
- Sebelum dikirim, tandanya hanya tampilan. Tandanya disimpan ke dokumen lebih dulu, baru komentarnya dibuat.
- Komentar yang teksnya sudah dihapus tetap ada dengan label **Teks dihapus**.

### Perubahan dokumen terbit

- Perubahan pada dokumen terbit terlihat pembaca begitu tersimpan, tanpa terbit ulang.
- Trigger database mengirim `knowledge.changed` dan `knowledge.comments` lewat stream yang sama dengan tugas.
  Event-nya hanya memuat id, dan hanya dikirim ke orang yang boleh membaca dokumen itu.
- Halaman yang terbuka menerapkan bagian yang berubah di tempat, tanpa memindahkan posisi baca.
- Ini bukan penyuntingan serentak. Dua orang yang mengubah dokumen yang sama tetap memakai `If-Match`; yang
  tersimpan belakangan memilih versinya sendiri atau versi terbaru. Memilih versinya sendiri lebih dulu menjadikan
  isi di server sebagai versi, sehingga tulisan orang lain tetap ada di **Riwayat versi**.

### Word

- DOCX hanya untuk impor dan ekspor. File asli yang diimpor tetap disimpan.
- Bagian yang tidak bisa dibawa dicatat di `conversion.losses` dan ditampilkan setelah impor.
- Baris pertama yang sama dengan judul dokumen tidak ikut diimpor, bila baris itu paragraf atau judul berisi teks saja.
  Spasi dirapikan, dan huruf besar tidak dibedakan.
- Catatan kaki menjadi angka kecil dan daftar di akhir dokumen.

### Dokumen lama

- Dokumen berformat canvas tidak dikonversi, karena aplikasi belum dipakai di production. Isinya dikosongkan
  oleh migrasi, sehingga tidak ada dokumen lama yang terbuka sebagai halaman rusak.

## Konsekuensi

- Pembaca layar, cari di browser, pilih teks, dan ponsel memakai isi yang sama dengan layar desktop.
- Build dan image tidak lagi membutuhkan token atau repo lain.
- Hasil ekspor tidak meniru tata letak file Word asalnya.
- Setiap node atau mark baru harus ditambahkan di web, validasi server, teks pencarian, impor, dan ekspor.
  Fixture di `apps/api/internal/richdoc/testdata` dipakai oleh tes keduanya.
- Dokumen yang sangat panjang menjadi banyak elemen DOM. Ukur mengetik, waktu buka, dan memori dengan dokumen
  100 halaman bila editor atau komentarnya berubah.

## Alternatif yang ditolak

- **Mempertahankan canvas-editor**: tata letak kertas tidak sebanding dengan salinan teks kedua dan repo privat.
- **Menyimpan Markdown**: komentar berjangkar, sel gabungan, dan warna tidak bisa disimpan utuh.
- **Menyimpan HTML**: setiap tempat yang menampilkannya harus membersihkannya.
- **Penyuntingan serentak (CRDT)**: butuh layanan dan penyimpanan tambahan, sedangkan satu dokumen jarang diubah
  dua orang bersamaan.
