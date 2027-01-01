# Pagar otomatis

Referensi pemeriksaan otomatis Palemo: isi setiap lapis, perkakas yang dipin, dan pengecualian. Kapan setiap perintah
dipakai ada di [Panduan kontribusi](../../CONTRIBUTING.md#pagar-otomatis). Alasannya ada di
[ADR 0099](../decisions/0099-pagar-otomatis-tiga-lapis.md) dan [ADR 0110](../decisions/0110-pagar-dijalankan-lokal-tanpa-ci.md).

## Lapis

| Target | Isi | Butuh |
|---|---|---|
| `make check-fast` | Komentar, format, lint, tipe, kontrak, migrasi, kode hasil generate, terjemahan, rahasia, skrip shell, Dockerfile, Compose, serta tes tanpa database | - |
| `make check-web` | Build production, `routeTree.gen.ts` yang basi, dan anggaran bundel | - |
| `make check-supply` | Celah dependensi Go, web, dan journey; lisensi; rahasia di riwayat git; pengecualian | Jaringan |
| `make check-api` | `go test -race`, lalu tes server dan auth dengan tag `devlogin` dan `TZ=UTC` | Postgres, SeaweedFS |
| `make check` | Keempat target di atas | Postgres, SeaweedFS, jaringan |
| `make check-image` | Membangun dan memindai image production, lalu menaikkan Compose dua kali dari volume kosong dan memulihkan cadangan | Docker, jaringan |
| `make check-red` | Membuktikan setiap pagar menangkap cacat buatan. Kasus tes berdatabase dijalankan terpisah lewat `ONLY`. | Jaringan |
| `make load-env`, `load-data`, `load-run`, `load-budgets`, `load-report` | Uji beban, manual | Docker, mesin yang sepi |

`check-image` tidak termasuk `make check`. Jalankan sebelum rilis dan setelah paket production berubah.

## `check-fast`

- Pemeriksaan berjalan bersamaan, empat sekaligus. `CHECK_JOBS` mengubah jumlahnya.
- Semua pemeriksaan diselesaikan, lalu hanya log yang gagal ditampilkan.
- Anggarannya 120 detik dengan cache hangat. Melewatinya hanya menghasilkan peringatan. `make install`
  mengunduh dan mengompilasi dependensi serta perkakas Go lebih dulu, jadi run pertamanya beberapa menit.
- `api:migrations-unchanged` membandingkan migrasi dengan `origin/v2`. `MIGRATION_BASE` menggantinya.
  Cabang yang tidak ditemukan dihitung gagal.
- `api:test-unit` memilih paket yang tidak bergantung pada `internal/platform/testdb`. Paket lain hanya menjalankan
  `TestStatic*`, dengan alamat database yang sengaja tidak bisa dihubungi.

Daftar pemeriksaan ada di [`scripts/checks/run.ts`](../../scripts/checks/run.ts).

## Paket production

- `repo:hardening` memeriksa hasil `docker-compose config`. Hanya kunci Compose yang tercantum yang boleh dipakai, jadi `ports`,
  `privileged`, dan `devices` ditolak. Setiap layanan wajib membuang semua capability, memakai `no-new-privileges`, root
  filesystem baca-saja, batas proses dan memori, volume bernama, serta jaringan internal `data`. Pengecualian per layanan
  ada di `reviewed` di [`scripts/checks/hardening.ts`](../../scripts/checks/hardening.ts).
- SeaweedFS memakai root filesystem yang bisa ditulis, karena Compose tidak bisa menaruh `configs` berisi teks di container
  baca-saja.
- `repo:dockerfile` mewajibkan digest di setiap image dasar dan `USER` bukan root, serta menolak tag `devlogin`.

## Anggaran bundel

`check-web` mengukur ukuran gzip hasil build dan membandingkannya dengan
[`apps/web/bundle-budget.json`](../../apps/web/bundle-budget.json): JavaScript awal beserta impor statisnya, CSS awal, potongan
lazy terbesar, dan seluruh JavaScript. Naikkan angkanya hanya dengan alasan di deskripsi perubahan.

## Perkakas

`make install` memasang perkakas biner ke `.bin/` menurut [`scripts/tools.lock`](../../scripts/tools.lock). Setiap baris memuat
nama, versi, sistem, arsitektur, URL, dan SHA-256. Unduhan yang tidak cocok ditolak, dan versi dari `PATH` tidak dipakai.

Untuk menaikkan versi, ganti versi, URL, dan SHA-256 di setiap baris perkakas itu. Ambil SHA-256 dari halaman rilis resminya.
Perkakas yang dibangun dari kode Go dipin di `apps/api/tools.mod`
([Toolchain](api-codegen-and-toolchain.md#toolchain-dan-versi-yang-dipin)).

## Celah dan lisensi

- govulncheck memeriksa kode API. osv-scanner memeriksa `go.mod`, `tools.mod`, dan kedua `bun.lock`.
- Bila `api.osv.dev` tidak terjangkau, osv-scanner memakai basis data yang diunduh ke `.bin/osv-db`.
- Lisensi dibaca dari deps.dev. Daftar yang diizinkan ada di [`scripts/checks/licences.ts`](../../scripts/checks/licences.ts).
  Lisensi yang tidak dikenal dihitung gagal.
- Trivy memeriksa setiap image di `compose.production.yaml` untuk celah `HIGH` dan `CRITICAL`.
- gitleaks memeriksa berkas kerja di `check-fast` dan seluruh riwayat di `check-supply`. `.gitleaks.toml` hanya mengecualikan
  nilai tertentu, bukan folder tes. Komentar `gitleaks:allow` diabaikan dan berkas `.gitleaksignore` ditolak.

### Pengecualian

Celah yang belum bisa diperbaiki dicatat di [`scripts/checks/exceptions.json`](../../scripts/checks/exceptions.json):

| Field | Isi |
|---|---|
| `tool` | `osv`, `trivy`, atau `licence` |
| `scope` | `api`, `api-tools`, `web`, `journeys`, `image-palemo`, `image-database`, atau `image-seaweedfs` |
| `id` | ID celah. Untuk `licence`, nama paket. |
| `packages` | Nama paket persis seperti di laporan pemindai. Paket lain dengan ID yang sama tetap menggagalkan pagar. |
| `unusedFix` | Hanya untuk `trivy`, bila perbaikan sudah ada tetapi tidak dipakai: isi `FixedVersion` dari laporan. `reason` menjelaskan sebabnya. |
| `reason` | Mengapa celah itu tidak bisa dipakai untuk menyerang Palemo, atau mengapa belum bisa diperbaiki |
| `expires` | Tanggal terakhir berlaku, paling lama 90 hari |

Pagar gagal bila tanggalnya lewat, celahnya sudah tidak ditemukan, atau versi perbaikan muncul.

## Berkas pagar

Jalankan `make check-red` setelah mengubah salah satu berkas ini:

- `scripts/`, `Makefile`, `apps/api/Makefile`, dan `.gitleaks.toml`
- `Dockerfile` dan `compose.production.yaml`
- `apps/api/cmd/migrationlint/`
- `apps/web/bundle-budget.json`

Dua kasus butuh Postgres dan tidak ikut dijalankan. Bila `check-api` atau migrasi berubah, jalankan juga:

```sh
make check-red ONLY="check-api:test check-api:test-devlogin"
```

## Tambah pagar

1. Tambahkan pemeriksaan ke `scripts/checks/run.ts`, atau target ke `Makefile` bila butuh Docker, jaringan, atau database.
2. Tambahkan cacatnya ke `scripts/checks/red.ts` beserta teks galat yang diharapkan.
3. Jalankan `make check-red ONLY="NAMA"`. Hasilnya harus `MERAH`.
