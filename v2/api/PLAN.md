# Rencana — Palemo v2 API (Go)

## Status: Disetujui 2026-12-11 — termasuk revisi Objective → KPI → Task dan detail KPI Q8–Q12
## Dibuat: 2026-12-11

## 1. Arah

> **v2 adalah penulisan ulang, bukan migrasi.** Cara kerja aplikasi lama tidak sesuai
> (struktur kode, otorisasi, session, dan fitur yang tidak memenuhi journey), jadi v2 tidak
> memindahkan apa pun dari aplikasi lama: tidak ada migrasi data, tidak ada pemakaian ulang
> kode, skema database, atau kontrak API, dan tidak ada kewajiban kompatibilitas dengan
> perilaku lama. Aplikasi lama hanya menjadi referensi tentang apa yang *tidak* boleh
> diulang. (Keputusan pemilik produk, 2026-12-11.)

- Struktur repo: `v2/api` (Go) dan `v2/web` (React). Aplikasi lama (`backend/`, `web/`) tetap
  berjalan sampai v2 menggantikannya; v2 tidak memakai ulang kodenya.
- v2 dibangun **dari tujuan dan journey tiap role**, bukan dari fitur lama. Fitur yang tidak
  melayani journey tidak dibangun di v1 dari v2.
- Database v2: **PostgreSQL 18** (diputuskan 2026-12-11; `uuidv7()` bawaan), terpisah
  (`palemo_v2`), skema dirancang dari nol. Tidak ada migrasi data dari aplikasi lama.
- Aturan dari `specs/05-security-performance-standards.md` tetap berlaku penuh: tenant
  isolation, otorisasi di backend, audit, idempotency, batas input, pagination.
- Integrasi Ecopa (`specs/plans/ecopa-child-app-integration.md`) dirancang sejak fondasi:
  session di server, identitas `sub`, tenant = `organization.id`.

## 2. Keputusan teknis

Dasar: `v2/api/research/go-best-practices.md` (riset 2026-12-11, versi dicek per tanggal itu).
K1–K7 dan K2′ disetujui pemilik produk pada 2026-12-11. K8 dan K9 (keputusan produk) juga
diputuskan 2026-12-11.

| # | Keputusan | Alternatif | Alasan |
|---|---|---|---|
| K1 | HTTP: `net/http` standar (routing pola Go 1.22+), middleware `func(http.Handler) http.Handler`. Wajib: `ReadHeaderTimeout`/`ReadTimeout`/`WriteTimeout`/`IdleTimeout` di-set eksplisit, `http.MaxBytesReader` per route (413), graceful shutdown (`signal.NotifyContext` + `Server.Shutdown`) | chi v5 hanya bila route group dibutuhkan; gin/echo tidak | Cukup untuk REST, tanpa dependensi; nilai nol timeout berarti tanpa batas |
| K2 | DB: `pgx/v5` **≥ v5.12.0** (dua celah keamanan berat diperbaiki di v5.12.0) + `sqlc` v1.31+ (`sql_package: pgx/v5`). `tenant_id` di setiap query ditegakkan aturan `sqlc vet`; FK komposit `(tenant_id, id)` | gorm (spec lama), ent, sqlx | Query terlihat dan bisa direview untuk `tenant_id`, JSONB, `tsvector`; mencegah N+1 tersembunyi |
| K2′ | **Row-Level Security Postgres sebagai lapis kedua isolasi tenant.** Aplikasi konek sebagai role non-owner tanpa `BYPASSRLS`; tabel domain `ENABLE` + `FORCE ROW LEVEL SECURITY`; helper transaksi menjalankan `set_config('app.tenant_id', $1, true)`. Konsekuensi: semua baca/tulis data tenant lewat transaksi; `sessions` dan lookup login dikecualikan; migrasi dijalankan oleh role owner terpisah | hanya filter `tenant_id` di aplikasi | Query yang lupa filter tetap tidak bisa membaca/menulis data tenant lain. Catatan: cek unique/PK/FK melewati RLS, jadi FK komposit tetap diperlukan |
| K3 | Migrasi: `golang-migrate` v4.20+, file `v2/api/db/migrations`. `CREATE INDEX CONCURRENTLY` di file migrasi terpisah; prosedur status dirty didokumentasikan | goose (setara, bila perlu migrasi data di Go). Atlas Community tidak cocok: tanpa `migrate down` dan RLS | Sudah dipakai tim, up/down eksplisit |
| K4 | Session di tabel `sessions` milik sendiri: token acak 32 byte, yang disimpan hanya hash SHA-256; kolom `user_id`, `tenant_id`, `oidc_sid`, index `user_id` dan `oidc_sid`; rotasi token saat login dan saat role berubah. Cookie `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`. CSRF: `http.CrossOriginProtection` (Go 1.25), tanpa token; GET tidak boleh mengubah data. OIDC (fase 8): `coreos/go-oidc` v3.19+ (`VerifyLogout`) + `golang.org/x/oauth2`; **PKCE hanya bila discovery IdP mengiklankannya** (revisi 2026-12-11: standar Ecopa melarang mengarang PKCE; issuer Ecopa `"ecopa"` bukan URL, `aud` = origin aplikasi; detail di `v2/api/ECOPA.md`) | JWT di browser; library `alexedwards/scs` | Back-channel logout Ecopa harus bisa mencabut session per `sid`/`sub` tanpa memindai semua session (scs menyimpan session sebagai blob) |
| K5 | OpenAPI 3.1 ditulis lebih dulu (`v2/api/openapi.yaml`). Generator `oapi-codegen` **≥ v2.8.1** (`std-http-server` + `strict-server`); tes kontrak dengan `kin-openapi/openapi3filter`. Bila dukungan 3.1 bermasalah, spec diturunkan ke 3.0.3 | swaggo dari anotasi, huma, ogen | Kontrak jadi sumber kebenaran untuk web dan connector. v2.8.1 menutup advisory code injection; dukungan 3.1 masih "initial" |
| K6 | Logging `log/slog` JSON; `request_id`, `tenant_id`, `actor_id` ikut di log lewat handler yang membaca context; header sensitif diredaksi. OpenTelemetry (stabil, ada bridge `otelslog`) ditunda sampai ada collector | zerolog, zap | Standar library |
| K7 | Background job: belum ada di fase awal. Saat PDF/webhook keluar dibangun, pakai **River** (Postgres) dengan `InsertTx` di transaksi yang sama dengan perubahan data dan audit. Redis tidak dibutuhkan | asynq (Redis) | Job tidak bisa hilang atau terkirim untuk data yang di-rollback; satu infrastruktur saja |
| K8 | **Disetujui 2026-12-11.** Lingkup v1: lihat §4. Ditunda: automation, SOP engine, marketplace, AI assistant, GitHub, webhook keluar, API client eksternal, simulasi | bawa semua | Tidak ada journey yang membutuhkannya sekarang |
| K9 | **Diputuskan 2026-12-11.** Company → Division (visi, misi) → Objective atau Project → Task (+ checklist). Task lepas (tanpa Objective/Project) diperbolehkan. Tim = kelompok orang di dalam divisi, bukan level pemilik pekerjaan. Milestone dan sub-project tidak ada di v1. Lihat §2b | hierarki lama Company → Division → Team → Project → Task | Mengikuti cara kerja perusahaan: setiap divisi punya visi, misi, dan objective tahunan; pekerjaan di luar rencana ditampung di Project |

