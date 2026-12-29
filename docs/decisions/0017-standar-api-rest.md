# 0017. Standar API REST

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md)

Bagian yang diganti: `POST /api/v1/events` dihapus. `POST /api/v1/client-errors` tetap berlaku.

## Konteks

API dipakai oleh aplikasi web dan oleh connector. Setiap endpoint harus berperilaku sama untuk
respons, error, idempotensi, konkurensi, dan pagination, mengikuti standar terbuka.

## Keputusan

API memakai REST di atas semantik HTTP dengan OpenAPI 3.1 sebagai kontrak. Amplop
`{data, meta, errors}` dari spec lama tidak dipakai.

| Aspek | Standar | Aturan |
|---|---|---|
| Kontrak | OpenAPI 3.1 | `openapi.yaml` ditulis lebih dulu. Setiap operasi punya `operationId` unik dan stabil, skema bernama (`components/schemas`), dan batas panjang, ukuran, serta enum. |
| Semantik | RFC 9110 | `GET` tanpa efek samping. `PUT` dan `DELETE` idempoten. Create membalas `201` dengan `Location`; `204` tanpa body. |
| Respons sukses | — | Resource dikirim langsung: `{"id": "…", "name": "…"}`. |
| Daftar | Cursor dua arah | `{"items": [...], "next_cursor": "…", "prev_cursor": "…"}`. Cursor bernilai null bila tidak ada halaman berikutnya atau sebelumnya, sehingga tombol **Sebelumnya** tetap benar walau halaman dibuka dari link atau dimuat ulang. Cursor opak, berisi nilai sort dan `id` sebagai tie-breaker. `?cursor=` dipakai untuk kedua arah. `?limit=` bawaan 50, maksimum 100; web memakai 10, 25, atau 50 sesuai `specs/05-security-performance-standards.md`. `total` hanya untuk tabel yang menampilkan jumlah halaman. |
| Error | RFC 9457 Problem Details | `Content-Type: application/problem+json` dengan `type`, `title`, `status`, `detail`, ditambah `code` (stabil, untuk logika klien), `request_id`, dan `errors[{field, code, message}]`. `field` sama dengan nama field request. |
| Request ID | — | Header `X-Request-Id` di setiap respons dan di body error. |
| Idempotensi | IETF draft `Idempotency-Key` | Wajib untuk create dan aksi yang bisa diulang; dideklarasikan di OpenAPI. Scope `(tenant_id, actor_id, key)`. Replay mengirim respons tersimpan; payload berbeda → `422`; masih diproses → `409`. |
| Konkurensi edit | RFC 9110 `ETag` dan `If-Match` | Record yang bisa diedit punya `version`. Update dengan versi usang → `412`. `PATCH` dan `PUT` wajib `If-Match`; tanpa header → `428`. Pengecualian untuk hapus ada di [0002](0002-if-match-pada-hapus.md). |
| Waktu | RFC 3339 | Timestamp UTC, mis. `2026-12-11T09:00:00Z`; tanggal, mis. `2026-12-11`. |
| Rate limit | IETF draft RateLimit headers | `RateLimit` dan `RateLimit-Policy`; `429` dengan `Retry-After`. |
| Penamaan | Zalando RESTful API Guidelines sebagai acuan | Path resource jamak, JSON `snake_case`, ID UUID v7 sebagai string. |
| Versi | Path | `/api/v1`. Versi ini milik v2 dan tidak berhubungan dengan API lama. |
| Auth dan CSRF | Cookie sesi dan `http.CrossOriginProtection` | Tanpa token CSRF; lihat [0011](0011-sesi-di-server-tanpa-token-csrf.md). |

Endpoint yang dibutuhkan aplikasi web, menurut [riset React](../../apps/web/research/react-best-practices.md):

- `GET /api/v1/me` mengembalikan user, tenant, role, `locale` (`en` bawaan atau `id`), dan flag izin
  untuk tampilan. Otorisasi tetap di server. `PATCH /api/v1/me` mengubah `locale`.
- Pesan error untuk user diterjemahkan di web dari `code`, bukan dari `title`.
- `POST /api/v1/client-errors` menerima laporan error browser: pesan, stack terpotong, route, dan
  `request_id` terakhir. Endpoint ini dibatasi ukuran dan rate limit, tanpa data pribadi.
- `POST /api/v1/events` menerima event journey sederhana, mis. `review_submitted`. Nama event dibatasi
  allowlist dan rate limit.
- Markdown dari user divalidasi di server (ukuran, UTF-8, tanpa NUL) lalu disimpan apa adanya. Server
  tidak pernah merendernya atau mengembalikan HTML. Detail ada di
  [Perilaku kontrak khusus](../reference/api-http-behavior.md#perilaku-kontrak-khusus).
- SPA disajikan dari origin yang sama: `index.html` tanpa cache, aset ber-hash di-cache lama, dan header
  keamanan (CSP ketat, `frame-ancestors`, `nosniff`, `Referrer-Policy`).

## Konsekuensi

- Klien web dibuat dengan Orval dari `openapi.yaml`. Generate Orval dijalankan di pemeriksaan API agar
  perubahan kontrak yang memecah web langsung terlihat.
- Riset React menyarankan amplop error, token CSRF di header, dan `409` untuk semua konflik
  idempotensi. Ketiganya tidak diikuti.
- Perilaku rinci tiap aspek ada di [Perilaku HTTP API](../reference/api-http-behavior.md).
