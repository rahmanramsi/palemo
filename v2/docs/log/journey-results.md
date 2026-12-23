# Hasil journey terbaru

Halaman ini mencatat run journey terakhir yang lengkap. Cara menjalankan uji ada di
[README journeys](../../journeys/README.md) dan [Jalankan journey secara paralel](../how-to/run-journeys-parallel.md).
Video, screenshot, dan galeri `index.html` disimpan di direktori output `JOURNEYS_OUT`; path bukti di
bawah relatif terhadap direktori itu.

## Gerbang akhir, ronde 4 setelah ADR 0058–0063 (2026-12-23)

Kode setelah pemangkasan fitur dan susunan Detail task baru (ADR 0058–0063, migrasi sampai `000086`), `.web-dist`
dibangun ulang, database dan template pool baru (`--fresh`, devseed, `ANALYZE`). Pool 4 worker, `JOURNEY_PACE=fast`,
90 run desktop dan ponsel. J-M5, J-W1, dan J-W10 dihapus; J-S3 dijeda (2 run dilewati, timer disembunyikan).

Pemeriksaan awal tanpa aplikasi: `tsc`, `lint-goto`, `lint:comments` lulus; katalog, spec, dan `groups.json` cocok
(68 journey). Pemeriksaan katalog terhadap ADR menemukan empat sisa: J-V5 masih menyebut "Open full page" dan
kehilangan cek "Division supervisors (default)" (dipulihkan di katalog dan spec); J-T2 tidak menyebut bahwa
task-nya tanpa "Perlu review" (ADR 0062) dan menyebut tombol ⋯ yang tidak diperiksa; J-S21 menyebut header,
bukan properti PIC.

**Run penuh 1: 85 lulus, 5 gagal.**