Pemutakhiran versi tercatat 2026-12-11: Go go1.27.5, pgx v5.13.0, sqlc v1.31.1, golang-migrate
v4.20.1, oapi-codegen v2.8.1, go-oidc v3.22.0, x/oauth2 v0.38.0, River v0.51.2, golangci-lint
v2.16.0. Cek ulang saat fase 0 dimulai.

`specs/03-tech-stack.md` masih menyebut gin/gorm/asynq dan Laravel; perlu diperbarui sebelum
v2 menjadi aplikasi utama.

## 2a. Standar API (disetujui 2026-12-11)

REST di atas semantik HTTP dengan OpenAPI 3.1 sebagai kontrak. **Tidak memakai amplop
`{data, meta, errors}` dari spec lama.**

| Aspek | Standar | Aturan |
|---|---|---|
| Kontrak | OpenAPI 3.1 | `openapi.yaml` ditulis dulu; setiap operasi punya `operationId` unik dan stabil, skema bernama (`components/schemas`), batas panjang/ukuran/enum dicantumkan |
| Semantik | RFC 9110 | GET tanpa efek samping; PUT/DELETE idempoten; 201 + `Location` untuk create, 204 tanpa body |
| Respons sukses | — | Resource dikirim langsung: `{"id": "…", "name": "…"}` |
| Daftar | Cursor dua arah | `{"items": [...], "next_cursor": "…", "prev_cursor": "…"}` (masing-masing null bila tidak ada halaman berikutnya/sebelumnya; diputuskan 2026-12-11 agar tombol Sebelumnya tetap benar walau halaman dibuka dari link atau di-refresh). Cursor opak (encoded), berisi nilai sort + `id` sebagai tie-breaker; `?cursor=` dipakai untuk kedua arah. `?limit=` default 50, maks 100 (web memakai 10/25/50 sesuai spec 05); `total` hanya untuk tabel yang menampilkan jumlah halaman |
| Error | RFC 9457 Problem Details | `Content-Type: application/problem+json`; field `type`, `title`, `status`, `detail`, plus `code` (stabil, untuk logika client), `request_id`, `errors[{field, code, message}]` dengan `field` sama dengan nama field request |
| Request ID | — | Header `X-Request-Id` di setiap respons; juga di body error |
| Idempotency | IETF draft `Idempotency-Key` | Wajib untuk create dan aksi yang bisa di-retry; dideklarasikan di OpenAPI; scope `(tenant_id, actor_id, key)`; replay → respons tersimpan; payload beda → 422; masih diproses → 409 |
| Konkurensi edit | RFC 9110 `ETag`/`If-Match` | Record yang bisa diedit punya `version`; update dengan versi usang → 412. PATCH/PUT wajib `If-Match` (tidak ada → 428). **Pengecualian (dicatat 2026-12-11, INTEG-7):** di antara DELETE hanya `deleteKnowledge` yang wajib `If-Match`; `deleteObjective`, `deleteKpi`, `deleteProjectTemplate`, `deleteProject`, `deleteTask`, `deleteChecklistItem` dan aksi `submitTask` memakai `IfMatchOptional` (usang → 412, tidak ada → tetap diterima). Mewajibkannya adalah breaking change dan ditunda ke jendela breaking berikutnya; sampai saat itu web client selalu mengirim `If-Match` pada request tersebut |
| Waktu | RFC 3339 | Timestamp UTC `2026-12-11T09:00:00Z`; tanggal `2026-12-11` |
| Rate limit | IETF draft RateLimit headers | `RateLimit`/`RateLimit-Policy`; 429 + `Retry-After` |
| Penamaan | Panduan gaya (Zalando RESTful API Guidelines sebagai acuan) | Path resource jamak, JSON `snake_case`, ID UUID v7 sebagai string |
| Versi | Path | `/api/v1` (milik v2, tidak berhubungan dengan API lama) |
| Auth & CSRF | Cookie session + `http.CrossOriginProtection` | **Tanpa token CSRF**: perlindungan dari `Sec-Fetch-Site`/`Origin` (Go 1.25) + cookie `SameSite=Lax`; mutasi tidak pernah lewat GET. Login SSO: OIDC + PKCE (fase 8) |

### Kebutuhan web client (dari `v2/web/research/react-best-practices.md`)

- `GET /api/v1/me`: user, tenant, role, dan flag izin untuk tampilan saja (otorisasi tetap di
  server).
- `GET /api/v1/me` juga mengembalikan `locale` user (`en` default, `id`); `PATCH /api/v1/me`
  mengubahnya. Pesan error untuk pengguna diterjemahkan di web dari `code`, bukan dari `title`.
- `POST /api/v1/client-errors`: laporan error browser (pesan, stack terpotong, route, `request_id`
  terakhir); dibatasi ukuran dan rate limit, tanpa data pribadi. Pengganti tes di web (lean).
- `POST /api/v1/events`: event journey sederhana (mis. `review_submitted`) untuk build–measure–
  learn; daftar nama event diizinkan (allowlist), dibatasi rate limit.
- Client web digenerate dengan Orval dari `openapi.yaml` (fetch, hook TanStack Query, skema Zod,
  mock). CI API menjalankan generate Orval agar perubahan kontrak yang memecah web langsung
  terlihat.
- Markdown dari user divalidasi di server (ukuran, UTF-8, tanpa NUL) lalu disimpan apa adanya;
  server tidak pernah merendernya atau mengembalikan HTML. Web merender tanpa HTML mentah. Detail:
  `README.md`, bagian "Perilaku kontrak khusus".
- Penyajian SPA dari origin yang sama: `index.html` tanpa cache, aset ber-hash di-cache lama,
  header keamanan (CSP ketat, `frame-ancestors`, `nosniff`, `Referrer-Policy`).
- Catatan: riset React menyarankan token CSRF di header dan 409 untuk semua konflik
  idempotency; keduanya **tidak diikuti** (keputusan 2026-12-11, lihat tabel di atas).

## 2b. Struktur kerja (diputuskan pemilik produk, 2026-12-11; direvisi: Objective → KPI → Task)

```
Company
 └─ Division ── visi (1 teks), misi (daftar; hanya di level divisi; tidak ada visi/misi/objective perusahaan)
     ├─ Team ── kelompok orang di divisi (tanpa pimpinan, bukan pemilik pekerjaan)
     ├─ Objective ── pernyataan tujuan tahunan (tanpa angka sendiri)
     │    └─ KPI ── alat ukur: target, aktual, bobot
     │         └─ Task ── Checklist
     ├─ Project ── pekerjaan tak terduga / di luar rencana, setara dengan Objective
     │    └─ Task ── Checklist
     └─ Task lepas ── tanpa KPI/Project, tetap milik divisi
```

- **Misi** (diputuskan pemilik 2026-12-12): daftar bernomor per divisi (`division_missions`: teks,
  urutan, `archived_at`), tanpa periode; diarsipkan, tidak dihapus, supaya objective lama tetap
  menunjuk misi yang berlaku saat itu. Visi tetap satu teks.
- **Objective**: milik satu divisi; `year`; nama dan deskripsi; `mission_id` **wajib** (direvisi pemilik
  2026-12-12; misi aktif divisi yang sama saat dibuat/diganti; tetap sah bila misinya kemudian
  diarsipkan). Divisi tanpa misi aktif belum bisa membuat objective. Pencapaiannya dihitung dari KPI.
  Pencapaian misi per tahun = rata-rata pencapaian objective tahun itu yang menunjuk misi tersebut.
