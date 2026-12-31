# Perilaku HTTP API

Referensi perilaku HTTP API Palemo: rantai middleware, probe, shutdown, timeout, error, cache,
rate limit, paginasi, dan perilaku kontrak khusus. Variabel yang disebut di sini dijelaskan di
[Konfigurasi API](api-config.md).

## Rantai request

`server.NewHandler` menyusun rantai berikut, dari lapisan terluar ke dalam:

1. `RequestIDTrusting`: `X-Request-Id` dari klien hanya diterima bila peer adalah proxy tepercaya
   (`TRUSTED_PROXY_CIDRS`) dan nilainya paling panjang 64 karakter dari `[A-Za-z0-9._-]`. Selain
   itu API membuat UUIDv7, sehingga klien tidak bisa memalsukan ID yang muncul di log dan audit.
2. `RecordRoute`, lalu `AccessLog`.
3. `Recover`, `SecurityHeaders`, dan `NoStore`. `Strict-Transport-Security` hanya dikirim bila koneksi memakai TLS atau
   proxy tepercaya mengirim `X-Forwarded-Proto: https`.
4. `BodyLimitRoutes`: batas global `HTTP_MAX_BODY_BYTES`, dengan batas yang sama besarnya dengan
   batas per operasi untuk unggahan dokumen (50 MiB), isi dokumen (32 MiB), gambar dokumen
   (20 MiB), dan impor KPI (10 MiB).
5. `RequireJSONExcept` (`415`), kecuali unggahan dokumen, unggahan gambar dokumen, dan impor.
6. `CrossOrigin` (`http.CrossOriginProtection`, `403 cross_origin_blocked`). Tidak ada middleware
   CORS, karena aplikasi web berada di origin yang sama.
7. `Deadline`: default `HTTP_HANDLER_TIMEOUT`, dengan tabel per route untuk dokumen, impor, dan
   dashboard.
8. Middleware sesi. Sebelum lookup, hanya request tanpa cookie yang ditolak lebih dulu oleh
   pembatas kegagalan per IP (`auth.FailureLimit`, kelas rate limit `Unauthenticated`). Request yang membawa cookie selalu di-resolve, jadi
   sesi yang sah tidak pernah ikut tertahan oleh klien lain di balik IP atau NAT yang sama. Cookie
   yang tidak sah dihitung sebagai kegagalan dan mendapat `429` setelah anggaran IP habis.
9. Rate limit, lalu penyaji SPA dan editor.
10. Router dan binding parameter hasil generate.
11. Middleware per route, dari luar ke dalam: `DocumentDeadlines`, `OperationBodyLimits`,
    pra-pemeriksaan authz, dan `RequiredMembers`.
12. Decode body strict, lalu middleware strict: konteks request, `ImportPreparse`, idempotency, dan
    guard authz.
13. Handler.

Alasan urutan di bagian dalam rantai:

- **Pra-pemeriksaan authz** memutuskan policy `ResNone`, `ResDivisionPath`, dan `ResUserPath`
  sebelum body di-decode, sehingga request terlarang tidak pernah membaca body.
- **Guard authz** gagal tertutup: operasi `ResHandler` yang selesai sukses tanpa memanggil
  `authz.Require` dijawab `500`, dan transaksi idempotency ikut di-rollback.
- **`RequiredMembers`** menjawab `422 required` untuk member JSON wajib yang tidak ada atau `null`,
  bila field hasil generate-nya bukan pointer. Tanpa middleware ini nilai tersebut di-decode
  sebagai nilai nol, mis. `value: 0` pada check-in KPI. Middleware ini memakai `io.ReadAll`, jadi
  harus berada di dalam `OperationBodyLimits`.
- **Batas body per operasi** hanya ada bila `maxLength` atau `maxItems` di skema mengizinkan body
  sah di atas 64 KiB (dihitung dengan 4 byte per karakter), atau bila kontraknya lebih ketat.
