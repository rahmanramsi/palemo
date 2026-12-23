# Journey Palemo v2 yang direkam (Playwright)

Uji Playwright yang menjalankan setiap user journey Palemo v2 seperti user sungguhan dan merekamnya
(video, screenshot per langkah, trace). Katalog dan aturan ada di [User journey](../docs/journeys/README.md).

## Ringkasan

- Satu file spec per journey: `specs/ID.spec.ts`, dengan `ID` adalah id journey di katalog (mis.
  `J-S1`). Contoh spec: [`specs/J-N2.spec.ts`](specs/J-N2.spec.ts).
- Journey di `paused` pada [`groups.json`](groups.json) tidak ikut dijalankan. Alasannya ada di
  [Journey yang dijeda](../docs/journeys/README.md#journey-yang-dijeda).
- Aplikasi yang diuji berjalan di `http://localhost:8098`: API yang dibangun dengan tag `devlogin`
  ditambah aplikasi web, dari satu origin, memakai database salinan `palemo_v2_journeys`.
- Navigasi hanya lewat UI. Bila tujuan hanya tercapai lewat URL, kontrol tersembunyi, atau teks
  yang menyesatkan, journey gagal dan itu dicatat sebagai cacat aplikasi.

## Prasyarat

- Bun untuk memasang dependensi, dan Node untuk `npx playwright` serta `scripts/report.mjs`.
- Chromium untuk Playwright 1.65.0 (`chromium-1254`): `npx playwright install chromium` bila belum ada.
- Postgres Palemo v2 berjalan di container `palemo_v2_postgres` dengan database `palemo_v2` yang
  sudah dimigrasi dan di-seed (lihat Mulai cepat di [README API](../api/README.md)).
- File `v2/api/.env`. Skrip membaca rahasia dari file itu saat berjalan dan tidak pernah mencetaknya.
- `ffmpeg` untuk mengubah rekaman menjadi MP4 (default `/opt/homebrew/bin/ffmpeg`).
- Object store Palemo v2 (container `palemo_v2_seaweedfs`) yang sama dengan dev. API uji memakai
  prefix kunci sendiri, sehingga dokumen yang dibuat journey tidak bercampur dengan objek dev.

Lingkungan uji tidak boleh menyentuh database `palemo_v2` secara langsung, Postgres aplikasi lama di
port 5432, API dev di port 8081, atau server dev Vite yang dipakai untuk pengembangan (port 5180).

## Menjalankan journey

1. Pasang dependensi dengan `bun install`.
2. Opsional: reset database uji dengan `scripts/api.sh stop && scripts/reset-db.sh`. Isi reset ada di
   [Database dan object store uji](../docs/reference/journeys-config-and-recording.md#database-dan-object-store-uji).
3. Jalankan aplikasi uji dengan `scripts/api.sh start`. Perintah ini membangun API dan salinan web
   bila belum ada, lalu menunggu `/readyz`.
4. Jalankan satu journey dengan `npx playwright test specs/J-S1.spec.ts`. Journey berjalan di desktop,
   dan juga di ponsel bila spec-nya bertanda `@mobile`.

5. Buat laporan dengan `node scripts/report.mjs`, lalu buka `index.html` di direktori output dengan
   protokol `file://`.

Untuk iterasi tanpa jeda, jalankan `JOURNEY_PACE=fast npx playwright test specs/ID.spec.ts --project=desktop`.
Rekaman yang dibagikan selalu dibuat dalam mode manusiawi (tanpa `JOURNEY_PACE`).

## Menjalankan paralel

Mode pool membagi journey ke beberapa worker: `scripts/pool.sh up N`, lalu
`JOURNEY_WORKERS=N JOURNEY_PACE=fast npx playwright test`, lalu `scripts/pool.sh down`. Setiap worker
punya API, database, dan prefix object store sendiri. Langkah, lock pool, dan jumlah worker ada di
[Jalankan journey secara paralel](../docs/how-to/run-journeys-parallel.md).

## Perintah umum

| Perintah | Fungsi |
|---|---|
| `scripts/api.sh status` / `start` / `stop` | Menampilkan status `/readyz`, menjalankan, atau menghentikan API uji di `127.0.0.1:8098`. |
| `scripts/api.sh build` | Membangun binary API dengan tag `devlogin`. |
| `scripts/api.sh web` | Membangun salinan web mode development ke `.web-dist/`. Jalankan ulang setelah kode web berubah. |
| `scripts/reset-db.sh` | Membuat ulang database `palemo_v2_journeys`, menjalankan migrasi dan devseed, menyimpan Operations sebagai divisi aktif akun dev, lalu menyalin dokumen knowledge ke prefix uji. `JOURNEYS_DB` mengganti nama database (harus berawalan `palemo_v2_journeys`). |
| `scripts/pool.sh up [N]` | Menyiapkan pool `N` worker dengan database dan API baru. |
| `scripts/pool.sh status` | Menampilkan pemegang lock, run aktif, status setiap worker, dan template. |
| `scripts/pool.sh run -- ARGS` | Menjalankan Playwright di pool. |
| `scripts/pool.sh down` | Mematikan API pool, menghapus database worker, dan melepas lock. |
| `npx playwright test --project=desktop` | Menjalankan semua journey di desktop. |
| `bun run test:mobile` | Menjalankan journey bertanda `@mobile` di ponsel. |
| `bun run test:regression` | Menjalankan uji regresi komponen di `regression/` pada aplikasi uji yang sama. |
| `bash scripts/lint-goto.sh` | Memeriksa aturan navigasi spec. Wajib lulus. |
| `npx tsc --noEmit -p .` | Memeriksa tipe. |
| `node scripts/report.mjs` | Membuat `results.json` dan `index.html` dari record. |

## Output

Semua artefak ditulis ke `JOURNEYS_OUT`, di luar repo:

| Path | Isi |
|---|---|
| `videos/ID-SLUG-LEBAR.mp4` | Video H.264 (yuv420p, faststart). |
| `shots/ID-PROYEK/NN-SLUG.png` | Screenshot per langkah. Langkah yang gagal berakhiran `-GAGAL`; `99-akhir-*` berisi banner akhir. |
| `records/ID-PROYEK.json` | Record langkah dan waktu. |
| `traces/ID-PROYEK.zip` | Trace Playwright. Buka dengan `npx playwright show-trace PATH`. |
| `results.json`, `index.html` | Laporan gabungan dari `scripts/report.mjs`. |

`ID` adalah id journey (mis. `J-S4`), `SLUG` judul journey sebagai slug, `LEBAR` lebar viewport
(`1280` atau `360`), `PROYEK` `desktop` atau `mobile`, dan `PATH` path file trace.

`test-results/` (satu worker) dan `test-results-pool/` (mode pool) adalah direktori kerja Playwright dan
dikosongkan setiap kali uji berjalan. Log API ada di `api-8098.log`, dan di `pool/api-PORT.log` untuk mode pool.

## Tempo rekaman

Rekaman meniru tempo orang sungguhan: kursor meluncur, teks diketik per karakter, dan ada jeda membaca.
Rinciannya ada di [Tempo rekaman](../docs/reference/journeys-config-and-recording.md#tempo-rekaman).

## Dokumen terkait

- [Tulis spec journey](../docs/how-to/write-journey-spec.md), termasuk uji regresi komponen
- [Jalankan journey secara paralel](../docs/how-to/run-journeys-parallel.md)
- [Konfigurasi dan rekaman journey](../docs/reference/journeys-config-and-recording.md)
- [Pemecahan masalah](../docs/how-to/troubleshooting.md)
- [Panduan kontribusi](../CONTRIBUTING.md)
