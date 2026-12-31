# Halaman daftar, pengaturan, dan tab

Bagian ini melengkapi [Navigasi dan arsitektur informasi](navigation.md): tempat halaman daftar,
pengaturan, tab, dan layar baru, serta konsistensi antarlayar dan perilaku di ponsel.

## Halaman daftar dan pengaturan

### Halaman daftar hanya berisi daftar

- **Lakukan**: satu daftar utama (tabel atau list), filter, aksi baris, dan satu aksi utama. Contoh:
  Project berisi tabel project dan **Buat project**; User berisi tabel user dan **Tambah user**.
- **Jangan**: form konfigurasi atau bagian pengaturan di atas, di samping, atau di bawah tabel; dua
  daftar utama berdampingan; daftar ditambah kartu konfigurasi.
- **Cek**: scroll halaman daftar sampai bawah. Tidak ada field input atau tombol Simpan di luar
  filter dan baris. Hitung daftar utama (1) dan tombol primary (paling banyak 1).
- **Sumber**: [GOV.UK summary list](https://design-system.service.gov.uk/components/summary-list/),
  [GOV.UK button](https://design-system.service.gov.uk/components/button/),
  [GOV.UK structuring forms](https://www.gov.uk/service-manual/design/form-structure) (inferensi).
- **Status**: S

### Filter memakai kontrol filter, bukan tab

- **Lakukan**: filter daftar memakai `Select`, `Combobox`, atau chip filter yang tersimpan di URL
  (lihat [State tabel di URL](data-tables.md#state-tabel-di-url)).
- **Jangan**: tab sebagai filter daftar, mis. "Semua / Aktif / Selesai" sebagai `Tabs`.
- **Pengecualian**: tab yang memisahkan isi menurut arsip atau keputusan, karena aksi barisnya berbeda:
  **Aktif** / **Diarsipkan** di Divisi, **Menunggu** / **Diputuskan** di Antrean review, dan tab Notifikasi.
- **Cek**: setiap kontrol berbentuk tab di halaman daftar mengganti tampilan objek, bukan menyaring
  baris yang sama.
- **Sumber**: [Atlassian tabs](https://atlassian.design/components/tabs/usage) (inferensi).
- **Status**: S

### Pengaturan untuk hal yang jarang diubah

- **Lakukan**: halaman pengaturan berisi konfigurasi perilaku dan preferensi yang jarang diubah.
- **Jangan**: perintah alur kerja (buat task, ajukan review, impor) atau record yang sering diedit
  di halaman pengaturan.
- **Cek**: setiap tombol di halaman pengaturan mengubah konfigurasi, bukan membuat atau memproses
  record.
- **Sumber**: [Microsoft app settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings).
- **Status**: V

### Opsi milik satu objek diedit di objek itu

- **Lakukan**: target KPI, bobot, reviewer, dan anggota objective atau project diedit di halaman
  objeknya. Pengaturan organisasi hanya memuat default dan kebijakan seluruh tenant.
- **Jangan**: daftar opsi per objek di halaman pengaturan.
- **Cek**: setiap field di pengaturan organisasi berlaku untuk seluruh tenant, bukan untuk satu
  objek.
- **Sumber**: [Apple HIG settings](https://developer.apple.com/design/human-interface-guidelines/settings),
  [Asana organization settings](https://help.asana.com/s/article/managing-organization-settings?language=en_US).
- **Status**: V

### Pengaturan organisasi di halamannya sendiri

- **Lakukan**: zona waktu organisasi, masa retensi log audit, dan tampilan organisasi berada di
  **Pengaturan** di konsol admin (`/admin/settings`), satu bagian per pengaturan dengan
  tombol Simpan per bagian.
- **Jangan**: menaruh pengaturan itu di atas atau di bawah daftar divisi, user, atau log audit.
- **Cek**: sebagai admin, buka Divisi, Pengguna, dan Log audit di konsol admin di 1280 px dan 360 px, lalu scroll
  sampai bawah. Tidak ada field zona waktu, masa retensi, atau tema. Pengaturan itu terbuka dari
  satu tempat yang jelas di navigasi admin.
- **Sumber**: [Linear workspaces](https://linear.app/docs/workspaces),
  [GitHub managing organization settings](https://docs.github.com/en/organizations/managing-organization-settings),
  [Asana admin console](https://help.asana.com/s/article/how-to-access-the-admin-console?language=en_US).
- **Status**: V

## Pengaturan pribadi dan organisasi

### Dua area pengaturan yang terpisah

- **Lakukan**: pengaturan pribadi (profil, bahasa, tema) berada di area per user yang terbuka untuk
  semua role. Pengaturan organisasi berada di area admin dengan judul sendiri.
- **Jangan**: satu halaman atau satu tombol Simpan yang mencampur keduanya.
- **Cek**: masuk sebagai staff dan sebagai admin. Staff tidak melihat bagian organisasi. Setiap
  halaman pengaturan hanya memuat satu cakupan. Di tab Network, satu Simpan tidak mengirim ke
  endpoint user dan endpoint organisasi sekaligus.
- **Sumber**: [Linear members and roles](https://linear.app/docs/members-roles),
  [Linear preferences](https://linear.app/docs/account-preferences),
  [GitHub managing organization settings](https://docs.github.com/en/organizations/managing-organization-settings),
  [Asana admin console](https://help.asana.com/s/article/how-to-access-the-admin-console?language=en_US).
- **Status**: V

### Pengaturan pribadi di menu akun

- **Lakukan**: profil, bahasa, dan tema pribadi berada di route `/settings` (**Pengaturan saya**),
  yang dibuka dari menu akun di bagian bawah rel. Setelah masuk, ini satu-satunya tempat mengubah bahasa dan tema.
- **Jangan**: pengaturan pribadi di konsol admin atau di halaman kerja; pilihan tema di menu
  akun.
- **Cek**: sebagai staff dan admin, `/settings` bisa dibuka dari menu akun di 1280 px dan 360 px,
  dan hanya memuat pengaturan pribadi.
- **Sumber**: [Linear preferences](https://linear.app/docs/account-preferences),
  [Jira personal settings](https://support.atlassian.com/jira-software-cloud/docs/manage-your-jira-personal-settings/).
- **Status**: V

### Menyembunyikan bagian admin bukan otorisasi

- **Lakukan**: bagian organisasi tidak dirender untuk non-admin, dan API menolak perubahannya
  dengan `403`.
- **Jangan**: hanya menyembunyikan menu atau tombol.
- **Cek**: buka URL pengaturan organisasi langsung sebagai staff: halaman tidak tersedia. Kirim
  ulang request PATCH dari DevTools sebagai staff: `403`.
- **Sumber**: aturan proyek (`AGENTS.md`), [Linear members and roles](https://linear.app/docs/members-roles).
- **Status**: V

### Preferensi pribadi mengikuti sistem secara default

- **Lakukan**: bahasa dan tema awalnya mengikuti browser dan OS, dengan pilihan per user untuk
  menimpanya.
- **Jangan**: menambah pengaturan yang tidak dibutuhkan atau menduplikasi pengaturan sistem.
- **Cek**: profil browser baru dengan bahasa Indonesia dan mode gelap membuka aplikasi dalam `id`
  dan tema gelap tanpa memilih apa pun.
- **Sumber**: [Apple HIG settings](https://developer.apple.com/design/human-interface-guidelines/settings)
  (penerapan ke Palemo adalah inferensi), [Linear preferences](https://linear.app/docs/account-preferences).
- **Status**: S

### Peringatan sebelum perubahan organisasi yang berdampak luas

- **Lakukan**: sebelum menyimpan, sebutkan apa yang berubah bagi semua orang dan apakah bisa
  dibatalkan. Contoh: zona waktu menggeser "hari ini" dan tenggat; masa retensi yang lebih pendek
  menghapus event audit lama.
- **Jangan**: menyimpan diam-diam; menyamakan "sembunyikan" dengan "hapus permanen".
- **Cek**: ubah zona waktu organisasi dan masa retensi log audit. Konfirmasi yang menyebut akibatnya
  muncul sebelum request dikirim.
- **Sumber**: [Asana organization settings](https://help.asana.com/s/article/managing-organization-settings?language=en_US),
  [Atlassian custom fields](https://support.atlassian.com/platform-experiences/docs/add-custom-fields-to-projects-and-goals/).
- **Status**: V

## Tab dan halaman saudara

### Tab hanya untuk tampilan dari satu objek

- **Lakukan**: tab untuk tampilan terkait dari satu objek (mis. objective: Ikhtisar / KPI / Anggota
  / Aktivitas).
- **Jangan**: tab untuk area tingkat atas, langkah wizard, filter, atau konten yang perlu
  dibandingkan berdampingan.
- **Cek**: setiap set tab menampilkan bagian dari objek yang sama dengan header yang sama.
- **Sumber**: [GOV.UK tabs](https://design-system.service.gov.uk/components/tabs/),
  [M3 tabs](https://m3.material.io/components/tabs/guidelines),
  [Fluent 2 tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage).
- **Status**: V

### Paling banyak empat tab dengan label paralel

- **Lakukan**: paling banyak 4 tab, diurutkan menurut kepentingan, dengan label kata benda pendek
  yang paralel. Semua tab memakai ikon dan teks, atau semua tanpa ikon.
- **Jangan**: tab kelima atau lebih; campuran label kata benda dan kata kerja ("KPI / Tambah
  anggota").
- **Cek**: hitung tab dan baca labelnya di setiap halaman.
- **Sumber**: [M3 tabs](https://m3.material.io/components/tabs/guidelines),
  [Fluent 2 tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage).
  Batas 5 di Apple HIG berlaku untuk tab bar navigasi aplikasi, bukan tab di dalam halaman.
- **Status**: V

### Tab URL dan tab dalam halaman tidak dicampur

- **Lakukan**: tab yang mengganti URL dibuat sebagai `<nav>` berisi link dengan
  `aria-current="page"`. Tab yang tidak mengganti URL memakai `Tabs` (`role="tablist"`).
- **Pengecualian**: tab **Tujuan** (**Peta**, **Tujuan divisi**, **KPI saya**) memakai `role="tablist"` meski
  mengganti URL.
- **Jangan**: satu baris tab yang sebagian mengganti URL dan sebagian tidak; tab di dalam tab.
- **Cek**: pilih setiap tab. URL berubah untuk semua tab di baris itu, atau tidak untuk satu pun.
  Tab aktif ditandai minimal dua cara (mis. garis bawah dan teks tebal).
- **Sumber**: [NN/g tabs, used right](https://www.nngroup.com/articles/tabs-used-right/).
- **Status**: V

### Halaman saudara satu objek

- **Lakukan**: halaman-halaman dari satu objek (mis. Integrasi Ecopa: konfigurasi `/admin/ecopa` dan
  sinkronisasi akun `/admin/ecopa/sync`) memakai header objek yang sama (nama, status, aksi utama) dan navigasi tab
  yang mengganti URL: `<nav>` dengan link dan `aria-current="page"`, bukan `role="tablist"`.
- **Jangan**: header yang berbeda antarhalaman saudara; halaman saudara yang hanya bisa dicapai
  lewat tombol di dalam konten.
- **Cek**: pindah antartab: URL berubah, header tidak bergeser, Back kembali ke tab sebelumnya, dan
  tab bisa dibuka di tab browser baru (klik tengah).
- **Sumber**: [NN/g tabs, used right](https://www.nngroup.com/articles/tabs-used-right/),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
  GOV.UK dan Atlassian melarang komponen tabs untuk navigasi halaman, karena itu tab ini dibangun
  sebagai link.
- **Status**: V

## Konsistensi antarlayar

### Satu susunan halaman

Keputusan: [0070](../decisions/0070-satu-susunan-untuk-semua-halaman.md) dan
[0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md). Dokumen Pengetahuan yang terbuka
di editor dan halaman masuk punya susunan sendiri.

- **Lakukan**: setiap halaman memakai `PageFrame` (`src/shared/components/page-frame.tsx`).
  - **Bar** minimal 48 px yang menempel di atas: breadcrumb dengan ikon beranda dan judul di kiri; pilihan
    (mis. **Tahun**), aksi utama, dan **⋯** di kanan. Di ponsel kirinya berisi **Buka navigasi**, tautan
    kembali, dan judul. Bila tidak muat, pilihan dan aksi turun ke baris kedua.
  - **Judul** ditulis sekali. Di detail yang judulnya ada di isi halaman, bar hanya memuat konteksnya
    (`heading="content"`).
  - **Tab** halaman saudara tepat di bawah bar.
  - **Isi** selebar bidang halaman dengan jarak tepi 16 px. Form dan pengaturan paling lebar 768 px (`form`).
    Detail project paling lebar 1.152 px di tengah (`column`). Detail task paling lebar 768 px di tengah
    (`task`). Papan memakai seluruh lebar.
  - **Daftar dan bidang baca** mengisi seluruh tinggi (`body="fill"`), dan tiap kolom bergulir sendiri.
  - **Filter** yang sedikit tampil langsung (`FilterBar`) dan menjadi tombol **Filter** di layar sempit.
    Filter yang banyak ada di tombol **Filter** dengan jumlah yang aktif.
- **Jangan**: `<h1>` atau jarak tepi buatan sendiri; judul yang sama di bar dan di isi; tabel dua kolom yang
  direntangkan sampai nilainya jauh dari namanya; judul halaman di atas pesan **Halaman tidak tersedia**.
- **Cek**: buka dua halaman bergantian. Bar, judul, dan tepi isi ada di tempat yang sama. ESLint menolak `<h1>`
  di luar berkas bingkai.
- **Status**: Aturan proyek

### Hal yang sama memakai pola yang sama

- **Lakukan**: halaman sejenis (daftar, detail, pengaturan) memakai kerangka yang sama: posisi
  judul, aksi utama, filter, dan pagination.
- **Jangan**: perbaikan lokal yang membuat satu layar berbeda dari layar sejenis.
- **Cek**: buka dua halaman daftar berdampingan (mis. Project dan User). Posisi judul, aksi utama,
  filter, dan pagination sama.
- **Sumber**: [NN/g consistency and standards](https://www.nngroup.com/articles/consistency-and-standards/),
  [Microsoft navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics).
- **Status**: V

### Footer dialog seragam

- **Lakukan**: tombol utama di kanan dan Batal di sebelah kirinya. Label tombol utama sesuai judul
  dialog. Tombol tutup (X) selalu ada di header.
- **Jangan**: urutan tombol yang berbeda antardialog; tombol utama "OK".
- **Cek**: buka tiga dialog berbeda dan bandingkan footer dan header-nya.
- **Sumber**: [Atlassian modal dialog](https://atlassian.design/components/modal-dialog/usage).
- **Status**: V

### Pola dibangun dari komponen bersama

- **Lakukan**: pakai komponen bersama (`Tabs`, `Dialog`, `Field`, header halaman). Bila butuh
  variasi, ubah komponen bersamanya.
- **Jangan**: varian satu kali di satu layar.
- **Cek**: header halaman, tab, dan footer dialog tampak identik di semua layar.
- **Sumber**: [GOV.UK making your service look like GOV.UK](https://www.gov.uk/service-manual/design/making-your-service-look-like-govuk).
- **Status**: V

## Ponsel

### Daftar dan detail bergantian dengan Kembali

- **Lakukan**: di ponsel daftar dan detail tampil bergantian (`ListReader` melakukannya sendiri, lihat
  [Daftar dan bidang baca](navigation.md#daftar-dan-bidang-baca)). Kembali dari detail membawa ke daftar
  dengan posisi dan filter yang sama.
- **Jangan**: daftar dan detail dipaksa berdampingan di 360 px.
- **Cek**: di 360 px buka satu item dari daftar, lalu Kembali. Filter dan posisi scroll tetap.
- **Sumber**: [M3 list-detail](https://m3.material.io/foundations/layout/canonical-layouts/list-detail).
- **Status**: V

### Panel pendukung di bawah konten utama

- **Lakukan**: di ponsel, panel pendukung (ringkasan KPI, info samping) tampil di bawah konten utama
  atau di bottom sheet.
- **Jangan**: panel pendukung di atas konten utama sehingga tugas utama terdorong ke bawah layar.
- **Cek**: di 360 px, konten utama halaman detail terlihat tanpa scroll melewati panel pendukung.
- **Sumber**: [Android canonical layouts](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts).
- **Status**: V

### Tab yang tidak muat menjadi select atau bagian bertumpuk

- **Lakukan**: bila tab tidak muat di 360 px, tampilkan sebagai `Select`, bagian bertumpuk, atau
  biarkan tautan tab membungkus ke baris berikutnya (`SectionNav` di `src/shared/components`).

- **Jangan**: tab terpotong atau tersembunyi di overflow scroll horizontal.
- **Cek**: di 360 px dan 320 px, semua label tab atau pilihan terlihat tanpa scroll horizontal.
- **Sumber**: [Fluent 2 tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage),
  [GOV.UK tabs](https://design-system.service.gov.uk/components/tabs/).
- **Status**: V

### Form panjang tampil layar penuh di ponsel

- **Lakukan**: di ponsel, form panjang tampil sebagai halaman atau layar penuh dengan tombol tutup
  (X) dan Simpan, dalam satu kolom, dengan `inputmode` atau `type` yang sesuai data (lihat
  [Isi form](forms.md#isi-form)).
- **Jangan**: form panjang di dialog kecil di ponsel.
- **Cek**: di 360 px buka form route (mis. KPI baru): layar penuh, satu kolom, dan keyboard angka
  untuk field angka.
- **Sumber**: [M3 dialogs](https://m3.material.io/components/dialogs/guidelines),
  [GOV.UK structuring forms](https://www.gov.uk/service-manual/design/form-structure),
  [Atlassian form](https://atlassian.design/components/form/usage).
- **Status**: V

## Layar dan fitur baru

### Setiap layar tercatat di rencana web sebelum dibangun

- **Lakukan**: sebelum membangun layar atau fitur, tambahkan barisnya di bagian "Peta layar per
  journey" di [rencana web](../plans/web-screen-map.md) (role, layar, journey), lalu tentukan area navigasinya
  ([Navigasi dan arsitektur informasi](navigation.md#navigasi-dan-arsitektur-informasi)) dan tempat form-nya
  ([Penempatan form](forms.md#penempatan-form)).
- **Jangan**: membangun layar tanpa entri, atau menaruh fitur di halaman yang kebetulan sudah ada.
- **Cek**: setiap halaman yang bisa dibuka dari navigasi punya baris di rencana web.
- **Status**: Aturan proyek
