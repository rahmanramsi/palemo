# Staff (termasuk penanggung jawab KPI dan penulis knowledge)

## J-S1 — Melihat pekerjaan terlambat, hari ini, dan minggu ini

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin melihat task saya yang terlambat dan jatuh tempo hari ini paling atas
  supaya saya mengerjakan yang paling mendesak lebih dulu.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. "Create task" tiga kali: "JRN prioritas ‹waktu› kemarin", "… hari ini", dan "… lusa", dengan tenggat
     dipilih di date picker.
  2. Due "Overdue", cari "JRN prioritas ‹waktu›".
  3. Due "Today".
  4. Due "This week".
  5. Due "Overdue", buka task kemarin dari kartunya.
- **Kriteria berhasil:** Overdue hanya berisi task kemarin dengan label "Overdue by 1 day"; Today hanya
  berisi task hari ini; This week berisi task yang tenggatnya jatuh pada Senin–Minggu pekan berjalan
  (ketiganya bila hari ini Selasa–Jumat), urut tenggat terlama dulu; setiap kartu menampilkan
  tenggat yang dipilih tanpa label "Standalone task"; detail task terlambat menampilkan tenggat yang sama dan
  "Overdue by 1 day", dan item nav "My work" tetap aktif.
- **Data:** tiga task JRN baru milik staff; tanggal dihitung dalam zona waktu organisasi (Asia/Jakarta).
- **Ponsel (360×780):** ya

## J-S7 — Membuat task lepas untuk diri sendiri

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mencatat pekerjaan mendadak sebagai task lepas supaya tetap tercatat
  dan muncul di pekerjaan saya.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. "Create task".
  2. Isi judul "JRN task lepas ‹waktu›" dan tenggat hari ini (date picker, bukan input bawaan
     browser).
  3. Simpan.
  4. Buka task dari toast "Open task" atau kartunya.
- **Kriteria berhasil:** kartu task baru tampil di "Today" dengan tenggat hari ini; detail task
  menampilkan judul, PIC "Dev Staff", tenggat absolut tanpa label "Today", dan aksi "Submit for review" atau "Move to In progress" tanpa label status; setelah muat ulang task tetap ada.
- **Data:** task baru berawalan JRN di Operations.
- **Ponsel (360×780):** tidak

## J-S3 — Mencatat waktu dengan timer

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menyalakan dan menghentikan timer pada task supaya waktu kerja saya
  tercatat tanpa menghitung manual.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. Buat atau buka task JRN.
  2. "Start timer".
  3. Pindah ke halaman lain (Projects) dan lihat timer aktif di shell (sidebar mulai `md`, bar bawah
     di ponsel).
  4. Kembali ke task lewat timer.
  5. "Stop timer".
- **Kriteria berhasil:** timer aktif terlihat di shell saat berpindah halaman; setelah Stop, "Time logged"
  berisi satu entri dengan durasi > 0; setelah muat ulang entri tetap ada dan tidak ada timer berjalan.
- **Data:** task JRN milik staff.
- **Ponsel (360×780):** ya

## J-S4 — Mengerjakan checklist

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin menambah dan mencentang item checklist supaya kemajuan task terlihat.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. Buka task JRN (buat bila perlu).
  2. Tambah dua item checklist.
  3. Centang satu item.
  4. Hapus satu item lalu "Undo" dari toast.
  5. Muat ulang.
- **Kriteria berhasil:** kedua item tampil; item yang dicentang tetap tercentang setelah muat ulang; item
  yang dihapus lalu di-Undo kembali ada.
- **Data:** task JRN milik staff.
- **Ponsel (360×780):** ya

## J-S6 — Melihat alasan revisi lalu memperbaiki (lintas role)

- **Role:** Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) → Staff
- **Tujuan:** Sebagai staff saya ingin mengajukan task yang selesai untuk review dan membaca alasan revisi
  dari reviewer supaya saya tahu apa yang harus diperbaiki sebelum mengajukan lagi.
