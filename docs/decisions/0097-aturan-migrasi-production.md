# 0097. Aturan migrasi di production

Status: Diterima (2027-01-01)

## Konteks

- Setelah production berjalan, migrasi mengubah tabel yang sedang dipakai. Satu lock panjang menghentikan aplikasi.
- Tes menolak `CREATE INDEX CONCURRENTLY`, sehingga indeks baru hanya bisa dibuat dengan cara yang menahan penulisan.
- Aturan isolasi tenant dan hak hanya diperiksa saat review.

## Keputusan

- Indeks pada tabel yang sudah ada memakai `CREATE INDEX CONCURRENTLY` di file sendiri. Tes menjalankan file migrasi
  dengan cara yang sama seperti golang-migrate.
- Migrasi berjalan dengan `lock_timeout` 30 detik dan `statement_timeout` 15 menit, di dev dan production.
- `cmd/migrationlint` memeriksa semua migrasi setelah baseline: urutan file, indeks, perubahan yang merusak, RLS tabel
  tenant, hak, fungsi definer, dan login dev. Pengecualian ditulis di `db/migration-exceptions.json` dengan alasan.
- Migrasi yang sudah dirilis tidak berubah. Checksum-nya ada di `db/migrations.sha256`.

## Konsekuensi

- Migrasi yang tidak mendapat lock gagal dengan cepat dan perlu dijalankan lagi.
- Indeks `CONCURRENTLY` yang gagal meninggalkan indeks `INVALID` yang harus dihapus
  ([Pemecahan masalah](../how-to/troubleshooting.md#indeks-tertinggal-invalid)).
- Mengubah kolom butuh beberapa rilis: tambah, isi, pindah, lalu hapus.
