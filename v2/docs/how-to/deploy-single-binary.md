# Deploy biner tunggal

Satu biner API Palemo v2 menyajikan API, aplikasi web, dan file editor dokumen dari satu origin. Panduan ini
menjelaskan cara membangun biner produksi, menjaga biner itu tanpa login dev, dan menguji penyajian web. Untuk memasang
Palemo di server, pakai [Deploy dengan Dokploy](deploy-dokploy.md).

## Bangun biner produksi

Bila database berisi dokumen dari sebelum migrasi `000087`, cadangkan database dan bucket sebelum
menerapkan migrasi. Migrasi itu menghapus isi dokumen lama; lihat
[Dokumen lama dihapus oleh `000087`](object-storage.md#dokumen-lama-dihapus-oleh-000087).

Jalankan langkah berikut:

1. Bangun aplikasi web dari `v2/web`:

   ```sh
   bun run build
   ```

2. Bangun biner API dari `v2/api`:

   ```sh
   make build
   ```

   `make build` menghasilkan `bin/api` tanpa tag `devlogin`. Biner hanya berisi stub yang membalas `404`
   untuk `POST /api/v1/auth/dev-login`.

3. Jalankan `bin/api` dengan `APP_ENV=production` dan variabel di [Konfigurasi API](../reference/api-config.md).
   `WEB_DIST_DIR` (default `../web/dist`) relatif terhadap direktori kerja. Pasang editor
   dokumen di `PALEMO_CANVAS_EDITOR_DIR` lebih dulu; tanpa file itu API berhenti saat start. Lihat
   [Siapkan editor dokumen](document-editor.md).

4. Beri proses API memori minimal 1,5 GB dan isi `GOMEMLIMIT` di bawah batas itu, mis.
   `GOMEMLIMIT=1200MiB`. Alasannya ada di [Memori server](document-editor.md#memori-server).

## Jaga biner produksi tanpa login dev

`securitytest.TestProductionBinaryHasNoDevLogin` memastikan simbol query login dev
(`GlobalFindActiveUserByEmailForDevLogin`) tidak ada di biner produksi. Linker Go mempertahankan
seluruh tabel method `*q.Queries`, termasuk query khusus login dev, bila nilai `*q.Queries` bisa
dijangkau dari heap, dipakai sebagai method value, atau muncul di signature tipe fungsi.

Karena itu, ikuti pola berikut:

- Callback service menerima `pgx.Tx`, bukan `*q.Queries`, lalu memanggil `q.New(tx)` sendiri.
  Contohnya `authorizeAndScope` di `activity` dan callback `inTx` di `dashboard`.
- Closure otorisasi check-in (`authorizeCheckin`) menerima baris KPI yang sudah dikunci, bukan
  `*q.Queries`.
- Struct yang hidup di heap tidak menyimpan `*q.Queries`. `webhook` membangun `q.New(r.tx)` per
  pemanggilan (`run.qs`), `knowledge` membaca gambar dokumen lewat `rangeReaderAt` di luar transaksi, dan setiap
  langkah `maintenance.Cleanup` membangun `q.New` sendiri.

## Uji aplikasi web dari origin yang sama

Untuk menguji penyajian SPA di `http://localhost:8081` dengan API dev, jalankan langkah berikut dari
`v2/api`:

1. Bangun aplikasi web:

   ```sh
   (cd ../web && bun run build)
   ```

2. Jalankan API:

   ```sh
   make run
   ```

3. Buka `http://localhost:8081`.

Perilaku penyajian adalah sebagai berikut:

- `/api/*`, `/auth/*`, `/oidc/*`, `/webhooks/*`, `/livez`, dan `/readyz` tidak pernah dijawab
  dengan `index.html`. Path yang tidak dikenal atau method yang salah mendapat problem `404` atau
  `405`.
- `index.html` dan route klien dikirim dengan `no-cache` dan CSP ketat (tanpa `unsafe-inline` dan
  `unsafe-eval`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`). Kebijakan
  lengkapnya ada di `buildCSP` dalam `internal/web/web.go`.
- Aset ber-hash `/assets/*` dikirim `immutable` selama satu tahun. Aset yang tidak ada mendapat
  `404`, tidak pernah HTML.
- Route klien (deep link seperti `/tasks/…`) mendapat `index.html` hanya bila request menerima
  `text/html`, seperti browser. `curl` tanpa `-H 'Accept: text/html'` mendapat problem+json `404`.
- HSTS hanya dikirim lewat TLS atau bila proxy tepercaya mengirim `X-Forwarded-Proto: https`.
- File dibaca lewat `os.Root` pada direktori dist, sehingga OS menolak traversal dan symlink yang
  keluar dari direktori itu. `index.html` dimuat ulang bila waktu modifikasinya di disk berubah.

Untuk hot reload, pakai server dev Vite (`cd ../web && bun run dev`), yang meneruskan `/api` dan
`/canvas-editor` ke API.
