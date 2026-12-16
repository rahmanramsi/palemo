# Riset: filter, urutan, dan pencarian task untuk Palemo v2

Status: riset. Keputusan yang diambil dari riset ini ada di
[ADR 0039](../../docs/decisions/0039-filter-urutan-task-di-daftar-dan-papan.md). Tanggal akses
semua sumber: 2026-12-16.

Konteks: pemilik produk menilai UI task terlalu penuh. Dokumen ini membandingkan cara Trello, Asana,
Linear, Jira, ClickUp, dan monday.com menyajikan filter, urutan, pengelompokan, pencarian, dan
tampilan tersimpan di daftar dan papan task. Hasilnya dipakai untuk menentukan fitur filter mana
yang wajib di layar task Palemo: **Pekerjaan saya** (daftar per tenggat dan papan), daftar dan papan
task project, serta **Task** divisi.

Batas yang dipakai sebagai pembanding berasal dari
[ux-clarity-principles.md](ux-clarity-principles.md): paling banyak 5 pilihan utama per area,
paling banyak 2 tingkat disclosure, paling banyak 3 tombol terlihat di toolbar, dan yang sering
dipakai ada di tingkat pertama.

## Cara membaca

Label bukti:

- **[resmi]**: halaman help center atau dokumentasi vendor yang dibaca langsung.
- **[cuplikan]**: teks halaman vendor yang hanya terbaca lewat cuplikan mesin pencari, karena
  halaman dirender dengan JavaScript atau menolak akses.
- **[forum]**: forum komunitas milik vendor. Jawaban staf ditandai; selain itu bukti lemah.
- **[inferensi]**: kesimpulan penulis, bukan pernyataan sumber.
- **tidak terdokumentasi**: tidak ditemukan di sumber primer. Jangan dianggap ada atau tidak ada.

## Batas verifikasi

