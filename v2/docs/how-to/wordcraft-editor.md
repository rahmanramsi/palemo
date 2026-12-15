# Siapkan editor Wordcraft

Dokumen Knowledge adalah file `.docx` yang diedit di build web
[Wordcraft](https://github.com/storytold/wordcraft). API menyajikan rilis yang dipin dari origin
yang sama di `/editor/`, dari `WORDCRAFT_DIR` (default `.wordcraft/0.21.0`, di-gitignore, ±200 MB
dengan salinan terkompresi).

## Pasang editor

Jalankan skrip berikut dari `v2/api` sekali, dan lagi setelah versi dinaikkan:

```sh
./scripts/fetch-wordcraft.sh
```

Skrip ini mengunduh `wordcraft-web-0.21.0.zip` dan `SHA256SUMS.txt` dari rilis resmi GitHub, lalu:

- berhenti bila SHA-256 zip tidak sama dengan nilai di `SHA256SUMS.txt` dan hash yang dipin di
  skrip;
- mengekstrak ke direktori sementara yang kosong (symlink tidak diizinkan);
- menulis salinan `.br` dan `.gz` (hanya disimpan bila lebih kecil);
- memindahkan hasilnya ke tempatnya.

Brotli kualitas 11 untuk file wasm (±127 MB) butuh beberapa menit. Untuk proses yang lebih cepat
dengan file `.br` sedikit lebih besar, jalankan perintah berikut:

```sh
WORDCRAFT_BROTLI_QUALITY=9 ./scripts/fetch-wordcraft.sh
```

Bila `/editor/` membalas `404`, lihat
[Pemecahan masalah](troubleshooting.md#editor-membalas-404).

## Penyajian editor

Penyajian diatur di `internal/web/editor.go`:

- File wasm dikirim sebagai `application/wasm`.
- Setiap file editor dikirim lewat `httpx.NewProgressReader`. File wasm berukuran ±127 MB tanpa
  kompresi dan ±25 MB dalam Brotli, jadi `HTTP_WRITE_TIMEOUT` akan memutusnya di koneksi lambat.
  Deadline tulis digeser selama klien terus membaca.
- `Content-Encoding` diambil dari salinan terkompresi yang dipilih berdasarkan `Accept-Encoding`
  (br, lalu gzip, lalu tanpa kompresi), dengan `Vary: Accept-Encoding`.
- File ber-hash konten dikirim `public, max-age=31536000, immutable`; `index.html` dan file lain
  `no-cache`. Dotfile dan request langsung ke `.br` atau `.gz` mendapat `404`.
- `/editor/` punya CSP sendiri (`web.EditorCSP`):
  - `script-src 'self' 'wasm-unsafe-eval'` ditambah hash script modul inline di `index.html`
    (tanpa `unsafe-inline` untuk script);
  - `style-src 'unsafe-inline'`;
  - `blob:` dan `data:` untuk gambar, font, media, `connect-src`, dan worker;
  - `frame-ancestors 'self'` dan `X-Frame-Options: SAMEORIGIN`.
- Tanpa COOP dan COEP, karena Wordcraft tidak memakai `SharedArrayBuffer`. Bagian lain aplikasi
  tetap memakai CSP ketat (`frame-ancestors 'none'`).
- Di belakang reverse proxy, menyajikan `/editor/` langsung dari proxy lebih murah (sendfile),
  tetapi tidak wajib.

## Pertukaran dokumen

Aplikasi web memuat `/editor/?host=parent` dalam iframe dari origin yang sama dan bertukar dokumen
lewat `postMessage`:

- `wordcraft:ready` → `wordcraft:open {name, bytes}`;
- `wordcraft:save {name, saveAs, bytes}`, `wordcraft:dirty`, dan `wordcraft:failed`.

Protokol lengkapnya ada di `HOSTING.md` di direktori rilis. Aplikasi web menyimpan dokumen dengan
`PUT /api/v1/knowledge/{id}/document` (body mentah, `If-Match`). Setiap penyimpanan yang berhasil
menambah satu versi dokumen; lihat [Siapkan object storage dokumen Knowledge](object-storage.md).

## Batas unggah dan unduh

- Unggahan (`PUT /knowledge/{id}/document`) paling besar 50 MiB (`413` bila lebih). Route ini
  dikecualikan dari batas global `HTTP_MAX_BODY_BYTES` dan dari pemeriksaan JSON. Deadline-nya 2
  menit; deadline baca dan tulis koneksi diperpanjang hanya untuk route terautentikasi ini.
- Body ditahan di memori untuk validasi dan unggah ke object storage:
  - satu unggahan sekaligus per user;
  - paling banyak 8 body diterima bersamaan;
  - paling banyak 2 body divalidasi atau ditulis bersamaan. Slot ini baru diambil setelah body
    diterima penuh, sehingga klien lambat tidak menahannya.

  Kasus terburuk ±8 × 50 MiB + 2 × 100 MiB. Pasang `GOMEMLIMIT` (mis. `1GiB`) di deployment
  sebagai pengaman.
- Unduhan (`GET …/document` dan `GET …/document/versions/{version_id}/file`) di-stream dari object
  storage lewat API (satu `GetObject`, `io.Copy`, tanpa memuat seluruh file ke memori). Unduhan
  tidak memakai slot.
- Versi yang terkini saat request dimulai dikirim sampai selesai, walaupun dokumen diganti di
  tengah unduhan, karena objek versi tidak pernah berubah.
- Gambar dokumen dibaca dari ZIP versi itu lewat GET Range (halaman 1 MiB), paling besar 20 MiB per
  gambar, dengan slot yang sama (2 per user, 4 total).
- Respons besar (unduhan dokumen, file editor) menggeser deadline tulis koneksi selama klien terus
  membaca, sebagai pengganti `HTTP_WRITE_TIMEOUT`: `httpx.ProgressIdle` 30 detik tanpa kemajuan,
  `httpx.ProgressMax` 30 menit total.
- Validasi dokumen longgar (`internal/docx`): ZIP harus terbaca, paling banyak 100000 entri,
  paling besar 500 MiB setelah diekstrak menurut deklarasinya, dan tidak ada deklarasi DTD atau
  entity di bagian XML mana pun. Bila ekstraksi teks gagal, dokumen tetap disimpan dengan
  `extraction_status: failed`.
- Ekstraksi membaca setiap bagian XML secara streaming dengan state terbatas:
  - bagian struktural (relationships, content types, styles, numbering) di atas 8 MiB diabaikan;
  - nesting elemen paling dalam 256;
  - paling banyak 10 juta token.

  Memori ekstraksi tidak bertambah seiring jumlah elemen XML.
