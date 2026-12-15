# Riset: Arsitektur Informasi (IA) dan Penulisan UI untuk Palemo v2/web

Status: riset, belum keputusan. Dibuat: 2026-12-12.
Konteks: v2/web (SPA React, lihat `research/react-best-practices.md`), objek utama Palemo: tugas,
tinjauan (review), sasaran/objective + KPI, proyek, anggota, audit log; pengaturan pribadi dan
pengaturan organisasi (tenant). Aturan proyek yang sudah ada dan relevan: teks UI berupa label + nilai,
aturan sistem di tooltip (bukan kalimat penjelas permanen); field konsisten memakai komponen
shadcn (Select/Combobox/DatePicker), bukan picker native.

## 1. Tujuan dan cara riset

**Tujuan**: mengumpulkan pedoman resmi dan contoh penerapan nyata untuk dua hal:
1. **IA**: di mana sebuah layar/form/pengaturan ditempatkan (halaman, tab, modal, sheet), bagaimana
   navigasi disusun di desktop dan ponsel, dan bagaimana pola simpan dibuat konsisten.
2. **Penulisan UI**: label, judul, tombol, pesan kosong/error/sukses/konfirmasi, angka, tanggal, dan
   cara menampilkan progres/tenggat/risiko.

**Sumber**:
- Pedoman desain: GOV.UK Service Manual + Design System, Nielsen Norman Group (NN/g), Apple Human
  Interface Guidelines (HIG), Material Design 3 (M3) + Android Developers, Microsoft (Windows app
  design, Fluent 2, Microsoft Writing Style Guide), Atlassian Design System, GitHub Primer.
- Dokumentasi/help center aplikasi: Linear, Jira (Atlassian Support), GitHub Docs, Asana Help,
  Atlassian Goals/Focus, Lattice Help, 15Five Success Center.
- Konvensi lokal: skill `better-writing` (`~/.claude/skills/better-writing/SKILL.md`).
- Komponen field (bagian 7): W3C WCAG 2.2 Understanding, WAI-ARIA Authoring Practices Guide (APG),
  Base UI (Select, Combobox, Popover, Drawer), shadcn/ui Base (Select, Combobox, Field, Input, Drawer,
  Date Picker, Calendar, Theming), DayPicker, MDN (`input` time/month, HTTP 412), React docs (`lazy`).
- Halaman detail (bagian 8): SAP Fiori (Object Page Floorplan v1.154, Draft Handling v1.154; dibaca
  di browser karena fetcher mendapat 403), Salesforce Lightning Design System + Trailhead, IBM Carbon,
  Fluent 2 (Breadcrumb), Material 3 canonical examples, Apple HIG (Sheets, Segmented controls),
  GOV.UK Design System, Atlassian Design System (Page header, Tabs, Inline edit); praktik nyata dari
  dokumentasi/changelog Linear, Jira, GitHub, Asana, Atlassian Goals.

**Tanggal akses**: semua halaman diakses 2026-12-12. Halaman Apple HIG dibaca lewat endpoint JSON
(`developer.apple.com/tutorials/data/design/human-interface-guidelines/<slug>.json`) karena HTML-nya
kosong tanpa JavaScript; empat halaman Asana dibaca di browser karena fetcher hanya mendapat navigasi.

**Legenda status**:
- **V** = halaman resmi dibuka 2026-12-12; temuan diambil dari isinya.
- **V†** = halaman resmi dibuka, tetapi bagian akhirnya hanya diringkas model (halaman panjang); kutipan
  mungkin bukan verbatim.
- **S** = resmi tetapi tidak dibuka penuh / terpotong; temuan berasal dari ringkasan halaman.
- **I** = inferensi: penerapan pedoman secara analogi, atau dari sumber pihak ketiga/screenshot. Bukan
  pernyataan sumber.
- **K** = konvensi lokal (skill `better-writing`), bukan pedoman eksternal.

Kutipan bukti dibiarkan dalam bahasa aslinya (Inggris). Riset ini **tidak** membuka layar produk asli
(tidak ada login ke Linear/Jira/Asana dsb.); bagian 3 hanya memuat apa yang tertulis di dokumentasi
resmi masing-masing.

---

## 2. Pedoman IA per topik

### 2.1 Satu tujuan per halaman

