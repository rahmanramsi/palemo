# 0050. Shell dengan rail, ruang Organisasi, panel Work, dan laci ponsel

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md),
[0069](0069-halaman-awal-tanpa-dashboard.md), dan [0076](0076-organisasi-di-urutan-pertama.md)

Bagian yang diganti: strip **Halaman terbuka**; grup **Tema** di menu akun; syarat tampil **Terakhir
dibuka**, yang kini selalu ada di menu akun; `GET /dashboard/durations` serta `GET /project-types`,
yang dihapus; dan timer di rail, yang [disembunyikan sementara](0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara).
Halaman pertama supervisor dan urutan menunya mengikuti [0069](0069-halaman-awal-tanpa-dashboard.md).
Urutan menu manager dan admin anggota divisi mengikuti [0076](0076-organisasi-di-urutan-pertama.md).

Keputusan ini mengganti sebagian [0035](0035-kpi-saya-halaman-sendiri-dan-daftar-task-satu-kolom.md)
(bottom nav dan sheet **Lainnya**), [0040](0040-halaman-tugas-papan-tim.md) (navigasi **Tugas**), dan
[0042](0042-notifikasi-in-app.md) (lonceng).
Keputusan ini juga mengganti aturan berikut di [Navigasi](../design/navigation.md): bentuk shell per
lebar, aturan bottom nav dan item bottom nav per role, aturan "Satu navigasi utama per breakpoint",
dan larangan menu laci atau hamburger sebagai satu-satunya jalan ke area inti di ponsel.

## Konteks

Shell sekarang punya tiga bentuk menurut lebar layar ([Navigasi](../design/navigation.md)): bottom
nav dengan sheet **Lainnya** di ponsel, icon rail di tablet, dan sidebar per role di desktop.
Pedoman navigasi melarang bottom nav bersamaan dengan drawer dan melarang menu laci sebagai
satu-satunya jalan ke area inti di ponsel.

Pemilik produk ingin ruang Work seperti multica: panel di samping halaman kerja yang memuat bagian
Work divisi aktif. Sejak [0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md), setiap
request isi kerja menyasar satu divisi aktif, dan shell punya pemilih divisi aktif. Admin dan
manager juga bekerja di tingkat organisasi (halaman admin, **Kinerja**, **Beban kerja**), yang tidak
terikat satu divisi.

Bentuk shell ini sudah dibuktikan di prototipe. Bagian panel Work (Disematkan, Kotak masuk, Tugas,
Proyek) dicatat di ADR tersendiri; ADR ini hanya mencatat kerangka shell. Pemilik meninjau dan
menyetujui layar prototipe, lalu meminta rincian shell diambil dari sana. Rincian itu ditandai "dari
prototipe yang disetujui pemilik". Isi menu akun dan batas Halaman terbuka mengikuti produksi dan
ditandai "dari produksi".

## Keputusan

### Lebar layar

Dari prototipe yang disetujui pemilik:

| Lebar | Shell |
|---|---|
| Ponsel, di bawah 768 px | Tanpa rail. Laci dari kiri. |
| Tablet, 768–1023 px | Rail, lalu panel yang bisa disembunyikan. |
| Desktop, mulai 1024 px | Rail, lalu panel yang selalu tampil di halaman yang punya panel. |

Rail dan panel tidak bisa diciutkan di desktop, dan tidak ada pintasan **Mod+B**.

### Rail dan panel Work

- Di desktop dan tablet, shell terdiri atas rail ikon di kiri, lalu panel Work. Rail berisi pemilih
  divisi, ruang utama, timer, dan menu akun.
- Dari prototipe yang disetujui pemilik:
  - bagian atas rail adalah pemilih divisi. Di ruang Organisasi, tempat itu berisi ubin prefix divisi
    aktif yang membuka **Tugas** bila user punya Work di divisi itu, dan logo Palemo bila tidak;
  - item rail dikelompokkan menjadi grup utama, grup **Lainnya**, dan grup **Instalasi**, dipisah
    garis;
  - timer dan menu akun ada di bagian bawah rail, menu akun paling bawah;
  - shell tidak punya lonceng. Notifikasi hanya dibuka lewat **Kotak masuk**;
  - **Antrean review** di rail memakai badge angka review yang menunggu di divisi aktif: semua
    review itu bagi admin dan manager, dan hanya yang ditugaskan kepadanya bagi user lain.
- Dari produksi (`web/src/app/shell/user-menu.tsx`), menu akun berisi:
  - nama, email, dan role;
  - grup **Terakhir dibuka**, paling banyak 6 halaman, hanya bila strip **Halaman terbuka** mati atau
    di ponsel;
  - grup **Tema**;
  - **Pengaturan saya**;
  - **Keluar**, dan **Keluar dari semua perangkat** dengan konfirmasi.
