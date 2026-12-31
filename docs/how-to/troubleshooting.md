# Pemecahan masalah

Panduan ini mendaftar masalah yang sering muncul saat menjalankan Palemo secara lokal, beserta
penyebab dan cara memperbaikinya. Setiap masalah ditulis sebagai gejala yang terlihat.

## API dan database

Perintah di bagian ini dijalankan dari `api`, kecuali disebut lain.

### Login Ecopa di Safari atau WebKit gagal dengan `ecopa_state_invalid`

Safari dan WebKit tidak menyimpan cookie `Secure`, termasuk cookie berawalan `__Host-`, di
`http://localhost`, walaupun halamannya secure context. Akibatnya cookie binding OIDC
`__Host-palemo_oidc` tidak kembali (callback diarahkan ke `/login?error=ecopa_state_invalid`) dan
cookie sesi `__Host-palemo_session` tidak bertahan.

API punya mode cookie lokal yang tidak aman untuk kasus ini. Mode ini aktif otomatis hanya bila
`APP_ENV=development` dan `PALEMO_PUBLIC_ORIGIN` berskema `http`. Skema `http` membutuhkan
`PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true`, yang ditolak di luar development.

- Nama cookie menjadi `palemo_session_dev`, `palemo_oidc_dev`, dan `palemo_onboarding_dev`, tanpa
  `Secure`. `HttpOnly`, `SameSite=Lax`, `Path=/`, dan tanpa `Domain` tetap berlaku.
- API mencatat WARN `local insecure cookie mode` saat start.
- Nama dan atribut cookie ditetapkan di satu tempat: `internal/platform/cookies`, dari
  `config.Config.LocalInsecureCookies`.

Produksi dan test tidak terpengaruh: selalu `__Host-…` + `Secure`, dan origin `http` tetap ditolak
konfigurasi. Development lewat `https`, atau tanpa `PALEMO_PUBLIC_ORIGIN`, juga tetap memakai
`__Host-`. Penyiapan login lokal ada di [Uji SSO Ecopa lokal dengan Keycloak](local-sso-keycloak.md).

### Migrasi berhenti dengan status dirty

Migrasi yang gagal meninggalkan `schema_migrations.dirty = true` di versi `N`, dan golang-migrate
menolak melanjutkan. Postgres menjalankan file tanpa `BEGIN` eksplisit sebagai satu transaksi
implisit, jadi sebagian besar kegagalan di-rollback penuh. Pernyataan non-transaksional seperti
`CONCURRENTLY` bisa meninggalkan objek setengah jadi, mis. indeks `INVALID`. Karena itu
`CREATE INDEX CONCURRENTLY` wajib berada di file migrasi sendiri (lihat
[Tulis migrasi](write-migration.md)).

Untuk memulihkannya, lakukan langkah berikut dari `api`:

1. Baca errornya dan periksa apa yang sudah diterapkan: `make migrate-version`, lalu periksa skema
   (`\d NAMA_TABEL` di `psql`).
2. Sebagai `palemo_owner`, perbaiki database dengan tangan sampai persis sama dengan versi `N−1`
   (tidak ada bagian `N` yang diterapkan) atau persis versi `N`.
3. Tandai versi yang sesuai: `make migrate-force V=N-1` bila dikembalikan, atau
   `make migrate-force V=N` bila diselesaikan manual.
4. Perbaiki file migrasi, lalu jalankan `make migrate-up`. Jangan mengubah migrasi yang sudah
   diterapkan di lingkungan bersama; tambahkan migrasi baru.

Ganti `N` dengan versi yang dirty dan `NAMA_TABEL` dengan tabel yang diperiksa. Bila baseline sendiri yang gagal di
database kosong, hapus database itu dan buat ulang dengan `make db-create DB=NAMA`.

### Indeks tertinggal `INVALID`

`CREATE INDEX CONCURRENTLY` yang gagal meninggalkan indeks yang tidak dipakai query tetapi tetap dirawat setiap
penulisan. Versinya juga tercatat dirty.

1. Cari indeksnya:

   ```sql
   SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
   ```

2. Perbaiki penyebabnya, mis. baris ganda untuk indeks unik.
3. Hapus sebagai `palemo_owner`: `DROP INDEX CONCURRENTLY NAMA_INDEKS`.
4. Jalankan `make migrate-force V=N-1`, lalu `make migrate-up`.

### Migrasi berhenti dengan `lock timeout`