- **KPI**: milik satu objective; nama, satuan, nilai awal, target, aktual, arah (makin tinggi/rendah
  makin baik). Pencapaian KPI = (aktual − nilai awal) ÷ (target − nilai awal), dibalik bila makin
  rendah makin baik.
- **Project**: milik satu divisi; tanggal mulai dan selesai; selesai bila semua task selesai.
  Bisa dibuat dari template.
- **Task**: selalu punya `division_id`; `kpi_id` dan `project_id` nullable, paling banyak satu
  terisi (`CHECK num_nonnulls(kpi_id, project_id) <= 1`); keduanya kosong = task lepas.
- Tabel terpisah `objectives`, `kpis`, `projects` (menggantikan rancangan `initiatives`):
  objective tidak lagi memegang task langsung, jadi tidak ada lagi alasan menyatukannya dengan
  project.
- Penilaian akhir tahun nanti memakai data ini: pencapaian KPI/objective per divisi dan
  kontribusi tiap orang. Desain penilaiannya belum diputuskan.

### Detail KPI (diputuskan 2026-12-11)
- Q8 KPI dalam satu objective punya **bobot** (total 100%, default dibagi rata); pencapaian
  objective = rata-rata tertimbang pencapaian KPI. API menolak simpan bila total ≠ 100%.
- Q9 Task di objective **harus** di bawah KPI (tidak ada task langsung di bawah objective).
- Q10 Setiap KPI boleh punya satu **PIC** (`pic_id`, opsional, anggota divisi yang sama). PIC
  boleh memperbarui nilai aktual KPI-nya.
- Q11 KPI dibuat dan diubah oleh supervisor divisi, manager, dan admin (mengikuti Q5).
- Q12 Nilai aktual **bisa otomatis dari task**. Setiap KPI punya `actual_source`:
  - `manual` — diisi supervisor/manager/PIC (untuk angka dari luar Palemo);
  - `tasks_done` — jumlah task selesai di KPI itu;
  - `tasks_done_percent` — task selesai ÷ total task di KPI itu × 100.
  Nilai otomatis dihitung saat dibaca (query agregat), tidak disimpan, dan tidak bisa diedit.
  (Jenis sumber otomatis ini usulan; bisa ditambah nanti.)

## 2c. Pengerasan dari riset API (diadopsi koordinator 2026-12-11)

Sumber: `v2/api/research/api-best-practices.md` (analisis celah vs PLAN). Semua usulan P0–P2 di
bagian (a) file itu **diadopsi** dan menjadi bagian PLAN, dengan gelombangnya masing-masing.
Ringkasan yang mengubah keputusan di atas:

- **Visibilitas baca (G2):** staff dan supervisor hanya membaca objective/KPI/project/task divisi
  tempat mereka menjadi anggota/supervisor; manager dan admin membaca semua divisi. Tidak boleh
  baca → 404; boleh baca tapi tidak boleh aksi → 403. List memfilter di SQL dengan predikat yang
  sama. Knowledge tetap memakai aturan berbaginya sendiri.
- **K4 direvisi (G2):** role, status aktif, dan penugasan divisi dibaca dari DB setiap request
  (perubahan berlaku segera); menonaktifkan user mencabut semua session-nya dalam transaksi yang
  sama; idle 60 menit + absolut 12 jam (config); `POST /auth/logout-all`,
  `DELETE /users/{id}/sessions` (admin); pembersihan session/idempotency kedaluwarsa.
- **§2a ditambah (G2):** `Cache-Control: no-store` untuk semua `/api/v1`; tanpa CORS. Header
  rate limit memakai sintaks draft-12 (`RateLimit: default;a=…;w=…`,
  `RateLimit-Policy: default;q=…;w=…`) dan dianggap informatif; kontrak stabilnya `429` +
  `Retry-After`; kebijakan per kelas endpoint; IP klien hanya dari `TRUSTED_PROXY_CIDRS`. ETag hanya
  untuk `If-Match`, tidak ada 304. Cursor memuat hash filter + versi (`400 invalid_cursor`).
- **Idempotency (G2):** key, mutasi, audit, dan respons dalam satu transaksi; tunggu dibatasi
  `lock_timeout` → 409, sehingga key tidak bisa macet "processing".
- **Kontrak user (G2):** `GET /users` khusus admin; `GET /people` (ringkasan) untuk picker.
- **Timeout (G1/G2):** deadline handler 10 s (20 s untuk rute mahal); Postgres `statement_timeout`
  5 s, `lock_timeout` 2 s, `transaction_timeout` 15 s, `idle_in_transaction_session_timeout`, juga
  lewat `ALTER ROLE palemo_app SET …`.
- **Health (G1):** `/livez` (tanpa DB) dan `/readyz` (DB; 503 saat shutdown) menggantikan
  `/health`; jeda drain 5 s sebelum `Shutdown`.
- **Authz (G2):** `Decide(principal, action, resource)` terpusat; setiap route wajib mendeklarasikan
  kebijakannya saat registrasi; RLS hanya untuk tenant; view `security_invoker`.
- **Penjaga lean tambahan (G1/G2):** tes katalog RLS (semua tabel tenant ber-RLS + FORCE), tes
  paritas route ↔ OpenAPI, lint OpenAPI (vacuum/Redocly), `oasdiff breaking`, fuzz decoder + cursor.
- **G3:** PIC hanya mengubah aktual lewat `PUT /kpis/{id}/actual`; objective tahun lalu read-only
  kecuali admin; kunci baris objective saat bobot KPI berubah; tabel transisi state task; aturan
  migrasi aman (expand/contract, `lock_timeout`, `NOT VALID`+`VALIDATE`); KPI otomatis dihitung
  satu query agregat per halaman.
- **G4/G5:** eligibility reviewer dihitung ulang saat keputusan; dashboard dengan rate limit kelas
  mahal + `SET LOCAL statement_timeout`; klien Ecopa dengan timeout dan batas ukuran respons.
- **Audit:** before/after hanya field bisnis yang berubah, tanpa email/nama. Retensi mengikuti
  standar Ecopa (per organisasi, default 365 hari, 30–3650). `audit_events` **tidak dipartisi** di
  v1: retensi berbeda per tenant tidak cocok dengan drop partisi bulanan; pakai index
  `(tenant_id, created_at)` dan penghapusan bertahap.
- **Pra-produksi (setelah G5, belum dijadwalkan):** backup PITR + uji restore, SLO awal, tabel
  retensi data, runbook insiden UU PDP (3×24 jam), ekspor/anonimisasi data subjek.

## 3. Journey yang menjadi acceptance criteria

Tujuan per role masih **draf** (lihat percakapan 2026-12-11) dan perlu dikonfirmasi pemilik
produk. Endpoint di bawah diturunkan dari journey, bukan dari aplikasi lama.

### Staff — menyelesaikan pekerjaan tepat waktu dan lolos review pertama
- J-S1 Melihat pekerjaan hari ini, dari KPI, Project, maupun task lepas: `GET /me/tasks?due=today|overdue|week` (urut prioritas/tenggat).
- J-S2 Membuka task beserta checklist, standar/knowledge terkait, dan riwayat review: `GET /tasks/{id}`.
- J-S3 Mencatat waktu: `POST /time-entries/start`, `POST /time-entries/stop`, `GET /me/time-entries/active`.
- J-S4 Mencentang checklist: `PATCH /tasks/{id}/checklist/{item_id}`.
- J-S5 Mengajukan review: `POST /tasks/{id}/submit` → status `review`, review `pending` untuk reviewer.
- J-S6 Melihat alasan revisi: termasuk di `GET /tasks/{id}` (riwayat review tidak pernah ditimpa).

