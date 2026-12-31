# Halaman detail

Halaman detail menampilkan satu record: task, project, objective, KPI, knowledge, atau divisi. Aturan di bagian ini melengkapi [Navigasi dan arsitektur informasi](navigation.md#navigasi-dan-arsitektur-informasi)
dan [Form dan field](forms.md#form-dan-field). Bila batas angka berbeda, batas di kedua bagian itu yang
berlaku, dan disebut di aturannya. Riset pendukung ada di
[riset IA dan penulisan UI](../../apps/web/research/ia-and-ui-writing.md).

Periksa setiap aturan di layar yang berjalan pada 360 px dan 1280 px, mode terang dan gelap, dengan
keyboard dan sentuhan, dengan role yang relevan. Temuan berikut tergolong tinggi: aksi yang terlihat
tetapi ditolak backend tanpa alasan, isian yang hilang saat konflik `412`, keberadaan record tanpa
akses yang terungkap, daftar anak atau aktivitas tanpa batas, dan detail tanpa
[kerangka bersama](detail-pages-data-and-navigation.md#kerangka-detail-bersama).

## Struktur

### Satu header detail

- **Lakukan**: satu header di bar halaman berisi judul dan status yang perlu ditindak. Satu aksi bisnis utama
  berupa tombol teks. Tombol **Aktivitas** (bila record punya aktivitas) di samping aksi utama. Aksi
  sekunder di menu **Lainnya**, diurutkan menurut prioritas. Menu tanpa
  aksi tidak tampil. **Dibuat oleh** dan waktu dibuat atau diubah ada di bawah panel **Properti**, atau
  di bagian **Info** yang terlipat (`DetailInfo`) bila panel tidak muat; **Info** tanpa isi tidak tampil. ID record dan **Salin ID** tidak ada di halaman
  detail; ID hanya bisa disalin di Log audit ([ADR 0061](../decisions/0061-informasi-tampil-hanya-bila-berguna.md)).
- **Jangan**: beberapa tombol primary di header; aksi bisnis berupa ikon saja di atas 640 px; header halaman
  lengkap di dalam sheet atau dialog; ID record sebagai teks di header.
- **Cek**: header berisi tepat satu tombol primary. Tombol ikon saja hanya untuk aksi generik
  (menu). Buka setiap sheet dan dialog dari detail: tidak ada breadcrumb atau header kedua.
- **Sumber**: [SAP Fiori object page](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/usage),
  [Atlassian page header](https://atlassian.design/components/page-header/usage),
  [Jira watch, share, and comment](https://support.atlassian.com/jira-software-cloud/docs/watch-share-and-comment-on-an-issue/).
- **Status**: V

### Ringkasan fakta kunci

- **Lakukan**: fakta kunci paling banyak 5 pasangan label-nilai sebagai `<dl>` di panel **Properti**, atau di
  bawah judul bila panel tidak muat, diurutkan menurut prioritas agar bisa dipotong di ponsel. Satu KPI atau status boleh tampil
  lebih besar. Aksi per baris punya nama aksesibel yang menyebut field ("Ubah penanggung jawab"). Setiap fakta
  tampil sekali di halaman.
- **Jangan**: lebih dari 5 pasangan; data tabular atau daftar di strip fakta;
  mengulang status header di strip.
- **Cek**: hitung pasangan di 1280 px. Di DevTools, elemennya `<dl>`. Pembaca layar membaca nama
  aksi baris dengan lengkap.
- **Sumber**: SAP Fiori object page,
  [Trailhead customize the user interface](https://trailhead.salesforce.com/content/learn/modules/lex_migration_customization/lex_migration_customization_layouts_ui),
  [GOV.UK summary list](https://design-system.service.gov.uk/components/summary-list/).
- **Status**: V

### Isi utama dan panel metadata

- **Lakukan**: isi utama satu kolom. Deskripsi objective ada di bawah capaian, tanpa judul bagian, lalu tabel
  KPI, dengan rincian di kanan. Halaman KPI satu kolom. Keduanya juga dibaca di
  [panel samping](screen-patterns.md#panel-samping) dengan isi yang sama. Di Detail project, deskripsi ada di atas daftar task. Panel **Properti** 260 px di
  kanan yang bisa ditutup. Properti kosong tidak tampil. Di Detail task, properti kosong ada di **Tambah
  properti** ([0063](../decisions/0063-susunan-detail-task.md)). Papan project memakai seluruh lebar isi (lihat
  [Papan task](screen-patterns.md#papan-task)).
- **Jangan**: aksi final (Setujui, Tolak, Simpan) di panel samping; field kosong yang tampil penuh
  satu per satu.
- **Cek**: di 1280 px, tombol Simpan dan aksi final tidak ada di kolom samping. Record dengan banyak
  field kosong tetap ringkas.
- **Sumber**: [SLDS layout](http://spring-20.lightningdesignsystem.com/guidelines/layout/),
  SAP Fiori object page,
  [M3 supporting pane](https://m3.material.io/foundations/layout/canonical-examples/supporting-pane),
  [Jira configure the layout of the work item](https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout/).
- **Status**: V

### Urutan bagian menurut frekuensi

- **Lakukan**: urutkan bagian dari yang paling sering dipakai role itu. Field terpenting (PIC atau
  penanggung jawab, tenggat) di atas. Tampilkan hanya informasi yang relevan dengan role dan tugasnya.
- **Jangan**: menampilkan semua field API di detail; bagian yang jarang dipakai di atas bagian kerja
  harian.
- **Cek**: untuk role utama layar, bagian pertama di bawah fakta kunci adalah yang dipakai dalam
  tugas hariannya (lihat [Pola layar](screen-patterns.md#pola-layar)).
- **Sumber**: SAP Fiori object page, [Atlassian tabs](https://atlassian.design/components/tabs/usage),
  [Asana task pane redesign](https://asana.com/inside-asana/task-pane-redesign).
- **Status**: V

## Bagian dan tab di dalam detail

### Bagian dulu, tab hanya bila berat

- **Lakukan**: secara bawaan, satu halaman gulir dengan bagian berjudul (mis. Ringkasan, KPI,
  Risiko, Aktivitas). Tab hanya bila ada minimal 2 bagian independen berisi daftar panjang atau yang
  berat dimuat.
- **Jangan**: tab untuk record sederhana; tab untuk data yang perlu dilihat atau dibandingkan
  bersamaan; status atau penghambat di tab sekunder.
- **Cek**: setiap tab berisi daftar panjangnya sendiri. Status dan aksi utama terlihat dari tab mana
  pun.
- **Sumber**: SAP Fiori object page,
  [GitHub about pull requests](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests),
  [Carbon tabs](https://carbondesignsystem.com/components/tabs/usage/).
- **Status**: V

### Aturan tab di dalam detail

- **Lakukan**: header, status, fakta kunci, dan aksi utama berada di atas garis tab. Paling banyak 4
  tab (lihat [Tab dan halaman saudara](navigation-pages-and-settings.md#tab-dan-halaman-saudara)). Label 1–2 kata dengan hitungan,
  mis. `Tasks (12)` / `Task (12)`. Tab tercermin di URL. Di ponsel, tab yang tidak muat mengikuti
  [Tab yang tidak muat menjadi select atau bagian bertumpuk](navigation-pages-and-settings.md#tab-yang-tidak-muat-menjadi-select-atau-bagian-bertumpuk).
- **Komponen**: kontrol segmen (Papan/Daftar/Kalender, Minggu/Bulan, Daftar/Peta, Menunggu/Diputuskan
  di Antrean review, tab Notifikasi) memakai `Tabs` shadcn, dengan ikon dan hitungan
  opsional.
- **Jangan**: tab terpotong; tab sebagai navigasi ke halaman lain.
- **Cek**: di 360 px dan 320 px, semua tab terlihat tanpa terpotong. Refresh di tab kedua tetap di
  tab itu.
- **Sumber**: Atlassian tabs, Carbon tabs,
  [Apple HIG segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls),
  SAP Fiori object page.
- **Status**: V

## Mengedit di detail

### Model edit sesuai ukuran

- **Lakukan**: pilih model edit menurut jumlah field:
  - satu field: inline edit per field, dengan Simpan dan Batal terlihat, Enter menyimpan, Esc
    membatalkan, dan teks panjang tidak tertutup saat blur. Pengecualian: deskripsi task tersimpan
    otomatis ([Deskripsi task](screen-patterns.md#deskripsi-task));
  - satu field pilihan atau tanggal di Detail task: popover di desktop, drawer di ponsel; tersimpan saat
    dipilih, dengan toast **Urungkan** (lihat [Detail task](screen-patterns.md#detail-task));
  - grup kecil (paling banyak 4 field, lihat [Penempatan form](forms.md#penempatan-form)): sheet atau
    responsive dialog;
  - lebih banyak, atau perlu link langsung: mode edit dengan layout yang sama dan bar Simpan dan
    Batal yang sticky, atau halaman edit (`.../edit`) dengan fokus awal di field wajib kosong
    pertama.
- **Jangan**: bagian yang berpindah tempat saat masuk mode edit; inline edit di dalam form; sheet
  untuk edit beberapa bagian.
- **Cek**: masuk dan keluar mode edit: posisi bagian tidak bergeser (Layout Shift Regions). Inline
  edit: Enter dan Esc bekerja. Setiap form edit tercantum di tabel penempatan form dengan tempat
  yang sama.
- **Sumber**: [Atlassian inline edit](https://atlassian.design/components/inline-edit/usage),
  SAP Fiori object page,
  [Apple HIG sheets](https://developer.apple.com/design/human-interface-guidelines/sheets).
- **Status**: V

### Setelah simpan, kembali ke tempat yang sama

- **Lakukan**: setelah edit, kembali ke detail dan bagian yang sama. Perubahan judul dan deskripsi
  masuk ke aktivitas dan log audit (aktor, tenant, entitas, request ID, sebelum dan sesudah).
- **Jangan**: kembali ke awal halaman atau ke daftar; perubahan judul atau deskripsi tanpa jejak.
- **Cek**: edit bagian di bawah layar lalu simpan: tampilan tetap di bagian itu, dan perubahan
  muncul di aktivitas.
- **Sumber**: [GOV.UK check answers](https://design-system.service.gov.uk/patterns/check-answers/),
  [GitHub editing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/editing-an-issue).
- **Status**: V

### Konflik versi selalu terlihat

- **Lakukan**: setiap `PATCH` membawa `If-Match` (API membalas `412` bila basi dan `428` bila
  tidak ada). Tampilan `412` mengikuti [Error dari API](forms.md#error-dari-api): pesan yang menyebut objek
  dan siapa yang mengubah (bila diketahui), tombol **Muat versi terbaru**, dan isian user tetap
  terlihat agar bisa disalin.
- **Jangan**: perubahan terakhir menimpa diam-diam; membuang isian user; error generik untuk konflik
  versi.
- **Cek**: buka record di dua tab, simpan di tab A, lalu simpan di tab B. Pesan konflik tampil, isian
  tab B tetap ada, dan tab Network menunjukkan `412`.
- **Sumber**: [MDN 412 Precondition Failed](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/412),
  [SAP Fiori draft handling](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/draft-handling).
- **Status**: V

### Aksi berisiko dengan konfirmasi

- **Lakukan**: hapus yang tidak bisa dipulihkan selalu memakai `AlertDialog` dengan judul yang menyebut aksi
  dan objek, dan tombol bernama aksinya (lihat
  [Teks kosong, error, konfirmasi, dan toast](ui-messages.md#teks-kosong-error-konfirmasi-dan-toast)).
  Menutup atau mengarsipkan memakai alasan yang dipilih, dicatat di log audit, dan endpoint aksinya
  idempoten (`Idempotency-Key`). Meninggalkan halaman dengan perubahan belum disimpan memunculkan
  dialog (lihat [Perubahan belum tersimpan](forms.md#perubahan-belum-tersimpan)).
- **Pengecualian**: hapus task langsung berjalan karena punya **Urungkan**
  ([Konfirmasi dan urungkan](interaction-and-motion.md#konfirmasi-dan-urungkan)).
- **Jangan**: Ya/Tidak atau OK untuk konfirmasi destruktif; perubahan kritis sekali klik tanpa
  konfirmasi dan tanpa **Urungkan**.
- **Cek**: setiap aksi hapus, tutup, atau arsip meminta konfirmasi berlabel aksi atau menawarkan **Urungkan**. Tekan dua kali
  dengan cepat: tab Network menunjukkan satu `Idempotency-Key`.
- **Sumber**: SAP Fiori draft handling, SAP Fiori object page,
  [GitHub closing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/administering-issues/closing-an-issue).
- **Status**: V

### Keputusan di bar bawah hanya di Detail task

- **Lakukan**: aksi final yang butuh meninjau seluruh isi (setujui, minta revisi, tolak) berada di
  bar bawah yang sticky di Detail task, hanya bagi yang boleh memutuskan review yang menunggu.
  Aksi lain berada di header.
- **Jangan**: bar aksi sticky di detail lain; aksi final di menu **Lainnya**.
- **Cek**: di Detail task dengan review yang menunggu, bar keputusan selalu terlihat saat
  hasil kerja digulir. Detail lain
  tidak punya bar bawah selain mode edit.
- **Sumber**: SAP Fiori object page.
- **Status**: V
