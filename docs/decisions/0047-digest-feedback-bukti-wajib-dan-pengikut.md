# 0047. Digest tim, feedback realisasi, bukti wajib, dan pengikut task

Status: Diterima

## Konteks

Gelombang 1 sampai 4 kolaborasi task melayani Staff: komentar, mention, follow, notifikasi in-app
([0042](0042-notifikasi-in-app.md), [0043](0043-komentar-follow-dan-mention-task.md)), lampiran
([0044](0044-lampiran-task-dan-layanan-berkas.md)), bukti realisasi KPI
([0045](0045-bukti-realisasi-kpi.md)), serta notifikasi tenggat dan tugas berulang
([0046](0046-tenggat-dan-tugas-berulang.md)). Gelombang 5 di
[riset kolaborasi task](../../web/research/task-collaboration.md) (bagian A4, A9, B11, dan
gelombang 5) menambahkan kebutuhan atasan:

- digest tim in-app sekali sehari;
- feedback tercatat pada realisasi KPI tanpa menolaknya;
- setelan "bukti wajib" per KPI;
- menambahkan pengikut lain ke task dan memberi tahu pengikut saat status task berubah.

Semua kebutuhan memakai mekanisme notifikasi yang sudah ada: outbox River `collab_notify`, tabel
`notifications`, dan Inbox. Tidak ada mekanisme kedua.

## Keputusan

### Notifikasi dengan subjek

- `notifications.task_id` boleh kosong. Kolom baru `kpi_id`, `division_id`, `digest_scope`
  (`division` atau `organization`), `task_status`, `overdue_count`, dan `review_count`.
- Kolom generated `subject_id = coalesce(task_id, kpi_id, division_id, tenant_id untuk digest
  organisasi)` menjadi kunci grup Inbox. Index `notifications_subject_idx (tenant_id, recipient_id,
  subject_id)` menggantikan `notifications_group_idx`.
- Constraint memastikan kombinasi kolom sesuai jenisnya: task untuk jenis task, `kpi_id` untuk
  `kpi_feedback`, `division_id` atau `digest_scope = organization` untuk `team_digest`, dan
  `task_status` hanya untuk `task_status_changed`.
- `NotificationGroup` di API membawa `subject_type` (`task`, `kpi`, `division`, `organization`) dan
  `subject_id`. `markMyNotificationsRead` menerima `subject_ids` (paling banyak 100), menggantikan
  `task_ids`. Ini perubahan kontrak yang disengaja; klien web sudah ikut diubah.
- Saat Inbox dibaca, subjek diperiksa ulang: task dengan aturan baca task, KPI dengan `kpi.read`,
  divisi dengan cakupan dashboard pembaca, dan digest organisasi hanya untuk yang melihat semua
  divisi. Subjek yang tidak lagi terbaca tampil tanpa judul dan tidak dihitung sebagai belum dibaca.

### Digest tim

- Job `collab_team_digest` per `(tenant, tanggal)` dengan `UniqueOpts.ByArgs`. `recurring_tick`
  memasukkannya setelah pukul 07.00 waktu organisasi, sehingga digest dibuat sekali per hari.
- Satu pernyataan `INSERT … SELECT` per tenant:
  - **Supervisor** mendapat satu digest per divisi aktif yang ia supervisi (`digest_scope =
    division`).
  - **Manager** mendapat satu digest organisasi (`digest_scope = organization`).
  - **Admin dan Staff** tidak mendapat digest.
- Isinya angka saat digest dibuat:
  - `overdue_count`: task terbuka yang lewat tenggat, dengan aturan yang sama dengan
    `DashboardOverdueTasks` (tanpa task project yang tidak aktif);
  - `review_count`: review menunggu yang bisa diputuskan penerima menurut pool reviewer, tanpa review
    atas pekerjaannya sendiri.
- Digest dengan kedua angka nol tidak dibuat. `source_id` diturunkan dari `md5(penerima, tanggal,
  cakupan, divisi)`, sehingga job yang berjalan ulang tidak menggandakan digest.
- Baris Inbox digest membuka daftar terkait: supervisor ke **Overdue tasks** divisinya, manager ke
  **Performance** (perbandingan divisi, tempat daftar task terlambat per divisi dibuka). Bila hanya
  ada review menunggu, keduanya membuka **Review queue**.

### Feedback realisasi KPI

- Tabel `kpi_checkin_feedback` (RLS `ENABLE` dan `FORCE`): `kind` (`evidence_missing` atau `note`),
  `note` (1 sampai 1000 karakter; wajib untuk `note`), `created_by`, `created_at`. Feedback tidak
  bisa diubah atau dihapus, dan ikut terhapus bersama realisasinya.
- `POST /kpis/{kpi_id}/checkins/{checkin_id}/feedback` (wajib `Idempotency-Key`). Hak
  `kpi.feedback`: supervisor divisi KPI, manager, dan admin; tahun lalu hanya admin
  (`KpiPermissions.can_give_feedback`). PIC yang staff tidak bisa memberi feedback.