### Supervisor — objective divisi tercapai, hasil kerja divisi memenuhi standar
- J-V0 Awal tahun: mengisi visi dan misi divisi, objective tahunan, dan KPI-nya:
  `PATCH /divisions/{id}`, `POST /objectives`, `POST /objectives/{id}/kpis`.
- J-V0b Memperbarui nilai aktual KPI dan melihat pencapaian: `PATCH /kpis/{id}`,
  `GET /objectives?division_id=&year=` (termasuk KPI dan pencapaian).
- J-V1 Antrean review dengan konteks (nama task, KPI/project, assignee, lama menunggu): `GET /me/reviews?status=pending`.
- J-V2 Memutuskan review: `POST /reviews/{id}/decision` `{approve|request_revision|reject, notes}`.
  Hanya reviewer yang berhak; tidak boleh mereview pekerjaannya sendiri; `notes` wajib untuk revisi/tolak.
- J-V3 Beban kerja divisi per minggu: `GET /dashboard/workload?division_id=&week=` (task selesai, terbuka, terlambat per orang).
- J-V4 KPI, objective, dan project berisiko di divisinya: `GET /objectives?risk=…`, `GET /projects?risk=at_risk|late`.
- J-V5 Menetapkan anggota dan reviewer: `PUT /objectives/{id}/people`, `PUT /projects/{id}/people`.

### Manager (global) — semua divisi berjalan sesuai rencana
- J-M1 Ringkasan semua divisi: pencapaian objective/KPI, yang berisiko, project berisiko:
  `GET /dashboard/overview?year=`.
- J-M2 Membuat project dari template dengan tanggal yang benar: `POST /projects` `{template_id, start_date, finish_date, ...}`; tanggal task digeser relatif terhadap `start_date`.
- J-M3 Mereview task milik supervisor lewat antrean bersama semua manager: `GET /me/reviews?status=pending`.
- J-M4 Rata-rata durasi per tipe project: `GET /dashboard/durations?project_type=&from=&to=`.

### Admin — struktur organisasi benar dan aman
- J-A1 Divisi, tim, anggota, supervisor divisi: `GET/POST/PATCH /divisions`, `/teams`, `PUT /teams/{id}/members`, `PUT /divisions/{id}/supervisors`.
- J-A2 User dan role: `GET/POST/PATCH /users` (role: admin, manager, supervisor, staff).
- J-A3 Jejak perubahan: `GET /audit?entity_type=&entity_id=&actor_id=&from=&to=` (cursor pagination).
- J-A4 Laporan bulanan PDF: ditunda ke fase 9 (butuh K7).

### Role v1 (diputuskan 2026-12-11)
Empat role tetap: `admin`, `manager`, `supervisor`, `staff`. Tidak ada role baru di v1. Urutan
pembangunan mengikuti alur kerja: Admin → Supervisor (objective, KPI) → Staff → review. `platform_admin`
(pengaturan instalasi, bukan data tenant) baru ditambahkan di fase 8 (Ecopa).

### Pertanyaan terbuka dari journey (harus dijawab sebelum fase terkait)
- Q3 **Diputuskan 2026-12-11: satu aturan bawaan, sisanya angka apa adanya.** Tidak ada ambang
  yang bisa diatur di v1. Aturan "berisiko" untuk KPI, Objective, dan Project:
  - progres (%) < waktu berjalan (%) − 10 poin → `at_risk`; lewat tanggal selesai/akhir tahun
    dan belum tercapai → `late`; selain itu `on_track`.
  - KPI: progres = pencapaian KPI (§2b); waktu berjalan = hari ke-n ÷ jumlah hari di tahun
    objective. Objective: progres = gabungan pencapaian KPI-nya (Q8), waktu berjalan sama.
  - Project: progres = task selesai ÷ total task; waktu berjalan = (hari ini − mulai) ÷
    (selesai − mulai).
  - Toleransi 10 poin adalah usulan awal, bukan dari data; dievaluasi setelah data terkumpul.
  - Antrean review dan beban kerja tim hanya menampilkan angka (lama menunggu, jumlah task per
    orang), tanpa tanda merah.

### Supervisor, manager, review, dan dashboard (diputuskan 2026-12-11, direvisi hari yang sama)
- Q1 **Supervisor ditugaskan ke divisi** (pimpinan divisi), lewat `division_supervisors`
  (`division_id`, `user_id`; user ber-role `supervisor`, tenant sama). Seorang supervisor bisa
  memegang beberapa divisi; satu divisi boleh punya lebih dari satu supervisor. Tim hanya
  kelompok orang, tanpa pimpinan. "Supervisor divisi X" = ada baris penugasan.
- Q7 **Manager berlaku global**: role `manager` berhak atas semua divisi di tenant tanpa
  penugasan. (Menggantikan rancangan `division_managers`.)
- Q4 **Review per task.** `reviews` hanya untuk task; Objective/KPI/Project tidak punya review
  sendiri. **Setiap task wajib direview**, termasuk task lepas: task berpindah `done` hanya lewat
  review approved. Penentuan reviewer:
  1. reviewer yang ditetapkan di task itu sendiri (`task_reviewers`, paling banyak 5, diisi lewat
     `reviewer_ids`; diputuskan 2026-12-15);
  2. reviewer yang ditetapkan di Objective/Project (lewat `objective_people` / `project_people`);
  3. supervisor divisi task (antrean bersama bila lebih dari satu supervisor);
  4. bila PIC utama seorang supervisor: **antrean bersama semua manager** — siapa pun yang
     memutuskan lebih dulu;
  5. bila PIC utama seorang manager: admin.
  Semua PIC task dan pengaju selalu dilewati (self-review dilarang). Pool yang kosong setelah
  pengecualian turun ke level berikutnya. Logika ini ada di paket `internal/reviewroute`
  (`Load`, `Compute`, `Reroute`) dan dipakai bersama oleh pengajuan review dan detail task.
  - Pool `task_reviewers` diperiksa langsung terhadap tabel `task_reviewers` saat memutuskan,
    tidak lewat snapshot `review_reviewers`. Di API, pool ini tampil sebagai `reviewer_scope`
    `assigned_reviewers` dengan daftar `reviewers` dari task, sehingga enum kontrak tidak berubah.
  - Bila reviewer task atau PIC berubah saat review masih `pending`, `reroute` menghitung ulang
    pool review itu (audit `review.reroute` dengan before/after `reviewer_pool`). Trigger
    `reviews_guard_update` hanya mengizinkan perubahan `reviewer_pool` selama status tetap
    `pending`. Keputusan review membaca ulang review setelah task dikunci, sehingga kelayakan
    reviewer selalu dihitung dari reviewer yang berlaku saat keputusan dibuat.
  - Detail task menampilkan reviewer efektif (`reviewers`) dan sumbernya (`reviewer_source`:
    `task`, `project`, `objective`, `division_supervisors`, `managers`, atau `admins`).
  - Reviewer task diatur oleh supervisor divisi, manager, admin, atau pembuat task, tetapi tidak
    oleh PIC task itu (`ActionTaskSetReviewers`). Override yang berisi PIC ditolak dengan
    `422 reviewer_is_pic`; orang di luar `ProjectAssignableUsers` ditolak dengan
    `422 reviewer_not_allowed`.
