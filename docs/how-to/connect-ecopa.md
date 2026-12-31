# Hubungkan Palemo ke Ecopa

Panduan operator untuk mendaftarkan Palemo ke Ecopa dan membuat organisasi pertama. Lakukan di staging dulu,
lalu ulangi di produksi. Alasan teknisnya ada di [Integrasi Ecopa](../../apps/api/ECOPA.md).

> **Kode Integrasi hanya diketik di terminal server, saat diminta.** Jangan kirim lewat chat, jangan tulis di
> perintah, file, atau variabel lingkungan.

## Prasyarat

- Palemo berjalan di alamat HTTPS publik. Ecopa mengirim webhook ke alamat itu, jadi alamat internal atau VPN
  tidak bisa dipakai. Alamat dan slug ikut terdaftar; menggantinya berarti mendaftar ulang.
- Di container API: `APP_ENV=production`, `PALEMO_PUBLIC_ORIGIN` (alamat publik, tanpa path), dan
  `PALEMO_SECRET_KEYS`. Buat kuncinya dengan `echo "k1:$(openssl rand -base64 32)"`.
- Migrasi database sudah diterapkan.
- DSN role pemilik database (`palemo_owner`). Perintah `ecopa` tidak berjalan dengan role aplikasi.
- Dari admin Ecopa: alamat Ecopa, slug yang disepakati, Kode Integrasi yang masih berlaku, dan waktu
  persetujuan. Palemo harus menyala saat persetujuan diberikan.

## Cadangkan rahasia

Rahasia Ecopa disimpan terenkripsi di database, dan kuncinya hanya ada di `PALEMO_SECRET_KEYS`.

1. Simpan nilai `PALEMO_SECRET_KEYS` di pengelola rahasia, terpisah dari cadangan database. Tanpa kunci ini
   cadangan database tidak bisa dipakai untuk login dan Palemo harus didaftarkan ulang.
2. Cadangkan database sebelum registrasi dan sekali lagi setelah status aktif.

## Siapkan terminal

Jalankan di server. Ganti nilai contoh di dua baris pertama.

```sh
CONTAINER=NAMA_CONTAINER_API
ECOPA_URL=https://ALAMAT_ECOPA
read -rs PALEMO_DB_OWNER_URL && export PALEMO_DB_OWNER_URL
ecopa() { docker exec -it -e PALEMO_DB_OWNER_URL "$CONTAINER" palemo-api ecopa "$@"; }
```

