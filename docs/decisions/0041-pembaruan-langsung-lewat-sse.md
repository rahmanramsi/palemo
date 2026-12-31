# 0041. Pembaruan langsung lewat SSE

Status: Diterima, diganti sebagian oleh [0055](0055-sub-task-menggantikan-checklist.md). Diperluas oleh
[0092](0092-dokumen-pengetahuan-memakai-tiptap.md) dengan `knowledge.changed` dan `knowledge.comments`. Jarak muat ulang,
cadangan, dan sambung ulang di bagian Klien diganti oleh [0107](0107-muat-ulang-selektif-setelah-sinyal.md)

Berbeda dari [riset kolaborasi task](../../apps/web/research/task-collaboration.md) bagian C, SSE dipakai sejak
awal dan polling menjadi cadangan.

## Konteks

Staff dan supervisor bekerja di papan yang sama. Tanpa pembaruan langsung, kartu yang dipindah orang
lain baru terlihat setelah muat ulang, dan angka lonceng notifikasi tertinggal. Polling 30 detik pada
setiap papan yang terbuka menambah beban tanpa memberi rasa "langsung".

Syarat yang berlaku:

- Isolasi tenant dan aturan baca task tidak boleh bocor lewat stream.
- Sinyal hanya terkirim untuk perubahan yang sudah di-commit.
- Sesi yang dicabut atau kedaluwarsa harus memutus stream.
- Deploy lokal tanpa layanan push pihak ketiga.

## Keputusan

### Endpoint dan format

- `GET /api/v1/stream` mengirim `text/event-stream`. Event hanya berisi sinyal, bukan data:
  `task.changed` dan `task.comments` (`{"id":"<task id>"}`), `board.changed`
  (`{"id":"<project id>"}`), `inbox.changed` (`{}`), dan `resync` (`{}`).
- Klien tidak menulis cache dari event. Klien memanggil `invalidateQueries`, sehingga data diambil
  ulang lewat endpoint biasa yang memeriksa izin baca.
- Setiap event punya `id` `<instance>-<urutan>`. Bila browser tersambung ulang dengan
  `Last-Event-ID`, server mengirim `resync` karena event yang terlewat tidak disimpan. Klien juga memuat
  ulang data setelah setiap gangguan sambungan, termasuk bila belum ada event yang diterima.
- Server mengirim `retry: 3000` dan komentar `: hb` setiap 15 detik. Batas tulis per event 30 detik
  (`http.ResponseController.SetWriteDeadline`); deadline baca dan tenggat request biasa tidak berlaku
  untuk route ini.

### Sumber sinyal: trigger database

Sinyal task berasal dari trigger Postgres yang memanggil `pg_notify('palemo_events', …)`, bukan
dari kode service. Alasannya:

- Semua jalur perubahan tertangkap, termasuk jalur yang kelak ditambahkan tanpa mengingat sinyal:
  `tasks`, `task_assignees`, `task_reviewers`, `checklist_items`, `task_label_links`,
  `task_comments`, `project_board_columns`, dan `notifications`.
- `NOTIFY` terkirim saat commit. Transaksi yang di-rollback tidak menghasilkan sinyal.
- Perubahan sub-task juga mengirim sinyal task induknya, dan induk lamanya bila sub-task dipindah. Dengan
  begitu jumlah sub-task di induk ikut diperbarui.
- Menghapus atau memulihkan task mengirim `inbox.changed` ke penerima notifikasi task itu.
- Dikeluarkan dari divisi mengirim `resync` ke user itu saja, sehingga halaman yang tidak boleh lagi ia baca
  berganti menjadi keadaan tidak tersedia.
- Notifikasi identik di satu transaksi dilipat menjadi satu oleh Postgres.

Payload trigger task memuat `tenant_id`, divisi, id task, dan sampai 32 user terlibat (PIC, reviewer,
pembuat). Payload jauh di bawah batas 8.000 byte. Trigger `sessions` mengirim sinyal `session` saat
`revoked_at` diisi.

