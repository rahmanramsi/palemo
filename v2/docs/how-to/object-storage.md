# Siapkan object storage dokumen Knowledge

Byte dokumen Knowledge (`.docx`/`.docm`) disimpan di object storage lewat API S3, bukan di
PostgreSQL. Database menyimpan metadata dan daftar versinya. Di development dipakai SeaweedFS dari
`compose.yaml`; di produksi endpoint S3 apa pun yang mendukung path-style addressing.

Batas unggah dan unduh dokumen ada di [Siapkan editor Wordcraft](wordcraft-editor.md). Variabel
`PALEMO_OBJECT_STORE_*` ada di [Konfigurasi API](../reference/api-config.md).

## Jalankan SeaweedFS

Jalankan perintah berikut dari `v2/api`:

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

- Setiap penyimpanan dokumen (`putKnowledgeDocument`) dan setiap pemulihan
  (`restoreKnowledgeDocumentVersion`) membuat satu baris `knowledge_document_versions` dan satu
  objek baru dengan kunci `tenants/{tenant_id}/knowledge/{item_id}/versions/{version_id}`.
  `version_id` adalah UUIDv7 yang dibuat API sebelum unggah. Kunci tidak memuat data pengguna, dan
  objek tidak pernah ditimpa.
- File hanya bisa dibaca lewat API, dengan otorisasi dan RLS yang sama dengan detail Knowledge.
  API tidak memberi presigned URL ke browser.
- Urutan simpan: validasi dan ekstraksi → unggah objek → transaksi (kunci item, `If-Match`, sisipkan
  versi, ganti pointer `knowledge_documents.current_version_id`, teks pencarian, audit).
- Bila transaksi gagal sebelum `COMMIT`, API menghapus objek yang baru diunggah (best effort). Bila
  galat terjadi saat `COMMIT` (hasilnya tidak pasti), objek dibiarkan. Pembersih objek yatim
  menghapusnya nanti hanya bila baris versinya memang tidak ada.
- Pemulihan menyalin objek di sisi server (`CopyObject`) di dalam transaksi idempotensi.
- Setiap objek yang ditulis API atau CLI pemindahan diberi metadata `x-amz-meta-palemo-owner` berisi
  identitas database (`system_identifier` cluster dan OID database). Salinan database (mis.
  `CREATE DATABASE … TEMPLATE`, atau restore ke cluster lain) mendapat identitas berbeda.
- Unduhan dibuka dalam batas deadline handler (paling lama 10 detik untuk `HEAD`/`GET` awal; galat
  `503 timeout` bila lewat). Setelah objek terbuka, isi distream sampai selesai walau melewati
  deadline handler.
- Galat S3 tidak pernah dikirim ke klien (`500` generik) dan dicatat tanpa kunci atau secret.
- Klien: `minio-go` v7, path-style, SigV4, timeout dial 5 detik, timeout header respons 30 detik,
  timeout per operasi 30 detik (unggah 3 menit), dan paling banyak 3 percobaan ulang.

### Tabel `knowledge_document_versions`

- Satu baris per penyimpanan atau pemulihan, dengan kolom `id` (UUIDv7, dibuat API sebelum
  unggah), `tenant_id`, `item_id`, `number` (1, 2, 3, … per item), `object_key`, `media_type`,
  `size_bytes`, `sha256`, `extraction_status`, `reading`, `document_text`,
  `restored_from_version_id`, `created_by`, dan `created_at`.
- `object_key` di-CHECK sama dengan `tenants/{tenant_id}/knowledge/{item_id}/versions/{id}`.
- `UNIQUE (tenant_id, item_id, number)` juga menjadi indeks daftar versi (scan mundur untuk urutan
  terbaru dulu). `number` berikutnya dihitung `max + 1` saat item dikunci `FOR UPDATE`.
- FK komposit tenant ke `knowledge_items` (`ON DELETE CASCADE`), ke `users`, dan ke versi asal pada
  item yang sama. RLS `ENABLE` + `FORCE` dengan policy `tenant_isolation`.
- Versi terkini: `knowledge_documents.current_version_id` (FK komposit ke versi item yang sama).
  Metadata dokumen yang dibaca API selalu diambil lewat pointer ini.
