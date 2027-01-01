# Model ancaman

Dokumen ini mendaftar apa yang dilindungi Palemo, siapa yang bisa mengancamnya, dan tes yang membuktikan setiap
kontrol. Cara kerja isolasi tenant, audit, dan log dijelaskan di [Model keamanan tenant](tenant-security-model.md).

## Aset

Urut menurut dampak bila bocor atau berubah:

1. Nilai akhir personal, karena menjadi dasar bonus.
2. Data organisasi lain.
3. Isi Pengetahuan, lampiran, dan bukti KPI.
4. Sesi, token API Ecopa, dan kunci webhook.
5. Jejak audit.
6. Ketersediaan aplikasi.

## Pelaku dan batas kepercayaan

| Pelaku | Yang dimiliki |
|---|---|
| Anonim | Akses jaringan ke origin publik |
| Staff atau supervisor | Sesi sah dan id milik divisi lain |
| Manager atau admin | Hak luas di satu organisasi |
| Admin platform | Setelan Ecopa, tanpa hak tambahan atas data organisasi |
| Orang yang haknya dicabut | Cookie lama, sambungan terbuka, dan `Idempotency-Key` lama |
| Pembuat isi jahat | DOCX, XLSX, Markdown, gambar, dan URL bukti |
| Situs lain | Peramban korban yang sedang masuk |
| Rantai pasok | Dependensi, image dasar, dan perkakas build |

Data melewati tiga batas. Setiap batas memeriksa ulang apa yang diterimanya:

- Peramban ke API, lewat proxy TLS. Identitas dan tenant hanya berasal dari sesi di server.
- API ke Postgres sebagai `palemo_app`, dan ke object storage. Postgres memeriksa tenant lagi dengan RLS.
- Ecopa ke API: webhook bertanda tangan, back-channel logout, dan OIDC.

## Ancaman dan bukti

Tingkat adalah dampak dikali kemungkinan sebelum ada kontrol. Setiap ancaman tinggi punya pemeriksaan otomatis.

### Tinggi

| Ancaman | Kontrol | Bukti |
|---|---|---|
| Data organisasi lain terbaca atau berubah | Tenant dari sesi, predikat `tenant_id`, RLS `FORCE`, FK komposit | `TestPermissionMatrix`, `TestRLSIsolatesTenantsEvenWhenQueryOmitsOrMisstatesTenantFilter`, `TestOnlyReviewedTablesHaveNoForcedRLS`, `TestEveryReferenceBetweenTenantTablesCarriesTheTenant` |
| Data divisi lain dibuka dengan id yang diketahui | Policy per operasi, guard yang gagal tertutup | `TestPermissionMatrix`, `TestDivisionScopeEveryOperation`, `TestAChildIsNeverFoundUnderAnotherParent` |
| Peran dinaikkan sendiri | `authz.Decide` di server | `TestPermissionMatrix`, termasuk baris yang mencoba menaikkan peran sendiri |
| Sesi yang dicabut tetap berlaku | Sesi di server, principal dibaca ulang di setiap request | `TestPermissionMatrix` (akun nonaktif di setiap operasi), `TestSessionRequiredAndRevocation`, `TestBackchannelLogout` |
| Nilai akhir diubah atau dilihat orang lain | Aturan penilai, salinan tetap, trigger, dan lock | `TestPersonalScoreAccess`, `TestPersonalScoreStoredCopyIsImmutableInTheDatabase`, `TestConcurrentScoreDecisionsLeaveOneResult` |
| Webhook atau login Ecopa dipalsukan | HMAC, `state`, `nonce`, PKCE, catatan penerimaan | `TestEcopaCoreSecurityEndToEnd`, `TestBackchannelLogout` |
| Situs lain mengirim perubahan atas nama korban (CSRF) | `http.CrossOriginProtection`, cookie `SameSite` | `TestControlsOnEveryOperation` |
| Skrip di dokumen, Markdown, atau impor (XSS) | Skema dokumen di server, CSP tanpa `unsafe-inline` untuk skrip | `TestHostileDocumentContentIsRefused`, `TestImportHandlesHostileContent`, `internal/web/web_test.go` |
| Injeksi SQL | Query berparameter dari sqlc | `TestHostileQueryValuesNeverReachTheDatabaseAsSQL`, `TestHostileTextInBodiesNeverCausesAServerError` |
| File jahat atau bom zip | Jenis file dari isi, batas ukuran, kuota | `TestUploadTypeAllowlistFromContent`, `TestCheckPackage`, `TestUploadSizeQuotaLengthAndIdempotency` |
| Login dev aktif di production | Build tag, fungsi database di luar migrasi | `TestProductionBinaryHasNoDevLogin`, `TestRuntimeRoleIsUnprivilegedAndMigrationsHaveNoDevLogin` |
| Dependensi atau image rentan | Versi dan digest dipin | `make check` untuk dependensi, `make check-image` untuk image ([ADR 0110](../decisions/0110-pagar-dijalankan-lokal-tanpa-ci.md)) |
| Rahasia masuk repo publik | `.gitignore`, redaksi konfigurasi di log | Pemindaian rahasia di `make check` |

