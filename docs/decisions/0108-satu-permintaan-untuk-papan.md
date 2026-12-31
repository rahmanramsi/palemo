# 0108. Satu permintaan untuk semua kolom papan

Status: Diterima (2027-01-01)

## Konteks

- Setiap kolom papan punya halaman, cursor, dan cache sendiri. Membuka papan berarti enam permintaan, dan setiap
  permintaan mengulang pembacaan sesi, hak, orang, dan label.
- Pencarian di papan mengulang semuanya untuk setiap kata.

## Keputusan

- `GET /tasks/board` mengembalikan halaman pertama beberapa kolom sekaligus, menurut `status` atau `board_column_id`, paling
  banyak 50 kartu per kolom. Isi setiap kolom sama dengan `GET /tasks?sort=board` dengan filter yang sama.
- `next_cursor` setiap kolom dilanjutkan lewat `GET /tasks`.
- Web menggabungkan kolom yang diminta bersamaan menjadi satu permintaan. Satu kolom saja tetap memakai `GET /tasks`. Cache
  dan aturan muat ulang per kolom tidak berubah.

## Konsekuensi

- Papan menunggu kolom yang paling lambat sebelum kolom lain tampil.
- Bila satu kolom sudah dihapus, permintaan gabungan ditolak dan web membaca setiap kolom sendiri.
- Satu pencarian papan dihitung sebagai satu pencarian dalam batas laju.