Sesi lain menahan tabel lebih dari 30 detik. Cari sesi itu di `pg_stat_activity`, tunggu sampai selesai, lalu pulihkan
status dirty dan jalankan lagi.

### Database lebih tua dari baseline

`make migrate-up` hanya mengenal versi 101 ke atas. Database di versi yang lebih lama berhenti dengan
`no migration found for version …`.

- Tanpa data yang perlu disimpan: buat database baru dengan `make db-create DB=palemo_dev`, arahkan `DATABASE_URL` dan
  `MIGRATE_DATABASE_URL` ke sana, lalu jalankan `make migrate-up` dan `make seed-dev`.
- Dengan data: cadangkan database, terapkan migrasi dari commit `0471778` sampai versi 101, lalu kembali ke versi kode
  ini. `make migrate-up` lalu menjawab `no change`.

### API berhenti dengan `the database has a dev login function`

API dengan `APP_ENV=production` tersambung ke database yang pernah diisi `make seed-dev`. Pakai database yang hanya
dibangun dari `db/migrations`. Jangan memakai database dev untuk production.

### `curl` ke deep link SPA mendapat `404`

Route klien hanya mendapat `index.html` bila request menerima `text/html`. Tambahkan
`-H 'Accept: text/html'`.

## Web

Perintah di bagian ini dijalankan dari `web`.

### Editor menampilkan error tipe yang berbeda dari `bun run typecheck`

Editor memakai TypeScript 6 dari `node_modules/typescript`, sedangkan `bun run typecheck` memakai
TypeScript 7. Arahkan versi TypeScript editor ke `node_modules/typescript7`. Alasan dua versi ada di
[Klien API dan build web](../reference/web-client-and-build.md#typescript-7-dan-parser-eslint).

### Request `/api` dari server dev web ditolak dengan `403`

API menolak origin yang tidak dikenalnya. Pastikan `PALEMO_API_URL` menunjuk ke API yang benar, dan
tambahkan origin server dev ke `TRUSTED_ORIGINS` di `apps/api/.env`.

### Formulir masuk dev tidak muncul

Formulir itu hanya ada di build development (`import.meta.env.DEV`). Build produksi di `dist/` hanya
menyediakan login Ecopa. Jalankan `bun run dev` untuk memakai formulir **Sign in as…**.

### Browser melaporkan pelanggaran CSP setelah build

Cari elemen `<style>` atau script inline baru, atau aset yang menjadi URI `data:`. Jangan
melonggarkan CSP; pindahkan style ke CSS atau prop `style`. Aturan CSP ada di
[Klien API dan build web](../reference/web-client-and-build.md#content-security-policy-produksi).

## Journey

Perintah di bagian ini dijalankan dari `journeys`. Variabel dan lokasi log ada di
[Konfigurasi dan rekaman journey](../reference/journeys-config-and-recording.md).

### Halaman masuk tidak menampilkan formulir dev

Aplikasi uji menyajikan build produksi. Jalankan `scripts/api.sh web`, lalu `scripts/api.sh stop` dan
`scripts/api.sh start` tanpa `JOURNEYS_WEB_DIST=prod`.

### Skrip berhenti dengan "refusing: database URL not switched"

`DATABASE_URL` atau `MIGRATE_DATABASE_URL` di `apps/api/.env` bukan URL PostgreSQL yang menyebut nama database.
Akibatnya, skrip tidak bisa mengarahkannya ke `palemo_journeys`. Perbaiki URL di file itu.

### Mode pool gagal dengan "journey pool belongs to another run"

Proses lain memegang pool. Tunggu proses itu menjalankan `scripts/pool.sh down`.

Bila `pid` di pesan sudah tidak berjalan dan API pool sudah mati, lock dianggap basi dan
`scripts/pool.sh up` mengambilnya. `scripts/pool.sh down --force` hanya untuk pool yang ditinggalkan.

### Mode pool gagal dengan "another journey run is using the pool"

Run Playwright lain sedang memakai pool. Tunggu run itu selesai, atau jalankan ulang dengan
`JOURNEY_LOCK_WAIT=DETIK`.

### API uji tidak siap

Baca log `api-8098.log` di `JOURNEYS_OUT`. Untuk mode pool, baca `pool/api-PORT.log` dan jalankan
`scripts/pool.sh status`.

### Perubahan web tidak terlihat di uji

Salinan web di `.web-dist/` belum dibangun ulang. Jalankan `scripts/api.sh web`.
