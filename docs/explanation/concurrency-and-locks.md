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
- Penghitung nomor task ([0054](../decisions/0054-nomor-task-dan-prefix-divisi.md)): setiap jalur
  pembuatan task (dialog dan kartu cepat di `tasks.Service.Create`, seri berulang,
  impor KPI) memanggil `tasknum.Claim` (`ClaimTaskNumbers`, `UPDATE divisions … RETURNING`) dalam
  transaksi yang sama dengan sisipan task. `UPDATE` itu mengambil `FOR NO KEY UPDATE` pada baris
  divisi sampai commit, sehingga pembuatan task bersamaan di satu divisi berjalan berurutan dan
  mendapat nomor unik tanpa celah. Lock ini tidak berbenturan dengan `FOR KEY SHARE` dari FK dan
  `GuardDivisions`, tetapi menunggu `LockDivision` dan `ImportLockDivision` (`FOR UPDATE`).
  Pernyataan yang sama memperbaiki penghitung yang tertinggal:
  `GREATEST(task_counter, max(number)) + n`.
- Urutan lock pembuatan task: divisi lebih dulu, lalu induk, lalu task. `Create` mengklaim nomor
  sebelum `TaskKpiParent` dan `TaskProjectParent` (`FOR SHARE`). Impor KPI sudah memegang
  `ImportLockDivision` lebih dulu dan mengklaim sekali sebesar jumlah task baru. Impor juga mengambil `ImportLockDivision` sebelum memegang
  proyek yang dicocokkan dengan `FOR SHARE` (`ImportShareProjects`). Seri berulang
  mengunci seri (`LockDivisionRecurringSeries` atau `LockRecurringSeries`, `FOR UPDATE`) lalu
  mengklaim nomor. Tidak ada jalur yang mengunci divisi lalu seri, jadi urutan ini tidak bisa
  deadlock.
- Prefix otomatis saat membuat divisi (`tasknum.AutoPrefix`) mengambil advisory lock transaksi per
  tenant (`LockDivisionTaskPrefixes`, `pg_advisory_xact_lock` pada `'division_prefix:' || tenant`)
  sebelum memilih prefix bebas (`NextDivisionTaskPrefix`), sehingga dua divisi yang dibuat
  bersamaan tidak memilih prefix yang sama. Mengubah prefix lewat `PATCH /divisions/{id}` mengunci
  baris divisi (`LockDivision`) lalu advisory lock yang sama, sehingga prefix otomatis tidak memilih
  prefix yang sedang diubah. Dua perubahan ke prefix yang sama ditolak oleh unik
  `(tenant_id, task_prefix)`: yang kalah mendapat `409 task_prefix_taken`.
- Trigger `divisions_set_updated_at` tidak berjalan bila hanya `task_counter` yang berubah, sehingga
  pembuatan task tidak mengubah `updated_at` divisi.
- Mengubah task, mengajukan task, serta mengajukan dan
  memutuskan review memegang `FOR SHARE` pada project, sehingga pemeriksaan "project masih terbuka" atomik terhadap
  penutupan project.
- Memilih PIC, reviewer, atau orang KPI, project, objective, dan seri memegang divisi dengan `FOR KEY SHARE`
  (`org.HoldMembership`) sebelum membaca keanggotaan. Pengeluaran anggota mengunci divisi `FOR UPDATE`, jadi orang yang sedang
  dikeluarkan tidak bisa sekaligus ditugaskan. `PATCH /tasks/{id}` mengambil divisi sebelum task, urutan yang sama dengan
  pelepasan anggota di [Divisi dan keanggotaan](#divisi-dan-keanggotaan).
- Memeriksa, menetapkan, dan membuka nilai seseorang berjalan bergantian per orang dan tahun
  (`pg_advisory_xact_lock` pada `'personal_score:' || tenant || user || tahun`).
- Mengubah PIC atau reviewer task berjalan di bawah lock task (`FOR UPDATE`). Bila task sedang
  `review`, review `pending`-nya dikunci (`PendingReviewForTask`, `FOR UPDATE`) sebelum pool
  dihitung ulang.
- Keputusan review mengunci task lebih dulu (`ReviewLockTask`, `FOR UPDATE OF t`), lalu review
  (`LockReview`, `FOR UPDATE`). Pemutus membaca ulang status review setelah lock, sehingga
  keputusan pertama yang menang dan keputusan berikutnya ditolak.
- Memulihkan task (`POST /tasks/{id}/restore`) mengunci induknya lebih dulu bila ada, lalu task yang terhapus
  (`LockDeletedTask`). Versinya diperiksa saat baris dipulihkan, sehingga dua pemulihan bersamaan menghasilkan satu
  pemulihan.
- Memindahkan task (`POST /tasks/{id}/move`) mengunci task lebih dulu (`TaskMoveLock`,
  `FOR UPDATE`), lalu project (`TaskProjectParent`, `FOR SHARE`). Hanya bila urutan kartu berubah,
  move mengambil advisory lock transaksi per tenant (`TaskLockBoardRanks`,
  `pg_advisory_xact_lock` pada `'task_board_rank:' || tenant`) sebelum membaca rank tetangga.
  Dua move ke celah yang sama berjalan berurutan dan mendapat rank berbeda.
- Move dan keputusan review sama-sama mengunci task lebih dulu, sehingga keduanya berjalan
  berurutan. Yang kedua membaca ulang status di bawah lock: misalnya pindah ke `done` setelah
  keputusan revisi menang setelah keputusan itu, atau ditolak dengan `409`.

- Urungkan pindah project atau KPI ([aturannya](domain-rules.md#urungkan-pindah-proyek-atau-kpi))
  membaca baris audit terakhir di bawah lock task, lalu mengunci sub-task yang belum berubah
  (`SubtasksUnchangedSinceMove`, `FOR UPDATE`) sebelum memulihkan setelan review-nya.
- Sub-task ([0055](../decisions/0055-sub-task-menggantikan-checklist.md)): perubahan KPI atau project induk diteruskan ke semua sub-tasknya dalam transaksi yang sama,
  begitu juga arsip dan buka arsip induk. Menghapus induk melepas sub-task lewat FK komposit
  `ON DELETE SET NULL`, dan trigger menjaga satu tingkat. Pengurutan lock-nya ada di
  `internal/tasks/subtasks.go`.

## Timer

Timer disembunyikan di web ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara)). Aturan lock di server tetap berlaku.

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

## Tunda

- Tunda ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md)): menunda
  task dan menyisipkan notifikasi baru untuk task yang sama berjalan berurutan lewat lock per user dan
  task. Lock-nya advisory lock transaksi
  `pg_advisory_xact_lock(hashtextextended('task_snooze:' || user_id || ':' || task_id, 0))`, sama
  dengan `TaskLockBoardRanks`, karena baris `task_snoozes` belum tentu ada.
