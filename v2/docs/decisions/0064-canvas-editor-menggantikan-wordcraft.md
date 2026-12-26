# 0064. canvas-editor menggantikan Wordcraft

Status: Diterima (keputusan pemilik, 2026-12-24). Diterapkan di server dengan
migrasi `000087`, yang menghapus isi dokumen lama ([rincian](../how-to/object-storage.md#dokumen-lama-dihapus-oleh-000087)).

Mengganti [0036](0036-dokumen-knowledge-langsung-di-editor.md) pada bagian editor, format dokumen, dan
penguncian mode baca. Satu layar dengan mode Viewing dan Editing tetap berlaku.

## Konteks

Wordcraft mengunduh 25,6 MB, menunya tidak bisa disamakan dengan Palemo, dan tidak punya mode baca yang
bisa dikunci penuh. [canvas-editor](https://github.com/openjournalteam/canvas-editor) sekitar 0,47 MB,
punya mode hanya baca, dan toolbar-nya dibuat oleh aplikasi. Repo itu privat; repo Palemo publik.

## Keputusan

- Dokumen Knowledge memakai canvas-editor dari `openjournalteam/canvas-editor`.
- Dokumen disimpan dalam **format asli canvas-editor** (JSON). DOCX hanya untuk impor dan ekspor.
- Repo Palemo tetap publik. Editor **dipasang dari luar repo**; kode, build, dan source map-nya tidak
  masuk ke repo Palemo. Orang tanpa akses ke repo editor tidak bisa memakai editor dokumen.
- Fitur **saran perubahan** (mode Reviewing) dihapus. Komentar dokumen tetap ada.
- Dokumen lama **tidak dikonversi**, karena aplikasi belum dipakai di production (keputusan pemilik,
  2026-12-24). Dokumen lama di database pengembangan boleh hilang. Impor dan ekspor DOCX tetap ada.
- File editor hanya bisa diunduh setelah masuk.
- Wordcraft baru dihapus setelah pemilik melihat hasil percobaan.

### Setelah melihat percobaan, 2026-12-24

- **Penggantian disetujui.** Wordcraft tetap dipakai sampai dokumen 100 halaman di canvas-editor memakai
  memori setara atau di bawah Wordcraft.
- **Toolbar seperti Word versi web**: tab **Beranda**, **Sisipkan**, dan **Tata letak** di bar judul, satu
  baris tombol di bawahnya, dan tab **Tabel** yang hanya muncul saat kursor di tabel. Tombol yang tidak
  muat masuk ke **⋯**. Di desktop ada bar bawah berisi halaman, jumlah kata, dan zoom.
- **Perubahan kode editor ada di branch `palemo`** di `openjournalteam/canvas-editor`, bukan lewat pull request
  ke `main` (keputusan pemilik, 2026-12-24). Palemo memasang editor dari commit di branch itu.
- **Ekspor PDF dilewati dulu.** Menunya tidak tampil sampai ada keputusan baru.
- **Font pengganti** yang lebarnya sama dengan Calibri, Arial, dan Times disertakan, dimuat hanya saat
  dokumen membutuhkannya.
- **Pemeriksa ejaan** tidak ada di versi pertama.
- **Di ponsel**, dokumen tampil sebagai teks yang mengikuti lebar layar, saat dibaca maupun diubah:
  - mode baca memakai struktur baca dari server (teks 16 px) dan tidak memuat editor; bar atas berisi
    kembali, judul, **Ubah**, dan **⋯**;
  - **Ubah** membuka editor dengan kertas selebar layar di posisi baca yang sama; bar atas berisi
    **Selesai**, Urungkan, Ulangi, **Aa**, **+**, dan **⋯**;
  - **Aa** membuka panel bawah berisi format; **+** berisi gambar, tautan, dan tabel;
  - **⋯ › Tampilan halaman** menampilkan tata letak asli; header, footer, dan nomor halaman hanya di sana;
  - tabel lebar digeser di dalam bingkainya, dan **Daftar isi** ada di **⋯** bila ada minimal tiga judul;
  - lebar kertas di ponsel tidak pernah tersimpan ke dokumen. Bila kertas selebar layar tidak stabil, mode
    ubah memakai halaman asli yang diperbesar ke lebar teks.

### Setelah editor berdiri, 2026-12-24

- Dokumen baru yang masih kosong langsung terbuka dalam mode ubah di ponsel, siap diketik.
- **Impor file Word** ada di menu **Dokumen baru**, dan judul dokumennya diambil dari nama file.
- Tombol Salin, Potong, dan Tempel di ponsel tidak ditambahkan.

## Konsekuensi

- Impor DOCX tidak menjamin tata letak yang sama dengan Word.
- Toolbar, komentar, impor, dan ekspor menjadi kode yang dirawat di Palemo.
- Validasi dan ekstraksi teks di server pindah dari DOCX ke JSON.
