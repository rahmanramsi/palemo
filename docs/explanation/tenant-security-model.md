# Model keamanan tenant

Palemo melayani banyak organisasi dalam satu database. Setiap organisasi adalah satu tenant. Penjelasan
ini menguraikan bagaimana API menjaga data tenant terpisah, dari mana identitas request berasal, dan apa
yang dicatat audit dan log.

## Lapisan isolasi tenant

Isolasi tenant tidak bergantung pada satu mekanisme. Setiap lapisan menangkap kesalahan yang lolos dari
lapisan lain:

1. **Tenant dari sesi.** Tenant dan aktor diambil dari sesi yang di-resolve server. `tenant_id` dan
   `actor_id` tidak pernah diambil dari klien.
2. **Transaksi tenant.** Setiap baca dan tulis data tenant berjalan di dalam
   `db.InTenantTx(ctx, pool, tenantID, fn)`, yang memasang `set_config('app.tenant_id', $1, true)`. Nilai
   itu lokal transaksi, jadi tidak bocor antarkoneksi pool.
3. **Aturan tenant sqlc.** `sqlc vet` mewajibkan predikat `tenant_id` di setiap query tenant dan melarang
   `OR`. Aturan ini heuristik teks; rinciannya ada di
   [Kode yang dihasilkan dan toolchain API](../reference/api-codegen-and-toolchain.md#aturan-tenant-sqlc).
4. **Row-Level Security.** API terhubung sebagai `palemo_app` (`NOBYPASSRLS`) dan menolak start sebagai
   superuser, role `BYPASSRLS`, atau pemilik tabel, langsung maupun lewat role lain. Setiap tabel tenant punya RLS aktif, dipaksa, dan punya policy yang
   memfilter tenant. FK komposit menolak induk milik tenant lain. Konvensi policy ada di
   [Konvensi database](../reference/db-conventions.md).
5. **Jawaban yang tidak membocorkan.** Akses ke resource tenant lain dilaporkan sebagai
   `apperr.ErrNotFound` (`404`), tidak pernah `ErrForbidden`, agar keberadaan resource tenant lain tidak
   terungkap.

Otorisasi dalam tenant berjalan di atas lapisan ini. Setiap `operationId` punya policy di
`internal/authz/policies.go`. Urutan pemeriksaannya dijelaskan di
[Perilaku HTTP API](../reference/api-http-behavior.md#rantai-request).

Cursor paginasi tidak ditandatangani, karena otorisasi dan filter tenant tidak pernah diambil dari cursor.
Lihat [Paginasi](../reference/api-http-behavior.md#paginasi).

## Konteks request dan principal

- Nilai `reqctx` (ID request, tenant, aktor, route) hanya dipasang oleh kode server: middleware,
  resolusi sesi, dan jalur server-ke-server yang tenant dan aktornya berasal dari token atau event
  yang sudah diverifikasi atau dari baris DB (`webhook.(*run).enter`, `onboarding.actorCtx`,
  back-channel logout, dan job `reconcile` dengan ID request `reconcile-JOB_ID`). Nilai ini tidak
  pernah diambil dari identifier yang dikirim klien.
- Principal dimuat ulang dari DB di setiap request. `Principal.ArchivedDivisionIDs` ikut dimuat dan
  dibatasi 1000 id. Batas ini aman karena pemeriksaan ulang di dalam transaksi tetap menjadi
  sumber kebenaran.
- **Guard arsip di `Deps.InTx`**: setelah mutasi dan sebelum commit, divisi yang ditulis request
  itu diperiksa ulang dengan `org.RequireActiveDivisions` (`FOR KEY SHARE`), yang berbenturan
  dengan `FOR UPDATE` milik arsip dan pembatalan arsip. Arsip yang berjalan bersamaan melihat
  mutasi itu, atau membuat mutasi di-rollback dengan `409 division_archived`. Pemeriksaan ini
  menutup kasus divisi diarsipkan setelah principal dimuat.
- `GET /me` mengeluarkan divisi yang diarsipkan dari `supervised_division_ids` dan
  `member_division_ids` (`activeDivisions`), tetapi principal tetap menyimpannya. Anggota masih bisa
  membaca divisi arsip yang mereka buka; hanya aksi tulis yang dijaga arsip yang ditolak.
- Tabel instance Ecopa (`ecopa_config_integration`, `oidc_*`, `platform_audit_events`) tidak punya
  tenant. `platform_admin` dibaca ulang dari `users` di setiap request dan diperiksa lagi oleh
  service `platformadmin`. `InTx` pada handler platform hanya membawa sesi dan tidak memberi akses
  di luar tenant pemanggil.

## Audit, log, dan data pribadi

Setiap mutasi dijalankan dengan `Deps.InTx` dan dicatat dengan `audit.Record` di transaksi yang sama,
sehingga audit dan perubahan data selalu commit atau rollback bersama. Aturan isi audit dan log adalah
sebagai berikut:

- `audit.PutText` menyimpan teks bebas hanya sebagai panjang dan SHA-256 (`KEY_bytes`,
  `KEY_sha256`), tidak pernah teksnya. Before dan after audit tidak pernah berisi body tulisan
  user; contohnya catatan check-in KPI disimpan sebagai `note_bytes` dan `note_sha256`.
- `audit.Diff` membuang data pribadi (`email`, `display_name`, `ecopa_sub`, dan `name` pada entitas
  `user`). Filter ini hanya berlaku untuk key tingkat atas.
- `audit.Event.System` mencatat event sebagai aksi sistem (`actor_type` `system`, `actor_id`
  `NULL`) walaupun ada user di konteks, mis. auto-close timer 12 jam. ID request tetap disimpan.
  `RecordMany` menolak event sistem.
- Telemetri (`reportClientError`) tidak pernah disimpan ke database, hanya dicatat
  di log setelah dibersihkan: email menjadi `[email]`, deretan 9 digit atau lebih menjadi `[number]`,
  dan query atau fragmen URL menjadi `[redacted]`. Stack dipotong (40 baris, 4000 karakter); field
  lain divalidasi panjangnya (`422`), bukan dipotong.
- `AccessLog` mencatat method, path tanpa query string, status, byte, durasi, alamat peer, dan
  route. Header dan body tidak pernah dicatat, sehingga token, cookie, dan data pribadi tidak masuk
  log.
- `logx` tidak meredaksi atribut bernama `code`, karena key itu dipakai untuk kode problem. Jangan
  mencatat authorization code OAuth dengan key `code`; pakai `authorization_code`, yang diredaksi.
