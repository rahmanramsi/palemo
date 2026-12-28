# 0046. Notifikasi tenggat dan tugas berulang

Status: Diterima, diganti sebagian oleh [0053](0053-status-backlog-terhambat-dan-ditolak-gabungan.md), [0055](0055-sub-task-menggantikan-checklist.md), dan [0058](0058-dua-belas-pemangkasan-fitur.md)

Bagian yang diganti 0058: rencana menyalin tautan knowledge ke tugas berulang. Tautan itu dihapus.

## Konteks

Staff punya pekerjaan rutin, misalnya laporan harian, mingguan, atau bulanan, yang seharusnya muncul
sendiri di papan Tugas setiap periode (skenario S8). Staff juga perlu diingatkan task yang tenggatnya
dekat (skenario S9). Rancangan awalnya ada di
[riset kolaborasi task](../../web/research/task-collaboration.md) bagian A8, B10, dan gelombang 4.
Notifikasi in-app sudah ada ([0042](0042-notifikasi-in-app.md)).

Pemilik produk belum menjawab apakah organisasi butuh kalender libur. Gelombang ini memakai keputusan
bawaan: belum ada kalender libur, seri boleh melewati Sabtu dan Minggu, dan semua tanggal memakai zona
waktu organisasi.

## Keputusan

### Seri tugas berulang

- Tabel `recurring_series` (RLS `ENABLE` dan `FORCE`) menyimpan templat task dan aturan pengulangan
  sebagai kolom terstruktur, bukan string RRULE:

  | Kolom | Isi |
  |---|---|
  | `frequency` | `daily`, `weekly`, atau `monthly` |
  | `weekdays` | Hari ISO 1 (Senin) sampai 7 (Minggu); wajib untuk `weekly` |
  | `month_day` | Tanggal 1 sampai 31; wajib untuk `monthly` |
  | `non_working_day_rule` | `none` atau `next_working_day` |
  | `start_date`, `end_date` | Rentang kejadian; `end_date` kosong berarti tanpa akhir |
  | `due_offset_days` | Jarak hari dari tanggal kejadian ke tenggat task, 0 sampai 31 |
  | `last_occurrence_date` | Tanggal kejadian terakhir yang sudah dibuat |

- Templat berisi judul, deskripsi, prioritas, PIC (urutan dengan PIC utama pertama), reviewer, dan
  `review_required`, sama dengan isi dialog **Create task**.
- Setiap kejadian adalah task baru di status To do. Task membawa `recurring_series_id` dan
  `occurrence_date`. Unique index `(tenant_id, recurring_series_id, occurrence_date)` dan
  `INSERT … ON CONFLICT DO NOTHING` menjamin satu task per seri per tanggal.
- Mengubah seri hanya memengaruhi kejadian berikutnya. Task yang sudah dibuat adalah task biasa.
  Menghapus task kejadian tidak menghentikan seri dan tidak membuat ulang task untuk tanggal itu.
- Seri berakhir (`ended_at`, `end_reason`) bila:
  - dihentikan oleh pengguna (`stopped`);
  - project-nya selesai, dibatalkan, atau dihapus (`project_closed`);
  - KPI atau objective-nya dihapus (`parent_removed`);
  - divisinya diarsipkan atau dihapus (`division_archived`);
  - `end_date` sudah lewat (`end_date`).

### Aturan tanggal

- Bulanan dengan tanggal 29 sampai 31 jatuh pada hari terakhir bulan yang lebih pendek. Tanggal 31
  berarti "hari terakhir bulan".
- `next_working_day` memajukan kejadian pada Sabtu atau Minggu ke Senin berikutnya. Dua kejadian yang
  jatuh pada hari yang sama, misalnya Sabtu dan Minggu seri harian, membuat satu task.
- Semua tanggal dihitung di `Tenant.timezone`. Kolom ini sudah ada dengan default `Asia/Jakarta`,
  sehingga gelombang ini tidak menambah default baru.

### Penjadwal

- Job periodik `recurring_tick` berjalan setiap 15 menit dan saat API mulai. Untuk setiap tenant, job
  ini:
  1. mengakhiri seri yang induknya tidak aktif atau `end_date`-nya lewat;
  2. mencari seri yang punya kejadian jatuh tempo hari ini dan memasukkan job
     `recurring_occurrence` per `(series_id, tanggal)` dengan `UniqueOpts.ByArgs`;
  3. setelah pukul 06.00 waktu organisasi, memasukkan job `collab_due_soon` per `(tenant, tanggal)`.
