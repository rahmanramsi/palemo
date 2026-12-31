# Data terkait, navigasi, dan state halaman detail

Bagian ini melengkapi [Halaman detail](detail-pages.md): data terkait, navigasi di detail, tampilan
ponsel, state, dan kerangka bersama.

## Data terkait

### Daftar anak dibatasi

- **Lakukan**: daftar anak (task project, KPI objective, tim divisi) menampilkan 10–20 baris dan
  tautan **Lihat semua (n)** ke daftar yang terfilter. Aksi tambah atau tautkan berada di judul
  bagiannya. Sediakan opsi menyembunyikan yang selesai.
- **Jangan**: daftar anak tanpa batas; memuat semua anak lalu memotongnya di klien.
- **Cek**: dengan lebih dari 20 anak, hanya 10–20 yang tampil, dan **Lihat semua** membuka daftar
  terfilter. Di tab Network, request memakai `limit`.
- **Sumber**: SAP Fiori object page,
  [Linear parent and sub-issues](https://linear.app/docs/parent-and-sub-issues),
  [GitHub adding sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues).
- **Status**: V

Pengecualian untuk halaman objective: daftar KPI dimuat utuh dalam satu request
(`GET /objectives/{id}/kpis?limit=50`), lalu pratinjau menampilkan 10 KPI pertama. Ini bukan
"memuat semua anak lalu memotong di klien", karena:

- kontrak membatasi paling banyak 50 KPI per objective (`422 kpi_limit_reached`), jadi bacaannya
  tetap terbatas;
- editor bobot harus menampilkan dan menjumlahkan bobot semua KPI (total 100%);
- tautan `#kpi-ID` ke KPI di luar 10 pertama harus bisa ditemukan;
- tombol tambah KPI memakai jumlah total untuk batas 50.

Task di bawah setiap KPI tetap dibatasi di server (`limit=10`). Bila batas KPI dinaikkan di atas
50, pratinjau beralih ke `limit=10` ditambah total dari server.

### Riwayat dan aktivitas dalam satu aliran

- **Lakukan**: aktivitas record (divisi, objective, KPI, project, task) dibuka dari tombol
  **Aktivitas** di header, bukan tampil di bawah halaman. Isinya tampil di sheet
  (`?activity=open`): sheet samping di desktop, sheet bawah di ponsel; fokus kembali ke tombol saat
  ditutup, dan Back menutupnya. Di divisi, Detail KPI, dan Detail task, **Buka aktivitas** ada di menu **⋯**; komentar task
  tetap di isi utama
  ([Komentar dan aktivitas task](screen-patterns.md#komentar-dan-aktivitas-task)). Pengajuan, keputusan, dan
  catatan reviewer tampil di **Percakapan** bersama komentar. Event sistem sejenis yang berurutan digabung;
  baris gabungan tetap memuat setiap field yang berubah, dari nilai pertama ke nilai terakhir. Riwayat panjang dilipat. Paging memakai
  cursor di server.
- **Jangan**: setiap perubahan field sebagai baris penuh; aktivitas tanpa paging.
- **Cek**: pada record dengan banyak perubahan, event digabung, riwayat lama terlipat, dan **Muat
  lagi** mengambil halaman cursor berikutnya.
- **Sumber**: [Jira types of activity](https://support.atlassian.com/jira-software-cloud/docs/what-are-the-different-types-of-activity-on-an-issue),
  [Linear collapsed issue history](https://linear.app/changelog/2025-04-03-collapsed-issue-history),
  [SLDS activity timeline](https://v1.lightningdesignsystem.com/components/activity-timeline/).
- **Status**: V

### Bagian bawah dimuat saat terlihat

- **Lakukan**: header dan fakta kunci diambil lebih dulu. Bagian bawah dimuat saat terlihat;
  aktivitas baru dimuat saat sheet **Aktivitas** dibuka. Error dan **Coba lagi** per bagian atau
  per item.
- **Jangan**: error satu bagian yang membuat seluruh halaman gagal; memuat semua bagian sebelum
  header tampil.
- **Cek**: blokir request aktivitas di DevTools. Header dan bagian lain tetap tampil, dan sheet
  **Aktivitas** menampilkan error dengan **Coba lagi**.
- **Sumber**: SAP Fiori object page, SLDS activity timeline.
- **Status**: V

### Komentar dan catatan review

- **Lakukan**: kolom komentar atau catatan tetap terjangkau saat riwayat digulir. Setiap komentar dan
  entri aktivitas punya anchor dan **Salin tautan**.
- **Jangan**: kolom komentar hanya di ujung riwayat yang panjang.
- **Cek**: gulir riwayat panjang: kolom komentar tetap bisa dicapai. Salin tautan komentar lalu buka
  di tab baru: komentar itu terlihat.
- **Sumber**: Asana task pane redesign, Jira watch, share, and comment.
- **Status**: V

### Sumber progres terlihat

- **Lakukan**: objective dan KPI menampilkan apakah progres diisi per periode atau dihitung dari KPI atau
  task, dengan aturan agregasi sesuai jenis metrik (aturannya di popover bantuan). Realisasi adalah
  entri bertanggal dengan riwayat. Jendela hapus dihitung di zona waktu organisasi.
- **Jangan**: mencampur progres yang diisi dan hasil hitung tanpa label sumber.
- **Cek**: di detail objective dan KPI, sumber progres terbaca tanpa membuka bantuan.
- **Sumber**: [Atlassian goal status](https://support.atlassian.com/platform-experiences/docs/use-goal-status-to-track-objectives-and-key-results),
  [Asana progress, status, and connecting work to goals](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals).
- **Status**: S

## Navigasi di detail

### URL stabil dan tautan langsung ke bagian

- **Lakukan**: setiap record punya URL stabil. Bagian atau tab aktif tersimpan di URL (hash atau
  query). Tautan yang dibagikan membuka record dalam mode tampil.
- **Jangan**: state penting (tab, bagian) hanya di memori komponen.
- **Cek**: salin URL yang berisi bagian atau tab, buka di tab baru: halaman membuka bagian yang sama.
- **Sumber**: SAP Fiori draft handling, [Asana task fields](https://help.asana.com/s/article/task-fields).
- **Status**: V

### Judul dokumen

- **Lakukan**: `document.title` berformat `NAMA_RECORD – MODUL – Palemo`.
- **Jangan**: judul tab yang sama untuk semua detail.
- **Cek**: buka dua detail di tab berbeda; judul tab browser membedakannya.
- **Sumber**: [GOV.UK page not found pages](https://design-system.service.gov.uk/patterns/page-not-found-pages/).
- **Status**: V

`NAMA_RECORD` adalah nama record; `MODUL` adalah nama area, mis. Project.

### Breadcrumb di desktop, tautan induk di ponsel

- **Lakukan**: di 1280 px, breadcrumb di bar menurut hierarki (bukan riwayat). Item terakhirnya adalah
  judul halaman dengan `aria-current`, dan judul itu tidak ditulis lagi di isi. Di 360 px, satu tautan ke induk. Keduanya tidak pernah tampil bersamaan.
- **Jangan**: breadcrumb dari riwayat browsing; tombol Kembali dan breadcrumb di layar yang sama.
  Route buat dan ubah memakai breadcrumb bar yang sama (lihat
  [Tautan Kembali di halaman buat dan ubah](navigation.md#tautan-kembali-di-halaman-buat-dan-ubah)).
- **Cek**: di 1280 px ada breadcrumb dengan `aria-current`; di 360 px hanya ada satu tautan induk.
- **Sumber**: SAP Fiori object page,
  [Fluent 2 breadcrumb](https://fluent2.microsoft.design/components/web/react/core/breadcrumb/usage),
  [GOV.UK back link](https://design-system.service.gov.uk/components/back-link/).
- **Status**: V

### Kembali ke daftar dengan filter dan posisi gulir

- **Lakukan**: filter daftar ada di query URL. Kembali dari detail memulihkan filter dan posisi gulir.
- **Jangan**: kembali ke daftar tanpa filter atau di posisi paling atas.
- **Cek**: filter daftar, gulir, buka detail, lalu tekan Back: filter dan posisinya sama.
- **Sumber**: [M3 list-detail](https://m3.material.io/foundations/layout/canonical-examples/list-detail).
- **Status**: V

### Optional: Sebelumnya dan berikutnya

- **Lakukan**: bila disediakan, panah sebelumnya dan berikutnya di header berjalan pada hasil daftar
  terakhir (dengan filter yang sama).
- **Jangan**: urutan sebelumnya dan berikutnya yang berbeda dari daftar asal.
- **Cek**: buka item kedua dari daftar terfilter; **Berikutnya** membuka item ketiga dari daftar yang
  sama.
- **Sumber**: SAP Fiori object page, [Linear peek](https://linear.app/docs/peek).
- **Status**: V

## Detail di ponsel

### Satu kolom, panel samping di bawah

- **Lakukan**: bila panel properti tidak muat, satu kolom. Fakta kunci tampil di bawah judul, dan sisa panel
  di bawah isi. Hanya fakta kunci prioritas tinggi yang tampil;
  sisanya di balik **Tampilkan detail**.
- **Jangan**: dua kolom sempit di 360 px; metadata yang hilang di ponsel tanpa jalan untuk
  membukanya.
- **Cek**: di 360 px tidak ada scroll horizontal, panel samping ada di bawah, dan **Tampilkan
  detail** membuka sisa fakta.
- **Sumber**: SAP Fiori object page, SLDS layout, M3 supporting pane.
- **Status**: V

### Aksi utama dalam jangkauan jempol

- **Lakukan**: aksi utama atau final berada di bar bawah yang sticky dengan
  `env(safe-area-inset-bottom)`. Edit pendek di bottom sheet, dengan konfirmasi **Buang
  perubahan?** saat ditutup.
- **Jangan**: bar bawah yang menutupi field yang fokus.
- **Cek**: di 360 px dan di ponsel nyata, aksi utama terlihat di semua posisi gulir dan tidak
  tertutup notch. Menggeser sheet yang sudah diubah meminta konfirmasi.
- **Sumber**: SAP Fiori object page, Apple HIG sheets.
- **Status**: S

### Ponsel mendahulukan tugas cepat

- **Lakukan**: di ponsel, dahulukan status, field kunci, komentar, dan aksi utama. Edit lanjutan
  berada di menu **Lainnya**.
- **Jangan**: menyalin seluruh UI edit desktop ke 360 px.
- **Cek**: di 360 px, status, aksi utama, dan komentar bisa dicapai tanpa membuka menu.
- **Sumber**: [Linear mobile](https://linear.app/changelog/2024-09-19-introducing-linear-mobile).
- **Status**: V

## State detail

### Memuat tanpa layout shift

- **Lakukan**: skeleton seukuran header, fakta kunci, dan bagian. Ruang aksi di header dicadangkan
  sampai `permissions` diketahui, lalu tombol dirender.
- **Jangan**: skeleton untuk tombol, menu, atau input; spinner halaman penuh; tombol yang muncul lalu
  menggeser judul.
- **Cek**: dengan Slow 4G, cache mati, dan Layout Shift Regions aktif, muat detail: tidak ada area
  biru saat data dan tombol datang.
- **Sumber**: [Carbon loading pattern](https://carbondesignsystem.com/patterns/loading-pattern/).
- **Status**: V

### Tidak ditemukan dan tanpa akses tampil sama

- **Lakukan**: `404` dan `403` untuk record menampilkan halaman yang sama, mis. `Objective not
  available` / `Objective tidak tersedia`, dengan tautan ke daftar. Backend mengembalikan respons
  yang sama untuk keduanya.
- **Jangan**: kata "404", "Ups", teks merah, atau breadcrumb di halaman itu; pesan yang mengungkap
  bahwa record ada tetapi terlarang.
- **Cek**: buka ID acak dan ID milik divisi atau tenant lain: halaman dan status HTTP sama.
- **Sumber**: GOV.UK page not found pages, SAP Fiori draft handling.
- **Status**: S

### Ditutup, diarsipkan, atau hanya lihat

- **Lakukan**: satu banner di header (siapa, kapan, dan alasan bila ada), mis. `Closed` /
  `Ditutup` dengan `Rina · 12 Des` ([Label ringkas](ui-writing.md#label-ringkas)). Aksi edit dihapus, dan isi tetap bisa dibaca. Objective tahun
  lalu tampil hanya lihat dengan banner yang sama.
- **Jangan**: banner bertumpuk; banner yang mengulang teks badge status; field yang tampak bisa
  diedit lalu ditolak saat disimpan.
- **Cek**: buka task selesai, project yang diarsipkan, dan objective tahun lalu: satu banner, tanpa
  kontrol edit, dan isi lengkap.
- **Sumber**: SAP Fiori object page,
  [GitHub locking conversations](https://docs.github.com/en/communities/moderating-comments-and-conversations/locking-conversations),
  GitHub about pull requests.
- **Status**: V

### Aksi dari `permissions` di respons

- **Lakukan**: tampil atau tidaknya aksi diambil dari objek `permissions` di respons API. Aksi yang
  tidak pernah dimiliki role disembunyikan. Aksi yang terhalang state (mis. draf, ditutup)
  dinonaktifkan, dengan alasan di popover **?** yang bisa dibuka dengan tap dan keyboard (lihat [Tooltip](interaction-and-motion.md#tooltip)). Backend tetap menegakkan otorisasi.
  Di Detail task, field yang terkunci tampil sebagai teks biasa, dengan alasan sebagai teks di banner
  atau di bawah nilai ([Detail task](screen-patterns.md#detail-task)).
- **Jangan**: menghitung izin dari role di klien; tombol tersembunyi sebagai satu-satunya otorisasi.
- **Cek**: sebagai staff, supervisor, dan manager, aksi sesuai `permissions` di tab Network. Kirim
  `PATCH` untuk aksi tersembunyi lewat DevTools: API membalas `403`.
- **Sumber**: SAP Fiori draft handling, Jira configure the layout of the work item.
- **Status**: S

## Kerangka detail bersama

### Detail memakai kerangka bersama

- **Lakukan**: Detail project memakai `PageFrame` dengan pembantu di `src/shared/detail`, mengikuti
  susunan Detail task
  ([0070](../decisions/0070-satu-susunan-untuk-semua-halaman.md)):
  - bar: breadcrumb atau tautan induk, judul, tombol **Properti**, **Aktivitas**, aksi utama, dan **⋯** (tanpa
    aksi, menu tidak tampil);
  - judul (`<h1>`), status, dan banner untuk ditutup, diarsipkan, atau hanya lihat;
  - isi satu kolom paling lebar 1.152 px: deskripsi, lalu daftar task. Papan project selebar layar;
  - panel **Properti** 260 px di kanan bila bingkai halaman minimal 800 px: fakta kunci, **Anggota dan
    reviewer**, lalu pembuat dan waktu. Terbuka atau tertutupnya diingat per perangkat;
  - tanpa ruang untuk panel: fakta kunci di bawah judul, dan orang serta **Info** di bawah isi;
  - state memuat dengan bingkai yang sama, dan halaman tidak tersedia tanpa judul di bar.

  Fakta tanpa nilai tidak tampil. Detail task ([0063](../decisions/0063-susunan-detail-task.md)) memakai
  `PageFrame` langsung. Objective dan KPI memakai `ListReader` di dalam `PageFrame`, dengan tampilan yang sama
  di halamannya sendiri, di **Divisi**, dan di **KPI saya** ([0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)).
- **Jangan**: header, grid, atau skeleton detail buatan sendiri per fitur; slot yang diisi dengan
  urutan berbeda antarlayar.
- **Cek**: di 360 px dan 1280 px, bar, judul, fakta kunci, dan panel berada di posisi yang sama di semua detail.
- **Sumber**: SAP Fiori object page, SLDS layout, M3 supporting pane.
- **Status**: Aturan proyek (strukturnya dari aturan V di atas)

## Penerapan di Palemo

| Layar | Struktur |
|---|---|
| `tasks/$taskId` | Bingkai sendiri: bar atas (kembali, nomor, aksi utama sesuai keadaan, menu ⋯, tombol **Properti**), kolom isi (**Keputusan** bagi yang memutuskan, judul, deskripsi, lampiran, **Sub-tugas**, **Percakapan**), dan panel properti dengan **Info**. Ponsel: properti ringkas di bawah judul (lihat [Detail task](screen-patterns.md#detail-task)). |
| `projects/$projectId` | Header: nama, status, **Dibuat oleh**. Properti: tanggal, progres, jumlah task, anggota, reviewer, **Info**. Isi: task project yang dibatasi dengan **Lihat semua**, lalu deskripsi. Tutup atau arsip dengan alasan. |
| `objectives/$objectiveId` | Bingkai Divisi, dengan daftar misi dan objective di kiri. Isi: misi, nama (`<h2>`), **Terlambat** bila terlambat, capaian, deskripsi, tabel KPI dengan editor bobot, **Anggota dan reviewer**, lalu pembuat dan waktu. Objective tahun lalu hanya lihat. |
| `kpis/$kpiId` | Daftar KPI satu objective di kiri. Isi: nama, **Terlambat** bila terlambat, capaian ("Hanya dipantau" untuk KPI yang tidak dinilai), realisasi, target, penanggung jawab, **Isi realisasi**, periode, task tertaut, lalu aturan hitungnya. Tampilan yang sama dipakai di KPI saya. |
| `knowledge/$id` | Dokumen layar penuh, tanpa pola halaman detail ini; lihat [Knowledge: dokumen di editor penuh](screen-patterns.md#knowledge-dokumen-di-editor-penuh). |
| `reviews/$reviewId` | Bukan halaman: mengalihkan ke `tasks/$taskId`, tempat keputusan diambil. |
| `org/divisions/$divisionId` | Halaman **Divisi › Tim**, saudara dari halaman objective dan anggota divisi, dengan bingkai divisi yang sama (bar atas dan tab dengan jumlah; lihat [Divisi](screen-patterns.md#divisi-objective-kpi-dan-editor-bobot)). Main: tim yang dibatasi; tim diubah di sheet `?team=ID`. |
| User | Belum ada route detail (`/users` adalah daftar). Bila dibuat: header nama, role, status; fakta email dan divisi; **Ubah role** dengan konfirmasi; main berisi aktivitas dari audit; tanpa header halaman di dalam sheet. |
| Event audit | Belum ada route detail (`/audit` adalah daftar). Bila dibuat: header aksi dan entitas, waktu di zona organisasi; fakta aktor, request ID yang bisa disalin, entitas tertaut; main berisi sebelum dan sesudah; hanya lihat. |
