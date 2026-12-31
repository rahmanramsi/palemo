# Riset — Praktik Terbaik Backend/REST API dan Gap Analysis terhadap PLAN v2

Tanggal riset: 2026-12-11. Penulis: agen riset (tidak mengubah PLAN maupun kode).
Tujuan: menemukan masalah **sebelum implementasi** supaya tidak ada pekerjaan ulang. Dokumen ini
melengkapi `apps/api/research/go-best-practices.md` (riset tingkat Go) dan tidak mengulanginya.

Dasar yang dibaca: `apps/api/PLAN.md` (K1–K9, K2′, §2a, §2b, §7), `apps/api/research/go-best-practices.md`,
`specs/05-security-performance-standards.md`, `EXECUTION.md`, draf `apps/api/openapi.yaml`, serta
sekilas kode gelombang 1 yang sudah ada (`cmd/api/main.go`, `internal/platform/*`,
`db/migrations/000001–000004`), hanya untuk memastikan gap yang ditemukan memang masih terbuka.

Pemetaan gelombang (dari `EXECUTION.md`):
**G1** = fase 0 + draf OpenAPI + migrasi + RLS · **G2** = fase 1/1b (tenant, user, org, session,
authz, audit, idempotency, rate limit, `/me`, SPA) · **G3** = fase 2 (objective, KPI, project, task)
· **G4** = fase 3/4/6/7 (review, timer, knowledge, audit view) · **G5** = fase 5 dashboard + fase 8 Ecopa ·
**Pra-produksi** = sebelum v2 dipakai pengguna nyata (di luar mandat lokal).

Tanda: **[belum terverifikasi]** = tidak saya konfirmasi di sumber primer. **[komunitas]** = panduan
gaya/praktik umum, bukan standar.

---

## Sumber primer (semua dicek 2026-12-11)

