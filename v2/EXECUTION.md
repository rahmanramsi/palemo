# Eksekusi Palemo v2 — gelombang 1 sampai 5

## Mandat (2026-12-11)
Pemilik produk meminta v2 dikerjakan sampai gelombang 5 **tanpa menunggu instruksi atau chat
darinya lagi**. Thread koordinator (`thr_7yu9vzp8fd`) menjalankan setiap gelombang di subthread
yang memakai bb workflows, memverifikasi hasilnya sendiri, lalu memulai gelombang berikutnya.

Aturan yang tetap berlaku selama mandat ini:
- Keputusan di `v2/api/PLAN.md`, `v2/web/PLAN.md`, dan keputusan desain di `v2/web/UX-GUIDELINES.md` diikuti.
  Hal baru yang belum diputuskan: ambil pilihan yang paling mudah diubah nanti, catat di
  laporan gelombang dan di bagian "Keputusan yang diambil tanpa pemilik" di bawah. Jangan
  berhenti menunggu jawaban.
- **Tidak ada commit atau push** (tidak diminta pemilik). Semua pekerjaan di checkout proyek
  yang sama (`env_9k6jqn8awh`); API hanya di `v2/api`, web hanya di `v2/web`.
- Hanya lokal. Postgres v2 di port 55432; Postgres 16 lama (5432) dan aplikasi lama tidak
  disentuh.
- Tes lean: API hanya tes keamanan inti; web tanpa tes (typecheck, lint, build, cek manual).

## Gelombang

| # | API (`v2/api`) | Web (`v2/web`) | Gerbang masuk |
|---|---|---|---|
| 1 | Fase 0 + draf `openapi.yaml` + migrasi fase 1–3 + RLS | W0 kerangka Bun + W1 tema & shell | — |
| 2 | Fase 1 (tenant, user, org, division_supervisors, session, authz, audit, idempotency, rate limit) + 1b (`/me`, penyajian SPA, `/client-errors`, `/events`) | W2 login dev, `/me`, Organisasi, User | Gelombang 1 lulus verifikasi |
| 3 | Fase 2 (visi/misi, objective, KPI + bobot + PIC + aktual otomatis, project + template, task, task lepas, checklist, people) | W3 Divisi saya, Project, Pekerjaan saya, Detail task | Gelombang 2 lulus |
| 4 | Fase 3 review, 4 timer, 6 knowledge, 7 audit view (paralel di dalam workflow) | W4 review, W5 timer, W7 knowledge, W8 audit | Gelombang 3 lulus |
| 5 | Fase 5 dashboard + fase 8 Ecopa | W6 dashboard + W9 login Ecopa | Gelombang 4 lulus |

Satu subthread API dan satu subthread web per gelombang, masing-masing menjalankan bb workflow.
Web memakai kontrak `openapi.yaml` (Orval) dan boleh mulai dari mock selama endpoint belum ada.

### Evaluasi akhir setelah gelombang 5 (permintaan pemilik, 2026-12-11)
Setelah gelombang 5 lulus, jalankan satu putaran evaluasi + perbaikan (subthread dengan bb workflows):
- **Web, UI/UX:** setiap layar diperiksa terhadap `v2/web/UX-GUIDELINES.md` ([UX: Checklist review](docs/design/review-checklist.md),
  §13 keputusan), `v2/web/research/react-best-practices.md`, dan skill PLAN §10:
  - `better-interface` (aksesibilitas, layout, tulisan, tipografi, warna);
  - `fix-layout-shift`, `break-ui`, `interrupt-ui`, `mobile-native`;
  - kontras, keyboard, dan pembaca layar.
  Cek juga konsistensi lintas layar, en/id, terang/gelap, lebar ponsel dan desktop, serta bundle
  per rute.
- **API:** diperiksa terhadap `v2/api/research/go-best-practices.md`,
  `api-best-practices.md`, PLAN §2a/§2c, dan checklist `specs/05`. Fokusnya keamanan, tenant,
  N+1/unbounded read, konsistensi kontrak, dan pesan error.
- **Lintas sisi:** semua jurnal per role (§3 PLAN API) dicoba ujung ke ujung terhadap API nyata.
- **Hasil:** temuan diperbaiki, lalu koordinator memverifikasi sendiri dan menulis laporan
  evaluasi.

### Aturan proses: penempatan UI dan reviewer buta brief (2026-12-12, setelah temuan pemilik)
Pemicu: form pengaturan organisasi menumpuk di bawah tabel divisi. Penyebabnya, brief koordinator
menentukan layarnya, dan evaluasi akhir tidak punya dimensi arsitektur informasi (IA).
1. **Brief fitur tidak menentukan layar.** Brief hanya menjelaskan kemampuan, role, dan data.
   Penempatan diambil dari peta layar `v2/web/PLAN.md` §4 dan aturan IA di `UX-GUIDELINES.md`.
   Fitur baru wajib punya entri di §4 sebelum dibangun.
2. **Setiap putaran review dan evaluasi wajib punya reviewer buta brief.** Reviewer ini hanya
   menerima aplikasi yang berjalan dan pedoman, tanpa brief koordinator, dan wajib mencakup IA:
   satu tujuan per halaman, pengaturan terpisah dari daftar, kedalaman navigasi, dan konsistensi pola
   antarlayar.