- **`ImportPreparse`** berada di luar idempotency dan hanya untuk `commitObjectiveImport`. File
  `.xlsx` dibaca dan di-parse sebelum koneksi pool atau transaksi dipegang. Request yang toh akan
  ditolak handler (body kosong, `Idempotency-Key` tidak sah, media type salah, tanpa izin tulis
  objective di divisi itu, atau file kosong atau di atas 10 MiB) diteruskan tanpa di-parse.
- **`DocumentDeadlines`** memakai tabel `handlers.KnowledgeDocumentRoutes` dan berjalan setelah sesi
  di-resolve, sehingga hanya request terautentikasi yang mendapat deadline koneksi lebih panjang.
  Di bawah `/knowledge/{knowledge_id}/document`: 2 menit untuk `PUT` dokumen, `PUT …/content`,
  `POST …/media`, dan `POST …/versions/{version_id}/restore`; 1 menit untuk `GET` dokumen,
  `GET …/versions/{version_id}/file`, dan `GET …/versions/{version_id}/content`, karena route ini bisa
  menjalankan konversi. Unduhan yang gagal setelah header terkirim memutus koneksi
  (`http.ErrAbortHandler`), bukan menambahkan dokumen problem ke body yang sudah setengah jalan.

## Probe

- `GET /livez` membalas `200 {"status":"ok"}` selama proses melayani HTTP dan tidak pernah menyentuh database.
- `GET /readyz` melakukan ping database (2 detik) dan membalas `503` dengan kode
  `database_unavailable` atau `shutting_down`.
- Saat semua koneksi pool sedang dipinjam, `/readyz` membalas `200` tanpa ping bila ping terakhir
  berhasil kurang dari 30 detik lalu (`RecentPingWindow`) atau jumlah acquire bertambah sejak probe
  terakhir. Pool yang sibuk tetapi bergerak tidak dianggap tidak siap.
- Keduanya berada di luar `/api/v1`, tanpa autentikasi, dan `no-store`.

## Shutdown

Saat menerima sinyal, API melakukan langkah berikut secara berurutan:

1. Readiness dimatikan: `/readyz` membalas `503`.
2. API tetap melayani request selama `SHUTDOWN_DRAIN_DELAY`.
3. `Server.Shutdown(HTTP_SHUTDOWN_TIMEOUT)` menunggu request yang sedang berjalan.
4. Pembersihan berkala sesi dan idempotency dihentikan.
5. `jobs.Stop` River berhenti dengan rapi, paling lama 10 detik. Job yang sedang berjalan
   diselesaikan.
6. Pool database ditutup.

River dijalankan dengan `context.WithoutCancel`, karena membatalkan konteks start River berarti
penghentian mendadak. Penghentian River hanya lewat `jobs.Stop` pada langkah 5.

Sinyal kedua langsung menghentikan proses.

## Pemetaan timeout

Error timeout dipetakan di `httpx.ProblemFor`, semuanya dengan `Retry-After: 1` dan tanpa teks
Postgres:

| Penyebab | Respons |
|---|---|
| `context.DeadlineExceeded` | `503 timeout` |
| SQLSTATE `57014` (statement timeout atau query dibatalkan) | `503 query_timeout`. Bukan `504`, karena API adalah server asal, bukan gateway. |
| SQLSTATE `25P03`, `25P04` (idle in transaction, transaction timeout) | `503 transaction_timeout` |
| SQLSTATE `55P03` (lock timeout), `40P01` (deadlock), `40001` (serialization failure) | `409 lock_timeout`. Bisa diulang: transaksi sudah di-rollback dan tidak ada yang diterapkan. |

`timeoutProblem` memeriksa `context.DeadlineExceeded` sebelum SQLSTATE `57014`. Saat deadline
request habis, pgx membatalkan statement, dan Postgres juga melaporkan pembatalan itu sebagai
`57014`; urutan ini membuat kasus tersebut tetap dilaporkan sebagai `503 timeout`.

Transaksi dashboard (`dashboard.Service.inTx`) memasang dua setelan lokal transaksi:

- `db.SetLocalStatementTimeout` 10 detik: di atas default 5 detik, tetapi di bawah
  `transaction_timeout` 15 detik dan deadline route dashboard 20 detik.
- `db.SetLocalJITOff`: query agregat dashboard melewati `jit_above_cost`, dan emisi JIT (puluhan
  milidetik) lebih mahal daripada penghematannya pada query interaktif yang pendek.

## Percobaan ulang

Request dengan `Idempotency-Key` yang sama mendapat jawaban tersimpan. Bila hak pemanggil hilang atau turun sejak jawaban itu
disimpan, jawabannya `403 forbidden` ([ADR 0100](../decisions/0100-percobaan-ulang-memeriksa-hak.md)).

## Pemetaan error

Status HTTP untuk error domain hanya ditentukan di `httpx.ProblemFor`:

| Error | Status |
|---|---|
| Tidak ditemukan, atau milik tenant lain | `404` |
| Terlarang | `403` |
| Belum terautentikasi | `401` |
| Validasi (`errors[].field`) | `422` |
| Teks yang tidak bisa disimpan Postgres: karakter NUL atau byte di luar UTF-8 (SQLSTATE `22021`, `22P05`) | `422` |
| Body terlalu besar | `413` |
| Konflik atau pelanggaran unik | `409` |
| Versi basi | `412` |
| Database tidak bisa dihubungi, atau terlalu banyak permintaan menunggu koneksi | `503 service_unavailable` dengan `Retry-After: 2` ([ADR 0106](../decisions/0106-permintaan-ditolak-cepat-saat-database-penuh.md)) |
| Koneksi putus saat `COMMIT` | `503 service_unavailable`; hasilnya belum pasti, ulangi dengan `Idempotency-Key` yang sama |
| Lainnya | `500` tanpa detail internal |

`apperr.New(kind, code, detail)` memberi `code` yang stabil dan `detail` yang aman untuk klien.

## Error untuk klien

- `apperr.Error` punya tiga bagian. `Detail` dikirim ke klien apa adanya, jadi tidak pernah berisi
  SQL, stack trace, atau identifier tenant lain. `Err` hanya dicatat di log. `Code` adalah
  `snake_case` stabil untuk logika klien.
- Akses ke resource tenant lain dilaporkan sebagai `apperr.ErrNotFound`, tidak pernah
  `ErrForbidden`, agar keberadaan resource tenant lain tidak terungkap.
- Error request dan parameter dari kode hasil generate tidak pernah mengirim teks decoder atau
  binder ke klien, karena teks itu memuat nama tipe Go. `apicodec.RequestBodyErrorHandler` dan
  `ParamErrorHandler` mengirim pesan tetap; penyebabnya hanya dicatat. Error handler yang tidak
  dikenal menjadi `500 internal` tanpa detail, dan penyebabnya dicatat oleh `httpx.WriteError`.
- Validator item array membangun path field dengan `apperr.Index` (mis. `missions[1].id`),
  sama dengan bentuk `field` di `ProblemFieldError` dan error decode.
- Request yang kliennya sudah pergi (konteks dibatalkan) dicatat di level INFO dan dijawab `499`
  tanpa body. Kasus ini bukan kegagalan server, dan `AccessLog` tidak menaikkannya ke level ERROR.

## Cache dan CORS

- Setiap respons `/api/v1` membawa `Cache-Control: no-store` (middleware `NoStore` sebelum routing,
  sehingga respons error pun membawanya).
- Tidak ada middleware CORS. Aplikasi web berada di origin yang sama, dan header
  `Access-Control-*` tidak pernah dikirim.
- Gambar dokumen knowledge (`getKnowledgeDocumentMedia` dan `getKnowledgeDocumentVersionMedia`) adalah
  pengecualian dan dikirim `Cache-Control: private, max-age=86400`. Nama gambar berasal dari SHA-256
  isinya, jadi URL-nya tidak pernah basi, dan gambarnya tetap dibatasi hak akses.
