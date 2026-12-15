# Jalankan journey secara paralel

Mode pool membagi journey ke beberapa worker Playwright agar run penuh lebih cepat. Prasyarat dan run
satu worker ada di [README journeys](../../journeys/README.md).

## Sumber daya per worker

Worker `i` (0, 1, …) memakai sumber daya berikut sendiri, sehingga data yang dibuat satu journey tidak
terlihat oleh worker lain:

| Sumber daya | Nilai untuk worker `i` |
|---|---|
| Database | `palemo_v2_journeys_i`, klon dari template `palemo_v2_journeys_tpl` |
| API | `http://localhost:810i` (port `8100` + `i`), binary `.bin/palemo-api-pool` |
| Prefix object store | `journeys/wi/` |
| Log API | `pool/api-810i.log` di `JOURNEYS_OUT` |

Fixture `baseURL` di `lib/journey.ts` memilih port dari `testInfo.parallelIndex`. Playwright membagi
pekerjaan per file spec. Satu spec selalu berjalan utuh di satu worker, sedangkan proyek `desktop` dan
`mobile` dari spec yang sama bisa berjalan di worker berbeda.

Mode pool tidak memakai port `8098` dan database `palemo_v2_journeys`. Karena itu, `scripts/api.sh`
tetap bisa dipakai untuk run satu worker di saat yang sama.

## Jalankan semua journey di pool

Jalankan perintah berikut dari `v2/journeys`:

1. Siapkan pool dengan `N` worker (default 4, maksimal 6):

   ```sh
   scripts/pool.sh up N
   ```

   Perintah ini mengambil lock pool, membangun binary API sekali, dan menyalin build web ke
   `.bin/pool/web`. Lalu template `palemo_v2_journeys_tpl` disiapkan:

   - Bila template belum ada, template dibuat dengan `scripts/reset-db.sh` (restore, penyesuaian KPI,
     dan migrasi).
   - Bila template sudah ada, hanya migrasi baru yang dijalankan.
   - Tambahkan `--fresh-tpl` untuk membuat ulang template.

   Setiap worker lalu mendapat database baru dari template (`CREATE DATABASE … TEMPLATE …`, beberapa
   detik), dokumen knowledge di prefix-nya, dan API-nya sendiri.

2. Jalankan journey. `JOURNEY_WORKERS` harus sama dengan atau lebih kecil dari `N`:

   ```sh
   JOURNEY_WORKERS=N JOURNEY_PACE=fast npx playwright test
   ```

   Sebagai alternatif, `scripts/pool.sh run -- ARGS` menjalankan `npx playwright test ARGS` dengan
   `JOURNEY_WORKERS` dari lock. Perintah ini menyiapkan pool lebih dulu bila belum ada.

3. Buat laporan dengan `node scripts/report.mjs`. Format `results.json`, galeri, dan nama video sama
   dengan run satu worker.

4. Setelah selesai, matikan API pool dan hapus database worker:

   ```sh
   scripts/pool.sh down
   ```

   Template tetap ada untuk run berikutnya. `scripts/pool.sh down --all` juga menghapusnya.

Ganti placeholder berikut:

- `N`: jumlah worker.
- `ARGS`: argumen Playwright, mis. `specs/J-S1.spec.ts --project=desktop`.

Jalankan `scripts/pool.sh up` lagi sebelum run penuh berikutnya agar setiap worker mulai dari database
yang bersih. Build web di `.bin/pool/web` hanya diperbarui saat `up`.

`scripts/pool.sh status` menampilkan pemegang lock, run aktif, status setiap worker, dan template.

## Lock pool

Pool dipakai oleh satu thread pada satu waktu. Lock disimpan di `JOURNEYS_LOCK` (default `.run.lock` di
direktori output bawaan). Lock tidak disimpan di `JOURNEYS_OUT`, karena port dan database pool dipakai
bersama oleh semua direktori output.

| File | Isi dan perilaku |
|---|---|
| `.run.lock` | Berisi `pid`, `thread` (`BB_THREAD_ID`, atau `manual`), `started`, dan `workers`. `scripts/pool.sh up` membuatnya, dan `scripts/pool.sh down` menghapusnya. Thread lain yang menjalankan `up` atau `down` ditolak selama API pool masih hidup. |
| `.run.lock.active` | Menandai run Playwright yang sedang berjalan. Konfigurasi Playwright mengambil lock ini sebelum direktori kerja Playwright dikosongkan, jadi run kedua tidak merusak artefak run pertama. Lock dilepas saat run selesai, dan dianggap basi bila `pid`-nya sudah mati. |

Secara default, run kedua langsung gagal dengan pesan yang menyebut thread, `pid`, dan waktu mulai
pemegang lock. Dengan `JOURNEY_LOCK_WAIT=DETIK`, run kedua menunggu hingga sekian detik lebih dulu.

## Pilih tempo dan jumlah worker

Pakai `JOURNEY_PACE=fast` dengan pool untuk iterasi, dan mode manusiawi dengan pool untuk rekaman akhir.
Setiap test punya video sendiri, jadi rekaman paralel tidak tercampur.

Pengukuran pada December 15, 2026, di Mac 10 core dan RAM 16 GB, dengan thread lain ikut memakai CPU:

| Run | Worker | Durasi | Hasil |
|---|---|---|---|
| Semua journey, mode cepat (70 test) | 1 | 25,4 menit | 70 lulus |
| Semua journey, mode cepat (70 test) | 4 | 7,5 menit | 70 lulus |
| J-K3, J-S4, J-S7, J-V6 desktop, mode manusiawi | 1 | 4,2 menit | 4 lulus |
| J-K3, J-S4, J-S7, J-V6 desktop, mode manusiawi | 4 | 1,5 menit | 4 lulus |

Video mode manusiawi dari 4 worker sama mulusnya dengan rekaman 1 worker. Jeda frame 120–600 ms di tengah
gerakan kursor tercatat 35–45 kali per menit gerakan, dibanding 40–58 kali pada rekaman 1 worker.
Rata-rata CPU 84% pada mode cepat dan 70% pada mode manusiawi dengan 4 worker.

Karena itu default tetap 4 worker. Naikkan ke 5 atau 6 hanya untuk mode cepat, atau ukur ulang video bila
memakainya untuk rekaman.

Konversi MP4 di akhir setiap test adalah beban CPU terbesar. Dalam mode pool, `ffmpeg` dibatasi 2 thread
per konversi (`FFMPEG_THREADS`) agar tidak mengganggu perekaman di worker lain. Variabel pool lainnya ada di
[Konfigurasi dan rekaman journey](../reference/journeys-config-and-recording.md#variabel-lingkungan).
