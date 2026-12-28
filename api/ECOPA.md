# Integrasi Ecopa untuk Palemo v2 (Go)

## Status: Sudah diimplementasikan, sudah diuji dengan kode Ecopa asli di komputer lokal (2026-12-28, §22), belum dengan Ecopa staging atau produksi
## Dibuat: 2026-12-11. Dicocokkan ulang dengan standar dan kode Ecopa: 2026-12-26 (§21)

Langkah operator untuk registrasi sungguhan ada di
[Hubungkan Palemo ke Ecopa](../docs/how-to/connect-ecopa.md).

Dokumen ini menggantikan `specs/plans/ecopa-child-app-integration.md` (rencana untuk aplikasi
Laravel lama) **untuk v2**. File lama tidak diubah; bagian yang tidak berlaku lagi dicatat di §15.
Keputusan arsitektur v2 ([ADR 0007–0017](../docs/decisions/README.md)) tetap berlaku kecuali penyimpangan yang dicatat
eksplisit di §2.
Kode K1–K9 di dokumen ini adalah nomor keputusan lama: K1 = ADR 0007, K2 = 0008, K2′ = 0009,
K3 = 0010, K4 = 0011, K5 = 0012, K6 = 0013, K7 = 0014, K8 = 0015, dan K9 = 0016.

---

## 1. Sumber kanonik dan hasil pengecekan ulang (2026-12-11)

Repo private `OpenSynergic/app-management-portal`, dibaca lewat `gh api`.

| Dokumen | Commit terakhir yang menyentuh | Catatan |
|---|---|---|
| `docs/CHILD_APP_INTEGRATION_STANDARD.md` (kanonik, 1081 baris) | `89c65a0207` (2026-12-10T01:29Z) | Sama dengan pin rencana lama |
| `docs/prompts/IMPLEMENT_ECOPA_CHILD_APP_INTEGRATION.md` (prompt resmi coding agent) | `89c65a0207` | Ditulis ulang di commit yang sama; isinya konsisten dengan standar |
| `docs/CHILD_APP_REGISTRATION_GUIDE.md` (dirujuk standar) | `cf5c9a8b4b` (2026-08-30) | Tidak berubah |
| `docs/INTEGRATION.md` (kontrak ringkas, dirujuk) | `6c0b438bca` (2026-08-31) | Tidak berubah |
| `docs/CHILD_APP_ENTITY_OWNERSHIP_MIGRATION.md` (dirujuk) | — | Untuk konsumen lama yang memakai `entity.*`/`assignment.*`; v2 tidak pernah memakainya |

**Perubahan sejak `89c65a0207`: tidak ada.** HEAD repo saat dicek adalah `193d2885a9`
(2026-12-10T02:17Z), 3 commit di depan pin. Tidak satu pun menyentuh dokumen integrasi. Yang berubah
hanya UI audit Ecopa sendiri (tab Activity/Sync/Configuration di halaman Child Apps) dan satu
paragraf di `docs/architecture-decisions.md`. Kewajiban aplikasi anak tidak berubah.

Yang perlu diingat dari commit pin itu sendiri: kontrak #10 "audit trail push" (`POST /api/app-audit-logs`)
ditambahkan 2026-12-09 lalu **dicabut** 2026-12-10 (ADR-024). Aplikasi anak menyimpan audit sendiri
dan tidak mengirim apa pun ke Ecopa. Standar kembali ke **sembilan kontrak**, ditambah pengecualian
retensi audit log untuk Organization Owner.

**SDK atau contoh aplikasi anak: tidak ada.** Tree repo tidak berisi SDK, starter, atau contoh
klien. Yang tersedia hanya:
- prompt implementasi resmi (di atas);
- `docs/app-standard/app-spesifik/akunta/child-app-baseline.md` dan `profiles/akunta-child.md`.
  Statusnya "belum diverifikasi terhadap implementasi", dan isinya masih menyebut event lama
  (`user.assigned`, `user.revoked`). **Jangan diikuti**; standar kanonik yang berlaku;
- implementasi acuan Akunta (Laravel), di repo lain dan tidak dibaca di sini.

**Pengecekan ulang 2026-12-26.** Standar, prompt, panduan registrasi, dan `docs/INTEGRATION.md` masih di
commit yang sama. Kode Ecopa sudah maju sampai HEAD `74b8dda328`; perbedaan kode dengan teks standar
dicatat di §21.

Sebelum registrasi sungguhan, cek ulang:
`gh api "repos/OpenSynergic/app-management-portal/commits?path=docs/CHILD_APP_INTEGRATION_STANDARD.md&per_page=5"`.
Kalau SHA teratas bukan `89c65a0207`, baca diff-nya dulu.

### Ringkasan fakta standar yang membentuk desain v2
- Discovery Ecopa: `issuer` **bukan URL** (`"ecopa"`), `token_endpoint_auth_methods_supported: ["client_secret_post"]`,
  `backchannel_logout_supported: true`, `backchannel_logout_session_supported: false`. Ecopa tidak
  mengiklankan `code_challenge_methods_supported`.
- ID token: RS256, `aud` = **origin redirect URI** (bukan `client_id`), berlaku 10 menit; tidak ada
  `sid`, `nonce`, maupun refresh token. Authorization code berlaku 5 menit dan sekali pakai.
- Standar §5: "Do not invent PKCE, nonce, refresh-token, or offline-access behavior".
- Logout token: tanpa `sid`, jadi pencabutan dilakukan per `sub`. Berlaku 5 menit; maksimal 3
  percobaan (timeout 10 detik).
- Webhook: timeout 15 detik, 6 percobaan (60s, 300s, 1800s, 7200s, 28800s); `event_id` tetap sama
  di setiap retry. 2xx = terkirim, 4xx = ditolak permanen, 3xx/5xx = retry.
- Menurut teks standar, aplikasi unrestricted tanpa App Access assignment **tidak** menerima fan-out
  logout untuk RP-initiated logout atau deaktivasi aplikasi.
  Webhook `user.disabled`/`user.deleted` tetap menjadi jalur pemutusan sesi yang independen.

---

## 2. Penyimpangan dari `PLAN.md` dan migrasi gelombang 1 (perlu diketahui subthread API)

| # | Di PLAN / migrasi | Untuk Ecopa | Keputusan |
|---|---|---|---|
| P1 | [0011](../docs/decisions/0011-sesi-di-server-tanpa-token-csrf.md) dan [0017](../docs/decisions/0017-standar-api-rest.md): "OIDC + PKCE" | Standar melarang mengarang PKCE; Ecopa tidak mengiklankannya | PKCE **otomatis**: aktif hanya kalau discovery mengiklankan `S256` di `code_challenge_methods_supported`. Untuk Ecopa hasilnya mati, untuk Keycloak lokal hidup (bisa dipaksa `off` agar meniru Ecopa). Pengganti proteksinya: state sekali pakai yang terikat cookie browser (§6) |
| P2 | [0011](../docs/decisions/0011-sesi-di-server-tanpa-token-csrf.md): `oidc_sid` + index | Ecopa tidak mengirim `sid` | Kolom tetap ada (berguna untuk IdP lain dan Keycloak). Logout Ecopa selalu mencabut per `sub` |
| P3 | go-oidc `NewProvider(issuerURL)` | Issuer `"ecopa"` ≠ URL discovery, jadi `NewProvider` gagal (`IssuerMismatchError`) | Discovery diambil sendiri dari `{ecopa_url}/.well-known/openid-configuration`, lalu `oidc.ProviderConfig{...}.NewProvider`. Jangan memakai `InsecureIssuerURLContext` |
| P4 | `oidc.Config{ClientID: client_id}` | `aud` = origin redirect URI | `oidc.Config{ClientID: origin(redirect_uri), SupportedSigningAlgs: ["RS256"]}` |
| P5 | `users UNIQUE (tenant_id, email)` (000001) | Email adalah atribut yang bisa berubah. Dua akun Ecopa bisa bertukar email, atau email Ecopa bisa bentrok dengan user dev lokal. Upsert berdasarkan `sub` bisa gagal | Migrasi fase 8: ganti dengan unique parsial `WHERE ecopa_sub IS NULL` (hanya akun non-Ecopa). Tambah index non-unik `(tenant_id, email)` untuk pencarian |
| P6 | `users UNIQUE (tenant_id, ecopa_sub)` | Standar: "unique indexed column" | Dipertahankan per tenant. Satu orang Ecopa hanya punya satu organisasi pada satu waktu, tetapi kalau pindah organisasi, baris lama tetap menyimpan histori. Tambah index non-unik `(ecopa_sub)` untuk lookup lintas tenant (§7, §8) |
| P7 | `audit_events.tenant_id NOT NULL` | Mutasi tingkat instance (registrasi, `api_token`, status integrasi) tidak punya tenant | Tabel baru `platform_audit_events` (append-only, tanpa RLS) |
| P8 | `tenants`: runtime role tanpa INSERT ("provisioning bukan aksi runtime") | Wizard onboarding kasus 2 harus membuat tenant | Fungsi `SECURITY DEFINER` sempit `auth_provision_tenant_for_ecopa_org(...)` yang hanya membuat tenant + admin pertama untuk `organization.id` yang belum tertaut (§5) |
| P9 | `audit_events` append-only (trigger `forbid_mutation`, termasuk owner) | Standar: retensi audit log per organisasi diatur Organization Owner (default 365, rentang 30–3650) | Fase 8 **tidak** memangkas audit (audit disimpan selamanya). Pengecualian standar hanya mengatur *siapa* yang memegang setelan retensi. Kalau retensi dibangun, pemegangnya role tenant `admin`, dan pemangkasan butuh fungsi owner khusus yang dikecualikan dari trigger. Dicatat di §14 |
| P10 | K7: River "saat PDF/webhook keluar dibangun" | Rekonsiliasi #09 dan pembersihan tabel sementara butuh job terjadwal | River diperkenalkan di fase 8 (periodic job). Webhook masuk **tidak** di-queue, tetapi diproses sinkron dalam satu transaksi (§7) |

Temuan dari kode go-oidc v3.22.0 (dibaca langsung: `oidc/verify.go`, `oidc/logout.go`, `oidc/jwks.go`
pada tag `v3.22.0`). Celah-celah ini harus ditutup sendiri di lapisan v2:
- `RemoteKeySet` **menerima JWT tanpa `kid`** (mencoba semua kunci). Standar mewajibkan `kid`, jadi
  header harus diparse dan `kid` kosong ditolak.
- `RemoteKeySet` mengambil ulang JWKS **setiap kali** `kid` tidak dikenal. Satu-satunya pengaman
  adalah dedup request yang sedang berjalan, tanpa batas frekuensi. Endpoint logout publik dengan
  `kid` acak bisa memicu fetch JWKS per request (amplifikasi ke Ecopa). Solusinya: `KeySet` sendiri
  yang membungkus `RemoteKeySet`, dengan refresh paling banyak sekali per 60 detik ("bounded refresh"
  sesuai standar).
- `VerifyLogout` memeriksa event claim, larangan `nonce`, `jti`, `exp`, `sub`/`sid`, `iss`, `aud`,
  tetapi **tidak memeriksa `iat`**, padahal standar mewajibkannya. Tambahkan pemeriksaan sendiri:
  `iat` ada, tidak lebih dari 60 detik di masa depan, dan tidak lebih tua dari 10 menit.
- `Verify` tidak mewajibkan `sub` terisi, jadi periksa sendiri. `nbf` diberi kelonggaran 5 menit
  oleh go-oidc. Ini diterima dan dicatat.

---

## 3. Pemetaan kontrak #01–#09 ke v2