- **Titik awal:** Beranda staff; pergantian akun hanya lewat Sign out + "Sign in as…".
- **Langkah:**
  1. Staff membuat task JRN (tenggat hari ini), menambah dua item checklist dan mencentang keduanya.
  2. "Submit for review" dengan catatan "JRN mohon review", lalu keluar.
  3. Supervisor masuk, membuka Review queue dari menu (badge jumlah menunggu), dan membuka review task
     itu.
  4. "Request revision" dengan catatan "JRN perbaiki lampiran".
  5. Supervisor membuka Review queue lagi, lalu keluar.
  6. Staff masuk, menemukan task itu di My work (Today) lewat pencarian, dan membukanya.
  7. Membaca alasan revisi dan riwayat review.
- **Kriteria berhasil:** Review queue memuat task itu, dan "Submitted work" menampilkan catatan staff
  serta kedua item checklist berstatus Done; setelah keputusan task hilang dari antrean dan badge Review
  queue berkurang satu; di My work kartu task berlabel "Needs revision"; detail task menampilkan peringatan
  "Revision requested" dengan "JRN perbaiki lampiran", riwayat review "Submission #1 · Revision requested"
  dengan catatan pengajuan dan catatan revisi, serta tombol "Resubmit for review".
- **Data:** task JRN baru.
- **Ponsel (360×780):** tidak

## J-S8 — Menyelesaikan task sampai Done setelah revisi (lintas role)

- **Role:** Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) → Staff → Supervisor →
  Staff
- **Tujuan:** Sebagai staff saya ingin mengajukan ulang task setelah revisi dan melihatnya disetujui supaya
  pekerjaan saya tercatat selesai.
- **Titik awal:** Beranda staff; pergantian akun hanya lewat Sign out + "Sign in as…".
- **Langkah:**
  1. Staff membuat task JRN (tenggat hari ini), "Submit for review" dengan catatan, lalu keluar.
  2. Supervisor membuka task dari Review queue, "Request revision" dengan catatan "JRN lengkapi angka",
     lalu keluar.
  3. Staff menemukan task "Needs revision" di My work, membaca alasannya, lalu "Resubmit for review"
     dengan catatan "JRN angka sudah dilengkapi"; keluar.
  4. Supervisor membuka pengajuan ke-2 dari Review queue dan "Approve task".
  5. Supervisor membuka Review queue lagi, lalu keluar.
  6. Staff masuk; My work › Due "All open", cari judul task.
  7. My work › Due "Done or rejected" dengan judul yang sama, buka task dari kartunya.
  8. Muat ulang.
- **Kriteria berhasil:** setelah pengajuan ulang riwayat review memuat "Submission #2 · In review";
  supervisor melihat catatan pengajuan ulang di "Submitted work", dan setelah disetujui task tidak lagi
  ada di Review queue; My work (All open) menampilkan "No open tasks match …" untuk judul itu; My work (Done or
  rejected) menampilkan tepat satu kartu task itu berstatus "Done"; detail task
  berstatus "Done" tanpa tombol pengajuan, dengan riwayat "Submission #1 · Revision requested" (catatan
  revisi) dan "Submission #2 · Approved" (catatan pengajuan ulang); status dan riwayat tetap setelah muat
  ulang.
- **Data:** task JRN baru.
- **Ponsel (360×780):** tidak

## J-S9 — Melihat kontribusi KPI saya di objective divisi (baca saja)

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin melihat objective dan KPI divisi saya supaya saya memahami
  kontribusi KPI saya terhadap target divisi.
- **Titik awal:** Beranda (My work).
- **Langkah:**
  1. Sidebar › My division; bila halaman membuka divisi lain (staff anggota lebih dari satu divisi), pilih
     Operations lewat "Switch division".
  2. Di misi "Layanan andal", temukan objective "Menjaga layanan operasional tepat waktu" dan bukalah.
  3. Lihat KPI "Tiket selesai tepat waktu" di daftar KPI objective.
  4. Buka menu aksi KPI itu, lalu tutup.
  5. Buka KPI itu, lalu kembali ke objective lewat breadcrumb.
  6. Buka KPI milik orang lain ("Skor kepuasan pelanggan"), lalu kembali ke objective.