### Listener dan hub

- Setiap proses API memakai satu koneksi khusus: `pgxpool.Acquire` lalu `Hijack`, `LISTEN
  palemo_events`, dan loop `WaitForNotification`. Koneksi ini tidak kembali ke pool.
- Bila koneksi putus, listener tersambung ulang dengan backoff 1 sampai 30 detik, lalu mengirim
  `resync` ke semua stream.
- Hub menyimpan stream per `(tenant_id, user_id)`. Event hanya diteruskan ke stream tenant yang sama.
  `inbox.changed` hanya ke penerimanya. Sinyal task, komentar, dan papan diteruskan bila user boleh
  membaca divisi itu (`authz.CanReadDivision`) atau termasuk user yang terlibat di payload.
- Setiap stream punya antrean 16 event. Bila penuh, event dibuang dan stream mendapat satu `resync`.
- Batas: 5 stream per user dan 500 per proses. Di atas batas, server membalas `429` dengan
  `Retry-After: 30`. Rate limit pembukaan stream 30 per menit per user.

### Sesi

- Stream mewajibkan sesi yang sah saat dibuka.
- Setiap heartbeat memeriksa ulang sesi (`auth.Service.Recheck`) tanpa memperpanjang idle timeout.
  Sesi yang dicabut, kedaluwarsa, atau user yang dinonaktifkan menutup stream.
- Logout mencabut sesi; trigger `sessions` mengirim sinyal `session` dan hub menutup stream sesi itu
  saat itu juga.
- Saat API berhenti, `RegisterOnShutdown` menutup semua stream.

### Klien

- Satu `EventSource` per tab (`src/app/realtime`), dibuka di shell aplikasi setelah sesi siap.
- Event dikumpulkan lalu diterapkan sekaligus. Hanya query yang aktif yang diambil ulang. Jarak dan pilihan daftarnya
  ada di [0107](0107-muat-ulang-selektif-setelah-sinyal.md).
- Jumlah tugas di proyek diambil ulang paling sering setiap 60 detik. Sematan diambil ulang hanya bila task
  yang disematkan berubah.
- KPI, divisi, dan kinerja tidak mengirim sinyal. Halamannya memuat data saat dibuka dan saat
  jendela kembali fokus.
- Selama kartu papan diseret, `holdRealtimeUpdates()` menahan invalidasi sampai kartu dilepas atau
  batal, agar kartu tidak melompat.
- Cadangan: bila stream gagal tiga kali berturut-turut atau ditutup permanen (mis. `401`, `429`),
  klien beralih ke polling saat tab terlihat dan pengambilan ulang saat jendela fokus
  ([0107](0107-muat-ulang-selektif-setelah-sinyal.md)). Bila stream berhasil lagi, klien mengirim `resync` lokal dan
  menghentikan polling.

## Alternatif yang ditolak

- **WebSocket:** dua arah tidak diperlukan; SSE memakai HTTP biasa, cookie sesi, dan reconnect
  bawaan browser.
- **Menulis cache dari event:** stream harus membawa data task dan menyaring setiap event per izin
  baca.
- **Sinyal dari satu titik di service:** jalur perubahan yang lupa memanggilnya tidak terdeteksi, dan
  sinyal bisa terkirim sebelum commit.

## Konsekuensi

- HTTP/1.1 membatasi 6 koneksi per origin. Satu stream per tab cukup untuk pemakaian biasa; tab
  keenam milik user yang sama mendapat `429` dan memakai polling. `BroadcastChannel` untuk berbagi
  satu stream antar-tab ditunda.
- `LISTEN` tidak berfungsi di balik PgBouncer mode transaction. Listener harus tersambung langsung
  atau lewat mode session.
- Event yang terjadi saat listener putus hilang; `resync` menutup celah itu dengan biaya satu putaran
  pengambilan ulang.
