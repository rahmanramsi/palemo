# 0042. Notifikasi in-app

Status: Diterima, diganti sebagian oleh [0050](0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md),
[0051](0051-blok-work-dan-kotak-masuk.md), [0058](0058-dua-belas-pemangkasan-fitur.md), dan
[0081](0081-bilah-samping-daftar-dan-pembaca.md)

Bagian yang diganti 0081: letaknya. Lonceng ada di bilah samping dengan titik, dan halamannya bernama
**Notifikasi**.

Bagian yang diganti 0058: `POST /me/notifications/read-all` dihapus. **Tandai semua dibaca** memakai
`POST /me/notifications/bulk` dengan aksi `read`.

## Konteks

Staff perlu tahu saat ditugaskan, di-mention, mendapat komentar di task yang diikuti, diminta
me-review, atau menerima hasil review, tanpa membuka papan berkali-kali. Rinciannya ada di
[riset kolaborasi task](../../apps/web/research/task-collaboration.md) bagian B2 dan B6. Email dan push
tidak termasuk keputusan ini.

## Keputusan

### Jenis dan penerima

| `kind` | Penerima |
|---|---|
| `task_assigned` | PIC yang baru ditambahkan |
| `reviewer_assigned` | Reviewer yang baru ditambahkan |
| `mentioned` | Orang yang di-mention di komentar |
| `comment_added` | Pengikut task yang tidak di-mention di komentar itu |
| `review_requested` | Reviewer saat task diajukan |
| `review_approved`, `review_revision_requested`, `review_rejected` | PIC dan pengaju |

Aturan umum:

- Pelaku tidak pernah dinotifikasi (`CHECK actor_id <> recipient_id`).
- Penerima disaring dengan aturan baca task saat ini (`authz.Decide(ActionTaskRead)`) saat notifikasi
  dibuat. Inbox memeriksa ulang saat dibaca: task yang tidak lagi terbaca tampil sebagai **Task
  tidak tersedia** tanpa judul.
- Notifikasi tidak menyimpan teks bebas. Judul task dan nama pelaku diambil saat inbox dibaca.

### Pembuatan: job River di transaksi yang sama

- Mutasi bisnis memanggil `collab.Enqueuer` di transaksinya. Di API, implementasinya `collab.River`,
  yang memasukkan job `collab_notify` dengan `InsertTx`. Rollback membatalkan job, sehingga tidak
  ada notifikasi untuk perubahan yang gagal.
- Job unik menurut argumennya (`UniqueOpts.ByArgs`) dan dicoba paling banyak 5 kali.
- Tanpa klien job (tes dan alat CLI), `collab.Inline` membuat notifikasi langsung di transaksi yang
  sama.

### Dedupe dan pengelompokan

- `UNIQUE (tenant_id, recipient_id, kind, source_id)`; insert memakai `ON CONFLICT DO NOTHING`.
  `source_id` adalah id komentar, review, atau id unik per perubahan penugasan.
- Mengedit komentar hanya menotifikasi orang yang baru di-mention.
- Inbox mengelompokkan per task: satu baris berisi notifikasi terbaru, jumlah belum dibaca, dan
  jumlah total.

### Angka lonceng

- `GET /me/notifications/unread-count` menghitung notifikasi belum dibaca pada task yang masih
  terbaca, paling banyak 100 (`capped`). UI menampilkan `99+` di atas 99. Respons membawa `ETag` dan
  mendukung `If-None-Match`.
- Penyimpangan dari riset B6: semua jenis menaikkan angka, termasuk `comment_added`. Follow di
  Palemo hanya otomatis untuk peserta task (PIC, reviewer, pembuat, pemberi komentar, orang yang
  di-mention), mirip filter "participating" di GitHub, sehingga komentar di task yang diikuti hampir
  selalu relevan.

### Tandai dibaca

- `POST /me/notifications/read` dengan `task_ids` (1 sampai 100) menandai semua notifikasi grup itu.
  Inbox memanggilnya saat baris dibuka.
- `POST /me/notifications/read-all` menandai semuanya.
- Kedua endpoint memakai `WHERE recipient_id = sesi` dan idempoten secara alami, sehingga tidak
  memakai `Idempotency-Key`. Menandai dibaca tidak dicatat di audit karena bukan mutasi bisnis.

### Retensi

Job periodik harian `collab_notification_retention` menghapus notifikasi yang sudah dibaca lebih dari
90 hari dan semua notifikasi lebih dari 180 hari, per tenant, dalam batch 5.000 baris.

## Konsekuensi

- Pemicu dari service task dan review (penugasan PIC dan reviewer, pengajuan, keputusan review)
  memakai `collab.Event` yang sama.
- Inbox dan angka lonceng diperbarui lewat sinyal `inbox.changed` ([0041](0041-pembaruan-langsung-lewat-sse.md)).
- Notifikasi untuk tenggat, email digest, dan preferensi per jenis ditunda.