Paket baru (mengikuti [struktur kode awal](../docs/plans/api-plan.md#struktur-kode-awal)):

```
internal/
  platform/secretbox/   AES-256-GCM + keyring (§9)
  platform/jobs/        River client, worker registry, periodic jobs (K7)
  auth/                 (ada) sessions; ditambah RevokeAllForUser, RevokeByOIDCSid
  ecopa/
    config/             repo ecopa_config_integration (baca/tulis key standar, enkripsi via secretbox)
    registration/       klien POST /api/app-registration-requests + perintah CLI
    webhook/            handler POST /webhooks/ecopa, verifikasi HMAC, dispatcher event
    oidcrp/             discovery, KeySet terbatas, verifier ID token & logout token, alur redirect/callback
    onboarding/         resolusi tenant 3 kasus, wizard workspace, upsert user
    logout/             handler POST /oidc/backchannel-logout
    reconcile/          River worker #09
    platformadmin/      handler /api/v1/platform/ecopa/* (hanya platform_admin)
    ecopatest/          fake Ecopa (httptest) untuk tes keamanan (§12)
cmd/api/                subcommand: `ecopa register`, `ecopa status`, `ecopa link-tenant`, `ecopa set-status`
```

| # | Kontrak | Paket | Tabel | Endpoint / CLI | Job |
|---|---|---|---|---|---|
| 01 | Tabel `ecopa_config_integration` | `ecopa/config`, `platform/secretbox` | `ecopa_config_integration` (skema persis, §10) | `GET /api/v1/platform/ecopa` (status, tanpa secret) | — |
| 02 | Kode Integrasi | `ecopa/registration` | key `registration_verification_secret` (terenkripsi) | CLI `ecopa register` (kode dibaca dari stdin) | — |
| 03 | Webhook tunggal | `ecopa/webhook`, `ecopa/onboarding`, `auth` | `ecopa_webhook_receipts`, `users`, `sessions`, `audit_events`, `platform_audit_events` | `POST /webhooks/ecopa` | pembersihan receipt (periodic) |
| 04 | Registrasi dari backend | `ecopa/registration` | key `key_integration`, `registration_*`, `app_*`, `base_url`, `ecopa_url`, `webhook_url` | CLI `ecopa register` | — |
| 05 | SSO Authorization Code | `ecopa/oidcrp`, `auth` | `oidc_login_states`, `sessions` | `GET /auth/ecopa/redirect`, `GET /auth/ecopa/callback` | pembersihan state (periodic) |
| 06 | Identitas lokal + App Access | `ecopa/onboarding`, `users` | `users` (+ kolom §10), `oidc_pending_onboardings`, `tenants` | `GET/POST /api/v1/auth/ecopa/onboarding[...]` | — |
| 07 | Otorisasi bisnis lokal | `authz` (sudah ada) | `users.role`, `division_supervisors`, dll. | semua endpoint `/api/v1` | — |
| 08 | Back-channel logout | `ecopa/logout`, `ecopa/oidcrp`, `auth` | `oidc_logout_tokens`, `sessions` | `POST /oidc/backchannel-logout` | pembersihan jti (periodic) |
| 09 | Rekonsiliasi kondisional | `ecopa/reconcile`, `platform/jobs` | `users`, tabel River | `PUT/DELETE /api/v1/platform/ecopa/api-token`, `POST /api/v1/platform/ecopa/reconcile` | `ecopa_reconcile` (periodic + manual) |

Route di luar `/api/v1` (`/webhooks/ecopa`, `/auth/ecopa/*`, `/oidc/backchannel-logout`) wajib ada
di root origin sesuai standar. Route ini didaftarkan di mux **sebelum** fallback SPA (pola
method-specific Go 1.22 lebih spesifik dari `GET /`). Dua endpoint server-ke-server (`/webhooks/ecopa`,
`/oidc/backchannel-logout`) dipasang di luar rantai middleware session dan `CrossOriginProtection`.
Keduanya tidak memakai cookie dan diautentikasi lewat HMAC/JWT. Tetap berlaku: request ID, recover,
logging, `MaxBytesReader`, dan rate limit per IP.

### 3a. Kontrak #07 dan claim Ecopa
- `role`, `app_role`, `app_scopes`, `division(s)`, `ecopa_role`, dan email **tidak pernah** dipakai
  untuk otorisasi bisnis. Otorisasi tetap memakai `authz` + data lokal ([0022](../docs/decisions/0022-supervisor-per-divisi-manager-global-review-per-task.md), [0023](../docs/decisions/0023-hak-akses-struktur-kerja.md)).
- Satu-satunya pemakaian `app_role`: di kasus onboarding 2, untuk memutuskan *apakah wizard boleh
  ditampilkan* (sesuai teks standar "only for `app_role = "admin"`"). Ini keputusan onboarding,
  bukan hak akses ke data. Setelah tenant dibuat, role lokal yang berlaku.
- Role awal user baru (hanya saat baris `users` pertama kali dibuat, tidak pernah disinkron ulang):
  - `admin` jika user membuat workspace lewat wizard (kasus 2), datang dari `app.admin_bootstrap`,
    atau `platform_admin = true` di tenant organisasinya sendiri ("Platform Owner always receives
    `app_role = admin`");
  - selain itu `staff` (least privilege).
  Tidak pernah ada penurunan role otomatis. Perubahan role berikutnya hanya dilakukan di Palemo
  (`PATCH /users/{id}` oleh admin tenant).

---

## 4. Registrasi (kontrak #02, #04) dan callback keputusan

**Keputusan: registrasi awal lewat CLI di server, bukan halaman web.** Sebelum integrasi aktif,
belum ada `platform_admin` (flag itu datang dari Ecopa). Kalau tenant `admin` lokal boleh mengatur
integrasi instance, itu melanggar aturan Platform Owner. CLI juga membuat Kode Integrasi dan
`key_integration` tidak pernah melewati browser. Halaman web untuk ini bisa ditambahkan nanti.

`palemo-api ecopa register --ecopa-url https://… --name Palemo --slug palemo`. Base URL diambil dari
config `PALEMO_PUBLIC_ORIGIN`; kode dibaca dari stdin tanpa echo. Urutannya:
1. Validasi:
   - `ecopa_url` dan `base_url` harus origin `https` saja, tanpa path/query/fragment. `http` hanya
     diizinkan kalau `APP_ENV=development` + `PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true`, untuk fake Ecopa
     dan Keycloak lokal;
   - `slug` cocok dengan `^[a-z0-9]+(-[a-z0-9]+)*$` dan ≤ 80 karakter; `name` ≤ 255;
   - kode di-trim dan harus `[A-Za-z0-9]{16,128}`. Format 32 hex huruf besar hanya "current
     implementation", jadi tidak dipaksakan persis.
2. Tolak tanpa `--force-new` kalau `registration_status` `pending` atau `active`, integrasi `on`, atau
   hasil percobaan sebelumnya tidak diketahui. `--force-new` mewajibkan `--reason`, karena registrasi
   baru merotasi kode dan bisa bentrok dengan permintaan pending (409). Selama registrasi baru
   berjalan, integrasi `off`: tidak ada yang bisa login sampai admin Ecopa menyetujuinya.
3. Buat `webhook_secret` = 32 byte `crypto/rand`, hex huruf kecil (64 karakter).
4. **Satu transaksi, sebelum request dikirim:** upsert `key_integration` (terenkripsi),
   `registration_verification_secret` (terenkripsi), `app_name`, `app_slug`, `base_url`, `ecopa_url`,
   `webhook_url` (`{base_url}/webhooks/ecopa`), `integration_status=off`. Catat
   `platform_audit_events` `ecopa.registration_prepared` tanpa nilai secret.
5. `POST {ecopa_url}/api/app-registration-requests` dengan header `X-Ecopa-Registration-Token` dan
   body `{name, slug, base_url, webhook_secret}`. Klien HTTP: timeout total 15 detik,
   `CheckRedirect` mengembalikan error (redirect tidak diikuti), dan request **tidak di-retry
   otomatis**.
6. `202` + `data.id` valid → satu transaksi: `registration_request_id`, `registration_status=pending`,
   `registration_message`. Audit `ecopa.registration_submitted`.
7. Error:
   - `401`: minta kode baru;
   - `409`: rekonsiliasi dengan admin Ecopa;
   - `422`: tampilkan nama field dari `errors`, tanpa nilai;
   - `429`: berhenti, jangan ulang otomatis;
   - `503`: admin Ecopa harus membuat kode dulu;
   - tidak ada koneksi yang terbentuk (URL salah, DNS, TLS): pesan "tidak terjangkau", tidak ada yang
     terkirim, boleh dicoba lagi (E24);
   - timeout/putus sesudah terhubung: pesan "status tidak diketahui, jangan kirim ulang, hubungi admin
     Ecopa". State lokal (termasuk secret) dibiarkan agar callback tetap bisa diverifikasi (E21).
   Penolakan pasti dengan `--force-new` mengembalikan registrasi sebelumnya persis seperti semula (E22).
   Pesan CLI dan log tidak memuat kode, secret, maupun body request.

Perintah CLI lain:
- `ecopa status`: tampilkan key non-secret dan boolean "ada/tidak" untuk key secret.
- `ecopa set-status on|off`: memutus integrasi darurat.
- `ecopa link-tenant` (§5 kasus 1).
CLI memakai DSN role owner (`PALEMO_DB_OWNER_URL`, sama dengan migrasi), karena tabel instance dan
linking tenant bukan aksi runtime.

**Callback keputusan** (`app.registration.approved` / `rejected`, ditangani webhook §7, urutan
mengikuti standar):
1. Verifikasi HMAC dengan `registration_verification_secret`. Pilihan secret didasarkan pada header
   `X-Ecopa-Event` dan dicek ulang dengan body setelah verifikasi.
2. `subject.registration_request_id` dan `subject.app_slug` harus sama dengan state pending. Kalau
   tidak: `409 {"status":"rejected","code":"registration_mismatch"}`, dan tidak ada yang disimpan.
   Pengecualian: bila respons registrasi hilang, ID-nya belum diketahui dan diambil dari callback ini
   (E21).
3. `subject.redirect_uri` harus persis `{base_url}/auth/ecopa/callback`. Kalau tidak: `422`.
4. Dalam satu transaksi:
   - insert receipt;
   - simpan `client_id` dan `client_secret` (terenkripsi) serta `redirect_uri`;
   - set `registration_status=active` dan `integration_status=on`;
   - audit platform `ecopa.registration_approved` (tanpa nilai secret).
   Commit, lalu `200 {"status":"applied","code":"registration_activated"}`.
5. Rejected: set `registration_status=rejected`, `registration_message` = `reason` (dipotong 500
   karakter, disimpan sebagai teks), integrasi tetap `off`. Respons
   `200 {"status":"applied","code":"registration_rejected"}`.
6. `registration_verification_secret` **tidak** dihapus saat callback pertama. Ia dikosongkan oleh
   job pembersihan 7 hari setelah `registration_status` final. Ini jauh di atas jendela retry
   Ecopa (60+300+1800+7200+28800 detik ≈ 10,5 jam). Angka 7 hari adalah keputusan v2 (§14).

---

## 5. Alur onboarding tiga kasus (kontrak #05/#06 + standar "Tenant onboarding flows")

Tenant selalu ditentukan dari `organization.id` di ID token yang terverifikasi. Tidak pernah dari
email, slug, nama, maupun pilihan user. `organization = null` ditolak (`ecopa_no_organization`).

Resolusi di callback, setelah token valid:
`tenant_id := auth_tenant_id_by_ecopa_org(org.id)` (fungsi sudah ada di 000001).

**Kasus 1 — tenant sudah tertaut (data sudah ada, termasuk Platform Owner).**
- Dalam transaksi tenant (RLS), cari user dengan `(tenant_id, ecopa_sub = sub)`.
  - Ada: perbarui `email`/`display_name` (atribut yang bisa berubah), `platform_admin` dari claim,
    dan `ecopa_synced_at`.
  - Tidak ada: buat dengan role sesuai §3a. `app_access_status=active` karena token membuktikan
    admisi di mode akses aplikasi.
- Tolak login kalau `identity_status ≠ active`, `app_access_status ≠ active`, atau
  `deactivated_at` terisi. Status `revoked` lokal hanya pulih lewat `app.access.restored` atau hasil
  rekonsiliasi aktif, sesuai aturan exclusion di standar. Login sukses tidak dipakai sebagai bukti
  pemulihan.
- Buat session (K4): rotasi token, cookie `__Host-`. Redirect ke `return_to`.
- **Menautkan tenant pra-Ecopa ke organisasi default Ecopa** dilakukan sekali lewat CLI
  `ecopa link-tenant --tenant-id … --organization-id …` (DSN owner):
  - hanya kalau `tenants.ecopa_organization_id IS NULL` dan `organization.id` belum dipakai;
  - dicatat di `platform_audit_events`;
  - user lama yang belum punya `ecopa_sub` **tidak** dicocokkan lewat email secara otomatis.
    Admin menautkannya eksplisit (`PATCH /users/{id}` dengan `ecopa_sub`, hanya admin tenant,
    tercatat audit) atau membiarkan login Ecopa membuat baris baru.
  v2 tidak memigrasi data lama, jadi kasus ini hanya untuk tenant yang dibuat di v2 sebelum Ecopa
  aktif.

**Kasus 2 — tenant belum ada, user adalah Organization Owner (`app_role = "admin"` di organisasi itu).**
- Simpan identitas yang sudah diverifikasi ke `oidc_pending_onboardings`:
  - hash token 32 byte;
  - claim minimal: `sub`, `org.id`, `org.name`, `email`, `name`, `platform_admin`;
  - `expires_at` = +15 menit, sekali pakai.
  Set cookie `__Host-palemo_onboarding` (HttpOnly, Secure, SameSite=Lax, Path=/) lalu redirect ke
  `/onboarding/workspace` (layar web).
- `GET /api/v1/auth/ecopa/onboarding` → `{organization_name, can_create_workspace: true}`.
- `POST /api/v1/auth/ecopa/onboarding/workspace` `{name}`. Membutuhkan `Idempotency-Key` dan
  `CrossOriginProtection`. Langkahnya:
  1. konsumsi record pending (atomik `UPDATE … WHERE used_at IS NULL AND expires_at > now() RETURNING`);
  2. panggil `auth_provision_tenant_for_ecopa_org(org_id, name, sub, email, display_name, platform_admin)`.
     Fungsi definer ini membuat tenant + user `admin` dalam satu transaksi. Kalau
     `ecopa_organization_id` sudah ada (dua owner berlomba), fungsi tidak membuat apa pun dan
     mengembalikan `already_linked`. Owner kedua lalu diproses sebagai kasus 1 dengan role `staff`;
  3. catat audit tenant `tenant.created_via_ecopa` (actor = user baru);
  4. buat session → `201` + `Location: /api/v1/me`.
- Admin hanya untuk tenant itu. Tidak ada entitas dummy (divisi/tim tidak dibuat otomatis).

**Kasus 3 — tenant belum ada, user anggota biasa.**
- Tidak ada record pending dan tidak ada wizard. Redirect ke `/login?error=workspace_not_ready`.
  Web menampilkan "Workspace organisasi Anda belum disiapkan. Hubungi Organization Owner."
- `POST …/onboarding/workspace` tanpa record pending yang sah → `403` (tes keamanan).

User tidak pernah bisa memilih atau melihat tenant organisasi lain. Satu session = satu tenant.

---

## 6. SSO (kontrak #05) — detail v2

`GET /auth/ecopa/redirect?return_to=/…`
1. Kalau `integration_status ≠ on` → `/login?error=ecopa_disabled`.
2. `return_to` harus path relatif: diawali `/`, bukan `//` atau `/\`, tanpa skema, ≤ 512
   karakter. Kalau tidak valid, default `/` (mencegah open redirect).
3. Buat dua nilai acak 32 byte:
   - `state` (dikirim ke Ecopa);
   - `binding` (cookie `__Host-palemo_oidc`, HttpOnly, Secure, SameSite=Lax, Max-Age 600).
   Simpan ke `oidc_login_states`: `sha256(state)`, `sha256(binding)`, `return_to`, `expires_at`
   (+10 menit). Rate limit per IP.
4. Redirect `302` ke `authorization_endpoint` dari discovery dengan parameter `response_type=code`,
   `client_id`, `redirect_uri` (persis nilai tersimpan), dan `state`. Tidak mengirim `nonce`.
   PKCE hanya kalau diiklankan (P1). `scope=openid profile email` dikirim untuk kompatibilitas
   IdP lain; Ecopa mengabaikannya.

`GET /auth/ecopa/callback?code=&state=` (atau `?error=`)
1. `error` → `/login?error=ecopa_denied`. `error_description` tidak pernah dipantulkan ke layar.
2. **Konsumsi state lebih dulu**, atomik:
   `UPDATE oidc_login_states SET used_at=now() WHERE state_hash=$1 AND binding_hash=$2 AND used_at IS NULL AND expires_at>now() RETURNING return_to`.
   Kalau state hilang, kedaluwarsa, sudah dipakai, atau binding-nya tidak cocok: tolak
   (`/login?error=ecopa_state_invalid`). Hapus cookie binding. Binding ini hanya melindungi dari
   **login CSRF** (state terikat ke browser yang memulai alur). Binding **tidak** mencegah
   injeksi authorization code (RFC 9700 §4.5): penyerang yang memperoleh code korban yang belum
   ditukar bisa memulai `/auth/ecopa/redirect` sendiri (state dan binding sah miliknya) lalu
   memanggil callback dengan code korban; pertukaran berhasil karena `client_secret` dan
   `redirect_uri` ada di server, dan tanpa PKCE/nonce tidak ada yang mengikat code ke alur
   penyerang. **Risiko sisa yang diterima** (keputusan P1/E1, Ecopa tidak mengiklankan PKCE maupun
   nonce): bergantung pada code Ecopa yang sekali pakai dan berumur pendek, ditambah
   `Referrer-Policy: no-referrer` dan larangan mencatat code di log. Mode PKCE `auto` langsung
   menyalakan PKCE S256 begitu Ecopa mengiklankannya (§18).
3. Tukar code di backend:
   - `oauth2.Config{Endpoint: {TokenURL, AuthStyle: oauth2.AuthStyleInParams}}` (`client_secret_post`);
   - `Exchange` dengan timeout 10 detik;
   - redirect tidak diikuti.
   Code dan token tidak pernah masuk log.
4. Ambil `id_token` dari respons, lalu verifikasi dengan `IDTokenVerifier` (issuer dari discovery,
   `aud` = origin redirect URI, hanya RS256, `KeySet` terbatas). Pemeriksaan tambahan sendiri:
   - header `alg == RS256` dan `kid` terisi;
   - `sub` tidak kosong dan ≤ 255;
   - `exp` dan `nbf` (go-oidc);
   - `organization.id` berupa string 1–255.
   Claim dibaca dengan `json/v2` ke struct eksplisit.
5. Access token Ecopa **dibuang** (tidak disimpan, tidak dipakai). UserInfo tidak dipanggil: semua
   claim yang dibutuhkan sudah ada di ID token. Karena tidak menyimpan token, tidak ada kewajiban
   enkripsi token.
6. Onboarding §5 → session → `302 return_to`.

Discovery di-cache 1 jam per proses dan di-refresh saat gagal. Semua URL endpoint dari discovery
harus satu origin dengan `ecopa_url` (mencegah konfigurasi salah atau discovery palsu mengarahkan
secret ke host lain). JWKS: `KeySet` sendiri (§2) dengan refresh paling banyak sekali per 60 detik
untuk `kid` tidak dikenal, dan timeout HTTP 5 detik. Set kunci yang di-cache kedaluwarsa setelah
`Cache-Control: max-age` respons JWKS (dibatasi 5 menit–24 jam; default 24 jam; `no-store`,
`no-cache`, dan `max-age=0` dihitung 5 menit agar tidak ada fetch sinkron di setiap verifikasi):
`kid` yang dikenal pada set kedaluwarsa memicu fetch ulang dalam anggaran 60 detik yang sama, dan
set diganti utuh, sehingga kunci yang dihapus Ecopa dari `jwks_uri` berhenti dipercaya. Kalau fetch
ulang gagal, kunci lama tetap dipakai (sama seperti discovery), tetapi paling lama **7 hari** setelah
umur cache habis; sesudah itu cache dibuang dan semua `kid` gagal tertutup sebagai "unavailable"
(503, bisa di-retry) sampai fetch berhasil lagi.

`POST /api/v1/auth/logout` (lokal) mencabut session saat ini. **Keputusan:** fase 8 tidak memanggil
`end_session_endpoint` Ecopa karena standar tidak mendefinisikan parameternya. `GET /api/v1/auth/config`
mengembalikan `ecopa_logout_url` (nilai `end_session_endpoint`, kalau ada). Web boleh menawarkan
"Keluar juga dari Ecopa" sebagai navigasi biasa.

Link edit profil: `GET /api/v1/me` → `ecopa_profile_url = {ecopa_url}/profile/edit` (null kalau
integrasi mati).

---

## 7. Webhook HMAC yang idempotent (kontrak #03)

`POST /webhooks/ecopa`. Body dibatasi `MaxBytesReader` 1 MiB (snapshot `app.admin_bootstrap` bisa
besar); lebih dari itu → `413`. Rate limit per IP longgar (Ecopa melakukan retry).

Urutan pemrosesan:
1. Baca raw body utuh. Wajib ada header `X-Ecopa-Event` (≤ 100), `X-Ecopa-Delivery` (≤ 128), dan
   `X-Ecopa-Signature`. Kalau tidak lengkap → `400`.
2. Pilih secret dari **header** event:
   - `app.registration.approved` / `app.registration.rejected` → `registration_verification_secret`;
   - selain itu → `key_integration`.
   Kalau secret yang dibutuhkan tidak ada → `401`. Gagal membaca DB → `503`, supaya Ecopa retry.
3. `expected := "sha256=" + hex.EncodeToString(hmac.New(sha256.New, secret).Sum(raw))`, lalu
   `hmac.Equal([]byte(expected), []byte(header))`. Kalau tidak cocok → `401`. Ini terjadi **sebelum**
   parse JSON. Akibatnya, registrasi yang ditandatangani dengan `key_integration` (atau sebaliknya)
   otomatis gagal.
4. Parse JSON (`json/v2`, field asing diabaikan untuk kompatibilitas maju; batas kedalaman/ukuran
   dari `MaxBytesReader`).
   - Wajib ada `event`, `event_id` (1–128), `occurred_at` (RFC 3339), dan `subject`.
   - `event ≠ header` → `422 {"status":"rejected","code":"event_mismatch"}`.
   - Untuk event operasional, `subject.app.slug` (kalau ada) ≠ `app_slug` →
     `422 {"status":"rejected","code":"app_slug_mismatch"}`.
5. **Satu transaksi:**
   `INSERT INTO ecopa_webhook_receipts (...) ON CONFLICT (event_id) DO NOTHING RETURNING id`.
   - Tidak ada baris → `200 {"status":"duplicate","event_id":…}` tanpa efek apa pun. Delivery
     konkuren dengan `event_id` sama akan menunggu lock baris, lalu masuk ke cabang ini.
   - Ada baris → jalankan handler. Untuk setiap tenant yang terdampak, panggil
     `set_config('app.tenant_id', …, true)` di transaksi yang sama, supaya RLS berlaku per tenant.
     Lalu ubah user, catat audit tenant (actor `system`, `after` memuat `event_id`, bukan body),
     dan cabut session. Status receipt: `applied`, `ignored` (event tidak dikenal, atau organisasi
     tanpa tenant), atau `stale`.
   - Commit, lalu `200 {"status":"applied","event_id":…}`.
6. Error sementara (DB, deadlock, timeout) → `503`. Tidak pernah 4xx. Panic → `500` (recover
   middleware). Body yang ditandatangani dan secret tidak pernah masuk log. Yang dicatat hanya
   `event`, `event_id`, `delivery`, status, dan durasi.

Pemrosesan **sinkron**, bukan lewat queue: efeknya hanya operasi DB kecil, jauh di bawah timeout 15
detik, dan "commit lalu 2xx" lebih sederhana daripada "queue lalu 2xx".

**Urutan event dan event basi.** Retry bisa membuat event tiba tidak berurutan; misalnya `granted`
lama tiba setelah `revoked`. Karena itu `users` menyimpan dua jam logis:
- `ecopa_access_event_at` untuk `app.access.*`;
- `ecopa_identity_event_at` untuk `user.*`.
Event mengubah state hanya kalau `occurred_at >= jam tersebut`; kalau tidak, receipt diberi status
`stale`. Pencabutan session tetap dijalankan walau event basi. Dampaknya hanya membuat user login
ulang, dan arah ini aman.

**Batas kesegaran `app.admin_bootstrap` (E18).** Event ini tidak punya jam logis per user, dan HMAC
hanya menutupi body (tanpa jendela waktu), sehingga delivery yang tersadap bisa diterapkan ulang
setelah receipt-nya dihapus (90 hari, E9). Karena itu `app.admin_bootstrap` dengan `occurred_at`
lebih tua dari **60 hari** (lebih pendek dari retensi receipt) atau lebih dari **5 menit** di masa
depan → `200 {"status":"applied"}` dengan receipt `stale` dan tanpa efek (konstanta
`bootstrapMaxAge`/`bootstrapMaxSkew` di `webhook/apply.go`). Replay oleh operator Ecopa (§18 no. 9)
harus membawa `occurred_at` baru.

**Onboarding kasus 2 yang tertunda.** `app.access.revoked`, `user.disabled`, `user.deleted`, dan
`user.updated` dengan `status:false` menutup semua baris `oidc_pending_onboardings` yang masih
terbuka untuk `sub` itu; `user.updated` dengan `platform_admin` menutup baris yang flag
tersimpannya berbeda. Ini terjadi sebelum pencarian baris `users` (sub tersebut biasanya belum punya
tenant, E7), dicatat sebagai audit platform `ecopa.pending_onboarding_invalidated`, dan membuat
`POST …/onboarding/workspace` menjawab `401` (login ulang dengan claim terbaru).

**Handler** (tenant = `subject.organization.id` / `admins[].organization.id` → `auth_tenant_id_by_ecopa_org`):

| Event | Efek |
|---|---|
| `app.registration.*` | §4 |
| `app.admin_bootstrap` | Per admin: tentukan tenant dari `admins[].organization.id`. Upsert berdasarkan `(tenant, ecopa_sub = id)` dengan `role = admin`. Kalau user sudah ada, role-nya dinaikkan ke `admin`; tidak ada penurunan. Admin yang tidak ada di daftar tidak dihapus. Organisasi tanpa tenant dilewati (dicatat `ignored` per admin). Tidak ada entitas dummy |
| `app.access.granted` / `restored` | Tenant dari `subject.organization`. Upsert user (`email`, `name` dari `subject.user`), `app_access_status=active`. Role lokal tidak disentuh. Kalau tenant belum ada → `ignored` (user akan dibuat saat login kasus 1/2) |
| `app.access.revoked` (termasuk `hard_deleted`) | `app_access_status=revoked` di **semua** baris dengan `ecopa_sub = user_id` (lewat `auth_ecopa_user_refs_by_sub`), lalu cabut semua session-nya. Data bisnis tidak dihapus |
| `user.updated` | Perbarui `email`/`display_name` di semua baris dengan sub itu. Kalau `platform_admin` berubah → simpan dan cabut semua session user. Kalau payload membawa `subject.organization`, perubahan profil dan `platform_admin` hanya diterapkan ke baris di tenant organisasi itu, karena admin tenant bisa menautkan baris lokal ke sub mana pun. Pencabutan session dan `status:false` tetap berlaku untuk semua baris sub itu |
| `user.enabled` | `identity_status=active` (login tetap perlu App Access dan `deactivated_at` kosong) |
| `user.disabled` | `identity_status=disabled` + cabut semua session |
| `user.deleted` | `identity_status=deleted` + cabut semua session. Baris tidak dihapus |
| lainnya | `200 {"status":"applied"}` dengan receipt `ignored` (kompatibilitas maju) |

`auth_ecopa_user_refs_by_sub(sub)` adalah fungsi `SECURITY DEFINER` yang mengembalikan pasangan
`(tenant_id, user_id)` untuk satu `ecopa_sub`, dengan `LIMIT 100` (dibatasi jumlah tenant tempat
orang itu pernah tercatat). Fungsi ini dibutuhkan karena `users` berada di bawah RLS, sementara
event `user.*` dan logout token tidak selalu menunjukkan tenant yang memegang baris lama.

Pencabutan session: `UPDATE sessions SET revoked_at = now() WHERE tenant_id = $1 AND user_id = $2 AND revoked_at IS NULL`
(index `sessions_user_idx`). Middleware session juga menolak user dengan `identity_status ≠ active`,
`app_access_status ≠ active`, atau `deactivated_at` terisi (join yang memang sudah dilakukan untuk
memuat role). Ini jadi lapis kedua kalau pencabutan session terlewat.

---

## 8. Back-channel logout (kontrak #08)

`POST /oidc/backchannel-logout`, `Content-Type: application/x-www-form-urlencoded`, body dibatasi
16 KiB, rate limit per IP.
1. `logout_token` dari form. Kalau kosong → `400 {"error":"invalid_request"}`.
2. `verifier.VerifyLogout(ctx, token)` (go-oidc v3.22): signature RS256 via `KeySet` terbatas,
   event claim, tidak ada `nonce`, `jti`, `exp`, `iss`, `aud` = origin redirect URI. Pemeriksaan
   tambahan sendiri: header `kid` terisi, `iat` ada dan wajar (§2), dan `sub` terisi. Ecopa selalu
   mengirim `sub`; logout token tanpa `sub` ditolak untuk provider Ecopa. Untuk IdP lain, cukup `sid`.
   Token tidak valid → `400 {"error":"invalid_token"}`, tanpa detail. Kegagalan fetch JWKS → `503`,
   supaya Ecopa retry.
3. **Satu transaksi:**
   - `INSERT INTO oidc_logout_tokens (issuer, jti, expires_at) ON CONFLICT DO NOTHING`. Kalau
     sudah ada → langsung `200 {"status":"logged_out"}`. Efeknya sudah diterapkan sebelumnya, jadi
     respons ini idempoten.
   - Cabut semua session milik `sub` di semua tenant (`auth_ecopa_user_refs_by_sub` → update
     `sessions`).
   - Kalau ada `sid`, cabut juga `WHERE oidc_sid = $sid`.
   - Tutup onboarding kasus 2 yang masih terbuka untuk `sub` (`oidc_pending_onboardings`, §7),
     audit platform `ecopa.pending_onboarding_invalidated`.
   - Catat audit tenant `session.revoked_by_idp` per tenant terdampak.
   Commit, **lalu** `200 {"status":"logged_out"}`.
4. Tidak ada "persistent login / remember-me" di v2. Satu-satunya penyimpanan session adalah tabel
   `sessions` (tanpa Redis), jadi "revoke di storage driver yang benar-benar dipakai" terpenuhi.

Jalur `user.disabled`/`user.deleted` (§7) tetap independen dari logout token. Jalur ini wajib
karena aplikasi unrestricted tanpa assignment tidak menerima fan-out logout (§1).

---

## 9. Penyimpanan secret terenkripsi

- `internal/platform/secretbox`: AES-256-GCM (`crypto/aes` + `crypto/cipher`), nonce acak 12 byte
  per enkripsi.
  - Format nilai: `v1:<key_id>:<base64url(nonce‖ciphertext‖tag)>`.
  - **AAD = `name` key** (misalnya `client_secret`), supaya ciphertext tidak bisa dipindah ke key
    lain.
- Kunci master **bukan** konfigurasi integrasi (standar melarang `.env` sebagai sumber kebenaran
  *konfigurasi integrasi*, bukan kunci enkripsi). Kunci master berasal dari
  `PALEMO_SECRET_KEYS="<key_id>:<base64 32 byte>[,…]"`:
  - kunci pertama dipakai untuk enkripsi, semua kunci bisa dipakai untuk dekripsi;
  - rotasi dilakukan lewat CLI `ecopa rotate-secrets` yang mengenkripsi ulang;
  - startup gagal kalau kunci tidak ada sementara ada nilai terenkripsi.
- Key terenkripsi: `registration_verification_secret`, `key_integration`, `client_id`,
  `client_secret`, `api_token` (persis daftar standar).
- Secret yang sudah didekripsi hanya hidup di memori proses (`[]byte`) dan tidak punya `String()`
  atau `MarshalJSON`. Tipe `Secret` dengan `LogValue()` mengembalikan `"[REDACTED]"` (`slog.LogValuer`).
- Tidak pernah dikembalikan oleh API mana pun. `GET /api/v1/platform/ecopa` hanya mengembalikan
  `has_client_secret: true`, dan seterusnya.
- Redaksi log: handler slog menghapus header `Authorization`, `X-Ecopa-Registration-Token`,
  `X-Ecopa-Signature`, `Cookie`, dan `Set-Cookie`, serta parameter `code`, `state`, `logout_token`.
  Body webhook tidak pernah di-log.
- Argumen job River tidak memuat secret. Job membaca dari `ecopa/config` saat dijalankan.

---

## 10. Migrasi tambahan (fase 8, setelah migrasi gelombang 1–4; nomor menyesuaikan)

Semua migrasi punya up + down dan dijalankan sebagai `palemo_owner`. Grant ke `palemo_app` minimal.

1. **`ecopa_config_integration`** (instance-level, **tanpa** `tenant_id` dan RLS; pengecualian
   seperti `sessions`):
   ```sql
   CREATE TABLE ecopa_config_integration (
       id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY CHECK (id > 0), -- BIGINT UNSIGNED tidak ada di Postgres
       name  varchar(100) NOT NULL UNIQUE,
       value text
   );  -- tanpa created_at/updated_at (standar)
   GRANT SELECT, INSERT, UPDATE ON ecopa_config_integration TO palemo_app;
   ```
   Tidak ada CHECK pada `name`, supaya skemanya tetap identik dengan standar. Validasi key
   dilakukan di `ecopa/config` dengan allowlist 15 key standar. Key tambahan tidak boleh disimpan
   di tabel ini.
2. **`users`**, kolom baru:
   - `identity_status text NOT NULL DEFAULT 'active' CHECK (… IN ('active','disabled','deleted'))`;
   - `app_access_status text NOT NULL DEFAULT 'active' CHECK (… IN ('active','revoked'))`;
   - `platform_admin boolean NOT NULL DEFAULT false`;
   - `ecopa_identity_event_at timestamptz`, `ecopa_access_event_at timestamptz`, `ecopa_synced_at timestamptz`.
   Perubahan constraint:
   - `DROP CONSTRAINT users_tenant_id_email_key`, diganti
     `CREATE UNIQUE INDEX users_local_email_uq ON users (tenant_id, email) WHERE ecopa_sub IS NULL`
     dan `CREATE INDEX users_tenant_email_idx ON users (tenant_id, email)` (P5);
   - `CREATE INDEX users_ecopa_sub_idx ON users (ecopa_sub) WHERE ecopa_sub IS NOT NULL` (P6).
   Index di tabel besar dibuat `CONCURRENTLY` di file terpisah (K3); di fase 8 tabel masih kecil.
3. **`ecopa_webhook_receipts`** (instance-level, tanpa RLS):
   - kolom: `id uuid uuidv7()`, `event_id text UNIQUE CHECK 1..128`, `event text CHECK 1..100`,
     `delivery_id text CHECK 1..128`, `occurred_at timestamptz`, `tenant_id uuid NULL REFERENCES tenants`,
     `status text CHECK IN ('applied','ignored','stale')`, `code text`, `received_at timestamptz DEFAULT now()`;
   - **tanpa payload**;
   - index `(received_at)` untuk pembersihan;
   - grant `SELECT, INSERT, DELETE` (DELETE hanya untuk job pembersihan).
4. **`oidc_login_states`** (tanpa RLS; dipakai sebelum tenant diketahui):
   - kolom: `state_hash bytea PRIMARY KEY CHECK octet_length = 32`, `binding_hash bytea NOT NULL CHECK 32`,
     `return_to text NOT NULL CHECK 1..512`, `created_at`, `expires_at`, `used_at`;
   - index `(expires_at)`;
   - grant `SELECT, INSERT, UPDATE, DELETE`.
5. **`oidc_pending_onboardings`** (tanpa RLS):
   - kolom: `token_hash bytea PK CHECK 32`, `ecopa_sub`, `ecopa_organization_id`, `organization_name`,
     `email`, `display_name`, `platform_admin`, `can_create_workspace boolean`, `created_at`,
     `expires_at`, `used_at`;
   - CHECK panjang mengikuti `users`/`tenants`; index `(expires_at)`.
6. **`oidc_logout_tokens`** (tanpa RLS):
   - kolom: `issuer text`, `jti text CHECK 1..255`, `expires_at timestamptz`, `received_at`;
     `PRIMARY KEY (issuer, jti)`;
   - index `(expires_at)`;
   - grant `SELECT, INSERT, DELETE`.
7. **`platform_audit_events`** (append-only, tanpa `tenant_id` wajib dan tanpa RLS):
   - kolom: `id`, `actor_type ('user','system','cli')`, `actor_tenant_id uuid NULL`, `actor_id uuid NULL`,
     `action`, `request_id`, `before jsonb`, `after jsonb` (tanpa secret; CHECK ukuran ≤ 64 KiB),
     `created_at`;
   - trigger `forbid_mutation` seperti `audit_events`;
   - grant `SELECT, INSERT`.
8. **Fungsi `SECURITY DEFINER`** (owner, `search_path` tetap, `EXECUTE` hanya untuk `palemo_app`,
   ditambah policy SELECT/INSERT khusus `palemo_owner` seperti `owner_definer_lookup` di 000001):
   - `auth_ecopa_user_refs_by_sub(p_sub text) RETURNS TABLE (tenant_id uuid, user_id uuid)` dengan
     `LIMIT 100`;
   - `auth_provision_tenant_for_ecopa_org(p_org_id text, p_tenant_name text, p_sub text, p_email text, p_display_name text, p_platform_admin boolean) RETURNS TABLE (tenant_id uuid, user_id uuid, outcome text)`.
     Fungsi ini hanya melakukan INSERT tenant + user `admin`. `ON CONFLICT (ecopa_organization_id)`
     → `outcome = 'already_linked'`, tanpa efek. Fungsi tidak bisa mengubah tenant yang sudah ada.
9. **River**: tabel River di-embed sebagai migrasi golang-migrate dari output `river migrate-get`
   untuk versi River yang dipin. Perintah itu perlu dicek saat implementasi. Tabel River
   instance-level tanpa RLS, dan argumen job tidak memuat secret.

Kolom `tenants.ecopa_organization_id` dan `sessions.oidc_sid` sudah ada di 000001, jadi tidak perlu
migrasi.

---

## 11. Rekonsiliasi dengan River (kontrak #09)

- Aktif hanya kalau `integration_status=on`, `registration_status=active`, dan `api_token` ada.
  `api_token` ada berarti admin Ecopa sudah mengaktifkan Restricted Access, karena token hanya
  diberikan dalam kondisi itu.
- `api_token` diisi platform admin lewat `PUT /api/v1/platform/ecopa/api-token` (write-only,
  dienkripsi, dicatat `platform_audit_events` tanpa nilai) atau CLI. Dihapus lewat `DELETE`.
- Worker `ecopa_reconcile` (`river.NewPeriodicJob(river.PeriodicInterval(6*time.Hour), …)`, dicek
  di dokumentasi resmi River "Periodic jobs"):
  - unique per periode supaya tidak berjalan ganda;
  - bisa dipicu manual lewat `POST /api/v1/platform/ecopa/reconcile` (`Idempotency-Key`, `202`).
- Langkah:
  1. `t0 := now()`. Ambil `GET {ecopa_url}/api/apps/{app_slug}/accesses?per_page=200&include_revoked=false`
     dengan `Authorization: Bearer {api_token}`, ikuti `meta.current_page`/`last_page`.
     - Batas keras 500 halaman (100.000 akses); lebih dari itu → job gagal.
     - Timeout per request 15 detik.
     - `401`/`403`/`404`/`5xx`/meta tidak konsisten → job **gagal** dan dicatat di log error, tanpa
       mengubah apa pun. River melakukan retry dengan backoff; kegagalan terlihat di status job.
     - Pengecekan per user (`GET /api/users/{id}/app-accesses`) dipakai untuk memeriksa ulang sebelum
       mencabut, kalau jumlah calon pencabutan > 20% user aktif atau daftarnya lebih dari satu
       halaman. Ecopa tidak menjamin urutan antarhalaman, jadi satu user bisa terlewat. `404` di sini
       berarti user sudah tidak ada di Ecopa dan dihitung tanpa akses (E23).
  2. Bentuk himpunan `active_subs` dari `user_id` (string).
  3. Per tenant yang tertaut (iterasi bertahap, 500 user per batch, transaksi per batch dengan
     `set_config` tenant):
     - user `ecopa_sub IS NOT NULL` dengan `app_access_status=active`, bukan `platform_admin` (E23),
       tidak ada di `active_subs`, dan `ecopa_access_event_at < t0` → `revoked` + cabut session + audit
       `user.access_revoked_by_reconcile`;
     - user `revoked` yang ada di `active_subs` dan `ecopa_access_event_at < t0` → `active` (hasil
       aktif = bukti otoritatif sesuai standar) + audit;
     - set `ecopa_access_event_at = t0` hanya untuk baris yang diubah.
     Tidak pernah membuat user baru, mengubah role, membership, atau divisi.
  4. Ringkasan (jumlah dicek, dicabut, dipulihkan) dicatat di log dan `platform_audit_events`
     `ecopa.reconcile_completed`.
- Job periodik lain di River yang sama:
  - pembersihan `oidc_login_states` dan `oidc_pending_onboardings` kedaluwarsa (harian);
  - `oidc_logout_tokens` dengan `expires_at < now() - 1 hari`;
  - `ecopa_webhook_receipts` yang lebih tua dari 90 hari. Ini jauh di atas jendela retry 10,5 jam;
  - pengosongan `registration_verification_secret` 7 hari setelah status final (§4).
  - session kedaluwarsa (kalau belum dibuat di fase 1).

---

## 12. Otorisasi `platform_admin` vs role tenant

| Area | Siapa | Penegakan |
|---|---|---|
| Integrasi Ecopa (status, `api_token`, rekonsiliasi), retensi log operasional, setelan instance lain kelak (SMTP, queue, feature flag) | `users.platform_admin = true` pada user session | Middleware `RequirePlatformAdmin` membaca baris `users` per request (bukan dari cookie). Prefix route `/api/v1/platform/*`. Menu web disembunyikan memakai flag `platform_admin` dari `/me` (hanya tampilan) |
| Registrasi awal, `set-status`, `link-tenant`, rotasi kunci | Operator server | CLI dengan DSN owner, bukan HTTP |
| Data tenant: divisi, user, role, objective, project, audit tenant | Role tenant (`admin`, `manager`, `supervisor`, `staff`) sesuai `authz` | Tidak berubah. **`platform_admin` tidak memberi akses ke data tenant lain.** Session tetap terikat satu tenant, dan RLS tetap berlaku |
| Retensi audit log tenant (kalau dibangun) | Tenant `admin` (setara Organization Owner) | Lihat P9 |

- `platform_admin` diisi dari claim saat login dan dari `user.updated`. Kalau nilainya berubah,
  semua session user dicabut (standar).
- `platform_admin` tidak pernah memberi atau mencabut role bisnis.
- Ecopa Organization Owner (`app_role=admin`, `platform_admin=false`) **tidak** otomatis menjadi
  admin tenant, kecuali sebagai pembuat workspace di kasus 2.

---

## 13. Endpoint untuk ditambahkan ke `openapi.yaml` (daftar saja; file tidak diubah di sini)

Route root (perlu `servers: [{url: /}]` di level path karena berada di luar `/api/v1`). Semuanya
tanpa cookie session kecuali `/auth/ecopa/*`:

| Method | Path | operationId | Ringkasan | Respons |
|---|---|---|---|---|
| GET | `/auth/ecopa/redirect` | `ecopaLoginRedirect` | Mulai login; query `return_to` | 302 |
| GET | `/auth/ecopa/callback` | `ecopaLoginCallback` | Query `code`, `state`, `error` | 302 (ke `return_to`, `/onboarding/workspace`, atau `/login?error=<code>`) |
| POST | `/webhooks/ecopa` | `ecopaWebhook` | Header `X-Ecopa-Event`/`Delivery`/`Signature`; body envelope | 200 `{status, event_id}` / `{status, code}`; 400, 401, 409, 413, 422, 503 |
| POST | `/oidc/backchannel-logout` | `oidcBackchannelLogout` | Form `logout_token` | 200 `{status: logged_out}`; 400, 413, 503 |

`/api/v1` (problem+json untuk error, sesuai §2a):

| Method | Path | operationId | Auth | Catatan |
|---|---|---|---|---|
| GET | `/api/v1/auth/config` | `getAuthConfig` | publik | `{ecopa_enabled, dev_login_enabled, ecopa_logout_url}` |
| GET | `/api/v1/auth/ecopa/onboarding` | `getEcopaOnboarding` | cookie onboarding | `{organization_name, can_create_workspace}`; 401 kalau tidak ada record |
| POST | `/api/v1/auth/ecopa/onboarding/workspace` | `createEcopaWorkspace` | cookie onboarding + `Idempotency-Key` | `{name}` → 201 + `Location`; 403 (bukan owner/kasus 3), 409 (`already_linked`), 422 |
| POST | `/api/v1/auth/logout` | `logout` | session | 204 (kalau belum ada di fase 1) |
| GET | `/api/v1/me` | (sudah ada) | session | **Tambah field** `platform_admin`, `ecopa_profile_url`, `identity_provider` (`ecopa`/`dev`) |
| GET | `/api/v1/platform/ecopa` | `getEcopaIntegration` | session + platform_admin | Key non-secret + `has_*`; tanpa nilai secret |
| PUT | `/api/v1/platform/ecopa/api-token` | `putEcopaApiToken` | platform_admin | `{api_token}` write-only → 204; panjang 16–512 |
| DELETE | `/api/v1/platform/ecopa/api-token` | `deleteEcopaApiToken` | platform_admin | 204 |
| POST | `/api/v1/platform/ecopa/reconcile` | `runEcopaReconcile` | platform_admin + `Idempotency-Key` | 202 `{job_id}`; 409 kalau prasyarat (§11) tidak terpenuhi |
| GET | `/api/v1/platform/ecopa/reconcile/runs` | `listEcopaReconcileRuns` | platform_admin | Cursor pagination; ringkasan dari job River (status, waktu, jumlah, error tanpa secret) |
| PATCH | `/api/v1/users/{id}` | (sudah ada) | tenant admin | **Tambah** field `ecopa_sub` (tautkan akun lama secara eksplisit; unik per tenant; tercatat audit) |

Kode error stabil (`code`) yang perlu dideklarasikan:
`ecopa_disabled`, `ecopa_state_invalid`, `ecopa_denied`, `ecopa_token_invalid`, `ecopa_no_organization`,
`workspace_not_ready`, `workspace_already_linked`, `account_disabled`, `app_access_revoked`,
`platform_admin_required`, `reconcile_unavailable`.

---

## 14. Keputusan yang diambil tanpa pemilik (pilihan yang paling mudah diubah)

| ID | Keputusan | Kenapa mudah diubah |
|---|---|---|
| E1 | PKCE otomatis dari discovery (mati untuk Ecopa), bukan "selalu PKCE" seperti di K4 | Satu flag config; mengikuti standar |
| E2 | Registrasi, `set-status`, dan `link-tenant` lewat CLI, bukan wizard web | Endpoint web bisa ditambah kemudian di atas paket yang sama |
| E3 | Webhook diproses sinkron, tanpa queue | Handler sudah berupa fungsi `(ctx, tx, event)`; bisa dipindah ke worker River |
| E4 | UserInfo tidak dipanggil dan access token dibuang | Bisa ditambah tanpa migrasi |
| E5 | Logout lokal tidak memanggil `end_session_endpoint`; web hanya mendapat URL-nya | Perilaku UI saja |
| E6 | Role awal: wizard, bootstrap, atau Platform Owner → `admin`; lainnya `staff`; tidak pernah turun otomatis | Aturan di satu fungsi |
| E7 | Event untuk organisasi tanpa tenant → 200 + receipt `ignored` (tidak memaksa retry Ecopa) | Ganti status di satu tempat |
| E8 | Jam logis per user untuk event basi (`ecopa_*_event_at`) | Kolom nullable |
| E9 | Retensi: receipt 90 hari, `registration_verification_secret` 7 hari setelah status final, state/onboarding saat kedaluwarsa, jti `exp` + 1 hari. Konstanta di kode, belum bisa diatur | Konstanta |
| E10 | Fase 8 tidak memangkas audit; kalau retensi dibangun, pemegangnya tenant `admin` | Fitur terpisah |
| E11 | Unique email hanya untuk akun non-Ecopa (P5) | Satu migrasi |
| E12 | `platform_audit_events` terpisah dari `audit_events` (P7) | Tabel baru, tanpa mengubah yang lama |
| E13 | Rekonsiliasi tiap 6 jam + manual; pemeriksaan ulang per user kalau calon pencabutan > 20% atau daftar lebih dari satu halaman | Konstanta |
| E14 | Kunci master dari env sebagai keyring dengan `key_id` | Rotasi didukung sejak awal |
| E15 | Usulan slug `palemo` (dari rencana lama); final saat registrasi dan tidak diubah lagi | Belum dikirim ke Ecopa |
| E16 | Login dengan `app_access_status=revoked` lokal ditolak walaupun Ecopa menerbitkan code; pulih hanya lewat `restored` atau rekonsiliasi | Satu kondisi |
| E17 | Tenant pra-Ecopa ditautkan lewat CLI; user lama ditautkan eksplisit oleh admin, tanpa pencocokan email | Bisa ditambah alat bantu kemudian |
| E18 | `app.admin_bootstrap` dengan `occurred_at` > 60 hari lalu atau > 5 menit di masa depan → receipt `stale`, tanpa efek (§7, §17 no. 26) | Dua konstanta di `webhook/apply.go`; alternatif: jam logis per user |
| E19 | Set JWKS kedaluwarsa setelah `Cache-Control: max-age` (5 menit–24 jam), lalu di-fetch ulang dalam anggaran 60 detik; kunci lama dipakai kalau fetch gagal, paling lama 7 hari setelah umur cache habis, lalu gagal tertutup (503) (§6) | Konstanta `jwksMaxAge`, `jwksMinMaxAge`, `jwksStaleLimit` |
| E20 | Back-channel logout dengan `sub` menutup **semua** onboarding kasus 2 yang tertunda milik `sub` itu, termasuk wizard yang sedang berjalan di perangkat/aplikasi lain; user harus login ulang. Disengaja sebagai fail-safe: logout di Ecopa bisa berarti sesi dicuri atau akun dikunci, dan onboarding yang tertunda adalah kredensial untuk membuat workspace. Token yang hanya membawa `sid` tidak menutup apa pun (§8, §17 no. 29 (tes: no. 27)) | Satu query di `logout/logout.go`; alternatif: tutup hanya onboarding dengan `sid` yang sama |
| E21 | Respons registrasi yang hilang tidak menghilangkan kredensial. Kalau hasilnya tidak diketahui, callback approve/reject diterima bila ditandatangani Kode Integrasi percobaan itu dan slug-nya persis; approve juga mewajibkan redirect URI persis. `registration_request_id` lalu diambil dari callback dan audit mencatat `registration_response_lost`. Sebelumnya callback itu dijawab `409`, yang bagi Ecopa penolakan permanen. Kode Integrasi hanya berlaku untuk satu permintaan, jadi HMAC-nya sudah mengikat callback ke percobaan itu | `RegistrationOutcomeUnknown` di `ecopa/config` |
| E22 | `register --force-new` yang pasti ditolak Ecopa (401/409/422/429/503) atau tidak terhubung mengembalikan seluruh konfigurasi sebelumnya. Integrasi yang sudah jalan tidak mati karena percobaan yang gagal | `Snapshot`/`Restore` di `ecopa/config` |
| E23 | Rekonsiliasi tidak mencabut Platform Owner yang tidak ada di daftar akses, karena Ecopa menerima mereka tanpa assignment. Pencabutan lewat `app.access.revoked`, `user.*`, dan logout token tetap berlaku. Organization Owner tidak dikecualikan (§21) | Satu kondisi di `reconcile.go` |
| E24 | Kegagalan sebelum koneksi terbentuk dihitung "tidak ada yang terkirim", bukan "tidak diketahui" | Satu `Kind` di `ecopa/registration` |

---

## 15. Bagian rencana lama (`specs/plans/ecopa-child-app-integration.md`) yang tidak berlaku untuk v2

| Bagian lama | Status untuk v2 |
|---|---|
| "Kondisi sekarang" (tabel status Palemo lama, `notification_delivery_settings.ecopa_*`, `users.external_id`, webhook GitHub, `development-session`, cookie `npms_session`) | **Tidak berlaku.** v2 tidak memakai kode, skema, atau kontrak lama ([0006](../docs/decisions/0006-penulisan-ulang-tanpa-migrasi.md)) |
| D1 `tenants.ecopa_organization_id` | Berlaku, sudah ada di migrasi 000001 |
| D2 multi-organisasi sejak awal | Berlaku |
| D3 role default `staff`, `admin_bootstrap` → `admin` | Berlaku, dilengkapi E6 |
| D4 `platform_admin` untuk pengaturan instance | Berlaku (§12). "SMTP/notifikasi, queue" belum ada di v2 v1 |
| D5 "login lokal / fallback hybrid", `development-session` | **Diganti** dengan dev login v2 (hanya env dev, fase 1) |
| D6 pengecualian `tenant_id` untuk tabel config | Berlaku, juga untuk tabel instance lain di §10 |
| D7 kredensial notifikasi Ecopa / `EcopaNotificationProvider` | **Tidak berlaku.** v2 v1 tidak punya integrasi notifikasi Ecopa |
| "Spec yang harus diperbarui lebih dulu" (`auth-sso.md`, `ecopa-architecture-guidelines.md`, `01-domain-model.md`, `05-…`) | **Bukan prasyarat v2.** v2 mengikuti [keputusan arsitektur](../docs/decisions/README.md) dan dokumen ini. Pembaruan spec lama dilakukan saat v2 menjadi aplikasi utama ([rencana API](../docs/plans/api-plan.md#risiko)) |
| Fase 0.1 sesi Laravel database/Redis + `user_sessions` | **Diganti** dengan tabel `sessions` v2 (K4), sudah ada di 000001 |
| Fase 0.2 prasyarat otorisasi (`updateReview`, `updateTask`, Laravel Policy/Gate) | **Tidak berlaku.** Otorisasi v2 dibangun dari nol di `authz` (fase 1–3) |
| Fase 0.3 nginx/PHP-FPM, pengecualian CSRF Laravel | **Diganti**: satu binary Go menyajikan semuanya; route root didaftarkan sebelum fallback SPA; endpoint server-ke-server di luar `CrossOriginProtection` (§3) |
| Fase 1 data model (path `db/migrations/`, `external_id`, `ecopa_sso_states`, `ecopa_logout_tokens`) | **Diganti** dengan §10 (`ecopa_sub`, `oidc_login_states` dengan binding cookie, `oidc_logout_tokens` per `(issuer, jti)`) |
| Fase 2 "halaman Settings untuk setup awal oleh admin lokal" | **Diganti** dengan CLI (E2) |
| Fase 3 webhook | Berlaku secara substansi; dilengkapi multi-tenant per sub, event basi, dan pemrosesan sinkron (§7) |
| Fase 4 SSO | Berlaku; ditambah binding cookie state dan detail go-oidc (§6, P3/P4) |
| Fase 5 back-channel logout | Berlaku; ditambah pemeriksaan `iat`/`kid` sendiri (§2) |
| Fase 6 retensi audit per tenant + job pembersihan | **Ditunda** (P9/E10) |
| Fase 7 "Artisan command" rekonsiliasi | **Diganti** dengan worker River (§11) |
| Strategi tes "Feature test per kontrak", harness `tmp/upgrade/` | **Diganti** dengan tes keamanan inti lean ([0019](../docs/decisions/0019-api-hanya-tes-keamanan-inti.md)) + IdP lokal (§16, §17) |
| Pertanyaan terbuka 4 (notifikasi) dan 5 (`users.team_id` kosong) | **Tidak berlaku.** v2 tidak punya `team_id` di user; user tanpa divisi/tim tetap valid |

---

## 16. Pengujian dengan IdP OIDC lokal

Dua lapis, keduanya lokal.

### 16a. Fake Ecopa di Go (`internal/ecopa/ecopatest`), dipakai tes keamanan otomatis
`httptest.Server` yang meniru keanehan Ecopa secara persis. Tidak ada IdP umum yang bisa meniru
semuanya, jadi lapis ini yang menjalankan tes wajib:
- discovery dengan `issuer: "ecopa"`, `client_secret_post`, tanpa `code_challenge_methods_supported`;
- JWKS dengan rotasi kunci; penghitung fetch JWKS (untuk tes refresh terbatas);
- `/oauth/token` yang menerbitkan ID token RS256 dengan `aud` = origin, `organization`, dan
  `platform_admin`;
- helper untuk menandatangani logout token dan token jahat (alg none/HS256, `kid` asing, `iss`/`aud`
  salah, kedaluwarsa, tanpa `iat`, ber-`nonce`);
- `POST /api/app-registration-requests` yang bisa diatur ke 202/401/409/422/429/503/timeout/respons
  hilang dan menghitung jumlah request. Kode berganti setelah satu permintaan diterima, slug yang
  pending atau terpakai dijawab 409, dan validasi mendahului pemeriksaan kode;
- persetujuan dan penolakan registrasi, diikuti `app.access.granted` dan `app.admin_bootstrap`;
- halaman error Ecopa: 400 tanpa redirect untuk klien atau redirect URI yang salah, 403 untuk akses
  ditolak; semua kegagalan `/oauth/token` berupa 400;
- pengirim webhook HMAC (secret registrasi dan operasional), termasuk duplikat dan urutan terbalik;
- `/api/apps/{slug}/accesses` dengan pagination dan mode error.
Tes memakai Postgres nyata (role aplikasi) supaya RLS ikut teruji ([0019](../docs/decisions/0019-api-hanya-tes-keamanan-inti.md)). Kunci RSA uji dibuat
saat tes berjalan dan tidak di-commit.

Fake Ecopa juga bisa dijalankan manual sebagai server:

1. Bangun biner tesnya:

   ```sh
   go test -c -o /tmp/fakeecopa.test ./internal/ecopa/ecopatest/cmd/fakeecopa
   ```

2. Jalankan dengan `FAKEECOPA_STATE_FILE` dan `FAKEECOPA_REDIRECT_URI` terisi:

   ```sh
   FAKEECOPA_STATE_FILE=STATE_FILE FAKEECOPA_REDIRECT_URI=REDIRECT_URI \
     /tmp/fakeecopa.test -test.run TestServe -test.timeout 0
   ```

   Ganti `STATE_FILE` dengan path file state yang akan ditulis dan `REDIRECT_URI` dengan redirect
   URI Palemo yang diuji.

File state (mode `0600`) berisi `ecopa_url`, `control_url`, dan kredensial dev yang dibuat saat
start (`client_id`, `client_secret`, `webhook_secret`, `api_token`, `registration_code`). File ini berisi rahasia dev;
jangan di-commit.

Optional: `FAKEECOPA_SEED_WEBHOOK_SECRET=1` juga menulis rahasia integrasi ke database lewat DSN
owner (`PALEMO_DB_OWNER_URL`, atau `MIGRATE_DATABASE_URL`) dengan `PALEMO_SECRET_KEYS`. Pakai hanya
dengan database sementara.

Control API berjalan di `127.0.0.1` (alamatnya di `control_url`):

- `POST /identity`
- `POST /accesses`
- `GET /logout-token?sub=SUB`
- `GET /last-authorize`
- `POST /advertise-pkce?on=true`
- `POST /registration-mode?mode=accepted|conflict|unavailable|response-lost`
- `POST /registration-decision` dengan `{"approve":true,"owners":[…]}` atau `{"approve":false,"reason":"…"}`;
  mengirim callback, lalu grant dan bootstrap untuk `owners`
- `POST /event` dengan `{"event":"user.disabled","user":{…}}`; opsi `age_seconds` (event usang),
  `times` (duplikat), dan `wrong_signature`
- `POST /logout?sub=SUB` mengirim logout token ke Palemo
- `POST /authorize-denied?on=true` menampilkan 403 di halaman Ecopa

Webhook dan logout token dikirim ke origin `FAKEECOPA_REDIRECT_URI`.

### 16b. Keycloak di Docker, untuk uji interop dan end-to-end manual (termasuk back-channel logout sungguhan)
**Pilihan: Keycloak 26.8.2** (`quay.io/keycloak/keycloak:26.8.2 start-dev`, versi terbaru di
halaman resmi per 2026-12-11).

Bukti dukungan dari dokumentasi resmi (Server Administration Guide 26.8.2,
https://www.keycloak.org/docs/latest/server_admin/index.html, bagian "Managing OpenID Connect
clients"; kutipan dicek 2026-12-11):
- **Backchannel logout URL**: "URL that will cause the client to log itself out when a logout
  request is sent to this realm (via end_session_endpoint). The logout is done by sending logout
  token as specified in the OIDC Backchannel logout specification."
- **Backchannel logout session required**: "Specifies whether a session ID Claim is included in the
  Logout Token when the Backchannel Logout URL is used." Opsi ini dimatikan agar logout token hanya
  berisi `sub`, seperti Ecopa.
- **client_secret_post**: "it is possible to authenticate client either with the client secret in
  the Authorization: Basic header (together with client_id) or by sending client_id and
  client_secret as parameters in the HTTP POST method body."
- **PKCE opsional**: "(blank) Keycloak does not apply PKCE unless the client sends the appropriate
  PKCE parameters", sehingga mode tanpa PKCE seperti Ecopa bisa diuji.
- **Audience mapper**: "Included Custom Audience … its value is an arbitrary string", sehingga `aud`
  bisa diisi origin Palemo seperti Ecopa. Mapper juga punya saklar "Add to ID token".
- Docker: https://www.keycloak.org/getting-started/getting-started-docker
  (`docker run -p 127.0.0.1:8080:8080 -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin quay.io/keycloak/keycloak:26.8.2 start-dev`).

Rencana pemakaian (diimplementasikan di fase 8; file baru, bukan mengubah `compose.yaml` yang ada):
- `deploy/idp/compose.yaml` (Keycloak, port `127.0.0.1:8080`) + `deploy/idp/realm-palemo.json`
  (`--import-realm`). Isinya:
  - realm `palemo-dev`;
  - client `palemo` confidential "Client ID and Secret" dengan redirect
    `http://localhost:<port>/auth/ecopa/callback`;
  - Backchannel logout URL `http://host.docker.internal:<port>/oidc/backchannel-logout`, session
    required **off**;
  - mapper audience custom = `http://localhost:<port>`;
  - mapper claim `organization` (JSON dari atribut user) dan `platform_admin` (boolean);
  - user uji: Platform Owner (org default), Owner org B, anggota org B, anggota org C (tanpa tenant).
  Secret client di realm hanya nilai dev dan dibangkitkan saat setup, tidak di-commit sebagai
  kredensial nyata.
- Palemo dijalankan dengan `PALEMO_ENV=dev`, `PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true`. Config
  integrasi diisi langsung lewat CLI dev `ecopa dev-configure`: menulis `client_id`/`client_secret`/
  `redirect_uri`/`ecopa_url` ke tabel standar tanpa alur registrasi, karena Keycloak tidak punya
  API registrasi Ecopa. Perintah ini hanya tersedia di env dev.
- Skenario manual:
  1. tiga kasus onboarding;
  2. logout dari Keycloak (end_session / admin "Sign out") → Keycloak mengirim logout token → semua
     session Palemo milik `sub` dicabut;
  3. mode PKCE `auto` (aktif di Keycloak) dan `off` (meniru Ecopa).
- Perbedaan dari Ecopa yang **tidak** teruji oleh Keycloak dan karenanya ditanggung fake Ecopa:
  issuer non-URL, registrasi, webhook HMAC, dan API rekonsiliasi. `aud` Keycloak juga berisi
  `client_id` selain origin; verifier hanya mensyaratkan origin ada di dalam `aud`.

Alternatif yang dipertimbangkan tetapi tidak diverifikasi di sini: Ory Hydra (butuh aplikasi
login/consent terpisah), zitadel/oidc OP contoh (dukungan back-channel logout belum dicek), Dex
(tidak dicek). Keycloak dipilih karena dukungannya terverifikasi di dokumen resmi dan cukup
dengan satu container.

---

## 17. Tes keamanan inti yang wajib (lean, PLAN §7)

Semua dijalankan dengan Postgres nyata sebagai `palemo_app` dan fake Ecopa (§16a).

**Webhook**
1. Signature salah, body diubah satu byte, atau header signature hilang → 401, tanpa efek.
2. Event registrasi yang ditandatangani `key_integration`, dan event operasional yang ditandatangani
   kode registrasi → 401 (pemisahan secret per fase).
3. Header event ≠ body event → 422; `app.slug` lain → 422.
4. `event_id` duplikat → 200 `duplicate`, efek dan audit tidak bertambah. Dua delivery konkuren
   dengan `event_id` sama → tepat satu efek.
5. `granted` basi setelah `revoked` → status tetap `revoked`.
6. `app.access.revoked`, `user.disabled`, `user.deleted`, dan `user.updated` (perubahan
   `platform_admin`) → request berikutnya dengan session lama mendapat 401; login ditolak (kecuali
   setelah `user.updated`).
7. `app.admin_bootstrap` untuk org A tidak mengubah tenant B dan tidak membuat divisi/tim.
8. Approval dengan `registration_request_id`/slug salah → 409, `redirect_uri` salah → 422; keduanya
   tanpa kredensial tersimpan.
9. Kegagalan DB sementara → 5xx (bukan 4xx). Body > 1 MiB → 413.

**SSO**
10. State hilang, kedaluwarsa, dipakai ulang, tidak cocok, atau cookie binding berbeda → ditolak
    sebelum code ditukar (fake menghitung 0 panggilan token).
11. ID token: `alg` none, HS256 dengan kunci publik sebagai secret, `iss` salah, `aud` salah
    (termasuk `aud` = `client_id` saja), kedaluwarsa, `nbf` di masa depan (> leeway), `kid` asing,
    `kid` kosong, `sub` kosong → ditolak.
12. Rentetan token dengan `kid` acak → fetch JWKS paling banyak sekali per jendela 60 detik.
13. `return_to` absolut, `//evil`, atau `/\evil` → diganti `/`.
14. Email berubah → user yang sama (berdasarkan `sub`). Email Ecopa bentrok dengan user lain → tidak
    digabung.
15. User org A tidak bisa masuk ke tenant B. Anggota (bukan owner) org tanpa tenant → tanpa wizard;
    `POST …/onboarding/workspace` → 403. Owner kedua untuk org yang sudah tertaut → tidak membuat
    tenant kedua.
16. Claim `app_role=admin` atau `role=admin` tidak memberi role tenant `admin` (selain kasus 2 dan
    bootstrap).

**Back-channel logout**
17. Token valid → semua session milik `sub` di semua tenant dicabut, lalu 200.
18. `jti` dipakai ulang → 200 tanpa efek tambahan.
19. Tanpa event claim, ada `nonce`, tanpa `jti`, tanpa `exp`, tanpa `iat`, `iat` di masa depan,
    `aud`/`iss` salah, atau ID token dipakai sebagai logout token → 400, session utuh.

**Secret dan otorisasi platform**
20. Nilai di `ecopa_config_integration` untuk key secret tidak berisi plaintext. Ciphertext yang
    dipindah ke key lain gagal didekripsi (AAD).
21. Respons `GET /api/v1/platform/ecopa` tidak memuat secret. Log yang ditangkap selama seluruh tes
    tidak memuat kode registrasi, `webhook_secret`, `client_secret`, `api_token`, authorization code,
    `state`, ID token, maupun logout token.
22. Tenant `admin` tanpa `platform_admin` → 403 di semua `/api/v1/platform/*`. `platform_admin` tidak
    bisa membaca data tenant lain (404 + RLS).

**Registrasi**
23. Timeout atau respons hilang → tepat satu request terkirim (tanpa retry otomatis). Secret sudah
    tersimpan terenkripsi sebelum request.
24. Respons 401/409/422/429/503 → state benar, dan pesan/log tanpa kode maupun secret.

**Rekonsiliasi**
25. User yang hilang dari daftar aktif → dicabut dan session-nya dicabut. Pagination diikuti. Error
    di tengah pagination → job gagal tanpa perubahan apa pun. Role lokal tidak berubah.

**Tambahan evaluasi akhir (keputusan tanpa pemilik, E18/E19)**
26. `app.admin_bootstrap` dengan `occurred_at` lebih tua dari 60 hari (bisa di-replay setelah receipt
    90 hari dihapus) atau lebih dari 5 menit di masa depan → 200, receipt `stale`, role tidak naik.
    Batas ini sengaja lebih pendek dari retensi receipt; keputusan diambil tanpa pemilik (E18).
27. Onboarding kasus 2 yang tertunda lalu `user.disabled`, `app.access.revoked`, `user.updated`
    (`platform_admin` berubah), atau back-channel logout untuk `sub` itu → baris pending ditutup
    (`POST …/onboarding/workspace` → 401); pending milik `sub` lain tetap.
28. `kid` yang dihapus dari JWKS ditolak setelah umur cache (maks. 24 jam) + satu fetch ulang; saat
    JWKS gagal, kunci lama tetap dipakai, paling lama 7 hari setelah umur cache habis, lalu 503
    (`TestJWKSStaleLimit`). `no-store`/`no-cache`/`max-age=0` → umur 5 menit, bukan fetch di setiap
    verifikasi (`TestJWKSNoStoreFloor`).
29. Keputusan (E20): back-channel logout untuk `sub` sengaja menutup semua onboarding tertunda milik
    `sub` itu (fail-safe), walaupun wizard sedang berjalan di perangkat lain; user cukup login ulang.

**Tambahan pencocokan 2026-12-26 (E21–E24)**
30. Approval dan rejection setelah respons registrasi hilang diterima; slug, redirect, ID, atau kode yang
    salah tetap ditolak (`TestApprovalAfterLostRegistrationResponse`, `TestRegistrationSurvivesLostResponse`).
31. `--force-new` yang ditolak atau tidak terhubung tidak mengubah registrasi yang berjalan
    (`TestForceNewKeepsWorkingRegistrationWhenEcopaRefuses`).
32. Rekonsiliasi: Platform Owner tanpa assignment tetap, user yang tidak dikenal Ecopa dicabut, dan calon
    pencabutan dari daftar beberapa halaman diperiksa ulang (`TestReconcile*`).

Peta checklist go-live ke kode dan tes ada di §21.

---

## 18. Yang dibutuhkan dari pihak Ecopa untuk go-live

Statusnya **"siap diuji dengan Ecopa", bukan "live"**. Yang dibutuhkan:

1. **Ecopa URL** untuk staging dan produksi, beserta konfirmasi nilai `issuer` di discovery masing-masing.
2. **Registration code** (Integration Code) aktif dari admin Ecopa (Apps Management Dashboard → Add
   Application → Ecosystem App), satu untuk staging dan satu untuk produksi, dikirim lewat kanal
   aman. Kode dimasukkan langsung ke CLI di server, tidak lewat chat atau repo.
3. **Persetujuan registrasi** oleh Platform Owner Ecopa dengan **organisasi pilot sebagai pemilik
   aplikasi** (`app.registration.approved`), sehingga `client_id`
   dan `client_secret` tiba lewat webhook. Pihak Ecopa tidak perlu mengirim kredensial ini secara
   manual.
4. **Konfirmasi slug final** (usulan `palemo`). Slug tidak bisa diubah setelah registrasi.
5. Keputusan **Restricted vs Unrestricted Access**. Kalau Restricted dan rekonsiliasi diinginkan:
   **API Token** (Company Apps → Edit → API Token) lewat kanal aman, ditambah strategi assignment
   yang mencakup semua user pilot. Aplikasi baru selalu dibuat Unrestricted. Pilot bisa mulai begitu;
   rekonsiliasi baru tersedia setelah Restricted.
6. **"Multi-organisation ready"** oleh Platform Owner setelah tes isolasi tenant (§17 no. 7, 15, 22)
   lulus, kalau Palemo dibagikan ke beberapa organisasi.
7. **Akun uji di staging**: Platform Owner, Organization Owner org kedua, anggota org kedua, dan
   anggota org yang belum punya workspace.
8. Dari sisi Palemo, dipenuhi sebelum langkah 2: **origin HTTPS publik** yang bisa dijangkau Ecopa
   untuk `/webhooks/ecopa`, `/auth/ecopa/callback`, dan `/oidc/backchannel-logout`. Ditambah kunci
   `PALEMO_SECRET_KEYS` produksi dan rencana backup tabel config.
9. Kontak operator Ecopa untuk kasus respons registrasi hilang (rekonsiliasi manual permintaan
   pending) dan replay `app.admin_bootstrap` bila perlu. Replay harus membawa `occurred_at` baru:
   bootstrap yang lebih tua dari 60 hari diabaikan sebagai `stale` (E18).
10. Pertanyaan terbuka yang masih relevan dari rencana lama: siapa Platform Owner dan operator
    registrasi untuk Palemo; apakah Palemo langsung dibagikan ke banyak organisasi atau satu dulu.
11. **PKCE dan umur code.** Minta Ecopa mengiklankan `code_challenge_methods_supported: ["S256"]` di
    discovery (mode PKCE `auto` langsung memakainya tanpa perubahan kode), dan konfirmasi bahwa
    authorization code berumur pendek dan benar-benar sekali pakai. Sampai saat itu injeksi code
    adalah risiko sisa yang diterima (§6 langkah 2).

---

## 19. Urutan kerja fase 8 (selesai)

1. Cek ulang standar (§1). Kalau berubah, perbarui dokumen ini dulu.
2. Migrasi §10 + `secretbox` + `ecopa/config` + CLI `register/status/set-status/link-tenant/dev-configure`.
3. River (`platform/jobs`) + job pembersihan.
4. `oidcrp` (discovery, KeySet terbatas, verifier) + `/auth/ecopa/*` + onboarding 3 kasus.
5. Webhook + handler event + pencabutan session.
6. Back-channel logout.
7. Endpoint `/api/v1/platform/ecopa/*` + rekonsiliasi.
8. `ecopatest` + tes §17. Keycloak §16b + skenario manual.
9. Pembaruan `openapi.yaml` (§13) dan gerbang verifikasi `EXECUTION.md`.

Web (W9) butuh: tombol "Masuk dengan Ecopa" (`GET /api/v1/auth/config`), layar
`/onboarding/workspace`, pesan `/login?error=<code>`, menu Platform (hanya kalau `platform_admin`),
dan link profil Ecopa.

---

## 20. Catatan implementasi

Bagian ini mencatat alasan desain dari implementasi fase 8 yang tidak terlihat dari kode saja.

### OIDC relying party (`internal/ecopa/oidcrp`)

- `oidcrp` tidak pernah mencatat atau mengembalikan material token, authorization code, `state`,
  atau client secret. Error-nya berupa sentinel (`ErrInvalidToken`, `ErrExchange`,
  `ErrKeySetUnavailable`, `ErrDisabled`), dan baris log hanya membawa alasan yang sudah
  diklasifikasikan.
- ID token yang membawa claim `nonce` ditolak. Palemo tidak pernah mengirim nonce, jadi token
  seperti itu tidak diterbitkan untuk alur login ini, mis. logout token atau token milik RP lain.
- Setiap klien HTTP `oidcrp` (discovery, JWKS, dan pertukaran code), termasuk salinan klien yang
  diberikan pemanggil, menolak redirect (`noRedirect`). Redirect bisa membocorkan authorization
  code atau client secret ke host lain.
- Bila discovery belum pernah berhasil untuk suatu `ecopa_url`, kegagalannya di-cache selama
  `discoveryRetryEvery` (1 menit). Selama Ecopa tidak terjangkau, request tanpa autentikasi tidak
  bisa masing-masing memicu fetch discovery. Bila provider sudah pernah di-cache, provider lama
  dipakai ulang selama 1 menit setelah kegagalan.
- Back-channel logout tetap memverifikasi token walaupun `integration_status` bernilai `off`,
  selama `ecopa_url` dan redirect URI terisi (`LogoutReady`). Sesi yang dibuat sebelum
  `set-status off` darurat tetap bisa dicabut, sama seperti lewat webhook.

### Webhook

- `app.admin_bootstrap` mengunci per tenant dalam urutan id tenant: lebih dulu himpunan admin aktif
  (`LockActiveAdmins`, urutan id, sama seperti `users.Service.Update`), lalu subject payload yang
  diurutkan stabil berdasarkan sub. Penurunan admin yang berjalan bersamaan menjadi berurutan,
  bukan deadlock.
- Lihat juga tabel handler di §7 untuk cakupan tenant `user.updated`.

### Onboarding

- Respons `201` `createEcopaWorkspace` juga menghapus cookie onboarding, agar onboarding yang
  sudah selesai tidak bisa diputar ulang untuk membuat sesi baru.
- Operasi ini tidak punya sesi (`AuthNone`), jadi middleware idempotency meneruskannya
  (`isPreSessionOperationEnforcingIdempotencyItself`). `Idempotency-Key` ditegakkan oleh
  `onboarding.Service.CreateWorkspace` sendiri, lewat konsumsi baris onboarding yang tertunda
  bersama hash key itu.
- Login Ecopa menolak user yang dinonaktifkan, yang status identitasnya tidak aktif, atau yang App
  Access-nya dicabut (§5). Login yang berhasil tidak pernah memulihkan akses.

### Job River

- Argumen job River tidak pernah berisi rahasia (§9). Parameter `argsWithoutSecrets` di
  `jobs.Enqueue` menegaskan aturan ini; worker membaca rahasia dari `ecopa/config` di dalam `Work`.
- Job yang selesai, dibatalkan, atau dibuang disimpan 30 hari (`JobRetention`), bukan default River
  24 jam, karena job itulah riwayat run rekonsiliasi untuk `listEcopaReconcileRuns`. Jumlahnya tetap
  terbatas karena job berkala unik per periode.
- Rekonsiliasi memakai advisory lock tingkat sesi (`runLockKey`, `pg_try_advisory_lock`) agar run
  manual dan berkala tidak tumpang tindih. Run yang tidak mendapat lock dibatalkan dengan
  `SkipRunInProgress`. Argumen dan hasil job hanya berisi pemicu, jumlah, dan kode; tidak pernah
  token API, body upstream, atau rahasia.
- `reconcile.MaxRechecks` (2000) membatasi jumlah subject yang diperiksa ulang per run, yang hanya
  terjadi bila calon pencabutan melebihi 20% user aktif (§11). Di atas batas itu run gagal tanpa
  perubahan (`CodeTooManyRevocations`), agar operator memeriksa Ecopa lebih dulu.
- `reconcile.JobTimeout` (3 jam) menutup kasus terburuk 500 halaman × 15 detik ditambah pekerjaan
  database. `maxBody` (8 MiB) membatasi satu respons Ecopa.

### Retensi

- Receipt webhook disimpan 90 hari, jauh di atas jendela retry Ecopa (±10,5 jam).
- Baris `jti` back-channel logout disimpan sampai satu hari setelah `exp` token, untuk jendela
  replay ditambah selisih jam.
- `ecopa_config_integration` tidak punya grant `DELETE`. Rahasia, termasuk token API yang dihapus
  lewat `DELETE /api/v1/platform/ecopa/api-token`, dikosongkan dengan menulis `NULL`.

---

## 21. Pencocokan dengan kode Ecopa (2026-12-26)

Kode Ecopa dibaca pada HEAD `74b8dda328`. Hasil ujinya ada di §22.

### Checklist go-live

| Syarat | Penegakan | Bukti |
|---|---|---|
| Base URL dan redirect URI HTTPS | `config.ValidOrigin`; `http` ditolak di luar development | `internal/platform/config` |
| HMAC-SHA256 atas body mentah | `webhook.Service.Handle` memeriksa sebelum JSON dibaca | `TestSignatureAndSecretSeparation` |
| Kode dan rahasia tidak masuk log | `secretbox.Secret`, log beratribut tetap | `TestEcopaCoreSecurityEndToEnd`, `TestSecretNeverPrints` |
| Approval aman untuk retry dan duplikat | Receipt per `event_id`, satu transaksi | `TestRegistrationCallbacks` |
| `client_secret` terenkripsi, hanya di backend | AES-GCM dengan nama key sebagai AAD | `secrets encrypted at rest with AAD` |
| `state` hilang, kedaluwarsa, atau dipakai ulang ditolak | Konsumsi atomik sebelum tukar code | `TestSSOStateRejectedBeforeCodeExchange` |
| User dipetakan dengan `sub` | `(tenant_id, ecopa_sub)` | `TestSSOIdentityTenantAndRoleRules` |
| Bootstrap tanpa entitas dummy | Hanya user dan role admin | `TestAdminBootstrapStaysInItsTenant` |
| Grant, revoke, restore, disable | Jam logis per user dan pencabutan sesi | `TestStaleGrantAfterRevokeAndRevocations` |
| Revoke dan back-channel logout mengakhiri sesi lokal | `auth.RevokeAllForUser` | `TestBackchannelLogoutEndToEnd` |

### Perilaku Ecopa yang tidak tertulis di standar

| Perilaku | Akibat untuk Palemo |
|---|---|
| Saat menyetujui, Platform Owner memilih organisasi pemilik aplikasi. Anggota organisasi lain mendapat 403 di halaman Ecopa | Pilih organisasi pilot |
| Setelah Palemo menjawab approval 2xx, Ecopa mengirim grant dan `app.admin_bootstrap` untuk owner | Tenant belum ada, jadi hasilnya `ignored` (E7). Organization Owner pertama yang login mendapat wizard |
| Platform Owner juga mendapat `app_role=admin`, dengan organisasi rumahnya sendiri | Bila ia login lebih dulu, wizard membuat tenant untuk organisasi rumahnya, bukan organisasi pilot |
| Akses ditolak tampil di halaman Ecopa; tidak ada redirect balik | `ecopa_denied` hanya muncul untuk request yang tidak sah |
| Logout token juga dikirim ke aplikasi Unrestricted saat user logout lewat `/oauth/logout`, dinonaktifkan, atau dihapus | Lebih luas daripada teks standar. Tombol keluar biasa di dashboard Ecopa tidak mengirim apa pun |
| Job logout untuk user yang sudah dihapus tidak menemukan user itu | Hanya webhook `user.deleted` yang mengakhiri sesi |
| **Memblokir** user (berbeda dari menonaktifkan) hanya mencabut akses langsung. User tanpa akses langsung tidak memicu webhook atau logout token | Sesi Palemo user itu hidup sampai habis: 60 menit tanpa aktivitas, paling lama 12 jam. Untuk memutus segera, nonaktifkan user atau keluarkan dari aplikasi |
| Menghapus pengecualian user pada aplikasi Unrestricted tidak mengirim `app.access.restored` bila user tidak punya assignment | Palemo tetap menolak (E16). Beri user akses langsung di Ecopa |
| Organization Owner yang diangkat belakangan bisa tidak punya assignment | Pada mode Restricted, rekonsiliasi mencabutnya. Kirim ulang admin bootstrap atau beri akses langsung |
| Callback approval dicoba 6 kali selama ±10,5 jam, lalu berhenti. Jawaban 4xx langsung menghentikannya | Palemo harus menyala dan terjangkau saat persetujuan. Bila terlewat, aplikasi harus didaftarkan ulang bersama admin Ecopa |
| `X-Ecopa-Delivery` sama dengan `event_id` | Dedup Palemo memakai `event_id` dari body, jadi tidak terpengaruh |
| Token API hanya berlaku saat aplikasi Restricted | Rekonsiliasi tidak tersedia pada mode Unrestricted |

## 22. Uji dengan kode Ecopa asli di komputer lokal (2026-12-28)

Ecopa pada HEAD `74b8dda328` dijalankan dari image Docker miliknya, dengan PostgreSQL, worker, dan penjadwal. Palemo
memakai biner tanpa login dev, `APP_ENV=development`, dan HTTP di `localhost`. Login dijalankan lewat browser.

| Yang diuji | Hasil |
|---|---|
| `ecopa register`, persetujuan, dan webhook persetujuan | `registration_status active`, `sso_ready true` |
| Anggota login sebelum organisasi disiapkan | Ditolak, `workspace_not_ready` |
| Organization Owner login pertama | **Siapkan organisasi**, lalu masuk |
| Anggota dan owner kedua login | Masuk |
| User organisasi lain login | Ditolak di halaman Ecopa |
| Nonaktifkan, lalu aktifkan lagi | Sesi berakhir dalam 2 detik; login ditolak, lalu berhasil |
| Kecualikan user | Sesi berakhir dalam 1 detik; login ditolak |
| Hapus pengecualian tanpa akses langsung | Login tetap ditolak, `app_access_revoked` |
| Beri akses langsung | Login berhasil |
| `/oauth/logout` di Ecopa | Sesi berakhir dalam 2 detik |
| Blokir user dengan akses langsung | Sesi berakhir dalam 2 detik |
| Blokir user tanpa akses langsung | Sesi tetap hidup setelah 12 detik |
| Rekonsiliasi saat Unrestricted | Gagal dengan `ecopa_auth_failed`; tidak ada yang berubah |
| Rekonsiliasi saat Restricted | 5 user diperiksa, 1 tanpa akses langsung dicabut |
| Akses dicabut saat Palemo mati | Ecopa mengirim ulang; sesi berakhir setelah Palemo menyala |

Belum diuji: HTTPS, cookie `__Host-`, proxy, dan `APP_ENV=production`. Itu diperiksa di staging.
