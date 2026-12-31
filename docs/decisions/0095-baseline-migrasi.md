# 0095. Satu baseline menggantikan migrasi lama

Status: Diterima (2027-01-01)

## Konteks

- Skema dibangun oleh 101 migrasi. Banyak di antaranya membuat lalu menghapus tabel, kolom, dan fungsi yang sama, dan
  sebagian menghapus isi dokumen lama.
- Belum ada database production, jadi database pertama tidak perlu melewati riwayat itu.
- Database yang sudah berada di versi 101 harus tetap bisa dipakai tanpa perubahan.

## Keputusan

- `000101_baseline` membuat seluruh skema. Nomornya sama dengan migrasi terakhir, sehingga database di versi 101
  menjawab `no change`. Migrasi berikutnya `000102`.
- Isinya dihasilkan `pg_dump` dari database yang dibangun rantai lama, bukan ditulis tangan. Rantai lama dihapus dari
  repo dan tetap ada di commit `0471778`.
- `down` baseline selalu gagal dengan pesan. Membatalkannya berarti menghapus seluruh data.
- `scripts/db-schema-compare.sh` membuktikan kedua skema sama: `pg_dump` dan katalog, termasuk pemilik, hak, policy,
  fungsi, dan trigger. `scripts/db-schema-compare-red.sh` membuktikan pembandingnya mengenali perbedaan.

## Konsekuensi

- Database kosong siap dalam satu langkah.
- Database di versi lebih lama dari 101 harus naik dulu dengan kode dari commit `0471778`.
- Nomor migrasi di ADR lama menunjuk riwayat itu, bukan file di repo.
- Database production tetap bernama `palemo_v2`, dan database dev bernama `palemo_dev`.