- Q2 **Dashboard ringkasan**: manager melihat semua divisi; supervisor melihat divisi yang ia
  pegang; admin melihat semua. Tidak ada role executive.

### Hak akses struktur kerja (diputuskan 2026-12-11, direvisi hari yang sama)
- Q5 Objective dan KPI divisi dibuat dan diubah oleh **supervisor divisi itu**, **manager**
  (semua divisi), dan admin. Staff hanya membaca.
- Q6 Project dan task lepas boleh dibuat oleh **semua anggota divisi**. Direvisi 2026-12-13: admin
  tidak membuat project (lihat di bawah).
- Pemilih target berbagi knowledge (`listShareTargets`, `ActionShareTargetList`) sengaja berlaku
  untuk seluruh tenant dan tidak dibatasi visibilitas divisi: pemilih berbagi harus menawarkan
  divisi dan tim di luar divisi pemanggil. Respons hanya berisi jenis, id, nama, dan `division_id`
  untuk tim. Divisi arsip dan tim di divisi arsip tidak ditampilkan.
- Reviewer dan member objective harus orang yang bisa ditugaskan ke divisi objective itu: admin
  atau manager aktif, anggota tim divisi itu, atau supervisor divisi itu
  (`ProjectAssignableUsers`). Reviewer memutuskan review task di KPI objective tersebut. Orang lain
  ditolak dengan `422 not_allowed` pada `people[i].user_id`.

### Keputusan pemilik 2026-12-13
- Admin mengelola organisasi, tetapi tidak membuat project, juga saat admin itu anggota divisi
  (`ActionProjectCreate`).
- Membuka kembali project yang sudah selesai hanya untuk admin dan manager
  (`ActionProjectReopen`), karena `completed_at` menjadi dasar dashboard durasi.
- PIC KPI boleh menautkan knowledge ke KPI-nya sendiri di tahun mana pun
  (`ActionKpiLinkKnowledge`).
- Assignee task boleh menautkan knowledge di semua status task (`ActionTaskLinkKnowledge`).

### Keputusan pemilik 2026-12-15: banyak PIC dan reviewer task
- Task, KPI, dan project boleh punya beberapa PIC. Selalu ada tepat satu **PIC utama** bila ada
  PIC; PIC lain adalah PIC pendukung. Istilah "assignee" di UI task diganti "PIC".
- **Task**: tabel `task_assignees` (paling banyak 10 per task). `tasks.assignee_id` tetap ada dan
  selalu sama dengan PIC utama; trigger `task_assignees_sync_primary` menjaga keduanya tetap
  sinkron. API menambah `assignees[]` di respons dan `assignee_ids` di create/update; `assignee`
  dan `assignee_id` tetap berarti PIC utama (deprecated). Bila keduanya dikirim, `assignee_id`
  harus sama dengan entri pertama (`422 assignee_conflict`).
- Aturan yang berlaku untuk **setiap PIC**: My work (task tampil sekali per orang), filter
  `assignee_id`, Workload, hitungan terlambat, hak mengubah status dan checklist, timer, dan hak
  mengajukan review. Menghapus PIC menghentikan timer aktif PIC itu pada task tersebut.
- **KPI**: tabel `kpi_pics` dengan pola yang sama; `kpis.pic_id` tetap berarti PIC utama.
  Setiap PIC boleh mengisi realisasi. Kolom PIC di impor Excel menerima beberapa email atau nama
  yang dipisah koma atau titik koma, dan tetap menerima satu nilai.
- **Project**: anggota `project_people` ber-role `member` bisa ditandai `is_pic`. Project dan
  detail project menampilkan `pics`.
- **Reviewer task**: lihat Q4 langkah 1.

## 4. Struktur kode

```
v2/api/
  cmd/api/main.go            composition root: config, db pool, router, server
  internal/
    platform/                config, db (pgx pool, tx helper yang men-set app.tenant_id), httpx (problem+json,
                             cursor pagination, error mapping, decode json/v2 + validasi), middleware (request_id, recover,
                             logging, session, CrossOriginProtection, rate limit, body limit)
    auth/                    sessions, dev login, (nanti) Ecopa OIDC
    authz/                   aturan otorisasi per aksi, fungsi murni + tes tabel
    audit/                   Record(ctx, tx, event) — dipanggil service di dalam transaksi
    idempotency/             middleware + tabel idempotency_keys (scope tenant + actor + route)
    org/  users/  objectives/  projects/  tasks/  reviews/  timetracking/  dashboard/  knowledge/  templates/
  db/migrations/             golang-migrate up/down
  db/queries/                SQL untuk sqlc, setiap query menerima tenant_id
  openapi.yaml
```

Aturan lapisan: handler (decode, validasi, panggil service, tulis respons) → service (otorisasi,
transaksi, audit, aturan bisnis) → query sqlc. `tenant_id` dan `actor_id` hanya dari session.

Pemetaan error (dikirim sebagai RFC 9457, lihat §2a): error domain (`ErrNotFound`, `ErrForbidden`, `ErrConflict`, error validasi)
dibungkus dan diperiksa dengan `errors.Is/As` di satu tempat. Tidak ditemukan **atau lintas
tenant** → 404, terlarang → 403, validasi → 422 dengan `errors[].field`, body terlalu besar → 413,
konflik state/unique → 409, versi usang → 412, lainnya → 500 tanpa detail internal.

Input: JSON didecode dengan `encoding/json/v2` (`RejectUnknownMembers(true)`) di balik
`MaxBytesReader`; validasi ditulis tangan per request (tanpa go-playground/validator).

## 5. Model data awal

`tenants` (+ `ecopa_organization_id` nullable unik), `users` (+ `ecopa_sub` nullable unik,
`role`), `divisions` (+ `vision`, `mission`), `division_supervisors`, `teams` (`division_id`),
`team_members`, `objectives` (`division_id`, `year`, `name`, `description`, `created_by`,
`deleted_at`), `kpis` (`objective_id`, `name`, `unit`, `baseline`, `target`, `actual_source`,
`actual` (hanya untuk manual), `direction`, `weight`, `pic_id` nullable), `projects` (`division_id`, `name`, `type`, `status`,
`start_date`, `finish_date`, `template_id`, `source`, `source_ref`, `created_by`, `deleted_at`),
`objective_people` dan `project_people` (member/reviewer, + `is_pic` untuk member), `tasks`
(`division_id`, `kpi_id` nullable, `project_id` nullable, paling banyak satu; `assignee_id` =
PIC utama, `status`, `due_date`, `position`, `completed_at`, `deleted_at`), `task_assignees` dan
`kpi_pics` (`is_primary`, `position`; satu PIC utama per record lewat unique partial index),
`task_reviewers` (override reviewer per task), `checklist_items`,
`reviews` (per task, append-only per pengajuan), `time_entries` (+ `auto_closed`; unique partial index
satu entry aktif per user), `project_templates` (`structure_json` dengan offset hari),
`knowledge_items` (satu tabel, `kind`, `tsvector`), `audit_events` (append-only),
`idempotency_keys`, `sessions`.

Semua tabel domain: UUID v7 (`uuidv7()` Postgres 18 atau `uuid.NewV7()` stdlib), `tenant_id`, policy RLS, FK komposit `(tenant_id, id)` agar relasi lintas
tenant ditolak di level DB, index untuk filter tenant + status/tanggal.

## 6. Fase

