# Siapkan object storage dokumen Knowledge

Isi dokumen Knowledge (JSON), gambarnya, dan file Word yang diimpor disimpan di object storage lewat API
S3, bukan di PostgreSQL. Database menyimpan metadata dan daftar versinya. Di development dipakai SeaweedFS dari
`compose.yaml`; di produksi endpoint S3 apa pun yang mendukung path-style addressing.

Batas unggah dan unduh dokumen ada di [Batas dokumen Pengetahuan](document-editor.md). Variabel
`PALEMO_OBJECT_STORE_*` ada di [Konfigurasi API](../reference/api-config.md).

## Jalankan SeaweedFS

Jalankan perintah berikut dari `api`:

```sh
docker compose up -d seaweedfs
docker compose ps seaweedfs
```

- Image dipin dengan tag dan digest (`chrislusf/seaweedfs:4.57@sha256:…`) dan dijalankan sebagai
  `weed server -s3`. Data disimpan di volume bernama `palemo_v2_seaweedfs`.
- Hanya port S3 yang dipublikasikan, dan hanya di `127.0.0.1:58333`. Master, volume, dan filer
  tetap di jaringan compose.
- Identitas S3 dibuat dari `PALEMO_OBJECT_STORE_ACCESS_KEY`, `PALEMO_OBJECT_STORE_SECRET_KEY`, dan
  `PALEMO_OBJECT_STORE_BUCKET` di `.env` (compose membacanya otomatis), jadi API dan SeaweedFS
  memakai satu sumber. Identitas itu hanya punya hak `Admin`, `Read`, `Write`, dan `List` pada
  bucket tersebut. Akses anonim ditolak dan bucket tidak publik.
- Setelah mengubah kredensial di `.env`, buat ulang containernya:
  `docker compose up -d --force-recreate seaweedfs`.
- API memeriksa bucket saat start dan membuatnya bila belum ada
  (`PALEMO_OBJECT_STORE_CREATE_BUCKET`). Bila bucket tidak ada dan tidak boleh dibuat, atau
  identitas ditolak, API berhenti dengan pesan `object store: …`.
- Bila SeaweedFS tidak bisa dihubungi, API tetap start dengan peringatan. Permintaan dokumen
  Knowledge gagal (`500`), dan pemeriksaan bucket diulang setiap 30 detik sampai berhasil.

## Kunci objek dan versi

Semua kunci diawali `tenants/{tenant_id}/knowledge/{item_id}/`:

| Kunci | Isi |
|---|---|
| `versions/{version_id}` | Isi satu versi dokumen (JSON). |
| `originals/{version_id}` | File Word asli dari satu impor, byte demi byte. |
| `working/{id}` | Isi sesi penyuntingan yang belum menjadi versi. |
| `media/{id}` | Satu gambar. |

- Setiap penyimpanan versi, impor (`putKnowledgeDocument`), dan pemulihan
  (`restoreKnowledgeDocumentVersion`) membuat satu baris `knowledge_document_versions` dan satu
  objek `versions/` baru. `version_id` adalah UUIDv7 yang dibuat API sebelum unggah. Kunci tidak memuat data pengguna, dan
  objek tidak pernah ditimpa.
- File hanya bisa dibaca lewat API, dengan otorisasi dan RLS yang sama dengan detail Knowledge.
  API tidak memberi presigned URL ke browser.
- Urutan simpan: pemeriksaan (dan konversi untuk impor) → unggah objek → transaksi (kunci item, `If-Match`, sisipkan
  versi, ganti pointer `knowledge_documents.current_version_id`, teks pencarian, audit).
- Bila transaksi gagal sebelum `COMMIT`, API menghapus objek yang baru diunggah (best effort). Bila
  galat terjadi saat `COMMIT` (hasilnya tidak pasti), objek dibiarkan. Pembersih objek yatim
  menghapusnya nanti hanya bila baris versinya memang tidak ada.
- Pemulihan menyalin objek di sisi server (`CopyObject`) di dalam transaksi idempotensi. Tidak ada
  konversi saat memulihkan.
- Setiap objek yang ditulis API diberi metadata `x-amz-meta-palemo-owner` berisi
  identitas database (`system_identifier` cluster dan OID database). Salinan database (mis.
  `CREATE DATABASE … TEMPLATE`, atau restore ke cluster lain) mendapat identitas berbeda.
