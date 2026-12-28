# 0058. Empat belas pemangkasan fitur

Status: Diterima (keputusan pemilik, 2026-12-23), diganti sebagian oleh
[0060](0060-ubah-task-langsung-dan-review-di-detail-task.md),
[0061](0061-informasi-tampil-hanya-bila-berguna.md), [0062](0062-perlu-review-hanya-di-task.md), dan
[0065](0065-halaman-divisi-berpusat-pada-misi.md)

Bagian yang diganti 0060: dialog **Ubah** task, dan halaman review sebagai tempat memutuskan. Keduanya
dihapus; task diubah di tempatnya dan review diputuskan di Detail task.

Bagian yang diganti 0061: baris **Salin ID** di C23.

Bagian yang diganti 0065: C11 (dialog gabungan visi dan misi) dan [Urutan misi](#urutan-misi).

Keputusan ini mengganti sebagian ADR berikut. Bagian lain dari setiap ADR tetap berlaku.

| ADR | Bagian yang diganti |
|---|---|
| [0002](0002-if-match-pada-hapus.md) | `deleteProjectTemplate` |
| [0016](0016-struktur-kerja-divisi-objective-kpi-task.md) | Project dari template |
| [0017](0017-standar-api-rest.md) | `POST /api/v1/events` |
| [0023](0023-hak-akses-struktur-kerja.md) | Hak menautkan knowledge ke KPI dan task |
| [0026](0026-tailwind-shadcn-dan-gaya-aplikasi-lama.md) | Preset tone |
| [0034](0034-papan-task-sebagai-tampilan-daftar-task.md) | Papan di Divisi › Task dan dialog keputusan review saat kartu diseret |
| [0035](0035-kpi-saya-halaman-sendiri-dan-daftar-task-satu-kolom.md) | Catatan tentang tab **Halaman terbuka** |
| [0036](0036-dokumen-knowledge-langsung-di-editor.md) | **Link to work** dan **Used in** |
| [0037](0037-review-opsional-dan-urutan-papan-task.md) | Papan di Divisi › Task dan task dari template project |
| [0040](0040-halaman-tugas-papan-tim.md) | Divisi › Task yang tetap memakai Daftar, dan tab ruang kerja |
| [0042](0042-notifikasi-in-app.md) | `POST /me/notifications/read-all` |
| [0044](0044-lampiran-task-dan-layanan-berkas.md) | Notifikasi `attachment_added` |
| [0046](0046-tenggat-dan-tugas-berulang.md) | Tautan knowledge yang belum disalin ke tugas berulang |
| [0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md) | Tipe project dan template project sebagai data acuan organisasi |
| [0050](0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md) | Halaman terbuka, grup **Tema** di menu akun, durasi proyek yang disembunyikan, dan timer di rail |
| [0051](0051-blok-work-dan-kotak-masuk.md) | Setelan, jumlah, dan daftar task di panel Work; filter, **Hapus**, menu klik kanan, ikon aksi, dan dua aksi massal di Kotak masuk |
| [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md) | Setelan batas tampil **Disematkan** dan **Hapus** notifikasi |
| [0053](0053-status-backlog-terhambat-dan-ditolak-gabungan.md) | Kolom standar di papan Divisi › Tugas |
| [0054](0054-nomor-task-dan-prefix-divisi.md) | Template project sebagai jalur pembuatan task |
| [0055](0055-sub-task-menggantikan-checklist.md) | Konsekuensi untuk template project |

Jawaban P1 di [rencana implementasi](../plans/implementasi-workspace-dan-work.md#pertanyaan-terbuka)
(endpoint durasi tetap ada) juga diganti.

## Konteks

Beberapa fitur punya dua atau tiga jalan untuk pekerjaan yang sama, dan beberapa setelan serta
endpoint tidak dipakai. Setiap jalan tambahan menambah kontrol di layar, kode, dan aturan yang harus
dijaga. Pemilik memilih dua belas pemangkasan, lalu menambah dua: template project (ke-13) dan
tautan knowledge ke pekerjaan (ke-14). Pemilik juga menyembunyikan timer untuk sementara; itu bukan
pemangkasan dan dicatat di [Disembunyikan sementara](#disembunyikan-sementara). Kode C1 sampai C23 di
bawah adalah nomor usulan; nomor yang tidak tercantum tidak dipangkas oleh keputusan ini.

## Keputusan

Pemilik memutuskan empat belas pemangkasan berikut:

| Kode | Yang dihapus | Yang hilang bagi user | Pengganti |
|---|---|---|---|
| C1 | Halaman Divisi › Tugas (`/division/tasks`) dan tab **Tugas** di halaman Divisi | Daftar task terbuka divisi dengan filter status dan urutan; papan kedua untuk divisi yang sama | **Tugas** (`/tasks`) untuk divisi aktif. Daftar dengan **Status** dan **Urutkan** tetap ada di Detail project. |
| C2 | Warna organisasi (tone) di **Organisasi › Pengaturan** | Admin tidak bisa memilih warna aksen | Satu palet, yaitu `forest`. Tema terang, gelap, dan sistem per user tetap ada. |
| C3 | Strip **Halaman terbuka**, sheet, sematan tab, setelannya, dan daftar tab di server | Daftar halaman terbuka yang ikut di semua perangkat | **Terakhir dibuka** di menu akun, di semua lebar layar; tab browser; **Disematkan** dan **Diikuti** |
| C4 | Setelan bagian panel Work, jumlah per baris, daftar task yang bisa dibuka, dan baris **Tanpa proyek** | Kustomisasi panel dan pratinjau task di panel | Panel tetap: **Disematkan**, **Kotak masuk**, tiga view, dan proyek aktif menurut nama atau urutan seret |
| C5 | Di Kotak masuk: ikon aksi saat hover, menu klik kanan, filter dan chip, **Hapus**, **Arsipkan yang sudah dibaca**, dan **Arsipkan tugas selesai** | Menyaring notifikasi dan menghapusnya permanen; dua jalan cepat ke aksi baris | Satu menu ⋯ di setiap baris. **Arsipkan** menggantikan **Hapus**. **Tandai semua dibaca** dan **Arsipkan semua** tetap ada. |
| C8 | Entri menu ⋯ Detail task yang mengulang kontrol status, dan tiga entri ubah yang terpisah | Tidak ada fungsi yang hilang | Kontrol status dan tombol aksi utama; satu entri **Ubah** yang membuka satu dialog |
| C9 | Tampilan **Per periode** di Divisi › KPI | Realisasi semua KPI per bulan dalam satu matriks | Filter **Perlu realisasi**, tabel periode di Detail KPI, dan **KPI saya** |
| C10 | Kode, route, dan endpoint tanpa pemakai: `/knowledge/new`, dua pengalihan lama ke halaman ubah, model navigasi lama, `POST /events`, dan `POST /me/notifications/read-all` | Tidak ada | — |
| C11 | Dialog gabungan **Ubah visi dan misi**; ubah nama divisi dari halaman Divisi | Mengubah visi dan semua misi sekaligus, dan mengurutkan ulang misi | **Ubah visi**, **Tambah misi**, dan menu per misi; **Ubah nama divisi** di menu baris **Organisasi › Divisi** |
| C14 | Grup **Tema** di menu akun, dan menu tema serta bahasa di luar halaman masuk | Mengganti tema tanpa membuka Pengaturan saya | **Pengaturan saya**. Halaman masuk tetap punya pilihan bahasa dan tema. |
| C17 | Tipe project di project dan template, `GET /project-types`, dan `GET /dashboard/durations` | Pengelompokan project per tipe dan data durasi per tipe | Nama project |
| C23 | Enam jalan ganda kecil, dirinci di bawah | Beberapa pintasan dan notifikasi lampiran baru | Dirinci di bawah |
| Ke-13 | Template project: halaman daftar, detail, buat, dan ubah; pilihan **Template** saat membuat project; lima operasi `/project-templates` | Membuat project yang langsung berisi task dengan tenggat menurut tanggal mulai | Tidak ada. Project dibuat kosong, lalu task ditambahkan di project. |
| Ke-14 | Tautan knowledge ke task, KPI, objective, dan project | Lihat [Tautan knowledge](#tautan-knowledge) | Tidak ada. Dokumen dicari di **Pengetahuan**. |

Rincian C23:

| Yang dihapus | Pengganti |
|---|---|
| **Ajukan atas nama PIC** di menu ⋯ Detail task | Pindah ke **Dalam review** lewat kontrol status, untuk semua yang boleh mengajukan |
| Dialog keputusan review saat menyeret kartu di papan | Keputusan di halaman review atau lewat kontrol status Detail task |
| **Salin ID** di menu ⋯ pada halaman yang juga punya bagian **Info** | **Salin ID** di bagian **Info**. Saat diterapkan tidak ada halaman yang punya keduanya, jadi tidak ada yang berubah. Kemudian [0061](0061-informasi-tampil-hanya-bila-berguna.md) menghapus **Salin ID** dari menu ⋯ dan dari **Info**. |
| Tautan knowledge per task di template project | Tidak ada. Template project dan tautan knowledge dihapus seluruhnya (ke-13 dan ke-14). |
| Daftar task per KPI di Detail objective | Daftar task di Detail KPI |
| Notifikasi **Lampiran baru** (`attachment_added`) | Komentar di task; lampiran tetap tampil di Detail task |

### Urutan misi

Urutan misi tidak bisa lagi diubah di aplikasi. Misi baru masuk paling bawah, dan mengubah atau
mengarsipkan satu misi tidak mengubah urutan misi lain. Tombol **Naik** dan **Turun** tidak ditambahkan.
`PATCH /divisions/{id}` masih menyimpan `missions` menurut urutan yang dikirim.

### Template project

- Project dan task yang pernah dibuat dari template tidak berubah.
- Form project baru tetap berisi divisi, nama, deskripsi, dan tanggal mulai dan selesai, dengan validasi
  yang sama. **Wajibkan review tugas** dihapus oleh [0062](0062-perlu-review-hanya-di-task.md).
- Template impor KPI dari Excel dan template dokumen knowledge adalah fitur lain dan tetap ada.

### Tautan knowledge

Yang dihapus:

- bagian knowledge dengan aksi menautkan dan melepas di Detail task, Detail KPI, Detail objective, dan
  Detail project, termasuk knowledge yang diwarisi task dari KPI atau project;
- **Link knowledge** di menu baris KPI;
- **Link to work** di editor dan menu dokumen, serta **Used in** di panel **Info** dokumen.

Yang tetap:

- dokumen knowledge, pencarian, editor, berbagi, versi, komentar, dan template dokumen;
- knowledge sebagai **Bukti hasil** realisasi KPI ([0045](0045-bukti-realisasi-kpi.md)), dengan
  perilaku yang sama;
- tautan biasa di dalam dokumen, termasuk tautan ke halaman Palemo.

Tautan tidak pernah memberi hak baca, jadi hak akses ke dokumen dan pekerjaan tidak berubah.

## Disembunyikan sementara

Pemilik menyembunyikan timer untuk sementara. Berbeda dengan pemangkasan di atas, kodenya tetap ada.

- **Yang tidak tampil**: timer di rail dan laci ponsel, bagian **Waktu** di Detail task dan sheet task,
  dan pesan status yang menyebut timer. Web tidak memanggil operasi time entry mana pun.
- **Yang tetap**: `features/time-tracking`, operasi API, tabel `time_entries`, otorisasi, dan aturan
  server yang menghentikan timer. Label audit dan filter untuk time entry tetap terbaca.
- **Cara menampilkannya lagi**: ubah `timeTrackingShown` menjadi `true` di
  `web/src/features/time-tracking/visibility.ts`. Semua tempat timer memakai konstanta itu. Tidak ada
  setelan atau variabel lingkungan untuk ini.

Timer yang sedang berjalan saat disembunyikan:

- Timer tetap terbuka di server. User tidak melihatnya dan tidak bisa menghentikannya dari web.
- Server menghentikannya saat task dipindah ke Selesai atau Ditolak, review menutup task, task dihapus,
  user dikeluarkan dari PIC task, project diselesaikan atau dibatalkan, atau user dinonaktifkan.
- Batas 12 jam hanya diperiksa saat user itu memanggil operasi timer, dan tidak ada job latar untuk itu.
  Tanpa kejadian di atas, timer tetap terbuka melewati 12 jam sampai timer ditampilkan lagi.
- Waktu yang tercatat paling lama 12 jam, karena waktu selesai dibatasi pada waktu mulai + 12 jam.

## Pilihan teknis

Bagian ini berisi pilihan teknis saat penerapan, bukan keputusan pemilik. Semuanya bisa diubah tanpa
mengubah tabel di atas.

### Penyimpanan Terakhir dibuka

- Daftar disimpan di `localStorage` dengan kunci
  `palemo-recent-pages:<tenant>:<user>:<divisi aktif, atau none>`, sehingga setiap divisi punya
  daftarnya sendiri dan daftar tidak ikut ke perangkat lain.
- Setiap entri hanya berisi id route, id record di path, `division` untuk halaman Kinerja, dan waktu
  kunjungan. Judul, teks pencarian, dan filter tidak disimpan. Halaman yang dibuka dari daftar ini
  tampil tanpa filter sebelumnya.
- Paling banyak 7 entri disimpan dan 6 ditampilkan. Halaman yang sedang dibuka tidak ditampilkan.
- Judul diambil dari cache atau endpoint detail saat menu dibuka. Record yang dijawab `403` atau `404`
  tidak ditampilkan dan entrinya dihapus.
- Semua daftar dihapus saat keluar, keluar dari semua perangkat, dan sesi berakhir. Daftar milik akun
  lain dihapus saat user memuat aplikasi.
- Dokumen knowledge tidak masuk daftar ini. Halaman **Knowledge** punya **Terakhir dibuka** sendiri.

### Pilihan lain

- **Dialog Ubah task**: semua perubahan dikirim dalam satu `PATCH` dengan `If-Match`, sehingga tidak ada
  yang tersimpan sebagian. Setiap isian tampil menurut izin dan status task. **Perlu review** ikut di
  dialog ini.
- **Ubah prefix nomor task**: tetap di menu ⋯ header divisi, karena tombol di header melebihi lebar
  layar 360 px.
- **Papan**: kartu yang hanya boleh diputuskan pemirsa tidak bisa diseret, sama seperti kartu lain yang
  tidak boleh ia pindahkan.
- **Panel Proyek**: menampilkan paling banyak 50 project aktif. Urutan seret yang sudah tersimpan tetap
  dipakai.
- **`include_periods` di `GET /kpis`**: dihapus bersama C9 karena tidak punya pemakai lain.
- **Tautan di editor**: `Ctrl+K` membuka dialog tautan milik Wordcraft. Penulis menempelkan alamat
  halaman; pekerjaan tidak lagi bisa dipilih dari daftar.
- **`projects.source`**: nilai `template` pada project lama tidak diubah. Project baru selalu bernilai
  `manual`. Tidak ada aturan yang membaca kolom ini; nilainya hanya tampil di log audit.
- **Draf kosong**: draf knowledge kosong yang punya tautan dulu dipertahankan saat penulisnya menutup
  editor. Kini draf itu dihapus seperti draf kosong lain. Draf kosong yang menjadi bukti KPI tetap
  dipertahankan.
- **Hak baca bukti KPI**: aturan yang dulu dipakai bersama tautan pindah ke `internal/knowledgeref`
  tanpa perubahan perilaku.
- **Data ke-13 dan ke-14**: migrasi `000084` menghapus `project_templates` dan `projects.template_id`;
  migrasi `000085` menghapus `knowledge_links`.
- **Data C1 sampai C23**: migrasi `000078` sampai `000083` menghapus tabel dan kolom yang tidak dipakai, serta
  notifikasi `attachment_added` yang sudah ada.
- **Log audit**: event lama tidak diubah. Label untuk tone, tipe project, preferensi tab, template
  project, dan tautan knowledge tetap ada agar event itu terbaca. Filter **Templat proyek** juga tetap
  ada untuk menemukan event lama. Event itu tidak menautkan ke halaman template.

## Konsekuensi

- Ini perubahan kontrak API yang tidak kompatibel. C1 sampai C23 menghapus delapan operasi: `getWorkspaceTabs`,
  `replaceWorkspaceTabs`, `countTasks`, `recordEvent`, `markAllMyNotificationsRead`,
  `deleteMyNotifications`, `listProjectTypes`, dan `getDashboardDurations`.
- Template project dan tautan knowledge menghapus 13 operasi: lima di `/project-templates` dan delapan
  `…/knowledge-links`. Field `template_id`, `knowledge_links`, `related_knowledge`, dan `linked_targets`
  serta izin `manage_templates` dan `can_link_knowledge` ikut hilang. `POST /projects` dengan
  `template_id` ditolak dengan `422`.
- Menjalankan mundur migrasi mengembalikan struktur tabel, bukan isinya. Isi template dan semua tautan
  knowledge tidak kembali. Bila ada project dari template, migrasi mundur `000084` membuat satu baris
  "Removed template" yang sudah berstatus terhapus per organisasi agar project itu tetap sah.
- URL halaman yang dihapus menampilkan **Halaman tidak tersedia**. `/knowledge/new` dibaca sebagai id
  dokumen dan menampilkan pesan dokumen tidak tersedia. `/projects/templates` dibaca sebagai id project
  dan menampilkan **Proyek tidak tersedia**.
- Notifikasi yang diarsipkan tetap mengikuti retensi 90 dan 180 hari di
  [0042](0042-notifikasi-in-app.md).
- Bila urutan misi, durasi per tipe project, warna organisasi, template project, atau tautan knowledge
  dibutuhkan lagi, fitur itu perlu keputusan baru.
