# Konfigurasi dan rekaman journey

Referensi variabel lingkungan, proyek Playwright, data uji, tempo rekaman, dan overlay untuk uji journey
di `journeys`. Cara menjalankan uji ada di [README journeys](../../journeys/README.md).

## Variabel lingkungan

| Variabel | Default | Keterangan |
|---|---|---|
| `JOURNEYS_OUT` | `~/.cache/palemo-journeys` | Lokasi semua artefak: video, screenshot, record, trace, laporan, dan log API. |
| `JOURNEYS_BASE_URL` | `http://localhost:8098` | Origin aplikasi yang diuji. |
| `JOURNEYS_WEB_DIST` | kosong | `prod` menyajikan `apps/web/dist` (build produksi) sebagai pengganti salinan development. |
| `FFMPEG` | `/opt/homebrew/bin/ffmpeg` | Path `ffmpeg`. |
| `JOURNEYS_OBJECT_PREFIX` | `journeys` | Prefix kunci object store untuk API uji, diteruskan sebagai `PALEMO_OBJECT_STORE_PREFIX`. Harus berbeda dari prefix dev. |
| `JOURNEY_PACE` | `human` | `fast` mematikan semua jeda manusiawi untuk iterasi. Nilai lain berarti mode manusiawi. |
| `STEP_MIN_MS` | `2500` (mode manusiawi), `0` (mode cepat) | Waktu minimum caption langkah tampil di layar, dalam milidetik. |
| `SLOWMO` | `0` | Jeda Playwright antaraksi, dalam milidetik. Jeda manusiawi sudah menggantikannya. |
| `JOURNEY_WORKERS` | kosong | `1`–`6` mengaktifkan mode pool dengan jumlah worker itu. Kosong berarti satu worker pada `JOURNEYS_BASE_URL`. Untuk `scripts/pool.sh up`, default-nya 4. |
| `JOURNEY_LOCK_WAIT` | `0` | Lama menunggu lock pool yang dipegang run lain, dalam detik. `0` berarti langsung gagal. |
| `JOURNEYS_LOCK` | `.run.lock` di direktori output bawaan | Path file lock pool. |
| `FFMPEG_THREADS` | `2` dalam mode pool, kosong tanpa pool | Jumlah thread `ffmpeg` untuk konversi MP4. Kosong berarti default `ffmpeg`. |
| `POOL_DB_MAX_CONNS` | `6` | Batas koneksi database per API pool (`DB_MAX_CONNS`). |
| `JOURNEYS_DB` | `palemo_journeys` | Nama database untuk `scripts/reset-db.sh`: `palemo_journeys` atau `palemo_journeys_AKHIRAN`. |
| `JOURNEYS_PG_CONTAINER` | `palemo_v2_postgres` | Container PostgreSQL tempat database uji dibuat. |
| `JOURNEYS_ENV_FILE` | `apps/api/.env` | File konfigurasi yang dibaca skrip. Nama databasenya selalu diganti. |

## Proyek Playwright

| Proyek | Viewport | Journey yang dijalankan |
|---|---|---|
| `desktop` | Chromium 1280×800 | Semua journey. |
| `mobile` | Chromium 360×780 dengan sentuhan | Hanya spec bertanda `@mobile`. |

Kedua proyek memakai locale `en-US`, zona waktu `Asia/Makassar`, dan tanpa retry. Tanpa
`JOURNEY_WORKERS`, uji berjalan dengan satu worker. Batas waktu per test 15 menit dalam mode manusiawi
dan 5 menit dalam mode cepat.

## Salinan web development

`scripts/api.sh web` membangun salinan web mode development ke `.web-dist/` tanpa mengubah sumber.
Salinan ini diperlukan karena build produksi `apps/web/dist` tidak memuat formulir dev **Sign in as…**
(`import.meta.env.DEV` bernilai false). Tanpa formulir itu, aplikasi tidak bisa dimasuki tanpa Ecopa.

## Database dan object store uji

`scripts/reset-db.sh` membuat ulang `palemo_journeys` dari nol ([0098](../decisions/0098-data-journey-dari-baseline-dan-seed.md)):

