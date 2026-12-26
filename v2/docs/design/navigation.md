# Navigasi dan arsitektur informasi

Bagian ini menetapkan **tempat** setiap halaman, navigasi, tab, dan pengaturan. Bentuk komponennya
mengikuti [Form dan field](forms.md#form-dan-field), [Tabel data](data-tables.md#tabel-data), dan
[Halaman detail](detail-pages.md#halaman-detail).

## Halaman awal per role

| Role | Halaman awal | Alasan |
|---|---|---|
| staff | **Tugas** (`/tasks`) | Papan task tim; **Ditugaskan ke saya** menyaring task milik sendiri. |
| supervisor | **Tugas** (`/tasks`) | Pekerjaan hari ini. Review dan isian KPI yang menunggu tampil sebagai angka di navigasi ([0069](../decisions/0069-halaman-awal-tanpa-dashboard.md)). |
| manager | **Kinerja** semua divisi | Capaian dan risiko lintas divisi. |
| admin | **Organisasi** | Struktur organisasi dan user. |

Supervisor dan manager juga bisa menjadi PIC task dan PIC KPI, jadi **Tugas** dan **KPI saya**
(`/my-kpis`) ada di navigasi semua role, termasuk admin yang menjadi anggota divisi aktif. Di rail,
**KPI saya** ada di bawah **Tugas**; bagi supervisor, **Antrean review** di antara keduanya. Lihat [0040](../decisions/0040-halaman-tugas-papan-tim.md).

## Shell dan navigasi utama

Shell terdiri atas rail ikon di kiri dan panel di sampingnya ([0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md)):

| Lebar | Navigasi |
|---|---|
| Ponsel, di bawah 768 px | Tanpa header, top bar, dan bottom nav. Tombol **Buka navigasi** di kiri header halaman, di setiap halaman, membuka laci dari kiri. Laci berisi rail dan panel ruang yang sedang dibuka: panel Organisasi di ruang Organisasi, panel Work di setiap halaman lain bila user punya Work di divisi aktif, termasuk halaman yang di desktop tidak punya panel, dan rail saja bila tidak. Laci tertutup saat route berpindah. |
| Tablet, 768–1023 px | Tanpa top bar. Rail ikon, lalu panel. Panel bisa disembunyikan lewat tombol **Tampilkan panel**/**Sembunyikan panel** di kiri header halaman, yang hanya ada di halaman yang punya panel; rail tetap tampil. Panel awalnya tertutup, dan state buka atau tutup diingat per perangkat. |
| Desktop, mulai 1024 px | Rail ikon, lalu panel yang selalu tampil di halaman yang punya panel. |

Lebar, isi laci, dan letak tombol panel di tabel ini dari prototipe yang disetujui pemilik
([0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md)).

Rail berisi pemilih divisi, ruang utama, dan menu akun di paling bawah. Timer di atas menu akun
[disembunyikan sementara](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara). Item rail dikelompokkan menjadi grup utama, grup **Lainnya**, dan grup
**Instalasi**, dipisah garis. Rail dan panel tidak bisa diciutkan di desktop, dan tidak ada pintasan
**Mod+B** (dari prototipe yang disetujui pemilik). Rail dan panel dibuat sendiri di `src/app/shell`,
bukan komponen `Sidebar` shadcn. Daftar item per role ada di `src/app/shell/shell-model.ts`.

Menu akun, dari produksi (`src/app/shell/user-menu.tsx`): nama, email, dan role; grup **Terakhir
dibuka**; **Pengaturan saya**; **Keluar**; dan **Keluar dari semua perangkat** dengan
konfirmasi ([0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md),
[0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)).

Item rail per role, dari prototipe yang disetujui pemilik. User yang punya Work di divisi aktif tidak
melihat **Proyek** di rail, karena **Proyek** ada di panel Work. Item **Tugas** aktif di seluruh ruang
Work (**Tugas**, **Kotak masuk**, dan **Proyek**).

| Role | Grup utama | **Lainnya** |
|---|---|---|
| Staff | **Tugas**, **KPI saya**, **Pengetahuan** | **Divisi saya** |
| Supervisor | **Tugas**, **Antrean review**, **KPI saya**, **Divisi saya** | **Kinerja**, **Beban kerja**, **Pengetahuan** |
| Manager | Organisasi, **Antrean review**, **Tugas**, **KPI saya** | **Pengetahuan** |
| Admin anggota divisi aktif | Organisasi, **Antrean review**, **Tugas**, **KPI saya** | **Pengetahuan** |
| Admin bukan anggota divisi aktif | Organisasi, **Kotak masuk**, **Antrean review** | **Pengetahuan** |
| Tanpa divisi | **Pengetahuan** | — |

- Organisasi ada di urutan pertama bagi manager dan admin, karena halaman pertama mereka ada di ruang
  itu ([0076](../decisions/0076-organisasi-di-urutan-pertama.md)).
- **Kotak masuk** di rail hanya untuk admin yang bukan anggota divisi aktif, dengan badge angka belum
  dibaca. User lain membuka **Kotak masuk** lewat panel Work.
- Shell tidak punya lonceng. Notifikasi hanya dibuka lewat **Kotak masuk**.

Panel Work:

- tampil hanya di **Tugas**, **Kotak masuk**, dan **Proyek**; halaman lain memakai lebar penuh;
- milik divisi aktif: saat divisi aktif diganti, semua bagian panel memuat ulang untuk divisi itu;
- tidak tampil untuk admin yang bukan anggota divisi aktif. User tanpa divisi melihat layar "belum
  punya divisi" ([0049](../decisions/0049-divisi-sebagai-workspace-dengan-role-per-workspace.md));
- bagian dan isinya diatur di [0051](../decisions/0051-blok-work-dan-kotak-masuk.md). Bagian tidak
  punya setelan, angka per baris, atau daftar task yang bisa dibuka
  ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)).

Divisi aktif disimpan di server (`GET /me`, `PATCH /me`) dan sama di semua perangkat. Divisi bawaan
untuk manager dan admin yang bukan anggota divisi adalah divisi terakhir yang dipakai, lalu divisi
pertama menurut nama.

Ruang Organisasi:

- admin dan manager mendapat ikon tersendiri di rail untuk ruang Organisasi;
- ruang ini tidak punya pemilih divisi. Di tempat pemilih divisi, rail menampilkan ubin prefix divisi
  aktif yang membuka **Tugas** bila user punya Work di divisi itu, dan logo Palemo bila tidak;
- panel admin berisi **Divisi**, **Pengaturan**, **Pengguna**, **Log audit**; lalu **Kinerja** dan
  **Beban kerja**; lalu grup **Instalasi** berisi **Integrasi Ecopa** bila admin juga admin platform.
  Panel manager berisi **Divisi** (daftar lintas divisi); lalu **Kinerja** dan **Beban kerja**. Isi
  panel ini dari prototipe yang disetujui pemilik;
- ikon Organisasi selalu membuka halaman pertama ruang itu: admin ke **Organisasi**, manager ke
  **Kinerja**;
- halaman **Organisasi** tidak punya tab Divisi/Pengaturan, karena panel ruang ini sudah memuat
  keduanya.

Semua item navigasi area Divisi memakai ikon yang sama (`Building2Icon`) untuk setiap role. Labelnya
boleh berbeda per role.

Item yang izinnya tidak dimiliki user (`/me.permissions`) disembunyikan. Menyembunyikan item hanya
tampilan; API tetap memeriksa izin, dan pindah tempat di shell tidak mengubah hak akses halaman.
**Integrasi Ecopa** untuk admin platform ada di grup **Instalasi**: di panel ruang Organisasi bagi
admin, dan di rail bagi role lain (dari prototipe yang disetujui pemilik).

Di dalam shell, bahasa dan tema diatur hanya di **Pengaturan saya** (`/settings`,
`usePreferences().setThemeMode`, `PATCH /me`). Halaman masuk punya menu bahasa dan tema sendiri;
halaman onboarding tidak ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)).

Aturan untuk semua lebar:

- Tautan **Lewati ke konten** adalah elemen fokus pertama.
- Saat pindah route, fokus berpindah ke `<h1>` halaman (`tabIndex={-1}`, lewat
  `useFocusHeadingOnNavigate`) dan judul dokumen diperbarui. — Aturan proyek
- Tepat satu item navigasi aktif, ditandai `aria-current="page"` dan bukan warna saja (WCAG 1.4.1).
  Detail task selalu mengaktifkan **Tugas**, juga saat dibuka dari Antrean review.
- Badge **Antrean review** berupa angka dari `/me.pending_reviews_count`. Nama aksesibel tautan
  menyebut angka sekali: "Antrean review, 3 menunggu".
- Badge **KPI saya** adalah jumlah baris [**Perlu diisi**](screen-patterns.md#kpi-saya), dari
  `GET /me/kpis/actuals-to-fill-count`. Badge tampil untuk semua orang yang punya item **KPI saya**
  ([0069](../decisions/0069-halaman-awal-tanpa-dashboard.md)).
- Tombol **Buka navigasi** di ponsel mendapat titik bila ada notifikasi divisi aktif yang belum dibaca,
  review, atau isian KPI yang menunggu. Titik tanpa angka. Nama tombolnya menjadi "Buka navigasi, ada yang
  menunggu".
- Pemilih divisi mendapat titik bila divisi lain milik user punya notifikasi yang belum dibaca. Divisi itu
  juga ditandai di daftarnya. Datanya `other_division_ids` di `GET /me/notifications/unread-count`, satu
  request untuk semua divisi.
- Angka dan titik diperbarui langsung lewat SSE dan hilang saat hal terakhir selesai. Titik tidak
  menggeser elemen lain.
- Laci ponsel punya focus trap dan ditutup dengan Esc ([0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md)).

Ukuran shell disimpan sebagai variabel CSS di `src/styles/base.css`, dan elemen lain memakai variabel
itu alih-alih angka sendiri:

- `--shell-header-bar-h` (3rem) adalah tinggi baris bar halaman di atas konten, tempat tombol
  panel.
- `--shell-bottom-h` di bawah 48rem = `env(safe-area-inset-bottom)`. Mulai 48rem nilainya 0. Footer
  sticky dan toast memakai `--shell-bottom-h` sebagai jarak bawah.
- `--sticky-footer-h` ikut dihitung dalam `scroll-padding-block-end`, sehingga field yang difokus
  dengan keyboard tidak tertutup footer sticky.

## Terakhir dibuka

Menu akun memuat grup **Terakhir dibuka** agar user bisa kembali ke halaman sebelumnya tanpa mencari
ulang ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)). Implementasinya ada di
`src/app/shell/recent-pages`.

- **Isi**: paling banyak 6 halaman, yang terbaru di atas, di semua lebar layar. Halaman yang sedang
  dibuka tidak ditampilkan. Halaman saudara satu divisi dihitung satu entri.
- **Lingkup**: satu daftar per divisi aktif, tersimpan di perangkat ini dan tidak ikut ke perangkat
  lain.
- **Judul**: nama record dari cache atau endpoint detail, diambil saat menu dibuka. Selama dimuat,
  judul halaman yang tampil. Record yang tidak ada atau tidak boleh dibaca tidak ditampilkan dan
  dihapus dari daftar.
- **Izin**: halaman tanpa record yang tidak boleh dibuka user tidak dicatat dan tidak ditampilkan.
- **Membuka**: halaman tampil tanpa filter sebelumnya. Ctrl/Cmd-klik membuka tab browser baru.
- **Dihapus** saat keluar, keluar dari semua perangkat, dan sesi berakhir.
- **Tidak termasuk**: dokumen knowledge, **Kotak masuk**, dan **Pengaturan saya**.

Format penyimpanannya ada di
[Kontrak dengan API](../reference/web-client-and-build.md#kontrak-dengan-api).

## Kedalaman dan lebar navigasi

### Navigasi utama berisi area, bukan record atau aksi

- **Lakukan**: item rail dan panel adalah area tingkat atas (Tugas, Project, User).
- **Jangan**: item navigasi ke satu record ("Project Q3") atau ke satu aksi ("Buat task").
- **Cek**: daftar item navigasi setiap role; semuanya kata benda area.
- **Sumber**: [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines),
  [Apple HIG tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars).
- **Status**: V

### Rail dan panel di setiap lebar

- **Lakukan**: rail dan panel di desktop dan tablet; di ponsel, laci dari kiri berisi rail dan panel
  yang sama, dibuka lewat tombol panel di kiri bar halaman. Urutan item sama di semua halaman, dan
  tepat satu item aktif.
- **Jangan**: bottom nav, sheet **Lainnya**, atau header di ponsel; urutan item yang berubah per
  halaman.
- **Cek**: di 360 px tidak ada bottom nav, dan tombol panel membuka laci dengan focus trap dan Esc.
  Di tablet, panel bisa disembunyikan dan rail tetap tampil. Pindah ke tiga halaman: urutan item
  sama, dan satu item ber-`aria-current="page"`.
- **Sumber**: [0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md). Aturan ini mengganti "Satu navigasi utama per breakpoint".
- **Status**: Aturan proyek

### Lebar navigasi terbatas

- **Lakukan**: navigasi per role berisi paling banyak 10 item tingkat atas, dikelompokkan bila lebih
  dari 7. Di ponsel, laci adalah satu-satunya jalan ke area inti.
- **Jangan**: navigasi yang memuat semua halaman sebagai item datar.
- **Cek**: hitung item navigasi untuk setiap role.
- **Sumber**: jumlah item: [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines),
  [NN/g mobile navigation patterns](https://www.nngroup.com/articles/mobile-navigation-patterns/),
  [Microsoft NavigationView](https://learn.microsoft.com/en-us/windows/apps/design/controls/navigationview),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
  Laci di ponsel: [0050](../decisions/0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md).
- **Status**: V untuk jumlah item; Aturan proyek untuk laci di ponsel

### Sidebar dua level dan breadcrumb di level ketiga

- **Lakukan**: panel paling banyak dua level hierarki dan tidak disembunyikan secara default di
  desktop. Halaman yang lebih dalam dari dua level menampilkan breadcrumb di kiri judul
  di bar, atau tautan kembali di bawah `lg`.
- **Jangan**: grup di dalam grup di panel; halaman level ketiga tanpa breadcrumb.
- **Cek**: buka semua bagian panel. Buka satu halaman level ketiga (mis. Project › nama project ›
  task): breadcrumb ada dan setiap segmen bisa dipilih.
- **Sumber**: [Apple HIG sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

### Kedalaman paling banyak tiga level

- **Lakukan**: hierarki paling dalam tiga level: area › objek › sub-objek (mis. Project › nama
  project › task). Level ketiga menampilkan breadcrumb.
- **Jangan**: level keempat; objek yang hanya bisa dicapai lewat objek lain padahal bisa dicapai
  langsung dari areanya.
- **Cek**: breadcrumb di setiap halaman paling banyak tiga segmen.
- **Sumber**: [NN/g flat vs. deep hierarchy](https://www.nngroup.com/articles/flat-vs-deep-hierarchy/),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
  Batas tiga level adalah inferensi dari kedua sumber.
- **Status**: S

### Tautan langsung antarobjek terkait

- **Lakukan**: tautkan objek yang berhubungan secara langsung: task ↔ KPI atau project induk,
  objective ↔ KPI, review ↔ task.
- **Jangan**: memaksa user kembali ke daftar untuk membuka objek terkait.
- **Cek**: dari detail task, buka KPI atau project induknya dengan satu klik, tanpa Back.
- **Sumber**: [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

### Tautan Kembali di halaman buat dan ubah

- **Lakukan**: route `new` dan `edit` menampilkan halaman induk di kiri judul bar (`crumbs` di `PageFrame`):
  breadcrumb mulai `lg`, panah kembali dengan nama halaman induk untuk pembaca layar di bawahnya
  ([0070](../decisions/0070-satu-susunan-untuk-semua-halaman.md)).
- **Jangan**: hanya mengandalkan tombol Back browser atau tombol Batal di bawah form.
- **Cek**: buka setiap route `new` dan `edit`; tautan ke induk terlihat tanpa scroll.
- **Sumber**: [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/).
- **Status**: V

## Satu tujuan per halaman

### Satu halaman, satu pekerjaan

- **Lakukan**: setiap route punya satu tujuan dan satu `<h1>` unik yang menyebut tujuan itu. Form
  panjang dipecah per bagian atau per halaman.
- **Jangan**: dua pekerjaan berbeda dalam satu halaman (mis. daftar dan konfigurasi); dua route
  dengan `<h1>` yang sama.
- **Pengecualian**: halaman saudara satu objek (lihat
  [Halaman saudara satu objek](navigation-pages-and-settings.md#halaman-saudara-satu-objek)), mis. Integrasi Ecopa ›
  Konfigurasi / Sinkronisasi akun, atau Divisi › Objective /
  Anggota / Tim, berbagi `<h1>` objek. Nama unik setiap halaman ada di link aktif navigasi halaman
  saudara (`aria-current="page"`) dan di judul tab browser `HALAMAN – OBJEK – Palemo`. Dua halaman
  saudara tidak boleh punya judul tab yang sama.
- **Cek**: sebutkan tujuan halaman dalam satu frasa kerja ("mengelola user"). Bila butuh kata "dan"
  untuk dua hal yang tidak berhubungan, itu temuan. Bandingkan `<h1>` antarroute; untuk halaman
  saudara, bandingkan judul tab dan link aktif.
- **Sumber**: [GOV.UK structuring forms](https://www.gov.uk/service-manual/design/form-structure),
  [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/).
- **Status**: V

### Modal berisi satu tugas pendek

- **Lakukan**: dialog dan drawer hanya untuk satu tugas pendek atau konfirmasi.
- **Jangan**: tabel, daftar panjang, tab, atau langkah bernavigasi di dalam modal; modal di atas
  modal. Satu-satunya pengecualian adalah konfirmasi **Buang perubahan?** di atas form.
- **Cek**: buka setiap dialog dan drawer. Tidak ada tabel, tab, link ke halaman lain, atau dialog
  kedua yang terbuka dari dalamnya.
- **Sumber**: [Apple HIG modality](https://developer.apple.com/design/human-interface-guidelines/modality),
  [Atlassian modal dialog](https://atlassian.design/components/modal-dialog/usage).
- **Status**: V