| Fase | Isi | Selesai bila |
|---|---|---|
| 0. Kerangka | go module (`go 1.27`, toolchain go1.27.5), tool dipin dengan direktif `tool` (sqlc, oapi-codegen, migrate, staticcheck, govulncheck), golangci-lint v2 sebagai binary; config, slog, `X-Request-Id`, error problem+json, `/health`; docker compose Postgres 18 `palemo_v2` dengan role owner (migrasi) dan role aplikasi (non-owner, tanpa `BYPASSRLS`); harness tes keamanan dengan DB template per paket; CI lokal (`gofmt -l`, `go vet`, staticcheck, `govulncheck`, `sqlc vet`, `sqlc diff`, `go test -race`). Verifikasi dulu: pgx/sqlc dengan `uuid.UUID` stdlib, strict-server menolak field asing, aturan `sqlc vet` tenant | Tes keamanan hijau, health 200, semua cek CI lulus |
| 1. Fondasi | tenants, users, org dengan RLS; sessions + `CrossOriginProtection` + dev login (hanya env dev); `authz`; audit; idempotency; rate limit login | Tes: cross-tenant 404 (juga lewat query tanpa filter → RLS menolak), role terlarang 403, replay idempotency, audit tercatat; ukur overhead RLS |
| 1b. Sesi web | `GET /me`, penyajian SPA dengan header keamanan | Web bisa login dev dan membaca sesi |
| 2. Objective, KPI, project & task | J-V0, J-V0b, J-V5, J-M2, J-S1, J-S2, J-S4; supervisor divisi; visi/misi; task lepas; template dengan offset tanggal | Supervisor mengisi objective dan KPI, project dibuat dari template, Staff melihat semua tugasnya, end-to-end lewat API |
| 3. Review gate | J-S5, J-S6, J-V1, J-V2, J-M3; penentuan reviewer Q4 termasuk antrean bersama manager | Self-review ditolak, reviewer lain ditolak, riwayat tidak ditimpa |
| 4. Time tracking | J-S3, auto-stop 12 jam, satu timer aktif (dijaga unique partial index) | Durasi dihitung server; dicek manual |
| 5. Dashboard | J-V3, J-V4, J-M1, J-M4, pencapaian KPI/objective per divisi — query agregat, tanpa angka hardcode | Angka cocok dengan data mentah (dicek manual) |
| 6. Knowledge | daftar, baca, tulis, cari (`tsvector`), akses per divisi/tim, validasi Markdown (render aman di web) | Knowledge yang tidak dibagikan tidak terbaca |
| 7. Audit view | J-A3 | Cursor pagination, filter, tanpa data sensitif |
| 8. Ecopa | Fase 1–8 dari `specs/plans/ecopa-child-app-integration.md` di atas fondasi v2 | Kontrak #01–#09 sesuai standar terbaru (cek ulang dulu) |
| 9. Ditunda | PDF bulanan, webhook keluar, API client eksternal, automation | Diputuskan setelah v2 dipakai |

`v2/web` mulai setelah fase 2 agar ada API nyata untuk journey pertama.

## 7. Strategi tes — lean: hanya tes keamanan inti (diputuskan 2026-12-11)

Proyek bergerak dengan pendekatan lean startup. API **hanya** punya tes keamanan inti; tidak ada
tes fitur, tes kontrak, atau tes journey. Fitur dicek dengan memakai aplikasinya (preview per
branch) dan dipantau di produksi.

Tes keamanan inti (wajib, dijalankan dengan Postgres nyata sebagai role aplikasi agar RLS ikut
teruji):
- **Isolasi tenant**: setiap resource tenant — baca/ubah/hapus milik tenant lain → 404; query
  tanpa filter `tenant_id` tetap ditolak RLS.
- **Otorisasi**: role/kepemilikan yang tidak berhak → 403 (termasuk self-review, reviewer yang
  bukan berhak, objective/KPI oleh staff atau oleh supervisor divisi lain).
- **Idempotency** (draft IETF-09): replay → respons tersimpan; payload beda → 422; masih
  diproses → 409. Scope `(tenant_id, actor_id, key)`.
- **Session**: tanpa session → 401; session dicabut → 401; permintaan lintas origin ditolak.

Penjaga otomatis tanpa menulis tes: `go vet`, staticcheck/golangci-lint, `govulncheck`,
`sqlc vet` (aturan tenant), `sqlc diff`, generate Orval terhadap `openapi.yaml`, build.
Tes keamanan ini memenuhi syarat AGENTS.md/spec 05 (kasus lintas tenant, role terlarang).

## 8. Risiko

- Tujuan per role masih draf dan perlu dikonfirmasi pengguna nyata.
- Penilaian akhir tahun (KPI/objective) belum didesain; struktur §2b disiapkan agar datanya tersedia.
- Dua aplikasi berjalan berdampingan sementara; `AGENTS.md` dan spec masih menyebut Laravel dan
  perlu diperbarui saat v2 menjadi aplikasi utama.
- Standar Ecopa bisa berubah; cek ulang sumber kanonik sebelum fase 8.
- Belum terverifikasi riset: kompatibilitas pgx/sqlc dengan `uuid.UUID` stdlib, penolakan field
  asing di strict-server oapi-codegen, efektivitas aturan `sqlc vet`, overhead RLS. Semuanya
  diuji di fase 0–1 sebelum dipakai luas.
- River masih v0.x; sebagian fitur ada di versi Pro berbayar.

## 9. Protokol konkurensi dan urutan lock

Setiap penulisan yang menyentuh lebih dari satu baris mengambil lock dalam urutan tetap, lalu
membaca ulang dan memeriksa ulang aturan pada baris yang sudah dikunci. Urutan tetap mencegah
deadlock; pemeriksaan ulang mencegah keputusan berdasarkan data yang sudah berubah.

### Objective dan KPI

- `CreateKPI`, `DeleteKPI`, dan `SetWeights` mengunci objective lebih dulu (`LockObjective`,
  `FOR UPDATE`), lalu mengotorisasi ulang terhadap baris objective yang terkunci (tahun dan divisi).
  `DeleteKPI` kemudian mengunci KPI (`LockKpi`, `FOR UPDATE`). Lock ini berbenturan dengan
  `KEY SHARE` dari FK saat task baru disisipkan ke KPI yang sama.
- `UpdateKPI` mengunci objective hanya bila KPI berpindah antara scored dan monitoring, karena
  perpindahan itu membagi ulang bobot. Selain itu cukup `ShareObjectiveYear` (`FOR SHARE`). Baris KPI
  dikunci oleh `UpdateKpi` yang memeriksa versi, dan tahun objective diperiksa ulang. Divisi tidak
  perlu diperiksa ulang, karena `UpdateObjective` tidak bisa mengubah `division_id`.
- Tahun objective tidak bisa diubah setelah salah satu KPI-nya punya check-in
  (`409 kpi_has_checkins`). `UpdateObjective` mengambil `LockObjective` lalu memeriksa
  `ObjectiveHasCheckins`. Penulisan check-in mengambil `ShareObjectiveYear` (`FOR SHARE`) sebelum
  `LockKpiForCheckin`, sehingga kedua penulisan itu berurutan.
- `objectives.UpsertKpiCheckinsLockedTx` dan `ResplitWeightsTx` tidak mengotorisasi. Pemanggilnya,
  yaitu impor KPI setelah pemeriksaan tingkat divisi, wajib mengotorisasi dan memegang objective
  dengan `FOR UPDATE` (`ImportLockObjectives`). Endpoint check-in memakai `Service.UpsertCheckin`,
  yang mengotorisasi lewat closure pada baris KPI yang terkunci.
