# 0085. Satu editor untuk teks panjang tugas dan proyek

Status: Diterima (2026-12-31). Diterapkan di kode. Diperluas oleh
[0091](0091-berkas-tempel-jadi-lampiran.md).

Memperluas:

| ADR | Yang diperluas |
|---|---|
| [0063](0063-susunan-detail-task.md) | Editor Tiptap 3 dan pintasan Markdown, dari deskripsi tugas ke semua isian teks panjang tugas dan proyek |
| [0043](0043-komentar-follow-dan-mention-task.md) | Kolom input komentar menjadi editor berformat, dan `@` menyisipkan mention di dalamnya |
| [0042](0042-notifikasi-in-app.md) | Notifikasi review memuat potongan catatannya |

Yang tetap dari 0063: simpan otomatis, penanganan konflik, dan status simpan hanya milik deskripsi tugas. Callout dan
Toggle disimpan dengan cara yang sama.

Yang tetap dari 0043: token `@[user:<uuid>]`, batas 4.000 karakter dan 20 mention, pemeriksaan akses orang yang
disebut, draf di `sessionStorage`, dan riwayat komentar.

## Konteks

Deskripsi tugas diketik langsung dalam bentuk berformat, sedangkan komentar, deskripsi proyek, deskripsi di dialog
**Buat tugas**, dan catatan review memakai kotak teks biasa. Komentar dan deskripsi proyek menampilkan Markdown, jadi
penulisnya harus hafal tandanya. Catatan review menampilkan tanda itu apa adanya.

## Keputusan

### Satu editor, dua varian

- Semua isian itu memakai `MarkdownEditor` dari `src/shared/editor`. Tidak ada editor kedua.

| Varian | Dipakai di | Format |
|---|---|---|
| `full` | Deskripsi proyek, deskripsi di dialog **Buat tugas** | Sama dengan deskripsi tugas, termasuk menu `/`, checklist, Callout, dan Toggle |
| `compact` | Komentar, catatan pengajuan, dan catatan keputusan review | Tebal, miring, coret, kode, tautan, dan daftar. Mention hanya di komentar |

- Deskripsi tugas memakai kode editor yang sama dengan simpan otomatisnya sendiri.
- Dokumen Pengetahuan juga memakai Tiptap, dengan format isi sendiri
  ([0092](0092-dokumen-pengetahuan-memakai-tiptap.md)).

### Penyimpanan dan tampilan

- Isinya tetap Markdown dan ditampilkan dengan `SafeMarkdown` ([0027](0027-konten-user-lewat-safemarkdown.md)). Batas
  panjang di server tidak berubah.
- Kutipan dan daftar paling banyak 50 tingkat dalam satu baris. Server menolak yang lebih dalam. Teks lama yang
  melewatinya tampil sebagai teks biasa, sehingga satu teks tidak bisa membuat halaman gagal dibuka.
- Teks lama tetap terbaca dan bisa diubah tanpa kehilangan isi. Teks yang tidak bisa ditampilkan editor, misalnya
  tabel, dibuka sebagai teks Markdown.
- Catatan review ditampilkan berformat. Catatan yang berisi format di luar varian `compact` tetap tampil sebagai teks
  biasa. Pergantian baris tunggal dipertahankan.
- Isian wajib dinilai dari isi yang terlihat. Catatan yang hanya berisi tanda Markdown dianggap kosong,
  di web dan di server.

### Draf dan tempel

- Komentar yang sedang diubah meminta konfirmasi sebelum perubahannya dibuang.
- Draf komentar disimpan per user dan dihapus saat keluar.
- Daftar dari Word tetap menjadi daftar. Tabel yang ditempel menjadi satu baris teks per baris tabel, dengan ` | `
  di antara selnya.

### Memuat editor

- Satu klik pada deskripsi tugas membuka editornya. Ketikan selama editor dimuat tidak hilang.
- Editor dimuat lazy. Sampai siap, isian adalah kotak teks berukuran sama yang sudah bisa diketik. Teks, posisi
  kursor, dan fokus berpindah ke editor.
- Bila editor gagal dimuat, kotak teks itu tetap bisa dipakai.

### Potongan catatan di notifikasi

- Notifikasi review di lonceng dan halaman **Notifikasi** menampilkan satu baris catatan: catatan pengaju untuk
  **Review diminta**, dan catatan reviewer untuk keputusannya. Tanpa catatan, barisnya tidak ada.
- Potongannya teks polos tanpa tanda Markdown, paling banyak 200 karakter (`note_excerpt`).
- Server membacanya dari review saat daftar dimuat, hanya untuk tugas yang masih boleh dibaca penerima. Potongan itu
  tidak disimpan di notifikasi, audit, atau log. Setelah keputusan diurungkan, catatannya tidak tampil lagi.

## Konsekuensi

- Komentar baru tidak bisa memuat judul, kutipan, atau blok kode. Komentar lama yang memuatnya tetap utuh.
- Catatan lama yang kebetulan memuat tanda daftar atau tebal kini tampil berformat.
- Editor tidak memotong teks di batas panjang. Isian menampilkan penghitung dan menahan pengiriman.
- Format baru ditambahkan di satu tempat dan harus bisa ditulis balik ke Markdown.

## Alternatif yang ditolak

- **Editor lengkap untuk komentar**: judul dan blok di komentar pendek menyulitkan percakapan dibaca berurutan.
- **Menyimpan potongan catatan di notifikasi**: salinannya tertinggal setelah akses dicabut atau keputusan diurungkan.