- Grant `palemo_app` pada tabel ini ada di
  [Konvensi database](../reference/db-conventions.md#grant-terbatas).

## Pembersih objek yatim

Job River `knowledge_document_orphan_cleanup` berjalan setiap jam (dan saat start) bila
`PALEMO_JOBS=on` dan `PALEMO_OBJECT_STORE_ORPHAN_CLEANUP=on`:

- Job membaca daftar objek di prefix `tenants/` secara bertahap (paling banyak 10 halaman × 1000
  kunci dan 1000 penghapusan per run; posisi daftar diingat di proses).
- Job menghapus objek yang lebih tua dari 2 jam (`knowledge.OrphanMinAge`, termasuk margin selisih
  jam server S3) yang tidak punya baris versi di database ini. Ini termasuk objek item yang dihapus
  permanen (baris versinya ikut terhapus lewat cascade). Soft delete Knowledge tidak menghapus
  objek.
- Kunci dengan format lain dan objek milik tenant yang tidak ada di database ini tidak disentuh.
- Sebelum menghapus, job membaca metadata owner objek (`HEAD`). Objek tanpa tanda owner atau
  dengan owner lain tidak pernah dihapus dan dihitung sebagai `foreign` di log. Contohnya salinan
  database yang berbagi bucket, atau dokumen yang dipindahkan sebelum tanda ini ada.
- Akibatnya objek yatim milik salinan database tetap tinggal di bucket. Beri salinan itu prefix
  sendiri (`PALEMO_OBJECT_STORE_PREFIX`) bila objeknya perlu dibersihkan terpisah.
- Bila database dipindahkan dengan dump/restore, identitasnya berubah dan objek lama tidak lagi
  dibersihkan oleh job (aman, tetapi bisa menyisakan objek yatim).

## Pindahkan dokumen lama dari PostgreSQL

Dokumen yang tersimpan sebelum migrasi `000036` masih berada di kolom `knowledge_documents.content`.
CLI pemindahan memakai koneksi owner `PALEMO_DB_OWNER_URL` atau `MIGRATE_DATABASE_URL`, dan konteks
tenant diatur per tenant.

Ikuti urutan berikut dari `v2/api`:

1. Terapkan hanya `000036`. Migrasi ini membuat tabel versi dan pointer, dan menjadikan `content`
   beserta kolom metadata lama nullable. `make migrate-up` juga menerapkan `000037`, jadi pakai
   versi target eksplisit:

   ```sh
   set -a; . ./.env; set +a
   .bin/migrate -path db/migrations -database "$MIGRATE_DATABASE_URL" goto 36
   ```

2. Pindahkan dokumen dan verifikasi:

   ```sh
   go build -o bin/palemo-api ./cmd/api
   set -a; . ./.env; set +a
   bin/palemo-api knowledge migrate-documents --dry-run
   bin/palemo-api knowledge migrate-documents
   bin/palemo-api knowledge verify-documents
   ```

   Ulangi `migrate-documents` sampai `unmigrated_after=0`. CLI harus selesai sebelum API baru
   melayani pengguna, karena baris lama tanpa pointer terbaca sebagai "tanpa dokumen" oleh API
   baru.

3. Ganti biner API.
4. Ulangi `migrate-documents`. Hasilnya harus `moved=0`.
5. Terapkan `000037`.

Biner API baru berjalan benar di skema `000036` maupun `000037`. API baru tidak menulis `content`.
Di skema `000036`, trigger `knowledge_documents_legacy_write` mengosongkan pointer bila biner lama
menulis dokumen baru (SHA-256 berubah tanpa pointer berubah), sehingga baris itu kembali perlu
dipindah.

### Perilaku CLI pemindahan

- `migrate-documents` mengunggah setiap dokumen yang belum punya versi dengan SHA-256 yang sama,
  membaca objeknya kembali dan membandingkan SHA-256, lalu menyisipkan versi (nomor berikutnya,
  penulis dan waktu dari baris lama) dan mengisi pointer. Perintah ini idempoten: run berikutnya
  memindahkan `0`.
- Keluarannya berisi `documents_before`/`documents_after`, `versions_before`/`versions_after`,
  `candidates`, `moved`, `superseded`, `skipped`, `failed`, dan `unmigrated_after`. Exit code `1`
  bila ada yang gagal atau `unmigrated_after` lebih dari `0`.
- `verify-documents` membaca setiap objek versi dan membandingkan SHA-256 dengan baris versinya
  (`mismatched` dan `missing` harus `0`).
- Pada skema `000037` (kolom `content` sudah dihapus), `migrate-documents` melaporkan `0` tanpa
  error.

## Terapkan dan rollback `000037`

- Up menghapus trigger dan kolom `content`, `media_type`, `size_bytes`, `sha256`,
  `extraction_status`, `reading`, dan menjadikan `current_version_id` `NOT NULL`.
- Up gagal dengan `SQLSTATE 23514` dan pesan `N knowledge document(s) are not yet in object storage
  with a verified version; run "palemo-api knowledge migrate-documents" first` bila masih ada baris
  tanpa pointer, atau baris dengan `content` yang SHA-256-nya tidak punya versi pada item itu.
  Database lalu berstatus dirty di versi 37. Untuk memulihkan, jalankan CLI
  `migrate-documents`, lalu `make migrate-force V=36`, lalu ulangi migrasi.
- Down mengembalikan kolom itu sebagai nullable (CHECK dan trigger yang sama dengan `000036`) tanpa
  isi. Byte dokumen tetap di object storage dan tetap dilayani lewat pointer; tidak ada data yang
  dikembalikan ke PostgreSQL.
- Down `000036` menolak (`check_violation`) bila ada dokumen yang hanya ada di object storage
  (`content IS NULL`), karena rollback itu akan kehilangan dokumen. Setelah penolakan, versi 35
  berstatus dirty. Pulihkan dengan `make migrate-force V=36`.

Alasan rollback tidak mengembalikan byte ke PostgreSQL ada di
[ADR 0003](../decisions/0003-rollback-migrasi-000037.md).
