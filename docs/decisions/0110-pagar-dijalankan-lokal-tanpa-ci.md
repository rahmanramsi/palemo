# 0110. Pagar dijalankan lokal, tanpa CI

Status: Diterima (2027-01-01)

Menggantikan bagian GitHub Actions dan perlindungan cabang di [0099](0099-pagar-otomatis-tiga-lapis.md). Bagian lain 0099
tetap berlaku.

## Konteks

- GitHub Actions memanggil target `make` yang sama dengan pemeriksaan lokal, jadi sebagian besar isinya terulang.
- Beberapa hal hanya terjadi di sana: tes penyimpanan objek melawan SeaweedFS, tes dengan zona waktu UTC, larangan
  melewati pemeriksaan, `make check-image` di setiap perubahan, dan `make check-red` saat pagar berubah.

## Keputusan

- Palemo tidak memakai CI. Repo tidak memuat workflow, `CODEOWNERS`, atau perkakas yang memeriksa workflow.
- `make check` wajib lolos di komputer pengembang sebelum push. `make check-image` wajib lolos sebelum rilis dan setelah
  paket production berubah. `make check-red` wajib lolos setelah pagar berubah.
- `make check-api` mewajibkan SeaweedFS, dan menjalankan tes server dan auth sekali lagi dengan `TZ=UTC`. Tanggal yang
  dihitung dari zona waktu mesin, bukan zona waktu organisasi, tertangkap saat kedua tanggalnya berbeda.
- Tidak ada pemeriksaan `check-fast` yang boleh dilewati. Cabang pembanding migrasi yang tidak ditemukan dihitung gagal.

## Konsekuensi

- Tidak ada yang menahan push atau merge bila pemeriksaan lupa dijalankan. Hook dari `make hooks-install` mengurangi
  risiko itu, tetapi bersifat opsional dan bisa dilewati.
- Perubahan yang melemahkan pagar hanya tertangkap oleh orang yang meninjaunya.
- Pemeriksaan membaca berkas kerja, bukan commit. Berkas yang lupa di-commit tidak ketahuan.
- Tes Go hanya berjalan di sistem operasi pengembang. Build dan jalannya aplikasi di Linux diperiksa oleh
  `make check-image`.
- Celah dependensi baru baru terlihat saat `make check` atau `make check-image` dijalankan lagi.
- Tinjau ulang keputusan ini bila lebih dari satu orang mulai mengirim perubahan.