| Sumber | Status yang diverifikasi |
|---|---|
| [OWASP API Security Top 10 — 2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) dan [halaman proyek](https://owasp.org/www-project-api-security) | **2023 masih edisi terbaru.** Yang terbit 2025 adalah OWASP Top 10 web ([Top 10:2025](https://owasp.org/Top10/2025/0x00_2025-Introduction/)), bukan API. Belum ada API Top 10 edisi baru |
| [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/releases) (rilis stabil 30 Mei 2025), bab [V7 Session](https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x16-V7-Session-Management.md), [V8 Authorization](https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x17-V8-Authorization.md), [V4 API](https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x13-V4-API-and-Web-Service.md), [V16 Logging](https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x25-V16-Security-Logging-and-Error-Handling.md) | 5.0.0 adalah rilis stabil; nomor requirement di bawah dari branch master |
| OWASP Cheat Sheets: [Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html), [Mass Assignment](https://cheatsheetseries.owasp.org/cheatsheets/Mass_Assignment_Cheat_Sheet.html), [REST Security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html), [SSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) | Cheat sheet multi-tenant resmi **tidak saya temukan** di indeks; hanya ada usulan issue dan rujukan sekunder **[belum terverifikasi]** |
| [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html) (semantik), [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111.html) (caching), [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html), [RFC 8288](https://www.rfc-editor.org/rfc/rfc8288.html) (Link), [RFC 6585](https://www.rfc-editor.org/rfc/rfc6585.html) (428/429) | Standar final |
| [RFC 9745 Deprecation header](https://www.rfc-editor.org/rfc/rfc9745.html) (Maret 2025, Standards Track) + [RFC 8594 Sunset](https://www.rfc-editor.org/rfc/rfc8594.html) | `Deprecation: @<epoch>` (Structured Field Date); `Sunset` memakai HTTP-date; Sunset tidak boleh lebih awal dari Deprecation |
| [draft-ietf-httpapi-ratelimit-headers-12](https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/) (2026-11-20) | **Masih Internet-Draft** ("WG Document", review HTTPDIR -10: "Not ready"). Sintaks berubah: lihat §1 API4 |
| [draft-ietf-httpapi-idempotency-key-header-09](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) (2026-11-21) | Masih Internet-Draft. Key hilang → 400, payload beda → 422, sedang diproses → 409 (semua SHOULD) |
| PostgreSQL 18: [runtime-config-client](https://www.postgresql.org/docs/18/runtime-config-client.html) (timeout), [ddl-rowsecurity](https://www.postgresql.org/docs/18/ddl-rowsecurity.html), [CREATE POLICY](https://www.postgresql.org/docs/18/sql-createpolicy.html), [continuous-archiving](https://www.postgresql.org/docs/18/continuous-archiving.html) | `transaction_timeout` tersedia (sejak 17); semua timeout default 0 = mati |
| [Kubernetes probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/) | Liveness = restart, readiness = lepas dari traffic; liveness yang salah → cascading failure |
| [Google SRE Workbook — Implementing SLOs](https://sre.google/workbook/implementing-slos/) | SLI = good/total; mulai ≤ 5 SLI; jendela 4 minggu bergulir; kebijakan error budget tertulis |
| [OpenTelemetry HTTP metrics semconv](https://opentelemetry.io/docs/specs/semconv/http/http-metrics/) | `http.server.request.duration` (histogram, detik) **stabil**; `http.route` wajib low-cardinality |
| [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b/session) (final Juli 2025; 800-63B rev 3 ditarik 1 Agustus 2025) | AAL2: inaktivitas SHOULD ≤ 1 jam; batas keseluruhan ≤ 24 jam (dikutip ulang oleh OWASP Session Cheat Sheet; angka 24 jam tidak saya baca langsung di naskah NIST) |
| [Zalando RESTful API Guidelines](https://opensource.zalando.com/restful-api-guidelines/) [komunitas], [Google AIP-158](https://google.aip.dev/158) [komunitas] | Lihat §8–9 |
| Alat: [oasdiff](https://github.com/oasdiff/oasdiff) v1.43.0 (2026-12-10), [Spectral](https://github.com/stoplightio/spectral) v6.17.1 (2026-11-06), [Redocly CLI](https://github.com/Redocly/redocly-cli) 2.90.0 (2026-12-10), [vacuum](https://github.com/daveshanley/vacuum) v0.43.0 (2026-11-25) | Versi dari `gh api .../releases` |
| [UU No. 27 Tahun 2022 (BPK)](https://peraturan.bpk.go.id/Details/229798/uu-no-27-tahun-2022) | Status "Berlaku", ditetapkan 17 Okt 2022. PP 33/2026: lihat §10 **[hanya sumber sekunder]** |

---

## Ringkasan temuan teratas

| # | Gap | Dampak bila dibiarkan | Gelombang |
|---|---|---|---|
| 1 | **Aturan visibilitas baca belum didefinisikan** (staff/supervisor boleh membaca objective, KPI, project, task, user divisi lain atau tidak) | BOLA pada list/detail; tiap handler menebak sendiri → rework authz di G3/G4 | G2 (putuskan), G3 (terapkan) |
| 2 | **Revokasi saat role/divisi berubah ambigu.** K4 menulis "rotasi token saat role berubah", padahal role diubah admin untuk user lain. Yang benar: role dan penugasan dibaca segar dari DB per request, session dicabut saat user dinonaktifkan | Hak lama tetap berlaku sampai session habis (ASVS 8.3.2, 7.4.2) | G2 |
| 3 | **Batas waktu session tidak ditetapkan** (idle, absolut), tidak ada "logout semua", admin tidak bisa mencabut session user | ASVS 7.1.1/7.3.x/7.4.x L1–L2 tidak terpenuhi | G2 |
| 4 | **`Cache-Control` untuk respons API ber-cookie tidak ada** di PLAN maupun kode | RFC 9111: cookie tidak mencegah caching; data tenant bisa tersimpan di cache bersama/proxy | G2 |
| 5 | **Header RateLimit di `openapi.yaml` memakai sintaks draft lama** (`r=`, `t=`); draft-12 memakai `a=`/`w=` (RateLimit) dan `q=`/`w=` (Policy). Matriks kebijakan rate limit juga belum ada | Kontrak salah sejak awal; endpoint mahal tanpa batas | G2 |
| 6 | **Idempotency: status `processing` bisa macet** bila proses mati di tengah jalan (key terkunci sampai kedaluwarsa 24 jam) | 409 terus-menerus untuk retry yang sah | G2 |
| 7 | **`lock_timeout` dan `transaction_timeout` tidak diset**; tidak ada deadline per request di bawah `WriteTimeout` | Satu kunci yang tertahan bisa menghabiskan pool; DDL migrasi bisa memblokir semua query | G2 (app), G3 (migrasi) |
| 8 | **`/health` menggabungkan liveness dan readiness** (ping DB). Tidak ada flip readiness saat shutdown | DB lambat → orkestrator me-restart semua instance (cascading failure) | G2 |
| 9 | **Eksposur data berlebih:** `GET /users` mengembalikan `User` penuh (email, role, status, locale) ke semua user non-admin "untuk picker" | API3 (BOPLA) + prinsip minimisasi data UU PDP | G2 (kontrak, sebelum web W2 memakainya) |
| 10 | **Otorisasi tingkat field untuk PIC KPI** (PIC hanya boleh mengubah `actual` manual) dan **cek ulang otorisasi saat memindahkan task** (KPI/project/divisi/assignee) belum tertulis | Mass assignment lewat PATCH umum; pemindahan task ke divisi yang tak berhak | G3 |
| 11 | **ETag `"<version>"` tidak berubah walau KPI otomatis/pencapaian berubah** (dihitung saat dibaca) | Bila nanti `If-None-Match`/304 dipakai, client melihat data basi | G3 (aturan), dokumentasikan sekarang |
| 12 | **Lint OpenAPI + deteksi breaking change di CI belum ada**, juga uji paritas route ↔ OpenAPI dan uji katalog RLS | Penjaga termurah untuk proyek tanpa tes fitur (lean) tidak dipakai | G2 |
| 13 | Backup/PITR, restore drill, RPO/RTO, SLO, retensi data/log, dan kewajiban UU PDP belum ada di PLAN | Risiko operasional dan kepatuhan saat go-live | Pra-produksi (catat di PLAN sekarang) |

---

## 1. Pemetaan OWASP API Security Top 10 (2023)

### API1 — Broken Object Level Authorization (BOLA)

**Praktik baik.** Cek otorisasi untuk *objek spesifik* di setiap request; ID yang sulit ditebak bukan
kontrol (OWASP Authorization CS: "Perform access control checks on every request for the specific
object"). ASVS 8.2.2 (L1): akses data dibatasi ke consumer yang punya izin eksplisit atas item itu.
ASVS 8.4.1 (L2): kontrol lintas tenant.

**Sudah di PLAN.** Tenant dari session; lintas tenant → 404; RLS (K2′) + FK komposit; `authz` fungsi
murni + tes tabel; self-review dilarang; reviewer eligibility (Q4); objective/KPI hanya supervisor
divisi itu/manager/admin (Q5).

**GAP.**
1. **Aturan baca (read scope) per role belum ada.** Q5/Q6/Q2 mengatur siapa yang *mengubah* dan
   dashboard, tetapi tidak menjawab: apakah staff boleh `GET /tasks/{id}` milik divisi lain?
   `GET /objectives?division_id=<divisi lain>`? `GET /projects/{id}` divisi lain? Apakah supervisor
   divisi A boleh membaca task divisi B? Tanpa ini setiap handler list/detail memutuskan sendiri.
2. **Respons untuk objek satu tenant yang tidak boleh dibaca** belum diputuskan (403 atau 404).
   Spec 05 hanya mengatur lintas tenant.
3. **Otorisasi ulang saat relasi berubah** (spec 05 §2.1: "Re-check authorization when moving a
   resource"): `PATCH /tasks/{id}` yang mengganti `kpi_id`/`project_id`/`division_id`/`assignee_id`
   harus mengecek hak atas tujuan, bukan hanya atas sumber. PLAN diam.
4. **Reviewer dihitung saat submit, diputuskan nanti.** Bila supervisor dicopot dari divisi (atau
   reviewer di `objective_people` diganti) di antara submit dan decision, siapa yang berhak? PLAN diam.
5. **PIC KPI:** "anggota divisi yang sama" dicek saat penetapan; bila PIC pindah divisi, hak update
   `actual` harus ikut hilang (cek saat aksi, bukan hanya saat penetapan).

**Rekomendasi.**
- Tambahkan ke PLAN **matriks visibilitas baca** (usulan default yang paling mudah dilonggarkan
  nanti, bukan diperketat):
  | Resource | admin | manager | supervisor | staff |
  |---|---|---|---|---|
  | Division (nama, visi, misi), Team | semua | semua | semua | semua |
  | Objective, KPI, pencapaian | semua | semua | semua divisi (baca) | semua divisi (baca) **atau** divisi sendiri — *perlu keputusan pemilik* |
  | Project, task | semua | semua | divisi yang dipegang + task yang ia kerjakan/review | divisi tempat ia anggota + task yang di-assign/di-review ke dia |
  | Review | pihak terkait + admin | antrean manager | antrean/penugasan sendiri | review atas task sendiri |
  | Audit | admin | — | — | — |
- Aturan respons: **tidak boleh membaca → 404** (tidak membocorkan keberadaan), **boleh membaca
  tetapi tidak boleh aksi → 403** dengan `code` spesifik. Satu fungsi di `authz` mengembalikan
  `ErrNotFound` atau `ErrForbidden` sesuai aturan ini.
- List endpoint **memfilter di SQL** dengan predikat visibilitas yang sama (bukan memfilter hasil di
  Go setelah `LIMIT`, yang merusak pagination). Predikat ditulis sekali per resource (mis. fragmen SQL
  `visible_tasks(actor)` atau query sqlc dengan parameter `actor_id`, `actor_role`).
- Keputusan review: hitung ulang eligibility **saat decision** (`reviewer_pool` disimpan untuk
  antrean, tetapi decision dicek terhadap penugasan saat ini). Self-review dicek terhadap assignee
  *saat submit* dan *saat decision*.
- Perpindahan task: `authz.CanMoveTask(actor, from, to)` mewajibkan hak di kedua sisi.

**Gelombang.** Keputusan matriks: G2 (sebelum handler G3 ditulis). Implementasi: G3/G4.

### API2 — Broken Authentication

**Praktik baik.** Token session acak ≥ 128 bit, disimpan sebagai hash, diganti saat login; logout
mencabut di server; brute-force dibatasi; endpoint login hanya POST (OWASP Session CS, ASVS V7).

**Sudah di PLAN.** K4 lengkap untuk penyimpanan token (32 byte, SHA-256), cookie `__Host-`,
`Secure`, `HttpOnly`, `SameSite=Lax`, rotasi saat login, dev login hanya di env dev, rate limit login.

**GAP.** Lihat §2 (timeout, revokasi, logout semua). Tambahan: dev login harus **tidak terdaftar
sama sekali** di produksi (OpenAPI sudah menulis "returns 404 in every other environment") — perlu
penjaga saat start: proses menolak jalan bila `APP_ENV=production` dan ada flag dev login aktif.

**Gelombang.** G2.

### API3 — Broken Object Property Level Authorization (BOPLA: mass assignment + eksposur berlebih)

**Praktik baik.** Allowlist field yang boleh ditulis per aksi (OWASP Mass Assignment CS: DTO,
allowlist, "don't rely on block-lists alone"); field respons dibatasi sesuai hak (ASVS 8.2.3 L2;
8.1.2: aturan field-level didokumentasikan).

**Sudah di PLAN.** `RejectUnknownMembers(true)` (field asing → 422); `additionalProperties: false`
di skema request; DTO ditulis tangan; KPI `actual` otomatis read-only; `weight` dipisah ke
`PUT /objectives/{id}/kpi-weights`.

**GAP.**
1. **Field-level write per role tidak didokumentasikan.** Contoh nyata: PIC boleh `PATCH /kpis/{id}`
   tetapi hanya untuk `actual` dan hanya bila `actual_source = manual`; staff assignee boleh
   mengubah status/checklist task tetapi tidak `division_id`/`assignee_id`? Skema `KpiUpdate` yang
   sama dipakai supervisor dan PIC, jadi DTO saja tidak cukup.
2. **Eksposur berlebih di `GET /users`:** deskripsi OpenAPI "Non-admins receive the same list
   (needed for assignee pickers)" dan item `UserList` = `User` (email, role, status, locale,
   timestamps). Picker hanya butuh `id`, `name` (dan mungkin divisi).
3. Riwayat review di `GET /tasks/{id}` dan `before/after` audit bisa memuat data yang tidak perlu
   (mis. email) — belum ada aturan.

**Rekomendasi.**
- Tambahkan di `authz` tabel **field-level write**: `(role/relasi, resource, field) → allowed`. Untuk
  PIC: request PATCH yang menyentuh field selain `actual` → 403 `field_not_allowed`. Lebih sederhana
  lagi: endpoint terpisah `PUT /kpis/{id}/actual` (satu field, satu aturan) — saya sarankan ini
  karena mudah diaudit dan di-rate-limit.
- Ubah kontrak sebelum web memakainya: `GET /users` **admin saja** (User penuh), tambah
  `GET /people?q=&division_id=` yang mengembalikan `UserSummary` (id, name) untuk picker, dibatasi
  ke tenant dan visibilitas divisi. Ini perubahan kontrak — lakukan di G2 selagi belum ada client.
- Audit `before/after`: hanya field bisnis yang diubah; tanpa email/token.

**Gelombang.** G2 (users/people), G3 (KPI actual, task fields).

### API4 — Unrestricted Resource Consumption

**Praktik baik.** Batas eksplisit pada ukuran body, panjang string, jumlah item array, page size,
timeout eksekusi, dan rate limit per klien/aksi (OWASP API4:2023; spec 05 §3.4).

**Sudah di PLAN/kode.** `MaxBytesReader` (1 MiB global + per rute), `limit` default 50 maks 100,
`maxLength`/`maxItems` di OpenAPI (184 `maxLength`), CHECK `char_length` di DB, rate limit login,
`/client-errors` (16 KiB) dan `/events` (4 KiB) dibatasi, server timeout eksplisit,
`statement_timeout` 10 detik.

**GAP.**
1. **Sintaks header RateLimit kedaluwarsa.** `openapi.yaml` mencontohkan
   `RateLimit: "default";r=9;t=42` dan `RateLimit-Policy: "default";q=10;w=60`. Draft-12 mendefinisikan
   parameter RateLimit `a` (available, wajib), `w`, `pk`, `c` — **`r` dan `t` tidak ada lagi**.
   Contoh resmi: `RateLimit: default;a=50;w=30`, `RateLimit-Policy: burst;q=100;w=60`. Draft-12 juga
   menambah field `RateLimit-Partition`. Draft ini masih berubah dan dinilai "Not ready" oleh reviewer.
2. **Tidak ada matriks kebijakan rate limit.** PLAN hanya menyebut login, client-errors, events. Spec 05
   §2.6 mewajibkan rate limit untuk search dan reporting mahal (dashboard, `GET /audit`, `q=` pencarian
   user/knowledge).
3. **Identitas klien di belakang proxy** belum diputuskan: rate limit per IP butuh IP asli; header
   `X-Forwarded-For` hanya boleh dipercaya dari proxy yang dikenal.
4. **Biaya query tidak dibatasi oleh `limit` saja:** dashboard dan agregat KPI membaca banyak baris
   walau hasilnya kecil; rentang tanggal `from/to` (J-M4, audit) belum punya batas maksimum.
5. `GET /tasks/{id}` memuat checklist + riwayat review tanpa batas jumlah dokumen tertanam.

**Rekomendasi.**
- Kontrak: ganti contoh header ke sintaks draft-12, dan tandai di OpenAPI bahwa header RateLimit
  "informatif, mengikuti draft-12, bisa berubah"; **`Retry-After` (RFC 9110) + 429 (RFC 6585) adalah
  kontrak yang stabil**. Client web tidak boleh bergantung pada parsing `RateLimit`.
- Matriks awal (in-memory per instance sesuai riset Go; angka usulan, dievaluasi dari log):
  | Kelas | Kunci | Batas usulan |
  |---|---|---|
  | dev login / (nanti) callback OIDC | IP | 10/menit |
  | mutasi umum | user | 120/menit |
  | baca umum | user | 600/menit |
  | mahal: dashboard, audit, pencarian `q` | user + tenant | 30/menit per user; maks 4 request bersamaan per tenant |
  | `/client-errors` | session atau IP | 10/menit |
  | `/events` | session | 60/menit |
- `TRUSTED_PROXY_CIDRS` di config; IP klien diambil dari `X-Forwarded-For` hanya bila `RemoteAddr`
  ada di CIDR itu.
- Rentang tanggal maksimum (mis. `from/to` ≤ 366 hari), `maxItems` riwayat review tertanam (mis. 50
  terakhir, sisanya lewat endpoint list), dan `statement_timeout` lokal yang lebih ketat untuk rute
  mahal (`SET LOCAL statement_timeout` di dalam transaksi).

**Gelombang.** G2 (kontrak header, middleware, matriks), G4/G5 (rute mahal).

### API5 — Broken Function Level Authorization (BFLA)

**Praktik baik.** Deny-by-default; setiap fungsi butuh izin eksplisit (ASVS 8.2.1 L1); cek di
server, bukan menyembunyikan tombol.

**Sudah di PLAN.** Empat role tetap, `authz` terpusat, flag `permissions` di `/me` hanya untuk
tampilan, tes 403.

**GAP.**
1. Tidak ada mekanisme yang **memaksa** setiap rute memanggil `authz` (deny-by-default di tingkat
   router). Lupa satu pemanggilan = endpoint terbuka untuk semua role.
2. Aturan bisnis admin: menurunkan/menonaktifkan **admin terakhir** tenant, atau admin menonaktifkan
   dirinya sendiri, belum diatur.

**Rekomendasi.**
- Registrasi rute mewajibkan deklarasi kebijakan (mis. `route(pattern, policy, handler)`), dan uji
  paritas (§11) gagal bila ada rute tanpa kebijakan. Kebijakan `Public` harus eksplisit
  (`/health`, `dev-login`, `client-errors`).
- 409 `last_admin` untuk demosi/nonaktif admin terakhir.

**Gelombang.** G2.

### API6 — Unrestricted Access to Sensitive Business Flows

**Praktik baik.** Identifikasi alur yang merugikan bila diotomasi/disalahgunakan dan beri kontrol
bisnis (bukan hanya teknis).

**Relevan untuk Palemo.** Keputusan review (menentukan `done`) dan pembaruan `actual` KPI (menentukan
pencapaian, kelak dipakai penilaian akhir tahun) adalah alur paling sensitif.

**Sudah di PLAN.** Self-review dilarang, notes wajib untuk revisi/tolak, riwayat review append-only,
`done` hanya lewat review approved, durasi timer dihitung server, audit.

**GAP.** Riwayat perubahan `actual` manual hanya ada di audit generik; penilaian akhir tahun akan
butuh "siapa mengubah angka, kapan, dari berapa ke berapa" dengan query yang efisien. Juga belum ada
aturan apakah `actual` boleh diubah setelah tahun objective lewat.

**Rekomendasi.** (a) Audit `kpi.actual_updated` wajib menyimpan before/after (sudah jadi aturan
umum, sebut eksplisit). (b) Putuskan di G3: objective tahun yang sudah lewat menjadi read-only kecuali
admin (409 `objective_year_closed`), karena ini sulit ditambahkan setelah data terkumpul.
(c) Pertimbangkan tabel `kpi_actual_entries` (append-only) bila penilaian akhir tahun membutuhkan
riwayat — keputusan pemilik, catat sebagai pertanyaan terbuka.

**Gelombang.** G3.

### API7 — Server Side Request Forgery

**Praktik baik (OWASP SSRF CS).** Untuk URL tujuan bebas (webhook): resolve DNS lalu validasi
*semua* alamat A/AAAA dan konek ke IP tervalidasi (anti DNS rebinding), matikan redirect, blokir
loopback/RFC1918/link-local/ULA/metadata (169.254.169.254, `fd00:ec2::254`), normalkan IPv4-mapped
IPv6, dan pakai segmentasi jaringan.

**Sudah di PLAN.** Webhook keluar ditunda (K8, fase 9). Spec 05 §2.3 sudah mewajibkan proteksi SSRF.

**GAP.** Saat ini satu-satunya fetch keluar adalah **OIDC discovery/JWKS Ecopa** (G5): URL issuer
dari config, bukan dari user, jadi risiko SSRF rendah — asalkan issuer tidak pernah bisa diatur per
tenant oleh admin tenant.

**Rekomendasi.** Catat di PLAN: issuer Ecopa hanya dari config instalasi (`platform_admin`), bukan
data tenant. Saat webhook dibangun (fase 9): `net.Dialer.Control` yang menolak IP terlarang setelah
resolve, `CheckRedirect` mengembalikan error, timeout, batas ukuran respons.

**Gelombang.** G5 (catatan), fase 9.

### API8 — Security Misconfiguration

**Praktik baik (OWASP REST CS).** Respons API: `Cache-Control: no-store`, `Content-Security-Policy:
frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, HSTS di host HTTPS; CORS dimatikan bila
tidak perlu; method di luar allowlist → 405; body dengan Content-Type tak didukung → 415; error
generik tanpa stack trace (ASVS 16.5.1).

**Sudah di PLAN/kode.** Header keamanan API (`nosniff`, `Referrer-Policy`, CSP `default-src 'none';
frame-ancestors 'none'`, CORP), 415 di kontrak, 500 tanpa detail, `CrossOriginProtection`, SPA dengan
CSP ketat.

**GAP.**
1. **`Cache-Control` tidak diset untuk `/api/v1`.** RFC 9111 §3.5 hanya melarang cache bersama
   memakai respons untuk request dengan header `Authorization`; untuk cookie tidak ada perlindungan
   bawaan (§7.3: "the Set-Cookie response header field does not inhibit caching"). Respons berisi
   data tenant tanpa `no-store`/`private` bisa disimpan proxy/CDN.
2. **HSTS** belum disebut (biasanya di reverse proxy; perlu diputuskan siapa yang memasang).
3. **CORS:** PLAN tidak menyatakan "tanpa CORS". Kode tidak memasang CORS (benar). Tulis sebagai
   aturan agar tidak ditambahkan "untuk dev".
4. Respons 404/405 bawaan `ServeMux` berbentuk text/plain; kode sudah memetakan 404 ke problem+json,
   pastikan 405 (dengan `Allow`) juga.

**Rekomendasi.** Middleware API: `Cache-Control: no-store` default untuk semua `/api/v1`
(TanStack Query sudah meng-cache di memori client). Tambahkan HSTS (`max-age=31536000;
includeSubDomains`) di lapisan TLS terminator. Aturan PLAN: "Tidak ada header CORS; dev memakai proxy
Vite/same-origin atau `AddTrustedOrigin`."

**Gelombang.** G2.

### API9 — Improper Inventory Management

**Praktik baik.** Inventaris endpoint dan versi yang terdokumentasi; tidak ada endpoint debug/dev di
produksi; versi lama dipensiunkan dengan jelas.

**Sudah di PLAN.** OpenAPI sebagai sumber kebenaran, `operationId` stabil, `/api/v1`, `/health` di
luar kontrak, dev login hanya dev.

**GAP.** Tidak ada mekanisme yang menjamin *rute yang benar-benar terdaftar* = isi OpenAPI. Endpoint
`pprof`/debug belum diatur (Go 1.27 punya profil `goroutineleak`; jangan pernah di listener publik).

**Rekomendasi.** Uji paritas rute ↔ OpenAPI (§11). `pprof` hanya di listener terpisah
`127.0.0.1` dan hanya bila diaktifkan config.

**Gelombang.** G2.

### API10 — Unsafe Consumption of APIs (Ecopa)

**Praktik baik.** Perlakukan data dari API pihak ketiga sebagai input tak tepercaya: validasi,
timeout, batas ukuran, TLS, tanpa redirect sembarangan.

**Sudah di PLAN.** go-oidc `VerifyLogout`, PKCE, simpan `jti` (riset Go), cek ulang standar Ecopa.

**GAP.** Belum tertulis: `http.Client` dengan timeout (client default Go **tanpa timeout**), batas
ukuran respons discovery/JWKS/userinfo, normalisasi dan batas panjang klaim (`name`, `email`,
`sub`, `sid`) sebelum disimpan, perilaku saat Ecopa tidak tersedia (login gagal dengan aman; session
yang ada tetap jalan), dan penyimpanan `jti` dengan TTL.

**Rekomendasi.** Tambahkan checklist ini ke fase 8. Klaim di-normalisasi lewat validator yang sama
dengan input API (trim, lower email, `char_length` ≤ batas DB).

**Gelombang.** G5.

---

## 2. Autentikasi dan session

**Praktik baik.**
- ASVS 7.1.1 (L2): timeout inaktivitas dan umur maksimum session **didokumentasikan**, dan
  penyimpangan dari NIST 800-63B dijustifikasi. 7.3.1/7.3.2 (L2): keduanya ditegakkan di server.
- NIST 800-63B-4 (AAL2): inaktivitas SHOULD ≤ 1 jam; keseluruhan ≤ 24 jam. OWASP Session CS:
  pekerja kantor seharian → absolut 4–8 jam; idle 15–30 menit untuk aplikasi risiko rendah.
- ASVS 7.2.4 (L1): token baru saat login/reautentikasi. 7.4.1 (L1): session yang diakhiri tidak bisa
  dipakai lagi. **7.4.2 (L1): semua session diakhiri saat akun dinonaktifkan/dihapus.** 7.4.5 (L2):
  admin bisa mengakhiri session satu user atau semua user. 7.5.2 (L2): user melihat dan mengakhiri
  session aktifnya. 7.1.3/7.6.1 (L2): koordinasi umur session dengan IdP (SSO).
- ASVS 8.3.2 (L3): perubahan input otorisasi berlaku segera.
- Cookie: `__Host-` + `Secure` + `HttpOnly` + `Path=/` tanpa `Domain`; `SameSite` eksplisit
  (Strict lebih disukai, Lax diterima). Simpan hash token di log bila perlu korelasi.

**Sudah di PLAN.** Tabel `sessions` (hash, `expires_at`, `revoked_at`, `last_seen_at`, `oidc_sid`),
cookie benar, rotasi saat login, logout, tes "session dicabut → 401".

**GAP.**
1. Angka idle timeout dan absolute timeout tidak ada di PLAN (kolom `expires_at` ada, kebijakannya
   tidak).
2. "Rotasi token saat role berubah" (K4) tidak bisa dijalankan untuk session user lain dan tidak
   menyelesaikan masalahnya. Yang dibutuhkan: hak dibaca dari DB per request.
3. Tidak ada: revokasi semua session saat user dinonaktifkan, "logout semua perangkat", admin
   mencabut session user.
4. `last_seen_at` yang di-update di setiap request = satu write per request (beban dan kontensi).
5. Pembersihan baris session kedaluwarsa belum ada (K7 menunda job).
6. `SameSite=Lax` vs `Strict`: Lax dipilih (benar untuk alur redirect OIDC dari Ecopa nanti, karena
   cookie Strict tidak terkirim pada navigasi top-level lintas situs). Catat alasannya.

**Rekomendasi (usulan default, perlu persetujuan pemilik karena memengaruhi UX):**
- **Idle 60 menit, absolut 12 jam** (satu hari kerja; di bawah plafon AAL2 24 jam). Dapat diatur via
  config. `last_seen_at` di-update paling sering sekali per 60 detik (`UPDATE … WHERE last_seen_at <
  now() - interval '60 seconds'`). Request latar belakang (polling) tidak boleh dianggap aktivitas
  bila nanti ada polling — beri tanda header dari web, atau tanpa polling.
- **Principal per request** = `session → user_id, tenant_id`; `role`, `deactivated_at`, dan
  penugasan divisi dibaca dari DB di setiap request (satu query join, ber-index), **tidak** di-cache
  di session. Perubahan role/divisi langsung berlaku tanpa rotasi. Rotasi token hanya saat login
  (dan reautentikasi).
- Nonaktifkan user → `UPDATE sessions SET revoked_at = now() WHERE tenant_id=$1 AND user_id=$2` dalam
  transaksi yang sama dengan perubahan user + audit.
- Endpoint: `POST /auth/logout-all` (user sendiri) dan `DELETE /users/{id}/sessions` (admin). Daftar
  session aktif (ASVS 7.5.2) bisa ditunda; catat sebagai pengecualian L2 yang disadari.
- Pembersihan: `DELETE FROM sessions WHERE expires_at < now() - interval '7 days'` berbatas
  (`LIMIT` via CTE) dijalankan goroutine ticker di proses API (cukup untuk single instance; pindah
  ke River saat K7 aktif). Sama untuk `idempotency_keys` kedaluwarsa.
- Fase 8: umur session Palemo tidak melebihi session Ecopa; back-channel logout mencabut via
  `oidc_sid`/`sub` (sudah di-index).
- Log autentikasi: login sukses/gagal, logout, revokasi, session kedaluwarsa (ASVS 16.3.1) dengan
  `user_id` dan alasan, tanpa token.

**Gelombang.** G2 (semua kecuali Ecopa), G5 (koordinasi SSO).

---

## 3. Desain model otorisasi

**Praktik baik.** Deny-by-default; validasi di setiap request; logika terpusat; penanganan gagal
terpusat; ABAC/ReBAC lebih disukai daripada RBAC murni untuk aplikasi (OWASP Authorization CS);
aturan function/data/field didokumentasikan (ASVS 8.1.1–8.1.2); tes unit dan integrasi untuk
"ditolak secara default".

**Sudah di PLAN.** `internal/authz` = fungsi murni + tes tabel; service memanggil authz sebelum
mutasi; RLS hanya untuk tenant.

**Catatan desain.** Model Palemo sebenarnya **RBAC + relasi** (ReBAC ringan): role global (admin,
manager) + relasi (supervisor *dari divisi X*, anggota tim di divisi X, PIC *dari KPI*, reviewer *di
objective/project*, assignee *dari task*). Ini harus terlihat di bentuk input `authz`.

**GAP.**
1. Bentuk input `authz` belum ditetapkan. Bila tiap fungsi menerima argumen berbeda, tes tabel sulit.
2. Matriks belum menjadi artefak tunggal yang sekaligus dokumentasi (ASVS 8.1.1) dan data tes.
3. Konsistensi RLS ↔ authz aplikasi tidak dibahas.

**Rekomendasi.**
- Bentuk standar: `authz.Decide(p Principal, action Action, res Resource) Decision` dengan
  `Principal{UserID, TenantID, Role, SupervisedDivisions, MemberDivisions}` (dimuat sekali per request,
  lihat §2) dan `Resource` berisi atribut relasi yang dibutuhkan (division_id, assignee_id, pic_id,
  reviewer set, status). `Decision` = `Allow | NotFound | Forbidden(code)`.
- Matriks sebagai **tabel Go** `[]Rule{role/relasi, action, kondisi, hasil}` yang dipakai `Decide`
  *dan* dirender jadi tabel Markdown di `docs/` lewat `go generate` — satu sumber.
- **Pembagian tugas RLS vs aplikasi (tulis di PLAN):** RLS **hanya** `tenant_id =
  app_current_tenant_id()`, tanpa subquery dan tanpa logika role (dokumen PG 18: policy yang hanya
  memeriksa nilai baris adalah "the simplest and best-performing case"; subquery di policy rawan race
  di READ COMMITTED). Semua aturan role/relasi di `authz`. Dengan begitu tidak ada dua sumber
  kebenaran untuk hak akses.
- **View dan materialized view:** dokumen CREATE POLICY menyatakan policy pada tabel yang dirujuk view
  dievaluasi dengan hak *pemilik view* kecuali view memakai `security_invoker`. Aturan: setiap view
  `WITH (security_invoker = true)`; **hindari materialized view untuk data tenant** (policy hanya untuk
  tabel; MV di-refresh sebagai pemiliknya). Bila perlu ringkasan tersimpan, pakai tabel biasa
  ber-`tenant_id` + RLS.
- Setiap fungsi `SECURITY DEFINER` masuk inventaris di `db/README.md` dengan alasan, `search_path`
  tetap, dan `REVOKE … FROM PUBLIC` (migrasi 000001 sudah melakukannya — pertahankan sebagai aturan).
- Log setiap penolakan authz (ASVS 16.3.2 L2) dengan `action`, `resource_type`, `resource_id`, `code`.

**Gelombang.** G2.

---

## 4. Integritas data dan konkurensi

**Praktik baik.** Operasi multi-record dalam satu transaksi (spec 05 §2.4); transisi state
divalidasi; update konkuren memakai constraint, row lock, versi, atau update bersyarat; outbox
transaksional untuk event; soft delete + unique parsial.

**Sudah di PLAN/kode.** Audit dalam transaksi; `version` + `If-Match` → 412, tanpa `If-Match` → 428
(RFC 6585, sudah di OpenAPI); unique partial index satu review `pending` per task, satu timer aktif,
nama template unik di antara yang belum dihapus; CHECK konsistensi status (`done` ⇔ `completed_at`,
`pending` ⇔ `decided_by IS NULL`); review append-only (trigger); K7 River `InsertTx` = outbox
transaksional; FK komposit memastikan task/KPI/project satu divisi.

**GAP.**
1. **Invarian multi-baris (bobot KPI = 100) di bawah READ COMMITTED.** Dua transaksi bersamaan
   (tambah KPI vs `PUT kpi-weights`) bisa sama-sama lolos validasi lalu menghasilkan total ≠ 100.
2. **Idempotency `processing` yang macet** (lihat ringkasan #6) dan urutan transaksi idempotency
   terhadap transaksi bisnis belum ditetapkan.
3. **Mesin state task/review** belum ditulis sebagai tabel transisi (CHECK di DB hanya menjaga
   konsistensi kolom, bukan urutan transisi).
4. **ETag tidak mencerminkan nilai turunan** (pencapaian, `actual` otomatis, `tasks_done`).
5. Soft delete berantai: menghapus objective/project yang punya task (kontrak sudah punya 409
   `<entity>_has_tasks` — bagus); belum ada aturan *restore*.

**Rekomendasi.**
- **Kunci induk untuk invarian:** setiap mutasi yang memengaruhi invarian lintas anak (bobot KPI,
  jumlah checklist per task, people objective/project) pertama-tama melakukan
  `UPDATE objectives SET version = version + 1 WHERE tenant_id=$1 AND id=$2 AND version=$3`
  (atau `SELECT … FOR UPDATE` pada baris induk) di awal transaksi. Ini menyerialkan semua perubahan
  anak dan sekaligus mewujudkan "sub-resource memakai ETag induk" yang sudah ada di OpenAPI. Tidak perlu
  SERIALIZABLE.
- **Idempotency dalam satu transaksi (disarankan, menyederhanakan):** `INSERT INTO idempotency_keys …
  ON CONFLICT DO NOTHING` sebagai statement pertama di transaksi bisnis, lalu mutasi + audit, lalu
  `UPDATE idempotency_keys SET status='completed', response_…` dan commit. Request kedua dengan key yang
  sama akan **menunggu** unique index sampai transaksi pertama selesai: bila commit → baca respons
  tersimpan (replay) atau 422 (fingerprint beda); bila rollback → key bebas dan diproses ulang.
  Penantian dibatasi `SET LOCAL lock_timeout = '2s'`; error `55P03 lock_not_available` → 409
  `idempotency_in_progress`. Proses yang mati = rollback = tidak ada key macet. Kolom `status`
  tetap berguna untuk replay. Bila pola dua transaksi tetap dipilih, tetapkan bahwa baris `processing`
  lebih tua dari N detik (≥ batas waktu request) boleh diambil alih.
- **Tabel transisi** di Go per entitas (task: `todo→in_progress→review→{done via approve,
  in_progress via revision}`, `*→cancelled` oleh siapa; review: `pending→{approved, revision_requested,
  rejected}`) + update bersyarat `UPDATE … WHERE id=$1 AND status = ANY($allowed_from)`; 0 baris →
  409 `invalid_status_transition`. Satu tabel ini juga menjadi bagian matriks authz.
- **ETag:** tetapkan bahwa ETag `"<version>"` **hanya untuk `If-Match` (konkurensi tulis)**. Jangan
  implementasikan `If-None-Match`/304 untuk resource dengan nilai turunan; bila kelak dibutuhkan,
  pakai ETag lemah dari hash representasi. Tulis ini di §2a.
- Soft delete: restore tidak di v1 (catat); unique selalu parsial `WHERE deleted_at IS NULL` (sudah
  jadi konvensi di `db/README.md`).

**Gelombang.** G2 (idempotency, ETag rule), G3 (kunci induk, state task), G4 (state review).

---

## 5. Timeout dan batas sumber daya end-to-end

**Praktik baik.** Setiap lapisan punya batas, dan batas lapisan dalam lebih pendek dari lapisan luar
sehingga error terkendali muncul sebelum koneksi diputus. PostgreSQL 18: `statement_timeout`,
`lock_timeout` ("pointless" bila ≥ statement_timeout), `transaction_timeout` (17+; bila ≤ timeout
lain, timeout yang lebih panjang diabaikan), `idle_in_transaction_session_timeout` (mencegah kunci
tertahan dan bloat); semuanya default 0 = tanpa batas dan **tidak disarankan diset global di
`postgresql.conf`** — set per role/session. `idle_session_timeout` berbahaya di belakang pooler.

**Sudah di PLAN/kode.** Server: ReadHeader 5 s, Read 15 s, Write 30 s, Idle 60 s, `MaxHeaderBytes`
64 KiB; DB (runtime params pool): `statement_timeout` 10 s, `idle_in_transaction_session_timeout`
30 s, connect 5 s; pool `MaxConns` 10; shutdown 20 s; rollback dengan context baru.

**GAP.**
1. `lock_timeout` tidak diset (app maupun migrasi).
2. `transaction_timeout` tidak diset.
3. Tidak ada deadline per request (`context.WithTimeout`) di bawah `WriteTimeout`: handler yang lambat
   terus bekerja walau koneksi sudah diputus server.
4. Acquire koneksi pool tidak punya batas selain context request.
5. Klien HTTP keluar (Ecopa) belum punya aturan timeout.

**Rekomendasi — rantai batas usulan:**
| Lapisan | Nilai usulan |
|---|---|
| Reverse proxy → API | timeout baca 35 s (di atas WriteTimeout) |
| `http.Server` | ReadHeader 5 s, Read 15 s, Write 30 s, Idle 60 s (tetap) |
| Deadline handler (middleware) | 10 s default; rute mahal (dashboard/audit) 20 s |
| `transaction_timeout` | 15 s (role aplikasi) |
| `statement_timeout` | 5 s default; `SET LOCAL` 15 s di rute mahal |
| `lock_timeout` | 2 s (app); `SET lock_timeout = '5s'` di awal setiap migrasi yang mengubah tabel ber-data |
| `idle_in_transaction_session_timeout` | 10–30 s |
| Klien HTTP keluar | `Timeout` 10 s, batas ukuran respons, tanpa `http.DefaultClient` |
| Shutdown | 20 s, lebih kecil dari grace period platform (Kubernetes default 30 s — **[tidak dicek ulang hari ini]**) |

- Set timeout DB lewat `ALTER ROLE palemo_app SET …` di migrasi/init (sesuai saran dokumen PG),
  selain runtime params pool — supaya alat lain yang konek sebagai role aplikasi juga terkena.
- Pool: `MaxConns` ≈ (jumlah inti × 2–4) per instance, total semua instance < `max_connections` −
  cadangan untuk migrasi/admin. Karena RLS mewajibkan transaksi per request, *jangan* memegang
  transaksi sambil memanggil layanan luar.
- Map error `57014 query_canceled` (statement timeout) → 503 `timeout` dengan `Retry-After`, dan
  `55P03 lock_not_available` → 409/503 sesuai konteks; keduanya dilog dengan `route`.

**Gelombang.** G2 (app), G3 (aturan migrasi saat tabel mulai berisi data).

---

## 6. Observability

**Praktik baik.**
- OWASP Logging CS: log validasi gagal, authn sukses/gagal, authz gagal, error, perubahan privilege,
  aksi admin, impor/ekspor; **jangan log** token/session ID, password, secret, connection string,
  query parameter sensitif, PII sensitif; hash session ID bila perlu korelasi; format terstruktur
  untuk mencegah log injection; retensi sesuai kewajiban, tidak lebih.
- ASVS V16 (L2): inventaris log (16.1.1), metadata kapan/di mana/siapa/apa (16.2.1), UTC (16.2.2),
  aturan data sensitif (16.2.5), log authn (16.3.1), authz gagal (16.3.2), percobaan bypass
  (16.3.3), log terlindung dan terpisah (16.4.2–16.4.3).
- OTel: `http.server.request.duration` (detik) stabil; atribut `http.request.method`,
  `http.route` (template, low-cardinality), `http.response.status_code`, `error.type`.
- RED = Rate, Errors, Duration per rute [komunitas].

**Sudah di PLAN/kode.** slog JSON; `request_id`/`tenant_id`/`actor_id` via context; access log tanpa
query string, header, body; redaksi header; audit di DB terpisah dari log aplikasi; OTel ditunda;
`X-Request-Id` divalidasi (≤ 64, charset aman).

**GAP.**
1. **Access log berada di luar middleware session**, sehingga `tenant_id`/`actor_id` yang ditambahkan
   session ke context *di dalam* rantai tidak terlihat oleh logger luar (context Go tidak mengalir ke
   atas). Juga tidak ada `route` (pola), hanya `path` (high-cardinality, memuat UUID).
2. Tidak ada daftar "tidak pernah dilog" yang spesifik Palemo (mis. email di pesan error, isi
   `/client-errors` yang bisa memuat data pribadi dari stack/URL, nilai `Idempotency-Key`).
3. Tidak ada metrik sama sekali sampai ada collector; tidak ada slow query log.
4. Retensi log aplikasi, `client-errors`, `events`, audit belum ditetapkan.
5. Event keamanan (401/403, rate-limited, CSRF ditolak, 422 berulang) tidak dibedakan dari log biasa.

**Rekomendasi.**
- Middleware paling luar menaruh **holder mutable** `*RequestInfo{Route, TenantID, ActorID}` di
  context; session/router mengisinya; access log membacanya setelah `next` selesai. `route` diambil
  dari `r.Pattern` (Go 1.23+) oleh handler router dan disimpan ke holder.
- Nama field access log disejajarkan dengan semconv OTel sekarang (`http.request.method`, `http.route`,
  `http.response.status_code`, `duration_s`) supaya migrasi ke OTel nanti hanya mengganti exporter.
- Daftar larangan log (tulis di PLAN K6): cookie, `Set-Cookie`, token apa pun, body request/response,
  email/nama (pakai `user_id`), isi `notes`/`description`, query string. `/client-errors`: pangkas
  URL ke path, buang query/fragment, batasi stack.
- Event keamanan dilog dengan `event=security.authn_failed|authz_denied|csrf_blocked|rate_limited`
  dan level WARN — ini sekaligus pengganti dashboard keamanan sederhana.
- Postgres: `log_min_duration_statement = 500ms` (dev/prod) untuk menangkap query lambat tanpa APM.
- Retensi awal usulan: log aplikasi 30–90 hari; `client-errors`/`events` 90 hari (dihapus job
  pembersih); audit mengikuti kebijakan perusahaan (lihat §10); idempotency 24 jam; session
  kedaluwarsa + 7 hari.

**Gelombang.** G2.

---

## 7. Reliability dan operasional

**Praktik baik.**
- Kubernetes: liveness hanya untuk kondisi yang memang butuh restart (deadlock); readiness untuk
  "boleh menerima traffic" dan *boleh* memeriksa dependensi; liveness yang salah → cascading failure.
- Graceful shutdown: tandai tidak siap → tunggu load balancer berhenti mengirim → `Shutdown` →
  tutup pool [komunitas, konsisten dengan semantik probe].
- Migrasi aman: expand/contract; `CREATE INDEX CONCURRENTLY`; constraint `NOT VALID` lalu
  `VALIDATE CONSTRAINT`; `lock_timeout` di migrasi [komunitas, didukung dokumen PG tentang
  `lock_timeout`].
- Backup: PITR = base backup + arsip WAL; `pg_dump` tidak bisa untuk PITR; uji prosedur arsip sebelum
  backup pertama; pantau archiver; simpan beberapa set backup; PG 17+ punya backup inkremental
  (`pg_combinebackup`) dengan rantai dependensi yang harus dikelola sendiri.
- SRE: SLI = good/total; mulai dari sedikit SLO; jendela 4 minggu; kebijakan error budget yang
  disepakati; "100% reliability is the wrong target".

**Sudah di PLAN/kode.** Graceful shutdown dengan `signal.NotifyContext` + `Shutdown` + pool ditutup
setelahnya; `/health` dengan ping DB 2 s dan `no-store`; golang-migrate dengan up/down, index
concurrently di file terpisah, prosedur dirty; role owner/app terpisah; proses menolak start bila
role DB superuser/BYPASSRLS (bagus); config dari env, divalidasi saat start, secret tidak dilog.

**GAP.**
1. `/health` = ping DB. Bila dipakai sebagai liveness, gangguan DB me-restart semua instance.
2. Tidak ada fase "tidak siap" sebelum `Shutdown`.
3. Aturan migrasi zero-downtime (expand/contract, kompatibilitas kode N-1) belum tertulis.
4. Backup/PITR, restore drill, RPO/RTO: tidak ada di PLAN.
5. SLO tidak ada (spec 05 punya target p95 300/500 ms tetapi bukan SLO dengan jendela dan budget).
6. Secret Ecopa (client secret) dan secret per tenant di masa depan (webhook) — kebijakan
   penyimpanan belum ada.

**Rekomendasi.**
- Pisahkan **`GET /livez`** (proses hidup, tanpa DB, selalu 200 kecuali proses rusak) dan
  **`GET /readyz`** (ping DB ≤ 2 s; 503 saat shutdown dimulai). `/health` boleh tetap sebagai alias
  `/readyz` untuk alat lokal. Saat SIGTERM: set `ready=false` → tunggu 5 s (`SHUTDOWN_DRAIN_DELAY`)
  → `Shutdown(20 s)` → stop River (nanti) → tutup pool.
- Aturan migrasi di `db/README.md`: (1) setiap migrasi kompatibel dengan kode versi sebelumnya
  (expand dulu, contract di rilis berikutnya); (2) `SET lock_timeout = '5s'` di awal; (3) index pada
  tabel berisi data selalu `CONCURRENTLY` di file sendiri; (4) constraint baru `NOT VALID` lalu
  `VALIDATE` di migrasi terpisah; (5) perubahan policy RLS ditinjau dua orang/agen. Untuk lokal
  sekarang ini murah; setelah ada data, sulit dibenahi.
- **Pra-produksi:** RPO ≤ 15 menit dan RTO ≤ 4 jam (usulan), PITR (WAL archive atau layanan
  terkelola), restore drill per kuartal ke DB terpisah dengan pemeriksaan jumlah baris per tenant,
  backup terenkripsi dan terpisah akun/lokasinya.
- **SLO awal (usulan, jendela 28 hari):** ketersediaan 99,5 % request non-4xx sukses; latensi 95 %
  baca < 300 ms dan 95 % tulis < 500 ms di server (sejalan dengan spec 05 §3.1). Diukur dari access
  log sampai ada metrik. Kebijakan error budget: budget habis → prioritas perbaikan reliabilitas.
- Secret: semua dari env/secret store (12-factor), tidak pernah di DB, kecuali bila suatu fitur
  menuntut secret per tenant — maka enkripsi envelope (AES-GCM, kunci dari env/KMS, kolom `key_id`
  untuk rotasi). Client secret Ecopa = config instalasi.

**Gelombang.** G2 (`/livez`/`/readyz`, drain), G3 (aturan migrasi), Pra-produksi (backup, SLO).

---

## 8. Evolusi API

**Praktik baik.**
- Zalando [komunitas]: #106 jangan merusak kompatibilitas, #107 utamakan ekstensi yang kompatibel,
  #108 client harus menerima ekstensi, #112 enum terbuka (`x-extensible-enum`/`examples`),
  #113 hindari versi, #115 *tidak* memakai versi di URL (Zalando memilih media type), #187–#191
  deprecation tercermin di spec, header `Deprecation`/`Sunset`, pantau pemakaian.
- RFC 9745: `Deprecation: @<epoch>` + `Link: <…>; rel="deprecation"`; RFC 8594 `Sunset`.

**Sudah di PLAN.** `/api/v1` di path (penyimpangan sadar dari Zalando #115, wajar untuk satu
client first-party), `operationId` stabil, Orval di CI menangkap perubahan yang memecah web.

**GAP.**
1. Aturan perubahan kompatibel vs breaking tidak tertulis.
2. **Enum di respons** (status task, role, `actual_source`, `risk`) akan bertambah (PLAN Q12 menyebut
   sumber otomatis "bisa ditambah nanti"). TypeScript dengan switch exhaustive/Zod enum ketat akan
   gagal saat nilai baru muncul.
3. Tidak ada lint OpenAPI dan deteksi breaking change otomatis. Orval hanya menangkap perubahan yang
   membuat kode web tidak ter-compile, bukan perubahan semantik (field jadi required, enum dipersempit,
   batas `maxLength` diperketat).
4. Kebijakan deprecation belum ada (wajar untuk v1, tapi murah ditulis sekarang).

**Rekomendasi.**
- Aturan kontrak v1 (tulis di §2a): **boleh** menambah endpoint, field respons opsional, parameter
  query opsional, nilai enum *respons* yang didokumentasikan sebagai extensible; **tidak boleh**
  menghapus/mengganti nama field, menjadikan field request wajib, mempersempit tipe/batas, mengubah
  arti status code, menambah nilai enum yang client harus pahami untuk bertindak benar.
- Enum respons yang mungkin bertambah ditandai (`x-extensible-enum: true` atau deskripsi), dan web
  wajib punya cabang default ("tidak dikenal"). Periksa konfigurasi Zod Orval agar objek respons
  tidak `.strict()` (field tambahan tidak boleh membuat parse gagal) **[belum terverifikasi untuk
  Orval 8.52]**.
- CI: **`oasdiff breaking`** (v1.43.0) terhadap `openapi.yaml` di branch utama, gagal pada level
  ERR. **Lint**: pilih satu — saran saya **vacuum** v0.43.0 (binary Go tunggal, kompatibel dengan
  ruleset Spectral) atau Redocly CLI 2.90.0 (butuh Node/Bun; web sudah punya Bun). Aturan kustom
  bernilai tinggi: setiap operasi punya `401/403/429/500`; setiap POST 201 dan aksi punya
  `Idempotency-Key`; setiap PATCH/PUT versioned punya `If-Match` + `412` + `428`; setiap list punya
  `Cursor` + `Limit`; setiap `string` di request punya `maxLength`; setiap `array` punya `maxItems`;
  setiap body request `additionalProperties: false`; `operationId` camelCase unik.
- Deprecation (saat dibutuhkan): `deprecated: true` di OpenAPI + header `Deprecation`, `Sunset`,
  `Link rel="deprecation"`; log pemakaian operasi deprecated.

**Gelombang.** G2 (lint + oasdiff + aturan kontrak), sebelum web W2 mengonsumsi kontrak.

---

## 9. Performa

**Praktik baik.** Spec 05 §3.1: list berbatas, tanpa N+1, index untuk filter tenant/status/tanggal/
urutan, periksa plan query, p95 < 300/500 ms. Zalando #160 cursor, #254 hindari total count.
AIP-158: token halaman opak; **parameter lain harus sama dengan request yang menghasilkan token, bila
beda → error**; ukuran halaman di atas maksimum boleh dipangkas; token boleh kedaluwarsa.
RFC 9111: data pribadi `private`/`no-store`.

**Sudah di PLAN/kode.** sqlc (query terlihat), cursor dua arah dengan tie-breaker `id`, `limit`
≤ 100, `total` hanya bila perlu, index `(tenant_id, …)` dengan partial `deleted_at IS NULL`, index
audit `(tenant_id, created_at DESC, id DESC)`, nilai KPI otomatis dihitung saat dibaca.

**GAP.**
1. **Cursor terikat filter dan urutan** belum diatur: cursor dari `?status=todo` dipakai dengan
   `?status=done` menghasilkan halaman ganjil.
2. **Urutan dengan NULL** (`due_date` nulls last di `GET /tasks`) perlu predikat keyset khusus; perbandingan
   baris `(due_date, id) > ($1, $2)` tidak benar untuk NULL.
3. **Agregat KPI per baris:** `GET /objectives` (dengan KPI + pencapaian) dan dashboard berisiko
   N+1 bila pencapaian dihitung per KPI.
4. Kompresi respons belum diputuskan.
5. `total` count tanpa batas di tabel besar (audit) mahal.

**Rekomendasi.**
- Cursor berisi `{v:1, sort, dir, keys:[…], id, filter_hash}`; server menolak (400
  `invalid_cursor`) bila `filter_hash` beda atau format salah; `limit` di atas 100 → 422 (sudah
  dikontrak dengan `maximum`), bukan dipangkas diam-diam. Cursor tidak perlu ditandatangani (hanya
  posisi, tetap di bawah authz+RLS), tetapi harus divalidasi tipe.
- Untuk kolom nullable di urutan: urutkan dengan ekspresi `(due_date IS NULL), due_date, id` dan index
  yang sama, atau ganti NULL dengan sentinel di ekspresi index. Tulis satu helper keyset dan uji
  (fuzz) encode/decode-nya.
- **Satu query agregat per halaman**: `SELECT kpi_id, count(*) FILTER (WHERE status='done'),
  count(*) FROM tasks WHERE tenant_id=$1 AND kpi_id = ANY($2) AND deleted_at IS NULL GROUP BY kpi_id`,
  dengan index `tasks (tenant_id, kpi_id) INCLUDE (status) WHERE deleted_at IS NULL`. Dashboard
  overview = satu query bertingkat per request, bukan per divisi.
- **On-read tetap dipertahankan** untuk v1 (skala: puluhan divisi × puluhan KPI). Pemicu untuk
  menyimpan ringkasan: p95 dashboard > 500 ms dengan data realistis. Bila tiba, pakai tabel ringkasan
  ber-RLS yang di-update di transaksi yang sama (bukan materialized view, lihat §3).
- `Cache-Control: no-store` untuk API (§1 API8); aset SPA ber-hash `immutable` (sudah di PLAN).
- Kompresi gzip/zstd di reverse proxy untuk JSON > 1 KiB dan aset; risiko BREACH rendah karena token
  session tidak pernah ada di body.
- `total` dibatasi (mis. hitung sampai 10 000, kirim `total_capped: true`) atau dihilangkan untuk audit.
- Uji `EXPLAIN (ANALYZE, BUFFERS)` dengan data seed realistis (mis. 50 divisi, 500 user, 100 000 task)
  untuk query list utama sekali di G3 dan dashboard di G5 — ini juga mengukur overhead RLS yang masih
  "belum terverifikasi" di PLAN §8.

**Gelombang.** G2 (helper cursor), G3 (agregat KPI, seed realistis), G5 (dashboard).

---

## 10. Privasi dan kepatuhan (UU PDP)

**Fakta yang diverifikasi.** UU No. 27/2022 tentang Pelindungan Data Pribadi berstatus **berlaku**
(ditetapkan 17 Oktober 2022, [BPK](https://peraturan.bpk.go.id/Details/229798/uu-no-27-tahun-2022)).
Pasal 46: pemberitahuan tertulis kegagalan pelindungan data paling lambat **3 × 24 jam** kepada subjek
data dan lembaga (dikonfirmasi lewat beberapa sumber hukum; naskah resmi tidak saya baca baris per
baris). Pasal 53: kewajiban pejabat/petugas PDP dalam kondisi tertentu; MK menguji Pasal 53 ayat (1)
huruf b (putusan berlaku sejak 30 Juli 2025) — rincian dampaknya **[belum terverifikasi]**.

**Dari sumber sekunder saja [belum terverifikasi dari naskah resmi]:** PP No. 33 Tahun 2026 sebagai
aturan pelaksana UU PDP, diundangkan 16 Juli 2026, **berlaku penuh 16 Januari 2027**; lembaga
pengawas PDP belum terbentuk per Oktober 2026 (Bisnis.com, Katadata, Kompas, firma hukum). Ini harus
dicek ke JDIH Setneg/peraturan.go.id sebelum dijadikan dasar keputusan.

**Relevansi untuk Palemo.** Data yang diproses: nama, email, role, keanggotaan divisi/tim, task,
catatan review, **time entries** (pemantauan kerja karyawan), nilai KPI dan kontribusi per orang
(kelak untuk penilaian akhir tahun). Ini data pribadi umum, tetapi berdampak pada karier — perlakukan
dengan hati-hati. Perusahaan (tenant) = **pengendali**; operator Palemo bila menjalankan sebagai
layanan = **prosesor** (butuh perjanjian pemrosesan) **[penafsiran saya, bukan nasihat hukum]**.

**Sudah di PLAN.** Tenant isolation berlapis, audit, tanpa data pribadi di `/client-errors`, log tanpa
body.

**GAP dan rekomendasi.**
| Kewajiban (umum UU PDP) | GAP di PLAN | Rekomendasi | Gelombang |
|---|---|---|---|
| Minimisasi data | `GET /users` membagikan email/role ke semua | §1 API3: `GET /people` | G2 |
| Hak akses/salinan data subjek | Tidak ada cara mengekspor data satu orang | Kueri admin "semua data milik user X" (bisa skrip/SQL terdokumentasi dulu; endpoint nanti) | Pra-produksi |
| Hak koreksi | User hanya bisa ubah `locale`; nama/email lewat admin | Cukup untuk v1 bila didokumentasikan; nanti dari Ecopa | — |
| Penghapusan/pemusnahan setelah retensi | User hanya dinonaktifkan; audit append-only menolak DELETE | Tetapkan **anonimisasi** user nonaktif setelah masa retensi (nama → "Pengguna terhapus", email → hash/placeholder) tanpa menghapus baris, sehingga audit tetap utuh; `before/after` audit sejak awal tidak berisi email/nama | G2 (aturan isi audit), Pra-produksi (prosedur) |
| Retensi | Belum ada | Tabel retensi per jenis data (§6) disetujui pemilik/perusahaan | Pra-produksi |
| Keamanan pemrosesan | Kuat (RLS, authz, audit) | Pertahankan; tambah backup terenkripsi | Pra-produksi |
| Notifikasi kegagalan 3 × 24 jam | Tidak ada runbook | Runbook insiden: deteksi dari log keamanan, cara menentukan tenant/user terdampak dari audit, template pemberitahuan | Pra-produksi |
| Transparansi pemantauan (time entries) | — | Teks pemberitahuan di UI saat pertama memakai timer | Web, G4 |

**Retensi audit.** Audit append-only tanpa batas waktu bertentangan dengan prinsip "tidak disimpan
lebih lama dari perlu". Usulan: simpan audit selama kebijakan perusahaan (mis. 5 tahun, perlu
keputusan), lalu hapus per partisi bulanan oleh role owner — tabel di-partisi berdasarkan
`created_at` sejak awal **atau** dibiarkan dan diputuskan nanti (partisi setelah data besar lebih
mahal). Keputusan murah bila dibuat di G2.

---

## 11. Kecocokan dengan tes lean

Konteks: §7 PLAN hanya mewajibkan tes keamanan inti. Penjaga otomatis yang **tidak** menulis tes fitur
tetapi memberi perlindungan terbesar per menit kerja:

| # | Penjaga | Menangkap | Biaya | Status di PLAN |
|---|---|---|---|---|
| 1 | **Tes tabel matriks authz** (`authz.Decide`) dari tabel aturan yang sama dengan dokumentasi | BFLA/BOLA logika, self-review, PIC, supervisor divisi lain | Rendah | Ada (perkuat dengan bentuk §3) |
| 2 | **Tes isolasi tenant + RLS** sebagai role aplikasi | Lintas tenant | Sedang | Ada |
| 3 | **Tes katalog RLS** (satu tes SQL): setiap tabel di `public` yang punya kolom `tenant_id` harus `relrowsecurity AND relforcerowsecurity` dan punya ≥ 1 policy; tidak ada view tanpa `security_invoker`; tidak ada fungsi `SECURITY DEFINER` di luar allowlist; `palemo_app` tidak punya hak `TRUNCATE`/`DELETE` pada tabel soft-delete | Tabel baru yang lupa RLS — kelas bug yang akan terjadi di G3/G4 | Sangat rendah | **Belum** |
| 4 | **Tes paritas rute ↔ OpenAPI**: setiap pola terdaftar ada di `openapi.yaml` (method + path) dan sebaliknya; setiap rute non-publik terbungkus session + punya kebijakan authz | API9, rute tanpa authz (API5) | Rendah | **Belum** |
| 5 | **Lint OpenAPI dengan aturan kustom** (vacuum/Spectral/Redocly) | Batas input hilang, idempotency/If-Match lupa | Sangat rendah | **Belum** |
| 6 | **`oasdiff breaking`** terhadap branch utama | Breaking change semantik yang lolos Orval | Sangat rendah | **Belum** |
| 7 | **Fuzz Go** (`testing.F`) untuk decode+validasi body, decode cursor, parser `If-Match`/`Idempotency-Key`. Korpus seed berjalan sebagai tes biasa di CI; fuzzing berjangka (mis. 30 s per target) dijalankan lokal/nightly | Panic, bypass validasi, error 500 dari input aneh | Rendah | **Belum** |
| 8 | `govulncheck`, `sqlc vet` (aturan tenant), `sqlc diff`, golangci-lint (termasuk `gosec`, `bodyclose`, `noctx`, `contextcheck`) | Dependensi rentan, query tanpa tenant, response body bocor, HTTP tanpa context | Sudah dibayar | Ada (cek linter di `.golangci.yml`) |
| 9 | Migrasi up → down → up di CI | Down yang rusak | Rendah | Ada di gerbang EXECUTION |
| 10 | Tes "kebocoran nilai turunan": satu tes keamanan bahwa list sebagai staff tidak mengembalikan objek di luar matriks visibilitas (§1) | BOLA pada list | Rendah | **Belum** — tambahkan ke kategori "Otorisasi" |

**Set minimal yang saya sarankan ditambahkan:** #3, #4, #5, #6, #7 (decode + cursor saja), #10.
Semuanya ditulis sekali di G2 dan otomatis melindungi setiap gelombang berikutnya. Tes kontrak
`kin-openapi` (riset Go §9) **tidak** perlu dihidupkan kembali bila #4–#6 ada — selaras dengan keputusan
lean.

---

## (a) Usulan perubahan untuk `apps/api/PLAN.md` (diurutkan prioritas; PLAN tidak saya ubah)

| Prio | Gelombang | Usulan |
|---|---|---|
| P0 | G2 | **Q-baru: matriks visibilitas baca** per role/relasi (tabel §1 API1) + aturan "tidak boleh baca → 404, boleh baca tapi tidak boleh aksi → 403". List memfilter di SQL dengan predikat yang sama. Butuh keputusan pemilik untuk baris "staff membaca objective divisi lain" |
| P0 | G2 | **K4 revisi:** ganti "rotasi token saat role berubah" dengan "role, status aktif, dan penugasan divisi dibaca dari DB per request; perubahan berlaku segera; nonaktif user mencabut semua session-nya dalam transaksi yang sama". Tambah idle 60 menit + absolut 12 jam (config; perlu persetujuan), throttling `last_seen_at`, `POST /auth/logout-all`, `DELETE /users/{id}/sessions`, pembersihan session/idempotency kedaluwarsa oleh ticker in-process |
| P0 | G2 | **§2a:** `Cache-Control: no-store` untuk semua respons `/api/v1`; tanpa CORS; HSTS di TLS terminator |
| P0 | G2 | **§2a Rate limit:** sintaks draft-12 (`RateLimit: default;a=…;w=…`, `RateLimit-Policy: default;q=…;w=…`), dinyatakan informatif/tidak stabil; `429 + Retry-After` sebagai kontrak stabil; matriks kebijakan (§1 API4); `TRUSTED_PROXY_CIDRS`. Perbaiki contoh di `openapi.yaml` |
| P0 | G2 | **Idempotency:** satu transaksi (key + mutasi + audit + respons), tunggu dibatasi `lock_timeout` → 409; atau aturan ambil-alih baris `processing` yang basi |
| P1 | G2 | **Kontrak users:** `GET /users` admin saja; `GET /people` (`UserSummary`) untuk picker; ubah sebelum web W2 |
| P1 | G2 | **K1/K2 timeout:** deadline handler 10 s (20 s rute mahal), `lock_timeout` 2 s, `transaction_timeout` 15 s, `statement_timeout` 5 s default; diset juga lewat `ALTER ROLE palemo_app SET …`; peta error 57014/55P03 |
| P1 | G2 | **Health:** `/livez` (tanpa DB) + `/readyz` (DB, 503 saat shutdown) + jeda drain 5 s sebelum `Shutdown` |
| P1 | G2 | **K6:** holder `RequestInfo` agar access log memuat `tenant_id`/`actor_id`/`http.route`; nama field selaras OTel semconv; daftar larangan log; event keamanan (`security.*`); `log_min_duration_statement` |
| P1 | G2 | **§3 authz:** bentuk `Decide(Principal, Action, Resource)`, matriks sebagai tabel Go yang juga dirender ke docs; deklarasi kebijakan wajib saat registrasi rute; RLS hanya tenant (tanpa subquery/role); view wajib `security_invoker`; hindari materialized view; 409 `last_admin` |
| P1 | G2 | **§7 tes lean:** tambah tes katalog RLS, tes paritas rute ↔ OpenAPI, lint OpenAPI (vacuum atau Redocly) dengan aturan kustom, `oasdiff breaking`, fuzz decode+cursor, tes list tidak bocor di luar matriks |
| P1 | G2 | **§2a evolusi:** aturan perubahan kompatibel/breaking; enum respons extensible + cabang default di web; kebijakan Deprecation/Sunset (RFC 9745/8594) untuk nanti |
| P1 | G2 | **§2a ETag:** hanya untuk `If-Match`; tidak ada `If-None-Match`/304 pada resource dengan nilai turunan |
| P2 | G2 | **Cursor:** cursor memuat `filter_hash` + versi format; mismatch → 400 `invalid_cursor`; helper keyset yang menangani NULL; batas rentang tanggal (≤ 366 hari) |
| P2 | G2 | **Audit isi:** before/after hanya field bisnis yang berubah, tanpa email/nama; putuskan retensi audit dan apakah `audit_events` dipartisi bulanan sejak awal |
| P2 | G3 | **Field-level write:** PIC lewat `PUT /kpis/{id}/actual` (atau aturan field-level di authz); objective tahun lalu read-only kecuali admin; pertanyaan terbuka: riwayat `actual` (tabel append-only) untuk penilaian akhir tahun |
| P2 | G3 | **Konkurensi:** kunci/bump versi baris induk di awal transaksi untuk invarian lintas anak (bobot KPI, people, checklist); tabel transisi state task + update bersyarat; cek ulang authz saat memindahkan task |
| P2 | G3 | **Migrasi:** aturan expand/contract, `lock_timeout` di setiap migrasi, `NOT VALID` + `VALIDATE`, review perubahan RLS (masukkan ke `db/README.md`) |
| P2 | G3 | **Performa:** satu query agregat per halaman untuk KPI otomatis + index `tasks (tenant_id, kpi_id) INCLUDE (status) WHERE deleted_at IS NULL`; seed realistis + `EXPLAIN ANALYZE` (sekaligus mengukur overhead RLS) |
| P2 | G4 | **Review:** eligibility dihitung ulang saat decision; self-review dicek saat submit dan decision; riwayat review tertanam dibatasi |
| P2 | G5 | **Dashboard:** rate limit kelas mahal + `SET LOCAL statement_timeout`; tetap on-read sampai p95 > 500 ms |
| P2 | G5 | **Ecopa (API10/API7):** `http.Client` dengan timeout + batas ukuran respons; normalisasi klaim; issuer hanya dari config instalasi; `jti` dengan TTL; umur session ≤ session IdP |
| P3 | Pra-produksi | Backup PITR + restore drill per kuartal, RPO/RTO; SLO awal (99,5 %; p95 300/500 ms; jendela 28 hari) + kebijakan error budget; tabel retensi data; runbook insiden 3 × 24 jam; prosedur anonimisasi dan ekspor data subjek; kebijakan secret (env/secret store; enkripsi envelope bila ada secret per tenant); verifikasi PP 33/2026 dari naskah resmi |

## (b) Yang sudah tertangani dengan baik

- Isolasi tenant berlapis: tenant dari session, RLS `ENABLE + FORCE` dengan policy sederhana yang
  bisa di-inline, role aplikasi tanpa `BYPASSRLS` **dan proses menolak start bila role istimewa**,
  `set_config(..., true)` per transaksi, FK komposit (termasuk konsistensi divisi task/KPI/project),
  fungsi `SECURITY DEFINER` dengan `search_path` tetap dan `REVOKE FROM PUBLIC`.
- RFC 9457 dengan `code` stabil dan `request_id`; pemetaan error di satu tempat; 500 tanpa detail.
- Konkurensi tulis: `version` + `If-Match` → 412, tanpa header → 428 (RFC 6585) — sudah di kontrak.
- Idempotency sesuai draft-09 (400/422/409, fingerprint method+route+body, scope tenant+actor).
- Session server-side dengan hash token, cookie `__Host-`, CSRF lewat `CrossOriginProtection` +
  `SameSite=Lax`, GET tanpa efek samping; desain siap back-channel logout (`oidc_sid` ber-index).
- Batas input berlapis (OpenAPI `maxLength`/`maxItems`, `MaxBytesReader`, CHECK di DB), penolakan
  field asing, normalisasi email di DB.
- Timeout server HTTP dan sebagian timeout DB sudah diset; graceful shutdown benar urutannya.
- Integritas: review append-only lewat trigger, unique parsial (satu review pending per task, satu timer
  aktif), CHECK konsistensi status, audit dalam transaksi yang sama, River `InsertTx` sebagai outbox.
- `X-Request-Id` divalidasi sebelum dipercaya; access log tanpa query/header/body.
- Pagination cursor dua arah dengan tie-breaker, `limit` ≤ 100, `total` opsional (selaras Zalando
  #160/#254).

## (c) Belum terverifikasi

- **PP 33/2026** (tanggal, isi, mulai berlaku 16 Januari 2027) dan status lembaga PDP — hanya dari
  media/firma hukum; naskah resmi belum dibaca. Rincian Pasal 20 (dasar pemrosesan), pasal hak subjek,
  dan dampak putusan MK atas Pasal 53 belum saya baca dari naskah resmi.
- Angka NIST AAL2 "keseluruhan ≤ 24 jam" dikutip dari OWASP Session Cheat Sheet; batas inaktivitas
  ≤ 1 jam terkonfirmasi di halaman NIST.
- Default grace period Kubernetes 30 detik tidak saya cek ulang hari ini.
- Apakah Zod yang digenerate Orval 8.52 memakai objek `.strict()` (memengaruhi kompatibilitas
  penambahan field).
- Apakah materialized view menolak `ENABLE ROW LEVEL SECURITY` — dokumen CREATE POLICY hanya
  menyebut tabel; kesimpulan "hindari MV untuk data tenant" tetap berlaku karena MV di-refresh dengan
  hak pemiliknya.
- Angka rate limit, timeout, idle/absolut session, RPO/RTO, dan SLO di dokumen ini adalah **usulan
  awal**, bukan hasil pengukuran.
- Cheat sheet OWASP khusus multi-tenant: tidak ditemukan di indeks resmi.
- Overhead RLS (sudah tercatat belum terverifikasi di PLAN §8) — diusulkan diukur bersama seed
  realistis di G3.
