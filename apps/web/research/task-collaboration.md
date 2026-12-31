# Riset: kolaborasi task, lampiran, tugas berulang, dan bukti KPI untuk Palemo

Status: riset dan acuan implementasi, belum keputusan. Dibuat: 16 Desember 2026. Semua sumber diakses
16 Desember 2026.

Dokumen ini menjawab tiga pertanyaan:

1. Bagaimana Trello, Asana, Linear, Jira Cloud, ClickUp, dan monday.com mendukung kolaborasi di task:
   komentar, @mention, notifikasi, follow, pembaruan langsung, lampiran, dan aktivitas.
2. Bagaimana aplikasi sejenis menangani tugas berulang dan bukti dukung realisasi KPI.
3. Bagaimana Palemo sebaiknya membangun fitur tersebut: rekomendasi **wajib**, **nanti**, atau
   **tidak**, praktik terbaik implementasi bersumber primer, dan rencana per gelombang.

Prioritas dokumen ini adalah peran **Staff**, dengan urutan:

1. Tugas: My work (daftar dan papan), sheet atau halaman task, dan review dari sisi PIC.
2. KPI saya: mengisi dan memperbaiki realisasi.
3. Knowledge dan fitur lain.

Kebutuhan khusus Supervisor, Manager, dan Admin (misalnya digest tim) dijadwalkan setelah kebutuhan
Staff terpenuhi.

Dokumen ini tidak mengubah kontrak API atau kode aplikasi. Setiap gelombang tetap butuh keputusan
(ADR di `docs/decisions/`) dan perubahan `apps/api/openapi.yaml` sendiri.

## Daftar isi