- Penulisan objective membaca misinya dengan `ShareMission` (`FOR SHARE`), sehingga penggantian
  daftar misi (`LockActiveMissions`, `FOR UPDATE`) tidak bisa mengarsipkan misi itu sebelum
  penulisan objective commit.

### Task, project, dan review

- Menambah task mengambil `FOR SHARE` pada KPI induk (`TaskKpiParent`) dan project induk
  (`TaskProjectParent`), sehingga induk tidak bisa dihapus atau diselesaikan selama task
  ditambahkan.
- Mengubah task, mengajukan task, mengubah checklist, serta mengajukan dan memutuskan review
  memegang `FOR SHARE` pada project, sehingga pemeriksaan "project masih terbuka" atomik terhadap
  penutupan project.
- Keanggotaan PIC di divisi tidak dikunci (`TaskUsersInDivision`), karena mengeluarkan orang
  dari divisi tidak melepas task yang sudah ditugaskan kepadanya.
- Mengubah PIC atau reviewer task berjalan di bawah lock task (`FOR UPDATE`). Bila task sedang
  `review`, review `pending`-nya dikunci (`PendingReviewForTask`, `FOR UPDATE`) sebelum pool
  dihitung ulang.
- Keputusan review mengunci task lebih dulu (`ReviewLockTask`, `FOR UPDATE OF t`), lalu review
  (`LockReview`, `FOR UPDATE`). Pemutus membaca ulang status review setelah lock, sehingga
  keputusan pertama yang menang dan keputusan berikutnya ditolak.

### Timer

- `StartTimer` mengambil `FOR SHARE` pada task (`TimeTaskForStart`), lalu pada project
  (`TimeLockProjectForStart`), menjalankan auto-close, dan baru menyisipkan entri.
- Menutup project mengambil `LockProject` (`FOR UPDATE`) lalu menghentikan timer project itu
  (`timetracking.StopProjectTimers`, `TimeStopForProject`) tanpa mengunci baris task. Urutan task
  lalu project di sisi start tidak bisa deadlock dengan sisi close. Start yang berjalan bersamaan
  melihat status project yang sudah ditutup, atau timer-nya dihentikan oleh penutupan itu.
- `StopTimer` menjalankan auto-close 12 jam yang lazy lebih dulu di transaksi yang sama, dan
  memanggil `TimeStop` hanya bila tidak ada yang ditutup otomatis. `GREATEST` menjaga
  `ended_at > started_at`.
- Auto-close lazy hanya berjalan untuk pemilik timer. User yang dinonaktifkan tidak bisa lagi
  menghentikan timer-nya sendiri, jadi penonaktifan (oleh admin atau Ecopa) memanggil
  `timetracking.StopUserTimer` sebagai aksi sistem.

### User dan admin

- Invarian: tenant selalu punya admin aktif. Setiap penurunan role atau penonaktifan admin lebih
  dulu mengunci baris admin aktif tenant itu dalam urutan id (`LockActiveAdmins`,
  `FOR NO KEY UPDATE`), lalu membaca ulang target dan memeriksa bahwa admin aktif lain masih ada.
  Urutan id mencegah deadlock, dan `FOR NO KEY UPDATE` tidak memblokir sisipan FK. Webhook Ecopa
  `app.admin_bootstrap` memakai urutan yang sama (lihat `ECOPA.md` §20).
- `UpdateUser` tidak pernah menulis `users.ecopa_sub`. Menulis kolom unique key, walaupun dengan
  nilai yang sama, mengambil row lock berkekuatan key yang memblokir sisipan `KEY SHARE` dari FK
  (mis. `audit_events.actor`) dan bisa membuat dua admin yang saling mengubah menjadi deadlock.
  Penautan dilakukan `UpdateUserEcopaLink` terpisah di transaksi yang sama, tanpa menaikkan versi
  lagi. Menautkan ke subject lain mengembalikan status identitas dan akses Ecopa ke `active`,
  mengosongkan waktu event Ecopa, dan menurunkan `platform_admin`.
- Menonaktifkan user menghentikan timer-nya dan mengeluarkannya dari setiap tim (juga dari
  penugasan supervisor), sehingga daftar anggota tidak pernah menampilkannya dan mengirim ulang
  himpunan anggota yang sedang tampil tetap sah.
- Penonaktifan, perubahan role, dan perubahan tautan Ecopa mencabut semua sesi user itu di
  transaksi yang sama.

### Divisi, keanggotaan, dan tautan knowledge

- Guard arsip divisi mengambil `FOR KEY SHARE` pada divisi yang ditulis (`GuardDivisions`),
  sehingga hanya berbenturan dengan `FOR UPDATE` milik arsip dan pembatalan arsip (`LockDivision`).
- Sisipan supervisor, anggota tim, dan orang objective mengambil `FOR SHARE` pada baris user,
  sehingga berurutan dengan perubahan role dan penonaktifan.
- Target tautan knowledge dikunci dengan `FOR NO KEY UPDATE` (`KnowledgeLinkLock*`) sebelum batas
  jumlah tautan per target diperiksa.

### Idempotency

1. **Klaim**: `ClaimIdempotencyKey` hanya berhasil untuk key baru atau kedaluwarsa (1 baris).
2. Bila klaim tidak menghasilkan baris, key dikunci (`LockIdempotencyKey`, `FOR UPDATE`). Menunggu
   dibatasi `lock_timeout`; lock timeout di langkah 1 atau 2 menghasilkan
   `409 idempotency_in_progress`.
3. Method, pola route, atau fingerprint yang berbeda menghasilkan `422 idempotency_key_reused`. Key
   yang sudah selesai mengirim ulang respons tersimpan; key yang masih diproses menghasilkan `409`.
4. `CompleteIdempotencyKey` berjalan sebelum commit di transaksi yang sama. Respons `4xx` dan `5xx`
   di-rollback.

Fingerprint adalah SHA-256 dari method, pola route (`r.Pattern`), path ter-escape, dan JSON
deterministik dari request yang sudah di-decode (parameter path, header seperti `If-Match`, dan
body), ditambah SHA-256 body mentah untuk body non-JSON.

### Sesi

- Query `sessions` tidak menggabung `users`, karena `users` ber-RLS dan tenant belum diketahui saat
  lookup sesi.
- Setelah lookup, principal dimuat sebagai satu batch pgx yang di-pipeline: `set_config` tenant
  lokal transaksi, query principal, dan sentuhan idle. Postgres menjalankan semua statement sebelum
  satu `Sync` dalam satu transaksi implisit, sehingga `app.tenant_id` tetap lokal transaksi seperti
  di `db.InTenantTx` dan tidak bocor ke peminjam koneksi berikutnya.
- Baris user yang tidak ada, dinonaktifkan, berstatus identitas atau akses Ecopa tidak aktif, atau
  ber-role tidak sah menghasilkan `401`.
- Batas idle bergeser saat disentuh (paling sering sekali per menit) tetapi tidak pernah melewati
  batas absolut (default 60 menit idle dan 12 jam absolut).

## 10. Aturan domain yang terkait implementasi