- Unduhan dibuka dalam batas deadline handler (paling lama 10 detik untuk `HEAD`/`GET` awal; galat
  `503 timeout` bila lewat). Setelah objek terbuka, isi distream sampai selesai walau melewati
  deadline handler.
- Galat S3 tidak pernah dikirim ke klien (`500` generik) dan dicatat tanpa kunci atau secret.
- Klien: `minio-go` v7, path-style, SigV4, timeout dial 5 detik, timeout header respons 30 detik,
  timeout per operasi 30 detik (unggah 3 menit), dan paling banyak 3 percobaan ulang.

### Tabel `knowledge_document_versions`

- Satu baris per versi, dengan kolom `id` (UUIDv7, dibuat API sebelum
  unggah), `tenant_id`, `item_id`, `number` (1, 2, 3, … per item), `object_key`,
  `size_bytes`, `sha256`, `document_text`,
  `comment_group_ids`, `restored_from_version_id`, `created_by`, dan `created_at`. Kolom `original_*` dan
  `conversion_losses` hanya terisi pada versi yang berasal dari impor.
- `object_key` di-CHECK sama dengan `tenants/{tenant_id}/knowledge/{item_id}/versions/{id}`.
- `UNIQUE (tenant_id, item_id, number)` juga menjadi indeks daftar versi (scan mundur untuk urutan
  terbaru dulu). `number` berikutnya dihitung `max + 1` saat item dikunci `FOR UPDATE`.
- FK komposit tenant ke `knowledge_items` (`ON DELETE CASCADE`), ke `users`, dan ke versi asal pada
  item yang sama. RLS `ENABLE` + `FORCE` dengan policy `tenant_isolation`.
- Versi terkini: `knowledge_documents.current_version_id` (FK komposit ke versi item yang sama).
  Metadata dokumen yang dibaca API selalu diambil lewat pointer ini.
