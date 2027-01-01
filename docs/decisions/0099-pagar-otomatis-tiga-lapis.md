# 0099. Pagar otomatis tiga lapis

Status: Diterima (2027-01-01), diganti sebagian oleh [0110](0110-pagar-dijalankan-lokal-tanpa-ci.md)

## Konteks

- Pemeriksaan keamanan dan mutu hanya berjalan bila seseorang ingat menjalankannya, dan tidak ada CI.
- Repo ini publik, dan image production dibangun dari dependensi serta image dasar pihak lain.
- Pemeriksaan yang lambat atau berbeda antara lokal dan CI cenderung dilewati.

## Keputusan

- `Makefile` di root adalah satu-satunya pintu. `make check-fast` dipakai sebelum commit, `make check` sebelum push, dan
  GitHub Actions memanggil target yang sama untuk pull request serta push ke `v2` dan `main`.
- Perkakas dipin versi dan SHA-256 di `scripts/tools.lock`. Checksum disimpan di repo, bukan diambil dari rilis yang sama.
- Actions hanya punya izin baca, tanpa rahasia selain token baca bawaan, dan tanpa deploy. Setiap action dipin ke SHA penuh, dan hanya action resmi
  GitHub yang dipakai.
- Celah dependensi dan image diperbaiki. Yang belum bisa diperbaiki dicatat di `scripts/checks/exceptions.json` dengan
  alasan dan tanggal kedaluwarsa paling lama 90 hari. Pengecualian yang lewat atau tidak lagi cocok menggagalkan pagar.
- Setiap pagar punya cacat buatan di `make check-red`, yang membuktikan bahwa pagar itu bisa gagal. Actions menjalankannya
  bila berkas pagar berubah.
- Hook git opsional dan tidak pernah dipasang otomatis.

## Konsekuensi

- Celah baru bisa memerahkan perubahan yang tidak menyebabkannya. Jalan keluarnya perbaikan atau pengecualian bertanggal.
- Perlindungan cabang harus mewajibkan job `required` dan tinjauan pemilik kode; tanpa itu, run yang merah tidak menahan
  push dan sebuah perubahan bisa melemahkan pagarnya sendiri.
- Pemindaian berkala baru bisa ditambahkan setelah workflow ada di cabang bawaan.
- Uji beban tidak ikut CI karena hasilnya bergantung pada mesin.
