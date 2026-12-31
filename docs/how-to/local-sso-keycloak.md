# Uji SSO Ecopa lokal dengan Keycloak

Keycloak 26.8.2 menggantikan Ecopa untuk uji SSO manual dan back-channel logout sungguhan, khusus
development. Latar belakangnya ada di
[Integrasi Ecopa, bagian 16](../../apps/api/ECOPA.md#16-pengujian-dengan-idp-oidc-lokal).

- Compose-nya terpisah dari `compose.yaml` (Postgres): project `palemo_v2_idp`, port
  `127.0.0.1:8180`.
- Semua rahasia di sini hanya untuk development dan dibangkitkan acak oleh `deploy/idp/setup.sh` ke
  `deploy/idp/.env` (di-gitignore, mode 600).
- Realm tidak memuat rahasia: `realm-palemo.json` memakai placeholder
  `${PALEMO_IDP_CLIENT_SECRET}` dan `${PALEMO_IDP_USER_PASSWORD}` yang diisi saat
  `--import-realm`.

## Isi realm `palemo-dev`

- Client confidential `http://localhost:8081`. `client_id` sengaja sama dengan
  `PALEMO_PUBLIC_ORIGIN`. Logout token Keycloak selalu ber-`aud` = `client_id`, karena mapper
  audience hanya berlaku untuk ID token dan access token. Hanya dengan cara ini kedua token ber-`aud`
  = origin seperti Ecopa.
- Standard flow, `client_secret_post` diterima, redirect `http://localhost:8081/auth/ecopa/callback`,
  dan PKCE opsional.
- Back-channel logout `http://host.docker.internal:8081/oidc/backchannel-logout`, dengan
  *session required* dimatikan (logout token hanya berisi `sub`, seperti Ecopa).
- Mapper: audience tetap `http://localhost:8081` (Add to ID token), `organization` = `{id, slug,
  name}` dari atribut user `org_id`, `org_slug`, `org_name`, `platform_admin` (boolean), dan
  `app_role`.
- User uji memakai password `PALEMO_IDP_USER_PASSWORD` dari `deploy/idp/.env` dan email
  `USERNAME@palemo.test`. `sub` Keycloak adalah id user tetap di realm (mis.
  `00000000-0000-4000-8000-0000000000b1` untuk `owner-b`).

Login Ecopa punya tiga kasus onboarding:

| Kasus | Keadaan | Hasil |
|---|---|---|
| 1 | Organisasi di Ecopa sudah terhubung ke tenant. | User masuk; barisnya dibuat atau diperbarui. Tenant yang dibuat sebelum Ecopa aktif ("tenant lama") ditautkan sekali ke organisasi di Ecopa lewat CLI `ecopa link-tenant`. |
| 2 | Organisasi di Ecopa belum punya tenant, dan user adalah owner organisasi di Ecopa (`app_role = admin`). | User diarahkan ke wizard Siapkan organisasi (`/onboarding/workspace`) untuk membuat tenant. |
| 3 | Organisasi di Ecopa belum punya tenant, dan user anggota biasa. | Login ditolak dengan `workspace_not_ready`. |

| Username | Organisasi di Ecopa | `platform_admin` | `app_role` | Dipakai untuk |
|---|---|---|---|---|
| `platform-owner` | `1` Organisasi Default | true | admin | Kasus 1: tenant lama ditautkan ke organisasi default. |
| `owner-b` | `1002` PT Bumi | false | admin | Kasus 2: wizard Siapkan organisasi. |
| `member-b` | `1002` PT Bumi | false | user | Kasus 3, lalu kasus 1 setelah Organisasi dibuat. |
| `member-c` | `1003` PT Cakra (tanpa tenant) | false | user | Kasus 3 (`workspace_not_ready`). |
| `no-org` | `null` | false | user | `ecopa_no_organization`. |

## Siapkan Keycloak dan API

Jalankan langkah berikut dari `api`:

1. Bangkitkan rahasia dev sekali. Skrip ini tidak menimpa `deploy/idp/.env` yang sudah ada:

   ```sh
   ./deploy/idp/setup.sh
   ```

2. Jalankan Keycloak dan tunggu sampai healthy (±30 detik):

   ```sh
   docker compose -f deploy/idp/compose.yaml up -d
   ```

3. Periksa discovery:

   ```sh
   curl -s http://localhost:8180/realms/palemo-dev/.well-known/openid-configuration | head -c 200
   ```

4. Di `.env` API (development saja), pasang `APP_ENV=development`,
   `PALEMO_PUBLIC_ORIGIN=http://localhost:8081`, `PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true`, dan
   `PALEMO_OIDC_PKCE=auto`.

5. Tambahkan kunci rahasia dev:

   ```sh
   echo "PALEMO_SECRET_KEYS=dev1:$(openssl rand -base64 32)" >> .env
   ```

6. Siapkan database:

   ```sh
   make db-up migrate-up seed-dev
   ```

7. Konfigurasikan integrasi tanpa alur registrasi, karena Keycloak tidak punya API registrasi
   Ecopa. Client secret dibaca dari stdin, dan perintah ini hanya ada di `APP_ENV=development`:

   ```sh
   ( set -a; . ./.env; . ./deploy/idp/.env; set +a
     printf '%s' "$PALEMO_IDP_CLIENT_SECRET" | go run ./cmd/api ecopa dev-configure \
       --ecopa-url http://localhost:8180/realms/palemo-dev --client-id http://localhost:8081 )
   ```

8. Untuk kasus 1, tautkan tenant seed "Palemo Dev" ke organisasi default di Ecopa (id `1`).
   Lakukan sekali saja:

   ```sh
   ( set -a; . ./.env; set +a
     TENANT_ID=$(docker exec palemo_v2_postgres psql -U postgres -d palemo_dev -Atc \
       "select id from tenants where name = 'Palemo Dev'")
     go run ./cmd/api ecopa link-tenant --tenant-id "$TENANT_ID" --organization-id 1
     go run ./cmd/api ecopa status )
   ```

9. Jalankan API di `127.0.0.1:8081` dengan `make run`. Origin harus persis
   `http://localhost:8081`.

Bila login di Safari atau WebKit gagal dengan `ecopa_state_invalid`, lihat
[Pemecahan masalah](troubleshooting.md#login-ecopa-di-safari-atau-webkit-gagal-dengan-ecopa_state_invalid).

## Uji login

Buka `http://localhost:8081/auth/ecopa/redirect?return_to=/`, atau pilih **Masuk dengan Ecopa** di
aplikasi web. Masuk di halaman Keycloak dengan user dari tabel, lalu periksa `GET /api/v1/me`.
Pakai jendela privat per user, atau keluar dari Keycloak di antara percobaan, karena Keycloak
mengingat sesi SSO-nya.

Hasil yang diharapkan:

- `platform-owner` masuk ke tenant "Palemo Dev" (kasus 1). User baru dibuat sebagai `admin`
  (Platform Owner di tenant organisasinya sendiri), dan `me.platform_admin = true`.
- `member-b` sebelum Organisasi ada diarahkan ke `/login?error=workspace_not_ready` (kasus 3, tanpa
  wizard). `member-c` mendapat hasil yang sama. `no-org` diarahkan ke
  `/login?error=ecopa_no_organization`.
- `owner-b` diarahkan ke `/onboarding/workspace` (kasus 2). Membuat Organisasi
  (`POST /api/v1/auth/ecopa/onboarding/workspace`) menghasilkan tenant baru yang tertaut ke
  organisasi `1002` di Ecopa, dengan `owner-b` sebagai `admin`.
- `member-b` setelah itu langsung masuk ke tenant PT Bumi sebagai `staff` (kasus 1). User tidak
  pernah bisa memilih atau melihat tenant lain.

## Uji back-channel logout

Keycloak memanggil API di host lewat `host.docker.internal:8081`. Picu logout dengan salah satu
cara berikut:

- Di admin console `http://localhost:8180/admin` (user `admin`, password
  `KC_BOOTSTRAP_ADMIN_PASSWORD`), buka realm `palemo-dev` › **Users**, pilih user, buka tab
  **Sessions**, lalu pilih **Sign out**. Alternatifnya, pilih **Sign out all active sessions** di
  halaman **Sessions**.
- Untuk logout yang dimulai aplikasi, buka `ecopa_logout_url` dari `GET /api/v1/auth/config`
  (`…/realms/palemo-dev/protocol/openid-connect/logout`) lalu konfirmasi.

Keycloak mengirim satu `logout_token` (form, RS256, `sub` tanpa `sid`, `aud` = origin) per sesi
Keycloak user itu. API membalas `200 {"status":"logged_out"}`, dan request berikutnya dengan cookie
Palemo lama mendapat `401`.

## Uji PKCE

Dengan `PALEMO_OIDC_PKCE=auto`, API mengirim `code_challenge` (S256) karena discovery Keycloak
mengiklankannya. Dengan `PALEMO_OIDC_PKCE=off` (restart API), API tidak memakai PKCE, persis seperti
Ecopa, dan login tetap berhasil karena client tidak mewajibkannya. Periksa parameternya di URL
redirect ke Keycloak.

## Pakai origin lain

Realm hanya memuat client `http://localhost:8081`. Untuk origin lain (mis. bila port 8081 sedang
dipakai), lakukan langkah berikut:

1. Klon client itu lewat admin API, atau lewat admin console › **Clients** › **Import**.
2. Ganti `client_id`, redirect URI, mapper audience, dan `backchannel.logout.url`
   (`http://host.docker.internal:PORT/oidc/backchannel-logout`) dengan origin baru.
3. Jalankan langkah 7 di [Siapkan Keycloak dan API](#siapkan-keycloak-dan-api) dengan
   `--client-id` origin itu.
4. Jalankan API dengan `PALEMO_PUBLIC_ORIGIN` dan `HTTP_ADDR` yang sesuai.

Client tambahan hilang saat Keycloak dihentikan dengan `down`, karena realm diimpor ulang.

## Hentikan Keycloak dan rotasi rahasia

Hentikan Keycloak dengan perintah berikut (tanpa volume):

```sh
docker compose -f deploy/idp/compose.yaml down
```

Realm diimpor ulang saat `up`; sesi dan perubahan di admin console hilang.

Untuk merotasi rahasia, ikuti langkah berikut:

1. Hapus `deploy/idp/.env`.
2. Jalankan `deploy/idp/setup.sh`.
3. Hentikan Keycloak dengan `down`.
4. Jalankan lagi dengan `up`.
5. Ulangi langkah 7 di [Siapkan Keycloak dan API](#siapkan-keycloak-dan-api).

## Perbedaan Keycloak dari Ecopa

Fake Ecopa `internal/ecopa/ecopatest` menanggung perilaku Ecopa di tes otomatis. Keycloak berbeda
dalam hal berikut:

- Issuer Keycloak berupa URL; issuer Ecopa `"ecopa"`.
- ID token Keycloak berisi `sid` dan `azp`.
- Logout token Keycloak ber-header `typ: Logout`.
- Discovery Keycloak mengiklankan PKCE dan banyak metode autentikasi.
- Keycloak tidak punya API registrasi, webhook HMAC, maupun API akses
  (`/api/apps/{slug}/accesses`).
- `ecopa_profile_url` (`{ecopa_url}/profile/edit`) tidak ada di Keycloak. Halaman akun Keycloak
  ada di `…/realms/palemo-dev/account`.
