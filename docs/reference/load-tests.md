# Uji beban dan anggaran kinerja

Referensi alat `apps/api/cmd/loadtest`: perintah, data, skenario, dan anggaran. Alasannya ada di
[ADR 0101](../decisions/0101-uji-beban-dan-anggaran-kueri.md).

## Perintah

Jalankan dari root repo. Semua perintah butuh Docker, kecuali `load-report`.

| Perintah | Isi |
|---|---|
| `make load-env ARGS=up` | Menyalakan kontainer `siap_load_pg` (Postgres 18, 1 CPU, 512 MB) di port acak. |
| `make load-data` | Mengisi data sintetis sebesar target. `ARGS=-small` mengisi beberapa baris saja. |
| `make load-budgets` | Memeriksa rencana kueri, blok, dan ukuran jawaban. `ARGS="-explain KUNCI"` mencetak rencana satu operasi, `ARGS=-v` mencetak semua angka. |
| `make load-run S=NAMA` | Menjalankan satu skenario. |
| `make load-report` | Mencetak ringkasan hasil terakhir. `ARGS=JALUR` memilih hasil lain. |
| `make load-env ARGS=down` | Menghapus kontainer beserta datanya. |

`load-budgets` menghapus kontainer yang dinyalakannya sendiri, kecuali dengan `ARGS=-keep`. Alat ini menolak berjalan bila
`APP_ENV=production` dan tidak pernah memakai database dari `.env`.

`load-run` menerima argumen berikut lewat `ARGS`:

| Argumen | Isi |
|---|---|
| `-share 0.33` | Bagian orang aktif dan sambungan sinyal. |
| `-length 0.2` | Bagian durasi setiap fase. |
| `-pool 20` | `DB_MAX_CONNS` untuk API. Tanpa argumen ini, API memakai nilai bawaannya. |
| `-profile` | Menyimpan profil CPU, heap, mutex, dan goroutine setiap fase. Hanya di biner uji, jadi angkanya tidak dipakai untuk menilai batas. |

## Data

`internal/loadtest/dataset` membuat data yang sama untuk seed dan tanggal yang sama. Nama orang berpola nomor.

| Isi | Jumlah |
|---|---|
| Pengguna dan divisi | 300 dan 12 |
| Tugas | 60.000 |
| Dokumen pengetahuan | 5.000 |
| Komentar | 150.000 |
| Notifikasi | 200.000, paling lama 80 hari |
| Catatan audit | 1.000.000, paling lama 340 hari |
| KPI | 3 tahun |

Umur notifikasi dan audit lebih pendek daripada masa simpannya, sehingga penghapusan berkala tidak menumpuk saat uji.
Setiap run memakai salinan database baru.

## Skenario

Berkasnya ada di `apps/api/internal/loadtest/scenario/scenarios/`.

| Nama | Isi | Durasi |
|---|---|---|
| `short` | 26 orang aktif, untuk memastikan alat berjalan | 45 detik |
| `day` | 150 orang aktif, 300 sambungan sinyal | 6 menit |
| `morning` | Semua orang masuk lewat SSO dari satu alamat IP, lalu tiga kali beban biasa | 10 menit |
| `spike` | Sepuluh kali beban biasa selama 30 detik, lalu pulih | 3,5 menit |
| `signals` | 300 sambungan sinyal, sebagian lambat membaca, dan tulis yang padat di satu divisi | 5,5 menit |
| `search` | Dua tab per orang mencari di papan yang ramai | 3 menit |
| `memory` | Unggahan, ekspor, dan dokumen besar bersamaan | 6 menit |
| `broken-database` | Database lambat 200 ms, terputus 30 detik, lalu pulih | 4,5 menit |
| `soak` | Beban biasa untuk mencari kebocoran memori, goroutine, dan koneksi | 20 menit |

- Setiap orang membuka halaman seperti aplikasi web: beberapa permintaan sekaligus, lalu muat ulang setelah sinyal menurut
  [ADR 0107](../decisions/0107-muat-ulang-selektif-setelah-sinyal.md). Bila aturan di `apps/web/src/app/realtime` berubah,
  ubah juga `internal/loadtest/drive`.
- Waktu dihitung sejak permintaan seharusnya dikirim, sehingga antrean ikut terukur.
- API berjalan di host dengan `GOMEMLIMIT` yang sama dengan Compose production. Pemakaian memorinya dibandingkan dengan batas
  Compose, tetapi sistem operasi tidak memaksakan batas itu.

## Batas lulus

| Ukuran | Batas |
|---|---|
| Baca p95 | 300 ms |
| Tulis p95 | 500 ms |
| p99 | 1 detik |
| Galat | 0,1% |
| Sinyal sampai, p95 | 1 detik |
| Jawaban `429` | 0 |
| Memori API | 1.536 MB |
| Tulis yang dijawab berhasil tetapi tidak ada di database | 0 |
| Pertumbuhan pada `soak` | 10% |

Hasil ditulis ke `apps/api/.load/`, yang tidak ikut git: `report.json`, `api.log`, dan `timeline.csv` berisi angka per
detik. Sebelum menyalahkan aplikasi, periksa tabel mesin di laporan: CPU database, CPU kontainer lain, waktu tunggu koneksi,
dan tunggu lock.

## Anggaran

[`budgets.json`](../../apps/api/internal/loadtest/budget/budgets.json) memuat batas per operasi:

| Field | Isi |
|---|---|
| `operations` | Jumlah kueri, blok, dan ukuran jawaban terbesar per operasi. |
| `not_measured` | Operasi yang tidak diukur beserta alasannya. |
| `scan_rows` | Jumlah baris yang boleh dibaca tanpa indeks. |
| `scan_except_of` | Tabel kecil yang boleh dibaca penuh. |
| `scan_exceptions` | Operasi yang boleh membaca penuh tabel besar beserta alasannya. |

| Pagar | Diperiksa oleh |
|---|---|
| Setiap operasi punya baris | `make check-fast` |
| Jumlah kueri sama pada 3 dan 50 baris, dan tidak melewati anggaran | `make check-api` |
| Permintaan tidak meminjam koneksi database kedua | `make check-api` |
| Tidak ada baca penuh tabel besar; blok dan ukuran jawaban sesuai anggaran | `make load-budgets` |

Untuk operasi baru, tambahkan permintaannya di `internal/loadtest/calls`, lalu barisnya di `budgets.json`.