- **Kriteria berhasil:** halaman divisi menandai objective dengan "View only"; baris objective menampilkan
  capaian (%) dan status risiko; di objective, KPI saya tampil dengan capaian (%), di samping KPI milik
  orang lain; Detail KPI saya menampilkan Person in charge "Dev Staff" dan bobot (%), Detail KPI orang lain
  tidak menyebut "Dev Staff" sebagai PIC; tidak ada kontrol "Create objective", "Edit objective",
  "Delete objective", "Add KPI", "Edit KPI", "Delete KPI", "Edit vision and mission", atau "Import from
  Excel" di divisi, objective, maupun Detail KPI; KPI milik orang lain tidak punya menu aksi atau "Record
  actual"; menu aksi KPI saya hanya berisi "Record actual" dan "Link knowledge".
- **Data:** objective dan KPI seed Operations 2026 (hanya dibaca).
- **Ponsel (360×780):** tidak

## J-K3 — Penanggung jawab mengisi realisasi KPI dan melihat riwayatnya

- **Role:** Penanggung jawab KPI — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penanggung jawab KPI saya ingin menemukan KPI saya dari beranda dan mengisi realisasi periode ini
  supaya capaian KPI divisi terbarui.
- **Titik awal:** Beranda (My work › "KPIs to update" atau "My KPIs 2026").
- **Langkah:**
  1. Temukan "Tiket selesai tepat waktu" di My KPIs.
  2. "Record actual", isi nilai periode terbuka (mis. 91) dan simpan.
  3. Buka nama KPI (Detail KPI).
  4. Lihat tabel periode/grafik dan Activity.
- **Kriteria berhasil:** toast sukses; Detail KPI menampilkan nilai baru di periode itu dan "Last actual"
  sesuai periode; Activity mencatat realisasi ("Actual saved"); setelah muat ulang nilai tetap; item nav tetap "My work".
- **Data:** KPI seed Operations dengan penanggung jawab staff.
- **Ponsel (360×780):** ya

## J-K8 — PIC memperbaiki realisasi KPI yang salah diisi

- **Role:** Supervisor (`supervisor@palemo.test`, menyiapkan KPI) → Penanggung jawab KPI — Staff
  (`staff@palemo.test`)
- **Tujuan:** Sebagai penanggung jawab KPI saya ingin memperbaiki realisasi yang salah saya isi supaya
  capaian KPI divisi memakai angka yang benar.
- **Titik awal:** Beranda supervisor (Divisi saya), lalu beranda staff (My work › My KPIs).
- **Langkah:**
  1. Supervisor membuat objective "JRN objective K8 ‹waktu›" di misi "Layanan andal" dan menambah KPI
     bulanan (unit %, baseline 0, target 100) dengan Person in charge "Dev Staff"; keluar.
  2. Staff: My KPIs › "Record actual" KPI itu, periode berjalan, nilai salah 60.
  3. Buka KPI dari My KPIs (Detail KPI).
  4. Tabel Periods › "Edit actual" periode itu, ganti menjadi 85 dengan catatan "JRN koreksi salah
     ketik", simpan.
  5. Muat ulang, lihat Activity.
- **Kriteria berhasil:** setelah Record actual My KPIs menampilkan 60%; dialog Edit actual terisi 60;
  setelah simpan dan setelah muat ulang periode itu bernilai 85%; Activity mencatat "Actual changed" oleh
  "Dev Staff" untuk periode itu dengan "60 → 85".
- **Data:** objective dan KPI JRN baru; KPI seed tidak diubah.
- **Ponsel (360×780):** tidak

## J-W1 — Membaca SOP warisan KPI dari task dan menautkan SOP lain

- **Role:** Supervisor (`supervisor@palemo.test`, menyiapkan KPI dan task) → Staff (`staff@palemo.test`)
  → Supervisor