- **Jendela check-in KPI** (`kpiperiod`): periode jatuh tempo selama 7 hari terakhir periode
  (`DueWindowDays`) dan 6 hari setelah periode berakhir. Periode terlambat mulai hari ke-7 setelah
  akhir periode (`OverdueAfterDays`). Penanda terlambat berhenti 31 hari setelah 31 Desember tahun
  objective (`OverdueGraceDays`). `MissingCount` tetap menghitung periode selesai tanpa check-in
  sejak `TrackedFrom`, yaitu awal periode tempat KPI dibuat.
- **Tanggal kalender** di `kpiperiod` adalah `time.Time` pukul 00:00 UTC. "Hari ini" adalah tanggal
  di zona waktu organisasi (`kpiperiod.Today`).
- **Cermin SQL**: aturan progres dan periode punya pasangan fungsi SQL. Ubah keduanya bersamaan;
  lihat `db/README.md`, bagian "Fungsi SQL cermin aturan Go".
- **Keterbacaan knowledge di tautan**: `knowledgelinks` tidak boleh mengimpor `internal/knowledge`
  (import cycle). Paket ini menilai keterbacaan knowledge di SQL (`knowledge_links.sql`) dengan
  aturan yang sama dengan `GET /knowledge/{id}` (`knowledge.ReadResource`,
  `ActionKnowledgeRead`). `TestKnowledgeLinkReadParity` menjaga kesamaannya. Penulisan tautan
  diotorisasi dengan aksi tulis target (`ActionObjectiveWrite`, `ActionKpiLinkKnowledge`,
  `ActionProjectWrite`, `ActionTaskLinkKnowledge`), memeriksa batas per target di bawah row lock,
  dan hanya mengaudit id.
- **Pekerjaan terbuka** (D-21): task berstatus `todo`, `in_progress`, `review`, atau `revision` yang
  tidak berada di project berstatus selain `active`. Aturan ini dipakai `GET /me/tasks`,
  `GET /tasks?overdue=true|open=true`, `DashboardOverdueTasks`, dan `DashboardWorkload`. Task tetap
  disimpan dengan statusnya, sehingga membuka kembali project mengembalikannya ke daftar terbuka.
  `GET /me/tasks?state=closed` memuat task `done` dan `rejected` milik pemanggil, urut `updated_at`
  terbaru (D-23, indeks `tasks_assignee_closed_idx`).
- **Aktivitas user di audit** (D-24): `GET /audit?user_id=` (admin) memuat event dengan entitas user
  itu atau aktor user itu, tenant-scoped, tanpa menambah nama atau email ke item audit.
- **Draf knowledge dan sesi editor** (migrasi `000039`): knowledge berstatus `draft` hanya terbaca
  oleh pembuatnya. RLS tetap hanya tenant, jadi aturan ini ditegakkan di authz Go
  (`knowledge.PrivateDraft`) dan di setiap query baca, termasuk `knowledge_links.sql`, dengan
  `NOT (status = 'draft' AND author_id <> user)`. Simpan otomatis menulis working copy
  (`PUT …/document` tanpa versi baru, objek `tenants/<t>/knowledge/<item>/working/<id>`). Versi
  dibuat saat `POST /knowledge/{id}/close`, setelah 30 menit tanpa aktivitas, atau lewat
  `POST /knowledge/{id}/document/versions` (versi bernama, idempotent). `close` menghapus draf
  kosong milik pemanggil. Knowledge tidak punya arsip; penghapusan memakai `DELETE` dengan
  `If-Match`.
- **Komentar dokumen knowledge** (migrasi `000041`, 2026-12-15): komentar Wordcraft/Word tetap
  disimpan di DOCX. Saat dokumen disimpan, `docx.Inspect` mengekstrak `word/comments.xml` dan
  `word/commentsExtended.xml` (status selesai dan induk balasan) serta teks anchor dari
  `commentRangeStart`/`commentRangeEnd`. Batas: 500 komentar, teks 500 karakter, penulis 100,
  anchor 160. XML rusak menghasilkan daftar kosong dan tidak menolak penyimpanan. Ringkasan JSON
  disimpan di versi dan working copy (`comments`, `open_comment_count`) dan ikut tersalin saat
  promosi, versi bernama, dan restore. `knowledge_items.open_comment_count` didenormalisasi dari
  konten yang ditampilkan (working copy, bila tidak ada versi terkini) dan diperbarui di
  `SetKnowledgeDocumentText`, sehingga daftar tidak butuh join tambahan. `GET /knowledge?has_open_comments=true`
  memfilter di setiap cabang query daftar, dan `GET /knowledge/{id}/comments` membaca komentar
  dengan aturan baca yang sama dengan `GET /knowledge/{id}` (draf hanya untuk pembuatnya). Kursor
  terikat ke id konten, jadi kursor dari konten yang sudah disimpan ulang ditolak. Dokumen yang
  disimpan sebelum migrasi tercatat 0 komentar sampai disimpan ulang. Palemo belum punya sistem
  notifikasi, jadi komentar baru tidak memicu notifikasi.
- **Tipe entitas audit**: event knowledge dicatat dengan tipe entitas `knowledge` sebelum
  2026-12-11 dan `knowledge_item` sesudahnya. Baris audit bersifat append-only, jadi `auditview`
  memetakan baris lama ke nilai enum baru (`preEnumEntityTypesOfAppendOnlyRows`).

## 11. Batas impor dan dokumen knowledge

Angka batasnya ada di `README.md`, bagian "Batas unggah dan unduh". Bagian ini mencatat alasannya.

- **Impor KPI**: workbook di-parse oleh `kpiimport.Preparse` sebelum transaksi idempotency dibuka,
  sehingga tidak ada koneksi pool yang dipegang selama parsing. Parser adalah pembaca XML streaming:
  formula tidak dievaluasi (nilai cache dipakai), makro dan bagian lain diabaikan, sel di kanan
  kolom 40 tidak pernah dimuat, dan total byte sel yang disimpan dibatasi (`maxKeptBytes`, 16 MiB).
- **Validasi `.docx` sengaja longgar**: `docx.Inspect` hanya menolak body kosong, body non-ZIP,
  jumlah entri di atas `MaxEntries`, ukuran tak terkompresi (per entri, total yang dideklarasikan,
  atau hasil dekompresi nyata) di atas `MaxUncompressed`, bagian XML yang gagal didekompresi, dan
  DTD atau entity di bagian XML mana pun. Makro disimpan tetapi tidak pernah dijalankan, dan bagian
  yang tidak dikenal diterima. Ekstraksi tidak pernah menolak dokumen: bila gagal, dokumen disimpan
  dengan status `failed`.
- **Ekstraksi `.docx`** membebankan setiap byte hasil dekompresi ke anggaran (`budgetReader`),
  berjalan secara streaming, mengabaikan bagian struktural di atas 8 MiB, dan membatasi kedalaman
  elemen (`maxDepth`) serta tumpukan complex field yang terbuka (`maxFields`). Memori tidak
  bertambah seiring jumlah elemen XML.
- **Unggahan knowledge**: satu unggahan per user, paling banyak `uploadTransfers` body diterima
  bersamaan, dan paling banyak `uploadSlots` body divalidasi atau ditulis bersamaan. Slot baru
  diambil setelah body diterima penuh, sehingga klien lambat tidak menahannya.
- **Unduhan knowledge**: kolom `content` dokumen memakai `STORAGE EXTERNAL`, sehingga setiap
  potongan `substring` hanya membaca chunk TOAST yang diperlukan. Setiap potongan (`documentChunk`)
  dibaca di transaksi pendeknya sendiri, dipin ke digest dokumen terkini, dan tidak memakai slot.
