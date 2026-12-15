# Riset: cara aplikasi KPI / OKR / eksekusi strategi menerapkan check-in, target, impor, dan navigasi

Status: riset, belum keputusan. Dibuat: 2026-12-13.
Untuk: thread API paket 5 (fitur KPI) dan putaran web berikutnya (`v2/EXECUTION.md`, "Arahan pemilik
2026-12-13: UI/UX terintegrasi + pelajari aplikasi sejenis").

Konteks Palemo yang dibandingkan:
- Model: Divisi → visi → misi (bernomor, diarsipkan) → objective tahunan (wajib misi) → KPI → task.
  Field KPI: nama, satuan, baseline, target, arah (lebih tinggi/lebih rendah lebih baik), bobot per
  objective (total 100%), PIC opsional, dan aktual dari input manual atau dari task.
- Risiko: `on_track`, `at_risk`, `late`, `not_measured`, dihitung dari capaian dibanding porsi tahun yang
  sudah berjalan.
- Agregat memakai capaian KPI yang dibatasi 120% per KPI.
- Tautan knowledge ke objective, KPI, project, dan task.
- Role: staff, supervisor, manager, admin. Layar mengikuti `v2/web/PLAN.md` §4.
- Keputusan pemilik 2026-12-13 yang dibandingkan: (1) check-in berkala dengan frekuensi, riwayat, dan
  agregasi Total/Rata-rata/Terakhir; (2) target opsional dan KPI "hanya dipantau"; (3) definisi KPI dan
  baseline opsional; (4) impor objective/KPI dari Excel.
- Excel pemilik (`/tmp/kpix/dump.txt`, "KPI Business Development 2027") berisi:
  - 15 KPI dengan target teks dan target numerik, arah Min/Maks, baseline, aktual, PIC, frekuensi
    Bulanan/Kuartal/Tahunan;
  - status Tercapai / Belum tercapai / Pantau tren / Belum diisi;
  - sheet "KPI Utama" berisi kolom Jan–Des dengan agregasi Total/Rata-rata;
  - 5 "Hasil Divisi" yang dipantau tetapi tidak dinilai.

## Cara verifikasi dan label

- Semua sumber **diakses 2026-12-13**. Riset dikerjakan oleh lima peneliti paralel, masing-masing untuk
  satu kelompok produk. Mereka membaca help center, dokumentasi, atau API resmi vendor, lalu satu
  penulis menyusun dokumen ini.
- Label bukti:
  - **[resmi]**: dokumentasi, help center, atau API vendor.
  - **[resmi, arsip]**: halaman resmi yang dibaca lewat Wayback Machine karena sudah tidak tayang.
    Quantive termasuk di sini: help.quantive.com kini dialihkan (302) ke help center WorkBoard, jadi
    semua artikel Quantive dibaca dari snapshot 2025–2026. Beberapa artikel KPI Profit.co yang sudah
    dihapus juga dibaca dengan cara ini.
  - **[blog vendor]**: blog milik vendor.
  - **[sekunder]**: forum, mirror, atau pihak ketiga.
  - **[inferensi]**: kesimpulan penulis, bukan pernyataan sumber.
  - **belum terverifikasi**: hanya terlihat di cuplikan hasil pencarian, atau halaman aslinya tidak
    bisa dibaca.
- Sebagian help center (Zendesk milik Betterworks, Leapsome, 15Five, Talenta) menolak fetch biasa.
  Artikelnya dibaca lewat Help Center API publik Zendesk (isi artikel sama); yang dikutip adalah URL
  artikel. Help Center Asana, Spider, dan Weekdone dibaca lewat browser yang merender halaman.
- Tautan ditulis sebagai referensi `[id]`. Daftar lengkap URL ada di bagian **Sumber**.

---

## 1. Ringkasan: pola yang dipakai sebagian besar produk

1. **Dua jenis ukuran: KPI kesehatan dan target perubahan.**
   - Perdoo memisahkan "KPI" (tetap sehat, tanpa tanggal akhir) dari OKR (perubahan dalam rentang waktu)
     [pd-types].
   - Cascade memisahkan "Metric" (kesehatan, tanpa target dan tenggat) dari "Measure" (di bawah objective,
     bertarget) [cs-metrics].
   - Tability, WorkBoard, dan Quantive punya modul KPI yang terpisah dari siklus OKR
     [tb-kpis][wb-kpi][qt-kpi-create].
   - Untuk KPI yang hanya dipantau, hampir semuanya memberi pilihan tanpa target: Tability "Track against
     a target" off [tb-kpi-create], WorkBoard "Just tracking" [wb-kpi-create], Spider "Unscored"
     [sp-scoring].
2. **Check-in berisi nilai, tanggal atau periode, dan komentar.** Banyak produk menambah status atau
   confidence.
   - Perdoo: New value, New status, Comment, Date [pd-update].
   - Tability: Date, Progress, Confidence, Analysis [tb-checkin].
   - Quantive: nilai, catatan, confidence, "Date of update" [qt-kr-update].
3. **Agregasi antarperiode diatur per KPI, dengan tiga pilihan yang sama: Jumlah, Rata-rata, Nilai
   terakhir.**
   - Cascade: "Sum of values / Avg of values / Last value" [cs-manual].
   - Quantive: "Last Value | Sum | Average" [qt-kpi-create].
   - Spider: Sum, Average, Last Value (plus Geometric Mean) [sp-basics].
   - WorkBoard: last, total, average [wb-import].
   - Keputusan pemilik (Total/Rata-rata/Terakhir) sama persis dengan pola ini.
4. **Status dihitung dari capaian dibanding capaian yang diharapkan pada tanggal itu.** Garis harapan
   linear atau bertangga, dan pemilik KPI bisa menimpa statusnya.
   - Perdoo [pd-status], Cascade [cs-health], Weekdone [wd-reports], Viva Goals [viva-status],
     Betterworks [bw-goals], WorkBoard [wb-rag-new].
   - Cascade memperingatkan bahwa garis linear membuat KPI yang jarang diperbarui tampak "Behind"
     [cs-behind].
5. **Pengingat muncul sebagai tugas di beranda, ditambah email/Slack/Teams.**
   - Lattice: tugas di Home dan tampilan "Needs update" [lt-needs].
   - WorkBoard: kartu "Updates needed" [wb-home].
   - Quantive: bagian To-do [qt-home].
   - Spider: halaman Home › Update KPIs [sp-update].
   - ClearPoint: "My Updates" dengan tombol Next [cp-myupdates].
   - Cascade: permintaan update di atas Home [cs-request].
6. **Tidak ada kesepakatan soal KPI kosong dalam agregat.** Ada tiga kubu:
   - Dihitung 0: Lattice [lt-calc], "Progress average" di Perdoo [pd-agg], ClearPoint [cp-objeval].
   - Diabaikan: "Value average" di Perdoo [pd-agg], Spider (default) [sp-admin], ClearPoint "Ignore blank
     values" [cp-agg].
   - Ditampilkan tanpa nilai ("Not Tracked"): Cascade [cs-health], Tability [tb-types].
   - Produk yang matang menjadikannya pilihan eksplisit.
7. **Impor spreadsheet.** Polanya: unduh template, unggah, lalu pratinjau yang memberi status per baris
   (buat / perbarui / error) dan laporan error. Produk yang matang juga:
   - mencocokkan berdasarkan kunci alami agar unggah ulang memperbarui data, bukan menduplikasi
     [qt-importer][ls-import][viva-import];
   - mengimpor nilai historis dari kolom tanggal [tb-kpi-values][sp-standard].
8. **Pekerjaan ditautkan di bawah ukuran, tetapi progres dari task hanya dipakai bila ukurannya memang
   output pekerjaan.**
   - Asana: pakai Automatic hanya bila sukses dinilai semata dari progres project/task [as-progress].
   - Perdoo: project utama di Perdoo, task detail di alat project [pd-init].
9. **Halaman detail KPI dengan grafik dan tabel riwayat ada di semua produk**
   [pd-addkpi][qt-kpi-chart][cs-hub][sp-overview][wb-kpi-detail]. Banyak produk juga punya tampilan
   tabel periode × KPI untuk rapat, mirip sheet "KPI Utama" pemilik [tb-kpi-views][cp-series][sp-overview].
10. **Alat OKR yang berdiri sendiri bisa hilang.**
    - Microsoft Viva Goals berhenti dikembangkan 2024-12-05 dan pensiun 2025-12-31 tanpa pengganti, karena
      adopsinya tidak tumbuh [viva-ret][viva-faq].
    - Quantive diakuisisi dan dilebur ke WorkBoard pada 2025 [sekunder; lihat catatan Quantive].
    - Pelajaran untuk Palemo: KPI menempel ke pekerjaan sehari-hari (task, knowledge) dan data bisa
      diekspor.

---

## 2. Per pertanyaan

### 2.1 Hierarki strategi; KPI vs OKR vs health metric

| Produk | Pendekatan |
|---|---|
| Perdoo | **Hierarki:** Ultimate Goal (visi+misi) → Strategic Pillars → KPI / Objective → Key Result → Initiative [pd-types]. Pilar bisa bertingkat, diarsipkan, dan tidak bisa lagi menjadi induk setelah diarsipkan [pd-pillars]. Satu goal punya satu induk [pd-align].<br>**KPI vs OKR:** KPI = "ongoing goals that monitor the health of business-as-usual work". KPI yang perlu membaik → buat OKR yang di-align ke KPI itu [pd-types]. |
| Cascade | **Hierarki:** Plan → Focus Area (tema) → Objective → Measure / Action / Project [cs-elements]. Visi dan misi hanya teks di deskripsi plan [cs-model]. Plan tidak terikat waktu; objective dan turunannya terikat waktu [cs-model].<br>**Metric vs Measure:** Metric = kesehatan, tanpa target dan tenggat. Measure = di bawah objective, bertarget [cs-metrics]. |
| WorkBoard | **Hierarki:** WoBo Strategy (Mission, Vision, Values, Pillars, Outcomes) → objective tahunan → KR kuartalan [wb-strategy].<br>**KPI:** tidak terikat objective atau periode. KR bisa mengambil nilainya dari KPI [wb-kpi][wb-kr-kpi]. |
| Quantive (arsip) | **Hierarki:** Session → Objective → KR → Task [qt-cadence].<br>**KPI:** modul terpisah tanpa sesi [qt-kpi-create]. |
| Tability | **Hierarki:** Plan → sub-plan → Objective → KR → initiative.<br>**KPI:** reusable, "independent of a goal cycle". "Attaching a KPI to a plan does not make it a Key Result" [tb-kpis]. |
| Profit.co | **Hierarki:** Strategy Roadmap → Themes → Initiatives → OKR [pc-roadmap]. KR jenis KPI (Increase, Decrease, Control, Constraint) dibedakan dari KR jenis Initiative [pc-krtypes]. |
| ClearPoint | **Hierarki:** Scorecard → Perspective → Objective → Measure → Initiative → Milestone/Action Item [cp-glossary]. Modul OKR individu terpisah [cp-okr].<br>**Edit vs Update:** "Edit fields" tetap. "Update fields" berlaku per periode [cp-edit-update]. |
| Spider Impact | **Hierarki:** pohon scorecard (perspektif → objective → KPI) dengan istilah yang bisa diganti. Initiative terpisah [sp-overview].<br>**Pantau saja:** KPI "Unscored" [sp-scoring]. |
| Weekdone | **Hierarki:** Company → Department → Team → Personal. Ada KPI kuartalan, OKR kuartalan/tahunan, dan Projects [wd-elements]. |
| Asana | **Hierarki:** company goal → team goal → sub-goal. Goal didukung project, task, atau portfolio [as-progress]. Tidak ada objek KPI; `metric` boleh kosong [as-api-goal]. |
| Lattice, 15Five, Leapsome, Betterworks | Goal company/department/team/individu dengan key result. Tidak ada objek KPI kesehatan [lt-levels][ff-overview][ls-create][bw-goals]. Leapsome menyebut modulnya untuk "development goals, KPIs, SMART goals, and OKRs" [ls-diff]. |
| Mekari Talenta | Goal Individual / Team / Organization / Company dengan KR opsional [tl-create]. Review menyebut goal sebagai "objectives/KPI/OKR" [tl-review]. |

**Rekomendasi untuk Palemo**

- **Sudah sesuai.** Rantai visi → misi → objective tahunan → KPI → task setara dengan Perdoo (Ultimate
  Goal → Pillar → Objective → KPI/KR → Initiative) dan WorkBoard. Misi dipakai sebagai pilar. Mengarsipkan
  misi tanpa menghapusnya, dan melarang objective baru memilih misi terarsip, sama dengan pilar terarsip di
  Perdoo [pd-pillars].
- **Sudah sesuai (keputusan 2).** "KPI hanya dipantau" adalah konsep Metric/KPI kesehatan
  [cs-metrics][tb-kpis][sp-scoring].
  - Data: `kpis.scored boolean not null default true`. KPI dengan `scored=false` tidak punya bobot dan tidak
    ikut capaian maupun risiko objective.
  - Label form: "Dinilai" (switch, default aktif). Tooltip: "Nonaktifkan untuk KPI yang hanya dipantau;
    tidak ikut capaian objective."
  - Label daftar: lencana "Dipantau".
  - Catatan: di Palemo KPI tetap wajib berada di bawah objective. Ini berbeda dari Cascade/Tability, yang
    KPI-nya bisa berdiri sendiri. Lihat 2.8 untuk "Hasil Divisi".
- **Tambah (kecil).** Field "Definisi" (keputusan 3) dipakai seperti kolom "Target (teks)" di Excel.
  - Data: `kpis.definition text` (≤ 2000).
  - Tampil di detail KPI dan sebagai tooltip ikon info di samping nama KPI.
  - Label form: "Cara menghitung".
  - Ini sejalan dengan pemisahan "Edit fields" (tetap) vs "Update fields" (per periode) di ClearPoint
    [cp-edit-update]: definisi, target, dan arah termasuk Edit fields; nilai check-in termasuk Update
    fields.

### 2.2 Check-in

| Produk | Frekuensi | Isi check-in | Agregasi antarperiode | Pengingat dan tempatnya | Periode lalu |
|---|---|---|---|---|---|
| Perdoo | Per goal: mingguan s.d. tahunan; default KPI bulanan. Tanda "Update due" bila periode berjalan belum diperbarui [pd-targets]. | New value, New status (disarankan otomatis), Comment, Date opsional (backdate, tidak boleh tanggal depan) [pd-update]. | Tidak terdokumentasi. Opsi "Reset to 0" agar tiap periode dihitung dari 0 [pd-targets]. | Email beberapa hari sebelum akhir siklus, masa tenggang, laporan ke manajer/tim/eksekutif via email/Slack [pd-reports][pd-reporting]. Home "Action Center" dengan "Update now" (mode massal "Show only goals due an update") [pd-update]. | Penulis atau Superadmin bisa mengubah nilai, status, komentar; tanggal tidak bisa diubah (hapus lalu buat ulang) [pd-update]. |
| Tability | Mingguan (default); diatur per plan [tb-track][tb-defaults]. | Date, Progress, Confidence (hijau/kuning/merah), Analysis [tb-checkin]. | Nilai KPI: bila satu periode punya beberapa nilai, dipakai **yang terakhir** [tb-kpi-values]. | Titik merah di "My focus" [tb-track]; DM Slack (belum terverifikasi, hanya cuplikan); filter "overdue check-ins" (≥ 2 terlewat) [tb-predict]. | Sel lampau di timeline KPI bisa diubah langsung [tb-kpi-values]. |
| Quantive (arsip) | Cadence sesi: mingguan / 2 mingguan / bulanan [qt-cadence]. | Nilai, catatan @mention, confidence, "Date of update" (backdate) [qt-kr-update]. | Per KPI: Last Value / Sum / Average. Contoh 5, 3, 2, 4 → Last 4, Sum 14, Average 3,5 [qt-kpi-chart][qt-kpi-create]. | Email/Slack/Teams/mobile; hanya KR milik sendiri yang belum diperbarui pada cadence ini; KR ≥ 100% dikecualikan [qt-reminders]. Home "To-do" [qt-home]. | Pemilik bisa mengubah/menghapus update sendiri [qt-kr-update]; daftar Updates per KPI dengan hapus [qt-kpi-del]. |
| WorkBoard | KPI: harian / mingguan (default) / bulanan / kuartalan [wb-kpi-create]. | KPI: Date, Value, Narrative; "Add data for new date" untuk tanggal lalu [wb-kpi-update]. KR: nilai, confidence (narasi wajib) [wb-kr-update][wb-conf]. | KR: last / total / average [wb-import]; per interval dan keseluruhan [wb-mit][wb-annual]. Agregasi periode KPI tidak terdokumentasi [wb-kpi-detail]. | Kartu "Updates needed" di My Objectives; "Ping for update"; Slack/Teams [wb-home][wb-kr-update]. | Tanggal lalu bisa diisi dalam rentang aktif KPI [wb-kpi-update]. |
| Profit.co | Per KR, dengan default per departemen [pc-freq]; "Flexible" tanpa jatuh tempo [pc-flex]. | Nilai, plus field review opsional (mis. "Reason for risk") [pc-checkin-review]. | Control KPI: rasio check-in sukses / jarak ke target / rata-rata ÷ rata-rata target / jumlah ÷ jumlah target (Incremental vs Cumulative) [pc-control][pc-sum]. | Email + daftar di beranda (Action Center) [pc-reminders]. Masa tenggang "Buffer (Days)" [pc-buffer]. Status disiplin On-time / Late / Missed / Not Applicable [pc-discipline]. | Riwayat bisa diubah [pc-edit]. Admin bisa membekukan kuartal lalu [pc-freeze]. |
| Cascade | Jadwal "Expected progress" per measure; default bulanan, akhir bulan [cs-expected]. | Quick update (nilai + catatan) atau full update (judul, "Update for" tanggal, template, lampiran) [cs-updates]. | Per metric "Total is": Sum of values / Avg of values / Last value. "Cumulative" memaksa Last value [cs-manual][cs-excel]. | Email + notifikasi in-app sesuai jadwal; tidak ada Slack/Teams [cs-reminders]. "Request updates" dari laporan muncul di atas Home dengan carousel update [cs-request]. | Titik historis manual bisa ditambah/diubah; nilai yang terhubung integrasi tidak bisa [cs-manual][cs-hub]. |
| ClearPoint | Periode pelaporan (disarankan bulanan, bertanggal akhir periode); frekuensi = pilihan periode [cp-periods][cp-freq]. | Field update per periode (status, analisis, nilai seri) [cp-edit-update]. | Calculated series: "Current Period", "Calendar YTD Sum", YTD/QTD rata-rata/jumlah [cp-data][cp-calc]. Opsi "last value" tidak ditemukan. | Email terjadwal dengan filter "Days Since Last Update" [cp-reminders]; Reporting Workflow + "My Updates" [cp-workflow][cp-myupdates]. | Pilih periode di Period Selector; periode bisa dikunci otomatis [cp-periods-guide][cp-periods]. |
| Spider | "Calendar" per KPI [sp-basics]. | Nilai per periode; catatan wajib bila skor turun di bawah ambang (opsional); approval 1–4 tingkat [sp-update][sp-approve]. | Aggregation Type per KPI: Sum / Average / Geometric Mean / Last Value [sp-basics]. | Alert "KPI update reminders" in-app + email; contoh: 15 hari sebelum dan 3 hari setelah akhir periode [sp-alerts]. Home › Update KPIs [sp-update]. | Pilih periode lalu isi; "N/A" mengabaikan periode [sp-update]. |
| Lattice | Weekly / bi-weekly / monthly / quarterly / never [lt-notif]. | Status, nilai (Increment atau Total), komentar [lt-update]. | — (goal satu nilai). | Email, Slack, Teams, + tugas di Home; tampilan "Needs update" [lt-notif][lt-needs]. | Timeline → Edit/Delete [lt-edit]. |
| 15Five | Mengikuti Check-in mingguan / 2 mingguan / bulanan [ff-freq]. | Status objective + nilai KR + komentar, di bagian atas Check-in [ff-checkin]. | — | Email/Slack/SMS; notifikasi lewat tenggat hanya sekali [ff-freq][ff-notif]. | Check-in yang terlambat bisa dikirim s.d. 35 hari [ff-pastdue]. |
| Leapsome | Siklus goal [ls-cycles]. | Nilai per KR, komentar/lampiran, confidence manual [ls-update]. | — | Digest email/Slack/Teams, termasuk goal yang tidak diperbarui 30 hari [ls-notif]. | — |
| Betterworks | Per periode bisnis [bw-goals]. | Nilai + komentar [bw-progress]. | — | Email "Mid-Period Update" sekali per periode; Slack/Teams; kartu "Your Goals" di Home [bw-notif][bw-home]. | Periode bisa dikunci [bw-lock]. |
| Asana | Pengingat mingguan s.d. kuartalan [as-progress]. | Status (On track / At risk / Off track) + teks, nilai lewat "Edit progress settings" [as-progress]. | Tidak berlaku (satu nilai) [as-api-metric]. | Diatur pemilik goal; kanal tidak disebut [as-progress]. | Tidak ditemukan. |
| Talenta | Siklus goal bulanan s.d. tahunan [tl-create]. | Progres, On/Off track, catatan, lampiran; tanggal efektif bisa diwajibkan [tl-update][tl-settings]. | "Manual entry" (akumulasi) vs "Log-based" (menjumlah tiap update) [tl-create]. | Email + push, "Repeat every" N hari ke pemilik atau atasan [tl-reminder]. | Tanggal efektif (backdate) [tl-settings]. |

**Rekomendasi untuk Palemo**

- **Sudah sesuai (keputusan 1).** Frekuensi per KPI dan agregasi Total / Rata-rata / Terakhir sama dengan
  Cascade, Quantive, Spider, dan WorkBoard [cs-manual][qt-kpi-create][sp-basics][wb-import].
- **Tambah: satu check-in per KPI per periode.**
  - Data: `kpi_checkins(id, tenant_id, kpi_id, period_start date, value numeric, note text ≤ 1000,
    created_by, updated_by, created_at, updated_at, version)` dengan `unique(tenant_id, kpi_id,
    period_start)`. `period_start` dinormalisasi oleh server dari frekuensi: awal bulan, awal kuartal, atau
    1 Januari.
  - Mengisi ulang periode yang sama berarti memperbarui (upsert), bukan menambah baris. Contohnya Tability:
    mengimpor tanggal yang sama memperbarui entri [tb-kpi-values]. Satu nilai per periode juga membuat
    retry aman (idempoten).
  - Simpan tanggal periode, bukan tanggal bebas. ClearPoint memberi tanggal periode pada akhir periode
    [cp-periods]. Perdoo dan Tability memakai tanggal bebas [pd-update][tb-checkin], tetapi tabel Jan–Des
    pemilik berbasis periode.
- **Tambah: pilihan "Data kumulatif" tidak dibuat.** Cascade memaksa "Last value" bila data sumber
  kumulatif [cs-manual]. Di Palemo cukup pilih "Terakhir".
- **Tambah: default agregasi berdasarkan satuan.**
  - Default: `%` → Rata-rata; jumlah/kali/Rp → Total. Ini sama dengan catatan di sheet "KPI Utama"
    pemilik.
  - Tooltip di field "Cara menghitung aktual": "Total untuk jumlah (klien, sesi); Rata-rata untuk persen;
    Terakhir untuk nilai posisi (saldo, jumlah divisi)".
  - Alasannya: Spider memperingatkan agar KPI bernilai posisi tidak dijumlahkan antarwaktu (contoh truk
    rusak) [sp-rollup], dan Profit.co memperingatkan agar Sum/Average tidak dipakai untuk target kumulatif
    [pc-blog-annual].
- **Tambah: periode tanpa check-in diabaikan dalam agregasi, bukan dihitung 0.** Ini default Spider
  ("Ignore Periods Without Values For Time Aggregation" aktif) [sp-admin] dan rumus Excel pemilik
  (`SUM`/`AVERAGE` atas sel kosong).
- **Sudah sesuai: tempat pengingat untuk PIC.** Bagian "KPI yang perlu diperbarui" di Pekerjaan saya
  dengan aksi langsung "Tambah check-in" (PLAN §4) setara dengan tugas di Home Lattice [lt-needs], kartu
  "Updates needed" WorkBoard [wb-home], dan To-do Quantive [qt-home].
- **Ubah: aturan "perlu diperbarui" diberi jendela waktu.**
  - Sebuah KPI masuk daftar sejak **7 hari sebelum akhir periode** sampai check-in periode itu terisi.
  - Bila sudah lewat **akhir periode + 7 hari**, KPI ditandai **"Terlambat"**. Ini pola masa tenggang
    Profit.co [pc-buffer] dan Perdoo [pd-reports], serta jadwal pengingat Spider (15 hari sebelum, 3 hari
    sesudah) [sp-alerts].
  - Data: `GET /me/kpi-checkins-due` mengembalikan `{kpi, objective, period_start, due_state:
    "due"|"overdue"}`.
  - KPI "hanya dipantau" tetap masuk daftar. Perdoo dan Tability tetap meminta update untuk KPI kesehatan
    [pd-targets][tb-kpis].
- **Tambah: mode isi beruntun.**
  - Tombol "Isi semua (n)" di bagian "KPI yang perlu diperbarui" membuka dialog `?checkins=due` yang
    menampilkan satu KPI per langkah dengan "Simpan dan lanjut".
  - Polanya sama dengan "Update now" + "Show only goals due an update" di Perdoo [pd-update], tombol Next
    di "My Updates" ClearPoint [cp-myupdates], carousel update Cascade [cs-request], dan Home › Update KPIs
    Spider [sp-update].
  - Penempatan: overlay milik Pekerjaan saya (sesuai PLAN §8.2), tanpa layar baru.
- **Tambah (ditunda): email pengingat.**
  - Semua produk punya email, sebagian Slack/Teams [qt-reminders][lt-notif][cs-reminders]. Palemo v2 belum
    punya kanal email; apakah memang sengaja tidak ada belum terverifikasi.
  - Untuk sekarang, tampilkan jumlah KPI yang perlu diperbarui sebagai lencana di item navigasi
    "Pekerjaan saya".
- **Sudah sesuai: riwayat check-in bisa diubah.** Sheet "Riwayat check-in" dengan ubah/hapus nilai periode
  sama dengan riwayat yang bisa diubah di Profit.co [pc-edit] dan Perdoo [pd-update].
  - **Tambah:** setiap perubahan dicatat di Aktivitas KPI (aktor, sebelum/sesudah).
  - **Tambah (ditunda):** kunci periode untuk tahun yang sudah ditutup ("Allow past/future period
    check-ins" di Profit.co [pc-freeze], Locked Period di ClearPoint [cp-periods]).
  - Check-in untuk periode yang belum mulai ditolak. Perdoo [pd-update] dan Cascade [cs-manual] juga
    menolak tanggal depan.
- **Sudah sesuai: tanpa confidence manual (untuk sekarang).**
  - Perdoo, Tability, Quantive, WorkBoard, dan Leapsome meminta confidence atau status manual
    [pd-update][tb-checkin][qt-confidence][wb-conf][ls-update]. Palemo menghitung risiko otomatis seperti
    Cascade [cs-health] dan Viva [viva-status].
  - Isi check-in cukup "Nilai" dan "Catatan". Placeholder catatan: "Hambatan atau konteks". WorkBoard
    mewajibkan narasi pada confidence [wb-conf], dan Tability menyarankan menjelaskan bila angka dan
    confidence bertentangan [tb-best].

### 2.3 Target, baseline, arah, target antara, status, dan capaian di atas 100%

| Produk | Tanpa target | Baseline dan arah | Target antara | Model status | > 100% |
|---|---|---|---|---|---|
| Perdoo | Tidak terdokumentasi; target wajib di form KPI [pd-update]. | Increase to / Decrease to (nilai awal + target); Stay at or above / below (ambang) [pd-targets]. | Tabel target per minggu/bulan/kuartal; target tahunan dibagi rata, bisa ditimpa [pd-targets][pd-kr]. | On track / Needs attention / Off track / No status. Disarankan otomatis dari nilai vs nilai harapan pada tanggal itu, bisa ditimpa; ambang tidak dipublikasikan [pd-status]. | Progres dibatasi 0–100% [pd-update]; dasbor punya widget "OKRs >100% completion" [pd-dash]. |
| Tability | "Track against a target" off → titik biru netral [tb-kpi-create][tb-kpis]. | From X to Y; Stay Above/Below dengan baseline opsional; "KPI should go up/down" [tb-types][tb-kpi-create]. | Milestones membentuk garis harapan [tb-predict]. | Status KPI: hijau memenuhi / merah tidak / biru tanpa target / abu belum ada nilai [tb-kpis]. | Tidak ditemukan. |
| Quantive (arsip) | KPI tanpa target diperbolehkan [qt-kpi-targets]. | More/Less is better; KR increase/decrease/stay above/below [qt-kpi-create][qt-kr-calc]. | Target KPI bertanggal (titik biru per periode) [qt-kpi-targets]. | Confidence manual; tidak ada model "expected progress" [qt-confidence][qt-method]. | Tidak dibatasi (mis. 125%); opsi "Cap Key Result Progress", disarankan OFF [qt-kr-calc][qt-method]. |
| WorkBoard | KPI "Just tracking" [wb-kpi-create]. | Stay at or above / below / between, More/Less is better; KR increase/decrease/equal/range/not exceed/not below [wb-kpi-create][wb-adv]. | Milestones (tombol tambah mingguan/bulanan) membentuk garis "Expected" [wb-milestones]. | Gap = harapan % − aktual % dengan pita per "RAG Profile" [wb-rag-new]. | Tidak terdokumentasi. |
| Cascade | Metric tanpa target [cs-metrics]; item tanpa awal/target = "Not Tracked" [cs-health]. | Initial (default nilai metric pada tanggal mulai), Reach Target / Stay Within / Maintain Above/Between/Below [cs-measures]. | "Custom targets" (tanggal + nilai) [cs-expected]. | Health = aktual % ÷ harapan %. On Track ≥ 95%, Behind 85–94%, At Risk < 85% [cs-health][cs-measures]. Kurva harapan per frekuensi (bertangga: kuartalan 25% per akhir kuartal) [cs-expected]. | Health per kriteria dibatasi 100% dalam rata-rata objective [cs-health]. |
| Spider | "Unscored" [sp-scoring]. | Goal/Red Flag (arah dari urutan ambang), Goal Only, Stabilize (rentang), Single Goal Number [sp-scoring]. | Ambang adalah seri per periode [sp-basics]. | Warna dari skor 0–10 [sp-admin]. | Skor bisa melewati rentang; tipe custom bisa dibatasi, mis. 15 = 150% ("one runaway result can't distort everything that rolls up") [sp-types-edit]. |
| Weekdone | — | Start → Target; KPI rentang Min/Max [wd-kpis]. | Linear per minggu [wd-kpis]. | Terhadap progres harapan: biru di atas, hijau 66–100%, oranye 33–66%, merah 0–33% [wd-reports]. | KPI terlampaui = biru [wd-kpis]. |
| Viva Goals (pensiun) | — | Reach / Increase / Decrease; Control Stay above/below; Baseline [viva-krtypes]. | Phased targets (belum terverifikasi; halaman dialihkan). | Harapan linear; gap > 25% At Risk, 0–25% Behind, ≤ 0 On Track (ambang bisa diatur) [viva-status]. | Skor penutupan 0–1 [viva-close]. |
| Betterworks | Tidak ditemukan. | Start / Target; start > target untuk menurun; Range floor/ceiling (Classic) [bw-progress][bw-classic]. | — | Otomatis dari porsi waktu berjalan; ambang diatur Super Admin; selalu hijau pada 5% awal [bw-goals]. | — |
| Profit.co | — | At Least / At Most / In Between, baseline [pc-control][pc-baseline]. | "Modify Plan": nilai rencana per tanggal check-in, bisa diedit [pc-plan]. | Confidence rollup atau Progress Velocity (aktual ÷ rencana) [pc-status]. | Switch "Check-in > 100%" + "Cap Progress At" per tipe KR [pc-100]. |
| ClearPoint | Evaluasi manual "bila tidak ada target atau baseline yang jelas" [cp-eval]. | Operator pembanding per seri [cp-eval]. | Seri Target per periode [cp-data]. | Kriteria per status dibaca berurutan; "No Information" untuk nilai kosong [cp-eval]. | Tidak ditemukan. |
| Asana, Lattice, 15Five | Asana: `metric` boleh kosong [as-api-goal]. | Initial / target (Asana) [as-api-goal]. | — | **Manual** (Asana, Lattice, 15Five) [as-progress][lt-status][ff-checkin]. | — |
| Talenta | — | "Higher is better" / "Lower is better"; opsi "No baseline" [tl-create]. | — | On/Off track manual [tl-update]. | Tidak terdokumentasi. |

**Rekomendasi untuk Palemo**

- **Sudah sesuai (keputusan 2 dan 3): target opsional dan baseline opsional.**
  - Data: `kpis.target numeric null`, `kpis.baseline numeric null`.
  - KPI tanpa target mendapat status baru **"Dipantau"**, bukan "Belum diukur". Tability membedakan biru
    (tanpa target) dari abu (belum ada nilai) [tb-kpis], dan Excel pemilik membedakan "Pantau tren" dari
    "Belum diisi".
  - **Ubah:** enum risiko ditambah `monitoring`. Label UI: "Dipantau". Filter Risiko di Divisi › Objective
    dan Divisi › KPI mendapat opsi ini.
  - KPI bertarget tetapi `scored=false` juga berstatus `monitoring` untuk keperluan agregat, tetapi kartunya
    tetap menampilkan "Tercapai/Belum tercapai" terhadap targetnya (perilaku "Hasil Divisi" di Excel). Ini
    usulan [inferensi], bukan pola produk.
- **Sudah sesuai: dua arah.** "Lebih tinggi lebih baik" dan "lebih rendah lebih baik" sama dengan Min/Maks
  di Excel, Talenta [tl-create], dan More/Less is better di Quantive/WorkBoard.
  - **Tambah (ditunda):** tipe ambang "Jaga di atas" / "Jaga di bawah", yang dimiliki Perdoo, Tability,
    WorkBoard, dan Cascade [pd-targets][tb-types][wb-kpi-create][cs-measures]. Tidak diperlukan oleh Excel
    sekarang.
- **Ubah: rumus capaian per KPI ditulis eksplisit dan ditampilkan di tooltip.**
  - Dengan baseline: (aktual − baseline) / (target − baseline) untuk naik, dan (baseline − aktual) /
    (baseline − target) untuk turun. Rumus ini sama di Quantive [qt-kr-calc], Cascade [cs-measures], dan
    Profit.co [pc-distance].
  - Tanpa baseline:
    - naik: aktual / target;
    - turun: 100% bila aktual ≤ target, selain itu target / aktual. Ini [inferensi]; produk yang dikaji
      mewajibkan nilai awal untuk KR menurun [as-api-goal][ls-decreasing], kecuali Talenta "No baseline"
      yang rumusnya tidak dipublikasikan [tl-create].
  - Tooltip, contoh: "Capaian = (aktual − baseline) ÷ (target − baseline)".
- **Ubah (penting): nilai harapan mengikuti agregasi dan frekuensi, bukan selalu porsi tahun berjalan.**
  - **Total:** nilai harapan = target × (jumlah periode yang sudah selesai ÷ jumlah periode setahun), naik
    bertangga per periode. Cascade memakai kurva bertangga per frekuensi (kuartalan = 25% di tiap akhir
    kuartal) [cs-expected] dan memperingatkan bahwa garis linear membuat goal yang jarang diperbarui tampak
    "Behind" [cs-behind]. Contoh: KPI kuartalan bernilai 0 pada bulan ke-2 tidak boleh berstatus
    "Terlambat".
  - **Rata-rata dan Terakhir:** bandingkan nilai agregat langsung dengan target, tanpa porsi waktu. Ini
    perilaku "Stay at or above" Perdoo [pd-targets] dan metode rata-rata ÷ rata-rata target Profit.co
    [pc-control]. Contoh: "Follow-up tepat waktu" rata-rata 85% terhadap target 80% = Tercapai di bulan apa
    pun.
  - **Tahunan:** sebelum akhir tahun, statusnya `on_track` bila belum ada nilai dan belum jatuh tempo.
    Tidak boleh `late`.
  - Ambang `on_track` / `at_risk` / `late` yang sudah ada dipertahankan, dan nilainya ditulis di tooltip
    status, misalnya "Sesuai rencana: capaian ≥ 90% dari harapan". Weekdone [wd-reports] dan Cascade
    [cs-health] mempublikasikan ambangnya; Perdoo tidak [pd-status].
- **Tambah (ditunda): target per periode.** Perdoo, Quantive, WorkBoard, Cascade, Spider, dan Profit.co
  punya target antara [pd-targets][qt-kpi-targets][wb-milestones][cs-expected][sp-basics][pc-plan]. Excel
  pemilik hanya punya satu target tahunan dan "target bisa disesuaikan tiap kuartal", jadi pembagian rata
  per periode sudah cukup sekarang.
  - Data kelak: `kpi_period_targets(kpi_id, period_start, target)`. Bila kosong, target dibagi rata (pola
    Perdoo [pd-targets]).
- **Sudah sesuai: batas 120% di agregat, capaian asli di KPI.**
  - Ini pola Spider (batas skor per tipe agar satu nilai ekstrem tidak mendistorsi agregat)
    [sp-types-edit] dan "Cap Progress At" di Profit.co [pc-100].
  - Perdoo [pd-update] dan Cascade [cs-health] membatasi di 100%. Quantive tidak membatasi dan
    menyarankan tanpa batas [qt-method].
  - Tooltip angka agregat: "Capaian tiap KPI dihitung paling tinggi 120%".

### 2.4 Bobot dan KPI kosong dalam progres induk

| Produk | Rumus induk | KPI kosong / belum diperbarui |
|---|---|---|
| Perdoo | "Progress average" (default objective), "Value average", atau "Sum values". Bobot 0×–6× [pd-agg]. | **Progress average: dihitung 0%**, contoh (50 + 100 + 0) / 3 = 50%. **Value average: hanya anak yang punya update**: "No update means the value is unknown, not zero" [pd-agg]. |
| Lattice | Rata-rata KR setara atau berbobot [lt-calc]. | **0**: "If one is at 100% and the others are at 0%, the objective shows 33%" [lt-calc]. |
| Leapsome | Rata-rata setara, berbobot bila semua KR diberi bobot [ls-calc]. | 0 menurut rumus (current = start) [ls-calc] [inferensi]. |
| 15Five | Bobot KR wajib total tepat 100% [ff-weights]. | Tidak terdokumentasi. |
| Betterworks (Classic) | "Average of all key results" atau "Use only key results with the same metric" [bw-classic]. | Dihitung dari nilai awal (0%) [inferensi]. Sel progres kosong saat unggah = 0 [bw-upload-classic]. |
| ClearPoint | Skor status × bobot (mis. hijau 3, kuning 2, merah 1, **No Information 0**). "If the weights do not add to 100, any remaining percentage will be factored into the score as zero" [cp-objeval]. | Pada agregasi seri, pilihan eksplisit: "**Ignore blank values**" atau "**Treat blank values as zeros**" [cp-agg]. |
| Spider | Rata-rata tertimbang skor anak per tingkat; bobot relatif yang dinormalisasi [sp-scores][sp-weight]. | Default: "**Ignore Gray Scorecard Items For Tree Rollup**" (induk tetap dinilai bila ≥ 1 anak punya skor) [sp-admin]. "N/A" mengabaikan KPI dari rollup [sp-update]. |
| Cascade | Rata-rata health kriteria (dibatasi 100%), mode bobot: rata, per jenis, custom on/off, custom angka; total tidak dipaksa 100% [cs-weights]. | Item tanpa awal/target = "Not Tracked", tanpa health [cs-health]. Bila tak ada kriteria berbobot: bar buram dan "Tracking or weighting have not been defined" [cs-weights]. |
| Tability | Rata-rata penyelesaian KR [tb-predict]. | KR non-measurable, tanpa target, atau Stay tanpa baseline **dikecualikan** [tb-types]. |
| WorkBoard | Rata-rata KR; bobot opsional (aktif lewat CSM) yang selalu total 100% [wb-weights]. | Checkbox "**Exclude from objective progress calculation**" per KR [wb-exclude]. |
| Quantive (arsip) | Rata-rata sederhana, tanpa bobot [qt-method]. | Contoh menyertakan KR 0% [qt-agg]. |
| Profit.co | Σ(KR% × bobot)/100; dialog "Total weight is lesser than 100%" [pc-weights]. | Projection: sub-KR tanpa check-in "typically count as zero or baseline" [pc-projection]. |
| Asana | Rata-rata sub-goal %; jumlah untuk angka; bobot custom total 100% [as-progress][as-weighted]. | `contribution_weight` default 0; harus > 0 agar dihitung [as-api-rel]. Sub-goal tanpa data: tidak terdokumentasi. |
| Excel pemilik | "% Tercapai (dari yang bertarget)" = Tercapai ÷ (Tercapai + Belum tercapai). "Pantau tren" dan "Belum diisi" **tidak masuk penyebut** (sheet Ringkasan). | |

**Rekomendasi untuk Palemo**

- **Ubah (penting): capaian objective hanya dari KPI yang dinilai dan sudah diukur, ditambah cakupan.**
  - Rumus: capaian objective = Σ(bobotᵢ × min(capaianᵢ, 120)) ÷ Σ bobotᵢ, untuk KPI dengan `scored=true`
    yang sudah punya nilai. Bobot dinormalisasi ulang atas KPI yang terukur.
  - Dasarnya: "Value average" Perdoo ("unknown, not zero") [pd-agg], default Spider [sp-admin], pilihan
    "Ignore blank values" ClearPoint [cp-agg], dan rumus Excel pemilik sendiri.
  - Dengan rumus ini, objective yang punya satu KPI tercapai dan satu KPI kosong menampilkan 100%, bukan
    50%, plus keterangan cakupan.
  - Agar nilai kosong tidak tersembunyi (risiko di 2.9 bagian 4), tampilkan cakupan di samping capaian:
    "Diukur 1 dari 2 KPI (bobot 50%)". Data: `objective.measured_weight` dan `objective.measured_count`
    dari API.
  - Bila tidak ada KPI terukur, capaian = "—" dan risiko = `not_measured` ("Belum diukur"). Polanya sama
    dengan "No success criteria are contributing progress" [cs-maintain] dan bar buram Cascade
    [cs-weights].
- **Ubah: KPI yang terlambat diisi tetap memengaruhi risiko.**
  - Rumus capaian tidak memasukkan KPI kosong sebagai 0. Sebagai gantinya, risiko objective menjadi
    `at_risk` bila ada KPI dinilai yang check-in-nya "Terlambat" (2.2). Ringkasan divisi menampilkan jumlah
    "KPI belum diperbarui".
  - Tability [tb-map] dan Perdoo [pd-health] juga memperlakukan update yang hilang sebagai sinyal tersendiri
    ("A grey-heavy bar usually means check-ins are missing"), bukan sebagai nilai 0.
  - Ini [inferensi]; produk yang dikaji tidak mengunci aturan ini.
- **Sudah sesuai: bobot per objective total 100%, hanya untuk KPI dinilai.**
  - Ini pola 15Five [ff-weights], Profit.co [pc-weights], dan Asana [as-weighted].
  - KPI "hanya dipantau" tidak punya field bobot. Field disembunyikan bila "Dinilai" nonaktif.
  - Validasi form meniru 15Five: "Sisa 20%" / "Lebih 10%" dengan tombol "Bagi rata" [ff-weights].
- **Ubah (konsisten): misi, ringkasan, dan dasbor memakai rumus yang sama.** Rata-rata capaian objective
  yang terukur, dibatasi per KPI.
  - Jangan mengambil rata-rata dari rata-rata tanpa bobot. Spider memperingatkan "taking averages of
    averages" [sp-rollup].
  - Pada level misi, bobot objective dianggap sama. Ini [inferensi]; Palemo tidak punya bobot objective.

### 2.5 Impor dari spreadsheet

| Produk | Template dan pemetaan | Pratinjau dan validasi | Buat vs perbarui | Nilai historis | Sinkronisasi |
|---|---|---|---|---|---|
| Quantive (arsip) | Unduh "Template" atau "Export" lengkap; sheet **Instructions**; satu baris satu objek; induk sebelum anak [qt-importer]. | Tiap baris diberi label create/update/delete dan "Validation Error"/"Ready to Process"; hasil Complete/Processing Error; "Copy Errors to Clipboard" [qt-importer]. | **Upsert:** System ID, atau kunci alami (KPI: nama; KR: objective + nama + owner) [qt-importer]. | Tidak terdokumentasi. | Google Sheets, Excel Online, CSV; jadwal jam s.d. bulanan [qt-sheets]. |
| Tability | Importer AI tanpa template tetap; legacy: satu sheet satu plan [tb-ai-import][tb-bulk]. | Filter All / Needs fixing / Needs attention / Excluded; **atomik** (gagal satu, tidak ada yang dibuat); orang dicocokkan dengan email lalu nama, tidak pernah membuat user [tb-ai-import]. | Plan/KPI yang ada **tidak pernah ditimpa** (hanya buat) [tb-ai-import]. | CSV KPI: baris 1 = nama + tanggal; baris `Target`/`Value`; **impor ulang tanggal yang sama memperbarui** [tb-kpi-values]. | Google Sheets tiap dua hari, membuat check-in atas nama pemilik [tb-gsheet]. |
| Perdoo | Template CSV; < 5 MB, < 10.000 baris [pd-import]. | 5 error pertama + CSV error; pemetaan user ke user ada / user cadangan / placeholder [pd-import]. | Tidak terdokumentasi. | **Riwayat tidak diimpor** [pd-import]; add-on Google Sheets punya "Progress History import" [pd-gsheets]. | Add-on Google Sheets dua arah [pd-gsheets]. |
| Betterworks | CSV template; milestone di bawah baris goal-nya [bw-upload]. | Status "Completed with Errors" (baris valid masuk), CSV laporan error, "Re-process File", "Revert Import" [bw-upload]. | Tidak ditemukan. | Tidak ditemukan. | Google Sheets / Excel 365 per sel, tiap jam [bw-gsheets]. |
| Lattice | CSV ≤ 500 goal [lt-import]. | **All-or-nothing**; relasi induk–anak tidak dibuat lewat unggah [lt-import]. | Perbarui lewat ekspor + kolom baru, diunggah Customer Care [lt-bulkupd]. | Unggah goal yang sudah berakhir (artikel terpisah, tidak dibaca penuh). | — |
| 15Five | CSV UTF-8 dengan kolom `key_result_N_*` [ff-import]. | Error per baris, Publish nonaktif sampai beres; "Revert import" [ff-import]. | Hanya buat [ff-import2]. | — | — |
| Leapsome | Spreadsheet contoh, satu baris goal + KR (≤ 12) [ls-import]. | "If you change any formatting, none of your data will upload" [ls-import]. | **Upsert:** nama goal + owner + siklus [ls-import]. | — | API publik [ls-import]. |
| Viva Goals (pensiun) | .xlsx dengan sheet Read Me; ≤ 1.000 baris [viva-import]. | Pratinjau lalu "My Imports" dengan kolom alasan [viva-import]. | **Unggah ulang memperbarui** (Title + Owner + Type/Team + Period) [viva-import]. | — | Excel Online tiap jam [viva-excel]. |
| Cascade | Template .xlsx Users lalu Plans; "Contributes to Objective" [cs-bulk]. | Error per baris bernama (mis. "Measure Initial type must be a number"); perbaiki lalu unggah ulang [cs-bulk]. | Hanya buat [cs-bulk]. | Sinkron metric Excel horizontal/vertikal, tanggal dalam satu baris/kolom [cs-excel]. | OneDrive/SharePoint tiap 24 jam [cs-excel]. |
| Spider | "Simple Import" format tetap, tanggal di header atau kolom; satu worksheet per kalender [sp-simple]. | Wizard 9 langkah; validasi per baris tidak terdokumentasi [sp-standard]. | Ekspor "KPI Value Import File" lalu impor ulang untuk memperbarui [sp-export]. | **Ya**, "dates are in a header row" [sp-standard]. | Google Sheets, Microsoft 365, database; terjadwal [sp-imports]. |
| ClearPoint | Data Loader desktop; pemetaan kolom → elemen/field [cp-loader]. | "Preview changes" menandai data baru (kuning) per periode [cp-loader]. | Opsi "Enable updates only" vs "Enable creation … and edits" [cp-loader]. | Ya (semua periode yang dipetakan) [cp-loader]. | Terjadwal / saat file berubah [cp-loader]. |
| Profit.co | Impor CSV: pemetaan otomatis [pc-import-goals]. | Empat pemeriksaan: Mandatory Values, Data Format, Duplicates, Reference Data; Start Import terkunci sampai lulus [pc-import-goals]. | Tidak terdokumentasi. | Impor rencana per KR dengan AI, satu KR sekali [pc-blog-import]. | Google Spreadsheet per sel [pc-gsheet]. |
| WorkBoard | Template Excel dengan kode angka, dikirim ke Support (tanpa impor di aplikasi) [wb-import]. | — | — | Tidak terdokumentasi. | KPI dari Excel/Sheets mengikuti cadence [wb-kpi-source]. |
| Talenta | Template "Bulk create goal" berkode (1 = Increase KPI, 2 = Decrease…) [tl-upload]. | Tidak terdokumentasi. | Template "Bulk edit goal" terpisah [tl-bulk]. | — | — |
| Weekdone | **Impor OKR tidak didukung** [wd-import]. | — | — | — | Google Sheets per sel tiap jam; rusak bila file/sel dipindah [wd-gsheets]. |

**Rekomendasi untuk Palemo**

- **Sudah sesuai (keputusan 4):** alur unggah → pratinjau dengan error per baris → konfirmasi → membuka
  Divisi › Objective tahun itu (`/division/import`, PLAN §4).
- **Tambah: label aksi per baris di pratinjau.**
  - Label: "Baru", "Diperbarui", "Tidak berubah", "Error". Filter di atas tabel: "Semua / Perlu
    diperbaiki / Baru / Diperbarui". Ini pola Quantive [qt-importer] dan Tability [tb-ai-import].
  - Kunci pencocokan:
    - misi: divisi + nomor misi;
    - objective: divisi + tahun + judul (case-insensitive);
    - KPI: objective + nama KPI.
  - Leapsome [ls-import], Viva [viva-import], dan Quantive [qt-importer] juga memakai kunci alami.
  - Unggah ulang file yang sama tidak menduplikasi. Ini juga syarat idempotensi di `AGENTS.md`.
- **Tambah: konfirmasi atomik.** Semua baris masuk dalam satu transaksi, atau tidak ada yang masuk. Ini
  pola Tability [tb-ai-import] dan Lattice [lt-import].
  - Tombol "Impor" nonaktif selama masih ada baris "Error", seperti 15Five [ff-import] dan Profit.co
    [pc-import-goals].
  - Pesan error per baris memakai bahasa field, contoh: "Baris 7 · Target: bukan angka".
- **Tambah: PIC dicocokkan dengan email, lalu nama unik. Impor tidak pernah membuat user**
  [tb-ai-import]. PIC yang tidak cocok menjadi kosong, dengan peringatan "PIC tidak ditemukan" (bukan
  error).
- **Tambah: normalisasi persen.** Untuk satuan `%`, nilai sel Excel 0,8 dinormalisasi menjadi 80. Perdoo
  memperingatkan masalah sel berformat persen (1% → 0,01) [pd-gsheets]. Tampilkan hasil normalisasi di
  pratinjau.
- **Tambah: template unduhan dengan sheet "Petunjuk"**, seperti sheet Instructions Quantive
  [qt-importer] dan Read Me Viva [viva-import]. Kolomnya sama dengan "KPI Detail" pemilik: No, Objective,
  KPI, Key Activities, Cara menghitung, Target, Arah (Min/Maks), Baseline, PIC (email), Frekuensi, Satuan,
  Agregasi, Dinilai (Ya/Tidak), Bobot.
- **Tambah: impor nilai bulanan dari sheet "KPI Utama" (kolom Jan–Des) sebagai check-in.**
  - Tanggal ada di header, seperti "dates are in a header row" di Spider [sp-standard] dan CSV KPI di
    Tability [tb-kpi-values].
  - Sel kosong dilewati. Periode yang sudah punya check-in ditandai "Diperbarui".
  - Ini perluasan keputusan 4 (bukan pertentangan). Excel pemilik memang berisi tracking bulanan, dan
    EXECUTION mencatat sheet itu belum diimpor.
- **Tambah (ditunda): ekspor ke format template yang sama (round-trip).** Spider memakai pola "Send To" →
  "KPI Value Import File" [sp-export], dan Viva Goals menyediakan ekspor Excel/CSV/JSON menjelang pensiun
  [viva-ret][viva-mc-export].
- **Tambah (ditunda): sinkronisasi Google Sheets/Excel.** Banyak produk menyediakannya, tetapi semuanya
  rapuh terhadap sel yang dipindah [wd-gsheets][cs-excel][bw-gsheets]. Tunda sampai ada kebutuhan.

### 2.6 Menautkan pekerjaan, dokumen, dan progres otomatis

| Produk | Pendekatan |
|---|---|
| Perdoo | **Initiative:** di bawah KR, objective, atau KPI, dengan "Source URL" (tanpa unggah file) [pd-init].<br>**Saran:** "Add the main projects in Perdoo and manage the detailed tasks in your project management tool" [pd-init].<br>**Progres:** "Progress driver" Manual / Integration / Aligned Goals [pd-drivers]. |
| Asana | **Progres:** dari sub-goal, project (task atau milestone selesai), atau task [as-progress].<br>**Saran:** Automatic hanya bila sukses dinilai semata dari progres pekerjaan; Manual untuk data eksternal [as-progress]. |
| WorkBoard | **Progres:** Workstream KR, % action yang selesai dalam rentang, berbobot Easy 1× / Medium 2× / Huge 3× [wb-workstream]. |
| Cascade | **Progres:** Action dilacak manual, milestone, atau checklist berbobot sama [cs-expected].<br>**Dokumen:** lampiran pada update (.pdf / .docx / .xlsx, ≤ 20 MB) [cs-updates]. |
| Spider | **Tautan:** "Related items" (initiative, file).<br>**Analisis dampak:** dampak initiative ke KPI dari tren sebelum/sesudah [sp-impact]. |
| Weekdone | **Progres:** progres Project **tidak** dihitung ke objective/KR [wd-projects]. |
| Profit.co | **Progres:** KR "Task Tracked" / "Project Tracked" [pc-krtypes].<br>**Pelaporan:** KPI dan initiative dilaporkan terpisah dalam kuadran [pc-krtypes]. |
| ClearPoint | **Tautan:** induk/anak lintas scorecard [cp-link].<br>**Initiative:** "long-term, strategic initiatives, rather than day-to-day projects" [cp-proj]. |
| Talenta | **Dokumen:** lampiran bukti per update, bisa diwajibkan [tl-settings]. |
| Lattice, 15Five | **Progres:** integrasi Salesforce/Jira [ff-overview].<br>**Pekerjaan pendek:** 15Five memakai "Priorities" mingguan yang ditautkan ke objective [ff-priorities]. |

**Rekomendasi untuk Palemo**

- **Sudah sesuai: KPI → task.** Key Activities di Excel sudah diimpor sebagai task. Opsi "aktual dari task"
  sesuai pola Asana/WorkBoard [as-progress][wb-workstream].
  - **Tambah (copy):** tooltip opsi "Dari task": "Pakai bila KPI = jumlah/porsi task selesai".
  - Default tetap "Dari check-in". Ini mengikuti saran Asana [as-progress] dan Weekdone, yang tidak
    menghitung progres project ke KR [wd-projects].
- **Sudah sesuai: tautan knowledge ke objective/KPI/project/task.** Ini kelebihan Palemo: produk lain hanya
  punya lampiran atau URL [pd-init][cs-updates][sp-overview].
  - **Tambah:** di detail KPI, bagian "Standar" (sama dengan detail task) menampilkan SOP yang ditautkan.
- **Tambah (ditunda): bukti pada check-in.** Bukti berupa tautan knowledge atau URL di catatan check-in.
  Talenta [tl-settings] dan Cascade [cs-updates] mendukung lampiran. Tidak wajib untuk sekarang.

### 2.7 Navigasi dan IA

| Produk | Beranda per role | Riwayat KPI | Tampilan | Mencegah jalan buntu |
|---|---|---|---|---|
| WorkBoard | My Objectives, berurutan: Action Cards ("Updates needed / Results worth celebrating / Results at risk"), KR saya, Objective saya atau "Objectives I Contribute To", feed, laporan langsung (manajer), tim [wb-home]. | Halaman detail KPI dengan pengalih cadence [wb-kpi-detail]. | Heatmap, alignment, timeline, scorecard [wb-home]. | Bagian kosong → "No OKRs"; pengguna tanpa objective melihat yang dikontribusikan [wb-home]. |
| Quantive (arsip) | Home: To-do (KR belum diperbarui, check-in tim), My OKRs, My teams' OKRs, Progress [qt-home][qt-myokrs]. | Grafik KPI, tabel per interval [qt-kpi-chart][qt-kpi-int]. | Grid KPI per tag, alignment tree [qt-kpi2]. | Artikel "Why can't I see my OKRs?" [qt-home]. |
| Lattice | Tugas di Home untuk goal basi; Explore preset "Your goals / Direct reports / Department / Company" [lt-needs][lt-explore]. | Timeline di Goal Details [lt-explore]. | List, Cascade, Tree [lt-explore]. | — |
| Perdoo | Home Action Center ("Share your progress", "Update now"), tab Direct reports dan Tasks [pd-reports]. | "Progress over time" di halaman goal [pd-addkpi]. | Map, Cascade, Strategy Map, Board KPI [pd-kpis]. | Health Score program (mis. pilar tanpa KPI) [pd-health]. |
| Tability | "My focus" dengan titik merah [tb-track]. | Klik nama KPI → panel KPI [tb-kpi-views]. | KPI Views (scorecard Day/Week/Month untuk rapat), Strategy Map [tb-kpi-views][tb-map]. | Bar abu = check-in hilang [tb-map]. |
| Spider | Home: KPI yang dimiliki/diperbarui, Update KPIs, My KPIs dengan filter jumlah warna, Approve KPIs [sp-home]. | Scorecard overview: grafik, tabel aktual + ambang, catatan per periode [sp-overview]. | Pohon scorecard, strategy map [sp-overview]. | Ikon merah bila ada KPI buruk di bawahnya; Insights "KPI merah tanpa initiative" [sp-overview]. |
| ClearPoint | Updater: Measure Report terfilter Owner = saya sebagai home, bisa dipaksa [cp-easy]. | Tabel seri × periode [cp-series]. | Scorecard, Link Explorer [cp-link]. | Masuk ke periode terakhir yang lengkap [cp-glossary]. |
| Cascade | Home: "My upcoming goals" + permintaan update [cs-request]. | Goal Hub: Progress Tracking, Activity, Updates [cs-hub]. | Alignment Map, laporan widget [cs-align]. | — |
| Profit.co | Action Center + KPI Summary (Corporate / Department / Employee) [pc-kpisummary]. | Bowler chart per periode [pc-control]. | Cockpit [pc-fulfil]. | Jumlah status bisa diklik → daftar terfilter [pc-fulfil]. |
| Viva Goals | Explorer preset: "Not updated in the last seven days", "At risk/behind", "Unaligned" [viva-explorer]. | — | — | — |
| Asana, 15Five, Betterworks, Leapsome | Tab My goals / Team / Company [as-view]; All Objectives Nested / Flat / Chart [ff-allobj]; kartu Home "Your Goals" [bw-home]; Home approvals [ls-analytics]. | Grafik progres goal [as-progress]. | Strategy map [as-map]. | Empty state yang menjelaskan (Betterworks) [bw-goals]. |

**Rekomendasi untuk Palemo**

- **Sudah sesuai: beranda per role.** Pemetaannya:
  - Pekerjaan saya (staff) dengan "KPI yang perlu diperbarui" ≈ Action Cards WorkBoard [wb-home] dan
    To-do Quantive [qt-home].
  - Divisi saya (supervisor) dan Ringkasan (manager) ≈ tampilan tim/departemen.
- **Ubah/Tambah: halaman Detail KPI `/kpis/$kpiId`.** Semua produk punya halaman tersendiri untuk satu
  ukuran: grafik, tabel periode, dan aktivitas [pd-addkpi][qt-kpi-chart][cs-hub][sp-overview][wb-kpi-detail].
  PLAN §4 sekarang hanya menyediakan sheet `?kpi=&checkins` di detail objective.
  - Usul baris §4:
    - Role: Supervisor, Staff, Manager, Admin (lewat link).
    - Isi (satu tujuan): satu KPI dengan
      - fakta: objective, misi, PIC, satuan, arah, target, baseline, frekuensi, agregasi, dinilai/dipantau,
        bobot;
      - "Cara menghitung";
      - tabel periode (Jan–Des / Q1–Q4 / tahun) dengan nilai, catatan, dan pengisi;
      - grafik nilai terhadap target;
      - aksi utama "Tambah check-in" (dialog `?checkin=new`);
      - task KPI;
      - "Standar" (knowledge);
      - Aktivitas.
    - Breadcrumb: area › divisi › objective.
    - Journey: J-V4, J-S1.
  - Link ke halaman ini dari: nama KPI di detail objective, Divisi › KPI, "KPI yang perlu diperbarui", dan
    daftar "perlu perhatian" di Ringkasan divisi.
  - Sheet riwayat di detail objective boleh tetap ada sebagai jalan pintas, atau diganti link "Riwayat" ke
    halaman ini. Pilihan kedua lebih sederhana dan sesuai [UX: Modal berisi satu tugas pendek](../../docs/design/navigation.md#modal-berisi-satu-tugas-pendek): overlay tidak berisi link ke halaman lain.
  - Halaman ini juga menjadi tab di Halaman terbuka (dedup per `kpiId`).
- **Tambah: tampilan "Per bulan" di Divisi › KPI.**
  - Parameter `view=periods`: baris = KPI, kolom = Jan–Des (atau Q1–Q4), lalu "Hasil" dan "Status".
  - Ini sama dengan sheet "KPI Utama" pemilik dan pola KPI Views Tability [tb-kpi-views], tabel seri
    ClearPoint [cp-series], dan Series Status heat map [cp-series-status].
  - Kolom nama KPI tetap terlihat saat digulir horizontal, seperti di Tability [tb-kpi-views].
  - Sel kosong pada periode yang sudah lewat ditandai "Terlambat". Klik sel membuka dialog check-in
    periode itu, bila diizinkan.
  - Label pengalih: "Daftar" / "Per periode".
- **Tambah: filter "Perlu check-in" di Divisi › KPI dan jumlahnya di Ringkasan divisi.** Polanya mengikuti
  "Needs update" di Lattice [lt-needs], "Not updated in the last seven days" di Viva [viva-explorer], dan
  jumlah status yang bisa diklik di Profit.co [pc-fulfil]. Jumlah ini adalah link ke daftar terfilter,
  sesuai aturan F-r4-008.
- **Sudah sesuai: daftar dikelompokkan per misi tanpa peta strategi.** Untuk satu divisi dengan 3 misi
  dan sekitar 15 KPI, daftar berkelompok sudah cukup. Peta/pohon (Perdoo, Asana, Cascade)
  [pd-kpis][as-map][cs-align] bernilai bila ada alignment lintas divisi, yang ditunda.
- **Tambah (copy): empty state yang menunjukkan langkah berikutnya.**
  - Contoh:
    - objective tanpa KPI: "Belum ada KPI" + "Tambah KPI";
    - KPI tanpa check-in: "Belum ada check-in" + "Tambah check-in";
    - PIC tanpa KPI jatuh tempo: bagian disembunyikan, bukan kosong.
  - Polanya sama dengan WorkBoard [wb-home] dan Betterworks [bw-goals], dan sesuai aturan proses 7 (uji
    journey dari beranda).

### 2.8 Pemantauan lintas tim

| Produk | Pendekatan |
|---|---|
| Spider | **Linked Items:** memakai ulang KPI organisasi lain secara langsung (nama boleh berbeda, catatan tidak dibagi) [sp-linked].<br>**Template Rollup:** menjumlah/merata-rata KPI organisasi anak langsung dari daun, tidak "average of averages" [sp-rollup]. |
| Tability | Satu KPI bisa ditempel ke banyak plan sebagai kartu; izin plan dan KPI terpisah [tb-kpi-plans]. Relasi "Contributes to" hanya memengaruhi nilai bila memakai "Rollup dependencies" [tb-rel]. |
| WorkBoard | "KPIs I Monitor" (ikon mata, mengikuti KPI apa pun) [wb-monitor]. Cascade top-down dan roll-up bottom-up dari tim mana pun [wb-cascade][wb-rollup]. |
| Perdoo | Goal bisa di-align ke KPI tim lain [pd-align]. "Shared goals" muncul dan dihitung di tiap tim [pd-shared]. KPI regional dijumlah lewat Aligned Goals [pd-drivers]. |
| Cascade | "Contributing objectives" lintas plan dihitung hanya bila induk memakai bobot "by objectives" [cs-contrib][cs-weights]. Metric tree Sum/Average [cs-tree]. |
| Profit.co | Agregasi KPI sum/average dari OKR kontributor; "Contributing / Non-contributing" [pc-kpi-agg][pc-nonc]. |
| ClearPoint | Aggregate Series lintas scorecard [cp-agg]. Reference Series (Enterprise) [cp-ref]. |
| Leapsome | Saran vendor: lihat level team dan company terpisah; progres team tidak langsung memengaruhi company [ls-blueprint]. |

**Rekomendasi untuk Palemo**

- **Tambah (ditunda, sesuai keputusan pemilik): "KPI dipantau dari divisi lain" sebagai referensi, bukan
  salinan.**
  - Ini pola Spider Linked Items [sp-linked], Tability KPI di banyak plan [tb-kpi-plans], dan WorkBoard
    "Monitor" [wb-monitor].
  - Data kelak: `kpi_watches(division_id, kpi_id)`. Nilainya selalu milik KPI asal dan tidak ikut capaian
    divisi pemantau.
- **Sementara (keputusan terbuka untuk pemilik).** 5 "Hasil Divisi" di Excel (klien baru, pendapatan, dan
  seterusnya) sebenarnya milik divisi produk. Sampai fitur lintas divisi dibangun, ada dua pilihan:
  - (a) impor sebagai KPI "hanya dipantau" di bawah salah satu objective BD, PIC kosong;
  - (b) tidak diimpor.
  - Pilihan (a) cocok dengan model sekarang, tetapi nilainya diisi ganda bila kelak divisi produk punya
    KPI yang sama.

### 2.9 Siklus review, tindak lanjut, dan goal individu vs tim

| Produk | Pendekatan |
|---|---|
| ClearPoint | **Siklus bulanan terdokumentasi:**<br>1. Impor data terjadwal.<br>2. Reporting Workflow dan email.<br>3. Pengguna mengisi lewat "My Updates".<br>4. Dasbor workflow.<br>5. Kunci periode.<br>6. Briefing Book ke admin.<br>7. Analisis admin.<br>8. Briefing Book ke pimpinan.<br>9. Action Item dicatat langsung di rapat [cp-auto].<br>Contoh jadwal: "Monthly business review" Jumat ketiga [cp-auto]. |
| Perdoo | **Meetings** (1:1, tim, pimpinan): talking point berlanjut dan bisa dijadikan task, action item dengan penanggung jawab dan tenggat, catatan bersama atau pribadi [pd-meet].<br>**Laporan siklus:** User / Team / Company Review [pd-reporting]. |
| WorkBoard | **Biz Reviews:** dasbor rapat dengan mode presentasi, "Duplicate as template for next quarter" [wb-biz]. |
| Spider | **Briefings:** rapat di dalam aplikasi, periode per slide, drill-down [sp-briefings]. |
| Quantive (arsip) | **Check-in tim mingguan:** catatan Blockers / Requests / Wins / Kudos / Takeaways; hanya bisa diubah untuk cadence ini dan sebelumnya [qt-checkins].<br>**Insightboard:** "Health Check", "End-of-cycle review" [qt-health][qt-review]. |
| Tability | Mulai rapat dari KR merah dan kuning [tb-predict]; sekitar 15 menit per minggu membaca check-in rekan [tb-best]. |
| 15Five, Leapsome, Talenta, Betterworks | **Goal dalam review kinerja:**<br>• 15Five: menarik objective company/group/individual ke review [ff-review].<br>• Leapsome: satu pertanyaan per goal; hanya goal "managed" [ls-review].<br>• Talenta: auto-score goal berbobot [tl-review].<br>• Betterworks: Conversations dengan panel Goals [bw-conv].<br>**Goal individu vs tim:**<br>• Betterworks: goal tim dengan bobot per anggota [bw-weights].<br>• Leapsome: "copy and assign" goal ke tiap anggota [ls-create]. |
| Weekdone | Rapat mingguan KR → initiative → rencana mingguan; retrospektif kuartalan tim lalu perusahaan [wd-review]. |

**Rekomendasi untuk Palemo**

- **Tambah (ditunda sesuai keputusan pemilik: KPI individu dan catatan evaluasi per orang).**
  - KPI Excel no. 12–14 (evaluasi bulanan, follow-up tepat waktu, catatan evaluasi per orang) adalah
    proses review. Pola yang paling cocok adalah Perdoo Meetings: talking point → task, action item
    dengan tenggat [pd-meet].
  - Usulan kelak:
    - entitas "Evaluasi" per divisi per periode, berisi catatan per KPI dan catatan per orang;
    - tindak lanjut dibuat sebagai **task Palemo** (sumber: evaluasi) sehingga muncul di Pekerjaan saya;
    - KPI "follow-up tepat waktu" bisa dihitung dari task itu dengan opsi "Dari task".
  - Entitas ini tidak dibangun sekarang.
- **Sudah sesuai (sementara): tampilan rapat bulanan.** Tampilan "Per periode" di Divisi › KPI (2.7) ditambah
  daftar "perlu perhatian" di Ringkasan divisi sudah cukup sebagai layar rapat bulanan, setara KPI Views
  Tability [tb-kpi-views] dan Biz Review sederhana.
- **Tambah (copy): saran urutan rapat.** Bila tampilan "Per periode" punya urutan default, urutkan dari yang
  berisiko dulu, sesuai saran Tability "start with red and yellow" [tb-predict].

---

## 3. Journey per role

Setiap langkah dipetakan ke layar Palemo (PLAN §4). "Baru" berarti rekomendasi di atas.

### PIC / staff: "mengisi angka KPI saya tepat waktu"

Pola terbaik: tugas di beranda, isi beruntun, lalu selesai.
- Lattice: tugas di Home → update [lt-needs].
- Perdoo: Action Center → "Update now" [pd-update].
- ClearPoint: My Updates → Next [cp-myupdates].
- Spider: Home → Update KPIs [sp-update].

Langkah di Palemo:
1. Buka beranda → **Pekerjaan saya** (J-S1). Lencana jumlah di item navigasi (baru).
2. Bagian **"KPI yang perlu diperbarui"**: tiap baris berisi KPI, objective, periode ("Januari 2027"),
   dan status "Jatuh tempo"/"Terlambat" (baru).
3. Klik "Tambah check-in" untuk satu KPI, atau "Isi semua (n)" untuk mode beruntun (baru). Isi **Nilai**
   dan **Catatan**, lalu simpan.
4. Muncul toast "Check-in tersimpan" dengan link "Buka KPI" ke Detail KPI (baru). Baris hilang dari daftar.
5. Bila ingin melihat riwayat: nama KPI → **Detail KPI** (baru) → tabel periode.

### Supervisor: "memastikan KPI divisi terisi dan tahu mana yang berisiko"

Pola terbaik:
- WorkBoard: Action Cards "Updates needed / Results at risk" [wb-home].
- Lattice: Explore "Needs update" [lt-needs].
- Cascade: "Request updates" dari laporan [cs-request].
- Tability: KPI Views untuk rapat [tb-kpi-views].

Langkah di Palemo:
1. Buka beranda → **Divisi saya › Objective** (J-V0b). Ringkasan risiko per misi, termasuk "Dipantau"
   dan "Belum diukur".
2. Buka **Divisi › KPI** → filter "Perlu check-in" (baru), atau tampilan **"Per periode"** (baru) untuk
   rapat bulanan.
3. Klik sel atau nama KPI → **Detail KPI** (baru). Supervisor boleh mengisi atau memperbaiki check-in.
4. Untuk KPI berisiko: buka task KPI, atau tambah task dari detail objective/KPI (J-S1 bagi PIC).
5. Untuk menyusun tahun baru: **Divisi › Objective** → "Impor dari Excel" → `/division/import` (J-V0)
   → pratinjau → konfirmasi → kembali ke Objective tahun itu.

### Manager: "melihat kesehatan semua divisi lalu masuk ke masalahnya"

Pola terbaik:
- Perdoo: Performance Dashboard per tim [pd-dash].
- Profit.co: KPI Summary dengan level Department [pc-kpisummary].
- Spider: Home "My KPIs" dengan filter jumlah warna [sp-home].

Langkah di Palemo:
1. Buka beranda → **Ringkasan** (J-M1). Capaian per divisi dengan cakupan "Diukur n dari m" (baru).
2. Klik divisi → **Ringkasan divisi**. Jumlah risiko dan "KPI belum diperbarui" (baru) adalah link ke
   daftar terfilter.
3. Buka daftar KPI terfilter → **Detail KPI** (baru) untuk melihat riwayat dan catatan.
4. Tindak lanjut lewat task atau project.

### Admin: "menyiapkan divisi agar orang lain bisa bekerja"

Pola terbaik:
- Cascade: bulk importer khusus admin [cs-bulk].
- Quantive: importer [qt-importer].
- Perdoo: Health Score untuk program yang belum lengkap, misalnya pilar tanpa KPI [pd-health].

Langkah di Palemo:
1. Buka **Organisasi** → buat divisi (J-A1).
2. Atur supervisor di header divisi.
3. Impor objective/KPI (admin boleh, sesuai baris `/division/import`).
4. Admin tidak mengisi check-in kecuali melalui hak yang sudah ada.
5. Usulan (ditunda): indikator kelengkapan per divisi di daftar Organisasi, mis. "Tanpa supervisor",
   "Tanpa objective tahun ini", meniru Health Score Perdoo [pd-health].

---

## 4. Risiko dan anti-pattern yang diperingatkan vendor

1. **Garis harapan linear untuk KPI yang jarang diperbarui** membuat item tampak "Behind" padahal tidak.
   Cascade menyarankan langkah bertangga [cs-behind]. Ini relevan langsung untuk rumus risiko Palemo
   (2.3).
2. **Menjumlahkan antarwaktu KPI yang bernilai posisi**, atau mengambil rata-rata dari rata-rata
   [sp-rollup]. Juga, Sum/Average dipakai untuk target kumulatif [pc-blog-annual].
3. **Mengubah frekuensi, baseline, atau metode skor di tengah periode** menyebabkan check-in ganda atau
   hilang, atau hasil yang tidak sebanding [ff-freq][pc-distance][pc-scoring]. Usul untuk Palemo:
   - mengubah frekuensi KPI yang sudah punya check-in ditolak, atau diberi peringatan "Check-in yang ada
     akan dipetakan ulang";
   - perubahan target dicatat di Aktivitas.
4. **Nilai kosong yang disembunyikan atau dihitung 0 tanpa penjelasan.** Lattice menunjukkan efek 33%
   [lt-calc]. ClearPoint memberi pilihan eksplisit [cp-agg]. Quantive menyarankan mematikan agregasi
   progres karena "can be confusing" [qt-method]. Pelajaran: tampilkan cakupan (2.4).
5. **Terlalu banyak ukuran per objective.**
   - Batas yang disarankan vendor: 3–5 KR (Perdoo [pd-kr], Viva [viva-status]), 2–4 (Tability
     [tb-score]), 1–3 (Quantive [qt-method]).
   - Contoh dari Excel: objective 2 pemilik punya 9 KPI.
   - Usul: peringatan lunak di detail objective bila lebih dari 5 KPI dinilai, berupa tooltip, bukan
     blokir.
6. **KPI tanpa pemilik tunggal** [pd-blog]. Palemo: PIC opsional. Usul: KPI dinilai tanpa PIC ditampilkan
   di Ringkasan divisi sebagai "Tanpa PIC". Pengingat check-in KPI tanpa PIC masuk ke supervisor.
7. **Status kuning terus-menerus atau menghindari merah** [tb-best]. Juga, menggeser skor agar warnanya
   berubah [viva-close].
8. **Non-measurable atau "task terselubung" sebagai KPI** [tb-types][wb-best]. Beberapa KPI Excel
   sebenarnya output pekerjaan (mis. "1 panduan tersedia"). Opsi "Dari task" atau target 1 dengan
   agregasi "Terakhir" sudah cukup.
9. **Impor yang rapuh:** format diubah [ls-import], sel persen [pd-gsheets], sel atau sheet dipindah
   [wd-gsheets][cs-excel], dan menimpa data yang tidak diubah. Quantive menyarankan menghapus baris yang
   tidak diubah [qt-importer].
10. **Ketergantungan pada vendor alat OKR:** Viva Goals pensiun tanpa pengganti [viva-faq]. Yang
    dipertahankan Palemo: data bisa diekspor (2.5, ditunda), dan KPI melekat pada pekerjaan, bukan pada
    alat terpisah.
11. **Pengingat tanpa jalan langsung ke form.** Semua pengingat vendor yang baik membawa link ke daftar
    yang perlu diisi [pc-reminders][cs-request][cp-workflow]. Palemo: setiap jumlah "perlu check-in"
    adalah link, dan aksinya langsung membuka dialog.

---

## 5. Sumber

Semua diakses 2026-12-13. Label: [resmi], [resmi, arsip], [blog vendor], [sekunder].

**Catatan Quantive.** help.quantive.com dialihkan ke support.myworkboard.com. Artikel dibaca lewat
`https://web.archive.org/web/2025id_/<url>` (snapshot Okt 2025–Apr 2026). Akuisisi Quantive oleh WorkBoard
(28 Mei 2025) diketahui dari hasil pencarian berita [sekunder].

### Perdoo [resmi]
- [pd-types]: https://support.perdoo.com/en/articles/14092782-goal-types
- [pd-pillars]: https://support.perdoo.com/en/articles/4725666-strategic-pillars
- [pd-align]: https://support.perdoo.com/en/articles/5391069-alignment
- [pd-kpis]: https://support.perdoo.com/en/articles/2298516-kpis
- [pd-addkpi]: https://support.perdoo.com/en/articles/2298599-add-kpis-for-a-team
- [pd-update]: https://support.perdoo.com/en/articles/14182582-update-kpis
- [pd-targets]: https://support.perdoo.com/en/articles/5627060-targets
- [pd-reports]: https://support.perdoo.com/en/articles/3931667-progress-reports
- [pd-reporting]: https://support.perdoo.com/en/articles/14301458-progress-reporting
- [pd-drivers]: https://support.perdoo.com/en/articles/11775919-progress-drivers
- [pd-status]: https://support.perdoo.com/en/articles/4640875-goal-statuses
- [pd-dash]: https://support.perdoo.com/en/articles/4358453-performance-dashboards
- [pd-agg]: https://support.perdoo.com/en/articles/18301812-aggregation-methods
- [pd-import]: https://support.perdoo.com/en/articles/12870489-import-goals
- [pd-gsheets]: https://support.perdoo.com/en/articles/3130023-google-sheets-add-on
- [pd-init]: https://support.perdoo.com/en/articles/3625166-initiatives
- [pd-meet]: https://support.perdoo.com/en/articles/10766867-meetings
- [pd-health]: https://support.perdoo.com/en/articles/6979285-health-score
- [pd-shared]: https://support.perdoo.com/en/articles/6348504-shared-goals
- [pd-kr]: https://support.perdoo.com/en/articles/1588530-key-results
- [pd-blog]: https://www.perdoo.com/resources/avoid-these-6-mistakes-with-kpis [blog vendor]

### Tability [resmi]
- [tb-checkin]: https://guides.tability.io/docs/features/check-ins/how-to-create-check-ins
- [tb-track]: https://guides.tability.io/docs/tutorials/track-progress-with-check-ins
- [tb-best]: https://guides.tability.io/docs/tutorials/track-progress-with-check-ins/check-ins-best-practices
- [tb-kpi-create]: https://guides.tability.io/docs/become-a-tability-power-user/features/kpis/create-and-manage-kpis
- [tb-kpi-values]: https://guides.tability.io/docs/become-a-tability-power-user/features/kpis/update-values-and-targets
- [tb-kpi-plans]: https://guides.tability.io/docs/become-a-tability-power-user/features/kpis/add-kpis-to-plans.md
- [tb-kpi-views]: https://guides.tability.io/docs/become-a-tability-power-user/features/kpis/kpi-views.md
- [tb-kpis]: https://guides.tability.io/docs/features/kpis
- [tb-types]: https://guides.tability.io/docs/features/outcomes-key-results/outcome-types
- [tb-ai-import]: https://guides.tability.io/docs/become-a-tability-power-user/features/plans/import-okrs-and-kpis-with-ai
- [tb-bulk]: https://guides.tability.io/docs/features/plans/bulk-importing-plans
- [tb-predict]: https://guides.tability.io/docs/become-a-tability-power-user/how-tos/how-to-use-tability-data-to-predict-performance
- [tb-score]: https://guides.tability.io/docs/become-a-tability-power-user/features/plans/plan-score
- [tb-defaults]: https://guides.tability.io/docs/become-a-tability-power-user/features/workspace-settings/customise-the-default-workflows
- [tb-rel]: https://guides.tability.io/docs/become-a-tability-power-user/features/outcomes-key-results/outcome-relationships
- [tb-map]: https://guides.tability.io/docs/become-a-tability-power-user/features/strategy-map
- [tb-gsheet]: https://guides.tability.io/docs/integrations/google-sheet

### Weekdone [resmi] (help center terakhir diperbarui 2022–2023)
- [wd-elements]: https://help.weekdone.com/article/show/167021-data-elements-in-weekdone
- [wd-kpis]: https://help.weekdone.com/article/show/127632-kpis
- [wd-reports]: https://help.weekdone.com/article/show/81018-how-to-read-okr-reports-dashboards
- [wd-projects]: https://help.weekdone.com/article/show/127363-add-projects
- [wd-import]: https://help.weekdone.com/article/show/11519-import-integrations
- [wd-gsheets]: https://help.weekdone.com/article/show/151677-google-sheets-integration
- [wd-review]: https://help.weekdone.com/article/show/168741-reviewing-okrs
- Juga dibaca: https://help.weekdone.com/article/show/11223-change-key-result-weights ·
  https://help.weekdone.com/article/show/11113-link-objectives ·
  https://help.weekdone.com/article/show/76396-notifications-reminders ·
  https://help.weekdone.com/article/show/88183-why-cant-i-update-my-okrs

### Microsoft Viva Goals (pensiun)
- [viva-ret]: https://learn.microsoft.com/en-us/viva/goals/goals-retirement [resmi]
- [viva-faq]: https://learn.microsoft.com/en-us/viva/goals/goals-retirement-faq [resmi]
- [viva-mc]: https://mc.merill.net/message/MC949603 [sekunder: mirror Message Center]
- [viva-mc-export]: https://mc.merill.net/message/MC1092430 [sekunder: mirror Message Center]
- [viva-checkin]: https://learn.microsoft.com/en-us/viva/goals/check-in-reminders [resmi]
- [viva-status]: https://learn.microsoft.com/en-us/viva/goals/track-okr-progress-status [resmi]
- [viva-excel]: https://learn.microsoft.com/en-us/viva/goals/excel-online-integration [resmi]
- [viva-krtypes]: https://learn.microsoft.com/en-us/viva/goals/viva-goals-healthy-okr-program/kr-types [resmi]
- [viva-close]: https://learn.microsoft.com/en-us/viva/goals/viva-goals-healthy-okr-program/close-okrs-overview [resmi]
- [viva-import]: https://learn.microsoft.com/en-us/viva/goals/import-okrs-projects [resmi]
- [viva-explorer]: https://learn.microsoft.com/en-us/viva/goals/explorer [resmi]
- [atl-migrate]: https://support.atlassian.com/platform-experiences/docs/migrate-your-goals-from-microsoft-viva-to-atlassian-goals/ [resmi, Atlassian]

Fakta Viva Goals:
- Diumumkan 2024-12-05 (MC949603).
- Tidak ada fitur baru sejak tanggal itu. Pensiun 2025-12-31 tanpa perpanjangan.
- Microsoft tidak menyediakan pengganti dan menyarankan alat OKR pihak ketiga.
- Ekspor tersedia lewat Graph API, Excel, PowerPoint, dan (mulai Juni 2025) JSON/CSV dari tab Export.
- Integrasi Teams dan Azure DevOps berhenti saat pensiun.
- Sumber: [viva-ret][viva-faq][viva-mc][viva-mc-export].

Implikasi untuk Palemo:
- Fitur KPI sebaiknya menyatu dengan pekerjaan harian (task, knowledge) dan mudah diekspor.
- Format impor Palemo sebaiknya bisa menerima ekspor alat lain. Perdoo dan Atlassian menerima ekspor Viva
  [pd-import][atl-migrate].

### Quantive [resmi, arsip]
Prefiks semua URL: `https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/`.
- [qt-kpi-create]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/4152800-create-kpis
- [qt-kpi-chart]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/11154200-kpi-chart
- [qt-kpi-int]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/4222003-view-kpis-and-adjust-kpi-intervals
- [qt-kpi-targets]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/11144303-kpi-targets
- [qt-kpi-del]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/10118036-delete-kpi-updates
- [qt-kpi2]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/10738974-revamped-kpi-module-beta
- [qt-kr-update]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/1088816-update-key-results
- [qt-reminders]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/3836567-configure-okr-update-reminders
- [qt-checkins]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/6550299-check-ins
- [qt-kr-calc]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/3849793-how-kr-progress-is-calculated-in-quantive
- [qt-method]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/5786099-account-methodology-settings-overview
- [qt-agg]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/2904856-aggregated-progress-of-objectives
- [qt-confidence]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/2907251-update-the-confidence-level
- [qt-cadence]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/2901663-define-the-session-cadence
- [qt-importer]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/5993028-importing-exporting-and-bulk-changing-data-in-quantive-results
- [qt-sheets]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/1419168-google-spreadsheet
- [qt-home]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/4351885-home-screen
- [qt-myokrs]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/10938468-home-customisable-my-okrs-widget
- [qt-review]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/4596956-end-of-the-cycle-okrs-progress-review
- [qt-health]: https://web.archive.org/web/2025id_/https://help.quantive.com/en/articles/4596311-health-check

### WorkBoard [resmi]
Prefiks semua URL: `https://support.myworkboard.com/en/articles/`.
- [wb-strategy]: https://support.myworkboard.com/en/articles/13516567-introduction-to-wobo-strategy
- [wb-kpi]: https://support.myworkboard.com/en/articles/13516979-key-performance-indicators-kpis-overview
- [wb-kpi-create]: https://support.myworkboard.com/en/articles/13516980-create-a-kpi
- [wb-kpi-update]: https://support.myworkboard.com/en/articles/13516983-update-kpis
- [wb-kpi-detail]: https://support.myworkboard.com/en/articles/13516982-kpi-detail-page
- [wb-kpi-source]: https://support.myworkboard.com/en/articles/14058743
- [wb-kr-kpi]: https://support.myworkboard.com/en/articles/14058802-how-to-connect-a-key-result-to-a-kpi
- [wb-kr-update]: https://support.myworkboard.com/en/articles/13516496-update-key-results
- [wb-mit]: https://support.myworkboard.com/en/articles/13516508-key-results-with-multiple-targets
- [wb-annual]: https://support.myworkboard.com/en/articles/13516491-create-annual-okrs-with-quarterly-results
- [wb-rollup]: https://support.myworkboard.com/en/articles/13516507-roll-up-key-results-objectives
- [wb-cascade]: https://support.myworkboard.com/en/articles/13516505
- [wb-adv]: https://support.myworkboard.com/en/articles/13516517-advanced-key-results-options
- [wb-milestones]: https://support.myworkboard.com/en/articles/13516500-key-result-milestones-expected-trajectory
- [wb-rag]: https://support.myworkboard.com/en/articles/13516538
- [wb-rag-new]: https://support.myworkboard.com/en/articles/18231202
- [wb-conf]: https://support.myworkboard.com/en/articles/13516498
- [wb-weights]: https://support.myworkboard.com/en/articles/13516513-weighted-key-results
- [wb-exclude]: https://support.myworkboard.com/en/articles/13516515
- [wb-import]: https://support.myworkboard.com/en/articles/13516486-import-objectives-key-results-with-excel-template
- [wb-workstream]: https://support.myworkboard.com/en/articles/13516506-workstream-key-result
- [wb-home]: https://support.myworkboard.com/en/articles/13516470-introduction-to-my-objectives
- [wb-monitor]: https://support.myworkboard.com/en/articles/15819814
- [wb-biz]: https://support.myworkboard.com/en/articles/13516578
- [wb-best]: https://support.myworkboard.com/en/articles/13516473

### Profit.co [resmi]
Prefiks semua URL: `https://www.profit.co/answers/`.
- [pc-roadmap]: https://www.profit.co/answers/general/settings-preferences/what-is-a-strategy-roadmap/
- [pc-krtypes]: https://www.profit.co/answers/okrs/what-is-kpis-and-initiatives-alignment-in-profit-co/
- [pc-control]: https://www.profit.co/answers/okrs/what-does-control-kpi-imply/
- [pc-sum]: https://www.profit.co/answers/kpis/how-does-the-progress-calculation-sum-of-all-check-ins-divided-by-sum-of-all-targets-in-control-kpi-work
- [pc-baseline]: https://www.profit.co/answers/okrs/how-does-the-baseline-option-work-in-control-kpis/
- [pc-distance]: https://www.profit.co/answers/okrs/how-does-the-progress-calculation-distance-from-target-as-of-the-check-in-date-in-control-kpi-works/
- [pc-kpi-agg]: https://web.archive.org/web/2025id_/https://www.profit.co/answers/kpis/what-is-kpi-aggregation/ [resmi, arsip]
- [pc-freq]: https://www.profit.co/answers/okrs/how-to-set-up-the-check-in-frequency-for-okrs-at-the-department-level/
- [pc-flex]: https://www.profit.co/answers/okrs/how-do-i-enable-flexible-check-ins-for-a-key-result/
- [pc-discipline]: https://www.profit.co/answers/okrs/how-does-the-check-in-discipline-process-work-in-profit-co/
- [pc-buffer]: https://www.profit.co/answers/okrs/how-does-the-check-in-grace-period-work-in-profit-co/
- [pc-reminders]: https://www.profit.co/answers/okrs/how-do-the-check-in-reminders-work-in-profit-co/
- [pc-edit]: https://www.profit.co/answers/okrs/how-to-edit-each-check-in-value-in-the-check-in-history-for-key-results/
- [pc-freeze]: https://www.profit.co/answers/okrs/how-to-freeze-restrict-the-past-quarter-check-ins-on-okrs/
- [pc-plan]: https://www.profit.co/answers/okrs/how-does-the-system-automatically-generate-a-planned-value-calculated-for-kr-check-in/
- [pc-status]: https://www.profit.co/answers/okrs/what-is-the-difference-between-confidence-rollup-and-progress-velocity-status-rollup-approaches/
- [pc-projection]: https://www.profit.co/answers/okrs/what-is-the-projection-status-roll-up-across-the-okr-hierarchy-in-profit-co/
- [pc-100]: https://www.profit.co/answers/okrs/how-to-do-check-ins-for-the-key-results-above-100/
- [pc-scoring]: https://www.profit.co/answers/okrs/what-is-key-result-scoring-in-okrs/
- [pc-weights]: https://www.profit.co/answers/okrs/how-to-manage-sync-status-and-weighted-key-results-at-the-objective-level-in-profit-co/
- [pc-checkin-review]: https://www.profit.co/answers/okrs/how-to-enable-and-conduct-check-in-review-for-okrs-in-profit-co/
- [pc-import-goals]: https://www.profit.co/answers/performance/how-do-i-import-goals-in-profit-co/
- [pc-gsheet]: https://www.profit.co/answers/general/settings-preferences/how-to-integrate-google-spreadsheet-with-profit-co/
- [pc-kpisummary]: https://www.profit.co/answers/kpis/what-is-kpi-summary
- [pc-fulfil]: https://www.profit.co/answers/okrs/how-to-calculate-the-okr-fulfillment-score/
- [pc-nonc]: https://www.profit.co/answers/okrs/what-is-the-purpose-behind-contributing-and-non-contributing-key-results-in-bottom-up-alignment/
- [pc-blog-annual]: https://www.profit.co/blog/kpis-library/why-your-annual-targets-are-failing-weekly-a-control-kpi-measurement-fix/ [blog vendor; contoh angkanya keliru: $230.000 vs harapan $230.769 disebut "slightly ahead"]
- [pc-blog-import]: https://www.profit.co/blog/adaptive-planning/5-ways-to-import-your-existing-okr-plans-into-profit-co-using-ai/ [blog vendor]

### Betterworks [resmi]
- [bw-goals]: https://support.betterworks.com/hc/en-us/articles/29736772353805-Creating-Managing-Goals-Milestones-NextGen
- [bw-progress]: https://support.betterworks.com/hc/en-us/articles/41306414744077-Measuring-Goal-Milestone-Progress-NextGen
- [bw-classic]: https://support.betterworks.com/hc/en-us/articles/218352603-Measuring-Goal-Milestone-Progress
- [bw-notif]: https://support.betterworks.com/hc/en-us/articles/41306310279309-Goal-Notifications-NextGen
- [bw-home]: https://support.betterworks.com/hc/en-us/articles/25825925071373-Homepage-NextGen
- [bw-conv]: https://support.betterworks.com/hc/en-us/articles/41335474350477-Using-Conversations-NextGen
- [bw-lock]: https://support.betterworks.com/hc/en-us/articles/14059767854221-Goal-Locking
- [bw-upload]: https://support.betterworks.com/hc/en-us/articles/41305773340301-Goal-Mass-Upload-NextGen
- [bw-upload-classic]: https://support.betterworks.com/hc/en-us/articles/29013128559245-Goal-Mass-Upload
- [bw-weights]: https://support.betterworks.com/hc/en-us/articles/47761752584077-Goal-Weights-NextGen
- [bw-gsheets]: https://support.betterworks.com/hc/en-us/articles/30501161782157-Google-Sheets-Integration-NextGen

### Lattice [resmi]
- [lt-calc]: https://help.lattice.com/en-us/articles/15179450-understand-progress-calculation-in-lattice
- [lt-notif]: https://help.lattice.com/en-us/articles/15178766-a-list-of-notifications-for-goals
- [lt-import]: https://help.lattice.com/en-us/articles/15179711-bulk-upload-active-goals-via-csv
- [lt-bulkupd]: https://help.lattice.com/en-us/articles/15178667-bulk-updating-goals-via-csv
- [lt-status]: https://help.lattice.com/en-us/articles/15179676-understand-goal-progress-and-statuses-definitions
- [lt-needs]: https://help.lattice.com/en-us/articles/15178841-view-goals-that-need-updating
- [lt-update]: https://help.lattice.com/en-us/articles/15179329-update-goal-progress
- [lt-edit]: https://help.lattice.com/en-us/articles/15179480-edit-or-delete-goal-progress
- [lt-explore]: https://help.lattice.com/en-us/articles/15179171-the-goals-explore-page
- [lt-levels]: https://help.lattice.com/en-us/articles/15179069-who-can-create-company-department-and-group-goals
- Juga dibaca: https://help.lattice.com/en-us/articles/15179474-enable-custom-weighted-goals-for-your-organization ·
  https://help.lattice.com/en-us/articles/15179485-the-differences-between-enabled-and-disabled-cascading-goals

### 15Five [resmi]
- [ff-overview]: https://success.15five.com/hc/en-us/articles/50988751840539-Objectives-Feature-Overview
- [ff-checkin]: https://success.15five.com/hc/en-us/articles/50988672353179-How-to-track-objective-progress-in-a-Check-in
- [ff-freq]: https://success.15five.com/hc/en-us/articles/50988283233563-Check-in-frequency-settings-overview
- [ff-notif]: https://success.15five.com/hc/en-us/articles/50988724271643-Configure-company-wide-notification-settings
- [ff-pastdue]: https://success.15five.com/hc/en-us/articles/50988940175643-Submit-a-past-due-Check-in
- [ff-import]: https://success.15five.com/hc/en-us/articles/50988230086427-Bulk-import-objectives-via-CSV
- [ff-import2]: https://success.15five.com/hc/en-us/articles/50988255712155 (bertentangan dengan [ff-import] soal tata letak kolom; [ff-import] tampak lebih baru)
- [ff-weights]: https://success.15five.com/hc/en-us/articles/50989016552603-Assign-weights-to-Key-Results-when-creating-an-objective
- [ff-allobj]: https://success.15five.com/hc/en-us/articles/50988749100187-Understand-the-All-Objectives-page
- [ff-review]: https://success.15five.com/hc/en-us/articles/50988631925915-Enable-Objectives-in-a-performance-review-cycle
- [ff-priorities]: https://success.15five.com/hc/en-us/articles/50988983080731-Priorities-in-Check-ins-when-to-use-them-and-how

### Leapsome [resmi]
- [ls-create]: https://help.leapsome.com/hc/en-us/articles/115003558313-Creating-a-new-goal-OKR
- [ls-update]: https://help.leapsome.com/hc/en-us/articles/115003576094-Updating-progress-of-a-goal-objective
- [ls-calc]: https://help.leapsome.com/hc/en-us/articles/115003565713-How-progress-is-calculated
- [ls-import]: https://help.leapsome.com/hc/en-us/articles/360008831638-Importing-goals-from-Excel
- [ls-notif]: https://help.leapsome.com/hc/en-us/articles/360013228397
- [ls-cycles]: https://help.leapsome.com/hc/en-us/articles/360003224378-Creating-and-managing-goal-cycles
- [ls-analytics]: https://help.leapsome.com/hc/en-us/articles/360019686858
- [ls-blueprint]: https://help.leapsome.com/hc/en-us/articles/360007197697
- [ls-review]: https://help.leapsome.com/hc/en-us/articles/360012477694
- [ls-decreasing]: https://help.leapsome.com/hc/en-us/articles/4409609419537-Working-with-decreasing-Key-Result-targets
- [ls-diff]: https://help.leapsome.com/hc/en-us/articles/4414402001553-The-difference-between-goals-OKRs

### Asana [resmi]
- [as-progress]: https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals?language=en_US
- [as-weighted]: https://help.asana.com/s/article/weighted-goals?language=en_US
- [as-process]: https://help.asana.com/s/article/the-goal-tracking-process-with-asana-goals?language=en_US
- [as-map]: https://help.asana.com/s/article/goals-strategy-map?language=en_US
- [as-view]: https://help.asana.com/s/article/viewing-and-filtering-your-goals?language=en_US
- [as-api-goal]: https://developers.asana.com/reference/getgoal.md
- [as-api-rel]: https://developers.asana.com/reference/addsupportingrelationship.md
- [as-api-metric]: https://developers.asana.com/reference/updategoalmetric.md
- Detail sinkronisasi Salesforce (harian, field ringkasan laporan): **belum terverifikasi**. Halaman
  `asana.com/guide/help/api/asana-goals-and-salesforce` kini dialihkan.

### ClearPoint Strategy [resmi]
Prefiks semua URL: `https://support.clearpointstrategy.com/en/articles/`.
- [cp-glossary]: https://support.clearpointstrategy.com/en/articles/8287131-clearpoint-glossary
- [cp-edit-update]: https://support.clearpointstrategy.com/en/articles/8342690-editing-vs-updating
- [cp-periods]: https://support.clearpointstrategy.com/en/articles/8800015-clearpoint-setup-managing-reporting-periods
- [cp-periods-guide]: https://support.clearpointstrategy.com/en/articles/8285332-getting-started-guide-reporting-periods
- [cp-freq]: https://support.clearpointstrategy.com/en/articles/8805264-clearpoint-setup-managing-reporting-frequencies
- [cp-data]: https://support.clearpointstrategy.com/en/articles/8293156-getting-started-guide-managing-data
- [cp-calc]: https://support.clearpointstrategy.com/en/articles/8483432-automate-calculations-evaluations-creating-calculated-series
- [cp-series]: https://support.clearpointstrategy.com/en/articles/8426799-organize-your-strategy-add-and-manage-series
- [cp-series-status]: https://support.clearpointstrategy.com/en/articles/8522643-summarize-your-results-using-series-status
- [cp-reminders]: https://support.clearpointstrategy.com/en/articles/8695577-collaborate-with-your-team-creating-and-sending-email-reminders
- [cp-workflow]: https://support.clearpointstrategy.com/en/articles/8715714-collaborate-with-your-team-reporting-workflows
- [cp-myupdates]: https://support.clearpointstrategy.com/en/articles/8380855-getting-around-my-updates
- [cp-eval]: https://support.clearpointstrategy.com/en/articles/8507253-automate-calculations-evaluations-setting-measure-evaluations
- [cp-objeval]: https://support.clearpointstrategy.com/en/articles/8511571-automate-calculations-evaluations-setting-objective-evaluations
- [cp-agg]: https://support.clearpointstrategy.com/en/articles/8497742-automate-calculations-evaluations-creating-aggregate-series-calculations
- [cp-ref]: https://support.clearpointstrategy.com/en/articles/8497314-automate-calculations-evaluations-creating-reference-series
- [cp-loader]: https://support.clearpointstrategy.com/en/articles/8771756-automation-integration-data-loader
- [cp-easy]: https://support.clearpointstrategy.com/en/articles/9192897-access-control-creating-an-easy-update-experience-for-end-users
- [cp-auto]: https://support.clearpointstrategy.com/en/articles/9151684-how-to-guides-automating-your-reporting-process
- [cp-link]: https://support.clearpointstrategy.com/en/articles/8450118-organize-your-strategy-linking-elements
- [cp-proj]: https://support.clearpointstrategy.com/en/articles/8251315-creating-and-using-project-evaluations
- [cp-okr]: https://support.clearpointstrategy.com/en/articles/8854941-cascade-to-individuals-with-okrs-adding-goals-okrs
- Daftar lengkap opsi "Aggregation" pada calculated series, termasuk ada tidaknya "last value": **belum
  terverifikasi**.

### Spider Impact [resmi]
Prefiks semua URL: `https://support.spiderstrategies.com/hc/en-us/articles/`.
- [sp-basics]: https://support.spiderstrategies.com/hc/en-us/articles/360041552911-Scorecard-Building-Basics
- [sp-scoring]: https://support.spiderstrategies.com/hc/en-us/articles/360041554151-Using-KPI-Scoring-Types
- [sp-types-edit]: https://support.spiderstrategies.com/hc/en-us/articles/10022397290260-Editing-Scoring-Types
- [sp-calc]: https://support.spiderstrategies.com/hc/en-us/articles/360041117552-Calculated-KPIs
- [sp-update]: https://support.spiderstrategies.com/hc/en-us/articles/32122758462100-Manually-Updating-KPI-Values
- [sp-alerts]: https://support.spiderstrategies.com/hc/en-us/articles/360041554551-Overview-of-Alerts
- [sp-approve]: https://support.spiderstrategies.com/hc/en-us/articles/32080482259220-Approving-KPI-Value-Updates
- [sp-admin]: https://support.spiderstrategies.com/hc/en-us/articles/360041729131-Scorecard-Scoring-Administration
- [sp-scores]: https://support.spiderstrategies.com/hc/en-us/articles/360041553391-Exploring-How-Scores-are-Calculated
- [sp-weight]: https://support.spiderstrategies.com/hc/en-us/articles/360041629051-Score-Weighting
- [sp-simple]: https://support.spiderstrategies.com/hc/en-us/articles/360050097311-Simple-Value-Imports-KPIs-and-Initiatives
- [sp-standard]: https://support.spiderstrategies.com/hc/en-us/articles/360041613491-Standard-Value-Imports-KPIs-and-Initiatives
- [sp-export]: https://support.spiderstrategies.com/hc/en-us/articles/360041613411-Exporting-KPI-Value-Import-File
- [sp-imports]: https://support.spiderstrategies.com/hc/en-us/articles/360041568531-Managing-Imports-and-Connections
- [sp-rollup]: https://support.spiderstrategies.com/hc/en-us/articles/360041133372-Rolling-Up-KPIs-Across-Organizations
- [sp-linked]: https://support.spiderstrategies.com/hc/en-us/articles/360041553051-Linked-Scorecard-Items
- [sp-home]: https://support.spiderstrategies.com/hc/en-us/articles/360041114992-Home-Section
- [sp-overview]: https://support.spiderstrategies.com/hc/en-us/articles/360041552711-Overview-of-Scorecards
- [sp-impact]: https://support.spiderstrategies.com/hc/en-us/articles/360042904991-Determining-Initiative-Impact
- [sp-briefings]: https://support.spiderstrategies.com/hc/en-us/articles/360041175272-Briefings

### Cascade Strategy [resmi]
Model yang dipakai adalah model saat ini di support.cascade.app. help.cascade.app adalah KB lama dengan
model "Goal" yang berbeda (ditandai legacy).
- [cs-model]: https://support.cascade.app/understanding-the-cascade-strategy-model
- [cs-elements]: https://support.cascade.app/strategy-elements
- [cs-metrics]: https://support.cascade.app/what-are-metrics
- [cs-manual]: https://support.cascade.app/create-manual-metrics
- [cs-tree]: https://support.cascade.app/create-aggregated-metrics-with-metrics-calculations
- [cs-excel]: https://support.cascade.app/import-your-metrics-from-microsoft-excel
- [cs-expected]: https://support.cascade.app/how-is-expected-progress-arrived-at (menyebut "≈8.18%" untuk 1/12; seharusnya 8,33%)
- [cs-measures]: https://support.cascade.app/add-measures-to-your-objectives
- [cs-health]: https://support.cascade.app/what-does-each-health-mean-in-cascade
- [cs-maintain]: https://support.cascade.app/maintain-measures
- [cs-updates]: https://support.cascade.app/post-updates-comments-and-collaborate
- [cs-reminders]: https://support.cascade.app/set-up-reminders-for-goal-updates
- [cs-request]: https://support.cascade.app/request-updates
- [cs-hub]: https://support.cascade.app/the-goal-hub
- [cs-weights]: https://support.cascade.app/add-weights-to-define-the-progress-of-your-objectives
- [cs-bulk]: https://support.cascade.app/bulk-importer-users-and-plans
- [cs-contrib]: https://support.cascade.app/contributing-objectives-across-plans
- [cs-align]: https://support.cascade.app/view-the-alignment-of-your-objectives
- [cs-behind]: https://help.cascade.app/why-do-i-keep-showing-up-as-behind [resmi, KB legacy]

### Geckoboard [resmi] (relevansi rendah)
- https://support.geckoboard.com/en/articles/6055574-why-we-don-t-support-calculations-or-aggregated-data-using-spreadsheets
  Sumber spreadsheet hanya menampilkan data dan tidak menghitung agregasi.
- https://support.geckoboard.com/en/articles/6055737-add-goals-to-number-widgets
- https://support.geckoboard.com/en/articles/6055745-add-status-indicators-to-widgets
  Hanya dua status: Warning dan Success.
- **Datapad:** dokumentasi resmi tidak ditemukan.

### Produk Indonesia
**Mekari Talenta** [resmi]:
- [tl-create]: https://help-center.talenta.co/hc/en-us/articles/38679383253145-How-to-Create-Goals-New-Interface
- [tl-update]: https://help-center.talenta.co/hc/en-us/articles/9855001509145-How-to-Update-Close-and-Delete-Goals
- [tl-settings]: https://help-center.talenta.co/hc/en-us/articles/19375121224857-How-to-Set-Goals-in-Talenta-Performance
- [tl-reminder]: https://help-center.talenta.co/hc/en-us/articles/12370313380889-How-to-Set-Up-Reminders-in-Talenta-Performance
- [tl-upload]: https://help-center.talenta.co/hc/en-us/articles/31855390011673-How-to-Upload-a-New-Goal
- [tl-bulk]: https://help-center.talenta.co/hc/en-us/articles/9855622279577-How-to-Bulk-Update-Goals-Edit-Goals-and-Close-Goals
- [tl-review]: https://help-center.talenta.co/hc/en-us/articles/11428359433241-How-to-Create-a-New-Cycle-Performance-Review
- Juga dibaca: https://help-center.talenta.co/hc/en-us/articles/34838862991769-Goals-Index-Page-in-Talenta-Performance-Overview ·
  https://help-center.talenta.co/hc/en-us/articles/45790402976153-How-to-Use-Goal-Hierarchy-to-Monitor-and-Manage-Goals

**Gadjian:**
- Artikel help center perlu login, jadi **belum terverifikasi**:
  https://intercom.help/GadjianHQ/id/articles/12698945-membuat-template-penilaian-di-gadjian-performance-review
- Halaman produk [resmi] hanya menyebut template KPI dan review, tanpa rumus:
  https://www.gadjian.com/llm-info/id-features-aplikasi-penilaian-kinerja-karyawan.md

**LinovHR:** hanya halaman pemasaran, tanpa dokumentasi rumus atau impor:
https://linovhr.com/en/features/performance-appraisal [resmi, pemasaran]

**KantorKu:** hanya halaman pemasaran (isi KPI mandiri, ekspor PDF/Excel):
https://kantorku.id/fitur/aplikasi-kpi/ [resmi, pemasaran]

Talenta adalah satu-satunya produk Indonesia dengan dokumentasi yang cukup untuk dibandingkan. Polanya
lebih dekat ke HR/penilaian kinerja (bobot goal untuk skor review, payroll) daripada pemantauan KPI
operasional.
