# 0049. Divisi sebagai workspace dengan role per workspace

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md)

Bagian yang diganti: tipe project dan template project sebagai data acuan organisasi. Keduanya
dihapus, jadi tidak ada lagi template yang berlaku untuk seluruh organisasi.

Keputusan ini mengganti sebagian [0018](0018-pengerasan-api.md) (cara visibilitas baca per divisi
ditegakkan), [0020](0020-empat-role-tetap.md) (satu role per user),
[0022](0022-supervisor-per-divisi-manager-global-review-per-task.md) (penugasan supervisor lewat
`division_supervisors`), dan [0023](0023-hak-akses-struktur-kerja.md) (hak admin yang juga anggota
divisi).

## Konteks

Isolasi antardivisi sulit dijaga. Tenant diisolasi oleh database (RLS `tenant_isolation`), tetapi
divisi hanya diisolasi oleh kode aplikasi:

- Daftar memuat semua divisi yang boleh dibaca pemirsa sekaligus, sehingga visibilitas baca per divisi
  ([0018](0018-pengerasan-api.md)) punya dua jalur. 17 query punya pasangan varian "semua divisi" dan
  `InDivisions` (misalnya `ListTasksByDue` dan `ListTasksByDueInDivisions`), dan kode Go memilih varian
  lewat `DivisionFilter.All` di 43 tempat dalam 13 file. Satu cabang yang salah membocorkan data divisi
  lain.
- Tampilan kerja mencampur task, KPI, dan notifikasi dari beberapa divisi.
- Keanggotaan divisi diturunkan dari `team_members` dan `division_supervisors`, dan role disimpan satu
  per user di `users.role`. Orang yang sama tidak bisa menjadi supervisor di satu divisi dan staff di
  divisi lain.

Pemilik produk ingin divisi bekerja seperti workspace di multica: ruang kerja sendiri, keanggotaan
sendiri, dan role per keanggotaan. Tenant tetap dibutuhkan di atasnya, karena satu organisasi Ecopa
dipetakan ke satu tenant (`api/ECOPA.md`), Admin mengelola user dan setelan untuk seluruh organisasi,
dan Manager membandingkan kinerja antardivisi.

V2 masih dev-only dan belum ada data produksi. Keputusan ini tidak menjaga kompatibilitas dengan skema,
kontrak API, atau data dev yang ada.

## Keputusan

### Tenant dan workspace

- Tenant tetap satu per organisasi Ecopa. RLS `tenant_isolation`, sesi, audit, dan setelan organisasi
  tidak berubah.
- Setiap divisi adalah workspace di dalam tenant. Objective, KPI, project, task, label, knowledge,
  dan seluruh data turunannya milik tepat satu divisi. Template project tetap berlaku untuk seluruh
  organisasi.
- Di layar, workspace tetap disebut **Divisi**. Kata "workspace" hanya dipakai di dokumen arsitektur,
  sesuai [glosarium](../design/glossary.md).

### Role

- Role tenant disimpan di `users.tenant_role`, bernilai `admin`, `manager`, atau kosong. Tidak ada role
  owner; perlindungan admin tetap seperti sekarang (`last_admin`).
  - `manager` membaca dan mengelola semua divisi tanpa keanggotaan, seperti sekarang.
  - `admin` mengelola organisasi: divisi, tim, user, keanggotaan divisi, role, retensi audit, zona
    waktu, dan integrasi Ecopa. Admin juga membaca isi kerja semua divisi tanpa keanggotaan.
  - User tanpa role tenant hanya mendapat hak lewat keanggotaan divisi.
- Role divisi disimpan di tabel baru `division_members (tenant_id, division_id, user_id, role)` dengan
  `role IN ('supervisor', 'staff')` dan kunci `(tenant_id, division_id, user_id)`. Satu user bisa menjadi
  anggota banyak divisi dengan role berbeda di masing-masing.
- `division_members` menggantikan `division_supervisors` dan keanggotaan yang diturunkan dari
  `team_members`. Tim tetap ada sebagai kelompok orang di dalam divisi, dan anggota tim wajib anggota
  divisi itu (foreign key komposit ke `division_members`).
- `admin` boleh menjadi anggota divisi. Di divisi itu, admin mendapat hak kerja role keanggotaannya
  di samping hak tenant-nya, misalnya admin yang menjadi staff boleh membuat project seperti staff
  lain. Hak tenant admin di divisi lain tetap mengikuti [0023](0023-hak-akses-struktur-kerja.md);
  larangan membuat project kini hanya berlaku di divisi tempat admin bukan anggota.
