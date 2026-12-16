# Konkurensi dan urutan lock

Setiap penulisan yang menyentuh lebih dari satu baris mengambil lock dalam urutan tetap, lalu
membaca ulang dan memeriksa ulang aturan pada baris yang sudah dikunci. Urutan tetap mencegah
deadlock; pemeriksaan ulang mencegah keputusan berdasarkan data yang sudah berubah.

## Objective dan KPI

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

## Task, project, dan review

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
- Memindahkan task (`POST /tasks/{id}/move`) mengunci task lebih dulu (`TaskMoveLock`,
  `FOR UPDATE`), lalu project (`TaskProjectParent`, `FOR SHARE`). Hanya bila urutan kartu berubah,
  move mengambil advisory lock transaksi per tenant (`TaskLockBoardRanks`,
  `pg_advisory_xact_lock` pada `'task_board_rank:' || tenant`) sebelum membaca rank tetangga.
  Dua move ke celah yang sama berjalan berurutan dan mendapat rank berbeda.
- Move dan keputusan review sama-sama mengunci task lebih dulu, sehingga keduanya berjalan
  berurutan. Yang kedua membaca ulang status di bawah lock: misalnya pindah ke `done` setelah
  keputusan revisi menang setelah keputusan itu, atau ditolak dengan `409`.

## Timer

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

## User dan admin

- Invarian: tenant selalu punya admin aktif. Setiap penurunan role atau penonaktifan admin lebih
  dulu mengunci baris admin aktif tenant itu dalam urutan id (`LockActiveAdmins`,
  `FOR NO KEY UPDATE`), lalu membaca ulang target dan memeriksa bahwa admin aktif lain masih ada.
  Urutan id mencegah deadlock, dan `FOR NO KEY UPDATE` tidak memblokir sisipan FK. Webhook Ecopa
  `app.admin_bootstrap` memakai urutan yang sama (lihat §20 di [Integrasi Ecopa](../../api/ECOPA.md)).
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

## Divisi, keanggotaan, dan tautan knowledge

- Guard arsip divisi mengambil `FOR KEY SHARE` pada divisi yang ditulis (`GuardDivisions`),
  sehingga hanya berbenturan dengan `FOR UPDATE` milik arsip dan pembatalan arsip (`LockDivision`).
- Sisipan supervisor, anggota tim, dan orang objective mengambil `FOR SHARE` pada baris user,
  sehingga berurutan dengan perubahan role dan penonaktifan.
- Target tautan knowledge dikunci dengan `FOR NO KEY UPDATE` (`KnowledgeLinkLock*`) sebelum batas
  jumlah tautan per target diperiksa.

## Idempotency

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

## Sesi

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