- Yang mengambil lock: `PUT`, `POST …/return`, dan `DELETE` `/me/snoozes/{task_id}`, job pembangun
  tunda, penyisipan notifikasi di `collab_notify`, dan pengingat tenggat (`collab_due_soon`) sebelum
  membaca status tunda.
- Semua lock diambil dalam urutan `(user_id, task_id)`. `collab_notify` mengunci semua penerima satu
  event (mention dan pengikut) dalam satu panggilan sebelum menyisipkan apa pun, sehingga fan-out ke
  banyak penerima tidak deadlock dengan tunda atau fan-out lain. Pengingat tenggat mengunci pasangan
  user dan task per batch 200 dalam transaksi sendiri.
- Notifikasi yang tiba selama ditunda ikut ditunda, kecuali mention langsung dan penugasan PIC yang
  mengakhiri tunda. Karena status tunda dibaca di bawah lock, notifikasi baru tidak bisa lolos di
  antara pemasangan tunda dan penundaan notifikasinya.

## Pin

- Pin ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md)): kunci unik
  `(tenant_id, user_id, item_type, item_id)` membuat dua **Sematkan** bersamaan untuk item yang sama
  menghasilkan satu pin. Urutan memakai posisi pecahan, sehingga menyeret satu pin hanya mengubah
  baris pin itu; pin baru masuk ke bawah. Pin bersifat pribadi, jadi perubahan urutan hanya
  bersaing dengan sesi lain milik user yang sama. Selama diseret, data dari server tidak menimpa
  urutan lokal. Perubahan pin satu user di satu divisi
  diurutkan advisory lock `work_pins:` (`db/queries/pins.sql`).

- Pin task, project, dan dokumen memakai urutan yang sama. Tetangga di `after_id` dan `before_id` bisa berbeda jenis.

## Kelompok pribadi

- Pemindahan dan urungkan di `/me/assigned-tasks` ([0089](../decisions/0089-kelompok-pribadi-tugas.md)) diurutkan per
  user dan divisi dengan advisory lock transaksi
  `pg_advisory_xact_lock(hashtextextended('my_task_places:' || user_id || ':' || division_id, 0))`
  (`db/queries/my_task_places.sql`), karena baris tempatnya belum tentu ada.
- `If-Match` memakai versi tempat (`my_place.version`), bukan versi task. Mengubah task tidak membuat pemindahan
  bentrok, dan sebaliknya.
- Urutan memakai posisi pecahan. Bila tidak ada ruang di antara dua tetangga, seluruh kelompok dinomori ulang di
  transaksi yang sama.

## User dan admin

- Invarian: tenant selalu punya admin aktif. Setiap penurunan role atau penonaktifan admin lebih
  dulu mengunci baris admin aktif tenant itu dalam urutan id (`LockActiveAdmins`,
  `FOR NO KEY UPDATE`), lalu membaca ulang target dan memeriksa bahwa admin aktif lain masih ada.
  Urutan id mencegah deadlock, dan `FOR NO KEY UPDATE` tidak memblokir sisipan FK. Webhook Ecopa
  `app.admin_bootstrap` memakai urutan yang sama (lihat §20 di [Integrasi Ecopa](../../apps/api/ECOPA.md)).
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

## Divisi dan keanggotaan

- Guard arsip divisi mengambil `FOR KEY SHARE` pada divisi yang ditulis (`GuardDivisions`),
  sehingga hanya berbenturan dengan `FOR UPDATE` milik arsip dan pembatalan arsip (`LockDivision`).
- Sisipan supervisor, anggota tim, dan orang objective mengambil `FOR SHARE` pada baris user,
  sehingga berurutan dengan perubahan role dan penonaktifan.
- Pelepasan anggota ([0049](../decisions/0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)): mengeluarkan anggota dari divisi melepas
  keterlibatannya di divisi itu dalam satu transaksi: PIC task, PIC KPI, reviewer task, anggota tim,
  dan orang di objective atau project. Task yang kehilangan semua PIC menjadi tanpa PIC, dan review
  `pending` dirute ulang dengan `reroute`. Pelepasan memakai pernyataan berbasis
  himpunan, bukan per baris, dan harus selesai dalam batas `transaction_timeout` untuk 1.000
  keterlibatan.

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
