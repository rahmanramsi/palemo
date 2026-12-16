# Navigasi dan arsitektur informasi

Bagian ini menetapkan **tempat** setiap halaman, navigasi, tab, dan pengaturan. Bentuk komponennya
mengikuti [Form dan field](forms.md#form-dan-field), [Tabel data](data-tables.md#tabel-data), dan
[Halaman detail](detail-pages.md#halaman-detail).

## Halaman awal per role

| Role | Halaman awal | Alasan |
|---|---|---|
| staff | **Tugas** (`/tasks`) | Papan task tim; **Ditugaskan ke saya** menyaring task milik sendiri. |
| supervisor | **Divisi saya** (`/division`) | Progres divisi. Jumlah tinjauan yang menunggu tampil sebagai badge **Antrean tinjauan** di navigasi. |
| manager | **Kinerja** semua divisi | Capaian dan risiko lintas divisi. |
| admin | **Organisasi** | Struktur organisasi dan user. |

Supervisor dan manager juga bisa menjadi PIC task dan PIC KPI, jadi **Tugas** dan **KPI saya**
(`/my-kpis`) ada di navigasi semua role kecuali admin. Di sidebar, **KPI saya** selalu tepat di
bawah **Tugas**. Lihat [0040](../decisions/0040-halaman-tugas-papan-tim.md).

## Shell dan navigasi utama

Dasar dari pedoman platform:

| Aturan | Sumber | Status |
|---|---|---|
| Bottom navigation bar berisi 3–5 tujuan setara. Di layar besar, bottom bar diganti navigation rail atau sidebar. | [Android layout and navigation patterns](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns) | V |
| Tab bar dipakai untuk navigasi, bukan aksi, dan selalu terlihat kecuali tertutup modal. Hindari overflow tab. Badge hanya untuk informasi penting. | [Apple HIG tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) | V |

Shell memakai tiga bentuk, sesuai lebar layar:

| Lebar | Navigasi | Baris atas |
|---|---|---|
| Ponsel (di bawah `md`) | Bottom nav. Item terakhir **Lainnya** membuka sheet dari bawah. | Brand dan nama area. |
| Tablet (`md` sampai `lg`) | Icon rail selebar 4.5rem, label tampil sebagai tooltip. Timer dan menu akun di bawah rail. | Nama area, dan tombol **Halaman terbuka** bila bar halaman terbuka menyala. |
| Desktop (`lg` ke atas) | Sidebar selebar 15.5rem (248 px). **Mod+B** (Cmd+B di macOS, Ctrl+B di sistem lain) menciutkannya menjadi icon rail; pilihan ini disimpan di `localStorage` (`palemo-sidebar`) dan diterapkan sebelum render pertama oleh `public/theme-init.js`. Timer dan menu akun di bawah sidebar. | Tidak ada. Bila bar halaman terbuka menyala, satu baris 48 px berisi strip **Halaman terbuka**. |

Sidebar dibuat sendiri di `src/app/shell`, bukan komponen `Sidebar` shadcn. Daftar item per role
ada di `src/app/navigation.ts`.

Item bottom nav per role:

| Role | Item bottom nav | Isi sheet **Lainnya** |
|---|---|---|
| staff (5) | Tugas · KPI saya · Proyek · Pengetahuan · Lainnya | Divisi saya, Antrean tinjauan |
| supervisor (5) | Divisi saya · Antrean tinjauan · Tugas · Proyek · Lainnya | KPI saya, Kinerja, Beban kerja, Pengetahuan |
| manager (5) | Kinerja · Antrean tinjauan · Proyek · Tugas · Lainnya | KPI saya, Divisi, Beban kerja, Durasi proyek, Pengetahuan |
| admin (5) | Organisasi · Pengguna · Antrean tinjauan · Log audit · Lainnya | Kinerja, Beban kerja, Durasi proyek, Pengetahuan |

Bottom nav paling banyak 5 item termasuk **Lainnya**. Item sidebar yang tidak muat di bottom nav
ditandai `moreOnPhone` di `src/app/navigation.ts` dan tampil paling atas di sheet **Lainnya**, dengan
urutan sidebar tetap.

Item yang izinnya tidak dimiliki user (`/me.permissions`) disembunyikan. Menyembunyikan item hanya
tampilan; API tetap memeriksa izin. **Integrasi Ecopa** muncul di grup **Instalasi** untuk admin
platform, di akhir sidebar dan di sheet **Lainnya**.

Sheet **Lainnya** berisi:

- area lain milik role;
- grup **Instalasi**, bila ada;
- blok akun (region **Akun**): pilihan **Tema** (Terang, Gelap, Sistem sebagai radio), tautan ke
  **Pengaturan saya**, **Keluar**, dan **Keluar dari semua perangkat**.

Di dalam shell, bahasa diatur hanya di **Pengaturan saya** (`/settings`). Tema diatur di
**Pengaturan saya** dan juga langsung di menu akun (desktop: grup **Tema** berisi `menuitemradio`)
serta di region **Akun** sheet **Lainnya** (ponsel); semuanya memakai preferensi yang sama
(`usePreferences().setThemeMode`, `PATCH /me`) sehingga selalu sinkron. Halaman masuk dan onboarding,
yang berada di luar shell, punya menu bahasa dan tema sendiri.

Aturan bottom nav:

- Tinggi item ≥ 44 px, dan item mengisi lebar bar.
- Ikon dan label selalu tampil berdua. Label memakai nama area lengkap, tanpa versi pendek.
- Item aktif ditandai `aria-current="page"`, latar pill, dan teks tebal, bukan warna saja
  (WCAG 1.4.1).
- Bar diberi `padding-bottom: env(safe-area-inset-bottom)`. Meta viewport di `index.html` berisi
  `viewport-fit=cover`. Perilaku di perangkat iOS — B.
- Badge **Antrean tinjauan** berupa angka dari `/me.pending_reviews_count`. Nama aksesibel tautan
  menyebut angka sekali: "Antrean tinjauan, 3 menunggu".
- Label panjang pindah baris di antara kata, paling banyak dua baris, tanpa tanda hubung, di dalam
  bar setinggi 64 px. Pill dan ikon rata atas, sehingga item berlabel satu baris dan dua baris
  sejajar. Di bawah lebar 360 px, label turun satu ukuran agar tetap muat.

Sumber: [MDN env()](https://developer.mozilla.org/en-US/docs/Web/CSS/env) — V.

Aturan untuk semua lebar:

- Tautan **Lewati ke konten** adalah elemen fokus pertama.
- Saat pindah route, fokus berpindah ke `<h1>` halaman (`tabIndex={-1}`, lewat
  `useFocusHeadingOnNavigate`) dan judul dokumen diperbarui. — Aturan proyek

Ukuran shell disimpan sebagai variabel CSS di `src/styles/base.css`, dan elemen lain memakai variabel
itu alih-alih angka sendiri:

- `--shell-header-h` sudah termasuk border bawah 1 px dan safe area atas, sehingga konten sticky di
  bawahnya tidak bertumpuk 1 px.
- `--shell-timer-reserved` bernilai tinggi bar timer hanya saat timer berjalan, dan `0px` di luar
  itu. Ruang di atas bottom nav tidak tersisa kosong saat timer tidak aktif.
- `--sticky-footer-h` ikut dihitung dalam `scroll-padding-block-end`, sehingga field yang difokus
  dengan keyboard tidak tertutup footer sticky.

## Halaman terbuka

**Halaman terbuka** menyimpan halaman yang sedang dikerjakan user agar bisa kembali tanpa mencari
ulang. Implementasinya ada di `src/app/workspace-tabs`.

- **Preferensi**: strip tab menyala secara bawaan (`users.workspace_tabs DEFAULT true`). User
  mematikannya di **Pengaturan saya** › **Bar halaman terbuka**. Nilainya disimpan di server (`/me.workspace_tabs`, `PATCH /me`) seperti
  tema, dan disalin ke `localStorage` (`palemo-workspace-tabs`) agar `public/theme-init.js` bisa
  menerapkannya sebelum render pertama.
- **Terakhir dibuka**: bila strip mati, atau di ponsel, menu akun berisi grup **Terakhir dibuka**
  dengan paling banyak 6 halaman, urut dari yang terakhir dipakai, tanpa halaman aktif.
- **Membuka**: setiap halaman di dalam shell yang dibuka dari navigasi atau tautan mengaktifkan
  tabnya, atau membuka tab baru di kanan tab aktif, baik strip menyala maupun mati. Satu tab per
  route dan parameter record. Form "baru" selalu membuka tab baru. Login, onboarding, dan halaman
  tidak ditemukan tidak menjadi tab.
- **Batas**: paling banyak 8 tab. Saat penuh, tab yang paling lama tidak dipakai ditutup:
  - strip menyala: tab yang di-pin tidak ditutup, dan toast "‹tab› ditutup" dengan aksi **Buka
    lagi** tampil 10 detik (mulai `md`). Bila semua tab di-pin, halaman baru tidak dibuka.
  - strip mati: pin diabaikan dan tidak ada toast.
- **Judul**: diturunkan dari nama record di cache atau judul route, tidak disimpan.
- **Penyimpanan**: daftar tab disimpan per user lewat `GET/PUT /me/workspace-tabs` (ETag dan
  `If-Match`).
- **Tampilan saat strip menyala**:
  - mulai `lg`: strip `<nav aria-label="Open pages">` di baris atas;
  - di tablet: tombol **Halaman terbuka** di top bar membuka daftar.
- **Urutan**: tab dipindah dengan drag, atau dengan menu tab **Pindah ke kiri** dan **Pindah ke
  kanan** (WCAG 2.5.7).
- **Pintasan**: tidak ada pintasan keyboard global untuk tab. Tombol Back dan Forward tetap riwayat
  browser.

## Kedalaman dan lebar navigasi

### Navigasi utama berisi area, bukan record atau aksi

- **Lakukan**: item sidebar dan bottom nav adalah area tingkat atas (Tugas, Project, User).
- **Jangan**: item navigasi ke satu record ("Project Q3") atau ke satu aksi ("Buat task").
- **Cek**: daftar item navigasi setiap role; semuanya kata benda area.
- **Sumber**: [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines),
  [Apple HIG tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars).
- **Status**: V

### Satu navigasi utama per breakpoint

- **Lakukan**: bottom nav di ponsel, icon rail atau sidebar mulai `md`. Urutan item sama di semua halaman, dan
  tepat satu item aktif.
- **Jangan**: bottom nav bersamaan dengan drawer atau sidebar yang terlihat; urutan item yang
  berubah per halaman.
- **Cek**: di 360 px hanya bottom nav yang terlihat; di 1280 px hanya sidebar. Pindah ke tiga
  halaman: urutan item sama, dan satu item ber-`aria-current="page"`.
- **Sumber**: [M3 navigation drawer](https://m3.material.io/components/navigation-drawer/guidelines),
  [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines).
- **Status**: V

### Lebar navigasi terbatas

- **Lakukan**: bottom nav berisi 3–5 item, termasuk **Lainnya** (Palemo memakai 4–5 per role). Sidebar per role berisi paling
  banyak 10 item tingkat atas, dikelompokkan bila lebih dari 7.
- **Jangan**: menu hamburger sebagai satu-satunya jalan ke area inti di ponsel; sidebar yang
  memuat semua halaman sebagai item datar.
- **Cek**: hitung item bottom nav dan sidebar untuk setiap role.
- **Sumber**: [M3 navigation bar](https://m3.material.io/components/navigation-bar/guidelines),
  [NN/g mobile navigation patterns](https://www.nngroup.com/articles/mobile-navigation-patterns/),
  [Microsoft NavigationView](https://learn.microsoft.com/en-us/windows/apps/design/controls/navigationview),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

### Sidebar dua level dan breadcrumb di level ketiga

- **Lakukan**: sidebar paling banyak dua level hierarki dan tidak disembunyikan secara default di
  desktop. Halaman yang lebih dalam dari dua level menampilkan breadcrumb di atas judul halaman.
- **Jangan**: grup di dalam grup di sidebar; halaman level ketiga tanpa breadcrumb.
- **Cek**: buka semua grup sidebar. Buka satu halaman level ketiga (mis. Project › nama project ›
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

- **Lakukan**: route `new` dan `edit` menampilkan tautan Kembali di atas `<h1>`.
- **Jangan**: hanya mengandalkan tombol Back browser atau tombol Batal di bawah form.
- **Cek**: buka setiap route `new` dan `edit`; tautan Kembali terlihat tanpa scroll.
- **Sumber**: [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/).
- **Status**: V

## Satu tujuan per halaman

### Satu halaman, satu pekerjaan

- **Lakukan**: setiap route punya satu tujuan dan satu `<h1>` unik yang menyebut tujuan itu. Form
  panjang dipecah per bagian atau per halaman.
- **Jangan**: dua pekerjaan berbeda dalam satu halaman (mis. daftar dan konfigurasi); dua route
  dengan `<h1>` yang sama.
- **Pengecualian**: halaman saudara satu objek (lihat
  [Halaman saudara satu objek](navigation-pages-and-settings.md#halaman-saudara-satu-objek)), mis. Organisasi › Divisi /
  Pengaturan, Integrasi Ecopa › Konfigurasi / Sinkronisasi akun, atau Divisi › Objective /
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