- Paling banyak 50 feedback per realisasi (`409 feedback_limit_reached`).
- Feedback tidak mengubah nilai atau versi realisasi.
- Semua yang boleh membaca KPI boleh membaca feedback (`GET …/feedback`, terbaru dulu, paling banyak
  50). `KpiCheckin.feedback_count` dipakai sebagai penanda di tabel periode.
- PIC KPI, kecuali pemberi feedback, mendapat notifikasi `kpi_feedback` yang membuka Detail KPI.
- Audit `kpi.checkin_feedback_add` mencatat jenis, id realisasi, dan ukuran serta hash catatan,
  bukan teksnya.

### Bukti wajib

- Kolom `kpis.evidence_required` (default `false`) diatur di form KPI oleh yang boleh mengubah
  definisi KPI (supervisor divisi, manager, admin). Perubahan dicatat di audit `kpi.update`.
- Bila aktif, API menolak realisasi tanpa bukti dengan kode `evidence_required`:
  - `upsertKpiCheckin` tanpa bukti hidup setelah bukti `evidence` di body ditambahkan → 422;
  - `updateKpiCheckin` pada realisasi tanpa bukti → 422;
  - menghapus bukti terakhir dari realisasi → 409.
- Supaya realisasi baru bisa disimpan bersama bukti dalam satu request, `KpiCheckinUpsert.evidence`
  menerima paling banyak 10 bukti: tautan, knowledge, atau berkas yang lebih dulu diunggah lewat
  `POST /kpis/{kpi_id}/evidence-uploads`. Berkas unggahan hanya bisa dipakai oleh pengunggahnya,
  sekali, dan dihapus otomatis bila tidak dipakai dalam 24 jam.
- Dialog **Record actual** menandai bagian **Evidence** sebagai wajib dan menolak penyimpanan tanpa
  bukti sebelum mengirim request.

### Pengikut lain

- `GET /tasks/{task_id}/followers` (pembaca task), `PUT` dan `DELETE
  /tasks/{task_id}/followers/{user_id}`. Hak `task.followers`: PIC task, supervisor divisi, dan admin.
- Orang yang ditambahkan harus bisa membaca task (422 `user_id` `not_allowed`). Kandidatnya sama
  dengan kandidat mention.
- Pengikut tambahan disimpan dengan alasan `added` dan `added_by`. Orang yang sudah mengikuti atas
  kemauan sendiri (`manual`) tetap `manual`. Menghapus pengikut mematikan follow-nya, sama dengan
  berhenti mengikuti.
- Audit `task.follower_add` dan `task.follower_remove`, hanya bila ada perubahan.

### Notifikasi perubahan status

- Setiap perubahan status task (papan, ubah task, ajukan review, keputusan review) memasukkan event
  `task_status_changed` lewat outbox yang sama.
- Penerimanya pengikut dengan alasan `manual` atau `added` yang tidak membisukan follow, masih bisa
  membaca task, dan bukan pelaku.

## Penyimpangan dari riset

- **Status hanya untuk pengikut eksplisit.** Riset menyebut "notifikasi status ke follower". Pengikut
  otomatis (pembuat, PIC, reviewer, pemberi komentar, yang di-mention) tidak menerimanya, supaya
  perilaku Staff tidak berubah dan Inbox tidak penuh oleh perpindahan kartu. Staff yang menekan
  **Follow** sendiri ikut menerimanya, karena ia memilih mengikuti.
- **Manager tidak mengelola pengikut.** Brief gelombang menyebut PIC, supervisor, dan admin. Manager
  tetap bisa mengikuti task sendiri.
- **Endpoint tambahan.** Riset hanya menyebut `PUT …/followers/{user_id}` dan `POST …/feedback`.
  Gelombang ini menambah `GET` dan `DELETE` pengikut, `GET` feedback, dan
  `POST /kpis/{kpi_id}/evidence-uploads`, karena bukti wajib perlu bisa disimpan bersama realisasi
  baru tanpa membuat realisasi kosong lebih dulu.
- **Impor KPI tidak memeriksa bukti wajib.** Impor Excel mengisi realisasi massal tanpa bukti. Bukti
  wajib berlaku untuk isian lewat aplikasi; impor tetap dibatasi hak impor manager dan admin.
- **Digest memakai kolom notifikasi, bukan tabel sendiri.** Angkanya disimpan di baris notifikasi,
  sehingga Inbox, dedupe, dan retensi tetap satu mekanisme.
- **Belum dikerjakan:** batas pengisian per periode (SE Kepala BKN 18/2024) dan notifikasi untuk
  pembuat seri saat PIC kejadian dibuang ([0046](0046-tenggat-dan-tugas-berulang.md)).

## Konsekuensi

- Supervisor dan manager menerima paling banyak satu digest per divisi atau organisasi per hari, dan
  hanya bila ada task terlambat atau review menunggu.
- Feedback memberi jejak tertulis tanpa alur persetujuan; realisasi tetap dihitung.
- KPI dengan bukti wajib tidak bisa diisi tanpa bukti lewat aplikasi, termasuk oleh supervisor dan
  admin.
- Klien yang masih mengirim `task_ids` ke `markMyNotificationsRead` mendapat 422.
- Grup Inbox lama tetap berfungsi karena `subject_id` dihitung dari `task_id` yang sudah ada.
