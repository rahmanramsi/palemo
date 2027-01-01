# Keputusan arsitektur

Folder ini berisi architecture decision record (ADR): satu keputusan per file, bernomor urut. Nomor
tidak pernah dipakai ulang. Keputusan yang diganti tetap disimpan dengan status `Diganti oleh`.

| No. | Keputusan | Status |
|---|---|---|
| [0001](0001-mission-id-wajib-saat-membuat-objective.md) | `mission_id` wajib saat membuat objective | Diterima |
| [0002](0002-if-match-pada-hapus.md) | `If-Match` pada hapus | Diterima, diganti sebagian oleh 0055 dan 0058 |
| [0003](0003-rollback-migrasi-000037.md) | Rollback migrasi 000037 tidak mengembalikan byte dokumen ke PostgreSQL | Diterima |
| [0004](0004-mundurkan-created-at-kpi-salinan-uji.md) | Mundurkan `created_at` KPI pada salinan uji journey | Diganti oleh 0098 |
| [0005](0005-unit-test-web-hanya-logika-murni.md) | Unit test web hanya untuk logika murni | Diterima |
| [0006](0006-penulisan-ulang-tanpa-migrasi.md) | Palemo adalah penulisan ulang tanpa migrasi | Diterima, diganti sebagian oleh 0079 |
| [0007](0007-http-dengan-net-http-standar.md) | HTTP dengan `net/http` standar | Diterima |
| [0008](0008-pgx-dan-sqlc.md) | Akses database dengan pgx dan sqlc | Diterima |
| [0009](0009-rls-sebagai-lapis-kedua-isolasi-tenant.md) | Row-Level Security sebagai lapis kedua isolasi tenant | Diterima |
| [0010](0010-migrasi-dengan-golang-migrate.md) | Migrasi dengan golang-migrate | Diterima |
| [0011](0011-sesi-di-server-tanpa-token-csrf.md) | Sesi di server tanpa token CSRF | Diterima |
| [0012](0012-kontrak-openapi-ditulis-lebih-dulu.md) | Kontrak OpenAPI ditulis lebih dulu | Diterima |
| [0013](0013-logging-dengan-slog.md) | Logging dengan `log/slog` | Diterima |
| [0014](0014-background-job-dengan-river.md) | Background job dengan River | Diterima, belum diterapkan |
| [0015](0015-lingkup-v1.md) | Lingkup v1 | Diterima |
| [0016](0016-struktur-kerja-divisi-objective-kpi-task.md) | Struktur kerja: divisi, objective, KPI, dan task | Diterima, diganti sebagian oleh 0053, 0055, 0058, dan 0068 |
| [0017](0017-standar-api-rest.md) | Standar API REST | Diterima, diganti sebagian oleh 0058 |
| [0018](0018-pengerasan-api.md) | Pengerasan API dari riset | Diterima, diganti sebagian oleh 0049 |
| [0019](0019-api-hanya-tes-keamanan-inti.md) | API hanya punya tes keamanan inti | Diterima |
| [0020](0020-empat-role-tetap.md) | Empat role tetap | Diterima, diganti sebagian oleh 0049 |
| [0021](0021-satu-aturan-risiko-bawaan.md) | Satu aturan risiko bawaan | Diterima, diganti sebagian oleh 0071 |
| [0022](0022-supervisor-per-divisi-manager-global-review-per-task.md) | Supervisor per divisi, manager global, dan review per task | Diterima, diganti sebagian oleh 0037, 0049, dan 0059 |
| [0023](0023-hak-akses-struktur-kerja.md) | Hak akses struktur kerja | Diterima, diganti sebagian oleh 0049 dan 0058 |
| [0024](0024-banyak-pic-dan-reviewer-task.md) | Banyak PIC dan reviewer per task | Diterima, diganti sebagian oleh 0055 |
| [0025](0025-stack-aplikasi-web.md) | Stack aplikasi web | Diterima |
| [0026](0026-tailwind-shadcn-dan-gaya-aplikasi-lama.md) | Tailwind, shadcn/ui, dan gaya visual aplikasi lama | Diterima, diganti sebagian oleh 0058 dan 0081 |
| [0027](0027-konten-user-lewat-safemarkdown.md) | Konten user dirender lewat `SafeMarkdown` | Diterima, diganti sebagian oleh 0063 |
| [0028](0028-dua-bahasa-dengan-lingui.md) | Dua bahasa dengan Lingui | Diterima |
| [0029](0029-mobile-first.md) | Mobile-first | Diterima |
| [0030](0030-layar-web-tanpa-tes-otomatis.md) | Layar web tanpa tes otomatis | Diterima, diperluas oleh 0005 |
| [0031](0031-full-bun.md) | Bun sebagai satu-satunya runtime web | Diterima |
| [0032](0032-kode-orval-di-commit.md) | Kode hasil Orval di-commit | Diterima |
| [0033](0033-skill-sebagai-patokan-kerja-ui.md) | Skill sebagai patokan kerja UI | Diterima |
| [0034](0034-papan-task-sebagai-tampilan-daftar-task.md) | Papan task sebagai tampilan kedua daftar task | Diterima, diganti sebagian oleh 0037, 0040, 0056, 0058, dan 0081 |
| [0035](0035-kpi-saya-halaman-sendiri-dan-daftar-task-satu-kolom.md) | KPI saya sebagai halaman sendiri dan daftar task satu kolom | Diterima, diganti sebagian oleh 0040, 0050, 0055, 0058, dan 0066 |
| [0036](0036-dokumen-knowledge-langsung-di-editor.md) | Dokumen knowledge langsung terbuka di editor | Diterima, diganti sebagian oleh 0058, 0092, dan 0093 |
| [0037](0037-review-opsional-dan-urutan-papan-task.md) | Review opsional dan urutan kartu di papan task | Diterima, diganti sebagian oleh 0048, 0058, 0059, dan 0062 |
| [0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md) | Kartu cepat, label, kolom kustom, dan arsip di papan task | Diterima, diganti sebagian oleh 0053, 0055, 0056, dan 0059 |
| [0039](0039-filter-urutan-task-di-daftar-dan-papan.md) | Filter dan urutan task yang sama di daftar dan papan | Diterima, diganti sebagian oleh 0040 dan 0056 |
| [0040](0040-halaman-tugas-papan-tim.md) | Halaman Tugas sebagai papan tim | Diterima, diganti sebagian oleh 0050, 0051, 0056, 0058, 0081, dan 0090 |
| [0041](0041-pembaruan-langsung-lewat-sse.md) | Pembaruan langsung lewat SSE | Diterima, diganti sebagian oleh 0055 dan 0107, diperluas oleh 0092 |
| [0042](0042-notifikasi-in-app.md) | Notifikasi in-app | Diterima, diganti sebagian oleh 0050, 0051, 0058, dan 0081 |
| [0043](0043-komentar-follow-dan-mention-task.md) | Komentar, follow, dan @mention di task | Diterima, diganti sebagian oleh 0052 |
| [0044](0044-lampiran-task-dan-layanan-berkas.md) | Lampiran task dan layanan berkas bersama | Diterima, diganti sebagian oleh 0058 |
| [0045](0045-bukti-realisasi-kpi.md) | Bukti hasil pada realisasi KPI | Diterima |
| [0046](0046-tenggat-dan-tugas-berulang.md) | Notifikasi tenggat dan tugas berulang | Diterima, diganti sebagian oleh 0053, 0055, dan 0058 |
| [0047](0047-digest-feedback-bukti-wajib-dan-pengikut.md) | Digest tim, feedback realisasi, bukti wajib, dan pengikut task | Diterima |
| [0048](0048-papan-task-bebas-dan-review-tidak-menahan.md) | Papan task bebas dan review yang tidak menahan pekerjaan | Diterima, diganti sebagian oleh 0053, 0059, 0062, dan 0081 |
| [0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md) | Divisi sebagai workspace dengan role per workspace | Diterima, diganti sebagian oleh 0058 |
| [0050](0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md) | Shell dengan rail, ruang Organisasi, panel Work, dan laci ponsel | Diterima, diganti sebagian oleh 0058, 0069, 0076, 0081, dan 0087 |
| [0051](0051-blok-work-dan-kotak-masuk.md) | Blok Work dan Kotak masuk | Diterima, diganti sebagian oleh 0058, 0061, dan 0081 |
| [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md) | Sematkan, ikuti, tunda, dan urungkan | Diterima, diganti sebagian oleh 0058, 0060, dan 0086 |
| [0053](0053-status-backlog-terhambat-dan-ditolak-gabungan.md) | Status Backlog, Terhambat, dan Ditolak gabungan | Diterima, diganti sebagian oleh 0058 |
| [0054](0054-nomor-task-dan-prefix-divisi.md) | Nomor task dan prefix divisi | Diterima, diganti sebagian oleh 0058 |
| [0055](0055-sub-task-menggantikan-checklist.md) | Sub-task menggantikan checklist | Diterima, diganti sebagian oleh 0058 dan 0083 |
| [0056](0056-papan-dan-kartu.md) | Papan dan kartu | Diterima, diganti sebagian oleh 0069 dan 0081 |
| [0057](0057-peta-tujuan-divisi.md) | Peta tujuan divisi | Diterima, diganti sebagian oleh 0065 dan 0088 |
| [0058](0058-dua-belas-pemangkasan-fitur.md) | Empat belas pemangkasan fitur | Diterima, diganti sebagian oleh 0060, 0061, 0062, 0065, dan 0081 |
| [0059](0059-anggota-divisi-boleh-mengubah-task.md) | Anggota divisi boleh mengubah task di divisinya | Diterima, diganti sebagian oleh 0062 |
| [0060](0060-ubah-task-langsung-dan-review-di-detail-task.md) | Mengubah task langsung di Detail task dan memutuskan review di sana | Diterima, diganti sebagian oleh 0062 dan 0063 |
| [0061](0061-informasi-tampil-hanya-bila-berguna.md) | Informasi tampil hanya bila berguna | Diterima, diganti sebagian oleh 0063 |
| [0062](0062-perlu-review-hanya-di-task.md) | Perlu review hanya diatur di task | Diterima |
| [0063](0063-susunan-detail-task.md) | Susunan Detail task | Diterima, diganti sebagian oleh 0074 dan 0081 |
| [0064](0064-canvas-editor-menggantikan-wordcraft.md) | canvas-editor menggantikan Wordcraft | Diganti oleh 0092 |
| [0065](0065-halaman-divisi-berpusat-pada-misi.md) | Halaman Divisi berpusat pada misi | Diterima, diganti sebagian oleh 0070, 0071, 0081, dan 0088 |
| [0066](0066-kpi-saya-sebagai-lembar-isian.md) | KPI saya sebagai lembar isian | Diterima, diganti sebagian oleh 0069, 0081, dan 0088 |
| [0067](0067-nilai-akhir-divisi-dengan-proyek.md) | Nilai akhir divisi: KPI ditambah proyek | Diterima, diganti sebagian oleh 0071 dan 0075 |
| [0068](0068-tanpa-sumber-manual-pada-kpi.md) | Tanpa sumber Manual pada KPI | Diterima |
| [0069](0069-halaman-awal-tanpa-dashboard.md) | Halaman awal tanpa dashboard | Diterima, diganti sebagian oleh 0081 |
| [0070](0070-satu-susunan-untuk-semua-halaman.md) | Satu susunan untuk semua halaman | Diterima, diganti sebagian oleh 0081 dan 0088 |
| [0071](0071-tanpa-tanda-berisiko.md) | Tanpa tanda Berisiko | Diterima |
| [0072](0072-tahun-terbawa-di-halaman-kpi.md) | Tahun terbawa di halaman KPI | Diterima |
| [0073](0073-impor-excel-menerima-file-asli.md) | Impor Excel menerima file asli | Diterima |
| [0074](0074-komentar-terpisah-dan-teks-ringkas.md) | Komentar terpisah dari aktivitas, dan teks aplikasi yang ringkas | Diterima, diganti sebagian oleh 0082 |
| [0075](0075-nilai-akhir-per-orang.md) | Nilai akhir per orang dan laporan akhir tahun | Diterima |
| [0076](0076-organisasi-di-urutan-pertama.md) | Organisasi di urutan pertama | Diganti oleh 0081, 0086, dan 0087 |
| [0077](0077-kinerja-divisi-sekaligus-laporan.md) | Kinerja divisi sekaligus laporan akhir tahun | Diterima |
| [0078](0078-paket-production-dokploy.md) | Paket production untuk Dokploy | Diterima, diganti sebagian oleh 0092 |
| [0079](0079-aplikasi-di-root-repo.md) | Aplikasi berada di root repo | Diterima, diganti sebagian oleh 0080 |
| [0080](0080-api-dan-web-di-folder-apps.md) | API dan web berada di folder `apps` | Diterima |
| [0081](0081-bilah-samping-daftar-dan-pembaca.md) | Satu bilah samping, daftar dan pembaca berdampingan | Diterima, diganti sebagian oleh 0083, 0086, 0087, 0088, 0089, dan 0093 |
| [0082](0082-percakapan-di-detail-task.md) | Percakapan di Detail task | Diterima |
| [0083](0083-kalender-tugas.md) | Kalender tugas | Diterima |
| [0084](0084-urungkan-hapus-tugas.md) | Hapus tugas bisa diurungkan | Diterima |
| [0085](0085-satu-editor-teks.md) | Satu editor untuk teks panjang tugas dan proyek | Diterima |
| [0086](0086-rel-dan-ruang.md) | Rel dengan tiga ruang | Diterima, diganti sebagian oleh 0093 |
| [0087](0087-konsol-admin.md) | Konsol admin terpisah | Diterima |
| [0088](0088-ruang-strategi.md) | Ruang Strategi | Diterima |
| [0089](0089-kelompok-pribadi-tugas.md) | Kelompok pribadi di Ditugaskan ke saya | Diterima |
| [0090](0090-timeline-proyek.md) | Timeline proyek | Diterima |
| [0091](0091-berkas-tempel-jadi-lampiran.md) | Berkas yang ditempel menjadi lampiran tugas | Diterima |
| [0092](0092-dokumen-pengetahuan-memakai-tiptap.md) | Dokumen Pengetahuan memakai Tiptap | Diterima |
| [0093](0093-pengetahuan-tabel-dan-dokumen-di-shell.md) | Pengetahuan: daftar tabel dan dokumen di dalam aplikasi | Diterima |
| [0094](0094-komentar-pembaca-dan-versi-saat-penulis-berganti.md) | Komentar pembaca dan versi saat penulis berganti | Diterima |
| [0095](0095-baseline-migrasi.md) | Satu baseline menggantikan migrasi lama | Diterima |
| [0096](0096-login-dev-di-luar-migrasi.md) | Login dev di luar migrasi | Diterima |
| [0097](0097-aturan-migrasi-production.md) | Aturan migrasi di production | Diterima |
| [0098](0098-data-journey-dari-baseline-dan-seed.md) | Data journey dari baseline dan seed | Diterima |
| [0099](0099-pagar-otomatis-tiga-lapis.md) | Pagar otomatis tiga lapis | Diterima, diganti sebagian oleh 0110 |
| [0100](0100-percobaan-ulang-memeriksa-hak.md) | Percobaan ulang memeriksa hak saat ini | Diterima |
| [0101](0101-uji-beban-dan-anggaran-kueri.md) | Uji beban dan anggaran kueri dari repo | Diterima |
| [0102](0102-angka-runtime-di-log-api.md) | Angka runtime di log API | Diterima |
| [0103](0103-kueri-direncanakan-menurut-parameter.md) | Kueri direncanakan menurut parameternya | Diterima |
| [0104](0104-supervisor-membaca-nilai-dari-pekerjaan-yang-dihitung.md) | Supervisor membaca nilai orang dari pekerjaan yang dihitung | Diganti oleh 0109 |
| [0105](0105-hak-baca-dokumen-terbit-mengikuti-divisi.md) | Hak baca dokumen terbit mengikuti divisi | Diterima |
| [0106](0106-permintaan-ditolak-cepat-saat-database-penuh.md) | Permintaan ditolak cepat saat database penuh | Diterima |
| [0107](0107-muat-ulang-selektif-setelah-sinyal.md) | Muat ulang selektif setelah sinyal | Diterima |
| [0108](0108-satu-permintaan-untuk-papan.md) | Satu permintaan untuk semua kolom papan | Diterima |
| [0109](0109-supervisor-membaca-nilai-semua-anggota-divisinya.md) | Supervisor membaca nilai akhir semua anggota divisinya | Diterima |
| [0110](0110-pagar-dijalankan-lokal-tanpa-ci.md) | Pagar dijalankan lokal, tanpa CI | Diterima |
| [0111](0111-form-buat-tugas-menyebut-kpi.md) | Form buat tugas menyebut KPI | Diterima |

## Tambah keputusan

1. Salin [templat ADR](0000-template.md) menjadi `NNNN-judul-singkat.md` dengan nomor berikutnya.
2. Isi konteks, keputusan, dan konsekuensi.
3. Tambahkan baris ke tabel di atas.