| ID | Temuan | Sumber | Status |
|---|---|---|---|
| IA-01 | Setiap halaman melakukan satu pekerjaan; form panjang dipecah menjadi beberapa halaman. "Start by splitting the form across multiple pages with each page containing just one thing" | [GOV.UK – Structuring forms](https://www.gov.uk/service-manual/design/form-structure) | V |
| IA-02 | Mulai dengan satu pertanyaan per halaman; tiap halaman punya judul sendiri. "Do not use the same page heading across multiple pages." | [GOV.UK DS – Question pages](https://design-system.service.gov.uk/patterns/question-pages/) | V |
| IA-03 | Destinasi navigation bar adalah area tingkat atas, bukan satu tugas/satu record. "Navigation bars shouldn't be used for accessing single tasks, such as viewing one email." | [M3 – Navigation bar](https://m3.material.io/components/navigation-bar/guidelines) | V |
| IA-04 | Modal berisi satu tugas pendek; jangan jadi "aplikasi di dalam aplikasi". "Aim to keep modal tasks simple, short, and streamlined." | [Apple HIG – Modality](https://developer.apple.com/design/human-interface-guidelines/modality) | V |
| IA-05 | Perintah alur kerja tidak diletakkan di halaman pengaturan. "Commands that are part of the typical app workflow … shouldn't be in a settings page." | [Microsoft – App settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings) | V |

### 2.2 Halaman daftar/koleksi vs halaman pengaturan

| ID | Temuan | Sumber | Status |
|---|---|---|---|
| IA-06 | Summary list = data key/value read-only dengan aksi "Change" per baris; pengeditan di halaman terpisah. Data tabular memakai tabel. "Do not use it for tabular data or a simple list of information or tasks" | [GOV.UK DS – Summary list](https://design-system.service.gov.uk/components/summary-list/) | V |
| IA-07 | Dari prinsip satu-hal-per-halaman: halaman koleksi (anggota, sasaran) tidak sekaligus memuat form konfigurasi tenant; konfigurasi di halaman pengaturan sendiri. | GOV.UK – Structuring forms (diterapkan) | I |
| IA-08 | List untuk menampilkan/memilih item diskret, posisi elemen tetap, metadata di trailing text (jumlah, tanggal). "Use trailing text for supplemental details, like a price, count, or date" | [M3 – Lists](https://m3.material.io/components/lists/guidelines) | V |
| IA-09 | Opsi yang khusus untuk satu tugas diedit di konteks tugas itu; opsi umum yang jarang diubah di area pengaturan. "prefer letting people modify task-specific options without going to your settings area." | [Apple HIG – Settings](https://developer.apple.com/design/human-interface-guidelines/settings) | V |
| IA-10 | Halaman pengaturan berisi konfigurasi perilaku yang jarang diubah dan preferensi user, bukan record yang sering diedit. | [Microsoft – App settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings) | V |
| IA-11 | Modal tidak untuk interaksi kompleks atau tabel besar. "Don't use a modal dialog for complex interactions or large tables." | [Atlassian DS – Modal dialog](https://atlassian.design/components/modal-dialog/usage) | V |
| IA-12 | Tab tidak dipakai sebagai filter tabel; filter memakai kontrol terpisah (dari bagian halaman yang hanya diringkas). | [Atlassian DS – Tabs](https://atlassian.design/components/tabs/usage) | I |

### 2.3 Pengaturan per user vs per organisasi

Tidak ada satu pun pedoman yang dibuka (GOV.UK, NN/g, Apple, Material, Microsoft/Fluent, Atlassian DS)
yang membahas pemisahan pengaturan user vs tenant secara langsung. Bukti langsung hanya datang dari
dokumentasi aplikasi (bagian 3).

| ID | Temuan | Sumber | Status |
|---|---|---|---|
| IA-13 | Penerapan konsistensi + satu-hal-per-halaman: preferensi pribadi (profil, bahasa, tema) di halaman per user yang bisa dibuka semua peran; konfigurasi tenant di bagian admin terpisah dengan judul berbeda; jangan satu tombol Simpan untuk keduanya. | [NN/g – Consistency and Standards](https://www.nngroup.com/articles/consistency-and-standards/) (diterapkan) | I |
| IA-14 | Sedikitkan jumlah pengaturan dan jangan menduplikasi pengaturan sistem. "Respect people's systemwide settings and avoid including redundant versions of them" Pemetaan ke Palemo (bahasa/tema mengikuti browser/OS, admin area terpisah) adalah inferensi. | [Apple HIG – Settings](https://developer.apple.com/design/human-interface-guidelines/settings) | I |
| IA-15 | Microsoft mengelompokkan preferensi user (tema, suara) sebagai pengaturan aplikasi; tidak ada panduan tentang cakupan organisasi/admin. | [Microsoft – App settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings) | V |
| IA-16 | "Changing personal settings" disebut sebagai contoh penggunaan form dengan tombol submit. | [Atlassian DS – Form](https://atlassian.design/components/form/usage) | V† |

### 2.4 Kedalaman dan lebar navigasi

| ID | Temuan | Sumber | Status |
|---|---|---|---|
| IA-17 | Hindari hierarki dalam; konten penting jangan terkubur beberapa lapis. Menu datar yang terlalu lebar juga merugikan. | [NN/g – Flat vs. Deep](https://www.nngroup.com/articles/flat-vs-deep-hierarchy/) | V |
| IA-18 | Service navigation memuat tautan ke bagian-bagian layanan dan tampil konsisten. | [GOV.UK DS – Service navigation](https://design-system.service.gov.uk/components/service-navigation/) | V |
| IA-19 | Halaman pertanyaan/edit selalu punya tautan Back di atas. "Always include a Back link component at the top of question pages" | [GOV.UK DS – Question pages](https://design-system.service.gov.uk/patterns/question-pages/) | V |
| IA-20 | Sidebar maksimal dua level hierarki dan tidak disembunyikan secara default. | [Apple HIG – Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars) | V |
| IA-21 | Bottom navigation 3–5 destinasi, label permanen 1–2 kata; di bawah 3 destinasi pakai tab. Navigation rail ringkas 3–7 item. | [M3 – Navigation bar](https://m3.material.io/components/navigation-bar/guidelines) | V |
| IA-22 | Satu komponen navigasi utama per layar; jangan bottom bar bersama drawer/rail. | [M3 – Navigation drawer](https://m3.material.io/components/navigation-drawer/guidelines) | V |
| IA-23 | Navigasi datar untuk < 8 halaman, hierarkis di atas 7; lebih dari dua level → breadcrumb. "If you go beyond two levels of navigation, provide a breadcrumb bar" | [Microsoft – Navigation basics](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics) | V |
| IA-24 | Hindari *pogo-sticking* (naik satu level lalu turun lagi untuk halaman terkait); sediakan tautan lateral antar halaman sejenis. | Microsoft – Navigation basics | V |
| IA-25 | Top navigation untuk ≤ 5 kategori setara; left navigation untuk 5–10. | [Microsoft – NavigationView](https://learn.microsoft.com/en-us/windows/apps/design/controls/navigationview) | V |
| IA-26 | "Don't overwhelm users with many navigation options." | Microsoft – Navigation basics | V |

### 2.5 Tab vs halaman terpisah

| ID | Temuan | Sumber | Status |
|---|---|---|---|
| IA-27 | Tab = panel konten terkait dalam satu halaman, bukan navigasi halaman, bukan langkah berurutan, bukan konten yang perlu dibandingkan. "do not use the tabs component as a form of page navigation." | [GOV.UK DS – Tabs](https://design-system.service.gov.uk/components/tabs/) | V |
| IA-28 | Jangan campur tab in-page dan tab navigasi (ganti URL) dalam satu kontrol; hindari tab bertumpuk; tab aktif ditandai minimal dua indikator. | [NN/g – Tabs, Used Right](https://www.nngroup.com/articles/tabs-used-right/) | V |
| IA-29 | Tab mengelompokkan konten terkait, bukan berurutan; maksimal empat tab. "Avoid using more than four tabs at once." | [M3 – Tabs](https://m3.material.io/components/tabs/guidelines) | V |
| IA-30 | "Use navigation for distinct pages and tabs for related content within a page" | M3 – Navigation bar | V |
| IA-31 | Tab bar hanya untuk navigasi, bukan aksi; hindari overflow tab. | [Apple HIG – Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) | V |
| IA-32 | Tablist untuk kategori yang sangat terkait; ke halaman lain pakai tautan. | [Fluent 2 – Tablist](https://fluent2.microsoft.design/components/web/react/core/tablist/usage) | V |
| IA-33 | Tab bukan untuk navigasi ke halaman/state lain; jumlah tab sedikit, urut menurut kepentingan; konten bersama di atas garis tab. | [Atlassian DS – Tabs](https://atlassian.design/components/tabs/usage) | V† |
| IA-34 | Tab statis hanya untuk beberapa item; lebih dari itu pakai navigation pane. | [Microsoft – Tab view](https://learn.microsoft.com/en-us/windows/apps/design/controls/tab-view) | V |

### 2.6 Penempatan form: modal, sheet/drawer, halaman penuh, inline edit

| ID | Temuan | Sumber | Status |
|---|---|---|---|
| IA-35 | Modal untuk peringatan penting dan mencegah kesalahan kritis (mis. konfirmasi hapus); bukan untuk konten tidak penting. | [NN/g – Modal & Nonmodal](https://www.nngroup.com/articles/modal-nonmodal-dialog/) | V |
| IA-36 | Bottom sheet untuk konten singkat pelengkap; bukan pengganti alur antar halaman, tidak bertumpuk, perlu tombol Close eksplisit. | [NN/g – Bottom Sheets](https://www.nngroup.com/articles/bottom-sheet/) | V |
| IA-37 | Form besar di halaman penuh dengan tautan Back dan tombol utama rata kiri. "aligned to the left so users do not miss it" | GOV.UK DS – Question pages | V |
| IA-38 | Dialog bersifat interupsi, dipakai hemat; maksimal dua aksi; label konfirmasi spesifik; jangan judul "Are you sure?", jangan tombol konfirmasi disabled. | [M3 – Dialogs](https://m3.material.io/components/dialogs/guidelines) | V |
| IA-39 | Side sheet standar di samping konten pada tablet/desktop; modal side sheet di ponsel. | [M3 – Side sheets](https://m3.material.io/components/side-sheets/guidelines) | V |
| IA-40 | Sheet untuk tugas sederhana sebelum kembali ke induk; satu sheet dalam satu waktu. | [Apple HIG – Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) | V |
| IA-41 | Modal untuk tugas segera dan terfokus; tanpa langkah bernavigasi di dalamnya; tanpa dialog bersarang. | Atlassian DS – Modal dialog | V |
| IA-42 | Drawer sedang ditinggalkan; untuk tugas besar pilih halaman baru atau dialog non-modal. | [Atlassian DS – Drawer](https://atlassian.design/components/drawer/usage) | V |
| IA-43 | Dialog untuk aksi penting; form di dalam dialog tetap fokus; jangan dialog bersarang; info tanpa aksi pakai toast/popover. | [Fluent 2 – Dialog](https://fluent2.microsoft.design/components/web/react/core/dialog/usage) | V |
| IA-44 | Error validasi ditampilkan inline di halaman, bukan di dialog. | [Microsoft – Dialogs](https://learn.microsoft.com/en-us/windows/apps/design/controls/dialogs-and-flyouts/dialogs) | V |
| IA-45 | Inline edit untuk data yang sering diubah di halaman detail (mis. work item); jangan inline edit di dalam form. | [Atlassian DS – Inline edit](https://atlassian.design/components/inline-edit/usage) | V |
| IA-46 | Aksi destruktif memakai dialog konfirmasi yang menjelaskan akibatnya. | Atlassian DS – Form | V† |

### 2.7 Pola simpan

| ID | Temuan | Sumber | Status |
|---|---|---|---|
| IA-47 | Edit per bagian: tautan Change per bagian → halaman edit terisi nilai sekarang → setelah simpan kembali ke ringkasan. | [GOV.UK DS – Check answers](https://design-system.service.gov.uk/patterns/check-answers/) | V |
| IA-48 | Toggle berlaku langsung tanpa Simpan; pisahkan dari kontrol yang perlu tombol Simpan. "Separate controls that produce instant results from those that require clicking a command button." | [NN/g – Toggle-Switch](https://www.nngroup.com/articles/toggle-switch-guidelines/) | V |
| IA-49 | Form di modal punya aksi Save dan aksi tutup terpisah; menutup dengan perubahan belum tersimpan meminta konfirmasi buang. | M3 – Dialogs | V |
| IA-50 | Sheet memasangkan Done dengan Cancel; jangan Cancel, Done, dan Back bersamaan. | Apple HIG – Sheets | V |
| IA-51 | Baris pengaturan berbentuk switch berlaku langsung; form multi-field pakai Simpan eksplisit; jangan dicampur. | M3 – Lists (diterapkan) | I |
| IA-52 | Pengaturan aplikasi berlaku seketika tanpa tombol konfirmasi. "don't require a confirmation button." | Microsoft – App settings | V |
| IA-53 | Form selalu punya tombol submit, primer/sekunder dibedakan, submit tidak pernah disabled, validasi inline, data form bertahan saat refresh. | Atlassian DS – Form | V† |
| IA-54 | Satu kolom, label di atas field, bagian-bagian form untuk kelompok field; placeholder bukan label. | Atlassian DS – Form | V† |
| IA-55 | Halaman pengaturan: kelompok di bawah judul bagian, satu kolom, lebar maksimum sekitar 1000–1100 px. | Microsoft – App settings | V |

### 2.8 Konsistensi pola antar layar

| ID | Temuan | Sumber | Status |
|---|---|---|---|
| IA-56 | Kata, kontrol, dan aksi yang sama berarti sama di semua tempat; konsistensi biasanya lebih penting daripada perbaikan lokal. | [NN/g – Consistency and Standards](https://www.nngroup.com/articles/consistency-and-standards/) | V |
| IA-57 | Bangun dari pola dan komponen design system bersama agar pengalaman konsisten. | [GOV.UK – Making your service look like GOV.UK](https://www.gov.uk/service-manual/design/making-your-service-look-like-govuk) | V |
| IA-58 | Posisi destinasi navigasi tetap; hanya satu destinasi yang aktif. | M3 – Navigation bar | V |
| IA-59 | Dalam satu set tab: semua pakai ikon+teks atau tidak sama sekali; padding sama. | M3 – Tabs | V |
| IA-60 | Kontrol standar + konvensi ikon, lokasi, gaya yang konsisten membuat navigasi bisa ditebak. | Microsoft – Navigation basics | V |
| IA-61 | Tombol footer modal di kanan, primer tidak di kiri sekunder; label primer mencerminkan judul modal; tombol close di header selalu ada. | Atlassian DS – Modal dialog | V |
| IA-62 | Label tab singkat, kata benda, paralel secara tata bahasa dan konsep. | Fluent 2 – Tablist | V |
| IA-63 | Tampilan baca dan edit pada inline edit bergaya identik. | Atlassian DS – Inline edit | V |

### 2.9 Perilaku di ponsel

| ID | Temuan | Sumber | Status |
|---|---|---|---|
| IA-64 | Tab bar cocok bila opsi navigasi sedikit; menu hamburger tersembunyi paling sulit ditemukan; aplikasi berorientasi tugas boleh memakai home sebagai hub. | [NN/g – Mobile navigation](https://www.nngroup.com/articles/mobile-navigation-patterns/) | V |
| IA-65 | Satu hal per halaman membuat form bisa dipakai di ponsel. | GOV.UK – Structuring forms | V |
| IA-66 | Beberapa komponen menurun di layar kecil; tab GOV.UK di layar kecil tampil sebagai bagian bertumpuk ("more research is needed"). | GOV.UK DS – Tabs | V |
| IA-67 | Compact selalu bottom bar; medium bar atau rail; expanded rail; rail jadi satu-satunya navigasi yang terlihat. | [M3 – Navigation rail](https://m3.material.io/components/navigation-rail/guidelines) | V |
| IA-68 | List-detail: di compact/medium hanya list atau detail, Back kembali ke list; di expanded dua panel dengan state terpilih. | [M3 – List-detail](https://m3.material.io/foundations/layout/canonical-layouts/list-detail) | V |
| IA-69 | Supporting pane: di layar sempit konten pendukung di bawah konten utama atau di bottom sheet; di layar lebar sekitar 70/30. | [Android – Canonical layouts](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts) | V |
| IA-70 | Full-screen dialog hanya untuk compact; medium/expanded pakai basic dialog. | M3 – Dialogs | V |
| IA-71 | Modal bottom sheet hanya di ponsel, sebagai alternatif menu/dialog sederhana. | [M3 – Bottom sheets](https://m3.material.io/components/bottom-sheets/guidelines) | V |
| IA-72 | Di iPhone sheet dengan medium detent + grabber; tab bar bisa beradaptasi menjadi sidebar; usahakan ≤ 5 tab. | Apple HIG – Tab bars | V |
| IA-73 | NavigationView: panel penuh ≥ 1008 px, ikon saja 641–1007 px, tombol menu saja ≤ 640 px; di layar sempit ganti top nav ke LeftMinimal, bukan overflow. | Microsoft – NavigationView | V |
| IA-74 | Tablist kurang efektif bila tab terdorong ke overflow; di layout kecil dropdown bisa lebih baik. | Fluent 2 – Tablist | V |
| IA-75 | Di ponsel, keyboard disesuaikan dengan tipe input. | Atlassian DS – Form | V† |
| IA-76 | Mode carousel Pivot maksimal 5 header; Microsoft tidak lagi merekomendasikan Pivot untuk desain baru. | [Microsoft – Pivot](https://learn.microsoft.com/en-us/windows/apps/design/controls/pivot) | V |

---

## 3. Penerapan nyata per aplikasi

Semua isi bagian ini berasal dari dokumentasi/help resmi, bukan dari layar produk. Bila sebuah aspek
tidak tercakup, ditulis "tidak ada temuan".

### 3.1 Linear

| ID | Aspek | Temuan | Sumber | Status |
|---|---|---|---|---|
| L-1 | Daftar vs pengaturan | Settings adalah destinasi terpisah, dibuka dari menu nama workspace (kiri atas). "Click your workspace name in the upper-left corner and select Settings." | [Linear – Workspaces](https://linear.app/docs/workspaces) | V |
| L-2 | Daftar vs pengaturan | View (daftar terfilter) dibuka dari halaman Views tim/workspace di sidebar, punya pemilik dan sharing; tidak berada di Settings. | [Linear – Custom views](https://linear.app/docs/custom-views) | V |
| L-3 | User vs organisasi | Semua anggota melihat pengaturan pribadi (Account) dan tim; hanya admin/owner melihat bagian "Administration". Member "cannot access workspace-level administration pages"; guest hanya tab Account. Anggota dikelola di Settings > Administration > Members. | [Linear – Members and roles](https://linear.app/docs/members-roles) | V |
| L-4 | User vs organisasi | Preferensi pribadi di Settings → Account → Preferences (General, Interface and theme, Desktop application, Automations and workflows), terpisah dari pengaturan tim/workspace. | [Linear – Preferences](https://linear.app/docs/account-preferences) | V |
| L-5 | User vs organisasi | Pengaturan tim (dari menu ··· tim di sidebar) dibagi menjadi bagian bernama: General, Members, Access and permissions, Team hierarchy, Issues, Projects, Workflows, AI & agents, lalu "Danger zone" terakhir; yang bisa diubah tergantung peran. | [Linear – Teams](https://linear.app/docs/teams) | V |
| L-6 | Progres/risiko | Health project/initiative tepat tiga kata: On track, At risk, Off track; dipilih manual oleh owner/lead saat posting update. | [Linear – Updates](https://linear.app/docs/initiative-and-project-updates) | V |
| L-7 | Progres/risiko | State otomatis terpisah dari health: "Update Missing" (update terakhir On track dan terlambat satu siklus pengingat + 3 hari), garis putus-putus = sedikit terlambat, ikon abu-abu = lama tidak aktif, "No Update expected" untuk project selesai atau jadwal Never. Aturan ditulis di docs, bukan teks UI permanen. | Linear – Updates | V |
| L-8 | Progres/risiko | Detail progres hanya muncul di update bila progres berubah > 2% sejak update terakhir. | Linear – Updates | V |
| L-9 | Progres/tenggat | Grafik project diperbarui per jam; target date sebagai garis vertikal merah; tanggal selesai optimis dan pesimis (sekitar ±40%); butuh minimal satu minggu data; FAQ menjelaskan mengapa progres bisa turun (scope berkurang). | [Linear – Project graph](https://linear.app/docs/project-graph) | V |
| L-10 | Progres/status | Status project = label siklus hidup, terpisah dari health; tampil di samping nama dan sebagai ikon di timeline; nama/deskripsi/warna dapat diubah admin di Settings > Projects > Statuses. | [Linear – Project status](https://linear.app/docs/project-status) | V |
| L-11 | Teks/bantuan | Aksi menu berupa frasa kerja pendek; aksi yang membuka langkah lanjutan diakhiri elipsis ("Change role...", "Suspend user...", "Leave team..."), aksi langsung tidak ("Join team"). Alur destruktif: langkah konfirmasi ("Confirm retirement"), masa pemulihan 30 hari, kode konfirmasi via email untuk hapus workspace. "You will have 30 day grace period to restore the team under Recently deleted teams." | Linear – Teams / Members and roles | V |

Teks kosong/error: tidak ada temuan (halaman `linear.app/docs/due-dates` 404).

### 3.2 Jira dan Atlassian Design System

| ID | Aspek | Temuan | Sumber | Status |
|---|---|---|---|---|
| J-1 | User vs organisasi | Pengaturan pribadi (bahasa, zona waktu, perilaku watching) dari menu Settings kanan atas di bawah profil user; admin mengatur default situs, notifikasi pribadi menyaring di atasnya. "Public and anonymous users inherit the site's default user preferences." | [Atlassian Support – Personal settings](https://support.atlassian.com/jira-software-cloud/docs/manage-your-jira-personal-settings/) | S |
| J-2 | User vs organisasi | Kepemilikan pengaturan tergantung tipe space: team-managed dikonfigurasi tim sendiri; company-managed oleh admin Jira lewat scheme bersama; pengaturan global admin adalah lapisan di atas space. | [Atlassian Support – Space settings](https://support.atlassian.com/jira-software-cloud/docs/what-are-next-gen-project-settings/) | S |
| J-3 | Progres/risiko | Status dan risiko sebagai lozenge berwarna semantik; warna aksen untuk label pilihan user tanpa makna; warna tidak boleh jadi satu-satunya sinyal; skor bisa ditaruh di lozenge status (mis. goal). | [Atlassian DS – Lozenge](https://atlassian.design/components/lozenge/usage) | V |
| J-4 | Tenggat | Item timeline menampilkan tipe, key, ringkasan, status anak, assignee; kerja Kanban dijadwalkan dengan field Start date dan Due date; skala Weeks/Months/Quarters; aturan dijelaskan di artikel tertaut dan ikon legenda. | [Atlassian Support – Timeline](https://support.atlassian.com/jira-software-cloud/docs/what-is-the-roadmap/) | S |
| J-5 | Progres | Burndown memplot sisa kerja vs waktu dengan Guideline abu-abu dan menandai perubahan scope. | [Atlassian Support – Burndown](https://support.atlassian.com/jira-software-cloud/docs/view-and-understand-the-burndown-chart/) | S |
| J-6 | Teks kosong/error | Tiap tipe pesan didefinisikan oleh tugasnya: error memberi tahu masalah dan langkah berikutnya; empty state untuk view tanpa isi (board kosong, inbox bersih, pencarian tanpa hasil); flag untuk konfirmasi dengan interaksi minimal; pesan inline untuk aksi yang wajib. | [Atlassian DS – Designing messages](https://atlassian.design/foundations/content/designing-messages) | V |
| J-7 | Teks | Sentence case; tanpa artikel di tombol/label ("Create password"); tanpa titik di judul, tooltip, deskripsi field, tetapi titik di kalimat helper text; hindari tanda seru; past tense untuk aksi selesai ("File created", "Upload failed"); hindari "e.g.", "etc.", "&"; lebih baik wrap daripada truncate. Contoh "do" di halaman: "We couldn't load your page". | [Atlassian DS – Language and grammar](https://atlassian.design/foundations/content/language-and-grammar) | V |

Status S pada J-1, J-2, J-4, J-5: halaman dibuka lewat fetcher yang mengembalikan ringkasan, bukan teks
lengkap. Beberapa URL Jira lain 404 (lihat bagian 6).

### 3.3 GitHub (Docs + Primer)

| ID | Aspek | Temuan | Sumber | Status |
|---|---|---|---|---|
| GH-1 | User vs organisasi | Pengaturan organisasi = tab Settings tersendiri pada org, dikendalikan owner; pengaturan akun pribadi (tema, username, default branch) area terpisah. Owner sedikit tetapi tidak kurang dari dua; member = peran default non-administratif. | [GitHub Docs – Managing organization settings](https://docs.github.com/en/organizations/managing-organization-settings) | V |
| GH-2 | Daftar vs pengaturan | Rename organisasi di "Danger zone" di bagian bawah Settings, hanya owner, dua langkah (akui peringatan, ketik nama baru); docs menyebut apa yang tidak di-redirect (tautan/API lama 404). Tombol: "I understand, let's rename my organization." | [GitHub Docs – Renaming an organization](https://docs.github.com/en/organizations/managing-organization-settings/renaming-an-organization) | V |
| GH-3 | Pola simpan | Default simpan eksplisit, satu tombol simpan per halaman; toggle, segmented control, single-select non-native boleh autosave; text input, checkbox group, radio group, select native wajib simpan eksplisit; tombol simpan tidak pernah disabled/disembunyikan; label kata kerja aktif ("Save public profile", bukan "Done"); umpan balik InlineMessage bila tidak redirect, Banner bila redirect; perubahan berisiko menawarkan undo; hindari toast di github.com. | [Primer – Saving](https://primer.style/product/ui-patterns/saving/) | V |
| GH-4 | Progres/tenggat | Milestone menampilkan persentase selesai, due date, jumlah issue/PR open dan closed. Docs tidak menyebut presisi persentase atau kata untuk lewat tenggat. | [GitHub Docs – About milestones](https://docs.github.com/en/issues/using-labels-and-milestones-to-track-work/about-milestones) | V |
| GH-5 | Tenggat | Waktu lampau < 1 bulan relatif ("20 days ago", "yesterday", "just now"); lebih lama absolut ("on Nov 18", tahun ditambah setelah setahun); tenggat masa depan memakai tanggal persis; durasi berjalan "5m 32s"; format mikro dihindari karena pembaca layar bisa membaca "1m" sebagai "1 meter". "Don't use relative dates for future specific dates." | [Primer – RelativeTime](https://primer.style/product/components/relative-time/guidelines/) | V |
| GH-6 | Angka | "When the data required to calculate a count is unavailable, default to hiding the number." | [Primer – Degraded experiences](https://primer.style/product/ui-patterns/degraded-experiences/) | V |
| GH-7 | Teks kosong/error | Empty state: judul utama + teks sekunder singkat; bila kosong karena error, ringkas masalah spesifik dengan ikon alert, tanpa candaan; aksi harus mengarah ke perbaikan/info/bantuan. Do: "Repositories could not be loaded due to a system error"; don't: "There was a problem". | [Primer – Empty states](https://primer.style/product/ui-patterns/empty-states/) | V |
| GH-8 | Teks sukses | Pesan sukses dipakai hemat, dilewati bila hasil sudah terlihat (edit kembali ke mode lihat, redirect ke issue baru); bila dipakai: fakta past tense singkat, mis. "Issue #21 created". | [Primer – Notification messaging](https://primer.style/product/ui-patterns/notification-messaging/) | V |
| GH-9 | Teks | Label/tombol sentence case tanpa tanda baca, mulai kata kerja imperatif; error ramah, spesifik, tidak menyalahkan, tidak minta maaf secara default, tanpa humor; umpan balik memakai istilah kontrol pemicunya; konfirmasi destruktif mengulang aksi ("I understand, convert this issue to a discussion"); tidak ada "click here". Do: "Enter a credit card number"; don't: "Field required." | [Primer – Content](https://primer.style/product/getting-started/foundations/content/) | V |
| GH-10 | Teks error | Jangan sembunyikan kegagalan; ganti konten terdampak dengan pesan error; jangan menonaktifkan kontrol diam-diam; banner mis. "Some content and actions may be unavailable. Try refreshing." | Primer – Degraded experiences | V |

### 3.4 Asana Goals

| ID | Aspek | Temuan | Sumber | Status |
|---|---|---|---|---|
| AS-1 | User vs organisasi | Pengaturan seluruh organisasi di Admin console terpisah, dibuka dari menu foto profil; team admin tidak bisa membukanya. Tab: home, Insights, Members, Settings, Security, Asana AI, Resources. "NOTE Team admins cannot access the admin console." | [Asana – Admin console](https://help.asana.com/s/article/how-to-access-the-admin-console?language=en_US) | V |
| AS-2 | User vs organisasi | Periode fiskal diatur admin organisasi di Admin console > Settings > Domain settings > Time periods dan berlaku untuk seluruh organisasi; user memilih periode per goal; mengubah tahun fiskal memperbarui semua goal tanpa due date khusus, tanpa rollback. "There is no automatic rollback if you change your mind after saving." | [Asana – Organization settings](https://help.asana.com/s/article/managing-organization-settings?language=en_US) | V |
| AS-3 | Teks bantuan | Sebelum admin mematikan fitur AI yang hanya bisa dinyalakan lagi oleh super admin, muncul banner peringatan di produk. "A warning banner will be displayed in-product before an admin makes this change." | Asana – Organization settings | V |
| AS-4 | Risiko | Status goal terbuka: On track, At risk, Off track, dipilih owner saat posting update. Goal ditutup dinilai dengan set lain: Achieved, Partial, Missed, Dropped. Project menambah On hold, Complete, Dropped. | [Asana – Progress and status](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals?language=en_US) | V |
| AS-5 | Progres | Progres terpisah dari status: Automatic (dari sub-goal/project/task) atau Manual (nilai sekarang dan target); satuan persen, angka, atau mata uang; persen sub-goal dirata-rata, angka/mata uang dijumlah. Status adalah penilaian orang. | Asana – Progress and status | V |
| AS-6 | Progres | Halaman detail goal punya grafik progres dari waktu ke waktu; titik berwarna = status update yang bisa diklik. | Asana – Progress and status | V |
| AS-7 | Teks | Status update memuat status + alasan, capaian utama, langkah berikutnya; ada frekuensi minimum update per panjang goal ("Annual goals: at least quarterly updates"). | [Asana – Goal tracking process](https://help.asana.com/s/article/the-goal-tracking-process-with-asana-goals?language=en_US) | V |
| AS-8 | Tenggat | Pengingat update (Weekly, Biweekly, Monthly, Quarterly); editor menampilkan jumlah orang yang akan diberi notifikasi sebelum Post; pengingat menilai dan menutup goal menjelang akhir periode/due date. | Asana – Progress and status | V |

Teks kosong/error: tidak ada temuan (help center tidak memuat string persis).

### 3.5 Atlassian Goals dan Focus

| ID | Aspek | Temuan | Sumber | Status |
|---|---|---|---|---|
| AG-1 | Risiko/presisi | Admin workspace memilih satu metode skor untuk semua goal. "Simple status": On track, At risk, Off track + Pending, Paused, Completed. "Status and score": skor 0.0–1.0 satu desimal; 0.0–0.3 Off track, 0.4–0.6 At risk, 0.7–1.0 On track. Pita ditulis di help; owner disarankan menaruh rubrik di tab About goal. | [Atlassian – Goal status](https://support.atlassian.com/platform-experiences/docs/use-goal-status-to-track-objectives-and-key-results/) | V |
| AG-2 | Tenggat | Pengingat ke owner tanggal 1 tiap bulan, update jatuh tempo seminggu kemudian, follower dinotifikasi tanggal 8; status update hanya bisa dihapus di minggu diposting, bisa diedit kapan saja. | [Atlassian – What is a goal?](https://support.atlassian.com/platform-experiences/docs/what-is-a-goal/) | V |
| AG-3 | Tenggat/presisi | Insights menghitung goal Completed, Remaining, Overdue, Due soon. "Due soon" = target date dalam 30 hari ke depan; goal tidak diupdate 30 hari ditandai; persentase muncul saat hover; aturan ditulis di tabel help, bukan kalimat di layar. | [Atlassian Focus – Insights](https://support.atlassian.com/focus/docs/get-insights-on-focus-areas/) | V |
| AG-4 | Progres | Form update menanyakan "What is the current status?", "When will it be done?", dan "Progress"; bar progres roll-up dari sub-goal atau success measure. | [Atlassian – Success measures](https://support.atlassian.com/platform-experiences/docs/what-are-success-measures-and-key-results/) | V |
| AG-5 | Pengaturan organisasi | Konfigurasi goal organisasi di Settings ⚙ > Goal settings dengan tab (Types, Fields); halaman Fields berganti antara tab Project dan Goal; tiap perubahan dikonfirmasi tombol Save; Remove menyembunyikan field, hapus permanen aksi terpisah; batas 10 custom field per workspace. | [Atlassian – Custom fields](https://support.atlassian.com/platform-experiences/docs/add-custom-fields-to-projects-and-goals/) | V |
| AG-6 | Pengaturan organisasi | Admin organisasi mengatur tipe goal (tab Types), bisa mengganti nama label "goal" dan "success measure", dan menentukan siapa yang boleh membuat/mengedit goal; mematikan tipe tidak menghapus goal yang sudah memakainya. | [Atlassian – Goal types](https://support.atlassian.com/platform-experiences/docs/manage-your-goal-types-and-success-measures/) | V |
| AG-7 | Teks | Tombol berupa kata kerja atau kata kerja + objek: "Create +", "Create type", "Add field", "Remove", "Delete", "Save", "Post update", "Add metric"; catatan bantuan menyebut akibat dalam satu baris. | Atlassian – Goal types | V |

Teks kosong/error: tidak ada temuan string persis.

### 3.6 Lattice dan 15Five

| ID | Aspek | Temuan | Sumber | Status |
|---|---|---|---|---|
| LT-1 | User vs organisasi | Admin pindah ke Admin view terpisah ("Switch to admin"); pengaturan Goals di Admin > Goals > Settings, dikelompokkan (General > Activation, Customize); disimpan dengan Save lalu Apply; goal cycle dan tag punya halaman admin sendiri. | [Lattice – Navigate for Admins](https://help.lattice.com/hc/en-us/articles/360060517894-Navigate-Lattice-for-Admins) | V |
| LT-2 | User vs organisasi | General > Activation: Goals diaktifkan untuk semua, sebagian orang (departemen/field), atau mati; konfirmasi dengan Apply. | [Lattice – Enable Goals](https://help.lattice.com/hc/en-us/articles/360059966774-Enable-Goals-for-your-Organization) | V |
| LT-3 | Risiko | Default On track, Progressing, Off track (hijau, kuning, merah), maksimal tiga; admin bisa mengubah Name dan Supporting text tiap status dengan Preview; arti status ada di supporting text. "Lattice limits the number of statuses to three." | [Lattice – Goal status definitions](https://help.lattice.com/en-us/articles/15179148-customize-goal-status-definitions) | V |
| LT-4 | Risiko | Contoh set label: On Track / Some Risk / Off Track, atau High / Medium / Low Confidence, masing-masing dengan arti satu baris ("We are confident we will achieve this"). | [Lattice – Status examples](https://help.lattice.com/hc/en-us/articles/4429889110423-Customizing-Goal-Status-Recommended-Examples) | V |
| LT-5 | Teks/tenggat | Pengingat = jumlah atau ajakan + satu tombol. Email: "You have [number] goals that need updating" / "Update your goals". Slack: "Time to update your goals!" / "Update goals". Dikirim Kamis sekitar 10:00 waktu lokal, hanya ke yang belum update. | [Lattice – Notifications for Goals](https://help.lattice.com/hc/en-us/articles/1500001419661-A-List-of-Notifications-for-Goals) | V |
| FF-1 | Risiko | Status objective: On track, Behind, At risk, masing-masing dengan definisi satu baris; warna: hijau on track, kuning behind, merah at risk, abu-abu no status. Key result tidak punya status sendiri; status yang sudah diisi tidak bisa dikembalikan ke no status; objective closed/archived tidak bisa diubah. | [15Five – Objectives Status report](https://success.15five.com/hc/en-us/articles/360037230592-Objectives-dashboard-reports) | V |
| FF-2 | Daftar/tenggat | Halaman All Objectives memfilter state (Current, Open, Past due, Closed, Archived, Future) terpisah dari filter status (On track, at risk, behind, no status); urut menurut due date, progres, atau tanggal dibuat. | [15Five – All Objectives](https://success.15five.com/hc/en-us/articles/360032868252-Navigate-the-Objectives-tab) | V |
| FF-3 | Teks bantuan | Troubleshooting ditulis sebagai gejala yang dilihat user lalu perbaikan singkat: "Objectives section does not appear in Check-in", "Status changes are not saving", "Progress value field is missing". | [15Five – Track progress in a Check-in](https://success.15five.com/hc/en-us/articles/50988672353179-How-to-track-objective-progress-in-a-Check-in) | V |
| FF-4 | Daftar vs pengaturan | Status dan progres key result diupdate di dalam Check-in mingguan dan disimpan dengan submit Check-in; bisa juga dari tab Objectives; aksi massal admin di menu titik tiga pada daftar. | 15Five – Track progress in a Check-in | V |

Teks kosong/error Lattice dan 15Five: tidak ada temuan string persis. Halaman pengaturan pribadi
(profil karyawan Lattice, profil Asana) tidak dibuka.

---

## 4. Pedoman penulisan UI per topik

### 4.1 Label, bukan kalimat

| ID | Temuan | Contoh do / don't | Sumber | Status |
|---|---|---|---|---|
| W-01 | Periksa tiap kata; bila bisa lebih sedikit, pakai lebih sedikit. | "Due 14 Mar" / "This task is due on 14 March" | [Apple HIG – Writing](https://developer.apple.com/design/human-interface-guidelines/writing) | V |
| W-02 | Kata kunci di depan; buang "you can". | "Risk: At risk" / "You can see the risk status of this objective here" | [Microsoft – Top 10 tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice) | V |
| W-03 | Judul/heading spesifik agar bisa dipindai. | Heading kata benda pendek (KPIs, Reviews) / paragraf yang menjelaskan isi bagian | [M3 – UX writing](https://m3.material.io/foundations/content-design/style-guide/ux-writing-best-practices) | V |
| W-04 | Tanpa titik atau titik dua di akhir judul, heading, label, judul UI. | "Progress" / "Progress:" | Microsoft – Top 10 tips | V |

### 4.2 Penjelasan sistem bukan teks permanen

| ID | Temuan | Contoh | Sumber | Status |
|---|---|---|---|---|
| W-05 | "Tell people only what they need to know in the moment and nothing more." | Aturan di popover "?" / paragraf permanen cara hitung risiko | [Atlassian – Voice and tone](https://atlassian.design/foundations/content/voice-tone) | V |
| W-06 | Empty state bersifat sementara; jangan taruh info penting di sana. | Judul + satu aksi / aturan KPI di panel "No KPIs yet" | Apple HIG – Writing | V |
| W-07 | Pengaturan: jelaskan keadaan ON saja; beri tautan langsung, jangan deskripsikan lokasi. | Toggle "Notify reviewers" + tautan "Notification settings" / "Go to Settings > Notifications" | Apple HIG – Writing | V |
| W-08 | Jangan detail teknis di pesan; bila tak terhindarkan, tautkan ke bantuan. | "Unable to save. Try again" + Help / stack trace di toast | [Atlassian – Success messages](https://atlassian.design/foundations/content/designing-messages/success-messages) | V |
| W-09 | Jangan simpan informasi persisten di empty state; aturan sistem di tooltip. | – | skill `better-writing` | K |
| W-10 | Help text tidak menjelaskan antarmuka dan tidak menunjuk posisi layar ("use the menu on the left"). | Sebut tujuan/aksi langsung | [GOV.UK – Designing good questions](https://www.gov.uk/service-manual/design/designing-good-questions) | V |

### 4.3 Presisi sesuai keputusan (angka dan tanggal)

| ID | Temuan | Contoh | Sumber | Status |
|---|---|---|---|---|
| W-11 | Waktu relatif untuk kejadian dekat, dibulatkan ke unit terbesar; setelah 7 hari pakai tanggal; timestamp persis selalu tersedia (tooltip). | "3 days ago" + tooltip "9 Dec 2026, 14:05" / "2026-12-09 14:05:37" di baris daftar | [Atlassian – Date and time](https://atlassian.design/foundations/content/date-time) | V |
| W-12 | Format tanggal lewat library i18n dengan panjang bernama (full/long/medium/short); jangan rakit manual; hindari tanggal numerik pendek. | `Intl.DateTimeFormat(locale,{dateStyle:'medium'})` / "12/10/2026" | Atlassian – Date and time | V |
| W-13 | Tanpa angka ordinal di tanggal; rentang pakai "to", bukan tanda hubung. | "10 Nov to 21 Dec" / "10th Nov – 21st Dec" | [GOV.UK – A to Z style guide](https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/) | V |
| W-14 | Numeral boleh untuk semua angka di tabel/UI; format konsisten; pemisah ribuan sesuai locale. | "3 of 8 KPIs" / "three of eight KPIs"; campur "67%" dan "66.67%" | [Microsoft – Numbers](https://learn.microsoft.com/en-us/style-guide/numbers) | V |
| W-15 | Persen bulat + nilai persis di hover tidak dinyatakan pedoman mana pun; diturunkan dari pola Atlassian (bulatkan, nilai persis di tooltip) dan aturan konsistensi Microsoft. | – | Turunan W-11 + W-14 | I |

### 4.4 Satu istilah per konsep

| ID | Temuan | Contoh | Sumber | Status |
|---|---|---|---|---|
| W-16 | Buat daftar istilah umum dan rujuk agar bahasa konsisten. | Objective/Sasaran dan Review/Tinjauan sama di nav, heading, toast / "Objective" di nav, "Goal" di toast | Apple HIG – Writing | V |
| W-17 | Alur multi-langkah satu kosakata; "Done" untuk selesai. | Next … Next … Done / Next … Continue … Proceed | Apple HIG – Writing | V |
| W-18 | Pesan error memakai kata dari label field; pesan inline dan ringkasan identik. | Label "Target value" → "Enter a target value" / "Goal amount is required" | [GOV.UK DS – Error message](https://design-system.service.gov.uk/components/error-message/) | V |
| W-19 | Inventaris kata benda per objek dan kata kerja per aksi (termasuk file locale); string utuh dengan placeholder dan ICU plural. | Satu key per konsep di locale en/id / `"You have " + n + " tasks"` | skill `better-writing` | K |
| W-20 | Label dalam satu form konsisten: semua pertanyaan atau semua pernyataan. | – | GOV.UK – Structuring forms | V |

### 4.5 Nada produk netral

| ID | Temuan | Contoh | Sumber | Status |
|---|---|---|---|---|
| W-21 | Hindari "we" sama sekali, terutama di error. | "Unable to load content" / "We're having trouble loading this content" | Apple HIG – Writing | V |
| W-22 | Kata ganti posesif hemat; jangan campur "my" dan "your" di satu layar. | "Tasks", "Settings" / "My tasks" di samping "Your settings" | [M3 – Word choice](https://m3.material.io/foundations/content-design/style-guide/word-choice) | V |
| W-23 | Tanpa "please" di teks rutin; tanpa "sorry", "oops", "valid/invalid" di error. | "Enter a due date" / "Oops! Please enter a valid due date" | GOV.UK DS – Error message | V |
| W-24 | Tanpa tanda seru, tanpa "Success!"/"successfully"; pesan yang sering muncul lebih ringkas. | "Review submitted" / "Success! Your review was submitted successfully!" | Atlassian – Success messages | V |
| W-25 | Jangan lucu/pintar; kata pendek dan polos. | "Send" / "Let's do it!" | Apple HIG – Writing | V |
| W-26 | Ciri tulisan AI ("it's not X, it's Y", titik dua/titik tengah bertumpuk, kalimat yang mendeskripsikan diri seperti "This page shows…") tidak disebut pedoman resmi mana pun; hanya tercakup aturan umum keringkasan ("Prune every excess word"). Diperlakukan sebagai aturan proyek. | – | Turunan Microsoft Top 10 + Atlassian Voice | I |

### 4.6 Teks kosong, error, konfirmasi, toast

| ID | Temuan | Contoh | Sumber | Status |
|---|---|---|---|---|
| W-27 | Error = apa yang salah + cara memperbaiki, spesifik per field. | "Enter a target between 1 and 100" / "Invalid input", "This field is required" | GOV.UK DS – Error message | V |
| W-28 | Error sedekat mungkin dengan masalah, tanpa menyalahkan, perbaikan dinyatakan positif. | "Choose a password with at least 8 characters" / "That password is too short" | Apple HIG – Writing | V |
| W-29 | Empty state: judul sentence case pendek, alasan + ke mana selanjutnya dalam 1–2 kalimat, satu CTA 1–2 kata. | "No tasks yet · [Create task]" / beberapa paragraf atau 3 tombol | [Atlassian – Empty state](https://atlassian.design/foundations/content/designing-messages/empty-state) | V |
| W-30 | Bila penyebab error tidak diketahui, jangan mengarang; 1–2 kalimat, judul 3–4 kata. | "Unable to save. Try again." / "Server is busy" (karangan) | [Atlassian – Error messages](https://atlassian.design/foundations/content/designing-messages/error-messages) | V† |
| W-31 | Konfirmasi/toast: sebut hasil, tawarkan undo atau langkah berikut; CTA kata kerja, bukan "OK"; selalu bisa ditutup. | "Task archived · Undo" / "OK" | Atlassian – Success messages | V |
| W-32 | Konfirmasi destruktif: judul = aksi + objek (bukan "Are you sure?"), isi = apa yang hilang, tombol kata kerja + objek; untuk aksi sering dan bisa dibalik lebih baik undo. | "Delete 'Q3 objective'? · [Delete objective] [Cancel]" / "Are you sure? · [Yes] [No]" | skill `better-writing` | K |
| W-33 | Jelaskan akibat secara netral dan cara membatalkannya; tanpa peringatan yang menakutkan. | "Removing this member revokes their access to 3 projects. You can add them again later." / "WARNING: This is dangerous!" | M3 – UX writing | V |
| W-34 | Tombol dialog memakai respons spesifik; setiap dialog punya minimal satu tombol aman untuk menutup. | "Delete objective" / "Cancel" vs OK/Yes/No | Microsoft – Dialogs | V |

### 4.7 Tombol, item menu, heading

| ID | Temuan | Contoh | Sumber | Status |
|---|---|---|---|---|
| W-35 | Sentence case untuk semua judul, heading, label, item menu, navigasi, app bar, tombol. | "Add key result" / "Add Key Result" | M3 – UX writing | V |
| W-36 | Label tombol diawali kata kerja dan menjelaskan persis apa yang terjadi. | "Submit review", "Save and continue" / "Submit", "OK", "Go" | [GOV.UK DS – Button](https://design-system.service.gov.uk/components/button/) | V |
| W-37 | Satu tombol utama per tampilan; tombol peringatan (merah) hanya untuk aksi destruktif serius. | – | GOV.UK DS – Button | V |
| W-38 | Heading pendek, ide terpenting di depan, tanpa titik, paralel pada level yang sama. | "Objectives / Key results / Risks" / "Here are your objectives." | [Microsoft – Headings](https://learn.microsoft.com/en-us/style-guide/scannable-content/headings) | V |
| W-39 | Kata kerja netral terhadap input ("select", "enter"), bukan "click"/"swipe". | "Select a reviewer" / "Click a reviewer" | [Microsoft – Describing UI interactions](https://learn.microsoft.com/en-us/style-guide/procedures-instructions/describing-interactions-with-ui) | V |
| W-40 | Tautan mendeskripsikan tujuannya; tanpa "Click here". | "Learn more about risk status" / "Click here" | Apple HIG – Writing | V |

---

## 5. Sintesis

### 5.1 Pola yang disepakati banyak sumber

1. **Pengaturan adalah tempat terpisah dari halaman kerja/daftar**, berisi hal yang jarang diubah;
   aksi alur kerja dan opsi spesifik objek tetap di objeknya (IA-05, IA-06, IA-09, IA-10, L-1, L-2,
   GH-1, AS-1, LT-1).
2. **Pengaturan pribadi dan organisasi dipisah, organisasi dibatasi peran**. Pedoman desain tidak
   membahasnya (IA-13–IA-15), tetapi semua aplikasi yang diperiksa melakukannya: Linear Account vs
   Administration (L-3, L-4), Jira personal vs site/space (J-1, J-2), GitHub akun vs org Settings
   (GH-1), Asana Admin console (AS-1), Lattice Admin view (LT-1), Atlassian Goal settings (AG-5, AG-6).
3. **Tab hanya untuk tampilan terkait dari satu objek**, bukan navigasi antar area, bukan langkah,
   jumlahnya sedikit (IA-27–IA-34).
4. **Modal/sheet untuk tugas pendek dan konfirmasi; form panjang/multi-bagian dan tabel di halaman**;
   tanpa modal/sheet bertumpuk (IA-04, IA-11, IA-35–IA-43).
5. **Toggle berlaku langsung; field teks dan grup pilihan perlu Simpan eksplisit; jangan dicampur**
   (IA-48, IA-51, GH-3); **tombol simpan/submit tidak pernah disabled** (IA-38, IA-53, GH-3).
6. **Navigasi dangkal dan stabil**: satu navigasi utama, posisi tetap, ≤ 2 level di sidebar, breadcrumb
   bila lebih dalam (IA-17–IA-26, IA-58).
7. **Ponsel**: bottom bar 3–5 destinasi, list-detail satu panel dengan Back, konten pendukung di bawah
   atau di bottom sheet, form satu kolom (IA-21, IA-64, IA-65, IA-67–IA-72).
8. **Risiko memakai set kata kecil dan tetap, terpisah dari progres numerik**; mayoritas memakai
   On track / At risk / Off track (L-6, AS-4, AG-1); dipilih manual oleh owner kecuali skema skor yang
   diumumkan (L-6, AS-4, AS-5, AG-1). State berbasis tanggal/kebaruan terpisah dari status risiko
   (L-7, FF-2, AG-3).
9. **Aturan sistem (ambang, jendela waktu, cara hitung) ditulis di help/tooltip, bukan kalimat
   permanen** (L-7, AG-1, AG-3, LT-3, W-05, W-06, W-09).
10. **Penulisan**: sentence case, kata kerja + objek di tombol, tanpa titik di label/judul, tanpa tanda
    seru, tanpa "please/sorry/oops", error = masalah + perbaikan dengan kata label, empty state = judul +
    satu aksi, sukses singkat past tense dan hemat (W-04, W-23, W-24, W-27–W-31, W-35, W-36, J-7, GH-7–GH-9,
    AG-7).
11. **Satu istilah per konsep** di seluruh layar dan locale (W-16–W-20, IA-56, GH-9).
12. **Waktu lampau relatif + timestamp persis tersedia; tenggat masa depan tanggal absolut**; format
    lewat Intl (W-11, W-12, GH-5).
13. **Jangan menutupi kegagalan atau data yang tidak tersedia**: angka disembunyikan bila datanya tidak
    ada, konten gagal diganti pesan error, jangan karang penyebab (GH-6, GH-10, W-30).

### 5.2 Konflik antar sumber

| Topik | Posisi A | Posisi B | Catatan |
|---|---|---|---|
| Simpan pengaturan | Microsoft: setting berlaku seketika, tanpa tombol (IA-52) | Atlassian: pengaturan pribadi = form dengan submit (IA-16); Primer: default simpan eksplisit (GH-3); Atlassian Goals Save (AG-5); Lattice Save lalu Apply (LT-1) | Primer memberi jalan tengah per jenis kontrol (toggle/segmented/select non-native boleh autosave) yang sejalan dengan NN/g (IA-48). |
| Menu tersembunyi di ponsel | NN/g: hamburger paling sulit ditemukan (IA-64) | Microsoft: ≤ 640 px hanya tombol menu (IA-73) | M3: compact selalu bottom bar (IA-67). |
| Jumlah tab | M3: maks 4 (IA-29) | Apple: ≤ 5 tab bar (IA-72); Atlassian/Microsoft: "sedikit"/"a few" (IA-33, IA-34) | Tab bar Apple adalah navigasi, bukan tab in-page. |
| Ambang relatif → absolut | Atlassian: setelah 7 hari (W-11) | Primer: setelah ~1 bulan (GH-5) | Keduanya sepakat timestamp persis harus bisa dilihat (Atlassian) / masa depan absolut (Primer). |
| "We" di pesan | Apple: hindari "we" (W-21) | Atlassian: contoh "do" "We couldn't load your page" (J-7) | Primer: jangan minta maaf secara default (GH-9). |
| Toast | Atlassian: flag untuk konfirmasi, toast dengan Undo (J-6, W-31) | Primer: hindari toast di github.com; InlineMessage/Banner (GH-3) | Primer juga: lewati pesan sukses bila hasil sudah terlihat (GH-8). |
| Drawer/side sheet | Atlassian: drawer ditinggalkan, pilih halaman/dialog non-modal (IA-42) | M3: side sheet standar untuk detail pendukung di desktop (IA-39) | NN/g: sheet hanya untuk konten singkat (IA-36). |
| Form edit di modal | NN/g: jangan form panjang/multi-bagian di modal (IA-35) | Apple: sheet untuk create/edit cepat (IA-40); M3: full-screen dialog untuk form panjang di ponsel (IA-70) | Disepakati: pendek boleh modal; panjang tidak di modal desktop. |
| Label status kuning | "At risk" (Linear, Asana, Atlassian) | "Progressing" (Lattice), "Behind" (15Five), "Some Risk"/confidence (Lattice) | 15Five memakai "At risk" untuk merah (FF-1), berlawanan arti dengan set lain. |
| Status dihitung vs dipilih | Linear/Asana: dipilih manual (L-6, AS-4) | Atlassian: opsional diturunkan dari skor 0.0–1.0 dengan pita (AG-1) | Asana: progres dihitung, status tidak (AS-5). |
| Tema/bahasa | Apple: jangan duplikasi pengaturan sistem (IA-14) | Microsoft: tema adalah pengaturan app (IA-15); Linear: "Interface and theme" di Preferences (L-4) | Bisa digabung: default dari sistem, override per user. |
| Posisi tombol utama | GOV.UK: rata kiri di halaman form (IA-37) | Atlassian: footer modal di kanan (IA-61) | Konteks berbeda (halaman vs modal), bukan kontradiksi langsung. |

### 5.3 Rekomendasi untuk Palemo

Rekomendasi ini adalah usulan, bukan keputusan. Istilah bahasa Indonesia di bawah adalah contoh dan
perlu masuk glosarium (R-13) sebelum dipakai.

- **R-1 — Pengaturan sebagai area terpisah, dua bagian.** "Akun" (pribadi: profil, bahasa, tema,
  notifikasi; semua peran) dan "Organisasi" (konfigurasi tenant; hanya admin, tidak tampil untuk
  member). Masing-masing judul sendiri dan tidak berbagi tombol Simpan. Menyembunyikan bagian admin
  bukan otorisasi; backend tetap menolak (aturan proyek AGENTS.md). Dasar: L-1, L-3, L-4, J-1, GH-1,
  AS-1, LT-1, IA-13.
- **R-2 — Halaman daftar hanya daftar.** Tugas, sasaran, proyek, anggota, audit log: tabel/list +
  filter + aksi baris; tanpa form konfigurasi di atas/bawah tabel; filter memakai kontrol filter, bukan
  tab; tabel tidak dibuka di modal. Dasar: IA-06, IA-07, IA-08, IA-11, IA-12, L-2.
- **R-3 — Opsi spesifik objek di objeknya.** Target KPI, ambang risiko per sasaran, reviewer, dsb.
  diedit di halaman objek; Pengaturan Organisasi hanya untuk default dan kebijakan seluruh tenant
  (periode/kalender, skema status, siapa boleh membuat); tanpa perintah alur kerja di Pengaturan.
  Dasar: IA-05, IA-09, IA-10, AS-2, AG-1, AG-6.
- **R-4 — Navigasi dangkal dan stabil.** Satu navigasi utama per breakpoint dengan urutan tetap dan
  satu item aktif; desktop sidebar maksimal dua level; breadcrumb di halaman lebih dari dua level
  (mis. Proyek › nama proyek › tugas); tautan lateral antar objek terkait (sasaran ↔ proyek). Dasar:
  IA-17, IA-18, IA-20, IA-22, IA-23, IA-24, IA-58.
- **R-5 — Ponsel: bottom bar 3–5 + "Lainnya", bukan hamburger untuk area inti.** Mobile memakai
  list → detail satu panel dengan Back; panel pendukung (ringkasan KPI) pindah ke bawah konten atau
  bottom sheet; jangan bottom bar bersamaan dengan drawer. Konflik dengan Microsoft (IA-73) dicatat;
  usulan mengikuti NN/g dan M3. Dasar: IA-21, IA-22, IA-64, IA-67, IA-68, IA-69, IA-71, IA-72.
- **R-6 — Tab hanya untuk tampilan satu objek.** Mis. Sasaran: Ikhtisar / KPI / Risiko / Aktivitas;
  maksimal 4, label kata benda paralel, gaya seragam di semua halaman detail; tidak untuk area tingkat
  atas, langkah wizard, atau filter; tidak campur tab yang mengganti URL dengan yang tidak; di ponsel
  menjadi select atau bagian bertumpuk bila tidak muat. Dasar: IA-27–IA-33, IA-59, IA-62, IA-66, IA-74.
- **R-7 — Penempatan form berdasarkan ukuran tugas.** Modal/dialog untuk create pendek (satu bagian)
  dan konfirmasi; halaman penuh dengan tautan Kembali untuk form panjang/multi-bagian; inline edit
  untuk satu field di halaman detail (tidak di dalam form); di ponsel form panjang tampil full-screen
  dengan X dan Simpan; tanpa modal/sheet bertumpuk; drawer tidak dipakai untuk form. Dasar: IA-04,
  IA-35–IA-45, IA-70.
- **R-8 — Satu model simpan per jenis kontrol.** Switch (dan select non-native tunggal) berlaku
  langsung tanpa Simpan; field teks, checkbox group, radio group memakai Simpan eksplisit, satu tombol
  per halaman/bagian, label kata kerja + objek, tidak pernah disabled, validasi inline saat submit;
  keduanya tidak dicampur dalam satu grup; menutup dengan perubahan belum tersimpan meminta konfirmasi.
  Dasar: IA-48, IA-49, IA-51, IA-52, IA-53, GH-3; konflik IA-52 vs IA-16 di 5.2.
- **R-9 — Ringkasan pengaturan dengan "Ubah" per bagian.** Halaman Pengaturan menampilkan nilai
  key/value read-only; "Ubah" membuka form terisi; setelah Simpan kembali ke ringkasan; satu kolom,
  label di atas field, judul bagian, lebar maksimum terbatas; aksi destruktif (hapus organisasi,
  arsip) di bagian "Zona berbahaya" paling bawah. Dasar: IA-47, IA-54, IA-55, L-5, GH-2.
- **R-10 — Progres dan status risiko adalah dua field berbeda.** Progres = nilai terhitung dengan
  satuan dan target (mis. "3 dari 8 KPI", "62%"); status = pilihan owner dari tiga kata tetap (contoh:
  Sesuai jalur / Berisiko / Keluar jalur) ditambah "Belum ada status" netral, menampilkan siapa dan
  kapan; item ditutup memakai set hasil terpisah (Tercapai / Sebagian / Tidak tercapai / Dibatalkan);
  status selalu warna + kata. Bila kelak status diturunkan dari skor, pita diumumkan dan metode
  ditetapkan admin untuk seluruh tenant. Dasar: L-6, L-10, AS-4, AS-5, AG-1, LT-3, FF-1, J-3.
- **R-11 — Tenggat dan kebaruan sebagai state terpisah dengan aturan tetap.** "Lewat tenggat",
  "Segera jatuh tempo", dan "Belum diperbarui" dihitung dari tanggal dengan jendela tetap yang
  didokumentasikan (Atlassian memakai 30 hari untuk keduanya; angka Palemo perlu diputuskan), tidak
  dicampur dengan status risiko, dan aturannya di tooltip/bantuan. Dasar: L-7, AG-3, FF-2, W-05, W-09.
- **R-12 — Presisi angka.** Persen bulat dan satu format per layar; angka dengan numeral dan pemisah
  ribuan sesuai locale; sembunyikan angka (jangan tampilkan 0) bila data tidak tersedia; nilai persis
  di tooltip hanya bila dapat mengubah keputusan (inferensi W-15). Delta progres kecil tidak perlu
  dilaporkan (Linear memakai ambang 2%). Dasar: W-14, W-15, GH-6, L-8.
- **R-13 — Tanggal lewat Intl, tenggat absolut.** Tenggat (masa depan) = tanggal absolut format
  medium ("12 Des 2026"); aktivitas lampau = relatif ("3 hari lalu") dengan timestamp persis di
  tooltip; tanpa tanggal numerik pendek dan tanpa ordinal; rentang memakai "sampai", bukan tanda
  hubung. Ambang relatif→absolut perlu diputuskan (7 hari Atlassian vs ~1 bulan Primer). Dasar: W-11,
  W-12, W-13, GH-5.
- **R-14 — Glosarium satu istilah per konsep.** Satu kata benda per objek dan satu kata kerja per aksi,
  disimpan sebagai key di locale id/en; dipakai sama di nav, heading, tombol, toast, dan error; pesan
  error memakai kata label field; string utuh dengan placeholder dan ICU plural; satu gaya label
  (pertanyaan atau pernyataan) per form. Dasar: W-16–W-20, IA-56, GH-9.
- **R-15 — Label dan nilai, bukan kalimat penjelas.** Label pendek dengan kata kunci di depan, tanpa
  titik/titik dua di label dan judul, heading kata benda paralel; aturan sistem di tooltip/bantuan;
  help text tidak menjelaskan antarmuka atau menunjuk posisi layar; pengaturan hanya menjelaskan
  keadaan ON. Ciri tulisan AI dilarang sebagai aturan proyek, bukan karena pedoman resmi. Dasar: W-01–
  W-07, W-10, W-26, W-38.
- **R-16 — Nada netral.** Tanpa "kami", tanpa "silakan/mohon" di teks rutin, tanpa "maaf"/"ups",
  tanpa tanda seru, tanpa "berhasil!"; tanpa campur "saya"/"Anda" di satu layar. Untuk konflik "we"
  (Apple vs contoh Atlassian), usulan mengikuti Apple dan Primer. Pemetaan please→"silakan/mohon"
  adalah terjemahan, bukan isi sumber. Dasar: W-21–W-25, GH-9, J-7.
- **R-17 — Tombol, menu, tautan.** Sentence case; tombol kata kerja + objek ("Simpan tinjauan",
  "Buat tugas"); satu tombol utama per tampilan; tombol merah hanya untuk aksi destruktif serius; kata
  kerja netral input ("pilih", "masukkan", bukan "klik"); tautan menyebut tujuan; urutan footer modal
  sama di semua modal dengan label utama sesuai judul. Elipsis untuk aksi yang membuka langkah lanjutan
  hanya didukung satu sumber (Linear). Dasar: W-35–W-40, IA-61, AG-7, L-11.
- **R-18 — Pesan error dan kegagalan.** Error field = apa yang salah + cara memperbaiki, di dekat
  field, tidak di dialog; bila penyebab tidak diketahui jangan dikarang; konten gagal dimuat diganti
  pesan error spesifik, kontrol tidak dinonaktifkan diam-diam. Dasar: W-27, W-28, W-30, IA-44, GH-7,
  GH-10.
- **R-19 — Empty state dan pesan sukses.** Empty state = judul pendek + maksimal 1–2 kalimat + satu
  CTA 1–2 kata, tanpa info persisten; pesan sukses hemat, dilewati bila hasil sudah terlihat, bila
  muncul berupa fakta past tense singkat dengan "Urungkan" untuk aksi yang bisa dibalik. Bentuk
  (toast vs pesan inline) perlu diputuskan, lihat konflik 5.2. Dasar: W-06, W-29, W-31, GH-8, J-6.
- **R-20 — Konfirmasi destruktif.** Judul = aksi + objek ("Hapus sasaran 'Q3'?"), isi = akibat secara
  netral dan apakah bisa dipulihkan, tombol kata kerja + objek + "Batal", maksimal dua aksi; untuk
  aksi berisiko tinggi (hapus organisasi) pertimbangkan langkah konfirmasi tambahan atau masa
  pemulihan; untuk aksi sering yang bisa dibalik lebih baik undo. Dasar: W-32, W-33, W-34, IA-38,
  IA-46, L-11, GH-2.
- **R-21 — Perubahan organisasi yang menulis ulang data diberi peringatan sebelum disimpan.** Mis.
  mengubah periode/kalender yang memengaruhi semua sasaran: sebut apa yang berubah dan bahwa tidak
  bisa dibatalkan; "sembunyikan" dipisah dari "hapus permanen"; menonaktifkan tipe tidak menghapus
  data yang sudah ada. Dasar: AS-2, AS-3, AG-5, AG-6.
- **R-22 — Form pembaruan status terstruktur.** Status + alasan, capaian, langkah berikutnya,
  perkiraan selesai, progres; tampilkan jumlah orang yang akan diberi notifikasi sebelum kirim;
  pengingat hanya ke yang belum memperbarui, berupa jumlah + satu aksi ("3 sasaran perlu diperbarui ·
  Perbarui"). Dasar: AS-7, AS-8, AG-4, LT-5.
- **R-23 — Preferensi pribadi mengikuti sistem secara default.** Bahasa dan tema awalnya dari
  browser/OS, dengan override per user di Akun; jangan menambah pengaturan yang tidak diperlukan.
  Dasar: IA-14 (inferensi), IA-15, L-4.
- **R-24 — Input di ponsel.** Satu kolom, `inputmode`/`type` sesuai data (angka KPI, email, tanggal);
  periksa setiap tab/indikator langkah pada lebar sempit. Dasar: IA-54, IA-65, IA-66, IA-75.

---

## 6. Halaman yang tidak bisa dibuka

**Pedoman desain**
- https://design-system.service.gov.uk/components/sub-navigation/ — 404.
- https://www.gov.uk/service-manual/design/designing-for-different-browsers-and-devices — 404.
- https://www.gov.uk/guidance/content-design/writing-for-gov-uk — 301 ke halaman penampung; dipakai
  guidance.publishing.service.gov.uk (writing-guidelines/right-tone, clear-language).
- GOV.UK A–Z style guide, bagian persen/numeral — halaman terpotong; hanya diringkas, tidak dikutip.
- https://www.nngroup.com/articles/drawers/ — 404.
- https://developer.apple.com/design/human-interface-guidelines/consistency — 404.
- https://developer.apple.com/design/human-interface-guidelines/navigation-and-search — JSON hanya indeks,
  tanpa pedoman.
- Halaman HTML Apple HIG kosong (shell JS) untuk fetch biasa; isi settings, tab-bars, sidebars,
  modality, sheets dibaca dari endpoint JSON.
- https://m3.material.io/foundations/layout/canonical-layouts/supporting-pane — tidak dibuka; dipakai
  halaman canonical layouts Android Developers.
- https://developer.android.com/design/ui/mobile/guides/layout-and-content/canonical-layouts — 404.
- https://learn.microsoft.com/en-us/style-guide/ui/ui-elements — 404.
- https://atlassian.design/patterns/forms — 404.
- https://atlassian.design/components/navigation-system — 200 tetapi kosong (render JS); tidak ada aturan
  navigasi yang diambil.
- https://atlassian.design/components/page-layout — 200 tetapi kosong; ditandai deprecated.
- https://atlassian.design/content/voice-and-tone-principles — shell JS kosong; dipakai
  /foundations/content/voice-tone.
- https://atlassian.design/content/writing-guidelines/writing-empty-state-messages — 404; dipakai
  /foundations/content/designing-messages/empty-state.
- https://atlassian.design/content/writing-guidelines/writing-error-messages — kosong; dipakai
  /foundations/content/designing-messages/error-messages (bagian akhir hanya diringkas → W-30 V†).
- https://atlassian.design/components/empty-state — isi kosong.
- atlassian.design tabs/usage dan form/usage — bagian akhir halaman hanya diringkas model (temuan
  bertanda V†); aturan tab-sebagai-filter ditandai I (IA-12).
- Tidak ada sumber pedoman yang memberi panduan eksplisit tentang pengaturan organisasi/admin vs user.

**Dokumentasi aplikasi**
- https://linear.app/docs/due-dates — 404.
- https://support.atlassian.com/jira-software-cloud/docs/what-are-project-settings/ — 404.
- https://support.atlassian.com/jira-software-cloud/docs/manage-project-settings/ — 404.
- https://support.atlassian.com/jira-cloud-administration/docs/what-is-the-jira-administrator/ — 404.
- https://support.atlassian.com/jira-software-cloud/docs/manage-your-personal-settings/ — 404.
- https://support.atlassian.com/jira-software-cloud/docs/what-is-the-timeline-in-jira-software/ — 404.
- https://primer.style/product/ui-patterns/messaging/ — menyajikan homepage.
- https://primer.style/product/getting-started/content/ — menyajikan homepage.
- help.asana.com — fetcher hanya mendapat navigasi (render JS); empat halaman dibaca di browser
  (progress-status, goal-tracking-process, admin-console, organization-settings). Tidak dibaca:
  https://help.asana.com/s/article/get-started-with-asana-goals?language=en_US dan
  https://help.asana.com/s/article/project-progress-and-status-updates?language=en_US.
- Tidak ditemukan halaman resmi berisi string persis empty state/error untuk Asana, Atlassian Goals,
  Lattice, atau 15Five.
- Tidak dibuka: halaman pengaturan pribadi (mis. profil Asana, profil karyawan Lattice).

**Komponen field (bagian 7)**
- https://daypicker.dev/docs/time-zone — kosong; dipakai /localization/setting-time-zone.
- https://daypicker.dev/docs/localization — kosong; dipakai /localization/changing-locale.
- Kode sumber className komponen shadcn Input/Select — terpotong di docs yang diambil; kelas tinggi dan
  radius tidak diverifikasi.
- Halaman Base UI Combobox setelah 100k karakter — tidak dibaca.
- MDN `<input type="color">` — tidak dibuka; F-18 berstatus I.

**Halaman detail (bagian 8)**
- https://experience.sap.com/fiori-design-web/object-page/ — 403 di fetcher setelah redirect; versi
  v1.154 dibaca lewat browser.
- https://m3.material.io/foundations/layout/canonical-layouts/list-detail — 404; dipakai URL
  canonical-examples.
- https://www.lightningdesignsystem.com/ record home / page header — hanya referensi kelas CSS; tidak
  ada pedoman penggunaan record home.
- https://developer.apple.com/design/human-interface-guidelines/tab-views — render JS, kosong lewat
  fetcher.
- https://developer.android.com/design/ui/mobile/guides/layout-and-content/canonical-layouts — 404.
- Pola halaman detail/record Fluent 2 — tidak ditemukan; hanya Breadcrumb yang dibuka.
- Pola page header IBM Carbon — tidak dibuka.
- https://linear.app/docs/editing-issues — 404.
- https://linear.app/docs/peek — 404 di fetcher; isi dari cuplikan hasil pencarian (DA-08 berstatus S).
- https://support.atlassian.com/jira-software-cloud/docs/what-is-the-new-issue-view/ — 404.
- https://support.atlassian.com/jira-software-cloud/docs/edit-a-work-item/ — 404.
- https://help.asana.com/s/article/task-pane — 404.
- https://help.asana.com/s/article/task-fields, /task-comments-and-attachments,
  /progress-status-and-connecting-work-to-goals — isi tidak ter-render; temuan dari ringkasan pencarian
  (status S).
- Tidak ada sumber resmi yang membahas UI konflik edit bersamaan di Linear, Jira, GitHub, atau Asana,
  maupun aturan sembunyikan vs nonaktifkan aksi berdasarkan izin.

---

## 7. Komponen field dan picker (Select, Combobox, date picker)

Ditambahkan 2026-12-12. Cakupan: perilaku dan tampilan field di v2/web yang memakai shadcn/ui di atas
Base UI. Aturan proyek yang sudah ada ([UX: Komponen field dan picker](../../docs/design/fields-and-pickers.md#komponen-field-dan-picker)): Select/Combobox/DatePicker shadcn, satu token radius,
tanpa picker native, ditegakkan ESLint. Kolom "Terapkan / Hindari" adalah penerapan untuk Palemo,
bukan kutipan sumber.

### 7.1 Ukuran target sentuh

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| F-01 | Target pointer minimal 24×24 CSS px (AA), kecuali jaraknya mencegah lingkaran 24 px saling tumpang; 44×44 untuk level AAA. "Pointer targets at least 24 by 24 CSS pixels" | Trigger select, item combobox, sel hari kalender, tombol clear/hapus chip ≥ 24×24 px; di ponsel sekitar 44 px (mis. `h-11` di mobile, `h-9` di desktop). Hindari tombol ikon 20 px di baris rapat tanpa jarak. | [WCAG 2.2 – Understanding SC 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) | V |

### 7.2 Keyboard: Select, listbox, Combobox, kalender

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| F-02 | Base UI Select hanya punya typeahead, tidak bisa difilter; docs menyarankan Combobox untuk daftar besar. Select modal secara default: scroll halaman terkunci, interaksi pointer di luar dimatikan. "basic keyboard typeahead functionality to find items by focusing and highlighting them" | Select untuk daftar pendek tetap (status, prioritas); Combobox untuk daftar panjang/dicari (orang, divisi, proyek). Hindari daftar user panjang di Select. | [Base UI – Select](https://base-ui.com/react/components/select) | V |
| F-03 | APG listbox: Home/End sangat dianjurkan untuk > 5 opsi, type-ahead untuk > 7; nama opsi pendek; listbox tidak boleh berisi konten interaktif. "Supporting this key is strongly recommended for lists with more than five options." | Label opsi pendek; info sekunder (mis. email) sebagai teks muted. Hindari tombol/tautan/checkbox di dalam opsi (pakai pola Grid). | [WAI-ARIA APG – Listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) | V |
| F-04 | APG combobox: fokus DOM tetap di input, opsi dilacak lewat `aria-activedescendant`; Down masuk popup, Alt+Down membuka, Escape menutup (opsional mengosongkan), Enter menerima; `aria-expanded` dan `aria-controls` wajib. Base UI Combobox mengikuti pola ini. "DOM focus remains on the combobox" | Pakai Combobox Base UI dari shadcn apa adanya; uji Down, Enter, Escape, dan Backspace untuk hapus chip (mode multiple). Hindari popover + input + list buatan sendiri yang memindah fokus DOM ke list. | [WAI-ARIA APG – Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) | V |
| F-05 | Base UI Combobox = "filterable Select", tidak menerima teks bebas (pakai Autocomplete untuk itu). Pencarian async: `filter={null}` + `filteredItems`, item terpilih tetap di `items`, batalkan request basi, pakai `Combobox.Status`/`Empty`. Virtualisasi sekitar 10k item; `React.memo` item sampai sekitar 1k. "Combobox does not allow free-form text input." | Picker user/proyek seluruh organisasi = pencarian server dengan abort, prop `limit`, teks Empty/Status diterjemahkan en + id. Hindari memuat semua user tenant di awal. | [Base UI – Combobox](https://base-ui.com/react/components/combobox) | V |
| F-06 | DayPicker: panah = hari/minggu, Shift+panah = bulan/tahun, PageUp/PageDown = bulan, Shift+PageUp/PageDown = tahun, Home/End = awal/akhir minggu, Enter/Space = pilih. Prop `autoFocus` memfokus grid saat dibuka, `role="dialog"` untuk picker modal, `footer` bisa jadi live region. "DayPicker automatically manages focus when users interact with the calendar." | `autoFocus` pada Calendar di dalam popover, label diterjemahkan, footer live region untuk mengumumkan tanggal terpilih. | [DayPicker – Accessibility](https://daypicker.dev/guides/accessibility) | V |

### 7.3 Label, state invalid dan disabled

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| F-07 | Kontrol form wajib punya accessible name (label, `Field.Label`, atau `aria-label`); `Select.Label` otomatis terhubung ke trigger; `data-invalid`/`data-dirty`/`data-touched` hanya muncul di dalam `Field.Root`; string chip tidak disediakan, app wajib menerjemahkan. "Form controls must have an accessible name." | Selalu bungkus field dengan `Field` + `FieldLabel` shadcn; terjemahkan label hapus chip dan deskripsi untuk id. | [Base UI – Combobox](https://base-ui.com/react/components/combobox) | V |
| F-08 | shadcn Select (Base) menerima array `items`; `SelectContent` punya `alignItemWithTrigger` (default true); state invalid = `data-invalid` di Field + `aria-invalid` di SelectTrigger. Combobox shadcn: `multiple` dengan `ComboboxChips`, prop `showClear`, prop `render` untuk membuka dari Button. Kedua halaman tidak membahas keyboard/ponsel dan merujuk ke Base UI. "Add data-invalid to the Field component and aria-invalid to SelectTrigger." | `aria-invalid` di trigger/input, `data-invalid` di Field; `showClear` untuk filter opsional. | [shadcn/ui – Select (Base)](https://ui.shadcn.com/docs/components/base/select) | V |
| F-09 | `data-invalid` di Field menata seluruh blok, `aria-invalid` di kontrol memberi tahu teknologi bantu, `FieldError` adalah wadah aksesibel yang menerima array `errors`, `orientation="responsive"` menyesuaikan lebar kontainer. | Pola: `<Field data-invalid data-disabled><FieldLabel htmlFor/><Control aria-invalid disabled/><FieldDescription/><FieldError/></Field>`. | [shadcn/ui – Field (Base)](https://ui.shadcn.com/docs/components/base/field) | V† |
| F-10 | State disabled: prop `disabled` di kontrol + `data-disabled` di Field; sama dengan pasangan `aria-invalid` + `data-invalid`. "To style the disabled state, add the data-disabled attribute to the Field component." | Lihat F-09. | [shadcn/ui – Input (Base)](https://ui.shadcn.com/docs/components/base/input) | V |

### 7.4 Locale en/id dan zona waktu organisasi

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| F-11 | DayPicker dilokalkan lewat locale date-fns di prop `locale` (default en-US). Docs terbaru mengimpor dari `@daypicker/react/locale`. `weekStartsOn` dan `firstWeekContainsDate` menimpa aturan minggu locale; `numerals` memilih sistem angka. "all locales from @daypicker/react/locale … locale={es}" | `locale={id}` atau `{enUS}` dari bahasa app; nilai input diformat dengan locale date-fns yang sama (id: `dd/MM/yyyy`). Periksa nama paket yang terpasang (`react-day-picker` vs `@daypicker/react`). | [DayPicker – Changing locale](https://daypicker.dev/localization/changing-locale) | V |
| F-12 | Prop `timeZone` menerima zona IANA atau offset UTC, default zona browser; docs menyarankan `TZDate` untuk state; `noonSafe` (eksperimental) untuk glitch offset historis. Calendar shadcn: pilihan yang meleset satu hari berasal dari `timeZone` yang hilang/salah; zona dideteksi di `useEffect` untuk menghindari hydration mismatch. | `timeZone={org.timeZone}` (mis. `Asia/Jakarta`). Hindari serialisasi Date terpilih dengan `toISOString()` untuk nilai tanggal saja; harinya bisa bergeser. | [DayPicker – Setting time zone](https://daypicker.dev/localization/setting-time-zone); [shadcn/ui – Calendar (Base)](https://ui.shadcn.com/docs/components/base/calendar) | V† |
| F-13 | Tidak ada dokumen DayPicker/shadcn yang membahas nilai date-only. Usulan string polos adalah inferensi dari perilaku `timeZone`/`TZDate` dan catatan off-by-one di docs Calendar shadcn. | Kontrak API: tanggal mulai/tenggat `YYYY-MM-DD`; timestamp = string ISO UTC yang ditampilkan di zona organisasi; konversi ke/dari `TZDate` hanya di batas komponen. | shadcn/ui – Calendar (Base) | I |

### 7.5 Input tanggal yang diketik

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| F-14 | Contoh APG: text input + petunjuk format terlihat yang ditautkan lewat `aria-describedby` + tombol "Choose Date" yang membuka grid modal. Fokus ke tanggal yang diketik bila valid, selain itu hari ini. Menutup mengembalikan fokus ke tombol, dan nama aksesibel tombol memuat tanggal terpilih. "Text field hint '(date format: mm/dd/yyyy)' referenced with aria-describedby" | Input ketik dengan petunjuk format sesuai locale (en: format organisasi atau MM/DD/YYYY; id: DD/MM/YYYY), parse saat blur, kalender terbuka di tanggal yang diketik, tanggal terpilih di `aria-label` tombol. Hindari kalender sebagai satu-satunya cara mengisi tanggal. | [APG – Date Picker Dialog Example](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/) | V |
| F-15 | shadcn tidak punya root DatePicker; komposisi `Popover` + `Calendar`, dengan varian input field, tanggal lahir (`captionLayout="dropdown"`), bahasa alami (chrono-node), dan input waktu. Halaman tidak membahas zona waktu. "built using a composition of the <Popover /> and the <Calendar /> components" | Satu `DateField` tingkat app (input + Popover/Drawer + Calendar) dipakai di semua tempat. Hindari chrono-node kecuali entri bahasa alami memang dibutuhkan (bundle tambahan). | [shadcn/ui – Date Picker (Base)](https://ui.shadcn.com/docs/components/base/date-picker) | V |

### 7.6 Waktu, bulan, warna

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| F-16 | `input type=time` Baseline widely available. Nilainya selalu `HH:mm` 24 jam apa pun tampilan 12/24 jam; tampilan mengikuti locale/OS; `step` dalam detik (default 60); bila `min > max`, rentang melewati tengah malam. "always a 24-hour HH:mm or HH:mm:ss formatted time, with leading zeros, regardless of the UI's input format" | Simpan `HH:mm`, gabungkan dengan tanggal di zona organisasi di server. Hindari mem-parse teks yang ditampilkan. Catatan: contoh date-time shadcn memakai input time native bergaya Input; ini bertentangan dengan K-UX16 (lihat R-30). | [MDN – input type="time"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/time) | V |
| F-17 | `input type=month` bukan Baseline: implementasi yang layak hanya di Chromium desktop dan browser ponsel; di tempat lain menjadi text input. MDN menyarankan select bulan + tahun terpisah atau picker JS. Nilai `yyyy-MM`. "only Chromium browsers on desktop and mobile browsers having usable implementations" | Periode KPI: picker bulan dari Select/Combobox (atau Calendar `captionLayout="dropdown"`), simpan `YYYY-MM`. Hindari `type=month` native (Safari/Firefox desktop mendapat kotak teks). | [MDN – input type="month"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/month) | V |
| F-18 | Tidak ada halaman resmi input warna yang dibuka. Usulan: palet swatch berupa radiogroup di Popover/Drawer, swatch ≥ 24 px dengan nama aksesibel, input hex opsional; `type=color` native memunculkan picker OS yang tidak konsisten dan tidak bisa memakai gaya field. | Palet swatch berlabel; hex divalidasi dan dinormalisasi di server. | Inferensi dari F-01 dan F-03 (MDN input color tidak dibuka) | I |

### 7.7 Popover di desktop vs drawer di ponsel

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| F-19 | `alignItemWithTrigger` hanya berlaku untuk input mouse dan dimatikan bila popup dibuka dengan sentuhan; ada fallback bila trigger ≤ 20 px dari tepi viewport. Select modal memblok tap di luar tetapi halaman tetap bisa digulir di perangkat sentuh. "alignItemWithTrigger … only applies to mouse input" | Select pendek di ponsel cukup memakai fallback sentuh Base UI; Drawer hanya untuk picker panjang/kompleks. | [Base UI – Select](https://base-ui.com/react/components/select) | V |
| F-20 | Popover Base UI yang dibuka dengan sentuhan memfokus popup itu sendiri, bukan elemen tabbable pertama, agar keyboard virtual tidak muncul. `initialFocus`/`finalFocus` bisa berupa fungsi dari tipe interaksi. `modal={true}` menjebak fokus hanya bila `Popover.Close` dirender di dalam popup. "popup itself is focused to avoid opening the virtual keyboard" | Popover date picker yang berisi text input: pertahankan perilaku sentuh default. Render tombol Close (boleh visually hidden) bila modal. | [Base UI – Popover](https://base-ui.com/react/components/popover) | V |
| F-21 | Drawer shadcn kini memakai Base UI, bukan Vaul. Contoh responsifnya merender Dialog di desktop dan Drawer di ponsel; contoh Nested memakai `useIsMobile` dari `@/hooks/use-mobile`. "This renders a Dialog component on desktop and a Drawer on mobile." | Calendar, Combobox panjang, picker bulan/warna: Popover di desktop, Drawer (bottom sheet) di ponsel lewat satu hook `useIsMobile`. Hindari memasang Vaul terpisah atau mencampur dua implementasi drawer. | [shadcn/ui – Drawer (Base)](https://ui.shadcn.com/docs/components/base/drawer) | V |
| F-22 | Drawer Base UI mendukung swipe-to-dismiss (`swipeDirection` default down), `snapPoints`, dan `data-base-ui-swipe-ignore` untuk turunan seperti list yang bisa digulir. `modal={true}` menjebak fokus dan mengunci scroll; tersedia `initialFocus`/`finalFocus`. | Tandai list opsi atau grid kalender dengan `data-base-ui-swipe-ignore="y"` bila swipe bentrok; `Drawer.Title` = label field. | [Base UI – Drawer](https://base-ui.com/react/components/drawer) | V† |

### 7.8 Gaya field konsisten dan token radius

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| F-23 | `--radius` adalah dasar dan skalanya diturunkan: sm = ×0.6, md = ×0.8, lg = dasar, xl = ×1.4, sampai 4xl = ×2.6; default 0.625rem. `--input` untuk border kontrol (Input, Textarea, Select), `--ring` untuk focus ring, `--destructive` untuk state invalid. "Changing --radius updates the entire radius scale." | Hanya `--radius` yang diubah; semua primitif field (Input, SelectTrigger, ComboboxInput, trigger tanggal) memakai token `rounded-*` yang sama, `border-input`, `focus-visible:ring-ring/50`, `aria-invalid:border-destructive`. Hindari `rounded-[6px]` atau warna per field. | [shadcn/ui – Theming](https://ui.shadcn.com/docs/theming) | V |

Lihat juga F-08–F-10 untuk state invalid/disabled yang seragam.

### 7.9 Dampak bundle dan lazy-load Calendar

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| F-24 | `React.lazy` menunda pemuatan kode sampai komponen pertama kali dirender; butuh default export, dideklarasikan di top level modul, hasilnya di-cache, perlu fallback `Suspense` (dan Error Boundary untuk kegagalan muat). Penerapannya ke Calendar (react-day-picker + locale date-fns) adalah inferensi; tidak ada docs yang memberi ukuran bundle. "Do not declare lazy components inside other components … will cause all state to be reset on re-renders." | Lazy-load hanya isi popup Calendar di balik `Suspense` dengan skeleton berukuran tetap; trigger/input tetap eager; hanya locale date-fns en dan id; preload opsional saat hover/focus trigger. Hindari `lazy()` di dalam komponen dan impor semua locale. | [React – lazy](https://react.dev/reference/react/lazy) | V (pedoman), I (penerapan ke Calendar) |

### 7.10 Rekomendasi untuk Palemo

Usulan, bukan keputusan. Melanjutkan penomoran 5.3.

- **R-25 — Select untuk daftar pendek tetap, Combobox untuk yang panjang atau dicari.** Status,
  prioritas, peran = Select. Orang, divisi, proyek, sasaran = Combobox dengan pencarian di server
  (abort request basi, `limit`, query selalu dibatasi tenant dari sesi, bukan dari klien) dan teks
  Empty/Status en + id. Jangan memuat semua user tenant di awal. Label opsi pendek; info sekunder
  muted; tanpa elemen interaktif di dalam opsi. Dasar: F-02–F-05.
- **R-26 — Satu struktur Field untuk semua kontrol.** Setiap kontrol di dalam `Field` dengan
  `FieldLabel`, `FieldDescription` opsional, dan `FieldError`. Invalid = `data-invalid` di Field +
  `aria-invalid` di kontrol; disabled = `disabled` + `data-disabled`. String chip, Empty, Status, dan
  label kalender diterjemahkan. Dasar: F-07–F-10.
- **R-27 — Satu token tampilan field.** Hanya `--radius` yang diubah; semua trigger/input memakai
  token `rounded-*`, `border-input`, `ring`, dan `aria-invalid:border-destructive` yang sama. Tinggi
  `h-9` di desktop, sekitar 44 px di ponsel; tombol clear/hapus chip dan sel hari ≥ 24×24 px. Aturan
  ESLint aturan [UX: Komponen field dan picker](../../docs/design/fields-and-pickers.md#komponen-field-dan-picker) yang sudah ada diperluas untuk menolak radius/warna arbitrer pada field. Dasar: F-01,
  F-23.
- **R-28 — Satu `DateField` tingkat app.** Input yang bisa diketik + tombol kalender; petunjuk format
  sesuai locale lewat `aria-describedby`; parse saat blur; kalender terbuka di tanggal yang diketik;
  tanggal terpilih di `aria-label` tombol; Calendar `autoFocus` dengan footer live region. Tanpa
  chrono-node. Dasar: F-06, F-14, F-15.
- **R-29 — Tanggal mengikuti zona waktu organisasi.** Kontrak API: date-only `YYYY-MM-DD`, timestamp
  ISO UTC. Calendar menerima `timeZone` organisasi (dari server, bukan dari input klien) dan locale
  `id`/`enUS` dari bahasa app; konversi `TZDate` hanya di batas komponen; tanpa `toISOString()` untuk
  date-only. Tambahkan tes untuk tanggal yang meleset satu hari di zona selain browser. Dasar:
  F-11–F-13.
- **R-30 — Waktu, bulan, warna.** Bulan (periode KPI) = picker dari Select/Calendar dropdown,
  disimpan `YYYY-MM`; tanpa `type=month`. Warna = palet swatch berlabel, hex dinormalisasi di server.
  Waktu disimpan `HH:mm`, tetapi kontrolnya perlu keputusan karena [UX: Komponen field dan picker](../../docs/design/fields-and-pickers.md#komponen-field-dan-picker) melarang picker native:
  (a) Combobox slot waktu (mis. per 15 menit) sebagai default yang konsisten, atau (b) pengecualian
  tertulis untuk `input type=time` bergaya Input seperti contoh shadcn. Dasar: F-16–F-18.
- **R-31 — Picker besar: Popover di desktop, Drawer di ponsel.** Berlaku untuk Calendar, Combobox
  panjang, picker bulan dan warna; satu hook `useIsMobile`; Drawer Base UI (tanpa Vaul) dengan
  `Drawer.Title` = label field dan `data-base-ui-swipe-ignore` pada area yang bisa digulir. Select
  pendek tetap Select. Popover modal merender tombol Close; fokus sentuh dibiarkan default. Dasar:
  F-19–F-22.
- **R-32 — Isi Calendar di-lazy-load.** Trigger/input eager; isi popup lewat `lazy()` di top level
  modul, `Suspense` dengan skeleton berukuran sama dengan kalender (tanpa layout shift), Error
  Boundary, preload saat hover/focus; hanya locale en dan id. Ukur ukuran chunk sebelum/sesudah dengan
  satu build produksi, karena sumber tidak memberi angka. Dasar: F-24.

---

## 8. Halaman detail

Ditambahkan 2026-12-12. Cakupan: halaman satu objek (tugas, tinjauan, sasaran + KPI, proyek, anggota).
Bagian 8.2 hanya membahas tab **di dalam** satu detail; tab workspace/halaman tingkat app diriset di
thread thr_8ef9cp7vzj dan tidak diputuskan di sini. Prefiks: DP = pedoman desain, DA = praktik
aplikasi (dari dokumentasi/changelog resmi, bukan layar produk).

### 8.1 Struktur, header, aksi

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| DP-01 | Header object page: judul wajib + breadcrumb, subjudul, konten header (key facts), status/marker, dan toolbar aksi global (Edit, Delete) opsional; hanya informasi esensial. "Use the header to set the context. Ensure that it is clearly structured and contains only essential information." | Header = judul, badge status, 3–5 key facts, aksi global; sisanya di seksi Ringkasan. Hindari header yang penuh. | [SAP Fiori – Object Page (v1.154)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/usage) | V |
| DP-02 | Aksi header: tonjolkan aksi yang umum/penting; tombol teks untuk aksi bisnis, ikon hanya untuk aksi generik seperti Share; aksi terpenting paling kiri; aksi masuk overflow dari kanan ke kiri. "Use icons only for generic actions... For all business actions, use text buttons." | Satu aksi bisnis utama berupa tombol teks; sisanya di menu "Lainnya" urut prioritas. Hindari ikon-saja untuk aksi bisnis. | SAP Fiori – Object Page | V |
| DP-03 | Facet form/key-value header: tidak lebih dari 5 pasangan label-nilai per grup; key value facet menonjolkan KPI atau status dengan huruf lebih besar. "Label-text pair (no more than 5 in a group)" | Strip key facts ≤ 5 pasangan; satu KPI/status boleh berukuran lebih besar. | SAP Fiori – Object Page | V |
| DP-04 | Highlights panel Salesforce menampilkan hingga 7 field pertama compact layout, lebih sedikit di layar kecil. "On smaller screens, the highlights panel displays fewer fields." | Urutkan key facts berdasarkan prioritas agar bisa dipotong di layar sempit. | [Trailhead – Customize the User Interface](https://trailhead.salesforce.com/content/learn/modules/lex_migration_customization/lex_migration_customization_layouts_ui) | V |
| DP-05 | Summary list untuk key facts (pasangan kunci-nilai), bukan data tabular atau daftar; aksi Change per baris butuh teks tersembunyi yang menyebut field; summary card maksimal 2–3 aksi header. "Do not use it for tabular data or a simple list of information or tasks." | Metadata sebagai `<dl>`; aksi per baris punya nama aksesibel ("Ubah pemilik"). | [GOV.UK DS – Summary list](https://design-system.service.gov.uk/components/summary-list/) | V |
| DP-06 | Layout referensi SLDS: panel ringkasan record di atas area konten; related records di area utama (2/3), item kolaboratif di sidebar (1/3, min 400 px); header tetap dan mengecil saat digulir. "Collaborative items are placed in the smaller sidebar." | Kolom utama 2/3 untuk konten dan daftar anak, kolom samping 1/3 untuk metadata/aktivitas; header mengecil saat gulir. | [SLDS (Spring '20) – Layout](http://spring-20.lightningdesignsystem.com/guidelines/layout/) | V |
| DP-07 | Side content SAP hanya untuk konten kontekstual; jangan pernah informasi objek atau aksi final/global di panel samping. "Do not place object information in the side panel." | Panel samping untuk konteks (aktivitas, bantuan). Hindari field inti atau Simpan/Setujui di panel samping. | SAP Fiori – Object Page | V |
| DP-08 | Supporting pane M3: area utama + area sekunder yang hanya bermakna terhadap konten utama; di samping (360dp tetap) pada lebar expanded, di bawah pada compact/medium; di compact boleh bottom sheet. "Compact: The supporting pane should appear below the focus pane." | Panel samping ~360 px di desktop; di ponsel ditumpuk di bawah konten atau di bottom sheet. | [M3 – Supporting pane](https://m3.material.io/foundations/layout/canonical-examples/supporting-pane) | V |
| DP-09 | Tampilkan hanya informasi yang sesuai peran dan tugas; progressive disclosure (Show More/Less); jangan jadikan object page wadah universal. "Avoid using the object page as a universal container for masses of information" | Hindari menumpahkan semua field ke detail. | SAP Fiori – Object Page | V |
| DP-10 | Satu page header per halaman (breadcrumb, judul, aksi); jangan di popup, dialog, atau drawer; judul pendek sentence case, hindari terpotong. "Use one page header per page" | Hindari page header lengkap di dalam sheet/dialog. | [Atlassian DS – Page header](https://atlassian.design/components/page-header/usage) | V |
| DA-01 | Work item Jira punya dua zona: kolom utama (deskripsi, tab dari field screen) dan panel Details (context fields). Field di atas divider "hide when empty" selalu tampil; di bawahnya masuk "More fields" sampai punya nilai. Pada layout satu kolom, Details pindah ke bawah. Admin mengatur layout; user bisa pin field. | Kolom utama untuk judul, deskripsi, konten terkait; panel samping untuk metadata ringkas; field opsional kosong dilipat di "Field lain". Hindari semua field kosong tampil penuh. | [Jira Cloud – Configure the layout of the work item](https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout/) | V |
| DA-02 | Key work item di header menampilkan ikon salin tautan saat hover; Watch di panel details, Vote di kanan atas; shortcut W (watch), M (ke komentar); tiap komentar dan work log punya Copy link. | ID/tautan yang bisa disalin di header; komentar/entri aktivitas punya anchor sendiri. | [Jira – Watch, share and comment](https://support.atlassian.com/jira-software-cloud/docs/watch-share-and-comment-on-an-issue/) | V |
| DA-05 | Properti issue Linear di sidebar kanan: status, prioritas, label, relasi (Blocked by/Blocks), due date, project; aksi jarang (Set SLA) di menu tiga titik; shortcut satu tombol (P, L, Shift+D, Shift+E) dan Cmd/Ctrl+K. | Sidebar properti + menu overflow untuk aksi jarang; command menu/shortcut di desktop. | [Linear – Issue properties](https://linear.app/docs/issue-property) | V |
| DA-09 | Pembaruan sidebar issue Linear 2026: properti lebih dekat dengan konten utama, Diffs (PR tertaut) di atas panel, field project selalu tampil. | — | [Linear – Changelog](https://linear.app/changelog) | S |
| DA-19 | Halaman goal Atlassian: nama, owner, status, target date; sub-goal (ditambah dari sidebar kanan), project dan epic Jira tertaut, followers, update bulanan. | Detail sasaran: header owner, status, target date; badan berisi update, sub-sasaran/KPI, proyek tertaut; aksi tambah/tautkan di samping. | [Atlassian – What is a goal?](https://support.atlassian.com/platform-experiences/docs/what-is-a-goal/) | V |
| DA-22 | Task pane Asana yang didesain ulang: toolbar atas; Assignee dan Due date selalu terlihat di kiri atas; followers dipindah ke bawah sebagai wajah; composer komentar tetap terlihat saat riwayat digulir; pane tumbuh sesuai isi sehingga task kosong tampak bersih. | Field terpenting (pemilik, tenggat) disematkan di atas; composer komentar tetap terjangkau; empty state ringkas. | [Asana – The task pane, redesigned](https://asana.com/inside-asana/task-pane-redesign) | V |

### 8.2 Seksi vs tab di dalam detail

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| DP-11 | Default: anchor bar di atas satu halaman yang digulir. Tab hanya bila objek mencakup topik berbeda yang masing-masing kompleks (tabel/daftar panjang); tab menampilkan satu seksi sekaligus. Objek dengan satu seksi tidak punya bar navigasi. "Use tab navigation if your object page covers different topics that each have complex content, such as long tables or lists." | Seksi berurutan (Ringkasan, Tugas, Aktivitas) di satu halaman sebagai default; tab bila seksi berisi daftar panjang atau berat dimuat. Hindari tab untuk record sederhana. | SAP Fiori – Object Page | V |
| DP-12 | Informasi yang berlaku untuk semua tab di atas garis tab; urutkan berdasarkan pentingnya/frekuensi; tab hanya untuk data independen yang tidak dibutuhkan bersamaan; label 1–2 kata; jumlah sedikit; bukan navigasi ke halaman lain. "Don't use tabs to separate information that users need at the same time." | Header dan key facts di atas tab. | [Atlassian DS – Tabs](https://atlassian.design/components/tabs/usage) | V |
| DP-13 | Jangan tab bila user perlu membandingkan antar grup atau untuk proses langkah demi langkah; di dalam komponen (card, panel) pakai line tabs; di layar kecil tab digulir horizontal, tidak membungkus. "Tabs should not be used if the user needs to compare information in different groups" | Hindari data yang perlu dibandingkan di tab berbeda. | [Carbon – Tabs](https://carbondesignsystem.com/components/tabs/usage/) | V |
| DP-14 | Segmented control untuk subview yang berkaitan erat; sekitar 5 segmen maksimal di iPhone. | Tab dalam detail ≤ 5 di ponsel. | [Apple HIG – Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls) | V |
| DP-15 | Di layar kecil, anchor bar menjadi dropdown berisi seksi aktif; tab memakai overflow carousel horizontal; tab boleh menampilkan jumlah item dalam kurung. "The tabs can have an item counter, which is displayed in parentheses." | Di ponsel: dropdown seksi atau tab yang digulir dengan hitungan, mis. "Tugas (12)". | SAP Fiori – Object Page | V |
| DA-14 | Pull request GitHub memakai tab karena tiap tampilan besar dan untuk tugas berbeda: Conversation, Commits, Checks, Files changed. Status merge di header dan merge box di luar tab. | Tab hanya untuk ruang kerja besar yang terpisah; status keseluruhan dan aksi utama di luar tab. Hindari status atau blocker tersembunyi di tab sekunder. | [GitHub Docs – About pull requests](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests) | V |

### 8.3 Model edit, konflik 412, aksi berisiko

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| DP-16 | Layout konten sama di mode tampil dan edit agar konten tidak berpindah; mode Edit/Create punya footer sticky Save + Cancel/Discard; fokus awal ke field wajib kosong pertama. "content should not change location when the user switches between display and edit modes." | Satu layout untuk tampil dan edit, bar Simpan/Batal sticky. Hindari seksi berpindah saat masuk mode edit. | SAP Fiori – Object Page | V |
| DP-17 | Edit kecil boleh di mode tampil (komentar, unggah) bila beralih ke mode edit lebih lama dan perubahan tidak kritis; tidak boleh bila dampak bisnis kritis atau butuh aksi final. Hapus dari mode tampil selalu dengan dialog konfirmasi. "When offering delete actions in display mode, always show a delete confirmation dialog." | Aksi inline untuk komentar, lampiran, ubah status cepat; mode edit penuh untuk perubahan kritis multi-field. Hindari perubahan kritis sekali klik tanpa konfirmasi. | SAP Fiori – Object Page | V |
| DP-18 | Subobjek < 8 field: edit di dialog atau inline (tanpa halaman terpisah). Edit header sebagian: dialog untuk sedikit field, subpage untuk banyak. "If the subobject has less than 8 fields, use a dialog or the inline create/edit option" | Sheet/dialog untuk edit pendek (< 8 field); halaman penuh untuk yang panjang atau butuh deep link. | SAP Fiori – Object Page | V |
| DP-19 | Inline edit untuk informasi yang sudah ada di luar form; save/cancel di ujung field; Return menyimpan, Esc membatalkan; teks panjang tetap terbuka saat blur agar pekerjaan tidak hilang. "Don't use inline edit inside of a form" | Inline edit per field dengan Simpan/Batal terlihat, Enter/Esc, teks panjang tidak menutup saat blur. | [Atlassian DS – Inline edit](https://atlassian.design/components/inline-edit/usage) | V |
| DP-20 | Sheet untuk tugas singkat sebelum kembali ke tampilan induk, bukan alur kompleks/panjang; Done berpasangan dengan Cancel; bila user swipe untuk menutup dengan perubahan belum disimpan, konfirmasi dulu. | Sheet untuk edit pendek di ponsel + konfirmasi buang perubahan. Hindari sheet untuk edit multi-seksi atau navigasi. | [Apple HIG – Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) | V |
| DP-21 | Optimistic locking: ETag dikirim kembali di `If-Match`; bila resource berubah, server membalas 412 dan tidak menimpa; klien mengambil ulang lalu menggabung atau bertanya ke user. "the document has been edited in-between and a 412 Precondition Failed error is thrown." | ETag/If-Match (atau field versi) pada PATCH; 412 → pesan "diubah orang lain" + Muat ulang. Hindari last-write-wins diam-diam. | [MDN – 412 Precondition Failed](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/412) | V |
| DP-22 | Draft SAP mengunci objek untuk user lain, kunci kedaluwarsa setelah 30 menit idle. Simpan basi mendapat pesan "[Object] cannot be saved. A more recent version is available. Any changes you didn't save were discarded." Item terkunci tidak bisa diedit, diperbarui, atau dihapus; tampilkan pemegang kunci atau "another user" bila nama tidak diketahui. | Sebut konflik dan pemiliknya, tawarkan Muat ulang/Tutup. Hindari error generik untuk konflik versi. | [SAP Fiori – Draft Handling (v1.154)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/draft-handling) | V |
| DP-23 | Hapus item aktif: "Delete [entity]?" dengan tombol Delete \| Cancel; buang perubahan: "Discard all changes?"; meninggalkan halaman dengan perubahan belum disimpan memunculkan dialog keputusan. | Konfirmasi = kata kerja + objek, tombol bernama aksinya. Hindari Yes/No atau OK untuk konfirmasi destruktif. | SAP Fiori – Draft Handling | V |
| DP-24 | Di mode tampil, aksi final (Approve/Reject) di footer sticky hanya bila user harus meninjau seluruh isi dulu; selain itu di toolbar header; gaya positif/negatif untuk Approve/Reject. | Setujui/Tolak pada halaman tinjauan di bar bawah sticky; aksi lain di header. | SAP Fiori – Object Page | V |
| DA-11 | Judul issue GitHub diedit eksplisit (Edit di samping judul → Save); deskripsi lewat menu "…"-nya sendiri. Perubahan judul masuk timeline; edit deskripsi punya riwayat yang bisa dilihat. | Edit/simpan eksplisit untuk teks panjang; perubahan judul/deskripsi dicatat di aktivitas dengan riwayat. | [GitHub Docs – Editing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/editing-an-issue) | V |
| DA-12 | Menutup issue lewat split button "Close issue" dengan dropdown alasan yang mengatur status Done, Not planned, atau Duplicate. | Menutup = aksi utama dengan alasan; alasan tampil di status. | [GitHub Docs – Closing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/administering-issues/closing-an-issue) | V |
| DA-25 | Tidak ada halaman resmi yang membahas UI konflik edit bersamaan. Praktik: Linear dan Asana sinkron per field secara real time, Jira menyimpan tiap field inline, GitHub memakai Edit/Save eksplisit dengan riwayat. Simpan per field sangat mengurangi konflik; simpan seluruh form perlu cek versi. Sintesis ini menyebut 409 (lihat 8.9). | Simpan per field dengan optimistic concurrency dan pesan "diubah orang lain, muat ulang". Hindari menyimpan seluruh record dari form basi. | Sintesis dari docs Linear/Jira/GitHub | I |

### 8.4 Data terkait, aktivitas, paging

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| DP-25 | Tabel anak di object page: ≤ 20 item tampil langsung; ≤ 100 lazy loading dengan More (awal 10, maks 20); > 200 pratinjau 10–20 + tautan "Show All (x)" ke halaman terpisah; ≤ 4 tabel per halaman anchor; cari dan urut bila memungkinkan. "We recommend showing a preview of only 10 items, but not more than 20" | Daftar anak dibatasi 10–20 baris + "Lihat semua (n)" ke daftar terfilter. Hindari daftar anak tanpa batas. | SAP Fiori – Object Page | V |
| DP-26 | Activity timeline SLDS: aktivitas mendatang, berjalan, lampau sebagai item yang bisa dibuka (aktor, kata kerja, waktu); cocok di area utama penuh atau sidebar kanan sempit; tombol buka memakai `aria-expanded`/`aria-controls`; tiap item punya state error sendiri. | Feed aktivitas/audit di kolom samping, item tertutup yang bisa dibuka; error muat per item. | [SLDS – Activity Timeline](https://v1.lightningdesignsystem.com/components/activity-timeline/) | V |
| DP-27 | Object page memuat per seksi ("growing"): seksi di bawah dimuat saat digulir, item tersembunyi dimuat saat Show More; muat lama menampilkan busy indicator per seksi atau skeleton. | Header diambil dulu; seksi bawah (aktivitas, riwayat) dimuat lazy/saat digulir. | SAP Fiori – Object Page | V |
| DA-03 | Seksi Activity Jira punya filter All, Comments, History (edit field dan perpindahan workflow), Work log; toggle urut terlama/terbaru. Paging tidak dijelaskan. | Satu aliran aktivitas dengan filter jenis dan toggle urutan. | [Jira – Types of activity](https://support.atlassian.com/jira-software-cloud/docs/what-are-the-different-types-of-activity-on-an-issue) | V |
| DA-06 | Feed aktivitas Linear menggabungkan event berturutan yang sejenis dan melipat aktivitas lama di antara thread komentar. | Gabungkan event sistem berulang; lipat riwayat panjang; komentar tetap terlihat. Hindari tiap perubahan field sebagai baris penuh. | [Linear changelog – Collapsed issue history](https://linear.app/changelog/2025-04-03-collapsed-issue-history) | V |
| DA-07 | Sub-issue tampil di parent: urutan untuk tampilan sendiri, properti yang tampil bisa dipilih, toggle "Always hide completed sub-issues", buat inline, Esc kembali ke parent. | Item anak inline di induk dengan toggle sembunyikan yang selesai dan tambah inline. | [Linear – Parent and sub-issues](https://linear.app/docs/parent-and-sub-issues) | V |
| DA-16 | Sub-issue GitHub berupa seksi di bawah deskripsi dengan aksi "Create sub-issue" dan "Add existing issue". | Daftar anak di seksi badan di bawah deskripsi, aksi buat dan tautkan di sebelahnya. | [GitHub Docs – Adding sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues) | V |
| DA-18 | Goal Atlassian: owner memposting update berkala (pengingat bulanan); status On track/At risk/Off track atau Pending/Paused/Completed, opsional skor 0.0–1.0; update bisa diedit kapan saja oleh yang berizin, tetapi hanya bisa dihapus dalam minggu posting menurut zona waktu workspace. | Update status = entri bertanggal dengan riwayat; edit boleh, hapus dibatasi jendela waktu di zona waktu organisasi; ada state jeda dan selesai. | [Atlassian – Goal status](https://support.atlassian.com/platform-experiences/docs/use-goal-status-to-track-objectives-and-key-results) | V |
| DA-20 | Postingan komunitas Atlassian saling bertentangan tentang roll-up progres dari sub-goal; satu menyebut hanya berlaku untuk goal yang dibuat setelah perubahan. Bukan dokumentasi resmi. | Hindari mencampur progres manual dan roll-up tanpa label sumber. | [Atlassian Community – Roll up goal progress](https://community.atlassian.com/forums/Goals-and-Projects-articles/Roll-up-goal-progress-from-sub-goals-coming-soon/ba-p/3237486) | I |
| DA-21 | Progres Asana Goals manual atau otomatis dari sub-goal, project, atau task; goal persen = rata-rata sub-goal, numerik/mata uang = jumlah; saat diubah ke manual, sub-goal tetap tertaut tetapi tidak dihitung. Update status On track/At risk/Off track dengan pengingat mingguan sampai kuartalan. | Tampilkan sumber progres di tiap sasaran/KPI (manual vs dari sub-sasaran) dan aturan agregasi sesuai jenis metrik. | [Asana Help – Progress, status, and connecting work to goals](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals) | S |
| DA-24 | Komentar task Asana tampil di bagian bawah pane detail, di bawah field dan subtask. | — | [Asana Help – Task comments and attachments](https://help.asana.com/s/article/task-comments-and-attachments) | S |

### 8.5 Navigasi

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| DP-28 | Breadcrumb di atas judul objek, terbatas pada level drilldown. Tombol paging (atas/bawah) untuk berpindah antar item sibling tanpa kembali ke daftar. "Paging buttons: Up and down arrows in the layout action area allow the user to navigate between subitems without going back to the original list." | Breadcrumb untuk hierarki (Daftar › Item), panah sebelumnya/berikutnya untuk hasil daftar. | SAP Fiori – Object Page | V |
| DP-29 | Breadcrumb menunjukkan hierarki, bukan riwayat sesi; `aria-current` di item terakhir; overflow dilipat mulai item kedua (pertama dan terakhir tetap terlihat); di viewport kecil/zoom 400% hanya level terakhir. | `aria-current` di halaman aktif; level tengah dilipat di ponsel. Hindari breadcrumb dari riwayat browsing. | [Fluent 2 – Breadcrumb](https://fluent2.microsoft.design/components/web/react/core/breadcrumb/usage) | V |
| DP-30 | Back link di atas, sebelum `<main>`; jangan pernah bersama breadcrumb; sembunyikan bila tidak berfungsi tanpa JS. "Never use the back link component together with the Breadcrumbs component." | Hindari Kembali dan breadcrumb sekaligus. | [GOV.UK DS – Back link](https://design-system.service.gov.uk/components/back-link/) | V |
| DP-31 | List-detail di lebar compact: satu panel, tombol Back hanya di detail; selected state hanya di layout dua panel; detail mempertahankan posisi gulir, dan kembali ke satu panel menampilkan tampilan sebelumnya. "Detail views should retain their scroll position when navigating to other items" | Pertahankan posisi gulir dan filter daftar saat kembali; Back hanya di layout satu panel (ponsel). | [M3 – List-detail](https://m3.material.io/foundations/layout/canonical-examples/list-detail) | V |
| DP-32 | Deep link/bookmark memulihkan seluruh state UI di URL. Bila entitas sudah tidak ada atau tidak bisa diakses: halaman kosong "The [entity] is no longer available." + tautan ke app. Tautan yang dibagikan membuka record di mode tampil. | Seksi/tab di URL; record terhapus/tak bisa diakses = state "tidak tersedia" + tautan kembali. | SAP Fiori – Draft Handling | V |
| DP-33 | Halaman tidak ditemukan: title "Page not found – service – GOV.UK", H1 "Page not found"; tanpa jargon seperti 404, kata jenaka seperti "oops", teks merah, atau breadcrumb; jangan menyalahkan user. | `document.title` per halaman, mis. "<Nama record> – <Modul> – Palemo"; halaman tidak ditemukan dengan bahasa biasa. | [GOV.UK DS – Page not found](https://design-system.service.gov.uk/patterns/page-not-found-pages/) | V |
| DP-34 | Check answers: tautan Change membuka field yang sudah terisi, Continue mengembalikan user ke ringkasan, bukan mengulang alur. | Setelah edit dari detail, kembali ke detail dan seksi yang sama. | [GOV.UK DS – Check answers](https://design-system.service.gov.uk/patterns/check-answers/) | V |
| DA-08 | Peek Linear: Space membuka pratinjau item yang difokus di daftar tanpa meninggalkan daftar; J/K atau panah pindah ke item sebelumnya/berikutnya selama pratinjau terbuka; isi: deskripsi, assignee, status, prioritas, tanggal. | Pratinjau item dari daftar (side sheet) dengan langkah sebelumnya/berikutnya tanpa kehilangan konteks daftar. | [Linear – Peek](https://linear.app/docs/peek) | S |
| DA-23 | Bagian atas pane task Asana punya aksi tambah subtask dan buka layar penuh; menurut forum, `/f` di URL membuka layar penuh, jadi satu task punya URL pane dan URL halaman penuh. | Tiap record punya deep link stabil yang berfungsi sebagai pane di atas daftar maupun halaman penuh. | [Asana Help – Task fields](https://help.asana.com/s/article/task-fields) | S |

### 8.6 Ponsel

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| DP-35 | Form menjadi 1 kolom di layar kecil; field bisa disembunyikan di perangkat kecil berdasarkan importance (High/Medium/Low); konten header kolaps saat digulir, message strip tetap terlihat di header yang kolaps. | Header kolaps saat gulir; hanya metadata prioritas tinggi di ponsel, sisanya di balik "Tampilkan lainnya". | SAP Fiori – Object Page | V |
| DP-36 | Footer toolbar sticky selalu terlihat apa pun posisi gulir. Penerapan ke ponsel: aksi final (Simpan, Setujui) tetap dalam jangkauan jempol. | Aksi utama/final di bar bawah sticky dengan inset safe-area. | SAP Fiori – Object Page | I |
| DP-37 | Di konteks sempit sidebar dilipat menjadi tab di konten utama; master/detail butuh ≥ 1024 px, di bawahnya daftar dan detail adalah halaman terpisah. "For smaller screens, the two layout views should be defined as separate pages." | Di bawah lebar desktop, metadata/aktivitas samping menjadi seksi (atau tab) di kolom utama; daftar dan detail rute terpisah. | SLDS (Spring '20) – Layout | V |
| DA-10 | Linear Mobile adalah app native untuk kerja "away from keyboard": tetap mendapat info, membuat issue, membuka blokir tim; bukan salinan UI edit desktop. | Di ponsel dahulukan status, field kunci, komentar, aksi utama; edit massal/lanjutan di balik menu. | [Linear changelog – Introducing Linear Mobile](https://linear.app/changelog/2024-09-19-introducing-linear-mobile) | V |
| DA-17 | GitHub Mobile: membaca, meninjau, berkolaborasi di issue/PR, mengedit file di PR, triase notifikasi; subset terfokus dari web. | — | [GitHub Docs – About GitHub Mobile](https://docs.github.com/en/get-started/using-github/github-mobile) | V |

### 8.7 State: memuat, 404/403, tertutup/arsip/hanya-baca, aksi berbasis izin

| ID | Temuan | Terapkan / Hindari | Sumber | Status |
|---|---|---|---|---|
| DP-38 | Skeleton hanya untuk komponen kontainer (tile, list, tabel, card) dan hanya beberapa detik; jangan untuk tombol, input, menu, toast, modal; progressive loading menampilkan struktur dasar halaman dulu. "Never represent toast notifications, overflow menus, dropdown items, modals, and loaders with skeleton states." | Skeleton berdimensi sama dengan header, key facts, seksi (tanpa layout shift); tombol aksi dirender setelah izin diketahui. Hindari skeleton tombol/menu. | [Carbon – Loading pattern](https://carbondesignsystem.com/patterns/loading-pattern/) | V |
| DP-39 | Satu message strip di header untuk info seluruh objek (antara judul dan konten header, tetap terlihat saat kolaps); strip seksi untuk info seksi; jangan menumpuk strip atau menduplikasi status objek. Item terkunci menampilkan marker Locked dengan popover siapa dan kapan. "Do not stack several message strips." | Satu banner header untuk record tertutup/diarsip/hanya-baca, mis. "Ditutup <tanggal> oleh <user>", aksi edit dihapus. Hindari banner bertumpuk atau mengulang teks badge status. | SAP Fiori – Object Page | V |
| DP-40 | Tidak ada sumber yang memberi aturan sembunyikan vs nonaktifkan aksi berdasarkan izin. Sintesis dari matriks aksi SAP (item terkunci tidak pernah bisa diedit/dihapus) dan halaman "no longer available": sembunyikan aksi yang tidak pernah dimiliki peran; nonaktifkan (dengan alasan) aksi yang terblokir sementara oleh state; halaman "tidak tersedia" yang sama untuk 404 dan record terlarang agar keberadaannya tidak terungkap. Backend tetap menegakkan otorisasi. | Sembunyikan aksi yang tak pernah dimiliki peran; nonaktifkan aksi yang diblokir state dengan alasan di tooltip; satu halaman tidak ditemukan/tanpa akses. Hindari tombol tersembunyi sebagai otorisasi atau mengungkap record terlarang. | Sintesis; SAP Fiori – Draft Handling | I |
| DA-04 | Konfigurasi layout work item Jira hanya untuk admin Jira/space, sedangkan pin field bersifat pribadi (detail pin dari postingan komunitas). "You must either be a Jira or space admin to configure the layout of the work item." | Preferensi tampilan pribadi (seksi disematkan/dilipat) per user; perubahan layout/konfigurasi bersama dibatasi peran di backend. | Jira Cloud – Configure the layout of the work item | V |
| DA-13 | Percakapan GitHub bisa dikunci dari sidebar kanan: event timeline dengan alasan publik opsional, reaksi dimatikan, komentar hanya untuk akses write/moderate; percakapan di repositori arsip otomatis terkunci. | Record hanya-baca/arsip tetap bisa dilihat, state dijelaskan di banner/aktivitas, kemampuan tulis dihapus untuk yang tidak berizin. | [GitHub Docs – Locking conversations](https://docs.github.com/en/communities/moderating-comments-and-conversations/locking-conversations) | V |
| DA-15 | Draft pull request tidak bisa di-merge dan bisa bolak-balik ke "ready for review"; draft adalah state tersendiri yang menonaktifkan aksi utama. | State draft/siap dimodelkan eksplisit; aksi final dinonaktifkan dengan alasan selama draft. | GitHub Docs – About pull requests | V |

### 8.8 Perbandingan per aplikasi

Ringkasan dari tabel di atas; "—" = tidak ada temuan di dokumentasi resmi yang dibuka.

| Aplikasi | Struktur | Tab di dalam detail | Model edit | Data terkait / aktivitas | Navigasi | Ponsel | State |
|---|---|---|---|---|---|---|---|
| Linear (issue) | Konten + sidebar properti kanan (DA-05, DA-09) | — | Per field + shortcut (DA-05); real time (DA-25, I) | Feed digabung/dilipat (DA-06); sub-issue inline, sembunyikan selesai (DA-07) | Peek + J/K dari daftar (DA-08, S) | App native "away from keyboard" (DA-10) | — |
| Jira (work item) | Kolom utama + panel Details, "More fields" (DA-01) | Tab dari field screen di kolom utama (DA-01) | Inline per field (DA-25, I) | Activity: All/Comments/History/Work log + urutan (DA-03) | Salin tautan key dan komentar (DA-02) | Details pindah ke bawah di satu kolom (DA-01) | Layout = admin, pin = pribadi (DA-04) |
| GitHub (issue/PR) | Judul + deskripsi + sidebar kanan (DA-13) | PR: 4 tab, status/merge di luar tab (DA-14) | Edit/Save eksplisit + riwayat (DA-11) | Timeline; sub-issue di bawah deskripsi (DA-16) | — | Subset: baca, tinjau, triase (DA-17) | Close + alasan, lock, draft (DA-12, DA-13, DA-15) |
| Asana (task) | Pane; Assignee/Due kiri atas (DA-22) | — | — | Komentar di bawah, composer tetap terlihat (DA-22, DA-24) | URL pane + URL layar penuh (DA-23, S) | — | — |
| Atlassian Goals | Header owner/status/target date; tambah sub-goal dari sidebar (DA-19) | — | Update bisa diedit; hapus hanya dalam minggu posting (DA-18) | Update bulanan, sub-goal, project, epic (DA-18, DA-19) | — | — | Pending/Paused/Completed (DA-18) |
| Asana Goals | — | — | — | Progres manual vs otomatis, aturan agregasi (DA-21, S) | — | — | — |

### 8.9 Konflik antar sumber

| Topik | Posisi A | Posisi B | Catatan |
|---|---|---|---|
| Isi panel samping | SAP: jangan informasi objek di panel samping (DP-07) | Linear, Jira, Asana: properti yang bisa diedit di sidebar/panel Details (DA-01, DA-05, DA-22); SLDS: sidebar untuk item kolaboratif (DP-06) | Bisa digabung: properti ringkas boleh di kolom samping; aksi final/Simpan tidak (DP-07). |
| Seksi vs tab | SAP: anchor/seksi default, tab hanya untuk konten kompleks (DP-11) | GitHub PR dan Jira memakai tab di detail (DA-14, DA-01) | Tab di GitHub dipakai persis untuk kasus SAP (tampilan besar dan terpisah). |
| Back vs breadcrumb | GOV.UK: jangan pernah keduanya (DP-30) | SAP: breadcrumb (DP-28); M3: Back hanya di satu panel (DP-31); Fluent: trail dipendekkan ke level terakhir di viewport kecil (DP-29) | Desktop breadcrumb, ponsel satu tautan induk; tidak tampil bersamaan. |
| Kode konflik versi | MDN: `If-Match` gagal → 412 (DP-21) | Sintesis praktik menyebut 409 (DA-25, I) | v2 sudah memakai `If-Match` + 412 (dan 428 bila header hilang) menurut `v2/EXECUTION.md`; tetap 412. |
| Perubahan saat konflik | SAP: perubahan yang belum disimpan dibuang (DP-22) | MDN: klien menggabung atau bertanya ke user (DP-21) | Untuk Palemo dipilih yang tidak menghilangkan isian (R-37). |

### 8.10 Rekomendasi untuk Palemo

Usulan, bukan keputusan. Melengkapi R-6 (tab hanya untuk satu objek) dan R-7/R-8 (penempatan form,
model simpan).

- **R-33 — Header detail tunggal.** Satu page header: breadcrumb (desktop), judul, badge status, ID
  yang bisa disalin, satu aksi bisnis utama berupa tombol teks + menu "Lainnya" urut prioritas.
  Strip key facts ≤ 5 pasangan label-nilai, diurutkan prioritas agar bisa dipotong di ponsel. Tanpa
  page header di dalam sheet/dialog. Dasar: DP-01–DP-05, DP-10, DA-02.
- **R-34 — Dua kolom di desktop, satu kolom di ponsel.** Kolom utama (~2/3): deskripsi, seksi anak,
  aktivitas. Kolom samping (~1/3, min ~360 px): properti ringkas dan metadata; field opsional kosong
  dilipat di "Field lain". Aksi final dan Simpan tidak di kolom samping. Di bawah lebar desktop, kolom
  samping menjadi seksi di bawah key facts. Dasar: DP-06–DP-09, DP-37, DA-01, DA-05, DA-22.
- **R-35 — Seksi dulu, tab hanya bila berat.** Default satu halaman gulir dengan seksi berjudul
  (mis. Ringkasan, KPI, Risiko, Aktivitas). Tab di dalam detail hanya bila ada ≥ 2 seksi independen
  berisi daftar panjang atau berat dimuat; ≤ 5 tab, label 1–2 kata, hitungan "(12)", header + status +
  aksi utama di atas tab, tab tercermin di URL, digulir horizontal di ponsel. Tab tingkat app/workspace
  tidak diputuskan di sini (thread thr_8ef9cp7vzj). Dasar: DP-11–DP-15, DA-14.
- **R-36 — Model edit berdasarkan ukuran.** Satu field = inline edit (Simpan/Batal terlihat, Enter/Esc,
  teks panjang tidak menutup saat blur). Grup < 8 field = sheet/dialog. Lebih dari itu = mode edit
  dengan layout yang sama dan bar Simpan/Batal sticky, fokus ke field wajib kosong pertama. Setelah
  simpan kembali ke detail dan seksi yang sama. Perubahan judul/deskripsi masuk aktivitas dan audit
  log. Dasar: DP-16–DP-20, DP-34, DA-11; selaras R-7, R-8.
- **R-37 — Konflik versi selalu terlihat.** Setiap PATCH membawa `If-Match` (412 bila basi, 428 bila
  hilang, sesuai v2). UI 412: pesan yang menyebut objek dan siapa yang mengubah bila diketahui + aksi
  "Muat ulang"; isian user tetap terlihat agar bisa disalin, tidak dibuang diam-diam; tidak ada
  last-write-wins. Simpan per field mengurangi konflik. Dasar: DP-21, DP-22, DA-25.
- **R-38 — Aksi berisiko dan final.** Konfirmasi dengan judul aksi + objek dan tombol bernama aksi
  (R-20). Menutup/mengarsipkan memakai alasan yang dipilih dan dicatat di audit log; endpoint aksi
  idempoten. Setujui/Tolak di bar bawah sticky hanya di halaman tinjauan; aksi lain di header.
  Meninggalkan halaman dengan perubahan belum disimpan memunculkan dialog. Dasar: DP-17, DP-23, DP-24,
  DA-12.
- **R-39 — Data terkait dan aktivitas dibatasi.** Daftar anak 10–20 baris + "Lihat semua (n)" ke
  daftar terfilter, aksi tambah/tautkan di seksinya, opsi sembunyikan yang selesai. Aktivitas: satu
  aliran dengan filter (Semua, Komentar, Riwayat) dan urutan, event sejenis digabung, riwayat panjang
  dilipat, paging kursor di server. Seksi bawah dimuat saat terlihat; error per seksi/item. Dasar:
  DP-25–DP-27, DA-03, DA-06, DA-07, DA-16.
- **R-40 — Navigasi detail.** URL detail stabil; seksi/tab di URL. `document.title` = "<Nama> –
  <Modul> – Palemo". Breadcrumb hierarki dengan `aria-current` di desktop, satu tautan induk di ponsel
  (tidak pernah keduanya). Kembali ke daftar mempertahankan filter (di query URL) dan posisi gulir.
  Sebelumnya/Berikutnya di detail berdasarkan hasil daftar terakhir sebagai tambahan opsional.
  Dasar: DP-28–DP-33, DA-08, DA-23.
- **R-41 — Detail di ponsel.** Satu kolom; header kolaps saat gulir; hanya key facts prioritas tinggi,
  sisanya di balik "Tampilkan lainnya"; aksi utama/final di bar bawah sticky dengan safe-area; edit
  pendek di bottom sheet dengan konfirmasi buang perubahan. Dasar: DP-08, DP-20, DP-35–DP-37, DA-10.
- **R-42 — State detail.** Memuat: skeleton seukuran header, key facts, dan seksi (tanpa layout shift);
  tanpa skeleton tombol/menu, ruang aksi dicadangkan sampai izin diketahui. Tidak ditemukan dan tanpa
  akses: satu halaman yang sama (mis. "Sasaran tidak tersedia" + tautan ke daftar, tanpa "404"/"Ups"),
  dan backend mengembalikan respons yang sama untuk keduanya. Tertutup/diarsip/terkunci: satu banner
  header (siapa, kapan), aksi edit dihapus, isi tetap bisa dibaca. Aksi yang tidak pernah dimiliki
  peran disembunyikan; aksi yang terblokir state dinonaktifkan dengan alasan di tooltip; backend tetap
  menegakkan. Dasar: DP-32, DP-33, DP-38–DP-40, DA-04, DA-13, DA-15.
- **R-43 — Sumber progres sasaran terlihat.** Tiap sasaran/KPI menampilkan apakah progres manual atau
  dihitung dari sub-sasaran/KPI, dengan aturan agregasi sesuai jenis metrik; update status adalah
  entri bertanggal dengan riwayat; jendela hapus dihitung di zona waktu organisasi. Melengkapi R-10.
  Dasar: DA-18–DA-21.
