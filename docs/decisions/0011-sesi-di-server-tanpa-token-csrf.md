# 0011. Sesi di server tanpa token CSRF

Status: Diterima

## Konteks

Back-channel logout Ecopa harus bisa mencabut sesi per `sid` atau `sub` tanpa memindai semua sesi.
Library sesi yang menyimpan sesi sebagai blob, seperti `alexedwards/scs`, tidak memungkinkan itu. JWT
di browser tidak bisa dicabut sebelum kedaluwarsa.

## Keputusan

- Sesi disimpan di tabel `sessions` milik Palemo:
  - token acak 32 byte; yang disimpan hanya hash SHA-256;
  - kolom `user_id`, `tenant_id`, dan `oidc_sid`, dengan indeks `user_id` dan `oidc_sid`;
  - token dirotasi saat login dan saat role berubah.
- Cookie memakai awalan `__Host-`, `Secure`, `HttpOnly`, dan `SameSite=Lax`.
- CSRF dicegah dengan `http.CrossOriginProtection` (Go 1.25), yang memeriksa `Sec-Fetch-Site` dan
  `Origin`. Tidak ada token CSRF. Request `GET` tidak pernah mengubah data.
- Login OIDC memakai `coreos/go-oidc` v3.19 atau lebih baru (`VerifyLogout`) dan
  `golang.org/x/oauth2`. PKCE hanya dipakai bila discovery IdP mengiklankannya. Standar Ecopa melarang
  mengarang PKCE; issuer Ecopa adalah `"ecopa"` (bukan URL) dan `aud` adalah origin aplikasi. Detail
  ada di [Integrasi Ecopa](../../apps/api/ECOPA.md).
- Role, status aktif, dan penugasan divisi dibaca dari database pada setiap request, sehingga
  perubahan berlaku segera.
- Menonaktifkan user mencabut semua sesinya di transaksi yang sama.
- Sesi berakhir setelah 60 menit idle atau 12 jam absolut. Keduanya bisa diatur lewat konfigurasi.
- `POST /auth/logout-all` mencabut semua sesi pemanggil. `DELETE /users/{id}/sessions` (admin)
  mencabut semua sesi user lain.
- Sesi dan key idempotensi yang kedaluwarsa dibersihkan berkala.

## Konsekuensi

- Sesi bisa dicabut per user atau per `sid` dengan satu query berindeks.
- Klien web tidak perlu mengelola token CSRF; cukup `credentials: 'same-origin'`.
- Saran riset React untuk memakai token CSRF di header tidak diikuti.
