# Glosarium dan istilah

Satu konsep memakai satu istilah di seluruh UI. Halaman ini memuat aturan pemakaian istilah dan
glosarium `en` / `id`.

## Pakai glosarium di semua tempat

- **Lakukan**: pakai istilah dari glosarium di bawah, sama di navigasi, heading, tombol, toast, dan
  error.
- **Jangan**: sinonim untuk konsep yang sama (`Objective` / `Sasaran` / `Goal`; `Realisasi` /
  `Aktual`; `PIC` / `Penanggung jawab` / `Penerima tugas` / `Assignee`).
- **Cek**: nama objek di navigasi sama dengan di `<h1>` dan di toast setelah aksi. Cari sinonim di
  `src/locales/{en,id}/messages.po`.
- **Sumber**: Apple HIG writing,
  [NN/g consistency and standards](https://www.nngroup.com/articles/consistency-and-standards/).
- **Status**: V

## Glosarium

UI `id` tidak memakai kata Inggris kecuali yang tercantum sebagai istilah tetap. Istilah baru dicatat di sini sebelum dipakai.

**Objek dan peran**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Objective | Objective | Objective | Bukan "Sasaran" atau "Goal" di `id`, dan bukan "Tujuan", yang hanya dipakai untuk halaman **Tujuan** berisi misi, objective, dan KPI. Aksi: `Add objective` / `Tambah objective` di menu **Tambah**, judul dan tombol dialog, dan Peta ([0065](../decisions/0065-halaman-divisi-berpusat-pada-misi.md)); bukan "Create"/"Buat". |
| KPI | KPI | KPI | Istilah baku organisasi, tidak diterjemahkan. |
| Task | Task | Tugas | Bukan "task" di teks `id`. Task tanpa project atau KPI: `Standalone task` / `Tugas lepas`, hanya di form buat task. Di tempat lain induk yang kosong tidak ditampilkan ([0061](../decisions/0061-informasi-tampil-hanya-bila-berguna.md)). |
| File | File | File | Bukan "berkas" ([0074](../decisions/0074-komentar-terpisah-dan-teks-ringkas.md)). |
| Project | Project | Proyek | — |
| Templat proyek | Project template | Templat proyek | Hanya di **Log audit**, untuk event lama. Template project dihapus ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#template-project)). |
| Review | Review | Review | Kata kerja: `mereview`, `direview`. Status: `In review` / `Dalam review`. Bukan "tinjauan" di `id` ([0063](../decisions/0063-susunan-detail-task.md)). |
| Sub-tugas | belum ditetapkan | Sub-tugas | Task yang punya induk; hanya satu tingkat. Judul bagian di Detail task induk: **Sub-tugas** ([0055](../decisions/0055-sub-task-menggantikan-checklist.md)). |
| Nomor tugas | belum ditetapkan | Nomor tugas | Nomor tampilan `PREFIX-n` per divisi, mis. `KEU-123` ([0054](../decisions/0054-nomor-task-dan-prefix-divisi.md)). |
| Awalan nomor tugas | Task number prefix | Awalan nomor tugas | Bagian huruf dan angka nomor tugas milik divisi: A–Z dan 0–9, 1–10 karakter, unik di organisasi ([0054](../decisions/0054-nomor-task-dan-prefix-divisi.md)). |
| Divisi | Division | Divisi | — |
| Visi | Vision | Visi | Satu teks per divisi. |
| Misi | Mission / Missions | Misi | Daftar bernomor per divisi. Label item `Mission 2` / `Misi 2`; opsi dan fakta `2 · TEKS_MISI`. Misi yang dilepas dari daftar = `Archived` / `Diarsipkan` (bukan "Dihapus"). Aksi: `Add mission` / `Tambah misi`, `Edit vision and missions` / `Ubah visi dan misi` (juga judul dialognya), dan nama tombol pensil per misi `Edit mission 2` / `Ubah misi 2`. |
| Anggota | Member | Anggota | — |
| Reviewer | Reviewer | Reviewer | Bukan "peninjau" di `id`. |
| Reviewer bawaan | Division supervisors (default) | Supervisor divisi (bawaan) | Reviewer bila belum ada yang ditugaskan, tampil di riwayat review task. Kartu anggota di objective dan project hanya menampilkan reviewer yang ditugaskan ([0062](../decisions/0062-perlu-review-hanya-di-task.md)). Helper field: `Default: division supervisors` / `Bawaan: supervisor divisi`. Bukan "Belum ada reviewer". |
| PIC (tugas) | PIC | PIC | Orang yang mengerjakan tugas; istilah baku organisasi, tidak diterjemahkan. Tugas bisa punya beberapa PIC; satu adalah `Primary PIC` / `PIC utama`, yang lain `Supporting PICs` / `PIC pendukung`. Bukan "Assignee" atau "Penerima tugas" di `en` maupun `id`. Tanpa PIC: `No PIC` / `Tanpa PIC`. |
| Reviewer tugas | Reviewer | Reviewer | Reviewer efektif tugas; sumbernya di popover `Reviewer source` / `Sumber reviewer`, mis. `Set on this task` / `Diatur di tugas ini`. Tanpa pilihan: placeholder `Default: ‹nama›` / `Bawaan: ‹nama›`. Di daftar pilihan Detail task: `Default` / `Bawaan` dan `Multiple reviewers` / `Beberapa reviewer`. |
| KPI atau proyek | KPI or project | KPI atau proyek | KPI atau project yang dikerjakan task. Nama yang sama di form buat task, Detail task, antrean review, dan seri berulang ([0111](../decisions/0111-form-buat-tugas-menyebut-kpi.md)). Kosong: `None` / `Tidak ada`. Kelompok pilihan: `My KPIs` / `KPI saya`, `Other KPIs` / `KPI lainnya`, `Projects` / `Proyek`. Bukan "Part of" atau "Bagian dari". |
| Perlu review | Requires review | Perlu review | Centang di menu ⋯ Detail task. Properti `Review` hanya tampil dengan nilai `Required` / `Wajib`. |
| PIC (KPI) | PIC | PIC | Anggota divisi yang mengisi realisasi KPI. Istilah yang sama dengan PIC tugas di semua label, kolom, filter, nama aksesibel, dan field audit. Bukan "Person in charge" atau "Penanggung jawab". Nilai kosong di bawah label: `None` / `Tidak ada`. Tanpa label: `No PIC` / `Tanpa PIC`. |
| Pembuat record | Created by | Dibuat oleh | Pembuat objective, project, dan knowledge (label dan nama). Bukan "Owner"/"Pemilik", "By"/"Oleh", atau "Author"/"Penulis". Pelaku event audit tetap `By` / `Oleh`. |
| Pengguna | User | Pengguna | — |
| Peran | Role | Peran | Nama peran Staff, Supervisor, Manager, dan Admin tidak diterjemahkan. |
| Organisasi | Organization | Organisasi | Tenant Palemo di semua tempat, termasuk onboarding (`Set up organization` / `Siapkan organisasi`, `Organization name` / `Nama organisasi`) dan pesan masuk Ecopa. Bukan "workspace". Organisasi di sisi Ecopa: `Ecopa organization` / `organisasi di Ecopa`. |
| Pengetahuan | Knowledge | Pengetahuan | Nama area (navigasi, `<h1>`) berhuruf kapital. Di tengah label memakai sentence case: `Add knowledge` / `Tambah pengetahuan`. |

**Nilai dan status**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Realisasi | Actual | Realisasi | Bukan "Aktual". KPI yang dihitung dari tugas memakai istilah ini. |
| Realisasi per periode | Actual; daftar: `Period actuals` | Realisasi | Nilai KPI yang diisi PIC setiap periode. Bukan "check-in". Aksi: `Record actual` / `Isi realisasi`, `Edit actual` / `Ubah realisasi`, `Delete actual` / `Hapus realisasi`, `Save actual` / `Simpan realisasi`. Toast: `Actual saved` / `Realisasi disimpan`. Fakta: `Last actual` / `Realisasi terakhir`. Status: `Actual due` / `Perlu diisi`, `Actual overdue` / `Realisasi terlambat` (bukan `Late`, yang dipakai untuk KPI, objective, dan proyek). Filter: `Needs actual` / `Perlu isi realisasi`. Sumber realisasi: `Period actuals` / `Realisasi per periode`. Identifier, route, search param, dan field API tetap `checkin*`. |
| Realisasi sampai saat ini | Actual to date | Realisasi s.d. saat ini | Agregat tahunan dari realisasi per periode. Dipakai di tempat yang bisa tertukar dengan realisasi periode: kolom di samping nilai periode, fakta header KPI di samping `Last actual`, dan kolom tabel KPI yang memuat baris `Last actual`. |
| Target | Target | Target | — |
| Bobot | Weight | Bobot | — |
| Capaian | Achievement | Capaian | Bukan "Pencapaian". |
| Progres | Progress | Progres | — |
| Belum terukur | Not measured yet | Belum terukur | Hanya teks pembaca layar untuk angka capaian yang kosong di tile Kinerja. Di layar, capaian tanpa data tampil sebagai "–". Bukan "No data" / "Belum ada data". |
| Tenggat | Due / Due date | Tenggat / Tanggal tenggat | Bukan "Batas waktu". |
| Terlambat | Overdue (task), Late (KPI, objective, proyek) | Terlambat | Tidak ada kata untuk keadaan tidak terlambat, dan tidak ada istilah "Risiko" di layar ([0071](../decisions/0071-tanpa-tanda-berisiko.md)). Lihat [Tenggat tugas dipisah dari tanda Terlambat](ui-messages.md#tenggat-tugas-dipisah-dari-tanda-terlambat). |
| Tampilkan lebih banyak | Show more / Show less | Tampilkan lebih banyak / Tampilkan lebih sedikit | Tombol buka-tutup teks panjang (pasangan label Google id), dengan `aria-expanded`. Bukan "Tampilkan teks lengkap" atau "Selengkapnya". |
| Baru saja | just now | baru saja | Waktu relatif di bawah 1 menit; lihat [Bahasa, tanggal, dan angka](ui-writing.md#bahasa-tanggal-dan-angka). |
| Backlog (status tugas) | belum ditetapkan | Backlog | Pekerjaan sudah dicatat, tetapi belum akan dimulai ([0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md)). |
| Terhambat (status tugas) | belum ditetapkan | Terhambat | Pekerjaan sementara tidak bisa dilanjutkan; dipasang dan dilepas manual ([0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md)). |
| Ditolak (status tugas) | Rejected | Ditolak | Status akhir yang bukan keberhasilan, gabungan Ditolak dan Dibatalkan; kunci enum `rejected` ([0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md)). |
| Status review | Approved / Revision requested / Rejected | Disetujui / Revisi diminta / Ditolak | Judul pemberitahuan revisi di task: `Revision requested` dan `Reviewer NAMA`, bukan "NAMA requested a revision". Penanda kartu `Revision requested` menggantikan status Perlu revisi yang sudah dihapus ([0048](../decisions/0048-papan-task-bebas-dan-review-tidak-menahan.md)). Review yang ditarik: `Withdrawn` / `Ditarik`. |
| Hanya lihat | View only | Hanya lihat | Bukan "Read-only" / "Hanya baca". Di halaman Divisi untuk tahun lalu: `Closed year · View only` / `Tahun ditutup · Hanya lihat`. |
| Tidak tersedia | Not available | Tidak tersedia | Bukan "Belum tersedia". |
| Ditugaskan | Assigned | Ditugaskan | Bukan "ditunjuk". |
| Baru ditugaskan | Recently assigned | Baru ditugaskan | Kelompok pribadi pertama di **Ditugaskan ke saya**: tugas yang belum dipindah pemiliknya ([0089](../decisions/0089-kelompok-pribadi-tugas.md)). |
| Hari ini, Minggu depan, Nanti | Today / Next week / Later | Hari ini / Minggu depan / Nanti | Kelompok pribadi di **Ditugaskan ke saya**. Bukan tenggat, dan tidak berpindah sendiri ([0089](../decisions/0089-kelompok-pribadi-tugas.md)). |
| Tanpa tenggat | No due date | Tanpa tenggat | Panel **Timeline** berisi tugas tanpa tenggat ([0090](../decisions/0090-timeline-proyek.md)). |
| Semua tugas | All tasks | Semua tugas | Lingkup bawaan di submenu **Tugas**, tanpa kondisi tetap ([0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)). |
| Ditugaskan ke saya | Assigned to me | Ditugaskan ke saya | Lingkup di submenu **Tugas**: PIC = pemirsa ([0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)). |
| Diikuti | Followed | Diikuti | Lingkup di submenu **Tugas**: pemirsa adalah pengikut aktif ([0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)). |
| Disematkan | Pinned | Disematkan | Kelompok di panel berisi pin pribadi: tugas dan proyek di **Kerja**, dokumen di **Pengetahuan**. Aksi `id`: **Sematkan tugas**, **Sematkan proyek**, atau **Sematkan** di menu dokumen, dan lepas sematannya ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md), [0086](../decisions/0086-rel-dan-ruang.md)). |
| Diarsipkan (tab Notifikasi) | Archived | Diarsipkan | Tab `/inbox` berisi subjek yang diarsipkan; aksi baris **Kembalikan** ([0051](../decisions/0051-blok-work-dan-kotak-masuk.md)). |
| Umpan balik | Feedback | Umpan balik | Catatan atasan pada realisasi KPI (`Evidence missing` / `Bukti kurang`, `Note` / `Catatan`). Bukan "Komentar" dan bukan penolakan. |
| Bukti wajib | Evidence required | Bukti wajib | Setelan KPI; judul **Bukti hasil** bertanda `*`. |
| Pengikut | Followers | Pengikut | Orang yang mengikuti task. Alasan `Added` / `Ditambahkan` untuk yang ditambahkan orang lain. |
| Ringkasan tim | Team digest | Ringkasan tim | Notifikasi harian supervisor dan manager. Bukan nama halaman Kinerja. |
| Nilai akhir | Final score | Nilai akhir | Nilai divisi: capaian KPI + nilai tambah proyek, paling tinggi 140% ([0067](../decisions/0067-nilai-akhir-divisi-dengan-proyek.md)). Nilai orang: rata-rata KPI-nya + 5 per proyek tepat waktu, paling tinggi 120% ([0075](../decisions/0075-nilai-akhir-per-orang.md)). Belum dikunci: `Not set` / `Belum ditetapkan`. |
| Capaian KPI | KPI achievement | Capaian KPI | Di Kinerja dan Kinerja divisi: rata-rata capaian objective yang terukur, satu angka yang sama. Rata-rata polos semua KPI tidak ditampilkan ([0067](../decisions/0067-nilai-akhir-divisi-dengan-proyek.md)). |
| Nilai tambah proyek | Project points | Nilai tambah proyek | 0 sampai 20 poin, ditulis `+15`. Bukan "bonus". |
| Ekspektasi | Expected | Ekspektasi | Capaian menurut jadwal KPI sampai sekarang, di grafik dan di bar capaian. |
| Tersingkat dan terlama | Shortest / Longest | Tersingkat / Terlama | Untuk durasi. Bukan "Tercepat", "Terpendek", atau "Terpanjang". |

**Area dan pengaturan**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Kerja | Work | Kerja | Ruang berisi Tugas, Antrean review, dan Proyek ([0086](../decisions/0086-rel-dan-ruang.md)). |
| Strategi | Strategy | Strategi | Ruang berisi Tujuan, Kinerja, Beban kerja, dan Anggota ([0088](../decisions/0088-ruang-strategi.md)). |
| Tujuan | Goals | Tujuan | Halaman dengan tab Peta, Tujuan divisi, dan KPI saya. Hanya nama halaman; isinya tetap misi, objective, dan KPI. |
| Tujuan divisi | Division goals | Tujuan divisi | Tab berisi tabel misi, objective, dan KPI (`/division`). Menggantikan "Divisi saya". |
| Peta | Map | Peta | Tab berisi peta satu divisi (`/division/map`). Kontrolnya `Fit to screen` / `Paskan ke layar` dan `Mini map` / `Peta mini`. |
| Daftar divisi | Division list | Daftar divisi | Halaman `/divisions` untuk manager dan admin. Di konsol admin namanya **Divisi**. |
| Konsol admin | Admin console | Konsol admin | Shell halaman admin di `/admin` ([0087](../decisions/0087-konsol-admin.md)). Bukan "Organisasi". |
| Buka Palemo | Open Palemo | Buka Palemo | Tautan dari konsol admin ke halaman aplikasi yang terakhir dibuka. |
| Tugas | Tasks | Tugas | Area `/tasks`, task tim sebagai papan, daftar, atau kalender. Sama di navigasi dan `<h1>`. |
| Notifikasi | Notifications | Notifikasi | Area `/inbox`, lonceng, dan `<h1>` ([0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)). |
| Kotak masuk | Inbox | Kotak masuk | Hanya nama tab pertama di halaman **Notifikasi**: yang tidak diarsipkan dan tidak ditunda. Bukan nama halaman atau menu. |
| Lonceng | — | Lonceng | Sebutan di dokumen untuk tombol **Notifikasi** di rel. Tidak ditulis di layar. |
| Cari | Search | Cari | Pencarian semua jenis di panel. Pencarian satu daftar menyebut objeknya, mis. `Search knowledge` / `Cari pengetahuan`. |
| Bilah samping | Sidebar | Bilah samping | Rel dan panel bersama-sama, di semua lebar ([0086](../decisions/0086-rel-dan-ruang.md)). Bukan "laci". |
| Rel, panel, ruang | Spaces (nama aksesibel rel) | Ruang | Sebutan di dokumen: rel adalah kolom ikon, panel adalah menunya, dan ruang adalah Kerja, Strategi, atau Pengetahuan. "Rel" dan "panel" tidak ditulis di layar. |
| Panel samping | — | Panel samping | Sebutan di dokumen untuk panel kanan berisi misi, objective, KPI, divisi, atau orang. Tidak ditulis di layar. Tautannya `Open page` / `Buka halaman`. |
| Bidang baca | — | Bidang baca | Sebutan di dokumen untuk kolom isi di samping daftar (`ListReader`). Tidak ditulis di layar. |
| Papan, Daftar, dan Kalender | Board / List / Calendar | Papan / Daftar / Kalender | Tiga tampilan task ([0083](../decisions/0083-kalender-tugas.md)). |
| Timeline | Timeline | Timeline | Tampilan ketiga di halaman proyek ([0090](../decisions/0090-timeline-proyek.md)). Tidak diterjemahkan. |
| Minggu, Bulan, dan Kuartal | Week / Month / Quarter | Minggu / Bulan / Kuartal | Skala **Kalender** (Minggu dan Bulan) dan **Timeline** (ketiganya). |
| Batang | — | Batang | Sebutan di dokumen untuk satu task di **Kalender** dan **Timeline**. Tidak ditulis di layar. |
| KPI saya | My KPIs | KPI saya | Tab `/my-kpis` di **Tujuan**. "KPI" tidak diterjemahkan. |
| Perlu diisi | To fill in | Perlu diisi | Bagian KPI saya berisi periode yang sudah waktunya diisi ([0066](../decisions/0066-kpi-saya-sebagai-lembar-isian.md)). Baris lewat waktu ditandai `Overdue` / `Terlambat`. |
| KPI lainnya | Other KPIs | KPI lainnya | Bagian KPI saya untuk KPI yang tidak perlu diisi sekarang. |
| Lampirkan bukti | Attach evidence | Lampirkan bukti | Pesan di bawah isian KPI saya bila angka sudah diketik dan bukti yang wajib belum ada. |
| Antrean review | Review queue | Antrean review | Nama area berhuruf kapital di tautan (`Go to Review queue` / `Buka Antrean review`). Tanpa label pendek. |
| Beban kerja | Workload | Beban kerja | Tugas terbuka per orang di satu divisi (`/workload`). |
| Kinerja | Performance | Kinerja | Beranda Manager di navigasi dan `<h1>`. Bukan "Overview" / "Ringkasan". |
| Kinerja divisi | Division performance | Kinerja divisi | `<h1>`: `‹Divisi› performance` / `Kinerja ‹Divisi›`. Bukan "Division dashboard" atau "Division overview". |
| Log audit | Audit log | Log audit | — |
| Peristiwa audit | Audit event | Peristiwa audit | Bukan "entri audit". Kolom tabel log audit: `Event` / `Peristiwa` (bukan "Aksi", yang dipakai kolom aksi baris). |
| Masa retensi | Retention period | Masa retensi | Label field masa retensi log audit (`Audit log retention` / `Masa retensi log audit`). Tombol: `Save retention period` / `Simpan masa retensi`. Bukan "masa simpan", yang bentrok dengan tombol Simpan. |
| Pengaturan | Settings | Pengaturan | Halaman konsol admin (`/admin/settings`). Area pribadi `/settings` bernama `My settings` / `Pengaturan saya` di menu akun dan `<h1>`, agar admin tidak melihat dua "Pengaturan". |
| Tampilan | Appearance | Tampilan | — |
| Zona waktu | Time zone | Zona waktu | — |

**Aksi**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Tambah | Add | Tambah | Menambah item ke kumpulan yang ada, mis. `Add KPI` / `Tambah KPI` dan audit `KPI added` / `KPI ditambahkan`. |
| Buat | Create | Buat | Membuat objek baru, mis. `Create division` / `Buat divisi`, `Create team` / `Buat tim`, cocok dengan audit `Division created`. |
| Ubah | Edit / Rename | Ubah / Ubah nama | `en`: semua aksi, menu, dan judul dialog ubah memakai `Edit …` (`Edit role`, `Edit Ecopa link`), bukan "Change …". Tombol yang menerapkan perubahan memakai `Save …` / `Simpan …` (`Save role`, `Save time zone`). "Change" hanya di judul konfirmasi yang menyebut nilai baru (`Change the time zone to WITA (UTC+8), Central Indonesia?`). Bukan "Ganti"; "Ganti" hanya untuk Replace (mis. "Ganti token"). |
| Hapus | Delete / Remove | Hapus | `en` membedakan Delete (permanen) dan Remove (dari kumpulan). Token API: `Delete API token` / `API token deleted`. |
| Simpan | Save | Simpan | — |
| Batal | Cancel | Batal | "Batalkan …" hanya untuk membatalkan objek (Batalkan proyek). Di dialog itu, tombol tutupnya `Keep project` / `Pertahankan proyek`, bukan "Batal". |
| Urungkan | Undo | Urungkan | Hapus task: `Task deleted` / `Tugas dihapus`. Gagal: `Task not restored` / `Tugas tidak dipulihkan` dengan alasannya. |
| Ubah tenggat | Change due date | Ubah tenggat | Menu task di **Kalender** dan **Timeline**; membuka pemilih tanggal. |
| Tunda | Snooze | Tunda | Menunda task di Notifikasi sampai waktu pilihan; juga dari menu ⋯ Detail task, menjadi pengingat mandiri bila task tidak punya notifikasi aktif. Tab: **Ditunda**. Aksi: **Ubah waktu tunda**, **Kembalikan sekarang**, **Batalkan penundaan** ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md)). |
| Ditunda (tab Notifikasi) | Snoozed | Ditunda | Tab `/inbox` berisi subjek yang sedang ditunda, paling cepat kembali di atas; waktu diganti **Kembali** dengan tanggal dan jam kembali; baris kedua pengingat mandiri: **Pengingat** ([0051](../decisions/0051-blok-work-dan-kotak-masuk.md)). |
| Ubah waktu tunda | belum ditetapkan | Ubah waktu tunda | Aksi baris tab **Ditunda** dan penanda tunda di Detail task: mengganti waktu kembali ([0051](../decisions/0051-blok-work-dan-kotak-masuk.md), [0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md)). |
| Kembalikan sekarang | belum ditetapkan | Kembalikan sekarang | Mengakhiri tunda sekarang; task kembali di atas tab **Kotak masuk** ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md)). Bukan **Kembalikan** (dari arsip). |
| Batalkan penundaan | belum ditetapkan | Batalkan penundaan | Mengakhiri tunda; pengingat mandiri hilang tanpa masuk tab **Kotak masuk**, notifikasi nyata kembali ke sana ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md)). |
| Penundaan selesai | belum ditetapkan | Penundaan selesai | Baris kedua baris yang kembali dari tunda: "Penundaan selesai · n pembaruan", n = notifikasi yang tiba selama ditunda ([0051](../decisions/0051-blok-work-dan-kotak-masuk.md)). |
| Berhenti ikuti & arsipkan | belum ditetapkan | Berhenti ikuti & arsipkan | Aksi baris `/inbox` untuk task yang PIC-nya bukan pemirsa: berhenti mengikuti lalu mengarsip baris; pada task dengan sub-tugas: hanya task ini atau beserta semua sub-tugasnya ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md)). |
| Tidak bisa diurungkan | Can’t be undone | Tidak bisa diurungkan | "Dibatalkan" tidak dipakai untuk status: Dibatalkan digabung ke **Ditolak** ([0053](../decisions/0053-status-backlog-terhambat-dan-ditolak-gabungan.md)). |
| Tutup | Close | Tutup | — |
| Kembali | Back | Kembali | — |
| Coba lagi | Try again | Coba lagi | — |
| Ajukan review | Submit for review | Ajukan review | — |
| Setujui dan tolak tugas | Approve task / Reject task | Setujui tugas / Tolak tugas | Tombol **Tolak tugas** sama dengan tombol konfirmasinya. **Setujui tugas** tanpa konfirmasi. Tombol revisi: `Request revision` / `Minta revisi`. |
| Tugaskan | Assign task | Tugaskan | Tombol utama task tanpa PIC. |
| Selesaikan | Mark done | Selesaikan | Tombol utama task tanpa review wajib. |
| Keluar | Sign out | Keluar | — |
| Kelola anggota dan reviewer | Manage members and reviewers | Kelola anggota dan reviewer | Nama aksesibel tombol bagian anggota di objective dan proyek; teks yang terlihat `Manage` / `Kelola`. Judul bagian dan sheet: `Members and reviewers` / `Anggota dan reviewer`. |
| Tampilkan dan sembunyikan detail | Show details / Hide details | Tampilkan detail / Sembunyikan detail | Pasangan toggle yang sama di semua tempat. |
| Lihat semua | View all | Lihat semua | Tautan ke daftar lengkap, mis. dari lonceng ke `/inbox` ([0081](../decisions/0081-bilah-samping-daftar-dan-pembaca.md)). |
| Tandai belum dibaca | belum ditetapkan | Tandai belum dibaca | Aksi baris `/inbox`, pasangan **Tandai dibaca**; hanya mengubah notifikasi terbaru subjek ([0051](../decisions/0051-blok-work-dan-kotak-masuk.md)). |
| Kembalikan (dari arsip) | belum ditetapkan | Kembalikan | Aksi baris tab **Diarsipkan**: memulihkan notifikasi seperti sebelum diarsip ([0051](../decisions/0051-blok-work-dan-kotak-masuk.md)). Bukan **Pulihkan**, yang dipakai arsip kartu papan. |
| Arsipkan semua | Archive all | Arsipkan semua | Aksi massal menu ⋯ tab **Kotak masuk**, dengan konfirmasi ([0051](../decisions/0051-blok-work-dan-kotak-masuk.md)). |
| Muat lainnya | Load more | Muat lainnya | Tombol muat lagi di panel yang hanya berisi satu daftar, mis. lonceng. Selain itu sebut objeknya. Kolom papan dan daftar task memuat lanjutannya sendiri. |
| Tampilkan n lainnya | belum ditetapkan | Tampilkan n lainnya | Membuka dan menutup pin di atas batas tampil bagian **Disematkan** ([0052](../decisions/0052-sematkan-ikuti-tunda-dan-urungkan.md)). |
| Tampilkan Ditolak | Show Rejected | Tampilkan Ditolak | Item menu ⋯ bar papan Tugas yang menampilkan kolom **Ditolak** ([0056](../decisions/0056-papan-dan-kartu.md)). |
| Hapus filter | Clear filters | Hapus filter | Tombol yang melepas semua filter daftar, juga di keadaan kosong karena filter. |