3. **Checklist review UX memuat bagian navigasi dan arsitektur informasi**, sehingga setiap gelombang web memeriksanya.
4. **Teks UI berbahasa aplikasi, bukan percakapan** (temuan pemilik 2026-12-12: "As of … · 94.8% of 2026
   elapsed"). Pakai label + nilai; penjelasan sistem dipindah ke tooltip/bantuan; presisi secukupnya.
   Aturannya di `UX-GUIDELINES.md` "Penulisan UI", dan diperiksa reviewer buta brief di setiap putaran.
5. **Field konsisten dan tanpa picker bawaan browser (K-UX16, keputusan pemilik 2026-12-12).** Semua
   field memakai primitif shadcn (Select, Combobox, DatePicker = Calendar + Popover/Drawer) dengan satu
   token radius. Dijaga otomatis oleh aturan ESLint yang melarang `<select>`, `<input type=date…>`,
   dan override `rounded-*` pada field di luar `src/components/ui`.
6. **Temuan dari pemilik selalu memperbaiki proses** (aturan, checklist, template brief), tidak
   hanya kasusnya.
7. **Fitur diterima lewat uji journey, bukan uji layar** (arahan pemilik 2026-12-13: "pastikan UI/UX
   terintegrasi dengan mudah, user bisa mencapai tujuan yang diinginkan"). Setiap putaran web wajib
   punya daftar journey per role (tujuan nyata pengguna). Reviewer buta brief menjalankannya di
   browser **mulai dari beranda setelah login, tanpa mengetik URL**, hanya lewat navigasi, tautan, dan
   pencarian, lalu melaporkan: tercapai/tidak, jumlah langkah, titik buntu, tempat ragu, dan teks yang
   membingungkan. Journey yang gagal, butuh URL manual, atau punya jalan buntu = temuan **high**.
   Setiap fitur baru wajib punya **titik masuk** di tempat pengguna sudah bekerja (mis. pengingat
   check-in KPI di Pekerjaan saya), bukan hanya layar yang bisa dicapai lewat link.

## Gerbang verifikasi (diperiksa koordinator sendiri, bukan hanya dari laporan)
- API: `gofmt -l` kosong, `go vet`, golangci-lint, `govulncheck`, `sqlc vet`, `sqlc diff`,
  `go test -race` (tes keamanan) hijau, migrasi up/down/up, `openapi.yaml` valid, `/health` 200.
- Web: `bun run typecheck`, `bun run lint`, `bun run build` hijau; shell/layar dicek di lebar
  ponsel dan desktop, en/id, terang/gelap (screenshot).
- Journey gelombang itu dicoba end-to-end lewat API dan UI.

## Batas yang diketahui
- **Ecopa (gelombang 5):** standar dicek ulang dari sumber kanonik dulu. Go-live butuh
  registrasi dan kredensial dari Ecopa yang tidak tersedia; implementasi diuji dengan IdP OIDC
  lokal. Status akhir fase 8: "siap diuji dengan Ecopa", bukan "live".
- Tujuan tiap role masih draf dan belum dikonfirmasi pengguna nyata.

## Keputusan yang diambil tanpa pemilik
- 2026-12-11 — K-UX1–15 memakai usulan riset; K-UX2: DM Sans (teks) + Manrope (judul & angka),
  mengikuti D1. K-UX13 kemudian diputuskan pemilik: tandai field **wajib**.

- 2026-12-11 — Ecopa (dari `v2/api/ECOPA.md` §14, E1–E17 diikuti kecuali di bawah):
  E1 PKCE hanya bila diiklankan discovery (K4 direvisi); E2 registrasi awal lewat CLI server;
  E11 email unik hanya untuk akun non-Ecopa (diterapkan di migrasi gelombang 1);
  `ecopa_sub` unik **per tenant** `(tenant_id, ecopa_sub)`, bukan global (satu orang Ecopa bisa di
  beberapa organisasi, D2) — koreksi subthread API atas usulan koordinator;
  E12 audit tingkat instance di `platform_audit_events`.
  **E10 ditolak koordinator:** standar Ecopa mewajibkan retensi audit per organisasi (default 365,
  30–3650), jadi fase 8 membangun pengaturan + job pemangkasan (River) lewat fungsi milik owner.

- 2026-12-11 — Riset API (`v2/api/research/api-best-practices.md`): usulan P0–P2 diadopsi ke
  PLAN §2c. Keputusan yang diminta riset diambil koordinator: staff/supervisor hanya membaca
  divisinya; session idle 60 menit + absolut 12 jam; retensi audit mengikuti Ecopa (default 365)
  tanpa partisi; objective tahun lalu read-only kecuali admin.

- 2026-12-11 — Web gelombang 1: bundle awal 211,7 kB gzip diterima sebagai baseline W0/W1
  (shell + shadcn/Base UI + Query/Router + Lingui). Target gelombang 2–3: lazy-load sheet,
  menu, drawer, dan rute berat; laporkan selisih tiap gelombang. Tema (`light|dark|system`)
  = preferensi per user lewat `PATCH /me`; tone = pengaturan tenant (K-UX3), read-only di `/me`,
  diubah admin lewat pengaturan organisasi (dirinci 2026-12-11 atas celah kontrak dari web W2).

- 2026-12-11 — Gerbang gelombang dilonggarkan setelah pemilik bertanya kenapa gelombang 3 baru
  jalan: API dan web masing-masing lanjut ke gelombang berikutnya begitu gelombang **sisi itu
  sendiri** lulus verifikasi koordinator. API tetap berurutan karena fase saling bergantung;
  web boleh mendahului satu gelombang dengan membangun terhadap kontrak `openapi.yaml`, lalu
  diuji nyata begitu endpoint siap. Gelombang dianggap selesai setelah kedua sisi lulus.

- 2026-12-11 — Setelah API gelombang 3:
  - **Zona waktu:** tambah `tenants.timezone` (IANA, default `Asia/Jakarta`, diubah admin lewat
    `PATCH /tenant`) dan pakai untuk `due`/minggu/risiko, menggantikan UTC+7 tetap. Aditif dan
    mencegah migrasi data kelak.
  - **Project tertutup:** task dan checklist di project selesai/batal juga diblokir
    (`409 project_closed`), selaras dengan aturan project itu sendiri.
  - **Request batal dari klien:** dicatat sebagai info, bukan 500 ERROR.
  - **Kunci baris:** project dikunci `FOR SHARE` saat membuat task, sama seperti KPI.
  - **Filter `?risk=`:** agregasi langsung cukup untuk v1 (36 ms pada 190 ribu task); tidak dimaterialisasi.
  - **Editor knowledge (W7):** textarea Markdown + pratinjau `SafeMarkdown`, tanpa editor kaya.
    Paling ringan dan mudah diganti.

- 2026-12-11 — Pertanyaan terbuka API gelombang 4:
  - **Menutup project yang masih punya review pending:** ditolak dengan
    `409 project_has_pending_reviews`. Timer yang berjalan di task project itu dihentikan otomatis
    (diaudit). Tidak ada data review yang diubah diam-diam.
  - **Approve task di KPI tahun lalu:** diblokir kecuali untuk admin (`403 objective_year_closed`),
    selaras dengan objective tahun lalu.
  - **Pencarian `q` berdasarkan email di `/people`:** diterima, karena hanya untuk user yang memang
    sudah terlihat oleh pemanggil dan email tidak dikirim.
  - **Picker reviewer:** boleh menampilkan manager/admin (nama saja) ke staff.
  - **Denormalisasi `knowledge_shares`:** tidak dilakukan untuk v1.
  - **Fungsi pencarian `SECURITY DEFINER`:** diterima setelah ditinjau koordinator. Tenant diambil
    dari `app_current_tenant_id()` (bukan parameter), hanya mengembalikan id, dan dibatasi.

- 2026-12-11 — Setelah web gelombang 4:
  - **Zona waktu tampilan:** semua tanggal dan waktu di UI memakai zona waktu organisasi
    (`Tenant.timezone`), bukan zona waktu browser. Ini selaras dengan perhitungan due/risiko di server.
  - **Flag izin divisi:** `Division.permissions` (`can_edit`, `can_create_objective`,
    `can_manage_supervisors`) ditambah API di gelombang 5, lalu web berhenti meniru aturan API.
  - **CLS 0,16 di filter knowledge (ponsel):** tidak diterima, karena batasnya 0,1. Diperbaiki di
    web gelombang 5 bersama picker "Bagikan ke" yang menutupi label.
  - **Timer dari perangkat lain:** sinkron saat fokus atau refetch tiap 5 menit. Cukup untuk v1.
  - Jumlah 13 agen (lebih dari sekitar 10) diterima, karena berasal dari follow-up kontrak.

- 2026-12-11 — Setelah API gelombang 5:
  - **Menghapus project `completed`:** dibatasi ke manager/admin, sama seperti reopen. Dikerjakan
    di putaran evaluasi.
  - **Auto-complete project:** tidak ada untuk v1.
  - **Rumus aktual KPI yang tertulis di 5 query:** disatukan di putaran evaluasi.
  - **Baseline `oasdiff`:** diperbarui koordinator ke kontrak gelombang 5. Semua perubahan
    setelahnya harus aditif terhadap kontrak v1 ini.
  - **Webhook/logout server-ke-server yang kena rate limit:** dijawab 503 + `Retry-After`, bukan 429.
    Diterima, supaya Ecopa tidak membuang event.

- 2026-12-12 — **Workspace tabs** (riset `v2/web/research/workspace-tabs.md`, `thr_8ef9cp7vzj`; ditinjau
  koordinator). Keputusan:
  - **WT-1:** dibangun.
  - **WT-2 (menyimpang dari rekomendasi riset):** setiap halaman yang dibuka dari navigasi atau link
    record **masuk/mengaktifkan tab**, seperti aplikasi lama yang diminta pemilik. Dedup memakai
    `routeId+params`, jadi navigasi ke halaman yang sudah terbuka hanya mengaktifkan tabnya.
    Back/Forward mengikuti history browser.
  - **WT-3:** Ctrl/Cmd/klik tengah tetap milik browser.
  - **WT-4:** batas 8 (konstanta).
  - **WT-5:** saat penuh, tutup LRU yang tidak di-pin dan bersih + Urungkan; tolak bila semua di-pin.
  - **WT-6 (menyimpang dari rekomendasi riset):** dipersist lewat API `GET/PUT /me/workspace-tabs`
    (ETag/If-Match, RLS, allowlist route), agar setara dengan aplikasi lama (lintas sesi/perangkat).
    State UI tidak diaudit, karena bukan mutasi bisnis.
  - **WT-7:** judul diturunkan dari route/cache, tidak disimpan.
  - **WT-8:** state dijaga lewat URL + cache + scroll, tanpa `<Activity>`.
  - **WT-9:** strip hanya di `lg` ke atas; di ponsel ada daftar "Halaman terbuka" di sheet Lainnya.
  - **WT-10:** reorder lewat drag native (tanpa library) **dan** menu pindah kiri/kanan (SC 2.5.7).
  - **WT-11:** tanpa pintasan global.
  - **WT-12:** `lg`.
  - **WT-13:** tanpa saklar per user di v1.
  - **WT-14:** PLAN §4 diperbarui koordinator (permintaan pemilik).
  - **WT-15 (paritas aplikasi lama):** banyak halaman terbuka bersamaan sebagai tab terpisah. Satu tab per `routeId+params`, jadi tiap proyek/tugas/dokumen detail punya tab sendiri. Formulir "baru" (draf pengetahuan, proyek baru) membuka tab baru setiap kali, seperti di aplikasi lama. Hanya tab aktif yang dirender, juga seperti aplikasi lama. Batas di aplikasi lama adalah setelan tenant `workspace_tab_limit` (bawaan 8); v2 tetap memakai konstanta 8 (WT-4) karena lebih mudah dibalik: setelan tenant bisa ditambahkan nanti secara aditif.
  - **Pola ARIA:** `<nav>` + link + `aria-current`, bukan `tablist`. Anggaran ≤ 4 kB gzip di entry.
  - **Urutan kerja:** API dikerjakan sekarang (hanya `v2/api`). Web dikerjakan setelah thread IA
    `thr_jt5brnq4xr` selesai, karena sama-sama menyentuh shell.

## Log gelombang
- Gelombang 1 — dimulai 2026-12-11: API `thr_ba2v6k34n2`, Web `thr_pqtgaesd5t`; paralel: rencana Ecopa v2 `thr_gdaajt8yxu` (dokumen `v2/api/ECOPA.md`).
- Gelombang 1 Web — lulus verifikasi koordinator: typecheck 0, lint 0, build 0; tidak ada
  `dangerouslySetInnerHTML`; pratinjau role dev tidak ada di `dist`. Sisa: cek perangkat nyata
  dan pembaca layar (manual), warning babel Lingui saat build (diketahui, tidak memblokir).
- Gelombang 1 API — lulus verifikasi koordinator (log `coord-api-w1/`): `make check` 0
  (gofmt, vet, golangci-lint, govulncheck, sqlc vet/diff, OpenAPI validate/lint/breaking/diff),
  `go test -race -count=1` 0, migrasi down 5 → up → versi 5, `/livez` 200, `/readyz` 200, path
  `/api/v1` belum diimplementasi → problem+json + `no-store` + `nosniff` + `X-Request-Id`.
  Penyimpangan diterima: aturan `sqlc vet` diganti regex `WHERE tenant_id = $n` (aturan PLAN
  terbukti tidak efektif); tool di `tools.mod`; timeout role di script init; timeout → 503.
  Keputusan subthread diterima (paling mudah dibalik): status task
  `todo|in_progress|review|revision|done|rejected`, project `active|completed|cancelled`,
  bobot KPI integer 1–100 dibagi rata, 428 bila `If-Match` hilang, enum = text + CHECK.
  Temuan low + sisa §2c dibawa ke gelombang 2.
- Gelombang 2 — dimulai 2026-12-11: API `thr_z7utkqypy7`, Web `thr_rd4c2e6zjf`.
- Gelombang 2 Web — lulus verifikasi koordinator (log `coord-web-w2/`): typecheck/lint/build 0;
  initial JS 211,7 → 160,7 kB gzip; login dev hanya lewat `import.meta.env.DEV` + lazy import,
  tidak ada di `dist`; tidak ada `dangerouslySetInnerHTML`; storage browser hanya preferensi
  non-rahasia + role pratinjau dev. E2E admin terhadap API dev nyata lulus (laporan subthread,
  `thr_rd4c2e6zjf/e2e.md`). Celah kontrak (division_ids user, filter divisi/role, Tenant.version,
  team_count, kode problem) diteruskan ke API gelombang 2; sisi web menyusul di gelombang 3.
- Gelombang 2 API — lulus verifikasi koordinator (log `coord-api-w2/`): `make check` 0,
  `go test -race -count=1 -tags devlogin` 0, DB dev versi 7. Binary produksi hanya memuat
  wrapper hasil generate + stub 404 untuk dev-login (tanpa lookup SQL). Overhead RLS ≤ +1,3% p50.
  Diterima: query principal tulis tangan (batch pgx, filter tenant eksplisit); 501 hanya di
  components; keputusan subthread (kuota rate limit, nonaktif = hapus keanggotaan, cursor tanpa
  tanda tangan + cek ulang visibilitas, duplikat nama → 409).
  **Wajib sebelum deploy pertama:** harness migrasi mendukung `CONCURRENTLY`; fungsi lookup dev
  login (`SECURITY DEFINER`, 000006) dipindah ke SQL khusus dev saat squash migrasi.
  Orval dari kontrak dipegang web (`bun run generate`), bukan CI API.
- Gelombang 3 — dimulai 2026-12-11: API `thr_5nzeyj4ghg`, Web `thr_uhg3yjvrd3`.
- Gelombang 3 API — lulus verifikasi koordinator (log `coord-api-w3/`): `make check` 0, `go test -race
  -count=1 -tags devlogin` 0 (13 paket), migrasi up → down -all → up di DB scratch → versi 9,
  `/readyz` 200 di 8081. Diterima: PATCH `/kpis/{id}` untuk aktual PIC (bukan PUT terpisah); 8 query
  list task karena batas index di bawah RLS; `createProjectTemplate` baru.
- Gelombang 4 API — dimulai 15:57: `thr_6pd3yuvzqv`.
- Gelombang 3 Web — lulus verifikasi koordinator (log `coord-web-w3/`): typecheck/lint/build 0, initial
  JS 160,32 kB gzip (turun dari 160,68), tanpa `dangerouslySetInnerHTML`, login dev tidak ada di `dist`.
  E2E nyata 3 jurnal + axe 0 pelanggaran + CLS maks 0,047 (laporan `thr_uhg3yjvrd3`). Diterima: bobot
  KPI integer 1–100 mengikuti kontrak (K-UX7 desimal tidak dipakai); form hanya mengirim field yang
  diubah, agar perubahan orang lain tidak tertimpa setelah 412. Celah kontrak diteruskan ke API gelombang 4.
- Gelombang 4 Web — dimulai 16:30: `thr_pqub8g3bfd`.
- Gelombang 4 API — lulus verifikasi koordinator (log `coord-api-w4/`): `make check` 0, `go test -race
  -count=1 -tags devlogin` 0 (14 paket), migrasi up → down -all → up di DB scratch → versi 14,
  `/readyz` 200. Tidak ada lagi 501. Semua celah kontrak web W3/W4 ditutup secara aditif.
- Gelombang 5 API — dimulai 17:44: `thr_2jmwwiznps`.
- Gelombang 4 Web — lulus verifikasi koordinator (log `coord-web-w4/`): typecheck/lint/build 0, initial
  JS 160,04 kB gzip (tidak naik). SafeMarkdown = react-markdown tanpa HTML mentah + allowlist URL;
  tidak ada `dangerouslySetInnerHTML`; login dev tidak ada di `dist`. E2E nyata review/timer/knowledge
  (XSS)/audit lulus (laporan `thr_pqub8g3bfd`).
- Gelombang 5 Web — dimulai 17:50: `thr_4tfmybwhdi`.
- Gelombang 5 API — lulus verifikasi koordinator (log `coord-api-w5/`): `make check` 0, `go test -race
  -count=1 -tags devlogin` 0 (26 paket), migrasi up → down -all → up di DB scratch → versi 20,
  `/auth/config` di 8081 dengan Ecopa aktif terhadap Keycloak lokal, dan tidak ada secret di file yang
  dilacak (`.env` diabaikan git, mode 600). Standar Ecopa dicek ulang: identik dengan pin (HEAD
  `5b3dbd85e0`; ADR-025 hanya di sisi Ecopa). Status Ecopa: **siap diuji dengan Ecopa**. Checklist
  kebutuhan dari Ecopa ada di laporan `thr_2jmwwiznps` (ECOPA.md §18).
- Evaluasi akhir API — dimulai 19:31: `thr_uvqhdr6fge` (web W5 masih E2E SSO; 8081/8180 tidak boleh di-restart).
- Gelombang 5 Web — lulus verifikasi koordinator (log `coord-web-w5/`): typecheck/lint/build 0, initial
  JS 159,95 kB gzip (tidak naik), tanpa `dangerouslySetInnerHTML` di luar SafeMarkdown, login dev tidak
  ada di `dist`, dan password uji Keycloak tidak ditemukan di `src`, `dist`, maupun storage thread web.
  Hasil uji nyata (laporan `thr_4tfmybwhdi`): angka dashboard 1276/1276 sama dengan API; SSO Keycloak
  3 kasus + back-channel logout + logout-all lulus; bug onboarding F1 diperbaiki dan diuji ulang.
- **Gelombang 1–5 selesai 2026-12-11 19:45.** Berikutnya evaluasi akhir (API sudah berjalan, web menyusul).
- Evaluasi akhir Web — dimulai 19:46: `thr_dkgy6cqydv`.
- Evaluasi akhir API — lulus verifikasi koordinator (log `coord-api-eval/`): `make check` 0, `go test
  -race -count=1 -tags devlogin` 0 (27 paket), migrasi up → down -all → up di DB scratch → versi 22,
  SPA same-origin di 8081 dengan CSP tanpa `unsafe-inline`, COOP/CORP, dan nosniff. Laporan
  `thr_uvqhdr6fge`: 35 temuan; 27 diperbaiki (5 medium + 22 low); 5 low tidak diperbaiki dengan alasan;
  3 dibantah. Smoke jurnal per role 243/243, SSO fake 121/121, EXPLAIN semua < 50 ms pada 145 ribu task.
  **Sisa risiko yang dicatat:** pencarian/filter task dan `?risk=` linear terhadap ukuran tenant (desain
  ulang sebelum ada tenant jutaan task); kunci enkripsi dev lokal sempat tampil di output tool agen →
  dirotasi koordinator setelah evaluasi web selesai.
  K-UX10: `Me.pending_reviews_count` ditambahkan API setelah evaluasi; `make check` 0 dicek koordinator.
- Evaluasi akhir Web — lulus verifikasi koordinator (log `coord-web-eval/`): typecheck/lint/build 0,
  build tanpa warning (warning Lingui/Babel hilang), initial JS 159,59 kB gzip, tanpa
  `dangerouslySetInnerHTML` di luar SafeMarkdown, login dev tidak ada di `dist`, password uji tidak
  ditemukan. Laporan `thr_dkgy6cqydv`: 107 temuan; 94 diperbaiki (high 18/18, medium 29/29); 7 low
  sebagian/dilewati dengan alasan; 6 duplikat. axe 0 di semua rute, CLS maks 0,008, rantai jurnal
  lintas role lulus.
- 2026-12-12 — Kunci enkripsi dev dirotasi koordinator (`dev1` → `dev2`, `ecopa rotate-secrets` 2
  secret). `dev1` dihapus dari `.env`. 8081 dijalankan ulang (`readyz` 200; SSO redirect 302 ke
  Keycloak). Nilai kunci tidak pernah ditampilkan.
- **Evaluasi akhir selesai 2026-12-12.** Heartbeat `auto_ie7z71bllee` dijeda. Ringkasan di `v2/EVALUATION.md`.
- 2026-12-12 — Login SSO gagal di Safari/WebKit (`ecopa_state_invalid`), karena WebKit menolak cookie
  `__Host-`/`Secure` di `http://localhost`. Diperbaiki (`thr_8rsxbgx8y9`) dengan mode cookie lokal:
  aktif hanya bila `APP_ENV=development` dan origin `http`, memakai nama `*_dev` tanpa `Secure`.
  Production tetap `__Host-` + `Secure` dan dijaga tes. Diverifikasi koordinator di Safari: SSO
  `platform-owner` masuk ke `/org`.
- 2026-12-12 — IA: aturan + audit buta brief + perbaikan dimulai 11:55: `thr_jt5brnq4xr`.
  Arahan pemilik 2026-12-12: riset penerapan nyata (Linear, Asana/Atlassian Goals, Jira, GitHub, Lattice) dulu → gerbang koordinator → evaluasi semua → perbaiki.
- 2026-12-12 — Fitur tab halaman (dari app lama) diminta pemilik: riset `thr_8ef9cp7vzj` → gerbang koordinator → implementasi setelah thread IA selesai (sama-sama menyentuh shell).
  Ditambahkan 2026-12-12: riset + aturan + pola bersama halaman detail (8 detail) ke thread IA `thr_jt5brnq4xr`.
- 2026-12-12 — API workspace tabs dimulai: `thr_b5vaiv4nak`.
  Gerbang riset IA disetujui koordinator 2026-12-12 (`v2/web/research/ia-and-ui-writing.md`, UX: Komponen field dan picker, Navigasi dan arsitektur informasi, Penulisan UI, Halaman detail); audit buta brief dimulai.
- 2026-12-12 — API workspace tabs (`thr_b5vaiv4nak`) lulus verifikasi koordinator (log `coord-api-tabs/`):
  `make check` 0, `go test -race -tags devlogin` 0, `/readyz` 200, `/me/workspace-tabs` tanpa sesi → 401.
  Migrasi 000023 (`user_workspace_tabs`, RLS). Allowlist route di kontrak berupa enum
  `WorkspaceTabRouteId`. **Catatan:** kalau thread IA mengubah route (misalnya `/org/settings`),
  allowlist harus diperbarui secara aditif sebelum web tabs dibangun.

### Cacat pemilik 2026-12-12 14:11: dialog lazy gagal setelah build ulang
- Gejala: /users → Change role/Deactivate → "Page couldn’t be loaded". Bukti: 404 pada
  `/assets/user-action-dialog-*.js`, dist di-build ulang 14:06 saat tab lama masih terbuka.
- Akar: hanya chunk route yang punya pemulihan (TanStack reload); 54 `React.lazy` tingkat komponen tidak.
- Perbaikan didelegasikan ke thr_jt5brnq4xr: helper `lazyWithRetry` (reload sekali saat online,
  penjaga sessionStorage), semua `lazy(` diganti, aturan ESLint melarang `lazy` dari react di luar
  helper (perbaikan proses, aturan 6). Koordinator memverifikasi dengan skenario build ulang nyata.

### Permintaan pemilik 2026-12-12: login dev satu tombol pilih role
- Login dev tanpa password sudah ada (email saja, hanya dev build + `APP_ENV=development`).
- Ditambah: tombol "Sign in as…" dengan menu akun seed `make seed-dev` (platform owner, admin,
  manager, supervisor, staff; PT Bumi admin/staff), input email tetap sebagai cadangan. Hanya web,
  file dev-only, tanpa perubahan API; tampil di Vite dev (http://localhost:5180), tidak di build
  produksi 8081. Dikerjakan thr_5xys67pc63; koordinator memverifikasi dist tetap bersih dan login
  per role di browser.
- **Hasil thr_5xys67pc63 (diverifikasi koordinator 2026-12-12):** `dev-login-form.tsx` → tombol
  "Sign in as…" (DropdownMenu, grup Palemo Dev / PT Bumi), email sebagai Collapsible "Other email";
  `login-page.tsx` 1 baris (tinggi placeholder Suspense, cegah CLS). Cek koordinator: typecheck 0,
  eslint pada 2 file 0, grep `dist/` untuk akun/teks dev = tidak ada; browser 5180: Supervisor →
  `/division`, `/me` = supervisor Palemo Dev. Thread juga menguji 7 akun, keyboard, error 422, sign out.
  Lint penuh sempat 1 karena `src/shared/lib/lazy.ts` yang sedang dikerjakan thr_jt5brnq4xr (bukan
  bagian tugas ini); dicek ulang saat thread itu selesai.

### Keputusan pemilik 2026-12-12: misi sebagai daftar, objective menunjuk misi
- Misi = daftar bernomor per divisi (tabel `division_missions`), **tanpa periode**, diarsipkan bukan
  dihapus. Visi tetap satu teks. Objective `mission_id` ~~opsional~~ → **wajib** (direvisi pemilik di hari yang sama: "wajib, karena
  ini development tidak masalah data lama terhapus"). Data dev tidak dihapus: migrasi memecah teks misi
  lama jadi item dan mengisi objective lama dengan misi pertama divisinya (membuat "Mission 1" bila
  divisi belum punya teks misi), lalu `NOT NULL`. Dipilih karena thread web IA sedang memakai data uji
  ini untuk audit; menghapus objective juga menghapus KPI dan task-nya.
- Capaian misi per tahun = rata-rata capaian objective tahun itu yang menunjuk misi tersebut.
- API: aditif (kontrak baseline). Field teks `Division.mission` ditandai deprecated, data dev
  dipecah per baris/nomor menjadi item misi. PLAN API §2b dan PLAN web §4 (baris Divisi › Objective
  dan Detail objective) diperbarui koordinator.
- Urutan: thread API thr_v7ntkc732x sekarang (tidak bentrok dengan thread web IA); bagian web setelah thr_jt5brnq4xr
  selesai dan diverifikasi.
- **Hasil API misi thr_v7ntkc732x (diverifikasi koordinator 2026-12-12):** migrasi 000024
  `division_missions` (RLS ENABLE+FORCE), `objectives.mission_id` NOT NULL dengan FK komposit
  tenant+divisi; `Division.missions`, `DivisionUpdate.missions`, `Objective.mission`,
  `GET /objectives?mission_id=`, `GET /divisions/{id}/mission-summary?year=`, kode 422
  `division_has_no_missions`. `Division.mission`/kolom `divisions.mission` deprecated (expand/contract;
  kolom bisa dihapus di migrasi berikutnya). Cek koordinator: `make check` 0, `go test -race -tags
  devlogin` 0 (30 paket ok), DB `palemo_v2` versi 24 bersih, 0/27 objective tanpa misi, 0 misi lintas
  divisi; 8081 di-restart dengan build baru (readyz 200, ecopa dan dev login aktif); smoke supervisor:
  detail divisi memuat `missions`, mission-summary 200, create objective tanpa `mission_id` → 422
  `required`, dengan misi → 201 (objective uji dihapus lagi, 204).
- Keputusan koordinator: `ObjectiveCreate.mission_id` tetap tidak `required` di skema (oasdiff
  menilai breaking) tetapi diwajibkan server; web wajib mengirimnya. Bisa dijadikan `required` di
  skema saat baseline diperbarui berikutnya.
- Bagian web misi menunggu thr_jt5brnq4xr selesai.

### Hasil thread IA / penulisan / field / detail thr_jt5brnq4xr (diverifikasi koordinator 2026-12-13)
- Laporan: 86 temuan awal (17 high, 47 medium) → audit buta R8: 2 high, 11 medium; 8 diperbaiki
  sesudahnya (belum diaudit ulang buta), 5 terbuka: F-r8-001 (objective butuh UI misi → thr_czsyqxtyxi),
  F-r8-002 dan 2 lain butuh API, F-r8-009 keputusan pemilik (admin bisa membuat project lewat API tapi
  tidak punya area Project). Aturan UX bagian Navigasi dan arsitektur informasi, Penulisan UI, Halaman detail, Komponen field dan picker (K-UX16), serta checklist yang sesuai; PLAN §4 ditulis ulang
  (baris misi koordinator dipertahankan). `lazyWithRetry` untuk 54 lazy + aturan ESLint.
- Cek koordinator: typecheck 0, lint 0, build 0 tanpa warning, entry gzip -9 157,14 kB (Vite 159,32;
  batas 159,59), `dangerouslySetInnerHTML` di luar SafeMarkdown 0, kode/akun dev di `dist` 0,
  `React.lazy` di luar `lazy.ts` 0 (hanya komentar). Kode `lazy.ts` ditinjau: reload sekali per
  versi+chunk, guard sessionStorage, Try again mengimpor ulang. Tangkapan akhir `/org/settings`
  (kartu ringkasan + Ubah) dan `/division` (chip "Year elapsed 95%", tanpa paragraf aturan) sesuai
  contoh pemilik. Catatan: data uji menampilkan capaian 3.707% (perlu pembatasan capaian di API,
  masuk daftar celah API).
- Urutan berikutnya: (1) web misi thr_czsyqxtyxi — mendesak; (2) satu thread API untuk celah
  (`thr_jt5brnq4xr/api-gaps.md`) + allowlist route workspace tabs untuk route baru + hapus kolom
  `divisions.mission`; (3) web workspace tabs + UI untuk celah API. (2) menunggu (1) supaya
  generate client Orval tidak membaca `openapi.yaml` yang sedang diubah.

### Hasil web misi thr_czsyqxtyxi (diverifikasi koordinator 2026-12-13)
- Header divisi menampilkan misi bernomor; dialog visi + misi (`?about=edit`: tambah/ubah/urutkan
  naik-turun, arsipkan dengan konfirmasi bila dipakai); `/division` dikelompokkan per misi dengan
  ringkasan (jumlah, capaian, risiko) + filter `?mission=`; form objective field Misi wajib
  (Combobox), "Tambah misi" bila divisi tanpa misi; fakta Misi di detail objective. F-r8-001 tutup.
  Reviewer buta: 1 high + 3 medium diperbaiki; 4 low terbuka (aksi buat di grup misi kosong, fokus
  awal dialog, `landmark-unique` dua `<aside>` tanpa nama di detail objective, region toast
  "Notifications" belum diterjemahkan).
- Cek koordinator: typecheck 0, lint 0, build 0 tanpa warning, entry 159,32 kB gzip (Vite), kode
  dev di dist 0, `dangerouslySetInnerHTML` di luar SafeMarkdown 0, id "Missions" → "Misi". Browser
  5180 sebagai supervisor: daftar dikelompokkan "Mission 1 · …" (25 objective), Buat objective →
  field Misi wajib terisi → 201 → detail menampilkan "Mission 1 · Mission r3vqg B"; objective uji
  dihapus (204).
- Catatan: ringkasan risiko di judul grup dihitung dari baris karena API `objective_risk` menghitung
  "belum diukur" sebagai berisiko → masuk thread API celah.
- Thread API celah + allowlist tabs + kontraksi `divisions.mission`: thr_t6pndfkcc7 (dimulai 2026-12-13). Tidak termasuk: cap capaian dan izin admin membuat project (menunggu pemilik).

### Hasil API celah thr_t6pndfkcc7 (diverifikasi koordinator 2026-12-13)
- 9 paket aditif (oasdiff bersih): `RiskStatus`/`risk_status` + `RiskCounts.not_measured` (satu
  fungsi SQL `progress_year_risk`); `GET /kpis`, `GET /tasks?overdue=true`; status project
  (`status_changed_*`, `status_reason`); `GET /{tasks|projects|objectives|divisions}/{id}/activity`;
  `created_by_user`; `Division.member_count`/`objective_count`; kode pesan Ecopa; `AuditEvent.refs`,
  `/project-types` untuk pembuat project, dll.; allowlist workspace tabs + kunci search baru (`q`
  tetap tidak disimpan → web wajib membuangnya); migrasi 000025 menghapus `divisions.mission`.
  Kontrak lengkap: `thr_t6pndfkcc7/contract-changes.md`.
- Keputusan koordinator: `risk` lama sekarang melaporkan item belum diukur sebagai `on_track`
  (agar nilai enum respons tidak bertambah). Diterima sementara karena satu-satunya klien adalah web
  kita, yang menampilkan "belum diukur" dari `achievement` null; thread web berikutnya wajib pindah ke
  `risk_status` dan `risk` diperlakukan deprecated. Saat baseline diperbarui berikutnya, pertimbangkan
  menggabungkannya kembali.
- Dilewati: `TaskDetail.related_knowledge` (butuh tabel tautan; menunggu keputusan pemilik soal
  knowledge), `UserUpdate.email`, `UserSummary.email`, normalisasi `project_type` (keputusan pemilik).
- Cek koordinator: `make check` 0, `go test -race -tags devlogin` 0 (30 paket), `palemo_v2` versi 29
  bersih, kolom `divisions.mission` sudah tidak ada, 0 objective tanpa misi. 8081 di-restart dengan
  build baru (readyz 200). Smoke supervisor: `risk`×`risk_status` = (at_risk,at_risk) 18,
  (on_track,not_measured) 6, (on_track,on_track) 1; `member_count` 6, `objective_count` 25;
  activity/kpis/tasks overdue 200; staff PT Bumi → activity divisi dan objective Palemo Dev 404;
  id tak dikenal 404.
- Berikutnya: web workspace tabs (WT-1..15) + adopsi data API baru (`risk_status`, aktivitas, alasan batal, fakta divisi, kode Ecopa) + 4 temuan low: thr_uc3qb2amtr (dimulai 2026-12-13). Anggaran entry tabs ≤ +4 kB gzip (total ≤ 163,6 kB Vite).

### Hasil web tabs + adopsi API thr_uc3qb2amtr (diverifikasi koordinator 2026-12-13)
- Workspace tabs (WT-1..15): strip `<nav aria-label="Open pages">` di lg, sheet "Halaman terbuka" di
  ponsel + tombol di md–lg (tambahan, PLAN §4 diperbarui), pin/drag/menu kiri-kanan, batas 8 +
  Urungkan, 412 digabung, `q`/cursor tidak dikirim, purge saat sign out. Adopsi: `risk_status`
  + filter "Belum terukur", tautan "Semua" ke layar baru `/division/kpis` dan
  `/overview/overdue-tasks` (baris PLAN §4 ditambah), alasan batal project, Aktivitas di 4 detail,
  fakta divisi, kode Ecopa, sisa 4 temuan low. Reviewer buta 10 temuan → diperbaiki.
- Cek koordinator: typecheck 0, lint 0, build 0 tanpa warning, entry 159,93 kB gzip (+0,61 kB, batas
  +4 kB), kode dev di dist 0, `dangerouslySetInnerHTML` di luar SafeMarkdown 0; tab LOCAL_ONLY hanya di
  memori (tidak ke storage). Browser 5180 (supervisor): buka 3 objective → 3 tab terpisah, "My division"
  tetap satu tab (dedup), tab bertahan setelah navigasi penuh (dari API), `aria-current` pada tab aktif.
  Catatan: label tab project lama tampil "Project" (judul route) sampai GET label latar selesai.
- Sisa celah API (thr_uc3qb2amtr): allowlist `/_app/division/kpis` + `/_app/overview/overdue-tasks`;
  `status_reason`/`status_changed_*` null dihilangkan padahal kontrak "always sent"; aktivitas objective
  tanpa sinyal perubahan KPI; `overdue=true` untuk divisi tanpa akses → daftar kosong bukan 404; nama
  untuk perubahan berupa id di aktivitas; opsional: buang `cursor` dari allowlist, nama tampilan di
  `GET /me/workspace-tabs`. Dikerjakan thread API kecil berikutnya.
- File baru di luar v2: `.bb/workflows/web-tabs-api.js` (skrip workflow thread) — dibiarkan, tidak di-commit.
- Sisa celah API dikerjakan thr_4hyaunfgyy (dimulai 2026-12-13); setelah itu satu putaran web kecil untuk memakainya (label tab dari API, allowlist tab KPI/terlambat, banner status).

### Keputusan pemilik 2026-12-13: profil ke bawah sidebar, top bar digabung dengan strip tab
- Desktop ≥ lg: tanpa top bar terpisah; satu baris atas = strip Halaman terbuka + timer aktif (± 48 px,
  hemat ± 60 px tinggi konten); menu akun (avatar, nama, role) di bawah sidebar, avatar + tooltip saat
  diciutkan; nama area tidak ditampilkan di desktop. Tablet: top bar tetap (Halaman terbuka, timer),
  akun di bawah sidebar ikon. Ponsel tidak berubah.
- PLAN §4 (paragraf navigasi, baris "Shell aplikasi", "Pengaturan saya", akun) diperbarui koordinator
  sebelum dibangun (aturan proses 1). Dikerjakan di putaran web berikutnya bersama pemakaian celah
  API thr_4hyaunfgyy, supaya shell tidak diubah dua thread sekaligus.

### Keputusan pemilik 2026-12-13: admin & project, batas capaian, Wordcraft, tautan knowledge
1. **Admin tidak membuat project:** izin admin membuat project dicabut di API; tombolnya hilang di web.
2. **Capaian di ringkasan dibatasi 120% per KPI:** KPI tetap menampilkan capaian aslinya; agregat
   objective, misi, dashboard memakai min(capaian KPI, 120). Konstanta satu tempat.
3. **Wordcraft untuk semua knowledge** (pemilik menerima risikonya): isi knowledge = file .docx yang
   diedit di Wordcraft web (iframe same-origin, host mode). **Pengecualian tercatat:** editor tidak
   aksesibel untuk screen reader (canvas tanpa pohon aksesibilitas), unduhan editor 24–42 MB per
   perangkat (sekali, cache immutable), tanpa edit bersama real-time, proyek alpha. **Mitigasi yang
   tetap wajib:** tampilan baca ringan dan aksesibel dari teks hasil ekstraksi server (tanpa memuat
   Wordcraft), pencarian dari teks hasil ekstraksi, rilis Wordcraft dipin + checksum, disajikan dari
   origin sendiri dengan CSP `'wasm-unsafe-eval'` hanya di path editor, file .docx divalidasi di
   server (ukuran, jumlah/ukuran entri zip, rasio kompresi). Dokumen Markdown lama dibuka lewat impor
   Wordcraft dan disimpan sebagai .docx (tanpa konversi server).
4. **Tautan knowledge ke pekerjaan:** knowledge bisa ditautkan ke objective, KPI, project, task; task
   menampilkan tautan langsung + warisan dari KPI/project-nya. **4a** assignee task boleh menautkan ke
   task-nya sendiri (selain supervisor/manager/admin); **4b** template project membawa tautan
   knowledge ke task yang dibuat dari template. Tautan hanya tampil bila pembaca boleh membaca
   knowledge itu.
- PLAN §4 web diperbarui koordinator (Detail/Baru/Ubah knowledge, Detail task). Urutan: setelah
  thr_4hyaunfgyy selesai → paralel: (a) web shell + celah API kecil (brief siap), (b) thread API untuk
  keputusan 1–4; lalu (c) web untuk keputusan 1–4.
- **Arahan pemilik 2026-12-13 (Wordcraft):** "jangan terlalu strict dulu, aku mau fungsinya berjalan
  semua". Diterapkan: validasi .docx longgar (50 MiB, macro/.docm diterima dan disimpan apa adanya,
  ekstraksi gagal tidak menolak penyimpanan), CSP path `/editor/` mengikuti kebutuhan Wordcraft dan
  dilonggarkan bila memblokir fungsi. Tetap dipertahankan karena tidak mengurangi fungsi: pin versi +
  SHA-256, isolasi tenant/hak akses, If-Match, parser XML tanpa entity eksternal, batas memori zip.
  Gerbang penerimaan Wordcraft = uji fungsi nyata di browser (buka, edit, gambar, tabel, komentar/track
  changes dengan nama penulis, simpan, buka ulang, ekspor PDF, unduh .docx).

### Excel KPI Business Development 2027 dari pemilik (2026-12-13)
- Dianalisis (5 sheet, rumus, validasi). Cocok dengan model v2 (visi → misi → objective → KPI →
  task); celah: check-in berkala, target opsional/pantau tren, KPI hanya dipantau, definisi KPI,
  baseline opsional, judul misi, pemantauan lintas divisi, impor Excel, KPI individu + catatan
  evaluasi per orang.
- **Keputusan pemilik:** bangun (1) check-in berkala (frekuensi + riwayat + Total/Rata-rata/Terakhir),
  (2) target opsional + KPI "hanya dipantau", (3) definisi KPI + baseline opsional, (4) impor
  objective/KPI dari Excel. Ditunda: judul misi, lintas divisi, KPI individu. Masuk thread API
  keputusan pemilik (paket 5) lalu web; PLAN §4 web diperbarui (form KPI, detail objective, baris baru
  "Divisi › Impor objective" `/division/import`).
- **Diimpor ke dev sekarang** (lewat API, admin membuat divisi, manager membuat sisanya): divisi
  "Business Development" (`01a26f17-ec1b-7afe-87f8-c9e9ed24c218`), visi, 3 misi ("Judul: pernyataan"),
  3 objective 2027, 15 KPI dari "KPI Detail" (baseline 0, persen ×100 satuan %, aktual KPI 1 = 4),
  15 task dari Key Activities. Tidak diimpor: sheet "KPI Utama" (kolom bulanan; menunggu check-in) dan
  5 "Hasil Divisi" (tanpa target; menunggu target opsional). Divisi belum punya supervisor/anggota.
  Catatan: capaian objective 1 = 50% karena KPI yang belum diisi dihitung 0 dalam rata-rata
  tertimbang — dibahas bersama aturan "hanya dipantau".

### Arahan pemilik 2026-12-13: UI/UX terintegrasi + pelajari aplikasi sejenis
- Aturan proses 7 ditambahkan (uji journey dari beranda tanpa URL; titik masuk wajib). Daftar
  journey: `$BB_THREAD_STORAGE/journeys.md` (koordinator); dimasukkan ke brief web shell. PLAN §4:
  "KPI yang perlu diperbarui" di Pekerjaan saya; brief API paket 5 menyediakan datanya.
- Riset aplikasi sejenis (Perdoo, Quantive, Betterworks, Lattice, 15Five, Leapsome, Asana Goals,
  Workboard, Tability, Profit.co, Weekdone, ClearPoint, Cascade, dll.) berjalan di agen latar →
  `v2/web/research/kpi-okr-apps.md`. **Thread API paket 5 (fitur KPI) menunggu hasil riset** supaya
  desain check-in/target/impor mengikuti pola yang terbukti; paket 1–4 tidak tergantung.

### Hasil API celah kecil thr_4hyaunfgyy (diverifikasi koordinator 2026-12-13)
- Allowlist tab KPI/terlambat; field status/`created_by_user` selalu dikirim (null); `activity_version`
  objective naik saat KPI berubah; `division_id` tak terbaca → 404 di `/tasks` dan `/kpis`;
  `before_name`/`after_name` di aktivitas; `WorkspaceTabs.titles` (tidak disimpan). Kontrak:
  `thr_4hyaunfgyy/contract-changes.md`.
- Cek koordinator: `make check` 0, `go test -race -tags devlogin` 0 (30 paket), 8081 di-restart (readyz
  200); smoke supervisor: `titles` ada di `/me/workspace-tabs`, keempat field status/creator hadir di
  detail project.

### Arahan pemilik 2026-12-13: "lanjutkan semua pengerjaan fitur, jangan menunggu aku konfirmasi"
- Koordinator memutuskan sendiri pertanyaan terbuka (pilihan paling mudah dibalik), mencatatnya di sini,
  dan melanjutkan tanpa menunggu pemilik.
- Dimulai paralel: web shell + celah kecil thr_nnuap3ehnk (journey J-N1, J-N2, J-W3, J-R1); API
  keputusan pemilik thr_htej4ts3e4 (paket 1–4 sekarang; paket 5 KPI setelah riset aplikasi sejenis).
  Berikutnya: web untuk keputusan pemilik + fitur KPI dengan journey J-K*, J-W*; lalu impor ulang
  lengkap file Excel BD 2027 lewat fitur impor.

### Pengaman kelancaran (permintaan pemilik 2026-12-13: "jangan sampai waktu aku cek malah tidak selesai atau tidak berjalan")
- Heartbeat `auto_ie7z71bllee` (tiap 10 menit, `heartbeat.sh`) diperluas: (1) penanda selesai seperti
  sebelumnya; (2) pengawas macet: thread di `$S/tracked` tanpa penanda yang tidak aktif dan tanpa
  workflow berjalan selama 30 menit, atau yang gagal → koordinator dibangunkan (diulang tiap 90 menit);
  (3) pengawas antrean: bila tidak ada thread berjalan tetapi `$S/pipeline-next` masih berisi pekerjaan →
  koordinator dibangunkan (maks tiap 30 menit); (4) pengingat terjadwal `$S/reminders/<epoch>.txt`
  (22:00: kirim paket 5 KPI walau riset belum selesai). Diuji kering: kedua thread aktif → tanpa pesan.
- Koordinator memperbarui `tracked` dan `pipeline-next` setiap kali memulai/menyelesaikan langkah.

### Hasil riset aplikasi sejenis → keputusan koordinator 2026-12-13 (`web/research/kpi-okr-apps.md`)
Diputuskan koordinator atas arahan pemilik "jangan menunggu aku konfirmasi" (semua mudah dibalik):
- **R1 Garis harapan menurut agregasi:** Total → naik bertangga per periode selesai; Rata-rata/Terakhir →
  dibandingkan langsung dengan target. Mencegah KPI kuartalan tampak terlambat di bulan ke-2.
- **R2 Capaian objective dari KPI bernilai saja:** KPI dinilai tanpa nilai diabaikan dan bobotnya
  dibagi ulang; tampilkan cakupan "Diukur n dari m KPI (bobot x%)". Mengganti aturan "kosong = 0"
  (sesuai cara Excel pemilik menghitung "% Tercapai"). Satu konstanta/aturan di satu tempat.
- **R3 "Dipantau":** KPI tanpa target atau `tracking_only` dilaporkan terpisah dari "Belum diukur"
  (aditif: `RiskCounts.monitoring` + flag; web menurunkan label "Dipantau").
- **R4–R5 Check-in:** satu per KPI per periode (simpan lagi = perbarui, diaudit); "perlu diperbarui"
  muncul 7 hari sebelum periode berakhir, "Terlambat" sejak 7 hari sesudahnya; "Isi semua (n)" di
  Pekerjaan saya.
- **R6 Halaman Detail KPI** `/kpis/$kpiId` (grafik, tabel periode, check-in, task, knowledge, aktivitas);
  riwayat check-in pindah dari panel objective ke sana. **R7** tampilan "Per periode" + filter "Perlu
  check-in" di Divisi › KPI; jumlah KPI belum diperbarui di Ringkasan divisi.
- **R8–R9 Impor:** status per baris Baru/Diperbarui/Tidak berubah/Error dengan kunci alami (unggah ulang
  memperbarui), semua-atau-tidak, tidak pernah membuat user; nilai Jan–Des → check-in; persen 0,8 → 80;
  template dengan sheet Petunjuk. **Tambahan:** "Ekspor Excel" dengan format yang sama (pelajaran Viva
  Goals: data harus bisa dibawa keluar).
- **R10** Agregasi bawaan menurut satuan (% → Rata-rata, jumlah → Total), bisa diubah.
- **"Hasil Divisi"** (5 KPI tanpa target di file pemilik): diimpor sebagai KPI "hanya dipantau" di
  objective 1 BD sampai pemantauan lintas divisi dibangun.
- PLAN §4 web diperbarui (Detail KPI baru, Detail objective, Divisi › KPI, Impor, Ringkasan divisi,
  Pekerjaan saya). Paket 5 dikirim ke thr_htej4ts3e4.

### Verifikasi thr_nnuap3ehnk (shell: akun di bawah sidebar, header desktop digabung dengan strip tab) — 2026-12-13
- Diperiksa sendiri: `bun run typecheck` 0, `bun run lint` 0, `bun run build` 0 tanpa peringatan; entry
  `index-*.js` 160,41 kB gzip (batas 163,6 kB). Grep dist: 0 string dev-login/akun dev; 0
  `dangerouslySetInnerHTML` di luar SafeMarkdown.
- Browser 5180 sebagai supervisor: baris header desktop 49 px berisi strip tab + timer; menu akun di
  bawah sidebar (nama + peran). Ruang konten +60 px menurut laporan. Journey J-N1, J-N2, J-W3, J-R1 lulus.
- **Dibawa ke ronde web berikutnya:** judul tab `null` untuk halaman `?division=`; nama `task_id`/`team_id`
  di aktivitas; `cursor` lama; banner "oleh ‹nama›" belum diuji; axe/CLS belum diulang setelah BR-1/BR-2;
  toast Undo 8 tab belum diuji ulang; data uji sisa ("uxf many task 19", aktivitas "dash KPI 2026").

### thr_htej4ts3e4 paket 1–4 (keputusan pemilik) — workflow selesai 2026-12-13
- `api-owner-decisions` sukses 8/8 panggilan. Laporan verifier: admin buat project 403, cap 120% di
  agregat (Kpi.achievement tetap mentah), Wordcraft PUT/GET dokumen + smoke browser (edit, tabel, gambar
  via perintah, PDF, buka ulang) tanpa pelanggaran CSP, tautan knowledge (staf ke task sendiri, template
  membawa tautan), EXPLAIN related_knowledge <0,3 ms, jumlah query per GET /tasks/{id} konstan. Migrasi 30
  di palemo_v2. Kontrak aditif.
- Terbuka: sisipkan gambar lewat picker Pictures belum terbukti (cek di ronde web); GetTask dua kali per
  detail (lama). Verifikasi koordinator sendiri dilakukan setelah paket 5 (file yang sama sedang diubah).

### Verifikasi koordinator thr_htej4ts3e4 paket 1–5 — 2026-12-13
- Dijalankan sendiri: `make check GOFLAGS=-count=1` 0; `go test -race -count=1 -tags devlogin ./...` 0;
  `make openapi-breaking` 0 (aditif). 8081 di-rebuild + restart: readyz 200, `/editor/` 200 dengan CSP
  khusus editor. Wordcraft 0.21.0 ada di `v2/api/.wordcraft/`.
- Dry-run file pemilik lewat 8081 (manager): vision 1 / misi 3 / objective 3 tidak berubah; KPI 5 baru
  (Hasil Divisi → hanya dipantau) + 14 diperbarui (definition/frequency) + 1 tetap; task 15 tetap;
  0 error, 5 peringatan kpi_matched_by_words. `needs_checkin` dan ekspor 200.
- **Impor ulang lengkap dijalankan (commit 200)**; pratinjau ulang sesudahnya: semuanya "tidak berubah"
  (20 KPI) → impor idempoten. Item pipeline "impor ulang Excel BD 2027" selesai. Kolom Jan–Des di file
  pemilik masih kosong, jadi belum ada check-in.
- **Keputusan koordinator (paling reversibel):** aturan `kpi_sum_baseline_not_zero` (KPI agregasi Total
  wajib baseline 0) dibiarkan. KPI "makin rendah makin baik" tetap bisa dibuat dengan arah Min tanpa
  baseline. Diangkat ke pemilik; migrasi rumus bisa ditambahkan nanti.
- Ronde web dimulai: thr_z2g4ach3x3 (brief `web-owner-kpi.md`).

### Verifikasi koordinator thr_z2g4ach3x3 (web keputusan 1–4 + KPI paket 5) — 2026-12-14
- Dijalankan sendiri: typecheck 0, lint 0, build 0 tanpa warning; entry 161,18 kB gzip (≤165); dist 0
  dev-login; `dangerouslySetInnerHTML` hanya di SafeMarkdown (knowledge-reading hanya menyebut di komentar).
- Browser 5180 sebagai manager, dari beranda tanpa URL: Overview → BD (tahun 2027): 3 objective, 20 KPI,
  "Monitoring 5", "KPIs needing check-in"; Divisi › BD punya "Import from Excel" + "Export Excel"; Detail
  objective: nama KPI → `/kpis/{id}`, tombol "Add check-in"; Detail KPI: label Monitoring, tabel 12
  periode, Tasks, Activity, "Link knowledge"; Knowledge › Create: iframe `/editor/?host=parent&author=…`
  menampilkan Wordcraft (proxy Vite benar). Laporan thread: 9 journey lulus di 1280/360, axe 0, CLS ≤0,044,
  Wordcraft fungsional lengkap (gambar via Pictures, komentar/track changes, PDF, .docx, konflik 412).
- Catatan UX: Overview divisi/Divisi default ke tahun berjalan (2026) walau data BD di 2027 — wajar.
  Banyak divisi uji ("Smoke B…", "uxf J div…") mengotori daftar dev.
- **Keputusan koordinator:** data uji impor BD di Operations 2027 dihapus lewat API (data uji, salinan
  ada di BD). Celah API dari ronde web → ronde API berikut (thr baru, brief `api-gaps-3.md`), lalu web kecil.

### Verifikasi koordinator thr_u2xsc846bh (API celah 3) — 2026-12-14
- Dijalankan sendiri: make check 0; go test -race -tags devlogin 0; openapi-breaking 0; **oasdiff changelog vs
  salinan sebelum ronde** (`thr_u2xsc846bh/api-before/openapi.yaml`): 4 error, semuanya route tab
  `/_app/kpis/$kpiId` dan `/_app/division/import` yang memang diminta brief; gambar memakai field aditif
  `KnowledgeReadingBlock.image`. palemo_v2 versi 33.
- 8081 di-rebuild + restart (readyz 200). Smoke 8081: pratinjau file pemilik → BD semua tidak berubah
  (file_division "Business Development"); → Operations: `division_mismatch`, tidak ditulis;
  `GET /kpis/{id}/activity` 200.
- Data: impor uji di Operations 2027 dihapus lewat API (diaudit), misi 2 dikembalikan, misi 3 diarsipkan;
  visi Operations tidak bisa dipulihkan (audit hanya hash). BD identik.
- **Ditunda (keputusan koordinator, paling reversibel):** 43 divisi uji dibiarkan; API belum punya arsip
  divisi. Diangkat ke pemilik bersama opsi "Arsipkan divisi" untuk admin.
- Ronde web kecil dimulai (brief `web-gaps-3.md`).

### Temuan API dari ronde web thr_abex47c8tr — 2026-12-14
- JR-1 (hapus KPI monitoring membagi ulang bobot), F7 (PATCH tanpa perubahan menulis audit), F1 (visi/misi
  kosong → diisi dihitung update), JR-6 (nama knowledge di aktivitas tautan), JR-2 (seed check-in dengan PIC
  staf/supervisor). Dikerjakan paralel di thr_bu4v3b4n54 (brief `api-gaps-4.md`), 8081 tidak di-restart selama ronde web.

### Verifikasi koordinator thr_abex47c8tr (web celah 3) — 2026-12-14
- Dijalankan sendiri: typecheck 0, lint 0, build 0 tanpa warning, entry 161,18 kB gzip, dist 0 dev-login.
- Browser 5180 sebagai manager, tanpa mengetik URL (Divisi › BD › Import from Excel / tab tersimpan):
  unggah file pemilik → pratinjau mendeteksi "Division in file Business Development", "Year in file 2027"
  dengan aksi "Use 2027"; setelah dipakai: 47 baris semuanya Unchanged; tombol "Import into 2027"
  nonaktif (JR-4 terbukti di browser). Tab "Business Development · Import objectives" bertahan.
- Laporan thread: 12/12 journey di dua putaran buta brief, axe 0, CLS < 0,1.
- **Terbuka untuk ronde web berikut:** F4 jalur "KPI saya" bagi staf PIC saat tidak ada yang jatuh tempo
  (keputusan koordinator: bagian "KPI saya" di Pekerjaan saya dari `GET /kpis?pic_id=me`, butuh PLAN §4 +
  kunci tab `pic`); JR-3 grafik menarik garis datar untuk periode tanpa check-in (putus garisnya);
  BB-4 tautkan knowledge dari kartu KPI membuka tab KPI baru (dibiarkan, aturan [UX: Penempatan form](docs/design/forms.md#penempatan-form)); JR-5 alt "Gambar n".

### Verifikasi koordinator thr_bu4v3b4n54 (API celah 4) — 2026-12-14
- Dijalankan sendiri: make check 0; go test -race -tags devlogin 0; openapi-breaking 0; oasdiff changelog vs
  salinan sebelum ronde: tanpa perubahan (hanya deskripsi). Tanpa migrasi. 8081 di-rebuild + restart, readyz 200.
- Smoke 8081 sebagai supervisor: `GET /kpis?pic_id=me&year=2026` → 2 KPI seed; `needs_checkin=true` → 1
  (laporan audit internal yang terlambat), sesuai laporan.
- Seed dev baru di Operations (misi 3 "Layanan andal", 8 KPI, 45 check-in, PIC staff/supervisor). Jendela
  due Desember baru terbuka 25 Des.
- Ronde web berikut dimulai (brief `web-gaps-4.md`).

### Temuan API dari ronde web thr_esyjdasp22 — 2026-12-14
- Tren KPI (medium), periode check-in terakhir di daftar, aktivitas check-in dengan periode/nilai, selisih
  capaian misi 62% vs objective 61%. Dikerjakan paralel di thr_vxef4cfydm (brief `api-gaps-5.md`).

### Verifikasi koordinator thr_esyjdasp22 (web celah 4) — 2026-12-14
- Dijalankan sendiri: typecheck 0, lint 0, build 0 tanpa warning, entry 161,22 kB gzip, dist 0 dev-login.
- Browser 5180 sebagai supervisor, beranda → My work: bagian "My KPIs 2026" berisi 2 KPI seed (Skor
  kepuasan 64% At risk; Laporan audit 71% "Check-in late", periode Oct 2026) dengan "Add check-in".
- **Keputusan koordinator:** (a) garis Expected tetap setahun penuh (rencana, bukan data); (b) toast
  "‹tab› closed · Undo" saat tab lama diusir **tidak ditampilkan di bawah md** (strip tab tidak terlihat di
  ponsel, toast menutupi judul) — paling reversibel, WT-5 tetap berlaku di desktop/tablet; (c) "Last
  check-in" menunggu `last_checkin_period` dari thr_vxef4cfydm. Masuk ronde web berikut.
- Data dev: staff PIC 58 KPI 2026 (sisa uji E2E/UX) — bagian dengan sumber data uji, bukan bug.

### Verifikasi koordinator thr_vxef4cfydm (API celah 5) — 2026-12-14
- Dijalankan sendiri: make check 0; go test -race -tags devlogin 0; openapi-breaking 0; oasdiff changelog vs
  salinan sebelum ronde: 0 error, 0 warning (27 info). Tanpa migrasi. 8081 di-rebuild + restart, readyz 200.
- Smoke 8081 supervisor `GET /kpis?pic_id=me&year=2026`: `trend` terisi (Skor kepuasan Q2 4 → Q3 3,7,
  improving false; Laporan audit Agu → Sep, improving true), `last_checkin_period` = periode, capaian 1 desimal.
- Penyebab 62% vs 61%: pembulatan ganda; kini objective/KPI juga dibulatkan 1 desimal di API.
- Catatan: `GET /kpis?objective_id=<lintas tenant>` → 200 kosong (pola daftar lama, tanpa bocor data); dibiarkan.
- Ronde web berikut dimulai (brief `web-gaps-5.md`).

### Backlog API (prioritas rendah, dari thr_pbkgrq58hi) — 2026-12-14
- `ActivityCheckin` belum membawa satuan KPI (aktivitas "Value 3" alih-alih "3 laporan"); AuditEvent tanpa
  label periode (web menyusun dari frequency + period_start). Tidak memblokir; **ditunda** ke ronde API
  berikutnya bila ada (keputusan koordinator: tidak membuka ronde khusus untuk dua butir low).

### Verifikasi koordinator thr_pbkgrq58hi (web celah 5) — 2026-12-14
- Dijalankan sendiri: typecheck 0, lint 0, build 0 tanpa warning, entry 161,22 kB gzip, dist 0 dev-login.
- Browser 5180 sebagai manager: Overview → Operations → "All at risk": baris KPI menampilkan periode check-in
  terakhir + tren dengan satuan ("Q3 2026 · -0.3 skor", "Sep 2026 · +1 laporan", "+2 pp" untuk %).
- Laporan thread: journey lulus 1280/360, axe 0, CLS 0; toast di ponsel kini di bawah; strip tab desktop
  punya "+n". Data uji dikembalikan; BD tidak berubah.
- Terbuka (low): waktu relatif aktivitas tidak diperbarui; satuan di aktivitas check-in (backlog API);
  "Last check-in" di Detail KPI 360 px ada di balik "Show details" (dibiarkan; tren terbaca di daftar).
- **Antrean koordinator kosong.** Menunggu pemilik: divisi uji (fitur "Arsipkan divisi" vs hapus di DB dev).
  Data uji lama (E2E/Smoke/uxf) mendominasi daftar "KPIs needing attention" di Operations.

### Keputusan koordinator — 2026-12-14: "Arsipkan divisi"
- Pemilik bertanya "selanjutnya apa?"; sesuai mandat "jangan menunggu konfirmasi", koordinator memilih opsi
  paling reversibel: fitur arsip divisi (admin, diaudit, bisa dipulihkan) + arsipkan divisi uji. Thread thr_avdz6p37n2
  (brief `division-archive.md`). Commit v2 (seluruh `v2/` masih untracked) menunggu izin pemilik.

### Commit checkpoint v2 — 2026-12-14 (atas izin pemilik)
- Branch baru `v2-checkpoint` (dari HEAD `upgrade/laravel-latest`), commit `56e82f6`: hanya `v2/` (1352 file),
  dibuat lewat index sementara sehingga branch aktif dan perubahan Laravel yang ter-stage tidak tersentuh.
  Dikecualikan: `.env`, `.wordcraft/`, `node_modules`, `dist`, binary `v2/api/api` (ditambahkan ke
  `v2/api/.gitignore`). Belum di-push. thr_avdz6p37n2 masih mengubah `v2/` (perubahan berikutnya belum masuk).
- 2026-12-14: API arsip divisi (thr_avdz6p37n2) dicek sebelum restart: make check 0, openapi-breaking 0,
  oasdiff vs `openapi-pre-archive.yaml` 0 error/0 warning. 8081 di-rebuild + restart, readyz 200.

### Verifikasi koordinator thr_avdz6p37n2 (arsip divisi) — 2026-12-14
- Dijalankan sendiri: web typecheck/lint/build 0 tanpa warning, entry 161,22 kB, dist 0 dev-login; API
  go test -race -tags devlogin 0 (make check + oasdiff sudah sebelum restart); binary 8081 = build terbaru.
- Browser 5180 sebagai manager: tabel "Divisions 2026" di Overview hanya Operations, Business Development,
  dan 3 "Zeta … Hub". Koordinator mengarsipkan 3 divisi "Zeta … Hub" (data uji) lewat API sebagai admin
  (200 ×3, diaudit) → total 47 divisi terarsip; aktif: Operations + Business Development.
- Terbuka: supervisor yang semua divisinya terarsip hanya melihat "Tidak ada divisi aktif" (butuh field /me);
  badge "Diarsipkan" belum ada di record turunan; pencarian tabel divisi. Data uji lama di **dalam** Operations
  (objective/KPI "uxf", "Smoke objective", "E2E") masih ada — belum dibersihkan.
- Perubahan sejak commit `56e82f6` belum di-commit (menunggu izin pemilik).
- Commit kedua di `v2-checkpoint`: `c58dcd2` (114 file v2/, atas izin pemilik). Belum di-push.

### Permintaan pemilik 2026-12-14: katalog user journey + uji otomatis + rekaman video
- Thread thr_ihbygxfh3f (brief `journey-recordings.md`): `v2/JOURNEYS.md`, harness Playwright `v2/journeys/`, DB
  salinan `palemo_v2_journeys` + API 8098 (data dev 8081 tidak tersentuh), video MP4 dengan overlay langkah
  dan penanda kursor di `thr_7yu9vzp8fd/journeys/`. Cacat aplikasi dicatat, diperbaiki di ronde berikut.
- 2026-12-14: `v2-checkpoint` di-push ke origin (atas permintaan pemilik); commit berikutnya juga di-push.

### Keputusan pemilik 2026-12-14: istilah "check-in" → "realisasi"
- Di UI id: "realisasi" (Isi realisasi, Realisasi terakhir, …); en: "actual" (Record actual, Last actual, …).
  Identifier kode/API tidak berubah; impor Excel menerima "Realisasi" dan "Check-in". Thread thr_kpkieazhj6 (brief
  `rename-realisasi.md`), menunggu rekaman journey thr_ihbygxfh3f selesai agar dist tidak berubah di tengah uji.

### Permintaan pemilik 2026-12-14: tulis ulang dokumen panduan
- UX-GUIDELINES, README (api, web, journeys, db), JOURNEYS ditulis ulang dengan skill
  technical-writing-style-guide: berdiri sendiri, tanpa jejak percakapan/kode temuan; riwayat tetap di
  EXECUTION.md. Thread thr_6vax6aiih9 (brief `docs-rewrite.md`), mulai setelah thr_ihbygxfh3f dan thr_kpkieazhj6 selesai.

### Standar pemilik 2026-12-14: kode tanpa komentar
- "Tidak boleh ada komentar di code, harus self explanatory code." Berlaku untuk semua kode v2 (Go, TS/TSX,
  SQL, skrip). Pengecualian hanya directive fungsional (build tag, anotasi sqlc, shebang, directive linter
  seminimal mungkin) dan file generated. Ditegakkan oleh pemeriksa di `make check` dan `bun run lint`.
- Penghapusan komentar yang ada: thread thr_svhi489zz5 (brief `no-comments.md`), setelah thr_kpkieazhj6 selesai.
  Thread dokumen thr_6vax6aiih9 diberi tahu agar tidak mengubah komentar kode.

### Keputusan pemilik 2026-12-14: dokumen knowledge ke SeaweedFS + riwayat versi
- File .docx dipindah dari bytea PostgreSQL ke SeaweedFS (API S3, compose dev), metadata + riwayat versi di
  tabel `knowledge_document_versions`; unduh di-stream lewat API; pulihkan versi lama = versi baru.
  Thread thr_jqi8qhv8r9 (brief `seaweedfs-versions.md`), mulai setelah thr_kpkieazhj6 dan thr_svhi489zz5 selesai.
  Catatan: penyimpanan bytea sebelumnya pilihan thread API, tidak pernah dicatat sebagai keputusan.

### Verifikasi koordinator thr_ihbygxfh3f (katalog + rekaman journey) — 2026-12-14
- 38 journey, 52 rekaman (38 desktop, 14 ponsel): **48 lulus, 4 gagal** (J-K3 ×2, J-K6 ×2); 20 cacat aplikasi
  (2 high, 8 medium, 10 low). Koordinator memeriksa video J-K6: setelah "Fill all", KPI masih di "KPIs to
  update" dengan "Check-in late · Nov 2026" → D-1 terkonfirmasi. Galeri: `thr_7yu9vzp8fd/journeys/index.html`
  (disajikan lewat BB Connect port 8770). Harness: `v2/journeys/`.
- Mac sempat reboot (±14.07): 8081 mati sampai 17.20. Dinyalakan ulang dengan binary terverifikasi terakhir;
  heartbeat kini menyalakan 8081 otomatis bila mati.
- Keputusan koordinator untuk cacat desain (D-1 per periode, D-2/D-6 nav mengikuti area asal termasuk setelah
  muat ulang, D-3 satu toast, D-10 konfirmasi retensi, D-20 periode sebelum KPI dibuat tidak terlambat).
  Ronde perbaikan: thr_99xzbe9eaf (brief `journey-fixes.md`), urutan: realisasi → hapus komentar → perbaikan journey →
  SeaweedFS (thr_jqi8qhv8r9 diberi syarat tunggu tambahan).

### Verifikasi koordinator thr_kpkieazhj6 (check-in → realisasi) — 2026-12-14
- Dijalankan sendiri: make check 0; openapi-breaking 0; oasdiff vs salinan sebelum ronde: tanpa perubahan
  skema (hanya deskripsi). 8081 di-rebuild + restart (readyz 200); `web/dist` dibangun ulang (0). Katalog id/en:
  0 teks "check-in" tersisa; "Record actual" → "Isi realisasi". Impor menerima Realisasi/Check-in (+varian).
- Diteruskan ke thr_99xzbe9eaf: legenda grafik KPI (id) menumpuk.

### Verifikasi koordinator thr_6vax6aiih9 (tulis ulang dokumen panduan) — 2026-12-14
- UX-GUIDELINES (2.835 baris), README api/web/journeys/db, JOURNEYS ditulis ulang dengan skill
  technical-writing-style-guide. Grep sendiri: 0 `thr_`, 0 kode temuan (F-r/IA-/BR-/JR-); "pemilik" tersisa hanya
  sebagai istilah domain (pemilik organisasi, role pemilik DB). Struktur UX baru: Tujuan → Prinsip → Fondasi →
  Navigasi & IA → Interaksi → Pola layar → Form → Tabel → Bahasa → Gerak → Halaman detail → Penulisan UI →
  Checklist → Riwayat keputusan (tautan ke EXECUTION.md). Parser report.mjs membaca katalog baru identik.
- Rujukan "UX §n" di Markdown diganti tautan judul; rujukan di komentar kode dibiarkan (komentar dihapus oleh
  thr_svhi489zz5). Ketidakcocokan CSP API vs vite diteruskan ke thr_99xzbe9eaf.

### Verifikasi koordinator thr_svhi489zz5 (kode tanpa komentar) — 2026-12-14
- Log gerbang thread (20.55–20.56, sebelum ronde perbaikan mulai mengedit pukul 20.59): make check 0 (termasuk
  `make comments` = cmd/commentcheck), go test -race -tags devlogin 0, openapi-breaking 0; uji negatif: komentar
  baru → pemeriksa gagal. Dijalankan sendiri: web lint 0 (aturan ESLint `local/no-comments` + check-comments.ts),
  typecheck 0, build 0, entry 161,28 kB. make check/test saya sesudahnya gagal karena edit ronde perbaikan
  thr_99xzbe9eaf yang sedang berjalan (kpiperiod.CheckinStatus) — bukan regresi penghapusan komentar.
- Allowlist directive: Go `//go:build|embed|generate`, `//nolint:<linter>` polos (95 → 46); SQL `-- name:`;
  shebang; Makefile `##`; TS `/// <reference>`, eslint-disable/ts-expect-error polos (web memakai 0).
- 8081 tidak di-restart (perilaku tidak berubah; sumber sedang diubah ronde perbaikan).
- 181 butir alasan yang tidak bisa dinyatakan di kode → dokumen: thread thr_nxhcxzgb7w (brief `docs-rationale.md`).

### Verifikasi koordinator thr_nxhcxzgb7w (alasan desain dari komentar → dokumen) — 2026-12-14
- api/README (1.048 baris), api/PLAN, api/db/README, web/README, web/src/shared/README diperbarui per topik;
  grep sendiri: 0 `thr_`. Butir yang tidak lagi sesuai kode dibuang (dilaporkan thread).
- Tertunda: 8 butir untuk web/PLAN.md dan UX-GUIDELINES.md (sedang diubah ronde perbaikan) → setelah
  thr_99xzbe9eaf. CSP img-src API vs vite sudah diteruskan ke thr_99xzbe9eaf.
- 2026-12-15: API ronde perbaikan journey (thr_99xzbe9eaf) dicek sebelum restart: make check 0, openapi-breaking 0, oasdiff vs pre-jfix 0 error; migrasi 000035 di palemo_v2; 8081 di-restart (readyz 200).

### Verifikasi koordinator thr_99xzbe9eaf (perbaikan 22 cacat journey) — 2026-12-15
- Suite journey dijalankan ulang penuh: **52/52 lulus** (sebelumnya 48/52). Frame akhir J-K6 diperiksa sendiri:
  "BERHASIL", daftar "KPIs to update" kosong setelah "Fill all", "Last actual Nov 2026", menu tetap "My work"
  setelah muat ulang (D-1, D-2).
- Dijalankan sendiri: web typecheck 0, lint 0 (termasuk no-comments), build 0 tanpa warning, entry 161,25 kB,
  dist 0 dev-login; API make check 0 + oasdiff vs pre-jfix 0 error saat restart 8081 (sebelum SeaweedFS mulai
  mengedit). CSP satu definisi (img-src 'self', worker-src 'none', base-uri 'none'); /editor/ tetap punya CSP.
  make check/test sesudahnya gagal karena edit SeaweedFS (thr_jqi8qhv8r9) yang sedang berjalan di internal/knowledge.
- Keputusan koordinator atas dua butir terbuka: (1) alasan pembatalan project tetap terlihat di riwayat
  Aktivitas setelah project dibuka lagi (riwayat tidak diubah); (2) seed KPI di DB salinan journey diberi
  tanggal 1 Januari agar J-K6 punya periode terlambat — hanya di `palemo_v2_journeys`, dev tidak diubah.
- 2026-12-15: API SeaweedFS (thr_jqi8qhv8r9) dicek sebelum restart: make check 0, oasdiff vs pre-seaweed 0 error; 8081 di-restart (readyz 200). Heartbeat kini juga menyalakan kontainer palemo_v2_postgres dan palemo_v2_seaweedfs bila mati (restart policy kontainer 'no').

### Verifikasi koordinator thr_jqi8qhv8r9 (SeaweedFS + riwayat versi) — 2026-12-15
- Dijalankan sendiri (tidak ada thread lain yang mengedit): API make check 0, go test -race -tags devlogin 0,
  oasdiff vs pre-seaweed 0 error (36 info); web typecheck 0, lint 0, build 0 tanpa warning, entry 161,25 kB.
  palemo_v2 versi 37 (kolom `content` dihapus), `knowledge_document_versions` 116 baris. Binary 8081 = build
  terbaru (sama byte). SeaweedFS di compose dev, port 127.0.0.1:58333.
- Thread: 24 dokumen dipindah, SHA-256 cocok 24/24 (semuanya milik item terhapus/sisa uji); uji simpan 2× +
  pulihkan di 8081 lulus; journey riwayat versi dijalankan 3× oleh reviewer buta brief (1280/360).
- Keputusan koordinator: journey baru memakai ID **J-W6** (J-W3 sudah dipakai). Diterima: unggahan dibaca utuh
  (maks 50 MiB) karena validator .docx butuh seluruh isi; PC-3 ditunda (tidak relevan setelah pemindahan).
- Tindak lanjut: thr_pca93mj22c (brief `followup-docs-journeys.md`): 8 butir dokumen, spec J-W6, suite penuh diulang.

### Verifikasi koordinator thr_pca93mj22c (tindak lanjut dokumen + J-W6 + suite penuh) — 2026-12-15
- Suite journey penuh dengan build terbaru (SeaweedFS, realisasi, tanpa komentar, perbaikan cacat): **54/54
  lulus** (39 desktop + 15 ponsel), 54 video. Frame akhir J-W6 diperiksa sendiri: "BERHASIL" (langkah 7
  menghapus dokumen uji). Harness memakai prefix objek `journeys/` di bucket yang sama.
- 8 butir alasan desain masuk ke web/PLAN.md dan UX-GUIDELINES.md (semuanya masih berlaku).
- **Antrean koordinator kosong.** Perubahan sejak commit `c58dcd2` belum di-commit (menunggu permintaan pemilik).

## Penerapan audit journey (2026-12-15)

Pemilik menyetujui penerapan penuh audit 39 journey: 16 ditulis ulang, 5 digabung, 14 journey baru, dan rekaman
bertempo manusiawi. Dikerjakan oleh subthread `thr_a742x397rc` (brief `journey-audit-apply.md`). Keputusan: tempo
manusiawi dibuat deterministik dengan mode cepat lewat env untuk iterasi, dan journey baru yang gagal dicatat sebagai
cacat aplikasi, bukan dilemahkan.

### Verifikasi penerapan audit journey

- Katalog 48 journey (16 ditulis ulang, 5 digabung, 14 baru). Tempo manusiawi lewat `journeys/lib/pace.ts`, mode cepat `JOURNEY_PACE=fast`.
- Diperiksa koordinator: `results.json` 64 lulus, 1 gagal dari 65 run; 65 MP4 di galeri; typecheck harness dan `lint-goto` lulus;
  tidak ada berkas `v2/api` atau `v2/web/src` yang berubah; galeri 8770 menjawab 200.
- Frame gagal J-W3 langkah 6 dilihat sendiri: task project yang dibatalkan masih tampil "To do" di My work. Cacat D-21 terkonfirmasi.
- Keputusan subthread yang diterima: J-A8 tidak mencari layar penyiapan organisasi (khusus login pertama Ecopa, tidak bisa diuji lokal);
  J-N2 menekan Back lewat CDP.

## Ronde perbaikan D-21 sampai D-27 (2026-12-15)

Subthread `thr_w5nf7eeixj` (brief `defects-d21.md`, snapshot `openapi-pre-d21.yaml`). Keputusan D-24: nama user tetap tidak
tampil di daftar audit; admin mendapat jalan "Activity" dari User yang memfilter audit menurut user tersebut di backend.
Alasan: paling mudah dibalik dan tidak menambah data pribadi ke respons audit umum.
- Pemilik meminta keenam cacat D-22 sampai D-27 diperbaiki. D-27 tidak lagi bersyarat bisa direproduksi: menu baris User
  diperkuat agar tidak tertutup saat refetch, dan ditambah uji komponen. Instruksi sudah dikirim ke `thr_w5nf7eeixj`.
- 8081 dibuka untuk pemilik lewat BB Connect (port 8081). Build produksi `web/dist` tidak memuat form "Sign in as…", jadi 8081
  kini melayani build mode dev salinan `journeys/.web-dist` di `$S/web-dist-dev`; heartbeat ikut diubah. Login Staff dicek sampai My work.

## Perbaikan UI halaman divisi dari anotasi pemilik (2026-12-15)

Subthread `thr_56yjpusygd` (brief `division-page-polish.md`), berjalan paralel dengan ronde D-21. Keputusan koordinator:
ID tidak ditampilkan (salin ID lewat menu bila perlu); waktu relatif hanya < 7 hari dalam bentuk numerik, selain itu tanggal;
"Selengkapnya/Lebih sedikit"; istilah "Tahun berjalan" diganti istilah yang familiar sesuai arti metriknya; aktivitas pindah ke sheet
di semua halaman detail; tombol tambah/ubah misi untuk role yang diizinkan backend.
- Pemilik minta pilihan Tema (Terang/Gelap/Sistem) di menu akun; ditambahkan ke lingkup `thr_56yjpusygd`.

## UX Wordcraft seperti Google Docs (2026-12-15)

Subthread `thr_rhqt2f3i5c` (brief `wordcraft-ux.md`, snapshot `openapi-pre-wordcraft.yaml`). Permintaan pemilik: satu klik "Dokumen baru"
langsung ke editor, aksi lain di menu ⋯/dialog, editor layar penuh tanpa scroll halaman. Keputusan koordinator (pemilik belum
memilih, diambil yang paling mudah dibalik dan sesuai pola Google Docs): draf privat sampai dibagikan; versi per sesi edit plus
versi bernama; simpan otomatis menimpa salinan kerja.
- Lingkup `thr_rhqt2f3i5c` ditambah: halaman detail knowledge dirancang ulang (dokumen sebagai fokus, daftar isi, chip Dipakai di, aksi di header dan menu ⋯, kartu kanan dihapus).

## PIC banyak, reviewer task, dan kanban (direncanakan 2026-12-15)

Permintaan pemilik: PIC bisa lebih dari satu, reviewer harus ada, dan papan kanban. Brief `tasks-pic-kanban.md`, diantrekan di
`pipeline-next` sampai ronde D-21 (`thr_w5nf7eeixj`) selesai karena keduanya mengubah query task dan My work. Keputusan koordinator:
tabel `task_assignees`, `kpi_pics`, `task_reviewers` (override opsional di atas rantai Q4), flag PIC di `project_people`;
field lama `assignee`/`pic` tetap ada sebagai PIC pertama agar kontrak tetap aditif; label "Penerima tugas" menjadi "PIC";
kanban dengan transisi lewat aturan backend.
- Riset UX aplikasi populer (Asana, Jira, Linear, ClickUp, Monday, Trello, Notion, Google Docs, Confluence, Planner, alat OKR) berjalan di agen latar; hasil: `v2/web/research/ux-benchmark-apps.md`. Brief kanban/PIC di pipeline-next disesuaikan dengan temuannya sebelum di-spawn.
- Riset UX selesai: `v2/web/research/ux-benchmark-apps.md`. Penyesuaian koordinator: banyak PIC tetap (permintaan pemilik) dengan satu
  PIC utama wajib (pola Asana/Linear/Jira dan format KPI BUMN); dialog Ajukan menampilkan reviewer dan sumbernya; kelompok "Tanpa tenggat"
  di My work; label "Tampilkan lebih banyak/lebih sedikit" (string Google id); "Sesuai jalur" menjadi "Sesuai rencana"; riwayat review task
  tetap inline, log aktivitas di sheet; "Bagikan" selalu tombol terlihat; filter versi bernama. Koreksi dikirim ke `thr_56yjpusygd` dan
  `thr_rhqt2f3i5c`; brief `tasks-pic-kanban.md` diperbarui.

### Verifikasi ronde D-21 sampai D-27

- Diperiksa koordinator: uji baru `TestOpenWorkLeavesOutTasksOfCancelledProjects`, `TestMyClosedTasks`, `TestAuditFilterByUser` lulus;
  `oasdiff breaking` terhadap `openapi-pre-d21.yaml` tanpa perubahan breaking dan changelog tanpa warning/error; `results.json` 65/65 lulus;
  frame J-W3 langkah 10 dilihat sendiri (project Cancelled, task-nya tidak lagi di My work staff pada langkah sebelumnya).
- Migrasi 000038 (indeks task tertutup) baru dijalankan di salinan journey; `palemo_v2` di-migrate saat 8081 diperbarui.
- Gerbang web worktree belum bisa hijau karena dua thread lain masih mengedit `web/src`; diverifikasi ulang setelah semuanya selesai.
- Gelombang berikutnya: `thr_cbjhs7wzs3` (brief `tasks-pic-kanban.md`, snapshot `openapi-pre-pic.yaml`).

### Verifikasi perbaikan UI halaman divisi (`thr_56yjpusygd`)

- Diterima: ID dipindah ke menu "…" (Salin ID) di semua halaman detail; formatter waktu relatif baru (10 uji unit); ubah visi/misi
  di tempat lewat PATCH yang sudah ada; "Tampilkan lebih banyak/lebih sedikit"; "Tahun berjalan" menjadi "Waktu berjalan" (artinya
  porsi tahun yang sudah lewat, bukan capaian); aktivitas di sheet untuk divisi, objective, KPI, project, task; tema di menu akun;
  "Sesuai rencana". Tidak ada perubahan API. Web typecheck, lint, test, build lulus menurut thread; entry 161,50 kB gzip.
- Koordinator melihat screenshot sesudah (desktop). Temuan kecil untuk tindak lanjut: tombol header "Ubah visi dan misi" bertumpuk
  dengan aksi inline, dan blok visi/misi punya dua pengembang teks. Dicatat di `pipeline-next`.
- 47 msgstr id kosong berasal dari pekerjaan Wordcraft yang masih berjalan; wajib terisi sebelum ronde itu diterima.

### Verifikasi UX Wordcraft (`thr_rhqt2f3i5c`)

- Diterima: Dokumen baru (Kosong/SOP/Panduan) langsung ke editor layar penuh; simpan otomatis; versi per sesi dan versi bernama; draf privat
  ditegakkan di otorisasi Go dan semua query baca (migrasi 000039, RLS hanya memisahkan tenant); detail baru (kolom baca, daftar isi,
  "Dipakai di", Edit/Bagikan/⋯); daftar dengan "Terakhir dibuka" dan filter Draf saya; 0 msgstr id kosong dari 1610; oasdiff tanpa breaking.
- Dilihat sendiri: screenshot editor dan detail 1280. Masalah: chrome Wordcraft (AutoSave, simpan, judul, avatar, share, tab File/Mailings)
  bertumpuk dengan bar atas Palemo; heading template SOP berbahasa Inggris di UI Indonesia. Keduanya plus dua temuan halaman divisi masuk
  ronde rapikan `thr_42jiz55ekv` (brief `polish-r1.md`).
- Regresi J-W2 (403 pada tautan knowledge ke KPI) berasal dari pekerjaan PIC KPI di `thr_cbjhs7wzs3`; dikirim ke thread itu untuk diperbaiki.
- Akar regresi J-W2: backfill migrasi 000040 berjalan tanpa `app.tenant_id`, sedangkan `kpis` memakai FORCE RLS tanpa policy pemilik, sehingga
  `kpi_pics` tidak terisi. Diperbaiki dengan backfill per tenant (`set_config`) dan uji migrasi `internal/securitytest/migration_pics_test.go`
  (gagal sebelum perbaikan). Aturan baru: backfill data di migrasi harus berjalan per tenant; `palemo_v2` masih di versi 37 sehingga aman.

### Verifikasi ronde rapikan (`thr_42jiz55ekv`)

- Wordcraft 0.21.0 menggambar UI di `<canvas>`, jadi CSS tidak bisa menyembunyikan kontrolnya. Diterima: skala UI dipaksa 100% (akar ribbon
  raksasa), baris judul Wordcraft dipotong (AutoSave, simpan, judul kedua, cari, avatar hilang), Undo/Redo di bar Palemo, tab Mailings
  disembunyikan lewat API resmi, tab File ditutup, tema Wordcraft mengikuti Palemo, zoom Page Width di layar < 768 px. Template sudah
  mengikuti locale; "Catatan" untuk Records. Halaman divisi: "Ubah visi dan misi" ke menu ⋯ (satu-satunya tempat mengurutkan misi),
  satu pengembang teks.
- Dilihat sendiri: screenshot editor 1280 sesudah. Sisa: tombol Share biru Wordcraft, tab Developer, peringatan "2 fonts not installed",
  pemeriksa ejaan en-US. Dicatat di `pipeline-next` sebagai ronde Wordcraft berikutnya setelah kanban/PIC.
- Screenshot "sebelum" ronde divisi pertama tertimpa oleh thread ini; versi baru ada di `division-polish/round2/`.

## Paralelisasi (2026-12-15)

Pemilik menanyakan lambatnya pengerjaan. Penyebab: harness journey satu worker, satu DB salinan, satu API 8098, dan rekaman manusiawi
100–200 s per journey; ronde Wordcraft berikutnya juga menunggu thread kanban. Keputusan: ronde Wordcraft ke-2 dimulai sekarang (kode tidak
bergantung pada harness), dan harness dibuat paralel (DB salinan dan API per worker, lock antar thread). Brief `harness-parallel.md`, `wordcraft-r2.md`.
- Aturan proses 8 (dari pemilik): sebelum memulai, mengantrekan, atau mendelegasikan pekerjaan, koordinator selalu menilai lebih dulu
  apakah pekerjaan itu bisa berjalan paralel dengan yang sedang berjalan. Antrean hanya bila menyentuh file, query, atau migrasi yang sama,
  dan alasannya ditulis. Eksekusi journey dikoordinasikan lewat lock/pool harness, bukan dengan menahan pekerjaan kode.

## Integrasi Wordcraft (2026-12-15)

Pemilik meminta tiga integrasi: tautan ke KPI/project/task dari dalam editor, komentar Wordcraft tampil di Palemo, watermark DRAF.
Subthread `thr_232fs9prnb` (brief `wordcraft-integration.md`, snapshot `openapi-pre-wcint.yaml`). Dimulai paralel dengan ronde Wordcraft ke-2:
logika baru di file terpisah dan perubahan kecil di `wordcraft-editor.tsx` setelah koordinasi. Keputusan koordinator: komentar diekstrak di
server dari DOCX saat simpan (tidak bergantung pada editor); hyperlink yang dihapus dari dokumen tidak menghapus link backend; watermark tidak
boleh tersimpan di file; tidak membuat sistem notifikasi baru.

### Verifikasi PIC majemuk, reviewer, Board (`thr_cbjhs7wzs3`)

- Menurut thread: `make check`, race, openapi-breaking dan oasdiff terhadap `openapi-pre-pic.yaml` aditif, web typecheck/lint/test/build lulus;
  J-T1 dan J-T2 (desktop 184 s, ponsel 204 s) lulus; cacat D-28 (menu Move crash) diperbaiki. Koordinator: `results.json` 70/70 lulus,
  screenshot Board 1280 dilihat sendiri.
- Temuan koordinator: Board terjepit di kolom utama halaman project (±2,5 kolom terlihat) dan kartu mengulang nama project; entry bundle
  500,53 kB melewati batas peringatan. Ditangani paralel di `thr_jp54r3daqa` (brief `board-layout.md`), karena area project/tasks tidak disentuh thread lain.
- API 8098 dibiarkan menyala karena run Playwright thread lain sedang berjalan.
- Pemilik menilai UI terlalu penuh. Dua agen latar berjalan paralel: riset prinsip UI yang berorientasi tujuan (`v2/web/research/ux-clarity-principles.md`) dan audit kepadatan tiap layar dengan bukti screenshot (`$S/ui-audit/audit.md`). Hasil keduanya digabung menjadi ronde penyederhanaan.
- Riset kejelasan UI selesai: `v2/web/research/ux-clarity-principles.md` (checklist 15 butir per layar). Batas angka 3 tombol header, 7 kolom tabel, 2 badge per baris, 5 angka beranda adalah aturan proyek, bukan dari sumber. Menunggu audit layar sebelum ronde penyederhanaan.

## Ronde penyederhanaan UI (2026-12-15)

Audit 24 layar (`$S/ui-audit/audit.md`): layar terpadat divisi/beranda supervisor dan editor (5), log audit, detail project, Board, Overview,
detail objective, detail review (4). Dikerjakan paralel per area yang tidak bersinggungan:
- `thr_ypvb3it7ag` (brief `simplify-plan.md`): divisi, beranda supervisor, Overview, objective, KPI.
- `thr_pizh292nci` (brief `simplify-admin.md`): review, log audit, user, workload, durasi.
- Lingkup tambahan ke `thr_jp54r3daqa` (detail project dan Board) dan `thr_6tve3m3z3v` (editor: satu tombol berbagi, ribbon ringkas).
- Antre: `simplify-shell.md` (shell dan `src/shared/**`), karena dipakai semua layar dan akan bentrok dengan ketiga ronde di atas.
Thread yang menunggu harness kini diminta menjalankan perintah tunggu di latar agar tidak berhenti dalam keadaan idle.
- Heartbeat melaporkan penanda selesai `thr_cbjhs7wzs3`; verifikasinya sudah tercatat di atas (results.json 70/70, screenshot Board dilihat). Tidak ada tindakan baru.
- Commit `6d9fd63` di `v2-checkpoint` (1.171 file, lewat indeks sementara; cabang `upgrade/laravel-latest` dan staging Laravel tidak tersentuh), push ke origin. Snapshot ini memuat pekerjaan yang masih berjalan; `journeys/test-results` dikecualikan; pemindaian rahasia bersih.

### Verifikasi harness paralel (`thr_xctt9ypnxf`)

- `JOURNEY_WORKERS=N` dengan DB salinan per worker (`palemo_v2_journeys_<i>` dari template), API port `8100+i`, prefix objek `journeys/w<i>/`,
  lock `.run.lock`. Suite cepat 70/70: 7,5 menit dengan 4 worker vs 25,4 menit dengan 1 worker; video manusiawi 4 worker tidak lebih patah.
- Diperiksa koordinator: `pool.sh status` (lock bebas, template ada), typecheck harness lulus. Semua thread yang berjalan diminta memakai pool
  dan tidak lagi memakai mode 1 worker 8098, yang tidak dilindungi lock.
- Catatan keamanan: `pgrep -fl`/`ps` dengan env di macOS menampilkan variabel lingkungan proses bb, yang memuat kunci API pihak ketiga.
  Output itu hanya muncul di keluaran alat lokal, tidak ditulis ke file repo atau dikirim keluar. Thread diminta tidak memakai perintah itu.

## README terlalu panjang (2026-12-15)

Pemilik menilai README sangat panjang. Ukuran: api 1.183 baris, web/src/shared 563, journeys 444, api/db 395, web 327; tidak ada README di
root `v2/`. Ronde penulisan ulang sebelumnya merapikan struktur tetapi tidak memisahkan README dari dokumentasi rinci. Riset konvensi README
proyek open source berjalan di agen latar (`v2/web/research/readme-conventions.md`). Restrukturisasi dokumen diantrekan sampai thread yang
sedang berjalan selesai, karena mereka masih memperbarui README, PLAN, dan UX-GUIDELINES (tumpang tindih file).
- Brief `docs-restructure.md` disiapkan: wajib skill technical-writing-style-guide, tanpa konteks percakapan, lebih sederhana; README root baru, README per folder pendek, rincian ke `docs/` tanpa kehilangan informasi.
- Riset README selesai (`v2/web/research/readme-conventions.md`): README aplikasi open source median 72 baris teks. Usulan: README root ≤80, ARCHITECTURE.md, CONTRIBUTING.md, README folder ≤60–120, rincian ke `docs/` (how-to, reference, explanation, decisions). Tahap 1 tanpa memindahkan UX-GUIDELINES/JOURNEYS/PLAN karena dirujuk AGENTS.md dan skrip.

### Verifikasi Wordcraft ronde 2, Board/bundle, dan penyederhanaan divisi

- `thr_6tve3m3z3v`: tab Mailings/Developer/Citations/Help disembunyikan lewat `tools.customizeRibbon`; Share Wordcraft membuka dialog Bagikan
  Palemo (klik ditangkap di 24 px kanan baris tab, perlu diukur ulang saat Wordcraft naik versi); dokumen baru memakai font Inter dan tag id-ID;
  ribbon ringkas dan penggaris mati secara default. Tidak bisa: menyembunyikan status bar, "Loading fonts…", UI Wordcraft berbahasa Indonesia.
- `thr_jp54r3daqa`: Board selebar konten (5 kolom tanpa scroll di 1280), panel Info di detail project, kartu ringkas; entry 500,53 → 444,82 kB
  (zod keluar dari entry). Belum: chip "tanpa PIC" sebagai filter (butuh parameter API baru).
- `thr_ypvb3it7ag`: beranda supervisor tetap Divisi saya dengan tiga angka yang bisa ditindak; Overview satu angka per kartu dan satu "Cara membaca";
  detail objective/KPI dan daftar KPI disederhanakan; 9/9 rekaman manusiawi lulus.
- Koordinator: web typecheck lulus di pohon kerja; `results.json` 69 lulus, 1 gagal (J-A2, area log audit `thr_pizh292nci`), 3 dilewati
  (J-W10–W12, menunggu integrasi Wordcraft). J-T1 dan J-V2 juga terdampak perubahan review; diteruskan ke `thr_pizh292nci`.
- Keamanan: dua thread mencetak env proses lewat `pgrep -fl`, termasuk kunci API Cloudflare dan token bb, ke keluaran alat lokal. Disarankan rotasi.
- Ronde shell dimulai sekarang (`thr_zc5vprzs4p`, brief `simplify-shell-full.md`) tanpa menunggu `thr_pizh292nci`, karena area fiturnya tidak
  bersinggungan; komponen bersama dijaga kompatibel. Keputusan bar tab: dimatikan secara default dan bisa dinyalakan di Pengaturan (paling mudah dibalik).

### Verifikasi integrasi Wordcraft (`thr_232fs9prnb`) dan penyederhanaan admin (`thr_pizh292nci`)

- Integrasi: tautan dari editor (ikon dan Ctrl+K saat ada seleksi), komentar diekstrak di server saat simpan (migrasi 000041,
  `open_comment_count`, filter, `GET /knowledge/{id}/comments`), watermark draf di editor dan PDF, DOCX tersimpan bersih. J-W10–W12 lulus.
  Belum: backfill komentar dokumen lama, watermark pada unduhan DOCX draf, notifikasi. Filter memakai `resolved=true|false`.
- Admin: review, log audit, user, workload, durasi disederhanakan; 7/7 rekaman manusiawi lulus, 17/18 cepat. J-V5 desktop gagal di form
  "Create project" sejak build 16:22, di luar file thread itu; diteruskan ke `thr_zc5vprzs4p`.
- Thread admin sempat terkena batas akun (429) setelah menulis ringkasan; pool akun pulih pukul 17:49.
- Restrukturisasi README tahap 1 dimulai sekarang (`thr_bb3777q8gq`), paralel dengan ronde shell: hanya README, ARCHITECTURE.md, CONTRIBUTING.md, docs/**.
- J-V5 desktop lulus kembali (`thr_zc5vprzs4p`): panel Info di detail project dipisah dari "Members and reviewers"; spec J-V5, J-T2, J-W3 disesuaikan. Suite penuh berjalan lewat pool.

### Verifikasi README tahap 1 (`thr_bb3777q8gq`)

- Total README 2.912 → 481 baris; README root baru 68 baris; `ARCHITECTURE.md` 189, `CONTRIBUTING.md` 172; rincian di `docs/` (how-to, reference,
  explanation, decisions ADR 0001–0005). Pemeriksa: 496 tautan relatif valid, 175 butir pemetaan diperiksa, tanpa jejak percakapan.
- Koordinator: README root dibaca utuh; grep jejak percakapan pada README, ARCHITECTURE, CONTRIBUTING, dan `docs/` kosong; ukuran tiap README di bawah batas.
- Lanjutan di `pipeline-next`: cek tautan ulang setelah ronde shell, pemasangan ke 8081, lalu tahap 2 (UX-GUIDELINES, JOURNEYS, PLAN ke `docs/`).

### Verifikasi ronde shell (`thr_zc5vprzs4p`) dan pemasangan ke 8081

- Shell: bar halaman terbuka mati secara default (preferensi `users.workspace_tabs`, migrasi 000042, `PATCH /me` aditif), "Terakhir dibuka" di menu akun,
  timer di kaki sidebar (desktop), badge hanya untuk pengecualian, ID/pembuat dipindah ke bagian Info, glosarium id (Proyek, Tugas, Pengetahuan,
  Pengguna, Tinjauan, Sasaran; KPI dan PIC tetap), filter > 3 isian dilipat, checklist kejelasan di UX-GUIDELINES dan `screen-budget.jsonl` di harness.
  Suite cepat 73/73 lewat pool, 13/13 manusiawi.
- Gerbang koordinator di pohon kerja: `make check` 0; web typecheck, lint, test (65) 0.
- Pemasangan 8081: backup `palemo_v2-pre-deploy-1833.dump`, migrasi 37 → 42 (backfill PIC dan reviewer terisi), build API `devlogin` dan web mode dev
  ke `web-dist-dev`, restart, `readyz` 200. Login Staff, Supervisor, Manager, Admin berhasil tanpa error halaman atau 5xx; screenshot di `deploy-smoke/`.
- README tahap 2 berjalan paralel di `thr_zt3ebs9m67`; `EXECUTION.md` tetap di tempatnya.

### Verifikasi koordinator — dokumentasi tahap 2 (thr_zt3ebs9m67)

- Pemeriksa tautan dijalankan ulang: 657 tautan, 0 rusak.
- Grep jejak (`thr_`, koordinator, ronde, diminta, pemilik) di `docs/design`, `docs/journeys`, `docs/plans`, `docs/explanation`, `docs/decisions`: hanya istilah domain (divisi pemilik, pemilik platform, "Revisi diminta"), tidak ada jejak percakapan.
- Lima file lama tinggal pengalih 3 baris. `EXECUTION.md` tetap di tempat.
- `journeys/scripts/report.mjs` membaca `docs/journeys/` dan berjalan dengan exit 0.
- Status: diterima. Antrean kosong.

### Commit e0595b2

- Semua perubahan `v2/` sejak 6d9fd63 (247 file) di-commit lewat indeks sementara dan di-push ke `origin/v2-checkpoint`. `journeys/test-results` tidak ikut. Pemindaian rahasia bersih.

## Ronde motion dan stabilitas UI (paralel)

Empat thread berjalan bersamaan dengan pembagian file agar tidak bertabrakan (brief: `thr_7yu9vzp8fd/motion-round/`):

| Thread | Skill | Kepemilikan |
| --- | --- | --- |
| thr_6ctrwjkfi4 | interrupt-ui | primitif overlay, `shared/overlays`, `base.css`, `theme.css` |
| thr_trmc88sqpw | find-animation-opportunities, lalu animate | `styles/motion.css`, komponen fitur |
| thr_2w6qy6nshk | fix-layout-shift | skeleton, `shared/async`, state loading, `styles/stability.css` |
| thr_kni3mh67xa | break-ui | `src/dev/**`, interceptor dev-only; hanya laporan |

Find dan animate digabung dalam satu thread karena animate memakai hasil find.

### Perbaikan: ribbon Wordcraft tidak tampil

- Penyebab: default pertama kali `ribbonCollapsed = true`. Di dalam iframe, mengklik tab saat ribbon ringkas tidak menampilkan perintah.
- Perbaikan: `wordcraft-editor.tsx` memakai `ribbonCollapsed = false` dan versi penanda `palemo-editor-defaults` naik ke `2`, sehingga browser lama di-reset sekali. `docs/design/screen-patterns.md` ikut diperbarui.
- Deploy: build dev dari salinan bersih `e0595b2` ditambah perbaikan ini (pekerjaan thread yang sedang berjalan tidak ikut), lalu 8081 di-restart.
- Verifikasi: keadaan lama disimulasikan (penanda 1, ribbon ringkas). Saat editor dibuka, penanda menjadi 2 dan ribbon terbuka. Tab Home dan Insert menampilkan perintah (`wordcraft-ribbon/after-insert.jpg`).

## Knowledge langsung ke editor (thr_i39e8hxc4k)

- Keputusan pemilik produk: semua dokumen dibuka langsung di editor, pembaca dalam mode Viewing, halaman baca dihapus. `/edit` tetap ada sebagai redirect.
- Dijalankan paralel dengan ronde motion. `features/knowledge/**`, `routes/_app/knowledge/**`, dan `routes/_editor/**` sekarang dipegang thread ini; empat thread lain sudah diberi tahu. Snapshot API: `openapi-pre-kbeditor.yaml`. Brief: `kb-editor-only.md`.

### Verifikasi koordinator — thr_trmc88sqpw (find-animation-opportunities + animate)

- 3 kandidat dipasang: kartu kanban yang baru dipindah (fade + scale 0.96, 200 ms), state tekan segmen List/Board (scale 0.97, 100 ms), dan panel collapsible (fade + geser 4 px, 150 ms; menutup seketika). 7 kandidat ditolak dengan alasan; daftarnya di `web/research/animation-opportunities.md`.
- Dicek koordinator: kelas bersama `shared/lib/motion.ts` memakai `starting:` dengan varian `motion-safe`/`motion-reduce`. Kartu kanban punya `transition-[opacity,scale]` sehingga `starting:` berlaku. Typecheck dan eslint pada file yang diubah lulus di working tree saat ini.
- Thread melaporkan 65 unit test dan 18 tes journey lulus lewat pool. Tidak ada file Knowledge atau file milik thread lain yang disunting.
- Catatan: satu task di DB dev 8081 sempat dipindah untuk pengukuran, lalu dikembalikan.

## My work: KPI ke halaman sendiri, List satu kolom (thr_69iu7x8c53)

- Keputusan pemilik produk: KPI saya jadi halaman terpisah. My work hanya berisi tugas, ditambah pengingat KPI yang perlu diisi. List grid (tanpa dasar keputusan tercatat) diganti daftar satu kolom.
- Dijalankan paralel. Thread ini memegang `features/my-work/**` dan `navigation.ts`; thread lain sudah diberi tahu. Snapshot API: `openapi-pre-mykpis.yaml`.

## Task management lebih longgar, seperti Trello (thr_wjecy542ap)

- Keputusan pemilik produk ("perbolehkan semua"):
  - review opsional, kecuali diwajibkan tugas atau induknya;
  - perpindahan bebas untuk tugas tanpa review;
  - seret ke Dalam review tanpa dialog;
  - urutan kartu dalam kolom;
  - anggota tim boleh memindahkan kartu.
- Menggantikan sebagian ADR 0022 dan 0034. Dijalankan paralel. Thread ini memegang `features/tasks/**`, `features/reviews/**`, dan API task/review. Snapshot API: `openapi-pre-taskloose.yaml`.
- Tambahan "samakan dengan trello" (tahap 2 di thread yang sama karena file dan tabelnya sama): tambah kartu di kolom, buka kartu di sheet, label berwarna, kolom kustom per project yang dipetakan ke kategori status, dan arsip kartu. Brief: `task-trello-phase2.md`.
- Pool journey milik thr_trmc88sqpw (sudah selesai, run: none) diturunkan koordinator dengan `down --force` supaya thr_69iu7x8c53 bisa lanjut.

### Verifikasi koordinator — thr_6ctrwjkfi4 (interrupt-ui)

- Tujuh perbaikan overlay:
  - popover dan select memakai transisi, bukan keyframe;
  - backdrop dialog, sheet, dan toast yang sedang keluar tidak menangkap klik;
  - overlay yang di-lazy-load beranimasi saat pertama dibuka (`use-open-after-mount.ts`);
  - tooltip tetangga dan aksi keyboard tanpa animasi;
  - route pending bar bisa dibelokkan.
- Dicek koordinator: typecheck dan eslint lulus pada `components/ui`, `app/shell/top-bar.tsx`, dan seluruh tree. Build produksi lulus.
- Belum: journey overlay (J-A2, J-A3, J-S1, J-S6, J-V2, J-N1, J-K3, J-M1, J-R1) gagal jalan karena template pool "dirty version 43" dari migrasi thr_wjecy542ap. Regex migrasi sudah diperbaiki thread itu, dan thread itu diminta membangun ulang template. Status "Animasi bisa diinterupsi" di `docs/design/interaction-and-motion.md` masih P.

### Verifikasi koordinator — thr_kni3mh67xa (break-ui)

- Laporan: 6 Broken, 9 Ugly, 1 Fragile; 8 keputusan dengan rekomendasi. Komponen tidak diubah.
- Kait dev di `api/client.ts:194` aktif hanya bila `import.meta.env.DEV && import.meta.hot` (Vite dev server). Dicek koordinator: build produksi ke `/tmp/prodcheck` tidak mengandung string dev (0 file).
- Perbaikan menunggu pilihan pemilik produk. Sebagian lokasinya milik thread yang masih berjalan (my-work, Knowledge, tasks).
- Journey overlay (J-A2, J-A3, J-S1, J-S6, J-V2, J-N1, J-K3, J-M1, J-R1; desktop dan mobile) dijalankan koordinator lewat pool setelah template dibangun ulang: 17 lulus, 0 gagal (2,7 menit, mode fast). Tree saat itu berisi WIP thread lain. Catatan: `pool.sh run` tidak menunggu run lock (`JOURNEY_LOCK_WAIT` hanya untuk pool lock), sehingga perlu loop retry.

### Verifikasi koordinator — thr_69iu7x8c53 (KPI saya terpisah, List satu kolom)

- `/my-kpis`: KPI yang perlu diperbarui + Isi semua, lalu KPI {tahun} dengan pemilih tahun. Sidebar Staff/Supervisor/Manager menaruh KPI saya tepat di bawah My work. Di ponsel, Staff mendapatkannya di bottom nav, Supervisor dan Manager di sheet Lainnya (`moreOnPhone`). My work menampilkan pengingat satu baris. Redirect `/my-work?kpi=&checkin=` ke `/my-kpis`. ADR 0035.
- Dicek koordinator: file dan route ada (`features/my-kpis/**`, `routes/_app/my-kpis.tsx`, `navigation.ts:41,116-132`). Grid lama tidak tersisa di my-work. Typecheck dan eslint lulus. Screenshot Staff 1280 menunjukkan daftar satu kolom (Tugas, Sumber, Tenggat, Status, PIC).
- Thread melaporkan: 67 tes unit lulus, build lulus (entry 446,41 kB), dan 10/10 run journey lulus (J-S1, J-K3, J-T1, J-K6, J-K8, J-V0, J-V4).
- Sisa:
  - tab `/my-kpis` di Halaman terbuka hanya bertahan per sesi, karena butuh nilai enum baru di allowlist `workspace-tabs` API;
  - kolom Status kosong untuk To do;
  - tenggat dan "Overdue by" tampil dua baris;
  - string id baru milik thread Knowledge masih kosong (sudah diteruskan).
- Pemilik produk: journey dihentikan dulu dan dijalankan sekali di akhir ronde. Thread thr_2w6qy6nshk, thr_i39e8hxc4k, dan thr_wjecy542ap diminta menghentikan run dan hanya memperbarui spec plus typecheck journeys. Koordinator menjalankan suite lengkap setelah semua thread selesai.

### Verifikasi koordinator — thr_2w6qy6nshk (fix-layout-shift)

- Diukur 54 kombinasi halaman × peran × lebar (Slow 4G, cache mati, CPU 4× di 390 px); 38 kombinasi sudah CLS 0 sejak awal.
- Hasil perbaikan:
  - dashboard Manager di ponsel 0.054 → 0.003;
  - pengaturan org di ponsel 0.048 → 0;
  - detail KPI di ponsel 0.005 → 0, dan tombol tidak lagi turun 29 px saat hendak diketuk;
  - header tabel tidak lagi melompat (`DataTable` memakai `minWidth` yang sama di skeleton);
  - tombol simpan tidak berubah lebar (`PendingLabel`).
- Dicek koordinator: `shared/async/pending-label.tsx` dipakai `submit-button.tsx:29`, dan `data-table.tsx:59-122` memakai `minWidth`. Typecheck dan eslint (`shared`, `org`, `dashboard`, `objectives`) lulus. Ada 8 video sebelum/sesudah.
- Sisa:
  - Knowledge di ponsel 0.229 → 0.10, diteruskan ke thr_i39e8hxc4k;
  - dashboard Supervisor di ponsel 0.044;
  - detail review di ponsel ±0.019, area thr_wjecy542ap.
- Daemon bb sempat restart, sehingga thr_i39e8hxc4k dan thr_wjecy542ap terhenti dengan error. Keduanya dilanjutkan dengan `bb thread retry`.

## Perbaikan temuan break-ui (thr_e8te4j9xid)

- Pemilik produk: "lanjut" berarti semua temuan diperbaiki dengan rekomendasi Part 2.
- 12 item di area bebas dikerjakan thread ini.
- Item di area thread lain diteruskan ke pemiliknya:
  - reviewer jamak, Markdown deskripsi, nama RTL reviewer, batas email, dan skeleton review: ke thr_wjecy542ap;
  - kartu Knowledge: ke thr_i39e8hxc4k.
- Brief: `breakui-fix.md`.
- Pemilik produk: "jalankan di localhost saja". Share BB Connect untuk 8081 dan 8770 dicabut (`bb connect unexpose`); aplikasi hanya di http://localhost:8081 dan galeri di http://localhost:8770. Share port lain tidak disentuh.

### Verifikasi koordinator — thr_i39e8hxc4k (Knowledge langsung ke editor)

- `/knowledge/$id` membuka editor (`routes/_editor/knowledge/$id/index.tsx`), dan `edit.tsx` menjadi redirect. Halaman baca dihapus. Pembaca masuk mode Viewing yang dikunci dengan `review.restrict` readOnly (kata sandi acak yang tidak disimpan), dan bridge tidak pernah menyimpan. ADR 0036.
- Dicek koordinator:
  - `go test ./internal/server -run TestKnowledgeReaderCannotWriteTheDocument` lulus;
  - typecheck lulus;
  - katalog id: 0 msgstr kosong selain header.
- Thread melaporkan: lint, 75 tes, build, `make check`, dan typecheck journeys lulus; entry 446,41 kB.
- Menyimpang dari brief: editor membuka dokumen terbit dalam Viewing, dengan satu klik Edit. Alasannya, head dokumen memakai `coalesce(working, version)`, sehingga autosave langsung terlihat pembaca. Daftar isi halaman baca lama hilang.
- **Risiko performa** (perlu keputusan pemilik produk): waktu buka dengan cache kosong naik dari ±0,2 detik menjadi 3–4,3 detik di desktop, dan dari 1,6 menjadi ±27 detik di ponsel Fast 4G (wasm Wordcraft 25,5 MB). Kunjungan berikutnya ±2–3 detik.
- Journey J-W1, J-W2, J-W5, J-W6, J-W8, J-W9, J-W10, J-W11, J-W12, dan J-W13 (baru) belum lulus penuh dan masuk suite akhir. J-W1 dan J-W12 sempat gagal, lalu diperbaiki tanpa dijalankan ulang.
- Pemilik produk memutuskan waktu muat Knowledge (pertama kali ±27 detik di ponsel 4G) dibiarkan dulu, tanpa mitigasi.
- Pemilik produk: "tampilkan bar tab". Di DB dev `palemo_v2`, `users.workspace_tabs = true` untuk 56/56 pengguna (UPDATE langsung sebagai superuser, bukan lewat API, jadi tidak masuk audit aplikasi). Dicek sebagai Staff: bar tab tampil (`tabs/tab-bar-on.jpg`). Default untuk pengguna baru (migrasi `DEFAULT true` dan dokumen) menunggu migrasi thr_wjecy542ap selesai, agar nomornya tidak bentrok.

### Verifikasi koordinator — thr_e8te4j9xid (perbaikan break-ui)

- 11 dari 12 temuan hilang. #8 hilang sebagian: tenggat dan keterangan terlambat di My work baru satu baris mulai 1536 px. Halaman yang bisa digeser ke samping turun dari 13 temuan menjadi 0 di mode worst, empty, one, huge, dan demo.
- Tambahan baru: `NameList` (`Intl.ListFormat` + `<bdi>`), `completionPercent` (99,9% tidak lagi tampil 100%), inisial yang dipakai bersama dengan unit test, dan status To do di My work. Spec J-T1 dan J-V6 diperbarui.
- Dicek koordinator: file ada, eslint lulus, `bun run test` 96 lulus dan 0 gagal. Typecheck gagal hanya di `features/tasks/board/task-board.tsx:107`: modul `board-archive-sheet` belum ada karena tahap 2 thr_wjecy542ap belum selesai. Bukan dari thread ini.
- Pemilik produk: kata "Due" dihapus dari kolom tenggat My work di md+ (`my-task-row.tsx:70-71`; di ponsel tetap "Due …" karena tidak ada judul kolom). Kolom tenggat di xl/2xl 16rem, kolom Source xl 12rem. Dicek dengan Playwright di 1440 px: tanggal dan "Overdue by …" berada di satu baris (`tabs/mywork-1440-due.png`). Lint dan prettier lulus. J-V4 langkah 7 kini memeriksa `time:visible` (typecheck journeys lulus).

### Verifikasi koordinator — thr_wjecy542ap (task management seperti Trello, tahap 1 dan 2)

- Tahap 1:
  - review opsional (`review_required` di task, project, dan objective; task lama yang punya riwayat review tetap wajib);
  - pindah bebas tanpa review;
  - seret ke In review tanpa dialog, dengan "Add note";
  - `board_rank` fraksional;
  - anggota tim boleh memindahkan kartu.
- Tahap 2:
  - kartu cepat di kolom;
  - sheet kartu;
  - label per divisi (maksimal 30);
  - kolom kustom per project yang dipetakan ke kategori status;
  - arsip.
- Tambahan break-ui (a–e) dan migrasi 45 (email ≤ 254, `NOT VALID`). ADR 0037 dan 0038.
- Dicek koordinator:
  - oasdiff breaking terhadap `openapi-pre-taskloose`, `-mykpis`, dan `-kbeditor`: tidak ada breaking change; changelog: 83 info, 0 warning, 0 error;
  - web: typecheck, lint, dan 109 tes lulus; katalog id tanpa msgstr kosong;
  - typecheck journeys lulus.
- `make check` pertama gagal karena koordinator menambah migrasi 46 saat tes berjalan, sehingga template DB tes `palemo_test_tpl_*` berganti di tengah run. Dijalankan ulang sendirian.

### Default bar tab menyala (koordinator)

- Migrasi `000046_workspace_tabs_default_on`: `DEFAULT true`.
- `theme-init.js:43` dan `preferences-storage.ts:83` menganggap preferensi kosong sebagai "on".
- `docs/design/navigation.md` dan `docs/plans/web-screen-map.md` diperbarui.
- `TestMeWorkspaceTabsPreferenceIsOwnAndAudited` dibalik (default true, nonaktifkan, audit true→false) dan lulus.

### Deploy ke 8081 (akhir ronde)

- Backup `palemo_v2-pre-deploy-1216-1004.dump`. `make migrate-up` 42 → 46 tanpa dirty. Backfill: 72 dari 418 task tetap `review_required`, dan semua task punya `board_rank`.
- Web mode dev di-build dari working tree ke `web-dist-dev`, API dengan `-tags devlogin`, lalu 8081 di-restart. `readyz` 200, dan index yang disajikan `index-BSGEGS79.js`.
- Smoke test Playwright pada 1440 px, tanpa page error dan tanpa respons 5xx:
  - Staff: My work List dan Board, My KPIs, Knowledge, Projects;
  - Supervisor: Operations, My KPIs, Review queue;
  - Manager: Performance, My KPIs;
  - Admin: Organisasi, Pengguna.
  Screenshot di `deploy-smoke-2/`. Login lewat `localhost:8081` maupun `127.0.0.1:8081` berhasil.

## Safari dan filter task management (paralel)

- Laporan pemilik produk: kartu papan berantakan di Safari. Direproduksi dengan Playwright WebKit: kartu 155 px, judul 1.400 px. Penyebabnya, min-content elemen line-clamp dengan `overflow-wrap:anywhere` di dalam track grid implisit `auto`. Diperbaiki koordinator di `task-board.tsx` (`grid-cols-[minmax(0,1fr)]` pada kartu), lalu dicek ulang di WebKit lewat Vite dev: judul 129 px, kartu rapi (`tabs/webkit-board-fixed.png`). Belum di-deploy ke 8081.
- Pertanyaan pemilik produk: kenapa tidak ada filter, dan apakah sudah ada riset? Jawabannya, riset khusus filter, urutan, dan pengelompokan task belum ada. Riset lama hanya membahas pengelompokan My work. Board My work juga kehilangan Due dan Search.
- thr_pg2mn7am75: sapu WebKit di seluruh aplikasi.
- thr_2ixv7e5h9n: riset filter task (Trello, Asana, Linear, Jira, ClickUp, monday), lalu implementasi yang wajib. Snapshot API: `openapi-pre-taskfilters.yaml`.
- Keduanya paralel. Kepemilikan file dipisah: file task, my-work, dan papan dipegang thr_2ixv7e5h9n; temuan Safari di sana diteruskan ke thr_2ixv7e5h9n.
- Pemilik produk: "journey stop dulu". Suite akhir dihentikan di tengah jalan (±74 hasil, 11 baris ✘), lalu pool diturunkan. Hasil parsial ada di `journeys-final.log` dan belum dianalisis. Suite lengkap dijalankan ulang setelah thread Safari dan filter selesai.

## Riset kolaborasi task (thr_uy9qddugpv)

- Pertanyaan pemilik produk: bagaimana kolaborasi seperti Trello? Yang belum ada: komentar task, @mention, notifikasi, follower, pembaruan papan langsung, dan lampiran.
- Riset dijalankan sekarang, paralel, tanpa tumpang tindih file (hanya `web/research/task-collaboration.md`). Implementasi menyusul setelah thread filter selesai, karena menyentuh area task yang sama.
- Tambahan pemilik produk: sertakan praktik terbaik implementasi (outbox/River, cek izin notifikasi, SSE vs polling, OWASP, pengujian, rencana per gelombang). Dikirim ke thr_uy9qddugpv (`collab-bestpractice.md`).
- Arahan pemilik produk: "kita fokus ke bagian staff dulu". thr_2ixv7e5h9n, thr_pg2mn7am75, dan thr_uy9qddugpv diminta mendahulukan layar dan alur Staff; peran lain ditunda tanpa boleh rusak.
- Pemilik produk: inti Staff adalah tugas dan KPI. Prioritasnya tugas, lalu KPI saya, baru Knowledge. Sudah diteruskan ke tiga thread aktif.
- Tambahan riset dari pemilik produk ke thr_uy9qddugpv: lampiran tugas, tugas berulang, dan bukti dukung realisasi KPI, lengkap dengan praktik terbaiknya (`collab-extra.md`).

### Verifikasi koordinator — thr_uy9qddugpv (riset kolaborasi)

- `web/research/task-collaboration.md`: 1.539 baris, 150 tautan sumber. Isi: bagian A (A1–A9, perbandingan aplikasi), bagian B (B1–B11, praktik terbaik), bagian C (gelombang 1–7), dan pertanyaan terbuka. Tidak ada kode yang diubah.
- Gelombang:
  1. kolaborasi Staff: polling, notifikasi + lonceng, komentar + follow, mention;
  2. lampiran;
  3. bukti KPI;
  4. tenggat dan tugas berulang;
  5. Supervisor/Manager;
  6. email (nanti);
  7. SSE (nanti).
- Gelombang 1 menunggu thr_2ixv7e5h9n (filter) selesai, karena file task dan API task-nya sama. Lima pertanyaan terbuka diajukan ke pemilik produk.

## Gelombang kolaborasi 1 (thr_s888xn6ud6)

- Pemilik produk: SSE dimajukan ke gelombang 1, supaya papan berubah seketika seperti Trello. Trello memakai WebSocket dengan polling sebagai cadangan, dan message bus Redis → RabbitMQ → Kafka (sumber: blog Trello 2012 dan Atlassian 2018, dibaca koordinator).
- Cakupan: SSE, notifikasi in-app + lonceng, komentar, follow, dan @mention untuk Staff.
- Siapa boleh berkomentar: default tim task (rekomendasi riset), belum dikonfirmasi pemilik produk. Empat pertanyaan lain (kuota lampiran, malware, kalender libur, bukti KPI wajib) baru diperlukan di gelombang 2–4.
- Infrastruktur berjalan paralel. Integrasi ke file task menunggu thr_2ixv7e5h9n. Migrasi 000048 ke atas. Snapshot API: `openapi-pre-collab1.yaml`.
- Pemilik produk: halaman tugas Staff menjadi papan tim ("bukan My Work", hanya Board, tanpa List), berisi tugas tim dengan filter "Ditugaskan ke saya". Diteruskan ke thr_2ixv7e5h9n (pemilik file; `tasks-board-only.md`) dan diinfokan ke thr_s888xn6ud6. Ini menggantikan sebagian ADR 0035.
- Pemilik produk (2026-12-16): v2 hanya untuk pengembangan dan tidak dipakai di produksi, jadi perubahan yang memutus kompatibilitas API dan data diizinkan. Aturan "API hanya aditif", gerbang oasdiff breaking, `NOT VALID`, dan lapisan kompatibilitas lama tidak berlaku lagi. Yang tetap berlaku: isolasi tenant/RLS, otorisasi backend, audit, idempotensi, validasi input, rahasia tidak terekspos, dan file migrasi yang sudah diterapkan tidak boleh diubah. Diteruskan ke thr_2ixv7e5h9n dan thr_s888xn6ud6.
- thr_pg2mn7am75 (sapuan Safari/WebKit, Staff) diverifikasi koordinator: 15 layar Staff diukur pada lebar 1440, 1024, dan 390. Ditemukan satu masalah khusus WebKit: kartu Projects di ponsel membuat halaman melebar jadi 677 px. Perbaikannya `grid-cols-[minmax(0,1fr)]` di `projects-page.tsx:185`; eslint file lulus, dan screenshot sesudah perbaikan menunjukkan halaman 390 px tanpa luapan. Dua temuan di detail tugas (nama reviewer di 1024, label PIC di 390) juga terjadi di Chromium; keduanya diteruskan ke thr_2ixv7e5h9n. Penanda selesai thr_2ixv7e5h9n pukul 10:54 berasal dari tahap sebelum perluasan papan tim, jadi dihapus; thread itu masih berjalan.
- Pemilik produk: saat kartu diseret, kolom tujuan diberi garis (`ring-2`), dan perilaku ini tidak ada di Trello. Koordinator mengubah `task-board.tsx`: garis kolom dihapus, dan garis tipis penanda posisi diganti slot abu-abu setinggi kartu yang diseret (`--board-drag-h`). Diuji dengan event drag sintetis di Vite dev, Chromium dan WebKit: slot 84 px = tinggi kartu, `box-shadow` kolom `none`. Screenshot `tabs/drag-placeholder-cr.png`. Diteruskan ke thr_2ixv7e5h9n (pemilik file).
- Pemilik produk: penanda kolom ternyata juga ada di Trello, tetapi versi kita rusak (garisnya terpotong oleh kontainer scroll), dan Trello beranimasi halus. Koordinator mengembalikan penanda kolom sebagai `ring-inset` (`ring-primary/40`, dengan transisi), lalu menambahkan `board/use-flip.ts`: kartu bergeser 180 ms ease-out ketika slot jatuh berpindah atau urutan kartu berubah, dan tidak beranimasi pada `prefers-reduced-motion`. Diuji dengan seret mouse sungguhan lewat Playwright di Chromium dan WebKit: hingga 11 animasi berjalan dalam satu kolom, ring inset tidak terpotong, slot 104 px = tinggi kartu. Lint lulus; typecheck tanpa galat di file ini (galat yang tersisa dari pekerjaan thr_2ixv7e5h9n yang belum selesai). Video `tabs/dragvid-cr/`. Diteruskan ke thr_2ixv7e5h9n.
- Koordinator mempelajari perilaku seret di board Trello milik pemilik produk (OCS MVP) lewat Yab. Seret ditiru dengan event sintetis lalu dibatalkan dengan `dragend` tanpa `drop`; isi board diperiksa tidak berubah. Hasil ukur Trello: kartu asal tetap di tempat dengan opacity 0.4; list tujuan diberi outline 2 px solid biru pada seluruh list (radius 12 px); slot jatuh setinggi kartu yang diseret (84 px, radius 8 px, latar abu-abu sangat tipis); kartu lain bergeser halus sekitar 160 ms. Penyesuaian di Palemo: kartu asal `opacity-40` (sebelumnya 60%), ring kolom `ring-primary` solid. Ring tetap `ring-inset` karena kontainer scroll memotong outline luar. Diteruskan ke thr_2ixv7e5h9n.
- Pembersihan disk atas permintaan pemilik produk. Yang dihapus: penyimpanan 580 thread Palemo yang sudah selesai (sekitar 15 GB), artefak journey lama milik koordinator (`test-results-pool`, `traces`, `test-results`), cadangan DB lama `palemo_v2-pre-deploy-1833.dump` (cadangan terbaru `…1216-1004.dump` tetap ada), cache build Go, dan cache build Docker (57 GB). Ruang kosong naik dari 303 GiB menjadi 398 GiB. Yang tidak disentuh: thread yang masih berjalan, dua thread berstatus error, worktree dan data milik proyek lain, dan volume Docker.
- Pembersihan lanjutan atas permintaan pemilik produk ("bersihkan sisanya juga"). 197 environment worktree bb milik proyek lain (ankoros, nirba, dan lainnya) dihapus lewat `bb environment archive-threads` lalu `bb environment delete`; thread-thread yang sudah selesai di dalamnya ikut diarsipkan. Sebelum dihapus, perubahan yang belum di-commit (`uncommitted.patch` dan `untracked.tgz`) serta commit yang belum di-push (`unpushed.bundle`) dicadangkan ke `~/worktree-backups-2026-12-16` (23 worktree, 24 MB). Volume Docker anonim yang tidak terpakai (25,3 GB) dan image yang tidak dipakai (14,1 GB) juga dihapus. Container yang sedang berjalan tidak tersentuh. Ruang kosong sekarang sekitar 450 GiB.
- thr_2ixv7e5h9n (papan tim Tasks) diverifikasi koordinator: `/tasks` hanya papan, dengan filter "Ditugaskan ke saya", PIC, Due, dan pencarian. `/my-work` dan `GET /me/tasks` dihapus (breaking, diizinkan). ADR 0040. Perubahan seret-lepas koordinator (`useFlip`, slot setinggi kartu, `ring-inset`, `opacity-40`) tetap utuh.
- thr_s888xn6ud6 (gelombang kolaborasi 1) diverifikasi koordinator: SSE `GET /stream`, notifikasi + Inbox + lonceng, komentar, follow, dan @mention; migrasi 000048; ADR 0041–0043; journey J-S13 (belum dijalankan).
- Verifikasi gabungan: `make openapi-baseline` (baseline diterima ulang karena breaking diizinkan), lalu `make check` exit 0. Web: typecheck dan lint lulus; `bun test` 126 lulus; typecheck journeys lulus.
- Deploy ke 8081: cadangan DB `palemo_v2-pre-deploy-1216-1153.dump`; migrasi 47–48 diterapkan (versi 48, tidak dirty); `web-dist-dev` dan `api-8081` diganti (versi sebelumnya disimpan sebagai `.prev`); `readyz` 200. Smoke test 4 peran di Chromium dan WebKit: semua halaman tampil (Tasks, Inbox, My KPIs, Knowledge, Projects, Operations, Review queue, Performance, Organisasi, Pengguna), 0 page error, 0 respons 5xx. Screenshot di `deploy-smoke-3/`.
- Gelombang 2+3 (lampiran task + bukti KPI) dijalankan di thr_3kw9qq2ui5 (migrasi 049–052). Gelombang 4 (notifikasi tenggat + tugas berulang) dijalankan paralel di thr_km5bwrfvhp (migrasi 053 ke atas). Default untuk pertanyaan yang belum dijawab: 25 MB per berkas, kuota 5 GB per tenant, pemindai malware opsional dan mati secara bawaan (allowlist tipe dicek dari isi), bukti KPI opsional, belum ada kalender libur (opsi lewati akhir pekan), zona waktu tenant dengan default `Asia/Makassar`.
- thr_km5bwrfvhp (gelombang 4: notifikasi tenggat + tugas berulang) diverifikasi koordinator. Isinya: migrasi 000053 (`recurring_series` dengan RLS, `tasks.recurring_series_id` + `occurrence_date` unik, jenis notifikasi `due_tomorrow`/`due_today`), job harian per tenant, opsi Ulangi di dialog buat task, ADR 0046, dan journey J-S15 (belum dijalankan). Thread melaporkan `make check` lulus. Diulang koordinator: `go test ./internal/tasks/...` dan tes server `Recurr|Due` lulus, typecheck web lulus. `make check` penuh dan deploy menunggu gelombang 2+3 (thr_3kw9qq2ui5) selesai, karena working tree masih berisi pekerjaannya. Gelombang 5 juga menunggu, karena memakai bukti KPI dari gelombang 3.
- thr_3kw9qq2ui5 (gelombang 2+3: lampiran task + bukti realisasi KPI) diverifikasi koordinator. Isinya: migrasi 000049–000051 (`stored_files`, `task_attachments`, `kpi_checkin_evidence`, semuanya RLS), layanan berkas `internal/files` (streaming, allowlist tipe dicek dari isi, 25 MB, kuota 5 GB), ADR 0044–0045, dan journey J-S14 dan J-K10 (belum dijalankan). Satu kekurangan diperbaiki koordinator: `api:check-codes` gagal karena empat kode error baru dari gelombang 1, 2 dan 4 (`comment_deleted`, `nothing_to_version`, `recurring_series_ended`, `recurring_series_limit`) belum punya pesan; pesan en dan id ditambahkan di `problem-codes.ts`. Verifikasi gabungan: `make check` exit 0; web typecheck, lint, dan 142 tes lulus; `api:check-codes` mencakup 100 kode; typecheck journeys lulus.
- Deploy ke 8081: cadangan `palemo_v2-pre-deploy-1216-*.dump`; migrasi 49, 50, 51, 53 diterapkan (versi 53, tidak dirty). Smoke test 4 peran di Chromium dan WebKit: 12 halaman tampil, 0 page error, 0 respons 5xx (`deploy-smoke-4/`).
- Gelombang 5 (digest tim, umpan balik realisasi KPI, bukti wajib per KPI, follower lain) dijalankan di thr_n2ifvcmdxh, migrasi 000054 ke atas, snapshot `openapi-pre-wave5.yaml`.
- thr_n2ifvcmdxh (gelombang 5: digest tim harian, umpan balik realisasi KPI, bukti wajib per KPI, pengikut lain + notifikasi status) diverifikasi koordinator. Isinya: migrasi 000054; Inbox digeneralisasi per subjek (`subject_id`: task, KPI, divisi, organisasi), sehingga `markMyNotificationsRead` sekarang memakai `subject_ids` (breaking, diizinkan); ADR 0047; journey J-K11. Diulang koordinator: `make check` exit 0; web typecheck, lint, dan 142 tes lulus; `api:check-codes` mencakup 102 kode; katalog id tanpa msgstr kosong; typecheck journeys lulus.
- `lint:goto` gagal di J-S13 (dari gelombang 1): spec membuka pengguna kedua dengan `browser.newContext` dan `page.goto`. Koordinator memindahkan login pengguna kedua ke helper `journeys/lib/second-user.ts` (`openSecondUser`), sehingga spec hanya memakai aksi UI. `lint:goto` lulus (79 file), typecheck journeys lulus.
- Deploy ke 8081: cadangan `palemo_v2-pre-deploy-1216-1402.dump`; migrasi 54 diterapkan (versi 54, tidak dirty). Smoke test 4 peran di Chromium dan WebKit: 12/12 halaman, 0 page error, 0 respons 5xx (`deploy-smoke-5/`). Gelombang 1–5 rencana kolaborasi selesai. Berikutnya: suite journey lengkap di akhir ronde.
- Suite journey akhir ronde sempat dijalankan koordinator, lalu dihentikan atas permintaan pemilik produk ("ga usah jalankan ini sebelum aku minta"). Pool sudah dimatikan (`pool.sh down --force`), dan tidak ada proses Playwright tersisa. Hasil parsial tidak dipakai. Mulai sekarang journey hanya dijalankan bila pemilik produk memintanya.
- Pemilik produk: kartu tanpa PIC ditolak masuk In review ("Assign a PIC before submitting for review"), padahal review opsional. Pemblokirnya ada di tiga tempat: `reviews.submitLocked` (`task_unassigned`), `authz.CanSubmit` (`HasAssignee`), dan `move_targets`, ditambah `board-model.ts` di web. Dikerjakan di thr_wkbrnjkqw8. Usulan koordinator: bila task tanpa PIC, pengaju menjadi subjek review; keputusan akhir dicatat di ADR baru yang memperbarui ADR 0037.
- Pemilik produk: "ini terlalu strict, di trello itu ga seperti ini". Cakupan thr_wkbrnjkqw8 diperluas: setiap kartu bisa dipindah ke kolom mana pun, termasuk keluar dari In review dan dari Done/Rejected (dibuka lagi). Review tetap ada tetapi tidak pernah memblokir. Masuk In review membuka permintaan review, dan keluar dari In review secara manual menarik review itu. Keputusan reviewer tetap memindahkan kartu. `review_required` tidak lagi memblokir. Otorisasi siapa yang boleh memindahkan tetap di backend. ADR baru menggantikan bagian ketat ADR 0037.
- Pemilik produk: kolom Needs revision tidak perlu ada; kartu kembali ke In progress. Diteruskan ke thr_wkbrnjkqw8. Status `revision` dihapus, dan keputusan "minta revisi" memindahkan task ke `in_progress` dengan penanda teks "Revision requested". Migrasi baru setelah 000054 memindahkan task `revision` yang ada, dijalankan per tenant.
- Pemilik produk: aturan ketat mengganggu pekerjaan di lapangan; orang sulit melanjutkan pekerjaan lain. Keputusan default koordinator, diteruskan ke thr_wkbrnjkqw8: papan bebas sepenuhnya; progres KPI/objective/misi/project menghitung task Done, kecuali task wajib review yang belum disetujui (kartu bertanda "Belum disetujui", review tetap menunggu di Review queue, tanpa memblokir). Aturan hitung ada di satu predikat bersama, jadi bisa diganti ke "semua Done dihitung" dengan satu perubahan.
- Pemilik produk menyetujui definisi kepentingan setiap peran. Dokumen ditulis di `docs/explanation/role-interests.md` dan ditautkan dari `docs/README.md`. Prinsipnya: papan task adalah alat kerja Staff dan tidak boleh menahan perpindahan kartu; kebutuhan Supervisor dan Manager dipenuhi lewat Review queue, umpan balik, bukti wajib per KPI, dan cara progres dihitung. Diinfokan ke thr_wkbrnjkqw8 untuk ditautkan dari ADR-nya.
- Koordinator mempelajari Multica (`multica-ai/multica`, commit `9e965dc`) atas permintaan pemilik produk. Catatan ada di `web/research/multica-comparison.md`. Temuan: workspace Multica = tenant; pemisahan internal memakai project privat, bukan workspace; status bisa diubah bebas; review hanya status `in_review` plus workflow opsional; ada status `blocked`; kolom kustom wajib punya kategori.
- thr_wkbrnjkqw8 (papan bebas, review tanpa menahan, Needs revision dihapus) diverifikasi koordinator. Isinya: ADR 0048 menggantikan bagian ketat ADR 0037; migrasi 000055 (review `withdrawn`), 000056 (`revision` → `in_progress` per tenant), 000057–000058 (fungsi `task_counts_done`: task wajib review dihitung setelah disetujui); journey J-S16 baru, sedangkan J-S6, J-S8, dan J-V2 diperbarui. Diulang koordinator: `make check` exit 0; web typecheck, lint, dan 143 tes lulus; `api:check-codes` mencakup 101 kode; katalog id lengkap; typecheck journeys dan `lint:goto` (80 file) lulus.
- Deploy ke 8081: cadangan DB diambil, migrasi 55–58 diterapkan (versi 58, tidak dirty), dan 6 task `revision` pindah ke `in_progress`. Seret mouse sungguhan sebagai Staff di Chromium: kolom papan sekarang To do, In progress, In review, Done. Ketiga perpindahan berhasil: In review → In progress (review #1 menjadi `withdrawn` di DB), Done → To do (dibuka lagi), To do → Done. 0 error. Smoke test 4 peran di Chromium dan WebKit: 12/12 halaman, 0 error (`deploy-smoke-6/`).
- Pemilik produk: tanda "Belum disetujui" tidak perlu ada. Koordinator menghapus penanda `unapproved` dari kartu papan (`board-review-mark.tsx`, `board-model.ts`) dan banner di sheet (`task-detail-body.tsx`). `awaiting_approval` tetap dipakai untuk perhitungan progres (`task_counts_done`). Tes, J-S16, ADR 0048, `screen-patterns.md`, `glossary.md`, `journeys/staff.md`, dan `role-interests.md` diperbarui; katalog i18n diekstrak ulang. Typecheck, lint, 143 tes, dan typecheck journeys lulus. Build web dideploy ulang ke 8081; papan Staff tidak lagi memuat teks "Not yet approved" (hanya "Review requested" dan "Revision requested"), 0 error.