- `logout` dan `logoutAll` mengirim `Clear-Site-Data: "cache"`, agar gambar yang di-cache privat itu
  tidak bisa dibuka lagi dari cache browser di perangkat bersama setelah keluar.

## Encoding JSON

json/v2 meng-encode `nullable.Nullable` yang tidak diisi sebagai nilai nol `T`. `httpx.MarshalOptions`
membuat nilai yang tidak diisi dan `null` sama-sama di-encode sebagai JSON `null`. Pakai opsi ini
untuk setiap respons json/v2; `apicodec.Codec`, `httpx.WriteJSON`, audit, dan idempotency sudah
memakainya.

## Rate limit

Rate limit disimpan di memori per proses, dengan jendela tetap dan paling banyak 100000 key yang
dilacak (`defaultMaxTrackedKeys`). Saat batas itu tercapai, entri kedaluwarsa dibuang lebih dulu,
lalu entri yang paling cepat kedaluwarsa (`evictSoonestExpiring`). Request tidak pernah ditolak
karena tabel penuh. Dengan beberapa instance API, kuota efektif ikut berlipat.

Kuota per kelas ada di `internal/platform/ratelimit/ratelimit.go`, dan kelas setiap operasi dikunci di
`internal/server/security_controls_test.go`. Unggahan file, termasuk `PUT …/document`, memakai kelas `upload` (30 per menit). `GET /search` memakai kelas sendiri
(`Search`, 120 request per menit per user), sehingga mengetik di pencarian tidak menghabiskan kuota request lain. Daftar dengan
`q` memakai kelas yang sama untuk permintaan pertama tiap teks per menit; permintaan berikutnya dengan teks dan divisi yang sama
(jalur papan lain, halaman berikutnya, muat ulang) memakai kelas `default`. Login Ecopa dibatasi per IP: 300 pengalihan, 300
callback, dan 60 callback gagal per menit, sehingga satu kantor di belakang satu IP bisa masuk bersamaan.

## Paginasi

- Cursor tidak ditandatangani. Isinya JSON base64url berisi versi, arah, nilai sort, id, dan hash
  filter (`pagination.FilterHash`, SHA-256 tanpa kunci dari sort dan filter). Mengubah cursor hanya
  memindahkan posisi di query yang sama, yang sudah dibatasi tenant dan filter; otorisasi dan filter
  tenant tidak pernah diambil dari cursor. Hash filter yang tidak cocok, member yang tidak dikenal,
  atau versi yang salah menghasilkan `400 invalid_cursor`.
- Filter opsional baru masuk hash hanya bila diisi. Contohnya `users.Service.List` menambahkan
  `ecopa_linked` hanya bila filter itu dikirim, sehingga cursor yang dibuat sebelum filter itu ada
  tetap berlaku.
- `GetObjectiveBoundary`, lookup batas keyset daftar objective, ikut membaca baris yang sudah
  di-soft-delete. Batas yang dihapus di antara dua pemuatan halaman tetap punya posisi
  `(year, name)` yang sah. Visibilitas divisinya tetap diperiksa.
- Lookup anak di activity (`activity.maxChildren`, 1000) dibatasi di setiap lookup. Anak task diurutkan
  `id DESC`, jadi event anak tertua yang tidak ikut. KPI
  objective dan tim divisi diurutkan `id` naik, jadi yang terbaru yang tidak ikut. Urutan by id
  membuat himpunan yang dipertahankan deterministik di antara request.

## Perilaku kontrak khusus

- **Field respons lama**: `risk` pada objective dan KPI melaporkan `not_measured` sebagai
  `on_track`, karena enum respons tidak bisa ditambah tanpa breaking change. Nilai lengkapnya ada di
  `risk_status`.
- **Jumlah isian KPI**: `GET /me/kpis/actuals-to-fill-count` menghitung semua `periods_to_fill` milik
  pemanggil yang boleh diisinya di divisi itu, semua tahun, tanpa batas halaman. Angkanya sama dengan jumlah
  baris **Perlu diisi** pada tahun berjalan.
