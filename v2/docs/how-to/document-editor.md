# Siapkan editor dokumen

Dokumen Knowledge dibuka dan diubah dengan canvas-editor. Kode editor ada di repo privat dan tidak
disertakan di repo ini ([0064](../decisions/0064-canvas-editor-menggantikan-wordcraft.md)). API menyajikan
file hasil build dari `PALEMO_CANVAS_EDITOR_DIR` (default `.canvas-editor`, di-gitignore) di
`/canvas-editor/`.

## Pasang editor

Prasyarat:

- akses baca ke repo editor dengan akun GitHub Anda (`gh auth login`);
- `git`, `gzip`, dan `bun`. `brotli` opsional;
- `bun install` sudah dijalankan di `v2/web`.

Jalankan perintah berikut dari `v2/web` sekali, dan lagi setelah commit yang dipin di skrip berubah:

```sh
./scripts/canvas-editor/install.sh
```

Skrip mengambil commit yang dipin, memeriksa SHA-256 kodenya, lalu menulis build ke
`v2/api/.canvas-editor`. Untuk memasang di direktori lain, tulis direktorinya sebagai argumen dan isi
`PALEMO_CANVAS_EDITOR_DIR` dengan path yang sama.

Tanpa `gh`, mis. saat membangun image, isi `CANVAS_EDITOR_TOKEN_FILE` dengan path file berisi token GitHub yang bisa
membaca repo editor.

Jangan commit isi direktori itu, dan jangan menyalinnya ke tempat publik.

Bila `manifest.json` atau file yang disebutnya tidak ada:

- di luar `APP_ENV=development`, API berhenti saat start;
- di development, API mencatat peringatan dan `/canvas-editor/` membalas `404`. Lihat
  [Pemecahan masalah](troubleshooting.md#canvas-editor-membalas-404).

## Penyajian editor

Penyajian diatur di `internal/web/documenteditor.go`:

- File hanya dikirim ke user yang sudah masuk.
- Setiap file dikirim `Cache-Control: private, no-cache` dengan `ETag`, sehingga browser memeriksa sesi
  setiap kali memakai salinannya.
- Salinan `.br` atau `.gz` dipilih dari `Accept-Encoding`. Dotfile dan request langsung ke `.br` atau
  `.gz` mendapat `404`.
- CSP file editor adalah `default-src 'none'; script-src 'self'; frame-ancestors 'none'`. Halaman aplikasi
  memakai CSP aplikasi.

## Memori server

Beri proses API memori minimal 1,5 GB, dan isi `GOMEMLIMIT` di bawah batas itu, mis. `1200MiB` untuk
batas 1,5 GB. Kebutuhan terbesarnya:

| Pekerjaan | Batas |
|---|---|
| Unggahan `.docx` yang ditahan di memori | 8 × 50 MiB |
| Impor dan ekspor `.docx` | 2 bersamaan, ±250 MiB per file di dekat batas |
| Isi dokumen yang sedang disimpan | 96 MiB, ditambah 64 body sampai 1 MiB |
| Hasil ekspor yang sedang diunduh | 192 MiB |

`GOMEMLIMIT` adalah batas lunak: Go membersihkan memori lebih sering saat mendekatinya, tetapi tidak
menolak pekerjaan.

## Batas dokumen

- `PUT …/document/content` paling besar 32 MiB (`413`), 200000 elemen, 5000000 karakter, 1000 gambar,
  dan 2000 grup komentar (`422 document_content_rejected`). Satu baris tabel menutup paling banyak 63
  kolom, termasuk sel gabungan dari baris di atasnya, dan satu dokumen paling banyak 200000 sel yang
  tertutup dari atas. `null` di dalam daftar, karakter kontrol, dan id catatan seperti `__proto__`
  juga ditolak.
- Izin menyimpan diperiksa sebelum body dibaca. Satu user menyimpan satu dokumen sekaligus. Body di
  atas 1 MiB yang diproses bersamaan paling banyak 96 MiB, dan 40 MiB per tenant. Body yang lebih
  kecil memakai jalur sendiri (64 sekaligus, 32 per tenant). Body harus tiba dalam 15 detik ditambah 1
  detik per 256 KiB, paling lama 2 menit.
- Gambar (`POST …/document/media`): PNG, JPEG, GIF, atau WebP, paling besar 20 MiB. Satu item menyimpan
  paling banyak 2000 gambar dan 1 GiB.
- Gambar dibaca dengan 2 slot per user dan 4 slot seluruhnya.
- Permintaan yang menunggu slot atau anggaran lebih dari 1 menit dijawab `503 timeout`.

## Batas impor Word

`PUT …/document` dan `POST /knowledge/import` (membuat dokumen baru) menerima file `.docx` atau `.docm` dan mengubahnya menjadi isi dokumen. File aslinya
disimpan tanpa perubahan; lihat [Siapkan object storage](object-storage.md#file-word-asli).

- Unggahan paling besar 50 MiB (`413`). Route ini dikecualikan dari batas global `HTTP_MAX_BODY_BYTES`
  dan dari pemeriksaan JSON. Deadline-nya 2 menit.
- Satu unggahan sekaligus per user, paling banyak 8 body diterima bersamaan, dan paling banyak 2 body
  diperiksa bersamaan. Slot pemeriksaan baru diambil setelah body diterima penuh, sehingga klien lambat
  tidak menahannya.
- File harus berupa ZIP yang terbaca, paling banyak 100000 entri, paling besar 500 MiB setelah
  diekstrak, dan tanpa deklarasi DTD atau entity di bagian XML mana pun.
- Bagian XML yang dibaca paling besar 64 MiB menurut deklarasinya, dan 160 MiB byte yang benar-benar
  dibaca. Satu tag XML paling besar 1 MiB. File di luar batas ini ditolak dengan
  `422 document_not_convertible`.
- Gambar dari satu file paling besar 128 MiB seluruhnya. Sisanya dicatat sebagai `image_format` di
  `conversion.losses`.

## Batas ekspor dan unduhan

- Impor dan ekspor: satu per user dan per tenant, paling banyak 2 bersamaan, dan paling lama 45 detik.
- `GET …/document` dan `GET …/document/versions/{version_id}/file` membuat `.docx` dari isi dokumen. Hasil di
  atas 50 MiB, atau di atas 128 MiB XML, ditolak dengan `409 document_export_too_large`.
- Hasil ekspor memakai anggaran memori sampai selesai diunduh: paling banyak 192 MiB, 96 MiB per tenant,
  dan 2 unduhan per user. Unduhan diputus setelah 30 detik ditambah 1 detik per 128 KiB.
- `GET …/document/versions/{version_id}/original` mengalirkan file Word asli dari object storage tanpa memuat
  seluruhnya ke memori. Deadline tulisnya digeser selama klien terus membaca: `httpx.ProgressIdle` 30
  detik tanpa kemajuan, `httpx.ProgressMax` 30 menit total.
