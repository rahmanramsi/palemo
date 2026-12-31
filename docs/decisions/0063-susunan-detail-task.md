# 0063. Susunan Detail task

Status: Diterima (2026-12-23), diganti sebagian oleh
[0074](0074-komentar-terpisah-dan-teks-ringkas.md) dan [0081](0081-bilah-samping-daftar-dan-pembaca.md).
Diterapkan di kode.

Bagian yang diganti 0081: tombol utama **Mulai**.

Diperluas oleh [0085](0085-satu-editor-teks.md): editor deskripsi dipakai di semua isian teks panjang tugas dan proyek.

Mengganti sebagian [0027](0027-konten-user-lewat-safemarkdown.md) (larangan Tiptap),
[0060](0060-ubah-task-langsung-dan-review-di-detail-task.md) (cara deskripsi diubah)
dan [0061](0061-informasi-tampil-hanya-bila-berguna.md) (properti kosong di Detail task).

## Konteks

Deskripsi baru mulai 407 px dari atas layar karena dua blok properti tampil di atasnya. Tiga properti
bernilai "Tidak ada", dan Komentar terpisah dari Aktivitas. Di multica deskripsi mulai di 140 px.

## Keputusan

- **Susunan halaman penuh meniru Detail issue multica**: bar atas berisi nomor
  dan judul di kiri serta aksi di kanan; satu kolom isi di tengah berurutan judul, deskripsi, lampiran,
  sub-tugas, garis, lalu alur aktivitas; kotak komentar di bawah; panel properti di kanan setinggi
  halaman.
- **Properti di panel kanan** pada layar lebar, dan panelnya bisa ditutup. Isi **Info** pindah ke bawah
  panel itu. Di ponsel dan panel samping, properti tampil ringkas di bawah judul.
- **Properti kosong disembunyikan.** Status, PIC, dan Tenggat selalu tampil. Label, tanggal mulai,
  prioritas, dan proyek/KPI tampil bila diisi; yang belum tampil ditambahkan lewat **Tambah properti**.
  Prioritas Normal dianggap belum diisi.
- **Reviewer** tampil bila review wajib, review sedang berjalan, atau reviewernya dipilih khusus.
  Selain itu ada di **Tambah properti**.
- **Komentar dan aktivitas jadi satu alur**, dengan kotak komentar di bawah. Tombol **Aktivitas** hilang.
- **Lampiran** ditambahkan lewat ikon klip di bawah deskripsi. Daftar file tampil bila ada isinya.
- **Judul task lebih kecil** (24 px), dan judul bagian **Deskripsi** tidak tampil.
- **Tombol lebih tenang**: aksi sekunder tanpa bingkai. **Ajukan review** dan keputusan review tetap ada.
  **Ajukan review** tetap tampil bagi PIC, juga bila review tidak wajib. Di ponsel letaknya di bar atas.
- **Deskripsi diubah di tempatnya**: klik, lalu mengetik di teks yang sudah berformat, tanpa berpindah
  ke kotak isian. Markdown didukung: pintasan seperti `#`, `-`, `1.`, `[ ]`, dan `>`, serta menu `/`.
  Deskripsi tetap disimpan sebagai Markdown.

Warna dan font Palemo tidak berubah. Risiko, keterlambatan, review wajib, serta kunci dan alasannya
tetap selalu tampil sesuai 0061.

- **Deskripsi tersimpan otomatis**, tanpa tombol **Simpan** dan **Batal**. Ini mengganti aturan di 0060.
- **Editor deskripsi memakai Tiptap 3.** Ini mencabut larangan Tiptap di
  [0027](0027-konten-user-lewat-safemarkdown.md); aturan render dan lazy-load di sana tetap berlaku.
- **Callout, Toggle, dan gagang geser blok** termasuk di editor deskripsi.

- **Istilah di aplikasi**: "review", "reviewer", dan **Ajukan review**, bukan "tinjauan" dan "peninjau".

### Tambahan

- **Panel samping task dihapus.** Mengklik kartu di papan langsung membuka halaman penuh Detail task.
  Aturan tentang panel samping di atas dan di 0060 serta 0061 tidak berlaku lagi.
- **Keputusan** bagi reviewer tampil di bawah deskripsi, bukan di paling atas. Tombol setujui, minta
  revisi, dan tolak tetap di bawah layar.
- Setelah memutuskan task yang dibuka dari papan, halaman tetap di task itu. Dari Antrean review, task
  berikutnya yang menunggu tetap terbuka.
- Mengajukan review tercatat satu baris di Aktivitas, bukan dua.
- Mengubah urutan kartu di kolom yang sama tidak tampil di Aktivitas task. Log audit tetap mencatatnya.
- Pengikut tidak diberi notifikasi saat deskripsi berubah.

## Rincian teknis

Bagian ini mencatat pilihan implementasi.

- **Kembali ke papan**: asal task disimpan di state riwayat browser, posisi papan di memori tab.
  Setelah muat ulang atau di tab baru, tautan kembali memakai `from` di URL.
- **Keputusan dari papan**: bila task dibuka dari papan, halaman tetap di task itu setelah reviewer
  memutuskan, seperti panel samping sebelumnya. Dari antrean review, task berikutnya terbuka.
- **Satu baris per pengajuan** hanya di alur aktivitas Detail task. Log audit tetap mencatat kedua event.
- **Callout** disimpan sebagai `> [!NOTE]`. **Toggle** disimpan sebagai `<details><summary>`; hanya
  bentuk itu yang dikenali, HTML mentah lain tetap tidak dirender.
- Kode multica tidak disalin. Lisensinya membatasi layanan untuk pihak ketiga.
