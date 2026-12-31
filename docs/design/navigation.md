# Navigasi dan arsitektur informasi

Bagian ini menetapkan **tempat** setiap halaman, navigasi, tab, dan pengaturan. Bentuk komponennya
mengikuti [Form dan field](forms.md#form-dan-field), [Tabel data](data-tables.md#tabel-data), dan
[Halaman detail](detail-pages.md#halaman-detail).

## Halaman awal per role

| Role | Halaman awal | Alasan |
|---|---|---|
| staff | **Tugas** (`/tasks`) | Task tim di **Semua tugas**; **Ditugaskan ke saya** menyaring task milik sendiri. |
| supervisor | **Tugas** (`/tasks`) | Pekerjaan hari ini. Review dan isian KPI yang menunggu tampil sebagai angka di navigasi ([0069](../decisions/0069-halaman-awal-tanpa-dashboard.md)). |
| manager | **Kinerja** semua divisi | Capaian dan risiko lintas divisi. |
| admin | **Organisasi** | Struktur organisasi dan user. |

Supervisor dan manager juga bisa menjadi PIC task dan PIC KPI, jadi **Tugas** dan **KPI saya**
(`/my-kpis`) ada di navigasi semua role, termasuk admin yang menjadi anggota divisi aktif. Lihat
[0040](../decisions/0040-halaman-tugas-papan-tim.md).

## Shell dan navigasi utama

Shell terdiri atas satu bilah samping dan bidang halaman membulat di sampingnya
([0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)). Bilah samping memakai `Sidebar` shadcn
(`variant="inset"`, `collapsible="icon"`) di `src/app/shell/app-sidebar.tsx`. Isinya sama di semua halaman.

| Lebar | Bilah samping |
|---|---|
| Ponsel, di bawah 768 px | Terbuka dari kiri di atas halaman lewat **Buka navigasi** di kiri bar halaman. Tertutup saat halaman berpindah, dan fokus pindah ke judul halaman. Esc mengembalikan fokus ke tombolnya. |
| Tablet, 768–1023 px | Berupa ikon pada awalnya. Bisa dibuka lewat tombolnya. |
| Desktop, mulai 1024 px | Terbuka pada awalnya. Bisa diciutkan menjadi ikon. |

- **Ctrl+B** / **⌘B** membuka atau menciutkan bilah samping, kecuali saat mengetik dan di editor dokumen.
- Pilihan diingat per perangkat, terpisah untuk desktop (`palemo-sidebar`) dan tablet
  (`palemo-tablet-panel`).
- Saat diciutkan, submenu terbuka sebagai menu di samping ikonnya, dan angka menjadi titik.

Urutan isinya, dari atas:

1. **Divisi aktif**: ubin prefix dan nama divisi. User dengan lebih dari satu divisi memilih divisi di sini.
   Di sampingnya tombol untuk menciutkan bilah samping.
2. **Cari** ([Pencarian](#pencarian)).
3. **Menu** menurut role.
4. **Disematkan**: pin pribadi di divisi aktif. Tidak tampil bila kosong.
5. **Proyek**: proyek divisi aktif dengan cincin progres. Judulnya membuka semua proyek. Urutannya bisa
   diubah dengan menyeret, dan diingat per perangkat.
6. **Menu akun** dan **lonceng** ([Notifikasi](screen-patterns.md#notifikasi)). Timer di atasnya
   [disembunyikan sementara](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara).

### Menu per role

Daftarnya ada di `src/app/shell/shell-model.ts`.

| Role | Menu, berurutan |
|---|---|
| Staff | **Tugas**, **KPI saya**, **Pengetahuan**, **Divisi saya** |
| Supervisor | **Tugas**, **Antrean review**, **KPI saya**, **Divisi saya**, **Kinerja**, **Beban kerja**, **Pengetahuan** |
| Manager | **Organisasi**, **Antrean review**, **Tugas**, **KPI saya**, **Pengetahuan** |
| Admin anggota divisi aktif | **Organisasi**, **Antrean review**, **Tugas**, **KPI saya**, **Pengetahuan** |
| Admin bukan anggota divisi aktif | **Organisasi**, **Antrean review**, **Pengetahuan** |
| Tanpa divisi | **Pengetahuan** |

- Staff yang berhak memutuskan review juga mendapat **Antrean review**.
- Submenu **Tugas**: **Semua tugas**, **Ditugaskan ke saya**, **Diikuti**.
- Submenu **Organisasi** admin: **Divisi**, **Pengaturan**, **Pengguna**, **Log audit**, **Kinerja**,
  **Beban kerja**, dan **Integrasi Ecopa** bila admin juga admin platform. Submenu manager: **Divisi**,
  **Kinerja**, **Beban kerja**.
- Nama menu membuka halaman dan submenunya. Panah di sampingnya hanya membuka atau menutup submenu.
- **Organisasi** membuka halaman pertama role itu: admin ke **Organisasi**, manager ke **Kinerja**.
- Admin platform yang bukan admin organisasi mendapat grup **Instalasi** berisi **Integrasi Ecopa**.
- User tanpa divisi melihat layar "belum punya divisi"
  ([0049](../decisions/0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)).

Item yang izinnya tidak dimiliki user (`/me.permissions`) disembunyikan. Menyembunyikan item hanya
tampilan; API tetap memeriksa izin.

### Divisi aktif

- Divisi aktif disimpan di server (`GET /me`, `PATCH /me`) dan sama di semua perangkat. Divisi bawaan untuk
  manager dan admin yang bukan anggota divisi adalah divisi terakhir yang dipakai, lalu divisi pertama
  menurut nama.
- Mengganti divisi tetap di halaman yang sama bila halaman itu ada di divisi baru. Bagian URL yang terikat
  divisi lama (mis. PIC, project, dan item terpilih) dibuang.
- Pemilih divisi mendapat titik bila divisi lain milik user punya notifikasi yang belum dibaca. Divisi itu
  juga ditandai di daftarnya. Titik yang sama muncul bila ada review di divisi lain yang menunggu keputusan user.
  Nama aksesibelnya membedakan notifikasi dan review. Datanya `other_division_ids` dan `review_division_ids` di
  `GET /me/notifications/unread-count`, satu request untuk semua divisi.

### Pencarian

- **Cari** membuka dialog pencarian. Pintasannya **Ctrl+K** / **⌘K**, kecuali di editor dokumen yang
  memakainya untuk tautan.
- Hasilnya task, project, KPI, orang, dokumen, dan halaman aplikasi, paling banyak 5 per jenis
  (`GET /search`). Pencarian mulai dari 2 karakter.
- Hasil hanya berisi yang boleh dibaca user. Sub-tugas dan isi divisi yang diarsipkan tidak ikut.
- KPI dan orang terbuka di sheet kanan di atas halaman yang sedang dibuka (`?peek=`, `?member=`). Menutupnya
  kembali ke halaman itu. KPI yang dibuka dari sheet orang kembali ke sheet orang saat ditutup.

### Akun, bahasa, dan tema

Menu akun (`src/app/shell/account-menu.tsx`) berisi nama, email, dan role; grup **Terakhir dibuka**;
**Pengaturan saya**; **Keluar**; dan **Keluar dari semua perangkat** dengan konfirmasi
([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)).

Bahasa dan tema hanya diatur di **Pengaturan saya** (`/settings`, `PATCH /me`). Halaman masuk punya menu
bahasa dan tema sendiri; halaman onboarding tidak.

### Aturan untuk semua lebar

- Tautan **Lewati ke konten** adalah elemen fokus pertama.
- Saat pindah route, fokus berpindah ke `<h1>` halaman (`tabIndex={-1}`, lewat
  `useFocusHeadingOnNavigate`) dan judul dokumen diperbarui. — Aturan proyek
- Tepat satu item navigasi aktif, ditandai `aria-current="page"` dan bukan warna saja (WCAG 1.4.1).
  Detail task selalu mengaktifkan **Tugas**, juga saat dibuka dari Antrean review.
- Badge **Antrean review** berupa angka dari `/me.pending_reviews_count`. Nama aksesibel tautan
  menyebut angka sekali: "Antrean review, 3 menunggu". Di atas 99 angkanya `99+`.
- Badge **KPI saya** adalah jumlah baris [**Perlu diisi**](screen-patterns.md#kpi-saya), dari
  `GET /me/kpis/actuals-to-fill-count`. Badge tampil untuk semua orang yang punya item **KPI saya**
  ([0069](../decisions/0069-halaman-awal-tanpa-dashboard.md)).
- Tombol **Buka navigasi** di ponsel mendapat titik bila ada notifikasi divisi aktif yang belum dibaca,
  review, atau isian KPI yang menunggu. Titik tanpa angka. Nama tombolnya menjadi "Buka navigasi, ada yang
  menunggu".
- Angka dan titik diperbarui langsung lewat SSE dan hilang saat hal terakhir selesai. Titik tidak
  menggeser elemen lain.

### Bidang gulir dan ukuran shell

Yang bergulir adalah `<main id="main">`, bukan jendela browser. Kode yang membaca atau mengubah posisi
gulir memakai `pageScroller()` (`src/app/shell/page-scroller.ts`). Ukuran shell disimpan sebagai variabel CSS,
dan elemen lain memakai variabel itu alih-alih angka sendiri:

- `--page-h` adalah tinggi bidang halaman. Pakai ini, bukan `100vh` atau `100dvh`.
- `--page-head-h` adalah tinggi bar dan tab halaman, untuk elemen sticky di bawahnya.
- `--shell-bottom-h` di bawah 48rem = `env(safe-area-inset-bottom)`. Mulai 48rem nilainya 0. Footer
  sticky dan toast memakainya sebagai jarak bawah.
- `--sticky-footer-h` ikut dihitung dalam `scroll-padding-block-end`, sehingga field yang difokus
  dengan keyboard tidak tertutup footer sticky.

## Daftar dan bidang baca

Halaman berisi item yang dibaca berurutan memakai `ListReader` (`src/shared/list-reader`): daftar di kiri,
isi item terpilih di kanan ([0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)).

| Halaman | Item | Item pertama terbuka sendiri di desktop |
|---|---|---|
| **Notifikasi** | Notifikasi | Tidak, karena membuka berarti menandai dibaca |
| **KPI saya**, KPI satu objective | KPI | Ya |
| **Divisi** › **Objective** | Misi dan objective | Ya |
| **Pengetahuan** | Dokumen | Ya |

- **Lakukan**:
  - Dua kolom bila wadahnya minimal 44rem. Lebih sempit: daftar atau isi, bergantian, dengan tombol kembali
    yang menyebut asalnya.
  - Item terpilih ada di URL. Muat ulang dan tautan yang dibagikan membuka item yang sama.
  - **J**, **K**, dan panah memindahkan pilihan, **Enter** masuk ke isi, dan **Esc** kembali ke daftar.
  - Posisi gulir daftar tetap saat pilihan berganti dan saat kembali.
- **Jangan**: task di bidang baca. Task selalu dibuka di halamannya sendiri, dan **Antrean review** serta
  daftar task tetap selebar halaman.
- **Cek**: pilih item ketiga, muat ulang, lalu tekan **J**. Item keempat terbuka dan daftar tidak melompat.
  Di 360 px, buka item lalu kembali: baris yang sama terlihat.
- **Sumber**: [M3 list-detail](https://m3.material.io/foundations/layout/canonical-layouts/list-detail).
- **Status**: V

## Aksi tanpa efek samping

- **Lakukan**: aksi hanya mengerjakan yang diminta. Tampilan, divisi, filter, pilihan, dan posisi gulir tetap.
  Setelah membuat task atau objective, tawarkan membukanya lewat toast.
- **Jangan**: pindah halaman setelah membuat atau mengurungkan sesuatu; menghapus filter setelah menyimpan.
- **Pengecualian**: setelah keputusan dari **Antrean review**, review berikutnya terbuka
  ([Antrean review dan keputusan](screen-patterns.md#antrean-review-dan-keputusan)).
- **Cek**: pasang filter dan gulir ke tengah, lalu buat, pindahkan, dan urungkan satu task. Halaman, filter, dan
  posisi gulir sama.
- **Sumber**: [0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md).
- **Status**: Aturan proyek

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
- **Tidak termasuk**: dokumen knowledge, **Notifikasi**, dan **Pengaturan saya**.

Format penyimpanannya ada di
[Kontrak dengan API](../reference/web-client-and-build.md#kontrak-dengan-api).

## Kedalaman dan lebar navigasi

### Navigasi utama berisi area, bukan record atau aksi

- **Lakukan**: item menu adalah area tingkat atas (Tugas, KPI saya, Pengetahuan). Record hanya ada di
  kelompok **Disematkan** dan **Proyek**.
- **Jangan**: item menu ke satu record ("Project Q3") atau ke satu aksi ("Buat task").
- **Cek**: daftar item navigasi setiap role; semuanya kata benda area.
- **Sumber**: [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines),
  [Apple HIG tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars).
- **Status**: V

### Satu bilah samping di setiap lebar

- **Lakukan**: bilah samping yang sama di desktop, tablet, dan ponsel. Urutan item sama di semua halaman, dan
  tepat satu item aktif.
- **Jangan**: bottom nav, panel navigasi kedua, atau grup "Lainnya"; urutan item yang berubah per halaman.
- **Cek**: di 360 px, **Buka navigasi** membuka bilah samping dengan focus trap dan Esc. Pindah ke tiga
  halaman: urutan item sama, dan satu item ber-`aria-current="page"`.
- **Sumber**: [0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md).
- **Status**: Aturan proyek

### Lebar navigasi terbatas

- **Lakukan**: menu per role berisi paling banyak 7 item tingkat atas. Halaman turunannya ada di submenu.
- **Jangan**: navigasi yang memuat semua halaman sebagai item datar.
- **Cek**: hitung item navigasi untuk setiap role.
- **Sumber**: [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines),
  [NN/g mobile navigation patterns](https://www.nngroup.com/articles/mobile-navigation-patterns/),
  [Microsoft NavigationView](https://learn.microsoft.com/en-us/windows/apps/design/controls/navigationview),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

### Sidebar dua level dan breadcrumb di level ketiga

- **Lakukan**: menu paling banyak dua level: item dan submenunya. Mulai 768 px, bar halaman menampilkan
  breadcrumb dari beranda sampai judul halaman. Di ponsel, bar menampilkan satu tautan kembali ke halaman
  induk.
- **Jangan**: submenu di dalam submenu; halaman level ketiga tanpa jalan ke induknya.
- **Cek**: buka semua submenu. Buka satu halaman level ketiga (mis. Project › nama project ›
  task): breadcrumb ada dan setiap halaman induk bisa dipilih.
- **Sumber**: [Apple HIG sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

### Kedalaman paling banyak tiga level

- **Lakukan**: hierarki paling dalam tiga level: area › objek › sub-objek (mis. Project › nama
  project › task). Level ketiga menampilkan breadcrumb.
- **Jangan**: level keempat; objek yang hanya bisa dicapai lewat objek lain padahal bisa dicapai
  langsung dari areanya.
- **Cek**: breadcrumb di setiap halaman paling banyak tiga segmen, tanpa ikon beranda dan **Organisasi**.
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
  breadcrumb mulai 768 px, panah kembali dengan nama halaman induk untuk pembaca layar di ponsel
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
  Konfigurasi / Sinkronisasi akun, atau Divisi › Objective / KPI /
  Anggota, berbagi `<h1>` objek. Nama unik setiap halaman ada di link aktif navigasi halaman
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
