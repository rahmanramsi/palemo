# 0102. Angka runtime di log API

Status: Diterima (2027-01-01)

## Konteks

- Kebocoran goroutine, memori, atau koneksi database tidak terlihat dari log request.
- Endpoint metrik menambah permukaan yang harus dijaga, dan belum ada layanan pemantau yang membacanya.

## Keputusan

- API menulis satu baris log setiap 30 detik berisi jumlah goroutine, pemakaian heap, dan keadaan pool koneksi.
- Baris itu hanya berisi angka: tanpa tenant, pengguna, atau isi request.
- Tidak ada endpoint metrik atau pprof di biner produksi.

## Konsekuensi

- Uji beban membaca baris yang sama untuk menilai kebocoran.
- Log bertambah 2.880 baris per hari untuk setiap proses API.