### Sedang dan rendah

| Ancaman | Kontrol | Bukti |
|---|---|---|
| Sinyal divisi masih terkirim setelah orang dikeluarkan | Sinyal ditahan sampai hak dibaca ulang | `TestStreamStopsDivisionSignalsAtOnceAfterRemoval`, `TestHubReadsAccessAgainOnlyForTheUserWhoLostIt` |
| Supervisor membuka nilai orang dengan memasukkannya ke divisi | Diterima sebagai risiko ([ADR 0109](../decisions/0109-supervisor-membaca-nilai-semua-anggota-divisinya.md)), tidak dicegah. Penambahan anggota tercatat di audit, pekerjaan di divisi lain hanya ringkasan, dan akses dibaca dari keanggotaan saat permintaan | `TestSupervisorReadsTheScoreOfEveryMemberOnlyWhileTheyAreAMember` |
| Orang yang keluar tetap membaca dokumen, judul task, atau judul draf | Hak dibaca dari divisi dan pembagian saat ini | `TestAnAuthorWhoLeftNoLongerReadsAPublishedItem`, `TestLeavingADivisionStopsItsTimerAndHidesItsTaskTitles`, `TestAuditLogHidesTitlesOfDraftsFromEveryoneButTheAuthor` |
| Hasil KPI tahun yang ditutup berubah lewat task | Perubahan yang mengubah hitungan KPI hanya untuk admin | `TestTasksOfAClosedYearKeepTheKpiResult` |
| Jawaban lama diputar ulang setelah hak dicabut | Hak saat jawaban disimpan dibandingkan dengan hak sekarang | `TestARepeatedRequestIsRefusedAfterAccessWasTakenAway` |
| Server mengambil alamat internal (SSRF) | URL bukti tidak pernah diambil server | `TestEvidenceLinksAreNeverFetched` |
| Perubahan tidak tercatat atau catatan dihapus | Audit di transaksi yang sama, tabel append-only | `TestPermissionMatrix` (audit per mutasi), `TestHistoryTablesRefuseChanges`, `TestAuditEventsAppendOnly` |
| Kehabisan sumber daya | Rate limit, batas body, deadline, batas sambungan, antrean database yang dibatasi | `TestRequestsAreRefusedSoonWhenTheDatabasePoolIsBusy`, `TestControlsOnEveryOperation`, `TestSearchQueriesUseTheSearchLimit`, `TestUnauthenticatedRateLimit` |
| Jawaban satu orang tampil untuk orang lain lewat cache | `no-store`, izin diperiksa sebelum `ETag` | `TestACachedTagNeverAnswersForAnotherPerson` |
| Pesan error atau log membocorkan data | Problem JSON tanpa detail internal, teks laporan dibersihkan | `TestControlsOnEveryOperation`, `TestClientErrorReportsKeepPersonalDataOutOfTheLog` |
| Hak database melebar tanpa disadari | Snapshot hak dan daftar fungsi definer | `TestPrivilegesMatchTheReviewedSnapshot`, `TestOnlyReviewedFunctionsRunWithOwnerRights`, `TestNothingIsGrantedToEveryone` |
| Rumus di file ekspor (lampiran orang diunduh apa adanya, sebagai unduhan) | Teks ditulis sebagai teks | `TestExportedTextIsNeverAFormula` |

## Batas model

- RLS melindungi dari query yang keliru. Proses API yang diambil alih tetap memegang hak `palemo_app`.
- Tabel sesi, OIDC, integrasi Ecopa, dan antrean job tidak ber-RLS, karena dibaca sebelum tenant diketahui atau tidak
  berisi data tenant. Daftarnya dikunci oleh `TestOnlyReviewedTablesHaveNoForcedRLS`.
- Rate limit disimpan per proses, jadi kuota berlaku untuk satu instance API.
- Pemindaian malware hanya berjalan bila `PALEMO_UPLOAD_CLAMD_ADDR` diisi.
