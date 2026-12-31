# 0107. Muat ulang selektif setelah sinyal

Status: Diterima (2027-01-01). Mengganti bagian Klien di [0041](0041-pembaruan-langsung-lewat-sse.md) untuk jarak muat
ulang, cadangan, dan sambung ulang.

## Konteks

- Satu perubahan tugas sampai ke semua tab yang terbuka pada saat yang sama. Bila setiap tab langsung memuat ulang semua
  daftarnya, satu perubahan menjadi lonjakan permintaan.
- Sebagian besar permintaan itu mengembalikan data yang sama.

## Keputusan

- Setelah sinyal, setiap tab menunggu 250 ms ditambah waktu acak sampai 3 detik. Jarak antar muat ulang tetap minimal 3
  detik, atau 8 detik saat papan sedang dicari. Perubahan dari tab itu sendiri tidak ditunda.
- Sinyal tugas memuat ulang daftar yang memuat tugas itu, lalu daftar yang menerimanya. Tugas yang tidak ada di daftar
  terbuka dibaca dulu lewat `GET /tasks/{id}`. Halaman dengan paling banyak dua daftar lain memuat semuanya sekaligus.
- Sinyal tugas tidak memuat ulang `/me` dan jumlah notifikasi, kecuali untuk orang yang memutuskan review, paling sering
  setiap 30 detik. `inbox.changed` tetap memuat keduanya langsung.
- `resync` disebar sampai 8 detik di tab yang terlihat dan 30 detik di tab tersembunyi. Tab yang dilihat kembali memuat
  langsung.
- Klien mengatur sambung ulang sendiri: 2 sampai 6 detik setelah putus, tanpa `Last-Event-ID`. Setelah tiga kegagalan
  atau penolakan, klien memakai polling setiap 45 sampai 75 detik dan mencoba stream lagi setelah 90 sampai 150 detik.

## Konsekuensi

- Perubahan orang lain bisa tampil sampai sekitar 3 detik lebih lambat.
- Angka review yang menunggu bisa tertinggal sampai sekitar 30 detik bila orang lain yang memutuskannya.
- Alat uji beban meniru aturan ini di `internal/loadtest/drive`. Keduanya diubah bersama.
