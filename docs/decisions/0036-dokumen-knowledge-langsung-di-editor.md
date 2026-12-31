# 0036. Dokumen knowledge langsung terbuka di editor

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md),
[0092](0092-dokumen-pengetahuan-memakai-tiptap.md) (editor, format dokumen, dan struktur baca), dan
[0093](0093-pengetahuan-tabel-dan-dokumen-di-shell.md) (layar penuh, mode Viewing dan Editing)

Bagian yang diganti: **Link to work** di bar atas dan menu ⋯, serta chip **Used in** di panel **Info**.
Bar atas penulis berisi judul, status simpan, Undo, dan Redo. Aturan membuka tautan di dalam dokumen
tetap berlaku.

## Konteks

Dokumen knowledge dulu punya dua layar: halaman baca di `/knowledge/$id` yang merender struktur baca
hasil ekstraksi server (`reading`), dan editor Wordcraft layar penuh di `/knowledge/$id/edit`.
Dua layar itu menampilkan dokumen yang sama dengan rupa berbeda. Halaman baca juga kehilangan
tata letak asli DOCX: tabel kompleks, gaya, kepala dan kaki halaman.

Editor Wordcraft berjalan di iframe (`/editor/?host=parent`) dan dikendalikan lewat
`window.wordcraft.execute`. Editor tidak punya mode baca bawaan yang bisa dipakai: `view.readMode`
menampilkan tombol **Edit Document** milik Wordcraft, dan menu Editing/Reviewing di dalam editor
tidak bisa disembunyikan.

Autosave pada dokumen terbit menulis ke working copy (`knowledge_document_working`). Pembaca sudah
melihat working copy itu karena `GetKnowledgeDocumentHead` memakai working copy bila ada. Akibatnya,
perubahan yang diketik penulis pada dokumen terbit langsung terlihat oleh pembaca, sebelum penulis
menamai versi.

## Keputusan

- Setiap dokumen knowledge terbuka di Wordcraft pada route `/_editor/knowledge/$id/`.
  `/knowledge/$id/edit` hanya mengalihkan ke `/knowledge/$id` dengan `replace` dan membawa parameter
  `from`. Halaman baca terpisah dihapus. Semua tautan di aplikasi menuju `/knowledge/$id`.
- Layar punya dua mode, ditandai `data-mode` pada `[data-slot="knowledge-editor"]`:
  - **Editing**: bar atas penulis (judul yang bisa diubah, status simpan, Undo, Redo, Link to work).
  - **Viewing**: bar atas pembaca (judul, badge Draft, badge **Viewing**, **Edit** bila `can_edit`,
    **Share** bila boleh berbagi, menu ⋯).
- Mode awal ditentukan oleh `can_edit` dari API dan status dokumen:
  - Editor membuka draf dalam Editing.
  - Editor membuka dokumen terbit dalam Viewing; satu klik **Edit** berpindah ke Editing. Alasannya
    adalah perilaku working copy di bagian Konteks: setiap ketikan pada dokumen terbit langsung
    terlihat oleh pembaca, jadi masuk ke Editing harus berupa tindakan yang disengaja.
  - Pembaca (`can_edit` false) selalu dalam Viewing.
  - Versi lama dari riwayat versi (`?version=`) selalu dalam Viewing, dengan banner versi dan tombol
    **Restore version N** untuk editor.
- Viewing dikunci di dalam editor, bukan hanya disembunyikan:
  - Setelah dokumen terbuka, aplikasi menjalankan `review.restrict` dengan `mode: "readOnly"` dan
    kata sandi acak 24 byte yang tidak disimpan. Bila status proteksi bukan `readOnly`, layar jatuh
    ke tampilan cadangan dan tidak menampilkan editor yang bisa diubah.
  - `view.focus` menyembunyikan ribbon dan status bar. Pada layar sempit, `view.webLayout` dan
    `view.zoom 100` membuat teks mengalir sesuai lebar.
  - Bridge tidak pernah menyimpan dalam Viewing: pesan dirty diabaikan, `wordcraft:save` dibuang,
    `requestSave` ditolak, dan sesi tidak mengirim `POST /close` bila user tidak masuk ke Editing.
  - Backend tetap menjadi batas otorisasi. `TestKnowledgeReaderCannotWriteTheDocument` membuktikan
    pembaca ditolak saat autosave, menyimpan dokumen, menamai versi, mengganti judul, menerbitkan,
    dan menutup sesi, dan tidak ada audit yang tercatat atas namanya.
- Isi halaman baca lama dipindah:
  - Meta (Kind, Status, Division, Shared with, Author, Created, Updated, Version, Comments) dan chip
    **Used in** pindah ke panel **Info** (menu ⋯ › **Info**).
  - Draft, Edit, dan Share ada di bar atas. Download DOCX, Export PDF, Version history, Link to work,
    Comments, Activity, dan Delete document ada di menu ⋯.
- Tautan di dokumen: dalam Viewing, klik biasa mengikuti tautan. Tautan ke route aplikasi dibuka
  oleh router di tab yang sama; tautan lain dibuka di tab baru dengan `noopener,noreferrer`.
- Struktur baca dari server (`reading`) tetap dipakai untuk dua hal:
  - Region tersembunyi-visual **Document text** selama Viewing, karena Wordcraft hanya merender ke
    `<canvas>` dan tidak memberi teks ke pembaca layar. Tautannya tidak masuk urutan Tab dan
    gambarnya tidak dimuat.
  - Tampilan cadangan bila Wordcraft gagal dimulai atau gagal dikunci, dengan tombol
    **Download DOCX**.
- Selama Wordcraft dimuat, layar menampilkan kerangka berukuran tetap (bar atas `h-14` dan kanvas)
  sehingga tidak terjadi pergeseran tata letak.

## Konsekuensi

- Pembaca melihat dokumen dengan tata letak aslinya, dan hanya ada satu layar dokumen untuk
  dirawat.
- Waktu sampai dokumen terbaca naik tajam saat cache kosong karena Wordcraft (sekitar 25,6 MB
  brotli) harus diunduh. Dengan cache dingin, halaman baca lama butuh sekitar 0,2 detik di desktop.
  Editor butuh 3–4,3 detik di desktop dan sekitar 27 detik di ponsel dengan jaringan Fast 4G
  (9 Mbps, 60 ms). Pada kunjungan berikutnya, cache disk menurunkannya ke sekitar 2 detik di desktop
  dan sekitar 2,5–3 detik di ponsel. Opsi mitigasi yang belum diambil:
  - menampilkan struktur baca selama Wordcraft dimuat;
  - prefetch wasm Wordcraft dari daftar Knowledge;
  - build Wordcraft yang lebih kecil.
- Kontrol internal Wordcraft tetap terlihat oleh pembaca: menu Editing/Reviewing dan tombol Share
  di dalam editor. Escape di dalam iframe keluar dari mode fokus dan menampilkan ribbon. Semua
  perubahan tetap ditolak oleh proteksi `readOnly` dan oleh API.
- Teks dokumen untuk pembaca layar berasal dari `reading`, bukan dari kanvas. Bila server memotong
  `reading` (`truncated`), teks alternatif juga terpotong.
- Bila Wordcraft menambah mode baca yang bisa dikunci dan disembunyikan penuh, tinjau ulang
  penguncian `review.restrict` dan region **Document text**.
- Bila working copy dokumen terbit tidak lagi terlihat oleh pembaca sampai penulis menamai versi,
  editor boleh membuka dokumen terbit langsung dalam Editing.
