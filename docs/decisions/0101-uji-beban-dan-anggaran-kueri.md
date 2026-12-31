# 0101. Uji beban dan anggaran kueri dari repo

Status: Diterima (2027-01-01)

## Konteks

- Target kinerja di [standar keamanan dan kinerja](../../specs/05-security-performance-standards.md) tidak terukur tanpa data
  sebesar organisasi sungguhan.
- Kueri N+1 dan baca penuh tabel tidak terlihat pada data uji yang kecil.
- Hasil uji beban bergantung pada mesin, sedangkan jumlah kueri dan blok yang dibaca tidak.

## Keputusan

- `apps/api/cmd/loadtest` membuat data sintetis, menjalankan skenario per peran, dan menilai hasilnya. Alat ini ditulis dalam Go
  dengan dependensi yang sudah ada, menolak `APP_ENV=production`, dan tidak ikut biner API.
- Data dibuat dari seed tetap, tanpa nama orang sungguhan, dan umurnya mengikuti masa simpan produksi.
- `internal/loadtest/budget/budgets.json` memuat anggaran setiap operasi baca, atau alasan mengapa operasi itu tidak diukur. Operasi baru
  tanpa baris menggagalkan tes.
- `go test` memeriksa hal yang tidak bergantung pada ukuran data: jumlah kueri pada 3 dan 50 baris, serta permintaan yang
  meminjam koneksi database kedua selagi memegang yang pertama.
- `make load-budgets` memeriksa rencana kueri, blok yang dibaca, dan ukuran jawaban pada data penuh.
- Uji beban dijalankan manual di mesin yang sepi dan bukan bagian CI.

## Konsekuensi

- Endpoint daftar baru perlu baris anggaran dan data uji yang bertambah bersama jumlah barisnya.
- Tabel baru yang bisa besar perlu ditambahkan ke pembuat data.
- Angka latensi hanya bisa dibandingkan dengan hasil dari mesin yang sama.