- **Tujuan:** Sebagai staff saya ingin membaca SOP yang berlaku untuk task KPI saya langsung dari task, dan
  menautkan SOP tambahan, supaya saya dan reviewer memakai standar yang sama.
- **Titik awal:** Beranda supervisor (Divisi saya), lalu beranda staff (My work).
- **Langkah:**
  1. Supervisor membuat objective JRN di misi "Layanan andal" dan KPI dengan Person in charge "Dev Staff".
  2. Detail KPI › Knowledge › "Link knowledge": tautkan SOP "E2EB SOP sz5e".
  3. Detail KPI › Tasks › "Create task" untuk "Dev Staff" dengan tenggat hari ini; keluar.
  4. Staff mencari task itu di My work dan membukanya.
  5. Standards › buka SOP warisan dan baca.
  6. Kembali ke task lewat My work; Standards › "Link knowledge", cari "SOP", tautkan "E2EB SOP odit A".
  7. Muat ulang; keluar.
  8. Supervisor membuka task yang sama dari objective › KPI › Tasks.
- **Kriteria berhasil:** setelah supervisor keluar, toast pembuatan task miliknya tidak lagi tampil di halaman
  masuk maupun di sesi staff; kartu task di My work menampilkan KPI asalnya; Standards menampilkan SOP warisan
  dengan label "From KPI", jenis SOP, dan tanpa tombol Unlink; tampilan baca SOP menampilkan judul dan isi
  teks di kolom baca tanpa memuat editor, dan grup "Used in" menampilkan KPI itu; pencarian "Link knowledge" hanya
  menawarkan dokumen divisi Operations dan tidak menawarkan SOP warisan sekali lagi; SOP tambahan tampil di
  Standards tanpa label "From KPI", dan kedua SOP tetap ada setelah muat ulang serta terlihat oleh
  supervisor.
- **Data:** objective, KPI, dan task JRN baru; SOP seed Operations "E2EB SOP sz5e" dan "E2EB SOP odit A".
  Dokumen yang sudah dipublikasikan terlihat menurut divisi pemilik, penulis, dan berbagi; seed tidak punya
  knowledge di divisi lain. Batas visibilitas dari arah sebaliknya diuji J-W8, dan draf privat diuji
  J-W9.
- **Ponsel (360×780):** ya

## J-W2 — Menerbitkan SOP tertaut KPI dan memperbaruinya untuk tim

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin menerbitkan SOP baru dan menautkannya ke KPI supaya tim
  yang mengerjakan KPI itu membaca versi terbaru.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › SOP; ubah judul menjadi "JRN SOP ‹waktu›", ketik "JRN langkah pertama" di kanvas
     Wordcraft, tutup editor; "Share" › "Publish".
  2. "More actions" › "Link to work" › KPI "Tiket selesai tepat waktu · Menjaga layanan operasional tepat
     waktu 2026".
  3. "Edit", tambah paragraf "JRN langkah kedua", tutup editor.
  4. Keluar.
  5. Supervisor: Divisi saya › objective "Menjaga layanan operasional tepat waktu" › KPI "Tiket selesai
     tepat waktu".
  6. Detail KPI › Tasks › "Create task" (judul JRN), buka task, buka SOP dari Standards.
  7. Muat ulang.
- **Kriteria berhasil:** detail dokumen menampilkan jenis SOP dan divisi Operations, toast "Published",
  dan status berbagi "Division Operations"; grup "Used in" menampilkan KPI itu; supervisor melihat SOP di
  bagian Knowledge Detail KPI dan di Standards task KPI dengan label "From KPI"; tampilan baca supervisor
  menampilkan "JRN langkah pertama" dan "JRN langkah kedua" tanpa memuat editor, dan Version history
  menandai Version 2 sebagai "Current" dari 2 versi; isi, versi, dan tautan KPI tetap setelah muat ulang.
- **Data:** knowledge JRN baru; KPI seed Operations "Tiket selesai tepat waktu" (setiap run menambah satu
  tautan knowledge dan satu task JRN tanpa penerima dan tanpa tenggat).