- Grant `palemo_app` pada tabel ini ada di
  [Konvensi database](../reference/db-conventions.md#grant-terbatas).

### File Word asli

- Satu impor membuat satu versi (hasil konversi) dan satu objek `originals/{version_id}` berisi file yang
  diunggah. Impor tidak menjamin tata letak yang sama, jadi file aslinya tetap bisa diunduh lewat
  `GET …/document/versions/{version_id}/original`.
- File asli adalah lampiran versi itu. File asli tidak bisa dibuka, dipulihkan, atau dikonversi ulang.
- Versi mencatat `original_version_id`, `original_media_type`, `original_size_bytes`, dan `original_sha256`.
  Versi yang dipulihkan atau diberi nama dari versi impor menunjuk objek yang sama, tanpa salinan baru.
- Versi tidak pernah dihapus satu per satu. File asli hilang bersama itemnya saat item dihapus permanen.

### Gambar

- Gambar disimpan sekali per item, dengan satu baris `knowledge_document_media`. Semua versi item memakai
  gambar yang sama. Gambar yang tidak lagi dipakai di dokumen tetap disimpan, karena versi lama bisa
  membutuhkannya.
- Bila transaksi gagal, API menghapus objek versi, file asli, dan gambar yang baru diunggah (best effort).

## Pembersih objek yatim

Job River `knowledge_document_orphan_cleanup` berjalan setiap jam (dan saat start) bila
`PALEMO_JOBS=on` dan `PALEMO_OBJECT_STORE_ORPHAN_CLEANUP=on`:

- Job membaca daftar objek di prefix `tenants/` secara bertahap (paling banyak 10 halaman × 1000
  kunci dan 1000 penghapusan per run; posisi daftar diingat di proses).
- Job menghapus objek yang lebih tua dari 2 jam (`knowledge.OrphanMinAge`, termasuk margin selisih
  jam server S3) yang tidak punya baris versi, file asli, working copy, atau gambar di database ini. Ini termasuk objek
  item yang dihapus permanen (baris versinya ikut terhapus lewat cascade). Soft delete Knowledge tidak menghapus
  objek.
- Kunci dengan format lain dan objek milik tenant yang tidak ada di database ini tidak disentuh.
- Sebelum menghapus, job membaca metadata owner objek (`HEAD`). Objek tanpa tanda owner atau
  dengan owner lain tidak pernah dihapus dan dihitung sebagai `foreign` di log. Contohnya salinan
  database yang berbagi bucket, atau dokumen yang dipindahkan sebelum tanda ini ada.
- Akibatnya objek yatim milik salinan database tetap tinggal di bucket. Beri salinan itu prefix
  sendiri (`PALEMO_OBJECT_STORE_PREFIX`) bila objeknya perlu dibersihkan terpisah.
- Bila database dipindahkan dengan dump/restore, identitasnya berubah dan objek lama tidak lagi
  dibersihkan oleh job (aman, tetapi bisa menyisakan objek yatim).

## Dokumen lama dikosongkan oleh `000099`

Migrasi `000099` mengosongkan isi semua dokumen Pengetahuan yang dibuat sebelum format Tiptap: versi, working copy,
komentar, dan daftar gambarnya. Item, akses, bukti KPI, sematan, dan riwayat audit tetap ada. Dokumen lama tidak dikonversi
([0092](../decisions/0092-dokumen-pengetahuan-memakai-tiptap.md)).

Untuk mempertahankan isinya:

1. Cadangkan database dan bucket.
2. Dengan API versi lama, unduh setiap dokumen sebagai DOCX (`GET /knowledge/{knowledge_id}/document`).
3. Isi `PALEMO_OBJECT_STORE_ORPHAN_CLEANUP=off` selama pemindahan.
4. Hentikan API, terapkan migrasi, lalu jalankan API versi baru.
5. Impor DOCX itu ke dokumen yang sama lewat **⋯** › **Impor file Word**.

Riwayat versi tidak ikut kembali. Jumlah yang dikosongkan ditulis sebagai `WARNING` di log PostgreSQL.

## Dokumen lama dihapus oleh `000087`

Migrasi `000087_knowledge_canvas_documents_delete_word_documents` menghapus isi semua dokumen Knowledge yang
dibuat sebelumnya, yaitu dokumen Word dan Markdown.

**Cadangkan database dan bucket sebelum menerapkannya** bila Anda masih membutuhkan dokumen itu. Tidak ada
cara lain untuk mengembalikannya.

| Dihapus | Tetap ada |
|---|---|
| Semua versi dokumen Word, termasuk versi bernama | Item Knowledge: judul, jenis, status, divisi, pembuat, dan tanggal |
| Semua working copy (sesi penyuntingan) | Pengguna dan divisi yang mendapat akses |
| Semua teks Markdown (`body_markdown`) | Tautan bukti check-in KPI ke item itu |
| Komentar di dalam dokumen Word | Riwayat audit dan daftar terakhir dibuka |
| Teks lama di pencarian | Judul di pencarian |

- Item yang isinya dihapus menjadi dokumen kosong, dan versi barisnya naik satu. Draf yang menjadi kosong
  mengikuti aturan draf kosong biasa: draf itu dihapus saat pembuatnya menutupnya tanpa menulis apa pun.
- Jumlah yang dihapus ditulis sebagai `WARNING` di log PostgreSQL. Migrasi tidak menulis baris audit.
- Objek di bucket tidak langsung dihapus. Job
  [pembersih objek yatim](#pembersih-objek-yatim) menghapusnya saat API start dan setiap jam, bila berumur
  lebih dari 2 jam, paling banyak 1000 objek per run. Objek tanpa tanda owner database ini tidak dihapus.
  Matikan `PALEMO_OBJECT_STORE_ORPHAN_CLEANUP` sebelum menerapkan migrasi bila Anda ingin menahan objek lama.
- Migrasi mengunci tabel Knowledge. Hentikan API atau jalankan saat sepi. Bila kunci tidak didapat dalam 5
  detik, migrasi gagal tanpa mengubah apa pun, tetapi versi 87 tercatat dirty. Jalankan
  `make migrate-force V=86`, lalu `make migrate-up`.
- Rollback mengembalikan struktur lama tanpa isi. Rollback menolak (`check_violation`) selama masih ada
  versi, working copy, komentar, atau gambar canvas.

### Database yang tertahan sebelum `000037`

`000037` menolak database yang masih menyimpan byte dokumen di PostgreSQL. Perintah
`palemo-api knowledge migrate-documents` yang disebut di pesan errornya sudah dihapus. Buat ulang database
development itu.
