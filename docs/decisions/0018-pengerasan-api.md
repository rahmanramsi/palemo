# 0018. Pengerasan API dari riset

Status: Diterima, diganti sebagian oleh [0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)

## Konteks

Analisis celah di [riset praktik terbaik API](../../apps/api/research/api-best-practices.md) membandingkan
rencana awal API dengan praktik industri. Semua usulan prioritas P0 sampai P2 di bagian (a) riset itu
diadopsi. Halaman ini mencatat usulan yang mengubah keputusan lain.

## Keputusan

- **Visibilitas baca**: staff dan supervisor hanya membaca objective, KPI, project, dan task divisi
  tempat mereka menjadi anggota atau supervisor. Manager dan admin membaca semua divisi. Tidak boleh
  membaca → `404`; boleh membaca tetapi tidak boleh beraksi → `403`. Daftar memfilter di SQL dengan
  predikat yang sama. Knowledge memakai aturan berbaginya sendiri.
- **Sesi**: perubahan role, status, dan penugasan berlaku segera. Rinciannya ada di
  [0011](0011-sesi-di-server-tanpa-token-csrf.md).
- **HTTP**: semua `/api/v1` mengirim `Cache-Control: no-store`, tanpa CORS. Header rate limit memakai
  sintaks draft-12 (`RateLimit: default;a=…;w=…`, `RateLimit-Policy: default;q=…;w=…`) dan bersifat
  informatif; kontrak stabilnya `429` dengan `Retry-After`. Rate limit berlaku per kelas endpoint. IP
  klien hanya diambil dari `TRUSTED_PROXY_CIDRS`. `ETag` hanya untuk `If-Match`; tidak ada `304`.
  Cursor memuat hash filter dan versi (`400 invalid_cursor`).
- **Idempotensi**: key, mutasi, audit, dan respons berada di satu transaksi. Menunggu key dibatasi
  `lock_timeout` → `409`, sehingga key tidak bisa macet di status diproses.
- **Kontrak user**: `GET /users` khusus admin. `GET /people` mengembalikan ringkasan untuk picker.
- **Timeout**: deadline handler 10 detik, atau 20 detik untuk rute mahal. PostgreSQL memakai
  `statement_timeout` 5 detik, `lock_timeout` 2 detik, `transaction_timeout` 15 detik, dan
  `idle_in_transaction_session_timeout`, juga lewat `ALTER ROLE palemo_app SET …`.
- **Health**: `/livez` (tanpa database) dan `/readyz` (dengan database; `503` saat shutdown)
  menggantikan `/health`. Ada jeda drain 5 detik sebelum `Shutdown`.
- **Otorisasi**: `Decide(principal, action, resource)` terpusat. Setiap route wajib mendeklarasikan
  kebijakannya saat registrasi. RLS hanya untuk tenant. View memakai `security_invoker`.
- **Penjaga otomatis**: tes katalog RLS (semua tabel tenant ber-RLS dan `FORCE`), tes paritas route ↔
  OpenAPI, lint OpenAPI (vacuum atau Redocly), `oasdiff breaking`, dan fuzz decoder serta cursor.
- **Struktur kerja**: PIC hanya mengubah realisasi lewat `PUT /kpis/{id}/actual`. Objective tahun lalu
  hanya bisa dibaca, kecuali oleh admin. Baris objective dikunci saat bobot KPI berubah. Transisi
  status task mengikuti tabel transisi. Migrasi mengikuti aturan aman (expand/contract,
  `lock_timeout`, `NOT VALID` lalu `VALIDATE`). KPI otomatis dihitung dengan satu query agregat per
  halaman.
- **Review dan dashboard**: kelayakan reviewer dihitung ulang saat keputusan. Dashboard memakai rate
  limit kelas mahal dan `SET LOCAL statement_timeout`. Klien Ecopa memakai timeout dan batas ukuran
  respons.
- **Audit**: before/after hanya memuat field bisnis yang berubah, tanpa email atau nama. Retensi
  mengikuti standar Ecopa: per organisasi, bawaan 365 hari, rentang 30–3650 hari. `audit_events` tidak
  dipartisi di v1, karena retensi yang berbeda per tenant tidak cocok dengan drop partisi bulanan.
  Tabel memakai indeks `(tenant_id, created_at)` dan penghapusan bertahap.

## Konsekuensi

- Nilai dan perilaku rinci ada di [Perilaku HTTP API](../reference/api-http-behavior.md),
  [Konfigurasi API](../reference/api-config.md), dan [Konkurensi dan urutan lock](../explanation/concurrency-and-locks.md).
- Pekerjaan pra-produksi berikut belum dijadwalkan: backup PITR dan uji restore, SLO awal, tabel
  retensi data, runbook insiden UU PDP (3×24 jam), serta ekspor dan anonimisasi data subjek.
