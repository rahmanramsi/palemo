# Rencana — Palemo v2 Web (React)

## Status: Disetujui 2026-12-11 — semua keputusan W1–W14 dan D1–D2
## Dibuat: 2026-12-11

## 1. Arah

- v2/web adalah **penulisan ulang**, sama seperti API (lihat `v2/api/PLAN.md` §1): tidak ada kode,
  komponen, CSS, atau struktur layar yang dibawa dari `web/` lama. **Pengecualian (2026-12-11):
  gaya visual dashboard aplikasi lama dipertahankan** — warna, preset tema (`--tone-*`), font,
  kepadatan, dan tata letak shell — tetapi dibangun ulang sebagai token Tailwind/shadcn, bukan
  menyalin CSS lama.
- Layar diturunkan dari **journey tiap role** (`v2/api/PLAN.md` §3), bukan dari daftar fitur.
- Web adalah SPA yang hanya bicara dengan `v2/api` di origin yang sama, memakai cookie session.
  Kontrak tunggal: `v2/api/openapi.yaml`; client digenerate, tidak ditulis tangan.
- Aturan `specs/05-security-performance-standards.md` berlaku: pagination, debounce, batalkan
  request usang, code splitting, review bila initial bundle naik > 30 kB gzip, render konten aman,
  tidak ada secret di browser storage.
- Dasar teknis: `v2/web/research/react-best-practices.md` (riset 2026-12-11).

## 2. Keputusan