- **Ponsel (360×780):** tidak

## J-W6 — Membuka riwayat versi dokumen, membaca versi 1, dan memulihkannya

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`); juga Supervisor (role lain yang boleh menulis
  knowledge).
- **Tujuan:** Sebagai penulis knowledge saya ingin melihat versi lama dokumen dan memulihkannya supaya
  perubahan yang keliru bisa dibatalkan tanpa kehilangan riwayat.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; tanpa klik, ketik "JRN teks satu"; ubah judul menjadi "JRN versi
     ‹waktu›"; tutup editor.
  2. Buka dokumen dari "Recently opened" › "Edit"; ganti isi menjadi "JRN teks dua"; tutup editor.
  3. "More actions" › "Version history": buka "Version 1".
  4. Baca tampilan versi 1.
  5. "Restore version 1" dan konfirmasi.
  6. Muat ulang; buka "Version history".
  7. "More actions" › "Delete document" dan konfirmasi.
- **Kriteria berhasil:** fokus berada di isi dokumen saat editor terbuka, dan teks yang diketik tanpa
  klik tersimpan (status "Saved"); setelah ditutup, dokumen tampil di "Recently opened"; setelah sesi
  kedua, tampilan baca hanya menampilkan "JRN teks dua"; riwayat berisi 2 versi (Version 2 "Current");
  tampilan versi 1 menampilkan "JRN teks satu" tanpa "JRN teks dua" dan link "Back to current version";
  setelah pulihkan, toast "Version 1 restored"; setelah muat ulang, detail menampilkan "JRN teks satu"
  tanpa banner versi lama, dan riwayat berisi 3 versi (Version 3 "Current", "Restored from version 1";
  Version 2; Version 1); setelah dihapus, dokumen tidak ada di daftar Knowledge.
- **Data:** knowledge baru JRN (dihapus di langkah 7).
- **Ponsel (360×780):** ya

## J-W5 — Mencari SOP dan mengunduh dokumennya

- **Role:** Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai staff saya ingin mencari SOP lewat kata kunci dan mengunduh .docx-nya supaya bisa
  dibaca saat luring.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. Siapkan SOP JRN: "New document" › SOP, tulis isi di kanvas Wordcraft, tutup editor, "Share" ›
     "Publish".
  2. Ketik kata kunci di Search, filter Kind = SOP.
  3. Buka hasil.
  4. "More actions" › "Download DOCX".
- **Kriteria berhasil:** hasil tersaring sesuai kata kunci dan jenis; tampilan baca terbuka tanpa memuat
  editor; unduhan berupa file `.docx` berukuran > 0.
- **Data:** knowledge SOP JRN baru.
- **Ponsel (360×780):** tidak

## J-W9 — Staff membuat dokumen baru, menyimpannya sebagai draf, lalu membagikannya ke divisi

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Supervisor (`supervisor@palemo.test`) →
  Staff → Supervisor
- **Tujuan:** Sebagai penulis knowledge saya ingin menulis dokumen sebagai draf yang hanya saya lihat,
  lalu membagikannya ke divisi saat siap.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; tanpa klik, ketik "JRN catatan serah terima shift"; ubah judul.
  2. Tutup editor; filter Show = "My drafts".
  3. Buka draf; keluar.
  4. Supervisor: Knowledge › cari judul draf; keluar.
  5. Staff: Knowledge › Show = "My drafts" › buka draf › "Share" › "Publish".
  6. Knowledge › Show = "My drafts" › cari judulnya; keluar.
  7. Supervisor: Knowledge › cari judulnya › buka.
- **Kriteria berhasil:** editor terbuka layar penuh dengan "Share" dan "More actions" terlihat (di ponsel
  "Share" tetap tombol terlihat); teks yang diketik tanpa klik tersimpan; setelah ditutup, dokumen tampil
  di "Recently opened" dan di filter My drafts dengan badge "Draft"; tampilan baca menampilkan isi dan
  status "Draft · Only you"; supervisor tidak menemukan draf ("No results for …"); setelah publikasi,
  status berbagi "Division Operations" tanpa "Draft · Only you", dan My drafts tidak lagi memuatnya;
  supervisor menemukan dokumen dan membacanya tanpa memuat editor, dengan baris meta "Updated … by Dev
  Staff".
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** ya

## J-W10 — Menautkan task dari dalam editor

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin merujuk task langsung dari kalimat di dokumen supaya
  pembaca bisa membuka pekerjaan itu dan dokumen tercatat di "Used in".
- **Titik awal:** Beranda.
- **Langkah:**
  1. "Create task" (judul JRN).
  2. Knowledge › "New document" › "Blank document"; ubah judul; ketik "JRN rujukan pekerjaan"; pilih
     kalimat itu (Home, Shift+End).
  3. `Ctrl+K` › dialog "Link to work" › Type = Task › pilih task JRN.
  4. Arahkan kursor ke tombol tautan di bar atas.
  5. Tutup editor; buka dokumen dari "Recently opened".
  6. Muat ulang; klik tautan "JRN rujukan pekerjaan".
- **Kriteria berhasil:** dialog menampilkan teks pilihan; toast "Linked to ‹task›"; tooltip menyebut bahwa
  menghapus tautan dari teks tidak menghapusnya dari "Used in"; "Used in" memuat task; teks yang dipilih
  menjadi tautan di tampilan baca tanpa `target="_blank"`; klik membuka halaman task di aplikasi.
- **Data:** task JRN dan knowledge JRN baru.
- **Ponsel (360×780):** tidak

## J-W11 — Reviewer berkomentar di Wordcraft, penulis melihatnya di Palemo

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`) → Reviewer — Supervisor
  (`supervisor@palemo.test`) → Staff