- Panel Work di desktop dan tablet hanya tampil di **Tugas**, **Kotak masuk**, dan **Proyek**. Halaman
  lain memakai lebar penuh.
- Panel Work milik divisi aktif. Saat divisi aktif diganti, semua bagian panel memuat ulang untuk
  divisi itu, dan data divisi lain tidak tampil.
- Admin yang bukan anggota divisi aktif tidak mendapat panel Work. User tanpa divisi melihat layar
  "belum punya divisi" ([0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)).
- Semua item navigasi area Divisi memakai ikon yang sama (`Building2Icon`) untuk setiap role. Labelnya
  boleh berbeda per role.

### Item rail per role

Dari prototipe yang disetujui pemilik. User yang punya Work di divisi aktif tidak melihat **Proyek**
di rail, karena **Proyek** ada di panel Work. Item **Tugas** aktif di seluruh ruang Work (**Tugas**,
**Kotak masuk**, dan **Proyek**).

| Role | Grup utama | **Lainnya** | Halaman pertama |
|---|---|---|---|
| Staff | **Tugas**, **KPI saya**, **Pengetahuan** | **Divisi saya** | **Tugas** |
| Supervisor | **Divisi saya**, **Antrean review**, **Tugas**, **KPI saya** | **Kinerja**, **Beban kerja**, **Pengetahuan** | **Divisi saya** |
| Manager | **Antrean review**, **Tugas**, **KPI saya**, Organisasi | **Pengetahuan** | **Kinerja** |
| Admin anggota divisi aktif | **Tugas**, **KPI saya**, Organisasi, **Antrean review** | **Pengetahuan** | **Organisasi** |
| Admin bukan anggota divisi aktif | Organisasi, **Kotak masuk**, **Antrean review** | **Pengetahuan** | **Organisasi** |
| Tanpa divisi | **Pengetahuan** | — | layar "belum punya divisi" |

- **Kotak masuk** di rail hanya untuk admin yang bukan anggota divisi aktif, dengan badge angka belum
  dibaca. User lain membuka **Kotak masuk** lewat panel Work.
- Grup **Instalasi** di rail berisi **Integrasi Ecopa** untuk admin platform yang bukan admin. Bagi
  admin, **Integrasi Ecopa** ada di panel ruang Organisasi.

### Ruang Organisasi

- Admin dan manager mendapat ikon tersendiri di rail untuk ruang Organisasi.
- Ruang Organisasi tidak punya pemilih divisi. Panelnya berisi halaman admin, **Kinerja**, dan
  **Beban kerja**.
- Isi panel, dari prototipe yang disetujui pemilik:
  - admin: **Divisi**, **Pengaturan**, **Pengguna**, **Log audit**; lalu **Kinerja** dan **Beban
    kerja**; lalu grup **Instalasi** berisi **Integrasi Ecopa** bila admin juga admin platform;
  - manager: **Divisi**; lalu **Kinerja** dan **Beban kerja**.
- Halaman pertama tetap seperti sebelumnya: admin ke **Organisasi**, manager ke **Kinerja**.
- Daftar **Divisi** lintas divisi milik manager pindah ke ruang Organisasi.
- Halaman **Organisasi** tidak lagi punya tab Divisi/Pengaturan, karena panel ruang Organisasi sudah
  memuat keduanya.

### Tablet