Baris `read` menunggu DSN pemilik tanpa menampilkannya. Semua perintah `ecopa` membutuhkannya, termasuk `status`, dan
container aplikasi sengaja tidak menyimpannya. Bentuk DSN untuk pemasangan Dokploy ada di
[Hubungkan Ecopa](deploy-dokploy.md#hubungkan-ecopa).

## Daftarkan Palemo

1. Periksa Ecopa:

   ```sh
   curl -fsS "$ECOPA_URL/.well-known/openid-configuration"
   ```

   Semua alamat di jawabannya harus diawali persis dengan `$ECOPA_URL`. Bila berbeda, pakai alamat dari
   jawaban itu; kalau tidak, login akan ditolak sebagai nonaktif.

2. Periksa Palemo dari **luar** jaringan server:

   ```sh
   curl -i -X POST https://ALAMAT_PALEMO/webhooks/ecopa \
     -H 'X-Ecopa-Event: test' -H 'X-Ecopa-Delivery: test' -d '{}'
   ```

   Hasil yang benar: `401` dengan `invalid_signature`. Hasil lain, mis. halaman HTML, `404`, atau `502`,
   berarti proxy belum meneruskan ke Palemo.

3. Periksa keadaan awal dengan `ecopa status`. `secret_keys` harus `ok` dan `integration_status` `-` atau
   `off`.

4. Daftarkan, lalu ketik Kode Integrasi saat diminta. Kode tidak tampil di layar:

   ```sh
   ecopa register --ecopa-url "$ECOPA_URL" --slug palemo --name Palemo
   ```

   Hasil yang benar: `registration submitted: request id …, status pending`. Catat ID permintaannya.

5. Minta Platform Owner Ecopa menyetujui permintaan itu dengan **organisasi pilot sebagai pemilik**.

6. Jalankan `ecopa status` lagi. Yang benar: `integration_status on`, `registration_status active`, dan
   `sso_ready true`.

7. Minta **Organization Owner organisasi pilot** login pertama kali di Palemo. Layar **Siapkan organisasi**
   muncul; setelah disimpan, orang itu menjadi admin. Platform Owner dari organisasi lain jangan login lebih
   dulu, karena wizard akan membuat organisasi miliknya.

8. Minta satu anggota biasa login. Orang itu masuk tanpa role admin. Owner lain yang login setelah
   organisasi dibuat juga masuk sebagai anggota; naikkan role-nya di Palemo, atau minta admin Ecopa mengirim
   ulang admin bootstrap.

## Periksa sebelum dipakai

| Lakukan di Ecopa, dengan akun uji | Hasil di Palemo |
|---|---|
| Nonaktifkan user | Sesi berakhir; login ditolak |
| Aktifkan lagi | Login berhasil |
| Cabut akses aplikasi | Sesi berakhir; login ditolak |
| Pulihkan akses dengan akses langsung | Login berhasil |
| Buka `/oauth/logout` di Ecopa saat masih masuk | Sesi Palemo berakhir |

Pengiriman webhook dan jawabannya tercatat di log audit aplikasi di Ecopa. Memblokir user di Ecopa tidak
selalu memutus sesi Palemo: user tanpa akses langsung tetap masuk. Nonaktifkan user itu bila harus segera.

## Bila gagal

| Gejala | Tindakan |
|---|---|
| `Ecopa tidak terjangkau` | Tidak ada yang terkirim. Perbaiki alamat, DNS, atau TLS, lalu ulangi. |
| `401` | Kode salah atau sudah berganti. Minta kode baru, lalu ulangi. |
| `409` | Slug sudah dipakai atau masih ada permintaan yang menunggu. Selesaikan dengan admin Ecopa; jangan kirim ulang. |
| `422` | Perbaiki field yang disebut, lalu ulangi. |
| `429` | Tunggu beberapa menit, lalu ulangi sekali. |
| `503` | Admin Ecopa belum membuat Kode Integrasi. |
| `status registrasi tidak diketahui` | **Jangan kirim ulang.** Minta admin Ecopa memeriksa permintaan Palemo. Bila ada, cukup setujui; Palemo menerimanya. Bila tidak ada, ulangi dengan `--force-new --reason "ALASAN"`. |
| Disetujui, tetapi status tetap `pending` | Periksa pengiriman webhook di Ecopa dan langkah 2. Ecopa mencoba ulang selama ±10,5 jam; jawaban `4xx` menghentikannya. Setelah itu aplikasi harus dihapus di Ecopa dan didaftarkan ulang. |
| Ditolak admin Ecopa | Alasannya ada di `registration_message`. Perbaiki, lalu daftar lagi dengan kode baru. |
| Login: organisasi belum disiapkan | Organization Owner organisasi itu belum menyelesaikan langkah 7. |
| Halaman 403 di Ecopa | Organisasi pemilik salah, user dikecualikan, atau aplikasi nonaktif. Perbaiki di Ecopa. |

`--force-new` mematikan login sampai registrasi baru disetujui. Bila Ecopa menolaknya, registrasi lama tetap
berlaku.

Untuk menghentikan login Ecopa dalam keadaan darurat, jalankan `ecopa set-status off`; kembalikan dengan
`ecopa set-status on`. Sesi yang sudah ada tidak ikut berakhir.

## Dari staging ke produksi

Staging dan produksi adalah dua registrasi terpisah: database, `PALEMO_SECRET_KEYS`, alamat, dan Kode Integrasi
masing-masing. Jangan menyalin database staging ke produksi.

1. Selesaikan tabel **Periksa sebelum dipakai** di staging.
2. Ulangi panduan ini dari awal di produksi dengan alamat Ecopa produksi dan kode baru.
3. Bila staging dan produksi memakai Ecopa yang sama, slug-nya harus berbeda. Slug tidak bisa diubah.

## Ganti kunci enkripsi

1. Taruh kunci baru di depan: `PALEMO_SECRET_KEYS=k2:KUNCI_BARU,k1:KUNCI_LAMA`, lalu mulai ulang API.
2. Jalankan `ecopa rotate-secrets`.
3. Hapus kunci lama dari `PALEMO_SECRET_KEYS`, mulai ulang, dan pastikan `ecopa status` menampilkan
   `secret_keys ok`.
4. Simpan kunci lama selama masih ada cadangan database yang memakainya.

## Selesai

Tutup terminal, atau jalankan `unset PALEMO_DB_OWNER_URL`.
