# Journey Palemo v2 yang direkam (Playwright)

Folder ini berisi uji Playwright yang menjalankan setiap user journey Palemo v2 seperti user sungguhan
dan merekamnya sebagai video, screenshot per langkah, dan trace. Katalog journey, aturan, dan hasil
uji terbaru ada di [`v2/JOURNEYS.md`](../JOURNEYS.md).

## Ringkasan

- Satu file spec per journey: `specs/ID.spec.ts`, dengan `ID` adalah id journey di katalog (mis.
  `J-S1`). Contoh spec: [`specs/J-N2.spec.ts`](specs/J-N2.spec.ts).
- Perubahan spec hanya menambah atau mengubah file di `specs/`. Ubah `lib/`, konfigurasi Playwright,
  dan `scripts/` dalam perubahan terpisah, karena semua spec bergantung padanya.
- Aplikasi yang diuji berjalan di `http://localhost:8098`: API yang dibangun dengan tag `devlogin`
  ditambah aplikasi web, dari satu origin, memakai database salinan `palemo_v2_journeys`.
- Mode pool menjalankan journey secara paralel: setiap worker Playwright punya API, database, dan
  prefix object store sendiri. Lihat [Menjalankan paralel](#menjalankan-paralel).
- Navigasi hanya lewat UI. Bila tujuan hanya tercapai lewat URL, kontrol tersembunyi, atau teks
  yang menyesatkan, journey gagal dan itu dicatat sebagai cacat aplikasi.

## Prasyarat

- Bun untuk memasang dependensi, dan Node untuk `npx playwright` serta `scripts/report.mjs`.
- Chromium untuk Playwright 1.65.0 (`chromium-1254`). Bila belum ada di cache, pasang dengan
  `npx playwright install chromium`.
- Postgres Palemo v2 berjalan di container `palemo_v2_postgres` dengan database `palemo_v2` yang
  sudah dimigrasi dan di-seed (lihat [Mulai cepat di README API](../api/README.md#mulai-cepat)).
- File `v2/api/.env`. Skrip membaca rahasia dari file itu saat berjalan dan tidak pernah
  mencetaknya.
- `ffmpeg` untuk mengubah rekaman menjadi MP4 (default `/opt/homebrew/bin/ffmpeg`).
- Object store Palemo v2 (container `palemo_v2_seaweedfs`) yang sama dengan dev. API uji memakai
  prefix kunci sendiri, sehingga dokumen yang dibuat journey tidak bercampur dengan objek dev.

Lingkungan uji tidak boleh menyentuh database `palemo_v2` secara langsung, Postgres aplikasi lama
di port 5432, API dev di port 8081, atau server dev Vite yang dipakai untuk pengembangan (port
5180).

## Menjalankan journey

1. Pasang dependensi:

   ```sh
   bun install
   ```

2. Opsional: reset database uji sebelum menjalankan semua journey:

   ```sh
   scripts/api.sh stop && scripts/reset-db.sh
   ```

   `scripts/reset-db.sh` membuat ulang `palemo_v2_journeys` dari dump `palemo_v2`. Database
   `palemo_v2` hanya dibaca lewat `pg_dump` dan tidak pernah diubah. Dump di
   `/tmp/palemo_v2.dump` di dalam container dipakai ulang; tambahkan `--fresh` untuk mengambil dump
   baru. Setelah restore, `created_at` KPI di salinan uji dimundurkan ke 1 Januari tahun objective-nya
   (bila tanggal itu sudah lewat), agar KPI seed bisa terlambat realisasinya (keputusan D-20).

   Skrip yang sama lalu menjalankan `scripts/seed-objects.ts`: semua objek di prefix uji
   (`journeys/`) dihapus, lalu dokumen knowledge yang dirujuk salinan database disalin dari kunci
   dev ke prefix itu. Objek dev hanya dibaca.

3. Jalankan aplikasi yang diuji:

   ```sh
   scripts/api.sh start
   ```

   Perintah ini membangun API dan salinan web bila belum ada, lalu menunggu `/readyz`.

4. Jalankan satu journey di desktop, dan di ponsel bila spec-nya bertanda `@mobile`:

   ```sh
   npx playwright test specs/J-S1.spec.ts
   ```

5. Buat laporan dari rekaman:

   ```sh
   node scripts/report.mjs
   ```

6. Buka `index.html` di direktori output dengan protokol `file://`.

Untuk iterasi cepat tanpa jeda tampilan, jalankan
`JOURNEY_PACE=fast npx playwright test specs/ID.spec.ts --project=desktop`. Rekaman yang dibagikan
selalu dibuat dalam mode manusiawi (tanpa `JOURNEY_PACE`). Lihat [Tempo rekaman](#tempo-rekaman).

## Menjalankan paralel

Mode pool membagi journey ke beberapa worker Playwright. Worker `i` (0, 1, …) memakai sumber daya
berikut sendiri, sehingga data yang dibuat satu journey tidak terlihat oleh worker lain:

| Sumber daya | Nilai untuk worker `i` |
|---|---|
| Database | `palemo_v2_journeys_i`, klon dari template `palemo_v2_journeys_tpl` |
| API | `http://localhost:810i` (port `8100` + `i`), binary `.bin/palemo-api-pool` |
| Prefix object store | `journeys/wi/` |
| Log API | `pool/api-810i.log` di `JOURNEYS_OUT` |

Fixture `baseURL` di `lib/journey.ts` memilih port dari `testInfo.parallelIndex`. Playwright membagi
pekerjaan per file spec: satu spec selalu berjalan utuh di satu worker, dan proyek `desktop` serta
`mobile` dari spec yang sama bisa berjalan di worker berbeda.

Mode pool tidak memakai port `8098` dan database `palemo_v2_journeys`, jadi `scripts/api.sh` tetap
bisa dipakai untuk run satu worker di saat yang sama.

Untuk menjalankan semua journey secara paralel, ikuti langkah berikut:

1. Siapkan pool dengan `N` worker (default 4, maksimal 6):

   ```sh
   scripts/pool.sh up N
   ```

   Perintah ini mengambil lock pool, membangun binary API sekali, menyalin build web ke
   `.bin/pool/web`, lalu menyiapkan template `palemo_v2_journeys_tpl`. Bila template belum ada,
   template dibuat dengan `scripts/reset-db.sh` (restore, penyesuaian KPI, dan migrasi); bila sudah ada,
   hanya migrasi baru yang dijalankan. Setiap worker lalu mendapat database baru dari template
   (`CREATE DATABASE … TEMPLATE …`, beberapa detik), dokumen knowledge di prefix-nya, dan API-nya
   sendiri. Tambahkan `--fresh-tpl` untuk membuat ulang template.

2. Jalankan journey. `JOURNEY_WORKERS` harus sama dengan atau lebih kecil dari `N`:

   ```sh
   JOURNEY_WORKERS=N JOURNEY_PACE=fast npx playwright test
   ```

   `scripts/pool.sh run -- ARGS` menjalankan `npx playwright test ARGS` dengan `JOURNEY_WORKERS` dari
   lock, dan menyiapkan pool lebih dulu bila belum ada.

3. Buat laporan dengan `node scripts/report.mjs`. Format `results.json`, galeri, dan nama video sama
   dengan run satu worker.

4. Setelah selesai, matikan API pool dan hapus database worker:

   ```sh
   scripts/pool.sh down
   ```

   Template tetap ada untuk run berikutnya; `scripts/pool.sh down --all` juga menghapusnya.

Ganti `N` dengan jumlah worker dan `ARGS` dengan argumen Playwright, mis. `specs/J-S1.spec.ts
--project=desktop`.

Jalankan `scripts/pool.sh up` lagi sebelum run penuh berikutnya agar setiap worker mulai dari
database yang bersih. Build web di `.bin/pool/web` hanya diperbarui saat `up`.

### Lock pool

Pool dipakai oleh satu thread pada satu waktu. Lock disimpan di `JOURNEYS_LOCK` (default
`.run.lock` di direktori output bawaan, bukan di `JOURNEYS_OUT`, karena port dan database pool dipakai
bersama oleh semua direktori output):

- `.run.lock` berisi `pid`, `thread` (`BB_THREAD_ID`, atau `manual`), `started`, dan `workers`.
  `scripts/pool.sh up` membuatnya, dan `scripts/pool.sh down` menghapusnya. Thread lain yang
  menjalankan `up` atau `down` ditolak selama API pool masih hidup.
- `.run.lock.active` menandai run Playwright yang sedang berjalan. Konfigurasi Playwright mengambil lock
  ini sebelum direktori kerja Playwright dikosongkan, jadi run kedua tidak merusak artefak run pertama.
  Lock dilepas saat run selesai, dan dianggap basi bila `pid`-nya sudah mati.

Secara default, run kedua langsung gagal dengan pesan yang menyebut thread, `pid`, dan waktu mulai
pemegang lock. Dengan `JOURNEY_LOCK_WAIT=DETIK`, run kedua menunggu hingga sekian detik lebih dulu.

### Tempo dan jumlah worker

Pakai `JOURNEY_PACE=fast` dengan pool untuk iterasi, dan mode manusiawi dengan pool untuk rekaman akhir.
Setiap test punya video sendiri, jadi rekaman paralel tidak tercampur.

Pengukuran pada December 15, 2026, di Mac 10 core dan RAM 16 GB, dengan thread lain ikut memakai
CPU:

| Run | Worker | Durasi | Hasil |
|---|---|---|---|
| Semua journey, mode cepat (70 test) | 1 | 25,4 menit | 70 lulus |
| Semua journey, mode cepat (70 test) | 4 | 7,5 menit | 70 lulus |
| J-K3, J-S4, J-S7, J-V6 desktop, mode manusiawi | 1 | 4,2 menit | 4 lulus |
| J-K3, J-S4, J-S7, J-V6 desktop, mode manusiawi | 4 | 1,5 menit | 4 lulus |

Video mode manusiawi dari 4 worker sama mulusnya dengan rekaman 1 worker: jeda frame 120–600 ms di
tengah gerakan kursor tercatat 35–45 kali per menit gerakan, dibanding 40–58 kali pada rekaman 1 worker.
Rata-rata CPU 84% pada mode cepat dan 70% pada mode manusiawi dengan 4 worker. Karena itu default
tetap 4 worker. Naikkan ke 5 atau 6 hanya untuk mode cepat, atau ukur ulang video bila memakainya untuk
rekaman.

Konversi MP4 di akhir setiap test adalah beban CPU terbesar. Dalam mode pool, `ffmpeg` dibatasi 2 thread
per konversi (`FFMPEG_THREADS`) agar tidak mengganggu perekaman di worker lain.

## Konfigurasi

| Variabel | Default | Keterangan |
|---|---|---|
| `JOURNEYS_OUT` | direktori di luar repo, ditetapkan di `lib/paths.ts` | Lokasi semua artefak: video, screenshot, record, trace, laporan, dan log API. |
| `JOURNEYS_BASE_URL` | `http://localhost:8098` | Origin aplikasi yang diuji. |
| `JOURNEYS_WEB_DIST` | kosong | `prod` menyajikan `v2/web/dist` (build produksi) sebagai pengganti salinan development. |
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

Proyek Playwright:

- `desktop`: Chromium 1280×800, menjalankan semua journey.
- `mobile`: Chromium 360×780 dengan sentuhan, hanya menjalankan spec bertanda `@mobile`.

Keduanya memakai locale `en-US`, zona waktu `Asia/Makassar`, dan tanpa retry. Tanpa `JOURNEY_WORKERS`,
uji berjalan dengan satu worker. Batas waktu
per test 15 menit dalam mode manusiawi dan 5 menit dalam mode cepat.

## Perintah umum

| Perintah | Fungsi |
|---|---|
| `scripts/api.sh status` | Menampilkan status `/readyz` aplikasi uji. |
| `scripts/api.sh start` | Menjalankan API uji di `127.0.0.1:8098`. |
| `scripts/api.sh stop` | Menghentikan API uji. |
| `scripts/api.sh build` | Membangun binary API dengan tag `devlogin`. |
| `scripts/api.sh web` | Membangun salinan web mode development ke `.web-dist/`. |
| `scripts/reset-db.sh` | Membuat ulang database `palemo_v2_journeys` dan menyalin dokumen knowledge ke prefix uji. `JOURNEYS_DB` mengganti nama database (harus berawalan `palemo_v2_journeys`). |
| `scripts/pool.sh up [N]` | Menyiapkan pool `N` worker dengan database dan API baru. |
| `scripts/pool.sh status` | Menampilkan pemegang lock, run aktif, status setiap worker, dan template. |
| `scripts/pool.sh run -- ARGS` | Menjalankan Playwright di pool. |
| `scripts/pool.sh down` | Mematikan API pool, menghapus database worker, dan melepas lock. |
| `npx playwright test --project=desktop` | Menjalankan semua journey di desktop. |
| `bun run test:mobile` | Menjalankan journey bertanda `@mobile` di ponsel. |
| `bash scripts/lint-goto.sh` | Memeriksa aturan navigasi spec. Wajib lulus. |
| `npx tsc --noEmit -p .` | Memeriksa tipe. |
| `node scripts/report.mjs` | Membuat `results.json` dan `index.html` dari record. |

`scripts/api.sh web` membangun salinan web mode development tanpa mengubah sumber. Salinan ini
diperlukan karena build produksi `v2/web/dist` tidak memuat formulir dev **Sign in as…**
(`import.meta.env.DEV` bernilai false), sehingga tidak bisa dimasuki tanpa Ecopa. Jalankan ulang
`scripts/api.sh web` setelah kode web berubah.

## Output

Semua artefak ditulis ke `JOURNEYS_OUT`, di luar repo:

| Path | Isi |
|---|---|
| `videos/ID-SLUG-LEBAR.mp4` | Video H.264 (yuv420p, faststart). |
| `shots/ID-PROYEK/NN-SLUG.png` | Screenshot per langkah. Langkah yang gagal berakhiran `-GAGAL`; `99-akhir-*` berisi banner akhir. |
| `records/ID-PROYEK.json` | Record langkah dan waktu. |
| `traces/ID-PROYEK.zip` | Trace Playwright. Buka dengan `npx playwright show-trace PATH`. |
| `results.json`, `index.html` | Laporan gabungan dari `scripts/report.mjs`. |

Ganti placeholder berikut:

- `ID`: id journey, mis. `J-S4`.
- `SLUG`: judul journey dalam bentuk slug.
- `LEBAR`: lebar viewport, `1280` atau `360`.
- `PROYEK`: `desktop` atau `mobile`.
- `PATH`: path file trace.

`test-results/` (satu worker) dan `test-results-pool/` (mode pool) adalah direktori kerja Playwright dan
dikosongkan setiap kali uji berjalan. Mode pool juga menulis log API ke `pool/api-PORT.log`.

## Menulis spec

```ts
import { expect, test } from "../lib/journey";

// Judul wajib diawali id journey; sisanya menjadi slug video dan judul di galeri.
// Tambahkan { tag: "@mobile" } bila JOURNEYS.md menulis "Ponsel (360×780): ya".
test("J-S4 Mengerjakan checklist", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff"); // "/" → "Sign in as…" → Staff (direkam sebagai langkah "masuk")
  const name = j.uid("checklist"); // "JRN checklist 1214-1530xx", unik per run

  await j.step(1, "Buat task lepas JRN", async () => {
    await page.getByRole("button", { name: "Create task" }).click();
    // …
  });
  await j.step(2, "Centang item, muat ulang", async () => {
    // …
    await j.reload(); // hanya bila journey memeriksa penyimpanan
    await expect(page.getByRole("checkbox", { name: "JRN item 1" })).toBeChecked();
  });
});
```

### API objek `j`

Objek `j` disediakan oleh `lib/journey.ts`:

| Anggota | Fungsi |
|---|---|
| `j.login(role, { as?, email? })` | Masuk sebagai `"staff"`, `"supervisor"`, `"manager"`, `"admin"`, atau `"platform"` (Platform owner). Membuka `/` (dilewati bila sudah di halaman masuk), memilih **Sign in as… › Palemo Dev › role**, lalu menunggu `<h1>` beranda. Dengan `email`, formulir dev **Other email** dipakai untuk masuk sebagai user aktif mana pun, mis. user yang dibuat journey; `role` lalu hanya menentukan kelompok akun di laporan. `as` mengganti label role di caption, mis. `"PIC KPI (Staff)"`. Panggil lagi setelah `j.account("Sign out")` untuk journey lintas role. |
| `j.step(n, text, fn)` | Menampilkan caption `ID · role — langkah n: text`, menjalankan `fn`, menyimpan screenshot `NN-slug.png`, dan mencatat waktu mulai dan selesai. Caption tampil minimal `STEP_MIN_MS`. Letakkan assertion keberhasilan di dalam langkah agar kegagalan menunjuk langkah yang tepat. |
| `j.nav(label)` | Membuka item navigasi utama berdasarkan label: sidebar di desktop, bottom nav atau sheet **More** di ponsel. String dicocokkan sebagai awalan (`"Review queue"` cocok dengan "Review queue 4 waiting…"). |
| `j.account(item)` | Membuka item menu akun: menu akun di sidebar (desktop) atau **More › Account** (ponsel). Contoh: `"My settings"`, `"Sign out"`; untuk admin: `"Pengaturan saya"`, `"Keluar"`. |
| `j.reload()` | `page.reload()` lalu menunggu aplikasi tenang; overlay tetap ada. |
| `j.settle(ms?)` | Menunggu jaringan idle (maks 8 detik) ditambah jeda singkat. Pakai setelah aksi yang memuat menu atau dialog secara lazy. |
| `j.uid(label?)` | Membuat nama record `"JRN LABEL MMDD-HHmmss"`. |
| `j.editor()` | `frameLocator` untuk iframe editor Wordcraft (`/editor/`). Klik kanvasnya sebelum mengetik. |
| `j.isMobile`, `j.project`, `j.id`, `j.page` | Informasi konteks. |

`lib/journey.ts` juga mengekspor `either(a, b)`: locator pertama yang terlihat dari dua kandidat,
mis. label `en` dan `id`.

### Aturan spec

`scripts/lint-goto.sh` dan review menegakkan aturan berikut:

- Spec tidak memakai `page.goto` (hanya `j.login` yang membuka `/`), `page.evaluate`, trik
  `location` atau `history`, `request.*`, `fetch`, `newPage`, atau `route`.
- Navigasi memakai klik dan ketik dengan `getByRole`, `getByLabel`, atau `getByText`, mulai dari
  beranda role, seperti cara user menemukan tujuannya.
- Bila satu-satunya jalan butuh URL, kontrol tersembunyi, atau teks yang menyesatkan, biarkan
  langkah gagal dengan assertion yang jelas (mis. mengharapkan tautan yang akan dicari user) dan
  catat sebagai cacat aplikasi. Jangan melemahkan kriteria berhasil agar spec lulus.
- Kriteria berhasil dari katalog harus berupa hasil nyata: nilai atau teks tersimpan yang terlihat,
  dan diperiksa setelah `j.reload()` bila menyangkut penyimpanan.
- Data: divisi Operations (misi seed "Layanan andal" dan KPI-nya) dan record yang dibuat sendiri
  dengan awalan `JRN`. Business Development 2027 hanya dibaca atau dipratinjau; impor ke divisi itu
  tidak pernah dikonfirmasi.
- File diunggah lewat file chooser:

  ```ts
  const fc = page.waitForEvent("filechooser");
  await button.click();
  await (await fc).setFiles(path);
  ```

  Unduhan memakai `page.waitForEvent("download")`, lalu periksa `suggestedFilename()` dan ukuran
  file dari `await download.path()`.
- Field pilihan diisi seperti user: buka combobox, lalu pilih opsi. Jangan mengisi input
  tersembunyi.
- Setiap spec berdiri sendiri (urutan dan worker bebas) dan membuat datanya sendiri. Dalam mode pool,
  spec berbagi database hanya dengan spec lain di worker yang sama.
- Spec harus tahan terhadap penulis lain yang berjalan bersamaan dan terhadap run berulang:
  - perbandingan angka yang bisa diubah journey lain (mis. badge dibanding isi daftar) dibungkus
    `expect(...).toPass()`;
  - data milik journey lain yang sedang berjalan dilewati, mis. review berjudul `JRN`;
  - hanya data yang dibuat spec itu sendiri yang diperiksa persis, mis. tab yang dibuka spec itu;
  - data yang diubah spec dibuat oleh spec itu, agar run bisa diulang (mis. KPI kuartalan sendiri).

### Bahasa dan data akun

- Akun staff, supervisor, dan manager memakai bahasa browser. Uji berjalan dengan `en-US`, jadi UI
  berbahasa Inggris.
- `admin@palemo.test` menyimpan preferensi Bahasa Indonesia, jadi spec admin memakai label
  Indonesia (Organisasi, User, Log audit, Lainnya, Menu akun).
- Tab **Open pages** disimpan per user di database dan bertambah dari run ke run. Jangan memeriksa
  daftar tab persis kecuali spec itu yang membuat tab tersebut.

## Uji regresi komponen

Folder `regression/` berisi uji Playwright untuk perilaku komponen yang tidak bisa diamati dari journey,
mis. daftar yang dimuat ulang saat menu baris terbuka. Uji ini boleh memakai `page.route`, `page.clock`,
dan `page.evaluate` untuk memicu kondisi itu, tidak merekam video, dan tidak masuk galeri. Jalankan pada
aplikasi uji yang sama:

```sh
bun run test:regression
```

| Uji | Isi |
|---|---|
| `regression/D-27-user-row-menu.spec.ts` | Menu baris User tetap terbuka saat daftar difilter ulang (respons ditunda) dan saat daftar dimuat ulang di latar; item **Aktivitas** membuka Log audit terfilter ke user itu. |
| `regression/theme-account-menu.spec.ts` | Pilihan **Tema** di menu akun (desktop, `menuitemradio`) dan di region **Akun** sheet **Lainnya** (ponsel, radio) mengganti tema, menandai pilihan aktif, dan sinkron dengan **Pengaturan saya**; tema dikembalikan ke **Sistem**. |

## Tempo rekaman

Rekaman meniru tempo orang sungguhan, bukan kecepatan mesin. `lib/pace.ts` membungkus aksi
`Locator` dan `page.keyboard.type`, sehingga semua spec mendapat tempo yang sama tanpa kode khusus:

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

Semua jeda diambil dari generator acak yang di-seed dengan id journey dan nama proyek, sehingga run
ulang menghasilkan tempo yang sama. Journey biasa berdurasi 40–120 detik dalam mode manusiawi;
journey lintas role bisa lebih lama.

Mode cepat (`JOURNEY_PACE=fast`) melewati semua jeda di atas dan memakai `STEP_MIN_MS=0`. Pakai mode
ini hanya untuk iterasi spec.

Penanda kursor mengecil dan memerah selama tombol ditekan, lalu kembali setelah 170 ms, sehingga
klik terlihat di video selain cincin klik.

## Overlay rekaman

`lib/overlay.ts` disisipkan dengan `addInitScript`, sehingga tetap ada setelah reload dan redirect
keluar. Overlay memakai constructed stylesheet, jadi CSP aplikasi tidak dilewati.

Playwright menserialisasi `overlayInit` sebagai teks sumber, jadi fungsi itu tidak boleh memakai
import atau variabel dari luar fungsinya.

- Caption tampil di kanan bawah (desktop) atau di atas bottom nav (ponsel), dan pindah ke pojok
  seberang saat pointer mendekat agar tidak menutupi elemen yang diklik.
- Titik merah menandai pointer; titik mengecil saat ditekan dan cincin menandai klik atau tap.
- Banner akhir (±2 detik) berisi "BERHASIL ✓" atau "GAGAL ✗ langkah n: … — ERROR".

`lib/reporter.ts` menyalin trace dan melengkapi record JSON.

## Pemecahan masalah

Bagian berikut menjelaskan gejala yang umum dan penyebabnya.

### Halaman masuk tidak menampilkan formulir dev

Aplikasi uji menyajikan build produksi. Jalankan `scripts/api.sh web`, lalu `scripts/api.sh stop`
dan `scripts/api.sh start` tanpa `JOURNEYS_WEB_DIST=prod`.

### `scripts/api.sh start` berhenti dengan "refusing: DB URL not swapped"

`DATABASE_URL` atau `MIGRATE_DATABASE_URL` di `v2/api/.env` tidak berakhiran database `palemo_v2`,
sehingga skrip tidak bisa mengarahkannya ke `palemo_v2_journeys`. Perbaiki nama database di file
itu.

### Mode pool gagal dengan "journey pool belongs to another run"

Thread lain memegang pool. Tunggu thread itu menjalankan `scripts/pool.sh down`. Bila `pid` di pesan
sudah tidak berjalan dan API pool sudah mati, lock dianggap basi dan `scripts/pool.sh up` mengambilnya.
`scripts/pool.sh down --force` hanya untuk pool yang ditinggalkan.

### Mode pool gagal dengan "another journey run is using the pool"

Run Playwright lain sedang memakai pool. Tunggu run itu selesai, atau jalankan ulang dengan
`JOURNEY_LOCK_WAIT=DETIK`.

### API uji tidak siap

Baca log `api-8098.log` di `JOURNEYS_OUT`. Untuk mode pool, baca `pool/api-PORT.log` dan jalankan `scripts/pool.sh status`.

### Error tabel tidak ada setelah reset

Dump `/tmp/palemo_v2.dump` dibuat sebelum migrasi terbaru dijalankan di `palemo_v2`. Ambil dump baru
dengan `scripts/reset-db.sh --fresh`.

### Perubahan web tidak terlihat di uji

Salinan web di `.web-dist/` belum dibangun ulang. Jalankan `scripts/api.sh web`.