| Penyebab | Run |
|---|---|
| Cacat aplikasi [D-42](defects.md#d-42--part-of-di-panel-properti-hanya-menampilkan-ikon-kpi-induk-tidak-bisa-dibuka): "Part of" hanya ikon, KPI induk tidak bisa dibuka | J-R2 (desktop) |
| Spec usang: Labels kosong disembunyikan dan ditambah lewat **Add property** › **Labels** (ADR 0063) | J-S11 (desktop) |
| Spec: baris Kotak masuk merender "Returns …" dua kali untuk lebar layar berbeda; spec kini memilih yang terlihat | J-S20 (desktop) |
| Spec: judul "JRN draf ‹cap run›" adalah himpunan kata dari dokumen J-W12 "JRN dok draf ‹cap run›" yang dibagikan ke divisi, sehingga pencarian supervisor benar menemukannya; judul kini "JRN draf W9 ‹cap run›" | J-W9 (desktop) |
| Spec: `setRowsPerPage` balapan dengan paginasi yang hilang saat semua baris muat di satu halaman | J-V2 (ponsel) |

Tidak ada kegagalan karena beban. Langkah foto kamera 4032×3024 sekitar 5 MB (JPEG dibuat dengan ffmpeg,
`cameraPhotoFile`) ditambahkan untuk lampiran task (J-S14 langkah 8) dan bukti KPI (J-K10 langkah 4); keduanya lulus
di desktop, J-S14 juga di ponsel. Run ulang yang diperbaiki lulus.

**Run penuh akhir, database baru dengan build akhir: 90 lulus, 0 gagal** (12,1 menit).

| Katalog | Desktop lulus/gagal | Ponsel lulus/gagal |
|---|---|---|
| Staff | 28/0 | 9/0 |
| Supervisor | 19/0 | 7/0 |
| Manager | 8/0 | 2/0 |
| Admin | 8/0 | 2/0 |
| Shell dan navigasi | 4/0 | 3/0 |

Setelah run akhir, [D-43](defects.md#d-43--pembaca-layar-menyebut-reviewer-task-sebagai-pic) (teks pembaca layar
reviewer) diperbaiki; journey yang membaca PIC atau reviewer di Detail task (J-T1, J-T2, J-V2, J-V3, J-V5, J-V6,
J-R1, J-S7, J-S11, J-S21) dijalankan ulang di build itu dan 15 run lulus.

Bukti: `/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/r4/final` (`index.html`, `results.json`, video),
run 1 dengan trace kegagalan di `/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/r4/run1`, run ulang di
`…/r4/rerun1`–`rerun3`.

## Gerbang akhir, ronde 3 setelah perbaikan D-41 (2026-12-19)

Kode setelah perbaikan D-41, `.web-dist` dibangun ulang, database dan template pool baru (`--fresh`, migrasi sampai
`000077`, `ANALYZE`). Run tertarget tempo manusiawi: J-M3, J-V2 (desktop dan ponsel), J-S8, dan J-S6 lulus; J-A3
gagal di database baru karena filter "diubah" dari ronde 2 terlalu sempit, lalu spec diubah menjadi event terbaru yang
bukan event pembuatan dan lulus di desktop dan ponsel.

Run penuh tempo manusiawi, 6 worker: **91 lulus, 5 gagal** dari 96 run, 56,9 menit. Tidak ada jawaban `5xx` di log API pool.

| Katalog | Desktop lulus/gagal | Ponsel lulus/gagal |
|---|---|---|
| Staff | 27/4 | 10/1 |
| Supervisor | 19/0 | 7/0 |
| Manager | 9/0 | 2/0 |
| Admin | 8/0 | 2/0 |
| Shell dan navigasi | 4/0 | 3/0 |

| Penyebab | Run |
|---|---|
| Spec: `waitForEvent("download")` memakai batas aksi 15 detik yang juga mencakup gerak kursor tempo manusiawi ke **More** › menu. Batas unduhan kini 60 detik; kriteria tidak berubah. Lulus sendiri dengan tempo manusiawi | J-W5, J-W12 |
| Beban 6 worker tempo manusiawi; lulus sendiri dengan tempo manusiawi | J-W2, J-W11, J-S17 (ponsel) |

Tidak ada cacat aplikasi yang tersisa dari gerbang akhir. Bukti: `/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/journeys-final3`
(`index.html`, `results.json`, video) dan run tertarget di `/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/journeys-r3`.

## Gerbang akhir, ronde 2 setelah perbaikan D-29–D-40 (2026-12-19)

Lingkungan sama dengan ronde 1, dengan kode setelah perbaikan D-29–D-40 (migrasi sampai `000077`), database dan
template pool baru, dan `ANALYZE` setelah reset dan clone. Run ulang 28 run yang gagal di ronde 1 (mode cepat):
semua lulus setelah tiga perbaikan spec (J-T2 ponsel menutup sheet sebelum memeriksa kolom, J-A2 memakai nama
aksesibel baru Antrean tinjauan dan membuka **Tampilkan detail** di ponsel, J-M1 menutup laci setelah kembali ke
beranda).

Run penuh tempo manusiawi, 6 worker: **86 lulus, 10 gagal** dari 96 run, 56,2 menit.

| Katalog | Desktop lulus/gagal | Ponsel lulus/gagal |
|---|---|---|
| Staff | 25/6 | 10/1 |
| Supervisor | 18/1 | 7/0 |
| Manager | 8/1 | 2/0 |
| Admin | 8/0 | 1/1 |
| Shell dan navigasi | 4/0 | 3/0 |

| Penyebab | Run |
|---|---|
| Cacat aplikasi [D-41](defects.md#d-41--toast-tab-closed--reopen-menutup-bar-keputusan-review) (toast menutup bar keputusan) | J-M3, J-V2, J-S8 (desktop) |
| Spec: J-S6 membaca nama aksesibel badge lama; J-A3 membuka event terbaru yang kini event pembuatan (tanpa Sebelum). Keduanya diperbaiki dan lulus di desktop dan ponsel | J-S6, J-A3 (ponsel) |
| Beban 6 worker tempo manusiawi; lulus saat dijalankan sendiri | J-W2, J-W5, J-W11, J-W12, J-S17 (ponsel) |

Run sendiri (mode cepat, satu worker) untuk 10 journey itu: J-M3, J-S8, J-V2 (desktop dan ponsel), J-S17, J-W2,
J-W5, J-W11, J-W12 lulus; J-S6 dan J-A3 lulus setelah perbaikan spec. D-29–D-40 diperbaiki; satu cacat baru, D-41.
Bukti: `/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/journeys-final2` (`index.html`, `results.json`, video).

## Gerbang akhir workspace divisi dan ruang Work (2026-12-19)

Run ini menutup [rencana workspace dan Work](../plans/implementasi-workspace-dan-work.md#verifikasi).
Katalog dan spec diperbarui ke shell baru (rail, ruang Organisasi, panel Work, laci ponsel), satu
divisi aktif, nomor task, status Backlog/Blocked/Rejected, papan tanpa ⋯ di kartu, sub-tugas, dan
Kotak masuk. Journey baru: J-S17–J-S22, J-V8, J-N4. Bagian di bawah judul ini (15 Desember) adalah
run sebelumnya.

Lingkungan:

- Database dibuat ulang dengan `scripts/reset-db.sh --fresh`: dump baru `palemo_v2`, migrasi sampai
  `000074`, lalu devseed (divisi Finance dan keanggotaan ganda) dan Operations sebagai divisi aktif
  akun dev. Pool 6 worker (`scripts/pool.sh up 6 --fresh-tpl`, port 8100–8105) dari template baru.
- API `-tags devlogin` dan build web mode development dari kode akhir (setelah thread kode selesai).
- Playwright 1.65, Chromium, **tempo manusiawi**, desktop 1280 px dan ponsel 360×780.

Total 96 run (71 desktop, 25 ponsel) dari 71 journey: **68 lulus, 28 gagal**, durasi 53,9 menit.

| Katalog | Desktop lulus/gagal | Ponsel lulus/gagal |
|---|---|---|
| Staff | 23/8 | 9/2 |
| Supervisor | 14/5 | 3/4 |
| Manager | 7/2 | 1/1 |
| Admin | 4/4 | 0/2 |
| Shell dan navigasi | 4/0 | 3/0 |

Penyebab 28 run yang gagal:

| Penyebab | Run |
|---|---|
| Cacat aplikasi, gagal juga saat dijalankan sendiri | J-A1, J-A2 (desktop dan ponsel), J-A5, J-A6, J-M1 (desktop dan ponsel), J-S4 (desktop dan ponsel), J-S10, J-S20, J-T2 (ponsel), J-V3 (desktop dan ponsel), J-V7 (desktop dan ponsel), J-V8 |
| Cacat aplikasi di bawah beban: **Decided** di Antrean tinjauan menjawab `503 query_timeout` ([D-31](defects.md#d-31--daftar-decided-di-antrean-tinjauan-timeout-di-bawah-beban)) | J-V2 (desktop dan ponsel), J-T1, J-M3, J-S8 |
| Beban 6 worker tempo manusiawi (editor Wordcraft, unduhan, toast); lulus saat dijalankan ulang sendiri | J-W2, J-W5, J-W11, J-W12, J-A3 (ponsel), J-S17 (ponsel) |

Run ulang sendiri (mode cepat, satu worker, port 8098) untuk 11 journey yang meragukan: J-A3, J-S17,
J-W2, J-W5, J-W11, J-W12, J-M3, J-S8, J-T1 lulus; J-V7 gagal di langkah 8 ([D-33](defects.md#d-33--task-rejected-menampilkan-submit-for-review-sebagai-aksi-utama));
J-V2 desktop gagal di langkah 1 karena pilihan **Rows per page** pada database dengan 33 review
menunggu (catatan skrip, bukan cacat aplikasi).

Catatan skrip dan data:

- `reset-db.sh` kini menjalankan devseed setelah migrasi dan menyimpan Operations sebagai divisi
  aktif akun dev. Tanpa itu, divisi aktif Dev Supervisor jatuh ke Finance (keanggotaan pertama
  menurut nama) dan journey supervisor tidak mulai di Operations.
- `lib/journey.ts` `nav()` dan `account()` memakai rail, panel Work, ruang Organisasi, dan laci
  ponsel **Navigation**. Pencocokan label menerima nama aksesibel yang diawali badge
  ([D-40](defects.md#d-40--nama-aksesibel-antrean-tinjauan-di-rail-diawali-koma)).
- Editor Wordcraft harus terpasang di `v2/api/.wordcraft` checkout yang menjalankan API; tanpa itu
  semua journey knowledge gagal (`/editor/` `404`).
- Bukti: `JOURNEYS_OUT=/Users/vantage/.bb/thread-storage/thr_trpg4xp4eu/journeys-final`
  (`index.html`, `results.json`, `videos/`, `shots/`, `pool/api-*.log`).

Pada 15 Desember 2026, semua journey dalam mode cepat selesai dalam 7,5 menit dengan 4 worker,
dibanding 25,4 menit dengan 1 worker.

Uji dijalankan pada 15 Desember 2026 dengan lingkungan berikut:

- Database `palemo_v2_journeys`, dibuat ulang dari dump baru `palemo_v2` (`scripts/reset-db.sh
  --fresh`) tepat sebelum run. `reset-db.sh` memundurkan `created_at` KPI seed ke 1 Januari tahun
  objective-nya, hanya di salinan uji, lalu menyalin 116 dokumen knowledge dari kunci dev ke prefix
  object store `journeys/`.
- API `palemo-api-journeys` (build `-tags devlogin`) di `http://localhost:8098`, dibangun dari kode
  terbaru, dengan build web mode development di `v2/journeys/.web-dist`.
- Playwright 1.65 dengan Chromium, 1 worker, urutan alfabetis, semua desktop 1280 px lalu ponsel
  360×780 (`@mobile`), dalam **mode tempo manusiawi**.

Total 65 run (48 desktop dan 17 ponsel) dari 48 journey: **65 lulus, 0 gagal, 0
dilewati** setelah ronde perbaikan D-21–D-27 (lihat di bawah). Sebelum ronde itu: 64 lulus, 1 gagal. Durasi seluruh rekaman 111 menit; median journey desktop sekitar 100 detik.

Run penuh pertama menghasilkan 58 run lulus dan 7 run gagal pada 6 journey. J-W3 gagal karena cacat
aplikasi, J-A8 karena ekspektasi spec yang salah, dan empat journey lainnya karena spec bergantung pada
urutan data:

- J-R1 dan J-S9 mengandaikan Dev Staff hanya anggota Operations, padahal J-A1 menambahkannya ke tim
  di divisi JRN. Spec kini memilih Operations seperti user (field Division atau **Switch division**).
- J-M1 (ponsel) mengandaikan nilai Q3 seed 3.7, padahal J-V0b mengubahnya sebelum proyek ponsel
  berjalan. Spec kini membuka KPI berisiko pertama yang punya tren, lalu mencocokkan tren dan
  realisasi terakhir dengan tabel periode di halaman yang sama.
- J-V4 bergantung pada KPI seed yang butuh realisasi, padahal J-K6 sudah mengisinya. Spec kini
  menyiapkan datanya lewat UI dengan **Delete actual** pada periode Oct dan Nov 2026.
- J-A8 mencari tautan **Set up organization** untuk platform owner. Menurut [peta layar per journey](../plans/web-screen-map.md), layar
  itu hanya untuk pemilik organisasi Ecopa yang masuk pertama kali lewat SSO, jadi langkah itu
  dihapus dan alurnya dicatat sebagai belum teruji.

Kelima spec itu (J-A8, J-M1, J-R1, J-S9, dan J-V4; 7 run) direkam ulang dalam mode manusiawi
setelah perbaikan, pada database yang sama tanpa reset. Kriteria berhasil tidak dilemahkan. J-W3
tetap gagal karena cacat aplikasi [D-21](defects.md#d-21--task-project-yang-dibatalkan-tetap-tampil-sebagai-pekerjaan-terbuka-di-my-work).

| Kelompok (bagian katalog) | Lulus | Gagal |
|---|---|---|
| navigasi | 5 | 0 |
| staff | 19 | 0 |
| supervisor | 19 | 0 |
| manager | 12 | 0 |
| admin | 10 | 0 |

## Ronde perbaikan D-21–D-27 (2026-12-15)

Delapan journey yang terkait cacat D-21–D-27 direkam ulang dalam mode manusiawi pada database uji yang
di-reset (`scripts/reset-db.sh`) dan dimigrasi ke versi 38 (`000038_tasks_assignee_closed_index`, hanya di
salinan uji), dengan API dan web hasil build ronde ini: J-W3, J-V3, J-S8, J-V7, J-A2, J-A7, J-K9, dan J-W1,
di desktop dan di ponsel untuk yang bertanda `@mobile` (J-V3, J-V7, J-A2, J-W1). Hasil: **12 dari 12 run
lulus**. Run desktop J-V7 pertama gagal setelah semua langkah lulus karena file trace Playwright
terpotong (galat harness, bukan aplikasi); run ulang lulus.

Spec yang diubah memakai jalur baru tanpa melemahkan kriteria:

- J-V3 langkah 3 membuka task dari panel "Open tasks · Dev Staff" di Workload, bukan Open pages (D-22).
- J-S8 langkah 7 dan J-V7 langkah 8 membuka task dari My work › Due "Done or rejected", dan memeriksa
  bahwa kartunya tampil tepat sekali dengan status Done atau Rejected (D-23).
- J-A2 langkah 4 dan J-A7 langkah 6 membuka Log audit lewat menu baris User › "Aktivitas" dan memeriksa
  filter User berisi nama user itu (D-24).
- J-K9 langkah 5 memeriksa toast persis "New 0 · Updated 1", sama dengan pratinjau (D-25).
- J-W1 langkah 3 memeriksa bahwa toast task supervisor tidak tampil lagi setelah keluar (D-26); langkah
  ini juga lulus dalam mode cepat, tempat cacat itu dulu terlihat.
- J-W3 tidak diubah; langkah 6 kini lulus (D-21).

D-27 diuji di luar journey dengan `journeys/regression/D-27-user-row-menu.spec.ts`
(`bun run test:regression`): uji itu gagal sebelum perbaikan dan lulus sesudahnya.

## Ronde rapikan Wordcraft dan halaman divisi (2026-12-15)

Chrome Wordcraft yang menduplikasi bar atas disembunyikan (title bar dipotong, tab File ditutup,
Mailings disembunyikan, `uiScale = 100`), Undo dan Redo pindah ke bar atas Palemo, template SOP/Guide
mengikuti bahasa UI, dan tombol header **Edit vision and mission** pindah ke **⋯** dengan satu
**Show more** untuk blok visi dan misi. J-K1 kini memakai aksi di tempat.

| ID | Perubahan | Mode | Desktop | Ponsel |
|---|---|---|---|---|
| J-W6 | tetap | cepat | lulus (36 s; 8/8 langkah) | lulus (31 s) |
| J-W9 | tetap | manusiawi | lulus (203 s) | lulus (178 s) |
| J-K1 | diubah: Edit vision, Add mission di header; tanpa tombol header gabungan | manusiawi | lulus (81 s) | – |

Run cepat J-W6 desktop terakhir ditandai gagal oleh Playwright hanya karena berkas trace di
`test-results` bersama terhapus run thread lain (ENOENT); semua langkahnya lulus dan run cepat
sebelumnya lulus penuh. Video J-W6 di galeri berasal dari mode cepat.

## Ronde Wordcraft seperti Google Docs (2026-12-15)

Journey knowledge ditulis ulang untuk editor layar penuh, simpan otomatis, menu **⋯**, tampilan baca
baru, dan draf privat, lalu direkam dalam mode manusiawi pada salinan uji yang dimigrasi ke versi 39
(`000039_knowledge_drafts_working_copy`). `scripts/reset-db.sh` kini menjalankan migrasi pada salinan
uji setelah restore, karena biner API tidak memigrasi sendiri. Hasil: **9 dari 9 run lulus**.

| ID | Perubahan | Desktop | Ponsel |
|---|---|---|---|
| J-W1 | diubah: kolom baca, grup "Used in" | lulus (3,3 m) | lulus (3,1 m) |
| J-W2 | ditulis ulang: New document › SOP, Share › Publish, ⋯ › Link to work, Version history | lulus (3,9 m) | – |
| J-W5 | ditulis ulang: SOP disiapkan lewat New document, unduh lewat ⋯ | lulus (2,2 m) | – |
| J-W6 | ditulis ulang: fokus otomatis, Recently opened, versi per sesi, hapus lewat ⋯ | lulus (2,8 m) | lulus (1,8 m) |
| J-W8 | ditulis ulang: New document › Guide, Share › Publish | lulus (3,3 m) | – |
| J-W9 | baru: draf privat, filter Show = My drafts, publikasi | lulus (3,4 m) | lulus (3,0 m) |

Setelah rekaman, kursor template dipindah ke paragraf pertama di bawah heading pertama. J-W5 dan J-W8
lulus ulang dalam mode cepat dengan perubahan itu. Langkah 1 J-W2 juga lulus, tetapi langkah 2 gagal
dengan `403` pada `POST /kpis/{id}/knowledge-links` setelah API harness diganti biner dari pekerjaan
PIC/reviewer task (`000040`, sedang berjalan di thread lain); kegagalan yang sama terjadi dengan build
web sebelum perubahan kursor.

## Ronde PIC majemuk, reviewer task, dan Board (2026-12-15)

Fitur task dengan beberapa PIC, reviewer khusus per task, dan tampilan Board diuji dalam mode manusiawi
pada database uji yang di-reset (`scripts/reset-db.sh`, migrasi sampai `000040_task_kpi_pics_reviewers`
versi yang sudah diperbaiki; tidak ada KPI dengan `pic_id` tanpa baris `kpi_pics`), dengan API dan web hasil
build ronde ini. 22 journey, 29 run (22 desktop, 7 ponsel): **29 lulus**. J-T2 desktop dan ponsel sempat
gagal karena cacat [D-28](defects.md#d-28--menu-move-to-di-board-membuat-halaman-gagal-dimuat) dan lulus setelah
perbaikannya.

Spec yang diubah mengikuti istilah dan kontrol baru tanpa melemahkan kriteria:

- "Assignee" menjadi "PIC"; field PIC (dan "Person in charge" di formulir KPI) kini pemilih orang majemuk
  berbentuk chip. Helper `journeys/lib/people.ts` (`pickPeople`, `dropPeople`, `picSummary`) memilih orang
  lewat combobox atau drawer ponsel dan memeriksa chip "Remove ‹nama›".
- Bila spec dulu mengganti penerima, kini PIC lama dihapus dan jumlah chip diperiksa, agar task tetap punya
  satu PIC seperti sebelumnya (pembuat yang terisi otomatis dihapus: J-A6, J-R2, J-V3, J-V4, J-V5, J-V6,
  J-W1, J-W3).
- Tampilan PIC diperiksa lewat teks "PIC: ‹nama›" (J-A6, J-R1, J-S7, J-V3, J-V6), termasuk PIC KPI di
  J-K2, J-R2, J-S9, dan J-V4.
- "Edit assignee and dates" menjadi "Edit PIC and dates" dengan tombol "Save"; Activity memeriksa "PIC"
  (J-R1, J-V3). "Notes for the assignee" menjadi "Notes for the PIC" (J-S6, J-S8, J-V2, J-V7).
- J-V5, J-W3, dan J-T2 menerima field Division yang tampil sebagai teks bila supervisor hanya punya satu
  divisi, dan membuka "Create project" dari area utama (tab Open pages bisa bernama sama).

## Tautan, komentar, dan watermark di editor knowledge (2026-12-15)

J-W10, J-W11, dan J-W12 baru dan diuji di desktop dalam mode cepat lewat pool (database dimigrasi sampai
`000041_knowledge_comments`): **3 dari 3 lulus**. Satu cacat tata letak ditemukan dan diperbaiki sebelum run
final: di 1280 px nilai "Has open comments" meluber ke field Division; pencarian kini berada di baris
sendiri dan empat filter di baris berikutnya. Watermark di PDF dan DOCX diperiksa dari file unduhan:
`pdftotext` pada PDF draf memuat "DRAFT", dan DOCX draf maupun DOCX terbit tidak memuat
`PowerPlusWaterMarkObject`.

## Status per journey

Video berada di `videos/` di direktori output, dengan pola nama `ID-JUDUL-LEBAR.mp4` (`LEBAR` 1280
atau 360). Kolom **Perubahan** menunjukkan apakah journey baru, ditulis ulang, atau tidak diubah
isinya di ronde ini. Durasi diukur dalam mode manusiawi.

| ID | Kelompok | Perubahan | Desktop | Ponsel | Cacat terkait |
|---|---|---|---|---|---|
| J-N1 | navigasi | ditulis ulang | lulus (102 s) | lulus (104 s) | – |
| J-N2 | navigasi | ditulis ulang | lulus (36 s) | lulus (38 s) | – |
| J-N3 | navigasi | baru | lulus (82 s) | – | – |
| J-S1 | staff | ditulis ulang | lulus (109 s) | lulus (108 s) | – |
| J-S7 | staff | diubah (PIC) | lulus (46 s) | – | – |
| J-S3 | staff | tetap | lulus (53 s) | lulus (52 s) | – |
| J-S4 | staff | tetap | lulus (61 s) | lulus (61 s) | – |
| J-S6 | staff | diubah (PIC) | lulus (141 s) | – | – |
| J-S8 | staff | diubah (PIC) | lulus (204 s) | – | D-23 (diperbaiki) |
| J-S9 | staff | diubah (PIC) | lulus (39 s) | – | – |
| J-K3 | staff | tetap | lulus (44 s) | lulus (48 s) | – |
| J-K8 | staff | diubah (PIC) | lulus (120 s) | – | – |
| J-W1 | staff | diubah (PIC) | lulus (197 s) | lulus (199 s) | – |
| J-W2 | staff | tetap | lulus (223 s) | – | – |
| J-W6 | staff | ditulis ulang (Wordcraft) | lulus (163 s) | lulus (105 s) | – |
| J-W5 | staff | ditulis ulang (Wordcraft) | lulus (130 s) | – | – |
| J-W9 | staff | baru (Wordcraft) | lulus (197 s) | lulus (176 s) | – |
| J-W10 | staff | baru (tautan dari editor) | lulus cepat (56 s) | – | – |
| J-W11 | staff, supervisor | baru (komentar) | lulus cepat (72 s) | – | – |
| J-W12 | staff | baru (watermark draf) | lulus cepat (58 s) | – | – |
| J-K1 | supervisor | diubah: Edit vision dan Add mission di tempat (2026-12-15) | lulus (81 s) | – | – |
| J-V0 | supervisor | diubah (PIC) | lulus (134 s) | – | – |
| J-V0b | supervisor | tetap | lulus (48 s) | – | – |
| J-K5 | supervisor | tetap | lulus (115 s) | – | – |
| J-K6 | supervisor | tetap | lulus (52 s) | lulus (71 s) | – |
| J-V2 | supervisor | diubah (PIC) | lulus (84 s) | lulus (82 s) | – |
| J-V3 | supervisor | diubah (PIC) | lulus (157 s) | lulus (162 s) | D-22 (diperbaiki) |
| J-V4 | supervisor | diubah (PIC) | lulus (97 s) | – | – |
| J-V5 | supervisor | diubah (PIC) | lulus (181 s) | – | – |
| J-V6 | supervisor | diubah (PIC) | lulus (84 s) | lulus (86 s) | – |
| J-V7 | supervisor | diubah (PIC) | lulus (153 s) | lulus (149 s) | D-23 (diperbaiki) |
| J-W3 | supervisor | diubah (PIC) | lulus (187 s) | – | D-21 (diperbaiki) |
| J-W7 | supervisor | baru | lulus (99 s) | – | – |
| J-W8 | supervisor | ditulis ulang (Wordcraft) | lulus (192 s) | – | – |
| J-T1 | supervisor | baru | lulus (214 s) | – | – |
| J-T2 | supervisor | baru | lulus (184 s) | lulus (204 s) | D-28 (diperbaiki) |
| J-M1 | manager | ditulis ulang, menyerap J-K4 | lulus (57 s) | lulus (64 s) | – |
| J-M6 | manager | baru | lulus (39 s) | – | – |
| J-R1 | manager | diubah (PIC) | lulus (149 s) | lulus (143 s) | – |
| J-R2 | manager | diubah (PIC) | lulus (95 s) | – | – |
| J-K2 | manager | diubah (PIC) | lulus (187 s) | – | – |
| J-K9 | manager | diubah (D-25) | lulus (132 s) | – | D-25 (diperbaiki) |
| J-M2 | manager | tetap | lulus (55 s) | – | – |
| J-M5 | manager | tetap | lulus (94 s) | – | – |
| J-M3 | manager | diubah (PIC) | lulus (96 s) | – | – |
| J-M4 | manager | ditulis ulang | lulus (206 s) | – | – |
| J-W4 | admin | ditulis ulang | lulus (145 s) | – | – |
| J-A1 | admin | tetap | lulus (97 s) | – | – |
| J-A2 | admin | diubah (D-24) | lulus (104 s) | lulus (103 s) | D-24 (diperbaiki) |
| J-A6 | admin | diubah (PIC) | lulus (164 s) | – | – |
| J-A7 | admin | diubah (D-24) | lulus (150 s) | – | D-24, D-27 (diperbaiki) |
| J-A3 | admin | tetap | lulus (47 s) | lulus (52 s) | – |
| J-A5 | admin | tetap | lulus (71 s) | – | – |
| J-A8 | admin | baru | lulus (55 s) | – | – |

## Catatan data dan skrip

- Spec memakai akun dev, akun seed kedua dalam role yang sama (mis. W2 Smoke Staff dan W2 Smoke Sup
  di Operations), user dari divisi lain, atau user JRN yang dibuat journey. Akun kedua mencegah tab
  **Open pages** milik akun dev tergeser saat journey lain memakai akun yang sama.
- J-K2, J-K9, dan J-M4 meminta admin membuat divisi JRN di awal journey, karena manager tidak bisa
  membuat divisi. File Excel dibuat di spec dari template atau hasil ekspor dengan pustaka `exceljs`
  (`devDependency` di `v2/journeys`). Business Development hanya dibaca.
- J-M1 dan J-M6 memeriksa peringkat risiko di tabel Divisions. Aplikasi mengurutkan tabel secara tetap
  (terlambat, lalu berisiko, lalu nama) dan menjelaskannya di bantuan **Sort order**; pengurutan
  menurut capaian tidak tersedia.
- J-M4 memisahkan dua project selesai dengan filter divisi, bukan rentang tanggal, karena tanggal
  selesai selalu tanggal saat **Complete project** diklik.
- J-W4 mengganti zona waktu organisasi dari WIB ke WITA selama sekitar 10 detik lalu
  mengembalikannya, juga bila langkah di tengah gagal. Batas "hari ini" hanya berbeda antara 00.00 dan
  01.00 WITA, sehingga spec memeriksa waktu event audit yang sama dalam kedua zona.
- J-W1 hanya bisa memeriksa batas visibilitas dari satu sisi: seed tidak punya knowledge di luar
  Operations. Draf privat (terlihat hanya oleh pembuatnya) diuji J-W9. J-W8 memeriksa sisi sebaliknya dengan
  `e2eb.staff2@palemo.test`, satu-satunya staff seed di luar Operations; divisinya berstatus
  diarsipkan.
- J-V5: supervisor hanya bisa memilih reviewer dari divisinya sendiri
  (`api/internal/users/people.go:70-78`), sehingga reviewer project yang ditunjuk adalah supervisor
  Operations kedua.
- J-N2 menekan tombol Back mouse lewat sesi CDP (`Input.dispatchMouseEvent`, `button: "back"`),
  karena Chromium headless mengabaikan `Alt+ArrowLeft`, dan memeriksa bahwa alamat benar-benar
  berubah.
- J-W2 menambah satu tautan knowledge ke KPI seed "Tiket selesai tepat waktu" per run. Satu KPI
  menampung maksimal 10 tautan, jadi reset database sebelum sekitar 10 run berturut-turut.
- J-V2 memakai dua review seed non-JRN per run; 12 tersisa setelah reset.
- Kotak caption rekaman menempati pojok kanan bawah (kadang kiri atas), area yang sama dengan toast.
- `scripts/lint-goto.sh` lulus (54 file), `npx tsc --noEmit -p .` bersih, dan `bun run
  lint:comments` lulus.