- **Tujuan:** Sebagai penulis knowledge saya ingin tahu dokumen mana yang punya komentar terbuka dan
  membacanya tanpa membuka editor.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; judul dan isi; tutup editor; "Share" › "Publish"; keluar.
  2. Supervisor: Knowledge › cari judul › "Edit"; pilih baris pertama; `Ctrl+Alt+M` (New Comment); ketik
     komentar; Tab, Enter.
  3. "More actions" › "Comments" › klik komentar; tutup editor; keluar.
  4. Staff: Knowledge › filter Comments = "Has open comments".
  5. Buka dokumen › "More actions" › "Comments".
  6. Muat ulang.
- **Kriteria berhasil:** sheet Comments di editor memuat komentar dan klik menutup sheet; daftar dengan
  filter memuat dokumen dengan badge "1 comment"; meta detail menampilkan "1 comment"; sheet Comments
  menampilkan teks komentar, nama "Dev Supervisor", dan teks yang dikomentari; badge tetap setelah muat
  ulang.
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** tidak

## J-W12 — Draf tampil dengan watermark, file tersimpan tanpa watermark

- **Role:** Penulis knowledge — Staff (`staff@palemo.test`)
- **Tujuan:** Sebagai penulis knowledge saya ingin draf jelas bertanda DRAFT di editor dan PDF, tanpa
  tanda itu ikut tersimpan atau terbit.
- **Titik awal:** Beranda › Knowledge.
- **Langkah:**
  1. "New document" › "Blank document"; judul dan isi.
  2. "More actions" › "Export PDF".
  3. "More actions" › "Download DOCX".
  4. "Share" › "Publish" dari editor.
  5. Tutup editor; muat ulang detail; "More actions" › "Download DOCX".
- **Kriteria berhasil:** editor draf menampilkan watermark diagonal "DRAFT" (screenshot langkah 1) dan
  PDF memuatnya; DOCX draf dan DOCX terbit tidak memuat bentuk `PowerPlusWaterMarkObject`; DOCX draf
  memuat isi; setelah publikasi badge Draft dan watermark hilang dari editor.
- **Data:** knowledge JRN baru.
- **Ponsel (360×780):** tidak