| # | Usulan | Alternatif | Alasan |
|---|---|---|---|
| W1 | SPA dengan Vite 8 + React 19.3 + React Compiler 1.0, tanpa SSR | Next.js, React Router framework mode | Dashboard di balik login, tanpa kebutuhan SEO; API sudah Go. react.dev menyebut SPA dengan Vite sah untuk kasus ini |
| W2 | **Diputuskan 2026-12-11.** **TypeScript 7** langsung (strict + `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `moduleResolution: bundler`). Lint minimal tidak memakai aturan bertipe, jadi tidak butuh API TypeScript; bila parser lint tetap menuntut TS < 6.1, parser itu diberi TS 6 sebagai dependensi lint saja (diverifikasi di W0) | TS 6 dulu | Keputusan pemilik produk; typecheck ~10x lebih cepat |
| W3 | Router: **TanStack Router** (file-based, `autoCodeSplitting`, search params divalidasi Zod) | React Router 8 | Hampir semua layar adalah daftar dengan filter; filter di URL bertipe dan tervalidasi, terintegrasi dengan TanStack Query |
| W4 | Data server: TanStack Query 5 (`queryOptions`, `signal` ke setiap request, `placeholderData` saat ganti halaman, invalidasi setelah mutasi) | loader router saja | Cache, pembatalan, retry, dan invalidasi bawaan |
| W5 | Client API: **Orval 8** dari `openapi.yaml` (fetch + hook Query + skema Zod) dengan satu mutator buatan sendiri | Kubb; openapi-fetch (**tidak**: maintenance mode sejak 2026-09-19) | Satu sumber tipe dan validasi dengan API |
| W6 | Form: **TanStack Form** + Zod 4 (skema dari Orval) | React Hook Form 7 (v8 masih beta) | Standard Schema native, satu ekosistem dengan Router/Query |
| W7 | **Diputuskan 2026-12-11.** Tampilan: **Tailwind CSS 4 + shadcn/ui** (primitif Base UI, default shadcn); ikon lucide-react. Gaya visual mengikuti dashboard aplikasi lama (§1), diterjemahkan ke token tema shadcn (CSS variables) termasuk preset tone | CSS Modules + React Aria | Keputusan pemilik produk: bergerak cepat dengan komponen siap pakai |
| W8 | Client state: URL search params + state lokal + Context kecil (session, tema). Zustand hanya bila terbukti perlu | Zustand/Jotai sejak awal | Satu sumber kebenaran; rerender minimal |
| W9 | Konten: satu komponen `SafeMarkdown` (Markdown tanpa HTML mentah; DOMPurify bila HTML diperlukan). `dangerouslySetInnerHTML` dilarang di luar komponen itu (aturan lint). Editor dipilih terpisah dan wajib lazy-load | — | Tiptap tidak dipakai; editor pengganti belum dipilih |
| W10 | **Diputuskan 2026-12-11.** Multi-bahasa sejak awal: **English (default)** dan **Indonesia**. Lingui 6 (ICU, macro saat build; Babel sudah ada untuk React Compiler). Pilihan bahasa per user, disimpan di server (`/me`), fallback `Accept-Language` lalu English. Tanggal/angka lewat `Intl` sesuai locale. Teks dari API (nama, konten) tidak diterjemahkan; kode error API dipetakan ke pesan terjemahan di web | react-i18next | Runtime kecil, pesan type-safe, plural ICU |
| W11 | **Diputuskan 2026-12-11.** **Mobile-first**: setiap layar dirancang dari ukuran ponsel dulu, lalu diperluas ke tablet dan desktop (breakpoint Tailwind). Tabel lebar punya tampilan kartu di ponsel | desktop-first | Keputusan pemilik produk |
| W12 | **Diputuskan 2026-12-11. Tanpa tes** (lean startup). Penggantinya: tipe sebagai tes (client Orval + TS strict, perubahan kontrak API membuat build gagal), URL preview per branch untuk mencoba journey manual, komponen shadcn untuk aksesibilitas dasar, laporan error browser ke API (`POST /api/v1/client-errors` dengan `request_id`), dan event journey sederhana untuk build–measure–learn | Vitest + MSW + Playwright + axe | Keputusan pemilik produk |
| W13 | **Diputuskan 2026-12-11.** Penjaga minimum yang selalu jalan: `typecheck` (tsc 7), **lint minimal** (`eslint-plugin-react-hooks` 7 — aturan hooks dan React Compiler — plus larangan `dangerouslySetInnerHTML` di luar `SafeMarkdown`), `build`. Prettier untuk format | lint penuh bertipe | Mencegah React Compiler diam-diam melewati komponen yang melanggar aturan; murah |
| W14 | **Diputuskan 2026-12-11. Full Bun** (1.4.x): package manager (`bun install`, lockfile `bun.lock`) dan runtime untuk semua script (`bun --bun vite`, `bun --bun orval`, `bunx --bun`). Node tidak dipasang dan tidak dipakai. Diuji 2026-12-11: Vite 8 + React 19 + Tailwind 4 build di runtime Bun, TypeScript 7 jalan | Node 24 | Satu binary, install jauh lebih cepat; web tanpa tes sehingga isu kompatibilitas Vitest tidak relevan |

## 3. Kontrak dengan API (mengikuti `v2/api/PLAN.md` §2a, bukan saran riset)

Riset React menyarankan amplop error, token CSRF, dan 409 untuk konflik idempotency. Ketiganya
**tidak berlaku**; web mengikuti keputusan API:

- Sukses: resource langsung. Daftar: `{items, next_cursor, prev_cursor}`; tabel memakai tombol
  Sebelumnya/Berikutnya dengan cursor di URL dan ukuran halaman 10/25/50 (daftar kartu di ponsel
  boleh “muat lagi” dengan `useInfiniteQuery`); `total` hanya bila endpoint menyediakannya.
- Error: RFC 9457 (`application/problem+json`). Mutator mengubahnya menjadi `ApiError` bertipe
  (`status`, `code`, `request_id`, `errors[]`); `errors[].field` dipetakan ke field form.
- CSRF: **tanpa token**. Browser mengirim `Sec-Fetch-Site`/`Origin` sendiri; web cukup memakai
  `credentials: 'same-origin'` dan tidak pernah mengubah data lewat GET.
- Idempotency: mutator membuat `Idempotency-Key` (UUID) per aksi pengguna dan memakainya ulang saat
  retry aksi yang sama. 422 = payload beda (bug klien), 409 = masih diproses (tunggu lalu ulangi).
- Konkurensi: kirim `If-Match` dari `ETag`/`version`; 412 → tampilkan "data sudah diubah orang
  lain" dengan pilihan muat ulang.
- 401 → arahkan ke login; 403 → pesan tidak berhak; 404 → halaman tidak ditemukan (termasuk data
  tenant lain); 429 → hormati `Retry-After`.
- `GET /api/v1/me` dibaca sekali saat aplikasi mulai: user, tenant, role, divisi/tim, dan flag izin
  untuk tampilan. Otorisasi tetap di server.
- `X-Request-Id` ditampilkan di pesan error agar bisa dilacak.

## 4. Peta layar per journey

**§4 adalah sumber penempatan setiap fitur (UX-GUIDELINES IA-38).** Fitur atau layar baru harus
punya baris di tabel ini **sebelum dibangun**: role, layar, route, satu tujuan, dan journey. Setelah
itu tentukan area navigasinya (§16.4) dan tempat form-nya (§8.2). Fitur tidak ditaruh di halaman
yang kebetulan sudah ada; fitur tanpa baris di §4 tidak dibangun. Satu baris = satu layar (route)
dengan satu tujuan dan satu `<h1>` unik (IA-1); overlay (dialog/sheet lewat parameter URL, §8.2)
disebut di kolom Isi layar pemiliknya, bukan baris sendiri, dan tidak berisi tautan ke halaman lain
(IA-2). Route yang bisa dibuka suatu role lewat URL tetapi tidak ada di navigasinya hanya boleh bila
tabel ini menyebutnya (kolom Role: "lewat link"). Halaman yang tidak boleh dibuka (403, atau
role/izin yang tidak tercantum di baris itu, mis. Pekerjaan saya untuk admin) dan route yang tidak
dikenal menampilkan halaman yang sama, "Halaman tidak tersedia", dengan judul tab yang sama (IA-9).
Link "ubah" ditampilkan hanya bila izin dari API (`/me.permissions`, `resource.permissions`)
mengizinkannya; otorisasi tetap di API.

Navigasi per role (`src/app/navigation.ts`; tampilan saja, otorisasi di API). Top bar (ponsel dan
tablet; desktop ≥ lg tidak punya top bar terpisah, lihat baris Shell aplikasi) menampilkan
nama area yang memuat halaman (mis. "Project" di atas detail project), bukan judul halaman, dan
menyembunyikannya (ruangnya tetap) selama `<h1>` halaman yang sama bunyinya terlihat (halaman akar
area, F-r4-045) atau selama breadcrumb detail terlihat (dari lg; breadcrumb sudah dimulai dari area,
F-r7-021). Area ditentukan dari route: rute di luar semua item navigasi dipetakan ke areanya
(`/objectives/**` termasuk KPI baru/ubah → area divisi: Divisi saya, Divisi, atau Organisasi untuk
admin); task (`/tasks/$taskId`) memakai area halaman sebelumnya sampai induknya diketahui, lalu area
induknya (penerima tugas yang datang dari Pekerjaan saya tetap di Pekerjaan saya, F-r7-044). Satu item aktif di sidebar, bottom nav, dan sheet "Lainnya". Sidebar: grup kedua dan grup
Instalasi dipisah garis, tanpa judul grup yang terlihat (nama grup hanya untuk pembaca layar), sama
di sheet "Lainnya". Bottom nav: label sama dengan sidebar dan `<h1>` (W-15, F-r6-012; tanpa label
pendek); kolom selebar labelnya dan tidak pernah lebih sempit dari kata terpanjangnya, label yang tidak
muat satu baris turun ke dua baris hanya di batas kata (tanpa memotong kata, F-r7-008; di bawah 360 px
label bar satu langkah lebih kecil dan rapat) dalam tinggi bar yang tetap (target ≥ 44 px, tanpa geser
layout):
- **Staff**: Pekerjaan saya, Project, Knowledge · Lainnya: Divisi saya (baca saja), Antrean review (hanya
  reviewer yang ditunjuk, `review_tasks`).
- **Supervisor**: Divisi saya, Antrean review, Pekerjaan saya, Project · Lainnya: Ringkasan, Beban kerja,
  Knowledge.
- **Manager**: Ringkasan, Antrean review, Project, Pekerjaan saya · Lainnya: Divisi (semua divisi), Beban
  kerja, Durasi project, Knowledge.
- **Admin**: Organisasi, User, Antrean review, Log audit · Lainnya: Ringkasan, Beban kerja, Durasi project,
  Knowledge. Divisi bagi admin ada di Organisasi: satu baris daftar Organisasi membuka Divisi ›
  Objective (halaman saudara pertama); Anggota dan Tim ada di header divisi (Q5: admin boleh
  mengubah objective). `/division` tanpa `division` mengalihkan admin ke `/org`. Admin tidak mendapat
  Pekerjaan saya atau Project sebagai area: admin tidak diberi pekerjaan di v1; `/my-work` untuk
  admin = Halaman tidak tersedia; project dan task dibuka lewat link dari review atau log audit, dan
  jumlah risiko project di Ringkasan bukan link bagi admin. Bagi admin `/projects`, `/projects/new`,
  `/projects/$projectId` dan `/projects/templates*` termasuk area **Ringkasan** (item itu aktif,
  `aria-current`, F-r6-003); "Buat project" dan "Template project" hanya tampil bila `/me.permissions`
  (`create_projects`, `manage_templates`) mengizinkan.
- **Platform admin** (flag `manage_platform`, role apa pun): grup Instalasi › Integrasi Ecopa; menu
  user menulis role sebagai "‹Role› · Platform admin".
- **Semua**: menu akun di bawah sidebar (desktop dan tablet) dan bagian akun di "Lainnya" (ponsel) › Pengaturan saya, Keluar,
  Keluar dari semua perangkat.

Halaman saudara satu objek berbagi satu header objek dan navigasi link dengan `aria-current`, bukan
`role="tablist"` (IA-19, IA-36); judul tab browser untuk objek bernama (Divisi, nama berubah per
record) = "‹objek› – ‹halaman› – ‹area› – Palemo", mis. "Penjualan – Objective – Divisi saya –
Palemo"; untuk header yang adalah area itu sendiri (Organisasi, Integrasi Ecopa) lihat pengecualian
di bawah:
- **Divisi** (frame `DetailPage`: breadcrumb ke level di atas, nama, pemilih divisi di blok judul
  tepat di bawah nama dan baris statusnya sebagai pemilih konteks judul, berupa kontrol ringkas
  "Pindah divisi" tanpa label field (F-r5-037, F-r7-046, F-r8-022; hanya
  untuk user dengan beberapa divisi sendiri; manager/admin berpindah lewat daftar/breadcrumb), fakta
  Supervisor · Anggota (`member_count`, link ke Anggota) · Objective ‹tahun berjalan›
  (`objective_count`, link ke Objective tahun itu) · Tim (hanya dengan `can_manage_supervisors`, berupa
  link ke halaman Tim; F-r7-033) · Diperbarui langsung di bawahnya, ID yang bisa disalin, satu aksi utama per role (F-r4-019, F-r5-007): "Ubah
  supervisor" untuk yang menyiapkan divisi (`can_manage_supervisors`, admin), selain itu "Ubah visi
  dan misi" (atau "Ganti nama divisi" bila hanya itu yang boleh), aksi lainnya di menu "Lainnya";
  lalu di header, di atas link halaman saudara (F-r4-020): visi dan misi; dialog `?about=edit`,
  `?rename=division`, dan `?supervisors=edit` ada di setiap halaman saudara dan kembali ke halaman
  itu setelah simpan;
  Tahun hanya filter di Objective dan KPI): Objective `/division?division=` · KPI
  `/division/kpis?division=` · Anggota `/division/members?division=` · Tim
  `/org/divisions/$divisionId` (hanya dengan `can_manage_supervisors`; paling banyak 4 link, IA-18). Area di header adalah link ke level di atasnya (Organisasi untuk admin,
  daftar Divisi untuk manager); "Divisi saya" tidak punya level di atas divisi, jadi bukan link dan
  bukan segmen breadcrumb sendiri.
  **Divisi terarsip** (`archived_at` terisi, 2026-12-14): semua halaman saudara tetap bisa dibaca;
  header menampilkan status "Diarsipkan" (tanggal di tooltip) dan semua aksi mutasi (utama, "Lainnya",
  buat objective/KPI/check-in/impor, dialog `?about=edit`/`?rename=division`/`?supervisors=edit`)
  disembunyikan; bagi admin (`permissions.can_archive`) satu-satunya aksi utama adalah "Pulihkan".
  Bila API tetap menjawab `409 division_archived`, pesan API ditampilkan apa adanya.
- **Organisasi** (header "Organisasi"; aksi utama halaman di slot aksi header): Divisi `/org` ·
  Pengaturan `/org/settings`.
- **Integrasi Ecopa** (header "Integrasi Ecopa", eyebrow "Instalasi"): Konfigurasi
  `/platform/ecopa` · Sinkronisasi akun `/platform/ecopa/sync`.

Halaman saudara berbagi `<h1>` objek (IA-36); nama unik tiap route ada di link aktif
(`aria-current="page"`) dan di judul tab. Pengecualian akar area (IA-1, F-r5-008): bila header adalah
area itu sendiri (Organisasi, Integrasi Ecopa), objek = area, jadi judul tab = "‹halaman› – ‹area› –
Palemo", mis. "Pengaturan – Organisasi – Palemo", "Konfigurasi – Integrasi Ecopa – Palemo" dan
"Sinkronisasi akun – Integrasi Ecopa – Palemo". Objek bernama (Divisi) tetap memakai urutan
"‹objek› – ‹halaman› – ‹area› – Palemo" di atas.

Kerangka bersama: halaman daftar menaruh aksi utamanya di slot aksi `PageHeader` (IA-26, F-r4-035);
halaman level 2 yang bukan record (Template project, Ringkasan divisi) memakai breadcrumb yang sama
dengan halaman detail (F-r4-036); ketiga halaman pengaturan (`/settings`, `/org/settings`,
`/platform/ecopa`) memakai satu frame pengaturan: lebar kolom yang sama dan kartu per bagian
(F-r4-041). Filter yang memenuhi layar pertama di 360 px dilipat ke tombol "Filter (n)" seperti di
Project (Project, Durasi project). Jumlah risiko membuka daftar terfilter hanya bila daftar itu ada
untuk role tersebut (F-r4-008): objective dan KPI ke daftar divisinya (termasuk "Belum diukur",
`risk=not_measured`), project ke area Project, task terlambat ke Task terlambat divisi; di Ringkasan
semua divisi jumlah objective/KPI hanya link bila ringkasan berisi satu divisi. Daftar "perlu perhatian" memakai satu frame bagian: judul, "n dari m
ditampilkan" bila dipotong, lalu link ke daftar terfilter bila ada (F-r5-021). Filter daftar berlaku
langsung: select dan tanggal saat dipilih, teks setelah jeda mengetik; tanpa tombol "Terapkan"
(IA-22, termasuk Log audit, F-r5-018). Route form buat/ubah memakai satu frame form: field satu baris
dalam satu kolom selebar `max-w-2xl` (`src/shared/forms/form-page.ts`); hanya editor teks panjang
dengan pratinjau, rencana task template, dan kolom pratinjau boleh lebih lebar (F-r5-040).

Daftar memakai cursor pagination dengan "Baris per halaman" dan Sebelumnya/Berikutnya (§9).
Pengecualian: **Pekerjaan saya** adalah umpan kartu task per tenggat yang dikerjakan dari atas ke
bawah, bukan tabel yang dibandingkan per halaman, jadi memakai "Muat task lainnya" (K-UX15). Breadcrumb dan
link "Kembali ke daftar" membuka daftar dengan filter terakhir, tanpa parameter overlay (`new`,
`edit`, …). Route buat/ubah punya tautan Kembali di atas `<h1>` (IA-16).

| Role(s) | Layar | Route | Isi (satu tujuan) | Journey |
|---|---|---|---|---|
| Semua | Masuk | `/login` | Masuk lewat Ecopa (dev: pilih akun); bahasa dan tema sebelum masuk | 1b |
| Pemilik organisasi Ecopa (belum ada organisasi di Palemo) | Siapkan organisasi | `/onboarding/workspace` (path tetap) | Membuat organisasi Palemo untuk organisasi Ecopa setelah masuk pertama kali; teks memakai "Organisasi", bukan "workspace" (F-r7-014) | W9 |
| Semua | Shell aplikasi | — | Navigasi sesuai role. **Desktop ≥ lg (keputusan pemilik 2026-12-13):** tanpa top bar terpisah; satu baris atas berisi strip Halaman terbuka + timer aktif; menu akun (avatar, nama, role) di bawah sidebar (sidebar diciutkan: avatar + tooltip). Nama area tidak ditampilkan di desktop (judul halaman/breadcrumb sudah memuatnya). **Tablet md–lg:** top bar (tombol Halaman terbuka, timer); menu akun di bawah sidebar ikon. **Ponsel:** top bar (brand, nama area); akun di sheet Lainnya | 1b, J-S3 |
| Semua | Beranda | `/` | Mengalihkan ke layar pertama role (Staff: Pekerjaan saya; Supervisor: Divisi saya; Manager: Ringkasan; Admin: Organisasi) | UX §5.1 |
| Semua | Halaman tidak tersedia | — (route tidak dikenal, 403, atau role tanpa baris) | Satu pesan dan "Buka beranda"; judul tab generik | IA-9, D-26 |
| Semua | **Pengaturan saya** | `/settings` | Pengaturan pribadi: profil (tautan ubah di Ecopa), bahasa, tema (select langsung berlaku, IA-22); frame pengaturan bersama; dibuka dari menu akun di bawah sidebar (desktop/tablet) dan "Lainnya" (ponsel) | IA-34, IA-8 |
| Staff, Supervisor, Manager | **Pekerjaan saya** | `/my-work` | Task saya hari ini / terlambat / minggu ini, dari KPI, project, dan task lepas ("Muat task lainnya"); buat task lepas (dialog `?new=task`: judul, tenggat, penerima tugas (default: saya, bila saya anggota atau supervisor divisi itu, F-r5-034), divisi hanya bila ada pilihan; sisanya di detail task). Task lepas untuk orang lain atau tanpa penerima tugas langsung dibuka setelah dibuat (F-r4-017); task sendiri tetap di sini dengan toast "Buka task". Admin: Halaman tidak tersedia ; bagian "KPI yang perlu diperbarui" untuk PIC: KPI-nya yang belum punya check-in periode berjalan, muncul 7 hari sebelum periode berakhir, "Terlambat" sejak 7 hari setelahnya; aksi "Tambah check-in" langsung dan mode "Isi semua (n)" berurutan (keputusan pemilik 2026-12-13, aturan proses 7); bagian **"KPI saya {tahun}"** (F4, keputusan koordinator 2026-12-14) di **bawah** umpan task: semua KPI tahun berjalan (zona waktu organisasi) dengan PIC = saya (`GET /kpis?pic_id=me&year=`, 50 per halaman + "Muat KPI lainnya" lewat cursor, tanpa request per KPI): nama → Detail KPI, objective, capaian ("Tidak dinilai" bila dipantau), risiko ("Dipantau" bila monitoring) + "Check-in terlambat"/"Perlu check-in" dari flag API (bukan "Terlambat" polos: itu kelompok risiko, JR4-01), check-in terakhir = periode `last_checkin_period` (tanggal input di tooltip) + tren (`Kpi.trend` dari API: panah = tanda selisih, warna = membaik/memburuk, netral untuk KPI dipantau; selisih dalam satuan KPI ("pp" untuk KPI bersatuan %, JR5-06; selisih yang dibulatkan jadi 0 = "Tidak berubah", netral, BR5-04), perbandingan periode sebelumnya → terakhir sebagai nama aksesibel tombol tren dan popover yang dibuka dengan ketuk/keyboard, bukan `title` saja (BR5-02, JR5-05); tren selalu di samping periode check-in terakhir, tidak pernah di bawah realisasi kumulatif (BR5-01); satu komponen `KpiTrendIndicator`, web-gaps-5) + "Periode check-in ‹periode jatuh tempo›" bila perlu check-in, di kolom Risiko bersama "Check-in terlambat"/"Perlu check-in", bukan di bawah check-in terakhir (JR4-02, JR5-04), aksi "Tambah check-in" (KPI check-in, dialog check-in yang sama `?kpi=&checkin=new`); md+: baris berkolom, di bawah md: kartu berlabel. Judul tanpa jumlah (API tidak mengirim total; angka di samping tahun membingungkan, BR-2/JR4-08); setelah halaman terakhir dimuat fokus pindah ke KPI pertama yang baru (BR-3). Disembunyikan bila tidak ada KPI dan selama dimuat (tanpa placeholder; muncul sesudah task, jadi tidak menggeser apa pun). Tidak digabung dengan "KPI yang perlu diperbarui": riset `research/kpi-okr-apps.md` (WorkBoard "Updates needed" vs "My KRs", Quantive To-do vs My OKRs, Spider "Update KPIs" vs "My KPIs") memisahkan daftar aksi dari daftar rujukan, dan daftar lengkap di atas akan mendorong task ke bawah lipatan (IA-30); tanpa kunci tab baru| J-S1, J-K3 |
| Semua anggota (lewat link) | **Detail task** | `/tasks/$taskId` | Satu task: knowledge terkait ("Standar": tautan langsung + warisan dari KPI/project; tambah/lepas tautan bagi yang boleh, termasuk assignee), checklist, timer, pindah ke Sedang dikerjakan, ajukan review, riwayat review dan alasan revisi; aksi utama "Buka review" (link ke `/reviews/$reviewId`) selama review menunggu keputusan pemirsa (`Review.permissions.can_decide`, F-r5-032), "Tugaskan task" untuk task terbuka tanpa penerima tugas (F-r4-016; dialog berjudul "Tugaskan task", F-r5-029), selain itu "Ajukan review" / "Pindah ke Sedang dikerjakan"; timer pertama di aside dari lg; di bawah lg tombol Mulai/Hentikan timer tepat di bawah fakta kunci dan kartu Waktu (hanya log waktu) setelah deskripsi dan checklist (IA-30, F-r7-015; satu tombol timer di setiap lebar; timer yang berjalan selalu ada di bar timer shell); hapus item checklist dengan toast "Urungkan" (F-r4-015); Aktivitas (`GET /tasks/{id}/activity`: task, checklist, review; untuk semua yang bisa membaca task, dimuat saat terlihat; link ke Log audit hanya untuk `view_audit`); Knowledge: SOP dan knowledge divisi task (filter daftar Knowledge); ubah detail (judul, deskripsi, prioritas) dan penerima tugas/tanggal lewat dialog dari menu "Lainnya" (`?edit=details\|planning`). Breadcrumb: Project › project, atau divisi › objective; area navigasi = area induk (selama dimuat: area sebelumnya); penerima tugas yang membukanya dari Pekerjaan saya tetap di Pekerjaan saya setelah dimuat, item nav aktif tidak berpindah (F-r7-044) | J-S2, J-S4, J-S5, J-S6 |
| Staff, Supervisor, Manager | Timer aktif | — (slot shell) | Timer yang berjalan selalu terlihat di shell | J-S3 |
| Supervisor, Staff (baca saja) | **Divisi saya** › Objective | `/division` | Objective tahunan divisi dengan KPI dan status risiko, di bawah header divisi (pemilih divisi, visi dan misi di header); filter Tahun dan Risiko (`year`, `risk`) di atas daftar; buat/ubah objective (dialog `?new=objective`, `?edit=`); ubah visi dan misi (dialog `?about=edit`: visi + daftar misi, satu-satunya tempat mengubahnya). Misi tampil bernomor di header. Objective dikelompokkan per misi (judul "Misi n · teks", jumlah objective, capaian, ringkasan risiko dari `mission-summary`; misi tanpa objective tetap tampil; misi terarsip yang punya objective di akhir dengan tanda "Diarsipkan"); filter `mission` bersama `year`/`risk`; field Misi wajib di form objective; tanpa misi aktif tombol buat objective diganti "Tambah misi"; grup misi aktif tanpa objective punya "Buat objective" (misi itu terpilih); ringkasan risiko grup dari `objective_risk` (termasuk `not_measured`); filter Risiko termasuk "Belum diukur"; di bawah daftar: Aktivitas divisi (`GET /divisions/{id}/activity`: divisi, visi/misi, supervisor, tim; dimuat saat terlihat) | J-V0, J-V0b, J-V4 |
| Manager | **Divisi** (semua divisi) | `/division` (tanpa `division`) | Daftar divisi: cari nama, cursor pagination, supervisor, jumlah tim; satu baris membuka Objective divisi itu | J-V0, J-V0b, Q5 |
| Manager, Admin (lewat link) | Divisi › Objective | `/division?division=` | Sama dengan Divisi saya › Objective, untuk divisi yang dipilih; halaman pertama divisi dari daftar Divisi (manager) dan Organisasi (admin); target link jumlah risiko objective di Ringkasan (`risk`, termasuk `not_measured`); ganti nama (dialog `?rename=division`, admin) | J-V0, J-V0b, Q5, J-A1 |
| Supervisor, Staff, Manager, Admin (lewat link) | Divisi › KPI | `/division/kpis?division=` | Semua KPI divisi untuk satu tahun; tampilan "Daftar" dan "Per periode" (Jan–Des × KPI, seperti sheet KPI Utama); filter "Perlu check-in"; (`GET /kpis?division_id=&year=&risk=`, cursor pagination) dengan objective-nya, PIC, capaian, risiko (`risk_status`), check-in terakhir (periode `last_checkin_period`, tanggal input di tooltip) + tren (komponen yang sama dengan Pekerjaan saya); filter Tahun dan Risiko (termasuk "Belum diukur"); halaman saudara Objective (header sama); KPI diubah di detail objective (nama objective = link). Target "Lihat semua" dan jumlah risiko KPI di Ringkasan divisi. Satu-satunya daftar KPI lintas objective, jadi halaman saudara divisi (bukan layar Ringkasan): staff dan supervisor juga membutuhkannya | J-V4, J-M1 |
| Supervisor, Manager, Admin (lewat link dari Divisi › Objective, aksi header "Impor dari Excel") | Divisi › Impor objective | `/division/import?division=&year=` | Impor misi, objective, KPI, dan key activities dari file Excel (template unduhan + format file pemilik): unggah → pratinjau per baris (Baru / Diperbarui / Tidak berubah / Error, dicocokkan dengan kunci alami sehingga unggah ulang memperbarui) → konfirmasi (semua atau tidak sama sekali; nilai bulanan menjadi check-in); aksi "Ekspor Excel" dengan format yang sama; hasilnya membuka Divisi › Objective tahun itu (keputusan pemilik 2026-12-13) | J-V0 |
| Supervisor, Staff, Manager, Admin (lewat link) | Divisi › Anggota | `/division/members?division=` | Orang di divisi dengan tim (`UserSummary.teams`) dan role (halaman saudara Objective, header sama) | J-V5 |
| Admin (lewat link dari header divisi) | Divisi › Tim | `/org/divisions/$divisionId` | Penyiapan divisi (halaman saudara Objective dan Anggota, header sama): tim (sheet `?team=`, buat tim `?new=team`); supervisor hanya di fakta header dan aksi utama admin "Ubah supervisor" (dialog `?supervisors=edit`) di setiap halaman saudara, tanpa kartu kedua (F-r7-019); link saudara "Tim" tanpa hitungan seperti Objective dan Anggota (semua atau tidak sama sekali; hitungan ada di fakta Tim, F-r8-021); dua pohon route (`/division…` dan `/org/divisions/$divisionId`) tetap, karena halaman Tim khusus penyiapan divisi | J-A1 |
| Admin (URL lama) | Ubah divisi | `/org/divisions/$divisionId/edit` | Bukan layar: mengalihkan ke dialog `?rename=division` di Divisi › Objective | J-A1 |
| Supervisor, Staff, Manager, Admin (lewat link) | **Detail objective** | `/objectives/$objectiveId` | Satu objective: tiap kartu KPI menampilkan check-in terakhir (periode `last_checkin_period`, tanggal input di tooltip) dengan tren di sampingnya (kartu: baris "Check-in terakhir"; tabel 6 kolom: baris berlabel "Check-in terakhir ‹periode› ‹tren›" di sel Realisasi, di bawah sumber realisasi; tren membandingkan dua check-in terakhir, jadi tidak diletakkan tepat di bawah nilai realisasi kumulatif, BR5-01/JR5-01; komponen tren yang sama); "Tambah check-in" (dialog `?kpi=&checkin=new`, PIC/supervisor/manager/admin); nama KPI membuka Detail KPI (riwayat ada di sana); cakupan "Diukur n dari m KPI (bobot x%)" di samping capaian; KPI "hanya dipantau" ditandai dan tidak ikut capaian; KPI di kolom utama, di samping panel anggota (F-r4-012; kartu bila kolom lebih sempit dari tabel) (10 pertama + "Lihat semua (n)" `?kpis=all`; tabel 6 kolom), fakta Misi ("n · teks", "Diarsipkan" bila misinya diarsipkan), bobot, capaian, anggota dan reviewer objective (sheet `?people=edit`); ubah objective (dialog `?edit=objective`); "Dibuat oleh" dari `created_by_user`; Aktivitas (`GET /objectives/{id}/activity`: objective dan KPI-nya, dimuat saat terlihat). Breadcrumb: area › divisi (`division_name`; Divisi saya: hanya divisi); area navigasi = area divisi | J-V0b, J-V5 |
| Supervisor, Staff, Manager, Admin (lewat link dari kartu KPI, Divisi › KPI, Pekerjaan saya, tab) | **Detail KPI** | `/kpis/$kpiId` | Satu KPI: definisi, target/baseline/arah, frekuensi dan cara agregasi, grafik nilai per periode vs garis harapan (garis realisasi hanya di periode yang sudah mulai dan punya check-in: putus di periode tanpa check-in, titik tunggal tetap terlihat, periode masa depan tidak digambar; garis harapan tetap sepanjang tahun sebagai rencana; JR-3), tabel periode (ubah nilai periode bagi yang boleh; di ponsel 3 periode terbaru yang sudah mulai + "Tampilkan semua periode (n)", JR4-05), fakta "Check-in terakhir" = `last_checkin_period` dengan tren di sampingnya dan tanggal input sebagai teks "Diisi ‹tanggal›" (JR4-02, BR5-01, BR5-02; komponen tren yang sama), fakta "Realisasi" = nilai saja, "Tambah check-in", task di bawah KPI, knowledge tertaut, Aktivitas; breadcrumb divisi › objective; area navigasi = area divisi, kecuali PIC yang membukanya dari Pekerjaan saya tetap di Pekerjaan saya (seperti Detail task, F-r7-044; JR4-04) (riset `research/kpi-okr-apps.md` §2.7; keputusan koordinator 2026-12-13) | J-K3, J-K4 |
| Supervisor, Manager, Admin (lewat link) | KPI baru | `/objectives/$objectiveId/kpis/new` | Form KPI (definisi "cara menghitung", baseline opsional, target opsional, "hanya dipantau" (tidak dinilai), frekuensi check-in, cara menghitung aktual: Total/Rata-rata/Terakhir dari check-in, realisasi manual, bobot, PIC; keputusan pemilik 2026-12-13); tautan Kembali ke objective; area navigasi = area divisi | J-V0, J-V0b |
| Supervisor, Manager, Admin (lewat link) | Ubah KPI | `/objectives/$objectiveId/kpis/$kpiId/edit` | Form KPI yang sama, terisi; tautan Kembali ke objective; area navigasi = area divisi | J-V0, J-V0b |
| Supervisor, Manager, Admin, reviewer yang ditunjuk (`review_tasks`) | **Antrean review** | `/reviews` | Antrean review task (task, objective/project, penerima tugas, lama menunggu, antrean); tanpa `review_tasks`: Halaman tidak tersedia | J-V1, J-M3, Q4 |
| Supervisor, Manager, Admin, reviewer yang ditunjuk (lewat link) | Detail review | `/reviews/$reviewId` | Satu review: konteks task dan keputusan (setujui / revisi / tolak; bar keputusan satu baris di 360 px, F-r4-018) | J-V2 |
| Supervisor, Manager, Admin | **Beban kerja** | `/workload` | Task selesai, terbuka, dan terlambat per orang per minggu untuk satu divisi (total sebagai satu baris tiga angka di 360 px); divisi wajib dipilih (default: divisi terakhir yang dipilih di browser ini) | J-V3 |
| Supervisor, Manager, Admin | **Ringkasan** | `/overview` | Capaian objective/KPI dan yang berisiko (termasuk "Belum diukur"), per divisi yang boleh dilihat; jumlah risiko project membuka Project terfilter (bukan link untuk admin); jumlah risiko objective dan KPI membuka Objective / KPI divisi bila ringkasan hanya berisi satu divisi | J-M1, Q2 |
| Supervisor, Manager, Admin (lewat link dari Ringkasan) | Ringkasan divisi | `/overview?division=` | Breadcrumb Ringkasan › "Ringkasan ‹divisi›": capaian, jumlah KPI belum diperbarui periode ini (membuka Divisi › KPI dengan filter Perlu check-in), jumlah risiko (objective, KPI, dan project link ke daftar terfilter, termasuk "Belum diukur" untuk objective/KPI; jumlah task terlambat link ke Task terlambat), empat daftar teratas yang perlu perhatian dengan satu frame bagian ("n dari m ditampilkan" + link ke daftar terfilter: objective dan KPI divisi, project, Task terlambat); link Beban kerja | J-M1, J-V4 |
| Supervisor, Manager, Admin (lewat link dari Ringkasan divisi) | Task terlambat | `/overview/overdue-tasks?division=` | Breadcrumb Ringkasan › "Ringkasan ‹divisi›" › Task terlambat: semua task terbuka divisi yang lewat tenggat (`GET /tasks?division_id=&overdue=true`, tenggat terlama dulu, cursor pagination): task (link) dengan induknya, penerima tugas, tenggat, status. Layar baca saja di area Ringkasan (bukan halaman saudara divisi: header divisi sudah 4 link, IA-18; jumlahnya hanya ada di Ringkasan divisi). Tanpa `division`: ke Ringkasan; role tanpa Ringkasan: Halaman tidak tersedia | J-M1, J-V4 |
| Staff, Supervisor, Manager; Admin (lewat breadcrumb detail project; area Ringkasan aktif, F-r6-003) | **Project** | `/projects` | Daftar project dengan status risiko; filter dilipat ke "Filter (n)" di ponsel; aksi header: Buat project (`create_projects`), Template (`manage_templates`) | J-M2, Q6 |
| Semua anggota (lewat Project; admin: area Ringkasan) | Project baru | `/projects/new` | Form project, kosong atau dari template (tanggal task dari tanggal mulai); tautan Kembali; tanpa tombol ke Template project (meninggalkan form setengah terisi, F-r7-030) | J-M2, Q6 |
| Semua anggota (lewat link) | Detail project | `/projects/$projectId` | Satu project: task di kolom utama di atas deskripsi, di samping panel anggota (F-r4-012; kartu bila kolom lebih sempit dari tabel) (10 pertama + "Lihat semua (n)" `?tasks=all`; tambah task: dialog `?new=task`), anggota dan reviewer project (sheet `?people=edit`), status dan risiko di header; "Ubah project" membuka route ubah; batalkan project dengan Alasan wajib (≤ 500, dialog konfirmasi); banner "Dibatalkan ‹tanggal› oleh ‹nama› · ‹alasan›" / "Selesai ‹tanggal› oleh ‹nama›" (`status_changed_*`, `status_reason`); "Dibuat oleh" dari `created_by_user`; Aktivitas (`GET /projects/{id}/activity`, dimuat saat terlihat) | J-V5, Q6 |
| Manager, Supervisor (yang boleh mengelola project, lewat link) | Ubah project | `/projects/$projectId/edit` | Form project (nama, deskripsi, tipe, tanggal); tautan Kembali ke project | J-M2 |
| Semua anggota (lewat link; tombol "Template project" di Project untuk yang boleh mengelola template; admin: area Ringkasan) | Template project | `/projects/templates` | Breadcrumb Project › Template project; daftar template; aksi header Buat template dan menu baris Ubah / Hapus (manager, admin) | J-M2 |
| Semua anggota (lewat link) | Detail template | `/projects/templates/$templateId` | Satu template: rencana task; pakai untuk project baru; ubah/hapus (manager, admin) | J-M2 |
| Manager, Admin | Template baru | `/projects/templates/new` | Form template (nama, tipe, task dengan offset hari, checklist); tautan Kembali ke Template project | J-M2 |
| Manager, Admin (lewat link) | Ubah template | `/projects/templates/$templateId/edit` | Form template yang sama, terisi; tautan Kembali ke template | J-M2 |
| Manager, Admin | **Durasi project** | `/project-durations` | Rata-rata, median, terpendek–terpanjang, dan rencana durasi per tipe project yang selesai dalam rentang tanggal; filter dilipat ke "Filter (n)" di ponsel | J-M4 |
| Semua | **Knowledge** | `/knowledge` | Daftar dan cari artikel (filter jenis, divisi); aksi header "+ Buat knowledge" (yang boleh menulis) | fase 6 API, J-S2 |
| Semua (lewat link) | Detail knowledge | `/knowledge/$id` | Baca satu dokumen dalam tampilan baca ringan dan aksesibel (struktur teks hasil ekstraksi server: judul, paragraf, daftar, tabel), metadata, tautan ke pekerjaan (objective/KPI/project/task); aksi "Ubah" membuka editor; unduh .docx. Tidak memuat Wordcraft (keputusan pemilik 2026-12-13) | fase 6 API, J-S2 |
| Semua (yang boleh menulis) | Knowledge baru | `/knowledge/new` | Judul, jenis, divisi/berbagi, lalu editor dokumen Wordcraft (iframe same-origin `?host=parent`, dimuat hanya di layar ini) untuk isi .docx; simpan = `wordcraft:save` → API; peringatan perubahan belum tersimpan dari `wordcraft:dirty`. Tiap "baru" = tab baru (WT-15) | fase 6 API |
| Semua (yang boleh menulis, lewat link) | Ubah knowledge | `/knowledge/$id/edit` | Editor yang sama, dokumen terisi dari API (dokumen Markdown lama dibuka lewat impor Wordcraft dan disimpan sebagai .docx); konflik versi 412; tautan Kembali ke dokumen | fase 6 API |
| Admin | **Organisasi** › Divisi | `/org` | Header "Organisasi" dengan aksi "Buat divisi" (dialog `?new=division`); daftar divisi (cari, cursor pagination); satu baris membuka Divisi › Objective; aksi baris "Ganti nama ‹divisi›" membuka dialog ganti nama di sana; aksi baris "Arsipkan ‹divisi›" (`can_archive`): dialog konfirmasi dengan nama divisi dan dampak singkat (hilang dari Ringkasan, daftar, dan pemilih; data tidak dihapus; bisa dipulihkan), lalu toast dengan "Urungkan"; filter daftar "Aktif / Diarsipkan" (`?archived=true` di API); baris terarsip punya aksi "Pulihkan" dan tetap membuka halaman divisi (baca saja). Divisi terarsip tidak muncul di Ringkasan, Divisi (manager), Beban kerja, pemilih divisi, dan daftar lintas divisi | J-A1, J-A3 |
| Admin | Organisasi › Pengaturan | `/org/settings` | Header "Organisasi"; frame pengaturan bersama: zona waktu, masa simpan log audit, tampilan organisasi sebagai ringkasan + Ubah dan Simpan per bagian; peringatan akibat (dan apakah bisa dikembalikan) sebelum menyimpan zona waktu atau masa simpan yang lebih pendek | IA-33, IA-11 |
| Admin | **User** | `/users` | User dan role; aksi header Tambah user (dialog); menu baris: ubah nama, ubah role (tombol tidak pernah disabled; role yang sama → "Pilih role lain"), nonaktifkan, tautkan akun Ecopa, keluarkan dari semua perangkat | J-A2 |
| Admin | **Log audit** | `/audit` | Jejak perubahan dengan filter (berlaku langsung; ID entitas setelah jeda mengetik, F-r5-018) dan cursor pagination; aksi baris: semua event entitas ini (filter), detail event (sheet `?event=`, tanpa link ke halaman lain) | J-A3 |
| Platform admin | Instalasi › **Integrasi Ecopa** › Konfigurasi | `/platform/ecopa` | Header "Integrasi Ecopa"; frame pengaturan bersama: status integrasi (baca saja) dan token API ("Diatur / Belum diatur" dengan Atur/Ganti token, form dibuka saat diminta, dan Hapus token) | W9 |
| Platform admin | Integrasi Ecopa › Sinkronisasi akun | `/platform/ecopa/sync` | Header "Integrasi Ecopa"; jalankan sinkronisasi akun dan riwayat run | W9 |
| Semua (desktop ≥ lg; tablet md–lg lewat tombol "Halaman terbuka" di top bar yang membuka sheet daftar; ponsel lewat sheet Lainnya) | **Halaman terbuka** (workspace tabs, direncanakan; riset `research/workspace-tabs.md`, keputusan WT di `v2/EXECUTION.md`) | — (desktop ≥ lg: strip tab mengisi baris atas, berbagi baris hanya dengan slot timer aktif di kanan; tidak ada elemen permanen lain di sana) | Setiap halaman yang dibuka dari navigasi atau link record masuk/mengaktifkan tab (dedup `routeId+params`), tab = URL, batas 8 dengan tutup LRU + Urungkan, pin, pindah urutan, tersimpan per user lewat `/me/workspace-tabs` | `GET/PUT /me/workspace-tabs` |

## 5. Struktur kode

```
v2/web/
  src/
    app/            QueryClient, router, providers, error boundary global, shell
    routes/         file route TanStack Router (tipis: validasi search params, prefetch, halaman)
    features/       my-work/ tasks/ reviews/ objectives/ projects/ dashboard/ org/ users/
                    audit/ knowledge/ time-tracking/  — tiap fitur: components/, queries.ts,
                    mutations.ts (tanpa file tes; styling lewat kelas Tailwind)
    components/ui/  komponen shadcn/ui (disalin oleh CLI shadcn, boleh diubah)
    shared/         komponen bersama milik kita (Pagination, DataTable/kartu mobile, ...)
    shared/lib/     format tanggal/angka, SafeMarkdown, util
    api/generated/  output Orval (di-commit, tidak pernah diedit tangan — D2)
    api/client.ts   mutator: credentials, Idempotency-Key, If-Match, problem+json → ApiError
    styles/         globals.css: token tema (tone preset dari aplikasi lama), light/dark
    locales/        katalog Lingui en (default) dan id
```

Aturan: fitur tidak mengimpor isi fitur lain (hanya `shared`, `components/ui`, dan ekspor
publik); tidak ada file raksasa (peringatan di 300 baris).
Lazy-load komponen wajib lewat `lazyWithRetry` (`src/shared/lib/lazy.ts`); `React.lazy` dilarang.

## 6. Fase (mengikuti fase API)

| Fase | Isi | Butuh API | Selesai bila |
|---|---|---|---|
| W0. Kerangka | Bun 1.4, Vite, TS 7, router, Query, Orval + mutator, lint minimal + Prettier, Tailwind + shadcn, Lingui, proxy dev ke API, CSP ketat di build, preview per branch, pelapor error browser | fase 0 (`openapi.yaml` awal) | Typecheck, lint, build hijau; halaman kosong tersaji lewat API |
| W1. Desain dasar | Ambil gaya dashboard lama (warna, preset tone, font, tata letak shell) jadi token tema shadcn; tema terang/gelap; shell + navigasi mobile-first; Lingui en/id | — | Kontras WCAG 2.2 AA di dua tema (dicek manual); nyaman di ponsel |
| W2. Sesi & organisasi | Login dev, `/me`, navigasi per role; layar Organisasi dan User | fase 1, 1b | Admin bisa menyiapkan divisi, tim, supervisor divisi, user |
| W3. Objective, KPI, project, task | Divisi saya (objective + KPI), Project, buat dari template, Pekerjaan saya, Detail task, task lepas | fase 2 | Supervisor mengisi objective dan KPI; project dibuat; staff melihat dan mengerjakan task (dicoba di preview) |
| W4. Review | Ajukan review, antrean review, keputusan, riwayat | fase 3 | Alur ajukan → revisi → ajukan ulang → setuju dicoba di preview |
| W5. Timer | Timer di shell, start/stop dari task, tanda auto-stop | fase 4 | Satu timer aktif tercermin di semua tab |
| W6. Dashboard | Beban kerja divisi, ringkasan semua divisi (manager), status risiko | fase 5 | Angka sama dengan respons API |
| W7. Knowledge | Daftar, baca (`SafeMarkdown`), cari, tulis (editor dipilih saat itu) | fase 6 | Konten berbahaya tidak dieksekusi; editor di-lazy-load |
| W8. Audit | Daftar audit dengan filter | fase 7 | Cursor pagination, tanpa data sensitif |
| W9. Ecopa | Login lewat Ecopa, logout, sesi dicabut | fase 8 | Sesuai rencana Ecopa |

## 7. Verifikasi — lean, tanpa tes (diputuskan 2026-12-11)

- Otomatis di setiap perubahan: `typecheck`, lint minimal, `build`. Ukuran bundle dilihat dari
  output build; route di-lazy-load otomatis.
- Setiap branch punya URL preview; journey yang diubah dicoba manual di ponsel dan desktop, dalam
  English dan Indonesia, terang dan gelap.
- Produksi: error browser dilaporkan ke API (dengan `request_id`); event journey dicatat untuk
  melihat fitur mana yang benar-benar dipakai.
- Aksesibilitas dasar mengandalkan komponen shadcn/ui; komponen buatan sendiri dicek dengan
  keyboard secara manual.

## 8. Risiko dan yang belum diverifikasi

- Orval 8 dengan OpenAPI 3.1 `openapi.yaml` yang sebenarnya (file belum ada). Bila API turun ke
  3.0.3 (K5), tidak masalah untuk Orval.
- shadcn/ui (Base UI) di bawah CSP ketat: apakah butuh `style-src 'unsafe-inline'`.
- `rollup-plugin-visualizer` dengan Vite 8 (Rolldown).
- TanStack Router merilis sangat sering: versi dipin dan diperbarui berkala.
- Full Bun: React Compiler (Babel), macro Lingui, dan Orval belum diuji di runtime Bun; dicek di
  W0. Bila ada yang gagal, cari perbaikan/alternatif yang jalan di Bun, bukan kembali ke Node.
- Gaya lama ditulis dengan CSS biasa; menerjemahkannya ke token Tailwind/shadcn bisa tidak
  persis sama di beberapa komponen.

## 9. Keputusan desain dan repo (2026-12-11)

- D1 **Arah visual: gaya aplikasi lama saja**, tanpa pedoman merek tambahan. Sumbernya: preset tone
  (`--tone-primary`, `--tone-dark`, `--tone-soft`, `--tone-sidebar`, `--tone-text`,
  `--tone-on-primary`) dan tema kustom di `web/src`, font aplikasi lama (DM Sans untuk teks, Manrope untuk judul; angka yang berubah/rata memakai Manrope karena DM Sans tidak punya tabular figures — UX-GUIDELINES §4), serta tata letak shell dan
  kepadatan dashboard. Diambil sebagai acuan di W1, lalu ditulis ulang sebagai token shadcn.
- D2 **Kode hasil Orval di-commit** (`src/api/generated/`), sehingga perubahan kontrak API terlihat
  di diff. Tidak pernah diedit tangan; selalu digenerate ulang dari `v2/api/openapi.yaml`.

## 10. Panduan kerja UI: skill sebagai patokan (2026-12-11)

Pedoman tertulis ada di `UX-GUIDELINES.md`. Saat mengerjakan UI, agen dan developer memakai
skill berikut sebagai patokan. Sumber utama: `github.com/emilkowalski/skills` (MIT, Emil
Kowalski, pembuat Sonner dan Vaul; diperbarui 2026-12-10) — panduan praktisi, bukan standar.
Bila bertentangan dengan WCAG 2.2 atau `specs/05`, standar yang menang.

| Saat | Skill |
|---|---|
| Membangun layar/komponen baru | `emil-design-eng`, `mobile-native` (mobile-first), `better-layout`, `better-typography` |
| Warna dan tema dari gaya lama | `better-colors` (kontras, token semantik) |
| Teks UI en/id, pesan error, empty state | `better-writing` |
| Menambah animasi | `animate` (dan `find-animation-opportunities` untuk menilai perlu/tidak) |
| Dialog, drawer, sheet | `interrupt-ui`, `gestures` |
| Mencegah layout shift | `fix-layout-shift` |
| Sebelum layar dianggap selesai (pengganti tes, dicek di URL preview) | `break-ui` (data terburuk), `better-accessibility`, `review-animations`, `better-interface` (gabungan) |
| Audit berkala seluruh web | `improve-animations`, `remove-animations` |
| Menyimpan koreksi selera desain sebagai aturan | `learn-taste` |

Semua terpasang di level user (`~/.claude/skills`) pada 2026-12-11 dari commit `8191efe`.
Catatan: `fix-layout-shift` menyarankan `npm i -D playwright-core`; di v2/web pakai padanan Bun
(`bun add -d`) dan harness-nya tidak di-commit sebagai tes (keputusan lean).

