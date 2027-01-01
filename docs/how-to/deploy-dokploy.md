# Deploy dengan Dokploy

Panduan ini memasang Palemo di satu server lewat Dokploy. Dokploy membangun image di server dari repo ini;
tidak ada registry. Alasannya ada di [0078](../decisions/0078-paket-production-dokploy.md).

| File | Isi |
|---|---|
| `compose.production.yaml` | `palemo`, `postgres`, `seaweedfs`, dan dua langkah sekali jalan: `migrate` dan `object-store-certificate`. |
| `Dockerfile` | Image aplikasi (API, web, migrasi) dan image PostgreSQL dengan role serta skrip pemulihan. |
| `production.env.example` | Daftar variabel, tanpa nilai. |

Batas memori: `palemo` 1,5 GB, `postgres` 512 MB, `seaweedfs` 512 MB.

Server butuh Docker Compose 2.39 atau lebih baru; periksa dengan `docker compose version`. Versi lama menolak `build.provenance`.

## Buat aplikasi di Dokploy

1. Buat layanan **Compose** dengan tipe **Docker Compose** (bukan Stack; Stack tidak bisa membangun image).
2. Pilih repo dan branch rilis. Isi **Compose Path** dengan `./compose.production.yaml`.
3. Matikan **Isolated Deployment**. Pilihan itu memasukkan semua layanan, termasuk database, ke jaringan Traefik.
4. Biarkan **Create .env file** menyala. Jangan menambah **File Mounts**, karena itu mengubah direktori
   proyek Compose dan build gagal.
5. Matikan **Autodeploy** bila rilis harus dimulai dengan tangan.

## Isi Environment

Salin isi `production.env.example` ke tab **Environment**, lalu ganti setiap nilai `REPLACE_WITH_…`:

| Variabel | Cara mengisi |
|---|---|
| `PALEMO_PUBLIC_ORIGIN` | `https://` dan domain, tanpa path. |
| `TRUSTED_PROXY_CIDRS` | Subnet jaringan Traefik; lihat di bawah. |
| `POSTGRES_PASSWORD`, `PALEMO_OWNER_PASSWORD`, `PALEMO_APP_PASSWORD` | `openssl rand -hex 32`, berbeda untuk masing-masing. Pakai hex, karena nilainya masuk ke URL koneksi. |
| `PALEMO_SECRET_KEYS` | `echo "k1:$(openssl rand -base64 32)"` |
| `PALEMO_OBJECT_STORE_ACCESS_KEY` | `openssl rand -hex 16` |
| `PALEMO_OBJECT_STORE_SECRET_KEY` | `openssl rand -hex 32` |

Untuk `TRUSTED_PROXY_CIDRS`, jalankan di server:

```sh
docker network inspect dokploy-network --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'
```

Isi persis subnet itu, mis. `10.0.1.0/24`. Jangan isi `0.0.0.0/0`. Bila nilainya salah, HSTS tidak terkirim dan semua
pengguna berbagi satu batas permintaan. Aplikasi lain di `dokploy-network` ikut dipercaya sebagai proxy, jadi
jangan menjalankan aplikasi yang tidak dipercaya di server yang sama.

Password database hanya dibaca saat volume database masih kosong. Untuk menggantinya kemudian, ubah dulu
dengan `ALTER ROLE` di database, lalu ubah nilainya di Dokploy.

## Pasang domain dan deploy

1. Di tab **Domains**, tambahkan domain untuk layanan `palemo`, port `8081`, dengan HTTPS menyala. Dokploy menambahkan
   label Traefik dan `dokploy-network` ke layanan itu saja. File Compose tidak perlu diubah.
2. Tekan **Deploy**. Urutannya: build, database siap, `migrate`, lalu `palemo`.
3. Periksa `https://DOMAIN/readyz` membalas `{"status":"ok"}` dan `https://DOMAIN/login` menampilkan halaman masuk.
4. Periksa header `Strict-Transport-Security` ada di jawaban. Bila tidak ada, `TRUSTED_PROXY_CIDRS` salah.

Traefik memutus unggahan yang lebih lama dari 60 detik (`respondingTimeouts.readTimeout`), sedangkan Palemo menerima
impor Word sampai 2 menit. Bila pengguna berkoneksi lambat, naikkan nilai itu untuk entrypoint `websecure` di
pengaturan Traefik Dokploy.

### Hubungkan Ecopa

Tanpa registrasi Ecopa, halaman masuk tampil tetapi belum ada yang bisa masuk. Semua perintah `palemo-api ecopa`,
termasuk `status`, membutuhkan role owner. Container `palemo` sengaja tidak menyimpan password itu, sehingga perintah
tanpa `PALEMO_DB_OWNER_URL` berhenti dengan pesan error. Berikan variabel itu hanya untuk satu perintah, dari `bash` di server:

```sh
read -rsp 'Password palemo_owner: ' OWNER_PASSWORD
PALEMO_DB_OWNER_URL="postgres://palemo_owner:$OWNER_PASSWORD@palemo-postgres:5432/palemo_v2?sslmode=disable" \
  docker exec -it -e PALEMO_DB_OWNER_URL CONTAINER_PALEMO palemo-api ecopa status
unset OWNER_PASSWORD
```