- [Kondisi Palemo saat riset](#kondisi-palemo-saat-riset)
- [Skenario Staff](#skenario-staff)
- [Cara riset dan label](#cara-riset-dan-label)
- [Ringkasan rekomendasi](#ringkasan-rekomendasi)
- [Bagian A: perbandingan aplikasi](#bagian-a-perbandingan-aplikasi)
- [Bagian B: praktik terbaik implementasi](#bagian-b-praktik-terbaik-implementasi)
- [Bagian C: rencana implementasi per gelombang](#bagian-c-rencana-implementasi-per-gelombang)
- [Pertanyaan terbuka untuk pemilik produk](#pertanyaan-terbuka-untuk-pemilik-produk)
- [Batasan riset](#batasan-riset)
- [Sumber](#sumber)

## Kondisi Palemo saat riset

Fakta di bawah diperiksa di `apps/api/openapi.yaml`, `apps/api/internal/**`, `apps/web/src/**`,
`docs/explanation/domain-rules.md`, dan `docs/how-to/object-storage.md`.

Yang sudah ada dan relevan:

- **Task.** Banyak PIC dengan satu PIC utama; reviewer per task dengan urutan reviewer; catatan
  pengajuan dan keputusan review; checklist; label; tautan knowledge; papan dengan kolom kustom dan
  arsip. Siapa pun di tim task boleh memindahkan kartu (`ActionTaskMove`).
- **My work** (`/my-work`, `GET /me/tasks`) menampilkan task terbuka milik pemanggil sebagai daftar
  atau papan, beserta pengingat KPI (`kpi-reminder.tsx`).
- **Aktivitas task.** `GET /tasks/{task_id}/activity` dibangun dari audit trail tenant, memakai aturan
  baca task, dan tidak pernah berisi teks bebas, alamat email, atau data tenant lain.
- **Konkurensi.** Perubahan task memakai `ETag` dan `If-Match` (`412` bila usang, `428` bila tidak
  ada). Pengurutan ulang kartu tidak menaikkan `version`.
- **Realisasi KPI.** `PUT /kpis/{kpi_id}/checkins` membuat atau mengganti satu `KpiCheckin` per
  periode. Isinya hanya `value` dan `note` (maksimal 1.000 karakter). Hak isi: PIC KPI, supervisor
  divisi, manager, admin.
- **Zona waktu organisasi.** `Tenant.timezone` (IANA, default `Asia/Jakarta`) dipakai untuk "hari ini",
  tenggat, minggu, dan risiko.
- **Job.** River v0.51.2 lewat `internal/platform/jobs`. `jobs.Enqueue` memakai `InsertTx` bila diberi
  transaksi bisnis, dan registri sudah menjalankan job periodik (pembersih objek yatim Knowledge,
  rekonsiliasi Ecopa). Retensi job River di Palemo: 30 hari (`JobRetention`).
- **Object storage.** SeaweedFS (S3) lewat `minio-go` di `internal/objectstore`. Pola unggah Knowledge:
  body mentah (bukan multipart), batas ukuran dengan `LimitReader`, validasi isi, unggah ke kunci
  `tenants/{tenant_id}/knowledge/{item_id}/versions/{version_id}` (UUIDv7 dari API), lalu transaksi.
  Bila transaksi gagal, objek dihapus; pembersih yatim menangani sisanya. API tidak memberi presigned
  URL ke browser, bucket tidak publik, dan unduhan memakai `Content-Disposition: attachment`,
  `nosniff`, dan `Cache-Control: no-store`.
- **Markdown aman.** `SafeMarkdown` (`apps/web/src/shared/lib/safe-markdown.tsx`) memakai `react-markdown`
  dengan `skipHtml`, `urlTransform={safeUrl}` (hanya `http`, `https`, `mailto`, dan path relatif),
  dan menampilkan gambar luar origin sebagai tautan.
- **i18n.** Lingui 6.12 dengan katalog `.po`.
- **Papan** memakai drag and drop HTML5 bawaan (`DragEvent`), bukan dnd-kit.
- **TanStack Query** memakai `staleTime: 30_000` dan `refetchOnWindowFocus: false` secara default.
- **Deploy.** Biner tunggal yang melayani API dan aplikasi web dari origin yang sama. `WriteTimeout`
  server berlaku untuk semua route (`apps/api/cmd/api/main.go`).

Yang belum ada:

- Komentar atau diskusi di task (komentar Knowledge hanya dibaca dari dokumen Word).
- @mention, follower, dan sistem notifikasi. `domain-rules.md`: "Palemo belum punya sistem notifikasi".
- Pembaruan papan secara langsung: tidak ada SSE, websocket, `LISTEN`/`NOTIFY`, atau
  `refetchInterval` di fitur task.
- Lampiran berkas di task dan bukti dukung pada realisasi KPI.
- Tugas berulang.
- Kehadiran (siapa sedang melihat).
- Pengiriman email. SMTP tercatat sebagai setelan instance "kelak" di `apps/api/ECOPA.md`.

## Skenario Staff

Rencana di Bagian C diukur dari skenario berikut. Semua skenario dimulai dari beranda atau My work,
tanpa mengetik URL.

| ID | Skenario | Fitur yang dibutuhkan |
|---|---|---|
| S1 | Staff ditambahkan sebagai PIC dan tahu tanpa harus membuka My work berkali-kali. | Notifikasi "ditugaskan", lonceng |
| S2 | Staff di-mention rekan di sebuah task, membuka notifikasi, dan langsung melihat komentarnya. | Komentar, mention, tautan ke komentar |
| S3 | Staff berdiskusi dengan rekan dan reviewer di task, lalu menerima balasan. | Komentar, follow otomatis |
| S4 | Staff mengajukan review dan diberi tahu hasilnya: disetujui, revisi, atau ditolak. | Notifikasi keputusan review |
| S5 | Staff melihat papan berubah saat rekan memindahkan kartu, tanpa memuat ulang halaman. | Polling papan, kemudian SSE |
| S6 | Staff melampirkan foto, PDF, atau Excel sebagai bukti kerja di task. | Lampiran task |
| S7 | Staff mengisi realisasi KPI dengan bukti dukung, lalu memperbaikinya bila perlu. | Bukti dukung realisasi |
| S8 | Staff punya pekerjaan rutin (laporan harian, mingguan, bulanan) yang muncul sendiri di My work. | Tugas berulang |
| S9 | Staff diingatkan task yang tenggatnya dekat. | Notifikasi tenggat |

## Cara riset dan label

- Sumber primer saja: help center, dokumentasi developer, changelog, dan blog engineering milik vendor;
  spesifikasi (RFC, WHATWG, W3C); OWASP; dokumentasi resmi proyek (PostgreSQL, Go, River, pgx,
  TanStack Query, ClamAV); dan peraturan resmi Indonesia. Forum komunitas tidak dipakai sebagai bukti.
- **Tidak terverifikasi** berarti tidak ada sumber primer yang menyatakan hal itu. Celah tidak diisi
  dengan asumsi.
- Halaman `help.asana.com` memuat artikel lewat JavaScript, jadi isinya diambil dari cuplikan mesin
  pencari atas halaman tersebut. Fakta seperti itu ditandai *(cuplikan)*.
- Halaman help ClickUp dan sebagian monday.com menolak akses langsung, sehingga artikelnya dibaca lewat
  API publik Zendesk milik help center yang sama. Tautan di dokumen ini adalah URL artikel resminya.
- Tautan sumber ditulis sebagai label dalam kurung siku, misalnya [river-tx], dan didefinisikan di
  bagian [Sumber](#sumber).

## Ringkasan rekomendasi

| Fitur | Status | Gelombang | Alasan singkat |
|---|---|---|---|
| Papan dan My work tidak basi (polling) | Wajib | 1 | S5; tanpa perubahan API dan tanpa koneksi terbuka. |
| Notifikasi in-app (lonceng dan inbox) | Wajib | 1 | S1, S2, S4; dasar semua pemicu lain. |
| Komentar Markdown di task | Wajib | 1 | S3; semua pembanding punya. Pakai `SafeMarkdown` yang sudah ada. |
| Edit dan hapus komentar sendiri | Wajib | 1 | Pola umum: hanya penulis yang mengedit; admin menghapus untuk moderasi. |
| @mention | Wajib | 1 | S2; pemicu notifikasi terpenting di semua pembanding. |
| Follow otomatis dan berhenti mengikuti | Wajib | 1 | Menentukan siapa menerima notifikasi komentar. |
| Lampiran task (bukti kerja) | Wajib | 2 | S6; object storage dan pola unggah sudah ada. |
| Bukti dukung realisasi KPI | Wajib | 3 | S7; regulasi kinerja ASN meminta bukti dukung hasil, bukan aktivitas. |
| Notifikasi tenggat dekat | Wajib | 4 | S9; job River harian. |
| Tugas berulang | Wajib | 4 | S8; pekerjaan rutin Staff. Model sederhana, bukan RRULE penuh. |
| Digest tim, bukti "kurang" oleh atasan, follower oleh orang lain | Nanti | 5 | Kebutuhan Supervisor dan Manager. |
| Notifikasi email | Nanti | 6 | Belum ada SMTP; risiko PII; semua pengguna di jaringan lokal. |
| Pembaruan langsung dengan SSE | Nanti | 7 | Berguna setelah notifikasi ada; butuh pengaturan timeout dan proxy. |
| Pengaturan notifikasi per jenis | Nanti | 6 | Mulai dengan default hemat; atur per jenis bersama email. |
| Pemindaian malware lampiran | Nanti | 2 (opsional) | ClamAV bisa dipasang lokal, tetapi signature butuh internet atau mirror. |
| Lampiran di komentar | Nanti | Setelah 2 | Satu daftar lampiran per task cukup untuk bukti kerja. |
| Versi lampiran | Tidak | — | Hanya monday yang mendokumentasikan; dokumen berversi sudah ada di Knowledge. |
| Reaksi emoji | Tidak | — | Menambah pemicu notifikasi tanpa mengubah tindakan. |
| Thread balasan | Tidak | — | Trello tidak punya; Asana dan monday hanya satu tingkat. |
| Push mobile atau browser | Tidak | — | Web Push melewati layanan push vendor browser di internet. |
| WebSocket | Tidak | — | Palemo tidak butuh kanal dua arah; SSE cukup. |
| Kehadiran (siapa melihat) | Tidak | — | Hanya terdokumentasi di editor teks bersama, bukan di field task. |
| Aktivitas digabung dengan komentar | Tidak | — | Aktivitas Palemo berjanji tanpa teks bebas; komentar tetap terpisah. |

---

## Bagian A: perbandingan aplikasi

### A1. Komentar

| Produk | Format | Edit dan hapus | Reaksi | Balasan |
|---|---|---|---|---|
| Trello | Toolbar dan Markdown yang dikonversi saat mengetik [trello-format] | Edit dan hapus komentar sendiri; admin board boleh menghapus komentar non-admin; hapus permanen [trello-comment] | Emoji bebas [trello-comment] | Tidak ada; satu feed "Comments and activity" [trello-comment] |
| Asana | Rich text *(cuplikan)* [asana-comments]; API memakai `html_text` [asana-story] | Hanya penulis; komentar terhapus yang punya balasan tampil "This comment was deleted" *(cuplikan)* [asana-comments] | Like dan stiker [asana-story] | Satu tingkat *(cuplikan)* [asana-comments] |
| Linear | Markdown menjadi rich text [linear-editor] | Edit komentar sendiri; siapa lagi yang boleh menghapus tidak terverifikasi [linear-comment] | Emoji Unicode dan kustom [linear-comment] | Thread, bisa di-resolve [linear-comment] |
| Jira | Editor kaya yang menerima Markdown [jira-comment] | Izin terpisah: edit/hapus milik sendiri dan edit/hapus semua [jira-perm] | Jempol dan emoji [jira-comment] | Balasan bersarang [jira-replies] |
| ClickUp | Rich text dan pintasan Markdown [cu-markdown] | Hanya penulis [cu-mobile] | Emoji [cu-comments] | Thread lewat ClickApp; komentar bisa ditugaskan [cu-reply] [cu-assign] |
| monday.com | Rich text, maksimal 46.000 karakter [mon-updates] | Hanya edit milik sendiri; hapus tidak bisa dipulihkan [mon-feed] | Jempol dan emoji [mon-updates] | Satu tingkat [mon-updates] |

Pola yang sama di semua pembanding: komentar diedit hanya oleh penulisnya, dan penghapusan oleh pihak
lain dibatasi ke admin (Trello) atau izin eksplisit (Jira). Tidak ada pembanding yang mendokumentasikan
batas waktu edit.

**Rekomendasi:**

- **Wajib: komentar Markdown** yang dirender dengan `SafeMarkdown` dalam varian komentar. Detail di
  [B1](#b1-model-data-dan-domain).
- **Wajib: edit dan hapus komentar sendiri**, admin menghapus untuk moderasi.
- **Tidak: reaksi.** ClickUp menjadikan reaksi pemicu notifikasi [cu-notif]; untuk Palemo ini menambah
  kebisingan tanpa mengubah tindakan.
- **Tidak: thread balasan.** Satu daftar datar cukup untuk volume komentar per task. Catatan pengajuan
  dan keputusan review sudah menjadi kanal terstruktur untuk persetujuan.

### A2. @mention

| Produk | Siapa yang boleh di-mention | Efek |
|---|---|---|
| Trello | Anggota workspace; non-anggota board hanya dinotifikasi bila board "Workspace visible" [trello-comment] | Notifikasi dan email selalu dikirim [trello-notif] |
| Asana | Tidak terverifikasi | Orang yang di-mention menjadi collaborator *(cuplikan)* [asana-collab] |
| Linear | Di team privat, hanya anggota team [linear-private] | Notifikasi dan berlangganan ke issue [linear-notif] |
| Jira | Hanya pengguna dengan izin Browse Projects [jira-mention]; notifikasi hanya sampai ke yang bisa melihat item [jira-notif-access] | Notifikasi |
| ClickUp | Boleh me-mention orang tanpa akses; pengirim memilih mengundang atau tidak, dan tanpa akses orang itu tidak dinotifikasi [cu-mentions] | Mention di komentar menjadikan follower |
| monday.com | Orang atau team; `@everyone` hanya ke subscriber item [mon-updates] | Notifikasi bell |

**Rekomendasi: wajib.** Hanya orang yang bisa membaca task yang boleh di-mention, seperti Jira dan team
privat Linear. Mention tidak pernah memberi akses, berbeda dengan undangan ClickUp, karena akses di
Palemo mengikuti struktur divisi dan project. Detail di [B3](#b3-mention).

### A3. Notifikasi

**Pemicu:**

| Pemicu | Trello | Asana | Linear | Jira | ClickUp | monday.com |
|---|---|---|---|---|---|---|
| Ditugaskan | Ya | Ya | Ya | Ya, langsung | Ya | Ya |
| Di-mention | Ya, selalu | Ya | Ya | Ya, langsung | Ya, selalu penting | Ya |
| Komentar di item yang diikuti | Ya | Ya | Ya | Ya, dibatch | Ya | Ya |
| Tenggat dekat | Ya, di kartu yang diikuti | Tidak terverifikasi | Tidak terverifikasi | Tidak terverifikasi | Ya, 5 menit sampai 4 minggu sebelumnya, dan ringkasan harian | Tidak terverifikasi |
| Status berubah | Ya, kartu dipindah | Ya, selesai | Ya, selesai atau batal | Ya | Ya | Ya |
| Review atau approval | Tidak ada | Approval diminta dan diputuskan *(cuplikan)* | Tidak terverifikasi | Tidak terverifikasi | Komentar ditugaskan dan di-resolve | Tidak terverifikasi |

Sumber: [trello-notif], [asana-email] dan [asana-types] *(cuplikan)*, [linear-notif], [jira-settings],
[cu-notif], [mon-notif].

**Saluran, pengelompokan, dan baca:**

- **Saluran.** Semua punya inbox in-app dan email. Linear tidak lagi mendukung langganan push browser
  baru [linear-notif]. Notifikasi desktop Trello hanya aktif selama tab Trello terbuka [trello-notif].
- **Langsung vs diikuti.** Jira memisahkan notifikasi "Direct" (pelapor, assignee, di-mention) yang
  menaikkan hitungan dari notifikasi "Watching" yang tidak menaikkan hitungan [atl-inapp]. ClickUp
  menganggap mention, komentar baru, dan penugasan selalu penting [cu-inbox-custom]. GitHub membedakan
  "participating" (membuat, berkomentar, ditugaskan, diminta review, di-mention) dari "watching"
  [gh-notif-config].
- **Pengelompokan.** ClickUp mengelompokkan per task [cu-inbox]. GitHub menyusun notifikasi sebagai
  thread per issue atau pull request [gh-notif-api].
- **Digest email.** Trello: Never, Periodically (per jam), atau Instantly, dan email tidak dikirim bila
  notifikasi sudah dibaca di aplikasi [trello-notif]. Jira menggabungkan komentar dengan jeda hingga
  10 menit, tetapi mention dan penugasan dikirim langsung [jira-settings]. Linear mengirim digest secara
  default dan melewatkan item yang sudah dibaca [linear-notif].
- **Tandai dibaca.** Linear: per item, semua, snooze; inbox maksimal 2.000 notifikasi terbuka
  [linear-inbox]. GitHub: read, unread, Done, dan Save [gh-notif-about]. monday menyimpan notifikasi
  6 bulan [mon-notif]; ClickUp 3 bulan untuk yang belum dibersihkan [cu-inbox].
- **Pengaturan per pengguna.** Jira per jenis dan saluran, tidak bisa melampaui skema admin
  [jira-settings]. ClickUp punya preset Recommended, Minimal, dan Mentions only [cu-notif]. Slack
  menyatukan empat sistem preferensi menjadi satu karena pengguna yang mengira semua notifikasi sudah
  mati ternyata masih menerima badge [slack-notif].
- **Tindakan sendiri.** Trello, Linear, dan Asana tidak memberi tahu pengguna atas tindakannya sendiri
  [trello-notif] [linear-notif] [asana-email].

**Rekomendasi:** inbox in-app **wajib** di gelombang 1; email **nanti**; push **tidak**. Detail di
[B2](#b2-pembuatan-notifikasi-yang-andal), [B5](#b5-email), dan [B6](#b6-ui).

### A4. Follow atau watch

| Produk | Otomatis mengikuti | Berhenti mengikuti |
|---|---|---|
| Trello | Anggota kartu; pemberi komentar boleh memilih "Watch" [trello-watch] [trello-comment] | Menu kartu |
| Asana | Pembuat, assignee, yang di-mention *(cuplikan)* [asana-tasks] | "Leave task" |
| Linear | Pembuat, assignee, yang di-mention [linear-notif] | Pintasan atau menu |
| Jira | Item yang dibuat atau dikomentari (default aktif) [jira-settings] | Ikon watch |
| ClickUp | Assignee, pembuat, pemberi komentar, penyunting nama, deskripsi, tenggat, status, atau prioritas [cu-followers] | Ikon lonceng; setelah keluar hanya dinotifikasi bila di-mention atau ditugaskan |
| monday.com | Pembuat dan assignee [mon-members] | "Manage subscribers" |

**Rekomendasi: wajib.** Ikuti otomatis: pembuat, PIC, reviewer, pemberi komentar, dan yang di-mention.
Berhenti mengikuti hanya mematikan notifikasi dari follow; notifikasi langsung tetap dikirim, seperti
ClickUp [cu-followers] dan GitHub [gh-notif-api]. Menambahkan orang lain sebagai follower: **nanti**.

### A5. Pembaruan langsung dan konflik

- **Trello** memakai websocket; tanpa websocket, polling setiap beberapa detik dan melambat ke 10 detik
  saat idle [trello-stack]. Bus pesannya berpindah ke Kafka [trello-kafka].
- **Asana** (LunaDb): setiap pemuatan data adalah langganan, diff dikirim lewat websocket [asana-luna]
  [asana-inval].
- **Linear** menyimpan database lokal dan log aksi berurutan; klien mengirim id perubahan terakhir dan
  hanya menerima perubahan sesudahnya, difilter menurut akses [linear-delta].
- **monday.com** mendorong perubahan lewat websocket (Pusher). Event yang terlewat tidak bisa diputar
  ulang, jadi monday memuat ulang saat koneksi pulih atau tab beku; sesi dengan papan basi turun dari
  18% ke 6,2% [mon-eng].
- **Slack** memakai websocket persisten dan gateway yang menyiarkan ke semua pelanggan kanal
  [slack-rtm].
- **Jira** tidak mendokumentasikan papan real time.
- **Konflik.** Figma: server adalah otoritas, dan konflik pada satu properti diselesaikan dengan nilai
  terakhir yang sampai ke server [figma-mp]. ClickUp: "the latest save takes priority, and other edits
  may be lost" [cu-collab]. Perilaku konflik field di Trello, Asana, Linear, Jira, dan monday tidak
  terverifikasi.
- **Kehadiran.** Linear dan ClickUp menampilkan kursor di editor teks bersama
  [linear-changelog-editor] [cu-collab]. Indikator "sedang melihat task" ClickUp hanya ada di halaman
  pemasaran [cu-detect].

**Rekomendasi:** polling **wajib** di gelombang 1; SSE **nanti**; websocket dan kehadiran **tidak**.
Detail di [B4](#b4-pembaruan-langsung).

### A6. Lampiran

| Produk | Batas per berkas | Pratinjau | Versi | Hapus | Komentar vs task |
|---|---|---|---|---|---|
| Trello | 10 MB (Free), 250 MB (berbayar) [trello-attach] | Sebagian besar dokumen; gambar menjadi sampul [trello-attach] | Tidak terverifikasi | Hapus permanen dari S3; peran tidak terverifikasi [trello-attach] | Tidak terverifikasi |
| Asana | 100 MB [asana-attach] | Tidak terverifikasi | Tidak terverifikasi | Ada menu hapus *(cuplikan)*; peran tidak terverifikasi | Tidak terverifikasi |
| Linear | 10 MB (Free), tanpa batas (berbayar) [linear-pricing] | Tidak terverifikasi | Tidak terverifikasi | Tidak terverifikasi | Lampiran lewat komentar dan editor [linear-comment] |
| Jira | Default 1 GB, maksimal 2 GB; 2.000 per item [jira-attach] [jira-attach-user] | Termasuk isi ZIP [jira-attach] | Tidak terverifikasi | Izin "Delete own" dan "Delete all" [jira-perm] | Tidak terverifikasi |
| ClickUp | 1 GB, 1.000 per task [cu-attach] | Klik untuk pratinjau [cu-attach] | Tidak terverifikasi di help center | Tidak bisa dipulihkan dari Trash [cu-attach] | Lampiran komentar ikut tampil di daftar lampiran task [cu-attach] |
| monday.com | 500 MB [mon-files] | Pratinjau saat hover [mon-files] | Ada ("Add version") [mon-files] | Peran tidak terverifikasi | — |

Catatan lain:

- Jira punya izin terpisah untuk membuat lampiran, menghapus lampiran sendiri, dan menghapus semua
  lampiran [jira-perm]. Ini satu-satunya aturan peran yang terdokumentasi.
- Linear menyimpan berkas di penyimpanan privat yang butuh autentikasi, dengan URL bertanda tangan yang
  kedaluwarsa [linear-files].
- Trello tidak mendukung WEBP, HEIC, dan TIFF [trello-attach].

**Rekomendasi: wajib di gelombang 2** sebagai bukti kerja Staff (S6). Satu daftar lampiran per task,
unggah oleh tim task, hapus oleh pengunggah atau admin, tanpa versi. Detail di
[B9](#b9-lampiran-berkas).

### A7. Aktivitas dan komentar

- **Satu feed:** Trello ("Comments and activity") [trello-comment] dan Asana *(cuplikan)*
  [asana-comments].
- **Terpisah:** Jira (All, Comments, History, Work log) [jira-activity]; monday (Updates dan Activity
  Log, yang tidak mencatat update) [mon-activity].
- **Berpindah ke terpisah:** ClickUp memisahkan keduanya pada Oktober 2026; panel komentar memuat
  komentar plus perubahan kunci, panel aktivitas memuat riwayat penuh [cu-activity].

**Rekomendasi: tetap terpisah.** `GET /tasks/{task_id}/activity` dibangun dari audit dan berjanji tanpa
teks bebas; menggabungkan komentar melanggar kontrak itu. Komentar menjadi bagian kerja di sheet task,
dan aktivitas tetap terlipat sebagai "Riwayat" (aturan H1 `ux-clarity-principles.md`).

### A8. Tugas berulang

| Produk | Kapan berikutnya dibuat | Model | Yang disalin | Akhir bulan dan libur | Zona waktu | Akhir seri |
|---|---|---|---|---|---|---|
| Trello | Terjadwal (Card Repeater atau Automation) [trello-repeater] | Salinan baru | "exact copy"; tenggat tidak digeser otomatis [trello-repeater] | `{date=31d}` = hari terakhir bulan [trello-datevar]; libur tidak ditangani | Zona waktu komputer pengguna [trello-tz] | Hapus kartu atau batalkan repeat [trello-repeater] |
| Asana | Saat selesai *(cuplikan)* [asana-repeat] | Salinan baru | Semua field kecuali komentar, termasuk subtask *(cuplikan)* | Tidak terverifikasi | Tidak terverifikasi | Tidak terverifikasi |
| ClickUp | Terjadwal atau saat selesai [cu-recur] | Salinan baru atau task yang sama dimajukan [cu-recur] | Dipilih per field: assignee, checklist, lampiran, komentar, follower, tag, subtask [cu-recur] | "Last day of the month", "Skip weekends"; libur tidak ada [cu-recur] | Zona waktu pembuat aturan [cu-recur] | Selamanya, sejumlah kali, atau sampai tanggal [cu-recur] |
| Todoist | Saat selesai [todoist-complete] | Task yang sama dimajukan [todoist-complete] | Subtask dibuka ulang bila "Reset sub-tasks" aktif [todoist-complete] | `every workday`, `every last workday`; libur tidak ada [todoist-recur] | Waktu mengambang atau tetap [todoist-tz] | `until`, `for`, "Complete forever" [todoist-recur] |
| Jira | Terjadwal atau memperhitungkan selesai [jira-recur] | Klon baru lewat Automation [jira-recur] | Field kecuali tanggal, plus child; lampiran, tautan, dan halaman terkait tidak [jira-recur] | Hari kerja butuh kondisi tambahan [jira-bizdays] | Tidak terverifikasi | Tanggal kedaluwarsa flow [jira-recur] |

Temuan penting:

- Ada dua model: **task yang sama dimajukan** (Todoist) dan **salinan baru** (Asana, Jira, Trello, dan
  ClickUp dengan "Create new task"). Untuk Palemo, salinan baru lebih cocok karena realisasi KPI dari
  task menghitung task selesai, dan riwayat review per task harus utuh.
- ClickUp: menutup task berulang sebelum tenggat membuat kejadian berikutnya segera [cu-recur].
- Asana memperingatkan subtask berulang di bawah induk berulang dapat menggandakan diri secara
  eksponensial *(cuplikan)* [asana-repeat].
- RFC 5545 mengabaikan tanggal tidak valid (misalnya 30 Februari) dan tidak menghitungnya. Karena itu
  `BYMONTHDAY=31` melewati bulan pendek, dan akhir bulan ditulis `BYMONTHDAY=-1` [rfc5545].
- Tidak ada pembanding yang menangani hari libur nasional secara bawaan.

**Rekomendasi: wajib di gelombang 4** dengan model sederhana (harian hari kerja, mingguan per hari,
bulanan per tanggal atau hari terakhir), salinan baru yang dibuat terjadwal oleh job River. Detail di
[B10](#b10-tugas-berulang).

### A9. Bukti dukung realisasi KPI

**Aplikasi OKR dan kinerja:**

- **Perdoo.** Komentar opsional pada update progres ("Add a Comment … to explain what changed")
  [perdoo-update]. Hanya pembuat update atau Superadmin yang boleh mengubah atau menghapusnya
  [perdoo-update]. Tautan "Data source" berada di level goal, bukan per update [perdoo-drivers].
- **Cascade.** Update lengkap bisa membawa lampiran .pdf, .docx, atau .xlsx sampai 20 MB [cascade-updates]
  (dari `kpi-okr-apps.md`).
- **Talenta.** Lampiran bukti per update dan bisa diwajibkan [talenta-settings] (dari `kpi-okr-apps.md`).
- **Quantive** sudah diakuisisi WorkBoard dan halaman help-nya dialihkan ke WorkBoard; **WorkBoard** dan
  **Betterworks** tidak mendokumentasikan lampiran atau persetujuan check-in di halaman yang bisa
  dibaca (tidak terverifikasi). **Viva Goals** dihentikan pada 31 Desember 2025 [viva-retire].
- Tidak ada aplikasi OKR yang terdokumentasi memberi atasan tombol "tolak" per check-in.

**Sistem kinerja pemerintah Indonesia:**

- **PermenPANRB 6/2022** (Pengelolaan Kinerja Pegawai ASN) [permenpanrb-6-2022]:
  - Pasal 12: skema pertanggungjawaban memuat "bukti kinerja yang diharapkan".
  - Pasal 16: pelaksanaan rencana kinerja "didokumentasikan secara periodik" (harian sampai tahunan).
  - Pasal 17 dan 19: pimpinan wajib memantau dan memberi umpan balik berkala, dan umpan balik dicatat.
  - Lampiran Bab III.A angka 7: "Pendokumentasian kinerja dilakukan terhadap bukti dukung yang
    mencerminkan realisasi progres dan/atau realisasi akhir hasil kerja bukan bukti dukung aktivitas."
  - Formulir evaluasi memakai kolom "Realisasi berdasarkan bukti dukung".
- **Peraturan BKN 2/2026** (Layanan e-Kinerja BKN) [bkn-2-2026]: Pasal 7 ayat (2) huruf b mengulang
  dokumentasi lewat bukti dukung "secara periodik atau setiap waktu sesuai kebutuhan"; Pasal 9: umpan
  balik pimpinan lewat e-Kinerja; Pasal 12: keberatan diajukan ke atasan pejabat penilai.
- **SE Kepala BKN 18/2024** [se-bkn-18-2024]: "batas pengisian" mengatur batas akhir pegawai mengisi
  bukti dukung dan realisasi, serta batas penilaian oleh pejabat penilai.
- **PermenPANRB 88/2021** (Evaluasi AKIP/SAKIP) [permenpanrb-88-2021]: setiap sub-komponen yang dinilai
  "harus dilengkapi dengan catatan berupa keterangan beserta bukti daftar dokumen yang mendukung dan
  relevan".
- **PER-11/MBU/11/2020** (Kontrak Manajemen Direksi BUMN) [per-11-mbu-2020]: pencapaian KPI direksi
  direviu Kantor Akuntan Publik. Peraturan ini tidak memakai istilah "bukti dukung", dan status
  berlakunya setelah 2023 tidak terverifikasi.
- Format, ukuran berkas, dan alur "dikembalikan" di aplikasi e-Kinerja BKN tidak terverifikasi karena
  manual resminya tidak bisa diakses.

**Rekomendasi: wajib di gelombang 3, opsional per isian.**

- Bukti berupa berkas atau tautan (termasuk tautan knowledge) pada `KpiCheckin`, memakai mekanisme
  lampiran gelombang 2.
- Opsional secara default, karena aplikasi OKR membuatnya opsional dan banyak KPI dihitung dari sistem
  lain. Pengaturan "bukti wajib" per KPI masuk gelombang 5 untuk organisasi yang mengikuti pola
  e-Kinerja.
- Bukti dilihat oleh siapa pun yang boleh membaca KPI.
- Tanda "bukti kurang" oleh supervisor masuk gelombang 5 sebagai umpan balik tercatat, bukan penolakan
  realisasi. Pola ini mengikuti PermenPANRB 6/2022 (umpan balik berkala yang dicatat) dan tidak
  membuat alur persetujuan baru yang tidak dimiliki pembanding mana pun.
- Copy UI mengarahkan ke bukti hasil, bukan bukti aktivitas, sesuai Lampiran PermenPANRB 6/2022.

---

## Bagian B: praktik terbaik implementasi

Setiap butir menyebut sumbernya. Butir yang hanya bersandar pada konvensi Palemo menyebut file
Palemo-nya. Bagian "Sengaja tidak dipakai" di setiap subbagian mencatat pilihan yang ditolak beserta
alasannya.

### B1. Model data dan domain

#### Komentar

- **Tabel** `task_comments`: `id` (UUIDv7), `tenant_id`, `task_id`, `author_id`, `body` (Markdown),
  `created_at`, `updated_at`, `edited_at` (null bila belum pernah diedit), `deleted_at`,
  `deleted_by`, `version`.
- **Format: Markdown lewat `SafeMarkdown`.** Simpan teks mentah; render di klien. `SafeMarkdown` sudah
  memakai `skipHtml` dan `urlTransform` dengan allowlist skema. OWASP menyarankan output encoding dan
  memperingatkan `dangerouslySetInnerHTML` tanpa sanitasi [owasp-xss]. Varian komentar:
  - `headingOffset` sehingga heading komentar tidak menyaingi heading halaman;
  - gambar selalu dirender sebagai tautan, bukan `<img>`, agar komentar tidak memicu request otomatis
    dari browser pembaca;
  - tanpa footnote dan tabel lebar bila tidak dibutuhkan.
- **Batas panjang** 4.000 karakter (validasi server, `422`). monday mengizinkan 46.000 karakter
  [mon-updates], tetapi konten panjang di Palemo masuk Knowledge. OWASP API4 meminta batas ukuran input
  di server [owasp-api4].
- **Edit** hanya oleh penulis, dengan `If-Match`. Tampilkan "diedit" dan waktu edit. Tanpa batas waktu
  edit: tidak ada pembanding yang mendokumentasikannya, dan audit menyimpan jejak perubahan.
- **Riwayat edit.** Isi sebelum edit tidak disimpan di audit (lihat di bawah). Bila riwayat isi
  dibutuhkan, simpan di tabel `task_comment_revisions` dengan aturan baca yang sama dengan komentar.
  Untuk gelombang 1, cukup penanda "diedit".
- **Hapus** adalah soft delete: `deleted_at` dan `deleted_by` diisi, `body` dikosongkan. Baris tetap ada
  agar tautan notifikasi tidak patah dan daftar tetap konsisten; Asana menampilkan "This comment was
  deleted" untuk kasus serupa [asana-comments]. Penulis menghapus miliknya; admin menghapus milik siapa
  pun (pola Trello dan Jira [trello-comment] [jira-perm]).
- **Audit** `task_comment.create`, `.update`, `.delete` dengan aktor, tenant, task, komentar, request
  ID, dan panjang teks sebelum dan sesudah, tanpa isi. Pola ini sama dengan `review.update_notes` di
  Palemo dan sesuai OWASP Logging yang mengecualikan data sensitif dari log [owasp-logging].
- **Idempotensi.** `POST` komentar wajib `Idempotency-Key` (aturan AGENTS.md; paket `idempotency`
  Palemo).
- **Mass assignment.** DTO masukan hanya berisi `body`; `task_id` dari path, `author_id` dari sesi
  [owasp-mass].

#### Mention

- Klien menyimpan mention sebagai token id di Markdown, misalnya `@[Nama](mention:<uuid>)` atau
  `@[user:<uuid>]`. Server mengurai token dan menyimpan `task_comment_mentions (tenant_id, comment_id,
  user_id)`.
- Nama dirender dari id saat dibaca, sehingga perubahan nama tidak meninggalkan data lama, dan teks
  bebas tidak bisa memalsukan mention.
- Linear dan ClickUp menautkan mention ke pengguna, bukan teks [linear-editor] [cu-mentions].

#### Follower

- `task_followers (tenant_id, task_id, user_id, reason, created_at)`, primary key `(task_id, user_id)`.
  `reason` mencatat asal follow (`creator`, `pic`, `reviewer`, `commenter`, `mention`, `manual`), mirip
  daftar alasan GitHub [gh-notif-api].
- Status "berhenti mengikuti" disimpan sebagai baris dengan `muted_at`, bukan dihapus, sehingga follow
  otomatis berikutnya (misalnya berkomentar lagi) tidak diam-diam mengikutkan kembali. GitHub
  menyediakan status "ignored" per thread sampai pengguna berkomentar atau di-mention [gh-notif-api];
  Palemo memakai aturan yang sama: komentar atau mention baru membuka kembali follow.

#### Notifikasi

- `notifications`: `id`, `tenant_id`, `recipient_id`, `kind`, `entity_type`, `entity_id` (task atau
  KPI), `source_type`, `source_id` (komentar, review, check-in), `actor_id`, `created_at`, `read_at`,
  `group_key`.
- `kind` adalah enum tertutup: `task_assigned`, `mentioned`, `comment_on_followed`,
  `review_requested`, `review_decided`, `due_soon`, `recurring_created`, dan seterusnya.
- **Tanpa teks bebas.** Judul task dan cuplikan komentar diambil saat inbox dibaca, lewat aturan baca
  task. Pola ini sama dengan `ActivityEntry` Palemo.
- **Retensi** 90 hari untuk yang sudah dibaca, 180 hari untuk yang belum. Pembanding menyimpan 3 sampai
  6 bulan [cu-inbox] [mon-notif].

#### RLS

- Semua tabel baru punya `tenant_id`, `ENABLE` dan `FORCE ROW LEVEL SECURITY`, serta kebijakan `USING`
  dan `WITH CHECK` terhadap `current_setting('app.tenant_id')`. PostgreSQL menolak secara default bila
  tidak ada kebijakan, dan pemilik tabel melewati RLS kecuali `FORCE` [pg-rls]. `USING` menyembunyikan
  baris tanpa galat, sedangkan `WITH CHECK` menolak tulis dengan galat [pg-policy].
- RLS hanya menjaga tenant. Izin baca task (divisi, project, pembuat) tetap ditegakkan di authz Go,
  sama dengan aturan Palemo yang ada.
- Pemeriksaan foreign key melewati RLS [pg-rls], jadi `task_id` dari klien harus selalu dibaca lewat
  query bertenant dan diotorisasi sebelum dipakai.

**Sengaja tidak dipakai:**

- **Rich text HTML** (`html_text` seperti Asana [asana-story]): butuh sanitizer HTML penuh di server dan
  klien. OWASP menyarankan DOMPurify bila HTML harus diterima [owasp-xss]; Markdown dengan `skipHtml`
  menghindari kebutuhan itu.
- **Isi komentar di audit:** menggandakan data dan membuat log aktivitas berisi teks bebas.
- **Judul task di baris notifikasi:** bocor setelah akses dicabut.

### B2. Pembuatan notifikasi yang andal

#### Transaksi yang sama dengan mutasi

- **Masalah dual-write.** Menulis perubahan lalu mengirim pesan di luar transaksi bisa kehilangan pesan
  (crash setelah commit) atau mengirim pesan untuk perubahan yang gagal. Solusi outbox: simpan pesan di
  database dalam transaksi yang sama, lalu relay yang memprosesnya [outbox].
- **River sebagai outbox.** `InsertTx` menyisipkan job di transaksi bisnis; job hanya terlihat oleh
  worker bila transaksi commit, sehingga worker bisa mengandalkan data yang ikut ter-commit [river-tx]
  [river-pkg]. Di Palemo pakai `jobs.Enqueue(ctx, client, tx, args, opts)` dengan `tx` mutasi.
- **Argumen job** hanya id: `{tenant_id, event, entity_id, source_id, actor_id}`. Contoh River hanya
  meneruskan id, dan dokumentasi Python River menyarankan argumen minimal [river-python]. Jangan
  menaruh judul atau isi komentar di argumen.

#### Idempotensi dan dedupe

- Outbox bisa memproses pesan lebih dari sekali, jadi konsumen harus idempoten [outbox]. River menjamin
  unique job hanya disisipkan sekali, tetapi tidak menjamin dikerjakan tepat sekali [river-unique].
- Karena itu dedupe di dua tempat:
  - `UniqueOpts{ByArgs: true}` untuk job fan-out per event [river-unique];
  - unique index `notifications (recipient_id, kind, source_id)` dan `INSERT … ON CONFLICT DO NOTHING`,
    sehingga retry worker tidak menggandakan notifikasi.
- Retry default River: 25 percobaan dengan backoff pangkat empat [river-retry]. Untuk notifikasi,
  batasi `MaxAttempts` (misalnya 5), karena notifikasi yang sangat terlambat tidak berguna.

#### Pengelompokan

- `group_key` = `task:<id>`. Inbox menampilkan satu baris per grup berisi notifikasi terbaru dan
  jumlahnya, seperti ClickUp dan GitHub [cu-inbox] [gh-notif-api].
- Tidak perlu menunda penulisan baris. Pengelompokan terjadi saat dibaca, sehingga tidak ada jendela
  waktu yang membuat notifikasi terlambat. Digest dengan jeda hanya untuk email (Jira menunda komentar
  hingga 10 menit tetapi mengirim mention dan penugasan langsung [jira-settings]).

#### Fan-out tanpa N+1

- Worker menghitung penerima dengan satu query: follower aktif ∪ penerima langsung, dikurangi pelaku,
  dikurangi yang tidak lagi bisa membaca task. Tulis dengan satu `INSERT … SELECT` atau satu batch.
- Bila satu mutasi menghasilkan banyak job (misalnya impor), pakai `InsertManyTx`, yang tetap
  transaksional [river-batch].
- Tanpa `@semua`, penerima per event dibatasi follower task (puluhan orang), bukan seluruh divisi.

#### Pengecualian pelaku

- Penerima selalu dikurangi `actor_id`. Trello, Linear, dan Asana tidak memberi tahu pengguna atas
  tindakannya sendiri [trello-notif] [linear-notif] [asana-email].

#### Cek izin baca dua kali

- **Saat dibuat:** worker memeriksa izin baca task untuk setiap calon penerima. Jira hanya mengirim
  notifikasi kepada pengguna yang bisa melihat item [jira-notif-access].
- **Saat dibuka:** endpoint inbox menggabungkan notifikasi dengan task lewat aturan baca saat ini.
  Notifikasi untuk task yang tidak lagi bisa dibaca disembunyikan (atau tampil sebagai "Task tidak
  tersedia" tanpa judul). OWASP: periksa izin setiap kali objek diakses [owasp-idor] dan pada setiap
  request [owasp-authz].
- Hitungan belum dibaca memakai aturan yang sama, sehingga angka di lonceng tidak membocorkan
  keberadaan task.

**Sengaja tidak dipakai:**

- **Goroutine atau `go func()` setelah commit:** hilang saat proses berhenti; persis masalah dual-write
  [outbox].
- **Message broker terpisah (Kafka, RabbitMQ):** Trello butuh ini pada skala jutaan pengguna
  [trello-kafka]; Palemo sudah punya River di Postgres.
- **Trigger database yang menulis notifikasi:** logika penerima dan izin baca ada di Go, bukan di SQL.

### B3. Mention

- **Siapa yang boleh di-mention:** hanya orang yang bisa membaca task, seperti Jira [jira-mention] dan
  team privat Linear [linear-private].
- **Autocomplete** `GET /tasks/{task_id}/mention-candidates?q=`:
  - hanya pengguna di tenant pemanggil yang bisa membaca task;
  - urutan: PIC, reviewer, follower, lalu anggota tim task;
  - kembalikan `id`, nama, dan avatar, tanpa email;
  - `limit` maksimal 20, `q` minimal 1 karakter kecuali untuk daftar awal (PIC dan reviewer);
  - pemanggil harus bisa membaca task, bila tidak `404`.
- **Enumerasi pengguna.** Autocomplete adalah jalan klasik enumerasi. Membatasi hasil ke orang yang
  sudah terlihat di konteks task membuat endpoint ini tidak membuka informasi baru. Respons seragam
  untuk task yang tidak ada dan task yang tidak boleh dibaca mengikuti OWASP Authentication
  [owasp-authn].
- **Validasi server.** Server mengurai token mention dan memeriksa semua id dalam satu query. Id yang
  tidak bisa membaca task ditolak dengan `422 mention_not_allowed` sebelum komentar disimpan. Klien
  tidak pernah mengirim daftar penerima.
- **Orang tanpa akses.** Tidak ada notifikasi, tidak ada undangan, tidak ada akses baru. ClickUp juga
  tidak memberi tahu orang yang tidak diberi akses [cu-mentions].
- **Spam mention:**
  - maksimal 20 mention per komentar;
  - satu notifikasi per penerima per komentar (unique `(recipient_id, kind, source_id)`);
  - mengedit komentar hanya memberi tahu mention baru, bukan mengulang semua; monday tidak mengirim
    notifikasi baru saat update diedit [mon-notif];
  - rate limit pembuatan komentar per pengguna (paket `ratelimit` Palemo), sesuai OWASP API4
    [owasp-api4].

**Sengaja tidak dipakai:**

- **`@semua` atau mention divisi.** monday membatasi `@everyone` ke subscriber item [mon-updates];
  Palemo belum butuh fan-out ke seluruh divisi.
- **Mention yang mengundang orang ke task** (ClickUp [cu-mentions]): akses Palemo mengikuti struktur
  divisi dan project.

### B4. Pembaruan langsung

#### Perbandingan transport untuk Go, Postgres, dan deploy lokal

| Kriteria | Polling dengan `If-None-Match` | SSE | WebSocket |
|---|---|---|---|
| Arah | Klien bertanya | Server ke klien | Dua arah |
| Autentikasi | Cookie sesi biasa | Cookie sesi (same-origin, `EventSource` mengirim cookie) [whatwg-sse] [owasp-session] | Tidak ada mekanisme autentikasi bawaan; wajib validasi `Origin` [rfc6455] [owasp-ws] |
| Reconnect | Tidak perlu | Bawaan, dengan `Last-Event-ID` dan `retry` [whatwg-sse] | Harus dibuat sendiri |
| Proxy | Tanpa masalah | Butuh buffering mati dan heartbeat [nginx-proxy] [caddy-rp] | Butuh dukungan upgrade |
| Koneksi terbuka | Tidak ada | Satu per tab; batas 6 per origin tanpa HTTP/2 [mdn-es] | Satu per tab |
| Go | Handler biasa | `http.ResponseController` untuk `Flush` dan `SetWriteDeadline` [go-http] | Butuh pustaka pihak ketiga |
| Kecocokan Palemo | Gelombang 1 | Gelombang 7 | Tidak |

- **Polling yang efisien.** GitHub mengoptimalkan API notifikasinya untuk polling dengan
  `Last-Modified`/`If-Modified-Since`; respons `304` tidak dihitung ke rate limit, dan header
  `X-Poll-Interval` mengatur frekuensi [gh-notif-api]. RFC 9110: `If-None-Match` memakai perbandingan
  lemah dan server menjawab `304` bila representasi tidak berubah [rfc9110]. Untuk Palemo:
  - `GET /me/notifications/unread-count` mengembalikan `ETag` dari `(max(created_at), count)`;
  - klien mengirim `If-None-Match`, server menjawab `304` tanpa body.

#### Polling di gelombang 1

- TanStack Query: `refetchInterval` mengambil ulang berkala, `refetchIntervalInBackground` default
  `false` sehingga tab di latar tidak polling, dan `refetchOnWindowFocus` mengambil ulang saat tab
  difokuskan bila data basi [tq-usequery].
- Papan dan My work: `refetchInterval` 30 detik dan `refetchOnWindowFocus: true` hanya pada query
  papan, daftar My work, dan task yang terbuka. Default global Palemo tidak diubah.
- Lonceng: 60 detik dengan `If-None-Match`.
- Trello melambatkan polling ke 10 detik saat idle [trello-stack]; Palemo cukup menghentikan polling
  saat tab tersembunyi.

#### SSE di gelombang 7

- **Format.** `text/event-stream`, field `id`, `event`, `data`, `retry`. Saat tersambung ulang, browser
  mengirim `Last-Event-ID`. Server bisa menghentikan reconnect dengan `204` [whatwg-sse].
- **Isi event hanya sinyal.** Contoh: `event: task.changed`, `data: {"id":"…"}` atau
  `event: inbox.changed`. TkDodo menyarankan mengirim event, bukan objek data lengkap, lalu
  menginvalidasi query; event untuk entitas yang tidak sedang dilihat tidak memicu apa pun
  [tkdodo-ws].
- **Integrasi TanStack Query: invalidate, bukan tulis cache.** `invalidateQueries` membuat query
  terkait diambil ulang lewat endpoint biasa yang memeriksa izin [tq-inval]. `setQueryData` hanya untuk
  respons mutasi milik sendiri, dan harus imutabel [tq-updates]. Menulis cache dari event SSE berarti
  stream membawa data task, sehingga setiap event harus disaring per izin baca; invalidasi menghindari
  itu.
- **`LISTEN`/`NOTIFY`:**
  - payload harus lebih pendek dari 8.000 byte pada konfigurasi default [pg-notify]; kirim id saja;
  - notifikasi baru terkirim saat transaksi commit, sehingga sinyal tidak muncul untuk perubahan yang
    gagal [pg-notify];
  - notifikasi identik di satu transaksi dilipat menjadi satu [pg-notify];
  - antrean 8 GB; bila penuh, transaksi yang memanggil `NOTIFY` gagal saat commit [pg-notify];
    listener yang macet harus diputus;
  - `LISTEN` terikat ke sesi dan hilang saat sesi berakhir [pg-listen]. Notifikasi selama koneksi
    putus tidak diputar ulang (disimpulkan dari sifat sesi; dokumentasi tidak menyatakannya
    eksplisit);
  - `LISTEN` tidak berfungsi di transaction pooling PgBouncer, sedangkan `NOTIFY` berfungsi
    [pgbouncer].
- **pgx.** Satu koneksi khusus per proses API: `pgxpool.Acquire` lalu `Hijack` (pemanggil bertanggung
  jawab menutup koneksi) [pgxpool], kemudian loop `Conn.WaitForNotification(ctx)` [pgx]. Koneksi ini
  tidak kembali ke pool, jadi `MaxConns` pool tidak berkurang diam-diam. Saat koneksi putus: buat ulang
  dengan backoff, lalu kirim event `resync` ke semua klien agar mereka menginvalidasi semua query
  aktif.
- **`Last-Event-ID`.** Karena `NOTIFY` tidak menyimpan riwayat, server tidak memutar ulang event. Bila
  `Last-Event-ID` berasal dari proses lain atau terlalu lama, kirim `resync`. Ini mengikuti pelajaran
  monday: event yang terlewat diatasi dengan memuat ulang [mon-eng]. Linear memecahkan hal yang sama
  dengan log aksi berurutan per workspace [linear-delta]; Palemo tidak butuh kompleksitas itu.
- **Autentikasi.** Same-origin, cookie sesi `HttpOnly`, `Secure`, `SameSite` [owasp-session]. Endpoint
  SSE adalah `GET` yang aman dan tidak mengubah state, sesuai OWASP CSRF [owasp-csrf] dan RFC 9110
  [rfc9110]. Jangan menaruh token di query string [owasp-ws]. Periksa sesi saat koneksi dibuka dan
  setiap heartbeat; tutup koneksi saat sesi berakhir atau logout back-channel SSO.
- **Isolasi tenant dan pengguna.** Hub di memori memetakan koneksi ke `(tenant_id, user_id)`. Kanal
  `NOTIFY` membawa `tenant_id`; hub hanya meneruskan ke koneksi tenant itu. Event `inbox.changed`
  hanya ke `recipient_id`. Event `task.changed` boleh ke semua koneksi tenant karena isinya hanya id
  dan data diambil ulang lewat izin baca; bila id task dianggap sensitif, saring dengan izin baca di
  hub.
- **Backpressure.** Setiap koneksi punya kanal berkapasitas kecil. Bila penuh, buang event dan tandai
  koneksi untuk `resync`, jangan memblok hub. Batasi koneksi per pengguna (misalnya 5) dan per proses.
- **Heartbeat.** Kirim baris komentar (`:`) secara berkala; spesifikasi menyarankan sekitar 15 detik
  untuk proxy lama [whatwg-sse]. `proxy_read_timeout` nginx default 60 detik [nginx-proxy]. Kirim
  `X-Accel-Buffering: no` untuk nginx [nginx-proxy]; Caddy otomatis flush untuk `text/event-stream`
  [caddy-rp].
- **Timeout Go.** `WriteTimeout` server berlaku global; route SSE memperpanjang tenggat per heartbeat
  lewat `ResponseController.SetWriteDeadline` dan memanggil `Flush` [go-http]. `Request.Context`
  dibatalkan saat klien memutus koneksi [go-http]; hub membersihkan pendaftaran saat itu.
- **Batas 6 koneksi.** Tanpa HTTP/2, setiap `EventSource` memakai satu dari enam koneksi per origin di
  semua tab [mdn-es]. Pilihan: HTTP/2 di depan biner (batas default 100 stream) atau satu koneksi
  bersama lewat `BroadcastChannel` dan Web Lock.
- **Fallback.** Bila SSE gagal berulang (proxy memblok), klien kembali ke polling gelombang 1. Polling
  tetap ada sebagai jalur cadangan.

#### Konflik dua orang di kartu yang sama

- Palemo sudah memakai `If-Match`: perubahan dengan versi usang mendapat `412`, tidak menimpa. Ini lebih
  aman daripada "simpanan terakhir menang" ClickUp [cu-collab] dan Figma per properti [figma-mp].
- Saat `412`: ambil ulang task, tampilkan "Task sudah diubah", dan pertahankan isian pengguna di form
  agar bisa diterapkan ulang.
- Pengurutan kartu tidak menaikkan `version` (rank pecahan), jadi dua orang yang menggeser kartu
  berbeda tidak saling menolak.

**Sengaja tidak dipakai:**

- **WebSocket:** tanpa autentikasi bawaan, rentan Cross-Site WebSocket Hijacking bila `Origin` tidak
  divalidasi [rfc6455] [owasp-ws], dan Palemo tidak mengirim data dari klien lewat kanal langsung.
- **Sync engine lokal ala Linear** [linear-delta]: biaya tinggi; aplikasi Palemo bergantung pada
  server sebagai sumber kebenaran.
- **Menulis data dari event ke cache:** lihat alasan invalidasi di atas.

### B5. Email

Status: **nanti** (gelombang 6). Bila dibangun:

- **Template.** Teks dan HTML sederhana, satu bahasa per penerima (preferensi bahasa pengguna), dirender
  di server dari kunci terjemahan.
- **Isi minimal.** Jumlah notifikasi belum dibaca dan tautan ke inbox, tanpa judul task, isi komentar,
  atau nama orang lain. OWASP Logging mengecualikan PII sensitif dari log [owasp-logging], dan email
  disimpan di server email di luar kendali RLS. Panduan OWASP khusus isi email notifikasi tidak
  terverifikasi; yang ada adalah larangan mengirim kata sandi lewat email [owasp-forgot].
- **Digest.** Per jam, hanya notifikasi yang belum dibaca di aplikasi; Trello dan Linear melewatkan yang
  sudah dibaca [trello-notif] [linear-notif]. Penugasan dan keputusan review boleh langsung (pola Jira
  [jira-settings]).
- **Berhenti berlangganan.**
  - `List-Unsubscribe` [rfc2369] dan `List-Unsubscribe-Post: List-Unsubscribe=One-Click` dengan satu
    URI HTTPS, ditandatangani DKIM, tanpa cookie [rfc8058].
  - Google mewajibkan one-click unsubscribe untuk pesan pemasaran dan berlangganan, mengecualikan
    pesan transaksional, dan menyarankan permintaan diproses dalam 48 jam [google-sender]
    [google-faq]. Digest notifikasi adalah pesan berlangganan, jadi pasang header ini.
  - Token unsubscribe acak, sekali pakai per jenis, dan hanya mematikan email, tidak membuka sesi.
- **Preferensi per jenis:** satu sakelar email, lalu per jenis. Slack menemukan bahwa sistem preferensi
  yang terpecah membuat pengguna kehilangan kepercayaan [slack-notif]; pakai satu halaman setelan.
- **Antrean dan retry.** Satu job River per penerima per digest, unik `ByArgs` dan `ByPeriod`
  [river-unique], dengan `MaxAttempts` terbatas [river-retry].
- **Batas laju.** Batasi kirim per menit per instance; OWASP API4 menyebut pengiriman email sebagai biaya
  per request yang harus dibatasi [owasp-api4].
- **SPF dan DKIM** untuk domain pengirim; DMARC bila volume besar [google-sender].
- **Kredensial SMTP** disimpan dengan `secretbox` Palemo, diatur `platform_admin`, tidak pernah di log.

**Sengaja tidak dipakai:**

- **Email per kejadian secara langsung untuk semua jenis:** terlalu bising; pembanding beralih ke
  digest.
- **Push mobile atau browser:** Web Push melewati layanan push milik vendor browser di internet, tidak
  cocok untuk deploy lokal; Linear pun tidak lagi menerima langganan push browser baru
  [linear-notif].

### B6. UI

Prinsip umum dari `ux-clarity-principles.md`: satu primary per area, paling banyak lima pilihan utama,
badge hanya untuk status yang mengubah tindakan, dan riwayat di tingkat kedua.

- **Lonceng.**
  - Satu ikon di header dengan angka belum dibaca dari notifikasi langsung saja (penugasan, mention,
    review, tenggat). Notifikasi dari follow tampil di inbox tetapi tidak menaikkan angka, seperti
    Jira [atl-inapp].
  - Angka dibatasi tampilan "99+"; query hitungan dibatasi `LIMIT 100`.
  - `aria-label` lengkap, misalnya "Notifikasi, 3 belum dibaca", dengan pluralisasi Lingui
    [lingui-plurals].
- **Inbox.**
  - Panel atau halaman dengan dua filter: "Belum dibaca" dan "Semua".
  - Satu baris per task (grup): judul, notifikasi terbaru, pelaku, waktu relatif, jumlah lain.
  - "Tandai semua dibaca" sebagai aksi sekunder; tandai satu grup dibaca saat dibuka. GitHub dan Linear
    menyediakan read, unread, dan tandai semua [gh-notif-about] [linear-inbox].
- **Tautan ke entitas.** Notifikasi komentar membuka sheet task dengan fokus ke komentar itu
  (`?comment=<id>`), menggulir ke sana, dan menyorotnya sebentar. Komentar yang sudah dihapus
  menampilkan penanda "Komentar dihapus" di posisi itu.
- **Aksesibilitas pembaruan langsung.**
  - Pesan status harus bisa dibaca teknologi bantu tanpa menerima fokus [wcag-413].
  - Pakai `aria-live="polite"`; `assertive` hanya untuk interupsi yang benar-benar perlu
    [aria-live] [mdn-live]. Live region harus ada di markup awal sebelum diisi [mdn-live].
  - Jangan umumkan setiap refetch. Umumkan hanya perubahan yang relevan bagi pengguna, misalnya
    "2 notifikasi baru", paling sering sekali per menit.
  - Jangan memindahkan fokus saat data berubah. Konten yang diperbarui otomatis harus bisa dijeda atau
    diatur frekuensinya [wcag-222]; WCAG AAA menyarankan perubahan konteks hanya atas permintaan
    pengguna [wcag-325].
- **Kartu bergeser saat menyeret.**
  - Selama drag berlangsung, jangan terapkan hasil refetch ke papan: tunda polling atau invalidasi
    sampai drop atau batal. TanStack Query membatalkan refetch yang sedang berjalan sebelum optimistic
    update agar tidak menimpanya [tq-optimistic].
  - Setelah drop, terapkan optimistic update, kirim `move`, lalu invalidasi.
  - Bila kartu yang sedang diseret berubah di server (misalnya dipindah orang lain), server
    menolak dengan aturan transisi yang ada, dan UI mengembalikan kartu dengan pesan.
  - Papan Palemo memakai drag HTML5 bawaan. Bila kelak pindah ke dnd-kit, pakai `announcements` dan
    `screenReaderInstructions` yang dilokalkan [dndkit-a11y] dan `DragOverlay` untuk item yang bisa
    di-unmount selama drag [dndkit-overlay].
- **Komentar di sheet task.** Satu bagian "Komentar" dengan satu kolom input dan satu tombol kirim.
  Draf disimpan lokal per task (Linear menyimpan draf komentar [linear-comment]). Tombol "Ikuti" di menu
  atau header sheet, bukan tombol primary.
- **Kartu papan.** Tidak ada badge baru. Jumlah komentar dan lampiran, bila ditampilkan, berupa ikon dan
  angka biasa (aturan H2 dan H3).
- **i18n.**
  - Semua teks lewat Lingui, termasuk teks notifikasi yang disusun di klien dari `kind` dan id.
  - Pluralisasi dengan `plural` [lingui-plurals].
  - Waktu relatif dengan `Intl.RelativeTimeFormat` sesuai locale [mdn-rtf].
  - Teks notifikasi berupa label dan nilai ("Ditambahkan sebagai PIC", "Review: Revisi"), bukan
    kalimat penjelasan.

**Sengaja tidak dipakai:**

- **Tab Later, snooze, dan Save** (Linear, ClickUp, GitHub): menambah pilihan utama; tunggu permintaan
  nyata.
- **Toast untuk setiap notifikasi:** mengganggu dan menjadi live region yang berisik.

### B7. Keamanan dan performa

#### Checklist OWASP

| Risiko | Kontrol di Palemo | Sumber |
|---|---|---|
| XSS di komentar | Markdown lewat `SafeMarkdown` (`skipHtml`, `urlTransform`); tanpa `dangerouslySetInnerHTML` | [owasp-xss] |
| IDOR/BOLA di notifikasi | Endpoint inbox hanya membaca `recipient_id = sesi`; tandai dibaca memakai `WHERE recipient_id = sesi`; id dari klien tidak dipercaya | [owasp-idor] [owasp-api1] |
| IDOR di komentar dan lampiran | Semua akses lewat task yang dibaca dengan izin; `404` seragam | [owasp-idor] [owasp-authz] |
| Enumerasi pengguna | Kandidat mention hanya orang yang bisa membaca task; tanpa email | [owasp-authn] |
| Konsumsi sumber daya | Batas panjang komentar, mention per komentar, `limit` halaman, rate limit komentar dan unggah, ukuran berkas | [owasp-api4] |
| Mass assignment | DTO masukan eksplisit | [owasp-mass] |
| CSRF | Mutasi hanya `POST`/`PATCH`/`DELETE`; SSE dan unduhan `GET` tanpa efek | [owasp-csrf] |
| Log | Tanpa isi komentar, nama berkas lengkap, token, atau email | [owasp-logging] |
| Unggah berkas | Lihat B9 | [owasp-upload] |

#### Indeks

- `task_comments (tenant_id, task_id, created_at, id) WHERE deleted_at IS NULL` untuk daftar
  berkursor.
- `notifications (tenant_id, recipient_id, created_at DESC, id)` untuk inbox.
- `notifications (tenant_id, recipient_id) WHERE read_at IS NULL` untuk hitungan belum dibaca. Indeks
  parsial hanya dipakai bila `WHERE` query menyiratkan predikatnya, dan klausa berparameter tidak
  cocok dengan indeks parsial [pg-partial]; tulis `read_at IS NULL` sebagai literal di query.
- `notifications (recipient_id, kind, source_id)` unik untuk dedupe.
- `task_followers` primary key `(task_id, user_id)`, plus `(tenant_id, user_id)`.
- Jumlah komentar dan lampiran per kartu didenormalisasi ke `tasks`, seperti
  `knowledge_items.open_comment_count`.

#### Retensi dan pembersihan

- Job River periodik harian menghapus notifikasi kedaluwarsa dalam batch kecil (misalnya 5.000 baris per
  transaksi) agar tidak mengunci tabel lama. Job periodik River dijalankan leader dan bisa terlewat saat
  pergantian leader, jadi pasangkan dengan unique job [river-periodic].
- Bila tabel notifikasi tumbuh melebihi RAM server, pertimbangkan partisi per bulan: menghapus partisi
  jauh lebih cepat daripada `DELETE` massal dan menghindari beban `VACUUM` [pg-partition].
- River membersihkan job selesai sendiri (default 24 jam; Palemo mengatur 30 hari) [river-maint].
- Lampiran yatim dibersihkan oleh pembersih objek yang sudah ada.

### B8. Strategi pengujian

- **Keamanan lintas tenant dan lintas izin** (pola `internal/securitytest` dan `db_security_test.go`):
  - pengguna tenant B tidak bisa membaca, menulis, atau menandai dibaca komentar, notifikasi,
    follower, dan lampiran tenant A, termasuk dengan id yang benar (`404`);
  - pengguna di divisi lain yang tidak bisa membaca task tidak bisa berkomentar, me-mention, atau
    mengunduh lampiran;
  - kandidat mention tidak memuat orang yang tidak bisa membaca task;
  - mention ke orang tanpa akses ditolak `422`;
  - notifikasi yang dibuat sebelum akses dicabut tidak menampilkan judul task sesudahnya;
  - RLS: query tanpa `app.tenant_id` mengembalikan nol baris; `WITH CHECK` menolak sisipan tenant
    lain.
- **Outbox dan job:**
  - mutasi yang di-rollback tidak meninggalkan job dan tidak membuat notifikasi;
  - job yang dijalankan dua kali tidak menggandakan notifikasi;
  - pelaku tidak menerima notifikasi atas tindakannya;
  - fan-out ke 50 follower memakai jumlah query konstan (uji dengan penghitung query);
  - follower yang kehilangan akses dilewati.
- **SSE:**
  - stream menolak tanpa sesi (`401`) dan menutup saat sesi berakhir;
  - event tenant A tidak sampai ke koneksi tenant B;
  - `inbox.changed` hanya sampai ke penerima;
  - heartbeat terkirim dalam interval yang ditentukan;
  - koneksi listener yang diputus memicu `resync`;
  - batas koneksi per pengguna ditegakkan.
- **Lampiran:** lihat B9.
- **Tugas berulang:** lihat B10.
- **Journey kolaborasi dua pengguna** di `journeys` (Playwright, dua `browser.newContext`):
  1. Supervisor menambahkan Staff sebagai PIC; Staff melihat angka di lonceng dan membuka task dari
     inbox.
  2. Rekan me-mention Staff di komentar; Staff membuka notifikasi dan sheet menyorot komentar itu.
  3. Staff membalas; rekan menerima notifikasi komentar.
  4. Staff mengajukan review; reviewer memutuskan revisi; Staff menerima notifikasi dan task berada di
     kolom revisi.
  5. Rekan memindahkan kartu; papan Staff berubah tanpa memuat ulang (dalam interval polling).
  6. Staff mengunggah PDF bukti; rekan bisa mengunduh, orang dari divisi lain mendapat `404`.

### B9. Lampiran berkas

- **Penyimpanan.** Pakai `objectstore` dan pola unggah Knowledge:
  - kunci `tenants/{tenant_id}/tasks/{task_id}/attachments/{attachment_id}` dengan UUIDv7 dari API;
    nama berkas pengguna tidak masuk kunci;
  - urutan: batasi ukuran → baca dan validasi → unggah objek → transaksi (izin, kuota, baris
    `task_attachments`, audit) → hapus objek bila transaksi gagal; pembersih yatim untuk sisanya;
  - OWASP: simpan di server lain atau di luar webroot, dan petakan id publik ke nama tersimpan lewat
    handler [owasp-upload].
- **Validasi tipe.** Allowlist ekstensi yang dibutuhkan bisnis [owasp-upload]:
  - gambar: JPEG, PNG, WebP;
  - dokumen: PDF, DOCX, XLSX, PPTX, CSV.
  - Jangan percaya `Content-Type` klien [owasp-upload].
  - Periksa signature isi; OWASP mengingatkan pemeriksaan signature tidak cukup sendirian
    [owasp-upload]. Di Go, `http.DetectContentType` hanya membaca 512 byte pertama [go-http] dan
    mengenali OOXML sebagai `application/zip`, jadi DOCX/XLSX/PPTX diperiksa lagi di level kontainer
    (`[Content_Types].xml`), seperti paket `docx` Palemo.
  - Ekstensi, signature, dan isi kontainer harus cocok; bila tidak, `415`.
  - Gambar boleh di-encode ulang untuk membuang metadata (lokasi GPS foto), dengan catatan OWASP bahwa
    ini tidak menjamin semua konten berbahaya hilang [owasp-upload].
  - ZIP mentah ditolak; OWASP tidak menyarankannya karena bisa memuat semua jenis berkas dan ZIP bomb
    [owasp-upload].
- **Batas ukuran dan kuota.**
  - 25 MB per berkas (konfigurasi), 20 berkas per task, dan kuota per tenant (misalnya 5 GB) yang
    diperiksa di transaksi. Batas berlaku juga setelah dekompresi untuk kontainer [owasp-upload].
  - `MaxBytesReader` atau `LimitReader` seperti `knowledge/document.go`.
- **Pemindaian malware.**
  - OWASP: "Run the file through an antivirus or a sandbox if available" dan CDR untuk PDF/DOCX
    [owasp-upload].
  - Opsi lokal: ClamAV `clamd` dengan perintah `INSTREAM` lewat soket [clamav-proto].
    - `StreamMaxLength` default 100 MB [clamav-conf].
    - Socket TCP clamd tanpa autentikasi, jadi jangan diekspos ke luar host [clamav-scan].
    - Signature diperbarui lewat `freshclam` yang butuh internet [clamav-sig], atau lewat mirror
      privat untuk jaringan tertutup [clamav-mirror].
  - Rekomendasi: **opsional per instance**. Bila diaktifkan, berkas berstatus `pending` sampai lolos
    pindai lewat job River, dan unduhan ditolak sebelum itu. Bila tidak diaktifkan, tampilkan status
    "tidak dipindai" di setelan instance, bukan di setiap berkas.
- **Unduhan.**
  - Selalu lewat API (`GET /tasks/{task_id}/attachments/{id}/file`) dengan pemeriksaan izin baca task
    setiap request [owasp-idor]; tanpa presigned URL dan tanpa bucket publik (pola Knowledge).
  - `Content-Disposition: attachment` dengan `filename` ASCII dan `filename*` UTF-8 [rfc6266]
    [rfc8187] [mdn-cd].
  - `X-Content-Type-Options: nosniff` agar browser memakai `Content-Type` apa adanya [mdn-nosniff].
  - `Content-Type` dari hasil validasi server, bukan dari klien.
  - `Cache-Control: no-store`.
  - SVG dan HTML tidak diterima; SVG yang dibuka langsung bisa menjalankan skrip [mdn-svg].
  - Pratinjau gambar inline hanya untuk JPEG, PNG, dan WebP yang sudah divalidasi, dari endpoint yang
    sama dengan `nosniff`.
- **Nama berkas aman.** Simpan nama asli hanya sebagai metadata tampilan:
  - maksimal 200 karakter;
  - buang path, karakter kontrol, `..`, dan titik di awal;
  - perlakukan sebagai saran saat diunduh [rfc6266] [owasp-upload].
- **Izin.**
  - Unggah: tim task (aturan `ActionTaskMove`), selama task belum `done` atau `rejected`.
  - Hapus: pengunggah atau admin, sama dengan izin "Delete own" dan "Delete all" Jira [jira-perm].
  - Lampiran pada task yang sudah disetujui tidak bisa dihapus PIC, karena menjadi bukti review.
- **Retensi.**
  - Task diarsipkan: lampiran tetap.
  - Task dihapus (soft delete): lampiran ikut tidak bisa diakses; objek dihapus oleh job setelah masa
    tenggat yang sama dengan pemulihan task.
  - Hapus lampiran: soft delete baris, objek dihapus job.
- **Audit** `task_attachment.create` dan `.delete` dengan ukuran, tipe, dan hash SHA-256, tanpa isi.
  Nama berkas tidak masuk audit karena bisa memuat data pribadi (OWASP Logging [owasp-logging]).
- **Lampiran di komentar: nanti.** ClickUp menampilkan lampiran komentar di daftar lampiran task
  [cu-attach]. Bila ditambahkan, komentar merujuk id lampiran task, bukan berkas terpisah.
- **Tes keamanan:**
  - unduh lampiran tenant lain dengan id yang benar → `404`;
  - unduh lampiran task yang tidak bisa dibaca → `404`;
  - unggah HTML, SVG, ZIP mentah, EXE, dan berkas dengan ekstensi `.pdf` tetapi isi HTML → `415`;
  - DOCX palsu (ZIP tanpa `[Content_Types].xml` yang benar) → `415`;
  - berkas melebihi batas → `413`; kuota tenant habis → `409`;
  - header unduhan: `attachment`, `nosniff`, `no-store`, `filename*` benar untuk nama non-ASCII;
  - transaksi gagal setelah unggah objek → objek terhapus atau ditangani pembersih yatim.

**Sengaja tidak dipakai:**

- **Versi lampiran:** hanya monday [mon-files]; dokumen berversi sudah ada di Knowledge.
- **Presigned URL ke browser** (pola Linear [linear-files]): Palemo sengaja tidak memberikannya agar
  izin diperiksa setiap unduhan.
- **Lampiran dari Google Drive atau Dropbox:** tidak cocok untuk deploy lokal; tautan URL di komentar
  sudah cukup.

### B10. Tugas berulang

- **Model sederhana, bukan RRULE penuh.**
  - Pilihan: harian (hari kerja Senin–Jumat atau setiap hari), mingguan (hari tertentu), bulanan
    (tanggal 1–28 atau hari terakhir bulan).
  - Simpan sebagai kolom terstruktur (`frequency`, `weekdays`, `month_day`, `last_day`), bukan string
    RRULE. Model ini setara subset RFC 5545 (`FREQ=DAILY;BYDAY=MO,…,FR`, `FREQ=WEEKLY;BYDAY=…`,
    `FREQ=MONTHLY;BYMONTHDAY=n` atau `BYMONTHDAY=-1`) [rfc5545], sehingga bisa dipetakan ke RRULE bila
    kelak dibutuhkan.
  - Tanggal 29–31 tidak ditawarkan karena RFC 5545 mengabaikan tanggal yang tidak ada [rfc5545], dan
    perilaku itu membingungkan; "hari terakhir bulan" menggantikannya, seperti ClickUp [cu-recur] dan
    Trello [trello-datevar].
- **Kapan dibuat:** terjadwal, bukan saat selesai. Kejadian berikutnya dibuat pada pagi hari mulai
  (misalnya 00:05 di `Tenant.timezone`), sehingga tugas rutin muncul di My work setiap periode walaupun
  yang lama belum selesai. Ini sama dengan "On schedule" ClickUp dan pola Jira [cu-recur] [jira-recur].
  Kejadian yang belum selesai tetap terbuka dan menjadi terlambat sesuai aturan tenggat yang ada.
- **Yang disalin:** judul, deskripsi, PIC, PIC utama, reviewer dan urutannya, `review_required`, label,
  checklist (semua item belum dicentang), tautan knowledge, induk (KPI atau project), dan prioritas.
  Tidak disalin: komentar, lampiran, aktivitas, waktu tercatat, follower manual. Jira juga tidak
  menyalin lampiran dan tautan [jira-recur]; ClickUp tidak membawa waktu tercatat [cu-recur].
- **Tenggat** dihitung dari tanggal kejadian ditambah offset tetap (misalnya tenggat = hari yang sama
  untuk harian, hari Jumat untuk mingguan).
- **Hari libur.** Pembanding tidak menangani libur nasional. Gelombang 4 hanya mengenal hari kerja
  Senin–Jumat. Kalender libur per tenant adalah keputusan terpisah.
- **Zona waktu.** Semua perhitungan memakai `Tenant.timezone`, sama dengan aturan tenggat Palemo.
  ClickUp dan Trello memakai zona waktu pembuat atau komputer pengguna [cu-recur] [trello-tz], yang
  menghasilkan jadwal berbeda per orang; Palemo menghindari itu.
- **Job River yang idempoten.**
  - Satu job periodik (misalnya setiap 15 menit) mencari seri yang jatuh tempo dan menyisipkan job
    "buat kejadian" per `(series_id, occurrence_date)`. Job periodik bisa terlewat saat pergantian
    leader, dan River menyarankan memasangkannya dengan unique job [river-periodic].
  - `UniqueOpts{ByArgs: true}` pada argumen `(series_id, occurrence_date)` [river-unique].
  - Unique index `tasks (recurring_series_id, occurrence_date)` dan `INSERT … ON CONFLICT DO NOTHING`
    sebagai penjaga terakhir, karena River tidak menjamin tepat sekali [river-unique].
  - Penjadwal tidak membuat kejadian mundur lebih dari satu periode setelah downtime; ia membuat
    kejadian terakhir yang jatuh tempo saja. Todoist juga hanya menjadwalkan ke tanggal mendatang
    [todoist-complete].
- **Batas.**
  - Seri aktif per tenant (misalnya 500) dan per divisi.
  - Tanggal akhir opsional atau jumlah kejadian (pilihan ClickUp [cu-recur]).
  - Seri tidak bisa dibuat untuk task anak dari seri lain, untuk menghindari penggandaan eksponensial
    yang diperingatkan Asana *(cuplikan)* [asana-repeat].
- **Ubah dan hentikan seri.**
  - Mengubah seri hanya memengaruhi kejadian berikutnya; kejadian yang sudah dibuat adalah task biasa.
  - "Hentikan" mengisi `ended_at`. Menghapus task kejadian tidak menghentikan seri.
  - Seri di project yang tidak aktif atau divisi yang diarsipkan berhenti dibuat.
- **Hubungan dengan KPI periodik.** Kejadian di bawah KPI dihitung seperti task lain saat KPI memakai
  sumber realisasi dari task. Seri tidak membuat check-in KPI; realisasi tetap lewat check-in atau
  hitungan task.
- **Izin.** Membuat seri butuh izin membuat task di induk yang sama. PIC yang ditetapkan harus tetap
  anggota divisi saat kejadian dibuat; bila tidak, kejadian dibuat tanpa PIC itu dan pembuat seri
  diberi tahu.
- **Audit** `recurring_series.create`, `.update`, `.end`, dan `task.create` dengan aktor sistem dan
  `recurring_series_id`.
- **Tes:**
  - job dijalankan dua kali untuk tanggal yang sama → satu task;
  - hari terakhir Februari pada tahun kabisat dan bukan kabisat;
  - zona `Asia/Jayapura` vs `Asia/Jakarta` di sekitar tengah malam;
  - seri berhenti saat project dibatalkan;
  - tenant B tidak bisa membaca atau mengubah seri tenant A.

**Sengaja tidak dipakai:**

- **String RRULE dan pustaka `rrule-go`.** `teambition/rrule-go` tidak aktif sejak 2023 [rrule-go], dan
  RRULE penuh membuka kombinasi yang sulit diuji dan dijelaskan di UI.
- **Membuat kejadian saat yang lama selesai** (Asana, Todoist): tugas rutin harian Staff harus muncul
  walaupun kemarin belum selesai, dan task yang dimajukan menghapus riwayat review per kejadian.
- **Membuat banyak kejadian di muka:** mengisi My work dengan task masa depan.

### B11. Bukti dukung realisasi KPI

- **Model.** `kpi_checkin_evidence (tenant_id, checkin_id, kind, attachment_id | url | knowledge_id,
  created_by, created_at)`. Berkas memakai penyimpanan dan validasi B9 dengan kunci
  `tenants/{tenant_id}/kpis/{kpi_id}/checkins/{checkin_id}/{id}`.
- **Opsional** secara default; maksimal 10 bukti per isian.
- **Siapa yang melihat:** siapa pun yang boleh membaca KPI (`getKpi`).
- **Siapa yang menambah dan menghapus:** yang punya `can_checkin` (PIC KPI, supervisor divisi, manager,
  admin), dengan batas tahun lalu yang sama dengan check-in.
- **Mengganti nilai realisasi** (`PUT …/checkins`) tidak menghapus bukti; bukti dihapus eksplisit.
- **Tautan URL** hanya `http` dan `https`, dirender dengan `safeUrl` dan `rel="noopener noreferrer"`.
- **Audit** `kpi.checkin_evidence_add` dan `_remove`, tanpa isi berkas.
- **Copy UI** mengarahkan ke bukti hasil kerja, sesuai Lampiran PermenPANRB 6/2022
  [permenpanrb-6-2022].
- **Gelombang 5 untuk atasan:**
  - setelan KPI "bukti wajib";
  - umpan balik "bukti kurang" yang dicatat, dengan notifikasi ke PIC, mengikuti kewajiban umpan balik
    tercatat di PermenPANRB 6/2022 [permenpanrb-6-2022];
  - batas pengisian per periode, mengikuti SE Kepala BKN 18/2024 [se-bkn-18-2024].

**Sengaja tidak dipakai:**

- **Alur persetujuan per check-in:** tidak ada pembanding OKR yang mendokumentasikannya, dan regulasi
  ASN memakai umpan balik serta keberatan, bukan penolakan per bukti [bkn-2-2026].

---

## Bagian C: rencana implementasi per gelombang

Aturan untuk semua gelombang:

- Setiap gelombang bisa dirilis dan dipakai sendiri, dan hanya menambah endpoint (aditif).
- Setiap gelombang menulis ADR, memperbarui `openapi.yaml` dan `domain-rules.md`, dan menjalankan
  checklist keamanan dan performa `specs/05-security-performance-standards.md`.
- Migrasi diuji di DB tes sebelum masuk `db/migrations`, dan tidak disunting setelah masuk.
- Gelombang 1 dipecah menjadi irisan 1a–1d yang masing-masing bisa dirilis.

### Gelombang 1: kolaborasi Staff di task

**Cakupan:** skenario S1–S5.

**1a. Papan dan My work tidak basi**

| Aspek | Isi |
|---|---|
| Cakupan | Polling papan, daftar My work, dan sheet task; pesan `412` yang jelas; jeda polling selama drag |
| Migrasi | Tidak ada |
| Endpoint | Tidak ada |
| Web | `refetchInterval` 30 detik dan `refetchOnWindowFocus` pada query papan, `GET /me/tasks`, dan task terbuka; tanpa polling di tab tersembunyi; penanganan `412` di form task |
| Tes | Unit untuk penundaan refetch selama drag; journey: rekan memindahkan kartu, papan Staff berubah |
| Selesai bila | Perubahan rekan terlihat paling lama 30 detik di tab aktif; tidak ada request saat tab tersembunyi; drag tidak pernah melompat karena refetch |
| Risiko | Beban `GET /tasks?sort=board` naik; pantau p95 sebelum memperpendek interval |

**1b. Fondasi notifikasi dan lonceng**

| Aspek | Isi |
|---|---|
| Cakupan | Notifikasi in-app untuk: ditambahkan sebagai PIC, giliran review (ke reviewer), keputusan review (ke PIC dan pengaju) |
| Migrasi | `notifications` (RLS, `FORCE`), indeks inbox, indeks parsial belum dibaca, unique dedupe |
| Endpoint | `GET /me/notifications` (berkursor, filter `unread`, dikelompokkan per task); `GET /me/notifications/unread-count` (dengan `ETag`); `POST /me/notifications/read` (id atau grup, idempoten); `POST /me/notifications/read-all` |
| Job | Worker fan-out River lewat `jobs.Enqueue` di transaksi `SetPics`, submit, dan keputusan review; job retensi harian |
| Web | Lonceng di header (angka "99+", `aria-label`), panel inbox dengan dua filter, tautan ke sheet task, live region polite |
| Tes | Rollback tanpa notifikasi; job ganda tanpa duplikat; pelaku dikecualikan; lintas tenant `404`; tandai dibaca milik orang lain tidak berefek; akses dicabut menyembunyikan judul |
| Selesai bila | S1 dan S4 lolos sebagai journey; hitungan belum dibaca memakai indeks parsial (cek `EXPLAIN`) |
| Risiko | Kebisingan notifikasi review di project besar; ukur jumlah notifikasi per pengguna per hari |

**1c. Komentar dan follow**

| Aspek | Isi |
|---|---|
| Cakupan | Komentar Markdown, edit dan hapus sendiri, hapus oleh admin, follow otomatis, ikuti dan berhenti mengikuti, notifikasi komentar ke follower |
| Migrasi | `task_comments`, `task_followers`; backfill follower dari pembuat, PIC, dan reviewer task terbuka; kolom `tasks.comment_count` |
| Endpoint | `GET /tasks/{task_id}/comments`; `POST /tasks/{task_id}/comments` (`Idempotency-Key`); `PATCH` dan `DELETE /tasks/{task_id}/comments/{comment_id}` (`If-Match`); `PUT` dan `DELETE /tasks/{task_id}/follow` |
| Web | Bagian "Komentar" di sheet dan halaman task (`SafeMarkdown` varian komentar), draf lokal, fokus ke `?comment=`, tombol ikuti di menu sheet |
| Tes | XSS (HTML, `javascript:` URL, gambar luar) tidak dirender; lintas tenant dan lintas divisi; edit milik orang lain `403`; audit tanpa isi; fan-out tanpa N+1 |
| Selesai bila | S3 lolos sebagai journey; komentar terhapus tetap menyisakan penanda |
| Risiko | Diskusi panjang di task besar; daftar berkursor dan muat lebih awal saat menggulir |

**1d. @mention**

| Aspek | Isi |
|---|---|
| Cakupan | Token mention, autocomplete, validasi akses, notifikasi "disebut", follow otomatis |
| Migrasi | `task_comment_mentions` |
| Endpoint | `GET /tasks/{task_id}/mention-candidates?q=` |
| Web | Autocomplete `@` di kolom komentar, render nama dari id |
| Tes | Kandidat tanpa orang di luar izin; mention orang tanpa akses `422`; batas 20 mention; edit hanya memberi tahu mention baru |
| Selesai bila | S2 lolos sebagai journey |
| Risiko | Pengguna mengharapkan bisa me-mention atasan di divisi lain; pesan galat harus jelas |

### Gelombang 2: lampiran bukti kerja

| Aspek | Isi |
|---|---|
| Cakupan | S6: unggah, daftar, unduh, pratinjau gambar, hapus; kuota tenant; pemindaian opsional |
| Migrasi | `task_attachments` (RLS, `status`, `sha256`, `size`, `media_type`, `display_name`, `deleted_at`); `tasks.attachment_count`; pemakaian kuota per tenant |
| Endpoint | `POST /tasks/{task_id}/attachments` (body mentah, `Idempotency-Key`); `GET /tasks/{task_id}/attachments`; `GET /tasks/{task_id}/attachments/{id}/file`; `DELETE /tasks/{task_id}/attachments/{id}` |
| Web | Bagian "Lampiran" di sheet task: daftar ringkas, unggah dengan progres, pratinjau gambar |
| Tes | Semua tes keamanan B9: lintas tenant, IDOR unduhan, HTML/SVG/ZIP/EXE dan isi palsu `415`, ukuran `413`, kuota `409`, header unduhan, objek yatim |
| Selesai bila | Journey S6 lolos; unduhan dari divisi lain `404`; berkas besar tidak dimuat penuh ke memori |
| Risiko | Penyimpanan lokal penuh; berkas berbahaya bila pemindaian tidak aktif |

### Gelombang 3: bukti dukung realisasi KPI

| Aspek | Isi |
|---|---|
| Cakupan | S7: berkas, URL, atau tautan knowledge pada `KpiCheckin` |
| Migrasi | `kpi_checkin_evidence` (RLS) |
| Endpoint | `GET`, `POST /kpis/{kpi_id}/checkins/{checkin_id}/evidence`; `GET …/evidence/{id}/file`; `DELETE …/evidence/{id}`; `KpiCheckin.evidence_count` (field baru, aditif) |
| Web | Di dialog isi realisasi KPI saya: tambah bukti; daftar bukti di riwayat periode |
| Tes | Hak `can_checkin`; tahun lalu hanya admin; lintas tenant; IDOR unduhan; tipe berbahaya `415` |
| Selesai bila | Staff mengisi realisasi dengan bukti dari "KPI saya" tanpa URL langsung |
| Risiko | Pengguna mengunggah bukti aktivitas, bukan hasil; arahkan lewat label |

### Gelombang 4: tenggat dan tugas berulang

| Aspek | Isi |
|---|---|
| Cakupan | S8 dan S9: notifikasi tenggat besok dan hari ini; seri tugas berulang model sederhana |
| Migrasi | `recurring_series` (RLS); `tasks.recurring_series_id`, `tasks.occurrence_date`, unique index keduanya |
| Endpoint | `GET`, `POST /recurring-series`; `PATCH /recurring-series/{id}` (`If-Match`); `POST /recurring-series/{id}/end`; `TaskDetail.recurring_series_id` (aditif) |
| Job | Periodik tenggat harian per tenant (unik per tanggal); periodik penjadwal seri (unik per seri dan tanggal) |
| Web | Opsi "Ulangi" di dialog task; penanda seri di sheet sebagai teks, bukan badge |
| Tes | Job ganda satu task; akhir Februari; zona waktu; seri berhenti di project nonaktif; lintas tenant |
| Selesai bila | Tugas rutin muncul di My work pada pagi periode; tidak ada duplikat setelah restart |
| Risiko | Seri lupa dihentikan menumpuk task terlambat; batas seri dan tampilan "seri aktif" di setelan |

### Gelombang 5: kebutuhan Supervisor, Manager, dan Admin

| Aspek | Isi |
|---|---|
| Cakupan | Digest tim in-app (task terlambat dan review menunggu per divisi); umpan balik "bukti kurang" pada realisasi KPI; setelan "bukti wajib" per KPI; menambahkan follower lain; notifikasi status ke follower |
| Migrasi | `kpis.evidence_required`; `kpi_checkin_feedback` |
| Endpoint | `POST /kpis/{kpi_id}/checkins/{checkin_id}/feedback`; `PUT /tasks/{task_id}/followers/{user_id}` |
| Tes | Hanya supervisor divisi, manager, dan admin yang memberi umpan balik; PIC menerima notifikasi |
| Selesai bila | Supervisor bisa memberi umpan balik tercatat tanpa menolak realisasi |
| Risiko | Kebisingan untuk manager; digest dikirim sekali sehari |

### Gelombang 6: email dan setelan notifikasi (nanti)

| Aspek | Isi |
|---|---|
| Cakupan | SMTP instance, digest per jam, one-click unsubscribe, setelan per jenis |
| Migrasi | `notification_preferences`; setelan SMTP terenkripsi |
| Endpoint | `GET`, `PUT /me/notification-preferences`; `POST /unsubscribe/{token}` (tanpa sesi, sesuai RFC 8058) |
| Tes | Header `List-Unsubscribe` dan `List-Unsubscribe-Post`; email tanpa judul atau isi; job unik per periode; rahasia SMTP tidak di log |
| Selesai bila | Email hanya memuat yang belum dibaca; berhenti berlangganan dengan satu klik |
| Risiko | Deliverability dari server lokal (SPF, DKIM) |

### Gelombang 7: SSE (nanti)

| Aspek | Isi |
|---|---|
| Cakupan | `GET /stream` untuk `task.changed`, `inbox.changed`, `resync`; polling menjadi cadangan |
| Migrasi | Tidak ada (kanal `NOTIFY`) |
| Endpoint | `GET /stream` |
| Tes | Semua tes SSE di B8; beban: 200 koneksi per proses |
| Selesai bila | Perubahan rekan terlihat di bawah 2 detik; fallback polling berjalan saat SSE diblokir |
| Risiko | Batas 6 koneksi tanpa HTTP/2; proxy yang menyangga |

### Tidak direncanakan

Reaksi emoji, thread balasan, versi lampiran, push mobile atau browser, WebSocket, kehadiran, dan
penggabungan aktivitas dengan komentar. Alasannya ada di Ringkasan rekomendasi dan bagian "Sengaja
tidak dipakai".

## Pertanyaan terbuka untuk pemilik produk

- Apakah pembaca task di luar tim task (misalnya manager yang bisa membaca semua divisi) boleh
  berkomentar, atau hanya tim task?
- Berapa batas ukuran lampiran dan kuota per tenant yang sesuai dengan kapasitas server lokal?
- Apakah pemindaian malware wajib di instance produksi, dan apakah server punya akses internet untuk
  pembaruan signature?
- Apakah organisasi butuh kalender libur untuk tugas berulang dan tenggat?
- Apakah ada organisasi pengguna yang mewajibkan bukti dukung per realisasi KPI sejak awal?

## Batasan riset

- Fakta Asana dari `help.asana.com` berasal dari cuplikan mesin pencari.
- Perilaku konflik field di Trello, Asana, Linear, Jira, dan monday tidak terverifikasi.
- Peran yang boleh menghapus lampiran di Trello, Asana, Linear, dan ClickUp tidak terverifikasi.
- Versi lampiran ClickUp hanya disebut di papan masukan, bukan help center.
- Fitur bukti pada check-in Quantive, WorkBoard, dan Betterworks tidak terverifikasi.
- Manual aplikasi e-Kinerja BKN (format dan ukuran bukti, alur pengembalian) tidak bisa diakses.
- Hilangnya notifikasi `LISTEN` saat koneksi putus disimpulkan dari sifat sesi, bukan pernyataan
  eksplisit dokumentasi PostgreSQL.
- Halaman Jira untuk pengguna menyebut batas lampiran 10 MB, berbeda dengan panduan admin (default
  1 GB). Dokumen ini memakai panduan admin.

## Sumber

Semua diakses 16 Desember 2026.

Trello dan Atlassian:

[trello-format]: https://support.atlassian.com/trello/docs/how-to-format-your-text-in-trello/
[trello-comment]: https://support.atlassian.com/trello/docs/commenting-on-cards/
[trello-notif]: https://support.atlassian.com/trello/docs/receiving-trello-notifications/
[trello-watch]: https://support.atlassian.com/trello/docs/watching-cards-lists-and-boards/
[trello-stack]: https://www.atlassian.com/blog/trello/the-trello-tech-stack
[trello-kafka]: https://www.atlassian.com/engineering/why-we-chose-kafka
[trello-attach]: https://support.atlassian.com/trello/docs/adding-attachments-to-cards/
[trello-repeater]: https://support.atlassian.com/trello/docs/using-the-card-repeater-power-up
[trello-tz]: https://support.atlassian.com/trello/docs/butler-time-zone/
[trello-datevar]: https://support.atlassian.com/trello/docs/arithmetic-and-formatting-in-date-variables/
[jira-comment]: https://support.atlassian.com/jira-software-cloud/docs/watch-share-and-comment-on-a-work-item/
[jira-perm]: https://support.atlassian.com/jira-cloud-administration/docs/voters-watchers-comment-and-attachment-permissions/
[jira-replies]: https://support.atlassian.com/jira/kb/new-comments-show-in-all-tab-but-not-comments-tab-in-jira-cloud/
[jira-mention]: https://support.atlassian.com/atlassian-cloud/kb/cant-mention-other-users-on-jira-cloud-work-items/
[jira-notif-access]: https://support.atlassian.com/jira/kb/troubleshooting-why-an-internal-jira-user-did-not-receive-a-notification-in-jira-cloud/
[jira-settings]: https://support.atlassian.com/jira-software-cloud/docs/manage-your-jira-personal-settings/
[atl-inapp]: https://support.atlassian.com/atlassian-cloud/kb/overview-of-in-app-notifications-in-atlassian-cloud-products/
[jira-attach]: https://support.atlassian.com/jira-cloud-administration/docs/configure-file-attachments/
[jira-attach-user]: https://support.atlassian.com/jira-software-cloud/docs/add-an-attachment-to-an-issue/
[jira-activity]: https://support.atlassian.com/jira-software-cloud/docs/what-are-the-different-types-of-activity-on-an-issue/
[jira-recur]: https://support.atlassian.com/cloud-automation/docs/automatically-clone-an-issue-when-done/
[jira-bizdays]: https://support.atlassian.com/jira/kb/schedule-work-items-creation-with-jira-cloud-automation/

- [Trello: format teks][trello-format]
- [Trello: commenting on cards][trello-comment]
- [Trello: receiving notifications][trello-notif]
- [Trello: watching cards, lists, and boards][trello-watch]
- [The Trello tech stack][trello-stack]
- [Atlassian Engineering: why we chose Kafka][trello-kafka]
- [Trello: adding attachments to cards][trello-attach]
- [Trello: Card Repeater Power-Up][trello-repeater]
- [Trello: Butler time zone][trello-tz]
- [Trello: date variables][trello-datevar]
- [Jira: watch, share, and comment on a work item][jira-comment]
- [Jira: voters, watchers, comment, and attachment permissions][jira-perm]
- [Jira KB: replies in the Comments tab][jira-replies]
- [Atlassian KB: can't mention users][jira-mention]
- [Jira KB: user did not receive a notification][jira-notif-access]
- [Jira: personal settings][jira-settings]
- [Atlassian KB: in-app notifications][atl-inapp]
- [Jira: configure file attachments][jira-attach]
- [Jira: add an attachment][jira-attach-user]
- [Jira: activity types][jira-activity]
- [Jira Automation: clone an issue when done][jira-recur]
- [Jira KB: schedule work item creation][jira-bizdays]

Asana:

[asana-comments]: https://help.asana.com/s/article/task-comments-and-attachments?language=en_US
[asana-story]: https://developers.asana.com/docs/story-compact
[asana-collab]: https://help.asana.com/s/article/collaborating-in-asana?language=en_US
[asana-tasks]: https://help.asana.com/s/article/understanding-tasks?language=en_US
[asana-email]: https://help.asana.com/s/article/email-notifications?language=en_US
[asana-types]: https://help.asana.com/s/article/different-types-of-tasks?language=en_US
[asana-luna]: https://asana.com/resources/scaling-lunadb
[asana-inval]: https://asana.com/inside-asana/scaling-invalidation-pipeline-part-1
[asana-attach]: https://developers.asana.com/reference/createattachmentforobject
[asana-repeat]: https://help.asana.com/s/article/scheduling-tasks-using-start-dates-due-dates-and-times

- [Asana: task comments and attachments][asana-comments] *(cuplikan)*
- [Asana API: story][asana-story]
- [Asana: collaborating in Asana][asana-collab] *(cuplikan)*
- [Asana: understanding tasks][asana-tasks] *(cuplikan)*
- [Asana: email notifications][asana-email] *(cuplikan)*
- [Asana: different types of tasks][asana-types] *(cuplikan)*
- [Asana: scaling LunaDb][asana-luna]
- [Asana: scaling the invalidation pipeline][asana-inval]
- [Asana API: create an attachment][asana-attach]
- [Asana: start dates, due dates, and times][asana-repeat] *(cuplikan)*

Linear:

[linear-comment]: https://linear.app/docs/comment-on-issues
[linear-editor]: https://linear.app/docs/editor
[linear-notif]: https://linear.app/docs/notifications
[linear-inbox]: https://linear.app/docs/inbox
[linear-private]: https://linear.app/docs/private-teams
[linear-delta]: https://linear.app/now/rebuilding-delta-sync-read-path
[linear-changelog-editor]: https://linear.app/changelog/2023-12-06-editor-improvements
[linear-pricing]: https://linear.app/pricing
[linear-files]: https://linear.app/developers/file-storage-authentication

- [Linear: comment on issues][linear-comment]
- [Linear: editor][linear-editor]
- [Linear: notifications][linear-notif]
- [Linear: inbox][linear-inbox]
- [Linear: private teams][linear-private]
- [Linear: rebuilding the delta sync read path][linear-delta]
- [Linear changelog: editor improvements][linear-changelog-editor]
- [Linear: pricing][linear-pricing]
- [Linear: file storage authentication][linear-files]

ClickUp:

[cu-comments]: https://help.clickup.com/hc/en-us/articles/6309646134295-Intro-to-comments
[cu-markdown]: https://help.clickup.com/hc/en-us/articles/6309034439831-Markdown-and-formatting-in-comments
[cu-mobile]: https://help.clickup.com/hc/en-us/articles/25446715213335-Use-comments-on-the-mobile-app
[cu-reply]: https://help.clickup.com/hc/en-us/articles/6308954445591-Reply-to-task-comments
[cu-assign]: https://help.clickup.com/hc/en-us/articles/6311126397591-Assign-comments
[cu-mentions]: https://help.clickup.com/hc/en-us/articles/6311550474263-Use-mentions
[cu-notif]: https://help.clickup.com/hc/en-us/articles/6325918957335-Notification-settings
[cu-inbox]: https://help.clickup.com/hc/en-us/articles/33947959867543-What-is-the-Inbox
[cu-inbox-custom]: https://help.clickup.com/hc/en-us/articles/16101057400471-Customize-your-Inbox
[cu-followers]: https://help.clickup.com/hc/en-us/articles/6309004688663-Add-and-remove-task-followers
[cu-collab]: https://help.clickup.com/hc/en-us/articles/6311275622423-Edit-collaboratively
[cu-detect]: https://clickup.com/features/collaboration-detection
[cu-attach]: https://help.clickup.com/hc/en-us/articles/6309666546199-Add-attachments-to-tasks
[cu-activity]: https://help.clickup.com/hc/en-us/articles/29723182607127-Task-activity-and-comments
[cu-recur]: https://help.clickup.com/hc/en-us/articles/6309885016471

- [ClickUp: intro to comments][cu-comments]
- [ClickUp: Markdown in comments][cu-markdown]
- [ClickUp: comments on mobile][cu-mobile]
- [ClickUp: reply to task comments][cu-reply]
- [ClickUp: assign comments][cu-assign]
- [ClickUp: use mentions][cu-mentions]
- [ClickUp: notification settings][cu-notif]
- [ClickUp: what is the Inbox][cu-inbox]
- [ClickUp: customize your Inbox][cu-inbox-custom]
- [ClickUp: task followers][cu-followers]
- [ClickUp: edit collaboratively][cu-collab]
- [ClickUp: collaboration detection (halaman produk)][cu-detect]
- [ClickUp: add attachments to tasks][cu-attach]
- [ClickUp: task activity and comments][cu-activity]
- [ClickUp: recurring tasks][cu-recur]

monday.com:

[mon-updates]: https://support.monday.com/hc/en-us/articles/115005900249-The-Updates-Section
[mon-feed]: https://support.monday.com/hc/en-us/articles/115005309885-The-Update-Feed-Inbox
[mon-notif]: https://support.monday.com/hc/en-us/articles/360001292545-Notifications-explained
[mon-members]: https://support.monday.com/hc/en-us/articles/115005312649-Board-members
[mon-eng]: https://engineering.monday.com/keeping-your-data-fresh-optimizing-live-updates-with-websockets/
[mon-files]: https://support.monday.com/hc/en-us/articles/360000597900-The-Files-Column
[mon-activity]: https://support.monday.com/hc/en-us/articles/115005310745-The-Activity-Log

- [monday: the Updates section][mon-updates]
- [monday: the Update Feed][mon-feed]
- [monday: notifications explained][mon-notif]
- [monday: board members][mon-members]
- [monday engineering: live updates with websockets][mon-eng]
- [monday: the Files column][mon-files]
- [monday: the Activity Log][mon-activity]

Todoist, GitHub, Slack, Figma:

[todoist-recur]: https://www.todoist.com/help/articles/introduction-to-recurring-due-dates-YUYVJJAV
[todoist-complete]: https://todoist.com/help/articles/complete-a-task-with-a-recurring-date-dmI6SVqdP
[todoist-tz]: https://www.todoist.com/help/articles/set-a-fixed-time-or-floating-time-for-a-task-YUYVp27q
[gh-notif-config]: https://docs.github.com/en/subscriptions-and-notifications/get-started/configuring-notifications
[gh-notif-about]: https://docs.github.com/en/subscriptions-and-notifications/concepts/about-notifications
[gh-notif-api]: https://docs.github.com/en/rest/activity/notifications
[slack-notif]: https://slack.engineering/how-slack-rebuilt-notifications/
[slack-rtm]: https://slack.engineering/real-time-messaging/
[figma-mp]: https://www.figma.com/blog/how-figmas-multiplayer-technology-works/

- [Todoist: recurring due dates][todoist-recur]
- [Todoist: complete a recurring task][todoist-complete]
- [Todoist: fixed or floating time][todoist-tz]
- [GitHub Docs: configuring notifications][gh-notif-config]
- [GitHub Docs: about notifications][gh-notif-about]
- [GitHub REST API: notifications][gh-notif-api]
- [Slack Engineering: how Slack rebuilt notifications][slack-notif]
- [Slack Engineering: real-time messaging][slack-rtm]
- [Figma: how multiplayer technology works][figma-mp]

Job, database, dan Go:

[river-tx]: https://riverqueue.com/docs/transactional-enqueueing
[river-pkg]: https://pkg.go.dev/github.com/riverqueue/river
[river-python]: https://riverqueue.com/docs/python
[river-unique]: https://riverqueue.com/docs/unique-jobs
[river-retry]: https://riverqueue.com/docs/job-retries
[river-periodic]: https://riverqueue.com/docs/periodic-jobs
[river-batch]: https://riverqueue.com/docs/batch-job-insertion
[river-maint]: https://riverqueue.com/docs/maintenance-services
[outbox]: https://microservices.io/patterns/data/transactional-outbox.html
[pg-notify]: https://www.postgresql.org/docs/current/sql-notify.html
[pg-listen]: https://www.postgresql.org/docs/current/sql-listen.html
[pg-partial]: https://www.postgresql.org/docs/current/indexes-partial.html
[pg-rls]: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
[pg-policy]: https://www.postgresql.org/docs/current/sql-createpolicy.html
[pg-partition]: https://www.postgresql.org/docs/current/ddl-partitioning.html
[pgbouncer]: https://www.pgbouncer.org/features.html
[pgx]: https://pkg.go.dev/github.com/jackc/pgx/v5
[pgxpool]: https://pkg.go.dev/github.com/jackc/pgx/v5/pgxpool
[go-http]: https://pkg.go.dev/net/http
[rrule-go]: https://github.com/teambition/rrule-go

- [River: transactional enqueueing][river-tx]
- [River: package documentation][river-pkg]
- [River: Python client][river-python]
- [River: unique jobs][river-unique]
- [River: job retries][river-retry]
- [River: periodic jobs][river-periodic]
- [River: batch job insertion][river-batch]
- [River: maintenance services][river-maint]
- [microservices.io: transactional outbox][outbox]
- [PostgreSQL: NOTIFY][pg-notify]
- [PostgreSQL: LISTEN][pg-listen]
- [PostgreSQL: partial indexes][pg-partial]
- [PostgreSQL: row security policies][pg-rls]
- [PostgreSQL: CREATE POLICY][pg-policy]
- [PostgreSQL: table partitioning][pg-partition]
- [PgBouncer: features][pgbouncer]
- [pgx v5][pgx]
- [pgxpool][pgxpool]
- [Go net/http][go-http]
- [teambition/rrule-go][rrule-go]

Web, HTTP, dan aksesibilitas:

[whatwg-sse]: https://html.spec.whatwg.org/multipage/server-sent-events.html
[mdn-es]: https://developer.mozilla.org/en-US/docs/Web/API/EventSource
[nginx-proxy]: https://nginx.org/en/docs/http/ngx_http_proxy_module.html
[caddy-rp]: https://caddyserver.com/docs/caddyfile/directives/reverse_proxy
[rfc9110]: https://www.rfc-editor.org/rfc/rfc9110.html
[rfc6455]: https://www.rfc-editor.org/rfc/rfc6455.html
[rfc6266]: https://www.rfc-editor.org/rfc/rfc6266
[rfc8187]: https://www.rfc-editor.org/rfc/rfc8187
[rfc5545]: https://www.rfc-editor.org/rfc/rfc5545
[rfc2369]: https://www.rfc-editor.org/rfc/rfc2369.html
[rfc8058]: https://www.rfc-editor.org/rfc/rfc8058.html
[mdn-cd]: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Disposition
[mdn-nosniff]: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Content-Type-Options
[mdn-svg]: https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image
[mdn-rtf]: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/RelativeTimeFormat
[tq-inval]: https://tanstack.com/query/v5/docs/framework/react/guides/invalidations-from-mutations
[tq-updates]: https://tanstack.com/query/v5/docs/framework/react/guides/updates-from-mutation-responses
[tq-optimistic]: https://tanstack.com/query/v5/docs/framework/react/guides/optimistic-updates
[tq-usequery]: https://tanstack.com/query/v5/docs/framework/react/reference/useQuery
[tkdodo-ws]: https://tkdodo.eu/blog/using-web-sockets-with-react-query
[lingui-plurals]: https://lingui.dev/guides/plurals
[wcag-413]: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html
[wcag-222]: https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html
[wcag-325]: https://www.w3.org/WAI/WCAG22/Understanding/change-on-request.html
[aria-live]: https://www.w3.org/TR/wai-aria-1.2/#aria-live
[mdn-live]: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions
[dndkit-a11y]: https://dndkit.com/legacy/guides/accessibility
[dndkit-overlay]: https://dndkit.com/legacy/api-documentation/draggable/drag-overlay

- [WHATWG HTML: server-sent events][whatwg-sse]
- [MDN: EventSource][mdn-es]
- [nginx: proxy module][nginx-proxy]
- [Caddy: reverse_proxy][caddy-rp]
- [RFC 9110: HTTP semantics][rfc9110]
- [RFC 6455: WebSocket][rfc6455]
- [RFC 6266: Content-Disposition][rfc6266]
- [RFC 8187: header parameter encoding][rfc8187]
- [RFC 5545: iCalendar][rfc5545]
- [RFC 2369: List-Unsubscribe][rfc2369]
- [RFC 8058: one-click unsubscribe][rfc8058]
- [MDN: Content-Disposition][mdn-cd]
- [MDN: X-Content-Type-Options][mdn-nosniff]
- [MDN: SVG as an image][mdn-svg]
- [MDN: Intl.RelativeTimeFormat][mdn-rtf]
- [TanStack Query: invalidations from mutations][tq-inval]
- [TanStack Query: updates from mutation responses][tq-updates]
- [TanStack Query: optimistic updates][tq-optimistic]
- [TanStack Query: useQuery][tq-usequery]
- [TkDodo: using WebSockets with React Query][tkdodo-ws]
- [Lingui: pluralization][lingui-plurals]
- [WCAG 2.2: status messages][wcag-413]
- [WCAG 2.2: pause, stop, hide][wcag-222]
- [WCAG 2.2: change on request][wcag-325]
- [WAI-ARIA 1.2: aria-live][aria-live]
- [MDN: ARIA live regions][mdn-live]
- [dnd-kit: accessibility][dndkit-a11y]
- [dnd-kit: DragOverlay][dndkit-overlay]

OWASP, email, dan pemindaian:

[owasp-xss]: https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html
[owasp-idor]: https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html
[owasp-authz]: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
[owasp-authn]: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
[owasp-api1]: https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization
[owasp-api4]: https://api-security.owasp.org/editions/2023/en/0xa4-unrestricted-resource-consumption
[owasp-mass]: https://cheatsheetseries.owasp.org/cheatsheets/Mass_Assignment_Cheat_Sheet.html
[owasp-logging]: https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
[owasp-csrf]: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
[owasp-session]: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
[owasp-ws]: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html
[owasp-upload]: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
[owasp-forgot]: https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html
[google-sender]: https://support.google.com/a/answer/81126
[google-faq]: https://support.google.com/a/answer/14229414
[clamav-scan]: https://docs.clamav.net/manual/Usage/Scanning.html
[clamav-proto]: https://docs.clamav.net/manual/Usage/ClamdProtocol.html
[clamav-conf]: https://raw.githubusercontent.com/Cisco-Talos/clamav/main/etc/clamd.conf.sample
[clamav-sig]: https://docs.clamav.net/manual/Usage/SignatureManagement.html
[clamav-mirror]: https://docs.clamav.net/appendix/CvdPrivateMirror.html

- [OWASP: XSS prevention][owasp-xss]
- [OWASP: IDOR prevention][owasp-idor]
- [OWASP: authorization][owasp-authz]
- [OWASP: authentication][owasp-authn]
- [OWASP API1:2023 BOLA][owasp-api1]
- [OWASP API4:2023 unrestricted resource consumption][owasp-api4]
- [OWASP: mass assignment][owasp-mass]
- [OWASP: logging][owasp-logging]
- [OWASP: CSRF prevention][owasp-csrf]
- [OWASP: session management][owasp-session]
- [OWASP: WebSocket security][owasp-ws]
- [OWASP: file upload][owasp-upload]
- [OWASP: forgot password][owasp-forgot]
- [Google: email sender guidelines][google-sender]
- [Google: sender guidelines FAQ][google-faq]
- [ClamAV: scanning][clamav-scan]
- [ClamAV: clamd protocol][clamav-proto]
- [ClamAV: clamd.conf sample][clamav-conf]
- [ClamAV: signature management][clamav-sig]
- [ClamAV: private mirror][clamav-mirror]

KPI dan kinerja:

[perdoo-update]: https://support.perdoo.com/en/articles/1588540-update-progress
[perdoo-drivers]: https://support.perdoo.com/en/articles/11775919-progress-drivers
[cascade-updates]: https://support.cascade.app/post-updates-comments-and-collaborate
[talenta-settings]: https://help-center.talenta.co/hc/en-us/articles/19375121224857-How-to-Set-Goals-in-Talenta-Performance
[viva-retire]: https://learn.microsoft.com/en-us/viva/goals/goals-retirement
[permenpanrb-6-2022]: https://peraturan.bpk.go.id/Details/202232/permen-pan-rb-no-6-tahun-2022
[bkn-2-2026]: https://peraturan.go.id/files/peraturan-bkn-no-2-tahun-2026.pdf
[se-bkn-18-2024]: https://jdih.bkn.go.id/common/dokumen/2024peraturanlembagapemerintahnonkementerian18tahun2024-2597.pdf
[permenpanrb-88-2021]: https://peraturan.go.id/files/bn1569-2021.pdf
[per-11-mbu-2020]: https://peraturan.bpk.go.id/Download/174869/PER-11-MBU-11-2020.pdf

- [Perdoo: update progress][perdoo-update]
- [Perdoo: progress drivers][perdoo-drivers]
- [Cascade: post updates][cascade-updates]
- [Talenta: set goals][talenta-settings]
- [Microsoft: Viva Goals retirement][viva-retire]
- [PermenPANRB 6/2022: Pengelolaan Kinerja Pegawai ASN][permenpanrb-6-2022]
- [Peraturan BKN 2/2026: Layanan e-Kinerja BKN][bkn-2-2026]
- [SE Kepala BKN 18/2024: Penggunaan Layanan e-Kinerja BKN][se-bkn-18-2024]
- [PermenPANRB 88/2021: Evaluasi AKIP][permenpanrb-88-2021]
- [PER-11/MBU/11/2020: Kontrak Manajemen Direksi BUMN][per-11-mbu-2020]