- Artikel Asana **My Tasks**, **Board view**, **Manage and prioritize your tasks**, dan
  **Save views as tabs** tidak termuat (halaman Salesforce menampilkan "Check your Internet
  connection"), baik lewat alat pengambil halaman maupun browser. Isinya hanya dari cuplikan.
- Artikel Trello **Filtering for cards on a board** terbaca, tetapi daftar opsi anggota dan tenggat
  hanya ada di gambar. Opsi "No members" dan "Overdue" hanya dikonfirmasi lewat forum.
- Halaman ClickUp dan monday.com menolak alat pengambil halaman (403) dan dibaca lewat browser.
  Artikel ClickUp **Saving view filters** tidak dibuka; isinya dari cuplikan.
- Jira: tidak ada halaman Jira Cloud saat ini yang menjelaskan kolom pencarian di board.
  Buktinya berasal dari halaman Jira Work Management lama yang kini dialihkan (cuplikan).
- Linear: dokumentasi filter tidak menyebut opsi "No assignee" untuk filter. Buktinya hanya entri
  changelog (cuplikan).
- Filter di URL hanya didokumentasikan resmi oleh Linear. Untuk vendor lain statusnya diambil dari
  forum atau ditandai tidak terdokumentasi. Tidak ada pengujian langsung di aplikasi.

## Ringkasan

| Fitur | Trello | Asana | Linear | Jira | ClickUp | monday.com |
|---|---|---|---|---|---|---|
| Filter PIC | ✓ | ✓ (maks. 5 orang) | ✓ | ✓ avatar, multi | ✓ | ✓ ikon orang |
| Tanpa PIC | sebagian [forum] | tidak terdokumentasi | sebagian (changelog) | ✓ Unassigned | tidak terdokumentasi | tidak terdokumentasi |
| Hanya saya | tidak terdokumentasi | ✓ Just my tasks | ✓ My issues | ✓ Only my work items | ✓ Me Mode | ✓ filter orang dinamis |
| Tenggat | ✓ [forum: overdue, hari/minggu/bulan] | ✓ Due this week | ✓ tanggal relatif | ✓ rentang | ✓ Today & Earlier | ✓ |
| Status | sebagian (selesai/belum) | sebagian (selesai/belum) | ✓ | ✓ | ✓ | ✓ |
| Label | ✓ | ✓ (custom field) | ✓ | ✓ | ✓ tag, tanpa tag | ✓ |
| Project/induk | ✗ (per board) | tidak terdokumentasi | ✓ | ✓ Parent | ✓ Location | ✗ (per board) |
| Prioritas | ✗ | ✓ (custom field) | ✓ | ✓ | ✓ | ✓ |
| Selesai/arsip | ✓ | ✓ Incomplete | ✓ | ✓ status | ✓ Show closed, Archived | ✓ |
| Penyajian | tombol Filter, "Clear filters" | tombol Filter + quick filter | menu Filter, formula bisa diedit | bar filter + tombol Filter | tombol Filters + modal | pencarian, orang, Filter, "Clear all" |
| AND/OR | any/exact match | AND | ✓ advanced | JQL | ✓ bersarang | ✓ grup |
| Urutan | ✓ permanen | ✓ multi | ✓ | tidak terdokumentasi | ✓ multi | ✓ multi |
| Kelompok | ✗ | ✓ + subgrup | ✓ + subgrup | ✓ satu atribut | ✓ | ✓ |
| Cari di board | sebagian (kata kunci di filter) | tidak terdokumentasi | ✓ Cmd/Ctrl F | ✓ [cuplikan] | ✓ | ✓ |
| Tampilan tersimpan | sebagian (pencarian) | ✓ tab | ✓ | ✓ saved filter | ✓ | ✓ |
| Filter di URL | sebagian [forum] | ✗ [forum, staf 2019] | ✓ filter utama | tidak terdokumentasi | tidak terdokumentasi | tidak terdokumentasi |
| Filter sama daftar↔papan | ✓ tetap antar view | tidak terdokumentasi (per tab) | ✓ [inferensi] | ✓ | ✗ per view [inferensi] | tidak terdokumentasi |

---

## 1. Trello

**Filter.** Board punya kategori kata kunci, anggota, status kartu, tenggat, label, dan aktivitas.
Kata kunci mencari di nama kartu dan custom field. Status kartu: "Marked as complete" dan
"Not marked as complete". Pilihan "Any match" menampilkan kartu yang cocok dengan salah satu opsi
per bagian; "Exact match" mewajibkan semua opsi cocok [resmi, Filtering for cards on a board].
Opsi "No members", "Overdue", "No due dates", dan tenggat hari/minggu/bulan berikutnya hanya
dikonfirmasi lewat forum, termasuk laporan bug bahwa "Overdue" dan "No due dates" tidak bisa
dipilih bersamaan [forum; jira.atlassian.com TRELLO-1817].

**Penyajian.** Ikon **Filter cards**, pintasan `f`. Hapus lewat **Clear filters** di atas board
atau tombol `x` [resmi].

**Urutan dan kelompok.** Urutkan daftar lewat menu daftar: "Alphabetical, due date, date created,
etc". Urutan ini **permanen**: "There isn't a way to undo the sorting of a list other than to move
cards back to their original position manually" [resmi, Sort cards in a list]. Di Table view,
urutan manual lewat drag hanya tersedia "when no filters or sorting is applied" [resmi]. Board
tidak punya pengelompokan selain daftar.

**Pencarian.** Kata kunci ada di dalam panel filter, bukan kolom terpisah [resmi].

**Tampilan tersimpan.** Tidak ada untuk filter board. Yang ada "Save search queries" untuk
pencarian lintas board [resmi, Search, filter, and custom views].

**URL dan persistensi.** Filter "will stay in place until you dismiss it", juga saat pindah ke view
lain seperti Calendar, setelah refresh, dan setelah logout [resmi]. Filter di URL (`?filter=`)
hanya dilaporkan di forum; dokumentasi resmi tidak menyebutnya [forum].

**Daftar↔papan.** Filter tetap saat pindah view [resmi]. Table view punya filter label, anggota, dan
tenggat sendiri, khusus Premium/Enterprise [resmi].

## 2. Asana

**Filter.** Tombol **Filter** di toolbar project membuka quick filter dan **+ Add filter**,
termasuk custom field. Beberapa filter bisa aktif sekaligus [resmi, List view]. Quick filter yang
disebut di forum: "Incomplete tasks", "Just my tasks", "Due this week"; filter ini digabung dengan
AND [forum, jawaban staf]. Filter Assignee boleh berisi sampai 5 orang; di My Tasks, filter
Assignee dan Just my tasks tidak tersedia karena semua task sudah milik user [forum, pengumuman
produk]. Opsi "tanpa assignee" tidak terdokumentasi.

**Penyajian.** Tombol Filter dan Sort berubah biru saat aktif [resmi]. Tidak ada keterangan chip.

**Urutan.** Tombol **Sort**: tenggat, alfabet, custom field; bisa lebih dari satu urutan dan dibalik.
Klik header kolom untuk mengurutkan cepat [resmi]. Metadata "Created on" dan "Last modified on"
bisa dipakai untuk urutan dan filter [resmi]. Di My Tasks, drag tidak tersedia saat diurutkan
menurut tenggat [cuplikan, My Tasks].

**Kelompok.** **Group** menurut section, assignee, tenggat, atau custom field, dengan opsi
**Show empty groups** [resmi]. Board bisa diberi subgrup sebagai baris [cuplikan, Board view].

**Pencarian di board.** Tidak terdokumentasi.

**Tampilan tersimpan.** **Save view** menyimpan tata letak; "filter and sort options will not be
saved unless you click on Save view". View bisa disimpan sebagai tab baru [resmi]. My Tasks juga
punya tab tersimpan dengan filter, urutan, dan kelompok sendiri [resmi, Views in My tasks].

**URL.** Permintaan agar URL memuat filter dan urutan dibuka 16 Mei 2019. Staf menjawab "it is not
possible to do that in Asana at this time" dan kemudian tanpa jadwal. Tidak ada staf yang
menyatakan fitur ini rilis sampai posting terakhir (14 Des 2023) [forum]. Tab tersimpan disebut
sebagai cara memutar oleh partner, bukan staf [forum].

**Daftar↔papan.** Tidak terdokumentasi; filter melekat pada tab view [inferensi].

## 3. Linear

**Filter.** Menu filter (pintasan `F`). Mengetik nama properti, misalnya status atau nama user,
langsung menampilkannya sebagai pilihan filter. Properti: assignee, status, label, project,
prioritas, dan tanggal (dibuat, selesai, dibatalkan, dan lainnya) [resmi, Filters]. Tanpa label:
pilih semua label lalu ubah operator ke "does not include" [resmi]. Filter tanpa assignee disebut
di changelog [cuplikan]. **Advanced filter** menggabungkan AND/OR bersarang dan dipilih dari menu
filter [resmi, changelog 2026-02-13].

**Penyajian.** Setiap filter aktif berupa formula yang operator dan nilainya bisa diklik untuk
diubah [resmi].

**Urutan dan kelompok.** Di **Display options**: layout daftar atau papan; kelompok menurut
status, assignee, project, prioritas, cycle, label, atau tanpa kelompok; subgrup; urutan Status,
Manual, Priority, Last created, Last updated, Due date, Link count, bisa dibalik kecuali Manual;
properti yang tampil di kartu [resmi, Display options]. Perubahan berlaku untuk user sendiri;
**Set as default** menyimpannya untuk workspace [resmi]. "Board views and List view cannot be
ordered independently" [resmi, Board layout].

**My issues.** Tab assigned, created, subscribed, dan aktivitas terbaru. Assigned memakai kelompok
**Focus**: pekerjaan mendesak, blocker, cycle, aktif, lalu backlog dan selesai [resmi, My issues].

**Pencarian di board.** "Type `Cmd/Ctrl` `F` to search for issues within the current view";
berlaku sebagai filter sementara, Esc menghapusnya [resmi, Search].

**Tampilan tersimpan.** Ikon simpan muncul setelah minimal satu filter ditambahkan; view bisa
dibagikan ke workspace atau tim, punya pemilik, dan bisa dilanggani [resmi, Custom views].

**URL.** "The applied filters are also reflected in the browser URL." Hanya filter utama; display
options, quick filter, dan filter Insights tidak ikut [resmi, Filters]. Tautan view bisa membawa
filter sementara [resmi, Custom views].

**Daftar↔papan.** `Cmd/Ctrl` `B` berpindah layout di view yang sama [resmi]. Karena layout adalah
display option dari view yang sama, filter ikut terbawa [inferensi].

## 4. Jira

**Filter.** Filter tersedia di daftar, board, kalender, dan timeline: assignee, kategori, rentang
tanggal (start dan due), label, parent, prioritas, reporter, status, tim, work type, dan custom
field. Assignee punya opsi **Unassigned** [resmi, Filter work items]. Bar filter board menampilkan
Assignee (avatar, bisa lebih dari satu), Epic/Parent, Label, dan Work type, dan filter baru muncul
setelah berlaku untuk minimal satu item [resmi, Show or hide work items]. Custom filter (dulu quick
filter) berbasis JQL dibuat admin; bawaannya "Only my work items" (`assignee = currentUser()`) dan
"Recently updated" [resmi, Configure custom filters]. Quick filter dan filter lain tidak bisa
dipakai bersamaan [resmi].

**Penyajian.** Hapus lewat **Filter** → "Clear selection" atau (x) di samping field [resmi].
Custom filter bisa ditampilkan sebagai tombol lewat **View settings**, per user [resmi].

**Urutan dan kelompok.** Group menurut status, prioritas, assignee, kategori, epic, atau subtask,
satu atribut, dan "visible to you only" [resmi, Organize your board]. Urutan board tidak
terdokumentasi di halaman yang dibaca.

**Pencarian di board.** Ketik nama atau key di kolom pencarian board, atau pakai quick filter
[cuplikan, Jira Work Management lama; juga aplikasi Android/iOS].

**Tampilan tersimpan.** Pencarian bisa disimpan sebagai filter dan dibagikan ke user, space, atau
grup [resmi, What is a saved search]. Admin bisa menyimpan konfigurasi tampilan sebagai default
board tanpa menimpa preferensi user [resmi].

**URL dan persistensi.** "Your filter will persist when navigating between views and different
spaces" [resmi]. Filter di URL tidak terdokumentasi.

## 5. ClickUp

**Toolbar.** Views control bar berisi Group, Show subtasks, Columns, Filter, Show closed tasks,
Filter by assignee, Me Mode, Search, dan Customize [resmi, The views control bar].

**Filter.** Assignee, created by, archived, custom field, dependency, location/list, prioritas,
status, tag (termasuk tanpa tag), follower, dan tanggal (due, start, created, updated, closed,
done) [resmi, Use filters to search tasks]. Tip: "Today & Earlier" menampilkan task terlambat dan
jatuh tempo hari ini [resmi, Filter tasks in Board View]. Filter bisa dicampur dengan AND/OR,
bersarang, atau dibangun dengan AI [resmi]. Filter tanpa assignee tidak terdokumentasi. Saat filter
status, prioritas, tenggat, atau tag aktif, task baru otomatis mendapat nilai itu [resmi].

**Urutan.** Banyak field, termasuk due date, priority, date updated, date created, assignee,
status, dan task name; bisa multi. "Dragging and dropping tasks inside of a group is disabled when
sorting tasks in List view" [resmi, Sort tasks in List view].

**Pencarian di board.** "Search for matching keywords in the task title, text Custom Fields, or
task IDs in List, Board, and Table views" [resmi].

**Tampilan tersimpan.** Filter tersimpan pribadi dan workspace, opsional termasuk urutan
[cuplikan, Saving view filters]. Pengaturan disimpan per view [resmi, Sort tasks in List view].

**URL.** Ada "Copy link to view" [cuplikan, Intro to the Views Bar]. Apakah filter sementara ikut
dalam tautan tidak terdokumentasi.

**Daftar↔papan.** List dan Board adalah view terpisah dengan pengaturan masing-masing, jadi filter
tidak otomatis terbawa [inferensi].

## 6. monday.com

**Filter.** Empat cara: kolom pencarian (kiri atas, kolom yang dicari bisa dipilih), filter orang
(ikon orang), quick suggested filter (ikon **Filter**, dengan jumlah item di samping setiap opsi),
dan advanced filter (panah di samping ikon Filter) [resmi, The Board Filters]. Quick dan advanced
filter mulai paket Standard [resmi]. Advanced filter: kolom, kondisi, nilai; AND atau OR; grup;
filter AI [resmi, Advanced board filters]. Filter orang **dinamis** membuat satu view yang
menampilkan item milik siapa pun yang membukanya [resmi]. "Next week" berarti Senin sampai Minggu
berikutnya, bukan tujuh hari terakhir [resmi]. Filter "orang kosong" tidak terdokumentasi.

**Penyajian.** **Clear all** di kanan atas menu filter [resmi]. Fitur "Bring it back": item baru
di view terfilter otomatis diberi nilai filter [resmi].

**Urutan dan kelompok.** Sort dengan subsort, group by kolom apa pun, dan Kanban yang kartunya bisa
diurutkan [cuplikan].

**Tampilan tersimpan.** **Save to this view** atau **Save as new view** [resmi].

**URL.** Pemilik board bisa membagikan view secara publik dengan tautan [cuplikan, How to share a
board view publicly]. Filter sementara di URL tidak terdokumentasi.

---

## 7. Pola lintas aplikasi

1. **Semua aplikasi punya satu titik masuk Filter.** Penyajian dua tingkat (tombol lalu panel atau
   menu) sudah memenuhi batas 2 tingkat disclosure. Builder AND/OR selalu diletakkan di tingkat
   kedua atau ketiga (Linear advanced, monday panah, ClickUp nested).
2. **"Hanya saya" ada di semua aplikasi kecuali Trello** (Asana, Jira, ClickUp, monday, Linear
   My issues). Bentuknya tombol atau pilihan pertama di filter orang.
3. **Pilih banyak nilai dalam satu filter (OR) adalah standar**, bukan fitur lanjutan: avatar Jira,
   "Any match" Trello, 5 assignee Asana, quick filter monday. Antarfilter digabung dengan AND.
4. **"Tanpa PIC" hanya terdokumentasi jelas di Jira** (Unassigned). "Tanpa label" ada di ClickUp
   dan Linear (lewat "does not include"). Tetap relevan untuk Palemo karena task boleh tanpa PIC.
5. **Pencarian di board umum**: Linear, Jira, ClickUp, monday. Trello menaruhnya di dalam panel
   filter.
6. **Urutan bertabrakan dengan urutan manual.** Asana, ClickUp, dan Trello Table menonaktifkan drag
   saat diurutkan; Trello bahkan mengurutkan secara permanen; Linear tidak memisahkan urutan board
   dan daftar.
7. **Filter di URL bukan pola umum yang terdokumentasi.** Hanya Linear yang resmi. Pola yang lebih
   sering adalah filter yang **diingat per user** (Trello, Jira) atau disimpan di view (Asana,
   ClickUp, monday).
8. **Tampilan tersimpan ada di semua aplikasi**, biasanya untuk tim dengan banyak project. Linear
   dan Asana memisahkan perubahan pribadi dari default bersama.
9. **Prioritas selalu bisa difilter**, tetapi di Palemo prioritas jarang tampil.

## 8. Rekomendasi untuk Palemo

Toolbar daftar dan papan task: **kolom Cari**, tombol **Filter**, dan pengalih **Daftar | Papan**.
Ini tiga kontrol, sesuai batas toolbar. Urutan daftar lewat header kolom (pola Asana dan ClickUp),
bukan tombol keempat. Di bawah toolbar, filter aktif tampil sebagai chip.

| Fitur | Keputusan | Alasan |
|---|---|---|
| Satu tombol **Filter** yang membuka panel | wajib | Pola semua aplikasi; dua tingkat disclosure; satu tombol toolbar |
| Filter PIC dengan **Saya** di urutan pertama | wajib | "Hanya saya" ada di 5 dari 6 aplikasi; Supervisor dan Manager memakainya di task divisi dan project. Di **Pekerjaan saya** filter PIC tidak ditampilkan (pola Asana My Tasks) |
| **Tanpa PIC** di filter PIC | wajib | Jira Unassigned; Supervisor perlu menemukan task yang belum ditugaskan |
| Tenggat: Terlambat, Hari ini, Minggu ini, Tanpa tenggat | wajib | Asana "Due this week", ClickUp "Today & Earlier", Trello overdue/no dates. "Minggu ini" = Senin–Minggu, dijelaskan di tooltip (pola monday) |
| Filter label (per divisi) | wajib | Ada di semua aplikasi |
| Filter project/induk (project, KPI, mandiri) | wajib di **Pekerjaan saya** dan **Task** divisi; tidak tampil di layar project | Jira Parent, ClickUp Location, Linear Project. Di layar project nilainya selalu sama |
| Filter status | wajib di daftar; tidak di papan | Kolom papan sudah status. Selesai dan ditolak tersembunyi secara default dan muncul lewat filter status (pola Asana Incomplete, ClickUp Show closed) |
| Pilih banyak nilai per filter (OR di dalam filter, AND antarfilter) | **wajib** untuk PIC, label, status | Standar di Jira, Trello, Asana, monday; panel dengan kotak centang tidak menambah kontrol |
| Filter aktif sebagai chip yang bisa dihapus + **Hapus semua** | wajib | Jira (x) per field dan Clear selection, monday Clear all, Trello Clear filters |
| Kolom **Cari** (judul) di daftar dan papan | wajib | Linear, Jira, ClickUp, monday |
| Filter sama saat pindah Daftar↔Papan | wajib | Jira dan Trello mempertahankan filter antarview; di Palemo keduanya satu layar |
| Status filter di URL | wajib | Linear resmi; memungkinkan tombol kembali dan tautan Supervisor→Staff. Ini pilihan Palemo, bukan pola mayoritas |
| Urutan daftar: tenggat, terbaru, judul | wajib, hanya di daftar | Asana, ClickUp, Linear. Papan tetap urutan manual karena urutan otomatis menonaktifkan drag di aplikasi lain |
| Filter diingat per user setelah meninggalkan layar | nanti | Trello dan Jira melakukannya; URL sudah menutup kebutuhan awal |
| Tampilan tersimpan | nanti | Ada di semua aplikasi, tetapi layar Palemo sudah dibagi per role dan konteks; bookmark URL cukup dulu |
| Kelompok kustom selain kelompok tenggat **Pekerjaan saya** | nanti | Semua aplikasi punya, tetapi menambah tingkat kontrol |
| Filter prioritas | nanti | Prioritas jarang tampil di Palemo |
| Tombol preset (quick filter) | nanti | Jira dan Asana memakainya, tetapi menambah tombol toolbar; **Saya** dan tenggat di panel sudah menutup kasus utama |
| Jumlah item di samping opsi filter | nanti | Pola monday; berguna, tetapi butuh query hitung per opsi |
| Task baru mengikuti filter aktif | nanti | ClickUp dan monday; perlu aturan untuk PIC dan label |
| Builder AND/OR | tidak | Hanya di tingkat lanjut Linear, ClickUp, monday; melanggar batas pilihan dan disclosure |
| Bahasa query (JQL) | tidak | Khusus Jira dan dibuat admin; tidak cocok untuk Staff |

### Temuan yang menentukan rekomendasi

- **Pilih banyak nilai termasuk wajib.** Semua aplikasi yang terdokumentasi mengizinkan beberapa
  orang atau label dalam satu filter. Panel kotak centang justru lebih sederhana dari pilihan
  tunggal.
- **Filter di URL tidak didukung oleh bukti mayoritas.** Hanya Linear yang mendokumentasikannya.
  Asana secara eksplisit tidak (jawaban staf 2019, belum ada kabar rilis). Rekomendasi tetap wajib
  karena murah dan membantu berbagi tautan, tetapi alasannya pilihan produk, bukan benchmark.
- **"Saya" di filter PIC.** Ini pola paling konsisten di aplikasi pembanding.
- **Urutan hanya untuk daftar.** Urutan otomatis di papan bertabrakan dengan urutan kartu manual.
- **Filter project/induk tidak perlu di layar project.**

## Sumber

Semua diakses 2026-12-16.

**Trello**

- https://support.atlassian.com/trello/docs/filtering-for-cards-on-a-board/ [resmi]
- https://support.atlassian.com/trello/docs/search-filter-and-custom-views/ [resmi]
- https://support.atlassian.com/trello/docs/sorting-lists/ [resmi]
- https://support.atlassian.com/trello/docs/single-board-table-view/ [resmi]
- https://support.atlassian.com/trello/docs/viewing-all-of-your-cards/ [resmi]
- https://jira.atlassian.com/browse/TRELLO-1817 [forum/pelacak bug vendor, cuplikan]
- https://community.atlassian.com/forums/Trello-questions/Filter-for-cards-not-assigned-to/qaq-p/855278 [forum, cuplikan]
- https://community.atlassian.com/forums/Trello-questions/Is-there-a-free-way-to-save-a-Trello-filter/qaq-p/2970036 [forum, cuplikan]

**Asana**

- https://help.asana.com/s/article/list-view?language=en_US [resmi]
- https://help.asana.com/s/article/views-in-my-tasks?language=en_US [resmi]
- https://help.asana.com/s/article/my-tasks?language=en_US [cuplikan]
- https://help.asana.com/s/article/board-view?language=en_US [cuplikan]
- https://forum.asana.com/t/multi-filtering-on-my-tasks-list-board-and-calendar-views/546106 [forum, pengumuman produk, cuplikan]
- https://forum.asana.com/t/bring-back-the-my-incomplete-tasks-quick-filter-in-projects/384782 [forum, cuplikan]
- https://forum.asana.com/t/just-my-tasks-filter-does-not-work-correctly/482191 [forum, cuplikan]
- https://forum.asana.com/t/update-url-to-reflect-state-of-board-filter-sort-etc-to-make-a-specific-view-shareable/50006 [forum, jawaban staf]

**Linear**

- https://linear.app/docs/filters [resmi]
- https://linear.app/docs/display-options [resmi]
- https://linear.app/docs/custom-views [resmi]
- https://linear.app/docs/my-issues [resmi]
- https://linear.app/docs/board-layout [resmi]
- https://linear.app/docs/search [resmi]
- https://linear.app/changelog/2026-02-13-advanced-filters-and-share-issues-in-private-teams [resmi]
- https://linear.app/docs/assigning-issues [cuplikan]

**Jira**

- https://support.atlassian.com/jira-software-cloud/docs/filter-work-items/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/show-or-hide-issues-on-your-board/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/configure-quick-filters/ [cuplikan]
- https://support.atlassian.com/jira-software-cloud/docs/organize-your-board/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/customize-your-view-of-the-board-and-backlog/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/what-is-a-saved-search/ [resmi]
- https://support.atlassian.com/jira-software-cloud/docs/search-for-work-items-in-a-project/ [resmi]
- https://support.atlassian.com/jira-work-management/docs/view-a-projects-issues [cuplikan; kini 404]

**ClickUp**

- https://help.clickup.com/hc/en-us/articles/35368731425175-The-views-control-bar [resmi]
- https://help.clickup.com/hc/en-us/articles/6308875427223-Use-filters-to-search-tasks [resmi]
- https://help.clickup.com/hc/en-us/articles/6310208036503-Filter-tasks-in-Board-View [resmi]
- https://help.clickup.com/hc/en-us/articles/6310352825751-Sort-tasks-in-List-view [resmi]
- https://help.clickup.com/hc/en-us/articles/6311659064983-Saving-view-filters [cuplikan]
- https://help.clickup.com/hc/en-us/articles/19063083658135-Intro-to-the-Views-Bar [cuplikan]

**monday.com**

- https://support.monday.com/hc/en-us/articles/360003624660-The-Board-Filters [resmi]
- https://support.monday.com/hc/en-us/articles/25722908508946-Advanced-board-filters [resmi]
- https://support.monday.com/hc/en-us/articles/4452237638546-Group-your-board-by-anything [cuplikan]
- https://support.monday.com/hc/en-us/articles/360001381699-How-to-sort-columns-and-items [cuplikan]
- https://support.monday.com/hc/en-us/articles/360000661379-The-Kanban-View [cuplikan]
- https://support.monday.com/hc/en-us/articles/360009695080-How-to-share-a-board-view-publicly [cuplikan]