1. Database lama dihapus dan dibuat ulang, lalu semua migrasi dijalankan.
2. `internal/auth/devseed` mengisi tenant **Palemo Dev**, akun dev, dan KPI Operations.
3. `internal/auth/journeyseed` menambah akun, divisi, tugas, review, dan catatan yang dipakai journey. Perintah ini hanya
   menerima database `palemo_journeys` atau `palemo_journeys_AKHIRAN`.
4. Integrasi Ecopa diisi dengan nilai palsu lewat `ecopa dev-configure`, bila `PALEMO_SECRET_KEYS` terisi. J-A8
   membutuhkannya.
5. `scripts/clear-objects.ts` menghapus semua objek di prefix uji (`journeys/`).

Database dev dan objek dev tidak dibaca dan tidak diubah.

## Tempo rekaman

Rekaman meniru tempo orang sungguhan, bukan kecepatan mesin. `lib/pace.ts` membungkus aksi `Locator`
dan `page.keyboard.type`, sehingga semua spec mendapat tempo yang sama tanpa kode khusus.

| Aksi | Perilaku dalam mode manusiawi |
|---|---|
| Klik, centang, pilih opsi, arahkan pointer | Kursor meluncur ke tengah target selama 380–800 ms dengan kurva ease dan sedikit lengkung (`page.mouse.move` per frame), berhenti 260–360 ms, lalu menekan selama 70–120 ms. |
| Target di luar layar | Halaman digulir halus (`scrollIntoView` dengan `behavior: "smooth"`) sampai posisinya stabil, sebelum kursor bergerak. |
| `fill` pada field teks | Field diklik, dikosongkan, lalu diketik per karakter dengan jeda acak 60–140 ms. Teks lebih dari 80 karakter diketik dengan jeda 14–34 ms. Bila nilai akhir berbeda, field diisi ulang dengan `fill`. |
| `page.keyboard.type`, `pressSequentially` | Diketik per karakter dengan jeda yang sama. |
| Setelah klik | Bila URL berubah atau dialog baru muncul, rekaman menunggu jaringan tenang lalu berhenti 1–1,5 s untuk "membaca". Menu atau daftar pilihan baru mendapat jeda 0,4–0,65 s; klik biasa 0,2–0,4 s. |
| Awal setiap langkah | Jeda 1,2–1,6 s setelah caption tampil, termasuk sebelum langkah verifikasi akhir. |
| Setelah masuk dan muat ulang | Jeda membaca 1–1,5 s. |
| Caption langkah | Tampil minimal 2,5 s (`STEP_MIN_MS`). |

Semua jeda diambil dari generator acak yang di-seed dengan id journey dan nama proyek. Run ulang
menghasilkan tempo yang sama. Journey biasa berdurasi 40–120 detik dalam mode manusiawi; journey lintas
role bisa lebih lama.

Mode cepat (`JOURNEY_PACE=fast`) melewati semua jeda di atas dan memakai `STEP_MIN_MS=0`. Pakai mode
ini hanya untuk iterasi spec.

Penanda kursor mengecil dan memerah selama tombol ditekan, lalu kembali setelah 170 ms. Dengan begitu,
klik terlihat di video selain cincin klik.

## Overlay rekaman

`lib/overlay.ts` disisipkan dengan `addInitScript`, sehingga tetap ada setelah reload dan redirect
keluar. Overlay memakai constructed stylesheet, jadi CSP aplikasi tidak dilewati.

Playwright menserialisasi `overlayInit` sebagai teks sumber. Karena itu, fungsi tersebut tidak boleh
memakai import atau variabel dari luar fungsinya.

- Caption tampil di kanan bawah (desktop) atau 84 px di atas tepi bawah layar (ponsel). Caption pindah ke pojok
  seberang saat pointer mendekat agar tidak menutupi elemen yang diklik.
- Titik merah menandai pointer. Titik mengecil saat ditekan, dan cincin menandai klik atau tap.
- Banner akhir (±2 detik) berisi "BERHASIL ✓" atau "GAGAL ✗ langkah n: … — ERROR".

`lib/reporter.ts` menyalin trace dan melengkapi record JSON.
