# 0106. Permintaan ditolak cepat saat database penuh

Status: Diterima (2027-01-01)

## Konteks

- Setiap permintaan mulai dengan membaca sesi. Saat semua koneksi database terpakai, permintaan mengantre sampai batas waktunya
  habis, lalu tetap gagal. Antrean itu memperpanjang gangguan dan tidak berguna bagi orang yang menunggu.
- Koneksi yang putus di tengah penyimpanan tidak memberi tahu apakah perubahan tersimpan.

## Keputusan

- Pembacaan sesi menunggu koneksi paling lama 1,5 detik, dan paling banyak 50 permintaan per koneksi pool yang boleh menunggu.
  Lebih dari itu jawabannya langsung `503 service_unavailable` dengan `Retry-After`.
- Sesi dan pemiliknya dibaca lewat satu pinjaman koneksi. Waktu pakai terakhir ditulis paling sering sekali per menit per sesi.
- Database yang tidak bisa dihubungi dijawab `503 service_unavailable`, bukan `500`.
- Koneksi yang putus saat `COMMIT` dijawab `503` dengan keterangan bahwa hasilnya belum pasti dan permintaan bisa diulang dengan
  `Idempotency-Key` yang sama.

## Konsekuensi

- Saat beban melewati kemampuan database, sebagian orang diminta mencoba lagi dan yang lain tetap dilayani.
- `500` kembali berarti kesalahan program.