- `recurring_occurrence` mengunci baris seri, memeriksa ulang bahwa tanggal itu masih kejadian yang
  jatuh tempo, memeriksa induk, lalu membuat task. Job yang berjalan dua kali atau setelah restart
  tidak membuat task kedua.
- Setelah downtime, penjadwal hanya membuat kejadian terakhir yang jatuh tempo, tidak mengejar semua
  kejadian yang terlewat.
- PIC yang bukan lagi anggota aktif divisi dan reviewer yang tidak lagi memenuhi syarat dibuang dari
  task kejadian. Audit `task.create` mencatat id yang dibuang.

### Notifikasi tenggat

- Jenis baru `due_tomorrow` dan `due_today` untuk PIC task terbuka (To do, In progress, In review,
  Needs revision) yang tenggatnya besok atau hari ini, di divisi yang tidak diarsipkan.
- Satu pernyataan `INSERT … SELECT` per tenant per hari. `source_id` diturunkan dari
  `md5(task_id, due_date, kind)`, sehingga job yang berjalan ulang tidak menggandakan notifikasi.
  Bila tenggat berubah, tanggal baru menghasilkan notifikasi baru.
- Notifikasi tenggat tidak punya pelaku (`actor_id` kosong). PIC selalu boleh membaca task-nya, jadi
  tidak perlu pemeriksaan izin per penerima.

### Hak akses

- Membuat seri memakai aturan yang sama dengan membuat task (`task.create`, atau hak isi realisasi
  KPI untuk seri di bawah KPI), termasuk pemeriksaan PIC dan reviewer.
- Membaca seri memakai `task.read` pada divisinya. Mengubah dan menghentikan seri memakai
  `task.manage`: pembuat seri, supervisor divisi, manager, atau admin (`can_manage`).
- Satu organisasi paling banyak punya 500 seri aktif (`409 recurring_series_limit`).

### Audit

`recurring_series.create`, `.update`, dan `.end` dengan nilai sebelum dan sesudah. Task kejadian
dicatat sebagai `task.create` dengan aktor sistem, kecuali task hari ini yang dibuat bersama seri,
yang memakai aktor pembuat seri.

## Penyimpangan dari riset

- **Tanggal bulanan 29 sampai 31 ditawarkan.** Riset menyarankan tanggal 1 sampai 28 ditambah "hari
  terakhir bulan". Keputusan bawaan gelombang ini memindahkan tanggal 29 sampai 31 ke hari terakhir
  bulan, sehingga satu field tanggal cukup dan tidak ada tanggal yang dilewati.
- **Harian hari kerja diganti opsi "Skip Saturday and Sunday".** Opsi ini berlaku untuk semua
  frekuensi, sehingga seri bulanan yang jatuh pada akhir pekan juga bisa dipindah. Nilai
  `next_working_day` disimpan sebagai aturan, bukan daftar hari, agar kalender libur kelak bisa ikut
  menentukan hari kerja tanpa mengubah seri yang ada.
- **Label, checklist, dan tautan knowledge belum disalin.** Templat mengikuti isi dialog **Create
  task**. Field ini bisa ditambah ke `recurring_series` tanpa mengubah kejadian yang sudah dibuat.
- **Pembuat seri belum diberi tahu saat PIC dibuang.** Id yang dibuang dicatat di audit. Notifikasi
  untuk pembuat seri dijadwalkan bersama kebutuhan Supervisor (gelombang 5).
- **Kejadian baru tidak memicu notifikasi `task_assigned`.** PIC sudah tahu seri itu, dan notifikasi
  harian akan menenggelamkan notifikasi lain. Task muncul di papan Tugas, dan `due_today` memberi
  tahu PIC pada hari tenggatnya.
- **Daftar seri aktif tanpa cursor.** `GET /recurring-series` mengembalikan paling banyak 500 seri
  aktif, sesuai batas per organisasi.

## Konsekuensi

- Tugas rutin muncul di papan Tugas pada pagi periodenya, paling lambat 15 menit setelah tengah malam
  waktu organisasi, dan tidak tergandakan setelah restart.
- Seri yang lupa dihentikan tetap menumpuk task terlambat. Daftar **Recurring** di halaman Tugas dan
  batas 500 seri aktif membatasi dampaknya.
- Bila kalender libur ditambahkan, definisi hari kerja di `next_working_day` ikut berubah untuk semua
  seri yang memakainya. Bila sebagian seri hanya ingin melewati akhir pekan, tambahkan nilai aturan
  baru, misalnya `next_weekday`.
- Notifikasi tenggat dikirim sekali sehari setelah pukul 06.00. Task yang dibuat setelah job hari itu
  berjalan dengan tenggat hari ini tidak mendapat `due_today`.
