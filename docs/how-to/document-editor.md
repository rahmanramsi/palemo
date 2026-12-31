# Batas dokumen Pengetahuan

Halaman ini memuat batas ukuran dokumen, impor, dan ekspor, serta memori yang dibutuhkan server. Format isinya
ada di [ADR 0092](../decisions/0092-dokumen-pengetahuan-memakai-tiptap.md), dan alasan setiap batas ada di
[Aturan domain](../explanation/domain-rules.md#batas-impor-dan-dokumen-knowledge).

## Memori server

Beri proses API memori minimal 1,5 GB, dan isi `GOMEMLIMIT` di bawah batas itu, mis. `1200MiB` untuk
batas 1,5 GB. Kebutuhan terbesarnya:

| Pekerjaan | Batas |
|---|---|
| Unggahan `.docx` yang ditahan di memori | 8 × 50 MiB |
| Impor dan ekspor `.docx` | 2 bersamaan |
| Isi dokumen yang sedang disimpan | 96 MiB, ditambah 64 body sampai 1 MiB |
| Hasil ekspor yang sedang diunduh | 192 MiB |

`GOMEMLIMIT` adalah batas lunak: Go membersihkan memori lebih sering saat mendekatinya, tetapi tidak
menolak pekerjaan.

## Batas dokumen

- `PUT …/document/content` paling besar 32 MiB (`413`). Isi di luar batas berikut ditolak dengan
  `422 document_content_rejected`:

  | Yang dibatasi | Batas |
  |---|---|
  | Node | 200000 |
  | Karakter | 5000000 |
  | Kedalaman | 40 |
  | Tabel | 5000 baris dan 63 kolom, termasuk sel gabungan |
  | Sel yang tertutup sel gabungan | 200000 per dokumen |
  | Gambar | 1000 |
  | Komentar | 2000 |
  | Alamat tautan | 2048 karakter |

- Node, mark, atribut, dan skema tautan yang tidak dikenal, `null`, serta karakter kontrol juga ditolak.
  Gambar yang bukan milik dokumen itu ditolak dengan `422 document_media_unknown`.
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
