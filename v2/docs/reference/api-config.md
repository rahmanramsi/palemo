# Konfigurasi API

Referensi variabel lingkungan API Palemo v2 dan timeout role database `palemo_app`.

## Variabel lingkungan

Konfigurasi dibaca sekali di `main`, divalidasi, dan API langsung berhenti bila ada nilai yang salah.
Rahasia tidak pernah dicatat di log. `DATABASE_URL` ditampilkan dengan password tersamar.

Nilai dev ada di `v2/api/.env.example`. Bila `.env` tidak ada, target `make` memakai file itu.

| Variabel | Default | Keterangan |
|---|---|---|
| `APP_ENV` | wajib | `development`, `test`, atau `production`. |
| `HTTP_ADDR` | `127.0.0.1:8081` | Alamat listen. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, atau `error`. |
| `DATABASE_URL` | wajib | Koneksi runtime sebagai `palemo_app` (bukan owner, `NOBYPASSRLS`). API menolak start sebagai superuser atau role `BYPASSRLS`. |
| `MIGRATE_DATABASE_URL` | — | Koneksi `palemo_owner`. Hanya dipakai target migrasi dan tes, tidak pernah oleh API. |
| `TRUSTED_ORIGINS` | kosong | Daftar `scheme://host[:port]` dipisah koma yang diizinkan `http.CrossOriginProtection`, mis. server dev Vite. Di produksi hanya `https`. |
| `TRUSTED_PROXY_CIDRS` | kosong | Daftar CIDR atau IP reverse proxy yang header `X-Forwarded-For`, `X-Forwarded-Proto` (untuk HSTS), dan `X-Request-Id`-nya dipercaya. Bila kosong, IP klien adalah peer TCP dan `X-Request-Id` selalu dibuat baru. |
| `DB_MAX_CONNS` | `10` | 1–200. |
| `DB_STATEMENT_TIMEOUT` | `5s` | Dikirim sebagai RuntimeParams pool, lapisan kedua setelah `ALTER ROLE palemo_app SET …` di `deploy/postgres`. |
| `DB_LOCK_TIMEOUT` | `2s` | Harus lebih kecil dari `DB_STATEMENT_TIMEOUT`. |
| `DB_TRANSACTION_TIMEOUT` | `15s` | Harus sama dengan atau lebih besar dari `DB_STATEMENT_TIMEOUT`. |
| `DB_IDLE_IN_TX_TIMEOUT` | `30s` | |
| `DB_CONNECT_TIMEOUT` | `5s` | |
| `HTTP_HANDLER_TIMEOUT` | `10s` | Deadline konteks per request, harus lebih kecil dari `HTTP_WRITE_TIMEOUT`. Route mahal mendapat 20 detik lewat `server.Options.RouteTimeouts` di `cmd/api/main.go`: `GET /dashboard/overview`, `GET /dashboard/divisions/{division_id}`, dan `GET /dashboard/workload`. |
| `HTTP_MAX_BODY_BYTES` | `1048576` | Batas global (webhook Ecopa memakai sampai 1 MiB). Setiap operasi `/api/v1` dibatasi 64 KiB (`413 payload_too_large`), kecuali `createTask` 512 KiB, `reportClientError` 16 KiB, `putKnowledgeDocumentContent` 32 MiB, dan `addKnowledgeDocumentMedia` 20 MiB (`internal/api/handlers/telemetry.go`). |
| `HTTP_READ_HEADER_TIMEOUT` | `5s` | Nilai nol berarti tanpa batas, jadi semua timeout HTTP ditulis eksplisit. |
| `HTTP_READ_TIMEOUT` | `15s` | |
| `HTTP_WRITE_TIMEOUT` | `30s` | |
| `HTTP_IDLE_TIMEOUT` | `60s` | |
| `SHUTDOWN_DRAIN_DELAY` | `5s` | Saat SIGINT atau SIGTERM, `/readyz` membalas `503` selama durasi ini sebelum `Server.Shutdown` (0–1 menit; 0 menonaktifkan). |
| `HTTP_SHUTDOWN_TIMEOUT` | `20s` | Deadline `Server.Shutdown` untuk request yang sedang berjalan. |
| `GOMEMLIMIT` | tanpa batas | Batas memori lunak runtime Go. Isi di deployment, di bawah batas memori proses (minimal 1,5 GB). Lihat [Memori server](../how-to/document-editor.md#memori-server). |
| `PALEMO_JOBS` | `on` | `on` menjalankan worker River dan job berkala (pembersihan, penghapusan audit sesuai retensi, rekonsiliasi Ecopa) di proses ini; `off` hanya menyisipkan job. |
| `WEB_DIST_DIR` | `../web/dist` | Direktori build SPA, relatif terhadap direktori kerja `v2/api`. Bila tidak ada, API mencatat peringatan dan path non-API membalas `404`. |
| `PALEMO_CANVAS_EDITOR_DIR` | `.canvas-editor` | File canvas-editor yang disajikan di `/canvas-editor/`, dipasang dengan `v2/web/scripts/canvas-editor/install.sh`. Bila `manifest.json` atau file yang disebutnya tidak ada, API tidak mau start di luar `development`; di `development` API mencatat peringatan dan `/canvas-editor/` membalas `404`. Lihat [Siapkan editor dokumen](../how-to/document-editor.md). |
| `SESSION_IDLE_TIMEOUT` | `60m` | Batas idle sesi (1 menit–24 jam). |
| `SESSION_ABSOLUTE_TIMEOUT` | `12h` | Batas absolut sesi (1 menit–30 hari), tidak boleh lebih kecil dari batas idle. |
| `PALEMO_PUBLIC_ORIGIN` | lihat `.env.example` | Origin publik aplikasi, dipakai integrasi Ecopa. |
| `PALEMO_SECRET_KEYS` | lihat `.env.example` | Kunci enkripsi rahasia integrasi. Ini rahasia: jangan pernah di-commit atau dicatat di log. |
| `PALEMO_OIDC_PKCE` | `auto` | `auto` mengirim PKCE bila discovery IdP mengiklankannya; `off` tanpa PKCE. |
| `PALEMO_ECOPA_ALLOW_INSECURE_HTTP` | `false` | Mengizinkan origin dan URL Ecopa `http`. Ditolak di luar development. |
| `PALEMO_DB_OWNER_URL` | `MIGRATE_DATABASE_URL` | Koneksi owner untuk subperintah CLI `ecopa`. |
| `PALEMO_OBJECT_STORE_ENDPOINT` | wajib | Endpoint API S3 `scheme://host[:port]` tanpa path, kredensial, atau query. Di luar `development` dan `test` wajib `https`. Dev: `http://127.0.0.1:58333`. |
| `PALEMO_OBJECT_STORE_REGION` | `us-east-1` | Region tanda tangan SigV4. |
| `PALEMO_OBJECT_STORE_BUCKET` | wajib | Bucket dokumen knowledge (nama bucket S3 yang sah). Dev: `palemo-knowledge`. |
| `PALEMO_OBJECT_STORE_ACCESS_KEY` | wajib | Access key identitas S3. Dicatat di log hanya sebagai `credentials_set`. |
| `PALEMO_OBJECT_STORE_SECRET_KEY` | wajib | Secret key identitas S3 (8–512 karakter; minimal 20 di luar `development`/`test`). Di luar `development`/`test`, nilai contoh dari repo (`palemo_s3_dev`, `palemo_s3_dev_secret`, `change-me-dev-only`) ditolak saat start. Ini rahasia: jangan pernah di-commit atau dicatat di log. |
| `PALEMO_OBJECT_STORE_PREFIX` | kosong | Namespace kunci di dalam bucket (sampai 4 segmen huruf kecil, angka, `-`). Semua kunci objek diawali nilai ini. |
| `PALEMO_OBJECT_STORE_CREATE_BUCKET` | `true` | Membuat bucket saat start bila belum ada. Bila `false` dan bucket tidak ada, API berhenti. |
| `PALEMO_OBJECT_STORE_ORPHAN_CLEANUP` | `on` | Menjalankan job pembersih objek yatim (lihat [Siapkan object storage dokumen Knowledge](../how-to/object-storage.md)). Job hanya menghapus objek yang ditandai milik database ini, jadi aman untuk salinan database yang berbagi bucket. `off` mematikannya sepenuhnya. |

Untuk pembatas body per operasi dan deadline per route, lihat
[Perilaku HTTP API](api-http-behavior.md#rantai-request).

## Timeout role `palemo_app`

Timeout `palemo_app` dipasang per role, bukan per database, sehingga juga berlaku di database klon tes:

| Setelan | Nilai |
|---|---|
| `statement_timeout` | 5 detik |
| `lock_timeout` | 2 detik |
| `transaction_timeout` | 15 detik |
| `idle_in_transaction_session_timeout` | 30 detik |

Setelan ini ada di `deploy/postgres/initdb/01-roles.sh`, bukan di migrasi, karena `ALTER ROLE`
membutuhkan superuser atau `CREATEROLE`. Pool API juga mengirim nilai yang sama sebagai runtime
parameter dari variabel `DB_*`.

Untuk memasang ulang setelan ini di volume dev yang sudah ada, jalankan skrip admin sebagai superuser
dari `v2/api`:

```sh
docker exec -i palemo_v2_postgres psql -U postgres -d palemo_v2 < deploy/postgres/admin/app-role-timeouts.sql
```