**Kata umum**

| Konsep | `en` | `id` | Catatan |
|---|---|---|---|
| Isian (form) | Field | Isian | Bukan "kolom" (kolom = kolom tabel). |
| Formulir | Form | Formulir | Formulir = seluruh form; isian di dalamnya = field. |
| Info | Info | Info | Bagian lipat di detail berisi pembuat, waktu, dan fakta pelengkap. |
| Terakhir dibuka | Recently opened | Terakhir dibuka | Grup di menu akun, di semua lebar ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md)); juga baris di halaman **Pengetahuan**. |
| Istilah yang tetap | Timer ([disembunyikan](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara)), Email, Filter, Status, Admin | sama | Lazim di antarmuka berbahasa Indonesia dan tidak punya padanan yang lebih jelas. |
| Kesalahan | Error | Kesalahan | Bukan "galat". |
| Request | Request | Permintaan | Mis. `ID permintaan`, `Terlalu banyak permintaan`. Bukan "request" di `id`. |
| Bawaan | Default | Bawaan | Bukan "default" di `id`. |
| Dulu | First | dulu | "Simpan perubahan dulu", bukan "terlebih dahulu". |
| Rahasia (kredensial) | Secret | Rahasia | Mis. `Client secret` / `Rahasia klien`. |
| Slug | Slug | Slug | Pengenal teknis, tidak diterjemahkan (`Slug aplikasi`). |
| Pengembangan | Development (lingkungan) | Pengembangan | `khusus pengembangan`, bukan "khusus development". |
| Langkah-langkah kerja | Step-by-step instructions | Langkah-langkah kerja | Deskripsi jenis `Guide` / `Panduan` (bukan "Cara"). |
| Pesan urutan tanggal | Enter an end date on or after the start date | Masukkan tanggal selesai pada atau setelah tanggal mulai | Semua filter rentang. Task: `Enter a due date on or after the start date`. |