- Principal dimuat ulang dari DB di setiap request, termasuk role tenant dan daftar keanggotaan divisi
  beserta role-nya. Policy di `internal/authz` memeriksa role pada divisi milik resource, lalu role
  tenant.
- Role dan divisi dari Ecopa tetap tidak dipakai untuk otorisasi. Keanggotaan divisi dikelola di
  Palemo; lihat [Mengelola keanggotaan](#mengelola-keanggotaan).

### Satu divisi aktif per request

Palemo mengikuti cara multica mengisolasi workspace: isolasi divisi dijaga di aplikasi dengan satu
divisi per request, bukan dengan RLS. RLS tetap hanya untuk tenant.

- Setiap operasi API digolongkan di `internal/authz/policies.go` ke salah satu lingkup:
  - **divisi**: membaca atau mengubah isi kerja satu divisi;
  - **tenant**: pengelolaan organisasi (divisi, tim, user, keanggotaan, setelan);
  - **lintas divisi**: daftar tertutup yang disebut di
    [Yang menyeberang divisi](#yang-menyeberang-divisi).
- Operasi lingkup divisi selalu menyasar tepat satu divisi:
  - daftar dan pembuatan menerima `division_id` wajib dari klien, yaitu divisi aktif;
  - operasi pada resource (`/tasks/{id}`, `/kpis/{id}`, …) mengambil divisi dari resource itu, bukan
    dari klien.
- Server menyelesaikan lingkup divisi sekali per request dengan `authz.DivisionScope`: pemirsa harus
  anggota divisi itu, `manager`, atau `admin`. Hasilnya (divisi dan role efektif) dipasang di `reqctx`
  oleh server. Divisi yang tidak boleh dibaca dijawab `404`.
- Query isi kerja divisi menerima satu `division_id` dan selalu menyaring `division_id = @division_id`.
  Varian `InDivisions`, `DivisionFilter`, dan pemilihan query lewat `DivisionFilter.All` dihapus.
- Data turunan (checklist, komentar, lampiran, time entry, check-in KPI, review) dibaca dan ditulis
  lewat induk yang sudah dimuat dalam lingkup divisi. Membuat anak memeriksa bahwa induknya berada di
  divisi lingkup request.
- Job River dan CLI yang menyentuh isi kerja divisi bekerja per divisi dan membawa `division_id`
  eksplisit.
- Operasi lingkup divisi yang sukses tanpa lingkup divisi terpasang dijawab `500`, sama seperti operasi
  tanpa `authz.Require`.

### Yang menyeberang divisi

- Satu-satunya data yang menyeberang divisi adalah **knowledge yang dibagikan** ke divisi atau tim lain
  lewat `knowledge_shares`. Daftar "dibagikan ke saya" adalah operasi lintas divisi yang memuat item
  yang dibagikan ke divisi atau tim tempat pemirsa menjadi anggota. Tulis tetap hanya di divisi
  pemilik.
- Operasi lintas divisi lain hanya:
  - dashboard dan perbandingan antardivisi untuk `manager` dan `admin`;
  - pemilih target berbagi knowledge;
  - `GET /me`.

  Menambah operasi lintas divisi butuh keputusan baru.
- Bukan isi kerja divisi, jadi berlingkup tenant: data milik pemirsa sendiri (riwayat terakhir dibuka,
  daftar time entry miliknya) dan data acuan organisasi (tipe project, template project). Notifikasi
  disaring ke divisi aktif lewat `division_id`.
- Ringkasan manager (`collab_manager_digest`) adalah job tenant, karena `manager` membaca semua divisi.
- Selain knowledge, tidak ada yang menyeberang:
  - reviewer, PIC, dan anggota objective atau project harus anggota divisi itu, `manager`, atau `admin`;
  - task tidak bisa dipindah ke divisi lain;
  - project hanya milik satu divisi.

### Mengelola keanggotaan

- `admin` menambah, mengeluarkan, dan mengubah role anggota di semua divisi. Supervisor sebuah divisi
  menambah dan mengeluarkan `staff` di divisi itu. Hanya `admin` yang mengangkat atau menurunkan
  supervisor.
- Divisi dari Ecopa (`division` dan event `user.division_changed`) tidak mengubah keanggotaan atau
  role secara otomatis. Penanda saran di layar anggota belum dibuat, karena Palemo belum menyimpan
  divisi Ecopa tiap user.
- Saat anggota dikeluarkan dari divisi, keterlibatannya di divisi itu dilepas otomatis dalam
  transaksi yang sama: ia dihapus dari PIC task, PIC KPI, reviewer task, anggota tim, dan orang di
  objective atau project divisi itu. Task yang kehilangan semua PIC menjadi tanpa PIC, dan review
  `pending` dirute ulang dengan `reroute`. Setiap pelepasan tercatat di audit.

### Aplikasi web

- Shell punya pemilih divisi aktif. Berpindah divisi hanya mengubah tampilan dan tidak mengubah hak
  akses.
- Tugas, KPI saya, dan notifikasi hanya menampilkan divisi aktif.
- Tugas dan KPI saya muncul untuk `manager` dan untuk anggota divisi aktif, termasuk `admin` yang
  menjadi anggota divisi itu. Admin yang bukan anggota tetap tanpa kedua halaman itu
  ([0040](0040-halaman-tugas-papan-tim.md),
  [0035](0035-kpi-saya-halaman-sendiri-dan-daftar-task-satu-kolom.md)).
- User tanpa keanggotaan divisi dan tanpa role tenant tetap bisa masuk dan melihat layar kosong
  "belum punya divisi" tanpa isi kerja.
- Dashboard dan perbandingan antardivisi tersedia untuk `manager` dan `admin`.

## Konsekuensi

- Kode isolasi divisi menyusut ke satu tempat (`authz.DivisionScope`), dan setiap query isi kerja hanya
  punya satu jalur. Kesalahan yang tersisa adalah query yang lupa `division_id`; tes keamanan yang
  menangkapnya.
- Isolasi divisi tetap di aplikasi, tanpa lapis kedua di database. Ini diterima karena kebocoran
  antardivisi terjadi di dalam satu organisasi dan `manager` serta `admin` memang membaca semua divisi.
  Isolasi tenant tetap dijaga RLS.
- Skema berubah: `division_members` dan `users.tenant_role` ditambah; `division_supervisors` dan
  `users.role` dihapus. Tabel turunan tidak perlu `division_id`. Data dev tidak dimigrasikan dan seed
  dibuat ulang. File migrasi yang sudah diterapkan tetap tidak diedit; perubahan masuk migrasi baru.
- Kontrak API berubah tanpa kompatibilitas: daftar dan pembuatan isi kerja mewajibkan `division_id`,
  role tenant dan keanggotaan divisi dibaca di `GET /me`, dan pengelolaan anggota pindah ke endpoint
  divisi.
- Rute reviewer di `internal/reviewroute` ([0022](0022-supervisor-per-divisi-manager-global-review-per-task.md))
  dihitung dari role divisi: reviewer yang ditetapkan, supervisor divisi, lalu `manager`, lalu
  `admin`.
- Pemilih target berbagi knowledge ([0023](0023-hak-akses-struktur-kerja.md)) tetap menampilkan divisi
  dan tim seluruh tenant, karena berbagi memang menyeberang divisi.
- Tes keamanan inti di `internal/securitytest` bertambah:
  - setiap operasi punya lingkup di `policies.go`;
  - untuk setiap operasi lingkup divisi, user dari divisi lain mendapat `404` saat membaca dan saat
    menulis, sementara `manager` dan `admin` berhasil;
  - knowledge yang dibagikan hanya terbaca oleh penerimanya.

## Alternatif yang ditolak

**RLS divisi sebagai lapis kedua.** Policy `division_isolation` yang `RESTRICTIVE` di setiap tabel
divisi diuji dengan spike pada 200 ribu task ([laporan](../log/spike-rls-divisi.md)). Bentuk yang benar
bisa secepat query sekarang, tetapi menuntut `division_id` dan FK komposit di setiap tabel turunan,
konteks divisi di setiap job dan CLI (tanpa konteks, UPDATE mengenai 0 baris tanpa error), predikat
petunjuk untuk planner, dan index khusus. Biaya itu tidak sebanding untuk batas di dalam satu
organisasi. Bila kelak divisi harus terisolasi dari `manager` atau `admin`, laporan spike menjadi titik
awal.