- **Sumber realisasi KPI**: `actual_source` bernilai `checkins`, `tasks_done`, atau
  `tasks_done_percent`. `manual` ditolak dengan `422` (`not_allowed` pada `actual_source`), dan `actual`
  tidak bisa ditulis.
- **PATCH KPI tanpa perubahan**: `UpdateKpi` membandingkan patch dengan nilai saat ini setelah
  memeriksa versi. Bila tidak ada yang berubah, respons `200` membawa versi dan ETag yang sama,
  tanpa penulisan dan tanpa audit. Hanya `412` yang berarti konflik.
- **Izin task** (`TaskPermissions`): arti setiap field ada di
  [Aturan domain](../explanation/domain-rules.md#siapa-yang-boleh-mengubah-task).
  `can_change_review_required` hanya tepat di `TaskDetail`.
- **`PATCH /tasks/{id}` saat review**: hanya `reviewer_ids` dan `review_required` yang diterima; field lain
  mendapat `409 task_in_review`.
- **`assignee_id` di `PATCH /tasks/{id}`** tanpa `assignee_ids` mempertahankan PIC pendukung. PIC
  pendukung yang dipilih menjadi PIC utama, dan PIC utama lama menjadi PIC pendukung pertama.
- **`undo_context_change` di `PATCH /tasks/{id}`** membalik perubahan project atau KPI terakhir pemanggil
  beserta kolom papan yang ikut berubah. `project_id` dan `kpi_id` harus nilai sebelum perubahan itu;
  selain itu `412 version_mismatch`. Tidak bisa digabung dengan `review_required` atau
  `parent_task_id` ([aturan lengkap](../explanation/domain-rules.md#urungkan-pindah-proyek-atau-kpi)).
- **`undo_move` di `POST /tasks/{id}/move`** mengurungkan perpindahan terakhir pemanggil ke `done`, juga
  bila ia tidak boleh membuka task Selesai. `status` atau `column_id` harus status sebelumnya; selain itu
  `412 version_mismatch` ([aturan lengkap](../explanation/domain-rules.md#urungkan-pindah-ke-selesai)).
- **`reviewer_ids`** yang menambahkan pemanggil sendiri mendapat `422 reviewer_is_self`, di task dan seri
  berulang.
- **`q` di `GET /kpis`** (1–100 karakter) mencocokkan sebagian nama KPI atau objective, tanpa membedakan
  huruf besar-kecil. Cursor hanya berlaku untuk `q` yang sama.
- **Label dan arsip task** di project yang selesai atau dibatalkan mendapat `409 project_closed`.
- **File Word asli** (`getKnowledgeDocumentVersionOriginal`) hanya ada pada versi yang membawa `conversion`:
  versi hasil impor, serta versi yang dipulihkan atau diberi nama dari versi itu. Versi lain mendapat
  `404`. Unduhan dokumen dan versi (`…/document`, `…/file`) selalu `.docx` yang dibuat dari isi dokumen.
- **`GET /search`**: `q` 2–100 karakter setelah spasi tepi dibuang. Respons berisi paling banyak 5 hasil per
  jenis (task, project, KPI, orang, knowledge), tanpa cursor dan tanpa jumlah total, hanya record yang boleh
  dibaca pemanggil. Sub-tugas dan isi divisi yang diarsipkan tidak ikut; draf hanya untuk penulisnya. Task
  dicari dari awal kata judul atau nomor lengkap (`PMS-12`). Teks pencarian tidak pernah dicatat di log.
- **`POST /reviews/{id}/decision/undo`**: tanpa body, wajib `Idempotency-Key`. Hanya pembuat keputusan (`403`),
  paling lama 60 detik (`422 undo_expired`), dan hanya selama task belum berubah (`412 version_mismatch`).
  Review tanpa keputusan mendapat `409 invalid_status_transition`
  ([aturan lengkap](../explanation/domain-rules.md#urungkan-keputusan-review)).
- **`POST /tasks/{id}/restore`**: tanpa body, wajib `Idempotency-Key`. Hanya orang yang menghapus (`403`), paling lama
  60 detik (`422 undo_expired`). Induk, project, atau KPI yang sudah dihapus menghasilkan `409 task_parent_deleted`
  ([aturan lengkap](../explanation/domain-rules.md#urungkan-hapus-task)).
- **Markdown** pada komentar, deskripsi tugas, seri berulang, dan proyek, serta catatan review: paling banyak 50
  tingkat kutipan atau daftar dalam satu baris. Lebih dari itu mendapat `422` dengan kode field `invalid_format`.
- **`GET /tasks` dengan `range_from` dan `range_to`**: paling banyak 42 hari, dan tidak bisa digabung dengan `overdue`,
  `due`, `parent_id`, `archived`, `board_column_id`, atau `sort` selain `due` (`400 invalid_parameter`;
  [aturan lengkap](../explanation/domain-rules.md#rentang-tanggal-di-daftar-task)).
- **`GET /tasks/board`**: tepat satu dari `status` dan `board_column_id` (`400 invalid_parameter`), dan `board_column_id`
  membutuhkan `project_id`. `next_cursor` setiap kolom dilanjutkan lewat `GET /tasks` dengan `sort=board` dan filter yang
  sama. Kolom selesai dan ditolak memakai `archived=false`; `open` hanya berlaku untuk kolom lain.
- **`GET /me/assigned-tasks`**: tanpa `group`, jawabannya selalu empat kelompok dengan halaman pertamanya. `cursor`
  membutuhkan `group`. `total` menghitung semua task di kelompok dengan filter yang sama
  ([aturan lengkap](../explanation/domain-rules.md#kelompok-pribadi-di-ditugaskan-ke-saya)).
- **`PUT /me/assigned-tasks/{task_id}/place`**: wajib `If-Match` berisi `my_place.version` (`428` bila tidak ada, `412`
  bila berubah) dan `Idempotency-Key`. `after_id` menaruh task tepat di bawah task itu dan `before_id` tepat di atasnya;
  tanpa keduanya, di akhir kelompok. Tetangga di luar kelompok tujuan mendapat `422 not_found` pada field itu. Task
  yang bukan milik pemanggil, sudah selesai, diarsip, atau di project tertutup mendapat `404`. Pemindahan yang tidak
  mengubah apa pun mengembalikan versi yang sama.
- **`POST /me/assigned-tasks/{task_id}/place/undo`**: tanpa body, dengan `If-Match` dan `Idempotency-Key`. Tanpa
  pemindahan yang bisa dikembalikan: `422 undo_expired`.
- **`GET /projects/{project_id}/timeline`**: `from` dan `to` wajib, inklusif, paling banyak 400 hari. `groups` tidak
  bergantung pada rentang. Halaman berikutnya memakai query yang sama dengan `cursor`; gabungkan `rows` dan `tasks`
  ([aturan lengkap](../explanation/domain-rules.md#timeline-proyek)).
- **`GET /goals/tree`**: tanpa `division_id` hanya untuk manager dan admin (`403`). Divisi dengan `loaded: false` dibaca
  ulang dengan `division_id` ([aturan lengkap](../explanation/domain-rules.md#pohon-tujuan)).
- **`GET /me/pins`**: `Pin.knowledge` terisi bila `item_type` bernilai `knowledge`; `task` dan `project` lalu kosong.
- **Nama referensi** (`refnames.Resolve`) hanya mengembalikan nama tampilan untuk record hidup yang
  boleh dibaca pemanggil menurut aturan `GET` record itu sendiri. Selain itu id-nya tidak muncul,
  sehingga nama tidak pernah mengungkap keberadaan record yang tidak terbaca. Nama tampilan user
  berlaku untuk seluruh tenant. Paling banyak 1000 id per jenis.

Perilaku kontrak yang belum tercermin di skema OpenAPI dicatat sebagai keputusan:
[`mission_id` wajib saat membuat objective](../decisions/0001-mission-id-wajib-saat-membuat-objective.md) dan
[`If-Match` pada hapus](../decisions/0002-if-match-pada-hapus.md).