- Tulis `-e PALEMO_DB_OWNER_URL` tanpa nilai, supaya password tidak masuk ke riwayat shell atau daftar proses server.
- Nilainya hanya ada di proses perintah itu dan hilang saat perintah selesai. Jangan menambahkannya ke tab
  **Environment** atau file Compose.
- Ganti `status` dengan perintah lain, mis. `register --ecopa-url … --slug …`. Kode registrasi diminta setelah perintah
  berjalan dan tidak ditampilkan.

Langkah registrasi lengkap ada di [Hubungkan Ecopa](connect-ecopa.md).

## Perbarui

1. Di komputer pengembang, pastikan `make check` dan `make check-image` lolos untuk commit yang dirilis.
2. Jalankan cadangan database.
3. Gabungkan rilis ke branch yang dipakai Dokploy, lalu tekan **Deploy**. Aplikasi berhenti sebentar saat container
   diganti.
4. Bila `migrate` gagal, `palemo` tidak dijalankan. Baca log `migrate`, lalu ikuti
   [Migrasi berhenti dengan status dirty](troubleshooting.md#migrasi-berhenti-dengan-status-dirty).

## Kembali ke versi sebelumnya

Arahkan branch rilis ke commit sebelumnya, lalu tekan **Deploy**.

- Bila rilis baru tidak membawa migrasi, itu cukup.
- Bila rilis baru membawa migrasi, `migrate` versi lama berhenti dengan `no migration found for version …` dan
  `palemo` tidak dijalankan. Kosongkan database, deploy versi lama, lalu pulihkan cadangan yang dibuat sebelum rilis itu.
  Data setelah cadangan hilang.

## Cadangkan

Tambahkan tujuan S3 di luar server, lalu jadwalkan dua cadangan, database lebih dulu:

1. **Backups**, tipe PostgreSQL: layanan `postgres`, database `palemo_v2`, user `postgres`. Mis. pukul 02.00.
2. **Volume Backups**: layanan `seaweedfs`, volume yang berakhiran `object_store_data`, dengan **Stop service during backup**
   menyala. Mis. pukul 02.30. Dokumen dan lampiran tidak bisa dibuka selama volume disalin.

Volume `object_store_tls` dan `object_store_trust` tidak perlu dicadangkan; isinya dibuat ulang.

**`PALEMO_SECRET_KEYS` tidak ada di cadangan mana pun.** Simpan salinannya di pengelola password di luar server. Tanpa
kunci itu, rahasia integrasi Ecopa di database tidak bisa dibaca lagi, dan Ecopa harus didaftarkan ulang. Simpan juga
nilai Environment lainnya di tempat yang sama.

Jangan memakai pembersihan volume Dokploy (**Clean unused volumes**) saat aplikasi ini dihentikan. Docker menganggap volumenya
tidak terpakai dan menghapusnya.

## Pulihkan

**Jangan memakai tombol Restore Dokploy untuk database.** Cadangan Dokploy tidak memuat hak akses dan pemilik tabel, jadi
tombol itu menghasilkan database yang tidak bisa dibaca aplikasi dan membuat fungsi istimewa dimiliki superuser. Pakai
skrip di image `postgres`, yang mengisi data ke skema hasil migrasi.

1. Deploy aplikasi kosong dari commit yang sama dengan cadangan, dengan `PALEMO_SECRET_KEYS` yang sama.
2. Hentikan `palemo` dan `seaweedfs`:

   ```sh
   docker stop CONTAINER_PALEMO CONTAINER_SEAWEEDFS
   ```

3. Unduh cadangan database dari S3, lalu jalankan:

   ```sh
   gunzip -c CADANGAN.sql.gz | docker exec -i CONTAINER_POSTGRES palemo-restore-database --replace-all-data
   ```

   Skrip menolak bila versi migrasinya berbeda atau `palemo` masih terhubung. Bila gagal, data lama tidak berubah.
   Skrip butuh ruang kosong di volume database untuk salinan cadangan dan isinya. Semua sesi dihapus, jadi setiap orang
   harus masuk lagi.

4. Pulihkan volume `object_store_data`. Tombol **Restore** di **Volume Backups** menolak volume yang masih dipakai
   container, jadi hapus container `seaweedfs` lebih dulu (`docker rm CONTAINER_SEAWEEDFS`), lalu volumenya.
5. Sebelum aplikasi dibuka, samakan akun nonaktif. Akun yang dinonaktifkan setelah cadangan dibuat menjadi aktif lagi.
   Tampilkan akun aktif di hasil pemulihan, lalu bandingkan dengan daftar pengguna di Ecopa:

   ```sh
   docker exec CONTAINER_POSTGRES psql -U postgres -d palemo_v2 \
     -c "SELECT tenant_id, email FROM users WHERE deactivated_at IS NULL AND identity_status = 'active'
         AND app_access_status = 'active' ORDER BY 1, 2"
   ```

   Cabut akses Palemo di Ecopa untuk akun yang seharusnya nonaktif, supaya akun itu tidak bisa masuk. Nonaktifkan juga
   di Palemo setelah aplikasi berjalan.
6. Tekan **Deploy**, lalu buka satu dokumen Knowledge dan satu lampiran.

Setelah dipulihkan ke database baru, objek lama yang yatim tidak lagi dibersihkan otomatis; lihat
[Pembersih objek yatim](object-storage.md#pembersih-objek-yatim).

Coba pemulihan ini di staging sebelum production dipakai, dan ulangi secara berkala.
