# Rencana implementasi workspace divisi dan ruang Work

Halaman ini memuat rencana pembangunan kode produksi Palemo v2 untuk dua kelompok keputusan:

- divisi sebagai workspace dengan role per divisi dan satu divisi aktif per request
  ([0049](../decisions/0049-divisi-sebagai-workspace-dengan-role-per-workspace.md));
- ruang Work: shell baru, blok Work, Kotak masuk, status dan nomor task, sub-task, papan, dan Peta
  tujuan divisi, yang sudah dibuktikan di prototipe.

Sebagian isi rencana ini sudah diganti oleh [0058](../decisions/0058-dua-belas-pemangkasan-fitur.md): strip **Halaman
terbuka**, setelan, jumlah, dan daftar task di panel Work, filter, **Hapus**, dan menu klik kanan Kotak
masuk, Divisi › Tugas, template project, dan tautan knowledge ke pekerjaan. Timer disembunyikan
sementara. Halaman ini dipertahankan sebagai catatan rencana.

Rencana hanya memuat keputusan yang sudah dibuat pemilik produk. Usulan yang belum diputuskan ada di
[Pertanyaan terbuka](#pertanyaan-terbuka), bukan di langkah kerja.

## Ringkasan

Pekerjaan dibagi menjadi tujuh fase:

| Fase | Isi | Bergantung pada |
|---|---|---|
| A | Dokumen: 8 ADR baru, baris peta layar, glosarium, pedoman desain | — |
| P0 | ADR 0049: `division_members`, role tenant, `authz.DivisionScope`, query satu divisi, job dan CLI per divisi, divisi aktif di web | A (hanya ADR 0049 yang sudah ada) |
| G1 | Shell baru (rail, ruang Organisasi, panel Work, laci ponsel, panel tablet), langkah 1, nomor task (5), status Backlog dan Terhambat (6) | P0 |
| G2 | Kotak masuk di panel (2), Proyek di panel (3), view Diikuti (4), Ditolak dan progres (7), papan dan kartu, Peta tujuan | G1 |
| G3 | Baris yang bisa dibuka (8), Disematkan (9), aksi Kotak masuk (10), sub-task (12) | G2 |
| G4 | Tunda (11), hapus checklist (13), berhenti ikuti dan filter Kotak masuk (14) | G3 |
| G5 | Urungkan (15), perbaikan konsistensi UI, penghapusan yang tersisa | G4 |

Setiap fase punya gerbang verifikasi sendiri ([Verifikasi](#verifikasi)). Journeys dan pool tidak
dijalankan per langkah; keduanya gerbang akhir opsional yang dijalankan hanya bila pemilik
memintanya.

## Lingkup dan sumber keputusan

Sumber di luar repo dirujuk dengan path lengkap. Isinya dipindahkan ke ADR di fase A, sehingga
setelah fase A repo berdiri sendiri dan sumber luar hanya menjadi arsip.

| Bagian | Sumber |
|---|---|
| Divisi sebagai workspace, role tenant dan role divisi, satu divisi aktif per request, tanpa RLS divisi, pengelolaan anggota, layar "belum punya divisi" | [0049](../decisions/0049-divisi-sebagai-workspace-dengan-role-per-workspace.md) (Diterima, belum di-commit) dan [laporan spike RLS divisi](../log/spike-rls-divisi.md) |
| 15 langkah Work, "Aturan untuk semua langkah", "Keputusan akhir" (shell, rail, ruang Organisasi, laci ponsel, panel tablet, papan, kartu), "Peta tujuan divisi" | `/Users/vantage/.bb/thread-storage/thr_ggw7nnf8s6/work-plan.md` |
| Spesifikasi perilaku per butir (dirujuk sebagai "Spek 2.3.14" dan seterusnya); butir bertanda [Pemilik] adalah keputusan pemilik | `/Users/vantage/.bb/thread-storage/thr_ggw7nnf8s6/work-research.md` |
| Acuan visual dan perilaku (store tiruan, bukan kode produksi) | Prototipe di worktree `thr_8babncd5qz-1`: `v2/web/src/prototypes/app/` dan `v2/web/src/routes/prototypes/app/`; screenshot di `/Users/vantage/.bb/thread-storage/thr_8babncd5qz/demo/` |
| 26 temuan konsistensi UI, semuanya sudah diperbaiki di prototipe | `/Users/vantage/.bb/thread-storage/thr_etptwjcdgz/audit/findings.json` |
| Tambahan prototipe yang dipertahankan: #6, #9, #11, #13, #15; tambahan lain dibuang | `/Users/vantage/.bb/thread-storage/thr_etptwjcdgz/audit/additions.json` |

Keputusan pemilik yang belum tercatat di file mana pun:

- **Durasi proyek dihapus**: halaman `/project-durations`, endpoint dan laporannya, item navigasi, dan
  journey J-M4. Pemilik menyebut "untuk saat ini", jadi cakupan penghapusan masih ditanyakan
  ([P1](#pertanyaan-terbuka)).
- **Waktu relatif tanpa popover tanggal**: popover tanggal-jam lengkap saat hover di waktu relatif
  yang ada di produksi dihapus.
- **Hover kartu hanya di papan Tugas**: kartu yang di-hover disorot di papan Tugas, tidak di papan
  proyek.
- **Istilah `id` "Sasaran" menjadi "Objective"** di semua tempat. Glosarium sudah diubah di worktree
  ini; katalog Lingui belum.
- **Urutan kartu hanya lewat seret**: tidak ada tombol ⋯ di kartu dan tidak ada aksi pindah urutan
  lewat menu.
- **Proyek bisa diselesaikan bila semua task induk selesai**; sub-task yang belum selesai tidak
  menahan proyek.

Yang tidak termasuk lingkup:

- semua fitur AI multica;
- kode, nama komponen, ikon, atau teks UI multica (rancangan clean-room; kode multica dan prototipe
  hanya dibaca untuk perilaku);
- kode prototipe sebagai kode produksi: prototipe memakai store tiruan di `localStorage`, jadi setiap
  layar dibangun ulang di atas API dan pola produksi;
- tambahan prototipe yang tidak dipertahankan (lihat [Penghapusan](#penghapusan)).

## Aturan untuk semua langkah

- **Isolasi tenant dan divisi.** Setiap query menyaring `tenant_id`; query isi kerja divisi juga
  menyaring satu `division_id` yang diselesaikan server lewat `authz.DivisionScope`. Data pribadi
  (pin, arsip notifikasi, tunda) juga menyaring `user_id` dari sesi. Tenant, aktor, role, dan
  pemilik tidak pernah diambil dari body atau query string.
- **Otorisasi di backend.** Setiap operasi baru mendapat baris di `internal/authz/policies.go` dengan
  lingkup (divisi, tenant, atau lintas divisi) dan aksinya. Kontrol yang disembunyikan di web hanya
  tampilan.
- **Kontrak lebih dulu** ([0012](../decisions/0012-kontrak-openapi-ditulis-lebih-dulu.md)): OpenAPI
  ditulis dan di-generate (oapi-codegen, Orval) sebelum handler dan layar.
- **Migrasi baru saja.** File migrasi yang sudah diterapkan (sampai `000058` saat rencana ditulis)
  tidak diedit. Data dev tidak dimigrasikan; seed dibuat ulang. Periksa nomor migrasi terakhir di
  semua worktree sebelum membuat file, karena migrasi ikut masuk template journey bersama.
- **Audit** untuk mutasi bisnis (status, induk, prefix, arsip task, keanggotaan, role) dengan aktor,
  tenant, entitas, request ID, dan before/after. Status pribadi (pin, baca, arsip notifikasi, tunda,
  setelan panel) tidak diaudit, sama seperti tandai dibaca di [0042](../decisions/0042-notifikasi-in-app.md).
- **Idempotency**: `Idempotency-Key` wajib untuk create dan aksi yang bisa diulang (pin, tunda,
  sub-task, aksi massal Kotak masuk, anggota divisi).
- **Batas dan performa**: setiap daftar berbatas (bawaan ≤ 50, maksimum 100), tanpa N+1, index untuk
  filter baru, `EXPLAIN` untuk query join baru pada data besar.
- **Web**: label lewat glosarium dan Lingui (`en` dan `id`), tanpa native picker
  ([pedoman field](../design/fields-and-pickers.md)), salinan UI berupa label dan nilai, bukan
  kalimat penjelasan, mobile-first dengan pemeriksaan di 360 px dan 1280 px.
- **Tanpa komentar kode**, kecuali direktif fungsional.
- **Peta layar lebih dulu**: setiap layar atau bagian baru punya baris di
  [peta layar per journey](web-screen-map.md) sebelum dibangun.
- **Paralel secara bawaan.** Langkah berjalan paralel kecuali ada tumpang tindih file
  ([Peta tumpang tindih file](#peta-tumpang-tindih-file)).

## ADR yang ditulis sebelum kode

Fase A menulis delapan ADR baru. Nomor di bawah adalah nomor berikutnya saat rencana ditulis; periksa
ulang sebelum membuat file. Setiap ADR yang mengganti bagian ADR lama juga mengubah status ADR lama
menjadi "diganti sebagian oleh NNNN" dan baris di [README keputusan](../decisions/README.md).

| No. | Judul kerja | Isi | Mengganti sebagian |
|---|---|---|---|
| 0050 | Shell dengan rail, ruang Organisasi, panel Work, dan laci ponsel | Rail ikon di kiri (pemilih divisi, ruang utama, akun); panel Work di desktop dan tablet hanya di Tugas, Kotak masuk, dan Proyek, halaman lain lebar penuh; di ponsel laci memuat panel Work di setiap halaman bila user punya Work; ruang Organisasi untuk admin dan manager tanpa pemilih divisi, berisi halaman admin, Kinerja, dan Beban kerja, dengan halaman pertama tetap (admin ke Organisasi, manager ke Kinerja); daftar Divisi lintas divisi manager pindah ke ruang ini; halaman Organisasi tanpa tab Divisi/Pengaturan; tablet: panel Work bisa disembunyikan, awalnya tertutup, state diingat (tambahan #15); ponsel: tanpa header dan bottom nav, tombol panel di kiri bar halaman membuka laci dari kiri berisi rail dan panel Work | [0035](../decisions/0035-kpi-saya-halaman-sendiri-dan-daftar-task-satu-kolom.md) (bottom nav dan sheet Lainnya), [0040](../decisions/0040-halaman-tugas-papan-tim.md) (navigasi Tugas), [Navigasi](../design/navigation.md) (bentuk shell per lebar, bottom nav, aturan "satu navigasi utama per breakpoint" dan larangan menu laci sebagai satu-satunya jalan di ponsel) |
| 0051 | Blok Work dan Kotak masuk | Bagian panel Work: Disematkan, Kotak masuk, Tugas (view Semua tugas, Ditugaskan ke saya, Diikuti), Proyek; Kotak masuk di panel hanya judul, angka, 5 baris, dan Lihat semua; halaman `/inbox` dengan tab Kotak masuk/Ditunda/Diarsipkan, tandai belum dibaca, arsip, kembalikan, aksi massal, hapus, filter di server, batas 2.000 per user per divisi; aksi hover dan ⋯ per baris (tambahan #9); tab terakhir diingat (tambahan #13); setelan bagian per perangkat per divisi | [0040](../decisions/0040-halaman-tugas-papan-tim.md) (tombol tekan Ditugaskan ke saya menjadi view; filter Divisi hilang karena satu divisi aktif), [0042](../decisions/0042-notifikasi-in-app.md) (status notifikasi dan angka belum dibaca) |
| 0052 | Sematkan, ikuti, tunda, dan urungkan | Pin pribadi task dan project per divisi dengan posisi pecahan; view Diikuti; Berhenti ikuti & arsipkan (termasuk pilihan beserta sub-task); tunda per task dengan pengingat mandiri, aturan 22.00–06.00, bangun lebih awal hanya karena mention langsung dan penugasan PIC; urungkan 8 detik untuk perubahan task dan 10 detik untuk aksi Kotak masuk | [0043](../decisions/0043-komentar-follow-dan-mention-task.md) (pemulihan follow lewat urungkan) |
| 0053 | Status Backlog, Terhambat, dan Ditolak gabungan | Tujuh status dan urutannya; Backlog, Terhambat, dan Ditolak sebagai kolom standar di samping kolom kustom; definisi task terbuka; Ditolak keluar dari pembilang dan penyebut progres; kartu cepat di semua kolom, termasuk Dalam review | [0016](../decisions/0016-struktur-kerja-divisi-objective-kpi-task.md) (penyebut `tasks_done_percent`), [0038](../decisions/0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md) (status kartu cepat, larangan membuat task di kategori review), [0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md) (daftar status dan `move_targets`) |
| 0054 | Nomor task dan prefix divisi | `PREFIX-n` per divisi; prefix otomatis dari nama, unik di organisasi, dengan akhiran angka bila bentrok; hanya admin yang mengubah prefix; penghitung tidak pernah turun; route dan Cari menerima nomor di divisi aktif | — |
| 0055 | Sub-task menggantikan checklist | Satu tingkat; KPI dan project ikut induk; hanya tampil di induk; progres induk; semua hitungan hanya task induk; arsip induk ikut mengarsip sub-task; hapus induk melepas sub-task; proyek selesai bila semua task induk selesai; checklist dihapus seluruhnya | [0016](../decisions/0016-struktur-kerja-divisi-objective-kpi-task.md) (Task ── Checklist, syarat project selesai), [0024](../decisions/0024-banyak-pic-dan-reviewer-task.md) (hak checklist PIC), [0038](../decisions/0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md) (constraint arsip untuk sub-task), [0037](../decisions/0037-review-opsional-dan-urutan-papan-task.md) (urungkan hapus item checklist) |
| 0056 | Papan dan kartu | Papan Tugas: satu bar di atas kolom (pemilih view, Filter dengan Tenggat di dalamnya, Cari, tombol KPI berangka bila ada, menu ⋯ berisi Tampilkan Ditolak, Arsip, Label, Berulang, lalu Buat tugas), tanpa judul besar; kartu hanya Nomor, Judul, PIC, Tenggat, Prioritas, Proyek/KPI, tanpa ⋯; urutan hanya lewat seret; kolom lebar tetap dengan scroll ke samping, setiap kolom scroll ke bawah sendiri dengan header tetap terlihat; sorotan hover hanya di papan Tugas; waktu relatif tanpa popover tanggal; Tugaskan langsung memasang PIC (tambahan #11) | [0038](../decisions/0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md) (letak Tambah kartu), [0039](../decisions/0039-filter-urutan-task-di-daftar-dan-papan.md) dan [0040](../decisions/0040-halaman-tugas-papan-tim.md) (baris filter, pengingat KPI di atas papan) |
| 0057 | Peta tujuan divisi | Pilihan Daftar/Peta di halaman Divisi; Visi → Misi → Objective → KPI untuk tahun terpilih dengan React Flow (`@xyflow/react`, MIT) yang dimuat lazy; simpul bisa dilipat; tambah misi, objective, dan KPI lewat dialog yang ada dengan induk terisi; grup misi di daftar Objective bisa dilipat (tambahan #6) | — |

Bila pemilik menjawab [P1](#pertanyaan-terbuka) dengan penghapusan permanen, Durasi proyek dicatat
di ADR tambahan (0058). Bila "sementara", cukup baris di 0050 dan peta layar.

Dokumen lain yang diperbarui di fase A:

- [Peta layar per journey](web-screen-map.md): baris Shell, Tugas, Kotak masuk, Detail task,
  Divisi, Organisasi, Proyek; baris Durasi project dihapus setelah P1.
- [Glosarium](../design/glossary.md): status baru, Nomor tugas, Prefix, Sub-tugas, Disematkan, Tunda,
  Diikuti, Ruang Organisasi, panel Work; "Item daftar periksa" dihapus.
- [Navigasi](../design/navigation.md): bentuk shell per lebar dan tabel bottom nav diganti.
- [Aturan domain](../explanation/domain-rules.md): task terbuka, progres, sub-task.
- [Konkurensi dan urutan lock](../explanation/concurrency-and-locks.md): penghitung nomor, tunda,
  pelepasan anggota.

## Peta tumpang tindih file

File berikut disentuh oleh banyak langkah. Langkah yang berbagi file di kolom kanan tidak boleh
berjalan bersamaan tanpa cara yang disebut di kolom tengah.

| File atau area | Cara bersama | Langkah |
|---|---|---|
| `api/openapi.yaml` dan kode hasil generate (oapi-codegen, `web/src/api/generated`) | Satu thread menulis kontrak seluruh gelombang di awal gelombang, lalu generate sekali; langkah lain hanya membaca | Semua langkah API |
| `api/db/migrations` | Nomor dibagikan di awal gelombang; satu file per langkah | P0, 5, 6, 7, 9, 10, 11, 12, 13 |
| `api/internal/authz/policies.go`, `actions.go` | Kontrak gelombang ikut menambah baris policy | P0, 2, 9, 10, 11, 12, 14 |
| `api/internal/tasks` (create, update, move) | Antre: 5 → 6 → 7 → 12 → 13 untuk jalur create dan move | 5, 6, 7, 12, 13, 15 |
| Query progres dan "terbuka" (`internal/progress`, `internal/dashboard`, query sqlc terkait) | Satu fungsi SQL per definisi; 6 membuat fungsi task terbuka, 7 membuat fungsi penyebut, 12 menambah syarat task induk ke keduanya | 6, 7, 12 |
| `api/internal/collab` dan tabel `notifications` | Antre: 10 → 11 → 14 | 2, 10, 11, 14 |
| `web/src/app/shell`, `web/src/app/navigation.ts` | Shell (G1) lebih dulu; bagian panel di G2–G3 menambah komponen di folder sendiri | G1 shell, 1, 2, 3, 8, 9, penghapusan Durasi proyek |
| Komponen papan dan kartu (`web/src/features/tasks/board`) | Antre: 6 → papan dan kartu (G2) → 12 → 15 | 5, 6, 7, papan dan kartu, 12, 15 |
| Detail task dan sheet | Antre: 5 → 12 → 13 → 11 (penanda tunda) | 5, 9, 11, 12, 13 |
| Katalog Lingui `en` dan `id` | Setiap langkah menulis file id sampingan; satu integrator menggabungkan di akhir gelombang, menimpa `msgstr` yang ada, lalu memverifikasi | Semua langkah web |

## Fase A: dokumen

- **Tujuan**: semua keputusan di atas tercatat di repo sebelum kode ditulis.
- **Isi**: delapan ADR, status ADR lama, README keputusan, peta layar, glosarium, navigasi, aturan
  domain, konkurensi.
- **Paralel**: setiap ADR file sendiri dan bisa ditulis paralel. README keputusan, peta layar, dan
  glosarium satu file masing-masing; satu integrator menggabungkannya.
- **Kriteria terima**: setiap butir [Lingkup](#lingkup-dan-sumber-keputusan) dirujuk tepat satu ADR
  atau baris peta layar; tidak ada keputusan baru yang tidak berasal dari sumber.

## Fase P0: divisi sebagai workspace (ADR 0049)

Semua langkah Work bergantung pada P0. P0 dipecah menjadi sub-langkah dengan urutan berikut:
P0.1 → P0.2 → (P0.3, P0.4, P0.5, P0.6, P0.7 paralel) → P0.8 → P0.9.

### P0.1 Kontrak dan skema

- **API**: kontrak seluruh P0 ditulis sekali:
  - `GET /me` membawa `tenant_role` (`admin`, `manager`, atau null) dan `memberships[]`
    (`division_id`, `role`); `role`, `supervised_division_ids`, dan `member_division_ids` dihapus;
  - daftar dan pembuatan isi kerja divisi mewajibkan `division_id` (`GET /tasks`, `GET /projects`,
    `GET /objectives`, `GET /kpis`, `GET /knowledge` milik divisi, `GET /task-labels`, template,
    dan pembuatan padanannya);
  - `GET /divisions/{id}/members`, `PUT /divisions/{id}/members/{user_id}` (tambah atau ubah role,
    `Idempotency-Key`), `DELETE /divisions/{id}/members/{user_id}`; `PUT /divisions/{id}/supervisors`
    dan pengelolaan keanggotaan lewat tim dihapus;
  - `PATCH /users/{id}` mengubah `tenant_role`, bukan `role`;
  - respons anggota membawa penanda saran Ecopa (divisi Ecopa belum cocok).
- **DB** (satu migrasi baru):
  - `users.tenant_role text NULL CHECK (tenant_role IN ('admin','manager'))`; `users.role`
    dihapus;
  - `division_members (tenant_id, division_id, user_id, role, created_at, created_by)` dengan
    `role IN ('supervisor','staff')`, kunci `(tenant_id, division_id, user_id)`, FK komposit ke
    `divisions` dan `users`, RLS `ENABLE` dan `FORCE`, index `(tenant_id, user_id)`;
  - `team_members` mendapat FK komposit `(tenant_id, division_id, user_id)` ke `division_members`;
  - `division_supervisors` dihapus;
  - trigger dan constraint yang membaca `users.role` (mis. `last_admin`) diganti ke `tenant_role`;
  - seed dev dibuat ulang dengan keanggotaan ganda (satu orang supervisor di satu divisi dan staff
    di divisi lain), admin yang menjadi anggota, dan user tanpa divisi.
- **Kriteria terima**: `migrate up` dan `down` bersih pada DB kosong; tes katalog RLS hijau.

### P0.2 Principal dan `authz.DivisionScope`

- **Backend** (`internal/authz`, `internal/auth`, `internal/server`):
  - `Service.load()` di `internal/auth/middleware.go` memuat ulang principal per request dengan
    `tenant_role` dan keanggotaan beserta role-nya, tetap dalam satu query; `Principal.Role`,
    `SupervisedDivisionIDs`, dan `MemberDivisionIDs` diganti;
  - `Policy` di `authz.Policies` (171 operasi saat rencana ditulis) mendapat field lingkup
    (`divisi`, `tenant`, `lintas divisi`); setiap operasi wajib punya lingkup;
  - `DivisionScope` menyelesaikan divisi sekali per request: dari `division_id` untuk daftar dan
    pembuatan, dari resource untuk operasi berdasar id. Pemirsa harus anggota, `manager`, atau
    `admin`; selain itu `404`. Hasil (divisi dan role efektif) dipasang di `reqctx`;
  - operasi lingkup divisi yang sukses tanpa lingkup terpasang menjawab `500`;
  - policy memeriksa role divisi milik resource, lalu role tenant. Admin yang menjadi anggota
    mendapat hak kerja role keanggotaannya; larangan membuat project hanya berlaku di divisi
    tempat admin bukan anggota.
- **Kriteria terima**: tes tabel `authz` untuk kombinasi role tenant × role divisi × divisi lain.

### P0.3 Query satu divisi

- **Backend**: semua varian query `InDivisions` dihapus (saat rencana ditulis:
  `ListPeopleInDivisions*` dan empat varian `ListTasksByDue*InDivisions*`), juga query yang menerima
  larik divisi. Query isi kerja menerima satu `division_id` dan menyaring
  `division_id = @division_id`. `DivisionFilter`, `ReadableDivisions`, `DashboardDivisions`, dan
  `Intersect` di `internal/authz/authz.go` dihapus beserta pemakainya di `org`, `objectives`, dan
  `dashboard`. Query yang membaca `users.role` atau `division_supervisors` (sekitar 14 file di
  `db/queries`, termasuk `me_default_division.sql`) ditulis ulang ke `tenant_role` dan
  `division_members`. Data turunan (komentar, lampiran, time entry,
  check-in KPI, review, label) dibaca lewat induk yang sudah dimuat dalam lingkup; membuat anak
  memeriksa induk berada di divisi lingkup.
- **Paket**: `tasks`, `projects`, `objectives`, `kpiperiod`, `reviews`, `knowledge`,
  `knowledgelinks`, `timetracking`, `dashboard`, `activity`, `progress`. Paket bisa dibagi antar
  thread karena query dan service-nya terpisah; `db/queries` per paket.
- **Performa**: index `(tenant_id, division_id, …)` yang ada dipakai ulang; periksa `EXPLAIN` daftar
  papan dan daftar KPI setelah varian dihapus.

### P0.4 Rute reviewer

- **Backend** (`internal/reviewroute/reviewroute.go`): pool dihitung dari role divisi: reviewer yang ditetapkan,
  supervisor divisi (`division_members.role = 'supervisor'`), lalu `manager`, lalu `admin`. Sumber
  `division_supervisors` di `reviewer_source` diganti nama sesuai kontrak P0.1.
- **Kriteria terima**: tes rute untuk subjek staff, supervisor divisi, dan orang yang supervisor di
  divisi lain tetapi staff di divisi task.

### P0.5 Pengelolaan anggota

- **Backend** (`internal/org`): tambah, keluarkan, dan ubah role anggota. Admin di semua divisi;
  supervisor hanya menambah dan mengeluarkan `staff` di divisinya; hanya admin yang mengangkat atau
  menurunkan supervisor.
- **Pelepasan saat dikeluarkan**, dalam satu transaksi: hapus dari PIC task, PIC KPI, reviewer task,
  anggota tim, `objective_people`, dan `project_people` divisi itu; task tanpa PIC menjadi tanpa PIC;
  review `pending` dirute ulang dengan `reroute`. Pelepasan dilakukan dengan pernyataan berbasis
  himpunan, bukan per baris.
- **Audit**: `division.member_add`, `division.member_role`, `division.member_remove`, dan satu event
  per pelepasan.
- **Idempotency**: `PUT` anggota memakai `Idempotency-Key`; `DELETE` idempoten secara alami.
- **Kriteria terima**: mengeluarkan anggota dengan 1.000 keterlibatan selesai dalam batas
  `transaction_timeout`; Ecopa tidak pernah mengubah keanggotaan.

### P0.6 Job dan CLI per divisi

- **Backend**: setiap job dan CLI yang menyentuh isi kerja divisi membawa `division_id` eksplisit:
  - `collab_team_digest` (`internal/collab/digest.go`): supervisor per divisi dari
    `division_members`;
  - `collab_due_soon` (`internal/collab/due.go`);
  - `recurring_tick` dan `recurring_occurrence` (`internal/tasks/recurring_jobs.go`);
  - impor KPI (`internal/kpiimport`) dan `auth/devseed`.

  Job unik per `(tenant, divisi, …)`. Job tingkat tenant (`collab_notification_retention`,
  `audit_retention_purge`, `ecopa_reconcile`, job berkas) tidak berubah.
- **Kriteria terima**: tidak ada query job tanpa `division_id` untuk tabel isi kerja.

### P0.7 Knowledge yang dibagikan

- **Backend** (`internal/knowledge`): daftar "dibagikan ke saya" menjadi operasi lintas divisi yang
  memuat item yang dibagikan ke divisi atau tim tempat pemirsa menjadi anggota. Tulis tetap hanya di
  divisi pemilik. Pemilih target berbagi tetap seluruh tenant.

### P0.8 Tes keamanan

- **Backend** (`internal/securitytest`, `internal/server`):
  - setiap operasi punya lingkup di `policies.go` (tes katalog);
  - untuk setiap operasi lingkup divisi: user divisi lain mendapat `404` saat membaca dan menulis,
    `manager` dan `admin` berhasil;
  - knowledge yang dibagikan hanya terbaca penerimanya;
  - lintas tenant tetap `404`;
  - pelepasan anggota tidak menyentuh divisi lain.

### P0.9 Web: divisi aktif

- **Web** (`web/src/app`, fitur terkait):
  - hari ini setiap halaman membaca `?division=` lewat `useDivisionChoice()` dan `DivisionSwitcher`
    (`features/objectives/components/division-switchers.tsx`) dengan cadangan
    `me.default_division_id`; keduanya diganti satu divisi aktif di shell;
  - pemilih divisi aktif di shell; berpindah divisi mengubah tampilan saja dan membuang cache query
    divisi lama;
  - semua daftar isi kerja mengirim `division_id` divisi aktif; Tugas, KPI saya, dan Kotak masuk
    hanya divisi aktif;
  - Tugas dan KPI saya untuk `manager` dan anggota divisi aktif, termasuk admin yang anggota;
  - layar kosong "belum punya divisi" untuk user tanpa keanggotaan dan tanpa role tenant;
  - layar anggota divisi dengan role per anggota dan penanda saran Ecopa;
  - `/me` dibaca untuk `tenant_role` dan keanggotaan.
- Pemilih divisi di P0.9 adalah bentuk sementara di shell lama; G1 memindahkannya ke rail.
  Tempat penyimpanan divisi aktif ada di [P4](#pertanyaan-terbuka).
- **Kriteria terima**: typecheck dan build hijau; tidak ada pemanggilan daftar isi kerja tanpa
  `division_id`.

## Gelombang 1

Shell, langkah 1, langkah 5, langkah 6, dan G1-I berjalan paralel. Shell dan langkah 1 hanya web;
langkah 5 dan 6 berbagi jalur create di `internal/tasks`, jadi digabung dengan urutan 5 lalu 6.

### G1-S. Shell baru

- **Tujuan**: shell sesuai ADR 0050 di 360 px, tablet, dan 1280 px.
- **API dan DB**: tidak ada.
- **Web** (`web/src/app/shell`, `web/src/app/navigation.ts`, `web/src/app/workspace-tabs`):
  - `bottom-nav`, `more-sheet`, dan `top-bar` dihapus; `sidebar` diganti rail dan panel;
  - rail ikon dengan pemilih divisi, ruang utama per role, ikon ruang Organisasi untuk admin dan
    manager, timer, dan menu akun;
  - panel Work di desktop dan tablet hanya di Tugas, Kotak masuk, dan Proyek, halaman lain lebar
    penuh; di ponsel laci memuat panel Work di setiap halaman bila user punya Work;
  - ruang Organisasi: panel berisi halaman admin, Kinerja, dan Beban kerja; tanpa pemilih divisi;
    daftar Divisi manager pindah ke sini; halaman Organisasi tanpa tab Divisi/Pengaturan;
  - tablet: tombol panel, awalnya tertutup, state diingat per perangkat;
  - ponsel: tanpa header dan bottom nav; tombol panel di kiri bar halaman membuka laci dari kiri;
  - ikon area Divisi seragam (temuan konsistensi #20).
- **Keamanan**: hak akses tiap halaman tidak berubah; item disembunyikan berdasarkan `/me`.
- **Performa**: panel dirender sekali di layout; laci dan panel tidak memuat data sampai terlihat.
- **Kriteria terima**: tepat satu item aktif; fokus pindah ke `<h1>` saat pindah route; laci punya
  focus trap dan Esc; tidak ada bottom nav di 360 px; build produksi tanpa warning baru.

### Langkah 1. Kerangka blok Work dan view bawaan

- **Spek**: 2.1, 2.4.1–2.4.3.
- **Tujuan**: panel Work dengan bagian Tugas berisi **Semua tugas** dan **Ditugaskan ke saya**.
- **API dan DB**: tidak ada; view memakai `GET /tasks?division_id=&assignee_id=` yang ada.
- **Web**: route `/tasks` menerima parameter view bawaan dengan kondisi tetap PIC = saya; tombol
  tekan Ditugaskan ke saya dihapus; setelan tampil view per perangkat per divisi.
- **Kriteria terima**: kondisi tetap tidak bisa dihapus lewat filter; sorotan satu tempat (Spek
  2.1.6–2.1.7).
- **Paralel**: dengan G1-S bila komponen panel ditaruh di folder sendiri; kerangka panel milik G1-S.

### Langkah 5. Nomor task dan Cari nomor

- **Spek**: 3.1.
- **API**: `Task.number` dan `Task.key` (`PREFIX-n`) di respons; `Division.task_prefix`;
  `PATCH /divisions/{id}` menerima `task_prefix` (admin saja); `GET /tasks?q=` mencocokkan
  `PREFIX-n` secara tepat di divisi aktif; `GET /tasks/by-key?key=&division_id=` untuk resolver route
  (bentuk query karena bentrok dengan route `/tasks/{id}`).
- **DB** (satu migrasi): `divisions.task_prefix` (`^[A-Z0-9]{1,10}$`, unik
  `(tenant_id, task_prefix)`), `divisions.task_counter bigint NOT NULL DEFAULT 0`,
  `tasks.number bigint NOT NULL`, unik `(tenant_id, division_id, number)`.
- **Backend**: semua jalur pembuatan task (dialog, kartu cepat, template project, seri berulang,
  impor KPI) menaikkan penghitung dengan `UPDATE … RETURNING` di transaksi yang sama; penghitung
  diperbaiki bila tertinggal dari nomor terbesar; prefix otomatis dari nama divisi (3 huruf, `DIV`
  bila tanpa huruf, akhiran 2, 3, … bila bentrok).
- **Audit**: `division.update` dengan prefix sebelum dan sesudah.
- **Keamanan**: resolver nomor hanya mencari di divisi lingkup; task di luar lingkup `404`; ubah
  prefix oleh non-admin `403`.
- **Konkurensi**: baris divisi dikunci oleh `UPDATE` penghitung; catat urutannya di dokumen lock.
- **Usulan implementasi (bukan keputusan pemilik)**:
  - urutan lock: divisi lebih dulu, lalu induk (KPI, project), lalu task, seperti impor KPI
    (`ImportLockDivision` sebelum `ImportLockObjectives`) dan arsip divisi (`LockDivision` lebih
    dulu). Di `tasks.Service.Create`, `GetDivision` diganti `UPDATE divisions SET task_counter = …
    RETURNING` sebelum `TaskKpiParent` dan `TaskProjectParent`; `UPDATE` itu mengambil
    `FOR NO KEY UPDATE`, sehingga tidak berbenturan dengan `FOR KEY SHARE` dari `GuardDivisions` di
    akhir transaksi;
  - pembuatan massal (template project, impor KPI) menaikkan penghitung sekali sebesar jumlah task
    dan membagikan nomornya berurutan;
  - perbaikan penghitung yang tertinggal di pernyataan yang sama:
    `GREATEST(task_counter, (SELECT coalesce(max(number), 0) FROM tasks WHERE …)) + n`;
  - prefix otomatis: nama dinormalisasi NFD dan tanda diakritik dibuang
    (`golang.org/x/text/unicode/norm`, sudah ada di `go.mod` sebagai dependency tidak langsung),
    lalu diambil sampai 3 huruf A–Z pertama dalam huruf besar. Nama dengan 1–2 huruf memakai huruf
    yang ada (`IT`); nama tanpa huruf A–Z setelah normalisasi memakai `DIV`;
  - pemilihan akhiran prefix saat membuat divisi berjalan di bawah advisory lock transaksi per tenant
    (`pg_advisory_xact_lock(hashtextextended('division_prefix:' || tenant, 0))`, sama dengan
    `TaskLockBoardRanks`), sehingga dua divisi yang dibuat bersamaan tidak memilih prefix yang sama.
- **Web**: nomor di kartu, header Detail task dan sheet, panel Work; route `/tasks/$taskId`
  menerima UUID atau nomor; Cari menerima nomor; form prefix di pengaturan divisi (admin).
- **Kriteria terima**: tes per jalur pembuatan; 50 pembuatan bersamaan menghasilkan nomor unik tanpa
  celah ganda.

### Langkah 6. Backlog, Terhambat, task terbuka, kartu cepat di semua kolom

- **Spek**: 3.2.1–3.2.5, 3.2.10–3.2.11, 2.7.3.
- **API**: enum `TaskStatus` mendapat `backlog` dan `blocked`; `move_targets` semua status kecuali
  status saat ini; `POST /tasks` menerima semua status, dan untuk `review` mengajukan review setelah
  dibuat dengan aturan pindah ke Dalam review dari [0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md).
- **DB**: migrasi mengganti check status; fungsi SQL `task_is_open(status)` dipakai semua query
  terbuka.
- **Backend**: semua query terbuka (`open`, `overdue`, Task terlambat, Beban kerja, Ringkasan tim,
  notifikasi tenggat, Pekerjaan terbuka) memanggil fungsi itu.
- **Web**: kolom standar Backlog dan Terhambat di papan Tugas, Divisi › Tugas, dan papan proyek (di
  samping kolom kustom); tombol + di setiap kolom; label glosarium.
- **Audit**: `task.move` yang ada; tidak ada event baru.
- **Kriteria terima**: tes dashboard menunjukkan angka terbuka yang sama di semua tempat; kartu
  cepat di Dalam review membuat review `pending`.

### G1-I. Istilah Objective di `id`

- **Tujuan**: "Sasaran" tidak tampil lagi di UI `id`.
- **Web**: 23 `msgstr` di `web/src/locales/id/messages.po` yang memuat "Sasaran" diganti
  "Objective" oleh integrator katalog G1, yang menimpa `msgstr` yang ada lalu memeriksa ulang
  dengan pencarian teks.
- **Paralel**: dengan semua langkah G1; hanya integrator katalog yang menyentuh file `.po`.

## Gelombang 2

Langkah 2, 3, 4, 7, papan dan kartu, serta Peta berjalan paralel. Langkah 7 dan papan berbagi
komponen kolom; papan digabung setelah 7.

### Langkah 2. Bagian Kotak masuk di panel (baca saja)

- **Spek**: 2.3 bagian "Kotak masuk di sidebar" dan 2.3.1–2.3.4.
- **API**: `GET /me/notifications?division_id=&limit=5` dan
  `GET /me/notifications/unread-count?division_id=`; notifikasi disaring per divisi aktif (subjek
  task, KPI, dan digest divisi milik divisi itu; digest organisasi untuk manager di semua divisi).
- **DB**: index `notifications (tenant_id, recipient_id, division_id, created_at DESC)` bila belum
  ada; `notifications.division_id` diisi untuk semua jenis subjek divisi.
- **Web**: judul Kotak masuk dengan angka, paling banyak 5 baris aktif, Lihat semua; tanpa tab,
  filter, aksi, menu, dan teks kosong; tanpa lonceng; cache dibagi dengan item **Kotak masuk** rail
  dan `/inbox`; pembaruan lewat SSE `inbox.changed`, tanpa polling.
- **Keamanan**: tes `404` untuk `division_id` yang tidak boleh dibaca; notifikasi user lain tidak
  pernah muncul.
- **Kriteria terima**: angka di panel dan `/inbox` sama.

### Langkah 3. Bagian Proyek di panel

- **Spek**: 2.5.
- **API**: `GET /projects?division_id=&status=&mine=&sort=&limit=` dengan field ringkas.
- **Web**: urutan manual per perangkat per divisi, filter status, **Hanya proyek saya**, **Tampilkan
  jumlah**, baris **Tanpa proyek** (label dari [0051](../decisions/0051-blok-work-dan-kotak-masuk.md)); judul membuka Proyek, + membuat proyek.
- **Tampilkan jumlah** di bagian Proyek dan Tugas dikirim bersama [langkah 8](#langkah-8-baris-yang-bisa-dibuka-dan-jumlah),
  karena angkanya butuh `GET /tasks/count`. Penerimaan G2 tidak mencakup setelan ini.
- **Performa**: batas baris dengan tautan ke halaman Proyek.

### Langkah 4. View Diikuti

- **Spek**: 2.4.2.
- **API**: `GET /tasks?followed=true` (join `task_followers` untuk user sesi, `muted_at IS NULL`);
  parameter masuk hash cursor.
- **DB**: index `task_followers (tenant_id, user_id, task_id)` bila belum ada.
- **Performa**: `EXPLAIN` pada query kolom papan dengan 200 ribu task.
- **Keamanan**: `followed` hanya untuk user sesi; tidak ada parameter user lain.

### Langkah 7. Ditolak sebagai status gabungan dan hitungan progres

- **Spek**: 3.2.6–3.2.9, 3.2.12–3.2.13.
- **API**: kunci `rejected` tetap; label Ditolak; deskripsi progres diperbarui.
- **DB**: fungsi SQL penyebut progres di samping `task_counts_done`; semua query progres KPI,
  objective, misi, project, dan dashboard memakainya.
- **Backend**: aturan `rejected` yang ada tetap (timer, arsip, penanda review).
- **Kriteria terima**: tes angka progres sebelum dan sesudah untuk KPI dengan task Ditolak; project
  tanpa task dalam cakupan 0%.

### G2-B. Papan dan kartu

- **Tujuan**: papan sesuai ADR 0056.
- **API**: tidak ada perubahan kecuali tombol KPI memakai `GET /kpis?pic_id=me&needs_checkin=true`
  yang ada.
- **Web**:
  - bar tunggal papan Tugas tanpa judul besar; menu ⋯ berisi Tampilkan Ditolak, Arsip, Label,
    Berulang; tombol **Buat tugas**;
  - kartu: Nomor, Judul, PIC, Tenggat, Prioritas, Proyek/KPI; tanpa ⋯; urutan hanya seret;
  - kolom lebar tetap dengan scroll horizontal (hari ini kolom menyusut antara 10rem dan 20rem mulai
    `md`, di `task-board.tsx` dan kerangka `board-view.tsx`); sorotan hover hanya di papan Tugas;
    produksi belum punya komponen hover card, jadi sorotan berupa gaya kartu, bukan kartu melayang;
  - waktu relatif tanpa popover tanggal: `RelativeTime` (`web/src/shared/display/relative-time.tsx`)
    menjadi teks biasa tanpa `Popover`; 14 pemakainya tidak berubah;
  - Tugaskan langsung memasang PIC dari daftar orang (tambahan #11), memakai `PATCH` yang ada;
  - menu kolom ⋯ (tambahan #2) tidak dibangun.
- **Performa**: kolom tetap memuat 50 kartu per halaman; scroll horizontal tidak memicu render
  ulang kolom lain.
- **Kriteria terima**: seret punya target terlihat dan rollback saat gagal; pindah kolom tanpa seret
  lewat ubah status di Detail task; urutan dalam kolom hanya lewat seret
  ([0056](../decisions/0056-papan-dan-kartu.md)); build produksi.

### G2-M. Peta tujuan divisi

- **Tujuan**: pilihan Daftar/Peta di halaman Divisi sesuai ADR 0057.
- **API**: data dari `GET /objectives?division_id=&year=` dan KPI yang sudah ada; tidak ada endpoint
  baru. Bila peta butuh lebih dari satu request per objective, tambahkan field ringkas ke daftar
  objective agar tetap satu request.
- **Web**: dependency `@xyflow/react` dimuat lazy di chunk sendiri; simpul dengan nama, capaian, dan
  penanda risiko; lipat dan buka; tambah misi dan objective lewat dialog yang ada, KPI lewat halaman buat KPI
  yang ada, dengan induk terisi, hanya untuk yang berhak; zoom tidak menutupi simpul; di ponsel terbuka dalam ukuran terbaca. Grup misi di Daftar
  bisa dilipat (tambahan #6). State lipat peta tidak disimpan per perangkat (tambahan #16 dibuang).
- **Keamanan**: tombol tambah mengikuti `permissions` dari API.
- **Kriteria terima**: build produksi; ukuran chunk peta dicatat; bundle awal naik kurang dari
  30 kB gzip.

## Gelombang 3

Langkah 8, 9, 10, dan 12 berjalan paralel. Langkah 12 memegang `internal/tasks`; langkah 10
memegang `internal/collab`; langkah 8 dan 9 di folder panel masing-masing.

### Langkah 8. Baris yang bisa dibuka dan jumlah

- **Spek**: 2.4.4, 2.5, 2.6.
- **API**: `GET /tasks` menerima `sort=updated|created|priority|status|title|due` dan `limit`;
  `GET /tasks/count` dengan filter yang sama (berbatas, satu agregat).
- **DB**: index `(tenant_id, division_id, updated_at DESC, id DESC)` bila urutan Terakhir diperbarui
  belum punya index.
- **Web**: view, project, dan Tanpa project bisa dibuka (5 lalu 10 per Muat lainnya); setelan urutan,
  status tersembunyi, dan PIC; tanpa request bila semua status disembunyikan; **Tampilkan jumlah**
  untuk view dan project (dari langkah 3).
- **Performa**: hitungan hanya untuk baris terlihat; cache bersama; satu request per baris terbuka.

### Langkah 9. Disematkan

- **Spek**: 2.2.
- **API**: `GET /me/pins?division_id=`, `POST /me/pins` (`Idempotency-Key`),
  `DELETE /me/pins/{id}`, `PUT /me/pins/order`.
- **DB**: `work_pins (tenant_id, division_id, user_id, item_type, item_id, position, created_at)`,
  unik `(tenant_id, user_id, item_type, item_id)`, RLS `ENABLE` dan `FORCE`, index
  `(tenant_id, user_id, division_id, position)`.
- **Backend**: item harus terbaca dan di divisi lingkup saat disematkan (`404` bila tidak); daftar
  dibaca dengan satu join yang membuang item terhapus atau tidak terbaca; sub-task tidak bisa
  disematkan (setelah 12).
- **Web**: Sematkan/Lepas sematan di sheet, Detail task, menu project, dan klik kanan item panel
  (tanpa tombol ⋯ di baris pin dan tanpa Buka di tab baru, tambahan #3 dan #4 dibuang).
- **Audit**: tidak diaudit.
- **Keamanan**: pin user lain tidak terbaca atau terhapus (`404`).

### Langkah 10. Kotak masuk: belum dibaca, arsip, Diarsipkan, aksi massal, hapus

- **Spek**: 2.3.5–2.3.17, 2.3.19, 2.3.20, 2.3.22, 2.3.33.
- **API**: `POST /me/notifications/unread`, `POST /me/notifications/archive`,
  `POST /me/notifications/unarchive`, `POST /me/notifications/bulk` (`read`, `archive_read`,
  `archive_closed`, `archive_all`, `Idempotency-Key`), `DELETE /me/notifications/{id}`;
  `GET /me/notifications?state=active|archived`.
- **DB**: `notifications.archived_at`, `notifications.returned_at`; index untuk tab aktif dan arsip.
- **Backend**: angka belum dibaca mengabaikan arsip; aksi massal berjalan per batch di job River bila
  melebihi satu batch; job pemangkas 2.000 per user per divisi; retensi 90/180 hari tetap.
- **Web** (`features/collaboration`, `routes/_app/inbox.tsx`): tab Kotak masuk/Ditunda/Diarsipkan, hanya tab terbuka berlabel, tanpa angka di tab
  Ditunda (tambahan #12 dibuang); aksi hover dan ⋯ per baris (tambahan #9); tab terakhir diingat
  (tambahan #13); tanpa cuplikan komentar di baris (tambahan #14 dibuang); urungkan 10 detik untuk
  arsip.
- **Audit**: tidak diaudit (status pribadi).
- **Keamanan**: semua pernyataan menyaring `recipient_id` sesi dan divisi lingkup.

### Langkah 12. Sub-task

- **Spek**: 3.3.
- **API**: `parent_task_id` di create dan update; `GET /tasks?parent_id=`; `Task.subtask_progress`;
  `TaskDetail.subtasks`.
- **DB**: `tasks.parent_task_id` dengan FK komposit `(tenant_id, division_id, parent_task_id)`
  `ON DELETE SET NULL` sehingga induk wajib satu divisi; index `(tenant_id, parent_task_id)`;
  trigger satu tingkat; constraint arsip mengizinkan sub-task yang diarsip bersama induknya.
- **Backend**:
  - KPI dan project sub-task mengikuti induk; perubahan di induk diteruskan dalam transaksi yang
    sama;
  - semua daftar papan, daftar task, dan panel menyaring `parent_task_id IS NULL`;
  - fungsi task terbuka dan penyebut progres hanya menghitung task induk;
  - arsip dan buka arsip induk diteruskan ke sub-task;
  - proyek bisa diselesaikan bila semua task induk selesai: `ProjectsCompletionBlockers` hanya
    menghitung task induk; syarat lain `can_complete` tetap.
- **Audit**: `task.parent` (induk sebelum dan sesudah), `task.archive` per sub-task yang ikut.
- **Keamanan**: induk di divisi lain atau tidak terbaca ditolak seperti tidak ada; tes sub-task
  lintas divisi `404`.
- **Web**: bagian Sub-tugas di Detail task dan sheet, dengan progres induk di bagian itu; progres
  tidak tampil di kartu papan (ADR 0056).
- **Kriteria terima**: tes bahwa tidak ada daftar yang memunculkan sub-task; pemindahan induk tidak
  memindahkan sub-task.

## Gelombang 4

Langkah 11 dan 14 berbagi `internal/collab` dan berjalan berurutan (11 lalu 14). Langkah 13
berjalan paralel dengan keduanya.

### Langkah 11. Tunda

- **Spek**: 2.3.23–2.3.32.
- **API**: `PUT /me/snoozes/{task_id}` (buat atau ganti waktu, `Idempotency-Key`),
  `POST /me/snoozes/{task_id}/return`, `DELETE /me/snoozes/{task_id}`,
  `GET /me/snoozes?division_id=`.
- **DB**: `task_snoozes (tenant_id, division_id, user_id, task_id, until, created_at,
  read_state_before)`, unik `(tenant_id, user_id, task_id)`, RLS; `notifications.snoozed_until`;
  index `(until)` untuk job pembangun.
- **Backend**: job pembangun lewat `recurring_tick`; `collab_notify` membangunkan pada `mentioned`
  langsung dan `task_assigned`; angka belum dibaca dan aksi massal melewati yang ditunda; lock per
  user+task antara tunda dan notifikasi baru; zona waktu organisasi; batas 366 hari.
- **Usulan implementasi (bukan keputusan pemilik)**: lock per user+task berupa advisory lock
  transaksi `pg_advisory_xact_lock(hashtextextended('task_snooze:' || user_id || ':' || task_id, 0))`,
  sama dengan `TaskLockBoardRanks`, karena baris `task_snoozes` belum tentu ada. Lock diambil oleh
  `PUT`, `return`, dan `DELETE` `/me/snoozes/{task_id}`, job pembangun, dan penyisipan notifikasi di
  `collab_notify` sebelum membaca status tunda; penerima dikunci dalam urutan `user_id` agar
  fan-out ke banyak penerima tidak deadlock.
- **Web**: tab Ditunda dengan Kembalikan sekarang; penanda tunda di Detail task; Coba lagi bila gagal
  dimuat; urungkan 10 detik.
- **Audit**: tidak diaudit.

### Langkah 13. Hapus checklist

- **Spek**: 3.4.
- **API**: endpoint `/tasks/{task_id}/checklist*` dihapus dari OpenAPI dan handler.
- **DB**: migrasi baru menghapus tabel checklist.
- **Backend**: `internal/tasks/checklist.go` dan pemakainya di `tasks`, `projects` (termasuk
  `templates.go`), `reviews`, `kpiimport`, `activity`, `audit`, `authz`, dan handler dihapus; query
  `checklist.sql` dan bagian checklist di `tasks.sql`, `task_filters.sql`, `task_board.sql`,
  `reviews.sql`, `activity.sql`, dan `projects.sql` ikut dihapus. Label audit lama tetap
  dikenali agar log audit lama terbaca.
- **Web**: `task-checklist.tsx`, `checklist-item-row.tsx`, `template-checklist-editor.tsx`, editor checklist template, ringkasan di review, ringkasan di kartu,
  label audit, kode masalah, dan urungkan hapus item checklist dihapus.
- **Dokumen**: peta layar, pedoman desain, dan spesifikasi journey J-S4, J-S6, J-V2, dan J-M5
  diperbarui tanpa menjalankan journeys.

### Langkah 14. Berhenti ikuti & arsipkan, filter Kotak masuk

- **Spek**: 2.3.18, 2.3.21.
- **API**: `POST /me/notifications/unfollow-archive` (`subject_id`, `include_subtasks`,
  `Idempotency-Key`); filter `kind`, `received`, `actor_id`, `task_status`, `task_priority` di
  `GET /me/notifications` (masuk hash cursor).
- **Backend**: memakai follow/unfollow [0043](../decisions/0043-komentar-follow-dan-mention-task.md);
  urungkan memulihkan follow termasuk `muted_at`; varian sub-task tidak bisa diurungkan.
- **Audit**: tidak diaudit, sama seperti unfollow sekarang.

## Gelombang 5

### Langkah 15. Urungkan perubahan task

- **Spek**: 2.8.
- **API dan DB**: tidak ada; urungkan memanggil `POST /tasks/{id}/move` ke status dan posisi asal
  atau `PATCH` dengan `If-Match`.
- **Web**: toast 8 detik setelah pindah status, seret, ubah PIC, prioritas, atau project; `412`
  membatalkan urungkan dengan pesan.
- **Audit**: mutasi kebalikan tercatat normal.

### G5-K. Perbaikan konsistensi UI

Ke-26 temuan di `findings.json` sudah diperbaiki di prototipe dan diterapkan di produksi sebagai
satu pola per jenis. Pekerjaan dibagi per area agar paralel tanpa tumpang tindih:

| Area | Temuan |
|---|---|
| Komponen bersama | #4 satu kontrol segmen, #7 satu format waktu relatif, #8 satu bantuan Cara membaca, #9 Batal `outline`, #10 satu dialog konfirmasi, #11 satu ikon Filter, #12 dan #13 filter tanpa label terlihat, #21 ikon menu ⋯ seragam per menu, #23 satu pola tautan Kembali, #26 nama aksesibel ⋯ |
| Tugas dan proyek | #1 satu form Buat tugas, #3 satu tampilan tenggat, #14 satu bagian Anggota dan reviewer, #15 satu aksi utama + ⋯ di header detail, #17 badge semua status, #22 label Buat tugas |
| Divisi dan Kinerja | #5 Ubah nama divisi, #6 satu format persen capaian, #18 PIC sebagai avatar di Antrean review |
| Admin dan Kotak masuk | #2 padding Tambah pengguna, #16 Buat divisi di toolbar tab, #19 teks peran kosong, #24 lebar penuh Kotak masuk dan detail templat |
| Data | #25 berlaku di seed dev produksi bila teksnya ada |

Temuan #20 sudah dikerjakan di G1-S. Komponen bersama dikerjakan lebih dulu; tiga area lain paralel
setelahnya.

## Penghapusan

| Yang dihapus | Status | Tempat |
|---|---|---|
| Durasi proyek: route `routes/_app/project-durations.tsx`, komponen durasi di `features/dashboard`, item `durations` di `navigation.ts`, nilai `project-durations` di allowlist tab ruang kerja dan `origin`, journey J-M4 dan J-W7, baris peta layar. `GET /project-types` tetap bila masih dipakai form proyek | Diputuskan: disembunyikan; endpoint dan query tetap | Setelah G1-S (berbagi `navigation.ts`) |
| Popover tanggal-jam lengkap saat hover di waktu relatif | Diputuskan | G2-B |
| Hover kartu di papan proyek | Diputuskan | G2-B |
| Checklist seluruhnya | Diputuskan | Langkah 13 |
| Tombol tekan Ditugaskan ke saya dan filter Divisi di Tugas | Diputuskan | Langkah 1 dan P0.9 |
| Bottom nav, sheet Lainnya, dan top bar ponsel | Diputuskan | G1-S |
| Lonceng notifikasi dan angkanya di shell (`notification-bell`, `notification-bell-count`) | Diputuskan | G1-S |
| Progres sub-tugas, penanda review, chip label, ikon lampiran, tombol ⋯, dan menu **Pindahkan ke…** di kartu papan | Diputuskan; progres sub-tugas tidak dibangun | G2-B dan Langkah 12 |
| Tab Divisi/Pengaturan di halaman Organisasi | Diputuskan | G1-S |
| Kotak masuk di panel: tab, filter, aksi massal, setelan, kartu hover, klik kanan, tunda, arsip, teks kosong | Diputuskan; tidak dibangun | Langkah 2 |
| `division_supervisors`, `users.role`, varian query `InDivisions`, `DivisionFilter`, `PUT /divisions/{id}/supervisors` | Diputuskan | P0 |
| Tambahan prototipe yang dibuang: #1 rail membuka halaman terakhir, #2 menu ⋯ kolom, #3 ⋯ di baris pin, #4 Buka di tab baru di klik kanan panel, #5 tombol KPI membuka isian realisasi langsung, #7 isi Cara membaca tunggal, #8 topik Tugas terlambat di Cara membaca Kinerja, #10 Ikuti dan Pengikut ganda di menu ⋯ Detail task, #12 angka di tab Ditunda, #14 cuplikan komentar di baris Kotak masuk, #16 state lipat peta per perangkat, #17 teks kosong Kotak masuk panel, #18 pratinjau prefix di dialog Buat divisi | Diputuskan; tidak dibangun | — |

Tombol KPI di bar Tugas (G2-B) membuka KPI saya, bukan dialog isian, karena tambahan #5 dibuang.

## Verifikasi

Verifikasi sebanding dengan perubahan. Setiap gelombang menjalankan pemeriksaan berikut sekali di
akhir, dan langkah menjalankan pemeriksaan tersempit selama dikerjakan.

| Gelombang | Pemeriksaan |
|---|---|
| Semua yang menyentuh API | Selama langkah: `go test` paket yang berubah dan `make test-security`. Akhir gelombang: `make check` (komentar, format, vet, lint, vuln, `sqlc vet`, `sqlc diff`, validasi, lint, dan diff OpenAPI, tes, tes dev-login) |
| Semua yang menyentuh migrasi | `migrate up` dan `down` pada DB kosong, tes katalog RLS, `EXPLAIN` query baru pada 200 ribu task |
| Semua yang menyentuh web | `bun run typecheck`, `bun run lint` (termasuk pemeriksaan komentar), `bun run test` bila logika murni berubah, `bun run api:generate` dan `api:check-codes` bila kontrak berubah, `i18n:extract` lalu pemeriksaan `msgstr` `id` |
| G1, G2, G5 dan penghapusan yang mengubah navigasi | `bun run build` sekali di akhir gelombang; catat ukuran chunk dan warning |
| G2-M | Build produksi dan ukuran chunk peta, karena ada dependency baru |

Tes keamanan wajib per langkah API: lintas tenant `404`, lintas divisi `404` (baca dan tulis), role
terlarang `403`, data pribadi user lain `404`, input tidak valid `422`, dan replay
`Idempotency-Key`. Checklist [Security and Performance](../../../specs/05-security-performance-standards.md#5-security-and-performance-feature-checklist)
dievaluasi di setiap akhir gelombang dan dicatat di serah terima.

**Gerbang akhir opsional.** Setelah G5, dan hanya bila pemilik memintanya, jalankan journeys
(`v2/journeys`) dan pool: perbarui spesifikasi journeys yang terdampak (Tugas, Kotak masuk, Divisi,
Organisasi, checklist, J-M4, J-W7), lalu jalankan semua journey role dari beranda tanpa URL yang diketik.
Gerbang ini tidak dijadwalkan per langkah.

## Risiko

- **Query yang lupa `division_id`.** Isolasi divisi tanpa RLS bergantung pada kode. Tes katalog
  lingkup dan tes `404` per operasi adalah penjaganya; tinjauan kode memeriksa setiap query baru.
- **P0 besar dan memblokir semua.** P0.3 menyentuh hampir semua paket. Pembagian per paket dan
  kontrak P0.1 yang selesai lebih dulu mengurangi konflik.
- **Definisi terbuka dan progres tersebar.** Satu query yang tidak memakai fungsi SQL membuat angka
  tidak konsisten; tes angka dashboard lintas layar menangkapnya.
- **Capaian KPI bergeser** setelah langkah 7 dan 12, karena Ditolak dan sub-task keluar dari hitungan.
- **Penghitung nomor** mengunci baris divisi di setiap pembuatan task; pembuatan massal (template,
  impor) memegang lock lebih lama.
- **Tunda** adalah langkah paling rumit: zona waktu, aturan 22.00–06.00, perebutan dengan notifikasi
  baru, dan pengingat mandiri.
- **Penghapusan checklist** membuat template project kehilangan item checklist tanpa pengganti, dan
  jejak checklist lama di aktivitas tidak tampil lagi.
- **Navigasi ponsel** lewat laci bertentangan dengan pedoman navigasi yang berlaku; ADR 0050 harus
  mengganti aturan itu secara eksplisit.
- **Katalog Lingui**: perubahan "Sasaran" menjadi "Objective" dan label baru bisa hilang bila
  integrasi tidak menimpa `msgstr` yang ada.

## Pertanyaan terbuka

Semua pertanyaan sudah dijawab pemilik pada 2026-12-17:

| No. | Keputusan |
|---|---|
| P1 | **Durasi proyek disembunyikan dulu**: item navigasi, route web, J-M4, J-W7, dan baris peta layar dihapus; `GET /dashboard/durations` dan query tetap; dicatat di 0050. Diganti oleh [0058](../decisions/0058-dua-belas-pemangkasan-fitur.md): endpoint dan query itu dihapus. |
| P2 | **Baris angka di bawah judul Divisi dihapus.** Halaman Divisi tidak memanggil `useDivisionActionFacts()`. |
| P3 | **Aktivitas divisi tetap di drawer kanan** (side sheet produksi, `?activity=`). Prototipe yang menaruhnya di bawah daftar Objective tidak diikuti. |
| P4 | **Divisi aktif disimpan di server**: kolom di user, dibaca lewat `GET /me` dan diubah lewat `PATCH /me`; sama di semua perangkat. |
| P5 | **Divisi bawaan** untuk manager dan admin yang bukan anggota divisi: divisi terakhir yang dipakai (P4); bila belum ada, divisi pertama menurut nama. |

## Keputusan koordinator (bukan keputusan pemilik)

Keputusan teknis berikut diambil koordinator pada 2026-12-17 untuk pertanyaan dari jalur paralel P0.
Semuanya bisa diubah tanpa mengubah keputusan pemilik.

| Topik | Keputusan |
|---|---|
| Antrean review di rail | Staf yang punya hak mereview tetap melihat Antrean review, seperti produksi. Tabel role di 0050 mengikuti aturan ini. |
| Peta tujuan | Visi hanya teks; simpul Misi memakai ringkasan capaian misi (request kedua, di chunk lazy); peta dibuka dalam keadaan terbuka semua; atribusi React Flow tetap tampil; tambah KPI memakai izin yang sama dengan pembuatan KPI di produksi. |
| Kontrak G1–G2 | Proyek ringkas lewat `fields=compact` di path yang sama; tandai semua dibaca hanya untuk divisi aktif; migrasi 000060 dan 000063 mengisi ulang baris lama (backfill), bukan reseed; `PREFIX-n` diterima tanpa membedakan huruf besar-kecil lalu dinormalkan ke huruf besar; `PATCH` boleh mengubah status ke Backlog dan Terhambat; Ditolak tidak dihitung di `tasks_total`; `task_prefix` `NOT NULL` setelah backfill; flag `can_change_task_prefix` (hanya admin); index sort `updated_at` diputuskan setelah `EXPLAIN`. |
| Shell | Label tombol panel dan navigasi memakai string produksi yang sudah ada bila ada; kunci lipatan bagian per perangkat, per user, per divisi; item aktif untuk `/kpis/*` mengikuti ruang tempat halaman itu dibuka. |
| Istilah Objective | 46 entri `id` (23 "Sasaran" dan 23 "sasaran"), bukan 23. |
| G2: angka belum dibaca | Grup notifikasi untuk task yang tidak bisa dibaca lagi dibuang dari daftar belum dibaca, sehingga angka panel dan `/inbox` sama dengan daftar. |
| G2: cek hapus proyek/KPI | Web memakai hitungan yang ikut menghitung Ditolak (atau flag `has_tasks`), sama dengan cek server. |
| G2: manager dan visi/misi | Manager tetap boleh mengubah visi dan misi divisi (0049: manager mengelola semua divisi). Yang hanya-baca bagi manager adalah aksi organisasi atas divisi. |
| G2: panel Proyek | 50 baris lalu tautan ke Proyek; menu ⋯ Naik/Turun dibuang (tidak diminta; urutan lewat seret, sama seperti kartu). |
| G2: hal kecil | Sorotan hover juga di Divisi › Tugas bila memakai papan yang sama dengan Tugas; proyek tanpa task memakai tampilan kosong progres produksi; index lama yang mubazir dihapus di migrasi berikutnya; baris `/inbox` menampilkan nomor task seperti prototipe. |
| Sub-task (pengingat diputuskan pemilik, hitungan menunggu) | Diputuskan pemilik (2026-12-19): sub-task bertenggat mendapat pengingat tenggat dan ikut Ringkasan tim lewat migrasi 000074 (`task_in_due_scope`). Hitungan dan filter Terlambat tetap hanya task induk sampai pemilik menjawab soal hitungan. |
| G3: urutan lewat keyboard | Pin dan proyek di panel hanya diurutkan lewat seret, sama dengan keputusan pemilik untuk kartu (pengecualian WCAG 2.5.7 yang sama); dilaporkan ke pemilik. |
| G3: batas | Batas 100 pin per user per divisi dipertahankan sebagai batas baca. `GET /tasks/count` hanya dipanggil bila Tampilkan jumlah aktif; tanpa batas angka. |
| G3: Kotak masuk | Diarsipkan diurutkan menurut waktu diarsipkan; batalkan arsip hanya mengembalikan item yang dipilih; tab Ditunda muncul di Langkah 11; arsip massal mendapat urungkan 10 detik (0052). |
| G3: sub-task | Atur, ganti, dan lepas induk lewat menu ⋯ Detail task seperti prototipe; detail sub-task menautkan ke induknya; sub-task yang diarsip tidak tampil di bagian Sub-tugas; tampilan sub-task selesai mengikuti prototipe; status `done` dihitung selesai walau review belum diputuskan (0048); induk yang diarsip tidak bisa dipilih sebagai induk. |
| G3: progres hanya Ditolak | Proyek atau KPI yang semua task-nya Ditolak memakai tampilan kosong progres (penyebut 0), bukan 0%. ADR 0053 disesuaikan. |
| G4: bundle | Skema filter Kotak masuk dikeluarkan dari chunk awal; warning >500 kB harus hilang. |
| G4: Tunda | Tunda ada di menu ⋯ Detail task (seperti prototipe); di menu klik kanan hanya bila prototipe memilikinya; urungkan mengembalikan tunda yang diakhiri aksi itu; purge retensi melewati item yang ditunda; tunda yang lewat waktu tetap tampil sampai dibangunkan job. |
| G4: induk sub-task | Mengikuti prototipe (Lepas lalu Jadikan sub-task), tanpa item "Ganti induk" terpisah bila prototipe tidak memilikinya. |
| G4: berhenti ikuti | Token urungkan harus tidak bisa ditebak dan diverifikasi di server (acak tersimpan atau bertanda tangan); "beserta sub-task" melewati sub-task yang sudah diarsip. |
| G4: filter dan baris | Rentang Diterima bergulir dipertahankan; angka filter menghitung filter; chip filter aktif dibangun bila prototipe memilikinya; baris Diarsipkan menampilkan waktu diarsipkan; KPI yang aktualnya dari `tasks_done_percent` dengan semua task Ditolak juga memakai tampilan kosong; label pemicu mengikuti istilah produksi yang sudah ada; induk tampil di breadcrumb sub-task; fokus setelah Kembalikan sekarang atau Batalkan kembali ke baris berikutnya atau ke daftar. |
| G4: sisa checklist | Teks checklist di `CONTRIBUTING.md` dibersihkan; spesifikasi journey diperbarui di gerbang akhir. Hilangnya data checklist template sudah konsekuensi keputusan pemilik. |
| G5: penutup | `POST /tasks/{id}/move` menerima `If-Match` (menutup celah urungkan); pindah ke Dalam review mendapat Urungkan seperti status lain (0052), dan sejak keputusan pemilik 2026-12-19 toastnya juga membawa Tambah catatan; urungkan Arsipkan tugas selesai mengembalikan tunda yang diakhirinya; token urungkan yang sudah dipakai dijawab `422`; `ReviewTask` membawa semua PIC agar Antrean review menampilkan "+n"; angka filter memakai satu format; KPI saya tetap tanpa Cara membaca (produksi); label tampak di baris filter Beban kerja dibuang (temuan #12); `TaskFilterChips` pindah ke `shared/`; project task tetap tidak bisa diubah di produksi (tidak diminta). |
| G3: sub-task dan tenggat | Aturan "sub-task tanpa pengingat tenggat" ada di satu fungsi SQL `IMMUTABLE` (`task_in_due_scope`) yang dipakai semua query pengingat tenggat; mengganti isinya menjadi `true` membuat sub-task mendapat pengingat (dikerjakan migrasi 000074 atas keputusan pemilik 2026-12-19). Sub-task di luar filter Terlambat lewat aturan daftar hanya task induk (daftar `parent_id` menolak `overdue` dan `due`), bukan lewat fungsi ini; dicatat fixer G3 setelah temuan SEC-G3-2. Terpisah dari itu (keputusan pemilik), semua hitungan dan progres hanya task induk. |
| G3: Tanpa proyek | `GET /tasks` dan `GET /tasks/count` punya filter task tanpa project; bentuk parameternya mengikuti konvensi filter "none" yang ada, atau boolean yang tidak boleh digabung dengan `project_id` (`400`). |
| G3: jumlah | `GET /tasks/count` menerima filter yang sama dengan daftar (tanpa cursor, urutan, dan batas) dan mengembalikan `{count}` dari satu agregat di lingkup divisi, tanpa batas angka. Web mengirim satu hitungan per baris terlihat, hanya bila **Tampilkan jumlah** menyala, dengan prefix query key yang sama dengan daftar agar invalidasi dan SSE ikut memperbarui. |
| G3: aksi per baris Kotak masuk | `DELETE /me/notifications/{id}` serta tandai belum dibaca, arsip, dan kembalikan memakai identitas yang sama dengan `POST /me/notifications/read`. Arsip, baca, dan hapus berlaku untuk seluruh grup subjek; tandai belum dibaca hanya notifikasi terbaru. |
| G3: aksi massal | Aksi massal di luar satu batch berjalan sebagai job River; endpoint menjawab `202` dengan referensi job, atau `200` bila selesai langsung. Ukuran batch adalah konstanta implementasi. |
| G3: menu klik kanan | Menu klik kanan (`/inbox` dan item panel Work untuk pin) memakai komponen `context-menu` baru di atas `@base-ui/react/context-menu`, bergaya sama dengan menu dropdown, tanpa dependency baru. Item menu `/inbox` di G3: **Tandai dibaca**/**Tandai belum dibaca**, **Arsipkan** (**Kembalikan** di Diarsipkan), **Hapus**; menu ⋯ berisi item yang sama. Tanpa **Buka di tab baru**; **Tunda** dan **Berhenti ikuti & arsipkan** di G4. |
| G3: induk sub-task | Kontrak membawa `parent_task_id` di Task (dan rujukan induk ringkas di TaskDetail hanya bila detail harus menautkan balik). Tautan ke induk di detail sub-task tidak ada di ADR, jadi tidak dibangun dan menjadi pertanyaan. `Task.subtask_progress` = `{done, total}`, total tanpa Ditolak. |
| G4: model tunda | Pilihan 1 jam, 3 jam, 1 hari, 3 hari, 1 minggu, atau tanggal dan jam ≤ 366 hari; server menghitung `until` dari pilihan (aturan 22.00–06.00 → 09.00 dan zona waktu organisasi ditegakkan server) atau memvalidasi `until` pilihan sendiri (masa depan, ≤ 366 hari). Task dengan notifikasi aktif menunda notifikasinya (`notifications.snoozed_until`); tanpa notifikasi, baris `task_snoozes` sendiri menjadi pengingat mandiri. Menunda lagi mengganti `until`; notifikasi yang tiba selama ditunda ikut ditunda tanpa angka belum dibaca dan tanpa sinyal, kecuali `mentioned` langsung atau `task_assigned` untuk pemirsa yang membangunkan tunda; notifikasi review tidak. **Kembalikan sekarang**, **Batalkan penundaan** (`DELETE`), dan arsip mengakhiri tunda; membuka Detail task tidak. Baris yang kembali membawa data untuk "Penundaan selesai · n pembaruan"; bentuknya diputuskan kontrak. Urungkan 10 detik: tunda baru dihapus, ganti waktu kembali ke `until` sebelumnya, status baca dari `read_state_before`; bentuknya diputuskan kontrak. Job pembangun lewat `recurring_tick`; advisory lock per user dan task, penerima dikunci menurut `user_id` di `collab_notify`. Angka belum dibaca, aksi massal, dan pemangkas 2.000 melewati yang ditunda, kecuali **Arsipkan tugas selesai** yang ikut mengarsip dan mengakhiri tunda. Hanya task yang bisa ditunda; task harus terbaca dan di divisi lingkup (`404`). |
| G4: tab Ditunda | Dibangun di langkah 11: paling cepat kembali di atas; waktu diganti **Kembali** dengan tanggal dan jam; aksi baris **Kembalikan sekarang**, **Ubah waktu tunda**, **Batalkan penundaan** (0051); **Coba lagi** bila gagal dimuat dengan data yang sudah dimuat tetap tampil. **Tunda** di aksi hover dan menu ⋯ baris tab Kotak masuk, hanya subjek task, tidak di Diarsipkan; menu klik kanan memakai daftar 0051, yang tidak memuat **Tunda**. |
| G4: penanda tunda | Detail task dan sheet menampilkan kapan task kembali, dengan ubah waktu, kembalikan sekarang, dan batalkan (0052). Antrean Detail task: hapus checklist (13), lalu baris sub-task (G3), lalu penanda ini. |
| G4: berhenti ikuti & arsipkan | Hanya subjek task yang PIC-nya tidak termasuk pemirsa; unfollow dengan model 0043 (termasuk `muted_at`) lalu arsip; mention tetap sampai. Task dengan sub-task: hanya task ini atau beserta semua sub-tasknya. Urungkan 10 detik hanya untuk hanya task ini dan memulihkan follow persis, termasuk `muted_at`; bentuknya diputuskan kontrak. |
| G4: filter Kotak masuk | `kind`, `received`, `actor_id`, `task_status`, `task_priority` di `GET /me/notifications` untuk tab Kotak masuk dan Diarsipkan, di server ke seluruh tab, masuk hash cursor. Tombol filter dengan jumlah filter aktif dan **Hapus filter** di header. Aksi massal tidak memakai filter klien. Nilai `received` mengikuti konvensi filter rentang tanggal produksi; pilihan pelaku memakai endpoint orang yang ada di lingkup divisi bila cocok; keduanya dilaporkan kontrak. |
| G4: baris Kotak masuk | Baris G3 diterapkan: Diarsipkan diurutkan menurut waktu diarsipkan, terbaru dulu (diperiksa dan diperbaiki bila belum); **Kembalikan** hanya item yang dipilih; arsip massal mendapat urungkan 10 detik yang memulihkan tepat item yang diarsip aksi itu, termasuk perilaku untuk aksi massal lewat job River (dilaporkan kontrak). |
| G4: induk sub-task | Pasang dan lepas induk lewat menu ⋯ Detail task seperti prototipe (**Jadikan sub-tugas**, **Lepas dari induk**), memakai `PATCH` `parent_task_id`; pemilih induk memakai pola combobox cari task yang ada; induk yang diarsip ditolak server (`422`) dan tidak ditawarkan web; aksi hanya ditawarkan bila server mengizinkan (satu tingkat, divisi yang sama, bukan induk). TaskDetail membawa rujukan induk ringkas `{id, key, title}` dan detail sub-task menautkan ke induk (menjawab baris "G3: induk sub-task"). Sub-task yang diarsip tidak tampil di bagian Sub-tugas, dan `subtask_progress` konsisten dengan yang tampil. Sub-task selesai tampil seperti prototipe (judul dicoret). |
| G4: progres hanya Ditolak | Proyek atau KPI yang semua task-nya Ditolak (penyebut 0) memakai tampilan kosong progres produksi, bukan 0%; ADR 0053 sudah disesuaikan. |
| G4: hapus checklist | Langkah 13 menghapus seluruhnya: tabel (migrasi baru), endpoint, skema, field di task, kartu, review, template, impor, dan aktivitas, kode masalah, service, query, aksi dan policy authz, flag izin, komponen web, editor checklist template, ringkasan review dan kartu, pesan kode masalah di web, dan urungkan hapus item. Label audit lama tetap dikenali hanya untuk aksi lama. Peta layar, pedoman desain, dan spesifikasi journey J-S4 (kini Mengerjakan sub-tugas), J-S6, J-V2, dan J-M5 diperbarui tanpa menjalankan journeys. |
| G5: urungkan perubahan task | Toast 8 detik di setiap tempat produksi yang melakukan kelima mutasi: seret di papan, aksi cepat kartu bila ada, editor properti Detail task dan sheet, dan baris daftar bila mengubah. Mutasi kebalikan dibangun dari nilai sebelum dan sesudah dalam logika murni yang dites. `412` memakai pesan konflik dan pola toast urungkan yang sudah ada di produksi (urungkan Kotak masuk). |
| G5: Tunda di Detail task | **Tunda** di menu ⋯ Detail task dan sheet memakai hook, menu, dan dialog tunda G4, dan menjadi jalan masuk pengingat mandiri (menjawab pertanyaan WEB-G4-3). |
| G5: urungkan memulihkan tunda | Pemulihan tunda setelah urungkan aksi yang mengakhirinya dikerjakan di satu tempat saja: di server bila token urungkan membawa data tunda, selain itu web menunda ulang seperti G4. |
| G5: token urungkan | Token urungkan berupa token acak tersimpan atau token bertanda tangan server (mis. HMAC dengan rahasia server yang sudah ada); pilihannya dilaporkan. Token palsu atau diubah (status follow, user, divisi, waktu, job) ditolak dengan `422` atau kode masalah urungkan yang ada; tes memalsukan, mengubah, kedaluwarsa, lintas user, dan replay. |
| G5: baris Diarsipkan | Bila kontrak belum membawa waktu diarsipkan, API menambahnya; baris Diarsipkan menampilkannya. KPI `tasks_done_percent` yang semua task-nya Ditolak dikirim API sebagai `null`, bukan `0`, bila web tidak bisa membedakannya. |
| G5: chip filter Kotak masuk | Dibangun karena prototipe memilikinya (chip per filter aktif dengan tombol hapus, lalu **Hapus filter**). |
| G5: fokus penanda tunda | Fokus setelah **Kembalikan sekarang** atau **Batalkan penundaan** di penanda Detail task mengikuti pola produksi bila ada; bila tidak ada, menjadi pertanyaan terbuka, tidak dibuat pola baru. |
| G5: konsistensi UI | Temuan tanpa padanan produksi atau yang produksinya sudah konsisten dilaporkan dengan bukti, tanpa perubahan. Temuan padding dan lebar sekali pakai (#2, #24) memakai jarak dan lebar dialog atau halaman produksi yang sudah ada, tanpa skala jarak baru (usulan skala jarak menunggu pemilik; disetujui pemilik 2026-12-19, lihat `design/foundations.md#spacing`). |

## Catatan eksekusi keputusan pemilik pasca-G5

Dicatat 2026-12-19 setelah tiga keputusan pemilik dikerjakan (workflow
`wfr_22d619e7-f66a-4b05-9b31-e1d9a1211227`, belum di-commit).

- **Migrasi**: `000074_subtask_due_reminders` mengganti isi `task_in_due_scope` menjadi `true`; down
  mengembalikan `p_parent_task_id IS NULL`. `IMMUTABLE`, `PARALLEL SAFE`, dan hak `EXECUTE` dari 000065
  tetap. Up, down 1, up lulus di DB scratch baru (dihapus setelahnya).
- **Tambah catatan**: setelah pindah ke Dalam review (papan dan kontrol status), toast 8 detik membawa
  **Urungkan** dan **Tambah catatan**. `board-note-dialog.tsx` sama persis dengan HEAD (`updateReviewNotes`
  dengan Idempotency-Key). Permintaan dialog disimpan di `review-note-store.ts` dan dialog dirender
  `review-note-host.tsx` di samping `Toaster`, sehingga tetap terbuka setelah sheet atau halaman ditutup.
  Toast dengan dua aksi menaruh tombol tutup di baris pertama dan kedua aksi di baris kedua; toast satu
  aksi tidak berubah.
- **Pengingat sub-task**: sub-task terbuka bertenggat mendapat `due_today`/`due_tomorrow` untuk tiap PIC
  dan ikut `overdue_count` Ringkasan tim (tim dan manager). Daftar, hitungan, `task_counts_*`, Terlambat,
  dan Beban kerja tetap hanya task induk; daftar `parent_id` tetap menolak `overdue` dan `due`.
- **Tempat pembalikan hitungan Terlambat (belum dikerjakan)**: `DashboardOverdueTasks` dan cabang
  terbuka/terlambat `DashboardWorkload` di `db/queries/dashboard.sql`; predikat baru di migrasi baru
  (`task_is_open(status) AND task_in_due_scope(parent_task_id)` atau `task_counts_overdue`), bukan
  `task_counts_open`, yang juga dipakai `has_open_tasks` di `projects.sql`; aturan `parent_task_id IS NULL`
  di `task_filters.sql`, `tasks.sql`, `task_board.sql`; `internal/tasks/count.go` dan `list.go`; penolakan
  `parent_id` di `handlers/tasks.go`; tes `TestNoListShowsSubtasks` dan `TestSubtasksGetDueReminders`.
- **Skala jarak**: dicatat di `design/foundations.md#spacing` dan diterapkan ke produksi: jarak bagian
  halaman 24 (`gap-6`, tanpa margin negatif), kartu daftar `p-3` dengan `gap-2`, kartu isi `gap-3`, inset
  teks tabel berbingkai 16 (`framedTableClass`), jarak field form 20 (`gap-5`), toolbar ke isi 16. Bingkai
  pengaturan dan kolom papan tetap sebagai pengecualian.
- **Bundle**: chunk entry 489,30 kB mentah / 160,40 kB gzip (sebelumnya 489,09 / 160,31). Chunk baru
  `board-note-dialog` (2,30 kB), `review-note-host`, `review-note-store`, dan `framed-table`. Satu warning
  lama (`use no memo` di `react-compiler-runtime`).
- **Katalog**: empat msgid kembali dari HEAD dengan terjemahan HEAD ("Add note", "Note added", "Save note",
  "Note for the reviewer of “{taskTitle}”"); tidak ada msgid yang dihapus.
- **Penyimpangan**: angka Ringkasan tim kini memuat sub-task terlambat, sedangkan daftar Tugas terlambat
  yang dibukanya tetap hanya task induk (dicatat di ADR 0055). Tinggi skeleton kartu yang paddingnya
  berubah adalah perkiraan, belum diukur di browser. Tidak ada pemeriksaan browser atau journeys.
- **Pertanyaan terbuka**: hitungan dan filter Terlambat untuk sub-task; apakah angka Ringkasan tim harus
  tetap hanya task induk; padding atas shell ponsel (`shell-frame.tsx` `pt-2`, bukan 24); jarak kontrol di
  toolbar filter berlabel (`gap-3` atau `gap-2`); jarak field di `template-task-row` (20 atau 12).

## Catatan eksekusi G5 penutup

Dicatat 2026-12-18 setelah G5 penutup selesai (workflow `wfr_84d906fc-b9d9-411f-a1d2-66193ef28e8e`, belum di-commit).

- **Migrasi**: `000073_notification_undo_snoozes` (tunda yang diakhiri **Arsipkan tugas selesai**, terikat ke token
  urungkan, RLS tenant ENABLE+FORCE, terhapus bersama token). Up, down 1, up lulus di DB scratch baru.
- **Kontrak**: `POST /tasks/{id}/move` menerima `If-Match` opsional; basi → `412 version_mismatch` tanpa perubahan,
  tanpa header tidak dicek versi. Token urungkan yang sudah dipakai dijawab `422 undo_expired` (sebelumnya `204`).
  Urungkan **Arsipkan tugas selesai** memulihkan tunda di server, juga lewat job; urungkan berhenti ikuti tetap
  ditunda ulang oleh web. `ReviewTask.assignees` wajib (semua PIC, utama dulu); `assignee` tetap. oasdiff
  terhadap kontrak G5: 0 breaking, 5 info.
- **Bundle**: chunk entry 489,09 kB mentah / 160,31 kB gzip (G5 489,10 / 160,31). Chunk baru `filter-chips`;
  `board-note-dialog` dan `filter-fields` tidak lagi menjadi chunk sendiri (`task-filter-bar` +3,12 kB).
  Satu warning lama (`use no memo` di `react-compiler-runtime`).
- **Urungkan pindah**: urungkan pindah mengirim `If-Match` dari respons pindah; GET lalu bandingkan dihapus.
  Pindah ke Dalam review (papan dan kontrol status) mendapat **Urungkan** yang menggantikan "Tambah catatan";
  dialog catatan papan dihapus (dikembalikan atas keputusan pemilik 2026-12-19, lihat catatan pasca-G5).
  Catatan untuk reviewer tetap ada di dialog **Ajukan review** Detail task.
- **Lainnya**: jumlah filter aktif tampil sebagai badge di semua tombol Filter (bersama, user, log audit);
  label baris filter Beban kerja disembunyikan lewat `FilterLabels`; `TaskFilterChips` menjadi
  `shared/data-table/filter-chips.tsx` (`FilterChips`); sel PIC Antrean review memakai `PicCell` ("+n").
- **Penyimpangan**: catatan review yang sudah diajukan tidak bisa lagi ditambah atau diubah di web;
  `updateReviewNotes` tetap ada di API tanpa pemanggil web (dipakai lagi sejak pasca-G5). Indeks git sempat di-reset ke HEAD oleh fixer
  (isi working tree utuh).
- **Pertanyaan terbuka**: editor catatan untuk review yang sedang menunggu (dijawab pemilik 2026-12-19:
  **Tambah catatan** di toast); nama aksesibel "+n" di Antrean
  review menyebut semua nama PIC, bukan jumlah.

## Catatan eksekusi G5

Dicatat 2026-12-18 setelah G5 selesai (workflow `wfr_3a81d798-dafd-44aa-a464-7ab82e75e2d6`, belum di-commit).

- **Migrasi**: `000072_notification_undo_tokens` (token urungkan acak yang disimpan sebagai hash SHA-256, sekali
  pakai, RLS tenant). Tidak direncanakan; dibutuhkan karena `PALEMO_SECRET_KEYS` opsional sehingga HMAC tidak bisa
  diandalkan, dan token tersimpan sekaligus menolak replay.
- **Kontrak**: `undo_token` tepat 43 karakter base64url (`^[A-Za-z0-9_-]{43}$`), sekali pakai; token yang tidak
  diterbitkan untuk pemanggil dan divisi itu dijawab `422 invalid_format` (sebelumnya `204`), kedaluwarsa `422
  undo_expired`, ulang setelah berhasil `204` tanpa perubahan. "Dengan semua sub-tugas" melewati sub-tugas yang
  diarsipkan, dan batas 1000 hanya menghitung yang belum diarsipkan. Teks `KpiActualSource` diperbaiki: `actual`
  null bila semua task Ditolak. Retensi notifikasi melewati yang sedang ditunda dan menghitung umur dari
  `received_at`, sehingga notifikasi yang bangun dari tunda tidak langsung terhapus. `openapi-breaking` menandai
  pengetatan `undo_token`; ini sengaja.
- **Bundle**: chunk entry 489,10 kB mentah / 160,31 kB gzip (G4 503,74 / 163,91); warning > 500 kB hilang. Endpoint
  `/me` pindah ke chunk `me` (8,38 kB) karena shell memakai `src/api/me-unread-count.ts`, dan skema pencarian
  Kotak masuk tidak lagi menarik enum hasil generate.
- **Urungkan perubahan task**: tidak ada urungkan untuk pindah ke review (tetap toast "Tambah catatan") dan
  keputusan review. Konflik urungkan pindah dicek di klien (GET lalu bandingkan `version`) karena `POST
  /tasks/{id}/move` tidak menerima `If-Match`, sehingga perubahan di antara GET dan POST masih bisa tertimpa
  (pengecualian yang diketahui). Ganti proyek belum punya UI produksi; helper urungkan sudah mendukungnya.
- **Pertanyaan terbuka**: `If-Match` pada `move`; urungkan pindah ke review; tunda yang diakhiri **Arsipkan tugas
  selesai** tidak dipulihkan oleh urungkan massal; antrean review hanya menampilkan PIC utama karena
  `ReviewTask` hanya punya `assignee`; satu format jumlah di tombol Filter; **Cara membaca** di KPI saya; label
  baris Beban kerja; `TaskFilterChips` dipakai dua fitur.

## Catatan eksekusi G4

Dicatat 2026-12-17 setelah G4 selesai (workflow `wfr_e98f2e08-ce66-4272-b948-6cddc337e683`, belum di-commit).

- **Migrasi**: `000069_task_snoozes` (langkah 11), `000070_drop_task_checklist` (langkah 13), dan
  `000071_notification_archived_order` (index sebagian untuk urutan Diarsipkan dan urungkan arsip; nama berbeda
  dari rencana `000071_notification_filters` karena filter tidak butuh index).
- **Kontrak**: `SnoozeInput` memakai `preset` atau `until`; urungkan tunda baru lewat `DELETE /me/snoozes/{task_id}?undo=true`,
  ganti waktu lewat `PUT` ke `previous_until`; urungkan arsip massal dan berhenti ikuti lewat `undo_token` ke
  `POST /me/notifications/undo` (berlaku 60 detik); pengingat mandiri yang kembali menjadi notifikasi `snooze_reminder`;
  `received` = `today`, `last_7_days`, `last_30_days`; pilihan pelaku dari `GET /people?purpose=reviewer`.
- **Arsipkan tugas selesai** mengakhiri tunda per batch 500 sebelum transaksi arsip, sehingga tidak satu langkah atomik.

## Catatan eksekusi P0

Dicatat 2026-12-17 setelah P0 selesai (workflow `wfr_dc0ee663-3244-474f-b7a2-97181d5e80e2`, belum di-commit).

- **Migrasi**: satu file, `000059_division_members`. Selain skema di P0.1, migrasi memindahkan data lama
  (`division_supervisors` menjadi `supervisor`, keanggotaan tim menjadi `staff`, `role` admin/manager menjadi
  `tenant_role`) agar `migrate up` jalan di DB dev dan template journey yang sudah berisi data.
  `team_members.division_id` ditambah untuk FK komposit ke `division_members`. Sumber reviewer
  `division_supervisors` diganti nama `supervisors`. Index `tasks (tenant_id, division_id, board_rank, id)`
  ditambah karena papan satu divisi memindai seluruh task tenant pada generic plan. Belum ada DB bersama yang
  menerapkan 000059 (`palemo_v2` di 58).
- **Lingkup operasi**: `Policy.Scope` (divisi, tenant, lintas divisi) wajib di setiap policy. `authz.Require` untuk
  aksi divisi memasang lingkup lewat `DivisionScope`; daftar memakai `division_id` wajib di query
  (`ResDivisionQuery`). Operasi divisi yang sukses tanpa lingkup dijawab `500`.
- **Kontrak**: `GET /me` membawa `tenant_role`, `memberships`, `active_division_id`; `PATCH /me` mengubah
  `active_division_id`. Endpoint anggota divisi baru; `PUT /divisions/{id}/supervisors` dihapus. Daftar
  "dibagikan ke saya" ada di `GET /me/shared-knowledge`. `pending_reviews_count` hanya menghitung divisi aktif.
- **Divisi aktif**: nilai tersimpan dipakai untuk semua user bila masih terbaca, tidak diarsip, dan tidak dihapus;
  bila tidak, anggota mendapat divisi keanggotaan pertama menurut nama, manager dan admin bukan anggota mendapat
  divisi pertama tenant menurut nama.
- **Rute reviewer**: PIC manager atau admin ke `admins`; PIC supervisor di divisi task ke `managers`; selain itu
  ke `supervisors` divisi, lalu `managers`, lalu `admins`.
- **Penanda saran Ecopa** tidak dibangun (keputusan pemilik). **Template project** saat itu tetap berlaku untuk
  seluruh organisasi, lalu dihapus oleh [0058](../decisions/0058-dua-belas-pemangkasan-fitur.md).

Pertanyaan terbuka dari eksekusi P0:

- Kotak masuk belum disaring per divisi aktif; butuh `division_id` di `/me/notifications` (Langkah 2).
- Daftar lintas divisi tertutup di 0049 tidak memuat notifikasi, knowledge terakhir dibuka, time entry, dan
  `GET /project-types`; P0 menggolongkannya lingkup tenant (data milik user sendiri).
- Job `collab_manager_digest` (digest organisasi untuk manager) membaca semua divisi; perlu dicatat sebagai job
  tingkat tenant atau dipecah per divisi.
- Allowlist tab ruang kerja masih menerima `role=supervisor|staff` di `/_app/users`.