- Panel Work bisa disembunyikan lewat tombol panel. Rail tetap tampil.
- Panel awalnya tertutup. Setelah user membuka atau menutupnya, state itu diingat per
  perangkat (tambahan prototipe #15).
- Dari prototipe yang disetujui pemilik: tidak ada top bar. Tombol panel (**Tampilkan panel** atau
  **Sembunyikan panel**) ada di kiri header halaman, hanya di halaman yang punya panel.

### Ponsel

- Tidak ada header dan tidak ada bottom nav. Bottom nav, sheet **Lainnya**, dan top bar ponsel
  dihapus.
- Tombol panel di kiri bar halaman membuka laci dari kiri. Laci berisi rail dan panel Work yang sama
  dengan desktop.
- Dari prototipe yang disetujui pemilik:
  - tombol panel (**Buka navigasi**) ada di kiri header halaman di setiap halaman;
  - laci berisi rail dan panel ruang yang sedang dibuka: panel Organisasi di ruang Organisasi, dan
    panel Work di setiap halaman lain bila user punya Work di divisi aktif, termasuk halaman yang di
    desktop tidak punya panel. User tanpa Work melihat rail saja di luar ruang Organisasi;
  - laci tertutup saat route berpindah.

### Halaman terbuka

Dari prototipe yang disetujui pemilik: strip **Halaman terbuka** berada di atas area konten, di kanan
rail dan panel, dan tetap terlihat saat halaman di-scroll. Strip tampil mulai tablet dan tidak tampil
di ponsel. Tidak ada tombol **Halaman terbuka** terpisah.

Dari produksi: **Halaman terbuka** memuat paling banyak 8 tab (`TAB_LIMIT` di
`web/src/app/workspace-tabs/model.ts`), bukan 12 seperti prototipe.

### Divisi aktif

- Divisi aktif disimpan di server: satu kolom di user, dibaca lewat `GET /me` dan diubah lewat
  `PATCH /me`. Divisi aktif sama di semua perangkat.
- Divisi bawaan untuk manager dan admin yang bukan anggota divisi adalah divisi terakhir yang dipakai.
  Bila belum ada, divisi bawaan adalah divisi pertama menurut nama.

### Durasi proyek disembunyikan

- Item navigasi **Durasi proyek**, route web-nya, journey J-M4 dan J-W7, serta baris peta layarnya
  dihapus.
- `GET /dashboard/durations` dan query-nya tetap ada.
- Keputusan ini cukup dicatat di sini; tidak ada ADR terpisah untuk Durasi proyek.

### Hak akses

- Hak akses tiap halaman tidak berubah. Pindah tempat di shell hanya mengubah tampilan.

## Konsekuensi

- Pedoman [Navigasi](../design/navigation.md) harus ditulis ulang: tabel bentuk shell per lebar, tabel
  item bottom nav per role, aturan bottom nav, isi sheet **Lainnya**, aturan "Satu navigasi utama per
  breakpoint", dan larangan menu laci di ponsel. Di ponsel, laci menjadi satu-satunya jalan ke area
  inti.
- Dokumen desain berikut masih memuat shell lama (bottom nav, sheet **Lainnya**, sidebar 248 px,
  Mod+B, top bar) dan harus diperbarui di G1-S:
  [Daftar periksa review](../design/review-checklist.md) (baris Shell dan navigasi, ring fokus),
  [Fondasi](../design/foundations.md) (breakpoint, label bottom nav, bar timer di atas bottom nav),
  [Pola layar](../design/screen-patterns.md) (letak timer di ponsel dan di kaki sidebar, dan letak
  lonceng di [Lonceng dan Inbox](../design/screen-patterns.md#lonceng-dan-inbox)),
  [Interaksi dan gerak](../design/interaction-and-motion.md) (target 44 px untuk item bottom nav),
  dan [Navigasi halaman dan pengaturan](../design/navigation-pages-and-settings.md) (sheet
  **Lainnya**).
- [0035](0035-kpi-saya-halaman-sendiri-dan-daftar-task-satu-kolom.md) tidak lagi menentukan letak
  **KPI saya** di bottom nav atau sheet **Lainnya**, dan [0040](0040-halaman-tugas-papan-tim.md) tidak
  lagi menentukan letak item **Tugas** di navigasi.
- Lonceng dan angkanya dari [0042](0042-notifikasi-in-app.md) tidak ada di shell. Angka belum dibaca
  tampil di bagian **Kotak masuk** panel Work dan di item **Kotak masuk** rail.
- Bentuk implementasi menurut rencana
  ([Rencana implementasi](../plans/implementasi-workspace-dan-work.md), G1-S):
  - `bottom-nav`, `more-sheet`, dan `top-bar` dihapus, dan `sidebar` diganti rail dan panel di
    `web/src/app/shell` dan `web/src/app/navigation.ts`;
  - rail juga memuat timer dan menu akun; isi menu akun tetap seperti `user-menu.tsx`;
  - item disembunyikan berdasarkan `/me`; API tetap memeriksa izin;
  - panel dirender sekali di layout, dan laci serta panel tidak memuat data sampai terlihat;
  - tepat satu item aktif, fokus pindah ke `<h1>` saat pindah route, dan laci punya focus trap dan Esc.
- Pemilih divisi sementara di shell lama dari P0 pindah ke rail. Berpindah divisi tetap hanya mengubah
  tampilan ([0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)).
- Penghapusan Durasi proyek menurut rencana juga menyentuh komponen durasi di `features/dashboard` dan
  nilai `project-durations` di allowlist tab ruang kerja dan `origin`. `GET /project-types` tetap bila
  masih dipakai form proyek. Penghapusan dikerjakan setelah shell baru karena berbagi `navigation.ts`.
- Perubahan navigasi mewajibkan build produksi di akhir gelombang, dan pemeriksaan di 360 px, tablet,
  dan 1280 px.

## Alternatif yang ditolak

- **Ikon Organisasi dan ubin divisi di rail membuka halaman terakhir yang dikunjungi**: dibuang
  pemilik. Ikon Organisasi selalu ke halaman pertama ruang itu.
