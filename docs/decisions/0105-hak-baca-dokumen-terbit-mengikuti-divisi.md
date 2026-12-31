# 0105. Hak baca dokumen terbit mengikuti divisi

Status: Diterima (2027-01-01)

## Konteks

- Dokumen terbit adalah milik divisi. Draf adalah milik penulisnya.
- Orang yang keluar dari divisi kehilangan semua isi divisi itu, dan dokumen yang pernah ia tulis termasuk isi divisi.

## Keputusan

- Menjadi penulis hanya memberi hak atas draf sendiri.
- Dokumen terbit dibaca, diubah, dan dikomentari oleh anggota divisi pemilik, divisi atau tim yang dibagikan, manager, dan
  admin. Penulis yang sudah keluar mengikuti aturan yang sama.
- Judul draf orang lain tidak tampil di log audit, juga untuk admin. Event dan perubahannya tetap terlihat.

## Konsekuensi

- Penulis yang keluar mendapat `404` untuk dokumen terbitnya, kecuali dokumen itu dibagikan ke divisi atau timnya.
- Draf yang belum terbit tetap bisa ia baca.