`NAMA` adalah nama orang; `TEKS_MISI` adalah isi misi.

## Pesan error memakai kata dari label field

- **Lakukan**: label `Target` → `Enter a target` / `Masukkan target`. Pesan inline dan ringkasan
  error identik.
- **Jangan**: label `Target` → `Goal amount is required` / `Jumlah sasaran wajib diisi`.
- **Cek**: setiap pesan error menyebut field dengan kata yang sama dengan labelnya.
- **Sumber**: [GOV.UK error message](https://design-system.service.gov.uk/components/error-message/).
- **Status**: V

## Satu kosakata per alur dan satu gaya label per form

- **Lakukan**: tombol langkah `Next … Next … Done` / `Berikutnya … Berikutnya … Selesai`. Semua label
  dalam satu form berupa pernyataan (`Due date` / `Tanggal tenggat`), atau semuanya pertanyaan.
- **Jangan**: `Next … Continue … Proceed` / `Berikutnya … Lanjut … Teruskan`; satu form yang
  mencampur `Due date` dengan `Who reviews this?`.
- **Cek**: baca semua tombol dalam satu alur dan semua label dalam satu form.
- **Sumber**: Apple HIG writing,
  [GOV.UK structuring forms](https://www.gov.uk/service-manual/design/form-structure).
- **Status**: V

## String utuh dengan placeholder dan plural ICU

- **Lakukan**: `{count, plural, one {# task} other {# tasks}}` / `{count, plural, other {# tugas}}`.
- **Jangan**: menyambung potongan string (`"You have " + n + " tasks"` / `"Anda punya " + n + "
  task"`).
- **Cek**: ganti bahasa; urutan kata tetap wajar dan tidak ada potongan kalimat yang belum
  diterjemahkan.
- **Status**: P
